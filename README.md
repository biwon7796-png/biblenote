# BibleNote (바이블노트)

> 읽을수록 완성되는 나만의 성경책

개인 성경 연구·묵상 노트 — V0.1 시제품

성경을 한 장씩 읽으며 컬러 펜으로 밑줄을 긋고, 구절 바로 아래에 작은 글씨로 필기하고,
장마다 연구 노트를 쌓아 가는 독립형 웹앱입니다. 서버·로그인·유료 API 없이 이 기기 안에서만 동작합니다.
JudeBible / Jude Lee OS 와 코드·데이터·저장소를 전혀 공유하지 않는 별도 프로젝트입니다.

## 실행

```bash
npm install
npm run build
npm run preview        # http://localhost:4173
# 개발 중에는: npm run dev
```

설치형 앱(PWA): 크롬/엣지 주소창의 설치 아이콘, iPhone·iPad 는 Safari 공유 → ‘홈 화면에 추가’.
한 번 열면 본문·글꼴·앱 전체가 저장되어 오프라인에서도 열립니다.

## 웹에서 쓰기 · 설치

**https://biwon7796-png.github.io/biblenote/**

- **iPhone·iPad (Safari)**: 주소를 연다 → 공유 버튼 → ‘홈 화면에 추가’
- **Android (Chrome)**: 주소를 연다 → 메뉴(⋮) → ‘앱 설치’ 또는 ‘홈 화면에 추가’
- **PC (Chrome·Edge)**: 주소창 오른쪽의 설치 아이콘 → ‘설치’

한 번 열면 성경 66권·글꼴·앱 전체가 기기에 저장되어 인터넷 없이도 열립니다.
필기와 연구 노트는 **그 기기의 브라우저 안에만** 저장되며 어떤 서버로도 보내지 않습니다.
다른 기기로 옮길 때는 설정 → ‘JSON 백업 내려받기’ → 새 기기에서 ‘백업에서 복원’.
(같은 기기라도 브라우저·주소가 다르면 저장 공간이 따로입니다. 예: 로컬 개발 주소의 필기는 배포 주소에 보이지 않음)

### 배포 (GitHub Pages)

`main` 에 push 하면 `.github/workflows/deploy-pages.yml` 이 빌드(개역한글 완전성 검사 포함)한 뒤 Pages 에 배포합니다.
처음 한 번만 저장소 **Settings → Pages → Build and deployment → Source: GitHub Actions** 로 설정합니다.
배포 빌드는 `BASE_PATH=/biblenote/` 로 만들어지고, 로컬 개발·미리보기는 `/` 를 씁니다.

```bash
BASE_PATH=/biblenote/ npm run build && BASE_PATH=/biblenote/ npm run preview   # 배포와 같은 경로로 미리보기
APP_URL=https://biwon7796-png.github.io/biblenote/ npm run test:e2e          # 배포 주소에서 테스트
```

## 사용법

