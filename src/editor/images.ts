/**
 * 연구 노트 이미지 — 저장 · 최적화 · 표시.
 *
 * 저장: 기존 IndexedDB(`bible-study-notes` v1)의 meta 저장소에 `img:<id>` 키로 둔다 → DB 버전·기존 저장 구조 그대로.
 *   - id 는 저장한 파일 내용의 SHA-256 앞 32자(16진) → 같은 이미지는 한 번만 저장된다 (중복 방지).
 *   - 노트 본문(rich HTML)에는 이미지 내용 대신 `<figure data-bn-image data-img="<id>">` 참조만 남긴다
 *     → 큰 Base64 문자열이 노트 기록에 들어가지 않는다 (동기화 기록 1MB 제한과도 무관).
 *   - 노트에서 이미지를 지워도 파일은 지우지 않는다 → 실행 취소 · 다시 실행 · 다른 노트의 같은 이미지가 항상 제자리에 돌아온다.
 *
 * 처리: 모든 이미지는 브라우저에서 한 번 그려(디코딩) 다시 저장한다.
 *   - 실제 그림 파일인지 확인 (확장자·MIME 을 믿지 않고 파일 머리 바이트 + 디코딩)
 *   - 사진의 위치(GPS) 등 메타데이터 제거 · 너무 큰 사진은 줄임 (긴 변 2400px)
 *   - 다이어그램·화면 캡처(PNG)는 무손실 PNG 그대로 (작은 글자 가독성), 긴 변 3200px 까지
 *   - SVG 는 정제한 뒤 이미지로만 그려(스크립트·외부 자원이 실행되지 않는 방식) PNG 로 바꾼다 — 2~3배 해상도
 */
import { getDB } from '../data/db';

export const IMG_PREFIX = 'img:';
export const IMG_ID = /^[a-f0-9]{32}$/;
export const IMG_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
/** 받아들이는 원본 크기 상한 (이보다 크면 거절) */
export const MAX_INPUT_BYTES = 30 * 1024 * 1024;
const MAX_SIDE_PHOTO = 2400;
const MAX_SIDE_LOSSLESS = 3200;
/** iOS Safari 캔버스 한도(약 1,670만 화소) 아래 */
const MAX_PIXELS = 16_000_000;

export interface StoredImage {
  blob: Blob;
  type: string;
  /** 표시 크기(CSS px) — 다이어그램은 고해상도로 저장하므로 화소 수보다 작다 */
  w: number;
  h: number;
  /** 저장한 파일의 화소 수 */
  pw: number;
  ph: number;
  size: number;
  kind: 'photo' | 'diagram' | 'image';
  createdAt: string;
}
export class ImageError extends Error {
  constructor(
    public code: 'type' | 'size' | 'decode' | 'quota' | 'svg' | 'fetch',
    message: string,
  ) {
    super(message);
  }
}
export const imageErrorText = (e: unknown) =>
  e instanceof ImageError
    ? e.message
    : (e as { name?: string })?.name === 'QuotaExceededError'
      ? '저장 공간이 부족해 이미지를 저장하지 못했습니다. 설정 → 백업 후 쓰지 않는 서재 원본 파일을 정리해 보세요.'
      : `이미지를 넣지 못했습니다 (${(e as Error)?.message ?? e})`;

// ── 파일 종류 확인 (머리 바이트) ──
export type Sniffed = 'png' | 'jpeg' | 'webp' | 'gif' | 'svg' | 'heic' | 'avif' | 'bmp' | null;
export async function sniff(blob: Blob): Promise<Sniffed> {
  const b = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  const s = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0x89 && s(1, 3) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp';
  if (s(0, 4) === 'GIF8') return 'gif';
  if (s(0, 2) === 'BM') return 'bmp';
  if (s(4, 4) === 'ftyp') {
    const brand = s(8, 4);
    if (/^(heic|heix|hevc|mif1|msf1|heif)$/.test(brand)) return 'heic';
    if (/^avi[fs]$/.test(brand)) return 'avif';
  }
  const head = new TextDecoder().decode(b).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  return null;
}

