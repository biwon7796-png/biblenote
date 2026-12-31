/**
 * BibleNote 출력 → Paper Atelier 원본 조판 엔진(public/editorial-engine) 연결.
 *
 *  - 엔진 파일은 고치지 않는다. 여기서 하는 일은 (1) 문서 모델로 바꾸기 (2) 엔진이 만든 쪽 위에 색 표시 얹기
 *    (3) 원고와 조판 결과의 글자 대조뿐이다. 줄·쪽 나눔, 각주 배치는 모두 엔진이 정한다.
 *  - 표시(밑줄·형광펜·글자색·기울임 …)는 글자 폭을 늘리지 않는 CSS 만 쓴다 → 조판 결과가 밀리지 않는다.
 *  - 저장된 연구 기록은 읽기만 한다.
 */
import type { ChapterText, StudyNote, StudySource, Underline, VerseNote } from '../types';
import { richForPrint } from '../editor/format';
import { figCaptionText, readFigure } from '../editor/figure';
import { imageUrl } from '../editor/images';
import { segmentVerse } from '../lib/segments';
import { printContent } from '../lib/printContent';
import { shortQuote } from '../components/Chapter';
import type { PrintOptions } from '../components/PrintDocument';

export interface PaBlock { id: string; type: string; [key: string]: unknown }
export interface PaDoc {
  title: string;
  page: { width: number; height: number; margins: Record<string, number> };
  blocks: PaBlock[];
  footnotes: Record<string, { text: string }>;
  numbering: { chapterRecto: boolean; showPage: boolean; [key: string]: unknown };
  [key: string]: unknown;
}
export interface PaWarning { code: string; id?: string; [key: string]: unknown }
interface PaEngine {
  model: { newDoc: (o: Record<string, unknown>) => PaDoc; validate: (d: PaDoc) => string[]; applyFlow: (d: PaDoc) => PaDoc };
  render: {
    render: (d: PaDoc, host: HTMLElement | null) => Promise<{ pages: HTMLElement[]; warnings: PaWarning[]; pageCount: number }>;
    checkPages: (pages: HTMLElement[]) => PaWarning[];
    printPages: (pages: HTMLElement[], page: PaDoc['page'], opts: Record<string, unknown>) => Promise<unknown>;
  };
}
export interface PaInput {
  text: ChapterText;
  bookName: string;
  /** 장 · 편(시편) */
  unit: string;
  notice: string;
  notes: VerseNote[];
  underlines: Underline[];
  studyNotes: StudyNote[];
  opts: PrintOptions;
  refLabel?: (n: StudyNote) => string;
}

// ── 엔진 불러오기 ─────────────────────────────────────────────────
const BASE = `${import.meta.env.BASE_URL}editorial-engine/`;
const loadScript = (src: string) => new Promise<void>((resolve, reject) => {
  const el = document.createElement('script');
  el.src = src;
  el.onload = () => resolve();
  el.onerror = () => { el.remove(); reject(new Error('조판 엔진을 불러오지 못했습니다. 연결을 확인하고 다시 열어 주세요.')); };
  document.head.append(el);
});
const loadCss = (href: string) => new Promise<void>((resolve, reject) => {
  const el = document.createElement('link');
  el.rel = 'stylesheet';
  el.href = href;
  el.onload = () => resolve();
  el.onerror = () => { el.remove(); reject(new Error('조판 스타일을 불러오지 못했습니다. 연결을 확인하고 다시 열어 주세요.')); };
  document.head.append(el);
});

let fonts: Promise<void> | null = null;
/** PA-BS-18 서체(본고딕 제목 · EB Garamond). 히브리어는 앱의 orig-fonts.css 를 쓴다 — 같은 이름을 다시 선언하면 화면의 음역 글자 글꼴이 바뀐다. 화면과 출력이 같은 서체를 쓰도록 화면에서도 부른다 */
export const loadPaperAtelierFonts = () => (fonts ??= loadCss(`${BASE}fonts/editorial-fonts.css`).catch((e) => { fonts = null; throw e; }));

/**
 * 엔진 인쇄 중(body.ed-printing)에만 엔진의 인쇄 규칙을 켠다:
 * 기존 출력의 @page(여백·쪽번호)와 겹치지 않게 하고, 설교 인쇄 등 다른 출력에는 엔진 규칙이 닿지 않게 한다.
 */