| 하고 싶은 일 | 방법 |
|---|---|
| 밑줄 | 본문을 끌어(모바일은 길게 눌러) 선택 → **밑줄**. 이미 그은 곳에 다른 색으로 그으면 겹친 부분만 새 색으로 바뀜(겹쳐 쌓이지 않음) |
| 형광펜 | 선택 → **형광펜** (노랑·연두·하늘·분홍·주황·보라). 밑줄과 따로 칠하고 따로 지움 |
| 색 고르기 | 선택 도구의 동그란 색 버튼 → 밑줄 4색 · 형광펜 6색 (고르면 바로 칠함). 마지막 색은 밑줄·형광펜 따로 기억 |
| 밑줄 + 필기 | 선택 → **밑줄 + 필기** → 구절 아래에 바로 입력 |
| 밑줄 없이 필기 | 선택 → **필기만**, 또는 절 번호를 눌러 **필기 쓰기** |
| 절 전체 밑줄 | 절 번호 → **절 전체 밑줄** |
| 밑줄 색 변경·삭제 | 밑줄을 누름 → 색 / **밑줄 지우기** (연결된 필기는 남음) / **밑줄과 연결 필기 지우기**. 연결된 밑줄과 필기는 어느 쪽에서 색을 바꿔도 함께 바뀜 |
| 지우기 | 선택 도구의 휴지통 → 밑줄만 · 형광펜만 · 밑줄과 연결 필기 · 절의 표시·필기 모두 (있는 것만 보임). 절 번호 → 지우기 → 밑줄만 · 형광펜만 · 필기만 · 밑줄+연결 필기 · 모두. 지운 뒤 **실행 취소** |
| 필기 색 변경·삭제 | 필기를 누름 → 색 / **지우기** (내용을 모두 지우면 자동 삭제) |
| 들여쓰기 | 필기·연구 노트에서 `Tab` / `Shift+Tab` |
| 펜 고르기 | 상단 **가** 버튼 — 밑줄 색과 글씨 색을 따로 선택 (기본 빨강) |
| 보기 모드 | 머리의 **성경 읽기 · 연구 모드 · 주석 모드 · 설교 준비** (마지막 모드 기억). 모든 모드는 같은 연구 데이터를 씀 |
| 순수 읽기 | 성경 읽기 모드의 **순수 읽기** — 밑줄·형광펜·필기·연구 번호·색·브래킷·곡선·+·연구 패널·선택 도구를 모두 숨김 (데이터는 그대로). 설정 → 표시에서 항목별로 켜고 끔 |
| 여러 절 연결 | 연구 모드에서 절 번호 클릭(선택/해제) · Shift+클릭(연속) · 절 번호 끌기 · 모바일은 절 번호 길게 누르기 → 아래 막대의 **+ 연구 노트**. 절 옆 **+** 는 그 절(선택 중이면 선택 범위)로 바로 만듦 |
| 연구 모드 | 왼쪽 연구 목록(검색·태그·정렬·현재 장/전체) · 가운데 본문(번호·색 막대·브래킷) · 오른쪽 편집기(제목·범위·태그·색·서식). 경계를 끌어 너비 조절, 접기, 전체 화면 편집 |
| 주석 모드 | 연결된 마지막 절 아래 접이식 연구 노트, 모두 펼치기/접기, ‘연구 모드에서 편집’ |
| 설교 준비 | 왼쪽 설교 탐색기(새 설교·검색·상태/즐겨찾기/예배/태그·관련 연구 자산·같은 본문의 과거 설교) · 가운데 본문(절 선택 → 자료에 담기·주본문·관련 본문) · 오른쪽 작업실 **자료함 · 개요 · 원고**. 원고는 3단/2단/집중, **강단 보기**(읽기 전용·글자 크기·어두운 지면·단락 이동·타이머·마지막 위치 기억), 인쇄(원고/개요/둘 다/자료)·txt·html 내보내기. 모바일은 ‘목록’ 서랍과 ‘작업실’ 전체 화면 |
| 연구 서재 | 머리의 책장 단추 — 모든 보기 모드에서. 자료 등록(파일 내용 가져오기 · 원본 참조 · 발췌 붙여넣기 · URL 참조), 제목·저자·태그·원어·성경 구절 검색(명시 연결과 본문 언급 구분), 본문 검색(쪽·단락), 유형·성경책·저자 필터, PDF 열람(쪽·확대·목차·찾기·북마크·PDF 쪽/책 쪽), 원본 다시 연결, 저장 공간. 연구 모드 오른쪽 **[내 연구][연구 자료]**, 주석 모드 표시 선택, 발췌 → 연구 노트·설교 자료 |
| 연구 노트 | 상단 문서 아이콘. 넓은 화면은 오른쪽 패널, 모바일은 덮개 화면 (성경 읽기 모드) |
| 연구 노트 서식 | 패널 위 도구 모음 — 글꼴 · 크기(12–32px) · 제목 1–3/인용문 · 굵게/기울임/밑줄/취소선 · 글자색 · 형광펜 · 목록 · **⋯** (위·아래첨자, 들여쓰기, 정렬, 서식 지우기) · 실행 취소/다시 실행. 글자를 고르고 바꾸거나, 커서만 두고 바꾸면 이어 쓰는 글자에 적용 |
| 원어 | 히브리어 문단은 자동으로 오른쪽부터(RTL), 모음기호·악센트·헬라어 기식부호 그대로 저장. 글꼴 ‘히브리어’·‘헬라어’ 로 원어 전용 글꼴 지정 |
| 출력·PDF | 상단 프린터 → 범위(전체/절 범위)·A4/A5·필기/연구 노트 포함 선택 → **인쇄 · PDF 저장** |
| 글자 크기·줄 간격, 백업·복원 | 상단 설정 |
| 장 이동 | 상단 ‹ ›, 키보드 ← →, 제목을 누르면 현재 권의 장 목록 → ‘다른 권’ 으로 66권 |