// ── 저장 ──
async function sha(blob: Blob): Promise<string> {
  try {
    const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
  } catch {
    // 보안 문맥이 아닌 곳(예: 사설 주소 http)에서는 해시를 못 쓴다 → 중복 방지 없이 임의 id
    return [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
}
/** 저장하고 id 를 돌려준다. 같은 내용이 이미 있으면 그대로 쓴다. 저장 공간 부족은 ImageError('quota') */
export async function saveImage(img: Omit<StoredImage, 'createdAt' | 'size'>): Promise<string> {
  const id = await sha(img.blob);
  const db = await getDB();
  if (await db.get('meta', IMG_PREFIX + id)) return id;
  try {
    await db.put('meta', { key: IMG_PREFIX + id, value: { ...img, size: img.blob.size, createdAt: new Date().toISOString() } satisfies StoredImage });
  } catch (e) {
    if ((e as { name?: string })?.name === 'QuotaExceededError') throw new ImageError('quota', imageErrorText(e));
    throw e;
  }
  return id;
}
export async function getImage(id: string): Promise<StoredImage | undefined> {
  if (!IMG_ID.test(id)) return undefined;
  return (await (await getDB()).get('meta', IMG_PREFIX + id))?.value as StoredImage | undefined;
}
/** 백업용: 모든 이미지 */
export async function getAllImages(): Promise<{ id: string; value: StoredImage }[]> {
  const rows = await (await getDB()).getAll('meta', IDBKeyRange.bound(IMG_PREFIX, `${IMG_PREFIX}￿`));
  return rows.map((r) => ({ id: String(r.key).slice(IMG_PREFIX.length), value: r.value as StoredImage }));
}
export async function imageStats(): Promise<{ count: number; bytes: number }> {
  const all = await getAllImages();
  return { count: all.length, bytes: all.reduce((n, x) => n + (x.value.size || x.value.blob?.size || 0), 0) };
}

// ── 표시용 주소 (이 창에서만 쓰는 blob: 주소, 한 번 만들면 재사용) ──
const urls = new Map<string, Promise<string | null>>();
export function imageUrl(id: string): Promise<string | null> {
  let u = urls.get(id);
  if (!u) {
    u = getImage(id).then((r) => (r?.blob ? URL.createObjectURL(r.blob) : null)).catch(() => null);
    urls.set(id, u);
    // 없는 이미지는 나중에(백업 복원 등) 생길 수 있으므로 기억하지 않는다
    void u.then((x) => !x && urls.delete(id));
  }
  return u;
}

/**
 * 문서 안의 `img[data-img]` 에 실제 이미지를 채운다 (편집기 · 주석 모드 · 설교 자료함 · 강단 보기 · 인쇄 공통).
 * 저장된 HTML 에는 src 가 없다 → 외부 주소를 불러올 길이 없다. 이 기기에 파일이 없으면 figure 에 ‘없음’ 표시.
 */
/**
 * 이 기기에 없는 그림의 이유 (클라우드 그림 동기화가 알려 줌 — 받는 중 · 꺼짐 · 실패 이유). 없으면 기본 ‘이 기기에 없음’ 안내.
 * 표시 문구만 figure 의 data-why 로 (그림 내용 · 외부 주소는 없음).
 */
let missingWhy: ((id: string) => Promise<string | null>) | null = null;
export function setMissingReason(fn: typeof missingWhy) {
  missingWhy = fn;
}
function hydrate(img: HTMLImageElement) {
  const id = img.getAttribute('data-img') ?? '';
  if (img.dataset.bnState === id) return;
  img.dataset.bnState = id;
  const fig = img.closest('figure');
  fig?.classList.remove('bn-missing');
  void imageUrl(id).then(async (u) => {
    if (img.getAttribute('data-img') !== id) return;
    if (u) {
      img.src = u;
      fig?.removeAttribute('data-why');
      return;
    }
    fig?.classList.add('bn-missing');
    const why = missingWhy ? await missingWhy(id).catch(() => null) : null;
    if (img.getAttribute('data-img') !== id || !fig) return;
    if (why) fig.setAttribute('data-why', why);
    else fig.removeAttribute('data-why');
  });
}
/** 그림 동기화가 그림을 받았거나 상태가 바뀜 → 없음 표시인 그림만 다시 확인 */
function recheckMissing() {
  document.querySelectorAll<HTMLImageElement>('figure.bn-missing img[data-img], img[data-img]:not([src])').forEach((img) => {
    delete img.dataset.bnState;
    hydrate(img);
  });
}
function hydrateIn(root: ParentNode) {
  root.querySelectorAll<HTMLImageElement>('img[data-img]').forEach(hydrate);
}
let installed = false;
export function installImageHydrator() {
  if (installed || typeof MutationObserver === 'undefined') return;
  installed = true;
  hydrateIn(document);
  addEventListener('bn-images-changed', recheckMissing);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') {
        if (m.target instanceof HTMLImageElement) hydrate(m.target);
        continue;
      }
      m.addedNodes.forEach((n) => {
        if (n instanceof HTMLImageElement && n.hasAttribute('data-img')) hydrate(n);
        else if (n instanceof Element) hydrateIn(n);
      });
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-img'] });
  // 편집기 밖(주석 모드 · 자료함 · 강단 보기)의 이미지는 눌러서 크게 보기
  document.addEventListener('click', (e) => {
    const img = (e.target as Element | null)?.closest?.('figure[data-bn-image] img') as HTMLImageElement | null;
    if (!img || img.closest('.ProseMirror') || !img.src) return;
    const fig = img.closest('figure')!;
    openLightbox(img.src, img.alt, fig.querySelector('figcaption')?.textContent ?? '');
  });
}
/** 인쇄 전에: 영역 안의 이미지가 모두 그려질 때까지 (없는 이미지는 건너뜀, 최대 timeout) */
export async function whenImagesReady(root: ParentNode | null, timeout = 4000) {
  if (!root) return;
  hydrateIn(root);
  const imgs = [...root.querySelectorAll<HTMLImageElement>('img[data-img]')];
  if (!imgs.length) return;
  const one = async (img: HTMLImageElement) => {
    const u = await imageUrl(img.getAttribute('data-img') ?? '');
    if (!u) return;
    if (!img.src) img.src = u;
    if (!img.complete) await new Promise((r) => (img.addEventListener('load', r, { once: true }), img.addEventListener('error', r, { once: true })));
    await img.decode?.().catch(() => {});
  };
  await Promise.race([Promise.all(imgs.map(one)), new Promise((r) => setTimeout(r, timeout))]);
}

// ── 크게 보기 ──
export function openLightbox(src: string, alt = '', caption = '') {
  document.querySelector('.bn-lightbox')?.remove();
  const box = document.createElement('div');
  box.className = 'bn-lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', '이미지 크게 보기');
  const img = document.createElement('img');
  img.src = src;
  img.alt = alt;
  const bar = document.createElement('div');
  bar.className = 'bn-lightbox-bar';
  const cap = document.createElement('span');
  cap.textContent = caption || alt;
  const zoom = document.createElement('button');
  zoom.type = 'button';
  zoom.textContent = '원본 크기';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '닫기';
  close.setAttribute('aria-label', '크게 보기 닫기');
  bar.append(cap, zoom, close);
  box.append(img, bar);
  const prev = document.activeElement as HTMLElement | null;
  const done = () => {
    box.remove();
    document.removeEventListener('keydown', key, true);
    prev?.focus?.();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      done();
    }
  };
  zoom.onclick = () => {
    const on = box.classList.toggle('actual');
    zoom.textContent = on ? '화면에 맞추기' : '원본 크기';
  };
  img.onclick = () => zoom.click();
  close.onclick = done;
  box.onclick = (e) => e.target === box && done();
  document.addEventListener('keydown', key, true);
  document.body.append(box);
  close.focus();
}

