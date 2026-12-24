# JBC — Jude Bible Commentary Exchange Format v1.0

BibleNote(연구·기록)와 Paper Atelier(편집·조판·PDF)가 성경 본문과 주석을 주고받는 교환 규격입니다.
작업 ID: BN-PA-BIBLE-COMMENTARY-EXPORT-01. 상태: 개발 브랜치 후보 (운영 미배포, 캡틴 승인 대기).

- 기계 규격: [`jbc-1.0.schema.json`](./jbc-1.0.schema.json) (JSON Schema draft-07)
- 생성·검증 코드: `src/lib/jbc.ts` (`buildJbc`, `validateJbc`, `manuscriptMd`), `src/lib/jbcExport.ts` (앱 자료 읽기, ZIP)
- 불러오기: NoteBinder-Studio(Paper Atelier) `dist/jbc-import.js`
- 시험: `tests/jbc.mjs` (단위), `tests/jbc-export.cjs` (실제 브라우저)

## 1. 원칙

1. 원본을 바꾸지 않습니다. 내보내기는 IndexedDB를 읽기만 하고, 연구마다 원본 HTML의 SHA-256(`source.sha256`)을 남깁니다.
2. 요약·재작성·자동 분류를 하지 않습니다. 연구 본문은 서식만 Markdown으로 옮기고, 옮기지 못한 서식은 `lost`에 적습니다.
3. 승인 상태를 새로 매기지 않습니다. `approval.value`는 원본 표기 그대로(없으면 `null`)이고, 개인 연구는 항상 `personal-unverified`입니다. 검증기는 개인 연구에 승인 표기가 붙은 자료와 HOLD 원본을 승인으로 바꾼 자료를 거부합니다.
4. 한 연구는 한 곳에만 둡니다. 여러 절에 걸친 연구는 첫 절(`anchor`)에 한 번만 배치하고, 연결된 절 전체는 `refs`에 원본 순서대로 남깁니다. 장 단위 연구(연결 절 없음)는 `chapters`에 둡니다.
5. 없는 것을 만들지 않습니다. 원어 본문, 사역, 머리말, 권별 서론, 기기에 없는 그림은 `holds`나 `lost`로 남깁니다.

## 2. 문서 구조 (`commentary.json`)

| 영역 | 필드 |
|---|---|
| 메타데이터 | `format`(`jbc/1`), `schemaVersion`(`1.x.y`), `documentId`, `title`, `author`, `bibleBookId`, `bibleBookName`, `books[]`, `bibleTranslation{id,name,copyright,rights,source}`, `chapterRange{from,to}`, `scope{kind,label}`, `include`, `createdAt`, `exportedAt`, `sourceApplication`, `sourceVersion`, `copyright`, `license` |
| 성경 본문 | `scripture[]` = `{book, chapter, verse, text}` — 정경순·장절순, 중복 금지 |
| 개인 주석 | `annotations[]` = `{id, kind: personal / meditation, ref, text, color, createdAt, updatedAt}` — 같은 절의 여러 주석을 모두 보존(작성 순) |
| 연구 | `research[]` = `{id, kind: study / worbs, title, refs, chapters, anchor, rangeLabel, markdown, lost, tags, categories, approval, rights, references, assets, source, createdAt, updatedAt}` |
| 관주 | `crossReferences[]` = `{id, kind, from, fromRef, to[], relation, note, research}` |
| 참고문헌 | `references[]` = `{id, author, title, publisher, year, edition, page, quote, source, rights}` |
| 보류 | `holds[]` = `{code, text}` |
| 확장 | `extensions{}` — v1.0에서는 비어 있음 (5장 참고) |

권 ID는 OSIS식 66권 코드(`GEN`…`REV`)이고 순서가 곧 정경순입니다. 원어 연구·문법·배경·구조·신학·정경적 연결·구속사적 연결은 연구 원고 안의 제목과 표로 들어 있으며, 원본이 밝힌 경우에만 `categories`에 적습니다.

### 필드 대응 (BibleNote → JBC)

| BibleNote 저장소 | JBC |
|---|---|
| `notes` (절 필기) | `annotations` (`kind: personal`) |
| `studyNotes` (`rich`, `refs`, `tags`, `sources`) | `research` (`kind: study`), `sources` → `references` |
| 연구 서재 WORBS 자료 | `research` (`kind: worbs`, 원본 `authority` → `approval.value`) |
| `xrefs` (개인 관주) | `crossReferences` |
| 번역본 `index.json` | `bibleTranslation`, `scripture` |
| 그림 (`images`) | `assets/` 파일, 없으면 `lost`에 "이 기기에 없는 그림" |

BibleNote의 저장 구조와 DB 스키마는 바꾸지 않았습니다.

## 3. ZIP 패키지 (`jbc-package/1`)