## 구조

```
public/bible/<번역본ID>/      성경 본문 (읽기 전용 정적 JSON, 오프라인 캐시)
  index.json                  번역본 정보(이름·출처·검증 상태)와 권·장 목차
  GEN.json …                  권 본문 { book, chapters:[{ chapter, superscription?, verses:[{v,t}] }] }
data-src/krv/                 개역한글 원본·출처 기록
data-src/brand/               로고 원본 (app-icon.webp 정사각형 · og-banner.webp 가로 배너)
scripts/make-brand-assets.cjs 로고 원본 → 파비콘·앱 아이콘·상단 로고(public/icons)·공유 이미지(public/og-image.jpg)
scripts/krv/                  개역한글 생성·검사·대조 도구
scripts/import-bible.mjs      다른 번역본용 TSV → 본문 JSON 변환기
src/data/migrations.ts        번역본 ID 이전 등 앱 수준 데이터 이전
scripts/books.mjs             66권 ID·한글 이름
src/data/db.ts                IndexedDB 스키마·마이그레이션 (사용자 데이터)
src/data/backup.ts            JSON 백업·복원·백업 형식 마이그레이션
src/data/useChapterNotes.ts   장 단위 필기 상태 + 자동 저장
src/components/               화면 (본문, 연구 노트, 출력, 설정 …)
src/editor/                   연구 노트 서식 편집기 (도구 모음, 확장, 허용 목록 정제, 글꼴)
src/styles/app.css            화면 조판
src/styles/print.css          인쇄 조판 (미리보기와 공용)
tests/e2e.cjs                 Playwright 실제 브라우저 검증 + 스크린샷
tests/editor.cjs              연구 노트 편집기 검증 (29항목)
tests/marks.cjs               본문 밑줄·형광펜·연결 필기 검증 (27항목)
tests/research.cjs            통합 연구 플랫폼 검증 (42항목)
src/components/research/      연구 목록 · 연구 편집기 · 곡선 · 주석 카드 · 선택 막대 · 패널 조절
src/lib/marks.ts              밑줄·형광펜 칠하기·지우기·색 동기화 계산 (순수 함수)
```

### 연구 노트 연결

- `StudyNote` 에 선택 필드 `refs`(권·장·절 목록) · `color`(연구 색) · `tags` 를 더했다. IndexedDB 버전·백업 형식 버전은 그대로
- `refs` 가 없는 노트(예전 노트 포함)는 그 장의 **장 단위 연구** — 범위를 추정해 붙이지 않는다. 사용자가 ‘범위 수정’ 으로 직접 연결
- 연결은 노트의 고유 `id` 로, 화면의 연구 번호(01, 02 …)는 장 안의 연결 순서로 그때그때 계산하는 표시용
- 연구 노트는 시작할 때 한 번 모두 읽어 메모리의 장별 색인으로 현재 장 연구를 꺼낸다 (`src/data/useStudyNotes.ts`, `src/lib/refs.ts`)
- 색의 뜻을 나눈다: 개인 밑줄·형광펜 / 연구 색(파스텔) / 버건디(활성 연결 곡선·브래킷) / 옅은 남색(임시 선택)

### 연구 서재 (BibleNote Library)

