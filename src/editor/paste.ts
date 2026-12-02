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
import { normColor } from './format';

export type PasteMode = 'keep' | 'match' | 'text';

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
  for (const a of [...el.attributes]) if (a.name !== 'start' && a.name !== 'data-color') el.removeAttribute(a.name);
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
  body.querySelectorAll('*').forEach((el) => {
    if (DROP.test(el.tagName) || /:/.test(el.tagName)) {
      // <o:p> 같은 Office 전용 태그는 글자만, 스크립트·그림 등은 통째로
      if (/:/.test(el.tagName)) el.replaceWith(...el.childNodes);
      else el.remove();
    }
  });
  // 안쪽부터 바꿔야 바깥 요소를 바꿀 때 안쪽 결과가 그대로 남는다
  const els = [...body.querySelectorAll<HTMLElement>('*')].reverse();
  for (const el of els) normalizeEl(el, mode);
  if (mode === 'match') {
    body.querySelectorAll('mark, span').forEach((el) => el.replaceWith(...el.childNodes));
    body.querySelectorAll('u[data-color]').forEach((el) => el.removeAttribute('data-color'));
  }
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
