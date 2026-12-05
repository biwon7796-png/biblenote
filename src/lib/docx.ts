/**
 * Binder 3단계 — 편집 가능한 Word(.docx) 문서 만들기. 직접 구현 (의존성 0).
 *
 * HTML 파일의 확장자만 바꾸는 방식이 아니라 실제 WordprocessingML(OOXML) 꾸러미를 만든다:
 *   [Content_Types].xml · _rels/.rels · word/document.xml · styles.xml · numbering.xml · settings.xml · footer1.xml
 *   · word/_rels/document.xml.rels · word/media/* · docProps/core.xml · app.xml
 * 꾸러미는 기존 lib/zip.ts(무압축 ZIP)로 묶는다 — Word · LibreOffice · Google 문서 · Pages 가 모두 연다.
 *
 * 입력은 docModel 의 RenderDoc(정제된 HTML — editor/format.ts 허용 목록)이라 다룰 요소가 작고 고정되어 있다:
 *   제목(h1–h6 → 제목 1–6 스타일, 탐색 창 · 목차에 쓰임) · 문단(정렬 · 들여쓰기 · 줄/문단 간격 · 방향)
 *   · 굵게/기울임/밑줄(색)/취소선/위·아래 첨자/형광펜(색)/글자색/글꼴/크기 · 링크(외부 하이퍼링크)
 *   · 번호 · 글머리 목록(중첩) · 인용 · 코드 블록 · 구분선 · 표(머리글 반복 · 병합 칸 · 칸 색) · 그림(캡션 · 출처)
 *   · 연구 참조 카드.
 * 히브리어는 오른쪽→왼쪽 글자 묶음(w:rtl)과 문단 방향(w:bidi)으로, 발음 기호(니쿠드 · 칸틸레이션)는 글자 그대로 둔다.
 * 네트워크를 쓰지 않는다 (그림은 이 기기 그림 저장소에서).
 */
import { makeZip } from './zip';
import type { InfoRow, RenderDoc } from './docModel';

export interface DocxImage {
  data: Uint8Array;
  /** image/png · image/jpeg · image/gif */
  type: string;
  /** 표시 크기 (CSS px) */
  w: number;
  h: number;
}
export interface DocxOptions {
  /** 묶음 제목 (자료가 여럿일 때 맨 앞 ‘제목’ 스타일) */
  title: string;
  /** 용지 (mm) */
  page: { w: number; h: number };
  margin: { t: number; r: number; b: number; l: number };
  /** 본문 글자 크기 (pt) */
  size: number;
  /** 줄 간격 (%) */
  lh: number;
  pageBreak: boolean;
  pageNum: boolean;
  image: (id: string) => Promise<DocxImage | null>;
  /** 작성 시각 (시험에서 고정) */
  now?: Date;
}
export interface DocxResult {
  blob: Blob;
  /** Word 에서 달라지는 점 (화면 · 인쇄와 비교) */
  lost: string[];
  images: number;
}