- 원본은 원래 자리에 둔다. 서재에는 서지·출처·성경 연결·(가져온 경우) 본문 조각만 둔다 — `meta` 저장소의 `lib:<id>`(자료 정보) · `libc:<id>:<n>`(쪽·단락) · 선택 시 `libf:<id>`(이 기기 사본). IndexedDB 버전 그대로
- 자료 유형은 분류 이름일 뿐 — 유형을 늘려도 저장소·엔진·Registry 가 생기지 않는다. WORBS 는 첫 전문 자료 유형
- 가져오기: Markdown(머리말 title·author·type·refs·tags) · TXT · HTML(글자만, 스크립트 실행 없음) · JSON(서재·일반 자료·WORBS/JudeBible Reader `JBC_PASSAGE_READER_COMMENTARY_v1`·북카페 `library.json`·OCR/쪽 색인 패키지) · Reader `.js`(전역에 바로 대입된 데이터 리터럴만 — 함수로 만드는 파일은 실행하지 않고 거절) · 글자 있는 PDF(pdf.js) · DOCX(mammoth) · 이미지(참조) · URL(주소만)
- 미리보기에서 신규·동일·갱신 후보·버전 충돌·출처 불명확·검증 필요를 가린다. 같은 자료는 다시 만들지 않고, 전문 자료는 자동으로 덮어쓰지 않는다
- 원 프로젝트의 연구 ID·버전·원본 해시·승인(professionalStatus)·공개(externalRelease) 상태는 그대로 보존만 한다 — 후보·HOLD 는 ‘승인된 대표 연구 아님’ 으로 표시, 외부 공개 금지 자료는 권리를 잠그고 공개 내보내기를 막는다
- 성경 연결은 다대다(절·범위·여러 장·여러 책·책 전체). 출처가 밝힌 범위만 연결하고, 본문 속 성구 언급은 ‘관련 후보’ 로만 구분한다
- 스캔 PDF 는 ‘OCR 필요’ — 외부 OCR·쪽 색인 패키지를 붙이면 ‘원본 대조 필요’ 텍스트로 쓴다
- 발췌: 원문 인용(블록 인용) + 출처(저자·서명·판·쪽·위치)를 연구 노트 `sources` 와 설교 자료 `source: library` 에 복사 — 원본을 고치거나 빼도 발췌는 그대로, ‘원본 연결 끊김’ 표시
- 백업: 기본은 색인·연결만, 설정에서 원본 파일 포함 선택. 예전 백업 그대로 복원
- 원본 PDF·연구 파일은 공개 저장소·앱 사전 캐시에 넣지 않는다 (사용자 브라우저에만)

### 설교 준비

- 설교 프로젝트는 새 저장소 없이 `meta` 에 `sermon:<id>` 키로 저장한다 (IndexedDB 버전 그대로). 백업 `data.sermons` 는 선택 필드 — 설교가 없는 예전 백업도 그대로 복원
- 연구 노트·밑줄은 설교로 바뀌지 않는다. 자료함은 연구를 **참조**(연구 ID·본문·제목·담은 때)하고 설교용 **발췌**를 따로 둔다 — 발췌를 고쳐도, 원본을 고쳐도 서로 영향 없음. 원본이 지워지면 설교는 남고 ‘원본 연결 끊김’ 으로 표시
- 원고 속 연구 참조 카드는 `<aside data-ref-card …>` (편집 불가 블록, 허용 속성만 통과하는 정제기). 원고 집중·강단 보기·인쇄에서 숨길 수 있다
- 개요를 고쳐도 원고를 덮어쓰지 않는다 — ‘원고에 넣기’ 로 고른 블록만 원고 끝에 덧붙인다
- 상태(준비 중/작성 완료/설교 완료)는 사용자만 바꾼다. 설교를 지워도 연구 노트는 그대로 (실행 취소 가능)
- 설교 화면 코드(`src/sermon/SermonUI.tsx`, `Pulpit.tsx`, `sermon.css`)는 설교 모드에 들어갈 때 불러온다

### 밑줄 · 형광펜

- 형광펜은 밑줄과 같은 `underlines` 저장소에 `kind: 'highlight'` 로 저장한다. `kind` 가 없는 기록(예전 밑줄)은 그대로 밑줄 → IndexedDB·백업 스키마 변경 없음
- 같은 종류의 표시는 한 글자에 하나: 새로 칠하면 겹친 부분만 잘라 새 색으로, 같은 범위면 기존 기록의 색만 바꾼다. 남는 쪽이 원래 ID 를 가져 필기 연결이 끊기지 않는다
- 밑줄 색 ↔ 연결 필기 색 동기화, 일괄 삭제는 하나의 IndexedDB 트랜잭션으로 저장 (부분 저장으로 어긋나지 않음)
- 마지막 밑줄 색·형광펜 색은 설정(`underlineColor`, `highlightColor`)에 저장

### 데이터

본문과 사용자 데이터는 완전히 분리되어 있습니다. 본문은 정적 파일, 필기는 IndexedDB `bible-study-notes` 에 저장됩니다.
(앱 이름은 BibleNote 이지만, 저장소 이름 `bible-study-notes` 와 백업 형식 ID `bible-study-notes-backup` 은 기존 필기·백업 호환을 위해 바꾸지 않습니다.)

