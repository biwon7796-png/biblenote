/**
 * 본문 속 원어 보기 (BN-INLINE-ORIGINAL-LANGUAGE-READER-01) — 화면 글자를 public/original/ 원자료와 대조한다.
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/original-inline.cjs   (ONLY=PC|휴대폰 으로 나눠 실행)
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../.test-output/original-inline');
fs.mkdirSync(OUT, { recursive: true });
const raw = (p) => JSON.parse(fs.readFileSync(path.join(__dirname, '../public', p), 'utf8'));
const names = Object.fromEntries(raw('bible/krv/index.json').books.map((b) => [b.id, b.name]));
const NT = (b) => fs.existsSync(path.join(__dirname, `../public/original/tagnt/${b}.json`));
const assert = (c, m) => { if (!c) throw new Error(m); };
let bad = 0, n = 0;
async function check(name, fn) {
  n++;
  try { const d = await fn(); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); } catch (e) { bad++; console.log(`  ✗ ${name} — ${e.message.split('\n').slice(0, 3).join(' | ')}`); }
}
const db = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = async () => { const d = r.result, o = { v: d.version }; for (const s of d.objectStoreNames) if (s !== 'meta') o[s] = await new Promise((k) => { const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => k(q.result); }); d.close(); res(JSON.stringify(o)); }; }));
/** 원자료에서 바로 만든 절 본문 */
const plain = (book, w) => w.reduce((s, x) => { let t = x[0].replace(NT(book) ? /[/¶]/g : /\//g, ''); if (x[3] === 'q' && !NT(book)) t = `[${t}]`; return s + (s && !s.endsWith('־') ? ' ' : '') + t; }, '').replace(/\s+/g, ' ').trim();

async function goTo(p, book, ch) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${names[book]}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [names[book], ch]);
}
const loaded = (p) => p.waitForSelector('.verse .io', { timeout: 15000 });
const screen = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.verse')].map((v) => { const t = v.querySelector('.io-text'); return [v.dataset.verse, { kr: v.querySelector('.vt').textContent, text: t?.textContent, dir: t && getComputedStyle(t).direction, lang: t?.lang, n: v.querySelectorAll('.io-w').length, hold: v.querySelector('.io-hold')?.textContent, after: v.querySelector('.verse-line').nextElementSibling?.classList.contains('io') }]; })));
/** 화면의 장 전체 = 원자료 */
async function chapterSame(p, book, ch) {
  await loaded(p);
  const s = await screen(p), f = raw(`original/${NT(book) ? 'tagnt' : 'oshb'}/${book}.json`);
  let ok = 0, hold = 0;
  for (const [v, x] of Object.entries(s)) {
    const src = f.v[`${ch}:${v}`];
    if (!src) { assert(x.hold && !x.text, `${v}절 HOLD 표시`); hold++; continue; }
    assert(x.after, `${v}절 원어가 본문 바로 아래가 아님`);
    assert(x.text === plain(book, src.w), `${v}절 글자 ${x.text}`);
    assert(x.n === src.w.length && x.dir === (NT(book) ? 'ltr' : 'rtl'), `${v}절 낱말 ${x.n} 방향 ${x.dir}`);
    ok++;
  }
  return `${ok}절 일치${hold ? ` · 보류/없음 ${hold}절` : ''}`;
}
const word = (p, v, i) => p.locator(`#v${v} .io-w`).nth(i);
const card = (p) => p.evaluate(() => { const c = document.querySelectorAll('.io-card'); if (c.length !== 1) return { count: c.length }; const t = (q) => c[0].querySelector(q)?.textContent ?? ''; return { count: 1, verse: c[0].closest('.verse').dataset.verse, w: t('.xo-orig'), gloss: t('.xo-gloss'), code: t('.xo-code'), f: Object.fromEntries([...c[0].querySelectorAll('dt')].map((d) => [d.textContent, d.nextElementSibling.textContent])) }; });
const noSide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

(async () => {
  const b = await chromium.launch();
  for (const [dev, opt] of [['PC', { viewport: { width: 1440, height: 900 } }], ['휴대폰', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]].filter(([d]) => !process.env.ONLY || d === process.env.ONLY)) {
    console.log(`[${dev}]`);
    const c = await b.newContext(opt), p = await c.newPage();
    const errs = [], req = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('crash', () => errs.push('탭 중단'));
    p.on('request', (r) => /\/original\/|InlineOriginal/.test(r.url()) && req.push(r.url().split('/').slice(-2).join('/')));
    const shot = (name, v) => (v ? p.locator(`#v${v}`).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })) : Promise.resolve()).then(() => p.screenshot({ path: path.join(OUT, `${dev === 'PC' ? 'pc' : 'phone'}-${name}.png`) }));
    await p.goto(URL); await p.waitForSelector('.verse');
    await p.evaluate(() => navigator.serviceWorker?.ready); await p.reload(); await p.waitForSelector('.verse');
    let before, kr;
    await check('처음에는 꺼짐 — 원어 단추 하나뿐, 자료 요청 0', async () => {
      await goTo(p, 'GEN', 1); await p.waitForTimeout(400); before = await db(p);
      kr = await p.locator('.verses').innerHTML();
      assert((await p.locator('.io-opt').count()) === 1 && !(await p.locator('.io, .io-bar').count()) && !req.length, req.join());
    });
    await check('창 1장 — 켜면 모든 절 아래에 원어 (RTL)', async () => {
      await p.click('[data-io="on"]'); const r = await chapterSame(p, 'GEN', 1);
      const books = req.filter((x) => /^(oshb|tagnt)\//.test(x)); assert(books.length === 1 && books[0] === 'oshb/GEN.json', `읽은 책 ${books}`);
      assert((await p.locator('.io-read').count()) === 0, '발음 · 음역은 고르기 전에 없음'); return r;
    });
    await check('낱말 — 펼침 · 다시 누르면 접힘 · 다른 낱말로 전환 · 한 번에 하나', async () => {
      await word(p, 1, 1).click(); let x = await card(p);
      assert(x.count === 1 && x.verse === '1' && x.w === raw('original/oshb/GEN.json').v['1:1'].w[1][0] && x.gloss === '창조하다' && x.f.Strong === 'H1254a' && x.f['발음'] === '바라' && x.f['음역'] === 'bārāʾ' && x.code === 'HVqp3ms' && x.f['문법'].startsWith('칼 완료 3인칭 남성 단수'), JSON.stringify(x));
      assert((await word(p, 1, 1).getAttribute('aria-expanded')) === 'true', 'aria');
      await shot('gen-1-1');
      await word(p, 1, 2).click(); x = await card(p); assert(x.count === 1 && x.f.Strong === 'H430', JSON.stringify(x));
      const y0 = (await word(p, 3, 0).boundingBox()).y; const s0 = await p.evaluate(() => scrollY);
      if (s0 > 400) { await word(p, 3, 0).click(); await p.waitForTimeout(200); assert(Math.abs((await word(p, 3, 0).boundingBox()).y - y0) < 3, '누른 낱말이 움직임'); } else await word(p, 3, 0).click();
      x = await card(p); assert(x.count === 1 && x.verse === '3', JSON.stringify(x));
      await word(p, 3, 0).click(); assert((await card(p)).count === 0, '접힘');
    });
    await check('위쪽 풀이가 접혀도 누른 낱말 자리가 그대로', async () => {
      await word(p, 9, 0).evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' })); await p.evaluate(() => scrollBy(0, -160)); await p.waitForTimeout(200);
      await word(p, 9, 0).click(); await p.waitForTimeout(200);
      const t = word(p, 10, 2), y = (await t.boundingBox()).y; await t.evaluate((e) => e.click()); await p.waitForTimeout(300);
      const d = Math.abs((await t.boundingBox()).y - y); assert(d < 3, `${d}px`); assert((await card(p)).verse === '10', '전환');
      await t.click();
    });
    await check('발음 · 음역 따로 고르기, 다시 열어도 기억 · 읽던 자리 복원', async () => {
      await p.evaluate(() => scrollTo(0, 0)); const reads = () => p.locator('#v1 .io-read').allTextContents();
      await p.click('[data-io="ko"]'); let r = await reads(); assert(r.length === 1 && r[0].startsWith('베레쉬트 바라 엘로힘'), r.join('|'));
      await p.click('[data-io="translit"]'); r = await reads(); assert(r.length === 2 && r[1].startsWith('bərēʾšît bārāʾ ʾĕlōhîm'), r.join('|'));
      await shot('gen-1-reads'); await p.click('[data-io="ko"]'); assert((await reads()).length === 1, '발음만 끔');
      await p.locator('#v25').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' })); await p.waitForTimeout(700);
      const y = await p.evaluate(() => scrollY); await p.reload(); await loaded(p); await p.waitForTimeout(700);
      const z = await p.evaluate(() => scrollY); assert(Math.abs(z - y) < 5, `자리 ${y} → ${z}`);
      assert((await reads()).length === 1, '기억'); await p.evaluate(() => scrollTo(0, 0)); await p.click('[data-io="ko"]');
    });
    for (const [book, ch, v, i, want] of [['PSA', 1, 1, 0, /אַ֥שְֽׁרֵי/], ['JHN', 1, 1, 4, /λόγος/], ['ROM', 8, 1, 1, /ἄρα/]])
      await check(`${names[book]} ${ch} — 장 전체 대조와 낱말 풀이`, async () => {
        await goTo(p, book, ch); const r = await chapterSame(p, book, ch); await word(p, v, i).click(); const x = await card(p), s = raw(`original/${NT(book) ? 'tagnt' : 'oshb'}/${book}.json`).v[`${ch}:${v}`].w[i];
        assert(x.count === 1 && x.w === s[0].replace(/[/¶]/g, '').trim() && x.code === s[2], JSON.stringify(x)); await shot(`${book}-${ch}`.toLowerCase(), v); assert((await noSide(p)) <= 0, '가로 넘침'); return `${r} · ${x.w} ${x.gloss} ${x.f['문법']}`;
      });
    await check('HOLD · 본문 없는 절 · 아람어 · 케티브/케레', async () => {
      const out = []; for (const [bk, ch] of [['2CO', 13], ['ACT', 8], ['1CH', 16], ['DAN', 2], ['GEN', 8]]) { await goTo(p, bk, ch); out.push(`${bk} ${ch}: ${await chapterSame(p, bk, ch)}`); if (bk === '2CO') { const h = (await screen(p))[11].hold; assert(h.startsWith('HOLD') && h.length > 12, h); await shot('hold', 11); } if (bk === 'DAN') assert((await screen(p))[5].lang === 'arc', '아람어'); }
      return out.join(' / ');
    });
    await check('순수 읽기에서는 숨김 · 연구 모드에서는 보임 · 끄면 처음 본문과 같음', async () => {
      await goTo(p, 'GEN', 1); await loaded(p); await p.click('.pure-toggle'); assert(!(await p.locator('.io, .io-opts').count()), '순수 읽기'); await p.click('.pure-toggle'); await loaded(p);
      await p.locator('.mode-seg button').nth(1).click(); await loaded(p); await word(p, 1, 0).click(); assert((await card(p)).count === 1, '연구 모드'); assert((await noSide(p)) <= 0, '연구 모드 가로 넘침'); await shot('study');
      await p.locator('.mode-seg button').nth(0).click(); await loaded(p); await p.click('[data-io="on"]'); assert(!(await p.locator('.io, .io-bar').count()), '꺼짐'); assert((await p.locator('.verses').innerHTML()) === kr, '본문 화면이 처음과 다름'); await p.click('[data-io="on"]'); await loaded(p);
    });
    await check('한글 본문을 끌어 고를 때 원어가 섞이지 않음', async () => {
      const t = await p.evaluate(() => { const s = getSelection(), r = document.createRange(); r.setStart(document.querySelector('#v1 .vt').firstChild.firstChild, 0); r.setEnd(document.querySelector('#v2 .vt').firstChild.firstChild, 3); s.removeAllRanges(); s.addRange(r); const x = s.toString(); s.removeAllRanges(); return x; });
      assert(t.includes('태초에') && !/[\u0590-\u05ff]/.test(t), t);
    });
    if (dev === 'PC') {
      await check('키보드 — 화살표는 낱말 이동(장은 그대로), Esc 로 접기', async () => {
        await word(p, 2, 0).focus(); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Enter'); let x = await card(p); assert(x.verse === '2' && x.f.Strong === (await word(p, 2, 1).textContent().then(() => 'H1961')), JSON.stringify(x));
        assert((await p.locator('.ch-num').textContent()) === '1', '장이 넘어감'); await p.keyboard.press('Escape'); assert((await card(p)).count === 0, 'Esc');
      });
      await check('2단 · 3단 · 한 장 맞춤에서도 읽고 펼침', async () => {
        const out = []; await p.evaluate(() => scrollTo(0, 0));
        for (const l of ['c2', 'c3', 'fit']) {
          await p.locator(`[data-rl="${l}"]:visible`).first().click(); await loaded(p); await p.waitForTimeout(500); await word(p, 1, 1).click(); await p.waitForTimeout(500);
          const r = await p.locator('.io-card').boundingBox(); assert(r && r.x >= 0 && r.x + r.width <= 1440 && r.y + r.height <= 900, `${l} 풀이가 화면 밖 ${JSON.stringify(r)}`); assert((await noSide(p)) <= 0, l); if (l !== 'c3') await shot(l);
          const last = await p.evaluate(async () => { for (let i = 0; i < 40; i++) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true })); await new Promise((r) => setTimeout(r, 30)); const v = document.querySelector('#v31')?.getBoundingClientRect(); if (!v) return 'chapter'; if (v.left >= 0 && v.right <= innerWidth) return 'seen'; } return 'no'; }); assert(last === 'seen', `${l} 마지막 절 ${last}`); out.push(l);
          await word(p, 1, 1).evaluate((e) => e.click());
          await p.evaluate(async () => { for (let i = 0; i < 40; i++) { const v = document.querySelector('#v1').getBoundingClientRect(); if (v.left >= 0) break; document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true })); await new Promise((r) => setTimeout(r, 30)); } });
        }
        await p.locator('[data-rl="scroll"]:visible').first().click(); await loaded(p); return out.join();
      });
    } else await check('폭 320 에서도 가로 스크롤 없음', async () => { await p.setViewportSize({ width: 320, height: 640 }); await goTo(p, 'EST', 8); await loaded(p); await word(p, 9, 5).click(); assert((await noSide(p)) <= 0, `${await noSide(p)}px`); await shot('320', 9); await p.setViewportSize(opt.viewport); });
    await check('오프라인 — 본 책은 열림, 처음 보는 책은 안내', async () => {
      await goTo(p, 'JHN', 1); await loaded(p); await p.waitForTimeout(500); await c.setOffline(true); await p.reload(); await loaded(p); await goTo(p, 'JHN', 3); const r = await chapterSame(p, 'JHN', 3);
      await goTo(p, 'JON', 1); await p.waitForSelector('.io-bar[role="alert"]'); assert((await p.locator('.verse').count()) === 17, '한글 본문은 그대로'); await c.setOffline(false); await p.click('.io-bar button'); await chapterSame(p, 'JON', 1); return r;
    });
    await check('기록 불변 · 화면 오류 0', async () => { await p.waitForTimeout(400); assert((await db(p)) === before, '기록이 바뀜'); assert(!errs.length, errs.join(' | ')); });
    await c.close();
  }
  await b.close();
  console.log(`${n - bad}/${n} 통과`);
  process.exit(bad ? 1 : 0);
})();
