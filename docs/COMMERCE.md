# BibleNote 이용권 · 결제 (검증 단계)

> 상태: **IMPLEMENTATION_COMPLETE · MOCK_PAYMENT_VERIFIED (로컬)**.
> PG_SANDBOX_VERIFIED · SECURITY_VERIFIED(운영) · COMMERCIAL_RELEASE_READY · LIVE_PAYMENT_* 는 **아님**.
> 실제 결제, 판매 가격, 일반 가입 개방, Edge Function 배포, 운영 DB 적용은 모두 **Captain 승인 전 금지**.

## 0. 사용자 연구 자산 보호 원칙 (Captain 승인 · 2026-12-04)

> **구독은 끝나도, 당신의 말씀 연구는 남습니다.**

| # | 원칙 | 구현 (기존 · 이번 추가) | 검증 |
|---|---|---|---|
| 1 | 개인 연구 자료의 소유권은 사용자에게 있다 | 연구 자료는 이 기기(IndexedDB)가 원본. 클라우드는 사용자별 격리(RLS · `bn_pull` 본인만). 관리자 화면에 노트 내용 없음 | `cloud-plans-db` · `commerce-db` · `commerce` · `cloud-plans` |
| 2 | 구독 종료 후에도 로컬 연구 자료의 열람 · 작성 · 수정 보장 | 이용권은 클라우드 **쓰기**만 판정(`bn_private.require_write`). 앱의 연구 · 설교 · 서재 기능에는 이용권 검사가 없다 | `asset-protection` 4 (만료 상태에서 화면으로 새 노트 작성 · 기존 노트 수정) |
| 3 | 구독 여부와 관계없이 백업 및 내보내기 보장 | 이 기기 JSON 백업 · 복원(항상), 클라우드 연구 백업 · 그림 내려받기(`can_read`, 만료 · 환불 · FREE 계정 모두) · **만료 안내 안의 ‘이 기기 자료 백업’ (이번 추가)** | `asset-protection` 6 · 7 · 8, `cloud-plans` |
| 4 | 구독 만료를 이유로 연구 자료를 삭제하거나 잠그지 않는다 | 만료는 상태 계산(`plan_status` → EXPIRED)일 뿐 지우는 작업이 없다. 만료 중 이 기기에서 고친 내용은 대기열에 남았다가 재개 시 동기화 | `asset-protection` 3 · 9, `cloud-plans-db` (만료 → 읽기 유지 · 쓰기 차단 · 재개), `commerce-db` (환불 → 자료 보존) |
| 5 | 연구 자료 자체가 아니라 클라우드 저장 · 동기화 · 관리 서비스에 대해 비용을 받는다 | 이용권 결제는 PREMIUM 기한 연장뿐(§3). 차단되는 것은 새 업로드 · 자동 동기화 · 클라우드 쓰기(삭제 포함)뿐 | `asset-protection` 5, `commerce-db` |

**만료 안내 (승인 문구, 설정 → 개인 클라우드 동기화, `data-testid="plan-ended"`, EXPIRED 일 때만)**

> 구독이 종료되었습니다. 기존 연구 자료는 안전하게 보존됩니다. 로컬에서 계속 연구하고 자료를 백업할 수 있습니다. 새로운 클라우드 업로드 및 자동 동기화는 중단됩니다.

- 처음부터 FREE 인 계정(구독한 적 없음)에는 기존 안내 그대로: “이 기기에서 계속 연구할 수 있습니다. 이용 권한이 다시 활성화되면 동기화를 재개할 수 있습니다.”
- 해지 · 환불 안내 초안(`Commerce.tsx`)도 이 원칙으로 바꿨다. 예전 초안의 “클라우드 자료는 지워지지 않고” 는 기한 없는 보존으로 읽힐 수 있어, **보존 기간은 미정** 으로 고쳤다.