function isolatePrintRules() {
  const sync = () => {
    const on = document.body.classList.contains('ed-printing');
    document.getElementById('page-style')?.setAttribute('media', on ? 'not all' : 'all');
    document.getElementById('paPrintFidelity')?.setAttribute('media', on ? 'all' : 'not all');
  };
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  sync();
}

let loading: Promise<PaEngine> | null = null;
function loadPaperAtelier(): Promise<PaEngine> {
  return (loading ??= (async () => {
    await Promise.all([loadPaperAtelierFonts(), import('../editor/fonts'), loadCss(`${BASE}editorial.css`)]);
    for (const name of ['print-fidelity', 'editorial-model', 'editorial-layout', 'editorial-render']) await loadScript(`${BASE}${name}.js`);
    const root = globalThis as typeof globalThis & { NBEdModel?: PaEngine['model']; NBEdRender?: PaEngine['render'] };
    if (!root.NBEdModel?.newDoc || !root.NBEdRender?.render || !root.NBEdRender.printPages) throw new Error('조판 엔진을 확인하지 못했습니다.');
    isolatePrintRules();
    return { model: root.NBEdModel, render: root.NBEdRender };
  })().catch((e) => { loading = null; throw e; }));
}

// ── 글 조각: 엔진 표기(**굵게** 등)로 쓴 글 + 그 위에 얹을 표시 ───────────
type Css = Record<string, string>;
interface Mark { from: number; to: number; css: Css }
/** 위치는 ‘공백을 뺀 글자 수’로 센다 — 엔진이 쪽 경계의 공백을 버려도 어긋나지 않는다 */
const solid = (s: string) => s.replace(/\s+/gu, '');
class Piece {
  src = '';
  plain = '';
  marks: Mark[] = [];
  private bold = 0;
  text(s: string) {
    this.src += s.replace(/[\\*[{]/g, '\\$&');
    this.plain += solid(s);
    return this;
  }
  mark(css: Css | null, body: () => void) {
    const from = this.plain.length;
    body();
    if (css && this.plain.length > from) this.marks.push({ from, to: this.plain.length, css });
    return this;
  }
  strong(body: () => void) {
    if (!this.bold++) this.src += '**';
    body();
    if (!--this.bold) this.src += '**';
  }
  footnote(id: string) { this.src += `[^${id}]`; }
  get empty() { return !this.plain; }
}
const piece = (s: string) => new Piece().text(s);

const INLINE: Record<string, (el: HTMLElement) => Css | null> = {
  EM: () => ({ fontStyle: 'italic' }),
  U: (el) => ({ textDecorationLine: 'underline', textUnderlineOffset: '0.2em', ...(el.dataset.color ? { textDecorationColor: el.dataset.color } : {}) }),
  S: () => ({ textDecorationLine: 'line-through' }),
  A: () => ({ textDecorationLine: 'underline', textDecorationColor: '#CFDCE4', textUnderlineOffset: '0.2em' }),
  MARK: (el) => ({ backgroundColor: el.dataset.color ?? '#FBE38E' }),
  SUP: () => ({ fontSize: '0.68em', lineHeight: '0', verticalAlign: '0.45em' }),
  SUB: () => ({ fontSize: '0.68em', lineHeight: '0', verticalAlign: '-0.2em' }),
  CODE: () => ({ backgroundColor: '#E8F1F6' }),
  SPAN: (el) => (el.style.color ? { color: el.style.color } : null),
};
function inline(node: Node, p: Piece) {
  if (node.nodeType === Node.TEXT_NODE) { p.text(node.textContent ?? ''); return; }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const kids = () => el.childNodes.forEach((c) => inline(c, p));
  if (el.tagName === 'BR') p.text(' ');
  else if (el.tagName === 'STRONG') p.strong(kids);
  else if (INLINE[el.tagName]) p.mark(INLINE[el.tagName](el), kids);
  else {
    kids();
    if (/^(P|LI|H[1-6]|BLOCKQUOTE)$/.test(el.tagName)) p.text(' '); // 칸 안의 여러 문단이 붙지 않게
  }
}

// ── 문서 만들기 ───────────────────────────────────────────────────
interface Expect { id: string; plain: string; marks: Mark[]; style?: Css }
interface Built { doc: PaDoc; expect: Expect[]; notices: string[] }

const sourceText = (s: StudySource) =>
  [s.author, s.title, s.edition, s.publisher, s.year, s.printed ? `${s.printed}쪽` : s.page ? `PDF ${s.page}쪽` : '', s.locator].filter(Boolean).join(' · ');

class Builder {
  expect: Expect[] = [];
  notices = new Set<string>();
  private n = 0;
  constructor(readonly doc: PaDoc) {}
  add(type: string, p: Piece | null, extra: Record<string, unknown> = {}, style?: Css, id = `bn-${++this.n}`) {
    this.doc.blocks.push({ id, type, ...(p ? { text: p.src } : {}), ...extra });
    this.expect.push({ id, plain: p?.plain ?? '', marks: p?.marks ?? [], style });
  }
  /** 여러 조각(목록 항목·표 칸)이 이어지는 블록 */
  addMany(type: string, parts: Piece[], extra: Record<string, unknown>) {
    let plain = '';
    const marks: Mark[] = [];
    for (const p of parts) {
      marks.push(...p.marks.map((m) => ({ ...m, from: m.from + plain.length, to: m.to + plain.length })));
      plain += p.plain;
    }
    const id = `bn-${++this.n}`;
    this.doc.blocks.push({ id, type, ...extra });
    this.expect.push({ id, plain, marks });
  }

  /** 한 문단. <br> 은 줄을 바꾸는 뜻이므로 문단을 나눈다 */
  para(type: string, nodes: Node[], style?: Css, label = '') {
    let p = new Piece();
    if (label) p.text(label);
    const flush = () => { if (!p.empty) this.add(type, p, {}, style); p = new Piece(); };
    for (const n of nodes) {
      if (n.nodeName === 'BR') flush();
      else inline(n, p);
    }
    flush();
  }
  /** 겹친 목록 · 이어지는 번호처럼 엔진 목록으로 나타낼 수 없는 목록: 번호를 글자로 적어 그대로 옮긴다 */
  private deepList(el: HTMLElement, depth: number, type: string) {
    let n = Number(el.getAttribute('start')) || 1;
    for (const li of el.querySelectorAll<HTMLElement>(':scope > li')) {
      const label = `${'\u2003'.repeat(depth)}${el.tagName === 'OL' ? `${n++}.` : depth ? '◦' : '•'} `;
      let run: Node[] = [];
      let first = true;
      const flush = () => { if (run.length) this.para(type, run, undefined, first ? label : ''); run = []; first = false; };
      for (const c of li.childNodes) {
        if (c.nodeName === 'UL' || c.nodeName === 'OL') { flush(); this.deepList(c as HTMLElement, depth + 1, type); }
        else if (c.nodeName === 'P') { flush0(); run = [...c.childNodes]; flush(); }
        else run.push(c);
      }
      flush();
      function flush0() { if (run.some((x) => x.textContent?.trim())) flush(); else run = []; }
    }
  }
  private table(el: HTMLElement) {
    // 병합 칸은 엔진 표에 없다 → 첫 칸에 내용을 두고 나머지 자리는 비워 열을 맞춘다
    const grid: (Piece | null)[][] = [];
    const rows = [...el.querySelectorAll<HTMLTableRowElement>('tr')];
    let merged = false;
    rows.forEach((tr, r) => {
      grid[r] ??= [];
      let c = 0;
      for (const cell of tr.children) {
        while (grid[r][c] !== undefined) c++;
        const p = new Piece();
        cell.childNodes.forEach((x) => inline(x, p));
        const cs = Number(cell.getAttribute('colspan')) || 1, rs = Number(cell.getAttribute('rowspan')) || 1;
        merged ||= cs > 1 || rs > 1;
        for (let y = 0; y < rs && r + y < rows.length; y++) for (let x = 0; x < cs; x++) (grid[r + y] ??= [])[c + x] = x || y ? null : p;
        c += cs;
      }
    });
    if (!grid.length) return;
    if (merged) this.notices.add('표의 병합된 칸은 나누어 표시했습니다. 내용은 첫 칸에 있습니다.');
    const cols = Math.max(...grid.map((r) => r.length));
    const full = grid.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? new Piece()));
    const head = el.querySelector('thead') ? full.shift() : undefined;
    this.addMany('table', [...(head ?? []), ...full.flat()], { ...(head ? { header: head.map((p) => p.src) } : {}), rows: full.map((r) => r.map((p) => p.src)) });
  }
  private async figure(el: HTMLElement, contentW: number) {
    const a = readFigure(el);
    if (!a) return;
    const src = a.id ? await imageUrl(a.id) : null;
    if (!src) this.notices.add('이 기기에 없는 그림이 있어 빈 자리로 표시했습니다.');
    const cap = piece(figCaptionText(a));
    this.add('figure', null, { src: src ?? '', alt: a.alt, caption: cap.src, ...(a.width ? { widthMm: Math.round(contentW * a.width) / 100 } : {}) });
    const e = this.expect[this.expect.length - 1];
    e.plain = (src ? '' : solid('그림 자리 (이미지 없음)')) + cap.plain;
  }

