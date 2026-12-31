/* 여러 절 선택·해제 UX + 강단 보기 빈 단락 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:selection
 * 시험 자료는 이 파일이 만드는 합성 연구 노트뿐이다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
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
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('selection.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (selection.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `selfail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const settle = (p, ms = 300) => p.waitForTimeout(ms);
async function ready(p) { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); }
async function goChapter(p, bookName, ch) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${bookName}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [bookName, ch]);
  await ready(p);
}
const mode = (p, m) => p.click(`.mode-btn[data-mode="${m}"]`);
const sel = (p) => p.locator('.verse.selected').evaluateAll((xs) => xs.map((x) => Number(x.id.slice(1))));
const label = (p) => p.locator('.sel-bar-info').innerText().catch(() => '');
async function vnum(p, v, opts = {}) {
  await p.locator(`#v${v} .vnum`).scrollIntoViewIfNeeded();
  await p.click(`#v${v} .vnum`, opts);
}
const shift = (p, v) => vnum(p, v, { modifiers: ['Shift'] });
async function dragVnums(p, from, to) {
  // 끌 범위를 화면 가운데로 (고정 머리 아래에 가린 절 번호는 사람도 끌 수 없다)
  await p.locator(`#v${Math.round((from + to) / 2)}`).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(150);
  const a = await p.locator(`#v${from} .vnum`).boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  const step = from <= to ? 1 : -1;
  for (let v = from + step; ; v += step) {
    const b = await p.locator(`#v${v} .vnum`).boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    if (v === to) break;
  }
  await p.mouse.up();
  await settle(p, 150);
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const studies = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const track = (p) => { p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); };

  console.log('\n[PC — 연구 모드 여러 절 선택·해제]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await pc.newPage();
  track(page);
  global.cur = page;
  await page.goto(URL);
  await ready(page);
  await goChapter(page, '예레미야', 18);
  await mode(page, 'study');
  await page.waitForSelector('.rx-list');

  await check('일반 클릭: 한 절씩 선택·해제', async () => {
    await vnum(page, 2);
    await vnum(page, 4);
    assert(eq(await sel(page), [2, 4]), JSON.stringify(await sel(page)));
    await vnum(page, 4);
    assert(eq(await sel(page), [2]), JSON.stringify(await sel(page)));
    return '[2,4] → [2]';
  });
  await check('Shift + 미선택 절: 기준 절(마지막으로 누른 절)부터 일괄 선택 · 개수·범위 표기 즉시 갱신', async () => {
    await shift(page, 8); // 기준 = 마지막으로 누른 4 (해제했어도 기준) → 4–8 선택, 2 는 그대로
    assert(eq(await sel(page), [2, 4, 5, 6, 7, 8]), JSON.stringify(await sel(page)));
    const l = await label(page);
    assert(l.includes('6개 절') && l.includes('렘 18:2, 4–8'), l);
    return l;
  });
  await check('Shift + 선택된 절: 기준 절부터 일괄 해제 (범위 밖 선택 유지)', async () => {
    await vnum(page, 12); // 범위 밖 선택 하나 더 (기준 절 = 12)
    await vnum(page, 12); // 해제 → 기준 12
    await vnum(page, 3); // 3 해제 → 기준 3
    await vnum(page, 3); // 3 다시 선택 → 기준 3
    await shift(page, 6); // 6 은 선택됨 → 3–6 해제
    assert(eq(await sel(page), [2, 7, 8]), JSON.stringify(await sel(page)));
    const l = await label(page);
    assert(l.includes('3개 절') && l.includes('렘 18:2, 7–8'), l);
    return l;
  });
  await check('비연속 선택에서 부분 범위 해제 · 역방향 선택·해제', async () => {
    await page.click('.sel-bar button:has-text("선택 해제")');
    for (const v of [2, 3, 4, 6, 7, 8, 10]) await vnum(page, v);
    await vnum(page, 8); // 8 해제, 기준 8
    await vnum(page, 8); // 8 다시 선택, 기준 8
    await shift(page, 3); // 역방향: 3 은 선택됨 → 3–8 해제
    assert(eq(await sel(page), [2, 10]), '역방향 해제 ' + JSON.stringify(await sel(page)));
    await shift(page, 5); // 기준 3 → 5 미선택 → 3–5 선택 (역방향 이후 기준은 3)
    assert(eq(await sel(page), [2, 3, 4, 5, 10]), '범위 선택 ' + JSON.stringify(await sel(page)));
    await vnum(page, 9); // 기준 9
    await shift(page, 4); // 역방향 · 4 선택됨 → 4–9 해제
    assert(eq(await sel(page), [2, 3, 10]), '역방향 해제2 ' + JSON.stringify(await sel(page)));
    return '[2,3,10]';
  });
  await check('끌기: 미선택 절에서 시작 = 일괄 선택 · 선택된 절에서 시작 = 일괄 해제 · 역방향', async () => {
    await page.click('.sel-bar button:has-text("선택 해제")');
    await dragVnums(page, 3, 7);
    assert(eq(await sel(page), [3, 4, 5, 6, 7]), '끌어 선택 ' + JSON.stringify(await sel(page)));
    await vnum(page, 10);
    await dragVnums(page, 6, 4); // 선택된 6 에서 시작 → 역방향 해제
    assert(eq(await sel(page), [3, 7, 10]), '끌어 해제 ' + JSON.stringify(await sel(page)));
    return '[3–7] → [3,7,10]';
  });
  await check('‘범위’ 단추 (Shift 없는 화면): 데스크톱에서는 숨김(막대가 본문을 가리지 않게) · 좁은 화면에서 다음 누름이 범위 선택·해제', async () => {
    assert(!(await page.locator('.sel-bar .sel-range').isVisible()), '데스크톱에서 보임');
    await page.setViewportSize({ width: 900, height: 900 });
    await page.click('.sel-bar button:has-text("선택 해제")');
    await vnum(page, 2);
    await page.click('.sel-bar .sel-range');
    assert((await page.locator('.sel-range').getAttribute('aria-pressed')) === 'true', '범위 켜짐');
    await vnum(page, 6);
    assert(eq(await sel(page), [2, 3, 4, 5, 6]) && (await page.locator('.sel-range').getAttribute('aria-pressed')) === 'false', JSON.stringify(await sel(page)));
    await vnum(page, 3); // 해제, 기준 3
    await vnum(page, 3); // 선택, 기준 3
    await page.click('.sel-bar .sel-range');
    await vnum(page, 5); // 5 선택됨 → 3–5 해제
    assert(eq(await sel(page), [2, 6]), JSON.stringify(await sel(page)));
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page, 300);
    return '데스크톱 숨김 · 900px [2–6] → [2,6]';
  });

  let noteId = '';
  await check('새 연구 노트 범위 지정 → 정확한 구절 표기', async () => {
    await page.click('.sel-bar button:has-text("선택 해제")');
    await vnum(page, 1);
    await shift(page, 4);
    await vnum(page, 6);
    await page.click('.sel-bar button:has-text("+ 연구 노트")');
    await page.waitForSelector('.rx-title:focus');
    await page.keyboard.insertText('[합성] 범위 시험 노트');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.rx-editor .study-body:focus');
    await page.keyboard.insertText('굵게 쓴 본문');
    await page.keyboard.press('Shift+Home');
    await page.click('.rt-toolbar button[aria-label="굵게"]');
    await settle(page, 700);
    const n = (await studies(page)).find((x) => x.title === '[합성] 범위 시험 노트');
    noteId = n.id;
    assert(eq(n.refs.map((r) => r.verse), [1, 2, 3, 4, 6]) && /<strong>굵게 쓴 본문<\/strong>/.test(n.rich), JSON.stringify(n.refs));
    const ref = await page.locator('.rx-editor .rx-ref').innerText();
    assert(ref === '렘 18:1–4, 6', ref);
    return ref;
  });
  await check('기존 연구 범위 수정: Shift 해제·추가 → 완료 시 정확히 반영 · 내용·서식 보존', async () => {
    const before = (await studies(page)).find((x) => x.id === noteId);
    await page.click('.rx-editor .rx-range-btn');
    await page.waitForSelector('.sel-bar:has-text("범위")');
    assert(eq(await sel(page), [1, 2, 3, 4, 6]), '현재 범위로 시작');
    await vnum(page, 2); // 2 해제 (기준 2)
    await vnum(page, 2); // 2 선택 (기준 2)
    await shift(page, 3); // 3 선택됨 → 2–3 해제
    await vnum(page, 9); // 9 추가, 기준 9
    await shift(page, 10); // 10 미선택 → 9–10 선택
    await page.click('.sel-bar button:has-text("완료")');
    await settle(page, 500);
    const after = (await studies(page)).find((x) => x.id === noteId);
    assert(eq(after.refs.map((r) => r.verse), [1, 4, 6, 9, 10]), JSON.stringify(after.refs));
    assert(after.rich === before.rich && after.body === before.body && after.title === before.title, '내용 바뀜');
    const ref = await page.locator('.rx-editor .rx-ref').innerText();
    assert(ref === '렘 18:1, 4, 6, 9–10', ref);
    return ref;
  });
  await check('연결 범위 수정 취소 → 원래 범위 그대로 (저장 전까지 데이터 불변)', async () => {
    const before = (await studies(page)).find((x) => x.id === noteId);
    await page.click('.rx-editor .rx-range-btn');
    await page.waitForSelector('.sel-bar:has-text("범위")');
    await vnum(page, 1);
    await shift(page, 10);
    const mid = (await studies(page)).find((x) => x.id === noteId);
    assert(eq(mid, before), '확정 전에 저장됨');
    await page.click('.sel-bar button:has-text("취소")');
    await settle(page, 400);
    const after = (await studies(page)).find((x) => x.id === noteId);
    assert(eq(after, before) && (await sel(page)).length === 0, '취소 후 바뀜');
    // Esc 로 취소
    await page.click('.rx-editor .rx-range-btn');
    await vnum(page, 12);
    await page.keyboard.press('Escape');
    await settle(page, 300);
    assert(eq((await studies(page)).find((x) => x.id === noteId), before), 'Esc 취소 후 바뀜');
    return '취소 · Esc 모두 원본 보존';
  });

  await check('설교 주본문·관련 본문 지정에 같은 규칙 (Shift 해제 포함)', async () => {
    await mode(page, 'sermon');
    await page.waitForSelector('.sm-side');
    await vnum(page, 1);
    await shift(page, 6);
    await shift(page, 3); // 3 은 선택됨 → 기준 6 에서 3 까지 해제 → [1,2]
    assert(eq(await sel(page), [1, 2]), JSON.stringify(await sel(page)));
    await page.click('.sm-sel-bar button:has-text("새 설교")');
    await page.waitForSelector('[data-sermon-work]');
    const main = await page.locator('.sm-ref.main').innerText();
    assert(main.includes('렘 18:1–2'), main);
    await vnum(page, 5);
    await shift(page, 8);
    await page.click('.sm-sel-bar button:has-text("관련 본문 +")');
    await settle(page);
    const rel = await page.locator('.sm-meta .sm-ref:not(.main)').allInnerTexts();
    assert(rel.join(' ').includes('렘 18:5–8'), JSON.stringify(rel));
    return `${main.trim()} · 관련 ${rel.join(' ')}`;
  });

  await check('강단 보기 — 연구 카드 뒤 빈 문단을 단락으로 잡지 않음 (빈 강조 막대 없음)', async () => {
    await page.click('.sm-tab[data-tab="manuscript"]');
    await page.waitForSelector('.sm-ms-scroll .ProseMirror');
    // 원고: 제목 · 문단 · 연구 카드 · 빈 문단 · 빈 문단 · 문단
    const id = await page.locator('[data-sermon-work]').getAttribute('data-sermon-work');
    await page.evaluate((id) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const st = r.result.transaction('meta', 'readwrite').objectStore('meta'); const q = st.get('sermon:' + id); q.onsuccess = () => { const v = q.result.value; v.manuscript = { rich: '<h2>서론</h2><p>첫 문단</p><aside data-ref-card data-title="카드" data-refs="렘 18:1" data-text="카드 내용"></aside><p></p><p> </p><p>둘째 문단</p><h2>결론</h2><p>셋째 문단</p>', body: '서론\n첫 문단\n둘째 문단\n결론\n셋째 문단' }; v.pulpit = { ...v.pulpit, block: 0 }; v.updatedAt = '2030-01-01T00:00:00.000Z'; st.put({ key: 'sermon:' + id, value: v }).onsuccess = () => res(); }; }; }), id);
    await page.reload();
    await ready(page);
    await page.waitForSelector('[data-sermon-work]');
    await page.click('.sm-head button:has-text("강단 보기")');
    await page.waitForSelector('.pulpit .pl-text');
    const seen = [];
    for (let i = 0; i < 6; i++) {
      seen.push(await page.evaluate(() => document.querySelector('.pl-text .pl-cur')?.textContent?.trim() ?? '(없음)'));
      await page.click('button[aria-label="다음 단락"]');
      await settle(page, 350);
    }
    assert(eq(seen, ['서론', '첫 문단', '둘째 문단', '결론', '셋째 문단', '셋째 문단']), JSON.stringify(seen));
    await page.click('.pl-bar button:has-text("개요 이동")');
    await page.click('.pl-outline button:has-text("결론")');
    await settle(page, 500);
    const t = await page.evaluate(() => document.querySelector('.pl-text .pl-cur')?.textContent?.trim());
    assert(t === '결론', t);
    await page.keyboard.press('Escape');
    return seen.slice(0, 5).join(' → ');
  });
  await pc.close();

  console.log('\n[모바일 390 · 320 — 터치]');
  for (const [name, ctxOpts] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const ctx = await browser.newContext(ctxOpts);
    const mp = await ctx.newPage();
    track(mp);
    global.cur = mp;
    await mp.goto(URL);
    await ready(mp);
    await check(`${name}: 길게 누르기로 다중 선택 시작 · ‘범위’ 로 일괄 선택·해제 · 넘침 없음 · 본문 텍스트 선택 유지`, async () => {
      await goChapter(mp, '예레미야', 18);
      await mp.locator('#v2 .vnum').scrollIntoViewIfNeeded();
      await mp.waitForTimeout(300);
      const box = await mp.locator('#v2 .vnum').boundingBox();
      // 길게 누르기 (터치): 연구 모드로 전환되며 2절 선택
      const cdp = await ctx.newCDPSession(mp);
      const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
      await mp.waitForTimeout(700);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await mp.waitForSelector('.sel-bar');
      assert(eq(await sel(mp), [2]), '길게 누르기 ' + JSON.stringify(await sel(mp)));
      await mp.tap('.sel-bar .sel-range');
      await mp.locator('#v6 .vnum').scrollIntoViewIfNeeded();
      await mp.tap('#v6 .vnum');
      await settle(mp);
      assert(eq(await sel(mp), [2, 3, 4, 5, 6]), '범위 선택 ' + JSON.stringify(await sel(mp)));
      await mp.tap('.sel-bar .sel-range');
      await mp.locator('#v4 .vnum').scrollIntoViewIfNeeded();
      await mp.tap('#v4 .vnum');
      await settle(mp);
      assert(eq(await sel(mp), [2, 3]), '범위 해제 ' + JSON.stringify(await sel(mp)));
      const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const bar = await mp.locator('.sel-bar').evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
      assert(ov <= 0 && bar.l >= 0 && bar.r <= bar.w, JSON.stringify({ ov, bar }));
      // 본문 글자 선택(밑줄용)은 그대로 — 절 번호가 아닌 글자 위 선택은 다중 선택을 바꾸지 않는다
      await mp.evaluate(() => { const t = document.querySelector('#v3 [data-vt]') || document.querySelector('[data-vt="3"]'); const r = document.createRange(); r.selectNodeContents(t); getSelection().removeAllRanges(); getSelection().addRange(r); });
      assert(eq(await sel(mp), [2, 3]) && (await mp.evaluate(() => getSelection().toString().length)) > 5, '텍스트 선택 충돌');
      if (name === 'iPhone 13') await mp.screenshot({ path: path.join(OUT, 'selection-mobile-range.png') });
      return `[2–6] → [2,3] · 넘침 0`;
    });
    await ctx.close();
  }

  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