**미확정 (Captain 결정 · 이 문서에서 약속하지 않음)**
- 만료 뒤 **클라우드 보존 기간** · **보존 전용 상품과 가격**: 미정. 영구 무료 클라우드 보존을 약속하지 않는다. 현재 구현은 만료 계정의 클라우드 자료를 자동으로 지우지 않는다(지우는 기능 자체가 없음). 보존 기간을 정하면 그 정책과 사전 안내 · 내려받기 기간을 함께 정해야 한다.
- **만료 계정의 클라우드 자료 직접 삭제**: 지금은 `bn_wipe` 가 쓰기 권한을 요구해 만료 · FREE 계정은 자기 클라우드 자료를 앱에서 지울 수 없다(원칙 1 소유권과 긴장). 바꾸려면 서버 마이그레이션 — 이번에는 변경하지 않음.
- **새 기기 이전(만료 계정)**: ‘클라우드 연구 백업 내려받기’ → ‘백업에서 복원’ 두 단계로 된다(검증함). 클라우드 연구 백업에는 그림 파일이 들어 있지 않다(그림은 ‘클라우드 그림 목록’ 에서 하나씩). 그림까지 한 번에 옮기려면 원래 기기의 ‘이 기기 자료 백업’(그림 포함, 기본값)을 쓴다. 한 번에 가져오기 단추는 미구현.

## 1. 무엇을 만들었나

| 영역 | 위치 | 내용 |
|---|---|---|
| 요금제·주문·결제 기록 | `supabase/migrations/20261203120000_bn_commerce.sql` | `bn_private.plans` · `pay_settings` · `payment_orders` · `payment_events` (모두 비공개 스키마, 직접 접근 권한 없음) |
| 서버 판정 함수 | 같은 파일 | 사용자용 `bn_plans` · `bn_pay_create_order` · `bn_pay_orders` · `bn_pay_cancel_order`, 관리자용 `bn_pay_admin_summary` · `bn_pay_admin_refund_info`, **service_role 전용** `bn_pay_srv_*` |
| 결제 Edge Function | `supabase/functions/payments/` | `core.ts` (실행 환경 무관 본체) · `providers.ts` (Mock · 토스페이먼츠 테스트) · `index.ts` (Deno 진입점, **배포 안 함**) |
| 화면 | `src/components/Commerce.tsx` · `src/sync/commerce.ts` | 요금제 비교, 시험 결제창, 성공·실패, 결제 내역, 주문 취소, 해지·환불 안내(초안), 약관·개인정보(초안), 관리자 결제 관리·환불 |
| 시험 | `tests/commerce-db.cjs` · `tests/commerce-edge.cjs` · `tests/commerce.cjs` | 로컬 PostgreSQL · 로컬 결제 함수 · 실제 Chromium |

기존 PR #23 (`codex/cloud-entitlements`) 의 이용 권한(FREE / TRIAL / PREMIUM / EXPIRED, 기한·한도, 관리자, 초대 가입) 위에 쌓았다.
이용권 결제는 **PREMIUM 기한을 늘리는 것** 뿐이고, 권한 판정은 기존 `bn_private.require_write` / `plan_status` 가 그대로 한다.

### 무료로 남는 것 (차단하지 않음)
이 기기 안의 모든 기능 — 성경 읽기, 연구 노트, 설교 작업실, 서재, 백업·복원, 오프라인 — 은 이용권과 무관하게 계속 무료다.
이용권은 클라우드 **쓰기**(기기 간 동기화)에만 관계한다. 만료·환불되어도 만료를 이유로 클라우드 자료를 지우지 않고 읽기·내보내기가 된다 (만료 뒤 보존 기간은 미정 — §0).

## 2. 설정 (코드에 가격 없음)

- 요금제: `bn_private.plans` 행. 이름·기간·가격·한도·기능 문구·판매 여부를 DB 에서 바꾼다. **초기값 가격 `null`(미정) · `on_sale=false`**.
- 결제 모드: `bn_private.pay_settings.mode` = `disabled`(기본) | `mock` | `toss_test`. **`live` 는 check 제약으로 불가** — 실결제는 별도 마이그레이션 + Captain 승인.
- 주문 유효 시간: `pay_settings.order_ttl` (기본 30분).
- 화면 노출: 이 기기에서 `?sync=preview&pay=preview` 로 한 번 열어야 보인다 (`?pay=off` 로 숨김).

## 3. 결제 흐름 (서버가 판단)

