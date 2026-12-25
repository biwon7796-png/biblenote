/**
 * Markdown 입출력의 공통 부분 (Open Lifetime Knowledge Binder 2단계).
 *
 *  - 서식 HTML → Markdown: 직접 구현. 편집기 저장 형식(editor/format.ts sanitizeRich 허용 목록)이 작아
 *    라이브러리(turndown + GFM 플러그인)보다 표 · 그림 · 연구 참조 카드 · 한글 강조 경계를 정확히 다룰 수 있다.
 *  - Markdown → 서식 HTML: 기존 editor/paste.ts mdToHtml (marked) 를 그대로 쓴다 (붙여넣기와 같은 결과).
 *  - 머리 정보: YAML front matter (Obsidian 속성 · Jekyll/Hugo · 대부분의 Markdown 도구가 읽는 일반 형식).
 *    독자 규격은 만들지 않고, 다시 가져올 때 원본을 알아보는 `biblenote: <종류>/<id>` 한 줄만 더한다.
 *
 * Markdown 으로 표현할 수 없는 서식(글자색 · 형광펜 · 글꼴 · 크기 · 정렬 · 들여쓰기 · 표 칸 색 · 병합 칸)은 글자만 남기고
 * `lost` 에 이름을 모아 화면에서 알린다. 원본 자료는 읽기만 하고 고치지 않는다.
 */
import { formatAddress, formatKey, parseAddress } from './knowledge';
import { readFigure } from '../editor/figure';

export interface MdImage {
  /** 이 기기 그림 저장소 id */
  id: string;
}
export interface ImageOut {
  /** Markdown 에 쓸 주소 (data: 또는 상대 경로) — null 이면 그림을 찾지 못함 */
  src: string | null;
  /** 따로 내보낼 파일 (images/xxx.png) */
  file?: { name: string; data: Uint8Array };
}
export interface HtmlToMdOptions {
  /** 그림 id → Markdown 주소. 없으면 그림은 대체 글자만 */
  image?: (id: string) => Promise<ImageOut>;
  /** 제목 단계를 몇 단계 내릴지 (묶음 파일에서 노트 제목이 # 일 때 본문 제목은 ## 부터) */
  headingShift?: number;
}
export interface MdResult {
  md: string;
  lost: Set<string>;
  files: { name: string; data: Uint8Array }[];
}

// ── 글자 · 기호 처리 ─────────────────────────────────────────────

/** Markdown 기호로 읽힐 글자를 \ 로 막는다 (한글 · 히브리어 · 헬라어 글자는 그대로) */
/**
 * 글자를 Markdown 문법으로 잘못 읽히지 않게 — 필요한 자리만 막는다 (사람 · AI 가 읽기 쉽게).
 * 항상: \ ` * |  ·  [ ] 는 링크 · 각주로 읽힐 수 있을 때만(‘](’ ‘][’ ‘]:’ 또는 글 끝의 ‘]’),
 * < 는 태그 · 자동 링크 시작(글자 · / · ! · ?) 앞에서만, _ 는 낱말 경계에서만, ~ 는 두 개 이상일 때만.
 */