const TW = 56.6929; // mm → twip
const EMU_PX = 9525;
const RTL = /[֐-׿יִ-ﭏ]/;
const RTL_RUN = /[֐-׿יִ-ﭏ](?:[֐-׿יִ-ﭏ\s.,;:'"()־׀׃’“”-]*[֐-׿יִ-ﭏ])?/g;
const STRONG_LTR = /[A-Za-zÀ-ɏͰ-Ͽἀ-῿Ѐ-ӿᄀ-ᇿ㄰-㆏가-힯]/;

/** XML 글자 — 허용되지 않는 제어 글자는 버린다 */
export function xmlText(t: string): string {
  return t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
const hex = (v: string | null | undefined) => {
  if (!v) return null;
  const s = v.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.slice(1).toUpperCase();
  const m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s);
  return m ? m.slice(1, 4).map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('').toUpperCase() : null;
};
/** 앱 글꼴 키 → Word 글꼴 이름 (없는 기기에서는 Word 가 비슷한 글꼴로 바꿔 보여 준다 — 글자는 그대로) */
const FONT_NAME: Record<string, string> = {
  pretendard: 'Pretendard',
  'noto-sans': 'Noto Sans KR',
  'noto-serif': 'Noto Serif KR',
  'nanum-myeongjo': 'Nanum Myeongjo',
  'nanum-pen': 'Nanum Pen Script',
  hebrew: 'Noto Serif Hebrew',
  greek: 'Gentium Book Plus',
};

/** 글자 서식 (상속) */
interface RunProps {
  b?: boolean;
  i?: boolean;
  u?: string | true;
  s?: boolean;
  va?: 'superscript' | 'subscript';
  color?: string;
  shd?: string;
  font?: string;
  sz?: number;
  code?: boolean;
  style?: string;
}
function rPr(p: RunProps, rtl: boolean): string {
  const x: string[] = [];
  if (p.style) x.push(`<w:rStyle w:val="${p.style}"/>`);
  const font = p.code ? 'Consolas' : p.font;
  if (font) x.push(`<w:rFonts w:ascii="${xmlText(font)}" w:hAnsi="${xmlText(font)}" w:cs="${xmlText(font)}"${p.code ? '' : ` w:eastAsia="${xmlText(font)}"`}/>`);
  if (p.b) x.push('<w:b/><w:bCs/>');
  if (p.i) x.push('<w:i/><w:iCs/>');
  if (p.s) x.push('<w:strike/>');
  if (p.color) x.push(`<w:color w:val="${p.color}"/>`);
  if (p.sz) x.push(`<w:sz w:val="${p.sz}"/><w:szCs w:val="${p.sz}"/>`);
  if (p.u) x.push(`<w:u w:val="single"${typeof p.u === 'string' ? ` w:color="${p.u}"` : ''}/>`);
  if (p.shd) x.push(`<w:shd w:val="clear" w:color="auto" w:fill="${p.shd}"/>`);
  if (p.va) x.push(`<w:vertAlign w:val="${p.va}"/>`);
  if (rtl) x.push('<w:rtl/>');
  return x.length ? `<w:rPr>${x.join('')}</w:rPr>` : '';
}
/** 글자 → 글자 묶음. 히브리어 구간은 오른쪽→왼쪽 묶음으로 (낱말 사이 공백 포함 — 낱말 순서가 뒤집히지 않게) */
function runs(text: string, p: RunProps): string {
  if (!text) return '';
  const out: string[] = [];
  const one = (t: string, rtl: boolean) => {
    if (!t) return;
    out.push(`<w:r>${rPr(p, rtl)}<w:t xml:space="preserve">${xmlText(t)}</w:t></w:r>`);
  };
  let last = 0;
  if (RTL.test(text)) {
    for (const m of text.matchAll(RTL_RUN)) {
      one(text.slice(last, m.index), false);
      one(m[0], true);
      last = m.index! + m[0].length;
    }
  }
  one(text.slice(last), false);
  return out.join('');
}
/** 문단 방향: 첫 ‘강한’ 글자가 히브리어면 오른쪽→왼쪽 문단 */
function isRtlPara(text: string): boolean {
  for (const ch of text) {
    if (RTL.test(ch)) return true;
    if (STRONG_LTR.test(ch)) return false;
  }
  return false;
}

interface Ctx {
  rels: string[];
  relId: number;
  media: { name: string; data: Uint8Array }[];
  imgs: Map<string, { rid: string; img: DocxImage } | null>;
  nums: string[];
  numId: number;
  lost: Set<string>;
  textW: number; // twip
  image: DocxOptions['image'];
  drawId: number;
}
const rel = (c: Ctx, type: string, target: string, external = false) => {
  const id = `rId${++c.relId}`;
  c.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${xmlText(target)}"${external ? ' TargetMode="External"' : ''}/>`);
  return id;
};

/** 문단 속성 */
interface ParaProps {
  style?: string;
  jc?: string;
  ind?: number; // twip
  hanging?: number;
  line?: number; // 240 = 1줄
  after?: number;
  before?: number;
  num?: { id: number; lvl: number };
  bidi?: boolean;
  keepNext?: boolean;
  pageBreakBefore?: boolean;
  border?: 'bottom' | 'left';
  shd?: string;
}
function pPr(p: ParaProps): string {
  const x: string[] = [];
  if (p.style) x.push(`<w:pStyle w:val="${p.style}"/>`);
  if (p.keepNext) x.push('<w:keepNext/>');
  if (p.pageBreakBefore) x.push('<w:pageBreakBefore/>');
  if (p.num) x.push(`<w:numPr><w:ilvl w:val="${p.num.lvl}"/><w:numId w:val="${p.num.id}"/></w:numPr>`);
  if (p.border === 'bottom') x.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="A39A8C"/></w:pBdr>');
  if (p.border === 'left') x.push('<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="8DB0DC"/></w:pBdr>');
  if (p.shd) x.push(`<w:shd w:val="clear" w:color="auto" w:fill="${p.shd}"/>`);
  if (p.bidi) x.push('<w:bidi/>');
  if (p.line != null || p.after != null || p.before != null)
    x.push(`<w:spacing${p.before != null ? ` w:before="${p.before}"` : ''}${p.after != null ? ` w:after="${p.after}"` : ''}${p.line != null ? ` w:line="${p.line}" w:lineRule="auto"` : ''}/>`);
  if (p.ind || p.hanging) x.push(`<w:ind w:left="${p.ind ?? 0}"${p.hanging ? ` w:hanging="${p.hanging}"` : ''}/>`);
  if (p.jc && !p.bidi) x.push(`<w:jc w:val="${p.jc}"/>`);
  return x.length ? `<w:pPr>${x.join('')}</w:pPr>` : '';
}
const para = (p: ParaProps, inner: string) => `<w:p>${pPr(p)}${inner}</w:p>`;

const JC: Record<string, string> = { center: 'center', right: 'right', justify: 'both', left: 'left' };
function blockProps(el: Element, base: ParaProps = {}): ParaProps {
  const p: ParaProps = { ...base };
  const st = (el as HTMLElement).style;
  const a = st?.textAlign;
  if (a && JC[a]) p.jc = JC[a];
  const ind = Number(el.getAttribute('data-indent'));
  if (ind >= 1 && ind <= 8) p.ind = (p.ind ?? 0) + ind * 360;
  const lh = Number(el.getAttribute('data-lh'));
  if (lh >= 1 && lh <= 3) p.line = Math.round(lh * 240);
  const sp = el.getAttribute('data-space');
  if (sp != null && sp !== '' && isFinite(Number(sp))) p.after = Math.round(Number(sp) * 240);
  const dir = el.getAttribute('dir');
  if (dir === 'rtl' || ((dir === 'auto' || !dir) && isRtlPara(el.textContent ?? ''))) p.bidi = true;
  return p;
}

// ── 글자 줄(inline) ─────────────────────────────────────────────
async function inline(nodes: NodeListOf<ChildNode> | ChildNode[], p: RunProps, c: Ctx): Promise<string> {
  let out = '';
  for (const n of nodes) {
    if (n.nodeType === Node.TEXT_NODE) {
      out += runs((n.nodeValue ?? '').replace(/[\r\n\t]+/g, ' '), p);
      continue;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) continue;
    const el = n as HTMLElement;
    const tag = el.tagName;
    const kids = el.childNodes;
    if (tag === 'BR') out += '<w:r><w:br/></w:r>';
    else if (tag === 'STRONG' || tag === 'B') out += await inline(kids, { ...p, b: true }, c);
    else if (tag === 'EM' || tag === 'I') out += await inline(kids, { ...p, i: true }, c);
    else if (tag === 'U') out += await inline(kids, { ...p, u: hex(el.getAttribute('data-color')) ?? true }, c);
    else if (tag === 'S' || tag === 'DEL') out += await inline(kids, { ...p, s: true }, c);
    else if (tag === 'SUP') out += await inline(kids, { ...p, va: 'superscript' }, c);
    else if (tag === 'SUB') out += await inline(kids, { ...p, va: 'subscript' }, c);
    else if (tag === 'MARK') out += await inline(kids, { ...p, shd: hex(el.getAttribute('data-color')) ?? hex(el.style.backgroundColor) ?? 'FBE38E' }, c);
    else if (tag === 'CODE') out += runs(el.textContent ?? '', { ...p, code: true, shd: 'F1ECE2' });
    else if (tag === 'SPAN') {
      const q: RunProps = { ...p };
      const f = el.getAttribute('data-font');
      if (f && FONT_NAME[f]) q.font = FONT_NAME[f];
      const col = hex(el.style.color);
      if (col) q.color = col;
      const fs = parseFloat(el.style.fontSize);
      if (fs > 0 && fs < 100) q.sz = Math.round(fs * 1.5); // px → 반 포인트
      out += await inline(kids, q, c);
    } else if (tag === 'A') {
      const href = el.getAttribute('href') ?? '';
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        const id = rel(c, 'hyperlink', href, true);
        out += `<w:hyperlink r:id="${id}" w:history="1">${await inline(kids, { ...p, style: 'Hyperlink' }, c)}</w:hyperlink>`;
      } else out += await inline(kids, p, c);
    } else out += await inline(kids, p, c);
  }
  return out;
}
const hasBlock = (el: Element) => [...el.children].some((k) => /^(P|H[1-6]|UL|OL|BLOCKQUOTE|TABLE|FIGURE|PRE|HR|ASIDE)$/.test(k.tagName));

// ── 블록 ────────────────────────────────────────────────────────
async function blocks(nodes: ChildNode[], c: Ctx, base: ParaProps = {}, rp: RunProps = {}): Promise<string> {
  let out = '';
  let loose: ChildNode[] = [];
  const flush = async () => {
    if (loose.some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim())) out += para({ ...base, bidi: base.bidi ?? isRtlPara(loose.map((n) => n.textContent).join('')) }, await inline(loose, rp, c));
    loose = [];
  };
  for (const n of nodes) {
    if (n.nodeType !== Node.ELEMENT_NODE || !/^(P|H[1-6]|UL|OL|BLOCKQUOTE|TABLE|FIGURE|PRE|HR|ASIDE|DIV)$/.test((n as Element).tagName)) {
      loose.push(n);
      continue;
    }
    await flush();
    out += await block(n as HTMLElement, c, base, rp);
  }
  await flush();
  return out;
}