// ── 그리기 · 다시 저장 ──
function loadImg(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img
    .decode()
    .then(() => img)
    .catch(() => {
      throw new ImageError('decode', '이미지를 읽을 수 없습니다 — 손상되었거나 이 브라우저가 지원하지 않는 형식입니다.');
    })
    .finally(() => setTimeout(() => URL.revokeObjectURL(url), 0));
}
function toBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new ImageError('decode', '이미지를 저장 형식으로 바꾸지 못했습니다.'))), type, q));
}
function fit(w: number, h: number, maxSide: number) {
  let s = Math.min(1, maxSide / Math.max(w, h));
  if (w * h * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (w * h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}
async function draw(img: HTMLImageElement | ImageBitmap, w: number, h: number, bg?: string) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  return c;
}

/**
 * 그림 파일(붙여넣기 · 파일 선택 · 끌어 놓기 · 문서 속 data: 그림) → 저장. 돌려주는 값은 노드 속성에 쓸 정보.
 */
export async function importImage(blob: Blob, hint: { kind?: StoredImage['kind'] } = {}): Promise<{ id: string; w: number; h: number; kind: StoredImage['kind'] }> {
  if (blob.size > MAX_INPUT_BYTES) throw new ImageError('size', `이미지가 너무 큽니다 (${(blob.size / 1048576).toFixed(1)}MB, 최대 ${MAX_INPUT_BYTES / 1048576}MB).`);
  const t = await sniff(blob);
  if (!t) throw new ImageError('type', '지원하지 않는 파일입니다 — PNG · JPG · WebP · GIF · SVG 이미지만 넣을 수 있습니다.');
  if (t === 'svg') return importSvg(await blob.text(), hint.kind);
  // HEIC · AVIF · BMP: 이 브라우저가 읽을 수 있으면 받아서 JPEG/PNG 로 바꾼다
  const img = await loadImg(blob.type ? blob : new Blob([blob], { type: `image/${t}` }));
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) throw new ImageError('decode', '이미지 크기를 읽을 수 없습니다.');
  const lossless = t === 'png' || t === 'gif' || t === 'bmp';
  const { w, h } = fit(nw, nh, lossless ? MAX_SIDE_LOSSLESS : MAX_SIDE_PHOTO);
  let out: Blob;
  if (lossless) {
    out = await toBlob(await draw(img, w, h), 'image/png');
    // 사진을 PNG 로 받은 경우처럼 너무 크면 손실 압축 (흰 바탕)
    if (out.size > 4 * 1024 * 1024) out = await toBlob(await draw(img, w, h, '#ffffff'), 'image/jpeg', 0.92);
  } else if (t === 'webp') {
    out = await toBlob(await draw(img, w, h), 'image/webp', 0.9);
    if (out.type !== 'image/webp') out = await toBlob(await draw(img, w, h), 'image/png');
  } else {
    out = await toBlob(await draw(img, w, h, '#ffffff'), 'image/jpeg', 0.9);
  }
  const kind = hint.kind ?? (lossless ? 'image' : 'photo');
  const id = await saveImage({ blob: out, type: out.type, w, h, pw: w, ph: h, kind });
  return { id, w, h, kind };
}