export function escapeMd(t: string): string {
  const tildes = (t.match(/~/g) ?? []).length > 1;
  let out = '';
  const closes = new Set<number>();
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '[') {
      const j = t.indexOf(']', i + 1);
      if (j !== -1 && (j === t.length - 1 || '([:'.includes(t[j + 1]))) {
        closes.add(j);
        out += '\\[';
        continue;
      }
    }
    if (c === ']' && (closes.has(i) || i === t.length - 1 || '([:'.includes(t[i + 1] ?? ''))) {
      out += '\\]';
      continue;
    }
    if (c === '\\' || c === '`' || c === '*' || c === '|') out += `\\${c}`;
    else if (c === '<' && /[A-Za-z/!?]/.test(t[i + 1] ?? '')) out += '\\<';
    else if (c === '_' && !(/[\p{L}\p{N}]/u.test(t[i - 1] ?? '') && /[\p{L}\p{N}]/u.test(t[i + 1] ?? ''))) out += '\\_';
    else if (c === '~' && tildes) out += '\\~';
    else if (c === '&' && /^&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i.test(t.slice(i))) out += '\\&';
    else out += c;
  }
  return out;
}
/** 줄 첫머리에서 제목 · 목록 · 인용 · 구분선으로 읽히는 모양을 막는다 */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(\s*)>/, '$1\\>')
    .replace(/^(\s*)(#{1,6})(\s)/, '$1\\$2$3')
    .replace(/^(\s*)([-+])(\s)/, '$1\\$2$3')
    .replace(/^(\s*)(\d{1,9})([.)])(\s)/, '$1$2\\$3$4')
    .replace(/^(\s*)(=+|-{3,})\s*$/, '$1\\$2');
}
const fenceFor = (code: string, min = 3) => {
  let n = min;
  for (const m of code.matchAll(/`+/g)) n = Math.max(n, m[0].length + 1);
  return '`'.repeat(n);
};

// CommonMark 강조 경계 규칙: **…** 의 바깥쪽 글자가 문자(한글 포함)이고 안쪽 끝이 문장부호이면 강조로 읽히지 않는다.
// 그런 자리는 일반 Markdown 도구도 읽는 HTML 태그(<strong> 등)로 쓴다.
const PUNCT = /[\p{P}\p{S}]/u;
const WORD = /[\p{L}\p{N}]/u;
function needsHtml(inner: string, before: string, after: string): boolean {
  const first = inner[0] ?? '';
  const last = inner[inner.length - 1] ?? '';
  return (PUNCT.test(first) && WORD.test(before)) || (PUNCT.test(last) && WORD.test(after));
}

// ── 서식 HTML → Markdown ─────────────────────────────────────────

type Ctx = { lost: Set<string>; files: MdResult['files']; opts: HtmlToMdOptions; images: Map<string, ImageOut> };

/** 한 줄 안의 글자 · 서식 (블록 안) */
function inline(node: Node, ctx: Ctx, inTable = false): string {
  const parts: { t: string; raw: boolean }[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      parts.push({ t: n.nodeValue ?? '', raw: false });
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const el = n as HTMLElement;
    const tag = el.tagName;
    if (tag === 'BR') {
      parts.push({ t: inTable ? '<br>' : '\\\n', raw: true });
      return;
    }
    if (tag === 'CODE') {
      const code = el.textContent ?? '';
      const f = fenceFor(code, 1);
      const pad = /^`|`$|^\s.*\s$/.test(code) || code.startsWith('`') ? ' ' : '';
      parts.push({ t: `${f}${pad}${code}${pad}${f}`, raw: true });
      return;
    }
    const inner = () => {
      const save = parts.length;
      el.childNodes.forEach(walk);
      const seg = parts.splice(save).map((p) => (p.raw ? p.t : escapeMd(p.t))).join('');
      return seg;
    };
    if (tag === 'STRONG' || tag === 'B' || tag === 'EM' || tag === 'I' || tag === 'S' || tag === 'DEL') {
      const s = inner();
      if (!s.trim()) {
        parts.push({ t: s, raw: true });
        return;
      }
      // 공백은 표시 밖으로 (‘** 글자**’ 는 강조로 읽히지 않는다)
      const lead = /^\s*/.exec(s)![0];
      const trail = /\s*$/.exec(s)![0];
      const core = s.slice(lead.length, s.length - trail.length);
      const mark = tag === 'STRONG' || tag === 'B' ? '**' : tag === 'EM' || tag === 'I' ? '*' : '~~';
      const html = tag === 'STRONG' || tag === 'B' ? 'strong' : tag === 'EM' || tag === 'I' ? 'em' : 'del';
      const prev = parts.map((p) => p.t).join('').slice(-1) || lead.slice(-1);
      const next = textAfter(el);
      const useHtml = needsHtml(core, lead ? ' ' : prev, trail ? ' ' : next);
      parts.push({ t: `${lead}${useHtml ? `<${html}>${core}</${html}>` : `${mark}${core}${mark}`}${trail}`, raw: true });
      return;
    }
    if (tag === 'U') {
      ctx.lost.add('밑줄 (HTML <u> 로 남김)');
      if (el.getAttribute('data-color')) ctx.lost.add('밑줄 색');
      parts.push({ t: `<u>${inner()}</u>`, raw: true });
      return;
    }
    if (tag === 'SUP' || tag === 'SUB') {
      const t = tag.toLowerCase();
      parts.push({ t: `<${t}>${inner()}</${t}>`, raw: true });
      return;
    }
    if (tag === 'MARK') {
      ctx.lost.add('형광펜');
      parts.push({ t: inner(), raw: true });
      return;
    }
    if (tag === 'SPAN') {
      if (el.getAttribute('data-font')) ctx.lost.add('글꼴 (원어 글꼴 포함 — 글자는 그대로)');
      if (el.style.fontSize) ctx.lost.add('글자 크기');
      if (el.style.color) ctx.lost.add('글자색');
      parts.push({ t: inner(), raw: true });
      return;
    }
    if (tag === 'A') {
      const href = el.getAttribute('href') ?? '';
      const label = inner();
      // 위키 링크: 영구 주소(bn:종류/id)를 그대로 내보낸다 — 가져오면 다시 같은 대상을 가리키는 링크가 된다
      const addr = parseAddress(el.getAttribute('data-bn'));
      if (addr) {
        parts.push({ t: `[${label || escapeMd(formatKey(addr))}](${formatAddress(addr)})`, raw: true });
        return;
      }
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        const url = href.replace(/[()\s<>]/g, (c) => encodeURIComponent(c));
        parts.push({ t: `[${label || escapeMd(href)}](${url})`, raw: true });
      } else parts.push({ t: label, raw: true });
      return;
    }
    el.childNodes.forEach(walk);
  };
  node.childNodes.forEach(walk);
  return parts.map((p) => (p.raw ? p.t : escapeMd(p.t))).join('');
}
/** 요소 바로 뒤 글자 한 자 (강조 경계 판정용) */
function textAfter(el: Element): string {
  let n: Node | null = el;
  while (n) {
    if (n.nextSibling) {
      const t = n.nextSibling.textContent ?? '';
      if (t) return t[0];
      n = n.nextSibling;
      continue;
    }
    n = n.parentNode;
    if (!n || (n as Element).tagName === 'P' || /^(LI|TD|TH|H[1-6])$/.test((n as Element).tagName ?? '')) return '';
  }
  return '';
}

const prefixLines = (s: string, first: string, rest: string) =>
  s
    .split('\n')
    .map((l, i) => (i === 0 ? first : l ? rest : rest.trimEnd()) + l)
    .join('\n');

async function blocks(parent: Element, ctx: Ctx): Promise<string[]> {
  const out: string[] = [];
  let loose: Node[] = [];
  const flushLoose = () => {
    if (!loose.length) return;
    const span = parent.ownerDocument.createElement('p');
    loose.forEach((n) => span.appendChild(n.cloneNode(true)));
    const t = inline(span, ctx).trim();
    if (t) out.push(t.split('\n').map(escapeLineStart).join('\n'));
    loose = [];
  };
  for (const n of [...parent.childNodes]) {
    if (n.nodeType !== Node.ELEMENT_NODE || !/^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE|FIGURE|ASIDE|DIV)$/.test((n as Element).tagName)) {
      loose.push(n);
      continue;
    }
    flushLoose();
    const md = await block(n as HTMLElement, ctx);
    if (md !== null) out.push(md);
  }
  flushLoose();
  return out;
}

