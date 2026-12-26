/* AI 답변 붙여넣기 흐름(복사 → 붙여넣기 → 미리보기 → 저장) — 휴대폰 크기의 실제 브라우저 검증. 자료는 모두 합성.
 * 사용: npm run build && npm run preview (다른 창) → node tests/ai-answer-paste.cjs [w320|w390]   (SHOTS=화면 저장 폴더)
 * 클립보드는 이 페이지 안의 흉내를 쓴다 (컴퓨터의 클립보드를 건드리지 않는다). 실제 휴대폰 키보드는 따로 확인해야 한다. */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const MD = fs.readFileSync(path.join(__dirname, 'fixtures/ai-report-synth.md'), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const URL_ = process.env.APP_URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS;
let ok = 0, bad = 0;
const check = async (n, f) => { try { await f(); ok++; console.log(`  ✓ ${n}`); } catch (e) { bad++; console.log(`  ✗ ${n} — ${e.message.split('\n').slice(0, 3).join(' ')} ${(e.stack ?? '').match(/ai-answer-paste\.cjs:\d+/)?.[0] ?? ''}`); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const ED = '.xp-ai-editor .ProseMirror';
const notes = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }));
/** 구조와 글자만 (편집기가 붙이는 겉 속성은 뺀다) */
const shape = (p, sel) => p.evaluate((s) => [...document.querySelector(s).querySelectorAll('h1,h2,h3,th,td,li,blockquote,strong,em,s,code,sup,a')].map((n) => `${n.tagName}:${n.textContent.trim()}`), sel);

