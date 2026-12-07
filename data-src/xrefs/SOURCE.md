# 공개 관주 자료 (BN-PCR-001)

- 원본: CrossReferences.org — https://github.com/CrossReferences-org/bible-cross-references
- 파일: `tsv/crossreferences_kjv.tsv` (KJV 장절 체계, 구절 단위 연결)
- 원본 버전: 커밋 `1235f5c20924b122b67569a0bc767dba301d4e8c` (2026-11-27)
- 라이선스: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/)
  - 원본 README: “The cross-reference data in this repository is licensed under CC BY 4.0”
  - 원본 LICENSE: Creative Commons Attribution 4.0 International 전문
- 원본의 출발 자료: Treasury of Scripture Knowledge (JustVerses `tskxref.txt`, 2011-06-28). CrossReferences.org 가 다듬어 공개함.
- 저작자 표시: 앱의 관주 팝업 아래쪽과 `public/xrefs/meta.json`.

## 가공 내역 (CC BY 4.0 §3(a)(1)(B) — 변경 사실 표시)

1. 영어 기준 문구(anchor)는 쓰지 않고, **구절 → 구절 연결만** 가져옴. 성경 본문은 앱의 개역한글 자료만 씀.
2. 쉼표 목록(`Ps 33:6,9`)은 개별 연결로 나누고, 같은 장 안 범위(`Prov 8:22-24`)는 그대로 둠.
3. 같은 기준 절 안의 중복 연결과 자기 자신을 가리키는 연결은 뺌.
4. 개역한글 본문(`public/bible/krv`)에 실제로 있는 절인지 하나하나 확인함. 없는 절은 뺌.
5. KJV 와 개역한글의 장절 수가 다른 3곳(아 6:13~, 고후 13:12~, 요삼 1:14~)은 번호가 같아도 내용이 같다고 볼 수 없으므로 **검토 대상으로 빼 둠**.
6. 빠진 항목은 모두 `excluded.tsv` 에 이유와 함께 남김.

## 개수 (빌드 결과)

| 항목 | 개수 |
|---|---|
| 원본 행 (기준 문구 단위) | 63,677 |
| 원본 참조 (‘\|’ 단위) | 305,923 |
| ① 기준 절 단계에서 제외 (원본 참조 단위) | 66 = 기준 절 없음 29 + 장절 체계 차이 37 |
| ② 나머지를 쉼표 목록까지 나눈 연결 | 336,774 |
| ②에서 대상 절 없음 (제외) | 32 |
| ②에서 장절 체계 차이 — 검토 대상 (제외) | 21 |
| ②에서 자기 자신 연결 제거 | 27 |
| ②에서 중복 제거 | 1,900 |
| **최종 관주 (정상 매핑)** | **334,794** (= 336,774 − 32 − 21 − 27 − 1,900) |
| 관주가 있는 절 | 29,051 |
| 장절 체계 차이 제외 합계 (meta.json `versificationReview`) | 58 = 37 + 21 |
| 알 수 없는 책 | 0 |
| 용량 (책별 JSON 66개 합계) | 3.60 MB (gzip 약 1.1 MB) |

다시 만들기: `npm run build:xrefs -- <bible-cross-references 저장소 경로> <커밋 해시>`