async function block(el: HTMLElement, ctx: Ctx): Promise<string | null> {
  const tag = el.tagName;
  if (el.style?.textAlign && el.style.textAlign !== 'left' && !/^(UL|OL|LI)$/.test(tag)) ctx.lost.add('문단 정렬');
  if (el.getAttribute('data-indent')) ctx.lost.add('들여쓰기');
  if (el.getAttribute('data-lh') || el.getAttribute('data-space')) ctx.lost.add('줄 · 문단 간격');
  if (tag === 'P' || tag === 'DIV') {
    if (tag === 'DIV' && [...el.children].some((c) => /^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|TABLE|FIGURE)$/.test(c.tagName))) return (await blocks(el, ctx)).join('\n\n') || null;
    const t = inline(el, ctx);
    if (!t.trim()) return null;
    return t.split('\n').map(escapeLineStart).join('\n');
  }
  const h = /^H([1-6])$/.exec(tag);
  if (h) {
    const level = Math.min(6, Number(h[1]) + (ctx.opts.headingShift ?? 0));
    const t = inline(el, ctx).replace(/\\\n/g, ' ').trim();
    return t ? `${'#'.repeat(level)} ${t}` : null;
  }
  if (tag === 'UL' || tag === 'OL') return list(el, ctx);
  if (tag === 'BLOCKQUOTE') {
    const inner = (await blocks(el, ctx)).join('\n\n');
    return inner ? prefixLines(inner, '> ', '> ') : null;
  }
  if (tag === 'PRE') {
    const code = (el.textContent ?? '').replace(/\n$/, '');
    const f = fenceFor(code);
    return `${f}\n${code}\n${f}`;
  }
  if (tag === 'HR') return '---';
  if (tag === 'TABLE') return table(el, ctx);
  if (tag === 'FIGURE') return figure(el, ctx);
  if (tag === 'ASIDE' && el.hasAttribute('data-ref-card')) {
    const title = el.getAttribute('data-title') ?? '';
    const refs = el.getAttribute('data-refs') ?? '';
    const head = `**연구 참조** — ${escapeMd(title)}${refs ? ` (${escapeMd(refs)})` : ''}`;
    const body = escapeMd(el.textContent ?? '').trim();
    return prefixLines(body ? `${head}\n\n${body}` : head, '> ', '> ');
  }
  return null;
}