async function block(el: HTMLElement, c: Ctx, base: ParaProps, rp: RunProps): Promise<string> {
  const tag = el.tagName;
  if (/^H[1-6]$/.test(tag)) return para({ ...blockProps(el), style: `Heading${tag[1]}`, keepNext: true }, await inline(el.childNodes, rp, c));
  if (tag === 'P') return para(blockProps(el, base), await inline(el.childNodes, rp, c));
  if (tag === 'DIV') return blocks([...el.childNodes], c, base, rp);
  if (tag === 'HR') return para({ border: 'bottom', after: 240 }, '');
  if (tag === 'PRE') {
    const lines = (el.textContent ?? '').replace(/\n$/, '').split('\n');
    return para({ ...base, style: 'Code' }, lines.map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + runs(l, { code: true })).join(''));
  }
  if (tag === 'BLOCKQUOTE') return blocks([...el.childNodes], c, { ...base, style: 'Quote' }, rp);
  if (tag === 'ASIDE') {
    // 연구 참조 카드: 출처(제목 · 본문 표기) + 발췌
    const head = [el.getAttribute('data-title'), el.getAttribute('data-refs')].filter(Boolean).join(' · ');
    return para({ ...base, style: 'RefCard' }, (head ? runs(head, { b: true }) + '<w:r><w:br/></w:r>' : '') + runs(el.textContent ?? '', {}));
  }
  if (tag === 'UL' || tag === 'OL') return list(el, c, 0, base);
  if (tag === 'TABLE') return table(el, c);
  if (tag === 'FIGURE') return figure(el, c, base);
  return blocks([...el.childNodes], c, base, rp);
}

