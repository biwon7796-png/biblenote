# BibleNote 작업 인수인계 기록

다음 작업자(사람 또는 AI)가 이 파일만 읽고 이어서 할 수 있도록 남긴다. 운영 배포는 Captain 승인 후에만 한다.

> **진행 중 (2026-12-24): 「Obsidian 저장」 — JUDE-STUDIO-OBSIDIAN-BRIDGE-01, 미병합 · 미배포.** 주석 작업실의 연구 · 개인 주석과 연구 편집기 ⋯ 메뉴에 단추. 규격과 남은 확인: `docs/obsidian/BRIDGE-SPEC-1.0.md`. 시험: `npm run test:obsidian-unit`, `npm run test:obsidian`.

> **현재 상태 (2026-12-06): Binder Stage 5 CLOSED · 정상 운영 및 유지보수.** PR #48 배포 커밋 `2424b1e`, 운영 번들 `index-BeE536px.js`. 운영 검증과 후속 항목은 6-11-1절 참조.

> **이전 기준점 (2026-12-05): PR #33(연구 기록 · 일반 사용자 연구 환경) 병합 · 운영 배포 완료 — 정상 운영 단계.** 운영 main `263027b`(소스 트리 = 시험한 `856eca0`), 운영 번들 `index-DbjbH73O.js`. 아래 6-5절 참조. (이전 기준점 기록은 그대로 둔다.)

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

- 성경문학지도 제목: `node tests/litmap-data.cjs` (브라우저 없음) · `APP_URL=… node tests/litmap.cjs` (1,189장 전부 넘김, 약 5분). 6-12절 · `docs/LITMAP.md`.
- 통합 내보내기: `APP_URL=… node tests/binder-export.cjs` (python-docx · LibreOffice `soffice` · poppler 필요).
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

## 6-4. 아이디어 노트 Stage 1 (Open Lifetime Knowledge Binder · PR #31 · 2026-12-05 운영 반영)

설계 · 단계 · 저장 구조 검토: [docs/BINDER-PLAN.md](BINDER-PLAN.md). 선행: 설교 작업실 결함 PR #28 · #29 운영 반영 (설교 작업실 운영 시험 36/36).

- 범위: 성경 본문 연결을 강제하지 않는 자유 노트 — 서식 본문(기존 `RichEditor`) · 태그 · 관련 본문 여러 곳 · 외부 링크(Notion 표시, http(s) 만) · 출처 종류 · 저자/AI · 출처 · 연구 날짜. 설교 자료함 ‘+ 아이디어’ · ‘설교 자료로 담기’(출처 `idea`). JSON 백업 `data.ideas`.
- 저장: IndexedDB `meta` 의 `idea:`(머리) / `ideab:`(본문) — **DB 버전 그대로**. 저장 · 삭제 · 복원 병합 · 노트 열기 · 백업 읽기 모두 한 트랜잭션 (머리와 본문이 어긋나지 않음).
- 운영 반영 직전 최종 확인에서 고친 것:
  - 노트 열기 · 백업이 머리와 본문을 다른 트랜잭션으로 읽던 것 → 한 읽기 트랜잭션.
  - 저장 실패(디스크 · 브라우저 오류) 때 아무 표시 없던 것 → 노트 아래 ‘이 기기에 저장하지 못했습니다 · 다시 시도 중’, 내용은 메모리에 두고 3초 뒤 다시 저장.
  - 복원 도중 실패 → 전체 취소(아무것도 쓰지 않음) + ‘복원하지 못했습니다 — 이 기기의 자료는 바뀌지 않았습니다’ (처리되지 않은 AbortError 없음).
  - 클라우드 그림 정리 후보 계산에 아이디어 노트 그림을 ‘쓰는 중’으로 포함 (올리지는 않음 — 아이디어 동기화는 4단계).
  - 휴대폰 위쪽 막대: 전구 단추가 늘어도 장 제목이 잘리지 않게 단추 폭 조정 (320 · 390px, 기존 guide 시험이 잡음).
- 시험(최종 빌드): `tests/ideas.cjs` **35/35** (그림 노트 백업 · 복원 크기 · 표시 동일, 저장 · 복원 중 실패 주입 → 반쪽 기록 0, 1만 건) · 기존 20종 **565/565** · sync 23/23 · image-sync 24/24 (가짜 서버, 외부 요청 0) · 운영 main(`index-DxFGCyOq`) → 새 빌드 서비스 워커 업그레이드 **11/11** (합성 연구 노트 · 설교 · 설정 IndexedDB 완전 일치 · 오프라인).
- 운영 배포: PR #31 병합 `aa9d22d` · GitHub Pages 성공 · 운영 진입 번들 `index-CQdI9Lm_.js`.
- 운영 주소 확인 (격리 브라우저 프로필 · 합성 자료만): ideas **35/35** (작성 · 편집 · 검색 · 설교 자료 연결 · 백업 · 복원 · 오프라인 · 그림 · 1만 건: 화면 열기 820ms · 본문 검색 898ms) · e2e 32 · sermon-edit 84 · sermon 55 · selection 14 · guide 14 · visual-qa 44 · research-paste 23 · images 35 · library 36 — 외부 요청 0.
  - library 는 첫 실행에서 1건 실패 → 재실행 2회 통과. 원인: 시험의 `restore()` 가 앞 복원의 ‘복원했습니다’ 알림을 이번 결과로 착각(느린 운영 서버에서만 드러나는 시험 코드 경쟁). 앞 알림이 사라질 때까지 기다리게 고침 — 앱 코드 변경 없음, 로컬 · 운영 36/36.
- 바꾸지 않은 것: 운영 DB · 결제 · 가입 정책. 아이디어 노트 클라우드 동기화(Option A, 마이그레이션 0006)는 **Stage 4 까지 보류** — 화면에 ‘이 기기에 저장 · 백업에 포함 · 기기 간 동기화는 준비 중’.
- HOLD 유지: 실제 태블릿 · 휴대폰 한글 입력(IME) 검증 (브라우저 모의 시험만 함 — 실기기 검증으로 판정하지 않음).
- 남은 위험: 예전 판 앱은 설교 자료 출처 `idea` 표시를 모름(자료 글은 남음, 자동 갱신 뒤 해소).
- Codex 인터랙티브 목업은 별도 UX 탐색 자산 — 이 작업에 통합하지 않음.

## 6-5. 연구 기록 · 일반 사용자 중심 연구 환경 (PR #33 · 2026-12-05 운영 반영)

원칙: **연구 방법은 자유롭게, 지식의 축적 구조는 체계적으로.** WORBS · BICS · Book Profile · 유대교 연구 없이도 쓰는 범용 연구 환경. 1단계는 Codex 연구 기록 작업(`codex/research-history` @ 919b7cb) 인수, 2단계는 일반 사용자 기능이다.

- **연구 기록 패널**(Codex 인수, `ResearchHistory.tsx`)
  - 구성: 연구 성장 타임라인 · 장 개요와 문학 단위 · 정경 연결 · 장별 연구 현황 · 연구 유형 권장 태그.
  - 보완: 태그를 연구 유형 순서대로 정렬. 문학 단위 범위 `a:b`를 끝 절까지 해석.
- **A. 장 개요 직접 작성**(`ChapterOutline.tsx`)
  - 입력 칸: 장 개요 · 중심 메시지 · 문학 단위(순서 변경, 절 범위 검증) · 핵심 구절 · 핵심 주제 · 참고 출처.
  - 출처 구분: 개인 작성 / AI 연구 참고 / 외부 연구 자료.
  - AI 결과: 기존 붙여넣기와 가져오기를 재사용하고, 승인 상태를 이어받지 않으며 "검증됨"으로 표시하지 않는다.
  - 저장: 연구 서재 자료(`type: personal`, `source: manual`, 새 선택 필드 `origin`).
  - 전문 승인 자료 표시는 그대로이며, 직접 쓴 개요와 서로 덮어쓰지 않는다.
- **B. 관련 본문 직접 연결**(`PassageLinks.tsx`, `src/lib/passageLinks.ts`)
  - 관계 8종, 양쪽 본문에서 모두 보임, 이동 후 돌아오기, 수정과 삭제.
  - 중복 연결을 막는다. 삭제는 연결 기록만 지운다.
  - 저장: `meta`의 `xref:<id>`와 JSON 백업 `data.xrefs`.
  - 노트 기반 자동 연결은 그대로 둔다.
- **C. 서재 범용 분류**
  - 표시 분류 10종을 **표시층에서만** 매핑한다(`displayGroupOf`). 일괄 이전과 자동 재분류는 없다.
  - WORBS · BICS · Book Profile · 유대교 자료는 "개인 연구"로 표시한다.
  - 원래 유형 · 연구 ID · 출처 시스템 · 경로 · 해시 · 버전 · 승인 · 품질 · 공개 권한 · 태그 · 성경 범위는 보존하고, 상세 화면에 "원래 자료 유형"으로 보인다. 원래 이름으로 검색된다.
  - 등록 방식: 직접 작성 / 파일 가져오기 / 텍스트 붙여넣기 / 웹사이트 등록 / 이미지 등록.
- **저장 · 호환**
  - DB 버전은 그대로다.
  - 예전 앱은 새 필드(`origin`, `xrefs`)를 무시한다. 예전 형식 백업도 정상으로 복원된다.
  - **직접 쓴 장 개요와 관련 본문 연결은 동기화 대상이 아니다.** 서버 기록 종류를 늘리려면 운영 DB 변경이 필요하기 때문이다. 이 기기 저장과 JSON 백업으로만 보관되며, 작성 양식에 문구로 알린다.
  - `sync.cjs`에 "보내지 않음" 확인 항목을 추가했다.
- **로컬 시험 (같은 커밋 856eca0)**
  - 기존 17종 17/17 · orig-fonts 11 · sync 24 · image-sync 24 · research-history 10 · general-research **21/21**(A · B · C · 백업/복원 · 1440/820/390/320).
  - main 1f0df16에도 같은 방식으로 돌려, 원래 있던 실패가 없음을 확인했다.
- **운영 배포**
  - PR #33 병합 `263027b`, GitHub Pages 실행 47501653354 성공.
  - 운영 진입 번들: `index-CQdI9Lm_.js` → `index-DbjbH73O.js`.
- **운영 주소 확인** (격리 브라우저 프로필 · 합성 자료만, 운영 DB 쓰기 없음)
  - general-research 21 · research-history 10 · library 36 · e2e 32 · ideas 35 · sermon 55 · research 42 · selection 14 · guide 14 · explore 23 · research-paste 23 · images 35 · editor 29 · marks 27 · ai-import 15 · tts 21.
  - 합계 **432/432**, 외부 요청 0, 콘솔 오류 0.
- **운영 PWA 갱신**
  - 병합 전 운영 판에서 격리 프로필에 합성 자료를 넣었다: 연구노트 2, WORBS 자료, 직접 쓴 개요, 관련 본문 연결.
  - 배포 뒤 **11/11**: 서비스 워커 교체, IndexedDB 4개 저장소 완전 일치, 오프라인 열림.
  - 새 판에서 그 개요와 연결이 그대로 표시된다.
- **바꾸지 않은 것**: 운영 DB · Supabase 설정 · 결제 · 가입 정책.
- **후속 경미한 결함** (main에도 있던 것, 이번 변경과 무관)
  1. 연구 서재 Escape 닫기가 가끔 듣지 않는다. main에서 16회 중 4회, 8회 중 3회 재현. 시험은 닫기 버튼을 쓴다.
  2. 데스크톱 주석 모드 도구줄에서 "모두 표시" 선택 상자가 "가" 아이콘에 닿는다(간격 문제).
