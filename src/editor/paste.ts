/**
 * 외부 문서 붙여넣기 — 브라우저가 준 클립보드 HTML 을 편집기가 지원하는 서식으로만 옮긴다.
 *
 *  - keep  (원본 서식 유지): 굵게·기울임·밑줄(색)·취소선·위/아래첨자·글자색·형광펜·정렬·제목·목록·인용 중 편집기에 있는 것만.
 *  - match (현재 문서 서식에 맞추기): 문단 구조와 굵게·기울임·밑줄·취소선·첨자만 남기고 글꼴·크기·색·형광펜·정렬은 버린다.
 *  - text  (텍스트만): 줄 단위 일반 글자.
 *
 * Word·한글·Google Docs·웹페이지·AI 답변은 서식을 <b>/<i> 대신 style 로 주는 경우가 많아, 지원하는 서식만 태그로 바꾼다.
 * 지원하지 않는 서식(pt 단위 크기, 낯선 글꼴, 표·그림·링크 등)은 억지로 바꾸지 않고 글자만 남긴다.
 * 결과는 편집기 스키마로 다시 걸러지고, 저장할 때 sanitizeRich() 를 한 번 더 거친다 → 스크립트·이벤트·외부 주소는 남지 않는다.
 */
import { Marked } from 'marked';
import { normColor } from './format';
import { linkifyBody } from './sourceLink';

/** research: 연구 노트 서식 — 내용·구조(제목·목록·표·인용·코드·링크·굵게·기울임·첨자)는 그대로, 겉모양(색·글꼴·크기·정렬·배경)은 걷고 줄·문단 간격을 통일 */
export type PasteMode = 'keep' | 'match' | 'text' | 'research';
export type PasteSource = 'html' | 'markdown';

