/** 화면 선택 영역 → 절별 [start, end) 문자 위치 */
export interface VerseSpan {
  verse: number;
  start: number;
  end: number;
  quote: string;
}

function offsetWithin(container: Element, node: Node, offset: number) {
  const r = document.createRange();
  r.selectNodeContents(container);
  r.setEnd(node, offset);
  return r.toString().length;
}

export function selectionToSpans(root: HTMLElement): { spans: VerseSpan[]; rect: DOMRect } | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const spans: VerseSpan[] = [];
  root.querySelectorAll<HTMLElement>('[data-vt]').forEach((el) => {
    if (!range.intersectsNode(el)) return;
    const text = el.textContent ?? '';
    let start = el.contains(range.startContainer) ? offsetWithin(el, range.startContainer, range.startOffset) : 0;
    let end = el.contains(range.endContainer) ? offsetWithin(el, range.endContainer, range.endOffset) : text.length;
    // 선택 앞뒤 공백은 밑줄에서 제외
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    if (end > start) spans.push({ verse: Number(el.dataset.vt), start, end, quote: text.slice(start, end) });
  });
  if (!spans.length) return null;
  return { spans, rect: range.getBoundingClientRect() };
}
