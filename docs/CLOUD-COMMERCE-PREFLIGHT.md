# BibleNote Cloud & Commerce 출시 전 검증

2026-12-03 · 출시 판정 **HOLD**

## 통합 기준

- GitHub의 `main`은 #24 병합 커밋 `762e3a4`다. 초안 #23의 `b327f3a`는 클라우드 권한을 추가하고, 초안 #25의 `ee48cbf`는 #23을 기반으로 주문·결제·환불을 추가한다. [#23](https://github.com/biwon7796-png/biblenote/pull/23) · [#24](https://github.com/biwon7796-png/biblenote/pull/24) · [#25](https://github.com/biwon7796-png/biblenote/pull/25)
- 전용 브랜치 `codex/cloud-commerce-preflight`에서 `c4ef3d2`로 최신 `main`과 #25를 병합했다. 유일한 충돌은 `package.json` 시험 명령 목록이었으며 AI 가져오기, 다이어그램, 클라우드 권한 시험 명령을 모두 유지했다.
- 실제 Storage가 그림 한도 초과를 HTTP 500과 SQLSTATE `23514`로 반환했다. 앱이 이 응답을 용량 제한으로 표시하고 반복 자동 업로드를 멈추도록 보정했다. 합성 모의 서버는 같은 응답 형식을 사용한다.

## 마이그레이션 및 복구

1. 대상 프로젝트와 적용된 마이그레이션의 이름 및 효과를 대조한다. SQL Editor나 관리 API는 저장소의 버전과 다른 실행 시각을 원격 이력에 부여할 수 있다. 운영 이력이 서로 다르면 적용된 SQL을 대조하고 차이를 해소한 후 다음 파일을 적용한다.
2. 기초 순서는 `0001_bn_sync` → `0002_bn_wipe_marker` → `0003_bn_limited_access` → `0004_bn_block_new_signups` → `0005_bn_images`다. 이후 `20261203043217_bn_cloud_plans`를 적용한다. Commerce의 `20261203120000_bn_commerce`는 클라우드 검증과 배포 승인을 마친 다음 적용한다.
3. 운영 변경 전 동기화 쓰기를 제한하고 DB 스키마·데이터와 Private Storage 파일을 별도로 백업한다. 계정별 레코드 수·판 번호, 이미지 수·바이트·체크섬, 초대·권한·주문 집계를 기록한다. 앱의 JSON 내보내기가 필요한 사용자는 동기화 대기 작업도 기기에서 보관한다.
4. 적용 후 기존 계정의 로그인, PREMIUM 승계와 보존, 계정별 읽기·쓰기, Storage 집계와 비공개 설정, 결제 기본 비활성을 확인한다. 이후 별도 승인으로 최초 ADMIN을 지정하고 개인 이메일 초대를 시작한다.
5. 실패 시 가입과 결제를 닫고 쓰기를 제한한다. 거래가 모두 반영되었는지 이력과 실제 스키마에서 확인한다. 복구가 필요하면 승인된 격리 복구 대상에 DB를 복원하고, Storage API로 파일을 복사해 체크섬과 집계를 맞춘다. 주문 및 환불 원장을 대조하고 손실 구간을 산정한 뒤 재개 승인과 전환을 진행한다.