// ── 목록: 글머리 1개 · 번호 1개 추상 정의, 번호 목록마다 새로 1부터(또는 start) ──
function newNum(c: Ctx, ordered: boolean, start = 1): number {
  const id = ++c.numId;
  c.nums.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${ordered ? 2 : 1}"/>${ordered ? `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride>` : ''}</w:num>`);
  return id;
}
async function list(el: HTMLElement, c: Ctx, lvl: number, base: ParaProps): Promise<string> {
  const ordered = el.tagName === 'OL';
  const id = newNum(c, ordered, Number(el.getAttribute('start')) || 1);
  let out = '';
  for (const li of [...el.children].filter((k) => k.tagName === 'LI') as HTMLElement[]) {
    let first = true;
    const inl: ChildNode[] = [];
    const emit = async (inner: string, src: Element | null) => {
      const pp: ParaProps = { ...(src ? blockProps(src) : {}), style: base.style ?? 'ListParagraph' };
      if (first) pp.num = { id, lvl: Math.min(8, lvl) };
      else pp.ind = 720 * (Math.min(8, lvl) + 1);
      if (!src) pp.bidi = isRtlPara(inl.map((n) => n.textContent).join(''));
      out += para(pp, inner);
      first = false;
    };
    for (const k of [...li.childNodes]) {
      const e = k.nodeType === Node.ELEMENT_NODE ? (k as HTMLElement) : null;
      if (e && (e.tagName === 'UL' || e.tagName === 'OL')) {
        if (inl.length) await emit(await inline(inl.splice(0), {}, c), null);
        else if (first) await emit('', null);
        out += await list(e, c, lvl + 1, base);
      } else if (e && e.tagName === 'P') {
        if (inl.length) await emit(await inline(inl.splice(0), {}, c), null);
        await emit(await inline(e.childNodes, {}, c), e);
      } else if (e && hasBlock(li) && /^(TABLE|FIGURE|PRE|BLOCKQUOTE|ASIDE|HR|H[1-6])$/.test(e.tagName)) {
        if (inl.length) await emit(await inline(inl.splice(0), {}, c), null);
        out += await block(e, c, {}, {});
      } else inl.push(k);
    }
    if (inl.length || first) await emit(await inline(inl.splice(0), {}, c), null);
  }
  return out;
}