  /** 서식 있는 연구 본문 */
  async rich(root: HTMLElement, contentW: number, quote = false) {
    const text = quote ? 'quote' : 'para';
    const levels = [...root.querySelectorAll('h1,h2,h3')].map((h) => +h.tagName[1]);
    const shift = 2 - Math.min(2, ...levels); // 연구 제목(h1) 아래로 단계를 맞춘다
    let run: Node[] = [];
    const flush = () => { if (run.some((x) => x.textContent?.trim())) this.para(text, run); run = []; };
    for (const node of [...root.childNodes]) {
      const el = node as HTMLElement;
      const tag = node.nodeType === Node.ELEMENT_NODE ? el.tagName : '';
      if (!/^(P|H[123]|BLOCKQUOTE|UL|OL|TABLE|FIGURE|HR|PRE|ASIDE)$/.test(tag)) { run.push(node); continue; }
      flush();
      const align = el.style.textAlign;
      const style = align === 'center' || align === 'right' ? { textAlign: align, textAlignLast: align, ...(tag === 'P' ? { textIndent: '0' } : {}) } : undefined;
      if (tag === 'P') this.para(text, [...el.childNodes], style);
      else if (/^H\d/.test(tag)) {
        const p = new Piece();
        inline(el, p);
        if (!p.empty) this.add(`h${Math.min(3, +tag[1] + shift)}`, p, {}, style);
      } else if (tag === 'BLOCKQUOTE') await this.rich(el, contentW, true);
      else if (tag === 'UL' || tag === 'OL') {
        const items = [...el.querySelectorAll<HTMLElement>(':scope > li')];
        const simple = !quote && !(Number(el.getAttribute('start')) > 1) && items.every((li) => !li.querySelector('ul,ol,br') && li.querySelectorAll('p').length < 2);
        if (simple) {
          const parts = items.map((li) => { const p = new Piece(); inline(li, p); return p; });
          this.addMany('list', parts, { ordered: tag === 'OL', items: parts.map((p) => p.src) });
        } else this.deepList(el, 0, text);
      } else if (tag === 'TABLE') this.table(el);
      else if (tag === 'FIGURE') await this.figure(el, contentW);
      else if (tag === 'HR') this.add('divider', null);
      else if (tag === 'PRE') {
        const code = (el.textContent ?? '').replace(/^\n+|\s+$/g, '');
        if (/\[\^|\{(heb|grc|tr)\|/.test(code)) for (const line of code.split('\n')) { if (line.trim()) this.add('quote', piece(line)); }
        else if (code) { this.add('quote', null, { pre: true, text: code }); this.expect[this.expect.length - 1].plain = solid(code); }
      } else { const p = piece(el.textContent ?? ''); if (!p.empty) this.add('quote', p); }
    }
    flush();
  }
}

async function build(input: PaInput, model: PaEngine['model']): Promise<Built> {
  const { text, bookName, unit, notice, notes, underlines, studyNotes, opts, refLabel } = input;
  const title = `${bookName} ${text.chapter}${unit}`;
  const { whole, verses, notes: chosen, study, sources } = printContent(text, notes, studyNotes, opts);
  const doc = model.applyFlow(model.newDoc({ title, range: `${title} ${opts.from}–${opts.to}절`, preset: opts.paper === 'B5' ? 'iso-b5' : opts.paper, binding: 'simplex' }));
  doc.numbering.chapterRecto = false;
  doc.typography = { lineBreak: 'balanced' };
  const contentW = doc.page.width - doc.page.margins.inner - doc.page.margins.outer;
  const b = new Builder(doc);

  const range = whole ? '' : opts.from === opts.to ? `${opts.from}절` : `${opts.from}–${opts.to}절`;
  b.add('chapter', null, { title, compact: true, breakBefore: false, ...(range ? { summary: range } : {}) }, undefined, 'bn-chapter');
  b.expect[0].plain = solid(title + range);
  if (text.superscription && whole && opts.includeScripture) b.add('quote', piece(text.superscription), {}, { borderLeftColor: 'transparent', color: '#526373' });

  /** 절에 단 필기. 성경 본문 없이 낼 때는 어느 절의 필기인지 앞에 적는다 */
  const verseNotes = (verse: number, label = '') => {
    for (const n of chosen.filter((x) => x.verse === verse)) {
      const q = n.underlineId ? underlines.find((u) => u.id === n.underlineId)?.quote : null;
      n.text.trim().split('\n').filter((l) => l.trim()).forEach((line, i) => {
        const np = new Piece();
        np.mark({ color: n.color }, () => {
          if (label && !i) { np.strong(() => np.text(label)); np.text(' '); }
          if (q && !i) np.text(`‘${shortQuote(q)}’ `);
          np.text(line);
        });
        b.add('quote', np, {}, { borderLeftColor: n.color });
      });
    }
  };
  for (const v of verses) {
    const uls = underlines.filter((u) => u.verse === v.v);
    const p = new Piece();
    p.mark({ color: '#1B4965', fontFamily: "'Noto Sans KR', sans-serif", fontSize: '0.72em', fontWeight: '500', verticalAlign: '0.18em', lineHeight: '0' }, () => p.text(String(v.v))).text('\u2002');
    for (const s of segmentVerse(v.t, uls)) {
      const css: Css = {};
      if (s.highlight) css.backgroundColor = s.highlight.color;
      if (s.underline) Object.assign(css, { textDecorationLine: 'underline', textDecorationColor: s.underline.color, textDecorationThickness: '0.085em', textUnderlineOffset: '0.28em', textDecorationSkipInk: 'none' });
      p.mark(Object.keys(css).length ? css : null, () => p.text(s.text));
    }
    b.add('para', p, {}, { textIndent: '0' }, `bn-v-${v.v}`);
    verseNotes(v.v);
  }
  if (!opts.includeScripture) for (const v of new Set(chosen.map((n) => n.verse))) verseNotes(v, `${v}절`);

  let fn = 0;
  for (const n of study) {
    const head = piece(n.title.trim() || '연구 노트');
    if (opts.includeSources !== false) for (const [i, s] of (n.sources ?? []).entries()) {
      const id = `s${++fn}`;
      if (i) head.text('\u2009'); // 잇따른 각주 번호 1·2 가 12 로 읽히지 않게
      doc.footnotes[id] = { text: piece(sourceText(s)).src };
      head.footnote(id);
    }
    b.add('h1', head, { kicker: '연구 노트' });
    if (n.refs?.length && refLabel) b.add('para', piece(refLabel(n)), {}, { textIndent: '0', color: '#526373' });
    const rich = richForPrint(n.rich);
    if (rich) await b.rich(new DOMParser().parseFromString(`<body>${rich}</body>`, 'text/html').body, contentW);
    else for (const line of n.body.trim().split('\n')) if (line.trim()) b.add('para', piece(line));
  }
  if (sources.length) {
    b.add('h2', piece('참고문헌 · 인용 출처'));
    const parts = sources.map((s) => piece(sourceText(s)));
    b.addMany('list', parts, { ordered: true, items: parts.map((p) => p.src) });
  }
  if (notice) b.add('para', piece(notice), {}, { color: '#526373', textIndent: '0', fontSize: '0.72em' });

  const errors = model.validate(doc);
  if (errors.length) throw new Error(`출력 문서를 만들지 못했습니다: ${errors.join('; ')}`);
  return { doc, expect: b.expect, notices: [...b.notices] };
}

// ── 조판 결과에 표시 얹기 + 글자 대조 ─────────────────────────────────
/** 엔진이 만든 글자(각주 번호 · 목록 기호 · 이어지는 표의 되풀이 머리글)는 원고 글자가 아니다 */
const GENERATED = '.ed-fnref, .ed-mark, .ed-tcont, .ed-tablewrap:has(> .ed-tcont) thead';
const PIECE_SKIP = '.ed-kicker, .ed-vj';

function decorate(pages: HTMLElement[], expect: Expect[]) {
  const want = new Map(expect.map((e) => [`blk-${e.id}`, e]));
  const parts = new Map<Expect, HTMLElement[]>();
  let cur: Expect | null = null;
  for (const el of pages.flatMap((p) => [...p.querySelectorAll<HTMLElement>('.ed-flow > *')])) {
    if (el.matches(PIECE_SKIP)) continue;
    if (el.id.startsWith('blk-')) cur = want.get(el.id) ?? null;
    if (!cur) throw new Error('조판 결과에서 원고에 없는 내용을 발견해 출력을 멈췄습니다.');
    parts.set(cur, [...(parts.get(cur) ?? []), el]);
  }
  for (const e of expect) {
    const els = parts.get(e) ?? [];
    const nodes: Text[] = [];
    for (const el of els) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) if (!w.currentNode.parentElement!.closest(GENERATED)) nodes.push(w.currentNode as Text);
      if (e.style) Object.assign(el.style, e.style);
    }
    if (solid(nodes.map((n) => n.data).join('')) !== e.plain) throw new Error(`조판 결과가 원고와 달라 출력을 멈췄습니다. (${e.plain.slice(0, 24) || e.id})`);
    if (!e.marks.length) continue;
    let at = 0;
    for (const node of nodes) {
      // 이 글자 조각 안에서 표시가 바뀌는 곳마다 자른다
      const runs: { text: string; css: Css }[] = [];
      for (const ch of node.data) {
        const space = /\s/u.test(ch);
        const css: Css = {};
        for (const m of e.marks) if (at >= m.from && (space ? at < m.to && at > m.from : at < m.to)) {
          const line = [css.textDecorationLine, m.css.textDecorationLine].filter(Boolean).join(' ');
          Object.assign(css, m.css, line ? { textDecorationLine: line } : {});
        }
        const prev = runs[runs.length - 1];
        if (prev && JSON.stringify(prev.css) === JSON.stringify(css)) prev.text += ch;
        else runs.push({ text: ch, css });
        if (!space) at += ch.length;
      }
      if (!runs.some((r) => Object.keys(r.css).length)) continue;
      node.replaceWith(...runs.map((r) => {
        if (!Object.keys(r.css).length) return document.createTextNode(r.text);
        const s = document.createElement('span');
        s.className = 'bn-mark';
        s.textContent = r.text;
        Object.assign(s.style, r.css);
        return s;
      }));
    }
  }
}

