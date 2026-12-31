# Paper Atelier editorial engine runtime

BibleNote 출력(PA-BS-18)이 쓰는 Paper Atelier 원본 조판 엔진의 **무수정 사본**입니다.

- 원본: `F:\Jude Lee OS\03_WORKING\JUDE_STUDIO_FINAL_PUBLISHING_RELEASE_01\src\dist\`
- 바이트 동일: `editorial-model.js` · `editorial-layout.js` · `editorial-render.js` · `editorial.css` · `print-fidelity.js` · `fonts/editorial/` 의 글꼴 파일(필요한 것만)
- 파생: `fonts/editorial-fonts.css` — 원본에서 본명조(Noto Serif KR) ·Noto Serif Hebrew 선언만 뺀 부분본. 앱이 같은 글꼴을 이미 포함하며, 히브리어를 같은 이름으로 다시 선언하면 라틴 글자까지 덮어 화면의 학술 음역 글꼴(Gentium)이 바뀝니다. 히브리어 줄의 공백은 `PA Noto Serif Hebrew Latin` 이라는 별도 이름으로 원본과 같은 글꼴을 씁니다

이 폴더의 엔진 파일은 고치지 않습니다. 엔진 결함은 원본 저장소에서 고친 뒤 다시 복사합니다.
동일성은 `node tests/pa-output.cjs`가 원본과 SHA-256으로 대조합니다.
