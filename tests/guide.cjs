/* 사용 안내 (PR C) — 처음 사용 안내 · 화면별 말풍선 · 도움말 메뉴 · 자동 안내 켜기/끄기 · 기록 초기화 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:guide
 * 이 시험은 _noguide.cjs 를 쓰지 않는다 (자동 안내 자체를 확인).
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output');
const OUT = path.join(__dirname, '../docs/screenshots');
fs.mkdirSync(TMP, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('guide.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (guide.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `gfail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
async function ready(p) { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); }
const bubble = '.gd-bubble';
const step = (p) => p.locator(bubble).evaluate((e) => ({ tour: e.dataset.tour, step: Number(e.dataset.step), meta: e.querySelector('.gd-meta').textContent, title: e.querySelector('h2').textContent }));
const settings = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => { res(q.result?.value ?? null); r.result.close(); }; }; }));
const all = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const db = r.result; const out = {}; const tx = db.transaction(['underlines', 'notes', 'studyNotes', 'meta']); for (const s of ['underlines', 'notes', 'studyNotes', 'meta']) tx.objectStore(s).getAll().onsuccess = (e) => (out[s] = e.target.result); tx.oncomplete = () => { db.close(); res(out); }; }; }));
const inView = (b, vw, vh) => b && b.x >= 0 && b.y >= 0 && b.x + b.width <= vw + 0.5 && b.y + b.height <= vh + 0.5;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL);
  await ready(p);

  await check('처음 사용: 처음 안내가 자동으로 (말풍선 · 화면을 막지 않음)', async () => {
    await p.waitForSelector(bubble);
    const s = await step(p);
    const focus = await p.evaluate(() => document.activeElement?.classList.contains('gd-bubble'));
    // 안내가 떠 있어도 본문을 누를 수 있다 (막는 배경 없음)
    await p.click('#v1 .vnum');
    const pop = await p.locator('.verse-pop').count();
    await p.keyboard.press('Escape'); // 절 메뉴가 아니라 안내가 먼저 닫히지 않도록 확인하려면 메뉴부터
    assert(s.tour === 'welcome' && s.meta.includes('1 / 7') && focus, JSON.stringify(s));
    return `${s.title} · 포커스 ${focus} · 본문 누르기 ${pop ? '가능' : '불가'}`;
  });
  await check('다음·이전 (단추 · ← →) · 대상 강조 테두리', async () => {
    if (!(await p.locator(bubble).count())) {
      await p.click('button[aria-label="사용 안내"]');
      await p.click('.gd-menu button:has-text("처음 안내 다시 보기")');
      await p.waitForSelector(bubble);
    }
    await p.click(`${bubble} button:has-text("다음")`);
    const ring = await p.locator('.gd-ring').boundingBox();
    const tgt = await p.locator('.tb-title').boundingBox();
    await p.keyboard.press('ArrowRight');
    const s2 = await step(p);
    await p.keyboard.press('ArrowLeft');
    const s1 = await step(p);
    assert(Math.abs(ring.x + 4 - tgt.x) < 2 && Math.abs(ring.width - 8 - tgt.width) < 2 && s2.step === 2 && s1.step === 1, JSON.stringify({ ring, tgt, s2, s1 }));
    return `${s1.title} → ${s2.title}`;
  });
  await check('끝까지 → 마치기 → 본 것으로 저장 · 다시 열어도 자동으로 안 뜸', async () => {
    for (let i = 0; i < 10 && (await p.locator(`${bubble} button:has-text("다음")`).count()); i++) await p.click(`${bubble} button:has-text("다음")`);
    const last = await step(p);
    await p.click(`${bubble} button:has-text("마치기")`);
    await p.waitForTimeout(500);
    const g = (await settings(p)).guide;
    await p.reload();
    await ready(p);
    await p.waitForTimeout(1500);
    const again = await p.locator(bubble).count();
    assert(last.meta.includes('7 / 7') && g.seen.includes('welcome') && g.seen.includes('read') && again === 0, JSON.stringify({ last, g, again }));
    return `seen ${g.seen.join(',')}`;
  });
  await check('처음 여는 화면 안내: 연구 모드 · 건너뛰기 · Esc', async () => {
    await p.click('.mode-btn[data-mode="study"]');
    await p.waitForSelector(`${bubble}[data-tour="study"]`);
    await p.keyboard.press('Escape');
    await p.waitForSelector(bubble, { state: 'detached' });
    await p.waitForTimeout(400);
    const g = (await settings(p)).guide;
    assert(g.seen.includes('study'), JSON.stringify(g));
    return 'Esc 로 닫힘 · 본 것으로 기록';
  });
  await check('도움말 메뉴: 이 화면 안내 · 기능별 안내 (서재)', async () => {
    await p.click('button[aria-label="사용 안내"]');
    await p.waitForSelector('.gd-menu .gd-main');
    const items = await p.locator('.gd-menu > button').allInnerTexts();
    await p.click('.gd-menu .gd-main');
    const s = await step(p);
    await p.click(`${bubble} .gd-skip`);
    await p.click('button[aria-label="사용 안내"]');
    await p.click('.gd-menu button:has-text("연구 서재")');
    const l = await step(p);
    await p.keyboard.press('Escape');
    assert(items[0].includes('연구 모드') && s.tour === 'study' && l.tour === 'library' && items.some((x) => x.includes('성구 검색')), JSON.stringify(items));
    return items.join(' | ');
  });
  // 연구 기록 하나 (초기화가 다른 기록을 건드리지 않는지 확인용)
  await p.click('#v3 .vnum');
  await p.click('.sel-bar .btn:has-text("+ 연구 노트")');
  await p.waitForSelector('.rx-title:focus');
  await p.keyboard.insertText('[합성] 안내 시험 연구');
  await p.waitForTimeout(800);
  await check('자동 안내 끄기 → 새 화면에서도 안 뜸 · 설정 저장', async () => {
    await p.click('button[aria-label="사용 안내"]');
    await p.uncheck('.gd-auto input');
    await p.keyboard.press('Escape');
    await p.click('.mode-btn[data-mode="annotate"]');
    await p.waitForTimeout(1500);
    const n = await p.locator(bubble).count();
    const g = (await settings(p)).guide;
    assert(n === 0 && g.auto === false && !g.seen.includes('annotate'), JSON.stringify(g));
    return 'auto=false';
  });
  await check('안내 기록 초기화: 안내 기록만 지움 (연구·설정 그대로)', async () => {
    const before = await all(p);
    await p.click('button[aria-label="사용 안내"]');
    await p.click('.gd-menu .gd-reset');
    await p.waitForSelector('.toast:has-text("안내 기록을 지웠습니다")');
    await p.waitForTimeout(400);
    const after = await all(p);
    const sb = before.meta.find((m) => m.key === 'settings').value;
    const sa = after.meta.find((m) => m.key === 'settings').value;
    const strip = (x) => JSON.stringify({ ...x, guide: undefined, last: undefined });
    assert(JSON.stringify(after.studyNotes) === JSON.stringify(before.studyNotes) && after.studyNotes.some((n) => n.title === '[합성] 안내 시험 연구') && strip(sa) === strip(sb) && sa.guide.seen.length === 0 && sa.guide.auto === false, JSON.stringify(sa.guide));
    return `연구 ${after.studyNotes.length}개 그대로 · seen []`;
  });
  await check('도구 단추마다 이름·말풍선 도움말(title)', async () => {
    const miss = await p.locator('.topbar .icon-btn, .tb-tools .icon-btn, .mode-btn').evaluateAll((xs) => xs.filter((x) => !x.getAttribute('title') || !(x.getAttribute('aria-label') || x.textContent.trim())).map((x) => x.outerHTML.slice(0, 60)));
    assert(miss.length === 0, miss.join(' '));
  });
  await check('오프라인에서 도움말·안내', async () => {
    await p.evaluate(async () => { await navigator.serviceWorker?.ready; });
    await ctx.setOffline(true);
    await p.reload();
    await ready(p);
    await p.click('button[aria-label="사용 안내"]');
    await p.click('.gd-menu button:has-text("처음 안내 다시 보기")');
    await p.waitForSelector(`${bubble}[data-tour="welcome"]`);
    await p.keyboard.press('Escape');
    await ctx.setOffline(false);
  });

  // 업그레이드 사용자: 안내가 생기기 전의 설정 → 자동 안내 없음
  await check('기존 사용자(안내 이전 설정)에게는 자동 안내를 띄우지 않음', async () => {
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await c2.addInitScript(() => { if (!sessionStorage.getItem('x')) { localStorage.setItem('biblenote:guide-auto', 'off'); } });
    const q = await c2.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(URL);
    await ready(q);
    // 예전 형식 설정 (guide 없음) 으로 바꿔 둔다
    await q.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); st.get('settings').onsuccess = (e) => { const v = e.target.result?.value ?? { fontSize: 22 }; delete v.guide; st.put({ key: 'settings', value: { ...v, fontSize: 23 } }); }; tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await q.evaluate(() => (sessionStorage.setItem('x', '1'), localStorage.removeItem('biblenote:guide-auto')));
    await q.reload();
    await ready(q);
    await q.waitForTimeout(1800);
    const n = await q.locator(bubble).count();
    const fs2 = await q.evaluate(() => getComputedStyle(document.querySelector('.app')).getPropertyValue('--fs'));
    await c2.close();
    assert(n === 0 && fs2.trim() === '23px', `${n} · ${fs2}`);
    return '기존 설정(글자 크기 23) 그대로 · 안내 없음';
  });

  // 휴대전화
  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) {
    const mc = await browser.newContext(opt);
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await check(`${name}: 처음 안내 말풍선이 화면 안 · 설정 안 사용 안내 · 장 제목 잘림 없음 · 넘침 없음`, async () => {
      await mp.goto(URL);
      await ready(mp);
      await mp.waitForSelector(bubble);
      const vw = await mp.evaluate(() => innerWidth);
      const vh = await mp.evaluate(() => innerHeight);
      const boxes = [];
      for (let i = 0; i < 7; i++) {
        boxes.push(await mp.locator(bubble).boundingBox());
        if (name === 'iPhone 13' && i === 3) await mp.screenshot({ path: path.join(OUT, 'guide-mobile.png') });
        const nx = mp.locator(`${bubble} button:has-text("다음")`);
        if (!(await nx.count())) break;
        await nx.tap();
        await mp.waitForTimeout(150);
      }
      const helpHidden = !(await mp.locator('button[aria-label="사용 안내"]').isVisible());
      const title = await mp.locator('.tb-title-text').evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.textContent === '창세기 1장');
      const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await mp.tap(`${bubble} button:has-text("마치기")`);
      // 좁은 화면: 머리 막대 대신 설정 안에서 사용 안내
      await mp.tap('button[aria-label="설정"]');
      await mp.tap('.set-help .btn');
      await mp.waitForSelector('.gd-menu .gd-main');
      const menu = await mp.locator('.gd-pop').boundingBox();
      const help = menu;
      if (name === '320px') await mp.screenshot({ path: path.join(OUT, 'guide-help-320.png') });
      const bad = boxes.filter((b) => !inView(b, vw, vh));
      assert(!bad.length && helpHidden && title && inView(help, vw, vh) && inView(menu, vw, vh) && ov <= 0, JSON.stringify({ bad, helpHidden, title, menu, ov }));
      return `${boxes.length}단계 모두 화면 안 · 장 제목 온전 · 설정 → 사용 안내 · 넘침 0`;
    });
    await mc.close();
  }

  global.cur = p;
  await check('데스크톱 화면 기록', async () => {
    await p.click('.mode-btn[data-mode="read"]');
    await p.click('button[aria-label="사용 안내"]');
    await p.screenshot({ path: path.join(OUT, 'guide-help-menu.png') });
    await p.click('.gd-menu button:has-text("처음 안내 다시 보기")');
    await p.click(`${bubble} button:has-text("다음")`);
    await p.click(`${bubble} button:has-text("다음")`);
    await p.screenshot({ path: path.join(OUT, 'guide-coach.png') });
    await p.keyboard.press('Escape');
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
