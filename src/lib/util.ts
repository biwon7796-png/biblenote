export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/-/g, '');
export const now = () => new Date().toISOString();

/**
 * 로컬(IndexedDB) 저장 대기열 — id 별로 모아서 쓰고, 실패해도 최신 입력을 잃지 않는다.
 *  - run 은 쓸 때마다 ‘그 순간의 최신 상태’ 를 읽어 저장한다 → 재시도도 항상 최신 입력을 쓴다.
 *  - 같은 id 의 저장은 겹쳐 실행하지 않는다(앞 저장이 끝난 뒤 최신 상태로 한 번 더) → 경쟁 저장 없음.
 *  - 실패하면 대기열에 남기고 점점 늘어나는 간격(2s → 30s)·온라인 복귀·수동 재시도로 다시 쓴다.
 *  - ‘저장됨’ 은 대기·진행·실패가 하나도 없을 때만. (클라우드 동기화 상태와는 별개 — 이 기기 저장 상태만 말한다)
 */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
export interface SaveSnapshot {
  state: SaveState;
  savedAt: string | null;
  failed: number;
}
interface Job {
  run: () => Promise<void> | void;
  timer?: number;
  retry?: number;
  inflight: boolean;
  again: boolean;
  failed: boolean;
  tries: number;
}
const jobs = new Map<string, Job>();
let snap: SaveSnapshot = { state: 'idle', savedAt: null, failed: 0 };
const subs = new Set<() => void>();
export const subscribeSave = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const getSaveSnapshot = () => snap;
function publish() {
  let failed = 0;
  let busy = false;
  for (const j of jobs.values()) {
    if (j.failed && j.timer === undefined && !j.inflight && !j.again) failed++;
    else busy = true;
  }
  const next: SaveSnapshot = failed ? { ...snap, state: 'error', failed } : busy ? { ...snap, state: 'saving', failed: 0 } : snap.state === 'idle' && !snap.savedAt ? snap : { ...snap, state: 'saved', failed: 0 };
  if (next.state === snap.state && next.failed === snap.failed && next.savedAt === snap.savedAt) return;
  snap = next;
  subs.forEach((f) => f());
}
/** 이 id 의 저장이 아직 끝나지 않았다(대기·진행·실패) — 서버·저장소에서 다시 읽은 값으로 덮어쓰면 안 되는 기록 */
export const isUnsaved = (key: string) => jobs.has(key);
export const unsavedCount = () => jobs.size;

function start(key: string, j: Job) {
  if (j.inflight) {
    j.again = true;
    return;
  }
  window.clearTimeout(j.timer);
  window.clearTimeout(j.retry);
  j.timer = j.retry = undefined;
  j.inflight = true;
  j.again = false;
  publish();
  Promise.resolve()
    .then(() => j.run())
    .then(
      () => {
        j.inflight = false;
        j.failed = false;
        j.tries = 0;
        if (j.again || j.timer !== undefined) {
          if (j.again) start(key, j);
        } else if (jobs.get(key) === j) jobs.delete(key);
        if (!jobs.size) snap = { ...snap, savedAt: new Date().toISOString() };
        publish();
      },
      (e) => {
        j.inflight = false;
        if (jobs.get(key) !== j) return publish();
        console.warn('저장 실패 — 입력은 메모리에 남아 있고 다시 시도합니다', key, e);
        if (j.again) return start(key, j); // 그 사이 더 새 입력이 있으면 그것을 곧바로 다시 쓴다
        j.failed = true;
        j.tries++;
        if (j.timer === undefined) j.retry = window.setTimeout(() => start(key, j), Math.min(30000, 2000 * 2 ** (j.tries - 1)));
        publish();
      },
    );
}
function job(key: string, run: Job['run']) {
  let j = jobs.get(key);
  if (!j) jobs.set(key, (j = { run, inflight: false, again: false, failed: false, tries: 0 }));
  j.run = run; // 항상 마지막 입력을 쓰는 쪽으로
  return j;
}
/** id 별 지연 저장. 입력 중에는 모아서 쓰고, 화면을 떠날 때 즉시 비운다. */
export function saveLater(key: string, run: () => Promise<void> | void, delay = 300) {
  const j = job(key, run);
  window.clearTimeout(j.timer);
  window.clearTimeout(j.retry);
  j.retry = undefined;
  j.timer = window.setTimeout(() => {
    j.timer = undefined;
    start(key, j);
  }, delay);
  publish();
}
/** 바로 저장 (구조 변경) — 실패하면 같은 방식으로 다시 시도 */
export function saveNow(key: string, run: () => Promise<void> | void) {
  const j = job(key, run);
  window.clearTimeout(j.timer);
  j.timer = undefined;
  start(key, j);
}
export function cancelSave(key: string) {
  const j = jobs.get(key);
  if (!j) return;
  window.clearTimeout(j.timer);
  window.clearTimeout(j.retry);
  jobs.delete(key);
  publish();
}
export function flushSaves() {
  for (const [key, j] of [...jobs]) if (!j.inflight || j.again) start(key, j);
}
/** 실패한 저장을 지금 다시 쓴다 (저장 상태 표시의 ‘다시 시도’) */
export function retrySaves() {
  for (const [key, j] of [...jobs]) if (j.failed) start(key, j);
}

/** 한글 등 IME 조합 중에는 편집기·입력칸 값을 바깥에서 바꾸지 않는다 — 조합이 끝난 뒤에 적용 */
let composing = false;
const afterQueue: (() => void)[] = [];
const drain = () => afterQueue.splice(0).forEach((f) => f());
export const isComposing = () => composing;
export function afterComposition(fn: () => void) {
  if (!composing) return fn();
  afterQueue.push(fn);
  window.setTimeout(drain, 5000); // 조합 종료 이벤트가 오지 않는 경우의 안전장치
}
if (typeof window !== 'undefined') {
  document.addEventListener('compositionstart', () => (composing = true), true);
  document.addEventListener('compositionend', () => ((composing = false), window.setTimeout(drain, 0)), true);
  window.addEventListener('online', retrySaves);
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
