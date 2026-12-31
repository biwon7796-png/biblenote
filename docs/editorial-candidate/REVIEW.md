# BN-UNIFIED-EDITORIAL-RENDERER-01 — 격리 후보 검토

상태: **CANDIDATE / 운영 배포 금지**

브랜치: `codex/bn-unified-editorial-renderer-01`
작업 트리: `F:\Projects\BibleNote-Unified-Editorial-Renderer-01`

## 자산 확인과 채택

| 자산 | 확인한 실제 자료 | 후보에서 사용한 범위 |
| --- | --- | --- |
| BibleNote | `src/components/{Chapter,PrintDocument,PrintDialog,SettingsPanel}.tsx`, `src/data/db.ts`, 기존 회귀 시험 | 기존 장 탐색·주석 연결·편집·브라우저 인쇄 경로 유지 |
| PA-BS-18 / JS-PUB-061 | `F:\Jude Studio Asset Library\08_PUBLISHING\JS-PUB-061\design-spec.json`, `preview/preview.png`, `styles/design-styles.css`, `README.md` | 검증된 Modern Commentary 색·서체·최소 프레임·`¶` 모티프를 화면·출력에 연결 |
| Biblical Scholar Collection / JS-PUB-043 | 원본 컬렉션과 JS-PUB-061의 출처 계보 | PA-BS-18 원본 정체성 확인. 원본 파일 수정 없음 |
| Professional Book Design / Editorial Component Library | `F:\Jude Studio Asset Library\_PROTOTYPES`의 원본 HTML | 후보의 자산 조사에 포함. 앱에 중복 컴포넌트를 복제하지 않음 |
| Paper Atelier / JS-PUB-041 | `editorial-layout.js`의 `NBEdLayout.paginate` 계약, JS-PUB-041 CLI 가이드 | 연계 가능성 확인. 현재 앱의 인쇄 조판은 기존 Chromium `@page`·CSS 페이지 흐름 사용. Paper Atelier의 측정 어댑터는 아직 미연결 |

JS-PUB-061은 자산 Registry에서 `VERIFIED`이며, README는 운영 앱 장착에 별도 검증과 OWNER 승인이 필요하다고 명시한다. 이 후보는 Registry나 승인 상태를 바꾸지 않았다.

## 구현과 미리보기

- **Reading:** [PA-BS-18 데스크톱](desktop-reading-pa-bs-18.png), [모바일](mobile-reading-pa-bs-18.png), [기존 지면 비교](desktop-reading-classic-before-after.png)
- **Commentary:** [주석 모드](desktop-commentary-pa-bs-18.png), [연구 편집 화면](desktop-research-pa-bs-18.png), [모바일](mobile-commentary-pa-bs-18.png), [기존 지면 비교](desktop-commentary-classic-before-after.png)
- **Publication:** [A5 미리보기](publication-a5-preview.png) · [A5 PDF](a5-pa-bs-18.pdf), [B5 미리보기](publication-b5-preview.png) · [B5 PDF](b5-pa-bs-18.pdf)

기존 설정 안에서 읽기와 주석 디자인을 따로 저장한다. 주석 선택은 기존 `annotate` 및 `study` 화면에 함께 적용된다. 인쇄를 열면 현재 화면 디자인을 기본값으로 가져오며, 출력 디자인과 A4·A5·ISO B5를 바꿀 수 있다. 기존 절 범위, 본문 필기, 연구 노트 옵션을 유지하고 연구 출처의 참고문헌 출력 옵션을 더했다. 부분 절 범위에서는 그 범위와 연결되지 않은 연구 및 출처를 제외한다. 원본 연구 레코드는 읽기만 한다.

## 검증 결과

| 검증 | 결과 | 증거 |
| --- | --- | --- |
| 타입 검사·프로덕션 빌드 | PASS | `npm run build` |
| 신규 표적 검사 | **31 PASS** | [report.json](report.json), `node --test tests/editorial.cjs` |
| 기존 선택 시험 | PASS | [regression.json](regression.json) |
| 기존 표시 시험 | PASS | [regression.json](regression.json) |
| 기존 연구 시험 | 첫 실행 35/42, 화면 폭 유지 수정 뒤 재실행 PASS | [첫 실행](regression.json), [재실행](regression-research-rerun.json) |
| 기존 E2E | 30/32. PDF 2건은 검사 환경에 `pdftotext` 실행 파일이 없어 중단. 나머지 항목 PASS | [regression.json](regression.json) |
| PDF 규격·내용 | A5 148×210mm 4쪽, B5 176×250mm 3쪽. 본문·장문 연구·출처·헬라어·히브리어 글리프 확인 | [report.json](report.json) |
| Paper Atelier 엔진 격리 검증 | `NBEdModel → NBEdLayout → NBEdRender` 원본을 직접 호출. A5 7쪽·B5 6쪽, 페이지 각주 각 1건, 경고 0건, PDF 판형 일치 | [엔진 검사·출처 해시](paper-atelier-engine-spike.json), [A5 각주 지면](paper-atelier-a5-footnote.png), [B5 각주 지면](paper-atelier-b5-footnote.png) |
| 기기·다크 선호 | 1440px·820px·390px에서 표시·가로 넘침 검사. 다크 선호에서도 PA-BS-18 지면 색과 글자 대비 유지 | [report.json](report.json) |

기존 성경 생성 단계는 66권·1,189장·31,103절을 보고했다. 원본 `data-src/krv/ko_krv.json` SHA-256은 `5b76e6372773aca94806042de7874d2ae9e1f45b581bf5d0f2b3d0fb12e93d49`이며 검사 전후 동일하다. JS-PUB-061 디자인 스펙 SHA-256은 `9436c505ab4c1007cfd194f1e704f61825361a8c7ac863daa227bb91fbec1b5a`이며 검사 전후 동일하다. Supabase 마이그레이션·인증·동기화 코드는 변경되지 않았다. 빌드가 재생성한 성경 인덱스·무결성 문서와 기존 시험 스크린샷은 기준 작업 트리의 원본으로 복원했다.

## 승인 전 남은 항목

1. Paper Atelier 원본 엔진으로 성경·장문 연구·페이지 각주 조판을 격리 검증했다. 현재 BibleNote Publication UI는 기존 브라우저 인쇄 경로를 사용하므로 **앱 직접 연결은 미완료**다. 원본 엔진을 앱으로 옮길 때 기존 편집 기능과 화면/PDF 일치 회귀가 필요하다.
2. 현재 앱 출력은 참고문헌을 제공하지만 페이지 하단 각주 자동 배치는 격리 엔진 검증에만 있다. 복잡한 표·지도·삽화도 전용 검증이 남았다.
3. 기존 앱 출력과 Paper Atelier 엔진 출력 모두 PDF의 히브리어 글리프를 보존하지만 추출 텍스트가 시각적 RTL 순서로 나온다. 논리 순서 복사·검색은 별도 검증이 필요하다.
4. 실물 인쇄와 정식 독립 검토는 미실시다. 운영 배포와 자산 승격은 CAPTAIN/OWNER 결정 전까지 보류한다.

초기 기준 빌드에 대한 대조 시험은 기존 `dist`에서 본문이 로드되지 않아 비교 근거로 채택하지 않았다. 기존 지면 비교 이미지는 동일 후보에서 `BibleNote 기존 지면` 선택으로 촬영했다.
