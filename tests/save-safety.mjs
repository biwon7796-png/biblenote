// 저장 안전 대기열(UX-FIX-01~05) 순수 시험 — 브라우저 없음:
//   node --experimental-strip-types tests/save-safety.mjs
import assert from 'node:assert/strict';

// util.ts 가 쓰는 브라우저 전역의 최소 대역 (실제 타이머 사용)
const listeners = {};
globalThis.window = { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (t) => clearTimeout(t), addEventListener: (n, f) => (listeners[n] ??= []).push(f) };
globalThis.document = { visibilityState: 'visible', addEventListener: (n, f) => (listeners['doc:' + n] ??= []).push(f) };
const U = await import('../src/lib/util.ts');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(10); } };
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', name); };

await t('성공: 저장 중 → 실제 쓰기가 끝난 뒤에만 ‘저장됨’', async () => {
  let written = null;
  U.saveLater('k1', async () => { await wait(60); written = 'A'; }, 10);
  await wait(30);
  assert.equal(U.getSaveSnapshot().state, 'saving');
  assert.equal(written, null);
  await until(() => U.getSaveSnapshot().state === 'saved');
  assert.equal(written, 'A');
  assert.ok(U.getSaveSnapshot().savedAt);
  assert.equal(U.isUnsaved('k1'), false);
});
await t('실패: 대기열에 남고 error · 입력(최신 상태)은 잃지 않음 · 수동 재시도로 최신 값 저장', async () => {
  let state = 'v1', fail = true; const db = [];
  U.saveLater('k2', async () => { if (fail) throw new Error('quota'); db.push(state); }, 5);
  await until(() => U.getSaveSnapshot().state === 'error');
  assert.equal(U.getSaveSnapshot().failed, 1);
  assert.equal(U.isUnsaved('k2'), true);
  state = 'v2'; // 실패 중 계속 입력 — run 은 쓰는 순간의 최신 상태를 읽는다
  state = 'v3';
  fail = false;
  U.retrySaves();
  await until(() => U.getSaveSnapshot().state === 'saved');
  assert.deepEqual(db, ['v3']);
  assert.equal(U.isUnsaved('k2'), false);
});
await t('실패 중 새 입력(saveLater)이 오면 그 입력이 저장됨 · 옛 입력으로 되돌아가지 않음', async () => {
  let cur = 'a', fail = true; const db = [];
  const run = async () => { if (fail) throw new Error('x'); db.push(cur); };
  U.saveLater('k3', run, 5);
  await until(() => U.getSaveSnapshot().state === 'error');
  cur = 'b'; fail = false;
  U.saveLater('k3', run, 5);
  await until(() => U.getSaveSnapshot().state === 'saved');
  assert.deepEqual(db, ['b']);
});
await t('자동 재시도(2초 간격)로 복구', async () => {
  let fails = 2, ok = 0;
  U.saveLater('k4', async () => { if (fails-- > 0) throw new Error('x'); ok++; }, 5);
  await until(() => U.getSaveSnapshot().state === 'error');
  await until(() => ok === 1 && U.getSaveSnapshot().state === 'saved', 12000);
});
await t('경쟁 저장: 같은 id 의 저장은 겹치지 않고, 느린 앞 저장 뒤에 최신 상태가 마지막으로 쓰임', async () => {
  let cur = 0, running = 0, maxRun = 0; const db = [];
  const run = async () => { running++; maxRun = Math.max(maxRun, running); const mine = cur; await wait(50); db.push(mine); running--; };
  U.saveLater('k5', run, 5);
  await wait(20); // 첫 저장 진행 중
  for (let i = 1; i <= 5; i++) { cur = i; U.saveLater('k5', run, 5); await wait(8); }
  await until(() => U.getSaveSnapshot().state === 'saved');
  assert.equal(maxRun, 1);
  assert.equal(db.at(-1), 5);
});
await t('여러 기록: 하나라도 실패면 error · 모두 끝나야 saved', async () => {
  let failB = true; let a = 0, b = 0;
  U.saveLater('ka', async () => { a++; }, 5);
  U.saveLater('kb', async () => { if (failB) throw new Error('x'); b++; }, 5);
  await until(() => U.getSaveSnapshot().state === 'error');
  assert.equal(a, 1);
  failB = false; U.retrySaves();
  await until(() => U.getSaveSnapshot().state === 'saved');
  assert.equal(b, 1);
});
await t('saveNow(구조 변경)도 같은 대기열 · 실패하면 재시도 · cancelSave 로 삭제 후 되살림 방지', async () => {
  let fail = true, done = 0;
  U.saveNow('k6', async () => { if (fail) throw new Error('x'); done++; });
  await until(() => U.getSaveSnapshot().state === 'error');
  fail = false; U.retrySaves();
  await until(() => done === 1 && U.getSaveSnapshot().state === 'saved');
  U.saveLater('k7', async () => { throw new Error('x'); }, 5);
  await until(() => U.getSaveSnapshot().state === 'error');
  U.cancelSave('k7');
  assert.equal(U.isUnsaved('k7'), false);
  assert.equal(U.getSaveSnapshot().state, 'saved');
});
await t('flushSaves: 대기 중인 저장을 즉시 시작 (닫기 직전)', async () => {
  let w = 0;
  U.saveLater('k8', async () => { w++; }, 5000);
  U.flushSaves();
  await until(() => w === 1);
  await until(() => U.getSaveSnapshot().state === 'saved');
});
await t('IME: 조합 중에는 바깥 갱신을 미루고 조합이 끝나면 한 번 적용', async () => {
  const fire = (n) => listeners['doc:' + n]?.length ? null : null;
  // document 대역에 등록된 capture 리스너 호출
  const call = (ev) => (listeners['doc:' + ev] ?? []).forEach((f) => f());
  let applied = 0;
  call('compositionstart');
  assert.equal(U.isComposing(), true);
  U.afterComposition(() => applied++);
  await wait(30);
  assert.equal(applied, 0);
  call('compositionend');
  await until(() => applied === 1);
  assert.equal(U.isComposing(), false);
  U.afterComposition(() => applied++);
  assert.equal(applied, 2); // 조합 중이 아니면 즉시
});
console.log(`save-safety: ${n}/9`);
process.exit(n === 9 ? 0 : 1);
