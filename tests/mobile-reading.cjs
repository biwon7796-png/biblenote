/* 모바일 연구 노트 읽기 모드 — 실제 브라우저 검증. 합성 자료 · 격리된 프로필.
 * 읽기 기본 진입 · 편집 도구 숨김 · 접힘 묶음(개수) · 본문과 함께 스크롤 · 편집 전환/저장/재조회 · 집중 읽기 · 링크 이동 · 가로·세로 · 데스크톱 불변
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/mobile-reading.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n').slice(0, 14).join(' ⏎ ').slice(0, 2500)}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
const lnk = (id, t) => `<a data-bn="study/${id}">${t}</a>`;
const LONG = Array.from({ length: 60 }, (_, i) => `<p dir="auto">${i + 1}번째 문단입니다. 율법과 자유는 서로 대립하지 않고 새 언약 안에서 하나로 만납니다.</p>`).join('');
const note = (id, title, rich, extra = {}) => ({ id, translationId: 'krv', book: 'JHN', chapter: 1, chapterKey: 'krv:JHN:1', createdAt: NOW, updatedAt: NOW, title, body: rich.replace(/<[^>]+>/g, ' '), rich, order: extra.order ?? 0, refs: [{ book: 'JHN', chapter: 1, verse: 1 }], tags: [], ...extra });
const TAGS = Array.from({ length: 12 }, (_, i) => `태그${i + 1}`);
const BACK = Array.from({ length: 8 }, (_, i) => note(`mr-b${i}`, `참조하는 연구 ${i + 1} — 아주 긴 제목이어도 줄바꿈이 되어야 하는 연구 노트`, `<p dir="auto">${lnk('mr-a', '율법과 자유 — 하나님의 말씀과 인간의 참된 자유')} 를 봅니다.</p>`, { order: i + 2 }));
const SEED = [
  note('mr-a', '율법과 자유 — 하나님의 말씀과 인간의 참된 자유', `<p dir="auto">첫 문단 요한복음 1:1 과 ${lnk('mr-t', '이동 대상 연구')} 를 봅니다.</p>${LONG}`, { order: 0, tags: TAGS }),
  note('mr-t', '이동 대상 연구', '<p dir="auto">대상 본문</p>', { order: 1 }),
  note('mr-plain', '짧은 연구', '<p dir="auto">짧은 본문</p>', { order: 20 }),
  ...BACK,
];
const put = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const all = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }));
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
async function goJohn1(p) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: /^요한복음$/ }).click();
  await p.locator('.picker-ch', { hasText: /^1$/ }).click();
  await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '1');
  await ready(p);
}
async function openList(p) {
  await p.click('.mode-btn[data-mode="study"]').catch(() => {});
  if (await p.locator('.mode-extra', { hasText: '연구 목록' }).count()) await p.locator('.mode-extra', { hasText: '연구 목록' }).click();
  await p.waitForSelector('.rx-item');
}
const openNote = async (p, id) => { await p.click(`.rx-item[data-rx="${id}"] .rx-item-main`); await p.waitForSelector(`.rx-editor[data-rx-editor="${id}"]`); };
const reopen = async (p, id) => { await p.click('[aria-label="연구 노트 닫기"]'); await openList(p); await openNote(p, id); };
const mode = (p) => p.locator('.rx-editor.overlay').first().getAttribute('data-mode');
const over = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const bodyTop = (p) => p.evaluate(() => document.querySelector('.rx-editor .rx-scroll').getBoundingClientRect().top);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', (d) => void d.accept());
  await p.goto(URL); await ready(p);
  await put(p, SEED);
  await p.reload(); await ready(p);
  await goJohn1(p);
  await openList(p);
  const before = JSON.stringify((await all(p)).sort((a, b) => a.id.localeCompare(b.id)));

  await check('기본 진입은 읽기 모드 · 서식 도구·색상·범위 수정·태그 입력 숨김 · 본문은 입력 불가', async () => {
    await openNote(p, 'mr-a');
    assert((await mode(p)) === 'read', '읽기 모드 아님');
    await p.waitForSelector('.rx-editor .ProseMirror');
    for (const s of ['.rt-toolbar', '.rx-colors', '.rx-range-btn', '.rx-tag-input', 'input.rx-title', '[aria-label="연구 노트 관리"]']) assert((await p.locator(`.rx-editor ${s}`).count()) === 0, `${s} 보임`);
    assert((await p.locator('.rx-editor .ProseMirror').first().getAttribute('contenteditable')) === 'false', '입력 가능');
    assert((await p.locator('[data-testid="rx-edit"]').count()) === 1, '편집 버튼 없음');
    return '읽기';
  });
  await check('제목 · 본문 범위 간결 표시, 태그·관련 기록은 개수와 함께 접힘', async () => {
    assert(/율법과 자유/.test(await p.locator('[data-testid="rx-read-title"]').innerText()), '제목');
    assert((await p.locator('.rx-meta .rx-ref').innerText()).length < 30, '범위 표시가 김');
    const g = p.locator('[data-testid="rx-group"]');
    const sum = await g.locator('> summary').innerText();
    assert(/태그 12/.test(sum) && /참조한 기록 8/.test(sum), `요약 ${sum}`);
    assert((await g.evaluate((e) => e.open)) === false, '묶음이 펼쳐져 있음');
    await g.locator('> summary').click();
    const t = p.locator('[data-testid="rx-tags-fold"]');
    assert(/태그 12/.test(await t.locator('summary').innerText()), '태그 개수');
    assert((await t.evaluate((e) => e.open)) === false, '태그가 펼쳐져 있음');
    const back = p.locator('.rx-related-row[data-kind="back"]').first();
    assert(/이 노트를 가리키는 기록 8/.test(await back.locator('summary').innerText()), '역링크 개수');
    assert((await back.evaluate((e) => e.open)) === false, '역링크가 펼쳐져 있음');
    await g.locator('> summary').click();
    return sum;
  });
  await check('태그·관련 기록이 많아도 본문이 줄지 않는다 (본문 시작 위치가 태그·기록 없는 노트와 같은 수준)', async () => {
    const heavy = await bodyTop(p);
    await reopen(p, 'mr-plain');
    const light = await bodyTop(p);
    const vh = await p.evaluate(() => innerHeight);
    await reopen(p, 'mr-a');
    assert(heavy < vh * 0.6, `본문이 너무 아래 ${heavy}/${vh}`);
    assert(heavy - light < 140, `차이 ${heavy - light}`);
    return `본문 시작 ${Math.round(heavy)}px (기록 없는 노트 ${Math.round(light)}px, 화면 ${vh}px)`;
  });
  await check('제목·메타가 본문과 함께 스크롤 · 머리 막대는 고정', async () => {
    const t0 = await p.locator('[data-testid="rx-read-title"]').boundingBox();
    await p.evaluate(() => { document.querySelector('.rx-editor').scrollTop = 600; });
    await p.waitForTimeout(200);
    const t1 = await p.locator('[data-testid="rx-read-title"]').boundingBox();
    const h = await p.locator('.rx-editor .rx-head').boundingBox();
    const e = await p.locator('.rx-editor').boundingBox();
    assert(t1.y < t0.y - 300, `제목이 따라 스크롤되지 않음 ${t0.y}→${t1.y}`);
    assert(Math.abs(h.y - e.y) < 2, `머리 막대 고정 아님 ${h.y} vs ${e.y}`);
    await p.evaluate(() => { document.querySelector('.rx-editor').scrollTop = 0; });
    return '제목 이동 확인 · 머리 막대 고정';
  });
  await check('읽기 중 링크 이동: 본문 위키 링크 · 접힌 역링크 · 성구', async () => {
    await p.locator('.rx-scroll a.bn-wikilink').first().click();
    await p.waitForSelector('.rx-editor[data-rx-editor="mr-t"]');
    await reopen(p, 'mr-a');
    await p.locator('[data-testid="rx-group"] > summary').click();
    const back = p.locator('.rx-related-row[data-kind="back"]').first();
    await back.locator('summary').click();
    await back.locator('button[data-note-id="mr-b0"]').click();
    await p.waitForSelector('.rx-editor[data-rx-editor="mr-b0"]');
    await reopen(p, 'mr-a');
    return '이동 2종 확인';
  });
  await check('집중 읽기(⤢): 제목·본문만 남기고, 다시 누르면 복원', async () => {
    await p.click('[data-testid="rx-zen"]');
    assert(await p.locator('.rx-editor.zen').count(), 'zen 아님');
    for (const s of ['.rx-meta', '.rx-group']) assert(!(await p.locator(`.rx-editor ${s}`).first().isVisible().catch(() => false)), `${s} 보임`);
    assert(await p.locator('[data-testid="rx-read-title"]').isVisible(), '제목 숨김');
    await p.click('[data-testid="rx-zen"]');
    assert(await p.locator('.rx-meta').isVisible(), '복원 안 됨');
    return '집중 읽기 전환';
  });
  await check('편집 전환: 기존 편집 기능 전체(서식·색·범위·태그) · 입력 · 저장 · 읽기로 돌아오면 반영 · 새로고침 후에도 유지', async () => {
    await p.click('[data-testid="rx-edit"]');
    assert((await mode(p)) === 'edit', '편집 모드 아님');
    for (const s of ['.rt-toolbar', '.rx-colors', '.rx-range-btn', '.rx-tag-input', 'input.rx-title']) assert((await p.locator(`.rx-editor ${s}`).count()) >= 1, `${s} 없음`);
    assert((await p.locator('.rx-editor .ProseMirror').first().getAttribute('contenteditable')) === 'true', '입력 불가');
    await p.evaluate(() => document.querySelector('.rx-scroll .ProseMirror').focus()); await p.keyboard.press('Control+Home'); await p.keyboard.type('읽기시험문장 ');
    await p.waitForTimeout(1500);
    await p.click('[data-testid="rx-read"]');
    assert((await mode(p)) === 'read', '읽기로 안 돌아옴');
    assert(/읽기시험문장/.test(await p.locator('.rx-scroll .ProseMirror').first().innerText()), '입력이 반영되지 않음');
    await p.waitForTimeout(800);
    const rec = (await all(p)).find((n) => n.id === 'mr-a');
    assert(/읽기시험문장/.test(rec.rich), 'DB 저장 안 됨');
    assert(rec.tags.length === 12 && rec.rich.includes('data-bn="study/mr-t"'), '태그·링크 손상');
    await p.reload(); await ready(p); await openList(p); await openNote(p, 'mr-a');
    assert((await mode(p)) === 'read', '재진입이 읽기 아님');
    assert(/읽기시험문장/.test(await p.locator('.rx-scroll .ProseMirror').first().innerText()), '재조회 후 사라짐');
    return '저장 · 재조회 확인';
  });
  await check('읽기만 한 노트는 저장되지 않는다 (다른 노트 바이트 단위 동일)', async () => {
    await reopen(p, 'mr-plain'); await p.waitForTimeout(800);
    const now = (await all(p)).sort((a, b) => a.id.localeCompare(b.id));
    const was = JSON.parse(before).filter((n) => n.id !== 'mr-a');
    const cur = now.filter((n) => n.id !== 'mr-a');
    assert(JSON.stringify(cur) === JSON.stringify(was), '읽기 중 다른 노트가 바뀜');
    return `${cur.length}개 노트 동일`;
  });
  await check('새 노트는 바로 편집 모드', async () => {
    await p.click('[aria-label="연구 노트 닫기"]'); await openList(p);
    const add = p.locator('button', { hasText: /\+ 새 노트/ }).first();
    await add.click();
    await p.waitForSelector('.rx-editor.overlay');
    assert((await mode(p)) === 'edit', '새 노트가 읽기 모드');
    return '편집';
  });
  await p.close(); await ctx.close();

  for (const [name, opt] of [
    ['가로 iPhone 13 (844×390)', { ...devices['iPhone 13 landscape'] }],
    ['360px 세로', { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }],
    ['390px 세로', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ]) {
    const c = await browser.newContext(opt); c.setDefaultTimeout(20000);
    const q = await c.newPage(); q.on('dialog', (d) => void d.accept());
    await check(`${name}: 읽기 모드 · 가로 넘침 없음 · 본문 보임 · 펼쳐도 넘침 없음`, async () => {
      await q.goto(URL); await ready(q); await put(q, SEED); await q.reload(); await ready(q);
      await goJohn1(q); await openList(q); await openNote(q, 'mr-a');
      assert((await mode(q)) === 'read', '읽기 아님');
      await q.locator('[data-testid="rx-group"] > summary').click();
      for (const f of await q.locator('.rx-editor details.rx-fold > summary').all()) await f.click();
      const o = await over(q);
      const b = await q.locator('.rx-editor').boundingBox();
      const t = await q.locator('[data-testid="rx-read-title"]').boundingBox();
      assert(o <= 1, `넘침 ${o}`); assert(t.x >= 0 && t.x + t.width <= b.x + b.width + 1, '제목 잘림');
      const sh = await q.evaluate(() => { const e = document.querySelector('.rx-editor'); return e.scrollHeight - e.clientHeight; });
      assert(sh > 100, '스크롤 안 됨');
      return `넘침 ${o}px`;
    });
    await c.close();
  }

  const d = await browser.newContext({ viewport: { width: 1440, height: 900 } }); d.setDefaultTimeout(20000);
  const dp = await d.newPage(); dp.on('dialog', (x) => void x.accept());
  await check('데스크톱은 그대로: 읽기 모드 없음 · 서식 도구 · 편집 버튼 없음', async () => {
    await dp.goto(URL); await ready(dp); await put(dp, SEED); await dp.reload(); await ready(dp); await goJohn1(dp);
    await dp.click('.mode-btn[data-mode="study"]'); await dp.waitForSelector('.rx-item');
    await dp.click('.rx-item[data-rx="mr-a"] .rx-item-main'); await dp.waitForSelector('.rx-editor[data-rx-editor="mr-a"]');
    assert((await dp.locator('.rx-editor').first().getAttribute('data-mode')) === 'edit', '읽기 모드가 적용됨');
    assert((await dp.locator('.rx-editor .rt-toolbar').count()) === 1, '서식 도구 없음');
    assert((await dp.locator('[data-testid="rx-edit"], [data-testid="rx-read"]').count()) === 0, '전환 버튼 보임');
    assert((await dp.locator('.rx-editor .ProseMirror').first().getAttribute('contenteditable')) === 'true', '입력 불가');
    return '변화 없음';
  });
  await check('콘솔·페이지 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 2).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
