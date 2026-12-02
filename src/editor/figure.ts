/**
 * 연구 노트 그림(이미지 · 다이어그램) — 저장 형식 하나를 편집기 · 정제(sanitize) · 붙여넣기 · 인쇄가 함께 쓴다.
 *
 *   <figure data-bn-image data-img="<id>" data-align="center" data-width="50" data-w="800" data-h="600"
 *           data-kind="diagram" data-title data-caption data-alt data-source data-mermaid data-ext style="width: 50%">
 *     <img data-img="<id>" alt="…" width="800" height="600">
 *     <figcaption><b class="bn-fig-title">제목</b> <span class="bn-fig-cap">캡션</span> <span class="bn-fig-src">출처: …</span></figcaption>
 *   </figure>
 *
 * 값은 모두 data-* 에서만 읽고, 자식 요소는 그 값으로 새로 만든다 → 붙여넣은 문서의 다른 속성 · 요소는 남지 않는다.
 * img 에는 src 를 저장하지 않는다 (표시할 때 이 기기의 이미지 저장소에서 채움 — images.ts).
 * data-ext: 붙여넣은 문서의 외부 이미지 주소. 자동으로 접속하지 않고 자리 표시만 하며, 사용자가 ‘가져오기’ 를 누를 때만 받는다.
 */
export interface FigAttrs {
  id: string | null;
  ext: string | null;
  /** 본문 너비에 대한 % (5–100). null = 원본 크기(본문보다 크면 본문 너비) */
  width: number | null;
  align: 'left' | 'center' | 'right';
  w: number | null;
  h: number | null;
  kind: 'photo' | 'diagram' | 'image' | null;
  title: string;
  caption: string;
  alt: string;
  source: string;
  mermaid: string;
}
export const FIG_DEFAULTS: FigAttrs = { id: null, ext: null, width: null, align: 'center', w: null, h: null, kind: null, title: '', caption: '', alt: '', source: '', mermaid: '' };

const ID = /^[a-f0-9]{32}$/;
const txt = (v: string | null | undefined, max: number) => (v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
const one = (v: string | null | undefined, max: number) => txt(v, max).replace(/[\r\n\t]+/g, ' ').trim();
const int = (v: string | null | undefined, lo: number, hi: number) => {
  const n = Math.round(Number(v));
  return v != null && v !== '' && Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
export function safeExt(v: string | null | undefined): string | null {
  const s = (v ?? '').trim();
  if (s.length > 2000 || !/^https?:\/\/[^\s"'<>]+$/i.test(s)) return null;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

/** 요소의 data-* → 검증한 값 (그림이 아니거나 id · 외부 주소가 모두 없으면 null) */
export function readFigure(el: Element): FigAttrs | null {
  const g = (k: string) => el.getAttribute(`data-${k}`);
  const id = ID.test(g('img') ?? '') ? g('img') : null;
  const ext = id ? null : safeExt(g('ext'));
  if (!id && !ext) return null;
  const align = g('align');
  const kind = g('kind');
  return {
    id,
    ext,
    width: int(g('width'), 5, 100),
    align: align === 'left' || align === 'right' ? align : 'center',
    w: int(g('w'), 1, 20000),
    h: int(g('h'), 1, 20000),
    kind: kind === 'photo' || kind === 'diagram' || kind === 'image' ? kind : null,
    title: one(g('title'), 300),
    caption: one(g('caption'), 1000),
    alt: one(g('alt'), 1000),
    source: one(g('source'), 500),
    mermaid: txt(g('mermaid'), 20000).trim(),
  };
}

/** figure 의 data-* 속성 · 너비 style */
export function figureAttrs(a: FigAttrs): Record<string, string> {
  const o: Record<string, string> = { 'data-bn-image': '' };
  if (a.id) o['data-img'] = a.id;
  else if (a.ext) o['data-ext'] = a.ext;
  o['data-align'] = a.align;
  if (a.width) o['data-width'] = String(a.width);
  if (a.w) o['data-w'] = String(a.w);
  if (a.h) o['data-h'] = String(a.h);
  if (a.kind) o['data-kind'] = a.kind;
  for (const k of ['title', 'caption', 'alt', 'source', 'mermaid'] as const) if (a[k]) o[`data-${k}`] = a[k];
  const width = a.width ? `${a.width}%` : a.w ? `${a.w}px` : '';
  if (width) o.style = `width: ${width}`;
  return o;
}
export const figCaptionText = (a: Pick<FigAttrs, 'title' | 'caption' | 'source'>) => [a.title, a.caption, a.source ? `출처: ${a.source}` : ''].filter(Boolean).join(' ');

/** 새 DOM 으로 그림 만들기 (정제 · 붙여넣기) */
export function buildFigure(doc: Document, a: FigAttrs): HTMLElement {
  const fig = doc.createElement('figure');
  for (const [k, v] of Object.entries(figureAttrs(a))) fig.setAttribute(k, v);
  if (a.id) {
    const img = doc.createElement('img');
    img.setAttribute('data-img', a.id);
    img.setAttribute('alt', a.alt || a.title || a.caption || '');
    if (a.w && a.h) {
      img.setAttribute('width', String(a.w));
      img.setAttribute('height', String(a.h));
    }
    fig.appendChild(img);
  }
  if (a.title || a.caption || a.source) {
    const cap = doc.createElement('figcaption');
    const part = (tag: string, cls: string, t: string) => {
      if (!t) return;
      if (cap.childNodes.length) cap.appendChild(doc.createTextNode(' '));
      const e = doc.createElement(tag);
      e.className = cls;
      e.textContent = t;
      cap.appendChild(e);
    };
    part('b', 'bn-fig-title', a.title);
    part('span', 'bn-fig-cap', a.caption);
    part('span', 'bn-fig-src', a.source ? `출처: ${a.source}` : '');
    fig.appendChild(cap);
  }
  return fig;
}

/** 일반 텍스트(노트 body · 텍스트만 붙여넣기 · 검색)에 남길 한 줄 */
export function figurePlain(a: Pick<FigAttrs, 'title' | 'caption' | 'alt' | 'source' | 'kind' | 'ext'>): string {
  const head = a.kind === 'diagram' ? '[다이어그램]' : '[그림]';
  const body = [a.title, a.caption || (!a.title ? a.alt : ''), a.source ? `(출처: ${a.source})` : ''].filter(Boolean).join(' — ');
  return body ? `${head} ${body}` : a.ext ? `${head} ${a.ext}` : head;
}