// ── 표: 병합 칸(gridSpan · vMerge) · 칸 색 · 머리글 줄 반복 · 용지 너비 100% ──
async function table(el: HTMLElement, c: Ctx): Promise<string> {
  const rows = [...el.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tr')] as HTMLElement[];
  if (!rows.length) return '';
  // 칸 배치표 만들기 (rowspan 으로 아래 줄에 이어지는 칸 기억)
  type Cell = { el: HTMLElement; span: number; cont: boolean; restart: boolean };
  const grid: Cell[][] = [];
  const carry: ({ el: HTMLElement; span: number; left: number } | null)[] = [];
  let cols = 0;
  rows.forEach((tr, r) => {
    const out: Cell[] = [];
    const cells = [...tr.children].filter((k) => k.tagName === 'TD' || k.tagName === 'TH') as HTMLElement[];
    let col = 0;
    const takeCarry = () => {
      while (carry[col]) {
        const k = carry[col]!;
        out.push({ el: k.el, span: k.span, cont: true, restart: false });
        k.left--;
        const span = k.span;
        if (!k.left) for (let j = 0; j < span; j++) carry[col + j] = null;
        col += span;
      }
    };
    for (const td of cells) {
      takeCarry();
      const span = Math.max(1, Math.min(50, Number(td.getAttribute('colspan')) || 1));
      const rs = Math.max(1, Math.min(500, Number(td.getAttribute('rowspan')) || 1));
      out.push({ el: td, span, cont: false, restart: rs > 1 });
      if (rs > 1 && r < rows.length - 1) {
        const k = { el: td, span, left: Math.min(rs - 1, rows.length - 1 - r) };
        for (let j = 0; j < span; j++) carry[col + j] = k;
      }
      col += span;
    }
    takeCarry();
    cols = Math.max(cols, col);
    grid.push(out);
  });
  if (rows.length > 1 || [...el.querySelectorAll('[rowspan],[colspan]')].length) c.lost.add('병합한 표 칸은 Word 의 칸 병합으로 옮김 (모양 확인 권장)');
  // 열 너비: 첫 줄 colwidth 비율이 있으면 그대로, 없으면 똑같이
  const cw: number[] = [];
  for (const cell of grid[0] ?? []) {
    const ws = (cell.el.getAttribute('colwidth') ?? '').split(',').map(Number).filter((x) => x > 0);
    for (let j = 0; j < cell.span; j++) cw.push(ws[j] ?? 0);
  }
  const known = cw.filter((x) => x > 0);
  const fill = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const raw = Array.from({ length: cols }, (_, i) => cw[i] || fill);
  const sum = raw.reduce((a, b) => a + b, 0);
  const widths = raw.map((x) => Math.max(200, Math.floor((x / sum) * c.textW)));
  const small = cols >= 6 ? (cols >= 10 ? 14 : 17) : 0; // 열이 많은 표는 글자를 줄여 용지 안에
  const headRow = (tr: HTMLElement, i: number) => i === 0 && (tr.parentElement?.tagName === 'THEAD' || [...tr.children].every((k) => k.tagName === 'TH'));
  let out = `<w:tbl><w:tblPr><w:tblStyle w:val="BNTable"/><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
  let gi = 0;
  for (let r = 0; r < grid.length; r++) {
    const tr = rows[r];
    out += `<w:tr><w:trPr><w:cantSplit/>${headRow(tr, r) ? '<w:tblHeader/>' : ''}</w:trPr>`;
    gi = 0;
    for (const cell of grid[r]) {
      const w = widths.slice(gi, gi + cell.span).reduce((a, b) => a + b, 0);
      gi += cell.span;
      const bg = hex(cell.el.getAttribute('data-bg')) ?? hex(cell.el.style.backgroundColor);
      const th = cell.el.tagName === 'TH';
      const tcPr = `<w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${cell.span > 1 ? `<w:gridSpan w:val="${cell.span}"/>` : ''}${cell.cont ? '<w:vMerge/>' : cell.restart ? '<w:vMerge w:val="restart"/>' : ''}${bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>` : th ? '<w:shd w:val="clear" w:color="auto" w:fill="EFE8DA"/>' : ''}</w:tcPr>`;
      let inner = cell.cont ? '' : await blocks([...cell.el.childNodes], c, { style: 'TableText' }, { ...(th ? { b: true } : {}), ...(small ? { sz: small } : {}) });
      if (!inner.includes('<w:p>') && !inner.includes('<w:p ')) inner += para({ style: 'TableText' }, '');
      out += `<w:tc>${tcPr}${inner}</w:tc>`;
    }
    // 줄이 짧으면 빈 칸으로 채움 (Word 는 칸 수가 모자란 줄을 잘못 그린다)
    for (; gi < cols; gi++) out += `<w:tc><w:tcPr><w:tcW w:w="${widths[gi]}" w:type="dxa"/></w:tcPr>${para({ style: 'TableText' }, '')}</w:tc>`;
    out += '</w:tr>';
  }
  return `${out}</w:tbl>${para({ after: 0, line: 240 }, '')}`;
}

