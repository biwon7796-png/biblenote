# Connected Knowledge — 1단계 (JLOS-APP-KNW-001)

연구 노트끼리 영구 주소로 서로 가리키고, 되짚어 보는 기능. **새 저장소 · 색인 · 그래프 DB · 외부 API 없음.** 운영 DB 스키마 변경 없음.

## 영구 주소 (KNW-01) — `src/lib/knowledge.ts`

- 형식 `bn:<종류>/<id>` (예: `bn:study/0123…ef`). 본문 안의 표현은 `data-bn="study/<id>"`.
- id 는 기록을 만들 때 정해진 `uid()` — 제목 · 위치 · 장이 바뀌어도 변하지 않는다. 검증 `^[A-Za-z0-9_-]{1,64}$` (기존 `biblenote:` 머리말과 같은 규칙).
- 종류는 Markdown 머리말 `biblenote: 종류/id` 가 쓰던 이름(`idea · study · library · outline · xref · sermon`). 1단계에서 링크 대상은 `study`(연구 노트).
- 순수 함수(가져오기 없음, 노드로 바로 시험): `parseAddress` · `formatAddress` · `extractLinks` · `linkHtml` · `buildBacklinks` · `outgoing` · `sameVerseNotes` · `resolveTitle`.

## 위키 링크 (KNW-02)

- 연구 노트 편집기에서 `[[` → 다른 연구 노트 후보(제목 검색, ↑↓ · Enter · Esc) → 저장 당시 제목 글자 + `<a data-bn="study/ID">`.
- 링크를 누르면 그 노트가 열린다(다른 장이면 그 장으로 이동). 주소는 id 이므로 **제목을 바꿔도 같은 노트**.
- 대상이 지워지면 링크 글자는 본문에 그대로 남고 패널에서 “끊어진 링크”(⚠)로만 표시. 본문은 바뀌지 않는다.
- 저장 정제(`sanitizeRich`): `data-bn` 이 올바른 주소일 때만 남기고 `href`·`onclick`·`style` 은 모두 버린다. 올바르지 않은 값은 글자만 남긴다. Markdown 의 `[제목](bn:study/ID)` 도 같은 링크로 읽는다.
- 일반 텍스트(서식 없는) 옛 노트는 서식 편집기에서 고친 뒤부터 링크를 걸 수 있다(고치기 전에는 저장하지 않으므로 옛 기록 그대로).

## 역링크 · 관련 기록 (KNW-03, KNW-04)

- 역링크는 저장하지 않고 그때그때 메모리에서 계산한다(`buildBacklinks` · 5,000개 노트 1.5초 미만 시험).
- 연구 편집기 머리 아래 “관련 기록” 패널: **이 노트를 가리키는 기록 · 이 노트가 가리키는 기록(끊어진 것 포함) · 같은 구절의 기록**. 제목은 지금 제목으로 풀어 보인다.

## 백업 · Markdown (KNW-05)

- 링크는 연구 노트 `rich` 안에 있으므로 JSON 백업 · 복원 · 클라우드 동기화(연구 노트는 이미 동기화)에 그대로 실린다. 새 필드가 없어 백업 스키마 · 서버 스키마 변경 없음.
- Markdown 내보내기: `[제목](bn:study/ID)`. 가져오기: 같은 주소 → 다시 `data-bn` 링크(id 보존).

## 이 단계에서 하지 않은 것 (별도 승인)

- `xref`(관련 본문 연결) · 서재(`lib`) 동기화 — 서버 `bn_records_kind_check` 에 종류를 더하는 **운영 DB 마이그레이션**이 필요해 이 단계에 넣지 않았다.
- 아이디어 · 설교를 링크 출처/대상으로 쓰기. 빨간 묵상 주석(VerseNote) · 밑줄(Underline) 은 변경 없음.

## 시험

- `npm run test:knowledge-unit` (노드, 브라우저 없음 9건)
- `npm run test:knowledge` (Chromium 11건: 역링크 · 같은 구절 · 제목 변경 · `[[` · 삭제 · 정제 · 백업/복원 · 오프라인 · Markdown 왕복)
- `tests/sync.cjs` 의 연구 노트 전달 시험에 `data-bn` 링크 포함(가짜 서버에서 두 기기 동일).
