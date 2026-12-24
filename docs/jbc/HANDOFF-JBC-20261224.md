# 인수인계 — BibleNote × Paper Atelier 성경 연구 출판 연동 (2026-12-24)

다음 작업 DR-PA-RESEARCH-EXPORT-01(DeepReading × Paper Atelier)을 시작하기 전에 남기는 기록입니다.
이 문서는 개인 연구 자료를 담지 않습니다. 실제 자료는 비공개 보존본에만 있습니다.

## 1. 끝난 작업과 상태

| 작업 ID | 내용 | 상태 |
|---|---|---|
| BN-PA-BIBLE-COMMENTARY-EXPORT-01 | JBC v1.0 규격 · BibleNote 내보내기 · Paper Atelier 불러오기 · 시그니처 4종 | 개발 브랜치, 승인 대기 |
| BN-PA-JBC-FINAL-STABILIZATION-01 | 조판 안정화(02 구분선 · 제목 중복 · 04 빈 쪽), 보존본, 권리 조사, Codex 패키지 | 개발 브랜치, 승인 대기 |
| BN-PA-JBC-ORIGINAL-LANGUAGE-INTEGRATION-01 | 원어 본문(구약 OSHB · 신약 TAGNT) JBC 1.1 · 4종 조판 | 개발 브랜치, 승인 대기 |

## 2. 저장소 · 브랜치 · 커밋

| 저장소 | 브랜치 | PR | 기준선(main) |
|---|---|---|---|
| biwon7796-png/biblenote (공개) | `claude/jbc-export` | biblenote#67 (draft) | 755d0b4 |
| biwon7796-png/NoteBinder-Studio = Paper Atelier (비공개) | `claude/jbc-import` | NoteBinder-Studio#3 (draft) | 2739fe5 |
| biwon7796-png/JUDEBIBLE-context | 읽기만 (f30755fb) | — | — |

병합 순서: 두 PR은 서로의 코드에 의존하지 않습니다(교환은 JBC 파일로만). 다만 BibleNote가 1.1 패키지를 내보내기 시작하면 Paper Atelier가 1.1을 읽을 수 있어야 하므로, 배포할 때는 NoteBinder-Studio#3을 먼저 또는 함께 병합합니다.

## 3. 주요 설계 결정

- JBC는 버전 있는 교환 규격입니다(`docs/jbc/JBC-1.0.md`, `jbc-1.0.schema.json`). 1.1의 `originalText` · `editions`는 선택 영역이며, 원어를 고르지 않으면 결과가 1.0.0과 같습니다.
- 연구 원고는 요약 · 재작성하지 않고 원고 그대로 옮기며 `source.sha256`으로 원본 HTML 지문을 남깁니다. 승인 상태는 원본 그대로(개인 연구 = 미검증)입니다.
- 패키지(`jbc-package/1`): manifest.json · commentary.json · manuscript.md · metadata.json · research/ · SHA256SUMS.txt · README.md. Paper Atelier는 지문 · 경로 · 사본 일치를 검사하고 어긋나면 막습니다.
- 시그니처 4종(01 개인 연구성경, 02 스터디 바이블, 03 목회자 연구성경, 04 WORBS 전문 주석집)은 `design: pending`이라 시그니처 목록에서 숨기고 BibleNote 성경 주석 경로에서만 씁니다.
- 원어 본문은 앱 자료입니다. WORBS 학술 기준(BHS · NA28)을 바꾸지 않고, 사역은 자동 생성하지 않습니다(TRANSLATION 보류). 장절 대응이 불명확한 절은 잇지 않습니다.
- DRX(DeepReading)는 JBC의 패키지 형식 · SHA-256 검사 · 시그니처 등록 · 조판 엔진을 재사용하되, 독서 연구의 데이터 구조는 별도 규격으로 둡니다(`docs/jbc/JBC-1.0.md` 5절의 확장 메모 참고).

## 4. 미해결 HOLD

| HOLD | 내용 |
|---|---|
| 연구 그림 7개 | 원래 기기에만 있음. 복구 전까지 판권 · 설명 글만 |
| 실제 휴대폰 검증 | 에뮬레이션만 함 |
| Paper Atelier 기존 QA 실패 4건 | unified-manuscript(카드 개수 기대값), quick-print D S7(헤드리스 파일 이름), cloud B(단추 탐색), cloud A1–A3(JDAL 공식 ZIP 필요). 기준선에서도 같음 |
| JDAL 공식 ZIP | 권리 승인 전까지 |
| 사역 | 연구자 원고가 생길 때까지 |
| 신약 장절 직접 대조 4절 | `tools/original/nt-versification-reviewed.json` 캡틴 확인 |
| JudeBible SBLGNT 대응표 | 고후 13:11–13 경계 차이가 빠져 있음(JudeBible 쪽 보고 대상, 이번 작업은 보류로 처리) |
| BibleNote `library.cjs` 32/36 | main에서도 같음. 설교 목록이 ☰로만 열리는데 시험이 열지 않음 (시험만 고치면 됨) |

## 5. 승인 상태

- 템플릿 디자인 승인: 대기
- main 병합 · 운영 배포 승인: 대기 (두 PR 모두)
- 원어 본문 운영 등록: 대기 (`public/original/`은 개발 브랜치에만 있음)

## 6. 비공개 보존본 (공개 저장소에 없음)

| 보존본 | SHA-256 |
|---|---|
| BN-PA-JBC-GEN1-20261224.tar.gz (창세기 1장 19편, PDF 4종, 비교본, QA) | 6074ea86b08591e36b178c97f22bccfdd7e2b04126cb40870f01f4778ab1e7f5 |
| BN-PA-JBC-ORIG-20261224.tar.gz (원어 포함 PDF 8종: 창 1 · 골 1, 패키지 4개, 비교본) | 4edd7ebf23473fff6a70313acf2fced46e8502fddb616a61cfbb421d51fc5d8d |

## 7. 다음 세션 시작 방법

1. 두 브랜치를 받아 `node --experimental-strip-types tests/jbc.mjs`(17), NoteBinder `node --test tests/*.test.cjs`(358)로 기준을 확인합니다.
2. 재현 절차와 기대값: NoteBinder-Studio `docs/CODEX_JBC_INDEPENDENT_VERIFY.md`.
3. DR 작업은 DeepReading 저장소를 연결해 별도 브랜치에서 하고, JBC 브랜치는 건드리지 않습니다.
