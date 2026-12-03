/**
 * 붙여넣은 문서 속 그림 · 다이어그램 처리 (paste.ts 의 서식 정리 앞 단계).
 *
 * 순서 (복사한 자료에서 가장 원본에 가까운 것부터):
 *  1. 클립보드에 실제 그림 파일이 있으면 그것 (RichEditor 에서 먼저 확인)
 *  2. 렌더링된 SVG(예: ChatGPT 의 Mermaid 그림) → 정제 후 PNG 로 굽기, 글자는 대체 텍스트로
 *  3. data: 그림 → 저장 · 외부 주소 그림 → 자동으로 받지 않고 자리 표시(사용자가 ‘가져오기’ 를 누를 때만)
 *  4. 렌더링된 그림이 없고 Mermaid 원본 코드가 있으면 → 이 기기에서 그리기 (원본 코드는 그림에 함께 보존).
 *     그리지 못하면 코드 블록 그대로 두고 알린다. Mermaid 가 아닌 코드 블록은 손대지 않는다.
 *  5. 렌더링용 CSS · 스크립트 · 웹페이지 장식은 본문에 남기지 않는다.
 */
import { buildFigure, FIG_DEFAULTS, safeExt, type FigAttrs } from './figure';
import { dataUrlToBlob, importImage, importSvg, imageErrorText } from './images';
import { looksMermaid, renderMermaid } from './mermaid';

/**
 * 렌더링용 CSS 가 글자로 새어 나온 부분 지우기.
 * 일부 복사 방식(웹페이지의 textContent 등)은 SVG 안 <style> 의 내용을 글자로 함께 넣는다:
 *   #mermaid-123{font-family:…;fill:#333;}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}…
 * 규칙 3개 이상이 이어지고 그림용 속성(fill · stroke · font-family · #mermaid · @keyframes)이 보일 때만 지운다.
 * 코드 블록(``` … ```) 안의 글자는 건드리지 않는다 (연구용 CSS 예시 보존).
 */
// 선택자는 한 줄 안에서만 (앞 문장의 마침표 · 줄바꿈을 함께 지우지 않게)
const RULE = String.raw`(?:@[\w-]+[^{};\n]*\{(?:[^{}]|\{[^{}]*\})*\}|[#.:\w*\[][#.:\w\[\]="'>~+*, \t()-]{0,400}\{[^{}]*\})`;
const CSS_RUN = new RegExp(String.raw`(?:${RULE}\s*){3,}`, 'g');
const CSS_HINT = /fill\s*:|stroke|font-family\s*:|#mermaid|@keyframes|marker/i;
export function stripLeakedCss(text: string): string {
  if (!text || !text.includes('{')) return text;
  const parts = text.split(/(^\s*```[^\n]*\n[\s\S]*?^\s*```\s*$)/m);
  return parts
    .map((p, i) =>
      i % 2
        ? p
        : p.replace(CSS_RUN, (m, off: number) => {
            if (!(CSS_HINT.test(m) && m.length > 80)) return m;
            // 문장 끝 마침표가 클래스 선택자(.edgePaths)처럼 보여 함께 잡힌 경우: 마침표는 남긴다
            return m.startsWith('.') && off > 0 && /[\p{L}\p{N})\]”’"']/u.test(p[off - 1]) ? '.' : '';
          }),
    )
    .join('')
    .replace(/\n{3,}/g, '\n\n');
}
export const hasLeakedCss = (text: string) => stripLeakedCss(text) !== text || diagramCssRuns(text).length > 0;

/**
 * 다이어그램(Mermaid 계열) 렌더링 CSS 덩어리 찾기 — 그림 id 로 시작하는 규칙이 3개 이상 이어지는 곳.
 *   #chatgpt-mermaid-«r5»{font-family:var(--mermaid-font-family);…}#chatgpt-mermaid-«r5» .edgePaths .flowchart-link{stroke:rgb(143,143,143);…}…
 * Mermaid 는 모든 규칙 앞에 그 그림의 id 를 붙이므로(사이사이 @keyframes · :root), 같은 id 로 시작하는 규칙만 이어 붙인다 →
 * 앞뒤 문장 · 다른 글자를 함께 지우지 않는다. id 모양(숫자 · ‘«r5»’ · ‘:r5:’)이나 줄바꿈 · 들여쓰기와 무관.
 * 코드 블록(``` … ```) 안은 찾지 않는다.
 */