- **HOLD 유지**: 실제 기기(휴대폰 · 태블릿) 검증과 실제 Google 로그인 검증.
- **남은 위험**
  - 직접 쓴 개요와 연결은 기기 간에 이동하지 않으므로 백업과 복원이 필요하다.
  - AI 글을 양식으로 바꾸는 규칙은 단순한 추정이라 사용자가 확인해야 한다.
  - 승인 표시는 상태 문자열 규칙에 의존한다. 다른 표기는 보수적으로 숨겨진다.

## 6-6. 연구 노트 연결선 · 색 체계 (PR #35 · 2026-12-05 운영 반영)

- **연결선** (`CurveOverlay`, `src/components/research/Links.tsx`)
  - 좌우 괄호가 강조 상자 전체를 바깥에서 감싼다. 상자에는 절 글, 그 아래 개인 필기, `+` 칸이 들어간다.
  - 곡선은 오른쪽 괄호의 세로 가운데에서 나가 연구 제목 연결점에 닿고, 본문과 필기 위를 지나지 않는다.
  - 좌표는 매번 실제 상자 크기로 계산한다. 그래서 글자 크기, 줄 간격, 필기 추가·수정·삭제, 창 크기와 패널 너비, 스크롤, 테마가 바뀌어도 맞는다.
  - 휴대폰과 태블릿(1000px 미만)은 예전처럼 곡선을 그리지 않는다.
- **색 체계**
  - 저장 색 ID(`StudyNote.color`, 예전 파스텔 hex)는 **바꾸지 않았다**. `RESEARCH_COLORS[].paint`와 `paint()`가 화면 색으로만 바꾼다.
  - 화면 기준색 8가지: 파랑 #3978C5 · 초록 #32965D · 보라 #8957C7 · 주황 #D98232 · 장미 #CE5276 · 청록 #218F95 · 금색 #C5A02E · 회청 #64748B.
  - 강도는 세 단계다. 색 단추는 기준색 그대로, 본문 강조 배경은 `--rc-wash`(13%, 어두운 테마 20%), 괄호·곡선·연결점·막대·주석 카드 띠는 `--rc-mid`(70% + `--ink-deep`).
  - 곡선은 활성 연구 하나의 색으로만 그린다.
  - 설교 블록 색은 별도 체계라 건드리지 않았다.
- **색각 이상 대응** (Captain 결정)
  - 팔레트는 다시 설계하지 않는다. **연구 번호가 기본 식별 수단이다.**
  - 완전 색맹 모의 계산에서 색만으로 가까운 쌍이 있다. 녹색맹에서 파랑과 보라, 여러 유형에서 주황과 금색이 대표적이다.
  - 색 단추 접근성은 운영 판에서 확인했다. `role="radio"`, 이름 "연구 색 ○○", `aria-checked`가 하나만 켜짐, 키보드 선택, 초점 테두리 2px.
- **시험**
  - 새 `tests/curve-link.cjs` 16, `tests/research-colors.cjs` 17.
  - research-colors 확인 항목:
    - 8색 최소 ΔE2000 11.4
    - 5테마 × 8색 연구 번호 대비 최저 5.43:1, 막대·곡선 대비 최저 3.26:1
    - 저장 ID 보존
  - `tests/research.cjs`는 화면 색을 기준색 매핑과 비교하도록 바꿨다.
- **운영 배포**
  - PR #35 병합 `d4a93f0`(main 28d61dd 위, 충돌 없음), GitHub Pages 실행 47526597057 성공.
  - 운영 진입 번들: `index-DbjbH73O.js` → `index-Fzig6mhX.js`.
- **운영 주소 확인** (격리 브라우저 · 합성 자료만, 운영 DB 쓰기 없음)
  - research-colors 17 · curve-link 16 · research 42 · research-history 10 · general-research 21 · e2e 32 · selection 14 · theme 15 · guide 14 · visual-qa 44 · sermon 55 · sermon-edit 84 · library 36 · ideas 35 · marks 27 · editor 29 · explore 23.
  - 합계 **514/514**.
- **PWA 갱신** (28d61dd 판 → d4a93f0 판, 합성 연구 노트 시드): **11/11**. 서비스 워커 교체, IndexedDB 완전 일치, 오프라인 열림.
- **바꾸지 않은 것**: 운영 DB · Supabase · 결제 · 가입 정책 · Markdown Stage 2.
- **별도 작업으로 남김**: 약 1000px 폭에서 위쪽 도구줄의 마지막 보기 모드 단추가 도구 아이콘과 겹친다(1100px 이상은 정상).
- **HOLD 유지**: 실제 기기 검증과 실제 색각 이상 사용자 확인.

## 6-7. 위쪽 도구줄 반응형 정리 (PR #36 · 2026-12-05 운영 반영)

- **문제**
  - 1000–1279px에서는 로고, 장 제목, 장 이동, 보기 모드, 도구 단추를 한 줄에 모두 놓았다.
  - 그래서 마지막 모드 단추(설교 준비)가 도구 아이콘에 겹쳤다. 이전 측정으로는 1000px에서 75px였다.
  - 장 제목도 잘렸다.
  - 주석 모드는 보조 단추가 넓어 1100px 아래에서 가로 스크롤이 생겼고, 1440px에서도 제목이 잘렸다.
- **변경** (`src/styles/research.css`, CSS만)
  - ≤1279px: 보기 모드 줄을 머리 아래 둘째 줄로 내렸다. 예전에는 ≤999px에만 이렇게 했다.
  - 1280–1599px 주석 모드: 둘째 줄을 쓴다(`:root:has(.annot-filter)`).
  - 1280–1439px: 모드 단추는 짧은 이름(읽기 · 연구 · 주석 · 설교)을 쓴다. 긴 이름은 `title`에 남는다.
  - 단추 제거나 동작 변경은 없다. `wide`(≥1000px) 패널 배치도 그대로다.
- **폭 검사** (Playwright, 195경우)
  - 폭: 1000 · 1024 · 1050 · 1100 · 1180 · 1279 · 1280 · 1360 · 1439 · 1440 · 1599 · 1600 · 1920
  - 모드: 읽기 · 순수 읽기 · 연구 · 주석 · 설교
  - 제목: 창세기 1장 · 데살로니가전서 5장 · 시편 119편
  - 확인 항목: 겹침 없음, 모드 줄 안 넘침 없음, 가로 스크롤 없음, 제목 안 잘림
  - 결과: 수정 전 88건 실패, 수정 후 0건. 한 줄 배치일 때 도구 단추와의 최소 간격은 81px다.
- **최신 main 정합성**
  - PR #35(d4a93f0)와 인수인계 기록(#38)을 병합했고 충돌은 없었다.
  - PR #35의 `research.css` 변경(연결선 · 색 체계)은 그대로 남아 있다.
  - 같은 빌드 결과: curve-link 16/16, research-colors 17/17, research 42/42, visual-qa 44/44, guide 14/14, e2e 32/32.
- **운영 배포**
  - PR #36 병합 `b6b5ecf`, GitHub Pages 실행 47528974296 성공.
  - 운영 진입 번들: `index-Fzig6mhX.js` → `index-BFx4zIjl.js`.
- **운영 주소 확인** (격리 브라우저 · 합성 자료만, 운영 DB 쓰기 없음)
  - 폭 검사 195/195
  - visual-qa 44 · guide 14 · e2e 32 · curve-link 16 · research-colors 17 · research 42 = **165/165**
- **바꾸지 않은 것**: 운영 DB · Supabase · 사용자 저장 자료 · 결제 · 가입 정책.

## 6-8. Binder 2단계 — Markdown 가져오기 · 내보내기 (PR #37 · 2026-12-05 운영 반영)

원칙: **지식을 자유롭게 가져오고, 평생 축적하며, 언제든 다시 가지고 나갈 수 있다.** 설계 · 보존 범위 · 손실 목록은 [BINDER-PLAN.md](BINDER-PLAN.md) 2단계 절.

- **새 파일**: `src/lib/markdown.ts`(HTML→MD · YAML front matter · 문서 읽기), `mdExport.ts`(자료별 문서 · 묶음), `mdImport.ts`(파일 · ZIP 읽기 · 미리보기 · 변환), `zip.ts`, `components/markdown/`(가져오기 · 내보내기 창, 목록 고르기 막대, `useMarkdownIO` 연결), `tests/markdown.cjs`.
- **고친 파일**: `App.tsx`(연결만), `IdeasPanel` · `ResearchList` · `ResearchHistory` · `LibraryPanel` · `SermonUI` · `Pulpit`(단추 · 메뉴 · 고르기), `research.css` 한 줄, `package.json`(`test:markdown`).
- **재사용**: `mdToHtml`(marked) · `prepareMedia`(그림 저장소) · `sanitizeRich` · `htmlToPlain` · `imageDataUrl`/`getImage` · 서재 `fromMarkdown` · 기존 저장소(`useIdeas` · `useStudyNotes` · `useLibrary` · `useSermons`) · 기존 ⋮ 메뉴 · 출력 창.
- **저장 · 호환**: DB 버전 · 저장 키 · JSON 백업 형식 그대로. 가져오기는 항상 새 기록. 내보내기는 원본을 읽기만 한다.
- **시험 중 찾아 고친 것**
  1. 휴대폰(≤480px)에서 머리 줄 보조 단추가 숨겨져 가져오기가 안 보임 → 목록 위에 휴대폰 전용 단추.
  2. 고르기 막대 class 가 기존 절 선택 막대(`.sel-bar`)와 겹쳐 화면 아래에 뜸 → `md-pick-*` 로 바꿈.
  3. 휴대폰 가져오기 창에서 목록 · 미리보기가 겹침 → 위아래로 쌓고 창 본문을 스크롤 (시험에 겹침 판정 추가).
  4. 300개 가져오기 52초 → 3초 (중복 판정 지문을 그릴 때마다 다시 계산하던 것을 한 번만).
  5. 합친 파일의 제목 단계가 #→### 로 건너뜀 → `# 묶음 > ## 자료`.
  6. 글자 이스케이프가 지나쳐 `\[합성\]` 처럼 읽기 어려움 → 문법으로 읽힐 자리만 이스케이프 (marked 로 27가지 왕복 확인).
  7. Obsidian `![[그림]]` · 보관함 어디에 있는 그림이든 이름으로 찾기 추가.
- **로컬 시험**
  - 새 `markdown` **36/36** (최종 빌드 `index-C-XwCFos.js`) — 손실 기록: 성경 주소가 앱 표기로 바뀜(같은 본문), 형광펜 · 글자색 · 밑줄(HTML) 알림.
  - 회귀(커밋 16d42bb 빌드 · 세 가지 빌드): e2e 32 · editor 29 · marks 27 · research 42 · sermon 55 · library 36 · selection 14 · explore 23 · guide 14 · sermon-print 11 · editor-format 19 · research-paste 23 · images 35 · ai-import 15 · chatgpt-diagram 15 · tts 21 · ideas 35 · research-history 10 · general-research 21 · orig-fonts 11 · sync 24 · image-sync 24 — **537/537**. 그 뒤 바뀐 것은 Markdown 내보내기 글자 이스케이프 · 합친 파일 제목 단계뿐(새 코드만 사용)이고 최종 빌드에서 markdown 36/36 다시 확인.
  - PWA 갱신(main 28d61dd 빌드 → 최종 빌드, 같은 격리 프로필): **11/11**(새 서비스 워커 · 이전 번들 제거 · IndexedDB 완전 일치 · 오프라인) + 이전 판 자료(직접 쓴 개요 · 관련 본문 연결 · 연구 노트) Markdown 내보내기 **5/5**, 내보낸 뒤 원본 그대로.