```
JBC-GEN-1/
├── manifest.json      파일 목록 · 바이트 수 · SHA-256
├── commentary.json    JBC 문서 (정본)
├── manuscript.md      사람이 읽는 구조화 Markdown (front matter `jbc: 1.0.0`)
├── metadata.json      제목 · 범위 · 번역본 · 권리 요약
├── research/          연구별 Markdown 사본 (commentary.json과 같아야 함)
├── assets/            연구에 든 그림 (있는 경우)
├── SHA256SUMS.txt     sha256sum 형식
└── README.md
```

`scripture/`, `annotations/`, `references/` 폴더는 두지 않습니다. 같은 내용이 `commentary.json`에 있으므로 중복 저장을 줄였고, 복원과 추적은 `commentary.json`과 지문으로 합니다. 파일 이름은 ASCII(`JBC-GEN-1`, `JBC-GEN-1_2-3`, `JBC-GEN-book`, `JBC-GEN-notes`)입니다.

## 4. 내보내기 안내 (BibleNote)

설정 → "성경 주석 내보내기 (Paper Atelier)"
1. 성경: 권 선택
2. 범위: 현재 구절 / 현재 장 / 장절 범위 / 한 권 전체 / 고른 연구 노트
3. 포함 항목: 성경 본문, 개인 주석, 연구 노트, WORBS 자료, 관주, 참고문헌, 각주
4. 형식: 통합 ZIP(권장) / JBC JSON / Markdown
5. "책 정보"(제목·지은이)는 접혀 있으며 필요할 때만 엽니다.

Paper Atelier에서: 원고로 책 만들기 → 원고 패키지 가져오기 → "BibleNote 성경 주석" → 템플릿 · 판형 → 자동 조판하고 미리보기 → PDF 출력. 오류가 있으면 조판하지 않고 목록으로 보여 줍니다.

## 5. DeepReading 확장 (문서만, 미구현)

v1.0은 `extensions`를 비워 둡니다. 향후 DeepReading 연동은 아래 모양을 `extensions.deepreading`에 추가하는 방식으로 하고, 실시간 동기화와 통합 DB는 별도 승인 전까지 만들지 않습니다.

```json
{
  "extensions": {
    "deepreading": {
      "version": "0.1",
      "books":   [{ "id": "dr-book-…", "author": "", "title": "", "publisher": "", "year": "", "edition": "", "isbn": "" }],
      "quotes":  [{ "id": "dr-quote-…", "book": "dr-book-…", "page": "", "text": "", "kind": "commentary | theology",
                    "refs": [{ "book": "GEN", "chapter": 1, "verse": 1 }], "tags": [], "rights": "unknown" }],
      "notes":   [{ "id": "dr-note-…", "kind": "reading-note | reflection", "text": "", "quotes": [], "refs": [], "tags": [] }],
      "source":  { "app": "DeepReading", "exportedAt": "", "sha256": "" }
    }
  }
}
```

- 독서 원본의 책임은 DeepReading에, 성경 연구 원본의 책임은 BibleNote에 있습니다. JBC는 두 원본의 사본과 지문만 싣습니다.
- 인용문은 `rights`가 확인되기 전까지 개인 검토용입니다.
- 조판에서는 `references`와 같은 참고문헌 목록에 합치되, `id` 접두어로 출처 앱을 구분합니다.

## 6. 성경 66권 확장 지침

- 권 코드·정경순은 `BOOKS66`(jbc.ts)과 Paper Atelier `NBJbcImport.BOOKS66`이 같으며 두 쪽 시험에서 66개·중복 없음·순서를 확인합니다.
- 한 권 전체 내보내기는 장마다 같은 구조를 반복합니다. 권별로 조판할 때는 장별 시작 페이지, 목차(장·연구 제목), 장절 색인이 자동으로 생깁니다.
- 시편처럼 긴 권은 권 전체 하나보다 장 범위(예: 1–41편)로 나누어 내보내는 것을 권장합니다. 범위는 같은 규격이므로 나중에 합칠 수 있습니다.
- 실제 연구가 있는 장만 연구가 실립니다. 연구가 없는 절과 장은 본문만 실리고, 66권 연구가 끝났다고 표시하지 않습니다.

## 7. 권리

- 개역한글(1961): 앱 번역본 색인에 "저작재산권 보호기간 만료"로 기록되어 있습니다. 그래도 시범 PDF는 캡틴 확인 전까지 개인 검토용입니다.
- 원어 본문: 1.1에서 구약 OSHB(WLC 퍼블릭 도메인, 분석 CC BY 4.0) · 신약 TAGNT(CC BY 4.0)를 선택 항목으로 추가했습니다. 검증표는 [`ORIGINAL-TEXT-LICENSES.md`](./ORIGINAL-TEXT-LICENSES.md). BHS · NA28은 싣지 않습니다.
- 연구 원고는 작성자 소유이며 `license`는 "개인 연구 · 검토용"입니다. 참고문헌 인용문은 `rights: unknown`으로 두고 외부 배포 전 확인합니다.
- Paper Atelier는 출력물에 `RIGHTS_VERIFY` 경고를 띄우고, 권리·승인이 확인되기 전에는 "출간 가능"으로 표시하지 않습니다.