/** 내용이 잘리거나 겹칠 수 있는 경고 — 이때는 인쇄하지 않는다. 그 밖(이미지 해상도 · 줄 옮김 등)은 정상 출력 */
const FATAL = new Set(['OVERFLOW', 'NOTE_TOO_TALL', 'MISSING_FOOTNOTE', 'UNKNOWN_BLOCK', 'FIGURE_ERROR', 'FLOW_OVERFLOW', 'NOTES_OVERLAP', 'H_CLIP', 'TEXT_OFF_PAGE']);

export interface PaPublication {
  pages: HTMLElement[];
  warnings: PaWarning[];
  notices: string[];
  print: () => Promise<void>;
}

const strandedHeading = (pages: HTMLElement[]) =>
  pages.slice(0, -1).map((p) => [...p.querySelectorAll<HTMLElement>('.ed-flow > *:not(.ed-vj)')].pop()).find((el) => el?.matches('.ed-h1, .ed-h2, .ed-h3'));

/** 조판. 미리보기와 인쇄·PDF 는 여기서 돌려준 같은 쪽(pages)을 쓴다. 더 필요 없어졌으면 null */
export async function typeset(input: PaInput, host: HTMLElement, alive: () => boolean): Promise<PaPublication | null> {
  const engine = await loadPaperAtelier();
  const { doc, expect, notices } = await build(input, engine.model);
  if (!alive()) return null;
  let { pages, warnings } = await engine.render.render(doc, null);
  // 엔진이 짧은 마지막 쪽을 피하려고 본문만 넘기면 제목이 쪽 끝에 홀로 남는다 → 문서 모델의 쪽 나눔으로 제목도 함께 넘긴다
  for (let i = 0; i < 4 && alive(); i++) {
    const lone = strandedHeading(pages);
    const block = lone && doc.blocks.find((x) => `blk-${x.id}` === lone.id);
    if (!block || block.breakBefore) break;
    block.breakBefore = true;
    ({ pages, warnings } = await engine.render.render(doc, null));
  }
  if (!alive()) return null;
  decorate(pages, expect);
  host.replaceChildren(...pages);
  const all = [...warnings, ...engine.render.checkPages(pages)];
  const fatal = all.filter((w) => FATAL.has(w.code));
  if (fatal.length) throw new Error(`내용이 지면을 벗어나 출력을 멈췄습니다. 더 큰 용지를 골라 주세요. (${[...new Set(fatal.map((w) => w.code))].join(', ')})`);
  if (all.some((w) => w.code === 'LOW_DPI')) notices.push('해상도가 낮은 그림이 있어 인쇄하면 흐릴 수 있습니다.');
  return { pages, warnings: all, notices, print: async () => { await engine.render.printPages(pages, doc.page, { title: doc.title }); } };
}
