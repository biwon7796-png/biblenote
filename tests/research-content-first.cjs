/* 연구 본문 중심 화면 (BN-RESEARCH-CONTENT-FIRST-UI-01) — 실제 브라우저 검증, 합성 자료 · 격리된 프로필
 * 연구 정보 패널(데스크톱 단 · 겹침 · 휴대폰 시트) · 열림 기억 · 읽던 자리 · 서식 도구 자동 표시 · 색 단추 · 출력 제외 · 기록 불변
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/research-content-first.cjs
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const { SEED, dump, open, openNote, ready } = require('./research-content-first.fixture.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const results = [];
const assert = (c, m) => { if (!c) throw new Error(m); };
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.replace(/\x1b\[\d+m/g, '').split('\n').slice(0, process.env.VERBOSE ? 25 : 1).join(' ⏎ ')}`); }
}
const panel = (p) => p.locator('[data-testid="rx-ctx-panel"]');
const btn = (p) => p.locator('[data-testid="rx-ctx"]');
/** 화면에 보이는 단락의 화면 높이 */
const topOf = (p, text) => p.evaluate((t) => { const e = [...document.querySelectorAll('.rx-editor .ProseMirror h2')].find((x) => x.textContent === t); return e.getBoundingClientRect().top; }, text);
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function page(browser, width, height, touch = false) {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  c.setDefaultTimeout(15000);
  const p = await c.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()));
  p.on('dialog', (d) => void d.accept());
  await open(p, URL, SEED, 'cf-main');
  return p;
}