## 8. 롤백

- 운영(main)에는 아무것도 병합되지 않았습니다. 개발 브랜치 `claude/jbc-export`를 지우면 원래대로입니다.
- 병합 뒤 되돌릴 때: 해당 병합 커밋을 `git revert -m 1 <병합커밋>`으로 되돌리고 배포 워크플로가 다시 돌게 합니다. 사용자 자료(IndexedDB, Supabase)는 이 기능이 쓰지 않으므로 되돌릴 자료가 없습니다.

## 9. v1.1 — 원어 본문 (선택)

작업 ID: BN-PA-JBC-ORIGINAL-LANGUAGE-INTEGRATION-01. v1.0과 하위 호환입니다.

- 내보내기 창에서 "원어 본문"을 고를 때만 `schemaVersion`이 `1.1.0`이 되고 `originalText[]` · `editions[]`가 붙습니다. 고르지 않으면 결과는 v1.0.0과 같습니다.
- `originalText[]` = `{book, chapter, verse, corpus, language, status, text, mapping?, src?, note?, words?}`
  - `corpus`: `oshb`(구약) · `tagnt`(신약). `language`: `hbo` · `arc` · `hbo+arc` · `grc` (아람어는 형태 표기 A로 판별)
  - `status`: `ok`(본문 있음) · `hold`(장절 대응이 불명확해 잇지 않음) · `absent`(THGNT에 없는 절). `ok`가 아니면 `text`는 비우고 `note`에 사유
  - `mapping`: `identity` · `offset`(장절 번호만 다름, 예: 창 32:1 = 히브리 32:2) · `merge`(개역한글 한 절 = 원문 여러 절) · `krv-merge` · `reviewed-nrsv`(직접 대조, `tools/original/nt-versification-reviewed.json`)
  - `words[]`(선택 "원어 형태 분석"): `{w, lemma, strong?, morph, flag?}`. `flag` k · q = 크티브 · 케레, o = THGNT와 낱말 순서가 다름
- `editions[]`: 판본 이름 · 판 · 커밋 · 출처 · 기초 본문 · 라이선스 · 저작자 표시 · 바꾼 점. 검증기는 쓰인 판본의 권리 칸이 비면 내보내기를 막습니다.
- 자동으로 붙는 `holds`: `TRANSLATION`(사역은 연구자가 쓴 자료가 없어 비움, 자동 생성 안 함), `ORIGINAL_SCHOLARLY_BASIS`(앱 원어 본문은 WORBS 학술 기준 BHS · NA28이 아님), 보류 절이 있으면 `ORIGINAL_VERSE_HOLD`.
- 장절 대응: 구약은 JudeBible 검증 대응표, 신약은 NRSV 절 번호를 쓰되 KJV · NRSV 경계가 다른 절과 그 앞뒤 절, 개역한글 "(N절에 포함되어 있음)" 자리 절은 잇지 않습니다. 66권 31,103절이 모두 연결 · 보류 · 부재 가운데 하나이며 누락 · 중복은 0입니다(`tests/jbc.mjs`). 보류 목록: `original-holds.json`.
- 앱 원어 자료: `public/original/{oshb,tagnt}/BOOK.json`(약 19 MB). 서비스워커 선캐시에서 빼고 처음 쓸 때 받아 둡니다(`biblenote-original` 캐시). 성경 읽기에는 영향이 없습니다.
- Paper Atelier: 01 · 02 · 03은 절 아래(03은 본문 칸 안)에 원어를, 04는 장마다 "원어 본문" 절과 선택 시 "원어 형태 분석" 표를 싣습니다. 판권 쪽과 기록 표에 판본 · 라이선스가 실립니다.


## 10. v1.2 — 원어 읽기 도움 (선택)

내보내기에서 "원어 읽기 도움"을 고르면 schemaVersion 1.2.0 으로 다음 선택 필드가 더해집니다. 1.1 의 필드는 그대로이며, 고르지 않으면 1.1.0 과 같습니다.

| 위치 | 필드 | 뜻 |
|---|---|---|
| originalText[].words[] | ko · translit | 한글 근사 발음 · SBL 학술 음역 (독립 표시) |
| | rs | ok · verify(규칙으로 정할 수 없어 확인 대상) · ketiv(읽지 않음) · divine-name(YHWH, 전통 독법 별도) |
| | morphKo | 형태 코드(morph)의 한글 해설. morph 는 원본 그대로 |
| | gloss | JudeBible VERIFIED 한국어 기본 의미 (없으면 생략) |
| originalText[] | reading {ko, translit, verify} | 절 전체 발음 · 음역 (케티브 제외), 확인 대상 낱말 수 |
| 최상위 | readingSystems[] | 규칙 판(bn-read-he/1 · bn-read-grc/1 · bn-morph-ko/1)과 기본 의미 출처 · 검토 지문 |
| holds | READING_VERIFY | 확인 대상 낱말 개수 |

규칙과 근거: `docs/jbc/ORIGINAL-READING-RULES.md`.
