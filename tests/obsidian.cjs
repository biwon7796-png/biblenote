/* 「Obsidian 저장」 — 실제 브라우저, 격리된 시험 보관함(OPFS). 합성 자료만 쓴다.
 * 사용: npm run build && npm run preview → APP_URL=… node tests/obsidian.cjs   (사진: OBS_SHOTS=<폴더>) */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output');
const SHOTS = process.env.OBS_SHOTS || path.join(TMP, 'obsidian');
fs.mkdirSync(SHOTS, { recursive: true });
const HEB = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const at = '2026-12-01T00:00:00.000Z';
const mk = (id, title, verses, tags, rich, order) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', title, order, color: '#8DB0DC', createdAt: at, updatedAt: at, refs: verses.map((v) => ({ book: 'GEN', chapter: 1, verse: v })), tags, rich, body: rich.replace(/<[^>]+>/g, ' ') });
const notes = [
  mk('obsA', '시험: 형상과 모양?', [26, 27], ['하나님의 형상', '새 주제'], `<p>핵심 (시험) ${HEB}</p><table><tbody><tr><th><p>원어</p></th></tr><tr><td><p>צֶלֶם</p></td></tr><tr><td><p>εἰκών</p></td></tr></tbody></table><p><strong>[더 깊은 연구]</strong></p><h2>관찰</h2><p>깊은 글 (시험)</p>`, 1),
  mk('obsB', '시험 상담 기록', [3], [], '<p>글</p>', 2),
  mk('obsC', '시험 AI 답', [1], ['AI 답변(검증 필요)'], '<p>답</p>', 3),
];
const FIX = path.join(TMP, 'obsidian-backup.json');
fs.writeFileSync(FIX, JSON.stringify({ format: 'bible-study-notes-backup', schemaVersion: 1, appVersion: 'fixture', exportedAt: at, counts: { underlines: 0, notes: 1, studyNotes: 3, xrefs: 1 }, data: { underlines: [], notes: [{ id: 'n1', translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', verse: 2, text: '시험 필기', order: 1, createdAt: at, updatedAt: at }], studyNotes: notes, xrefs: [{ id: 'x1', from: { book: 'GEN', c1: 1, v1: 26, c2: 1, v2: 26 }, to: [{ book: 'ROM', c1: 1, v1: 23, c2: 1, v2: 23 }], createdAt: at, updatedAt: at }] } }));
let bad = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ✓ ${name}`); } catch (e) { bad++; console.log(`  ✗ ${name}\n    ${e.message}`); }
};
/* 시험 보관함: 파일을 만들고 읽는 일은 실제 File System Access 핸들이 한다 */
const vaultInit = () => {
  window.__dir = async (p) => { let d = await navigator.storage.getDirectory(); for (const s of p.split('/').filter(Boolean)) d = await d.getDirectoryHandle(s, { create: true }); return d; };
  window.__put = async (p, t) => { const i = p.lastIndexOf('/'); const w = await (await (await window.__dir(p.slice(0, i))).getFileHandle(p.slice(i + 1), { create: true })).createWritable(); await w.write(t); await w.close(); };
  window.__dump = async () => { const o = {}; const walk = async (d, p) => { for await (const [n, h] of d.entries()) h.kind === 'directory' ? await walk(h, `${p}${n}/`) : (o[p + n] = await (await h.getFile()).text()); }; await walk(await window.__dir('시험보관함'), ''); return o; };
  window.showDirectoryPicker = async () => { window.__picks = (window.__picks ?? 0) + 1; return window.__dir('시험보관함'); };
};
const studies = (page) => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => (res(JSON.stringify(q.result)), r.result.close()); }; }));
const load = async (page) => {
  await page.goto(URL);
  await page.waitForSelector('.verse');
  await page.click('button[aria-label="설정"]');
  await page.setInputFiles('[data-testid="restore-input"]', FIX);
  await page.waitForSelector('.toast:has-text("복원했습니다")');
  await page.keyboard.press('Escape');
};
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(vaultInit);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => !/^(http:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url()) && external.push(r.url()));
  await load(page);
  await page.evaluate(async () => {
    await window.__put('시험보관함/.obsidian/app.json', '{}');
    await window.__put('시험보관함/02_연구물/창세기/GEN_001_024_031_WORBS_READER_CANDIDATE_20261001.md', '# 시험\n\n```yaml\nstatus: CANDIDATE\n```\n');
    await window.__put('시험보관함/02_연구물/하나님의 형상.md', '# 하나님의 형상\n');
  });
  const seed = await page.evaluate(() => window.__dump());
  const dump = () => page.evaluate(() => window.__dump());
  const before = await studies(page);
  await page.click('[data-testid="mode-commentary"], button:has-text("주석")');
  await page.waitForSelector('.ws-list, .ws-items');
  const open = async (id) => { const t = notes.find((n) => n.id === id).title; if (await page.locator('.ws-reader-head').count()) await page.click('.ws-head button[aria-label="연구 목록"]'); if (await page.locator('.ws-x').count()) await page.click('.ws-x'); await page.locator('.ws-items li', { hasText: t }).locator('button').first().click(); await page.waitForSelector(`[data-ws-open="${id}"]`); };
  const save = async () => { await page.click('[data-testid="ws-obsidian"]'); await page.waitForSelector('.jo-dlg[open]'); };
  const title = (t) => page.waitForSelector(`.jo-dlg h2:text-is("${t}")`);
  let main;
  await check('처음 한 번: 보관함 고르기 → 사본이 아닌지 확인 → 저장 완료', async () => {
    await open('obsA');
    await page.screenshot({ path: path.join(SHOTS, 'button.png') });
    await save(); await title('Obsidian 보관함 연결');
    await page.screenshot({ path: path.join(SHOTS, 'first.png') });
    await page.click('.jo-dlg button:text-is("보관함 폴더 고르기")'); await title('이 보관함이 맞습니까');
    await page.click('.jo-dlg button:text-is("이 보관함에 저장")'); await title('저장 완료');
    await page.screenshot({ path: path.join(SHOTS, 'done.png') });
    main = '02_연구물/창세기/GEN_001_026_027_BIBLENOTE_시험_형상과_모양_CANDIDATE_20261201.md';
    assert.equal(await page.locator('.jo-path').innerText(), `시험보관함 / ${main.split('/').join(' / ')}`);
    const href = await page.locator('.jo-dlg a:text-is("Obsidian에서 열기")').getAttribute('href');
    assert.equal(href, `obsidian://open?vault=${encodeURIComponent('시험보관함')}&file=${encodeURIComponent(main.replace(/\.md$/, ''))}`);
  });
  await check('내용: 원어 · 표 · 핵심/더 깊은 연구 · 관주 · 위키링크, 기존 문서 그대로', async () => {
    const v = await dump(), t = v[main];
    for (const x of [HEB, 'צֶלֶם', 'εἰκών', '더 깊은 연구', '깊은 글 (시험)', '[[하나님의 형상]]', '[[새_주제_CONCEPT_CANDIDATE|새 주제]]', '[[GEN_001_024_031_WORBS_READER_CANDIDATE_20261001]]', '롬 1:23', 'status: CANDIDATE', 'external_release: NOT_AUTHORIZED']) assert(t.includes(x), x);
    for (const [k, x] of Object.entries(seed)) assert.equal(v[k], x, k);
    assert.deepEqual(Object.keys(v).filter((k) => !(k in seed)).sort(), [main, '02_연구물/새_주제_CONCEPT_CANDIDATE.md'].sort());
  });
  await page.click('.jo-dlg button:text-is("닫기")');
  await check('다시 저장: 묻지 않고, 변경 없음', async () => {
    const a = await dump(); await save(); await title('저장 완료');
    assert(await page.locator('[data-status="unchanged"]').count()); assert.equal(await page.evaluate(() => window.__picks), 1); assert.deepEqual(await dump(), a);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.jo-dlg[open]').count(), 0);
  });
  await check('Obsidian에서 고친 문서는 덮어쓰지 않고 충돌 후보로', async () => {
    await page.evaluate(async (p) => { const t = (await window.__dump())[p]; await window.__put(`시험보관함/${p}`, `${t}\n내가 쓴 글\n`); }, main);
    const mine = (await dump())[main];
    await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'), s = tx.objectStore('studyNotes'), q = s.get('obsA'); q.onsuccess = () => s.put({ ...q.result, rich: `${q.result.rich}<p>원본에서 더 쓴 글</p>` }); tx.oncomplete = () => (r.result.close(), res()); }; }));
    await page.reload(); await page.waitForSelector('.ws-items, .ws-reader-head'); await open('obsA'); await save(); await title('저장 완료');
    assert(await page.locator('[data-status="conflict"]').count());
    await page.screenshot({ path: path.join(SHOTS, 'conflict.png') });
    const v = await dump(); assert.equal(v[main], mine); assert(v[main.replace('.md', '_CONFLICT_CANDIDATE_v2.md')].includes('원본에서 더 쓴 글'));
    await page.click('.jo-dlg button:text-is("닫기")');
  });
  await check('상담 기록은 멈추고 확인을 받는다', async () => {
    await open('obsB'); const a = await dump(); await save(); await title('저장하지 않았습니다'); assert.deepEqual(await dump(), a);
    await page.screenshot({ path: path.join(SHOTS, 'sensitive.png') }); await page.click('.jo-dlg button:text-is("닫기")');
  });
  await check('AI 답 표시는 검증 필요로, 개념 문서는 만들지 않음', async () => {
    await open('obsC'); await save(); await title('저장 완료'); const v = await dump(), k = Object.keys(v).find((x) => x.includes('시험_AI_답'));
    assert(v[k].includes('AI 답변(검증 필요) 표시 있음') && v[k].includes('source_approval_status: "검증 필요"')); assert(!Object.keys(v).some((x) => /AI_답변.*CONCEPT/.test(x))); await page.click('.jo-dlg button:text-is("닫기")');
  });
  await check('개인 필기(장) 저장', async () => {
    await page.locator('button', { hasText: /^개인 주석/ }).first().click(); await page.click('[data-testid="ws-obsidian-notes"]'); await title('저장 완료');
    const v = await dump(), k = Object.keys(v).find((x) => x.includes('GEN_001_BIBLENOTE_')); assert(v[k].includes('시험 필기')); await page.click('.jo-dlg button:text-is("닫기")');
  });
  await check('앱 원본 그대로 · 외부 전송 없음 · 오류 없음', async () => {
    const now = JSON.parse(await studies(page)), was = JSON.parse(before);
    for (const n of was) { const m = now.find((x) => x.id === n.id); assert.deepEqual({ ...m, rich: m.rich.replace('<p>원본에서 더 쓴 글</p>', '') }, n); }
    assert.deepEqual(external, []); assert.deepEqual(errors, []);
  });
  /* 휴대폰: 폴더 선택 기능이 있어도 보관함을 묻지 않는다. share 는 흉내 낸 것 (실제 공유 창은 기기에서 확인) */
  const phone = async (dev, { share, ios }) => {
    const c = await browser.newContext({ ...devices[dev], defaultBrowserType: undefined, acceptDownloads: true }); const m = await c.newPage(); m.setDefaultTimeout(8000);
    await m.addInitScript(({ share, ios }) => {
      window.showDirectoryPicker = async () => { window.__picks = (window.__picks ?? 0) + 1; throw new Error('휴대폰에서 폴더를 물었다'); };
      const set = (k, v) => Object.defineProperty(Navigator.prototype, k, { configurable: true, get: () => v });
      if (ios) set('userAgentData', undefined);
      set('canShare', share ? () => true : undefined);
      set('share', share ? async (d) => { window.__shared = { title: d.title, text: d.text, files: await Promise.all((d.files ?? []).map(async (f) => [f.name, f.type, await f.text()])) }; if (share !== 'ok') throw new DOMException('x', share); } : undefined);
    }, { share, ios });
    await load(m); const orig = await studies(m);
    await m.click('[data-testid="mode-commentary"], button:has-text("주석")'); await m.click('[data-testid="ws-toggle"]'); await m.click('[data-ws-screen="center"]');
    await m.locator('.ws-items li', { hasText: '형상과' }).locator('button').first().click(); await m.click('[data-testid="ws-obsidian"]');
    await m.waitForSelector('.jo-dlg h2:text-is("Obsidian으로 보내기")');
    assert(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    return { m, shareBtn: m.locator('.jo-dlg button:text-is("공유")'), said: (t) => m.waitForSelector(`.jo-dlg [role="status"]:has-text("${t}")`),
      end: async () => { assert.equal(await m.evaluate(() => window.__picks ?? 0), 0); assert.equal(await studies(m), orig); await c.close(); } };
  };
  const NAME = '시험_형상과 모양_Obsidian.md';
  const whole = (t) => { for (const x of [HEB, 'εἰκών', 'source_id: ', 'obsA', 'status: CANDIDATE', '깊은 글 (시험)']) assert(t.includes(x), x); };
  await check('PC: 첫 연결 화면과 저장 완료 화면에서 Markdown 내려받기', async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }); await c.addInitScript(vaultInit); const m = await c.newPage(); m.setDefaultTimeout(8000);
    await load(m); const orig = await studies(m); await m.evaluate(async () => { await window.__put('시험보관함/.obsidian/app.json', '{}'); await window.__put('시험보관함/02_연구물/하나님의 형상.md', '# 하나님의 형상\n'); });
    const h = (t) => m.waitForSelector(`.jo-dlg h2:text-is("${t}")`);
    const grab = async () => { const v = await m.evaluate(() => window.__dump()); const [dl] = await Promise.all([m.waitForEvent('download'), m.click('.jo-dlg button:text-is("Markdown 내려받기")')]); assert.equal(dl.suggestedFilename(), NAME); whole(fs.readFileSync(await dl.path(), 'utf8')); await m.waitForSelector('.jo-dlg [role="status"]:has-text("내려받았습니다")'); assert.deepEqual(await m.evaluate(() => window.__dump()), v); };
    await m.click('[data-testid="mode-commentary"], button:has-text("주석")'); await m.locator('.ws-items li', { hasText: '형상과' }).locator('button').first().click(); await m.click('[data-testid="ws-obsidian"]');
    await h('Obsidian 보관함 연결'); await grab(); assert.equal(await m.evaluate(() => window.__picks ?? 0), 0);
    await m.click('.jo-dlg button:text-is("보관함 폴더 고르기")'); await h('이 보관함이 맞습니까'); await m.click('.jo-dlg button:text-is("이 보관함에 저장")'); await h('저장 완료'); await grab();
    assert.equal(await studies(m), orig); await c.close();
  });
  await check('휴대폰 · 공유 기능 없음: 폴더를 묻지 않고 Markdown 내려받기', async () => {
    const { m, shareBtn, end } = await phone('Pixel 7', {}); await m.waitForTimeout(500); assert(!(await shareBtn.isVisible())); await m.screenshot({ path: path.join(SHOTS, 'phone.png') });
    const [dl] = await Promise.all([m.waitForEvent('download'), m.click('.jo-dlg button:text-is("Markdown 내려받기")')]); assert.equal(dl.suggestedFilename(), NAME); whole(fs.readFileSync(await dl.path(), 'utf8')); await end();
  });
  await check('휴대폰 Chrome: 같은 Markdown 을 글로 공유, 내려받기도 그대로', async () => {
    const { m, shareBtn, said, end } = await phone('Pixel 7', { share: 'ok' }); await shareBtn.click(); await said('공유 화면으로 보냈습니다'); await m.screenshot({ path: path.join(SHOTS, 'phone-share.png') });
    const d = await m.evaluate(() => window.__shared); assert.equal(`${d.title}.md`, NAME); assert.deepEqual(d.files, []); whole(d.text);
    const [dl] = await Promise.all([m.waitForEvent('download'), m.click('.jo-dlg button:text-is("Markdown 내려받기")')]); assert.equal(fs.readFileSync(await dl.path(), 'utf8'), d.text); await end();
  });
  await check('iPhone: .md 파일로 공유', async () => {
    const { m, shareBtn, said, end } = await phone('iPhone 13', { share: 'ok', ios: true }); await shareBtn.click(); await said('공유 화면으로 보냈습니다');
    const d = await m.evaluate(() => window.__shared); assert.deepEqual([d.title, d.text, d.files.length, d.files[0][0], d.files[0][1]], [undefined, undefined, 1, NAME, 'text/markdown']); whole(d.files[0][2]); await end();
  });
  await check('공유가 거절되면 내려받고, 취소하면 아무것도 만들지 않음', async () => {
    const x = await phone('Pixel 7', { share: 'NotAllowedError' }); const [dl] = await Promise.all([x.m.waitForEvent('download'), x.shareBtn.click()]); assert.equal(dl.suggestedFilename(), NAME); await x.said('공유할 수 없어 내려받았습니다'); await x.end();
    const y = await phone('Pixel 7', { share: 'AbortError' }); let n = 0; y.m.on('download', () => n++); await y.shareBtn.click(); await y.said('공유하지 않았습니다'); await y.m.waitForTimeout(500); assert.equal(n, 0); await y.end();
  });
  await browser.close();
  console.log(bad ? `\n실패 ${bad}` : '\n모두 통과'); process.exit(bad ? 1 : 0);
})();
