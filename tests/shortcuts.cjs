/* 공통 단축키 · 단축키 안내(Ctrl 유지) · 명령 팔레트 · 로고 홈 이동 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:shortcuts
 * 시험 자료는 이 파일이 만드는 합성 노트뿐이다. 한글 입력은 키 이벤트를 흉내 낸 것으로, 실제 입력기 확인을 대신하지 않는다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
let bad = 0;
async function check(name, fn) {
  try { const d = await fn(); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); } catch (e) { bad++; console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m || '조건 불일치'); };
const wait = (p, ms = 150) => p.waitForTimeout(ms);
const ready = (p) => p.waitForSelector('.verse');
const modeOf = (p) => p.evaluate(() => document.querySelector('.mode-btn.on')?.dataset.mode);
const chapter = (p) => p.textContent('.tb-title-text');
const hints = (p) => p.evaluate(() => [...document.querySelectorAll('.jk-hint')].map((h) => { const r = h.getBoundingClientRect(); return { id: h.dataset.command, t: h.textContent, x: r.x, y: r.y, w: r.width, h: r.height }; }));
const open = (p, sel) => p.locator(sel).count().then((n) => n > 0);
/** 한글 자판 상태에서 물리 키만 알려 주는 이벤트 */
const hangul = (p, o) => p.evaluate((o) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o })), o);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(5000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await ready(p); await wait(p, 400);

  console.log('홈');
  await check('로고를 누르면 마지막으로 읽던 장의 성경 읽기', async () => {
    await p.keyboard.press('ArrowRight'); await ready(p); await wait(p);
    const at = await chapter(p);
    await p.click('[data-mode="study"]'); await wait(p);
    await p.click('.tb-brand'); await wait(p);
    assert(await modeOf(p) === 'read' && await chapter(p) === at, `${await modeOf(p)} ${await chapter(p)}`);
    return at;
  });
  await check('키보드 Tab · Enter 로 로고 실행', async () => {
    await p.click('[data-mode="annotate"]'); await p.focus('.tb-brand'); await p.keyboard.press('Enter'); await wait(p);
    assert(await modeOf(p) === 'read');
  });
  await check('쓰던 노트를 저장하고 홈으로 (새로고침 뒤에도 남음)', async () => {
    await p.keyboard.press('Alt+2'); await wait(p); await p.keyboard.press('Alt+n');
    await p.waitForSelector('.rx-editor input, .rx-title input, input.rx-title', { timeout: 8000 }); await wait(p, 400);
    await p.keyboard.type('합성 연구 제목');
    await p.click('.tb-brand'); await wait(p, 60);
    assert(await modeOf(p) === 'read');
    await p.reload(); await ready(p); await p.keyboard.press('Alt+2'); await wait(p, 500);
    assert((await p.textContent('body')).includes('합성 연구 제목'), '제목이 남지 않음');
    await p.keyboard.press('Alt+1'); await wait(p);
  });

  console.log('단축키');
  await check('Alt+1~4 보기 모드', async () => {
    for (const [k, m] of [['2', 'study'], ['3', 'annotate'], ['4', 'sermon'], ['1', 'read']]) { await p.keyboard.press(`Alt+${k}`); await wait(p); assert(await modeOf(p) === m, `${k} → ${await modeOf(p)}`); }
  });
  await check('Alt+L 서재 · Alt+I 아이디어 노트 여닫기, Esc 로 닫힘', async () => {
    await p.keyboard.press('Alt+l'); await p.waitForSelector('[aria-label="연구 서재"][role=dialog]');
    await p.keyboard.press('Alt+i'); await p.waitForSelector('[aria-label="아이디어 노트"][role=dialog]');
    const at = await chapter(p); await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('ArrowRight'); await wait(p);
    assert(await chapter(p) === at, '덮인 본문의 장이 바뀜');
    await p.keyboard.press('Escape'); await wait(p); assert(!await open(p, '.lib.idea'), 'Esc 로 닫히지 않음');
  });
  await check('Esc 한 번에 창 하나: 위에 뜬 창이 먼저, 그다음 아이디어 노트', async () => {
    await p.keyboard.press('Alt+i'); await p.waitForSelector('.lib.idea'); await p.click('[data-idea-new]'); await p.click('[data-pick="idea-ref"]'); await p.waitForSelector('.popover');
    await p.keyboard.press('Escape'); await wait(p); assert(!await open(p, '.popover') && await open(p, '.lib.idea'), '두 창이 함께 닫힘'); await p.keyboard.press('Escape'); await wait(p); assert(!await open(p, '.lib.idea'));
  });
  await check('Ctrl+K 성구 검색은 그대로, 한글 자판에서도', async () => {
    await p.keyboard.press('Control+k'); await p.waitForSelector('[aria-label="성구 검색"][role=dialog]'); await p.keyboard.press('Escape'); await wait(p);
    await hangul(p, { key: 'ㅏ', code: 'KeyK', ctrlKey: true }); await p.waitForSelector('.xs'); await p.keyboard.press('Escape'); await wait(p); assert(!await open(p, '.xs'));
  });
  await check('Ctrl+S 는 저장 뒤 알림, 입력 중에도', async () => {
    await p.keyboard.press('Control+s'); await p.waitForFunction(() => document.body.textContent.includes('이 기기에 저장했습니다'));
  });
  await check('Ctrl+P 는 출력 창, 창 안에서는 브라우저 인쇄에 맡김', async () => {
    await p.keyboard.press('Control+p'); await p.waitForSelector('.print-dialog');
    // 새 디자인은 미리보기와 같은 쪽을 직접 인쇄한다 — 브라우저에 맡기는 것은 기존 디자인
    await p.selectOption('[aria-label="출력 디자인"]', 'classic');
    const taken = await p.evaluate(() => { const e = new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', ctrlKey: true, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
    assert(!taken); await p.keyboard.press('Alt+2'); await wait(p); assert(await modeOf(p) === 'read', '창 뒤에서 모드가 바뀜');
    await p.keyboard.press('Escape'); await wait(p);
  });
  await check('누르고 있어도 한 번만 실행', async () => {
    await hangul(p, { key: 'l', code: 'KeyL', altKey: true, repeat: true }); await wait(p); assert(!await open(p, '.lib'));
  });
  await check('한글 조합 중 · AltGr · Ctrl+Alt 는 실행하지 않음', async () => {
    await hangul(p, { key: 'ㅣ', code: 'KeyL', altKey: true, isComposing: true });
    await hangul(p, { key: 'l', code: 'KeyL', altKey: true, ctrlKey: true });
    await p.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', code: 'KeyL', altKey: true, modifierAltGraph: true, bubbles: true })));
    await wait(p); assert(!await open(p, '.lib'));
    await hangul(p, { key: 'ㅣ', code: 'KeyL', altKey: true }); await p.waitForSelector('.lib'); await p.keyboard.press('Escape'); await wait(p);
  });
  await check('복사 · 붙여넣기 · 실행 취소 · 서식 키를 가로채지 않음', async () => {
    const taken = await p.evaluate(() => ['c', 'v', 'x', 'a', 'z', 'y', 'f', 'b', 'i', 'u', 'n', 't', 'w', '1'].filter((k) => { const e = new KeyboardEvent('keydown', { key: k, code: /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, ctrlKey: true, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; }));
    assert(!taken.length, taken.join());
  });
  await check('글을 쓰는 중에는 새 노트 · ? 가 작동하지 않고 글자가 들어감', async () => {
    await p.keyboard.press('Alt+i'); await p.waitForSelector('.lib.idea'); await p.click('[data-idea-new]'); await p.waitForSelector('.lib.idea .ProseMirror'); await p.click('.lib.idea .ProseMirror');
    await p.keyboard.type('질문? 헬라어 λόγος 히브리어 דבר'); await p.keyboard.press('Alt+n'); await wait(p);
    const t = await p.textContent('.lib.idea .ProseMirror'); assert(t.includes('질문? 헬라어 λόγος 히브리어 דבר'), t); assert(!await open(p, '.jk-layer'));
    await p.keyboard.press('Control+s'); await wait(p, 400); await p.keyboard.press('Alt+h'); await wait(p, 300); assert(!await open(p, '.lib') && await modeOf(p) === 'read');
    await p.keyboard.press('Alt+i'); await p.waitForSelector('.lib.idea'); await wait(p, 300); assert((await p.textContent('.lib.idea')).includes('질문?') , '아이디어 노트가 남지 않음'); await p.keyboard.press('Escape'); await wait(p);
  });

  await check('느린 컴퓨터에서 모드를 빠르게 바꿔도 화면이 멈추지 않고 쓰던 노트가 남음', async () => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); c.setDefaultTimeout(15000); const m = await c.newPage(); let err = ''; m.on('pageerror', (e) => (err = e.message));
    await m.goto(URL); await ready(m); const s = await c.newCDPSession(m); await s.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await m.click('[data-mode="study"]'); await m.click('.rx-new'); await m.waitForSelector('.rx-editor input, input.rx-title'); await m.keyboard.type('빠른 전환');
    for (const k of [1, 2, 3, 4, 2, 1, 2, 1, 2]) { await m.keyboard.press(`Alt+${k}`); await wait(m, 60); }
    await wait(m, 800); assert(await open(m, '.topbar') && !err, err || '화면이 비었음'); assert((await m.textContent('body')).includes('빠른 전환'), '노트가 사라짐'); await c.close();
  });

  console.log('단축키 안내');
  const box = () => p.evaluate(() => JSON.stringify([...document.querySelectorAll('.topbar button, .verse')].slice(0, 60).map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })));
  await check('Ctrl 300ms 뒤 표시, 떼면 사라짐, 배치 그대로, 서로 겹치지 않음', async () => {
    const before = await box();
    await p.keyboard.down('Control'); await wait(p, 150); assert(!(await hints(p)).length, '너무 빨리 뜸'); await wait(p, 300);
    const h = await hints(p); assert(h.length >= 8, `안내 ${h.length}개`); assert(await box() === before, '배치가 바뀜');
    for (const a of h) for (const c of h) assert(a === c || a.x >= c.x + c.w || c.x >= a.x + a.w || a.y >= c.y + c.h || c.y >= a.y + a.h, `${a.id} · ${c.id} 겹침`);
    for (const a of h) assert(a.x >= 0 && a.y >= 0 && a.x + a.w <= 1440 && a.y + a.h <= 900, `${a.id} 화면 밖`);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/bn-hints.png` });
    await p.keyboard.up('Control'); assert(!(await hints(p)).length); return h.map((x) => x.t).join(' ');
  });
  await check('안내의 키가 실제 등록된 키와 같음 · 창세기 1장에서는 이전 장 제외', async () => {
    while (await p.isEnabled('[aria-label="이전 장"]')) { await p.keyboard.press('ArrowLeft'); await ready(p); await wait(p); }
    await p.keyboard.down('Control'); await wait(p, 400); const h = await hints(p); await p.keyboard.up('Control');
    assert(!h.some((x) => x.id === 'biblenote.chapter.prev') && h.some((x) => x.id === 'biblenote.chapter.next' && x.t === '→') && h.find((x) => x.id === 'common.home').t === 'Alt+H');
  });
  for (const [n, act] of [['Esc', () => p.keyboard.press('Escape')], ['창 포커스 상실', () => p.evaluate(() => window.dispatchEvent(new Event('blur')))], ['다른 키', () => p.keyboard.press('c')], ['클릭', () => p.mouse.click(700, 895)], ['휠', () => p.mouse.wheel(0, 1)]])
    await check(`${n} 로 안내 제거`, async () => { await p.keyboard.down('Control'); await wait(p, 400); assert((await hints(p)).length); await act(); await wait(p, 80); assert(!(await hints(p)).length); await wait(p, 400); assert(!(await hints(p)).length, '다시 뜸'); await p.keyboard.up('Control'); });
  await check('안내가 떠 있는 동안 화면이 바뀌면 갱신', async () => {
    await p.keyboard.down('Control'); await wait(p, 400); assert(!(await hints(p)).some((x) => x.id === 'common.new'));
    await p.evaluate(() => document.querySelector('[data-mode="study"]').click()); await wait(p, 500); assert((await hints(p)).some((x) => x.id === 'common.new')); await p.keyboard.up('Control'); await p.keyboard.press('Alt+1'); await wait(p);
  });

  console.log('명령 팔레트');
  await check('Ctrl+/ 열기 · 검색 · 방향키 · Enter 실행', async () => {
    await p.keyboard.press('Control+/'); await p.waitForSelector('.jk-palette'); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/bn-palette.png` });
    const all = await p.locator('.jk-item').count(); assert(await p.locator('.jk-group-name').allTextContents().then((x) => x.join() === '공통 기능,BibleNote'));
    await p.keyboard.type('모드'); await wait(p, 50); const n = await p.locator('.jk-item').count(); assert(n > 0 && n < all);
    const second = await p.locator('.jk-item').nth(1).getAttribute('data-command'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await wait(p);
    assert(!await open(p, '.jk-palette') && `biblenote.mode.${await modeOf(p)}` === second, second); await p.keyboard.press('Alt+1'); await wait(p); return `${all}개 중 ${n}개`;
  });
  await check('관련 검색어(묵상)로 찾기 · Esc 닫기 · 초점 복귀', async () => {
    await p.focus('[aria-label="설정"]'); await p.keyboard.press('Control+/'); await p.keyboard.type('묵상'); await wait(p, 50);
    assert(await p.locator('.jk-item').first().getAttribute('data-command') === 'biblenote.ideas');
    await p.keyboard.press('Escape'); await wait(p, 50); assert(!await open(p, '.jk-layer') && await p.evaluate(() => document.activeElement.getAttribute('aria-label')) === '설정');
  });
  await check('실행할 수 없는 기능은 나오지 않음', async () => {
    await p.keyboard.press('Control+/'); await p.keyboard.type('관련 구절'); await wait(p, 50); assert(!await p.locator('.jk-item').count()); await p.keyboard.press('Escape');
  });
  await check('팔레트가 열린 동안 본문은 움직이지 않음', async () => {
    const at = await chapter(p); await p.keyboard.press('Control+/'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Alt+2'); await wait(p); await p.keyboard.press('Escape'); assert(await chapter(p) === at && await modeOf(p) === 'read');
  });

  console.log('도움말 · 사용자 지정');
  await check('? 로 도움말, 공통과 전문 구분', async () => {
    await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('?'); await p.waitForSelector('.jk-help'); assert((await p.locator('.jk-h').allTextContents()).join() === '공통 단축키,BibleNote 단축키');
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/bn-help.png` }); await p.keyboard.press('Escape'); await wait(p, 50); assert(!await open(p, '.jk-help'));
  });
  const row = (id) => p.locator(`.sheet [data-command="${id}"]`);
  await check('설정에서 바꾸기 · 중복과 예약 키 거절', async () => {
    await p.click('[aria-label="설정"]'); await row('biblenote.library').locator('.jk-change').click(); const note = () => p.textContent('.sheet .jk-note');
    await p.keyboard.press('Alt+i'); assert((await note()).includes('이미'), await note()); await p.keyboard.press('Control+b'); assert((await note()).includes('다른 키'), await note());
    await p.keyboard.press('Alt+j'); assert((await note()).includes('바꿨습니다'), await note()); await p.keyboard.press('Escape'); await wait(p);
    await p.keyboard.press('Alt+l'); await wait(p); assert(!await open(p, '.lib')); await p.keyboard.press('Alt+j'); await p.waitForSelector('.lib'); await p.keyboard.press('Escape');
  });
  await check('새로고침 뒤에도 유지 · 안내 끄기 · 기본값 복원', async () => {
    await wait(p, 400); await p.reload(); await ready(p); await wait(p, 300); await p.keyboard.press('Alt+j'); await p.waitForSelector('.lib'); await p.keyboard.press('Escape'); await wait(p);
    await p.click('[aria-label="설정"]'); await p.click('.sheet .jk-toggle input'); await p.keyboard.press('Escape'); await wait(p); await p.keyboard.down('Control'); await wait(p, 450); assert(!(await hints(p)).length); await p.keyboard.up('Control');
    await p.click('[aria-label="설정"]'); await p.click('.sheet .jk-reset'); await p.keyboard.press('Escape'); await wait(p); await p.keyboard.press('Alt+l'); await p.waitForSelector('.lib'); await p.keyboard.press('Escape'); await wait(p);
    await p.keyboard.down('Control'); await wait(p, 450); assert((await hints(p)).length); await p.keyboard.up('Control');
  });
  await check('단추 설명에 단축키 표시', async () => { await p.hover('[data-ideas-btn]'); assert(await p.getAttribute('[data-ideas-btn]', 'title') === '아이디어 노트 (Alt+I)'); });
  await check('인쇄물에 안내가 나오지 않음', async () => { await p.keyboard.down('Control'); await wait(p, 400); await p.emulateMedia({ media: 'print' }); assert(await p.evaluate(() => getComputedStyle(document.querySelector('.jk-hints')).display) === 'none'); await p.emulateMedia({ media: 'screen' }); await p.keyboard.up('Control'); });

  console.log('macOS 자판 · 휴대폰');
  await check('macOS: ⌘ 안내, Option 글자 입력을 막지 않음', async () => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await c.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }));
    const m = await c.newPage(); await m.goto(URL); await ready(m); await wait(m, 400);
    await m.keyboard.down('Meta'); await wait(m, 400); const h = await hints(m); assert(h.some((x) => x.t.includes('⌥')), JSON.stringify(h.slice(0, 2))); await m.keyboard.up('Meta');
    await hangul(m, { key: '¬', code: 'KeyL', altKey: true }); await m.waitForSelector('.lib'); await m.focus('.lib input'); await hangul(m, { key: '¬', code: 'KeyL', altKey: true }); await wait(m); assert(await open(m, '.lib'), '입력칸에서 Option 이 가로채임'); await c.close();
  });
  await check('휴대폰: 안내와 단축키 설정이 보이지 않고 기존 화면 그대로', async () => {
    const c = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }); const m = await c.newPage(); await m.goto(URL); await ready(m); await wait(m, 300);
    await m.tap('[aria-label="설정"]'); await m.waitForSelector('.sheet'); assert(!await m.isVisible('.keys-panel')); assert(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await c.close();
  });
  await check('페이지 오류 없음', async () => assert(!errors.length, errors[0]));
  await b.close();
  console.log(bad ? `실패 ${bad}` : '모두 통과');
  process.exit(bad ? 1 : 0);
})();