```
앱 ─ bn_pay_create_order(plan, idem_key) ─▶ DB: 금액 = plans.price_krw, 주문 PENDING
앱 ─ PG 결제창 (mock: /mock/authorize) ─▶ {paymentKey, orderId, amount}   ← 사용자가 바꿀 수 있는 값
앱 ─ /confirm ─▶ Edge: ① 로그인 사용자 = 주문 소유자 ② 상태 PENDING ③ amount == 주문 금액 (아니면 FAILED)
                 ④ PG 승인 API (Idempotency-Key = 주문번호) ⑤ 승인 금액 == 주문 금액 (아니면 PG 취소)
                 ⑥ bn_pay_srv_paid → PREMIUM 기한 연장 (중복 승인은 무시)
PG ─ /webhook ─▶ Edge: 서명(HMAC-SHA256, 5분) 검증 → 중복 제거 → PG 조회 API 로 다시 확인 → 결제/취소 반영
관리자 ─ /admin/refund ─▶ Edge: 관리자 확인 → PG 취소 성공 후 → bn_pay_srv_refund → 그 결제가 준 남은 기간 회수
```

- 이미 기한 없는 PREMIUM 계정(운영자가 준 원래 계정)은 결제로 기한이 생기거나 줄지 않는다.
- 체험(TRIAL)·기존 PREMIUM 기간이 남아 있으면 그 뒤에 이어 붙는다.
- 카드 번호 등은 받지도 저장하지도 않는다. PG 의 `paymentKey`(불투명 문자열, 최대 200자)와 상태만 저장한다.
- 관리자 결제 화면에는 주문·금액·상태·이메일만 있고 연구 노트 내용과 결제키는 없다.

## 4. 검증 결과 (로컬)

