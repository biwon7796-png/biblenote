# Obsidian 저장 규격 1.0 (JUDE-STUDIO-OBSIDIAN-BRIDGE-01)

BibleNote · DeepReading · Paper Atelier 가 함께 쓰는 저장 규격이다. `obsidian-bridge.js`(규칙)와 `obsidian-bridge-ui.js`(창)는 세 앱에서 **같은 파일**이다. 고칠 때는 세 곳에 똑같이 복사하고 각 저장소의 공통 시험(`obsidian-bridge`)을 돌린다. 앱마다 다른 부분은 자료를 한 건(payload)으로 바꾸는 작은 파일뿐이다.

## 1. 저장 방식 비교와 선택

| 방식 | 호환성 | 보안 | 판단 |
|---|---|---|---|
| File System Access API | 컴퓨터의 Chrome · Edge. 휴대폰 · Firefox · Safari 는 안 됨 | 사용자가 고른 폴더 하나만, 브라우저 허용이 있어야 씀. 자료가 기기 밖으로 나가지 않음 | **쓰기에 사용** |
| Obsidian URI | Obsidian 이 설치된 기기 | 주소에 본문을 실으면 길이 제한이 있고 기록에 남을 수 있음. 저장 성공을 확인할 수 없음 | **열기에만 사용** (이름 · 경로만 실음) |
| 로컬 자동 수집 | Windows 예약 작업이 있는 PC 하나 | 감시 폴더와 별도 승인 절차가 필요 | 쓰지 않음 (기존 절차는 그대로) |

폴더 접근이 없는 브라우저에서는 같은 형식의 Markdown 파일을 내려받는다(`제목_Obsidian.md`).

### 휴대폰 · 태블릿 (창 1.1, JUDE-STUDIO-OBSIDIAN-MOBILE-FALLBACK-01)

- 폴더 선택 기능이 있는 휴대폰 브라우저에서도 보관함 폴더를 묻지 않는다. 단추는 숨기지 않는다.
- 공유: iPhone · iPad 는 `.md` 파일로, Android 는 같은 Markdown 을 글로 보낸다. Chromium 은 `.md` 파일 공유를 거절하기 때문이다(허용 확장자 목록에 없음). 글이 10만 자를 넘으면 잘릴 수 있어 내려받기만 보인다.
- 공유할 수 없거나 거절되면 내려받는다. 사용자가 취소하면 아무것도 만들지 않는다.
- 내용 · 파일 이름 · `source_id` · 머리 정보는 내려받기와 같다. 자동 분류와 위키 연결은 컴퓨터 저장에서만 한다.

## 2. 보관함 권위

- 기존 최상위 `연구물` 폴더에만 문서를 쓴다. 성경 권 이름의 폴더가 이미 있으면 그 안에 둔다. **폴더는 만들지 않는다.** `연구물` 폴더가 없으면 멈추고 알린다.
- `산출물` 폴더는 승인된 결과의 자리이므로 문서를 쓰지 않는다. 그림은 Obsidian 의 첨부 폴더 설정이 있으면 그곳에, 없으면 문서 옆에 둔다.
- 처음 한 번, 고른 폴더가 동기화 사본이 아니라 실제 사용하는 보관함인지 사용자가 확인한다. 브라우저는 드라이브 문자를 알 수 없다.
- 분류(분야 · 저자 · 저술/출판/디자인)는 새 폴더가 아니라 이름과 머리 정보에 적는다.

## 3. 파일 이름

기존 노트 이름 규칙을 따르고, 일반 내보내기 이름 규격보다 우선한다. 날짜는 작성일이라 다시 저장해도 이름이 바뀌지 않는다.

- `GEN_001_026_027_BIBLENOTE_제목_CANDIDATE_YYYYMMDD.md`
- `DEEPREADING_분야_저자_도서_CANDIDATE_YYYYMMDD.md`
- `PAPER_ATELIER_저술|출판|디자인_저자_제목_CANDIDATE_YYYYMMDD.md`
- 덧붙는 말: `_2`(이름 겹침) · `_PREVIOUS_v1`(이전 판) · `_CONFLICT_CANDIDATE_v2`(충돌) · `개념_CONCEPT_CANDIDATE`(개념 후보)

기존 문서의 이름 · 위치 · 위키링크는 바꾸지 않는다. 사용자가 옮기거나 이름을 바꾼 문서는 `source_id` 로 찾는다.

### 다른 파일명 규격과의 경계

