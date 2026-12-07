/**
 * 자동 출처 연결 (BN-ASL-001) — 붙여넣은 글의 출처 표기를 클릭할 수 있는 링크로 만든다.
 *
 *  - 일반 URL(http/https, www.) → 그대로 링크
 *  - Markdown 링크 [제목](https://…) → 제목에 링크
 *  - DOI(10.xxxx/…, doi:…, doi.org/…) → https://doi.org/…
 *  - ISBN-10/13 (검사 숫자가 맞을 때만) → 도서 검색 링크 (실제 책 주소를 지어내지 않는다)
 *
 * 원문 글자는 바꾸지 않고 링크로 감싸기만 한다. 이미 링크·코드 안에 있는 글자는 건드리지 않는다.
 * 외부 확인(접속 시험)은 하지 않는다. 결과는 저장할 때 sanitizeRich() 를 다시 거친다 (http·https·mailto 만 남음).
 */

/** 링크로 쓸 수 있는 주소인가 — http/https 만 (javascript:·data: 등은 모두 거절) */
export function safeHref(href: string): boolean {
  return /^https?:\/\/[^\s/?#]+\.[^\s]/i.test(href.trim()) && !/[\u0000-\u001f\s<>"]/.test(href.trim());
}

function isbn10ok(d: string): boolean {
  if (!/^\d{9}[\dX]$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 10; i++) s += (d[i] === 'X' ? 10 : +d[i]) * (10 - i);
  return s % 11 === 0;
}
function isbn13ok(d: string): boolean {
  if (!/^97[89]\d{10}$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 13; i++) s += +d[i] * (i % 2 ? 3 : 1);
  return s % 10 === 0;
}
/** ISBN 글자(하이픈·띄어쓰기 포함) → 숫자만, 검사 숫자가 틀리면 null */
export function normIsbn(raw: string): string | null {
  const d = raw.replace(/[-\s]/g, '').toUpperCase();
  return isbn13ok(d) || isbn10ok(d) ? d : null;
}
export const isbnSearchUrl = (isbn: string) => `https://www.google.com/search?tbm=bks&q=isbn%3A${isbn}`;
export const doiUrl = (doi: string) => `https://doi.org/${doi.split('/').map((p, i) => (i ? encodeURI(p).replace(/#/g, '%23') : p)).join('/')}`;
export const webSearchUrl = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

/** URL 끝에 붙은 문장 부호는 빼고 (괄호는 짝이 맞을 때만 남긴다) */
function trimTail(u: string): string {
  for (;;) {
    const last = u.slice(-1);
    if (/[.,;:!?'"」』》〉）、。]/.test(last)) { u = u.slice(0, -1); continue; }
    if (last === ')' && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0)) { u = u.slice(0, -1); continue; }
    if (last === ']' && (u.match(/\[/g)?.length ?? 0) < (u.match(/]/g)?.length ?? 0)) { u = u.slice(0, -1); continue; }
    return u;
  }
}

/** 주소에 들어갈 수 있는 글자 — 공백·꺾쇠·따옴표·한글·전각 괄호에서 끊는다 */
const UCH = String.raw`[^\s<>"'\`ᄀ-ᇿ　-〿㄰-㆏가-힯（）]`;
const RE = new RegExp(
  [
    String.raw`\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+(?:\([^\s)]*\)[^\s)]*)*)\)`, // 1,2 Markdown 링크
    String.raw`\b((?:https?:\/\/|www\.)${UCH}+)`, // 3 URL
    String.raw`\b(?:doi:\s*)?(10\.\d{4,9}\/${UCH}+)`, // 4 DOI
    String.raw`\bISBN(?:-1[03])?[:：]?\s*((?:97[89][-\s]?)?\d{1,5}[-\s]?\d{1,7}[-\s]?\d{1,7}[-\s]?[\dXx])\b`, // 5 ISBN
  ].join('|'),
  'gi',
);

export type LinkPiece = { text: string; href?: string; kind?: 'url' | 'doi' | 'isbn' };

/** 글자 한 덩이 → 글자/링크 조각 (링크가 하나도 없으면 null) */
export function linkPieces(text: string): LinkPiece[] | null {
  if (!/(https?:|www\.|10\.\d|isbn|\]\()/i.test(text)) return null;
  const out: LinkPiece[] = [];
  let at = 0;
  let found = false;
  RE.lastIndex = 0;
  for (let m = RE.exec(text); m; m = RE.exec(text)) {
    let start = m.index;
    let whole = m[0];
    let piece: LinkPiece | null = null;
    if (m[1] !== undefined) {
      if (safeHref(m[2])) piece = { text: m[1], href: m[2], kind: 'url' };
    } else if (m[3] !== undefined) {
      const u = trimTail(m[3]);
      whole = u;
      const href = /^www\./i.test(u) ? `https://${u}` : u;
      // 주소 앞이 doi.org 라면 DOI 로 표시
      if (safeHref(href)) piece = { text: u, href, kind: /^https?:\/\/(dx\.)?doi\.org\//i.test(href) ? 'doi' : 'url' };
    } else if (m[4] !== undefined) {
      const doi = trimTail(m[4]);
      whole = m[0].slice(0, m[0].indexOf(m[4])) + doi;
      piece = { text: whole, href: doiUrl(doi), kind: 'doi' };
    } else if (m[5] !== undefined) {
      const isbn = normIsbn(m[5]);
      if (isbn) piece = { text: m[0], href: isbnSearchUrl(isbn), kind: 'isbn' };
    }
    if (!piece) { RE.lastIndex = start + 1; continue; }
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push(piece);
    found = true;
    at = start + whole.length;
    RE.lastIndex = at;
  }
  if (!found) return null;
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const SKIP = 'a, code, pre, [data-bn], figure';
/** HTML 본문의 글자에서 출처를 찾아 링크로 감싼다 (링크·코드 안은 그대로) */
export function linkifyBody(body: HTMLElement): void {
  const doc = body.ownerDocument;
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    if (!t.parentElement?.closest(SKIP)) nodes.push(t);
  }
  for (const t of nodes) {
    const pieces = linkPieces(t.data);
    if (!pieces) continue;
    const frag = doc.createDocumentFragment();
    for (const p of pieces) {
      if (!p.href) { frag.appendChild(doc.createTextNode(p.text)); continue; }
      const a = doc.createElement('a');
      a.setAttribute('href', p.href);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer nofollow');
      a.textContent = p.text;
      frag.appendChild(a);
    }
    t.replaceWith(frag);
  }
}
export function linkifyHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  linkifyBody(doc.body);
  return doc.body.innerHTML;
}

/** 일반 글자 붙여넣기 → 출처가 있으면 문단 HTML(링크 포함), 없으면 null (기본 붙여넣기 그대로) */
export function linkifyPlain(text: string): string | null {
  if (!text.split(/\r?\n/).some((l) => linkPieces(l))) return null;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  // 글자를 이스케이프해 문단으로 만든 뒤 DOM 에서 링크를 감싼다
  return linkifyHtml(
    text
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => `<p>${esc(l)}</p>`)
      .join(''),
  );
}

// ───────────────────────── 출처 목록 (본문에서 찾기 — 따로 저장하지 않는다) ─────────────────────────

export type SourceItem = { label: string; href?: string; kind: 'url' | 'doi' | 'isbn' | 'ref' };

/** ‘출처·참고 문헌’ 제목 줄 */
const REF_HEAD = /^\s*(?:#+\s*)?(?:출처|참고\s*문헌|참고\s*자료|인용\s*문헌|각주|주석|references?|sources?|bibliography|works\s+cited|notes)\s*[:：]?\s*$/i;
/** 한 줄 안의 ‘출처: …’ */
const REF_INLINE = /^\s*(?:출처|source)\s*[:：]\s*(.+)$/i;

function kindOf(href: string): SourceItem['kind'] {
  if (/^https?:\/\/(dx\.)?doi\.org\//i.test(href)) return 'doi';
  if (/tbm=bks&q=isbn/i.test(href)) return 'isbn';
  return 'url';
}

/**
 * 노트 본문(HTML)에서 출처를 모은다.
 *  - 본문의 외부 링크 (http/https) — 같은 주소는 한 번
 *  - ‘출처/참고 문헌/References…’ 제목 아래 항목과 ‘출처: …’ 줄 가운데 링크가 없는 것 → 링크 미확인 (주소를 지어내지 않는다)
 */
export function extractSources(html: string | undefined): SourceItem[] {
  if (!html || typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: SourceItem[] = [];
  const seen = new Set<string>();
  const add = (s: SourceItem) => {
    const key = s.href ?? `ref:${s.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };
  doc.body.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (!safeHref(href)) return;
    add({ label: (a.textContent ?? '').trim() || href, href, kind: kindOf(href) });
  });
  // 링크 없는 출처 — 블록(문단·목록 항목)을 차례로 보며 ‘출처’ 제목 아래에 있는지 따진다
  let inRefs = false;
  doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li').forEach((el) => {
    if (el.tagName === 'LI' && el.querySelector('li, p')) return; // 안쪽 블록에서 본다
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (/^H\d$/.test(el.tagName)) { inRefs = REF_HEAD.test(text); return; }
    if (REF_HEAD.test(text)) { inRefs = true; return; }
    const inline = REF_INLINE.exec(text);
    const body = inline ? inline[1].trim() : inRefs ? text : '';
    if (!body || el.querySelector('a[href]')) return;
    add({ label: body.slice(0, 300), kind: 'ref' });
  });
  return out;
}

/**
 * 문서에서 출처 글자(목록에 보인 이름)를 찾아 그 범위를 돌려준다 — 사용자가 직접 넣은 URL 을 거기에 건다.
 * 글자 덩이(문단·목록 항목) 안에서만 찾고, 띄어쓰기 차이는 무시한다. 없으면 null.
 */
export function findTextRange(doc: { descendants: (f: (n: PMLike, pos: number) => boolean | void) => void }, label: string): { from: number; to: number } | null {
  const words = label.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return null;
  const re = new RegExp(words.join('\\s+'));
  let hit: { from: number; to: number } | null = null;
  doc.descendants((node, pos) => {
    if (hit) return false;
    if (!node.isTextblock) return true;
    let s = '';
    const at: number[] = [];
    node.forEach((child, off) => {
      const t = child.isText ? child.text ?? '' : '￼';
      for (let i = 0; i < t.length; i++) at.push(pos + 1 + off + i);
      s += t;
    });
    const m = re.exec(s);
    if (m) hit = { from: at[m.index], to: at[m.index + m[0].length - 1] + 1 };
    return false;
  });
  return hit;
}
type PMLike = { isTextblock: boolean; isText: boolean; text?: string; forEach: (f: (child: PMLike, offset: number) => void) => void };
