import { formatKey, parseAddress } from '../lib/knowledge';
/**
 * 연구 노트 서식 — 허용 목록과 정제(sanitize).
 *
 * 저장 형식: StudyNote.rich = 아래 허용 목록만 담은 HTML 조각, StudyNote.body = 같은 내용의 일반 텍스트.
 *   - body 는 예전 버전 앱·인쇄 대체·빈 노트 판정이 그대로 쓰는 값이라 계속 함께 저장한다.
 *   - rich 가 없는 노트(예전 노트)는 body 를 그대로 문단으로 보여 주며, 고치기 전에는 기록을 건드리지 않는다.
 * 저장할 때 · 백업을 복원할 때 · 인쇄할 때 모두 sanitizeRich() 를 거친다 → 스크립트·이벤트·외부 주소는 남지 않는다.
 */

import { buildFigure, figurePlain, readFigure, type FigAttrs } from './figure';
/** 글꼴: 저장값은 짧은 키(data-font), 실제 글꼴 묶음은 CSS(rich.css)에서 정한다 */
export const FONTS = [
  { key: '', label: '기본 글꼴' },
  { key: 'pretendard', label: '프리텐다드' },
  { key: 'noto-sans', label: '본고딕 (Noto Sans KR)' },
  { key: 'noto-serif', label: '본명조 (Noto Serif KR)' },
  { key: 'nanum-myeongjo', label: '나눔명조' },
  { key: 'nanum-pen', label: '나눔손글씨 펜' },
  { key: 'hebrew', label: '히브리어 (Noto Serif Hebrew)' },
  { key: 'greek', label: '헬라어 (Gentium Book Plus)' },
] as const;
export const FONT_KEYS = new Set<string>(FONTS.map((f) => f.key).filter(Boolean));

export const SIZES = [12, 14, 16, 18, 20, 22, 24, 28, 32] as const;
export const DEFAULT_SIZE = 15; // 기존 연구 노트 본문 크기
const SIZE_VALUES = new Set<string>(SIZES.map((s) => `${s}px`));

/** 글자색 — 미색 지면(#f6f0e3) 위에서 대비 4.5:1 이상 */
export const TEXT_COLORS = [
  { hex: '#7A7268', name: '회색' },
  { hex: '#B83232', name: '빨강' },
  { hex: '#305EA8', name: '파랑' },
  { hex: '#2F6B45', name: '초록' },
  { hex: '#6B3FA0', name: '보라' },
  { hex: '#A8520E', name: '주황' },
] as const;
/** 형광펜 — 글자색과 겹쳐도 읽히는 옅은 색 */
export const HIGHLIGHTS = [
  { hex: '#FBE38E', name: '노랑' },
  { hex: '#C9EBC1', name: '연두' },
  { hex: '#C6E2F5', name: '하늘' },
  { hex: '#F6CFD8', name: '분홍' },
  { hex: '#F8D9B5', name: '살구' },
  { hex: '#E0D4F2', name: '연보라' },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;
/** 브라우저가 rgb(…) 로 바꿔 돌려준 색을 #rrggbb 로 되돌린다. 그 밖의 값은 버린다. */
export function normColor(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  if (HEX.test(s)) return s.toUpperCase();
  const m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(?:1|1\.0+)\s*)?\)$/i.exec(s);
  if (!m) return null;
  const n = m.slice(1, 4).map(Number);
  if (n.some((x) => x > 255)) return null;
  return '#' + n.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}
export const normSize = (v: string | null | undefined) => (v && SIZE_VALUES.has(v.trim()) ? v.trim() : null);
export const normFont = (v: string | null | undefined) => (v && FONT_KEYS.has(v) ? v : null);
/** 줄 간격 (배수) · 문단 간격(문단 뒤 여백, em) — 허용 목록 값만. 없으면 예전 표시 그대로 */
export const LINE_HEIGHTS = ['1', '1.2', '1.4', '1.6', '1.8', '2', '2.4'] as const;
export const SPACINGS = ['0', '0.3', '0.6', '1', '1.5'] as const;
export const normLh = (v: string | null | undefined) => (v && (LINE_HEIGHTS as readonly string[]).includes(String(Number(v))) ? String(Number(v)) : null);
export const normSpace = (v: string | null | undefined) => (v != null && v !== '' && (SPACINGS as readonly string[]).includes(String(Number(v))) ? String(Number(v)) : null);
export const normIndent = (v: string | null | undefined) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 8 ? n : 0;
};
const ALIGN = new Set(['left', 'center', 'right', 'justify']);