const ANCHOR = /#([^\s{};,#>~+()[\]"']{1,120})\s*\{/g;
const CJK = /[ᄀ-ᇿ㄰-㆏가-힯一-鿿]/;
const DIAGRAM_HINT = /fill\s*:|stroke|font-family|--mermaid|marker|edgePath|flowchart|cluster|@keyframes/i;
function ruleEnd(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length && i - open < 20000; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i + 1;
  }
  return -1;
}
export function diagramCssRuns(text: string): { start: number; end: number }[] {
  const runs: { start: number; end: number }[] = [];
  if (!text || !text.includes('{')) return runs;
  const fences: [number, number][] = [];
  for (const m of text.matchAll(/^\s*```[^\n]*\n[\s\S]*?^\s*```\s*$/gm)) fences.push([m.index!, m.index! + m[0].length]);
  const inFence = (i: number) => fences.some(([a, b]) => i >= a && i < b);
  ANCHOR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ANCHOR.exec(text))) {
    const start = m.index;
    if (inFence(start) || (runs.length && start < runs[runs.length - 1].end)) continue;
    const id = `#${m[1]}`;
    let pos = start;
    let rules = 0;
    for (;;) {
      const ws = /^\s*/.exec(text.slice(pos, pos + 200))![0].length;
      const at = pos + ws;
      const rest = text.slice(at, at + 1);
      if (!(text.startsWith(id, at) || rest === '@' || text.startsWith(':root', at))) break;
      const open = text.indexOf('{', at);
      if (open < 0 || open - at > 800) break;
      const sel = text.slice(at, open);
      if (/[{};]/.test(sel) || CJK.test(sel)) break;
      const end = ruleEnd(text, open);
      if (end < 0) break;
      rules++;
      pos = end;
    }
    if (rules >= 3 && DIAGRAM_HINT.test(text.slice(start, pos))) {
      runs.push({ start, end: pos });
      ANCHOR.lastIndex = pos;
    }
  }
  return runs;
}
export const hasDiagramCss = (text: string) => diagramCssRuns(text).length > 0;

/**
 * 글자로 새어 나온 다이어그램 CSS 와 그 뒤에 붙은 그림 글자(노드 이름)를 정리한다.
 *  - 그림이 따로 들어온 경우(SVG · Mermaid 코드에서 그림을 만든 경우): CSS 와 같은 줄의 그림 글자를 모두 뺀다 (본문에 두 번 들어가지 않게)
 *  - 그림이 없는 경우: 조용히 지우지 않고 안내 한 줄로 바꾼다 (그림 글자는 안내 안에 보존)
 * 돌려주는 removed = 정리한 다이어그램 수
 */