| 시험 | 결과 |
|---|---|
| `tests/commerce-db.cjs` (실제 마이그레이션 · 로컬 PG16) | 11/11 PASS |
| `tests/commerce-edge.cjs` (Edge 본체 + 로컬 DB, HTTP) | 11/11 PASS |
| `tests/commerce.cjs` (Chromium · 데스크톱 + iPhone 13 390px) | 7/7 PASS |
| `tests/cloud-plans-db.cjs` (PR #23 기존 시험, 이 마이그레이션 포함) | 5/5 PASS |
| `tests/asset-protection.cjs` (연구 자산 보호 여정 · Chromium 데스크톱 + iPhone 13 · 가짜 Supabase) | 10/10 PASS (2026-12-04) |
| `tests/cloud-plans.cjs` · `tests/sync.cjs` · `tests/image-sync.cjs` (회귀) | 4/4 · 23/23 · 24/24 PASS (2026-12-04) |

다루는 항목: 무료/유료 접근, 권한 없는 유료 기능 차단, 정상 시험 결제, 결제 실패, 금액 변조(결제창·승인 요청·승인 결과),
주문 소유권 위조, 중복 결제·중복 승인, 결제키 재사용, 웹훅 위조(서명·시각·본문)·중복 웹훅·본문 불신, 구독 만료, 주문 취소,
환불 시 권한 회수, 사용자 격리, 기존 자료 보존, 결제 비활성화, 메타데이터 위조로 관리자 행세, 모바일 390 표시.

**MOCK 결제는 실제 결제가 아니다.** 토스페이먼츠 어댑터는 가짜 fetch 로 요청 모양만 확인했다 (`PG_SANDBOX_VERIFIED` 아님 — 테스트 키 없음).

## 5. 국내 PG 비교 (공식 문서 기준, 2026-12-03 확인)

| 항목 | 토스페이먼츠 | PortOne (V2) |
|---|---|---|
| 형태 | PG 사 직접 연동 | 여러 PG 를 묶는 결제 연동 서비스 (PG 계약은 별도) |
| 승인 | `POST https://api.tosspayments.com/v1/payments/confirm` {paymentKey, orderId, amount}, `Authorization: Basic base64(secretKey:)` | 결제 후 서버가 `GET https://api.portone.io/payments/{paymentId}` (`Authorization: PortOne {API_SECRET}`) 로 조회해 금액 비교 |
| 금액 검증 | 승인 전에 successUrl 의 amount 와 주문 금액 비교 권장 | 내부 주문 금액과 `amount.total` 비교 필수 |
| 멱등성 | `Idempotency-Key` 헤더 (최대 300자, 15일) | paymentId 를 상점이 정함 |
| 웹훅 검증 | `tosspayments-webhook-signature: v1:<base64 HMAC-SHA256(본문:전송시각)>` (보안 키), 5분 넘으면 거절 권장, `eventId` 로 중복 처리 | Standard Webhooks 형식 서명 |
| 취소 | `POST /v1/payments/{paymentKey}/cancel` {cancelReason, cancelAmount?} | `POST /payments/{paymentId}/cancel` {reason, amount?, currentCancellableAmount?} |
| 테스트 | `test_` 키는 실제 출금 없음. 이메일 가입만으로 개발 연동 체험 가능(일부 테스트 키). | 콘솔의 V2 테스트 채널 (PG 테스트 계약 정보 필요) |
| 정기결제(빌링) | 리스크 검토 및 **추가 계약 후** 사용 | 빌링키는 **정기 구독에만** 사용 가능 (카드사 심사) |
| 수수료 (공개가) | 카드 3.4% (부가세 별도), 계좌이체 2.0% (최저 200원), 휴대폰 디지털 콘텐츠 7.0% 등 — tosspayments.com/about/fee | **VERIFY** — PortOne 이용료 + 선택한 PG 수수료 (공식 확인 필요) |

권장(VERIFY): 단일 PG 로 시작한다면 토스페이먼츠 직접 연동이 의존이 적다. 이번 구현의 서명 방식·승인·취소 형식은 토스페이먼츠 문서를 따랐다.
PortOne 어댑터는 만들지 않았다 (`Provider` 인터페이스로 추가 가능).

## 6. 남은 일 · Captain Gate

| 항목 | 상태 |
|---|---|
| 판매 가격·기간·기능 문구 확정 | **HOLD (Captain)** |
| 만료 뒤 클라우드 보존 기간 · 보존 전용 상품 가격 | **HOLD (Captain)** — 영구 무료 보존 약속 없음 (§0) |
| 만료 계정의 클라우드 자료 직접 삭제 허용 여부 | **HOLD (Captain)** — 서버 마이그레이션 필요 (§0) |
| 사업자 정보, 통신판매업 신고, 약관·개인정보·환불 정책 법률 검토 | **HOLD (Captain · 전문가)** |
| 성경 번역본 이용 권리 | **VERIFY** — 확인되지 않음, 이 작업에서 다루지 않음 |
| PG 가맹 계약 · 토스페이먼츠 테스트 키 발급 | **HOLD (Captain)** |
| 토스 결제창 SDK 연결 (`toss_test` 화면은 현재 '보류' 안내) | 테스트 키 후 |
| 운영 DB 적용 (PR #23 → 이 마이그레이션 순서) | **HOLD (Captain)** — 운영 DB 에 아무것도 적용하지 않았다 |
| Edge Function 배포 · 비밀 값 설정 | **HOLD (Captain)** |
| 일반 회원가입 개방 | **HOLD (Captain)** — 가입은 계속 닫힘 |
| 실결제(`live`) 활성화 | **금지 (Captain 승인 + 별도 마이그레이션)** |
| 자동 갱신(빌링) | 미구현 — PG 추가 계약 필요 |
| 세금계산서·현금영수증·부분 환불 | 미구현 |

## 7. 시험 실행

```bash
service postgresql start
su postgres -c "createdb bn_commerce_t && createdb bn_commerce_edge && createdb bn_commerce_ui"
BN_TEST_DATABASE_URL=postgres://postgres:<pw>@127.0.0.1:5432/bn_commerce_t node tests/commerce-db.cjs
BN_TEST_DATABASE_URL=postgres://postgres:<pw>@127.0.0.1:5432/bn_commerce_edge node tests/commerce-edge.cjs
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=test-anon npx vite build --outDir /tmp/dist-pay
npx vite preview --port 4180 --outDir /tmp/dist-pay &
BN_TEST_DATABASE_URL=postgres://postgres:<pw>@127.0.0.1:5432/bn_commerce_ui APP_URL=http://127.0.0.1:4180/biblenote/ node tests/commerce.cjs
```
각 시험은 **빈 로컬 DB** 가 필요하고, 로컬 주소가 아니면 실행을 거부한다.

연구 자산 보호 여정 (DB 없이 가짜 Supabase, 같은 빌드):
```bash
APP_URL=http://localhost:4180/biblenote/ node tests/asset-protection.cjs
```