| 저장소 | 주요 필드 |
|---|---|
| `underlines` | id, translationId, book, chapter, verse, **start, end**(절 안 문자 위치), quote(그은 원문), color, createdAt, updatedAt |
| `notes` | id, translationId, book, chapter, verse, underlineId(없으면 null), text, color, order, createdAt, updatedAt |
| `studyNotes` | id, translationId, book, chapter, title, body, order, createdAt, updatedAt |
| `meta` | 설정(글자 크기, 줄 간격, 펜, 마지막 위치·스크롤 등) · 설교 프로젝트(`sermon:<id>`) · 노트 그림(`img:<내용 해시>`) |

- **스키마 버전**: `DB_VERSION`(IndexedDB 구조)과 `DATA_SCHEMA_VERSION`(레코드·백업 형식). 기존 단계는 고치지 않고 새 단계만 덧붙이므로, 업데이트해도 필기가 사라지지 않습니다.
- 브라우저에 **영구 저장(persist)** 을 요청해, 저장 공간이 부족해도 자료가 자동으로 지워지지 않게 합니다.
- **백업**: 설정 → JSON 백업 내려받기. **복원**은 기존 자료를 지우지 않고 합칩니다. 같은 항목은 수정일이 최근인 쪽이 남습니다.

## 성경 본문 — 개역한글