| 대상 | 따르는 규격 |
|---|---|
| 보관함 안의 노트 | 보관함의 기존 노트 이름 규칙 (이 문서) |
| 일반 내려받기 · 출판용 내보내기 | `docs/JUDE-STUDIO-COMMON-EXPORT-FILENAME-01.md` |

휴대폰에서 내려받는 `제목_Obsidian.md` 는 일반 내려받기에 속한다. 이 문서는 공통 내보내기 규격을 새로 정하지 않는다.

## 4. 머리 정보

`# 제목` 다음의 yaml 블록이다. 기존 열쇠를 먼저 쓴다: `source_id title author_or_org source_type locator edition_or_version retrieved_at license_or_rights scope certainty canonical_key_candidates passage related_passages related_entities unresolved status derivation registry_pointer_change external_release`.

보관함의 기존 노트와 같은 자리(제목 아래의 yaml 코드 블록)를 쓴다. 파일 첫 줄의 `---` 머리말이 아니므로 Obsidian 의 속성(Properties) 창에는 나타나지 않는다. 바꾸려면 보관함 쪽 결정이 먼저다.

기존 규격에 없는 값은 `bridge_candidate_fields` 아래에만 둔다. **확정된 필드가 아니라 후보**이며, 승인되면 자리를 옮길 수 있다: `source_app bridge_role source_sha256 passage_keys created_at updated_at source_references source_approval_status ai_generated topics original_words evidence_levels design_rights final_pdf note_sha256` 등.

- `source_id` 는 앱 기록의 ID 이다. WORBS 의 `research_id` 는 쓰지 않는다.
- `status` 는 항상 `CANDIDATE`, `registry_pointer_change: NONE`, `external_release: NOT_AUTHORIZED`. 원본의 승인 표기는 `source_approval_status` 에 옮겨 적기만 한다.

## 5. 연결

- 원본에서 사용자가 붙인 주제어 · 링크 → ‘원본에서 지정한 연결’. 같은 본문 · 같은 원어 낱말 · 관련 도서 → ‘제안 연결 (후보 · 미승인)’.
- 기존 문서(이름 → 별칭 → 제목)를 먼저 찾는다. 같은 이름의 폴더가 있으면 새 문서를 만들지 않는다. 아무것도 없을 때만 사용자 주제어로 개념 후보 문서를 만든다.
- 위키링크는 KG relation 이 아니며, 후보를 승인 관계로 올리는 기능은 없다.

## 6. 안전

| 상황 | 결과 |
|---|---|
| 같은 내용 다시 저장 | 아무것도 쓰지 않음 |
| 원본만 바뀜 | 이전 글을 `_PREVIOUS_` 로 남기고 갱신 |
| Obsidian 에서 고친 뒤 원본도 바뀜 | 고친 문서는 그대로, 새 글은 `_CONFLICT_CANDIDATE_` 로 |
| 저장 중 파일이 바뀜 · 잠김 · 공간 부족 · 권한 없음 | 멈추고 이유를 알림 |
| 상담 · 심방 · 교인 정보 · 기도 제목으로 보이는 자료, 주민등록 · 휴대전화 번호 모양 | 멈춤. 그 한 건만 직접 확인하면 저장 |

한 번에 한 건만 저장한다(일괄 이관 없음). 저장한 뒤 다시 읽어 대조한다. 민감 자료 판정은 낱말과 숫자 모양만 보므로 모든 경우를 찾지는 못한다.

## 7. 아직 확인하지 못한 것

Windows 의 실제 Chrome · Obsidian 열기, 운영 보관함과 동기화 사본의 관계, 실제 앱 안의 연구 자료로 한 저장.

## 8. 공통 파일 확인

세 앱의 파일이 아래 값과 같아야 한다. 고치면 이 표도 바꾼다. 창 버전은 `JudeObsidianUI.VERSION` 으로 확인한다. 창 1.2 는 컴퓨터의 첫 연결 화면과 저장 완료 화면에도 Markdown 내려받기를 둔다(JUDE-STUDIO-FINAL-INTEGRATION-01 에서 세 앱 통일).

| 파일 | SHA-256 |
|---|---|
| `obsidian-bridge.js` (규격 1.0) | `c55450f381fd7d29e54c0301a7b1b6dd40bc29458e45035f59490d7a97b7ad80` |
| `obsidian-bridge-ui.js` (창 1.2) | `3059d35c197ede521bd5cf21ddc4b306f17a97a2545d080c6ccd57acb8c50749` |