// ── 그림 ────────────────────────────────────────────────────────
async function figure(el: HTMLElement, c: Ctx, base: ParaProps): Promise<string> {
  const id = el.getAttribute('data-img');
  const title = el.getAttribute('data-title') ?? '';
  const caption = el.getAttribute('data-caption') ?? '';
  const alt = el.getAttribute('data-alt') || title || caption || '그림';
  const source = el.getAttribute('data-source') ?? '';
  const align = el.getAttribute('data-align') ?? 'center';
  const pct = Number(el.getAttribute('data-width')) || 0;
  let pic = '';
  if (id) {
    let got = c.imgs.get(id);
    if (got === undefined) {
      const img = await c.image(id).catch(() => null);
      if (img) {
        const ext = img.type === 'image/jpeg' ? 'jpeg' : img.type === 'image/gif' ? 'gif' : 'png';
        const name = `media/image${c.media.length + 1}.${ext}`;
        c.media.push({ name: `word/${name}`, data: img.data });
        got = { rid: rel(c, 'image', name), img };
      } else got = null;
      c.imgs.set(id, got);
    }
    if (got) {
      const maxW = (c.textW / 1440) * 96; // twip → px
      let w = got.img.w || 400;
      let h = got.img.h || 300;
      const target = pct > 0 ? (maxW * Math.min(100, pct)) / 100 : Math.min(w, maxW);
      h = (h * target) / w;
      w = target;
      const cx = Math.round(w * EMU_PX);
      const cy = Math.round(h * EMU_PX);
      const n = ++c.drawId;
      pic = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="그림 ${n}" descr="${xmlText(alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}" descr="${xmlText(alt)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${got.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      if (pct) c.lost.add('그림 크기는 용지 너비 기준 비율로 옮김');
    } else c.lost.add('이 기기에 없는 그림 (설명 글만 남김)');
  }
  const ext = el.getAttribute('data-ext');
  let out = '';
  if (pic) out += para({ ...base, jc: align === 'left' ? 'left' : align === 'right' ? 'right' : 'center', keepNext: !!(title || caption || source) }, pic);
  else if (ext) {
    const rid = /^https?:\/\//i.test(ext) ? rel(c, 'hyperlink', ext, true) : '';
    out += para({ ...base, jc: 'center' }, runs('[외부 그림] ', { i: true }) + (rid ? `<w:hyperlink r:id="${rid}">${runs(ext, { style: 'Hyperlink' })}</w:hyperlink>` : ''));
    c.lost.add('외부 주소 그림은 링크로 (Word 에 그림을 넣지 않음)');
  } else if (id) out += para({ ...base, jc: 'center' }, runs(`[그림: ${alt}]`, { i: true }));
  const capRuns = [title ? runs(title, { b: true }) : '', caption ? runs(caption, {}) : '', source ? runs(`출처: ${source}`, { i: true }) : ''].filter(Boolean).join(runs(' ', {}));
  if (capRuns) out += para({ style: 'Caption', jc: 'center' }, capRuns);
  return out;
}