시험 환경의 적용 이력은 `0001`–`0003`에 `0004`(`20261203140219`), `0005`(`20261203140233`), Cloud(`20261203140243`)를 더했다. 합성 자료로 수행하는 전체 서버 백업·재해복구 리허설은 HOLD다. DB 백업에는 Storage의 파일 본문이 빠지므로 별도 파일 백업이 필요하다. [Supabase 백업 문서](https://supabase.com/docs/guides/platform/backups)

## 환경별 검증

| 환경 | 확인한 결과 |
| --- | --- |
| 실제 Supabase PostgreSQL 17.12 · 무료 `BibleNote-PR23-Preflight` | 마이그레이션 3건 추가 적용. 합성 행을 트랜잭션 안에서 사용해 가입 기본 차단, 승인되지 않은 이메일 차단, 초대 소진, 비관리자 거절, 관리자 목록 접근, 교차 계정 연구·이미지 차단, FREE→TRIAL→EXPIRED→PREMIUM, 만료 후 읽기와 갱신 후 같은 판 번호에서 쓰기 재개, 파일 메타데이터·계정·프로젝트 한도를 검증했다. Google 사용자 메타데이터는 SQL 합성값이다. |
| 실제 Supabase Auth·REST·Private Storage | 합성 계정 두 개의 비밀번호 로그인으로 별도 인증 세션을 얻었다. 파일당 한도, 동일 계정 동시 업로드와 프로젝트 한도 동시 업로드에서 각각 하나만 성공, 타 계정 읽기 거절, 실패 경로 비노출, 용량 확보 후 같은 경로 재시도와 원본 바이트 일치, 정상 객체 삭제와 사용량 감소를 확인했다. 내부 오브젝트 스토어의 비노출 파일까지 직접 열거하는 권한은 확인되지 않았다. 정리 후 Auth 사용자·세션·연구 기록·Storage 객체·사용량 행은 각 0, 신규 가입은 닫혀 있다. |
| 실제 Google OAuth | HOLD. 시험 프로젝트의 Google 승인 시작 요청은 HTTP 400과 제공자 비활성 응답을 반환했다. 시험용 OAuth 설정과 서로 다른 두 Google 시험 계정으로 브라우저 승인을 완료해야 한다. |
| 로컬 PostgreSQL 17.10 · Auth/Storage 대역 | 클라우드 SQL 5/5, Commerce SQL 11/11, Edge/모의 PG 11/11. 새 DB에서 전체 SQL 순서, 기존 합성 기록 승계, 쓰기 경합, 주문·승인·중복 방지·권한 부여·전체 환불·웹훅 검증을 확인했다. 이 시험의 Toss 요청은 가짜 `fetch`가 받았다. |
| 로컬 Chromium · 기존 앱 회귀 | 18개 시험 466/466. AI 답변 가져오기 15/15, 다이어그램 15/15, 서재 36/36, 그림 35/35, 설교 인쇄 11/11을 포함한다. 합성 클립보드와 Chromium 실제 복사를 사용했다. 실제 ChatGPT 서비스의 클립보드와 물리 기기 실측은 HOLD다. |
| 로컬 Chromium · 모의 서버 | 텍스트 동기화 21/21, 그림 동기화 24/24, 구독 권한 4/4, 결제·환불 화면 7/7. 모바일·태블릿·PC 뷰포트와 오프라인 재동기화를 확인했다. |
| 로컬 PWA 교체 | 최신 `main`에서 통합 빌드로 전환하며 준비 2/2, 업데이트 11/11. IndexedDB 스냅숏, 오프라인 재열기와 합성 Blob 바이트 보존을 확인했다. |
| TypeScript · Vite | 잠금 파일 기준으로 운영용 빌드와 루프백 모의 API 빌드를 완료했다. 큰 번들 청크 경고가 있었다. 두 빌드 JavaScript의 Toss 테스트·운영 키와 Supabase 시크릿 키 형식 검색 결과 0건이다. |
| 실제 Toss 테스트 환경 | HOLD. 클라우드 Google 검증 통과가 선행 조건이다. 공식 테스트 클라이언트/시크릿 키, 웹훅 보안 키와 시험 상점 접근 권한 확인이 필요하다. 현재 화면의 토스 결제창은 보류 안내를 표시하며, 서버 어댑터만 있다. [토스 테스트 환경](https://docs.tosspayments.com/guides/v2/get-started/environment) |

보안 Advisor는 인증 사용자에게 실행 가능한 `SECURITY DEFINER` RPC 7건을 경고했다. 권한 있는 쓰기에 필요한 진입점에 한정된 경고로 기록했다. 실제 서버 시험에서 RLS 계정 격리와 관리자 가드를 확인했다. 운영 반영 전 공개 RPC의 실행 권한과 함수별 호출자 확인을 다시 대조한다. [Advisor 경고 설명](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)

토스 검증 단계에서는 결제 승인·취소 직후 앱 DB 기록 실패, 웹훅 지연·중복·재전송, 주문과 PG의 상태 차이를 대조한다. 외부에서 부분 취소가 발생한 경우 현재 웹훅 처리기는 이를 반영하지 않으므로 PG 거래 기록을 확인할 담당자와 처리 기준을 정해야 한다. [토스 웹훅 이벤트](https://docs.tosspayments.com/reference/using-api/webhook-events)

## 실제 Google OAuth 후속 검증

- 기준 소스는 `b60e7c1`이다. 기존 무료 시험 프로젝트 `BibleNote-PR23-Preflight`(`fsqejppktravkgcqcdkx`)의 공개 키만 사용하여 이 PC의 `localhost`에 앱을 띄웠다. Chromium에서 원래 로그인 버튼이 해당 프로젝트의 승인 엔드포인트로 요청하며, `redirect_to`와 S256 PKCE를 정확히 구성하는 것을 확인했다. 실제 Supabase의 승인 엔드포인트는 Google 비활성으로 HTTP 400을 반환했다. Google 동의·콜백·앱 세션은 **HOLD**다.
- 시작 시 Auth 사용자·세션·초대·관리자·연구 행·Storage 객체는 각각 0, 앱의 `signup_enabled`는 `false`였다. Supabase Auth 자체의 신규 가입 설정은 허용 상태였으며, BibleNote 가입은 DB의 초대 검사로 제어된다. 이번 설정 준비 동안 시험 계정이나 자료를 생성하지 않았다.

### Captain 설정 화면

| 화면 | 설정 |
| --- | --- |
| Google Auth Platform → Branding | 비운영 Google 프로젝트에서 시험 앱 이름과 사용자 지원 이메일, 개발자 연락처를 지정한다. |
| Google Auth Platform → Audience | `External` 및 `Testing`을 선택하고, 실험에 사용할 Google 계정 A와 B를 모두 `Test users`에 등록한다. B는 첫 시도에서 BibleNote 앱 내부 초대만 받지 않은 상태여야 한다. |
| Google Auth Platform → Data Access | `openid`, `https://www.googleapis.com/auth/userinfo.email`, `https://www.googleapis.com/auth/userinfo.profile`만 사용한다. |
| Google Auth Platform → Clients → Create client | `Web application`. Authorized JavaScript origins는 `http://localhost:4173`. Authorized redirect URIs는 `https://fsqejppktravkgcqcdkx.supabase.co/auth/v1/callback`이다. |
| 시험 Supabase → Authentication → Providers → Google | Google 제공자를 켜고 Client ID와 Client Secret을 콘솔 사이에서 직접 옮겨 저장한다. 비밀키는 시험 Supabase의 Google 설정에만 입력한다. |
| 시험 Supabase → Authentication → URL Configuration | Site URL과 Redirect URLs에 `http://localhost:4173/biblenote/`를 설정한다. 로컬 앱은 `http://localhost:4173/biblenote/?sync=preview`에서 열고 **설정 → 개인 클라우드 동기화 → Google 로 로그인**을 사용한다. |

[Google 동의 화면](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Google 클라이언트 설정](https://developers.google.com/workspace/guides/create-credentials) · [Supabase Google 설정](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Supabase 앱 복귀 주소 설정](https://supabase.com/docs/guides/auth/redirect-urls)

### 설정 완료 후 실행할 검증

1. 시험 프로젝트에서만 초대 가능 시간을 열고 A만 초대한다. Google 동의 화면을 통과한 B의 첫 시도가 앱 초대에서 차단되는지 확인한다. Auth 계정·세션과 허용 목록이 추가되지 않았음을 확인한다. A는 초대를 한 번 사용해 가입하고 FREE 상태를 확인한다.
2. A를 시험 ADMIN으로 지정하고 B를 초대한 뒤, B는 독립 브라우저 프로필에서 가입한다. B는 일반 멤버로 유지한다. 두 계정의 실제 OAuth 세션으로 관리자 화면·RPC 접근과 해당 계정의 이용 상태를 확인한다. 한 계정에서 FREE, TRIAL, 기간 만료, PREMIUM 갱신을 차례로 확인한다.
3. 각 계정에 서로 다른 합성 노트와 합성 PNG 한 개씩을 만들고 동기화한다. 양쪽의 독립된 세션에서 상대 자료가 보이지 않는지 확인하고, 이미지 바이트와 연구 기록 소유자 집계를 대조한다.
4. A의 로그아웃과 같은 계정 재로그인을 확인한다. A 자료가 남은 전용 시험 프로필에서 B로 로그인해 계정 변경 경고를 확인하고 **로그아웃 (아무것도 보내지 않음)**을 선택한다. B의 클라우드 자료·이미지가 이전과 같은지 확인한다.
5. 신규 가입을 닫고 시험용 브라우저에서 로그아웃한다. 남은 합성 이미지는 Storage API를 통해 먼저 정리한다. 시험에 사용한 계정의 Auth·세션·권한·초대·합성 기록과 로컬 시험 프로필을 정리한 뒤 수량만 확인한다. Google의 비밀번호·비밀키·인증 코드·세션 토큰은 결과에 남기지 않는다.

## 운영 절차

| 업무 | 절차 |
| --- | --- |
| 신규 회원 초대 | 승인된 이메일과 만료 시각을 관리자 화면에 등록한다. 사용자는 해당 Google 계정으로 로그인한다. FREE 상태와 초대 소진을 확인한다. |
| 체험 회원 등록 | 관리자 화면에서 TRIAL, 종료 시각과 계정 한도를 입력한다. 기기의 동기화 동의를 확인한다. |
| 유료 회원 전환 | 결제 기능 승인 후 서버 주문 금액, 승인 상태, 이용 종료 시각을 대조한다. 내부 시험의 수동 부여는 승인된 관리자 권한으로 기록한다. |
| 구독 갱신 | 현재 코드의 갱신은 기간권 추가 구매 또는 관리자 승인에 의한 기간 조정이다. 갱신 뒤 보존했던 판 번호와 미전송 작업을 다시 확인한다. 자동 청구는 후속 결정이다. |
| 구독 취소 | 미결제 주문은 결제 내역에서 취소한다. 결제된 기간권의 기간 종료, 접근권 회수, 환불 조건은 승인된 정책에 따라 처리한다. |
| 환불 | 주문과 PG 상태를 대조하고 전체 취소 후 주문 상태와 남은 이용 기간을 확인한다. 부분 환불은 현재 구현 범위 밖이며 정책과 처리 방식을 확정하기 전 보류한다. |
| 저장 용량 초과 | 사용자별 텍스트·그림·파일 한도와 프로젝트 한도를 대조한다. 기기 자료를 내보내고 불필요한 서버 자료를 승인된 절차로 정리하거나 한도를 재설정한 뒤 다시 시도한다. |
| 계정 탈퇴 | 본인 확인, 자료 내보내기, 세션 회수와 가입 허용 해제를 먼저 한다. 보존 대상 주문과 파일 정리 범위를 확정한 후 권한 있는 운영자가 Storage API·DB·Auth를 순서대로 처리하고 감사 기록을 남긴다. 앱의 클라우드 자료 삭제와 Auth 계정 탈퇴는 별도 절차다. |
| 연구 자료 내보내기 | 기기 전체 JSON 백업과 클라우드 JSON 내보내기 범위를 확인한다. 필요한 비공개 이미지를 내려받고 새 브라우저에서 본문과 이미지를 대조한다. |
| 장애 복구 | 로컬 작업과 백업을 우선 안내한다. 신규 쓰기와 결제를 필요 범위만 중단한 뒤 복구 절차에 따라 검증하고, 동기화 재개 및 주문 상태 일치를 확인한다. |

## 비용과 Captain 결정

- 시험 Supabase 조직은 Free다. 공개 한도는 DB 500 MB, 파일 1 GB, 전송 5 GB와 캐시 전송 5 GB다. Free는 자동 백업이 없다. 앱 논리 한도인 텍스트 300 MiB와 그림 900 MiB의 실제 여유는 DB 인덱스, 다른 버킷, 전송량을 포함해 관측한다. Pro 공개가는 월 25달러부터이며 사용량과 보존 기능은 별도 산정한다. [Supabase 요금](https://supabase.com/pricing)
- 판매 후보는 기기 기본 기능 무료, 승인 사용자의 한시 체험, 선택형 수동 기간권이다. 비교용 가격 가정은 30일 4,900원과 365일 49,000원이다. 저장·전송·복구·고객 대응과 PG 비용을 대입해 검토할 수 있으며, DB 가격은 미정 상태다. 약관 후보는 자료 보존·접근, 수동 갱신, 탈퇴 시 처리 기한을 다룬다. 환불 후보는 전체 환불 조건과 처리 기한, 부분 환불 필요 시 별도 처리 절차를 다룬다. 계약 수수료·부가 비용·정산 주기·환불 비용은 상점 계약서에서 확정한다.
- Captain 결정 항목은 격리 Google OAuth 및 시험 계정 접근, 토스 테스트 상점 및 키 접근, 백업·복구 목표와 운영 리허설, 최초 운영 ADMIN, 판매 가격·약관·환불 정책, `main` 병합·운영 DB·배포·실결제·공개 전환이다. 각 변경의 승인은 개별적으로 기록한다.