// ── 정제 ─────────────────────────────────────────────────────────
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'UL', 'OL', 'LI']);
const MARKS = new Set(['STRONG', 'EM', 'U', 'S', 'SUP', 'SUB', 'MARK', 'SPAN']);
/** 표 · 구분선 · 코드 · 링크 (연구 문서 구조) */
const TABLE = new Set(['TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
const ALIAS: Record<string, string> = { B: 'STRONG', I: 'EM', STRIKE: 'S', DEL: 'S', DIV: 'P', H4: 'H3', H5: 'H3', H6: 'H3', TFOOT: 'TBODY' };
const SRC_BLOCK = /^(P|H[1-6]|BLOCKQUOTE|UL|OL|TABLE|FIGURE|PRE|HR|ASIDE|DIV|SECTION|ARTICLE|HEADER|FOOTER|MAIN|NAV|DL)$/i;
const OUT_BLOCK = /^(P|H1|H2|H3|BLOCKQUOTE|UL|OL|TABLE|FIGURE|PRE|HR|ASIDE)$/i;
const SAFE_HREF =/^(https?:\/\/|mailto:)/i;
const int = (v: string | null, lo: number, hi: number) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };

function cleanNode(src: Node, doc: Document): Node[] {
  if (src.nodeType === Node.TEXT_NODE) return [doc.createTextNode(src.nodeValue ?? '')];
  if (src.nodeType !== Node.ELEMENT_NODE) return [];
  const el = src as HTMLElement;
  let tag = el.tagName.toUpperCase();
  tag = ALIAS[tag] ?? tag;
  const kids = () => [...el.childNodes].flatMap((c) => cleanNode(c, doc));
  if (tag === 'BR') return [doc.createElement('br')];
  if (el.tagName.toUpperCase() === 'DIV' && [...el.children].some((c) => SRC_BLOCK.test(c.tagName))) {
    // 블록(표·문단·목록 …)을 감싼 div 는 벗긴다 — <p> 로 바꾸면 <p><table> 처럼 잘못 겹친 HTML 이 된다.
    // 블록 사이의 글자·서식 조각만 문단으로 묶는다.
    const out: Node[] = [];
    let run: HTMLElement | null = null;
    for (const n of kids()) {
      if (n.nodeType === Node.ELEMENT_NODE && OUT_BLOCK.test((n as Element).tagName)) {
        run = null;
        out.push(n);
        continue;
      }
      if (!run && n.nodeType === Node.TEXT_NODE && !n.textContent?.trim()) continue;
      if (!run) {
        run = doc.createElement('p');
        run.setAttribute('dir', 'auto');
        out.push(run);
      }
      run.appendChild(n);
    }
    return out;
  }
  if (tag === 'ASIDE' && el.hasAttribute('data-ref-card')) return [refCard(el, doc)];
  if (tag === 'HR') return [doc.createElement('hr')];
  if (tag === 'FIGURE' && el.hasAttribute('data-bn-image')) {
    // 그림: 검증한 data-* 값으로 새로 만든다 (src · 다른 속성 · 자식 요소는 버림)
    const a = readFigure(el);
    return a ? [buildFigure(doc, a)] : kids();
  }
  if (tag === 'PRE') {
    // 코드 블록: 글자만 (줄바꿈 그대로)
    const pre = doc.createElement('pre');
    const code = doc.createElement('code');
    code.textContent = el.textContent ?? '';
    pre.appendChild(code);
    return [pre];
  }
  if (tag === 'CODE') {
    const code = doc.createElement('code');
    code.textContent = el.textContent ?? '';
    return [code];
  }
  if (tag === 'A') {
    const href = (el.getAttribute('href') ?? '').trim();
    // 위키 링크: 영구 주소(data-bn 또는 Markdown 의 bn:종류/id)만 남기고 href 는 두지 않는다 — 올바르지 않으면 글자만
    const addr = parseAddress(el.getAttribute('data-bn')) ?? (/^bn:/i.test(href) ? parseAddress(href) : null);
    if (addr) {
      const w = doc.createElement('a');
      w.setAttribute('data-bn', formatKey(addr));
      for (const k of kids()) w.appendChild(k);
      return [w];
    }
    if (!SAFE_HREF.test(href)) return kids();
    const a = doc.createElement('a');
    a.setAttribute('href', href);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer nofollow');
    for (const k of kids()) a.appendChild(k);
    return [a];
  }
  if (TABLE.has(tag)) {
    const out = doc.createElement(tag.toLowerCase());
    if (tag === 'TD' || tag === 'TH') {
      const cs = int(el.getAttribute('colspan'), 2, 50);
      const rs = int(el.getAttribute('rowspan'), 2, 500);
      if (cs) out.setAttribute('colspan', String(cs));
      if (rs) out.setAttribute('rowspan', String(rs));
      const cw = el.getAttribute('colwidth');
      if (cw && /^\d{1,4}(,\d{1,4}){0,49}$/.test(cw)) out.setAttribute('colwidth', cw);
      const bg = normColor(el.getAttribute('data-bg')) ?? normColor(el.style.backgroundColor);
      if (bg) {
        out.setAttribute('data-bg', bg);
        out.setAttribute('style', `background-color: ${bg}`);
      }
    }
    for (const k of kids()) {
      // 표 안에는 표 구조와 칸 내용만 (공백 글자 등은 칸 밖에 두지 않음)
      if (tag !== 'TD' && tag !== 'TH' && k.nodeType === Node.TEXT_NODE && !k.textContent?.trim()) continue;
      out.appendChild(k);
    }
    return [out];
  }
  if (!BLOCKS.has(tag) && !MARKS.has(tag)) {
    // 허용하지 않는 요소: 스크립트·스타일 등은 내용째 버리고, 나머지는 글자만 남긴다
    if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|IMG|VIDEO|AUDIO|LINK|META|INPUT|TEXTAREA|SELECT|BUTTON|FORM)$/.test(tag)) return [];
    return kids();
  }
  const out = doc.createElement(tag.toLowerCase());
  const style: string[] = [];
  if (BLOCKS.has(tag)) {
    const align = el.style.textAlign;
    if (ALIGN.has(align) && tag !== 'UL' && tag !== 'OL' && tag !== 'LI') style.push(`text-align: ${align}`);
    const ind = normIndent(el.getAttribute('data-indent'));
    if (ind && /^(P|H1|H2|H3|BLOCKQUOTE)$/.test(tag)) out.setAttribute('data-indent', String(ind));
    if (tag === 'OL') {
      const start = Number(el.getAttribute('start'));
      if (Number.isInteger(start) && start > 1 && start < 100000) out.setAttribute('start', String(start));
    }
    if (/^(P|H1|H2|H3|LI)$/.test(tag)) out.setAttribute('dir', 'auto');
    if (/^(P|H1|H2|H3)$/.test(tag)) {
      const lh = normLh(el.getAttribute('data-lh'));
      const sp = normSpace(el.getAttribute('data-space'));
      if (lh) out.setAttribute('data-lh', lh);
      if (sp != null) out.setAttribute('data-space', sp);
    }
  } else if (tag === 'MARK') {
    const c = normColor(el.getAttribute('data-color')) ?? normColor(el.style.backgroundColor);
    if (c) {
      out.setAttribute('data-color', c);
      style.push(`background-color: ${c}`, 'color: inherit');
    }
  } else if (tag === 'U') {
    // 밑줄 색 (글자색과 따로) — 없으면 예전 밑줄 그대로
    const c = normColor(el.getAttribute('data-color')) ?? normColor(el.style.textDecorationColor);
    if (c) {
      out.setAttribute('data-color', c);
      style.push(`text-decoration-color: ${c}`);
    }
  } else if (tag === 'SPAN') {
    const font = normFont(el.getAttribute('data-font'));
    const size = normSize(el.style.fontSize);
    const color = normColor(el.style.color);
    if (font) out.setAttribute('data-font', font);
    if (size) style.push(`font-size: ${size}`);
    if (color) style.push(`color: ${color}`);
    if (!font && !size && !color) return kids(); // 의미 없는 span 은 벗긴다
  }
  if (style.length) out.setAttribute('style', style.join('; '));
  for (const k of kids()) out.appendChild(k);
  return [out];
}

