/* 성경문학지도 대제목·소제목 — 실제 브라우저(Chromium) E2E
 * 준비: npm run build && npx vite preview --port 4173 (다른 창)
 * 실행: APP_URL=http://localhost:4173/ node tests/litmap.cjs        (자료 전수 검사는 tests/litmap-data.cjs)
 * 검사: 66권 1,189장 전체에서 화면의 제목 = 자료(시작 절 위에만 · 대제목 → 소제목 → 본문 순서 · 장 경계에서 새 제목 없음)
 *       표시 방식 세 가지 · 설정 저장 · 다섯 테마 × 데스크톱/태블릿 크기/휴대전화 (대비 · 넘침 · 겹침) ·
 *       절 선택 · 필기 · 밑줄 보호 · 오프라인 · 사용자 자료 보존
 * 합성 자료만 쓴다. 스크린샷: docs/screenshots/litmap/ (모의 태블릿 화면 크기는 실제 태블릿 검증이 아니다)
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { ratio } = require('./lib/contrast.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots/litmap');
fs.mkdirSync(OUT, { recursive: true });
const ROOT = path.join(__dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/litmap/headings.json'), 'utf8'));
const CODES = Object.keys(DATA.books);
const THEMES = ['white', 'paper', 'sepia', 'sage', 'dark'];

let pass = 0, fail = 0;
async function check(name, fn) {
  try {
    const d = await fn();
    pass++;
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    fail++;
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

/** 자료에서 직접 계산한 기대값: 장 → [{ verse, macro, sub }] (앱 코드와 따로 계산) */
function expected(book, chapter, mode = 'both') {
  const m = new Map();
  const at = (v) => m.get(v) ?? (m.set(v, { verse: v, macro: null, sub: null }), m.get(v));
  const b = DATA.books[book];
  if (mode === 'both') for (const r of b.m) if (r[2] === chapter) at(r[3] ?? 1).macro = r[1];
  if (mode !== 'none') for (const r of b.p) if (r[2] === chapter) at(r[3]).sub = r[1];
  return [...m.values()].sort((a, b) => a.verse - b.verse);
}
/** 화면의 제목 — 놓인 자리(바로 뒤가 그 절 · 또는 시편 표제)까지 */
const onScreen = (p) => p.evaluate(() => [...document.querySelectorAll('.lit-heads')].map((h) => {
  const v = +h.dataset.litVerse;
  const nx = h.nextElementSibling;
  const placed = nx?.id === `v${v}` || (nx?.classList.contains('superscription') && document.querySelector('.verse')?.dataset.verse === String(v));
  const kids = [...h.children].map((c) => c.className);
  return { verse: v, macro: h.querySelector('.lit-macro')?.textContent ?? null, sub: h.querySelector('.lit-sub')?.textContent ?? null, placed, order: kids.join('>') };
}));
const ready = (p) => p.waitForSelector('.verse');
const where = (p) => p.evaluate(() => [document.querySelector('.ch-book')?.textContent, +document.querySelector('.ch-num')?.textContent]);
async function goChapter(p, bookName, ch) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${bookName}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [bookName, ch]);
  await ready(p);
}
const idbAll = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('bible-study-notes');
  r.onsuccess = async () => {
    const db = r.result;
    const get = (s) => new Promise((ok) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => ok(q.result); });
    const out = {};
    for (const s of ['underlines', 'notes', 'studyNotes']) out[s] = await get(s);
    const st = (await get('meta')).find((m) => m.key === 'settings');
    db.close();
    res({ data: JSON.stringify(out), lit: st?.value?.literaryHeadings ?? null });
  };
}));
const NOW = '2026-12-06T00:00:00.000Z';
const at = (book, chapter) => ({ translationId: 'krv', book, chapter, chapterKey: `krv:${book}:${chapter}`, createdAt: NOW, updatedAt: NOW });
const SEED = {
  underlines: [{ ...at('GEN', 1), id: 'lm-u1', verse: 26, start: 0, end: 3, quote: '하나님', color: '#B83232' }],
  notes: [{ ...at('GEN', 1), id: 'lm-n1', verse: 26, underlineId: null, text: '[합성] 26절 필기', color: '#305EA8', order: 0 }],
  studyNotes: [{ ...at('GEN', 1), id: 'lm-s1', title: '[합성] 1:25–27 연구', body: '[합성]', order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 25 }, { book: 'GEN', chapter: 1, verse: 26 }, { book: 'GEN', chapter: 1, verse: 27 }], tags: ['합성'], color: '#8DB0DC' }],
};
const seed = (p) => p.evaluate((d) => new Promise((res, rej) => {
  const r = indexedDB.open('bible-study-notes');
  r.onsuccess = () => {
    const tx = r.result.transaction(['underlines', 'notes', 'studyNotes'], 'readwrite');
    for (const [s, rows] of Object.entries(d)) for (const row of rows) tx.objectStore(s).put(row);
    tx.oncomplete = () => { r.result.close(); res(); };
    tx.onerror = () => rej(tx.error);
  };
}), SEED);
async function setMode(p, mode) {
  await p.click('button[aria-label="설정"]');
  await p.waitForSelector('.sheet[aria-label="설정"] .lit-modes');
  await p.check(`input[name="lit-heading-mode"][value="${mode}"]`);
  await p.keyboard.press('Escape');
  await p.waitForSelector('.sheet[aria-label="설정"]', { state: 'detached' });
  // 저장(IndexedDB)이 끝난 뒤에 다음 단계로 — 곧바로 새로 고치면 쓰기 전에 끊길 수 있다
  for (let i = 0; i < 50 && (await idbAll(p)).lit !== mode; i++) await p.waitForTimeout(50);
}
async function setTheme(p, t) {
  await p.click('button[aria-label="설정"]');
  await p.waitForSelector('.sheet[aria-label="설정"] .theme-pick');
  await p.click(`.theme-opt[data-theme-id="${t}"]`);
  await p.waitForFunction((t) => document.documentElement.dataset.theme === t, t);
  await p.keyboard.press('Escape');
  await p.waitForSelector('.sheet[aria-label="설정"]', { state: 'detached' });
}
/** 글자색 · 바탕 대비 (투명 바탕은 부모로) */
const contrast = (p, sel) => p.evaluate((sel) => {
  const rgb = (s) => { const m = s.match(/[\d.]+/g); const v = m.map(Number); return s.startsWith('color(') ? [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1] : v; };
  const el = document.querySelector(sel);
  let bg = null;
  for (let e = el; e && !bg; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if ((c[3] ?? 1) >= 1) bg = c; }
  return { fg: rgb(getComputedStyle(el).color).slice(0, 3), bg: (bg ?? [255, 255, 255]).slice(0, 3) };
}, sel);
const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL);
  await ready(p);
  await seed(p);
  await p.reload();
  await ready(p);
  await p.waitForSelector('.lit-heads');
  const before = await idbAll(p);

  console.log('표시 위치 · 계층');
  await check('기본 표시 = 대제목 + 소제목 · 창 1:1 위 대제목 → 소제목 → 본문', async () => {
    const s = await onScreen(p);
    assert(before.lit === null, `저장된 설정 ${before.lit}`);
    assert(s[0].verse === 1 && s[0].macro === '원역사' && s[0].sub === '말씀으로 구별되는 세계' && s[0].order === 'lit-macro>lit-sub' && s[0].placed, JSON.stringify(s[0]));
    const box = await p.evaluate(() => ['.lit-macro', '.lit-sub', '#v1'].map((q) => document.querySelector(q).getBoundingClientRect().top));
    assert(box[0] < box[1] && box[1] < box[2], `세로 순서 ${box}`);
    return s.map((x) => `${x.verse}절`).join(' · ');
  });
  await check('장을 넘는 단위: 창 1:26–2:3 → 2장 1절에 새 제목 없음 · 2:4 에서 다음 소제목', async () => {
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => document.querySelector('.ch-num')?.textContent === '2');
    const s = await onScreen(p);
    assert(!s.some((x) => x.verse === 1), '2:1 에 제목이 생김');
    assert(s[0].verse === 4 && s[0].sub === expected('GEN', 2)[0].sub, JSON.stringify(s[0]));
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(() => document.querySelector('.ch-num')?.textContent === '1');
    return `2장 첫 제목 ${s[0].verse}절 ‘${s[0].sub}’`;
  });
  await check('시편 표제 — 1절 제목이 표제 위 (단락이 표제 포함)', async () => {
    await goChapter(p, '시편', 3);
    const s = await onScreen(p);
    const ok = await p.evaluate(() => document.querySelector('.superscription')?.previousElementSibling?.classList.contains('lit-heads'));
    assert(s[0].verse === 1 && s[0].placed && ok, JSON.stringify(s[0]));
    return s[0].sub;
  });

  console.log('66권 1,189장 전수 (다음 장으로 넘기며 화면 = 자료)');
  await check('모든 장: 제목 글자 · 절 · 순서 · 자리 일치, 대제목 238 · 소제목 2,494 모두 한 번씩', async () => {
    await goChapter(p, '창세기', 1);
    const order = [];
    for (const c of CODES) {
      const k = JSON.parse(fs.readFileSync(path.join(ROOT, `public/bible/krv/${c}.json`), 'utf8'));
      for (const ch of k.chapters) order.push([c, ch.chapter]);
    }
    let macros = 0, subs = 0, chapters = 0;
    const bad = [];
    const NAME = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, 'public/bible/krv/index.json'), 'utf8')).books.map((b) => [b.id, b.name]));
    for (let i = 0; i < order.length; i++) {
      const [c, ch] = order[i];
      if (i > 0) {
        await p.keyboard.press('ArrowRight');
        await p.waitForFunction(([b, n]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(n), [NAME[c], ch]);
      }
      const s = await onScreen(p);
      const e = expected(c, ch);
      const got = s.map((x) => [x.verse, x.macro, x.sub, x.placed, x.order]);
      const want = e.map((x) => [x.verse, x.macro, x.sub, true, [x.macro && 'lit-macro', x.sub && 'lit-sub'].filter(Boolean).join('>')]);
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${c} ${ch}: ${JSON.stringify(got).slice(0, 120)} ≠ ${JSON.stringify(want).slice(0, 120)}`);
      macros += s.filter((x) => x.macro).length;
      subs += s.filter((x) => x.sub).length;
      chapters++;
    }
    assert(!bad.length, `${bad.length}장 불일치: ${bad.slice(0, 3).join(' | ')}`);
    assert(macros === DATA.counts.macros && subs === DATA.counts.passages, `대제목 ${macros} · 소제목 ${subs}`);
    return `${chapters}장 · 대제목 ${macros} · 소제목 ${subs}`;
  });

  console.log('표시 방식 (설정 저장 체계 재사용)');
  await goChapter(p, '창세기', 1);
  await check('소제목만 → 대제목 없음 · 소제목 그대로 · 새로 열어도 유지', async () => {
    await setMode(p, 'sub');
    const s = await onScreen(p);
    assert(await p.locator('.lit-macro').count() === 0 && s.length === expected('GEN', 1, 'sub').length && s[0].sub === '말씀으로 구별되는 세계', JSON.stringify(s));
    await p.reload();
    await ready(p);
    await p.waitForSelector('.lit-sub');
    assert(await p.locator('.lit-macro').count() === 0, '다시 열었더니 대제목');
    assert((await idbAll(p)).lit === 'sub', '설정 저장 안 됨');
    return `소제목 ${s.length}`;
  });
  await check('제목 없이 본문만 → 제목 0 · 본문 절 수 그대로', async () => {
    const n = await p.locator('.verse').count();
    await setMode(p, 'none');
    assert(await p.locator('.lit-heads').count() === 0, '제목 남음');
    assert(await p.locator('.verse').count() === n, '절 수 바뀜');
    await p.reload();
    await ready(p);
    assert(await p.locator('.lit-heads').count() === 0 && (await idbAll(p)).lit === 'none', '저장 안 됨');
    return `${n}절`;
  });
  await check('대제목 + 소제목으로 되돌림', async () => {
    await setMode(p, 'both');
    await p.waitForSelector('.lit-macro');
    assert((await idbAll(p)).lit === 'both', '저장 안 됨');
  });
  await check('설정 · 안내 화면 출처 표기', async () => {
    await p.click('button[aria-label="설정"]');
    const t = await p.locator('[data-testid="litmap-credit"]').innerText();
    await p.keyboard.press('Escape');
    assert(t.includes('본문의 문학 단위 구분과 대제목·소제목은 『말씀의 숲 성경문학지도』의 연구 성과를 바탕으로 제공합니다.') && t.includes('연구 지원: Jude Lee OS'), t);
    const tour = fs.readFileSync(path.join(ROOT, 'src/guide/tours.ts'), 'utf8');
    assert(tour.includes('『말씀의 숲 성경문학지도』의 연구 성과를 바탕으로 제공합니다') && tour.includes('연구 지원: Jude Lee OS'), '안내 화면');
  });

  console.log('기존 기능 보호');
  await check('본문 글자 불변 · 제목은 선택 대상 아님 (user-select none)', async () => {
    const k = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/bible/krv/GEN.json'), 'utf8')).chapters[0].verses.map((v) => v.t);
    const shown = await p.evaluate(() => [...document.querySelectorAll('.vt')].map((e) => e.textContent));
    assert(JSON.stringify(shown) === JSON.stringify(k), '본문 글자 다름');
    const fw = await p.evaluate(() => [getComputedStyle(document.querySelector('.lit-sub')).fontWeight, getComputedStyle(document.querySelector('.vt')).fontWeight]);
    assert(+fw[0] >= 600 && +fw[1] <= 400, `소제목 굵기 ${fw}`);
    const us = await p.evaluate(() => getComputedStyle(document.querySelector('.lit-heads')).userSelect);
    assert(us === 'none', us);
    const inVerse = await p.evaluate(() => !!document.querySelector('.verse .lit-heads, .vt .lit-sub'));
    assert(!inVerse, '제목이 절 안에 들어감');
  });
  await check('합성 밑줄 · 필기가 제목 붙은 절(1:26)에 그대로', async () => {
    assert(await p.locator('#v26 [data-ul="lm-u1"]').count() === 1, '밑줄');
    assert(await p.locator('#v26 [data-note="lm-n1"]').count() === 1, '필기');
    const prev = await p.evaluate(() => document.querySelector('#v26').previousElementSibling?.className);
    assert(prev === 'lit-heads', `26절 앞 ${prev}`);
  });
  await check('연구 모드: 절 번호 25 → Shift+27 (제목 넘어) 세 절 선택 · 연구 연결 막대', async () => {
    await p.click('.mode-btn[data-mode="study"]');
    await p.waitForSelector('.verse .vnum');
    await p.click('#v25 .vnum');
    await p.click('#v27 .vnum', { modifiers: ['Shift'] });
    const sel = await p.evaluate(() => [...document.querySelectorAll('.verse.selected')].map((v) => +v.dataset.verse));
    assert(JSON.stringify(sel) === '[25,26,27]', JSON.stringify(sel));
    const bars = await p.locator('[data-bar="lm-s1"]').count();
    assert(bars === 3, `막대 ${bars}`);
    assert(await p.locator('.lit-heads[data-lit-verse="26"]').count() === 1, '연구 모드에서 제목');
    await p.keyboard.press('Escape');
    await p.click('.mode-btn[data-mode="read"]');
    return '선택 3 · 막대 3';
  });
  await check('읽기 모드: 절 번호 → 필기 메뉴 · 개인 장 개요(연구 노트) 패널 그대로', async () => {
    await p.click('#v26 .vnum');
    await p.waitForSelector('.popover, [role="menu"], .vmenu', { timeout: 5000 });
    await p.keyboard.press('Escape');
    // 읽기 모드의 연구 노트 패널은 기본으로 닫혀 있다 — 위쪽 ‘연구 노트’ 단추로 열고 확인한 뒤 다시 닫는다
    await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector('aside.study', { timeout: 5000 });
    await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector('aside.study', { state: 'detached', timeout: 5000 });
  });
  await check('사용자 자료 불변 (밑줄 · 필기 · 연구 노트)', async () => {
    const after = await idbAll(p);
    assert(after.data === before.data, '자료 달라짐');
  });

  console.log('다섯 테마 × 화면 크기');
  const SIZES = [['desktop', { viewport: { width: 1280, height: 900 } }], ['tablet', devices['iPad (gen 7)']], ['phone', devices['iPhone 13']]];
  for (const [size, opt] of SIZES) {
    const c2 = await browser.newContext(opt);
    const q = await c2.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(URL);
    await ready(q);
    for (const [bk, chn, tag] of [['에베소서', 1, '가장 긴 대제목+소제목'], ['요한계시록', 15, '가장 긴 소제목']])
    for (const t of THEMES) {
      if (t === THEMES[0]) { await goChapter(q, bk, chn); await q.waitForSelector('.lit-sub'); }
      await check(`${size} · ${bk} ${chn} · ${t}: 대비 4.5 이상 · 넘침 · 잘림 · 겹침 없음`, async () => {
        await setTheme(q, t);
        await q.evaluate(() => document.querySelector('.lit-heads').scrollIntoView({ block: 'center' }));
        const r = [];
        for (const sel of ['.lit-macro', '.lit-sub']) {
          if (!(await q.locator(sel).count())) continue;
          const { fg, bg } = await contrast(q, sel);
          // 지정 색: 대제목 짙은 남색 · 소제목 선명한 청색, 다크는 밝은 청색 계열
          const want = { '.lit-macro': t === 'dark' ? '#a9c7ec' : '#253d59', '.lit-sub': t === 'dark' ? '#7db4f5' : '#2463a6' }[sel];
          assert(hex(fg) === want, `${sel} 색 ${hex(fg)} ≠ ${want}`);
          const cr = ratio(hex(fg), hex(bg));
          assert(cr >= 4.5, `${sel} 대비 ${cr.toFixed(2)}`);
          r.push(`${sel.slice(5)} ${cr.toFixed(1)}`);
        }
        const geo = await q.evaluate(() => {
          const vw = document.documentElement.clientWidth;
          const out = { over: document.scrollingElement.scrollWidth > window.innerWidth + 1, bad: [] };
          for (const h of document.querySelectorAll('.lit-macro, .lit-sub')) {
            const b = h.getBoundingClientRect();
            if (b.left < 0 || b.right > vw + 1) out.bad.push(`밖 ${h.textContent}`);
            if (h.scrollWidth > h.clientWidth + 1) out.bad.push(`잘림 ${h.textContent}`);
            const nx = h.closest('.lit-heads').nextElementSibling.getBoundingClientRect();
            if (b.bottom > nx.top + 0.5) out.bad.push(`겹침 ${h.textContent}`);
          }
          return out;
        });
        assert(!geo.over && !geo.bad.length, JSON.stringify(geo).slice(0, 160));
        await q.screenshot({ path: path.join(OUT, `${size}-${t}-${tag === '가장 긴 소제목' ? 'rev15' : 'eph1'}.png`) });
        return r.join(' · ');
      });
    }
    await setTheme(q, 'paper');
    await c2.close();
  }

  console.log('오프라인 · PWA');
  await check('서비스 워커 미리 저장 → 오프라인에서 새로 열어도 제목 표시', async () => {
    const c3 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const q = await c3.newPage();
    await q.goto(URL);
    await ready(q);
    await q.evaluate(async () => { await navigator.serviceWorker.ready; });
    await q.waitForFunction(async () => (await caches.keys()).length > 0 && (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).some((r) => r.url.includes('litmap/headings.json'))))).some(Boolean), null, { timeout: 30000 });
    await c3.setOffline(true);
    await q.reload();
    await ready(q);
    await q.waitForSelector('.lit-macro', { timeout: 10000 });
    const s = await onScreen(q);
    await c3.close();
    assert(s[0].macro === '원역사', JSON.stringify(s[0]));
    return `오프라인 제목 ${s.length}개`;
  });

  if (errors.length) { fail++; console.log(`  ✗ 콘솔 오류 ${errors.length}: ${errors.slice(0, 3).join(' | ')}`); }
  await browser.close();
  console.log(`\n${pass}/${pass + fail} 통과`);
  process.exit(fail ? 1 : 0);
})();