- **최신 main 통합** (PR #35 연결선 · 색 체계, #38 기록 · 통합 커밋 `ca90027`)
  - 충돌 3곳: `App.tsx` · `ResearchList.tsx` 는 양쪽 유지(연구 색 `paint()` + Markdown 고르기), `HANDOFF.md` 는 PR #35 기록을 6-6 그대로 두고 이 절을 뒤로. 이어서 main 의 PR #36(위쪽 도구줄 · 6-7) · #39 기록이 들어와 이 절은 6-8 이 되었다(기존 기록 삭제 없음).
  - `research.css` · `SermonUI.tsx` 는 자동 병합(PR #35 괄호 · 연결선 · 색 규칙 그대로).
  - ZIP 가져오기 안전 보강: 실제로 푼 크기로 상한(항목 50MB · 전체 200MB, 크기를 속인 압축 폭탄은 상한에서 중단), 위험 경로(`..` · 절대 · 드라이브 · `\` · 제어 문자) 건너뜀, 로컬 헤더 확인, 같은 이름 그림이 여러 폴더에 있으면 이름만으로 고르지 않고 알림. 내보낼 때 같은 파일 이름은 `… (2).md`.
  - 통합 빌드 로컬 시험 **750/750**: markdown 38 · research-colors 17 · curve-link 16 · theme 15 · visual-qa 44 · sermon-edit 84 · e2e 32 · editor 29 · marks 27 · research 42 · sermon 55 · library 36 · selection 14 · explore 23 · guide 14 · sermon-print 11 · editor-format 19 · research-paste 23 · images 35 · ai-import 15 · chatgpt-diagram 15 · tts 21 · ideas 35 · research-history 10 · general-research 21 · orig-fonts 11 · sync 24 · image-sync 24.
  - PWA 갱신(main `a3ac40e` 빌드 → 통합 빌드, 저장 색 ID 가 있는 연구 노트 포함): **11/11** · 이전 판 자료 Markdown 내보내기 **5/5**.
- **최종 통합** (main `dd12b98` = PR #36 위쪽 도구줄 · #39 기록 포함, 병합 커밋 `2a8bd73`)
  - main 대비 `research.css` 변경은 한 줄 추가(`.rh-md`)뿐 — PR #35 괄호 · 연결선 · 색 규칙과 PR #36 도구줄 규칙 그대로.
  - 같은 빌드 로컬 시험 다시 **750/750**(위 목록과 같은 28개) + 위쪽 도구줄 폭 검사(13폭 × 5모드 × 3장) **195/195**.
  - PWA 갱신(main `dd12b98` 빌드 `index-vminsDS5.js` → 통합 빌드 `index-5mK1izdn.js`): **11/11** · 이전 판 자료 Markdown 내보내기 **5/5**.
- **바꾸지 않은 것**: 운영 DB · Supabase 인증 · 가입 · 결제 정책 · 동기화 대상 · 저장 색 ID · 전문 연구 승인 표시.
- **운영 배포** (Captain 승인)
  - 병합 직전 정합성: PR head는 최신 main(`dd12b98`)을 포함했고 충돌은 없었다. 통합 커밋 `bfbf4e3`에서 같은 빌드 시험이 모두 통과했다.
  - 병합 시점 head는 `2a8bd73`이었다. `bfbf4e3` 뒤에 들어온 커밋은 문서(`HANDOFF.md` · `BINDER-PLAN.md`)만 바꿨다. 코드는 시험한 것과 같다.
  - PR #37 병합 `425a1af`, GitHub Pages 실행 47531144057 성공.
  - 운영 진입 번들: `index-BFx4zIjl.js` → `index-eejn-0GD.js`.
- **운영 주소 확인** (격리 브라우저 · 합성 자료만, 운영 DB · Supabase 쓰기 없음)
  - **Markdown · ZIP 가져오기 · 내보내기**: `markdown` **38/38**.
    - 가져오기: .md 파일, Obsidian ZIP(하위 폴더 · `![[그림]]`), Notion, AI 답변 붙여넣기.
    - ZIP 안전: 압축 폭탄, 위험 경로.
    - 위험 HTML 차단.
    - 내보내기: 한 개, 여러 개(ZIP · 합치기), 그림 3방식.
    - 내보낸 ZIP 다시 가져오기, JSON 백업 호환, 오프라인, 300개 대량 처리.
  - **회귀**: e2e 32 · visual-qa 44 · guide 14 · curve-link 16 · research-colors 17 · research 42 · research-history 10 · general-research 21 · ideas 35 · library 36 · sermon 55 · sermon-edit 84 · selection 14 · marks 27 · editor 29 · explore 23 · theme 15.
  - markdown 포함 합계 **552/552**.
- **운영 PWA 갱신 · 기존 사용자 자료 보존** (같은 격리 프로필)
  - 병합 전, 이전 운영 판(`index-BFx4zIjl.js`)에 합성 자료를 넣었다.
    - 연구 노트 2(서식 · 히브리어), 밑줄 1, 형광펜 1, 필기 1, 관련 본문 연결 1, 설교 1, 아이디어 노트 1.
    - 연구 서재 '직접 작성' 개요 1은 이전 판 화면에서 만들었다.
    - 이전 판 화면에 모두 보이는지 확인했다(7/7).
  - `sw-update` before → 배포 → after **11/11**: 새 서비스 워커 활성화, 이전 진입 번들 캐시 제거, IndexedDB 4개 저장소 완전 일치, 오프라인에서 새 판 열림, 콘솔 오류 0.
  - 새 판에서 같은 자료가 모두 보인다.
  - 이전 판 자료 4종(연구 노트 · 설교 · 아이디어 · 서재 개요)을 Markdown으로 내보냈다. `underlines` · `notes` · `studyNotes`는 내보내기 뒤에도 완전히 같다.
  - `meta`에서는 두 키가 달라졌다. 둘 다 사용자 내용이 아니다.
    - `settings`: 시험이 보기 모드와 패널을 바꾸며 저장된 화면 설정이다.
    - 합성 아이디어의 `chars`: 시드에 일부러 틀린 값(22)을 넣었고, 앱 규칙(공백 제외 18)으로 다시 계산됐다.
  - `chars` 재계산 원인은 아이디어 노트 Stage 1의 동작이다(PR #31, 이번 변경 아님). 패널을 닫으면 열었던 노트를 `flush`로 다시 저장하고, 이때 파생 값(`snippet` · `chars`)을 다시 계산한다. `updatedAt`은 그대로다.
  - 앱이 만든 값과 같은 `chars`로 넣은 아이디어는 운영 판에서 열기 → 내보내기 → 닫기 뒤에도 머리와 본문이 완전히 같았다.
- **운영 주소 독립 재확인** (다른 세션 · 다른 격리 프로필, 같은 운영 판 `index-eejn-0GD.js`)
  - markdown 38 · research-colors 17 · curve-link 16 · research 42 · visual-qa 44 · guide 14 · e2e 32 · ideas 35 · library 36 · theme 15 · research-history 10 · general-research 21 · editor 29 = **349/349**, 위쪽 도구줄 폭 검사 **195/195**.
  - 더 오래된 운영 판(`index-DbjbH73O.js`, 운영 주소에서 합성 자료를 넣어 둔 격리 프로필) → 현재 운영 판 PWA 갱신 **11/11**, 이전 판 진입 번들 캐시에서 빠짐, 이전 판 자료 Markdown 내보내기 **5/5**(원본 그대로).
  - **시험 코드 결함 1건 수정** (`tests/ideas.cjs`, 앱 코드 변경 없음): ‘손상 · 위험 값이 든 백업’ 검사가 바로 앞 복원의 ‘복원했습니다’ 알림이 아직 떠 있을 때 그것을 기다림 신호로 잘못 잡아, 복원이 끝나기 전에 읽는 경우가 있었다(운영 주소에서 3회 중 2회 34/35). 알림 대신 복원된 기록이 생길 때까지 기다리도록 고친 뒤 운영 35/35 × 3회, 로컬 35/35. 앱은 위험 값(스크립트 · `javascript:` 링크)을 매번 제거했다.
- **HOLD** (구분해 남김 · 이번에 검증하지 않음)
  - **실제 기기**: 실제 휴대폰 · 태블릿, 실제 기기 한글 IME 입력. 이번 시험은 브라우저 에뮬레이션(320 · 390 · 820 · 1440)이다.
  - **외부 서비스 · 계정**
    - 운영 클라우드 동기화(Supabase)를 실제 계정으로 확인하지 않았다. 동기화 대상은 바꾸지 않았다.
    - 실제 Google 로그인도 확인하지 않았다.
  - **실제 외부 파일**: 실제 사용자의 Notion · Obsidian 최신 내보내기 파일은 쓰지 않았다. 합성 파일(현재 알려진 형식)로만 시험했다.
  - **규모**: 수천 개 · 수백 MB ZIP. 실측은 300개 · 372KB(힙 40MB)까지만 했다. 상한은 항목 50MB · 전체 200MB · 글 하나 5MB다.
  - **이전 기록 (이번 변경과 무관, 그대로 남음)**: 6-5절 후속 경미 결함 두 건(연구 서재 Escape 닫기 간헐 실패, 주석 모드 선택 상자 간격), 6-6절 실제 색각 이상 사용자 확인.
- **남은 위험**
  - 성경 주소는 적힌 대로가 아니라 앱 표기로 나간다(뜻은 같음). 앱이 읽지 못하는 주소 표기는 가져올 때 알리고 연결하지 않는다.
  - Notion 은 내보내기 형식이 자주 바뀐다 — 지금은 속성 줄 · 32자리 id 이름 · 상대 경로 그림을 읽는다(데이터베이스 CSV 는 대상 아님).
  - 아주 큰 ZIP(수천 개 · 수백 MB)은 브라우저 메모리에 한 번에 읽는다 — 글 하나 5MB 상한, 300개 · 372KB 에서 힙 40MB.
  - 서재로 가져온 글은 개인 자료로만 들어간다(공개 · 전문 승인 표기는 사용자가 따로 판단).

## 6-9. Binder 3단계 — 통합 내보내기 · 출력 (PR #43 · 2026-12-06 운영 반영 · Stage 3 CLOSED)

원칙: 원본 자료는 읽기만 한다 · 모두 무료 · 이 기기 안에서 처리(외부 API · 유료 서버 없음) · 새 의존성 없음. 설계 · 보존/손실 목록은 [BINDER-PLAN.md](BINDER-PLAN.md) 3단계 절.

- **사용 경로**: 설정 → (`백업과 복원` 아래) `내보내기 · 인쇄` → `통합 내보내기 · 출력` → 범위(전체 · 성경책 · 장 · 태그/주제 · 기간) · 자료 유형 7종 · 뺄 자료 해제 → `다음: 형식 고르기` → 기존 내보내기 창에서 **Markdown · Word · 인쇄/PDF**. 개별 · 선택 내보내기(연구 노트 ⋮ · 아이디어 편집기 · 목록 `여러 개 고르기` · 설교 · 서재)는 2단계 경로 그대로이고, 같은 창에서 형식만 고른다.
- **재사용(새로 만들지 않음)**: 2단계 `mdExport.ts` 문서 · `MdExportDialog` · `useMarkdownIO` · 고르기 막대 · `zip.ts`, `sanitizeRich` · `richForPrint` · `mdToHtml`, 설교 인쇄 `sermon/print.ts`(용지 · 여백 · 글꼴 · `@page`) · `.sp` 인쇄 CSS · `whenImagesReady`, 성경 본문 `resolveRefs`, JSON 백업(`data/backup.ts`) 그대로.
- **새 파일**: `src/lib/docx.ts`(OOXML 직접 작성) · `src/lib/docModel.ts`(문서 구성 · 머리 정보 · 성경 본문 글) · `src/components/export/`(`ExportCenter.tsx` 통합 창 · `binder.ts` 자료 목록/범위 · `DocPrint.tsx` 인쇄 · `export.css`) · `tests/binder-export.cjs` · `tests/lib/docx-check.py`.
- **고친 파일**: `lib/mdExport.ts`(HTML 대상 모드 · 개인 필기 문서 · 성경 본문 블록), `components/markdown/MdExport.tsx`(형식 단추 · 문서 구성 · 용지 · 미리보기 · 분할), `useMarkdownIO.tsx`(통합 창 연결 · 성경 본문 · 아이디어는 `peek` 로 읽기만), `ideas/useIdeas.ts`(`peek` 추가), `SettingsPanel.tsx` · `App.tsx`(단추 · 연결), `data/backup.ts` · `library/model.ts`(아래 결함 2), `package.json`(`test:binder-export`).
- **저장 · 호환**: DB 버전 · 저장 키 · JSON 백업 형식 그대로. Supabase · 운영 DB · 로그인 · 결제 · 가입 정책 · 동기화 대상 변경 없음. TTS PR #41 과 겹치는 파일 없음. Stage 4(동기화 확대) 손대지 않음.
- **시험 중 찾아 고친 결함**
  1. **원본 변경(이번 변경에서 생긴 결함)**: 아이디어를 `ideas.get()` 으로 읽어 편집기 캐시에 올리면, 뒤의 `flush` 가 그 기록을 다시 저장해 지운 아이디어가 되살아남 → 캐시에 올리지 않는 `peek()` 로 읽기만.
  2. **JSON 백업 복원에서 장 개요 단락의 성경 범위(`refs`)가 빠짐(기존 결함)**: 백업 파일에는 있으나 복원 정규화가 `text · title · page · printed · kind` 만 남겼음 → `normalizeRanges` 로 검증해 함께 복원. (복원 전후 Word 비교 시험으로 발견)
  3. 연구 노트 서식 본문의 제목 단계가 문서 제목(제목 1) 아래에서 건너뜀 → 가장 높은 제목을 제목 2(설교 원고는 3)로 맞춤.
  4. 2단계 시험이 읽는 손실 안내 이름이 바뀜 → Markdown 에서는 기존 이름 그대로.
  6. 설정 화면 절 순서(동기화 → 백업) 회귀 → 새 절을 백업 뒤로.
  5. 시험 증거: 창이 열리는 효과(0.15초) 도중 화면을 찍어 반투명으로 보임 → 효과가 끝난 뒤 찍도록 시험 보강(앱 결함 아님).
- **로컬 시험** — **새 `binder-export` 31/31** (최종 빌드 `index-CwDiuybi.js`)
  - Word 혼합 8개: 문단 128 · 표 1(가로/세로 병합 · 머리 줄) · 링크 3 · 50KB, 오른쪽→왼쪽 묶음 4 · bidi 문단 3, python-docx 편집 후 다시 열림, LibreOffice 변환 8쪽.
  - 인쇄 A4 210×297mm 8쪽 · A5 148×210mm 8쪽 (히브리어 · 헬라어 글꼴 내장, 앱 UI 없음).
  - 대량: 아이디어 300개 + 장문 약 6만 자 → Word 3부 · 인쇄 4부, 3부 만들기 366ms · 1부 484KB · 힙 23MB.
  - JSON 백업 → 새 프로필 복원 → 같은 Word(128문단 같음). 원본 7KB 전체 비교 같음. 위험 코드 실행 0 · 외부 요청 0 · 콘솔 오류 0.
  - 회귀(같은 코드, 설정 화면 절 순서만 다른 직전 빌드): markdown 38 · ideas 35 · e2e 32 · editor 29 · marks 27 · research 42 · sermon 55 · library 36 · selection 14 · explore 23 · guide 14 · sermon-print 11 · editor-format 19 · research-paste 23 · images 35 · ai-import 15 · chatgpt-diagram 15 · tts 21 · research-history 10 · general-research 21 · orig-fonts 11 · research-colors 17 · curve-link 16 · theme 15 · visual-qa 44 · sermon-edit 84 · sync 24 · image-sync 24(가짜 서버 빌드) — **750/750**, 새 시험 포함 **781/781**.
    - 처음 실행에서 `sync` 23/24: 설정 화면에서 ‘개인 클라우드 동기화’ 바로 다음이 ‘백업과 복원’ 이어야 하는데 새 ‘내보내기 · 인쇄’ 절이 끼어듦 → 새 절을 ‘백업과 복원’ 뒤로 옮김(기존 순서 그대로).
    - 옮긴 뒤 최종 빌드에서 다시: binder-export 31 · markdown 38 · visual-qa 44 · guide 14 · e2e 32 · sync 24 모두 통과.
  - **PWA 갱신 · 기존 자료 보존**(main `b968d25` 빌드 `index-DbCKjZKl.js` → 최종 빌드, 같은 격리 프로필): 이전 판에 합성 자료 7종 넣고 화면 확인 2/2 → `sw-update` **11/11**(새 서비스 워커 · 이전 번들 제거 · IndexedDB 완전 일치 · 오프라인) → 새 판에서 이전 판 자료 8개가 통합 목록에 · Word 내려받기 · 인쇄 호출 뒤 원본 그대로 **6/6**.
- **최신 main 기준 분리 (2026-12-06)** — PR #44(휴대폰 붙여넣기)는 Captain 결정으로 **HOLD**: 운영판(#44 없음)에서 실제 Android · Chrome · ChatGPT 앱으로 길게 눌러 붙여넣기 · 키보드 클립보드 칸 모두 서식 유지 PASS → 결함이 재현되지 않아 공통 편집기를 바꾸지 않는다. #44 브랜치(`claude/mobile-paste-1796484911`, `ba23cf8`) · 진단 도구(`tests/paste-lab/`) · 시험 결과(800/800 · mobile-paste 50/50)는 지우지 않고 보존.
  - 이 PR 은 최신 main(`8102c95`, #41 · #42 포함) 위에 Stage 3 커밋만 다시 얹었다(#44 변경분 없음, 충돌 없음). Stage 3 코드는 검증한 `7464eed` 와 같고, 차이는 #44 제거 · #41 추가뿐.
  - 바뀐 범위만 다시 시험(빌드 `index-BCxgW6fC.js`): binder-export **31/31** · markdown **38/38** · tts **25/25** · research-paste **23/23** · e2e **32/32**. 나머지는 통합 시험 831/831(#44 포함 빌드) · 750/750 재사용.
  - PWA 갱신 main `8102c95`(`index-DipgRiBr.js`) → 이 빌드: `sw-update` **11/11** · 이전 판 자료 통합 내보내기 · 원본 그대로 **6/6**.
  - 기존 기록: `sermon` 묶음 실행 54/55 → 단독 55/55, 원인은 시험의 복원 알림(3.2초) 경쟁(`tests/sermon.cjs`, 코드 변경 아님) — 이번 범위에서 고치지 않음.
- **실제 출력 확인(눈으로)**: `docs/samples/binder/`(Word · LibreOffice 변환 PDF · 인쇄 A4/A5 PDF · 성경 본문 포함 Word · 개별 연구 노트 Word), `docs/screenshots/binder/`(`word-libreoffice-1.png` · `print-A4-*.png` · `print-A5-*.png` · 창 화면 1440 · 820 · 390 · 320 × 테마). 히브리어 오른쪽→왼쪽 · 발음 기호, 헬라어, 표 병합 · 칸 색, 그림 · 캡션, 링크 주소 표기, 앱 UI 없음 확인.
- **운영 배포** (Captain 승인 2026-12-06, 승인 HEAD `4e7452f` · 기준 main `8102c95`)
  - 병합 직전 PR head `4e7452f` · main `8102c95` 가 승인과 같음, 충돌 없음 → SHA 조건으로 병합 `1d5550b`.
  - GitHub Pages 실행 47594173203 성공. 운영 진입 번들 `index-B2YTb6oA.js` → `index-CYMIg9Zv.js`.
- **운영 주소 확인** (격리 브라우저 · 합성 자료만, 운영 DB · Supabase 쓰기 없음)
  - `binder-export` **31/31** — 통합 내보내기(유형 7종 · 범위) · Word(python-docx 구조 · 편집 · LibreOffice 변환) · 인쇄 A4/A5 · 문서 구성 · 성경 본문 글 · Markdown · 개별/선택 · 오프라인 · 원본 불변 · 대량 분할 · JSON 백업 복원 · 1440/820/390/320 × 5 테마, 외부 요청 0 · 콘솔 오류 0.
  - `markdown` **38/38** — Stage 2 가져오기 · 내보내기 그대로.
- **운영 PWA 갱신 · 기존 자료 · 설정 보존** (같은 격리 프로필)
  - 병합 전 이전 운영 판(`index-B2YTb6oA.js`)에 합성 자료 7종(필기 · 연구 노트 2 · 아이디어 · 서재 · 장 개요 · 관련 본문 연결 · 설교 · 그림) 넣고 화면 확인 2/2 · `sw-update before` 2/2.
  - 배포 뒤 `sw-update after` **11/11**: 새 서비스 워커 활성화, 이전 진입 번들 캐시 제거, IndexedDB 4개 저장소 완전 일치, 오프라인에서 새 판, 콘솔 오류 0.
  - 새 판에서 이전 판 자료 8개가 통합 내보내기 목록에 · Word 내려받기 · 인쇄 호출 뒤 원본 그대로 **6/6**.
- 그 밖의 시험은 기존 결과 재사용(로컬 통합 831/831 · 750/750 · 분리 뒤 변경 범위 5종).
- **HOLD** (검증하지 않음 — PASS 로 보고하지 않는다)
  - **PDF 직접 생성은 구현하지 않음**: PDF 는 브라우저 인쇄 창의 ‘PDF로 저장’ 으로 만든다. 시험은 Chromium 인쇄 매체 PDF(`page.pdf`)로 대신 확인했다 — 실제 브라우저 인쇄 창 · 실제 프린터 · Safari/iOS 인쇄는 확인하지 않았다.
  - **실제 Microsoft Word · 한글(HWP) · Google 문서에서 열기는 확인하지 않음**: python-docx(구조 · 편집 후 저장)와 LibreOffice(PDF 변환 · 화면)로만 확인.
  - **글꼴**: Word 문서는 앱 글꼴 이름으로 지정 — 그 글꼴이 없는 컴퓨터는 대체 글꼴로 보인다. 이 컨테이너의 LibreOffice 에서 헬라어 다중 강세 기호 간격이 조금 벌어져 보였다(대체 글꼴 탓, 글자는 그대로).
  - **실제 기기**: 휴대폰 · 태블릿 실제 인쇄 · 파일 저장, 실제 기기 한글 입력. 이번 시험은 브라우저 에뮬레이션.
  - **규모**: 아이디어 300개 + 장문 약 6만 자까지 실측. 수천 개는 분할 규칙(Word 120 · 인쇄 80 · Markdown 300 개씩)으로만 보호.
- **남은 위험**
  - 인쇄 쪽 나눔은 브라우저가 정한다 — 미리보기의 예상 쪽 수와 조금 다를 수 있다(창에 안내).
  - 성경 본문 글은 권리가 ‘만료’ · public domain 인 번역본(개역한글)만 넣는다. 다른 번역본은 단추가 막힌다.
  - 문서 내보내기는 복원용이 아니다 — 창마다 JSON 백업을 쓰라고 안내한다.

## 6-10. Binder 4단계 — 아이디어 노트 클라우드 동기화

- 기준 main `a5bfe1b613882bef31b15f145d188acce1494ed8`. Stage 4 검토 브랜치 `codex/binder-stage4-sync`. PR #44는 계속 Draft HOLD. Stage 5는 착수하지 않았다.
- PR #23의 권한 · RLS · 동시 할당량 시험 자산을 재사용했다. #25는 #23에 쌓인 결제 계보, #27은 플랜 · 초대의 대안 계보로 확인했다. 기존 동기화와 Private Storage를 재사용했으며 기존 정책 및 결제 마이그레이션을 복제하지 않았다.
- 자료별 결정

| 자료 | 동기화 범위 |
| --- | --- |
| 연구 노트 · 절별/단어 필기 · 밑줄 · 형광펜 | 기존 범위 유지. 연구 노트 내부의 관련 성구와 태그도 함께 간다. |
| 설교 | 기존 설정으로 자료함 · 개요 · 원고 · 출처 · 참조를 동기화한다. 강단 보기의 기기별 설정은 로컬이다. |
| 아이디어 노트 | 기기별 동의 후 기존 엔진으로 전송한다. ID · 서식 · 날짜 · 태그 · 성구 연결 · 링크 · 출처를 보존한다. |
| 첨부 이미지 | 기존 비공개 버킷으로 전송한다. 아이디어에만 있는 그림은 두 동기화 옵션을 모두 켜야 한다. 기존 클라이언트의 정리 작업도 서버에서 살아 있는 아이디어 참조를 보호한다. |
| 연구 서재 · 승인/권리 정보 · 원본 파일 | 기존 로컬 저장 및 백업 범위를 유지한다. 원본과 승인 정보를 클라우드로 자동 전송하지 않는다. 설교에 이미 담은 출처 참조는 기존 정책을 따른다. |
| 직접 쓴 장 개요 · 문학 단위 · 독립 관련 본문 연결 | 로컬, JSON 백업과 내보내기 범위 유지. 서재/독립 링크 모델을 새 클라우드 기록으로 복제하지 않는다. |

- 로컬 우선 · 구독 종료: 로컬 읽기 · 작성 · 편집, JSON 백업과 무료 내보내기 흐름을 유지한다. 클라우드 쓰기 제한은 기존 서버 권한을 따른다. 전송 제한을 넘는 아이디어는 로컬과 백업에 그대로 남기며 수동 동기화에서 건수를 알린다.
- 시험 대상 `BibleNote-Cloud-Test` (`qbvzoucgtbigjlemlwqn`)에만 `20261206030701_binder_stage4_idea.sql`을 적용했다. Supabase 커넥터가 기록한 이력 버전은 `20261206031514`이며 같은 SQL이 적용되었다. 가입은 닫힌 상태이고 등록 계정, 승인 계정, 동기화 기록은 각각 0건이다. 운영 DB · 운영 가입 정책 · 결제 · 배포를 건드리지 않았다.
- 로컬 PostgreSQL 17 + #23 재사용 시험: 기존 소유자 격리, 익명 차단, 초대, 관리자 권한, 체험 만료/갱신, 동시 할당량 등 5개 묶음 PASS. `tests/sql/binder-stage4.sql`에서 `idea`의 소유자 RLS, 타 사용자 차단, FREE 읽기/쓰기 제한, TRIAL/PREMIUM, 구버전 이미지 정리 차단, 참조 제거 뒤 정리 및 합성 기록 롤백을 확인했다.
- 모의 Supabase + 분리 Chromium 프로필: `SYNC_STAGE4=1 node tests/sync.cjs` **28/28**, `SYNC_STAGE4=1 node tests/image-sync.cjs` **25/25**. PC/휴대폰/태블릿 동의와 전송, 오프라인 수정, 충돌 사본, 범위를 다시 켠 뒤 삭제 표식, 중복 전송 방지, 용량 초과 로컬 보존, 연결된 이미지 바이트 일치 · 중복 0 · 전송 중단과 재시도를 확인했다.
- 시험 Supabase 읽기 전용 확인: 합성 미승인 사용자로 기록 읽기 · 쓰기 권한 · Private Storage 목록을 검증했다. 가입 플래그와 데이터에 변경을 남기지 않았다.
- PWA 업데이트 `index-iAQJ7jmh.js` → `index-H_C_a5iW.js`: main의 합성 연구 노트와 아이디어 머리/본문을 같은 프로필에 저장했다. `sw-update` 이전 2/2 · 이후 11/11 통과. IndexedDB 버전과 내용, 오프라인 읽기 보존.
- 기존 아이디어 **35/35**, Markdown **38/38**, 통합 내보내기 **30/31**. Word 구조·유니코드·이미지, JSON 복원 뒤 128개 Word 문단 일치, Chromium A4/A5 인쇄를 확인했다. LibreOffice 실행 파일이 없어 복합 검사의 PDF 재변환 1건만 HOLD이며, Stage 3 운영 확인에서 같은 내보내기 경로의 변환을 통과했다. TypeScript 및 Stage 4 기본 꺼짐 빌드 통과.
- 이미지가 연결되기 전 다른 클라이언트에서 진행 중이던 정리는 로컬 원본을 가진 기기의 재전송이 필요할 수 있다.

### 6-10-1. 실제 Supabase 인증 · Private Storage 검증 — **34/34** (2026-12-06, 시험 프로젝트)

- 대상: `BibleNote-Cloud-Test`(`qbvzoucgtbigjlemlwqn`, #23 플랜 + Stage 4 마이그레이션). 빌드: PR #47 `cedd640` + `VITE_SYNC_IDEAS=1`(로컬 시험 빌드에서만 · Pages 변경 없음). 분리된 Chromium 프로필(PC · iPhone 13 · iPad)이 각자 실제 Supabase Auth 세션으로 로그인.
- 시험 계정: 승인된 절차(`cloud-test-signup-gate.sql` → `cloud-test-credential-bootstrap.sql`)로 합성 계정 A · B · 관리자 · C 를 만들었다. 비밀번호는 서버에서 무작위 생성 → 시험 환경 임시 공개키로 암호화된 덩어리만 받아 0600 파일로 복호화(채팅 · git · 로그에 없음). 관리자 세션이 공식 관리 함수 `bn_cloud_set_plan` 으로 A · B → TRIAL(기존 기본 한도). 가입 정책 우회 없음 · 가입은 계속 닫힘.
- `SYNC_REAL=1 SYNC_STAGE4=1 node tests/sync.cjs` **28/28** — 기존 동기화 24 + Stage 4 4: 기기별 동의 · PC → 휴대폰 → 태블릿 · 출처/범위/날짜 유지 / 오프라인 작성 · 태그와 본문 자동 병합 · 중복 전송 0 / 본문 · 서식 충돌 양쪽 보존 · 삭제 표식 · 범위 재활성화 후 부활 없음 / 전송 상한 초과 아이디어는 기기에 남고 기존 자료는 전송.
- `tests/stage4-real-storage.cjs` **6/6** (실제 비공개 Storage):

| # | 확인 | 결과 |
|---|---|---|
| S1 | 아이디어 그림 PC → Storage → 휴대폰 **원본 바이트** | SHA-256 PC = 서버 = 휴대폰 (`f1746add998a…`, 50,386 B) · 서버 기록의 `data-img` 참조 · 크기 일치 |
| S2 | **사용자 간 격리** | B 가 A 그림 받기 400 · 목록 0 · 지우기 0건 · A 폴더에 올리기 400 · A 기록 안 보임. FREE 계정 C 기록 쓰기 403 · 올리기 400 |
| S3 | **참조 중 그림 삭제 보호** | 살아 있는 아이디어가 참조하는 그림: 삭제 표시 400(23514, 트리거) · 파일 삭제 0건(제한 정책) · 서버 파일 바이트 그대로 |
| S4 | **충돌 사본 보존** | 두 기기 동시 수정 → 살아 있는 사본 2개 · 둘 다 그림 참조 · 서버 파일 1개 · 두 기기 바이트 그대로 |
| S5 | 참조 해제 뒤 삭제 | 사본 1개 남았을 때 거절 400 → 모두 지우면 삭제 전파 · 그림 삭제 표시 ok · 파일 1건 삭제(목록 0) · 두 기기 원본 그대로 |
| S6 | 계정 B 독립 사용 | B 그림은 B 폴더에만 · 원본 바이트 일치 · A 받기 400 |

- **소유자 이미지 캐시 잔존 현상**(기록 · 결함 아님): 여러 번 받은 그림 파일을 지운 직후, **소유자 본인**의 인증 받기 주소가 CDN 캐시(`cf-cache-status: HIT`)로 약 30초 동안 원본을 돌려줬다(32초째 400). 그 사이에도 다른 계정은 400(S2) — 격리에는 영향 없음. 파일 목록 · DB 에서는 즉시 사라진다. 새 파일(1~6회 받기)로 재현했을 때는 삭제 즉시 400. 앱은 삭제한 그림을 다시 받지 않으므로 사용자 영향 없음. 시험은 목록 0 + 받기 거절까지 최대 90초 기다린다.
- 시험 스크립트 결함 1건(서버 결함 아님): 처음 S3 · S5 가 실패 — 직접 부른 `bn_push` 에 `seen: 0` 을 보내 서버의 ‘삭제 표시 이후 기기’ 검사(`gone`)에 먼저 걸렸다. 실제 기기처럼 마지막으로 받은 판 번호를 보내도록 고친 뒤 통과.
- **정리 결과**: 시험 그림은 각 계정 본인 세션으로 Storage API 삭제 → `cloud-test-cleanup.sql` STEP B(한 트랜잭션) → STEP C: 사용자 · 세션 · identity · 허용 사용자 · 기록 · Storage 객체 · 관리자 · bn-e2e 초대 모두 **0**, `signup_enabled=false`, 프로젝트 한도 기본값 복원(`314572800` / `943718400`), 사용량 0. 시험 환경: 자격 증명 파일 파쇄 · 임시 GPG 키와 홈 삭제 · 로컬 미리보기 서버와 빌드 삭제 · 로그에 비밀값 없음 확인.
- 운영 DB · 운영 가입 정책 · 결제 · Pages 설정은 건드리지 않았다.

### 6-10-2. 운영 준비 (2026-12-06 · 운영 변경 없음)

- **운영 DB 마이그레이션 계보(읽기 전용 확인)**: `bn_sync` → `bn_wipe_marker` → `revoke_rls_auto_enable_execute` → `bn_limited_access` → `bn_block_new_signups` → `bn_images` (= 저장소 `0001`–`0005` + 운영 전용 권한 회수 1건). **#23/#25 미적용**: `bn_push` 는 SECURITY INVOKER, 플랜 함수 없음. `bn_records` 45줄(아이디어 0) · 허용 사용자 1 · `bn-images` 파일 1개(4.19 MB). kind 제약에 `idea` 없음 · `bn_records` 트리거 없음 · `storage.filename` 있음.
- **적용 영향 검토 — 운영과 같은 계보 리허설** `tests/sql/stage4-prod-lineage.sql`(로컬 PostgreSQL 16, Supabase 모양 흉내 · ALL PASS): 0001→0005 위에 이전 클라이언트 자료(모든 기존 종류 · 삭제 기록 · 두 계정 · 그림 파일)를 만든 뒤 Stage 4 적용 →
  기존 기록 · 그림 파일 해시 그대로 · 정책은 보호 정책 1개만 추가(RESTRICTIVE) · `bn_records` 정책 5개 그대로 / 이전 클라이언트 쓰기 · 충돌 · 받기 그대로 / **SECURITY INVOKER 경로**에서도 참조 중 그림 삭제 표시 거절(23514) · 파일 삭제 0건 / 다른 계정 격리 · 참조 없는 파일 삭제는 그대로 / 참조 해제 뒤 삭제 허용 / `bn_wipe` 가 아이디어도 지우고 삭제 표시 남김.
  음성 대조: 트리거를 뺀 마이그레이션으로 돌리면 `FAIL: 참조 중인 그림 삭제 표시가 허용됨` 으로 멈춘다(시험이 실제로 잡음).
  적용 비용: 제약을 다시 만들며 45줄 검사 · 표 잠금은 순간. 운영 자료 변경 0.
- **Pages 플래그 전달**: `.github/workflows/deploy-pages.yml` 빌드 환경에 `VITE_SYNC_IDEAS: ${{ vars.VITE_SYNC_IDEAS == '1' && '1' || '0' }}` — 저장소 Variables 가 정확히 `'1'` 일 때만 켜짐, 없음 · 빈 값 · 다른 값은 `'0'`(**기본 꺼짐**). 확인: 변수 없음 빌드와 `'0'` 빌드의 `dist` 가 바이트까지 같음 · `'1'` 만 다름. 가짜 서버 동작 확인 — 꺼짐 빌드는 기기 상태에서 아이디어 범위를 강제로 켜도 토글 0 · 보낸 아이디어 0, 켜짐 빌드는 토글 1 · 아이디어 1. (이 세션에서는 저장소 Variables 를 읽을 수 없어 현재 값은 Captain 확인 필요 — 기본 꺼짐이므로 값이 없으면 그대로 꺼짐.)
- **로그인 코드 불변**: Stage 4 는 `src/sync/client.ts`(Google PKCE 로그인 · 세션 · Storage 호출)를 바꾸지 않는다. 따라서 기존 Google 로그인 성공 기록(아래)을 그대로 쓴다.
- 운영 적용 · 백업 · 비파괴 복구 · 실기기 확인 절차: [BINDER-PLAN — Stage 4 운영 적용 절차](BINDER-PLAN.md#stage-4-운영-적용-절차-captain-승인-후).

| 구분 | 기존 성공 기록 (재사용) | Stage 4 신규 범위 |
|---|---|---|
| Google OAuth | 운영: Captain 계정이 실제 Google 로그인으로 동기화 사용 중(허용 사용자 1 · 기록 45 · 그림 1). 시험 프로젝트: 2026-12-04 실기기 Google 첫 로그인 성공(SYNC.md 11-4 F, PR #25 계보) | 바뀐 것 없음(`client.ts` 불변) — 새 OAuth 검증 불필요. 실제 Google 세션에서 아이디어가 오가는 것은 아래 실기기 확인 1회로 함께 본다 |
| 실기기 | PC · 스마트폰 핵심 동기화 · 보존 **부분 PASS**(Captain 보고, PR #25 계보) | 데스크톱↔스마트폰 아이디어 노트·그림 왕복은 **필수 · 미검증**(운영 활성화 뒤 K1–K5). 태블릿은 **미검증 · 비차단 후속 검증**. |
| 서버 · Storage | 시험 프로젝트 실제 그림 동기화(PR #21 · #25) | **34/34 PASS**(6-10-1) |

### 6-10-3. 운영 배포와 Captain 승인 완료 기준

- [PR #47](https://github.com/biwon7796-png/biblenote/pull/47) 운영 DB 적용과 기능 OFF 배포 완료. main `b72a5e7dacefd5d724829d906c8d30b09a2e235f` · [Pages 배포](https://github.com/biwon7796-png/biblenote/actions/runs/47628461244) 성공 · `VITE_SYNC_IDEAS=0`. 운영 회귀 32/32 · 로컬 아이디어 35/35 · PWA 갱신 11/11. 운영 DB 레코드 45건과 이미지 1건 보존 확인.
- Captain 활성화 승인에 따라 같은 main SHA에서 `VITE_SYNC_IDEAS=1`로 [Pages 수동 배포](https://github.com/biwon7796-png/biblenote/actions/runs/47634694977)를 완료했다. 운영 HTML·진입 번들 `index-DN-w6Lzm.js`·서비스 워커를 배포 산출물과 대조했다. 격리 합성 세션에서 토글 표시와 아이디어·기존 연구 노트의 모의 전송을 확인했고, 이 확인 과정에서 운영 Supabase 쓰기 요청은 0건이었다.
- Captain 승인: **데스크톱과 스마트폰의 실제 동기화 검증은 필수**다. 합성 아이디어 노트·첨부 그림의 왕복, 수정 반영, 삭제 전파를 [K1–K5](BINDER-PLAN.md#stage-4-운영-적용-절차-captain-승인-후)로 기록한다. 이 검증과 나머지 기존 완료 조건을 충족하면 Stage 4를 **CLOSED** 처리한다.
- 태블릿 실기기는 **미검증 · 비차단 후속 검증**으로 남긴다. 기존 브라우저 에뮬레이션 결과와 실제 태블릿 검증 결과를 구분한다. 태블릿 미검증은 Stage 5 착수의 차단 조건에서 제외한다. Stage 5 착수 판단, 운영 기능 활성화 승인 및 데이터 보호 절차는 기존 기준을 따른다.
- **2026-12-06 · Stage 4 CLOSED.** Captain의 데스크톱↔스마트폰 K1–K5 실기기 결과를 **PASS**로 기록했다. Captain은 새로고침 뒤 수정 반영과 마지막 합성 노트의 삭제 전파를 확인했다. 실기기 결과의 출처는 Captain 보고이며 K3 화면 캡처는 별도로 받지 않았다.
- 운영 DB 읽기 전용 대조에서 살아 있는 합성 제목 0건, 활성화 이후 아이디어 삭제 표식 확인. 삭제 표식에는 원래 제목이 남지 않으므로 서버 조회 결과는 삭제 전파 보고의 보조 근거다. `VITE_SYNC_IDEAS=1`, 비공개 이미지 보호 정책, 기존 가입 트리거 및 마이그레이션 1건을 재확인했다. 이미지 정리 및 기존 자료 삭제 작업을 실행하지 않았다. PR #44는 Draft HOLD를 유지한다.

## 6-11. Binder 5단계 — 대용량 백업과 복구 (Draft 검토)

- Captain의 Stage 5 착수 승인에 따라 main `61413f459ff438fb0126c16383db06b2ebc9712b`에서 작업했다. Stage 4 실기기 PASS와 CLOSED를 재사용했다. PR #44는 Draft HOLD를 유지했다.
- 병목: 기존 본문 검색은 IndexedDB 커서로 한 건씩 읽고, 복원은 레코드마다 읽기와 쓰기를 대기했다. 검색을 최대 512행 읽기로 바꾸고, 복원할 때 최대 256행씩 읽고 쓰도록 했다. 전체 복원은 하나의 트랜잭션이며, 중복 ID는 더 최근 수정일을 채택하고 같은 날짜의 기존 값을 유지한다.
- JSON v1 파일을 작은 문자열 조각과 별도 대형 레코드로 조립하고, 첨부 변환은 최대 4개씩 한다. 새 첨부에 선택적 SHA-256을 기록하고 복원 전에 검증한다. 기존 스토어·동기화 프로토콜과 문서 내보내기 분할 기준은 그대로 유지한다.

### 대용량 기준과 변경 후 비교

브라우저 검색의 전체 본문 검색, JSON 파일 내려받기, 빈 프로필 첫 복원 시간이다. 같은 합성 아이디어 자료와 이미지 1개를 사용했다. Chromium과 로컬 Vite 두 기준 서버에서 한 번씩 측정한 값이며, 테스트가 병행돼 시간 변동이 있다.

| 합성 아이디어 | 검색 전 → 후 | 백업 전 → 후 | 복원 전 → 후 | JSON 크기 전 → 후 |
| --- | --- | --- | --- | --- |
| 10,000건 | 178 → 92ms | 0.92 → 0.82초 | 3.80 → 1.85초 | 11.34 → 9.90 MB |
| 50,000건 | 852 → 467ms | 1.83 → 1.47초 | 49.21 → 26.01초 | 56.74 → 49.54 MB |
| 100,000건 | 1,604 → 750ms | 2.78 → 2.70초 | 99.60 → 94.77초 | 113.49 → 99.09 MB |

- 세 규모 모두 마지막 검색 결과·첨부 참조·이미지 바이트 SHA-256 일치. 같은 파일을 다시 복원하면 모든 기존 레코드를 유지하고 새 레코드나 이미지를 추가하지 않았다. 10만 건 복원 대기 시간과 휴대폰 메모리·저장소 한계는 후속 검증 대상으로 남긴다.
- `tests/binder-recovery.cjs`: 구형 v1 임의 이미지 ID, 첨부 변조 시 기존 자료 보존, 동일 ID와 수정일, 533번째 쓰기에서 강제 저장 장애 뒤 전체 롤백 및 재시도, JSON 조각보다 큰 첨부 바이트를 확인했다. 새 프로필에 백업을 가져오는 흐름은 기기 분실 복구를 모의한다.
- PWA 갱신 11/11: 이전 IndexedDB 스키마와 저장형, 연구 노트·아이디어 본문·이미지 SHA-256, 오프라인 재열기 보존. TypeScript 검사와 개역한글 사전 검사를 포함한 기본 운영 형태 빌드 통과.

### 기존 회귀와 남은 검토

- 기존 브라우저 스위트 27종 실행. 읽기·연구·인쇄 및 복원 E2E 32/32, 이미지 35/35, 아이디어 35/35, Markdown 38/38, 설교 55/55, 서재 36/36. 모의 동기화 28/28과 이미지 동기화 25/25도 통과했다.
- 편집기 오프라인 콘솔 2건(27/29), 탐구 복사 검사 1건(22/23), 설교 PDF 프리셋 글꼴 1건(10/11), 테마 회색·분홍 대비 1건(14/15)은 동일 환경의 Stage 4 기준에서도 재현했다. 통합 문서 내보내기 30/31에서 LibreOffice 재변환은 로컬 실행 파일 부재로 미검증이다. 기존 JSON 복원과 Word 문단 대조, Chromium 인쇄는 통과했다.
- 운영 DB · 실제 사용자 자료 · 실제 클라우드 10만 건 시험 · 병합 · 배포는 승인 대상이다.

### 6-11-1. Stage 5 운영 배포 · CLOSED (2026-12-06, KST)

- [PR #48](https://github.com/biwon7796-png/biblenote/pull/48)의 승인 HEAD `f62744b755cf6d09df360b7357c1068687569061`를 조건으로 병합했다. 승인 기준 main은 `61413f459ff438fb0126c16383db06b2ebc9712b`, 배포 커밋은 `2424b1e31ffe2f836c6cfdccabc4b00431a72c6f`이다. [Pages 자동 배포 47643086679](https://github.com/biwon7796-png/biblenote/actions/runs/47643086679) 성공.
- 운영 응답의 HTML, `index-BeE536px.js`, `sw.js`를 Pages 산출물과 바이트 단위로 대조했다. 진입 번들 SHA-256은 `237914c647f1be282d2d0d1ec8b24b949c9f267b17fe9e33d57dce870b02f5e2`이다.
- 동일한 격리 Chromium 프로필에서 이전 운영판 `index-DN-w6Lzm.js`의 합성 자료 기준선 2/2, 실제 운영 PWA 갱신 11/11 PASS. 새 서비스 워커 활성화, 이전 진입 번들 캐시 제거, IndexedDB v1의 4개 저장소 스냅숏 일치, 합성 연구 노트·아이디어 노트·이미지 참조 보존, 오프라인 재열기, 콘솔 오류 0을 확인했다. 합성 이미지의 전후 SHA-256은 `bc4985ea0def9df56671e231f8793ba0e8d97f5745dbfba684931fcf5a71c2cb`로 일치했다.
- Stage 4의 `VITE_SYNC_IDEAS=1`을 유지했다. 실제 운영 번들에서 설정과 합성 아이디어·연구 노트 전송을 모의 응답으로 검증했다. 운영 Supabase에 쓰기는 0건이다. Stage 4 실제 데스크톱·스마트폰 결과는 6-10-3절을 재사용한다. 운영 DB와 가입·결제 정책 변경 및 실제 사용자 자료 삭제는 없었고 PR #44 Draft HOLD를 유지한다.
- **미구현** — 독립 분할 백업 파일, 백업 전체 체크섬. 현재 JSON 한 파일을 내부 조각으로 조립하며 첨부 바이트 SHA-256을 검증한다.
- **미검증 후속** — 실제 스마트폰 및 실제 클라우드에서 각각 10만 건, Stage 5 환경의 LibreOffice 재변환. 6-11절의 기존 재현 결함은 운영 유지보수로 관리한다.
- Stage 5를 CLOSED 처리하고 정상 운영 및 유지보수로 전환한다.

## 6-12. 성경문학지도 대제목 · 소제목 (PR #49 · 2026-12-06 운영 반영 · CLOSED)

- 본문 위에 『말씀의 숲 성경문학지도』 거시 문학 구획(대제목 238)과 세부 문학 단락(소제목 2,494)을 시작 절 위에만 표시한다. 자세한 출처 · 범위 · 검증은 `docs/LITMAP.md`.
- 원천: 공개 웹북 `reader.html` (`malsum-forest-site@43057b7`, SHA-256 `88077223…a756`, `public-reader-20261116`). 제목 · 경계 · 계층만 옮겼다(요약 · 해설 · 이미지 제외). 새 연구 · 제목 생성 · 경계 변경 없음. 원천 빈 자리 시 72:20 은 그대로.
- 설정 → 문학 구조 제목: 대제목 + 소제목(기본) · 소제목만 · 제목 없이 본문만 (`Settings.literaryHeadings`, 기존 저장 체계). 출처 문구는 설정과 사용 안내에 표시.
- 로컬 자료 `public/litmap/headings.json` — 서비스 워커 미리 저장, 오프라인 동작. 새 DB · 외부 API · 유료 인프라 없음. 사용자 자료 · 백업 · 동기화 형식 변경 없음.
- 시험: `node tests/litmap-data.cjs`(원천 대조는 `LITMAP_SOURCE=…`) · `node tests/litmap.cjs`. 결과는 PR 본문에 기록한다.
- Stage 1~5 CLOSED 유지 · PR #44 HOLD 유지 · 실제 태블릿 HOLD 유지.

### 6-12-1. 운영 배포 · CLOSED (2026-12-06, KST)

- Captain 승인(조건부 운영 배포)에 따라 [PR #49](https://github.com/biwon7796-png/biblenote/pull/49)를 검증 HEAD `1088e6faa16665841883577ba23e5e735543666d` 조건으로 병합했다. 기준 main `fe39b6d`, 병합 커밋 `4f2212c6092c9758e3f96f44f224cc9390d20da8`, [Pages 배포 47652251086](https://github.com/biwon7796-png/biblenote/actions/runs/47652251086) 성공.
- 병합 전 같은 빌드: litmap-data 11/11(원천 2,732개 전수 대조 · 해시 일치) · litmap 44/44 · 기존 회귀 16개 시험 모두 통과 · PWA 갱신 11/11(이전 main → 새 빌드, 합성 밑줄 · 필기 · 연구 노트 · 설정 · 아이디어 · 그림 완전 일치, 갱신 뒤 기본 제목 표시 · 오프라인).
- 운영 확인: 운영 `litmap/headings.json` 이 검증 파일과 바이트 동일(SHA-256 `7e03ff0a…8569`), 서비스 워커 사전 캐시 포함. 운영 진입 번들 `index-CW0nK6Zz.js`. 운영 사이트 대상 `tests/litmap.cjs` **44/44** — 1,189장 전부 화면 = 자료(대제목 238 · 소제목 2,494), 세 표시 방식과 저장, 출처 표기, 5 테마 × 3 화면 크기, 오프라인. 격리된 합성 프로필만 사용(로그인 · 서버 쓰기 없음).
- 원천 권위: `malsum-forest-site` origin/main `43057b7`, `reader.html` SHA-256 `88077223…a756` — 추출 시점과 같음.
- 운영 DB · 클라우드 동기화 · 가입 · 결제 정책 변경 없음. 실제 사용자 자료 변경 없음. PR #44 HOLD · Stage 1~5 CLOSED 유지. 실제 태블릿 검증은 HOLD(모의 화면 크기만).
- **성경문학지도 통합 CLOSED** — 정상 운영으로 복귀. 원천 대표본이 바뀌면 `docs/LITMAP.md` 의 다시 만들기 절차로 갱신하고 Captain 승인 뒤 반영한다.

## 6-13. Connected Knowledge 1단계 (Draft · 승인 전 병합·배포 금지)

- 연구 노트 위키 링크(`[[`) · 영구 주소 `bn:study/ID` · 역링크 · 관련 기록 패널 · 백업/Markdown 보존. 자세한 내용 `docs/KNOWLEDGE.md`.
- 운영 DB · 가입 · 결제 · 인증 변경 없음, VerseNote · Underline 변경 없음. xref · 서재 동기화는 DB 마이그레이션이 필요해 보류(별도 승인).

## 6-14. 주석모드 3단 연구 작업실 (BN-COMMENTARY-WORKSPACE-01 · Draft · 승인 전 병합·배포 금지)

- 브랜치 `claude/busy-pasteur-nc0zk5`. 기존 주석모드를 **성경 본문 / 개인 주석·연구 / 연구 연결** 3단 작업실로 확장했다. 별도 앱 · 새 저장소 · DB 스키마 변경 없음.
- 새 파일: `src/components/commentary/Workspace.tsx`(중앙 · 오른쪽 패널), `src/lib/studyOutline.ts`(목차 · `[핵심 연구]`/`[더 깊은 연구]` 표지 찾기), `src/styles/commentary.css`, `tests/commentary-workspace.cjs`(`npm run test:commentary`).
- 기존 코드 변경은 최소: `App.tsx`(상태 · 배치 · 토글), `Chapter.tsx`(`StudyMarks.verseIcon` 선택 항목, `NoteItem` export), `types.ts`(`Settings.annotWs` 선택 항목 — 기기별 화면 설정, 동기화·백업 대상 아님).
- 재사용: `relatedOf`(백링크 · 자동 연결 · 같은 본문), `useChapterXrefs`(관련 구절 · 개인 관주 · `XrefPopover` 편집), `extractSources`(출처), `richForPrint`(본문 표시), `NoteItem`(절 메모 편집 · IME · 자동저장), 서재 `rangeHitsVerse` · `statusBadge`.
- 원고 보호: 연구 원고는 읽기 전용으로 표시만 한다. ‘핵심 연구 / 더 깊은 연구’ 탭은 원고 안 표지 문단 위치로 **스크롤만** 하고 나누거나 요약하지 않는다. 표지가 없으면 안내만 표시. 새 연구 자동 생성 없음.
- 반응형: 1280px 이상 3단(패널 너비 조절 · 오른쪽 접기), 768~1279px 2단 + 연결 서랍, 767px 이하 기본은 **기존 인라인 주석**(위쪽 ‘연구 작업실’ 버튼으로 전환하면 성경/주석·연구/연결 화면 전환). 데스크톱·태블릿도 위쪽 ‘인라인 보기’로 기존 카드 화면에 돌아갈 수 있고, 선택은 기기에 기억된다.
- 기존 시험 중 데스크톱 인라인 카드를 검사하던 7개(research · library · editor-format · research-paste · orig-fonts · images · research-colors)는 시작 시 ‘인라인 보기’로 전환하도록 한 줄 추가했다(검사 내용 변경 없음).
- 실제 자료 검증: 운영 DB 읽기 전용 조회로 창세기 1장 연구 18편의 ID · 메타 · 원고 MD5를 확인했고, 저장소 밖 임시 사본(`WS_FIXTURE`)으로 22/22. 실제 자료와 화면은 저장소에 넣지 않았다.

### 6-14-1. 프로토타입 대비 시각 개선 (같은 Draft)

- 참조 프로토타입 화면과 나란히 비교해 맞췄다: 주석 작업실 머리를 한 줄(‹ › · 탭 · 목록/목차/글자 크기/집중 아이콘 · ‘연결’)로, 본문 위 머리(번호 · 범위 · 날짜 · 편집기에서 열기 · 등록 정보), 오른쪽 연결 패널(아이콘 · 개수 알약 · 접기 화살표 · 관련 구절은 글자 칩), 원고 속 ‘관주:’ 문단은 상자로, 그 안의 성경 주소는 누르면 왼쪽 본문으로 이동(이전 위치 복귀 가능). 표는 지면 너비로.
- 원고 HTML은 바꾸지 않는다 — 위 표시는 화면에 그린 뒤 DOM 에만 붙인다(`ws-vref` · `ws-xref-p` · `ws-table`, 저장본에 없음을 시험으로 확인). 주소 찾기는 기존 `findMentions` 정규식을 재사용한 `findMentionSpans`(`src/library/parse.ts`).
- 화면 글자(메뉴 · 패널 머리 · 목록 · 설정)는 고딕 `--ui`(Pretendard, `src/styles/ui-font.css`), 성경 본문 · 연구 원고 · 설교 원고 · 필기는 기존 명조 그대로. Pretendard 는 첫 화면 뒤 한가할 때 불러오며, 완전 오프라인을 위해 서비스 워커가 미리 저장한다(사전 캐시 +3.1MB).
- 원고 작성자가 넣은 글자 색(빨강 등)은 그대로 둔다(프로토타입은 검정) — 원고 불변 원칙.

## 6-15. 설교 개요·원고 공통 작업 환경 (BN-SERMON-WORKSPACE-UX-001 · 같은 Draft)

- 기존 설교 준비 모드(PR #6 · #11 · #29)를 이어서 고쳤다. 새 모드 · 새 저장소 · DB 스키마 변경 없음.
- 화면 구성 4가지: **작성만**(집중) · **성경 + 작성** · **자료 + 작성** · **자료 + 성경 + 작성**. 작업실 탭 줄 오른쪽 구성 단추(자료함 · 개요 · 원고 탭 공통). 자료+작성은 가운데 성경을 감추고(읽던 자리 기억) 작성 칸이 남은 너비를 쓴다.
- 왼쪽 자료 패널 탭: 설교 목록(기존) · **자료함**(설교용 발췌 — 읽기 전용, ‘원본 열람’ 은 기존 `StudyPeek` · 서재 · 아이디어 노트) · **개요**(핵심 메시지 · 구성). 원고를 쓰며 개요를 옆에 펴 둘 수 있다.
- 기억: `Settings.sermonPanels` 에 선택 항목 `view` · `prev`(집중 전 구성) · `ref`(왼쪽 패널 탭)을 더했다. 예전 설정은 `listOpen` 으로 3단/2단을 그대로 읽는다.
- 구성을 바꿔도 작업실·편집기는 같은 자리에 그대로 있다(다시 만들지 않음) → 입력 · 한글 조합 · 자동저장이 끊기지 않는다(시험: 입력 직후 4번 전환, 같은 편집기 · 저장 확인).
- 원고 속 연구 카드 오른쪽 위 ✕ (TipTap `RefCard` 노드 뷰, 편집 화면에서만): 원고에서 카드 한 개만 뺀다. 자료함 발췌 · 개요 연결 · 원본 연구는 그대로, 되돌리기(Ctrl+Z) 가능. 저장 HTML(`renderHTML`) · 강단 보기 · 인쇄에는 단추가 없다.
- 좁은 화면(1000px 미만)은 기존처럼 작업실이 겹쳐 열리며 구성 단추를 보이지 않는다.
- 공통 레이아웃 검토: 주석 작업실과 설교 작업실은 둘 다 연구 모드 격자(`.layout.research`) · `Resizer` · 접힘 레일을 이미 공유한다. 이번에는 칸 내용이 달라 새 공통 컴포넌트를 만들지 않고 이 기반을 그대로 썼다.
- 시험: `tests/sermon-workspace.cjs`(`npm run test:sermon-workspace`). 기존 `tests/sermon.cjs` 는 구성 단추가 글자(3단/2단/집중)에서 아이콘으로 바뀌어 선택자만 `data-view` 로 바꿨다(검사 내용 같음).

## 6-16. 성경 읽기 — 여러 단 · 한 장 맞춤 · 읽기 공간 (BN-UNIFIED-WORKSPACE-UX-01 · 같은 Draft)

- 데스크톱(1000px 이상) 읽기 모드 장 머리에 **1단 · 2단 · 3단 · 한 장 맞춤**. 1단은 기존 스크롤 읽기 그대로(기본값). 휴대폰 · 다른 모드는 바뀌지 않는다.
- 구현: `src/components/ReadPager.tsx`(`useReadPager` · 아래 막대) · `src/styles/read-pager.css`. 본문 DOM(절 · 밑줄 · 필기 · 문학 제목)은 그대로 두고 CSS 다단(column)으로만 배치하므로 누락 · 중복 · 순서 바뀜이 생길 수 없다. 넘치면 같은 높이의 단이 옆으로 이어지고 화면 너비만큼씩 넘긴다. `Chapter.tsx` 에는 글자 없는 끝 여백(`.pg-tail`, 마지막 덜 찬 쪽까지 넘기기 위함) 하나만 더했다.
- 한 장 맞춤: 실제 너비·높이를 재서 글자 크기(설정값 → 최소 16px) · 행간(설정값 → 최소 1.55) · 단 수(1~3, 단 너비 16~36자) 순으로 줄여 보며 한 화면에 들어가는 가장 큰 배치를 고른다. 들어가면 단 길이를 고르게(balance), 최소값으로도 안 되면 설정 글자 그대로 페이지로 나눈다. 절은 가능하면 단 사이에서 나뉘지 않는다(`break-inside: avoid`).
- 조작: 아래 막대(앞뒤 장 · 배치 · 쪽 ‹ n/N › · 글자 · 행간 · 전체 화면), 키보드 ← → / PageUp · PageDown(페이지 먼저, 끝 쪽에서 장 넘김, 앞 장은 마지막 쪽부터). 화면 크기 · 패널 개폐 때 다시 배치하며 보던 첫 절이 있는 쪽을 유지. 음성 읽기 · 검색 이동(`scrollIntoView`)은 그 절이 있는 쪽으로 맞춘다. 배치는 `Settings.readLayout`(선택 항목)에 기억.
- 읽기 공간: 읽기 모드의 오른쪽 연구 노트 패널은 **기본으로 닫혀 있고** 위쪽 ‘연구 노트’ 단추를 누를 때만 연다. 연 상태는 그 탭에서만 기억한다(`sessionStorage` `bn-study-panel` — 새로고침은 유지, 새로 열면 닫힘). 예전 설정값 `showStudyPanel` 과 연구 노트 자료는 지우지 않았다. 순수 읽기는 기존처럼 보조 패널을 모두 숨긴다.
- 시험: `tests/read-pager.cjs`(`npm run test:read-pager`) — 창 1 · 24, 시 23 · 119, 롬 8, 마 5 × 1920×1080 · 1366×768 × 2단 · 3단 · 한 장 맞춤, 모든 쪽을 넘기며 절 누락 · 잘림 · 본문 글자 동일 · 가로 스크롤 확인. 1920×1080 에서 창세기 1장은 한 장 맞춤 1쪽(3단 21px).

### 6-16-1. 세션 종료 시점 상태 (2026-12-12 · 사용자 지시로 작업 중단)

**완료 (커밋됨 · Draft PR #63 브랜치 `claude/busy-pasteur-nc0zk5`, 운영 배포 없음)**
- 6-14 주석 작업실, 6-14-1 시각 개선, 6-15 설교 작성 환경, 6-16 여러 단 읽기 · 연구 노트 패널 기본 닫힘.
- 기존 시험 수정(검사 내용 동일, 준비 단계만): `tests/sermon.cjs`(구성 단추 선택자 → `data-view`), `tests/tts.cjs`(설정 직접 쓰기 전 600ms 대기 — 앱의 250ms 모아 쓰기와 경합), `tests/e2e.cjs` · `tests/marks.cjs`(새 프로필에서 연구 노트 패널을 먼저 연다).
- 화면 글꼴 Pretendard 는 정적 import + 서비스 워커 사전 캐시(오프라인 시험 통과 조건). 쉬는 틈 동적 import 는 tts 시험을 깨뜨려 되돌렸다.

**시험 결과 (마지막 빌드 기준)**
- 통과: read-pager 13/13(1920 · 1366 · 휴대폰) · sermon-workspace 15/15 · commentary-workspace 23/23 · e2e 32/32 · marks 27/27 · editor-format 19/19 · research-paste 32/32 · tts 25/25.
- 패널 기본 닫힘 **이전** 빌드의 전체 회귀: 나머지 브라우저 시험 · 단위 시험 · sync 24/24 · image-sync 24/24 모두 통과.
- **미확인**: 패널 기본 닫힘 · 세션 기억을 넣은 **마지막 빌드로 전체 회귀를 끝까지 돌리지 못했다**(사용자 지시로 중단). 다음 세션에서 한 번 전체 회귀 권장 — 특히 데스크톱 읽기 모드에서 `.study` 패널을 처음부터 기대하는 시험(images · litmap · chatgpt-diagram · editor 등은 이미 ‘없으면 연다’ 처리가 있음).
- `library.cjs` 보안 항목 1건 “fetch failed”(`library.cjs:922`, Node fetch 로 sw.js 받기) — 미리보기 서버(4190)에서만 나고 4173 에서 단독 실행 시 36/36. 시험 환경 문제로 보이나 원인 미확정.
- `autolink.cjs` 1건(자동 연결 해제 후 재생성)이 한 번 실패, 다음 실행에서 13/13 — 간헐 실패 가능성.

**남은 위험 · 할 일**
- 여러 단 마지막 쪽에서 빈 단에도 단 구분선이 보인다(끝 여백 `.pg-tail` 때문, 기능 영향 없음).
- 참조 프로토타입과 설교 · 읽기 화면은 직접 비교하지 못했다(사이트 접속 불가).
- 병합 · 운영 배포는 승인 대기.

### 6-17. 브랜드 영역 → 홈 이동 (BRAND-HOME-NAVIGATION-01 · 2026-12-24)

규칙: 앱의 좌측 상단 브랜드 영역은 홈 이동 기능을 제공한다. 별도의 홈 버튼을 불필요하게 추가하지 않는다.

- 홈 = **마지막으로 읽던 장의 성경 읽기 모드**. 로고 · 이름 · 부제가 단추 하나(`TopBar` 의 `.tb-brand`, 레이블 ‘홈으로 이동’)이고, 동작은 `App.tsx` 의 `goHome`.
- 페이지를 새로 열지 않는다. 대기 중인 입력을 먼저 저장하고(`flushSaves`), 실패한 입력은 기존 방식대로 메모리에 남아 자동 재시도한다. 본문을 가린 화면(집중 읽기 · 좁은 창 작업실 · 설교 자료 보기 · 연구 기록)에서 오면 가리기 전 읽던 자리로 돌아간다.
- 배치 · 글꼴 · 색은 그대로. 420px 이하 휴대폰은 기존 배치대로 로고가 없고 ‘읽기’ 단추가 같은 홈이다. 성구 검색 · 연구 서재 · 아이디어 노트는 막대를 덮는 전체 화면이라 닫은 뒤 누른다.
- 시험: `tests/brand-home.cjs`(`npm run test:brand-home`).

### 6-18. 전문 연구 방법론과 조합 엔진 1단계 (2026-12-26 · 브랜치 `feature/bn-research-methods-01`)

- 화면 변화 없음. 엔진과 시험만 있다. 구조와 규칙은 `docs/research-methods/README.md`.
- 전문 방법론 원문은 공개 저장소에 넣지 않는다. push 전에 `tools/research/check-private.cjs`를 돌린다.
- 시험: `npm run test:research-methods`. 병합 · 배포 · 화면 연결(2단계)은 승인 대기.

### 6-19. 전문 연구 화면 2단계 (2026-12-26 · 같은 브랜치)

- 탐구 → AI 연구 질문에 ‘기본 질문 / 전문 연구’ 를 두었다. 기본 질문 10종과 노트 저장 구조는 그대로다.
- 시험: `npm run test:research-ui`(16). VERIFY: 실제 휴대폰, Safari · Firefox, 외부 AI 답변의 품질.
- `tests/explore.cjs` 의 AI 질문 복사 항목은 Windows 에서 클립보드 줄바꿈 때문에 실패한다(이 변경 이전에도 같음).
- 엔진 1.1: 범위 · 밀도 · 목표 분량 · 연구 초점 · 긴 본문 나누기. 시그니처는 설계만 있다: `docs/research-methods/scope-density-signature.design.md`. 병합 · 배포는 승인 대기.

### 6-20. AI 답변 가져오기 개선 (2026-12-26 · 같은 브랜치 · JUDE-STUDIO-AI-RESEARCH-COMPLETE-WORKFLOW-01)

- 탐구 → ‘AI 답변 가져오기’: 큰 붙여넣기 단추 → 편집기 자체가 미리보기 → ‘연구 노트로 저장’. 단추 · Ctrl+V · 휴대폰 키보드 입력이 모두 `RichEditor` 의 한 붙여넣기 경로(`handlePaste`)를 지난다. 변환기는 기존 `marked` 하나다(각주만 더함).
- 서식이 자동으로 바뀌지 않은 글은 ‘서식으로 바꾸기’ 로 바꾼다. 되돌리기를 누르면 바꾸기 전 원문으로 돌아간다. 원본 답변은 저장하기 전까지 화면 메모리에만 두고, 노트에는 서식을 적용한 글이 저장된다.
- 시험: `npm run test:ai-answer`(320 · 390px, 12 × 2). `tests/fixtures/ai-report-synth.md` 는 합성 자료다. VERIFY: 실제 휴대폰 키보드 · iPhone Safari 클립보드. 병합 · 배포는 HOLD.

## 7. 다음 할 일

정상 운영 및 유지보수 단계. Stage 5 운영 검증을 마쳤으며 대규모 기능 개발을 종료했다.

1. Binder Stage 2(Markdown 가져오기 · 내보내기)는 PR #37로 병합 · 운영 반영을 마쳤다(6-8, 운영 552/552 · PWA 갱신 11/11). 남은 HOLD는 6-8절에 구분해 두었다.
   Binder Stage 3(통합 내보내기 · 출력)는 PR #43으로 병합 · 운영 반영을 마쳤다(6-9, 운영 binder-export 31/31 · markdown 38/38 · PWA 갱신 11/11 · 기존 자료 6/6). **Stage 3 CLOSED.** 남은 HOLD(실제 Word · 한글 · Google 문서, 실제 모바일 인쇄, 실제 기기)는 6-9절.
   Stage 4(아이디어 노트 클라우드 동기화)는 **CLOSED**(PR #47, 6-10-3). 데스크톱↔스마트폰 필수 실기기 검증 PASS. 태블릿은 미검증 상태의 비차단 후속 항목이며, Stage 5 착수는 기존 절차로 판단한다.
   Stage 5(대용량 안정성 및 자산 보존)는 **CLOSED**(PR #48, 6-11-1).
   성경문학지도 대제목 · 소제목 본문 표시는 **CLOSED**(PR #49, 6-12-1).
   휴대폰 AI 답변 붙여넣기(PR #44)는 HOLD — 운영판에서 결함 재현 안 됨(6-9). 브랜치 · `tests/paste-lab/` 진단 도구 · 시험은 보존, 다른 기기에서 재현되면 다시 연다.
2. 향후 통합 내보내기와 클라우드 동기화 단계에서는 아이디어 노트뿐 아니라 아래 자료의 보존과 이동 가능성도 함께 검토한다.
   - 직접 쓴 장 개요(서재 `lib:` · `origin`)
   - 관련 본문 연결(`xref:`)
   - 연구 서재 자료
3. 후속 경미한 결함 두 건(6-5절)은 작은 수정 PR로 처리한다.
4. ~~약 1000px 위쪽 도구줄 겹침(6-6절)~~ → PR #36에서 해결했다(6-7절).

새 작업은 최신 main에서 새 브랜치로 시작하고, 운영 배포 전 이 문서 4절의 시험을 같은 빌드에서 돌린다.