async function desktop(browser) {
  const p = await page(browser, 1440, 900);
  const before = await dump(p);
  await check('데스크톱: 처음에는 닫힘 · 머리에 번호·제목·범위·개수 요약만', async () => {
    assert(!(await panel(p).isVisible()), '패널 열림');
    assert(/태그 5/.test(await btn(p).innerText()) && /연결 \d+/.test(await btn(p).innerText()), await btn(p).innerText());
    for (const s of ['.rx-num', '.rx-ref', '.rx-title', '[data-testid="rx-color"]']) assert(await p.locator(`.rx-editor ${s}`).first().isVisible(), `${s} 없음`);
    assert((await p.locator('.rx-editor .rx-color').count()) === 0, '색 팔레트가 펼쳐져 있음');
    return (await btn(p).innerText()).replace(/\s+/g, ' ');
  });
  await check('데스크톱: 첫 화면에서 본문이 편집 칸의 75% 이상', async () => {
    const s = await p.evaluate(() => { const e = document.querySelector('.rx-editor').getBoundingClientRect(); const b = document.querySelector('.rx-editor .ProseMirror').getBoundingClientRect(); return (e.bottom - b.top) / e.height; });
    assert(s >= 0.75, s.toFixed(2)); return `${Math.round(s * 100)}%`;
  });
  await check('패널에 태그 관리·같은 구절·자동 연결·관련 성구·관련 연구·백링크가 모두 있음', async () => {
    await btn(p).click();
    const t = await panel(p).innerText();
    for (const x of ['같은 구절의 기록', '자동 연결', '본문에서 언급한 성구', '본문에서 언급한 연구', '이 노트를 가리키는 기록', '#율법']) assert(t.includes(x), `${x} 없음`);
    assert(await panel(p).locator('.rx-tag-input').isVisible(), '태그 입력 없음');
    assert((await p.locator('.rx-top .rx-tagline, .rx-top [data-testid="related-records"]').count()) === 0, '머리에 남아 있음');
  });
  await check('패널과 본문이 따로 스크롤되고 연구 본문 너비는 그대로', async () => {
    const r = await p.evaluate(() => { const a = document.querySelector('.rx-ctx-body'), b = document.querySelector('.rx-scroll'); b.scrollTop = 300; return [getComputedStyle(a).overflowY, a.scrollTop, b.scrollTop]; });
    assert(r[0] === 'auto' && r[1] === 0 && r[2] === 300, r.join());
    const w1 = await p.locator('.rx-editor .ProseMirror').evaluate((e) => e.offsetWidth);
    await btn(p).click(); const w0 = await p.locator('.rx-editor .ProseMirror').evaluate((e) => e.offsetWidth);
    assert(Math.abs(w0 - w1) <= 1, `${w0} → ${w1}`); return `${w0}px`;
  });
  await check('여닫아도 읽던 자리 유지 (연구 본문 · 성경 본문)', async () => {
    await p.evaluate(() => { document.querySelector('.rx-scroll').scrollTop = 1100; window.scrollTo(0, 1500); });
    await p.waitForTimeout(150);
    const verse = () => p.evaluate(() => { const y = document.querySelector('.topbar').getBoundingClientRect().bottom; return [...document.querySelectorAll('.chapter .verse')].find((v) => v.getBoundingClientRect().bottom > y + 1).id; });
    const a = [await topOf(p, '9. 단락 제목'), await verse()];
    await btn(p).click(); await p.waitForTimeout(200);
    const b = [await topOf(p, '9. 단락 제목'), await verse()];
    await btn(p).click(); await p.waitForTimeout(200);
    const c = [await topOf(p, '9. 단락 제목'), await verse()];
    assert(Math.abs(a[0] - b[0]) < 2 && Math.abs(a[0] - c[0]) < 2, `연구 ${a[0]} ${b[0]} ${c[0]}`);
    assert(a[1] === b[1] && a[1] === c[1], `성경 ${a[1]} ${b[1]} ${c[1]}`);
    return `성경 ${a[1]}`;
  });
  await check('너비 조절 · 다른 노트 · 새로고침 뒤에도 열림과 너비 기억, 닫으면 닫힘 기억', async () => {
    await btn(p).click();
    const w0 = (await panel(p).boundingBox()).width;
    const h = panel(p).locator('[role="separator"]');
    assert((await h.getAttribute('aria-label')) === '연구 정보 너비 조절', '이름');
    await h.focus(); await p.keyboard.press('ArrowRight');
    const w1 = (await panel(p).boundingBox()).width;
    assert(w1 < w0, `${w0} → ${w1}`);
    await openNote(p, 'cf-b1'); assert(await panel(p).isVisible(), '다른 노트에서 닫힘');
    await p.waitForTimeout(600); await p.reload(); await ready(p); await openNote(p, 'cf-main');
    assert(await panel(p).isVisible(), '새로고침 뒤 닫힘');
    const w2 = (await panel(p).boundingBox()).width; assert(Math.abs(w2 - w1) <= 1, `너비 ${w1} → ${w2}`);
    await p.click('[aria-label="연구 정보 닫기"]'); await p.waitForTimeout(600); await p.reload(); await ready(p); await openNote(p, 'cf-main');
    assert(!(await panel(p).isVisible()), '닫힘을 기억하지 못함');
    return `${w0} → ${w2}px`;
  });
  await check('보기만 했을 때 연구 기록 불변', async () => assert((await dump(p)) === before, '기록이 바뀜'));

  await check('서식 도구: 읽을 때 숨김 → 본문을 누르면 표시, 글줄은 제자리 → 떠나면 숨김', async () => {
    const tb = p.locator('.rx-editor .rt-toolbar');
    assert(!(await tb.isVisible()), '읽을 때 보임');
    await p.evaluate(() => { document.querySelector('.rx-scroll').scrollTop = 700; });
    const y0 = await topOf(p, '7. 단락 제목');
    await p.locator('.rx-editor .ProseMirror h2', { hasText: /^7\. 단락/ }).click();
    await tb.waitFor({ state: 'visible' });
    const y1 = await topOf(p, '7. 단락 제목');
    assert(Math.abs(y0 - y1) < 2, `표시 ${y0} → ${y1}`);
    assert(await p.evaluate(() => getSelection().isCollapsed), '글자가 잘못 선택됨');
    await p.locator('.rx-list-head h2').click();
    await tb.waitFor({ state: 'hidden' });
    const y2 = await topOf(p, '7. 단락 제목');
    assert(Math.abs(y0 - y2) < 2, `숨김 ${y0} → ${y2}`);
    return `${Math.round(y0)} · ${Math.round(y1)} · ${Math.round(y2)}px`;
  });
  await check('서식 도구: 굵게·글자색 팝업을 쓰는 동안 유지되고 저장됨', async () => {
    const para = p.locator('.rx-editor .ProseMirror p').first();
    await para.click(); await p.waitForTimeout(400); await p.keyboard.press('Control+Home'); await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('Shift+ArrowRight');
    const tb = p.locator('.rx-editor .rt-toolbar');
    await tb.locator('button[aria-label^="굵게"]').click();
    assert(await tb.isVisible(), '굵게 뒤 사라짐');
    await tb.locator('button[aria-label*="글자색"], button[aria-label*="글자 색"]').last().click();
    await p.waitForSelector('.rt-pop'); await p.waitForTimeout(150);
    assert(await tb.isVisible(), '팝업을 여니 사라짐');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(1200);
    const n = JSON.parse(await dump(p)).find((x) => x.id === 'cf-main');
    assert(/^<p[^>]*><strong>율법<\/strong>/.test(n.rich), n.rich.slice(0, 60) + ' … ' + (n.rich.match(/.{12}<strong>.*?<\/strong>/) ?? ['굵은 글자 없음'])[0]);
    assert(n.rich.includes('24. 단락 제목') && n.rich.includes('תּוֹרָה'), '본문 손실');
  });
  await check('색 단추 하나: 누르면 8색, 고르면 저장되고 닫힘', async () => {
    await p.click('[data-testid="rx-color"]');
    const g = p.locator('[role="radiogroup"][aria-label="연구 색"]');
    assert((await g.locator('[role="radio"]').count()) === 8, '8색 아님');
    await g.locator('[aria-label="연구 색 초록"]').click();
    assert((await g.count()) === 0, '닫히지 않음');
    await p.waitForTimeout(700);
    assert(JSON.parse(await dump(p)).find((x) => x.id === 'cf-main').color === '#9BC88E', '저장 안 됨');
  });
  await check('패널에서 태그를 넣고 빼면 저장 · 요약 개수 갱신', async () => {
    await btn(p).click();
    await p.fill('.rx-tag-input', '새태그'); await p.press('.rx-tag-input', 'Enter');
    assert(/태그 6/.test(await btn(p).innerText()), await btn(p).innerText());
    await p.click('[aria-label="태그 율법 빼기"]'); await p.waitForTimeout(700);
    assert(JSON.parse(await dump(p)).find((x) => x.id === 'cf-main').tags.join() === '자유,창조신학,새 언약,요한복음,새태그', '태그 저장');
  });
  await check('전체 화면에서도 패널이 옆 단 · 가로 넘침 없음', async () => {
    await p.click('[aria-label="전체 화면 편집"]'); await p.waitForTimeout(200);
    const a = await panel(p).boundingBox(), b = await p.locator('.rx-editor .ProseMirror').boundingBox();
    assert(b.x + b.width <= a.x + 1 && (await overflow(p)) <= 0, JSON.stringify([a, b]));
    await p.click('[aria-label="전체 화면 끝내기"]');
  });
  await check('출력 미리보기에 관리 패널·편집 도구가 없음', async () => {
    await p.click('[aria-label="출력"]');
    await p.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 40000 });
    const t = (await p.locator('.bn-pa-preview').first().innerText()).replace(/\s/g, '');
    assert(t.includes('1.단락제목'), '연구 본문이 없음');
    for (const x of ['연구 정보', '자동 연결', '같은 구절의 기록', '이 노트를 가리키는', '#자유', '새태그', '범위 수정']) assert(!t.includes(x.replace(/\s/g, '')), `${x} 이 출력됨`);
    await p.emulateMedia({ media: 'print' });
    assert(!(await panel(p).isVisible()), '인쇄 매체에서 패널 보임');
    await p.emulateMedia({ media: 'screen' });
  });
  await check('데스크톱 콘솔 오류 없음', async () => assert(!p.errors.length, p.errors.join(' | ')));
  await p.context().close();
}

