# 개역한글 본문 출처와 배포 조건

## 판본

- **성경전서 개역한글판 © 대한성서공회 1961**
- 권리 근거: 대한성서공회 저작권 안내 — https://www.bskorea.or.kr/bbs/board.php?bo_table=copyright_faq&wr_id=5
  (프로젝트 책임자가 제시한 공식 근거. 개역한글판은 저작재산권 보호기간이 만료되었다.)
  ※ 데이터를 만든 작업 환경에서는 이 사이트에 접속할 수 없어 페이지 문구를 직접 인용하지 못했다. 공개 전에 페이지 원문을 이 파일에 옮겨 적어 둘 것.
- 앱과 인쇄물에는 위 출처 문구를 그대로 표시한다.
- 개역개정판(1998)은 여전히 보호 대상이므로 이 데이터에 섞지 않는다.

## 기준 본문 파일: `ko_krv.json`

| 항목 | 내용 |
|---|---|
| 받은 곳 | https://raw.githubusercontent.com/thiagobodruk/bible/master/json/ko_krv.json |
| 저장소 | https://github.com/thiagobodruk/bible (“Korean Revised”, `ko_krv`) |
| 받은 날 | 2026-12-01 |
| sha256 | `5b76e6372773aca94806042de7874d2ae9e1f45b581bf5d0f2b3d0fb12e93d49` |
| 형식 | 정경 순서 66권 배열, `chapters[장][절]` 문자열 (책 약어는 포르투갈어 표기, 순서로 대응) |
| 저장소 라이선스 | MIT — 파일 구조·도구에만 적용되며 본문 권리는 각 권리자에게 있다고 명시. 이 본문의 권리 근거는 위 대한성서공회 안내 |

**파일은 받은 그대로 보관하며 수정하지 않는다.** 앱 데이터는 `scripts/krv/build.mjs` 가 이 파일에서 만들고,
파일이 바뀌면 sha256 검사로 빌드가 멈춘다.

### 이 파일을 기준으로 고른 이유

세 가지 전자 본문을 비교했다 (`docs/krv/WITNESS-COMPARISON.md`).

| 본문 | 판단 |
|---|---|
| **thiagobodruk `ko_krv`** | 1961 맞춤법(…할찌니, 세째, 일군, 파숫군, 일찌기)과 ‘세례’, 생략 절의 ‘(없음)’ 표기를 보존 → **채택** |
| scrollmapper `KorRV` (CrossWire SWORD, “Public Domain” 표기) | 맞춤법이 현대식으로 바뀜, ‘세례’ 88곳이 ‘침례’로 바뀐 교단 수정본, ‘(없음)’ 삭제 → 원문 변경본이라 제외 |
| npm `@scoynim/bible` 의 한국어 | 현대 맞춤법, 출처·라이선스 표기 없음 → 대조용으로만 사용, 배포하지 않음 |

### 알려진 한계 (공인 본문 대조 필요)

- 기준 파일은 웹 수집으로 만들어졌다고 저장소가 밝히고 있으며, 원 출처 사이트는 명시되지 않았다.
- 대조 결과 어구 누락(예: 출 8:21), 절 경계 이동(예: 민 1:51–52, 시 72:19–20) 의심 구절이 있다.
  → `docs/krv/proofreading-list.tsv` 576개. **기준 본문을 임의로 고치지 않았다.**
- 시편 표제가 없다 → 두 대조본이 글자까지 일치하는 116편 표제를 `psalm-superscriptions.json` 에 따로 두었다.
  (대조본의 표제이므로 공인 본문 대조 대상)

## 대조본 다시 받기 (저장소에 포함하지 않음)

```bash
curl -LO https://raw.githubusercontent.com/scrollmapper/bible_databases/master/formats/json/KorRV.json
npm pack @scoynim/bible@0.1.1 && tar xzf scoynim-bible-0.1.1.tgz
node scripts/krv/compare-witnesses.mjs --a KorRV.json --c package/bible
```