async function list(el: HTMLElement, ctx: Ctx): Promise<string> {
  const ordered = el.tagName === 'OL';
  let n = Number(el.getAttribute('start')) || 1;
  const items: string[] = [];
  for (const li of [...el.children].filter((c) => c.tagName === 'LI')) {
    const marker = ordered ? `${n++}. ` : '- ';
    const pad = ' '.repeat(marker.length);
    const body = (await blocks(li, ctx)).join('\n\n') || '';
    // 목록 항목 안 문단이 하나뿐이면 촘촘한 목록, 여럿이면 빈 줄로 나눈 목록
    items.push(prefixLines(body, marker, pad));
  }
  const loose = [...el.children].some((li) => li.querySelectorAll(':scope > p').length > 1);
  return items.join(loose ? '\n\n' : '\n');
}

async function table(el: HTMLElement, ctx: Ctx): Promise<string> {
  const rows = [...el.querySelectorAll('tr')].filter((r) => r.closest('table') === el);
  if (!rows.length) return '';
  const grid: string[][] = [];
  const spans: Map<string, string> = new Map();
  rows.forEach((tr, ri) => {
    const row: string[] = [];
    let ci = 0;
    for (const cell of [...tr.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH')) {
      while (spans.has(`${ri}:${ci}`)) row[ci] = spans.get(`${ri}:${ci++}`)!;
      if (cell.getAttribute('data-bg') || (cell as HTMLElement).style?.backgroundColor) ctx.lost.add('표 칸 색');
      const text = [...cell.childNodes]
        .map((c) => (c.nodeType === Node.ELEMENT_NODE && /^(P|H[1-6]|LI)$/.test((c as Element).tagName) ? inline(c, ctx, true) : c.nodeType === Node.ELEMENT_NODE && /^(UL|OL)$/.test((c as Element).tagName) ? [...(c as Element).children].map((li) => `• ${inline(li, ctx, true)}`).join('<br>') : inline(wrapOne(c), ctx, true)))
        .filter((t) => t.trim())
        .join('<br>')
        .replace(/\n/g, ' ')
        .trim();
      const cs = Number(cell.getAttribute('colspan')) || 1;
      const rs = Number(cell.getAttribute('rowspan')) || 1;
      if (cs > 1 || rs > 1) ctx.lost.add('표의 병합된 칸 (나뉜 칸으로 · 빈 칸은 비워 둠)');
      row[ci] = text;
      for (let k = 1; k < cs; k++) row[ci + k] = '';
      for (let r = 1; r < rs; r++) for (let k = 0; k < cs; k++) spans.set(`${ri + r}:${ci + k}`, '');
      ci += cs;
    }
    while (spans.has(`${ri}:${ci}`)) row[ci] = spans.get(`${ri}:${ci++}`)!;
    grid.push(row);
  });
  const cols = Math.max(...grid.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [line(grid[0]), `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`, ...grid.slice(1).map(line)].join('\n');
}
function wrapOne(n: Node): Element {
  const d = (n.ownerDocument ?? document).createElement('span');
  d.appendChild(n.cloneNode(true));
  return d;
}

async function figure(el: HTMLElement, ctx: Ctx): Promise<string | null> {
  const a = readFigure(el);
  if (!a) return null;
  const alt = (a.alt || a.title || a.caption || (a.kind === 'diagram' ? '다이어그램' : '그림')).replace(/[[\]\n]/g, ' ');
  const cap = [a.title ? `**${escapeMd(a.title)}**` : '', a.caption ? escapeMd(a.caption) : '', a.source ? `출처: ${escapeMd(a.source)}` : ''].filter(Boolean).join(' — ');
  const out: string[] = [];
  if (a.mermaid) {
    // 다이어그램: 원본 Mermaid 코드 — Obsidian · GitHub · Notion 이 그림으로 그리고, 다시 가져오면 이 앱에서도 그림이 된다
    const f = fenceFor(a.mermaid);
    out.push(`${f}mermaid\n${a.mermaid}\n${f}`);
  } else if (a.id) {
    let r = ctx.images.get(a.id);
    if (!r) {
      r = ctx.opts.image ? await ctx.opts.image(a.id) : { src: null };
      ctx.images.set(a.id, r);
      if (r.file) ctx.files.push(r.file);
    }
    if (r.src) out.push(`![${escapeMd(alt)}](${r.src})`);
    else {
      ctx.lost.add('이 기기에 없는 그림 (설명 글만 남김)');
      out.push(`*[그림: ${escapeMd(alt)}]*`);
    }
  } else if (a.ext) out.push(`![${escapeMd(alt)}](${a.ext})`);
  if (a.width || a.align !== 'center') ctx.lost.add('그림 크기 · 정렬');
  if (cap) out.push(`*${cap}*`);
  return out.join('\n\n');
}

/** 정제된 서식 HTML → Markdown 본문 */
export async function htmlToMarkdown(html: string, opts: HtmlToMdOptions = {}): Promise<MdResult> {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const ctx: Ctx = { lost: new Set(), files: [], opts, images: new Map() };
  const md = (await blocks(doc.body, ctx)).filter((b) => b.trim()).join('\n\n');
  return { md: md.replace(/\n{3,}/g, '\n\n').trim(), lost: ctx.lost, files: ctx.files };
}

/** 일반 텍스트 본문(서식 없는 예전 노트 · 서재 조각) → Markdown 문단 (기호는 막고 줄바꿈은 그대로) */
export function plainToMarkdown(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((para) =>
      para
        .split('\n')
        .map((l) => escapeLineStart(escapeMd(l)))
        .join('\\\n'),
    )
    .filter((p) => p.trim())
    .join('\n\n');
}

// ── YAML front matter ───────────────────────────────────────────

export type FmValue = string | number | boolean | string[] | undefined | null;

const PLAIN_OK = /^[^\s'"#:[\]{},&*!|>%@`?-][^:#\n]*$/;
const RESERVED = /^(true|false|yes|no|on|off|null|~|[-+]?\d[\d.]*(e[-+]?\d+)?)$/i;
/** YAML 글자 값 — 필요할 때만 큰따옴표 (JSON 문자열은 YAML 큰따옴표 문자열과 같다) */
export function yamlString(v: string): string {
  const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\r?\n/g, ' ');
  return PLAIN_OK.test(s) && !RESERVED.test(s) && s === s.trim() ? s : JSON.stringify(s);
}
/** 머리 정보 → `---` 블록 (빈 값은 쓰지 않는다) */
export function frontMatter(meta: Record<string, FmValue>): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(meta)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (Array.isArray(v)) lines.push(`${k}:`, ...v.map((x) => `  - ${yamlString(x)}`));
    else if (typeof v === 'number' || typeof v === 'boolean') lines.push(`${k}: ${v}`);
    else if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(v)) lines.push(`${k}: ${v}`);
    else lines.push(`${k}: ${yamlString(v)}`);
  }
  return lines.length ? `---\n${lines.join('\n')}\n---\n\n` : '';
}

