/* 그림 · 다이어그램 붙여넣기 시험 자료
 *
 * 출처 구분 (실제 클립보드 자료 ↔ 모의 자료):
 *  - media/mermaid-flowchart.svg · media/mermaid-sequence.svg
 *      실제 Mermaid 12.3.0 이 Chromium 에서 그린 SVG (기본 설정 — 흐름도 글자는 foreignObject HTML 칸, <style> 포함).
 *  - media/chromium-clipboard-mermaid.html · .txt
 *      실제 Chromium 의 선택 영역 복사(Ctrl+C) 결과를 navigator.clipboard.read() 로 받은 것. 페이지는 Mermaid 그림이 든 합성 문서.
 *      ※ ChatGPT 화면에서 직접 받은 클립보드가 아니다 — 이 개발 환경에서는 ChatGPT 에 접속할 수 없다.
 *  - 아래 CHATGPT_* · TEXTCONTENT_* 는 모의 자료: 위 실제 SVG 를 ChatGPT 답변 모양의 HTML 에 넣고,
 *      글자(text/plain)는 웹페이지 복사 처리기가 textContent 로 만들 때처럼 <style> 의 CSS 가 섞인 모양으로 만들었다.
 *      (BibleNote 에서 CSS 문자열이 보인 실제 증상과 같은 글자가 나오는 경로 — docs/IMAGES.md 2절)
 * 내용(성경 인물 계보 등)은 모두 합성이다.
 */
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, 'media', f), 'utf8');

const FLOW_SVG = read('mermaid-flowchart.svg');
const SEQ_SVG = read('mermaid-sequence.svg');
const CHROMIUM_HTML = read('chromium-clipboard-mermaid.html');
const CHROMIUM_TEXT = read('chromium-clipboard-mermaid.txt');

/** SVG 의 textContent — <style> 의 CSS 가 글자 앞에 붙는다 */
const textContentOf = (svg) => {
  const css = (/<style[^>]*>([\s\S]*?)<\/style>/.exec(svg) || [])[1] || '';
  const labels = svg.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '');
  return css + labels;
};
const FLOW_TC = textContentOf(FLOW_SVG);

const CHATGPT_HTML = `<div class="markdown prose w-full break-words"><h3>족장 계보</h3><p>창세기의 족장 계보를 도식으로 정리하면 다음과 같습니다.</p><div class="mermaid-diagram relative" data-start="10" data-end="200"><div class="overflow-auto">${FLOW_SVG}</div></div><p>요셉의 아들 <strong>에브라임</strong>은 점선으로 표시했습니다.</p><ul><li><p>아브라함 → 이삭 → 야곱</p></li></ul></div>`;
const CHATGPT_TEXT = `족장 계보\n창세기의 족장 계보를 도식으로 정리하면 다음과 같습니다.\n${FLOW_TC}\n요셉의 아들 에브라임은 점선으로 표시했습니다.\n\n아브라함 → 이삭 → 야곱`;
/** HTML 없이 글자만 (CSS 섞임) — 글자만 주는 복사 경로 */
const TEXTCONTENT_ONLY = `창세기의 족장 계보는 다음과 같다.\n${FLOW_TC}\n끝.`;
/** Markdown 처럼 보이는 글자 + CSS (예전에는 Markdown 쪽을 골라 CSS 가 문단으로 들어갔다) */
const TEXTCONTENT_MD = `## 족장 계보\n\n- **아브라함**\n- 이삭\n\n${FLOW_TC}\n\n끝.`;

/** Mermaid 원본 코드가 든 Markdown (Claude · ChatGPT ‘복사’ 단추 모양) — 지원 대상 7종 */
const MMD = {
  flowchart: 'flowchart LR\n  A[창조] --> B[타락]\n  B --> C[구속]\n  C --> D[완성]',
  genealogy: 'graph TD\n  아브라함 --> 이삭\n  이삭 --> 야곱\n  이삭 --> 에서\n  야곱 --> 유다\n  야곱 --> 요셉',
  mindmap: 'mindmap\n  root((은혜))\n    칭의\n      믿음\n    성화\n      순종\n    영화',
  er: 'erDiagram\n  BOOK ||--o{ CHAPTER : contains\n  CHAPTER ||--|{ VERSE : contains',
  timeline: 'timeline\n  title 출애굽 연대\n  주전 1446 : 출애굽\n  주전 1406 : 가나안 입성',
  sequence: 'sequenceDiagram\n  participant 모세\n  participant 바로\n  모세->>바로: 내 백성을 보내라\n  바로-->>모세: 거절',
  flowSeq: 'flowchart TD\n  S([시작]) --> Q{믿음?}\n  Q -- 예 --> Y[칭의]\n  Q -- 아니오 --> N[심판]',
};
const MD_WITH_MERMAID = (code, lang = 'mermaid') => `## 도식\n\n아래는 다이어그램 코드입니다.\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n**끝.**`;
const MD_PY_AND_CSS = '## 코드 예시\n\n```python\nfor v in verses:\n    print(v)\n```\n\n```css\n.a{fill:#333;stroke:#000}\n.b{font-family:serif}\n#c{fill:red}\n```\n\n끝.';
const MD_BAD_MERMAID = MD_WITH_MERMAID('flowchart TD\n  A[시작 --> B]]] --> ');

