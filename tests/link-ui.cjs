/* 관련 연구 · 성구 · 자동 연결 UI (BN-LINK-UI-FIX-001 / 연결형 연구 UI V1.0) — 실제 브라우저 검증. 합성 자료 · 격리된 프로필.
 * 조용한 링크 줄(테두리·바탕 없음 · 왼쪽 정렬 · 작은 글자) · 성구 칩 · 기본 접힘 · 처음 5개 + 더 보기 · 행 전체 이동 ·
 * 지나갈 때만 강조 · 키보드 · 해제(×) 정리 · 밝은/어두운 · 휴대폰/태블릿/PC 넘침 · 본문 불변
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/link-ui.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT_DIR || '';
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n').slice(0, process.env.VERBOSE ? 14 : 1).join(' ⏎ ').slice(0, 2500)}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
const lnk = (id, t) => `<a data-bn="study/${id}">${t}</a>`;
const note = (id, title, rich, extra = {}) => ({ id, translationId: 'krv', book: 'JHN', chapter: 8, chapterKey: 'krv:JHN:8', createdAt: NOW, updatedAt: NOW, title, body: rich.replace(/<[^>]+>/g, ' '), rich, order: extra.order ?? 0, refs: [{ book: 'JHN', chapter: 8, verse: 32 }], tags: [], ...extra });
const MAIN = '율법과 자유 — 하나님의 말씀과 인간의 참된 자유';
const R1 = '마음에 기록된 율법 — 새 언약과 인간의 내적 재창조';
const R2 = '사랑과 자유 — 인간에게 자유를 주신 창조의 목적';
const VERSES = '창세기 2:16-17, 시편 119:44-45, 예레미야 31:33, 요한복음 8:31-36, 로마서 8:2-4, 갈라디아서 5:13-14, 야고보서 1:25, 창세기 3:5-6, 출애굽기 20:2-3, 에스겔 36:26-27';
const BACK = Array.from({ length: 7 }, (_, i) => note(`lu-b${i}`, i === 0 ? '자유의 율법에 관한 아주 긴 제목의 연구 노트 — 줄바꿈이 자연스럽게 되어야 하고 가로로 넘치거나 잘리면 안 되는 제목' : `참조 연구 ${i + 1}`, `<p dir="auto">${lnk('lu-a', MAIN)} 참고</p>`, { order: i + 3 }));
const SEED = [
  note('lu-a', MAIN, `<p dir="auto">율법과 자유를 묵상한다. ${VERSES} 를 함께 읽는다. ${R1} 과 ${R2} 를 이어서 본다.</p><p dir="auto">자유는 율법 안에서 완성된다.</p>`, { order: 0, tags: ['율법', '자유', '새언약'] }),
  note('lu-r1', R1, '<p dir="auto">새 언약</p>', { order: 1 }),
  note('lu-r2', R2, '<p dir="auto">창조의 목적</p>', { order: 2 }),
  ...BACK,
];
const put = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const all = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }));
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
async function goJohn8(p) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: /^요한복음$/ }).click();
  await p.locator('.picker-ch', { hasText: /^8$/ }).click();
  await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '8');
  await ready(p);
}
async function openList(p) {
  await p.click('.mode-btn[data-mode="study"]').catch(() => {});
  if (await p.locator('.mode-extra', { hasText: '연구 목록' }).count()) await p.locator('.mode-extra', { hasText: '연구 목록' }).click();
  await p.waitForSelector('.rx-item');
}
const openNote = async (p, id) => { await p.click(`.rx-item[data-rx="${id}"] .rx-item-main`); await p.waitForSelector(`.rx-editor[data-rx-editor="${id}"]`); };
const css = (loc, props) => loc.evaluate((e, props) => { const c = getComputedStyle(e); return Object.fromEntries(props.map((k) => [k, c[k]])); }, props);
const over = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const lum = (rgb) => { const k = /^color\(/.test(rgb) ? 1 : 255; const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= k; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
async function setup(browser, opt) {
  const c = await browser.newContext(opt); c.setDefaultTimeout(20000);
  const p = await c.newPage(); p.on('dialog', (d) => void d.accept());
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL); await ready(p); await put(p, SEED); await p.reload(); await ready(p); await goJohn8(p); await openList(p);
  return { c, p, errors };
}
const back = (p) => p.locator('[data-testid="related-records"] > .rx-related-row[data-kind="back"]');

(async () => {
  const browser = await chromium.launch();
  const { c, p, errors } = await setup(browser, { viewport: { width: 1440, height: 900 } });
  const before = JSON.stringify((await all(p)).sort((a, b) => a.id.localeCompare(b.id)));
  await openNote(p, 'lu-a');
  await p.locator('[data-testid="auto-links"] [data-kind="auto-verse"]').waitFor();
  if (SHOT) await p.locator('.rx-editor').screenshot({ path: `${SHOT}/desktop-after.png` });

  await check('UI-11 관련 기록 묶음은 기본 접힘 · 개수 표시 (자동 연결 패널은 기존처럼 데스크톱에서 펼침)', async () => {
    assert((await back(p).evaluate((e) => e.open)) === false, '역링크 펼쳐짐');
    assert(/이 노트를 가리키는 기록\s*7/.test(await back(p).locator('summary').innerText()), await back(p).locator('summary').innerText());
    assert(await p.locator('[data-testid="auto-links"]').evaluate((e) => e.open), '자동 연결 접힘');
    return '접힘 · 7';
  });
  await check('UI-02 관련 연구 링크: 테두리·회색 바탕 없음 · 왼쪽 정렬 · 본문의 75~85% 글자 · 차분한 링크 색 · 아이콘', async () => {
    await back(p).locator('summary').click();
    const l = back(p).locator('button.rx-link').first();
    const s = await css(l, ['borderTopWidth', 'backgroundColor', 'textAlign', 'fontSize', 'color']);
    const bodyFs = parseFloat(await p.locator('.rx-scroll .ProseMirror').evaluate((e) => getComputedStyle(e).fontSize));
    const r = parseFloat(s.fontSize) / bodyFs;
    assert(s.borderTopWidth === '0px', `테두리 ${s.borderTopWidth}`);
    assert(/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor), `바탕 ${s.backgroundColor}`);
    assert(s.textAlign === 'left' || s.textAlign === 'start', s.textAlign);
    assert(r >= 0.74 && r <= 0.86, `글자 비율 ${r.toFixed(2)} (${s.fontSize}/${bodyFs}px)`);
    assert((await l.locator('svg').count()) === 1, '아이콘 없음');
    return `${s.fontSize} / 본문 ${bodyFs}px = ${(r * 100).toFixed(0)}% · ${s.color}`;
  });
  await check('UI-04 긴 제목은 자연스럽게 줄바꿈 · 잘림 없음', async () => {
    const l = back(p).locator('button.rx-link', { hasText: '아주 긴 제목' });
    const b = await l.boundingBox(); const lh = parseFloat((await css(l, ['lineHeight'])).lineHeight);
    const sw = await l.evaluate((e) => e.scrollWidth - e.clientWidth);
    assert(b.height > lh * 1.5, `한 줄 ${b.height}`); assert(sw <= 1, `넘침 ${sw}`);
    return `${Math.round(b.height)}px 높이`;
  });
  await check('처음 5개 + 더 보기 → 7개 전부 → 접기', async () => {
    assert((await back(p).locator('button.rx-link').count()) === 5, '5개 아님');
    const m = back(p).locator('[data-testid="rx-more"]');
    assert(/더 보기 \(2개\)/.test(await m.innerText()), await m.innerText());
    await m.click(); assert((await back(p).locator('button.rx-link').count()) === 7, '7개 아님');
    await m.click(); assert((await back(p).locator('button.rx-link').count()) === 5, '다시 5개 아님');
    return '5 → 7 → 5';
  });
  await check('데스크톱: 지나갈 때만 은은한 바탕 · 행 전체 클릭으로 연구 이동', async () => {
    const l = back(p).locator('button.rx-link').nth(1);
    await p.mouse.move(0, 0); const bg0 = (await css(l, ['backgroundColor'])).backgroundColor;
    await l.hover(); const bg1 = (await css(l, ['backgroundColor'])).backgroundColor;
    assert(bg0 !== bg1, `강조 없음 ${bg0}`);
    const box = await l.boundingBox();
    await p.mouse.click(box.x + box.width - 8, box.y + box.height / 2);
    await p.waitForSelector('.rx-editor[data-rx-editor="lu-b1"]');
    await openNote(p, 'lu-a');
    return `${bg0} → ${bg1}`;
  });
  await check('UI-01 관련 성구 Pill 칩: 둥근 모서리 · 녹색 계열 바탕 · 13px · 대비 충분', async () => {
    const ch = p.locator('[data-kind="auto-verse"] button.rx-chip').first();
    const s = await css(ch, ['borderTopLeftRadius', 'backgroundColor', 'color', 'fontSize']);
    assert(parseFloat(s.borderTopLeftRadius) >= 12, s.borderTopLeftRadius);
    assert(s.backgroundColor === 'rgb(231, 239, 229)', s.backgroundColor);
    assert(s.fontSize === '13px', s.fontSize);
    const cr = contrast(s.color, s.backgroundColor); assert(cr >= 4.5, `대비 ${cr.toFixed(2)}`);
    const n = await p.locator('[data-kind="auto-verse"] button.rx-chip').count();
    return `${n}개 · 대비 ${cr.toFixed(1)}:1`;
  });
  await check('UI-03 · UI-05 태그와 성구 칩 구분 · 관계별 레이블', async () => {
    const tag = await css(p.locator('.rx-tagline .rx-tag').first(), ['backgroundColor']);
    const chip = await css(p.locator('button.rx-chip').first(), ['backgroundColor']);
    assert(tag.backgroundColor !== chip.backgroundColor, '태그와 칩이 같은 바탕');
    const labels = await p.locator('.rx-editor .rx-used-label, .rx-editor .rx-fold > summary').allInnerTexts();
    for (const l of ['본문에서 언급한 성구', '본문에서 언급한 연구', '이 노트를 가리키는 기록', '같은 구절의 기록']) assert(labels.some((x) => x.includes(l)), `${l} 없음 — ${labels.join('|')}`);
    return '태그·칩 구분 · 레이블 4종';
  });
  await check('UI-09 해제(×): 평소엔 옅고 지나가면 또렷 · 행 클릭과 겹치지 않음', async () => {
    const row = p.locator('[data-kind="auto-out"] .rx-link-row').first();
    const x = row.locator('[data-testid="auto-dismiss"]');
    await p.mouse.move(0, 0); const o0 = Number((await css(x, ['opacity'])).opacity);
    await row.hover(); await p.waitForTimeout(200); const o1 = Number((await css(x, ['opacity'])).opacity);
    const bx = await x.boundingBox(); const bl = await row.locator('button.rx-link').boundingBox();
    assert(o0 < 0.5 && o1 === 1, `${o0} → ${o1}`);
    assert(bx.x >= bl.x + bl.width - 1, '해제 버튼이 링크와 겹침');
    assert(/자동 연결 해제/.test(await x.getAttribute('aria-label')), '레이블');
    return `불투명도 ${o0} → ${o1}`;
  });
  await check('UI-13 키보드: Tab 으로 링크 초점(초점 표시) · Enter 로 이동', async () => {
    const l = p.locator('[data-kind="auto-out"] button.rx-link').first();
    await l.focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
    assert(await l.evaluate((e) => e === document.activeElement), '초점 아님');
    const oc = (await css(l, ['outlineStyle'])).outlineStyle;
    assert(oc !== 'none', `초점 표시 없음 ${oc}`);
    await p.keyboard.press('Enter');
    await p.waitForSelector('.rx-editor[data-rx-editor="lu-r1"], .rx-editor[data-rx-editor="lu-r2"]');
    await openNote(p, 'lu-a');
    return '초점 표시 · Enter 이동';
  });
  await check('어두운 모드: 성구 칩·링크 대비 충분', async () => {
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.waitForTimeout(600);
    const ch = await css(p.locator('button.rx-chip').first(), ['color', 'backgroundColor']);
    const bg = await p.locator('.rx-editor').evaluate((e) => getComputedStyle(e).backgroundColor);
    const lk = await css(p.locator('[data-kind="auto-out"] button.rx-link').first(), ['color']);
    const cr1 = contrast(ch.color, bg), cr2 = contrast(lk.color, bg);
    if (SHOT) await p.locator('.rx-editor').screenshot({ path: `${SHOT}/desktop-dark.png` });
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'paper'));
    assert(cr1 >= 4.5 && cr2 >= 4.5, `대비 칩 ${cr1.toFixed(2)} 링크 ${cr2.toFixed(2)}`);
    return `칩 ${cr1.toFixed(1)}:1 · 링크 ${cr2.toFixed(1)}:1`;
  });
  await check('UI-14 본문·기록 불변 (보기·펼치기·이동만 했을 때)', async () => {
    const now = JSON.stringify((await all(p)).sort((a, b) => a.id.localeCompare(b.id)));
    assert(now === before, '기록이 바뀜');
    return `${SEED.length}개 바이트 단위 동일`;
  });
  await check('UI-18 콘솔 오류 없음 (PC)', async () => { assert(!errors.length, errors.slice(0, 2).join(' | ')); return '0'; });
  await c.close();

  for (const [name, opt] of [
    ['휴대폰 390px', { ...devices['iPhone 13'] }],
    ['휴대폰 360px', { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }],
    ['태블릿 820px', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }],
  ]) {
    const { c: mc, p: q, errors: me } = await setup(browser, opt);
    await check(`${name}: 펼쳐도 가로 넘침·잘림 없음 · 해제는 ‘연결 정리’로만 · 링크 이동 · 오류 없음`, async () => {
      await openNote(q, 'lu-a');
      const g = q.locator('[data-testid="rx-group"] > summary');
      if (await g.count()) await g.click();
      const ap = q.locator('[data-testid="auto-links"]');
      if (!(await ap.evaluate((e) => e.open))) await ap.locator('> summary').click();
      const closed = q.locator('.rx-editor details.rx-fold:not([open]) > summary');
      for (let i = 0; i < 12 && (await closed.count()); i++) await closed.first().click();
      const more = q.locator('[data-testid="rx-more"][aria-expanded="false"]');
      for (let i = 0; i < 12 && (await more.count()); i++) await more.first().click();
      const o = await over(q); assert(o <= 1, `넘침 ${o}`);
      const ed = await q.locator('.rx-editor').boundingBox();
      for (const b of await q.locator('.rx-editor button.rx-link, .rx-editor button.rx-chip').all()) { const r = await b.boundingBox(); if (r) assert(r.x >= ed.x - 1 && r.x + r.width <= ed.x + ed.width + 1, '버튼이 화면 밖'); }
      const x = q.locator('[data-testid="auto-dismiss"]').first();
      assert(!(await x.isVisible()), '터치 화면에서 × 가 늘 보임');
      await q.locator('[data-testid="auto-manage"]').click();
      assert(await x.isVisible(), '정리 후에도 × 안 보임');
      await q.locator('[data-testid="auto-manage"]').click();
      if (SHOT && /390/.test(name)) await q.screenshot({ path: `${SHOT}/mobile-after-open.png`, fullPage: false });
      const t = q.locator('.rx-related-row[data-kind="back"] button.rx-link').first();
      await t.scrollIntoViewIfNeeded(); await t.tap();
      await q.waitForSelector('.rx-editor[data-rx-editor^="lu-b"]');
      assert(!me.length, me.slice(0, 2).join(' | '));
      return `넘침 ${o}px`;
    });
    await mc.close();
  }
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