// ── 문서 ────────────────────────────────────────────────────────
async function infoBlock(rows: InfoRow[], c: Ctx): Promise<string> {
  let out = '';
  for (const r of rows) {
    let inner = runs(`${r.label}: `, { b: true });
    r.values.forEach((v, i) => {
      if (i) inner += runs('; ', {});
      if (v.href) {
        const id = rel(c, 'hyperlink', v.href, true);
        inner += `<w:hyperlink r:id="${id}" w:history="1">${runs(v.text, { style: 'Hyperlink' })}</w:hyperlink>`;
      } else inner += runs(v.text, {});
    });
    out += para({ style: 'BNMeta', bidi: false }, inner);
  }
  return out;
}

const NS =
  'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

function stylesXml(o: DocxOptions): string {
  const sz = Math.round(o.size * 2);
  const line = Math.round((o.lh / 100) * 240);
  const head = (n: number, pt: number, before: number, extra = '') =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="120" w:line="${Math.round(240 * 1.25)}" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="2A2520"/><w:sz w:val="${Math.round(pt * 2)}"/><w:szCs w:val="${Math.round(pt * 2)}"/>${extra}</w:rPr></w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Batang" w:cs="Times New Roman"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR" w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${Math.round(sz * 6)}" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:widowControl/><w:wordWrap w:val="0"/></w:pPr><w:rPr><w:color w:val="1F1B17"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="10"/><w:qFormat/><w:pPr><w:spacing w:after="240"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="${Math.round(o.size * 2.4) * 2}"/><w:szCs w:val="${Math.round(o.size * 2.4) * 2}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="480"/><w:jc w:val="center"/></w:pPr><w:rPr><w:color w:val="6E665B"/></w:rPr></w:style>
${head(1, o.size * 1.75, 360, '<w:color w:val="1F1B17"/>')}${head(2, o.size * 1.4, 300)}${head(3, o.size * 1.2, 240)}${head(4, o.size * 1.1, 200)}${head(5, o.size, 160, '<w:i/>')}${head(6, o.size, 160, '<w:i/><w:color w:val="6E665B"/>')}
<w:style w:type="paragraph" w:styleId="BNMeta"><w:name w:val="BN Meta"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="20" w:line="260" w:lineRule="auto"/></w:pPr><w:rPr><w:color w:val="4D453C"/><w:sz w:val="${Math.max(16, sz - 4)}"/><w:szCs w:val="${Math.max(16, sz - 4)}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="CFC6B6"/></w:pBdr><w:ind w:left="400" w:right="200"/></w:pPr><w:rPr><w:color w:val="3C352D"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="RefCard"><w:name w:val="BN Reference Card"/><w:basedOn w:val="Normal"/><w:pPr><w:keepLines/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="8DB0DC"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F6F0E3"/><w:ind w:left="300"/></w:pPr><w:rPr><w:color w:val="4D453C"/><w:sz w:val="${Math.max(16, sz - 2)}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="BN Code"/><w:basedOn w:val="Normal"/><w:pPr><w:keepLines/><w:shd w:val="clear" w:color="auto" w:fill="F1ECE2"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="${Math.max(16, sz - 4)}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="BN Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:color w:val="6E665B"/><w:sz w:val="${Math.max(16, sz - 4)}"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr><w:rPr><w:color w:val="8A8174"/><w:sz w:val="16"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="305EA8"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="table" w:styleId="BNTable"><w:name w:val="BN Table"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="BFB5A4"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BFB5A4"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFB5A4"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BFB5A4"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BFB5A4"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BFB5A4"/></w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
}