/** 악성 SVG · HTML (차단 확인용) */
const EVIL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="120" onload="window.__pwned=1">
<script>window.__pwned=2</script>
<style>@import url(https://evil.example/x.css); .t{fill:#222;font-size:20px} .bg{fill:url(https://evil.example/p.png)}</style>
<rect class="bg" width="300" height="120"/>
<image href="https://evil.example/track.png" width="10" height="10"/>
<a href="javascript:window.__pwned=3"><text class="t" x="20" y="60">악성 시험 그림</text></a>
<foreignObject width="100" height="50"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.example/f"></iframe><div xmlns="http://www.w3.org/1999/xhtml" onclick="window.__pwned=4">칸 글자</div></foreignObject>
<animate attributeName="href" to="javascript:window.__pwned=5"/>
<use xlink:href="https://evil.example/s.svg#a"/>
</svg>`;
const EVIL_HTML = `<p>악성 시험</p><img src="x" onerror="window.__pwned=6"><figure data-bn-image data-img="../../etc" data-ext="javascript:alert(1)" onclick="window.__pwned=7"><img src="https://evil.example/a.png" onerror="window.__pwned=8"></figure><figure data-bn-image data-img="0123456789abcdef0123456789abcdef" data-title="<img src=x onerror=window.__pwned=9>" style="width: 50%; background:url(https://evil.example/b)"><img src="https://evil.example/c.png"></figure><p>${EVIL_SVG}</p>`;

// ── ChatGPT 모양 다이어그램 (2026-12-03 추가 · 실제 ChatGPT 클립보드 아님) ──
//  - media/chatgpt-mermaid-flow.svg · chatgpt-mermaid-seq.svg : 실제 Mermaid 12.3.0 이 Chromium 에서 그린 SVG.
//      ChatGPT 화면과 같은 모양의 id(`chatgpt-mermaid-«r5»`) · 선 색 rgb(143,143,143) · --mermaid-font-family 설정, 한글 노드 · 참여자.
//  - media/chatgpt-chromium-copy.html · .txt : 본문 · 표 · 다이어그램 2개가 든 ChatGPT 모양 답변 페이지를
//      실제 Chromium 에서 선택 복사(Ctrl+C)해 navigator.clipboard.read() 로 받은 것 → 브라우저 기본 복사는 <svg> 를 담고 <style> 은 버린다.
//  - media/chatgpt-svg-textcontent.json : 위 두 SVG 의 textContent — CSS 가 글자로 나오고 노드 이름이 이어 붙는다.
//      운영에서 보인 오류 글자(.edgePaths .flowchart-link · stroke:rgb(143,143,143) · #chatgpt-mermaid · --mermaid-font-family)가 모두 들어 있다.
//  - CG_* 의 나머지는 모의 자료: 웹페이지 복사 처리기가 그림을 textContent 로 바꿔 HTML · 글자에 넣는 경우를 본뜸.
const CG_FLOW_SVG = read('chatgpt-mermaid-flow.svg');
const CG_SEQ_SVG = read('chatgpt-mermaid-seq.svg');
const CG_CHROMIUM_HTML = read('chatgpt-chromium-copy.html');
const CG_CHROMIUM_TEXT = read('chatgpt-chromium-copy.txt');
const [CG_FLOW_TC, CG_SEQ_TC] = JSON.parse(read('chatgpt-svg-textcontent.json'));
const CG_FLOW_SRC = 'flowchart TD\n  A[아브라함] --> B[이삭]\n  B --> C[야곱]\n  C --> D[유다]\n  C --> E[요셉]\n  E -.-> F[에브라임]';
const CG_SEQ_SRC = 'sequenceDiagram\n  participant 모세\n  participant 바로\n  모세->>바로: 내 백성을 보내라\n  바로-->>모세: 거절';
const CG_TABLE = '<table><thead><tr><th>인물</th><th>뜻</th></tr></thead><tbody><tr><td>아브라함</td><td>많은 무리의 아버지</td></tr><tr><td>이삭</td><td>웃음</td></tr></tbody></table>';
const cgAnswer = (d1, d2) => `<div class="markdown prose w-full break-words"><h3>족장 계보와 출애굽 대화</h3><p>창세기의 족장 계보를 <strong>도식</strong>으로 정리하면 다음과 같습니다.</p><div class="my-4">${d1}</div>${CG_TABLE}<p>출애굽 장면의 대화는 다음과 같습니다.</p><div class="my-4">${d2}</div><p>요셉의 아들 <em>에브라임</em>은 점선으로 표시했습니다.</p></div>`;
/** 그림 없이 CSS 글자만 (그림 자리에 textContent) */
const CG_HTML_TEXT_ONLY = cgAnswer(`<div>${CG_FLOW_TC.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`, `<div>${CG_SEQ_TC.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`);
/** 같은 CSS 글자가 <span> 여러 개로 쪼개진 경우 */
const CG_HTML_TEXT_SPLIT = cgAnswer(`<div>${CG_FLOW_TC.split('}').map((x, i, a) => `<span>${x.replace(/</g, '&lt;')}${i < a.length - 1 ? '}' : ''}</span>`).join('')}</div>`, `<p>${CG_SEQ_TC.replace(/</g, '&lt;')}</p>`);
/** 그림(svg)과 그 textContent 가 함께 (중복) */
const CG_HTML_SVG_AND_TEXT = cgAnswer(`${CG_FLOW_SVG}<div>${CG_FLOW_TC.replace(/</g, '&lt;')}</div>`, `${CG_SEQ_SVG}<div>${CG_SEQ_TC.replace(/</g, '&lt;')}</div>`);
/** 글자(text/plain): 답변의 textContent 모양 · Markdown 원본 모양 */
const CG_TEXT_TC = `족장 계보와 출애굽 대화\n창세기의 족장 계보를 도식으로 정리하면 다음과 같습니다.\n${CG_FLOW_TC}\n인물\t뜻\n아브라함\t많은 무리의 아버지\n이삭\t웃음\n출애굽 장면의 대화는 다음과 같습니다.\n${CG_SEQ_TC}\n요셉의 아들 에브라임은 점선으로 표시했습니다.`;
const CG_MD = `### 족장 계보와 출애굽 대화\n\n창세기의 족장 계보를 **도식**으로 정리하면 다음과 같습니다.\n\n\`\`\`mermaid\n${CG_FLOW_SRC}\n\`\`\`\n\n| 인물 | 뜻 |\n|---|---|\n| 아브라함 | 많은 무리의 아버지 |\n| 이삭 | 웃음 |\n\n출애굽 장면의 대화는 다음과 같습니다.\n\n\`\`\`mermaid\n${CG_SEQ_SRC}\n\`\`\`\n\n요셉의 아들 *에브라임*은 점선으로 표시했습니다.`;
/** 악성 요소가 섞인 ChatGPT 모양 그림 */
const CG_EVIL_SVG = CG_FLOW_SVG.replace('<svg ', '<svg onload="window.__pwned=21" ').replace('</svg>', '<script>window.__pwned=22</script><image href="https://evil.example/x.png" width="10" height="10"/><foreignObject width="10" height="10"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.example/f"></iframe></foreignObject><a href="javascript:window.__pwned=23"><text x="1" y="1">x</text></a></svg>');
/** 진짜 ChatGPT 클립보드에서 보인 오류 글자 */
const CG_LEAK = /edgePaths|flowchart-link|stroke:rgb\(143|#chatgpt-mermaid|--mermaid-font-family|font-family\s*:|@keyframes/;

module.exports = { CG_FLOW_SVG, CG_SEQ_SVG, CG_CHROMIUM_HTML, CG_CHROMIUM_TEXT, CG_FLOW_TC, CG_SEQ_TC, CG_FLOW_SRC, CG_SEQ_SRC, CG_HTML_TEXT_ONLY, CG_HTML_TEXT_SPLIT, CG_HTML_SVG_AND_TEXT, CG_TEXT_TC, CG_MD, CG_EVIL_SVG, CG_LEAK, cgAnswer,
  FLOW_SVG, SEQ_SVG, CHROMIUM_HTML, CHROMIUM_TEXT, FLOW_TC, CHATGPT_HTML, CHATGPT_TEXT, TEXTCONTENT_ONLY, TEXTCONTENT_MD, MMD, MD_WITH_MERMAID, MD_PY_AND_CSS, MD_BAD_MERMAID, EVIL_SVG, EVIL_HTML };