/**
 * 연구 참조 카드(설교 원고 안의 출처 표시): <aside data-ref-card …>발췌</aside>
 * 허용하는 것은 정해진 data-* 값과 글자뿐 — 원본 연구 id, 자료 id, 제목, 본문 표기, 발췌, 발췌 시점.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
function refCard(el: HTMLElement, doc: Document): HTMLElement {
  const out = doc.createElement('aside');
  out.setAttribute('data-ref-card', '');
  const id = (k: string) => {
    const v = el.getAttribute(k) ?? '';
    if (ID.test(v)) out.setAttribute(k, v);
  };
  const txt = (k: string, max: number) => {
    const v = (el.getAttribute(k) ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
    if (v) out.setAttribute(k, v);
    return v;
  };
  id('data-study');
  id('data-material');
  txt('data-title', 300);
  txt('data-refs', 120);
  const at = el.getAttribute('data-at') ?? '';
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(at)) out.setAttribute('data-at', at);
  out.textContent = txt('data-text', 4000);
  return out;
}

/** 허용 목록 밖의 요소·속성·스타일을 모두 걷어낸 HTML. 결과는 새로 만든 노드로만 이루어진다. */
export function sanitizeRich(html: string): string {
  if (!html) return '';
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  for (const n of [...parsed.body.childNodes].flatMap((c) => cleanNode(c, doc))) root.appendChild(n);
  return root.innerHTML;
}

