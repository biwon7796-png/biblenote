# 원어 성경 본문 후보 · 권리 검토표 (JBC 04 WORBS용)

작업 ID: BN-PA-JBC-FINAL-STABILIZATION-01 STEP 04. 작성 2026-12-24.
상태: 조사 보고. 어떤 원어 본문도 BibleNote 운영 환경이나 JBC 패키지에 넣지 않았습니다. 캡틴의 선택과 승인을 기다립니다.

## 1. 구분 원칙

- 원어 본문(성경 원문 자료)과 개인 원어 연구(연구 노트 속 히브리어·헬라어 단어, 표, 해설)는 다른 자료입니다.
- JBC에서 개인 원어 연구는 지금처럼 `research[].markdown` 안에 원고 그대로 둡니다.
- 원어 본문을 넣게 되면 별도 영역(예: `originalText[]` = `{book, chapter, verse, text, edition, license}`)에 두고, 연구 원고와 섞지 않습니다. 이 영역은 아직 규격에 없으며 승인 후 v1.1로 추가합니다.
- 조판에서도 원어 본문은 04의 "원어 본문" 칸에만 넣고, 출처와 라이선스 표기를 판권 쪽에 자동으로 싣습니다.

## 2. 후보

"확인 근거" 열의 "원문 확인"은 이 세션에서 해당 저장소의 라이선스 파일을 직접 읽었다는 뜻입니다. "미확인"은 출처 사이트를 열 수 없어 일반적으로 알려진 조건을 적은 것이므로, 쓰기 전에 원문 확인이 필요합니다.

### 히브리어 구약

| 후보 | 본문 바탕 | 권리 조건 | 출판물에 쓸 때 | 확인 근거 |
|---|---|---|---|---|
| OSHB (Open Scriptures Hebrew Bible) | 웨스트민스터 레닌그라드 코덱스(WLC) | 본문 WLC는 퍼블릭 도메인, 어근·형태 분석은 CC BY 4.0 | 가능. 형태 분석을 쓰면 "Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb" 표기 | 원문 확인 (github.com/openscriptures/morphhb LICENSE.md) |
| STEPBible TAHOT | 레닌그라드 사본 중심, 이문 표기 | CC BY 4.0 (Tyndale House, STEPBible) | 가능. 출처 표기 필요 | 원문 확인 (STEPBible-Data README) |
| BHS / BHQ | 레닌그라드 사본, 비평 장치 | 독일성서공회 저작물. 별도 이용 허락 필요 | 허락 없이는 불가 | 미확인 (일반 조건) |

### 헬라어 신약

| 후보 | 본문 성격 | 권리 조건 | 출판물에 쓸 때 | 확인 근거 |
|---|---|---|---|---|
| STEPBible TAGNT | 여러 비평 본문을 합친 본문, 이문 표기 | CC BY 4.0 | 가능. 출처 표기 필요 | 원문 확인 (STEPBible-Data README) |
| Robinson–Pierpont 비잔틴 다수 본문 (2018) | 비잔틴(다수) 본문 | 퍼블릭 도메인 (CC0 1.0) | 가능. 표기 의무 없음 (표기 권장) | 원문 확인 (github.com/byztxt/byzantine-majority-text LICENSE) |
| SBLGNT | 비평 본문 | 본문은 SBLGNT EULA, MorphGNT 형태 분석은 CC BY-SA 3.0 | EULA 조건 확인 후 결정 | 일부 확인 (morphgnt/sblgnt README에서 EULA 적용 사실만 확인, EULA 원문은 미확인) |
| NA28 / UBS5 | 표준 비평 본문 | 독일성서공회 저작물. 별도 이용 허락 필요 | 허락 없이는 불가 | 미확인 (일반 조건) |

## 3. 제안

- 히브리어: OSHB(WLC). 퍼블릭 도메인 본문이라 개인 출판과 공개 배포 모두 조건이 가장 단순합니다.
- 헬라어: 비평 본문을 원하시면 STEPBible TAGNT(CC BY 4.0), 표기 의무 없이 쓰려면 Robinson–Pierpont(CC0, 비잔틴 본문)입니다. 본문 전통이 다르므로 신학적 판단이 필요해 캡틴께 선택을 요청드립니다.
- 사역(私譯)은 캡틴의 번역이므로 외부 본문으로 대체하지 않고, 원고가 생길 때까지 HOLD로 둡니다.

## 4. 승인 후 할 일 (아직 하지 않음)

1. 고른 본문의 원본 파일과 라이선스 파일을 지문과 함께 보관합니다.
2. JBC v1.1에 `originalText` 영역을 추가합니다(v1.0 문서와 호환).
3. BibleNote 내보내기에 "원어 본문" 포함 항목을 추가하고, Paper Atelier 04 템플릿의 원어 본문 HOLD 칸을 실제 본문으로 바꿉니다.
4. 판권 쪽에 본문 출처와 라이선스를 자동으로 싣습니다.