function numberingXml(nums: string[]): string {
  const bullets = ['•', '◦', '▪'];
  const lvl = (i: number, ordered: boolean) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ordered ? (['decimal', 'lowerLetter', 'lowerRoman'] as const)[i % 3] : 'bullet'}"/><w:lvlText w:val="${ordered ? `%${i + 1}.` : bullets[i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr>${ordered ? '' : '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/></w:rPr>'}</w:lvl>`;
  const abs = (id: number, ordered: boolean) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => lvl(i, ordered)).join('')}</w:abstractNum>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abs(1, false)}${abs(2, true)}${nums.join('')}</w:numbering>`;
}

/** RenderDoc 여러 개 → .docx */
export async function buildDocx(docs: RenderDoc[], o: DocxOptions): Promise<DocxResult> {
  const pw = Math.round(o.page.w * TW);
  const ph = Math.round(o.page.h * TW);
  const m = { t: Math.round(o.margin.t * TW), r: Math.round(o.margin.r * TW), b: Math.round(o.margin.b * TW), l: Math.round(o.margin.l * TW) };
  const c: Ctx = { rels: [], relId: 10, media: [], imgs: new Map(), nums: [], numId: 0, lost: new Set(), textW: pw - m.l - m.r, image: o.image, drawId: 0 };
  const parser = new DOMParser();
  let body = '';
  const many = docs.length > 1;
  if (many) {
    body += para({ style: 'Title' }, runs(o.title, {}));
    body += para({ style: 'Subtitle' }, runs(`${docs.length}개 자료 · ${(o.now ?? new Date()).toISOString().slice(0, 10)} 내보냄 · BibleNote`, {}));
  }
  for (const [i, d] of docs.entries()) {
    body += para({ style: 'Heading1', keepNext: true, pageBreakBefore: many && o.pageBreak && i > 0, bidi: isRtlPara(d.title) }, runs(d.title, {}));
    body += await infoBlock(d.info, c);
    if (d.info.length) body += para({ after: 120 }, '');
    const dom = parser.parseFromString(`<body>${d.html}</body>`, 'text/html');
    body += await blocks([...dom.body.childNodes], c);
  }
  const footerRel = o.pageNum ? rel(c, 'footer', 'footer1.xml') : '';
  const sect = `<w:sectPr>${footerRel ? `<w:footerReference w:type="default" r:id="${footerRel}"/>` : ''}<w:pgSz w:w="${pw}" w:h="${ph}"${pw > ph ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${m.t}" w:right="${m.r}" w:bottom="${m.b}" w:left="${m.l}" w:header="567" w:footer="454" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t xml:space="preserve"> / </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  const now = (o.now ?? new Date()).toISOString().replace(/\.\d+Z$/, 'Z');
  const exts = new Set(c.media.map((x) => x.name.split('.').pop()!));
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.has('png') ? '<Default Extension="png" ContentType="image/png"/>' : ''}${exts.has('jpeg') ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}${exts.has('gif') ? '<Default Extension="gif" ContentType="image/gif"/>' : ''}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>${footerRel ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${c.rels.join('')}</Relationships>`;
  const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="ko-KR" w:eastAsia="ko-KR" w:bidi="he-IL"/></w:settings>`;
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(many ? o.title : (docs[0]?.title ?? o.title))}</dc:title><dc:creator>BibleNote</dc:creator><dc:language>ko-KR</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const app = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>BibleNote</Application></Properties>`;
  const blob = makeZip(
    [
      { name: '[Content_Types].xml', data: ct },
      { name: '_rels/.rels', data: rootRels },
      { name: 'word/document.xml', data: documentXml },
      { name: 'word/styles.xml', data: stylesXml(o) },
      { name: 'word/numbering.xml', data: numberingXml(c.nums) },
      { name: 'word/settings.xml', data: settings },
      ...(footerRel ? [{ name: 'word/footer1.xml', data: footer }] : []),
      { name: 'word/_rels/document.xml.rels', data: docRels },
      { name: 'docProps/core.xml', data: core },
      { name: 'docProps/app.xml', data: app },
      ...c.media,
    ],
    o.now,
  );
  return { blob: new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), lost: [...c.lost], images: c.media.length };
}