export function cleanDiagramText(text: string, diagramPresent: boolean, known: string[] = []): { text: string; removed: number } {
  const runs = diagramCssRuns(text);
  if (!runs.length) return { text: stripLeakedCss(text), removed: 0 };
  // 그림에서 읽은 글자(노드 · 참여자 · 연결 글자) — 긴 것부터 (SVG 의 textContent 는 CSS 앞뒤에 이 글자들이 이어 붙는다:
  // 흐름도는 CSS 뒤, 순서도는 참여자 이름이 CSS 앞)
  const labels = [...new Set(known.map((k) => k.trim()).filter((k) => k.length > 0 && k.length < 300))].sort((a, b) => b.length - a.length);
  // 그림 글자 묶음은 그 줄을 끝까지 채운다 (글자 사이 줄바꿈 없음) — 남은 줄에 다른 글자가 있으면 그것은 본문 문장이므로 건드리지 않는다
  const restOfLineEmpty = (i: number, lim: number) => /^[^\S\n]*(\n|$)/.test(text.slice(i, lim));
  const lineStartBefore = (i: number, lim: number) => /(^|\n)[^\S\n]*$/.test(text.slice(lim, i));
  const eatFwd = (from: number, lim: number) => {
    let i = from;
    let best = from;
    for (let hop = 0; i < lim; hop++) {
      const ws = (hop === 0 ? /^\s*/ : /^[^\S\n]*/).exec(text.slice(i, lim))![0].length;
      const l = labels.find((x) => text.startsWith(x, i + ws) && i + ws + x.length <= lim);
      if (!l) break;
      i += ws + l.length;
      if (restOfLineEmpty(i, lim)) best = i;
    }
    return best;
  };
  const eatBack = (from: number, lim: number) => {
    let i = from;
    let best = from;
    for (let hop = 0; i > lim; hop++) {
      const ws = (hop === 0 ? /\s*$/ : /[^\S\n]*$/).exec(text.slice(lim, i))![0].length;
      const l = labels.find((x) => text.slice(0, i - ws).endsWith(x) && i - ws - x.length >= lim);
      if (!l) break;
      i -= ws + l.length;
      if (lineStartBefore(i, lim)) best = i;
    }
    return best;
  };
  let out = '';
  let last = 0;
  runs.forEach((r, k) => {
    const nextRun = runs[k + 1]?.start ?? text.length;
    let start = r.start;
    let end: number;
    if (labels.length) {
      start = eatBack(r.start, last);
      end = eatFwd(r.end, nextRun);
    } else {
      // 그림 글자를 모르면: CSS 바로 뒤에서 그 줄 끝까지 · CSS 바로 앞에 띄어쓰기 · 문장 부호 없이 붙은 글자(순서도 참여자)를 그림 글자로 본다
      const nl = text.indexOf('\n', r.end);
      end = Math.min(nl < 0 ? text.length : nl, nextRun, r.end + 2000);
      const pre = /(^|\n)([^\s.!?。…:;,()]{1,200})$/.exec(text.slice(last, r.start));
      if (pre) start = r.start - pre[2].length;
    }
    out += text.slice(last, start);
    if (!diagramPresent) {
      const shown = (text.slice(start, r.start) + ' ' + text.slice(r.end, end)).replace(/\s+/g, ' ').trim();
      out += `[다이어그램을 그림으로 가져오지 못함 — 클립보드에 그림 정보가 없음${shown ? ` · 그림 글자: ${shown.slice(0, 300)}` : ''}]`;
    }
    last = end;
  });
  out += text.slice(last);
  return { text: stripLeakedCss(out), removed: runs.length };
}