/** 예전(일반 텍스트) 노트 → 편집기 문서. 줄마다 문단 하나, 글자는 한 글자도 바꾸지 않는다. */
export function plainToDoc(text: string) {
  return {
    type: 'doc',
    content: text.split('\n').map((line) => ({ type: 'paragraph', ...(line ? { content: [{ type: 'text', text: line }] } : {}) })),
  };
}

/** 인쇄용: rich 가 있으면 정제한 HTML, 없으면 null(일반 텍스트로 출력) */
export function richForPrint(rich: string | undefined): string | null {
  if (!rich) return null;
  const clean = sanitizeRich(rich);
  if (!clean.replace(/<[^>]*>/g, '').trim() && !clean.includes('data-bn-image')) return null;
  return clean.includes('<table') ? printTables(clean) : clean;
}

/**
 * 인쇄용 표: 첫 줄이 모두 머리글 칸이면 <thead> 로 옮겨 여러 쪽에 걸칠 때 머리글이 되풀이되게 하고,
 * 열이 많은 표는 글자를 줄여 용지 너비 안에 들게 한다 (화면 편집 문서는 그대로).
 */
function printTables(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const t of doc.querySelectorAll('table')) {
    const rows = [...t.querySelectorAll(':scope > tbody > tr, :scope > tr')];
    const first = rows[0];
    if (first && !t.querySelector(':scope > thead') && first.children.length && [...first.children].every((c) => c.tagName === 'TH')) {
      const head = doc.createElement('thead');
      head.appendChild(first);
      t.insertBefore(head, t.firstChild);
    }
    const cols = Math.max(0, ...[...t.querySelectorAll('tr')].map((r) => [...r.children].reduce((n, c) => n + (Number(c.getAttribute('colspan')) || 1), 0)));
    t.setAttribute('class', cols >= 10 ? 'pt-wide2' : cols >= 6 ? 'pt-wide1' : 'pt');
  }
  return doc.body.innerHTML;
}

interface PmNode {
  type: { name: string };
  isTextblock: boolean;
  isText: boolean;
  text?: string;
  attrs: Record<string, unknown>;
  childCount: number;
  forEach: (f: (child: PmNode, offset: number, index: number) => void) => void;
}
/**
 * 편집기 문서 → 일반 텍스트(StudyNote.body). 글자 블록 하나가 한 줄이다.
 * 문단만 있는 문서(예전 노트 포함)는 줄 그대로 → 예전 노트를 고쳐도 body 의 글자는 원문과 같다.
 * 목록은 ‘• ’, ‘1. ’ 과 단계별 들여쓰기를 붙여 읽을 수 있게 한다.
 */
export function docToPlain(doc: PmNode): string {
  const lines: string[] = [];
  const inline = (n: PmNode) => {
    let t = '';
    n.forEach((c) => (t += c.isText ? c.text ?? '' : c.type.name === 'hardBreak' ? '\n' : ''));
    return t;
  };
  const walk = (n: PmNode, prefix: string, depth: number) => {
    if (n.isTextblock) {
      lines.push(prefix + inline(n));
      return;
    }
    const name = n.type.name;
    if (name === 'table') {
      // 표: 한 줄에 한 행, 칸은 ' | ' 로 (일반 텍스트·검색·설교 자료 발췌에서도 표의 짜임이 읽히게)
      n.forEach((row) => {
        const cells: string[] = [];
        row.forEach((cell) => {
          const parts: string[] = [];
          cell.forEach((c) => parts.push(c.isTextblock ? inline(c) : ''));
          cells.push(parts.filter(Boolean).join(' '));
        });
        lines.push(prefix + cells.join(' | '));
      });
      return;
    }
    if (name === 'bnImage') {
      lines.push(prefix + figurePlain(n.attrs as unknown as FigAttrs));
      return;
    }
    if (name === 'horizontalRule') {
      lines.push(prefix + '———');
      return;
    }
    if (name === 'bulletList' || name === 'orderedList') {
      const start = Number(n.attrs.start ?? 1) || 1;
      n.forEach((li, _o, i) => {
        const mark = name === 'bulletList' ? '• ' : `${start + i}. `;
        const pad = '\u3000'.repeat(depth);
        li.forEach((c, _o2, j) => walk(c, j === 0 ? pad + mark : pad + '\u3000', depth + 1));
      });
      return;
    }
    n.forEach((c) => walk(c, prefix, depth));
  };
  walk(doc, '', 0);
  return lines.join('\n');
}