// ── SVG: 정제 → 이미지로 그리기 → PNG ──
const SVG_NS = 'http://www.w3.org/2000/svg';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_OK = new Set(
  'svg g path rect circle ellipse line polyline polygon text tspan textPath defs marker style linearGradient radialGradient stop clipPath mask pattern title desc use symbol switch foreignObject'.split(' '),
);
/** foreignObject 안에서 허용하는 HTML (Mermaid 글자 칸) */
const HTML_OK = new Set('div span p br b strong i em u s sub sup code small'.split(' '));
const BAD_CSS = /@import|url\s*\(\s*(?!['"]?#)|expression\s*\(|javascript:|-moz-binding|behavior\s*:/i;

/**
 * SVG 정제: 허용한 도형·글자 요소만, 이벤트 속성(on…)·스크립트·외부 주소(href)·위험한 CSS 제거.
 * 결과는 이미지로만 그린다(<img> 로 그린 SVG 는 스크립트를 실행하지 않고 외부 자원도 받지 않는다) — 이중 방어.
 */
export function sanitizeSvg(src: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(src, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    // HTML 안에서 꺼낸 SVG 는 XML 규칙에 안 맞을 수 있다 → HTML 로 읽어 다시 XML 로
    const h = new DOMParser().parseFromString(`<body>${src}</body>`, 'text/html').querySelector('svg');
    if (!h) throw new ImageError('svg', 'SVG 를 읽을 수 없습니다.');
    return sanitizeSvg(new XMLSerializer().serializeToString(h));
  }
  const clean = (el: Element, inHtml: boolean) => {
    for (const c of [...el.children]) {
      const name = c.localName;
      const html = inHtml || c.namespaceURI === XHTML_NS;
      if (html ? !HTML_OK.has(name.toLowerCase()) : !SVG_OK.has(name)) {
        // 모르는 요소 — 글자를 담은 HTML 은 글자만 남기고, 나머지(script·image·a·iframe·animate…)는 통째로
        if (html && c.textContent?.trim() && !/^(script|style|iframe|object|embed|img|video|audio|link|meta|form|input|button|textarea|select)$/i.test(name)) {
          c.replaceWith(doc.createTextNode(c.textContent));
        } else c.remove();
        continue;
      }
      for (const a of [...c.attributes]) {
        const n = a.name.toLowerCase();
        const v = a.value;
        if (n.startsWith('on') || n === 'src' || n === 'srcset' || n === 'xml:base') c.removeAttribute(a.name);
        else if ((n === 'href' || n === 'xlink:href') && !/^#[\w:.-]+$/.test(v.trim())) c.removeAttribute(a.name);
        else if (n === 'style' && BAD_CSS.test(v)) c.removeAttribute(a.name);
        else if (/url\s*\(/i.test(v) && !/^url\(\s*['"]?#[\w:.-]+['"]?\s*\)$/i.test(v.trim())) c.removeAttribute(a.name);
      }
      if (name === 'style') {
        // 규칙 단위로 위험한 것만 뺀다 (Mermaid 색·선 모양은 남김)
        c.textContent = (c.textContent ?? '').replace(/@import[^;]*;?/gi, '').replace(/[^{}]*\{[^{}]*\}/g, (rule) => (BAD_CSS.test(rule) ? '' : rule));
        continue;
      }
      clean(c, html || name === 'foreignObject');
    }
  };
  for (const a of [...root.attributes]) if (a.name.toLowerCase().startsWith('on') || (a.name === 'style' && BAD_CSS.test(a.value))) root.removeAttribute(a.name);
  clean(root, false);
  return root as unknown as SVGSVGElement;
}

/** 다이어그램의 글자(노드 이름 등)를 나온 순서대로 — 대체 텍스트 · 텍스트만 붙여넣기 · 검색에 쓴다 */
export function svgLabels(svg: Element): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (t: string | null | undefined) => {
    const s = (t ?? '').replace(/\s+/g, ' ').trim();
    if (s && !seen.has(s)) (seen.add(s), out.push(s));
  };
  svg.querySelectorAll('text, foreignObject').forEach((el) => {
    if (el.localName === 'text' && el.closest('foreignObject')) return;
    if (el.localName === 'text' && el.querySelector('tspan')) {
      // 여러 줄 글자(tspan 줄)는 띄어 한 이름으로
      add([...el.querySelectorAll(':scope > tspan')].map((t) => t.textContent).join(' ') || el.textContent);
    } else add(el.textContent);
  });
  return out;
}

/**
 * foreignObject(HTML 글자 칸)는 캔버스를 ‘오염’ 시켜 PNG 로 저장할 수 없다 → 같은 자리에 SVG 글자로 바꾼다.
 * (글자 · 줄바꿈은 그대로, 칸 가운데 정렬)
 */
function foreignToText(svg: SVGSVGElement) {
  const doc = svg.ownerDocument;
  svg.querySelectorAll('foreignObject').forEach((fo) => {
    const w = Number(fo.getAttribute('width')) || 0;
    const h = Number(fo.getAttribute('height')) || 0;
    const x = Number(fo.getAttribute('x')) || 0;
    const y = Number(fo.getAttribute('y')) || 0;
    // 줄 나누기: <br> · 블록 요소
    const lines: string[] = [];
    let cur = '';
    const walk = (n: Node) => {
      if (n.nodeType === 3) cur += n.nodeValue;
      else if (n.nodeType === 1) {
        const tag = (n as Element).localName.toLowerCase();
        if (tag === 'br') (lines.push(cur), (cur = ''));
        else {
          const block = tag === 'div' || tag === 'p';
          if (block && cur.trim()) (lines.push(cur), (cur = ''));
          n.childNodes.forEach(walk);
          if (block && cur.trim()) (lines.push(cur), (cur = ''));
        }
      }
    };
    fo.childNodes.forEach(walk);
    if (cur.trim()) lines.push(cur);
    const clean = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!clean.length) {
      fo.remove();
      return;
    }
    const color = (fo.querySelector('[style*="color"]') as HTMLElement | null)?.style?.color;
    const t = doc.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', String(x + w / 2));
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.setAttribute('class', 'bn-fo-label');
    if (color) t.setAttribute('fill', color);
    const lh = 1.25;
    clean.forEach((line, i) => {
      const ts = doc.createElementNS(SVG_NS, 'tspan');
      ts.setAttribute('x', String(x + w / 2));
      ts.setAttribute('y', String(y + h / 2));
      ts.setAttribute('dy', `${(i - (clean.length - 1) / 2) * lh}em`);
      ts.textContent = line;
      t.appendChild(ts);
    });
    fo.replaceWith(t);
  });
}

/** SVG 의 그릴 크기 (viewBox 우선 — Mermaid 는 width="100%" + max-width 로 준다) */
function svgSize(svg: SVGSVGElement): { w: number; h: number; vb: number[] | null } {
  const vb = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const okVb = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? vb : null;
  const px = (v: string | null) => (v && /^\s*[\d.]+\s*(px)?\s*$/.test(v) ? parseFloat(v) : 0);
  const maxW = /max-width:\s*([\d.]+)px/.exec(svg.getAttribute('style') ?? '')?.[1];
  let w = px(svg.getAttribute('width')) || (maxW ? parseFloat(maxW) : 0) || okVb?.[2] || 0;
  let h = px(svg.getAttribute('height')) || (okVb && w ? (w * okVb[3]) / okVb[2] : 0) || okVb?.[3] || 0;
  if (!w || !h) {
    w = w || 300;
    h = h || 150;
  }
  return { w, h, vb: okVb };
}

/** 정제한 SVG 문자열 → PNG 저장. 다이어그램 글자가 인쇄에서도 또렷하도록 2~3배로 그린다 */
export async function importSvg(src: string, kind: StoredImage['kind'] = 'diagram'): Promise<{ id: string; w: number; h: number; kind: StoredImage['kind']; labels: string[] }> {
  const svg = sanitizeSvg(src);
  const labels = svgLabels(svg);
  foreignToText(svg);
  const { w, h, vb } = svgSize(svg);
  if (w > 20000 || h > 20000) throw new ImageError('svg', 'SVG 크기가 너무 큽니다.');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  if (!vb) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.removeAttribute('style');
  const text = new XMLSerializer().serializeToString(svg);
  const img = await loadImg(new Blob([text], { type: 'image/svg+xml' }));
  const scale = Math.max(1, Math.min(3, 2400 / Math.max(w, h)));
  const size = fit(w * scale, h * scale, MAX_SIDE_LOSSLESS);
  // 투명 바탕은 어두운 화면 · 인쇄에서 선이 사라질 수 있어 흰 바탕으로 굽는다
  const c = await draw(img, size.w, size.h, '#ffffff');
  const out = await toBlob(c, 'image/png');
  const dw = Math.round(w);
  const dh = Math.round(h);
  const id = await saveImage({ blob: out, type: 'image/png', w: dw, h: dh, pw: size.w, ph: size.h, kind });
  return { id, w: dw, h: dh, kind, labels };
}

/** data: 주소 → Blob (그림 형식만) */
export function dataUrlToBlob(u: string): Blob | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i.exec(u.trim());
  if (m) {
    try {
      const bin = atob(m[2].replace(/\s+/g, ''));
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: m[1].toLowerCase().replace('jpg', 'jpeg') });
    } catch {
      return null;
    }
  }
  const t = /^data:image\/svg\+xml(?:;charset=[\w-]+)?,(.*)$/is.exec(u.trim());
  if (t) {
    try {
      return new Blob([decodeURIComponent(t[1])], { type: 'image/svg+xml' });
    } catch {
      return null;
    }
  }
  return null;
}

/** 저장한 이미지를 PNG 로 (시스템 클립보드 복사용 — 클립보드는 PNG 만 받는 브라우저가 많다) */
export async function imageAsPng(id: string): Promise<Blob | null> {
  const r = await getImage(id);
  if (!r) return null;
  if (r.type === 'image/png') return r.blob;
  const img = await loadImg(r.blob);
  return toBlob(await draw(img, img.naturalWidth, img.naturalHeight), 'image/png');
}
/** 내보내기(HTML 파일)용 data: 주소 */
export async function imageDataUrl(id: string): Promise<string | null> {
  const r = await getImage(id);
  if (!r) return null;
  return new Promise((res) => {
    const f = new FileReader();
    f.onload = () => res(String(f.result));
    f.onerror = () => res(null);
    f.readAsDataURL(r.blob);
  });
}
