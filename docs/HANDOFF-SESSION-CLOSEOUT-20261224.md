# 세션 종료 인계 (JUDE-STUDIO-LONG-SESSION-CLOSEOUT-01)

세션: "BibleNote 주석모드 3단 연구 환경" (session_01LE5mSVhvbBsdyTHtnBbzBw), 2026-12-24 종료 준비.
인계 대상: BibleNote · Paper Atelier 최종 통합 및 운영 전환 담당 세션.
이 세션은 신규 개발을 멈췄고, 실행 중인 명령 · 미커밋 변경 · 미푸시 커밋이 없습니다(세 저장소 모두 확인). 상태 감시 예약과 PR 구독은 모두 해제했습니다.

## 1. 운영 반영 완료 (이 세션, 캡틴 승인 후)
BibleNote main: PR #63 (46c09605) · #64 (962feb45) · #65 (58816874) · #66 (755d0b4f) 병합과 GitHub Pages 배포.
주석 3단 작업실, 설교 준비 3단 배치, 성경 읽기 다단 · 한 장 맞춤, 세 자리 절 번호 수정 등.

## 2. 미병합 PR (모두 초안, main 병합 · 운영 배포는 캡틴 승인 대기)

| 저장소 | PR | 브랜치 → 기준 | head | 내용 | 상태 |
|---|---|---|---|---|---|
| biblenote | #67 | claude/jbc-export → main | c9f0db0 | JBC 1.0~1.2 성경 주석 내보내기(MD · JSON · ZIP), 원어 본문 OSHB · TAGNT 연결, 발음 · 음역 선택 필드 | 충돌 없음 |
| NoteBinder-Studio | #3 | claude/jbc-import → main | 124a4b0 | JBC 가져오기, 성경 주석 시그니처 4종, 원어 조판 | 오늘 main(POD 검수 · 공통 단축키) 병합, 시험 410/410 |
| NoteBinder-Studio | #4 | claude/drx-import → claude/jbc-import | 6e914b0 | DRX 1.0 가져오기, 독서 출판 시그니처 6종 | jbc-import 동기화, 시험 418/418, DRX 브라우저 QA 6종 통과 |
| DeepReading | #2 | feature/drx-export-integration → live-baseline-20261224 | 912f909 | 운영판 위 DRX 내보내기 연결 | 충돌 없음 |
| DeepReading | #3 | release/unified-20261224 → feature/drx-export-integration | a5a8b42 | 통합 운영판 후보(운영판 + v9 기능 + DRX + 다른 세션의 ISBN 카메라 · 공통 UX · Obsidian 저장, 버전 -15) | 충돌 없음 |

병합 순서
- Paper Atelier: #3 → #4. 다른 세션의 통합 후보 PA #10 (release/pa-unified-rc-01, "JBC · DRX · 복합 콘텐츠 · 공통 UX") 가 이 둘을 포함하는지 통합 세션이 확인해 하나로 정리하는 것을 권합니다. 중복 병합 주의.
- DeepReading: #2 → #3 → main. 운영 전환은 Cloudflare Pages(main) 로 계획됨.
- BibleNote: #67 단독. main 병합 = GitHub Pages 운영 배포.

## 3. DeepReading Cloudflare 미리보기 (DR-CLOUDFLARE-PREVIEW-VERIFICATION-01)
- 주소: https://unified-preview.deepreading-0tz.pages.dev (Cloudflare Pages 프로젝트 `deepreading`, preview). 운영 주소 deepreading-0tz.pages.dev(v9, 12-21)와 GPT Sites 운영판은 그대로.
- 배포: GitHub Actions `pages-preview` (release 브랜치 push 시 시험 → `unified-preview` 고정 배포). 토큰은 저장소 secret.
- Supabase Redirect URLs: GPT Sites · deepreading-0tz.pages.dev · unified-preview 3개(와일드카드 없음). Site URL · Google · 신규 가입 차단 그대로. 원래 값 보존: 보존본 dr-preview/supabase-uri_allow_list-before.txt.
- 마지막 확인(a5a8b42): 배포 파일 38/38 SHA-256 일치, 자동 시험 19개 통과. 그 직전(1e9a205)에 실제 책 1권 브라우저 시험(열기 불변 · 자동저장 · JSON/ZIP 백업과 복원 · DRX · 오프라인 · 휴대폰 넘침 0) 통과.
- 카카오 ISBN 조회 · 표지 가져오기 실제 동작 확인. 국립중앙도서관은 다른 세션이 무키 출처로 바꿈(d1e1917). Google Books 는 키 없이 429(선택 출처).
- 기준 수치(읽기 전용): Supabase dr_library revision 55 · 7권 · 연구 항목 127 · books md5 8427bb0e705a9df20c593390c8349aab. 이후 정상 추가 기록은 보존 대상.
- 자세한 내용: DeepReading 저장소 docs/CLOUDFLARE-DEPLOY-20261224.md, docs/PREVIEW-VERIFICATION-20261224.md, docs/RELEASE-UNIFIED-20261224.md.

## 4. HOLD · 승인 대기 (상태 유지, 임의 해제 금지)
- 실제 기기 확인(캡틴): 미리보기에서 Google 로그인 · 클라우드 불러오기 · PC/휴대폰 일치 · PWA 설치와 오프라인 · ISBN 카메라 · 표지 붙여넣기. 순서는 PREVIEW-VERIFICATION 문서 "캡틴이 실제 기기에서 확인할 항목".
- 원어 발음 · 음역 체계(bn-read-he/1 · bn-read-grc/1) 제안: 캡틴 승인 대기.
- JBC 템플릿 4종 · DRX 시그니처 6종 디자인 승인 대기.
- 연구 이미지 7개 원본 복구, 고린도후서 13장 장절 대응, PA QA 기존 실패 4건, JDAL ZIP 권리, DR 인용문 · 표지 권리, AI 자료 표시.
- Codex 독립 검증: 절차만 준비(각 저장소 문서).

## 5. 롤백
- BibleNote 운영: main 의 이전 병합 커밋으로 되돌린 뒤 Pages 재배포. #67 은 미병합이라 영향 없음.
- DeepReading: 운영 앱 변경 없음. 코드 기준선 live-baseline-20261224 의 source/dist (운영판과 바이트 동일). Cloudflare 는 Deployments 에서 이전 배포로 Rollback. Supabase Redirect URL 은 추가한 unified-preview 한 줄만 지우면 원상.
- Paper Atelier: main 미변경. #3 · #4 는 브랜치에만 있음.

## 6. 보존본
- 비공개 보존본: BN-PA-DR-CONT-20261224.tar.gz, 151개 파일, SHA-256 971dbaca5317112db9fb8496a509dd36df072364be9291a155e68bb7cfb3d613 (캡틴에게 전달 완료. 세션 임시 폴더는 사라지므로 전달본이 원본).
- 브랜치는 하나도 지우지 않았습니다: biblenote claude/jbc-export, NoteBinder-Studio claude/jbc-import · claude/drx-import, DeepReading live-baseline-20261224 · feature/drx-export-integration · release/unified-20261224 · claude/drx-export(PR #1 종료, 보존) · v9-candidate.

## 7. 이 세션 환경에 남은 설정
- 네트워크 비밀값: api.cloudflare.com(Pages Edit 토큰), api.supabase.com(읽기 전용 토큰). 더 쓰지 않으면 환경 설정에서 삭제할 수 있습니다.
- 허용 호스트 추가: unified-preview.deepreading-0tz.pages.dev.