async function narrow(browser) {
  const p = await page(browser, 1100, 800);
  await check('좁은 데스크톱(1100px): 겹쳐 열림 · Esc 로 닫히고 초점 복귀 · 새로고침 뒤 닫힘', async () => {
    await btn(p).click();
    assert((await panel(p).getAttribute('data-ctx-mode')) === 'drawer', await panel(p).getAttribute('data-ctx-mode'));
    await p.keyboard.press('Escape');
    assert(!(await panel(p).isVisible()), '안 닫힘');
    assert(await btn(p).evaluate((e) => e === document.activeElement), '초점이 돌아오지 않음');
    assert((await overflow(p)) <= 0 && !p.errors.length, p.errors.join());
  });
  await p.context().close();
}

async function tablet(browser) {
  const p = await page(browser, 820, 1180, true);
  await check('태블릿(820px): 옆 단 · 읽던 자리 유지 · 가로 넘침 없음', async () => {
    assert(!(await panel(p).isVisible()), '처음부터 열림');
    await p.evaluate(() => { document.querySelector('.rx-editor').scrollTop = 1400; });
    const mark = () => p.evaluate(() => { const top = document.querySelector('.rx-head').getBoundingClientRect().top; const e = [...document.querySelectorAll('.rx-editor .ProseMirror > *')]; return e.findIndex((x) => x.getBoundingClientRect().bottom > top + 1); });
    const a = await mark();
    await btn(p).evaluate((e) => e.click()); await p.waitForTimeout(250);
    assert((await panel(p).getAttribute('data-ctx-mode')) === 'side', '옆 단 아님');
    const b = await mark();
    const y = await p.evaluate(() => { const e = document.querySelector('.rx-ctx-body'); e.scrollTop = 40; return document.querySelector('.rx-editor').scrollTop; });
    await p.click('[aria-label="연구 정보 닫기"]'); await p.waitForTimeout(250);
    const c = await mark();
    assert(a === b && a === c && y > 0, `${a} ${b} ${c}`);
    assert((await overflow(p)) <= 0 && !p.errors.length, p.errors.join());
    return `단락 ${a}`;
  });
  await p.context().close();
}

