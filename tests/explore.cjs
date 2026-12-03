/* 성경 탐구 (PR B) — 오프라인 성구 검색 · 탐구 메뉴 · 대한성서공회 연결 · 개인 연계 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:explore
 * 시험 자료는 이 파일이 만드는 합성 연구 노트·설교·주제 성구뿐이다. 외부 사이트는 열지 않는다 (window.open 을 가로채 주소만 확인).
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
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('explore.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (explore.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `xfail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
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
/** 검색 창에서 찾기 */
async function search(p, q, scope) {
  await p.fill('.xs-form .rx-search', q);
  if (scope) await p.selectOption('.xs-form select', scope);
  await p.click('.xs-form button[type="submit"]');
  await p.waitForFunction(() => !document.querySelector('.xs-body .sm-muted')?.textContent?.includes('찾는 중'));
  await p.waitForSelector('.xs-count, .xs-book, .xs-body .rx-empty', { timeout: 60000 });
}
const hitIds = (p) => p.locator('.xs-results li').evaluateAll((xs) => xs.map((x) => x.dataset.hit));
const idb = (p, store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
const opened = (p) => p.evaluate(() => window.__opened.splice(0));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(20000);
  // 외부 사이트는 열지 않는다 — 주소만 기록
  await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => (window.__opened.push(String(u)), null); });
  ctx.on('request', (r) => { const u = new globalThis.URL(r.url()); if (!['localhost', '127.0.0.1', new globalThis.URL(URL).hostname].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL);
  await ready(p);
  await p.evaluate(async () => { await navigator.serviceWorker?.ready; });

  // ── 성구 검색 ──
  await check('Ctrl+K 로 성구 검색 창 · 띄어쓰기 무시 낱말 검색 · 강조', async () => {
    await p.keyboard.press('Control+k');
    await p.waitForSelector('.xs .rx-search:focus');
    await search(p, '하나님이세상');
    const ids = await hitIds(p);
    const mark = await p.locator('.xs-results li[data-hit="JHN:3:16"] mark').first().innerText();
    const count = await p.locator('.xs-count').innerText();
    assert(ids.includes('JHN:3:16') && mark.replace(/\s/g, '') === '하나님이세상', `${ids.length} · ${mark}`);
    return `${ids.length}건 · ${count.split('\n')[0]}`;
  });
  await check('여러 낱말(AND) · 따옴표 문장 · 띄어쓰기 정확히', async () => {
    await search(p, '토기장이 진흙');
    const t = await p.locator('.xs-results .xs-text').allInnerTexts();
    assert(t.length > 0 && t.every((x) => x.includes('토기장이') && x.includes('진흙')), `${t.length}`);
    await search(p, '"태초에 하나님이"');
    const ph = await hitIds(p);
    assert(ph.includes('GEN:1:1'), JSON.stringify(ph.slice(0, 5)));
    await p.check('.xs-form .sm-check input');
    await search(p, '하나님이세상');
    const strict = await p.locator('.xs-results li').count();
    await p.uncheck('.xs-form .sm-check input');
    assert(strict === 0, `띄어쓰기 정확히: ${strict}`);
    return `AND ${t.length}건 · 문장 ${ph.length}건 · 정확히 0건`;
  });
  await check('구약·신약·책 범위 거르기', async () => {
    await search(p, '토기장이', 'all');
    const all = await hitIds(p);
    await search(p, '토기장이', 'NT');
    const nt = await hitIds(p);
    await search(p, '토기장이', 'JER');
    const jer = await hitIds(p);
    await search(p, '토기장이', 'all');
    assert(nt.length > 0 && nt.every((h) => /^(MAT|ROM|REV|2TI|MRK|LUK|JHN|ACT)/.test(h)) && nt.length < all.length, JSON.stringify(nt));
    assert(jer.length > 0 && jer.every((h) => h.startsWith('JER:')), JSON.stringify(jer));
    return `전체 ${all.length} · 신약 ${nt.length} · 예레미야 ${jer.length}`;
  });
  await check('성구 주소 · 약칭 · 장 범위 · 책 이름', async () => {
    await search(p, '요 3:16');
    const a = await hitIds(p);
    await search(p, '창 1:1-3');
    const b = await hitIds(p);
    await search(p, '로마서');
    const book = await p.locator('.xs-book').innerText();
    assert(JSON.stringify(a) === '["JHN:3:16"]' && JSON.stringify(b) === '["GEN:1:1","GEN:1:2","GEN:1:3"]' && book.includes('로마서'), `${a} · ${b} · ${book}`);
    return '요 3:16 · 창 1:1–3 · 로마서';
  });
  await check('결과 Shift 범위 선택·해제 · 복사 (출처 표기)', async () => {
    await search(p, '토기장이', 'JER');
    const box = (i) => p.locator('.xs-results li input[type="checkbox"]').nth(i);
    await box(0).click();
    await box(3).click({ modifiers: ['Shift'] });
    const n1 = await p.locator('.xs-results li.on').count();
    await box(2).click({ modifiers: ['Shift'] }); // 선택된 절에서 Shift → 범위 해제 (3→2)
    const n2 = await p.locator('.xs-results li.on').count();
    await p.click('.xs-actions button:has-text("복사")');
    await p.waitForSelector('.toast:has-text("복사했습니다")');
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    assert(n1 === 4 && n2 === 2 && clip.includes('렘 18:') && clip.includes('개역한글판'), `${n1} → ${n2} · ${clip.slice(0, 60)}`);
    return `4개 → 2개 · 복사 ${clip.split('\n').length - 1}줄`;
  });
  await check('선택한 결과로 연구 노트 (여러 절 연결)', async () => {
    await p.click('.xs-actions button:has-text("연구 노트로")');
    await p.waitForSelector('.rx-editor');
    await p.waitForTimeout(600);
    const notes = await idb(p, 'studyNotes');
    const n = notes.find((x) => x.refs?.length === 2 && x.book === 'JER');
    assert(n, JSON.stringify(notes.map((x) => x.refs)));
    return `렘 ${n.refs.map((r) => `${r.chapter}:${r.verse}`).join(', ')}`;
  });
  await check('결과 주소를 누르면 그 절로 이동', async () => {
    await p.keyboard.press('Control+k');
    await search(p, '요 3:16');
    await p.click('.xs-results li[data-hit="JHN:3:16"] .xs-ref');
    await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '3');
    assert(!(await p.locator('.xs').count()), '검색 창이 닫히지 않음');
    return '요한복음 3장';
  });

  // ── 탐구 메뉴 ──
  await mode(p, 'read');
  await goChapter(p, '예레미야', 18);
  await check('절 메뉴 → 탐구 메뉴 (선택한 절·항목)', async () => {
    await p.click('#v6 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.waitForSelector('.xp');
    const label = await p.locator('.xp-label').innerText();
    const secs = await p.locator('.xp-item').evaluateAll((xs) => xs.map((x) => x.dataset.sec));
    assert(label === '렘 18:6' && ['search', 'related', 'lang', 'mine', 'google', 'ai', 'art', 'record', 'sermon'].every((k) => secs.includes(k)), `${label} ${secs}`);
    return `${label} · ${secs.length}항목`;
  });
  await check('구글 검색: 방식 고르기 · 검색어 수정 · 누를 때만 새 창', async () => {
    await p.click('.xp-item[data-sec="google"]');
    assert((await opened(p)).length === 0, '자동으로 열림');
    await p.selectOption('.xp select[aria-label="구글 검색 방식"]', 'lang');
    await p.waitForFunction(() => document.querySelector('.xp input[aria-label="구글 검색어"]')?.value.includes('히브리어'));
    const q = await p.inputValue('.xp input[aria-label="구글 검색어"]');
    await p.fill('.xp input[aria-label="구글 검색어"]', q + ' 야차르');
    await p.locator('.xp-panel button', { hasText: /구글|검색/ }).first().click();
    const u = await opened(p);
    assert(q.includes('예레미야 18:6') && q.includes('히브리어') && u.length === 1 && u[0].startsWith('https://www.google.com/search?q=') && decodeURIComponent(u[0]).includes('야차르'), `${q} · ${u}`);
    return q;
  });
  await check('AI 연구 질문: 미리보기·수정·복사 (자동 전송 없음) · 답변은 ‘검증 필요’ 로 기록', async () => {
    await p.click('.xp-item[data-sec="ai"]');
    await p.selectOption('.xp select[aria-label="AI 질문 유형"]', 'lang');
    await p.waitForFunction(() => document.querySelector('.xp textarea[aria-label="AI 연구 질문 미리보기"]')?.value.includes('원어'));
    const q = await p.inputValue('.xp textarea[aria-label="AI 연구 질문 미리보기"]');
    assert(q.includes('18:6') && q.includes('토기장이') && q.includes('원어'), q.replace(/\n/g, ' ⏎ ').slice(0, 160));
    await p.locator('.xp-panel button', { hasText: '질문 복사' }).click();
    await p.waitForSelector('.toast:has-text("복사")');
    const clip = await p.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'));
    assert(clip === q && (await opened(p)).length === 0 && external.length === 0, '복사/전송');
    await p.click('.xp-ai-answer summary');
    // AI 답변 칸은 연구 노트와 같은 편집기 (서식 붙여넣기는 tests/ai-import.cjs)
    await p.click('.xp-ai-editor .ProseMirror[aria-label="AI 답변"]');
    await p.keyboard.insertText('[합성 답변] 토기장이(יוֹצֵר) 비유는 주권과 회개 촉구를 함께 말한다.');
    await p.locator('.xp-ai-answer button', { hasText: '기록' }).click();
    await p.waitForSelector('.rx-editor');
    await p.waitForTimeout(700);
    const n = (await idb(p, 'studyNotes')).find((x) => (x.tags ?? []).includes('AI 답변(검증 필요)'));
    assert(n && n.body.includes('검증되지 않은') && n.body.includes('יוֹצֵר') && n.refs?.[0]?.verse === 6, JSON.stringify(n?.tags));
    return `연구 노트 ‘${n.title}’`;
  });
  await check('개인 주제 성구사전: 주제에 담기 → 같은 주제의 다른 성구가 ‘관련 성구’ 로', async () => {
    await mode(p, 'read');
    await p.click('#v4 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.click('.xp-item[data-sec="related"]');
    await p.fill('.xp input[aria-label="주제 성구사전 주제"]', '토기장이 비유');
    await p.locator('.xp-panel button', { hasText: '주제 성구사전에 담기' }).click();
    await p.waitForSelector('.toast:has-text("토기장이 비유")');
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    await p.click('#v6 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.click('.xp-item[data-sec="related"]');
    await p.fill('.xp input[aria-label="주제 성구사전 주제"]', '토기장이 비유');
    await p.locator('.xp-panel button', { hasText: '주제 성구사전에 담기' }).click();
    await p.waitForSelector('.toast:has-text("더했습니다")');
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    await p.click('#v1 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.click('.xp-item[data-sec="related"]');
    const before = await p.locator('.xp-topic').count();
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    await p.click('#v4 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.click('.xp-item[data-sec="related"]');
    const topic = await p.locator('.xp-topic').first().innerText();
    const meta = (await idb(p, 'meta')).filter((m) => String(m.key).startsWith('lib:'));
    const r = meta.map((m) => m.value).find((x) => x.type === 'topic-verses');
    assert(before === 0 && topic.includes('토기장이 비유') && topic.includes('18:6') && r?.refs.length === 2 && r.rights === 'private', `${before} · ${topic} · ${JSON.stringify(r?.refs)}`);
    return `‘${r.title}’ 성구 ${r.refs.length}개 (개인 자료)`;
  });
  await check('내 연구 자료 찾기 → 연구 서재 검색어로', async () => {
    await p.click('.xp-item[data-sec="mine"]');
    await p.locator('.xp-panel button.primary').first().click();
    await p.waitForSelector('.lib-head');
    const q = await p.inputValue('.lib .rx-search').catch(() => '');
    const rows = await p.locator('.lib-row').allInnerTexts();
    await p.click('button[aria-label="연구 서재 닫기"]');
    assert(q.includes('렘 18:4') && rows.some((x) => x.includes('토기장이 비유')), `${q} · ${rows.length}`);
    return `‘${q}’ · ${rows.length}건`;
  });
  await check('관련 예술·역사: 말씀의 숲 공개 페이지 링크만 (공개 승인 작품만)', async () => {
    await p.click('#v6 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.click('.xp-item[data-sec="art"]');
    const links = await p.locator('.xp-link').allInnerTexts();
    await p.locator('.xp-link').first().click();
    const u = await opened(p);
    assert(links.length > 0 && u[0].startsWith('https://www.malsumforest.com/') && !u[0].includes('sea-becomes-way'), `${links} · ${u}`);
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    return `${links.length}개 · ${u[0].replace('https://www.malsumforest.com', '')}`;
  });
  await check('글자 선택 → 탐구 (선택한 낱말 포함)', async () => {
    await p.evaluate(() => { const t = document.querySelector('#v6 .vt') || document.querySelector('#v6'); const w = [...t.querySelectorAll('*'), t].map((e) => [...e.childNodes]).flat().find((n) => n.nodeType === 3 && n.textContent.includes('토기장이')); const i = w.textContent.indexOf('토기장이'); const r = document.createRange(); r.setStart(w, i); r.setEnd(w, i + 4); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new Event('selectionchange')); });
    await p.locator('#v6').dispatchEvent('mouseup');
    await p.waitForSelector('.sel-icon[aria-label="탐구"]');
    await p.click('.sel-icon[aria-label="탐구"]');
    await p.waitForSelector('.xp');
    const w = await p.locator('.xp-words').innerText();
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    assert(w.includes('토기장이'), w);
    return w;
  });

  // ── 설교 자료 ──
  await check('검색 결과 · 탐구 메뉴 → 설교 자료함 (출처: 성구)', async () => {
    await mode(p, 'sermon');
    await p.locator('button', { hasText: '새 설교' }).first().click();
    await p.waitForSelector('[data-sermon-work]');
    await p.keyboard.press('Control+k');
    await search(p, '롬 9:21');
    await p.locator('.xs-results li input[type="checkbox"]').first().click();
    await p.click('.xs-actions button:has-text("설교 자료에 담기")');
    await p.waitForSelector('.toast:has-text("설교 자료에 담았습니다")');
    await p.click('.xs button[aria-label="성구 검색 닫기"]');
    const sm = (await idb(p, 'meta')).filter((m) => String(m.key).startsWith('sermon:')).map((m) => m.value).find((x) => x.materials.length);
    const m = sm?.materials.at(-1);
    assert(m?.source?.kind === 'verse' && m.source.refs[0].book === 'ROM' && m.excerpt.includes('토기장이'), JSON.stringify(m));
    return m.title;
  });

  // ── 대한성서공회 ──
  await check('본문 상단 ‘다른 번역본’ → 대한성서공회 공식 플랫폼 + 성경 주소 복사 (본문 수집 없음)', async () => {
    await mode(p, 'read');
    await goChapter(p, '예레미야', 18);
    await p.click('.ch-other');
    const u = await opened(p);
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    await p.waitForSelector('.toast:has-text("대한성서공회")');
    assert(u.length === 1 && u[0] === 'https://bible.bskorea.or.kr/' && clip === '예레미야 18장' && external.length === 0, `${u} · ${clip}`);
    return `${u[0]} · ‘${clip}’`;
  });

  // ── 오프라인 ──
  await check('오프라인에서 성구 검색 (기기 안 본문만)', async () => {
    await ctx.setOffline(true);
    await p.reload();
    await ready(p);
    await p.keyboard.press('Control+k');
    await search(p, '사랑 오래 참고');
    const ids = await hitIds(p);
    await p.click('.xs button[aria-label="성구 검색 닫기"]');
    await ctx.setOffline(false);
    assert(ids.includes('1CO:13:4'), JSON.stringify(ids));
    return `${ids.length}건`;
  });
  await check('인쇄 화면에 ‘다른 번역본’ 단추 없음', async () => {
    await p.emulateMedia({ media: 'print' });
    const vis = await p.locator('.ch-other').isVisible();
    await p.emulateMedia({ media: 'screen' });
    assert(!vis, 'print');
  });
  await check('외부 서버 요청 없음 (검색·탐구 전 과정)', async () => {
    assert(external.length === 0, external.slice(0, 3).join(' '));
    return '0';
  });

  // ── 휴대전화 ──
  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) {
    const mc = await browser.newContext({ ...opt, permissions: ['clipboard-read', 'clipboard-write'] });
    await mc.addInitScript(() => { window.__opened = []; window.open = (u) => (window.__opened.push(String(u)), null); });
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await check(`${name}: 검색 창 · 탐구 메뉴 (아래 시트) · 넘침 없음`, async () => {
      await mp.goto(URL);
      await ready(mp);
      await mp.tap('.tb-title');
      await mp.fill('.picker-search input', '토기장이');
      await mp.tap('.picker-search button');
      await mp.waitForSelector('.xs-count', { timeout: 60000 });
      const ov1 = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const xsBox = await mp.locator('.xs').boundingBox();
      if (name === 'iPhone 13') await mp.screenshot({ path: path.join(OUT, 'explore-mobile-search.png') });
      await mp.tap('.xs button[aria-label="성구 검색 닫기"]');
      await mp.locator('#v3 .vnum').tap();
      await mp.tap('.verse-pop button:has-text("탐구")');
      await mp.waitForSelector('.xp');
      await mp.tap('.xp-item[data-sec="ai"]');
      const xp = await mp.locator('.xp').boundingBox();
      const vw = await mp.evaluate(() => innerWidth);
      const ov2 = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (name === 'iPhone 13') await mp.screenshot({ path: path.join(OUT, 'explore-mobile-menu.png') });
      assert(ov1 <= 0 && ov2 <= 0 && xsBox.width <= vw + 0.5 && xp.x >= 0 && xp.x + xp.width <= vw + 0.5, JSON.stringify({ ov1, ov2, xp, vw }));
      return `넘침 0 · 시트 ${Math.round(xp.width)}px`;
    });
    await mc.close();
  }

  global.cur = p;
  await check('데스크톱 화면 기록', async () => {
    await goChapter(p, '예레미야', 18);
    await p.keyboard.press('Control+k');
    await search(p, '토기장이');
    await p.screenshot({ path: path.join(OUT, 'explore-search.png') });
    await p.click('.xs button[aria-label="성구 검색 닫기"]');
    await p.click('#v6 .vnum');
    await p.click('.verse-pop button:has-text("탐구")');
    await p.click('.xp-item[data-sec="ai"]');
    await p.screenshot({ path: path.join(OUT, 'explore-menu.png') });
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
