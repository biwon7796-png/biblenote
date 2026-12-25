/* 브랜드 영역 → 홈 이동 (BRAND-HOME-NAVIGATION-01) — 실제 브라우저 검증. 모든 자료는 합성이며 임시 프로필에서만 쓴다.
 * 홈 = 마지막으로 읽던 장의 성경 읽기 모드.
 * 사용: npm run build && npm run preview (다른 창) → node tests/brand-home.cjs
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const NOW = '2026-12-01T00:00:00.000Z';
const note = (id, title, rich) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: [], sources: [] });
const assert = (c, m) => { if (!c) throw new Error(m); };
const results = [];
const check = async (name, fn) => { try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); } catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`); } };
const seed = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const dbNote = (p, id) => p.evaluate((id) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').get(id); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), id);
const mode = (p) => p.locator('.mode-btn[aria-selected="true"]').getAttribute('data-mode');
const title = (p) => p.locator('.tb-title-text').innerText();
const toMode = async (p, m) => { await p.click(`.mode-btn[data-mode="${m}"]`); await p.waitForTimeout(150); };
const failPut = (p, on) => p.evaluate((on) => { if (!window.__origPut) window.__origPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = on ? function (v, k) { if (this.name === 'studyNotes') throw new DOMException('합성 저장 실패', 'QuotaExceededError'); return window.__origPut.call(this, v, k); } : window.__origPut; }, on);
const waitSave = (p, s) => p.waitForSelector(`[data-testid="save-status"][data-state="${s}"]`, { timeout: 9000 });
const isHome = async (p, chapter) => {
  await p.waitForFunction(() => document.querySelector('.mode-btn[aria-selected="true"]')?.dataset.mode === 'read');
  assert((await title(p)) === chapter, `장 ${await title(p)}`);
  assert(await p.locator('.verse').first().isVisible(), '본문이 보이지 않음');
  assert(!(await p.locator('.study').count()), '연구 노트 패널이 남음');
  assert(await p.evaluate(() => window.__alive === 1), '페이지가 새로 열림');
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (o) => {
    const ctx = await browser.newContext(o); ctx.setDefaultTimeout(10000);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL); await p.waitForSelector('.verse');
    await seed(p, [note('bh-a', '[합성] 홈 시험', '<p dir="auto">처음 글</p>')]);
    await p.evaluate(() => { localStorage.setItem('bh-login-probe', 'L'); sessionStorage.setItem('bh-login-probe', 'S'); });
    await p.reload(); await p.waitForSelector('.verse');
    await p.click('button[aria-label="다음 장"]'); await p.waitForFunction(() => /2/.test(document.querySelector('.tb-title-text').textContent));
    await p.waitForSelector('.verse');
    await p.evaluate(() => { window.__alive = 1; });
    return p;
  };
  const p = await open({ viewport: { width: 1440, height: 900 } });
  const CH = await title(p);
  const hist = await p.evaluate(() => history.length);

  await check('단추 하나 · 레이블 ‘홈으로 이동’ · 포인터 커서 · 은은한 호버', async () => {
    const b = p.getByRole('button', { name: '홈으로 이동', exact: true });
    assert((await b.count()) === 1, '단추 수');
    await p.hover('.tb-name'); await p.waitForTimeout(250);
    const s = await p.evaluate(() => [getComputedStyle(document.querySelector('.tb-brand')).cursor, getComputedStyle(document.querySelector('.tb-wordmark')).opacity]);
    assert(s[0] === 'pointer' && s[1] === '0.78', s.join());
  });
  for (const [what, sel] of [['로고', '.tb-logo'], ['앱 이름', '.tb-name'], ['부제', '.tb-name-ko']])
    await check(`${what} 클릭: 연구 모드 → 읽던 장의 성경 읽기`, async () => { await toMode(p, 'study'); assert((await mode(p)) === 'study', '준비'); await p.click(sel); await isHome(p, CH); });
  await check('키보드: Tab 첫 단추 · 초점 표시 · Enter 와 Space', async () => {
    for (const k of ['Enter', 'Space']) {
      await toMode(p, 'annotate');
      await p.evaluate(() => { document.activeElement?.blur(); getSelection().removeAllRanges(); });
      await p.focus('.tb-title'); await p.keyboard.press('Shift+Tab');
      const f = await p.evaluate(() => { const e = document.activeElement; return [e.className, getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth]; });
      assert(f[0] === 'tb-brand' && f[1] === 'solid' && f[2] === '2px', f.join());
      await p.keyboard.press(k); await isHome(p, CH);
    }
  });
  await check('하위 화면: 주석 · 설교 준비 · 연구 노트 패널 → 홈', async () => {
    for (const m of ['annotate', 'sermon']) { await toMode(p, m); await p.click('.tb-brand'); await isHome(p, CH); }
    await p.click('button[aria-label="연구 노트"]'); await p.waitForSelector('.study'); await p.click('.tb-brand'); await isHome(p, CH);
  });
  await check('읽던 위치 보호: 읽기에서 누르면 스크롤이 그대로', async () => {
    await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(400);
    const y = await p.evaluate(() => scrollY); assert(y > 100, `준비 ${y}`);
    await p.click('.tb-brand'); await p.waitForTimeout(200);
    assert((await p.evaluate(() => scrollY)) === y, '스크롤이 바뀜');
  });
  await check('주석 집중 읽기(본문 가림) → 홈: 가리기 전 자리로', async () => {
    await p.click('button[aria-label="이전 장"]'); await p.waitForSelector('.verse'); await toMode(p, 'annotate');
    const t = await title(p);
    await p.locator('[id="v1"] button[class*="verse-study"], [id="v1"] .ws-vicon, [id="v1"] button[aria-label*="연구"]').first().click();
    await p.waitForSelector('button[aria-label="집중 읽기"]'); await p.waitForTimeout(500);
    await p.evaluate(() => window.scrollTo(0, 500)); await p.waitForTimeout(400); const y = await p.evaluate(() => scrollY); assert(y > 100, `준비 ${y}`);
    await p.click('button[aria-label="집중 읽기"]'); await p.waitForTimeout(300); await p.click('.tb-brand'); await isHome(p, t); await p.waitForTimeout(300);
    const n = await p.evaluate(() => scrollY); assert(Math.abs(n - y) < 5, `${y} → ${n}`);
    await p.click('button[aria-label="다음 장"]'); await p.waitForFunction((c) => document.querySelector('.tb-title-text').textContent.trim() === c.trim(), CH);
    return `${y} → ${n}`;
  });
  await check('성구 검색: 닫고 홈 (검색 화면은 막대를 덮는 전체 화면)', async () => {
    await p.keyboard.press('Control+k'); await p.waitForSelector('.xs');
    const covered = await p.evaluate(() => { const r = document.querySelector('.tb-logo').getBoundingClientRect(); return !document.elementFromPoint(r.x + 5, r.y + 5).closest('.tb-brand'); });
    await p.click('button[aria-label="성구 검색 닫기"]'); await p.click('.tb-brand'); await isHome(p, CH);
    return covered ? '검색 중에는 브랜드 영역이 가려짐' : '';
  });
  const ED = '.rx-editor .ProseMirror';
  const edit = async (t) => {
    if (await p.locator('button[aria-label="이전 장"]').isEnabled() && (await title(p)) === CH) await p.click('button[aria-label="이전 장"]');
    await p.waitForSelector('.verse'); await toMode(p, 'study');
    await p.locator('.rx-item', { hasText: '홈 시험' }).first().click(); await p.waitForSelector(ED);
    await p.click(ED); await p.keyboard.press('Control+End'); await p.keyboard.type(t);
  };
  await check('편집 직후(자동저장 전) 홈 → 입력이 저장되고 새로고침 뒤에도 남음', async () => {
    await edit(' 홈직전입력'); await p.click('.tb-brand'); await isHome(p, await title(p));
    await waitSave(p, 'saved'); assert((await dbNote(p, 'bh-a')).rich.includes('홈직전입력'), 'DB 에 없음');
  });
  await check('저장 실패 중 홈 → 실패 표시 유지 · 입력은 메모리에 남아 회복 뒤 저장', async () => {
    await failPut(p, true); await edit(' 실패중입력'); await waitSave(p, 'error');
    await p.click('.tb-brand'); await isHome(p, await title(p)); await waitSave(p, 'error');
    assert(!(await dbNote(p, 'bh-a')).rich.includes('실패중입력'), '준비');
    await failPut(p, false); await waitSave(p, 'saved');
    assert((await dbNote(p, 'bh-a')).rich.includes('홈직전입력 실패중입력'), (await dbNote(p, 'bh-a')).rich);
  });
  await check('로그인 저장소 유지 · 방문 기록을 늘리지 않음 · 뒤로/앞으로 뒤에도 자료 그대로', async () => {
    assert((await p.evaluate(() => localStorage.getItem('bh-login-probe') + sessionStorage.getItem('bh-login-probe'))) === 'LS', '저장소');
    assert((await p.evaluate(() => history.length)) === hist, '방문 기록 수');
    await p.goBack(); await p.goForward(); await p.waitForSelector('.verse');
    assert((await mode(p)) === 'read', '읽기'); assert((await dbNote(p, 'bh-a')).rich.includes('실패중입력'), '자료');
  });
  for (const [name, w, h] of [['태블릿 768', 768, 1024], ['큰 휴대폰 430', 430, 932]]) {
    const q = await open({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    await check(`${name}: 터치로 홈 · 누르는 높이 44px 이상`, async () => {
      const t = await title(q); await q.tap('.mode-btn[data-mode="study"]'); await q.waitForTimeout(150);
      const box = await q.evaluate(() => { const r = document.querySelector('.tb-logo').getBoundingClientRect(); let n = 0; for (let y = 0; y < 60; y++) if (document.elementFromPoint(r.x + 5, y)?.closest('.tb-brand')) n++; return n; });
      assert(box >= 44, `높이 ${box}`); await q.tap('.tb-logo'); await isHome(q, t); return `높이 ${box}px`;
    });
    await q.context().close();
  }
  const nw = await open({ viewport: { width: 700, height: 900 } });
  await check('좁은 창 주석 작업실에서 본문을 가린 화면 → 홈: 읽던 자리로', async () => {
    const t = await title(nw); await toMode(nw, 'annotate'); await nw.waitForSelector('[data-ws-screen="center"]');
    await nw.evaluate(() => window.scrollTo(0, 500)); await nw.waitForTimeout(400); const y = await nw.evaluate(() => scrollY); assert(y > 100, `준비 ${y}`);
    await nw.click('[data-ws-screen="center"]'); await nw.waitForTimeout(300); await nw.click('.tb-brand'); await isHome(nw, t); await nw.waitForTimeout(300);
    const n = await nw.evaluate(() => scrollY); assert(Math.abs(n - y) < 5, `${y} → ${n}`); return `${y} → ${n}`;
  });
  const s = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await check('휴대폰 390: 기존 배치대로 로고 없음 · ‘읽기’ 단추가 같은 홈', async () => {
    const t = await title(s); assert(!(await s.locator('.tb-brand').isVisible()), '로고가 보임');
    await s.tap('.mode-btn[data-mode="study"]'); await s.waitForTimeout(150); await s.tap('.mode-btn[data-mode="read"]'); await isHome(s, t);
  });
  await check('화면 오류 없음', async () => assert(!errors.length, errors.join(' | ')));
  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