**성경전서 개역한글판 © 대한성서공회 1961** — 66권 1,189장 31,103절 전체. 저작재산권 보호기간이 만료된 판본입니다
([대한성서공회 저작권 안내](https://www.bskorea.or.kr/bbs/board.php?bo_table=copyright_faq&wr_id=5)). 앱 화면, 권 선택, 인쇄물에 출처를 표시합니다.

| 파일 | 역할 |
|---|---|
| `data-src/krv/ko_krv.json` | 기준 본문 원본 (받은 그대로, 수정 금지, sha256 고정) |
| `data-src/krv/SOURCE.md` | 출처·받은 날·해시·배포 조건·기준 본문 선정 이유 |
| `data-src/krv/psalm-superscriptions.json` | 시편 표제 116편 (기준 본문에 없어 대조본 일치분을 따로 보관) |
| `scripts/krv/build.mjs` | 앱 데이터 생성 + 완전성 검사 (`npm run build` 전에 자동 실행, 실패하면 빌드 중단) |
| `scripts/krv/compare-witnesses.mjs` | 독립 대조본과 비교 → 원문 대조 목록 |
| `docs/krv/INTEGRITY.md` | 완전성 검사 결과 (66권·1,189장·권별 장 수·빈 절·판본 표지 …) |
| `docs/krv/WITNESS-COMPARISON.md` | 대조 결과 요약 |
| `docs/krv/proofreading-list.tsv` | **공인 본문과 사람이 대조할 구절 576개** (스프레드시트로 열림) |

원칙: 본문 글자·맞춤법·문장부호를 고치지 않는다(1961 맞춤법 ‘…할찌니’, ‘세째’ 그대로). 정규화는 유니코드 NFC·공백 정리뿐이다.
대조에서 의심 구절이 나와도 자동으로 고치지 않고 목록으로 남긴다.

## 다른 번역본 추가 (예: 이용 허락을 받은 개역개정)

번역본마다 `public/bible/<ID>/` 폴더 하나이고, 사용자 필기는 `translationId` 로만 본문을 가리키므로 서로 섞이지 않습니다.

1. 허락받은 데이터를 TSV(`책ID<TAB>장<TAB>절<TAB>본문`, 표제는 절 `0`)로 맞춥니다. 책ID는 `scripts/books.mjs`.
2. `node scripts/import-bible.mjs --src rnksv.tsv --id rnksv --name "개역개정" --full-name "성경전서 개역개정판" --copyright "성경전서 개역개정판 © 대한성서공회 1998"`
   (권별 장 수·절 번호 연속성을 검사해 경고합니다)
3. `src/data/bible.ts` 의 `TRANSLATIONS` 에 `'rnksv'` 를 추가합니다. 기본 번역본을 바꾸려면 `DEFAULT_TRANSLATION`.

개역한글로 쓴 필기는 그대로 남고, 개역개정 장에는 개역개정용 필기가 따로 쌓입니다.
밑줄에는 그은 원문(`quote`)이 저장되어 있어 번역본 사이 필기 이전 도구를 만들 수 있습니다
(시제품 샘플 본문 → 개역한글 이전이 `src/data/migrations.ts` 에 그 방식으로 구현되어 있습니다).

### 연구 노트 서식 (편집기)

- 편집기: [Tiptap 3](https://tiptap.dev) (MIT, ProseMirror 기반) — 필요한 확장만 골라 씀, 연구 노트를 열 때 따로 불러옴(첫 화면 영향 없음)
- 저장: `StudyNote.rich`(정제한 HTML) + `StudyNote.body`(같은 내용의 일반 텍스트). `rich` 는 선택 필드라 IndexedDB·백업 스키마 버전은 그대로이고,
  예전 노트(`rich` 없음)는 고치기 전까지 기록을 건드리지 않음. 예전 버전 앱·백업 파일도 `body` 로 내용을 읽을 수 있음
- 안전: 저장할 때·백업을 복원할 때·인쇄할 때 `src/editor/format.ts` 허용 목록으로 정제 (스크립트·이벤트 속성·링크·외부 주소·임의 스타일 제거)
- 이미지 · 다이어그램: 붙여넣기(화면 캡처 · 문서 속 그림 · 웹페이지 SVG · Mermaid 코드) · 파일 선택 · 끌어 놓기 · 그림 도구(크기 · 정렬 · 캡션 · 출처 · 확대 · 교체 · 복사).
  그림 파일은 `meta` 저장소 `img:<해시>` 에 한 번만 저장하고 노트에는 참조만 둠. 자세한 설계 · 보안 · 검증은 [docs/IMAGES.md](docs/IMAGES.md)
- **단축키 · 명령 팔레트**: Ctrl+/ 로 기능을 찾아 실행하고, Ctrl 을 누르고 있으면 단추 옆에 단축키가 보임. 목록과 규칙은 [docs/SHORTCUTS.md](docs/SHORTCUTS.md)
- 글꼴(모두 SIL OFL 1.1, 자체 호스팅): Noto Serif Hebrew(히브리어, 테아밈 포함)·Gentium Book Plus(다중 악센트 헬라어)는 처음부터 오프라인 저장,
  프리텐다드·Noto Sans KR·나눔명조·나눔손글씨 펜은 처음 쓸 때 쓰인 글자 묶음만 내려받아 오프라인 저장

## 검증

```bash
npm run build && npm run preview   # 다른 창
npm run test:e2e                   # docs/screenshots/ 에 스크린샷·PDF·결과 저장
npm run test:editor                # 연구 노트 편집기 (서식·원어·IME·무손실·XSS·오프라인·모바일·다크 모드)
npm run test:marks                 # 본문 밑줄·형광펜·연결 필기 (색 교체·중복 방지·삭제·색 기억·동기화·복원·오프라인)
npm run test:research              # 세 보기 모드·여러 절 연결·연구 모드·곡선·순수 읽기·모바일·오프라인·3,000개 성능
npm run test:library               # 연구 서재 (합성 자료로 가져오기·WORBS 형식·PDF·OCR·DOCX·검색·발췌·설교·주석·백업·오프라인·대용량·모바일)
npm run test:sermon                # 설교 준비 모드 (프로젝트·자료함·개요·원고·출처 추적·아카이브·강단 보기·인쇄·백업·오프라인·모바일·320px·태블릿)
npm run test:images                # 연구 노트 이미지 · 다이어그램 (ChatGPT/Mermaid 붙여넣기 · CSS 노출 방지 · 편집 도구 · 저장 · 악성 SVG · 실제 PDF · 백업 · 오프라인 · 모바일)
```

## 라이선스

- 글꼴: Noto Serif KR — SIL Open Font License 1.1 (`@fontsource/noto-serif-kr`, 앱에 포함되어 오프라인 사용 가능)
- 연구 노트 글꼴: Pretendard, Noto Sans KR, 나눔명조, 나눔손글씨 펜, Noto Serif Hebrew, Gentium Book Plus — 모두 SIL Open Font License 1.1
- 편집기: Tiptap · ProseMirror — MIT
- 성경 본문: 성경전서 개역한글판 © 대한성서공회 1961 (저작재산권 보호기간 만료). 출처 기록은 `data-src/krv/SOURCE.md`.
