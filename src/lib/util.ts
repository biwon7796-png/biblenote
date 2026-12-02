export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/-/g, '');
export const now = () => new Date().toISOString();

/** id 별 지연 저장. 입력 중에는 300ms 마다 모아서 쓰고, 화면을 떠날 때 즉시 비운다. */
const pending = new Map<string, { timer: number; run: () => Promise<void> | void }>();
export function saveLater(key: string, run: () => Promise<void> | void, delay = 300) {
  const p = pending.get(key);
  if (p) clearTimeout(p.timer);
  const timer = window.setTimeout(() => {
    pending.delete(key);
    void run();
  }, delay);
  pending.set(key, { timer, run });
}
export function cancelSave(key: string) {
  const p = pending.get(key);
  if (p) clearTimeout(p.timer);
  pending.delete(key);
}
export function flushSaves() {
  for (const [key, p] of pending) {
    clearTimeout(p.timer);
    pending.delete(key);
    void p.run();
  }
}
if (typeof window !== 'undefined') {
  // beforeunload 가 pagehide 보다 먼저 와서, 새로고침·닫기 직전의 입력도 IndexedDB 쓰기를 마칠 시간이 생긴다
  window.addEventListener('beforeunload', flushSaves);
  window.addEventListener('pagehide', flushSaves);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSaves());
}

/** 내용에 맞춰 textarea 높이를 늘린다 */
export function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = '0px';
  el.style.height = `${el.scrollHeight}px`;
}

/** Tab / Shift+Tab 으로 줄 들여쓰기 (전각 공백 1칸). 여러 줄 선택 시 모두 들여쓴다. */
export const INDENT = '\u3000';
export function handleIndentKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (e.key !== 'Tab' || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const el = e.currentTarget;
  const { selectionStart: s, selectionEnd: t, value } = el;
  const lineStart = value.lastIndexOf('\n', s - 1) + 1;
  const nl = value.indexOf('\n', t);
  const lineEnd = nl === -1 ? value.length : nl;
  const lines = value.slice(lineStart, lineEnd).split('\n');
  const out = lines.map((l) => (e.shiftKey ? (l.startsWith(INDENT) ? l.slice(1) : l.replace(/^ {1,2}/, '')) : INDENT + l));
  const firstDelta = out[0].length - lines[0].length;
  const replaced = out.join('\n');
  const delta = replaced.length - (lineEnd - lineStart);
  el.setRangeText(replaced, lineStart, lineEnd);
  el.setSelectionRange(Math.max(lineStart, s + firstDelta), Math.max(lineStart, t + delta));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