function yamlScalar(raw: string): string {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v.replace(/\\'/g, "'"));
    } catch {
      return v.replace(/^"|"$/g, '');
    }
  }
  if (v.startsWith("'")) return v.replace(/^'|'$/g, '').replace(/''/g, "'");
  return v.replace(/\s+#.*$/, '');
}
function splitFlow(v: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q: string | null = null;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (q) {
      cur += c;
      if (c === '\\' && q === '"') cur += v[++i] ?? '';
      else if (c === q) q = null;
    } else if (c === '"' || c === "'") (q = c), (cur += c);
    else if (c === ',') out.push(cur), (cur = '');
    else cur += c;
  }
  out.push(cur);
  return out.map(yamlScalar).filter((x) => x !== '');
}

/**
 * 문서 앞 `---` 머리 정보 읽기. 지원: `키: 값` · 따옴표 값 · `[a, b]` · `- 항목` 목록 · 접은 줄(`>`/`|`) 은 한 줄로.
 * 그 밖의 YAML(중첩 맵 등)은 무시한다 — 실패해도 본문은 그대로 가져온다.
 */
export function readFrontMatter(text: string): { meta: Record<string, string | string[]>; body: string } {
  const src = text.replace(/^﻿/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta: Record<string, string | string[]> = {};
  let last = '';
  let block: string[] | null = null;
  for (const line of m[1].split(/\r?\n/)) {
    const li = /^\s*-\s+(.*)$/.exec(line);
    if (li && last) {
      const cur = meta[last];
      meta[last] = [...(Array.isArray(cur) ? cur : cur ? [cur] : []), yamlScalar(li[1])];
      continue;
    }
    if (block && /^\s+\S/.test(line)) {
      block.push(line.trim());
      meta[last] = block.join(' ');
      continue;
    }
    block = null;
    const kv = /^([\w가-힣][\w가-힣 .-]*?)\s*:(?:\s+(.*))?$/.exec(line);
    if (!kv) continue;
    last = kv[1].trim().toLowerCase();
    const v = (kv[2] ?? '').trim();
    if (v === '|' || v === '>' || v === '|-' || v === '>-') {
      block = [];
      meta[last] = '';
    } else meta[last] = /^\[.*\]$/.test(v) ? splitFlow(v.slice(1, -1)) : yamlScalar(v);
  }
  return { meta, body: src.slice(m[0].length) };
}
export const fmList = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : []).map((x) => x.replace(/^#/, '').trim()).filter(Boolean);
export const fmOne = (v: string | string[] | undefined) => ((Array.isArray(v) ? v.join(', ') : v) ?? '').trim() || undefined;

// ── 가져오기: 문서 하나 읽기 ─────────────────────────────────────

export interface MdDoc {
  title: string;
  /** 머리 정보 · 제목 줄을 뺀 Markdown 본문 */
  body: string;
  meta: Record<string, string | string[]>;
  /** 다시 가져온 BibleNote 자료면 그 종류 · id */
  origin?: { kind: string; id: string };
}

/** Notion 내보내기: 제목 아래 `Tags: …` 같은 속성 줄 (알려진 이름만) */
const NOTION_PROP = /^(tags?|태그|created(?: time)?|만든 날짜|date|날짜|source|출처|author|저자|url|links?|링크|type|유형|scripture|성경|본문)\s*:\s*(.+)$/i;

/**
 * Markdown 글 → 제목 · 본문 · 머리 정보.
 * 제목 순서: front matter title → 첫 줄의 # 제목 → 파일 이름 → 첫 줄 글자.
 * 첫 # 제목이 front matter 제목과 같으면 본문에서 뺀다 (같은 제목을 두 번 두지 않음).
 */
export function parseMarkdownDoc(text: string, fileName = ''): MdDoc {
  const { meta, body: raw } = readFrontMatter(text.replace(/\r\n?/g, '\n'));
  let body = raw;
  let title = fmOne(meta.title) ?? '';
  const h1 = /^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(body);
  if (h1) {
    const t = h1[1].replace(/\\([\\`*_[\]<>~|#])/g, '$1').trim();
    if (!title || t === title) {
      title ||= t;
      body = body.slice(h1[0].length);
      // Notion 속성 줄 (제목 바로 아래, 빈 줄 전까지)
      const lines = body.replace(/^\n+/, '').split('\n');
      let k = 0;
      while (k < lines.length && NOTION_PROP.test(lines[k])) {
        const [, key, v] = NOTION_PROP.exec(lines[k])!;
        const kk = key.toLowerCase();
        const name = /tag|태그/.test(kk) ? 'tags' : /created|만든|date|날짜/.test(kk) ? 'date' : /source|출처/.test(kk) ? 'source' : /author|저자/.test(kk) ? 'author' : /url|link|링크/.test(kk) ? 'links' : /type|유형/.test(kk) ? 'type' : 'scripture';
        if (!meta[name]) meta[name] = name === 'tags' || name === 'links' || name === 'scripture' ? v.split(/\s*[,;]\s*/) : v.trim();
        k++;
      }
      if (k) body = lines.slice(k).join('\n');
    }
  }
  if (!title && fileName) title = fileName.replace(/^.*\//, '').replace(/\.(md|markdown|txt)$/i, '').replace(/\s+[0-9a-f]{32}$/i, '').trim(); // Notion 파일 이름 끝 id
  if (!title) title = (body.split('\n').find((l) => l.trim()) ?? '').replace(/^[#>*\-+\d.\s]+/, '').replace(/[*_`[\]]/g, '').trim().slice(0, 80);
  const bn = fmOne(meta.biblenote);
  const om = bn ? /^(idea|study|library|outline|xref|sermon)\/([A-Za-z0-9_-]{1,64})$/.exec(bn) : null;
  return { title: title.slice(0, 300), body: body.replace(/^\n+/, '').replace(/\s+$/, '') + '\n', meta, origin: om ? { kind: om[1], id: om[2] } : undefined };
}

/** 파일 이름에 쓸 수 있게 (Windows · macOS · ZIP) — 한글 그대로 */
/**
 * 파일 이름의 한 부분 — 공통 파일명 규격 1.0 (JUDE-STUDIO-COMMON-EXPORT-FILENAME-01) 3절.
 * DeepReading FileName.clean 과 같은 결과: NFC, 보이지 않는 문자 제거, 금지 문자는 '_' 하나, 앞뒤 '_' · 빈칸 · 마침표 제거,
 * UTF-8 180바이트(한글 60자) 이내, 예약 이름 앞에 '_'. 남은 글자가 없으면 fallback.
 */
export function safeFileName(s: string, fallback = '제목 없음'): string {
  const t = String(s ?? '')
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\t\n\r]+/g, ' ')
    .replace(/\s*[\\/:*?"<>|\x00-\x1f\x7f]+\s*/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[_ .]+/, '');
  let out = '';
  let n = 0;
  for (const c of t) {
    const cp = c.codePointAt(0)!;
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (n > 180) break;
    out += c;
  }
  out = out.replace(/[_ .]+$/, '').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '_$1');
  return out || fallback;
}

/** 규격 1절: 문서제목_자료유형[_세부조건] (확장자 없이) */
export function exportBase(title: string, type: string, cond?: string): string {
  return [safeFileName(title), safeFileName(type, '자료').replace(/ /g, ''), cond ? safeFileName(cond, '').replace(/ /g, '') : ''].filter(Boolean).join('_');
}
/** 문서제목_자료유형[_세부조건].확장자 */
export const exportFileName = (title: string, type: string, ext: string, cond?: string) => `${exportBase(title, type, cond)}.${ext}`;
/** 백업: BibleNote_자료유형_YYYYMMDD_HHMMSS.확장자 (사용자 기기 시각) */
export function backupFileName(type: string, ext: string, d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${exportBase('BibleNote', type)}_${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${ext}`;
}

/** 내려받기 — 이름은 공통 파일명 규격 1.0 (한글 그대로). 저장 창에서 사용자가 바꿀 수 있다 */
export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => (a.remove(), URL.revokeObjectURL(a.href)), 1500);
}
export const stamp = (d = new Date()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