const STRUCT = /<(table|h[1-6]|ul|ol|blockquote|pre|hr|figure)\b/i;
/** 글자가 Markdown 인지 (제목·표 구분줄·코드 울타리·목록+강조 등 신호 개수로) */
export function looksMarkdown(text: string): boolean {
  if (!text) return false;
  const lines = text.split(/\r?\n/);
  const tableSep = lines.some((l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(l));
  let signals = 0;
  if (lines.some((l) => /^#{1,6}\s+\S/.test(l))) signals++;
  // ‘## 제목’ 아래에 글이 있으면 그것만으로도 Markdown (‘# ’ 하나는 다른 뜻일 수 있어 세지 않는다)
  if (lines.some((l, i) => /^#{2,6}\s+\S/.test(l) && lines.slice(i + 1).some((x) => x.trim()))) signals++;
  if (tableSep) signals += 2;
  if (lines.some((l) => /^\s*```/.test(l))) signals++;
  if (lines.some((l) => /^\s*([-*+]|\d+[.)])\s+\S/.test(l))) signals++;
  if (/\*\*[^*\n]+\*\*|__[^_\n]+__/.test(text)) signals++;
  if (lines.some((l) => /^>\s?\S/.test(l))) signals++;
  if (/\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)/.test(text)) signals++;
  return signals >= 2;
}
const SEP_CELL = /^\s*:?-{3,}:?\s*$/;
const SEP_ROW = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;
/** 이스케이프(\|)한 파이프는 칸 경계로 세지 않는다 */
const splitPipes = (line: string) => line.split(/(?<!\\)\|/);

/** 한 줄로 합쳐진 표(‘| a | b | |---|---| | c | d |’)를 줄로 되돌린다. 칸 수가 정확히 맞아떨어질 때만, 아니면 null */
function splitCollapsedTable(line: string): string[] | null {
  const t = line.trim();
  if (!t.startsWith('|') || !t.endsWith('|')) return null;
  const tok = splitPipes(t).slice(1, -1);
  const k = tok.findIndex((c) => SEP_CELL.test(c));
  if (k < 3) return null;
  let n = 0;
  while (SEP_CELL.test(tok[k + n] ?? '')) n++;
  // 머리글 n 칸 + 줄 경계(빈 칸) + 구분줄 n 칸, 그 뒤로 (줄 경계 + n 칸) 의 반복
  if (n < 2 || k !== n + 1 || tok[n].trim() !== '' || (tok.length - (k + n)) % (n + 1) !== 0) return null;
  const rows = [tok.slice(0, n), tok.slice(k, k + n)];
  for (let pos = k + n; pos < tok.length; pos += n + 1) {
    if (tok[pos].trim() !== '') return null;
    rows.push(tok.slice(pos + 1, pos + 1 + n));
  }
  return rows.map((r) => `|${r.join('|')}|`);
}

/**
 * 표 구조가 명확할 때만 글자를 바로잡는다 (코드 울타리 안은 그대로).
 *  - 전각 ‘｜’ 로 쓴 표 → ‘|’ (구분줄이 있는 줄만)
 *  - 줄바꿈이 사라져 한 줄이 된 표 → 줄로 복원
 * 일반 문장·구분줄 없는 ‘|’·모호한 입력은 원문 그대로.
 */
export function normalizeTableText(text: string): string {
  if (!text || !/[|｜]/.test(text)) return text;
  const lines = text.split('\n');
  // 전각 ｜ 가 있는 표라면 (코드 밖 어느 줄이든) 구분줄 모양일 때만 전각을 반각으로
  let fence = false;
  let changed = false;
  const out: string[] = [];
  for (const raw of lines) {
    let line = raw;
    if (/^\s*```/.test(line)) { fence = !fence; out.push(line); continue; }
    if (fence) { out.push(line); continue; }
    out.push(line);
    if (/^\s*[|｜]/.test(line) && line.includes('｜')) {
      out[out.length - 1] = line = line.replace(/｜/g, '|');
      changed = true;
    }
    if (!SEP_ROW.test(line) && /\|\s*:?-{3,}:?\s*\|/.test(line)) {
      const rows = splitCollapsedTable(line);
      if (rows) { out.pop(); out.push('', ...rows, ''); changed = true; }
    }
  }
  if (!changed) return text;
  // 전각 ｜ 를 바꾼 것은 표 구분줄이 실제로 생겼을 때만 인정 (그렇지 않으면 일반 문장이므로 원문 그대로)
  const result = out.join('\n');
  if (text.includes('｜') && !result.split('\n').some((l) => SEP_ROW.test(l))) return text;
  return result;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
/**
 * AI 가 답변(또는 그 일부)을 ```markdown 코드 블록에 담아 준 경우 → 울타리만 걷어 문서로 읽는다. 다른 언어의 코드 블록은 그대로.
 * 언어 표시가 없는 울타리는 글 전체를 감쌌고 표나 ‘제목 + 굵게’ 가 있을 때만 (주석 # 이 있는 코드와 헷갈리지 않게).
 */
export function openFence(text: string): string {
  if (!/^\s{0,3}(```|~~~)/m.test(text)) return text;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const first = lines.findIndex((l) => l.trim());
  const out: string[] = [];
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (!m) { out.push(lines[i]); continue; }
    // 짝이 되는 닫는 줄: 안쪽 코드 블록(여는 줄에 언어가 있음)은 건너뛴다. 답변이 잘려 닫는 줄이 없으면 끝까지
    let depth = 1;
    let end = i + 1;
    for (; end < lines.length; end++) {
      const x = FENCE.exec(lines[end]);
      if (!x || x[1][0] !== m[1][0]) continue;
      if (x[2]) depth++;
      else if (depth > 1) depth--;
      else if (x[1].length >= m[1].length) break;
    }
    const inner = lines.slice(i + 1, end);
    const whole = i === first && !lines.slice(end + 1).some((l) => l.trim());
    const body = inner.join('\n');
    const isDoc = /^(markdown|md)$/i.test(m[2]) || (!m[2] && whole && looksMarkdown(body) && (inner.some((l) => SEP_ROW.test(l)) || (/^#{1,6}\s+\S/m.test(body) && /\*\*[^*\n]+\*\*/.test(body))));
    if (isDoc) { out.push('', ...inner, ''); changed = true; }
    else out.push(...lines.slice(i, end + 1));
    i = end;
  }
  return changed ? out.join('\n').trim() : text;
}

/** 글자 줄에 아직 바뀌지 않은 Markdown 기호(제목 # · 표 구분줄)가 남아 있는가 */
export const rawMarkdownLine = (l: string) => /^\s{0,3}#{1,6}\s+\S/.test(l) || SEP_ROW.test(l);
/** 겉만 HTML 인 클립보드: 태그는 줄바꿈뿐이고 Markdown 원문이 글자로 들어 있다 (일부 휴대폰 앱의 복사) */
export function rawMarkdownHtml(html: string, text: string): boolean {
  if (!html || /<(table|h[1-6])\b/i.test(html) || !looksMarkdown(text)) return false;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('pre, code, style, script').forEach((x) => x.remove());
  doc.querySelectorAll('br').forEach((x) => x.replaceWith('\n'));
  doc.querySelectorAll('p, div, li, blockquote').forEach((x) => x.append('\n'));
  return (doc.body.textContent ?? '').split('\n').some(rawMarkdownLine);
}

/** HTML 이 <pre> 코드 블록뿐이고(표·제목·목록 없음, 그 밖의 글 없음) 그 안에 Markdown 표가 있으며 글자(text/plain)도 Markdown 인가 */
function markdownOnlyInPre(html: string, text: string): boolean {
  if (!/<pre\b/i.test(html) || /<(table|h[1-6]|ul|ol|blockquote|hr|figure)\b/i.test(html)) return false;
  if (!text.split(/\r?\n/).some((l) => SEP_ROW.test(l)) || !looksMarkdown(text)) return false;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const pres = [...doc.body.querySelectorAll('pre')];
  if (!pres.some((x) => (x.textContent ?? '').split(/\r?\n/).some((l) => SEP_ROW.test(l)))) return false;
  pres.forEach((x) => x.remove());
  return !(doc.body.textContent ?? '').trim();
}
/**
 * 클립보드에서 구조를 더 잘 지키는 쪽을 고른다.
 *  - HTML 이 표·제목·목록 같은 구조를 담고 있으면 HTML
 *  - 그렇지 않은데 글자가 Markdown 이면 Markdown 을 문서 구조로 바꿔서
 *  - 그 밖에는 HTML (없으면 null → 편집기 기본 글자 붙여넣기)
 */
export function pickSource(html: string, text: string): { html: string; kind: PasteSource } | null {
  text = normalizeTableText(openFence(text));
  if (rawMarkdownHtml(html, text)) return { html: mdToHtml(text), kind: 'markdown' };
  if (html && STRUCT.test(html)) {
    // Markdown 표 원문이 코드 블록(<pre>)에만 담겨 온 경우(AI 의 ‘코드 복사’) → 글자(Markdown)로 표를 만든다
    if (markdownOnlyInPre(html, text)) return { html: mdToHtml(text), kind: 'markdown' };
    return { html, kind: 'html' };
  }
  if (looksMarkdown(text)) return { html: mdToHtml(text), kind: 'markdown' };
  if (html) return { html, kind: 'html' };
  return null;
}
// 각주: 본문의 [^1] 은 위첨자, ‘[^1]: 설명’ 은 그 자리의 문단으로. 설명이 있는 번호만 바꾼다
let notes = new Set<string>();
const NOTE = /^ {0,3}\[\^([^\]\s]{1,40})\]:[ \t]*([^\n]*(?:\n(?![ \t]*\n| {0,3}\[\^[^\]\s]+\]:)[^\n]+)*)(?:\n+|$)/;
const escId = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const marked = new Marked({
  gfm: true,
  breaks: false,
  extensions: [
    {
      name: 'noteText',
      level: 'block',
      start: (src) => src.match(/^ {0,3}\[\^[^\]\s]+\]:/m)?.index,
      tokenizer(src) {
        const m = NOTE.exec(src);
        return m ? { type: 'noteText', raw: m[0], id: m[1], tokens: this.lexer.inlineTokens(m[2].replace(/\n\s*/g, ' ')) } : undefined;
      },
      renderer(t) {
        return `<p><sup>${escId(t.id)}</sup> ${this.parser.parseInline(t.tokens ?? [])}</p>\n`;
      },
    },
    {
      name: 'noteRef',
      level: 'inline',
      start: (src) => src.match(/\[\^/)?.index,
      tokenizer(src) {
        const m = /^\[\^([^\]\s]{1,40})\]/.exec(src);
        return m && notes.has(m[1]) ? { type: 'noteRef', raw: m[0], id: m[1] } : undefined;
      },
      renderer: (t) => `<sup>${escId(t.id)}</sup>`,
    },
  ],
});
/** Markdown → HTML (GFM 표·목록·인용·코드·구분선·각주). 결과는 아래 정리와 편집기 스키마·저장 정제를 거친다 */
export function mdToHtml(md: string): string {
  const src = md.replace(/\r\n?/g, '\n');
  notes = new Set([...src.matchAll(/^ {0,3}\[\^([^\]\s]{1,40})\]:/gm)].map((m) => m[1]));
  const html = marked.parse(src, { async: false }) as string;
  return fixCjkEmphasis(html);
}
/**
 * CommonMark 규칙상 ‘**로고스(λόγος)**의’ 처럼 문장부호로 끝난 굵게 바로 뒤에 한글 조사가 붙으면 굵게로 읽히지 않고 ** 가 남는다.
 * AI 답변에 흔한 모양이라, 변환 뒤에도 남은 ‘**…**’ 짝을 (코드 밖에서만) 굵게로 바꾼다. 글자는 그대로.
 */
function fixCjkEmphasis(html: string): string {
  if (!html.includes('**')) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    if (t.data.includes('**') && !t.parentElement?.closest('code, pre')) texts.push(t);
  }
  for (const t of texts) {
    const parts = t.data.split(/\*\*([^*\n]+?)\*\*/);
    if (parts.length < 3) continue;
    const frag = doc.createDocumentFragment();
    parts.forEach((p, i) => {
      if (!p) return;
      if (i % 2) {
        const b = doc.createElement('strong');
        b.textContent = p;
        frag.appendChild(b);
      } else frag.appendChild(doc.createTextNode(p));
    });
    t.replaceWith(frag);
  }
  return doc.body.innerHTML;
}

const DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|IMG|PICTURE|VIDEO|AUDIO|CANVAS|LINK|META|TITLE|HEAD|INPUT|TEXTAREA|SELECT|BUTTON|FORM)$/;
/** 알려진 글꼴 이름 → 편집기 글꼴 키 (모르는 글꼴은 버림) */
const FONT_MAP: [RegExp, string][] = [
  [/pretendard/i, 'pretendard'],
  [/noto\s*sans\s*(kr|cjk)/i, 'noto-sans'],
  [/noto\s*serif\s*(kr|cjk)|본명조/i, 'noto-serif'],
  [/nanum\s*myeongjo|나눔명조/i, 'nanum-myeongjo'],
  [/nanum\s*pen|나눔손글씨/i, 'nanum-pen'],
  [/noto\s*serif\s*hebrew|sbl\s*hebrew|ezra/i, 'hebrew'],
  [/gentium|sbl\s*greek/i, 'greek'],
];
const SIZES = new Set(['12px', '14px', '16px', '18px', '20px', '22px', '24px', '28px', '32px']);
/** 검정·흰색처럼 ‘기본 글자색’ 과 같은 색은 남기지 않는다 (Google Docs 는 모든 글자에 #000000 을 붙인다) */
const plainColor = (c: string) => /^#(000000|111111|222222|1F1F1F|FFFFFF)$/i.test(c);

function wrap(el: Element, tag: string, attrs: Record<string, string> = {}) {
  const w = el.ownerDocument.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) w.setAttribute(k, v);
  while (el.firstChild) w.appendChild(el.firstChild);
  el.appendChild(w);
}

/** style 로 준 서식을 태그로 (지원하는 것만), 나머지 style 은 지운다 */
function normalizeEl(el: HTMLElement, mode: PasteMode) {
  const st = el.style;
  const tag = el.tagName;
  const isBlock = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE)$/.test(tag);
  const weight = st.fontWeight;
  const bold = weight === 'bold' || weight === 'bolder' || Number(weight) >= 600;
  const notBold = weight === 'normal' || (Number(weight) > 0 && Number(weight) < 600);
  const italic = st.fontStyle === 'italic' || st.fontStyle === 'oblique';
  const deco = `${st.textDecorationLine || ''} ${st.textDecoration || ''}`;
  const underline = /underline/.test(deco);
  const strike = /line-through/.test(deco);
  const va = st.verticalAlign;
  const color = normColor(st.color);
  const bg = normColor(st.backgroundColor);
  const ucolor = normColor(st.textDecorationColor);
  const align = st.textAlign;
  const size = st.fontSize.trim();
  const family = st.fontFamily;
  // Google Docs: 문서 전체를 <b style="font-weight:normal"> 로 감싼다 → 굵게가 아님
  if ((tag === 'B' || tag === 'STRONG') && notBold) {
    el.replaceWith(...el.childNodes);
    return;
  }
  const keepAttr = new Set(['start', 'data-color', 'colspan', 'rowspan', 'colwidth', 'data-bg', 'href']);
  for (const a of [...el.attributes]) if (!keepAttr.has(a.name)) el.removeAttribute(a.name);
  // 표 칸: 칸 배경은 원본 서식 유지에서만 (흰색·거의 흰색 배경은 버림)
  if ((tag === 'TD' || tag === 'TH') && mode === 'keep' && bg && !/^#F[A-F0-9]F[A-F0-9]F[A-F0-9]$/i.test(bg) && !plainColor(bg)) el.setAttribute('data-bg', bg);
  if (tag === 'A' && !/^(https?:\/\/|mailto:)/i.test(el.getAttribute('href') ?? '')) {
    el.replaceWith(...el.childNodes);
    return;
  }
  if (/^(TABLE|THEAD|TBODY|TR|TD|TH|PRE|CODE|HR|A)$/.test(tag)) return;
  if (isBlock && mode === 'keep' && /^(left|center|right|justify)$/.test(align)) el.style.textAlign = align;
  if (tag === 'MARK' && mode === 'keep' && bg && !plainColor(bg)) el.setAttribute('data-color', bg);
  if (tag === 'U' && mode === 'keep' && ucolor && !plainColor(ucolor)) el.setAttribute('data-color', ucolor);
  if (isBlock) {
    // 블록 자신의 글자 서식은 안쪽 글자에 씌운다
    if (bold && !/^H[1-6]$/.test(tag)) wrap(el, 'strong');
    if (italic) wrap(el, 'em');
    if (underline) wrap(el, 'u', mode === 'keep' && ucolor && !plainColor(ucolor) ? { 'data-color': ucolor } : {});
    if (strike) wrap(el, 's');
    return;
  }
  if (tag !== 'SPAN' && tag !== 'FONT') return;
  // span · font: 지원하는 서식만 남긴 새 span 과 태그로
  if (bold) wrap(el, 'strong');
  if (italic) wrap(el, 'em');
  if (underline) wrap(el, 'u', mode === 'keep' && ucolor && !plainColor(ucolor) ? { 'data-color': ucolor } : {});
  if (strike) wrap(el, 's');
  if (va === 'super') wrap(el, 'sup');
  if (va === 'sub') wrap(el, 'sub');
  if (mode === 'keep') {
    if (bg && !plainColor(bg)) wrap(el, 'mark', { 'data-color': bg });
    const fontKey = family ? FONT_MAP.find(([re]) => re.test(family))?.[1] : undefined;
    const fontColor = tag === 'FONT' ? normColor(el.getAttribute('color')) : null;
    const c = color ?? fontColor;
    const keep: string[] = [];
    if (c && !plainColor(c)) keep.push(`color: ${c}`);
    if (SIZES.has(size)) keep.push(`font-size: ${size}`);
    if (keep.length || fontKey) {
      const span = el.ownerDocument.createElement('span');
      if (keep.length) span.setAttribute('style', keep.join('; '));
      if (fontKey) span.setAttribute('data-font', fontKey);
      while (el.firstChild) span.appendChild(el.firstChild);
      el.appendChild(span);
    }
  }
  el.replaceWith(...el.childNodes);
}

/** 클립보드 HTML → 편집기에 넣을 깨끗한 HTML (붙여넣기 방식에 따라) */
export function cleanPastedHtml(html: string, mode: PasteMode): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = doc.body;
  // 주석·Office 조건부 주석·지원하지 않는 요소 제거
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.parentNode?.removeChild(c));
  // 그림(<figure data-bn-image>)은 media.ts 가 만든 것 — 저장할 때 data-* 로 다시 만들므로 여기서는 건드리지 않는다
  const inFig = (el: Element) => !!el.closest('figure[data-bn-image]');
  body.querySelectorAll('*').forEach((el) => {
    if (inFig(el)) return;
    // SVG · MathML 요소는 tagName 이 소문자(svg · style)라 대문자로 견준다
    if (DROP.test(el.tagName.toUpperCase()) || /:/.test(el.tagName)) {
      // <o:p> 같은 Office 전용 태그는 글자만, 스크립트·그림 등은 통째로
      if (/:/.test(el.tagName)) el.replaceWith(...el.childNodes);
      else el.remove();
    }
  });
  // 안쪽부터 바꿔야 바깥 요소를 바꿀 때 안쪽 결과가 그대로 남는다
  const els = [...body.querySelectorAll<HTMLElement>('*')].reverse().filter((el) => !inFig(el));
  for (const el of els) normalizeEl(el, mode);
  // 편집기의 제목은 3단계까지 — 더 작은 제목은 가져오기 · 저장과 같이 3단계로 (문단이 되어 제목이 사라지지 않게)
  body.querySelectorAll('h4, h5, h6').forEach((h) => {
    const n = doc.createElement('h3');
    for (const a of [...h.attributes]) n.setAttribute(a.name, a.value);
    n.append(...h.childNodes);
    h.replaceWith(n);
  });
  // 머리글 칸이 없는 표에서 첫 줄이 모두 굵은 글자면 머리글 줄로 (Gemini·웹 표)
  body.querySelectorAll('table').forEach((t) => {
    if (t.querySelector('th')) return;
    const first = t.querySelector('tr');
    const cells = first ? [...first.children] : [];
    if (cells.length > 1 && cells.every((c) => (c.textContent ?? '').trim() && [...c.querySelectorAll('strong, b')].map((b) => b.textContent).join('').replace(/\s/g, '') === (c.textContent ?? '').replace(/\s/g, ''))) {
      cells.forEach((c) => {
        const th = doc.createElement('th');
        for (const a of [...c.attributes]) th.setAttribute(a.name, a.value);
        c.querySelectorAll('strong, b').forEach((b) => b.replaceWith(...b.childNodes));
        while (c.firstChild) th.appendChild(c.firstChild);
        c.replaceWith(th);
      });
    }
  });
  if (mode === 'match' || mode === 'research') {
    body.querySelectorAll('mark, span').forEach((el) => el.replaceWith(...el.childNodes));
    body.querySelectorAll('u[data-color]').forEach((el) => el.removeAttribute('data-color'));
    body.querySelectorAll('[data-bg]').forEach((el) => el.removeAttribute('data-bg'));
  }
  if (mode === 'research') {
    // 연구 노트 서식: 문단 줄 간격 160% · 문단 뒤 0.6em, 제목 뒤 0.3em (제목 위 여백은 CSS)
    body.querySelectorAll('p, div').forEach((el) => {
      if (el.closest('li, td, th, blockquote')) return;
      el.setAttribute('data-lh', '1.6');
      el.setAttribute('data-space', '0.6');
    });
    body.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((el) => el.setAttribute('data-space', '0.3'));
  }
  // 출처 자동 연결 (BN-ASL-001): 글자로만 온 URL·DOI·ISBN·Markdown 링크를 링크로 (원문 글자는 그대로)
  if (mode !== 'text') linkifyBody(body);
  return body.innerHTML;
}

/** 일반 글자 → 문단 HTML (텍스트만 붙여넣기) */
export function textToHtml(text: string): string {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => `<p>${esc(l)}</p>`)
    .join('');
}
