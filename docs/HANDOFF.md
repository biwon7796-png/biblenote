# BibleNote 작업 인수인계 기록

다음 작업자(사람 또는 AI)가 이 파일만 읽고 이어서 할 수 있도록 남긴다. 운영 배포는 Captain 승인 후에만 한다.

> **현재 상태 (2026-12-05): PR #28 · #29 병합·운영 배포 완료 — 기존 제품 안정화 마무리.** 운영 main `8f13afc`(소스 트리 `6336a07` = 통합 시험한 트리와 같음). 아래 6-4절 참조.
>
> 이전 상태 (2026-12-02): PR #8~#11 병합·운영 배포 완료. 운영 main `c6bb3e0`(소스 트리 = 시험한 `2a7d67f`), 운영 번들 `index-HUHe44h4.js`.

## 1. 기준점

| 항목 | 값 |
|---|---|
| 운영 `main` | `31f29f2` (PR #7 통합 연구 서재 배포, 운영 221/221) |
| 운영 주소 | https://biwon7796-png.github.io/biblenote/ |
| 이번 작업 | PR A → B → C → D (#8 → #9 → #10 → #11) 순서대로 병합·운영 배포 완료 |

### Codex 작업 확인 결과

`git fetch --all` · `git branch -avv` · `git worktree list` · `git log --all` · `git reflog --all` 로 확인한 범위 안에는 Codex 가 만든 브랜치·worktree·커밋·미푸시 변경이 **없었다**. 원격에는 main · claude/library · claude/sermon-prep · claude/wonderful-mccarthy-fqgsnp 만 있었다. 인수인계 문서에 적힌 “PR A 222/222” 기준점은 이 저장소의 `claude/selection-ux`(PR A) 작업과 일치한다. Codex 실행 환경에 별도 커밋이 남아 있다면 그 브랜치를 푸시하거나 patch/diff 를 받아야 대조할 수 있다. **접근하지 못한 Codex 작업은 복구하지 않았고, 복구했다고 보지 않는다.**

## 2. 브랜치 · PR · 쌓은 순서

| PR | 브랜치 | 기준(base) | 내용 |
|---|---|---|---|
| [#8](https://github.com/biwon7796-png/biblenote/pull/8) A | `claude/selection-ux` | `main` | 여러 절 선택·해제 공통화, 범위 단추, 강단 빈 막대, PDF 도구막대 고정, 서비스 워커 검증 스크립트 |
| [#9](https://github.com/biwon7796-png/biblenote/pull/9) B | `claude/bible-explore` | `claude/selection-ux` | 오프라인 성구 검색, 탐구 메뉴, 대한성서공회 ‘다른 번역본’ |
| [#10](https://github.com/biwon7796-png/biblenote/pull/10) C | `claude/help-guide` | `claude/bible-explore` | 사용 안내 (처음 안내 · 화면별 말풍선 · 도움말) |
| [#11](https://github.com/biwon7796-png/biblenote/pull/11) D | `claude/sermon-print` | `claude/help-guide` | 설교 인쇄 개선 · 최종 통합 QA · 이 문서 |

병합: #8 `03351d4` → #9 `859d394` → #10 `93bbe96` → #11 `c6bb3e0` (각 병합 전 다음 PR 의 base 를 main 으로 바꿈, merge commit, force push 없음). 원격 브랜치는 지우지 않았다.

## 3. 기능 상태

COMPLETE = 구현 + 자동 시험 + 실제 브라우저 확인. HOLD = 의도적으로 하지 않음(사유 기재).

### PR A
| 기능 | 상태 |
|---|---|
| Shift 다중 선택 · 해제 · 역방향 · 끌기 | COMPLETE (`tests/selection.cjs`) |
| 기존 연구 범위 변경(취소 시 원래대로) | COMPLETE |
| PDF 뷰어 도구막대 고정 | COMPLETE (`tests/library.cjs`) |
| 강단 보기 빈 강조 막대 | COMPLETE |
| 서비스 워커 검증 스크립트 개선 | COMPLETE (`tests/sw-update.cjs`, main→각 빌드 11/11) |

### PR B
| 기능 | 상태 |
|---|---|
| 개역한글 전체 오프라인 검색 · 낱말/문장/여러 낱말 · 주소/약칭 · 구약/신약/책 · 이동 · 연구/설교 연결 | COMPLETE (`tests/explore.cjs`) |
| 개인 주제 성구사전 (서재 ‘주제 성구’) | COMPLETE |
| 탐구 메뉴 · 구글 · AI 질문(복사만) · 서재 조회 · 예술/역사 링크 | COMPLETE |
| 대한성서공회 ‘다른 번역본’: 공식 페이지 열기 + 성경 주소 복사 | COMPLETE |
| 대한성서공회 장 단위 직접 연결 · 66권 식별자 검증 | **HOLD** — 이 개발 환경에서 bible.bskorea.or.kr / www.bskorea.or.kr 접속 불가(프록시 차단·DNS 실패)로 URL 규칙을 확인하지 못함. 확인 전에는 추측 주소를 넣지 않는다 |
| 관주·원어 대응 데이터 | HOLD — 이용 허락 확인된 자료 없음 |

### PR C
| 기능 | 상태 |
|---|---|
| 처음 안내 · 화면별 말풍선 · 툴팁 · 도움말 메뉴 · 다시 보기 · 자동 켜기/끄기 · 기록 초기화 · 모바일 · 오프라인 · 기존 사용자 보존 | COMPLETE (`tests/guide.cjs`) |

### PR D
| 기능 | 상태 |
|---|---|
| A4 · B5 ISO · B5 JIS · A5 · 방향 · 여백 | COMPLETE (실제 PDF 용지·여백 측정) |
| 글꼴 · 크기 · 줄 간격 · 문단 간격 · 컬러/흑백 · 제목/본문/날짜 · 쪽 번호 | COMPLETE |
| 프리셋 3종(일반 A4 12pt 160% · B5 강단 B5 JIS 16pt 180% · 큰 글씨 A4 20pt 180%) · 수정 가능 | COMPLETE |
| 실제 크기 미리보기 · 쪽 나눔 안내선 · 예상 쪽 수 | COMPLETE (PDF 쪽 수와 ±1) |
| 마지막 설정 기억 | COMPLETE |
| 조판: 쪽 끝 소제목 없음 · 빈 쪽 없음 · 편집 단추/카드 제외 · 히브리어/헬라어 글꼴 포함 · 원본 설교 불변 | COMPLETE (`tests/sermon-print.cjs`, PDF 는 `.test-output/print/`, 쪽 이미지는 `docs/screenshots/print/`) |

### 계속 HOLD (이번에 확장하지 않음)
실제 WORBS 원본 반입 · 실제 OCR 파이프라인 · 권한 미확인 성구사전/원어 자료 · 저작권 서적 공개 배포 · 별도 AI API/자체 AI · 의미 기반 검색.

## 4. 시험

```bash
npm ci
BASE_PATH=/biblenote/ npx vite build
BASE_PATH=/biblenote/ npx vite preview --port 4173 --strictPort
```

다른 창에서 (각 줄 따로):

```bash
for t in e2e editor marks research sermon library selection explore guide sermon-print editor-format tts research-paste orig-fonts visual-qa images ai-import; do APP_URL=http://localhost:4173/biblenote/ node tests/$t.cjs | tail -1; done
```

- 서비스 워커 업그레이드: 이전 빌드를 띄우고 `node tests/sw-update.cjs before <폴더>` → 같은 주소에 새 빌드 → `node tests/sw-update.cjs after <폴더>`.
- `sermon-print` 는 poppler(pdfinfo·pdftotext·pdffonts·pdftoppm)와 Python PIL 이 필요하다.
- 기존 시험은 `tests/_noguide.cjs` 로 자동 안내를 끈다(앱 저장 설정은 그대로).
- 무거운 시험을 동시에 여러 개 돌리면 시간에 민감한 확인(예: 설교 자동 저장 직후 새로고침)이 가끔 실패한다 → 하나씩 다시 돌려 확인.

### 결과 (같은 빌드에서)
- PR A 빌드: 235/235
- PR B 빌드: 258/258
- PR C 빌드: 272/272
- 최종(D) 빌드 (`index-HUHe44h4.js`, A+B+C+D 전체): **327/327**

## 최종 통합 QA (같은 빌드 하나에서)

| 시험 | 결과 | 다루는 범위 |
|---|---|---|
| e2e | 32/32 | 성경 읽기 · 밑줄·형광펜·필기 · 백업/복원 · PWA 오프라인 · 모바일 |
| editor | 29/29 | 연구 노트 편집기 · 한글 IME · 히브리어/헬라어 · 백업 |
| marks | 27/27 | 밑줄·형광펜·필기 세부 |
| research | 42/42 | 연구 모드 · 여러 절 연결 · 주석 모드 · 인쇄 · 백업 |
| sermon | 55/55 | 설교 준비 · 강단 보기 · 내보내기 · 출처 |
| library | 36/36 | 통합 연구 서재 · PDF · DOCX · OCR 색인 · 권리 |
| selection | 14/14 | 다중 절 선택·해제 (PR A) |
| explore | 23/23 | 성구 검색 · 탐구 메뉴 · 대한성서공회 · 외부 요청 0 (PR B) |
| guide | 14/14 | 사용 안내 (PR C) |
| sermon-print | 11/11 | 실제 PDF: 용지 4종 · 여백 · 쪽 나눔 · 히브리어/헬라어 글꼴 · 흑백 (PR D) |
| visual-qa | 44/44 | 320 · 390 · 태블릿 820 · 데스크톱 1440 화면 10종, 가로 넘침 0, 콘솔 오류 0 (`docs/screenshots/final/`) |
| sw-update | 11/11 | 운영 main(`index-DrJoOd-D`) → 최종 빌드: 서비스 워커 교체 · IndexedDB 4개 저장소 완전 일치(연구·설교·설정) · 오프라인 |

보안·저작권 정적 점검(최종 빌드): API 키·토큰 없음 · 자동 외부 요청 없음(사용자가 누르는 링크만: Google·STEP·Bible Hub·말씀의 숲·AI 사이트·대한성서공회) · 성경 본문은 개역한글판(저작재산권 만료)만 포함.

## 5. 운영 배포 결과 (2026-12-02)

- 배포: GitHub Actions `Deploy to GitHub Pages` — #8 실행 성공, #9·#10 실행은 배포 정책(concurrency)에 따라 자동 취소, 최종 `c6bb3e0` 실행 성공. 운영 진입 번들 `index-HUHe44h4.js`.
- 같은 빌드의 로컬 결과 재사용: 327/327 (11개 시험).
- 운영 주소에서 다시 확인: e2e 32/32 (PWA 오프라인·A5 PDF) · selection 14/14 · explore 23/23 (오프라인 검색·대한성서공회·외부 요청 0) · guide 14/14 · sermon-print 11/11 (A4·B5 ISO·B5 JIS·A5 실제 PDF, B5 강단용 프리셋) · visual-qa 44/44 (320·390·태블릿·데스크톱).
- 이전 운영 버전에서의 업그레이드 (PR #7 시험 때 만든 격리 프로필, 합성 자료: 밑줄 3 · 필기 1 · 연구 5 · 설교 1): 운영 사이트에서 서비스 워커가 `index-DrJoOd-D` → `index-HUHe44h4` 로 교체, 밑줄·필기·연구·설교 기록 완전 일치, 오프라인 실행 정상. 설정에는 기존 값이 모두 그대로이고 새 항목 `guide`(기존 사용자 → 자동 안내 없음) 하나만 더해짐 (의도한 동작, 시험 스크립트는 완전 일치를 요구해 이 항목을 차이로 표시).
- 운영에서 시험 코드 결함 1건 수정: `tests/explore.cjs` 가 앱 자신의 주소(github.io)를 외부 요청으로 셌음 → 앱 주소를 내부로 처리 (앱 코드 변경 없음).

## 6. 남은 HOLD · 미검증

- 대한성서공회 장 단위 직접 이동 URL · 66권 식별자 (사이트 접속 불가로 미검증 → 공식 첫 화면 + 주소 복사로 대체 운영)
- 이용 권한 미확인 관주·원어 대응 데이터 · 실제 WORBS 원본 반입 · 실제 OCR 파이프라인 · 의미 기반 검색 · 별도 AI API
- Codex 작업: 이 환경에서 접근 불가 — 발견되면 현재 main 과 파일별로 비교해 유효한 순증가분만 반영
- 말씀의 숲(art-bible·성경문학지도) 링크의 실제 접속 확인 (프록시 차단, 주소 규칙만 확인)

## 6-1. 연구 노트 이미지 · 다이어그램 (브랜치 `claude/busy-fermat-o7hs7p`, 운영 배포 전)

설계 · 원인 분석 · 보안 · 검증: [docs/IMAGES.md](IMAGES.md). Supabase 동기화(PR #16)와 별개의 PR — 그림은 `img:` 키라 동기화 대상이 아니며 이 기기에만 저장(클라우드 그림 동기화는 HOLD, 별도 승인).

main(동기화 #16 · #18) 병합 · 도구 모음 사진 아이콘 추가 뒤 최종 빌드에서:

| 시험 | 결과 |
|---|---|
| e2e · editor · marks · research · sermon · library · selection · explore · guide · sermon-print · editor-format · tts · research-paste · orig-fonts · visual-qa | 32 · 29 · 27 · 42 · 55 · 36 · 14 · 23 · 14 · 11 · 19 · 21 · 23 · 11 · 44 = **401/401** |
| images (iPhone 13 · iPhone SE · iPad 사진 아이콘 포함) | **35/35** |
| sync (가짜 Supabase · 3기기) | **21/21** |
| sw-update: 운영과 같은 빌드(`index-Doqzm6vK`, 합성 밑줄 1 · 필기 1 · 연구 1 · 설교 1) → 이 빌드(`index-ChTBz1lZ`, 운영 Supabase 공개값으로 빌드) | **11/11** — IndexedDB 완전 일치 · 오프라인 |

미검증: ChatGPT 화면의 실제 클립보드(이 환경에서 접속 불가 — 실제 Mermaid SVG + 모의 글자로 검증), 실기기 Safari HEIC.

## 6-2. 그림(이미지) 클라우드 동기화 (PR #21 · 2026-12-03 실제 프로젝트에 0005 적용)

설계 · 용량 · 보안: [docs/SYNC.md 9절](SYNC.md). 새 시스템 없이 기존 동기화(기록 · 판 번호 · 삭제 표시 · 허용 목록)와 기존 그림 저장소(`img:`)를 이어 붙임.

- 새 파일: `supabase/migrations/0005_bn_images.sql`(실제 프로젝트에 `bn_images` 로 적용), `supabase/migrations/0004_bn_block_new_signups.sql`(이미 적용된 새 계정 막기 기록 — PR #19 와 같은 내용), `src/sync/imageSync.ts`, `src/sync/imageIndex.ts`, `tests/image-sync.cjs`, `tests/sql/storage-rls-check.sql`
- 고친 파일: `src/sync/engine.ts`(그림 정보 받기 · `seen` · 동기화 중 바뀐 설정을 덮어쓰지 않음), `src/sync/client.ts`(인증 Storage 요청), `src/sync/useSync.ts`, `src/components/SyncSection.tsx`, `src/editor/images.ts`(없는 그림 이유), `src/editor/image-node.ts`, `src/editor/RichEditor.tsx`(열려 있는 연구 노트가 동기화로 바뀌면 — 쓰는 중이 아닐 때 — 새 내용으로), `tests/sync-fake-server.cjs`(Storage 흉내)
- 함께 고친 기존 문제 두 가지: (1) 동기화가 끝날 때 그사이 사용자가 바꾼 설정(자동 · 설교 범위)을 옛 값으로 덮어쓸 수 있던 것 (2) 연구 노트 창이 열린 채로 다른 기기 수정이 들어오면 창을 다시 열 때까지 옛 내용이 보이던 것.

- 운영 배포 (2026-12-03, PR #21 병합 · GitHub Pages): 운영 사이트 회귀 401/401 · images 35/35 · 운영 그림 동기화 확인 18/18 (로그인 · 동의 전 Supabase 요청 0, 기본 꺼짐). 실제 로그인 계정 E2E 는 새 계정 막기 유지로 HOLD — Captain 실제 기기 확인 순서는 [SYNC.md 9절](SYNC.md).

## 6-3. AI 답변 가져오기 서식 보존 (성경 탐구 → AI 연구 질문 → ‘새 연구 노트로 기록’)

- 원인: AI 답변 칸이 일반 글 상자(`<textarea>`)라 붙여넣는 순간 HTML 서식이 사라지고, 기록할 때 줄마다 인용 문단으로 다시 만들었다 → 노트를 열어 다시 붙여넣어야 서식이 나왔다.
- 고침: AI 답변 칸을 연구 노트와 **같은 편집기**(`RichEditor`)로 바꿈 — 붙여넣기(`paste.ts` 정제 · Markdown 변환) · 그림 · Mermaid(`media.ts`) · 붙여넣기 방식 단추 4개(원본 서식 · 연구 노트 서식 · 서식 맞추기 · 텍스트만)를 그대로 쓴다. 새 붙여넣기 엔진 없음.
  - `RichEditor` 에 선택 속성 2개: `pasteMode`(붙여넣을 때 처음 방식 — AI 칸은 ‘연구 노트 서식’, 연구 노트는 지금처럼 ‘원본 서식’), `label`(편집 영역 이름).
  - 칸 자체가 미리보기 — 기록 전에 연구 노트에 들어갈 모습을 보고 방식을 바꿀 수 있다.
  - 기록: 질문 · ‘AI 답변 — 서비스, 날짜 · 검증되지 않은 참고 자료’ 머리글 · **답변 HTML 그대로** · 구분선 · ‘나의 정리’. 제목 · 성구 연결 · 태그(‘AI 답변(검증 필요)’)는 전과 같다. 저장 전 `sanitizeRich` 로 저장 형식에 맞춘다.
  - 함께 고침(두 경로 공통): 원본 문서의 `<figure><img><figcaption>` 캡션이 그림 캡션이 되지 않고 따로 문단으로 남던 것 → 그림 캡션으로 (`media.ts takeCaption`).
- 시험: `tests/ai-import.cjs`(새) — 모의 ChatGPT · Claude(Markdown) · Gemini · Mermaid · 그림+캡션 답변을 AI 칸으로 기록한 결과와 연구 노트에 직접 붙여넣은 결과가 같은 방식에서 **HTML 이 글자 하나까지 같음**(4가지 방식) · 제목/성구/태그 · 새로고침 · 백업/복원 · 휴대폰. `tests/image-sync.cjs` 에 AI 답변 노트 → 휴대폰 동기화 1건. `tests/explore.cjs` 는 AI 답변 입력을 새 편집기로.

## 6-4. 안정화 배포 (2026-12-05) — PR #28 결함 수정 3건 · PR #29 설교 작업실 편집 단추

Captain 승인 조건: 통합 회귀 16종 모두 통과 · 실패하거나 운영에서 중대한 문제가 나오면 다음 단계로 가지 않음. Cloud 마이그레이션 · 결제 · 신규 가입 정책은 바꾸지 않음. PR #23 · #25 · #27 제외.

**통합 시험 (main `20ae18d` + #29 `736ded5` + #28 `76d659e`, 충돌 없음 · 트리 `6336a07`)** — `tsc -b` · `vite build` 통과, 16종 463/463:
sermon-edit 84 · sermon 55 · sermon-print 11 · theme 15 · editor-format 19 · research-paste 23 · research 42 · editor 29 · chatgpt-diagram 15 · ai-import 15 · images 35 · marks 27 · selection 14 · e2e 32 · sync 23 · image-sync 24. (추가: library 36/36.)
- 시험 환경 실수 2건(코드 결함 아님, 다시 돌려 통과): marks 는 백그라운드 시간 제한으로 브라우저가 강제 종료되어 중단 → 다시 27/27. sync · image-sync 는 4180 미리보기 서버를 `BASE_PATH=/biblenote/` 없이 띄워 스크립트가 404 → 고쳐 띄운 뒤 23/23 · 24/24.

**병합 순서** — 계획은 #29 → #28 이었으나, #28 은 04:21 UTC 저장소 소유자가 먼저 병합(`e2dd9d7`)·배포(성공). 이어 main 이 #29 브랜치에 합쳐져(`65bc2c6`) 그 트리가 통합 시험한 `6336a07` 과 **완전히 같음**을 확인한 뒤 #29 를 그 커밋에 고정해 병합 → `8f13afc`, GitHub Pages 배포 성공.

**운영 검증 (https://biwon7796-png.github.io/biblenote/ · 새 격리 프로필 · 합성 자료만)**
- 운영 번들에 #29(‘주본문 정하기’ · ‘관련 본문 더하기’ · ‘성구 자료 담기’)와 #28(표를 감싼 div 정제) 코드가 들어 있음.
- 운영 사이트 대상 회귀: sermon-edit 84/84 · sermon 55/55 · theme 15/15 · research-paste 23/23 · editor-format 19/19 · e2e 32/32 · library 36/36.
- `tests/live-smoke.cjs` 17/17: PC 에서 `?sync=preview` 로 연 주소가 주소창에 남고, 그 주소로 연 iPhone · Pixel · iPad 의 설정에 ‘개인 클라우드 동기화’ 가 ‘표시’ 다음에 보임 · Google 로그인 단추 · 로그인 전 외부 요청 0 · 콘솔 오류 0 · 매개변수 없는 주소는 숨김 · PWA 서비스 워커 활성 · 오프라인 재실행.
- 업데이트 시 기존 자료 보존 (`tests/sw-update.cjs`, 같은 주소 같은 프로필): 배포 전 main `20ae18d` 빌드에 합성 밑줄 · 메모 · 연구 노트(표 포함) · 설교를 넣고 → 배포본 `8f13afc` 빌드로 교체 → 2/2 + 11/11. 새 서비스 워커 활성화 · 이전 진입 번들 캐시에서 제거 · IndexedDB v1 그대로 · 4개 저장소 기록 완전 일치 · 오프라인에서 새 버전 · 콘솔 오류 0.

**미검증 (그대로 유지)**: 실제 태블릿 · 실제 모바일 한글 키보드 입력 · 실제 Google 로그인 계정으로 운영 동기화 왕복(새 계정 막기 유지, [SYNC.md 9절](SYNC.md)).

## 7. 다음 할 일

기존 제품 안정화 완료 (6-4절). 다음 개발: Open Lifetime Knowledge Binder Stage 1 아이디어 노트 — 별도 브랜치에서, 기존 구현 자산(RichEditor · paste/Markdown · 연구 노트 저장 · 인쇄/내보내기)을 먼저 재사용. 아이디어 노트 운영 배포는 별도 Captain 승인. 제외 유지: PR #23 · #25 · #27(Cloud · 결제).

새 작업은 최신 main 에서 새 브랜치로 시작하고, 운영 배포 전 이 문서 4절의 시험을 같은 빌드에서 돌린다.