async function mobile(browser) {
  const p = await page(browser, 390, 844, true);
  const before = await dump(p);
  await check('휴대폰(390px): 요약 단추 → 아래 시트 · 화면 72% 이하 · 바깥을 누르면 닫힘', async () => {
    assert(!(await panel(p).isVisible()), '처음부터 열림');
    await btn(p).tap(); await p.waitForTimeout(300);
    const b = await panel(p).boundingBox();
    assert((await panel(p).getAttribute('data-ctx-mode')) === 'sheet' && Math.abs(b.y + b.height - 844) <= 1 && b.width === 390 && b.height <= 844 * 0.72 + 1, JSON.stringify(b));
    await panel(p).locator('.rx-related-row[data-kind="back"] > summary').tap();
    assert(await panel(p).locator('.rx-link').first().isVisible(), '백링크 안 열림');
    await p.touchscreen.tap(195, 120); await p.waitForTimeout(150);
    assert(!(await panel(p).isVisible()), '안 닫힘');
    return `${Math.round(b.height)}px`;
  });
  await check('휴대폰: 시트에서 다른 연구로 이동하면 시트가 닫히고 그 연구가 열림', async () => {
    await btn(p).tap();
    await panel(p).locator('.rx-link[data-note-id="cf-b2"]').first().tap();
    await p.waitForSelector('.rx-editor[data-rx-editor="cf-b2"]');
    assert(!(await panel(p).isVisible()), '시트가 남음');
    assert((await dump(p)) === before, '기록이 바뀜');
  });
  await check('휴대폰: 읽기 ↔ 편집 전환 때 읽던 단락 유지 · 편집에서만 서식 도구', async () => {
    await p.click('[aria-label="연구 노트 닫기"]'); await openNote(p, 'cf-main');
    assert((await p.locator('.rx-editor .rt-toolbar').count()) === 0, '읽기에 도구');
    await p.evaluate(() => { document.querySelector('.rx-editor').scrollTop = 2500; });
    const mark = () => p.evaluate(() => { const r = document.querySelector('.rx-editor'); const y = r.classList.contains('reading') ? r.querySelector('.rx-head').getBoundingClientRect().bottom : r.querySelector('.rx-scroll').getBoundingClientRect().top; return [...r.querySelectorAll('.ProseMirror > *')].findIndex((x) => x.getBoundingClientRect().bottom > y + 2); });
    const a = await mark();
    await p.click('[data-testid="rx-edit"]'); await p.waitForTimeout(300);
    const b = await mark(); assert(await p.locator('.rx-editor .rt-toolbar').isVisible(), '편집에 도구 없음');
    await p.click('[data-testid="rx-read"]'); await p.waitForTimeout(300);
    const c = await mark();
    assert(a > 5 && Math.abs(a - b) <= 1 && Math.abs(a - c) <= 1, `${a} → ${b} → ${c}`);
    assert((await overflow(p)) <= 0 && !p.errors.length, p.errors.join());
    return `단락 ${a} → ${b} → ${c}`;
  });
  await p.context().close();
}

(async () => {
  const browser = await chromium.launch();
  await Promise.all([desktop(browser), narrow(browser), tablet(browser), mobile(browser)]);
  await browser.close();
  const n = results.filter(Boolean).length;
  console.log(`\n${n}/${results.length} 통과`);
  process.exit(n === results.length ? 0 : 1);
})();
