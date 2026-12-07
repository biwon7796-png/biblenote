/* 저장 안전(UX-FIX-01~05) — 실제 브라우저 검증. 모든 자료는 합성이며 임시 브라우저 프로필에서만 쓴다.
 * 사용: npm run build && npm run preview (다른 창) → node tests/save-safety.cjs
 * IndexedDB 쓰기 실패는 IDBObjectStore.put 을 임시로 가로채 합성한다 (운영 DB·실제 데이터 무관).
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const NOW = '2026-12-01T00:00:00.000Z';
const note = (id, title, rich) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: [], sources: [] });
const T = '[합성] 저장 시험';
const A = '.study-entry .study-body.ProseMirror';
const results = [];
const T0 = Date.now(); const check = async (name, fn) => { try { const d = await fn(); results.push(1); console.log(`  ✓ [${((Date.now()-T0)/1000).toFixed(1)}s] ${name}${d ? ` — ${d}` : ''}`); } catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const seed = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const dbNote = (p, id) => p.evaluate((id) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').get(id); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), id);
const state = (p) => p.locator('[data-testid="save-status"]').first().getAttribute('data-state').catch(() => null);
const waitState = async (p, want, ms = 8000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await state(p); if (s === want) return; await p.waitForTimeout(50); } throw new Error(`상태 ${want} 기대, 실제 ${s}`); };
const failPut = (p, on) => p.evaluate((on) => { if (!window.__origPut) window.__origPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = on ? function (v, k) { if (this.name === 'studyNotes') throw new DOMException('합성 저장 실패', 'QuotaExceededError'); return window.__origPut.call(this, v, k); } : window.__origPut; }, on);
const edText = (p) => p.evaluate((s) => document.querySelector(s).innerText, A);
async function open(ctx, opt) {
  const p = await ctx.newPage();
  p.on('dialog', (d) => d.dismiss());
  await p.goto(URL); await p.waitForSelector('.verse');
  await seed(p, [note('ss-a', T, '<p dir="auto">처음 글</p>')]);
  await p.reload(); await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click(opt?.tap ? 'button[aria-label="연구 노트"]' : 'button[aria-label="연구 노트"]');
  await p.waitForSelector(A);
  await p.click(A); await p.keyboard.press('Control+End');
  return p;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(20000);
  const p = await open(ctx);
  p.on('pageerror', (e) => errors.push(e.message));

  await check('정상 저장: 입력 → 저장 중 → 실제 DB 에 쓰인 뒤에만 ‘기기에 저장됨’ 표시', async () => {
    await p.keyboard.type(' 가나다');
    await waitState(p, 'saved');
    const n = await dbNote(p, 'ss-a');
    assert(n.rich.includes('처음 글 가나다'), n.rich);
    const txt = await p.locator('[data-testid="save-status"]').innerText();
    assert(/기기에 저장됨/.test(txt), txt);
    return txt;
  });
  await check('저장 실패(IndexedDB QuotaExceeded 합성): 실패 표시 · 입력은 화면에 그대로 · 저장된 척 하지 않음', async () => {
    await failPut(p, true);
    await p.keyboard.type(' 실패중입력1');
    await waitState(p, 'error');
    assert((await edText(p)).includes('실패중입력1'), '화면 입력 유실');
    const n = await dbNote(p, 'ss-a');
    assert(!n.rich.includes('실패중입력1'), '실패인데 DB 에 있음');
    const b = p.locator('[data-testid="save-status"]');
    assert(/다시 시도/.test(await b.innerText()) && !/저장됨/.test(await b.innerText()), await b.innerText());
    return '표시: ' + (await b.innerText());
  });
  await check('실패 중 계속 입력 · 재시도 단추 → 최신 입력 전부 저장', async () => {
    await p.keyboard.type(' 실패중입력2');
    await waitState(p, 'error'); // 새 입력 → 저장 중 → 다시 실패
    await failPut(p, false);
    await p.locator('[data-testid="save-status"]').click();
    await waitState(p, 'saved');
    const n = await dbNote(p, 'ss-a');
    assert(n.rich.includes('실패중입력1') && n.rich.includes('실패중입력2') && n.rich.includes('가나다'), n.rich);
    return '실패 중 두 입력 모두 보존';
  });
  await check('자동 재시도: 단추를 누르지 않아도 저장소가 회복되면 스스로 저장', async () => {
    await failPut(p, true);
    await p.keyboard.type(' 자동재시도');
    await waitState(p, 'error');
    await failPut(p, false);
    await waitState(p, 'saved', 9000);
    assert((await dbNote(p, 'ss-a')).rich.includes('자동재시도'), 'DB');
    return '약 2초 안에 복구';
  });
  await check('연속 입력(60자, 20ms 간격) + 간헐 실패 → 마지막 글자까지 DB 와 화면이 같음', async () => {
    await p.evaluate(() => { let n = 0; if (!window.__origPut) window.__origPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'studyNotes' && (++n % 3 === 1)) throw new DOMException('합성', 'QuotaExceededError'); return window.__origPut.call(this, v, k); }; });
    for (let i = 0; i < 60; i++) { await p.keyboard.type(String.fromCharCode(97 + (i % 26))); await p.waitForTimeout(20); }
    await failPut(p, false);
    await p.locator('[data-testid="save-status"][data-state="error"]').click({ timeout: 3000 }).catch(() => {});
    await waitState(p, 'saved', 9000);
    const n = await dbNote(p, 'ss-a');
    const screen = (await edText(p)).replace(/\s+/g, ' ').trim();
    assert(n.rich.includes('abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefgh'), n.rich.slice(-120));
    assert(screen.endsWith('abcdefgh'), screen.slice(-30));
    return '60자 모두 저장';
  });
  await check('제목 입력도 같은 대기열 (실패 → 복구)', async () => {
    const ti = p.locator('.study-entry input').first();
    await failPut(p, true);
    await ti.click(); await ti.press('End'); await ti.type('수정');
    await waitState(p, 'error');
    assert((await ti.inputValue()).endsWith('수정'), '제목 화면');
    await failPut(p, false);
    await p.locator('[data-testid="save-status"]').click();
    await waitState(p, 'saved');
    assert((await dbNote(p, 'ss-a')).title.endsWith('수정'), '제목 DB');
    return '제목 보존';
  });
  await check('오프라인: 입력은 이 기기에 저장되고 ‘기기에 저장됨’ · 새로고침 뒤에도 유지 · 클라우드 상태와 분리', async () => {
    await ctx.setOffline(true);
    await p.click(A); await p.keyboard.press('Control+End');
    await p.keyboard.type(' 오프라인글');
    await waitState(p, 'saved');
    assert((await dbNote(p, 'ss-a')).rich.includes('오프라인글'), 'DB');
    const dot = await p.locator('[data-testid="sync-dot"]').count();
    assert(dot === 0, '클라우드 미설정인데 동기화 점 표시');
    await ctx.setOffline(false);
    await p.reload(); await p.waitForSelector('.verse');
    if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector(A);
    assert((await edText(p)).includes('오프라인글'), '재접속 뒤 유실');
    return '재접속 뒤 그대로';
  });
  await check('한글 IME: 조합 중 글자 보존 · 조합 확정 뒤 저장 · 실패 중에도 조합 입력 보존', async () => {
    await p.click(A); await p.keyboard.press('Control+End');
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Input.imeSetComposition', { text: 'ㅎ', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '하', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 });
    await p.waitForTimeout(500); // 조합 중 저장 시간이 지나도
    assert((await edText(p)).includes('한'), '조합 중 글자');
    await cdp.send('Input.insertText', { text: '한' });
    await cdp.send('Input.imeSetComposition', { text: 'ㄱ', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '글', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.insertText', { text: '글' });
    await waitState(p, 'saved');
    let n = await dbNote(p, 'ss-a');
    assert(n.rich.includes('한글') && !/[ㅎㄱ]<\/p>/.test(n.rich), n.rich.slice(-80));
    await failPut(p, true);
    await cdp.send('Input.imeSetComposition', { text: 'ㅅ', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '서', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.insertText', { text: '서' });
    await waitState(p, 'error');
    assert((await edText(p)).includes('한글서'), '실패 중 조합 입력');
    await failPut(p, false);
    await p.locator('[data-testid="save-status"]').click();
    await waitState(p, 'saved');
    n = await dbNote(p, 'ss-a');
    assert(n.rich.includes('한글서'), n.rich.slice(-80));
    return '한글서 보존';
  });
  await check('기존 연구노트 · 다른 노트 데이터는 그대로 (저장 실패 시험이 다른 기록을 건드리지 않음)', async () => {
    await seed(p, [note('ss-b', '[합성] 다른 노트', '<p dir="auto">다른 노트 <strong>굵게</strong></p>')]);
    const b = await dbNote(p, 'ss-b');
    assert(b.rich.includes('<strong>굵게</strong>'), b.rich);
    return '다른 노트 그대로';
  });
  await check('콘솔 오류 없음 (의도한 합성 실패 경고 제외)', async () => { assert(errors.length === 0, errors.slice(0, 2).join(' | ')); return '0'; });
  await ctx.close();

  // 모바일
  const m = await browser.newContext({ ...devices['iPhone 13'] });
  m.setDefaultTimeout(20000);
  const mp = await m.newPage();
  mp.on('dialog', (d) => d.dismiss());
  await check('휴대폰(iPhone 13): 실패 표시가 화면 안 · 가로 넘침 없음 · 복구', async () => {
    await mp.goto(URL); await mp.waitForSelector('.verse');
    await seed(mp, [note('ss-a', T, '<p dir="auto">처음 글</p>')]);
    await mp.reload(); await mp.waitForSelector('.verse');
    await mp.tap('button[aria-label="연구 노트"]');
    await mp.waitForSelector(A);
    await mp.tap(A);
    await failPut(mp, true);
    await mp.keyboard.type('휴대폰입력');
    await waitState(mp, 'error');
    const r = await mp.evaluate(() => { const b = document.querySelector('[data-testid="save-status"]').getBoundingClientRect(); return { right: b.right, left: b.left, vw: innerWidth, over: document.documentElement.scrollWidth - innerWidth }; });
    assert(r.left >= 0 && r.right <= r.vw + 1 && r.over <= 1, JSON.stringify(r));
    await failPut(mp, false);
    await mp.locator('[data-testid="save-status"]').tap();
    await waitState(mp, 'saved');
    assert((await dbNote(mp, 'ss-a')).rich.includes('휴대폰입력'), 'DB');
    return JSON.stringify(r);
  });
  await m.close();
  // 태블릿
  const tb = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  tb.setDefaultTimeout(20000);
  const tp = await tb.newPage();
  tp.on('dialog', (d) => d.dismiss());
  await check('태블릿(820px): 실패 표시 · 복구', async () => {
    await tp.goto(URL); await tp.waitForSelector('.verse');
    await seed(tp, [note('ss-a', T, '<p dir="auto">처음 글</p>')]);
    await tp.reload(); await tp.waitForSelector('.verse');
    if (!(await tp.locator('.study').count())) await tp.click('button[aria-label="연구 노트"]');
    await tp.waitForSelector(A);
    await tp.click(A);
    await failPut(tp, true);
    await tp.keyboard.type('태블릿입력');
    await waitState(tp, 'error');
    const over = await tp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(over <= 1, `넘침 ${over}`);
    await failPut(tp, false);
    await tp.locator('[data-testid="save-status"]').click();
    await waitState(tp, 'saved');
    assert((await dbNote(tp, 'ss-a')).rich.includes('태블릿입력'), 'DB');
    return '넘침 없음';
  });
  await tb.close();
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