async function run(b, name, width, height) {
  const c = await b.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p = await c.newPage(), errors = [];
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => {
    window.CB = {};
    const item = () => ({ types: Object.keys(window.CB), getType: async (t) => new Blob([window.CB[t]], { type: t }) });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.CB = { 'text/plain': t }; }, readText: async () => window.CB['text/plain'] ?? '', read: async () => { if (window.CB.deny) throw new DOMException('x', 'NotAllowedError'); return Object.keys(window.CB).length ? [item()] : []; } } });
  });
  const cb = (o) => p.evaluate((o) => { window.CB = o; }, o);
  const shot = (n, o = {}) => (SHOTS ? p.screenshot({ path: `${SHOTS}/bn-${name}-${n}.png`, ...o }) : 0);
  const open = async (v = 1) => {
    if (await p.locator('.xp').count()) await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    if (await p.locator('.mode-btn[data-mode="read"]').isVisible()) await p.click('.mode-btn[data-mode="read"]');
    await p.click(`#v${v} .vnum`); await p.click('.verse-pop button:has-text("탐구")'); await p.click('.xp-item[data-sec="ai"]'); await p.waitForSelector('.xp-ai-answer .xp-big');
  };
  const btn = p.locator('.xp-ai-answer .xp-big').first();
  const fits = async () => { const w = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.xp-panel,.xp')].map((x) => x.scrollWidth - x.clientWidth)]); assert(w.every((x) => x <= 1), `가로 넘침 ${w}`); };
  const clear = async () => { await p.click(ED, { position: { x: 24, y: 24 } }); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete'); await p.waitForTimeout(150); const t = await p.innerText(ED); assert(!t.trim(), `비우지 못함: ${t.slice(0, 60)}`); };
  await p.goto(URL_); await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready);
  let want;

  await check(`${name}: 붙여넣기 단추가 크고 또렷하다 · 복사 단추도 44px`, async () => {
    await open(); await btn.scrollIntoViewIfNeeded();
    const r = await btn.boundingBox(); assert(r.height >= 48 && r.width > width * 0.7, `${r.width}×${r.height}`);
    assert((await btn.evaluate((x) => parseFloat(getComputedStyle(x).fontSize))) >= 16, '글자 크기');
    for (const x of await p.locator('.xp-panel .btn-row .sm-btn:visible').all()) assert((await x.boundingBox()).height >= 44, await x.innerText());
    await shot('1-button'); await fits();
  });
  await check(`${name}: 클립보드가 막히거나 비었을 때 방법을 알려 준다`, async () => {
    await cb({ deny: '1' }); await btn.click(); await p.waitForSelector('.xp-err:has-text("길게 눌러")'); await p.waitForSelector(ED);
    await cb({}); await btn.click(); await p.waitForSelector('.xp-err:has-text("복사한 내용이 없습니다")');
  });
  await check(`${name}: 단추 한 번 → 제목 · 표 4종 · 목록 · 인용 · 각주 · 원어가 서식으로`, async () => {
    await cb({ 'text/plain': MD }); await btn.click(); await p.waitForSelector(`${ED} table`); await p.waitForTimeout(300);
    const n = await p.evaluate((s) => ['h1', 'h2', 'h3', 'table', 'blockquote', 'sup', 'ul ul'].map((x) => document.querySelector(s).querySelectorAll(x).length), ED);
    assert(`${n}` === '1,2,3,4,1,2,1', `${n}`);
    const t = await p.innerText(ED); assert(!/\*\*|\|\s*---|^#|\[\^/m.test(t), '기호가 남음'); assert(t.includes('בְּרֵאשִׁית') && t.includes('ἐν ἀρχῇ ἦν ὁ λόγος'), '원어');
    const f = await p.evaluate((s) => ['h1', 'h2', 'h3', 'p'].map((x) => parseFloat(getComputedStyle(document.querySelector(s).querySelector(x)).fontSize)), ED); assert(f[0] > f[1] && f[1] > f[2] && f[2] > f[3], `제목 크기 ${f}`);
    const w = await p.evaluate((s) => [...document.querySelector(s).querySelectorAll('.tableWrapper')].map((x) => [x.scrollWidth, x.clientWidth, getComputedStyle(x).overflowX]), ED); assert(w[1][0] > w[1][1] + 40 && w[1][2] === 'auto', `넓은 표 ${w[1]}`);
    want = await shape(p, ED); await fits(); await shot('2-preview');
  });
  await check(`${name}: 원문은 그대로 볼 수 있다 · 창을 닫았다 열어도 답변이 남는다`, async () => {
    await p.click('.xp-orig summary'); assert((await p.evaluate(() => document.querySelector('.xp-orig pre').textContent)) === MD, '원문이 다름');
    await open(); await p.waitForSelector(`${ED} table`); assert(`${await shape(p, ED)}` === `${want}`, '다시 열었을 때 다름');
  });
  const paths = {
    '길게 눌러 붙여넣기 (글자)': () => p.evaluate(([s, t]) => { const d = new DataTransfer(); d.setData('text/plain', t); document.querySelector(s).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, [ED, MD]),
    '키보드 클립보드 (붙여넣기 이벤트 없음)': () => p.keyboard.insertText(MD),
    '```markdown 으로 감싼 답변': () => p.evaluate(([s, t]) => { const d = new DataTransfer(); d.setData('text/plain', t); document.querySelector(s).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, [ED, `\`\`\`markdown\n${MD}\n\`\`\``]),
    '겉만 HTML 인 클립보드': () => p.evaluate(([s, t]) => { const d = new DataTransfer(); d.setData('text/plain', t); d.setData('text/html', `<p>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p><hr>`); document.querySelector(s).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, [ED, MD]),
  };
  for (const [k, f] of Object.entries(paths)) await check(`${name}: ${k} — 단추와 같은 결과`, async () => {
    await clear(); await p.click(ED); await f(); await p.waitForSelector(`${ED} table`); await p.waitForTimeout(250);
    const got = await shape(p, ED); assert(`${got}` === `${want}`, got.find((x, i) => x !== want[i]) ?? `${got.length}/${want.length}`);
  });
  await check(`${name}: 글자로 남은 Markdown 은 단추로 바꾸고 되돌릴 수 있다`, async () => {
    await clear(); await p.evaluate(([s, t]) => { document.querySelector(s).focus(); document.execCommand('insertText', false, t); }, [ED, MD]);
    await p.click('.xp-raw button'); await p.waitForSelector(`${ED} table`); assert((await p.locator('.xp-raw').count()) === 0, '안내가 남음');
    const got = await shape(p, ED); assert(`${got.filter((x) => /^(H|T)/.test(x))}` === `${want.filter((x) => /^(H|T)/.test(x))}`, '제목 · 표가 다름');
    await p.click(ED); await p.keyboard.press('Control+z'); await p.waitForSelector('.xp-raw'); assert((await p.innerText(ED)).includes('|---'), '되돌리기');
  });
  await check(`${name}: 이어 붙여넣어도 먼저 쓴 글이 남는다`, async () => {
    await clear(); await p.keyboard.insertText('먼저 쓴 글'); await cb({ 'text/plain': MD }); await btn.click(); await p.waitForSelector(`${ED} table`);
    assert((await p.innerText(ED)).startsWith('먼저 쓴 글'), '쓴 글이 사라짐');
  });
  await check(`${name}: 저장 → 새로고침 → 다시 열어도 같은 서식 · 자료 구분`, async () => {
    await clear(); await cb({ 'text/plain': MD }); await btn.click(); await p.waitForSelector(`${ED} table`); await p.waitForTimeout(300);
    await p.selectOption('select[aria-label="답변한 AI"]', 'ChatGPT'); const save = p.locator('.xp-ai-answer .xp-big', { hasText: '연구 노트로 저장' }); assert((await save.boundingBox()).height >= 48, '저장 단추'); await save.click();
    await p.waitForSelector('.toast:has-text("연구 노트에 기록했습니다")'); await p.waitForTimeout(900);
    await p.reload(); await p.waitForSelector('.verse, .rx-editor, .study-body');
    const n = (await notes(p)).find((x) => (x.tags ?? []).includes('AI 답변(검증 필요)')); assert(n, '노트가 없음');
    const c2 = await p.evaluate((h) => { const d = document.createElement('div'); d.innerHTML = h; return ['h1', 'h2', 'h3', 'table', 'blockquote', 'a[href]'].map((x) => d.querySelectorAll(x).length); }, n.rich);
    assert(c2[0] === 1 && c2[1] === 2 && c2[2] === 3 && c2[3] === 4 && c2[5] >= 3, `${c2}`); assert(n.body.includes('בְּרֵאשִׁית') && n.rich.includes('검증되지 않은'), '원어 · 표시');
    await open(); assert((await p.locator('.xp-ai-open').count()) === 1, '저장한 답변이 칸에 남음'); await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    if (SHOTS) { const m = p.locator('.mode-btn[data-mode="study"], .mode-btn[data-mode="research"]').first(); if (await m.count()) await m.click(); await p.waitForTimeout(700); await shot('3-saved', { fullPage: true }); }
  });
  await check(`${name}: 페이지 오류 없음`, async () => assert(!errors.length, errors.join(' / ')));
  await c.close();
}
(async () => {
  const b = await chromium.launch();
  const all = { w320: [320, 640], w390: [390, 844] };
  await Promise.all(Object.entries(all).filter(([k]) => !process.argv[2] || k === process.argv[2]).map(([k, [w, h]]) => run(b, k, w, h)));
  await b.close();
  console.log(`${ok}/${ok + bad} 통과`);
  process.exit(bad ? 1 : 0);
})();