const MERMAID_FENCE = /^\s*```\s*mermaid\b/im;
/** 그림 처리가 필요한 붙여넣기인지 (아니면 지금까지처럼 바로 붙여넣는다) */
export function needsMedia(html: string, text: string): boolean {
  if (html && /<(svg|img|picture)\b/i.test(html)) return true;
  // 그림(svg) 없이 렌더링 CSS 가 글자로만 들어온 HTML (웹페이지 복사 처리기가 그림을 글자로 바꾼 경우) — 정리 단계를 꼭 거친다
  if (html && /#[^\s{]+\s*\{/.test(html) && hasDiagramCss(new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '')) return true;
  if (html && /language-mermaid|class="[^"]*\bmermaid\b/i.test(html)) return true;
  if (html && /<pre\b/i.test(html)) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if ([...doc.querySelectorAll('pre')].some((p) => looksMermaid(p.textContent))) return true;
  }
  return !html && MERMAID_FENCE.test(text);
}

export interface Prepared {
  html: string;
  /** 붙여넣기 단추 줄에 보일 알림 */
  notes: string[];
  diagrams: number;
  images: number;
  ext: number;
  mermaid: number;
  /** Mermaid 코드를 그림으로 바꿨는지 (코드로 되돌리기 단추) */
  mermaidRendered: boolean;
  /** 글자로 새어 나와 정리한 다이어그램 CSS 덩어리 수 */
  leaked: number;
}

/** <style> 을 잃은 Mermaid 그림의 기본 모양 (무채색 · 흰 칸 · 회색 선 · 진한 글자) */
function fallbackStyle(doc: Document, id: string): Element {
  const sc = id ? `#${CSS.escape(id)} ` : '';
  const rules = [
    '.node rect,.node circle,.node ellipse,.node polygon,.node path,rect.actor,.actor{fill:#f6f6f8;stroke:#8f8f8f;stroke-width:1px}',
    '.cluster rect{fill:#fafafa;stroke:#b5b5b5;stroke-width:1px}',
    '.flowchart-link,.edgePath .path,.relation,.messageLine0,.messageLine1{stroke:#7a7a7a;stroke-width:1.5px;fill:none}',
    '.flowchart-link.edge-pattern-dotted,.messageLine1{stroke-dasharray:3,3}',
    'marker path,.arrowMarkerPath,.arrowheadPath,#arrowhead path{fill:#7a7a7a;stroke:#7a7a7a}',
    '.edgeLabel,.edgeLabel rect,.labelBkg{fill:#ffffff;background-color:#ffffff}',
    'text,.label,.nodeLabel,.edgeLabel,.messageText,.actor tspan{fill:#2a2a2a;color:#2a2a2a;font-family:sans-serif}',
  ];
  const st = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
  st.textContent = rules.map((r) => r.replace(/(^|,)([^,{]+)(?=[,{])/g, (_m, sep: string, sel: string) => `${sep}${sc}${sel.trim()}`)).join('');
  return st;
}
const fig = (doc: Document, a: Partial<FigAttrs>) => buildFigure(doc, { ...FIG_DEFAULTS, ...a });
/** 그림을 문단 · 글자 요소 안에서 꺼내, 그 그림만 담고 있던 가장 바깥 요소 자리에 둔다 (pre · p · span 안에 갇히지 않게) */
function placeFor(el: Element): Element {
  let at: Element = el;
  const own = (el.textContent ?? '').replace(/\s+/g, '');
  while (at.parentElement && at.parentElement.tagName !== 'BODY' && !/^(LI|TD|TH|BLOCKQUOTE)$/.test(at.parentElement.tagName)) {
    const p = at.parentElement;
    if ((p.textContent ?? '').replace(/\s+/g, '') !== own || p.querySelectorAll('svg, img').length > 1) break;
    at = p;
  }
  return at;
}
function putFigure(el: Element, f: HTMLElement) {
  const at = placeFor(el);
  if (at === el && el.parentElement && /^(P|SPAN|A|B|STRONG|EM|I|FONT|PRE|CODE|H[1-6])$/.test(el.parentElement.tagName)) {
    // 글자와 섞인 그림: 그 문단 뒤에 둔다 (편집기 그림은 문단 사이에 놓이는 블록)
    let blk: Element = el.parentElement;
    while (blk.parentElement && blk.parentElement.tagName !== 'BODY' && /^(SPAN|A|B|STRONG|EM|I|FONT|CODE)$/.test(blk.tagName)) blk = blk.parentElement;
    blk.after(f);
    el.remove();
  } else at.replaceWith(f);
}
/**
 * 원본 문서의 `<figure><img|svg><figcaption>` → 그림 캡션.
 * 그림이 하나뿐인 figure 의 캡션 글자를 그림 캡션으로 옮기고 원래 자리에서는 뺀다 (글자를 두 번 두지 않음 · 없으면 '').
 */
function takeCaption(el: Element): string {
  const f = el.closest('figure:not([data-bn-image])');
  const c = f?.querySelector(':scope > figcaption');
  if (!f || !c || f.querySelectorAll('img, svg').length - f.querySelectorAll('svg img, svg svg').length !== 1) return '';
  const t = (c.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  c.remove();
  return t;
}
const isIcon = (el: Element) => {
  const n = (v: string | null) => parseFloat(v ?? '') || 0;
  const w = n(el.getAttribute('width'));
  const h = n(el.getAttribute('height'));
  if (el.closest('button, [role="button"], nav, header, footer, [aria-hidden="true"]')) return true;
  if ((w && w <= 32 && (!h || h <= 32)) || (h && h <= 32 && !w)) return true;
  const vb = (el.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  return el.tagName.toLowerCase() === 'svg' && vb.length === 4 && vb[2] <= 32 && vb[3] <= 32;
};

/**
 * 클립보드 HTML → 그림을 저장하고 `<figure data-bn-image>` 로 바꾼 HTML.
 * renderMermaid=false: Mermaid 코드 블록을 코드 그대로 둔다 (사용자가 ‘코드로 두기’ 를 고른 경우)
 */
export async function prepareMedia(html: string, opts: { renderMermaid: boolean }): Promise<Prepared> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = doc.body;
  const out: Prepared = { html: '', notes: [], diagrams: 0, images: 0, ext: 0, mermaid: 0, mermaidRendered: false, leaked: 0 };
  let failed = 0;
  let blobs = 0;
  /** 넣은 그림들의 글자 — 글자로 새어 나온 같은 그림의 노드 이름을 본문에서 뺄 때 */
  const known: string[] = [];
  let firstErr = '';
  // 렌더링용 CSS · 스크립트는 SVG 밖에서는 바로 지운다 (SVG 안의 것은 그림을 그릴 때만 쓰고 본문에는 남기지 않음)
  body.querySelectorAll('script, noscript, template, iframe, object, embed, link, meta').forEach((e) => e.remove());
  [...body.querySelectorAll('style')].forEach((e) => !e.closest('svg') && e.remove());

  // 2. 렌더링된 SVG
  const svgs = [...body.querySelectorAll('svg')].filter((s) => !s.parentElement?.closest('svg'));
  for (const s of svgs) {
    if (isIcon(s) || !(s.textContent ?? '').replace(/\s+/g, '') && !s.querySelector('path, rect, circle, polygon, line, polyline, ellipse, image')) {
      s.remove();
      continue;
    }
    const diagram = /mermaid|flowchart|sequence|mindmap|timeline|gantt|diagram/i.test(`${s.id} ${s.getAttribute('aria-roledescription') ?? ''} ${s.getAttribute('class') ?? ''}`);
    // 브라우저 선택 복사(Chromium)는 SVG 안 <style> 을 버린다 → Mermaid 그림의 칸 · 선이 검은색으로 칠해진다.
    // 그런 그림에만 무채색 기본 모양을 그 그림 id 범위로 넣는다 (원래 <style> 이 있으면 손대지 않음)
    if (diagram && !s.querySelector('style') && s.getAttribute('aria-roledescription')) s.prepend(fallbackStyle(doc, s.id));
    try {
      const r = await importSvg(s.outerHTML, diagram ? 'diagram' : 'image');
      const title = s.querySelector(':scope > title')?.textContent?.trim() ?? '';
      const alt = r.labels.length ? `${diagram ? '다이어그램' : '그림'}: ${r.labels.join(', ')}`.slice(0, 1000) : title;
      known.push(...r.labels);
      putFigure(s, fig(doc, { id: r.id, w: r.w, h: r.h, kind: r.kind, alt, title: title.slice(0, 300), caption: takeCaption(s) }));
      if (diagram) out.diagrams++;
      else out.images++;
    } catch (e) {
      // 그리지 못한 SVG: 글자(노드 이름)라도 남긴다 — 렌더링용 CSS 는 빼고
      s.querySelectorAll('style, script').forEach((x) => x.remove());
      const labels = [...s.querySelectorAll('text, foreignObject')].map((t) => t.textContent?.trim()).filter(Boolean);
      const p = doc.createElement('p');
      p.textContent = labels.length ? `[그림을 가져오지 못함] ${labels.join(' · ')}` : '[그림을 가져오지 못함]';
      putFigure(s, p);
      failed++;
      firstErr ||= imageErrorText(e);
    }
  }
  // 3. img (picture 안의 source 는 쓰지 않음 — img 의 src 만)
  for (const img of [...body.querySelectorAll('img')]) {
    if (img.closest('figure[data-bn-image]')) continue; // 위에서 SVG 로 만든 그림
    const src = (img.getAttribute('src') ?? '').trim();
    const alt = (img.getAttribute('alt') ?? '').trim().slice(0, 1000);
    const title = (img.getAttribute('title') ?? '').trim().slice(0, 300);
    const holder = img.closest('picture') ?? img;
    if (isIcon(img) || /\bemoji\b/i.test(img.getAttribute('class') ?? '')) {
      // 아이콘 · 이모지 그림: 대체 글자만
      holder.replaceWith(doc.createTextNode(alt && alt.length <= 4 ? alt : ''));
      continue;
    }
    const data = src.startsWith('data:') ? dataUrlToBlob(src) : null;
    if (data) {
      try {
        const r = await importImage(data);
        putFigure(holder, fig(doc, { id: r.id, w: r.w, h: r.h, kind: r.kind, alt, title, caption: takeCaption(holder) }));
        out.images++;
      } catch (e) {
        holder.remove();
        failed++;
        firstErr ||= imageErrorText(e);
      }
      continue;
    }
    const ext = safeExt(src);
    if (ext) {
      // 외부 주소: 자동으로 접속하지 않는다 — 자리 표시만 (편집기에서 고른 뒤 ‘가져오기’)
      putFigure(holder, fig(doc, { ext, alt, title, caption: takeCaption(holder) }));
      out.ext++;
      continue;
    }
    // blob: · file: · 상대 주소 — 이 페이지 밖에서는 읽을 수 없는 주소
    if (alt) {
      const p = doc.createElement('p');
      p.textContent = `[그림: ${alt}]`;
      putFigure(holder, p);
    } else holder.remove();
    blobs++;
  }
  // 4. Mermaid 원본 코드 — 렌더링된 그림이 이미 있으면 코드는 코드 그대로 (같은 그림을 두 번 넣지 않음)
  // 코드는 <code> 안의 글자만 (ChatGPT 코드 칸 머리의 ‘mermaid · 복사’ 글자는 빼고)
  const codeOf = (p: Element) => (p.querySelector('code') ?? p).textContent ?? '';
  const pres = [...body.querySelectorAll('pre')].filter((p) => looksMermaid(codeOf(p)));
  out.mermaid = pres.length;
  if (pres.length && opts.renderMermaid && !out.diagrams) {
    for (const p of pres) {
      const code = codeOf(p).replace(/\r\n?/g, '\n').replace(/\n+$/, '');
      try {
        const r = await renderMermaid(code);
        known.push(...r.labels);
        putFigure(p, fig(doc, { id: r.id, w: r.w, h: r.h, kind: 'diagram', alt: r.labels.length ? `다이어그램: ${r.labels.join(', ')}`.slice(0, 1000) : '', mermaid: r.mermaid }));
        out.mermaidRendered = true;
        out.diagrams++;
      } catch (e) {
        failed++;
        firstErr ||= (e as Error).message.split('\n')[0];
      }
    }
  }
  // 5. 글자로 새어 나온 렌더링 CSS (코드 밖) — 그림이 따로 들어왔으면 CSS 와 그림 글자를 모두 빼고(중복 방지),
  //    그림이 없으면 안내 한 줄로 바꾼다 (조용히 지우지 않음)
  const present = out.diagrams > 0;
  let leaked = 0;
  const touched = new Set<Element>();
  const w = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (w.nextNode()) texts.push(w.currentNode as Text);
  for (const t of texts) {
    if (t.parentElement?.closest('pre, code') || !t.data.includes('{')) continue;
    const r = cleanDiagramText(t.data, present, known);
    if (r.removed && t.parentElement) touched.add(t.parentElement);
    leaked += r.removed;
    t.data = r.text;
  }
  // CSS 가 여러 요소(span 등)로 쪼개져 들어온 경우: 그 CSS 를 온전히 담은 가장 작은 블록을 글자 하나로 정리
  for (const blk of [...body.querySelectorAll('p, div, li, td, th, blockquote, h1, h2, h3, h4, h5, h6, section, article')].reverse()) {
    if (!blk.isConnected || blk.closest('pre, code') || blk.querySelector('figure[data-bn-image], table, pre')) continue;
    const t = blk.textContent ?? '';
    if (!t.includes('{') || !hasDiagramCss(t)) continue;
    const r = cleanDiagramText(t, present, known);
    leaked += r.removed;
    blk.textContent = r.text;
    touched.add(blk);
  }
  body.querySelectorAll('svg').forEach((s) => s.remove());
  // 정리 때문에 비어 버린 요소는 뺀다 (원래 비어 있던 문단은 그대로)
  for (let e of touched) {
    while (e.isConnected && !e.textContent?.trim() && !e.querySelector('figure, img, table') && e.tagName !== 'BODY') {
      const up = e.parentElement;
      e.remove();
      if (!up || up.tagName === 'BODY' || up.children.length) break;
      e = up;
    }
  }

  if (out.diagrams) out.notes.push(`다이어그램 ${out.diagrams}개를 그림으로 넣음`);
  if (leaked && present) out.notes.push(`글자로 섞여 온 다이어그램 렌더링 CSS ${leaked}곳을 뺌`);
  if (leaked && !present) out.notes.push(`다이어그램 ${leaked}개는 클립보드에 그림 정보 없이 글자로만 와서 그림으로 넣지 못함 — 그 자리에 안내를 남김 · ‘원본 내려받기’ 로 복사한 원본 보존`);
  out.leaked = leaked;
  if (out.images) out.notes.push(`이미지 ${out.images}개`);
  if (out.ext) out.notes.push(`외부 이미지 ${out.ext}개는 자동으로 받지 않음 — 그림을 고른 뒤 ‘가져오기’`);
  if (blobs) out.notes.push(`이미지 ${blobs}개는 원래 웹페이지 안에서만 열리는 주소라 가져오지 못함 — 그 이미지만 따로 복사해 붙여넣으세요`);
  if (failed) out.notes.push(`${failed}개는 넣지 못함: ${firstErr}`);
  out.html = body.innerHTML;
  return out;
}

/** 붙여넣은 문서 → 텍스트만 (그림은 제목 · 캡션 · 대체 텍스트 한 줄로) */
export function htmlToPlain(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const lines: string[] = [];
  let cur = '';
  const flush = () => {
    if (cur.trim() || cur === '') lines.push(cur.replace(/[ \t]+/g, ' ').trim());
    cur = '';
  };
  const BLOCK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|TR|TABLE|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|FIGURE|HR)$/;
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      cur += n.nodeValue ?? '';
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    const tag = el.tagName;
    if (/^(STYLE|SCRIPT|SVG|svg|TEMPLATE)$/.test(tag)) return;
    if (tag === 'BR') return flush();
    if (tag === 'FIGURE' && el.hasAttribute('data-bn-image')) {
      if (cur.trim()) flush();
      const g = (k: string) => el.getAttribute(`data-${k}`) ?? '';
      const head = g('kind') === 'diagram' ? '[다이어그램]' : '[그림]';
      const body = [g('title'), g('caption') || g('alt'), g('source') ? `(출처: ${g('source')})` : ''].filter(Boolean).join(' — ');
      lines.push(body ? `${head} ${body}` : head);
      return;
    }
    if (tag === 'TD' || tag === 'TH') {
      if (el.previousElementSibling) cur += ' | ';
      el.childNodes.forEach(walk);
      return;
    }
    const block = BLOCK.test(tag);
    if (block && cur.trim()) flush();
    el.childNodes.forEach(walk);
    if (block && cur.trim()) flush();
  };
  doc.body.childNodes.forEach(walk);
  if (cur.trim()) flush();
  return lines.filter((l, i, a) => l || (i > 0 && a[i - 1])).join('\n').trim();
}
