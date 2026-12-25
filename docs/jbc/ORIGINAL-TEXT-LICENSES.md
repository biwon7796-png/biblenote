# 원어 성경 본문 출처 · 권리 검증표

작업 ID: BN-PA-JBC-ORIGINAL-LANGUAGE-INTEGRATION-01. 작성 2026-12-24.
캡틴 선택: 구약 OSHB, 신약 STEPBible TAGNT. TAHOT는 형태 분석 보조 후보로만, 비잔틴 본문은 비교 연구 후보로만 보존합니다.
상태: 개발 브랜치(claude/jbc-export)에만 있음. 운영 배포 전 승인 대기.

## 1. 구분 원칙

- 앱 원어 본문(`public/original/`)은 읽기 · 내보내기 · 조판용 자료입니다. WORBS 전문 연구의 학술 기준 판본(BHS · NA28)을 바꾸지 않으며, 그 판본의 본문은 복제하지도 저장소에 넣지도 않았습니다.
- 개인 원어 연구(연구 원고 속 히브리어 · 헬라어 단어, 표, 해설)는 지금처럼 `research[].markdown`에 원고 그대로 있고, 원어 본문은 `originalText[]`에 따로 있습니다.
- 사역(私譯)은 연구자가 쓴 자료가 없으므로 비워 두고 `holds`에 TRANSLATION으로 남깁니다. 자동 생성하지 않습니다.

## 2. 검증표

| 항목 | 구약 OSHB | 신약 TAGNT |
|---|---|---|
| 공식 원본 저장소 | https://github.com/openscriptures/morphhb | https://github.com/STEPBible/STEPBible-Data |
| 쓴 데이터 | v.2.2 (커밋 6a5db284c715c18b239422e57bb89684e6a19f00), JudeBible 검증 빌드 재사용 (JUDEBIBLE-context f30755fb, build fc4e2b338c78bc69) | 커밋 5de0a47f35f0fc13dfe1430d104e5db8a4285f9c, `Translators Amalgamated OT+NT/` |
| 원본 지문 (SHA-256) | 릴리스 zip 02f8711a4bd6ee322e7009beae158a51a63ca61ec4e90250ae261149c616c399, JudeBible 매니페스트 70개 파일 일치 | Mat-Jhn d4c0c820fdf9f2b450c9f96ce6103d6875028affd2e44094d753f1329ca1fd85 · Act-Rev 122040eeeaeba50d6abbf67b39cacaff687211bda69b080e5d53927c830d9968 |
| 대조 | morphhb 최신 커밋 db6c5c9b46b8 원본 XML과 23,213절 대조, 차이 0 | 원본 TSV에서 직접 생성 |
| 기초 본문 | 웨스트민스터 레닌그라드 코덱스(WLC) | TAGNT는 여러 비평 본문(NA27/28, TR, SBL, THGNT, Byz, WH, Treg)의 낱말을 판 표시와 함께 합친 자료. 읽기 본문은 THGNT(Tyndale House GNT, 판 표시 Tyn)에 있는 낱말만 추림 |
| 본문 권리 | WLC 본문 퍼블릭 도메인 | CC BY 4.0 (STEPBible.org, Tyndale House) |
| 분석 데이터 권리 | 원형(Strong) · 형태 분석 CC BY 4.0 | Strong · 형태 · 원형 CC BY 4.0 |
| 뺀 열 | JudeBible 자체 한글 뜻풀이 (권리가 따로라 쓰지 않음) | 영어 뜻(Berean Study Bible 기반, "with permission"이라 뺌), 스페인어, 음역, 이문 열 |
| 개인 연구 | 가능 | 가능 |
| PDF · 상업 출판 | 가능 (CC BY 4.0 표시 조건) | 가능 (CC BY 4.0 표시 조건). 원본 머리말: "Include any part of this data in software or publications … without requesting permission", "Download the data and reformat it for your application" |
| 저작자 표시 | "Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb" | "Data created by www.STEPBible.org based on work at Tyndale House Cambridge (CC BY 4.0)" + https://STEPBible.github.io/STEPBible-Data |
| 바꾼 점 고지 | 개역한글 장절에 맞춰 재배열, 책별 JSON. 낱말 · 원형 · 형태 그대로 | THGNT 낱말만 추림, NRSV 절 번호로 개역한글에 잇되 경계가 다른 절은 잇지 않음, 위 열을 뺌. 낱말 · Strong · 형태 · 원형 그대로 |
| 라이선스 원문 보존 | `tools/original/licenses/OSHB-LICENSE.md` (sha256 9bf4a289…) | `tools/original/licenses/TAGNT-HEADER.txt` (sha256 01fd5750…) |
| 판정 | 사용 가능 | 사용 가능. 원본 머리말의 "Please do not post copies of this data file elsewhere"에 따라 원본 TSV는 저장소에 넣지 않고, 재구성한 책별 JSON만 둡니다 |

저작자 표시와 바꾼 점은 `public/original/index.json`, JBC 패키지의 `editions[]`, README, 조판본 판권 쪽과 기록 표에 자동으로 실립니다.

## 3. 보존 후보 (이번에 쓰지 않음)

| 후보 | 용도 | 권리 |
|---|---|---|
| STEPBible TAHOT | 구약 형태 분석 보조 후보 | CC BY 4.0. 같은 커밋 폴더에 있으며 앱에는 넣지 않음 |
| Robinson–Pierpont 비잔틴 다수 본문 (2018) | 비교 연구 후보 | 퍼블릭 도메인 (CC0 1.0) |
| SBLGNT | JudeBible 검증 빌드에 있음. 이번 선택이 아니므로 쓰지 않음 | JudeBible 문서 기준 CC BY 4.0 |
| BHS · NA28 | WORBS 학술 기준 판본 | 독일성서공회 저작물. 복제 · 저장하지 않음 |

## 4. 다시 만드는 방법

```
node tools/original/build-original.mjs --judebible <JUDEBIBLE-context 경로> --tagnt "<STEPBible-Data>/Translators Amalgamated OT+NT" [--morphhb <morphhb 경로>]
```

입력 지문이 같으면 `public/original/index.json`의 파일별 지문이 같게 나옵니다. 장절 보류 목록은 `docs/jbc/original-holds.json`에 생성됩니다.
