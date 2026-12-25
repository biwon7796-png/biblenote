/**
 * 원어 탐구 화면 (BN-ORIGINAL-LANGUAGE-UI-INTEGRATION-01) — 절 번호 → 탐구 → 원어 탐구
 * 화면 글자를 public/original/ 원자료와 직접 대조한다. PC(1440) · 휴대폰(390) · 오프라인 · 기록 불변.
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/original-view.cjs
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../.test-output/original-view');
fs.mkdirSync(OUT, { recursive: true });
const raw = (p) => JSON.parse(fs.readFileSync(path.join(__dirname, '../public/original', p), 'utf8'));
const NT = (b) => fs.existsSync(path.join(__dirname, `../public/original/tagnt/${b}.json`));
const names = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, '../public/bible/krv/index.json'), 'utf8')).books.map((b) => [b.id, b.name]));
const assert = (c, m) => { if (!c) throw new Error(m); };
const clean = (s) => s.replace(/[/¶]/g, '').trim();
let bad = 0, n = 0;
async function check(name, fn) {
  n++;
  try { const d = await fn(); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); } catch (e) { bad++; console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`); }
}
const db = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = async () => { const d = r.result, o = { v: d.version }; for (const s of d.objectStoreNames) if (s !== 'meta') o[s] = await new Promise((k) => { const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => k(q.result); }); d.close(); res(JSON.stringify(o)); }; }));

async function openVerse(p, book, ch, v) {
  if (await p.locator('.xp').count()) await p.keyboard.press('Escape');
  if (await p.locator('.xp').count()) await p.locator('.xp-head button').last().click();
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${names[book]}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [names[book], ch]);
  // 절 메뉴는 스크롤하면 닫힌다 — 장을 옮긴 뒤 화면이 멈추고 절이 가운데 있을 때 누른다
  await p.waitForFunction((n) => {
    const e = document.getElementById(`v${n}`);
    if (!e) return false;
    const y = Math.round(e.getBoundingClientRect().top);
    const w = window;
    if (w.__y === y && y > 60 && y < innerHeight - 60) return ++w.__still >= 4;
    w.__y = y; w.__still = 0;
    if (y <= 60 || y >= innerHeight - 60) e.scrollIntoView({ block: 'center', behavior: 'instant' });
    return false;
  }, v, { polling: 120 });
  await p.click(`#v${v} .vnum`);
  await p.click('.verse-pop button:has-text("탐구")');
  await p.waitForSelector('.xp-item[data-sec="lang"]');
}
const unfold = async (p) => { await p.click('.xp-item[data-sec="lang"]'); await p.waitForSelector('.xo-verse, .xo-msg'); };
const read = (p) => p.evaluate(() => {
  const s = document.querySelector('.xo-verse');
  const t = (e, q) => e.querySelector(q)?.textContent ?? '';
  return {
    status: s.dataset.status, ref: t(s, '.xo-ref'), text: t(s, '.xo-text'), hold: t(s, '.xo-hold'), dir: s.querySelector('.xo-text') && getComputedStyle(s.querySelector('.xo-text')).direction, lang: s.querySelector('.xo-text')?.lang,
    reads: [...s.querySelectorAll('.xo-read')].map((e) => e.textContent),
    words: [...s.querySelectorAll('.xo-word')].map((w) => ({ w: t(w, '.xo-orig'), dir: w.querySelector('.xo-orig').dir, lang: w.querySelector('.xo-orig').lang, gloss: t(w, '.xo-gloss'), code: t(w, '.xo-code'), tags: [...w.querySelectorAll('.xo-tag')].map((e) => e.textContent), f: Object.fromEntries([...w.querySelectorAll('dt')].map((d) => [d.textContent, d.nextElementSibling.textContent])) })),
  };
});
/** 화면 낱말 = 원자료 낱말 (글자 · 형태 코드 · Strong · 의미 · 사전형) */
function same(r, book, k) {
  const nt = NT(book), src = raw(`${nt ? 'tagnt' : 'oshb'}/${book}.json`).v[k].w, g = raw(`gloss/${nt ? 'grc' : 'he'}.json`).entries;
  assert(r.words.length === src.length, `낱말 수 ${r.words.length}/${src.length}`);
  src.forEach((s, i) => {
    const x = r.words[i], key = nt ? String(parseInt(s[1].slice(1), 10)) : s[1].split('/').pop().trim(), e = g[key];
    assert(x.w === clean(s[0]) && x.code === s[2], `${i} 원문 ${x.w} ${x.code}`);
    assert(x.gloss === ((nt ? e : e?.[1]) ?? ''), `${i} 의미 ${x.gloss}`);
    const head = nt ? s[3] : e?.[0];
    assert(head ? x.f['사전형'] === head : x.f['사전형'].includes('없음'), `${i} 사전형 ${x.f['사전형']}`);
    const st = nt ? s[1] : /^\d/.test(key) ? `H${key.replace(/[\s+]/g, '')}` : null;
    assert(st ? x.f.Strong === st : x.f.Strong.includes('없음'), `${i} Strong ${x.f.Strong}`);
    assert(x.dir === (nt ? 'ltr' : 'rtl') && !/\[/.test(x.f['문법']), `${i} 방향 · 문법 ${x.dir} ${x.f['문법']}`);
  });
}

(async () => {
  const b = await chromium.launch();
  for (const [dev, opt] of [['PC', { viewport: { width: 1440, height: 900 } }], ['휴대폰', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]].filter(([d]) => !process.env.ONLY || process.env.ONLY === d)) {
    console.log(`[${dev}]`);
    const c = await b.newContext(opt), p = await c.newPage();
    p.setDefaultTimeout(15000);
    const errs = [], ext = [], orig = [];
    p.on('crash', () => errs.push('탭 중단'));
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('request', (r) => { if (/\/original\//.test(r.url())) orig.push(r.url()); if (!r.url().startsWith(URL) && !/^(data|blob):/.test(r.url())) ext.push(r.url()); });
    await p.goto(URL); await p.waitForSelector('.verse'); await p.evaluate(() => navigator.serviceWorker?.ready);
    const before = await db(p);
    const fit = () => p.evaluate(() => { const x = document.querySelector('.xp-scroll'); const w = x.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && x.scrollWidth <= x.clientWidth && [...x.querySelectorAll('.xo *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= w.left - 1 && r.right <= w.right + 1); }); });
    const see = async (book, ch, v, shot) => { await openVerse(p, book, ch, v); await unfold(p); const r = await read(p); if (shot) { await p.locator('.xp-item[data-sec="lang"]').evaluate((e) => e.scrollIntoView({ block: 'start' })); await p.screenshot({ path: path.join(OUT, `${dev === 'PC' ? 'pc' : 'phone'}-${shot}.png`) }); } assert(await fit(), '패널 넘침'); return r; };

    await check('펼치기 전에는 원어 자료를 읽지 않음 · 본문 화면 그대로', async () => {
      await openVerse(p, 'GEN', 1, 1);
      assert(orig.length === 0 && !(await p.locator('.xo').count()), `${orig.length}`);
      assert(!/[֐-׿]/.test(await p.locator('.verse').first().innerText()), '본문에 원어');
    });
    await check('창 1:1 — 원자료 대조 · 오른쪽부터 · 발음 · 음역', async () => {
      const r = await see('GEN', 1, 1, 'gen-1-1'); same(r, 'GEN', '1:1');
      assert(r.dir === 'rtl' && r.lang === 'he' && r.reads[0] === '베레쉬트 바라 엘로힘 에트 하샤마임 베에트 하아레츠' && r.reads[1] === 'bərēʾšît bārāʾ ʾĕlōhîm ʾēt haššāmayim wəʾēt hāʾāreṣ', r.reads.join(' / '));
      const x = await p.evaluate(() => { const t = document.querySelector('.xo-text').firstChild; const at = (i) => { const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); return g.getBoundingClientRect().left; }; return [at(0), at(t.data.indexOf(' ') + 1)]; });
      assert(x[0] > x[1], `첫 낱말이 오른쪽이 아님 ${x}`);
      assert((await p.locator('.xp-panel').innerText()).includes('한글 발음은 근사 표기'), '근사 안내');
      return `${r.words.length}낱말`;
    });
    await check('요 1:1 — 원자료 대조 · 왼쪽부터 · 에라스무스식 · SBL', async () => {
      const r = await see('JHN', 1, 1, 'jhn-1-1'); same(r, 'JHN', '1:1');
      assert(r.dir === 'ltr' && r.lang === 'grc' && r.reads[0].startsWith('엔 아르케 엔 호 로고스') && r.reads[1].startsWith('En archę̄ ēn ho logos'), r.reads.join(' / '));
      return `${r.words.length}낱말`;
    });
    await check('창 2:4 — 하나님의 이름: 원문 보존 · YHWH · 전통 독법 표시', async () => {
      const r = await see('GEN', 2, 4); same(r, 'GEN', '2:4');
      const y = r.words.find((w) => w.f.Strong === 'H3068');
      assert(y && /יְהוָ/.test(y.w.replace(/[\u0591-\u05af]/g, '')) && y.f['음역'] === 'YHWH' && y.f['발음'].startsWith('아도나이') && y.tags.some((t) => t.includes('전통 독법')), JSON.stringify(y));
      return y.f['발음'];
    });
    await check('창 8:17 — 케티브는 읽지 않고 케레를 읽음', async () => {
      const r = await see('GEN', 8, 17, 'gen-8-17'); same(r, 'GEN', '8:17');
      const k = r.words.find((w) => w.tags.some((t) => t.startsWith('케티브'))), q = r.words.find((w) => w.tags.some((t) => t.startsWith('케레')));
      assert(k.f['발음'].includes('읽지 않음') && k.f['음역'].includes('읽지 않음') && q.f['음역'] === 'hayṣēʾ', JSON.stringify([k, q]));
    });
    await check('단 2:5 — 아람어로 표시', async () => { const r = await see('DAN', 2, 5); same(r, 'DAN', '2:5'); assert(r.ref.includes('아람어') && r.words[0].lang === 'arc', r.ref); });
    await check('잠 1:2 — 확인 대상 표시 (규칙만으로 확정되지 않은 낱말)', async () => {
      const r = await see('PRO', 1, 2); same(r, 'PRO', '1:2');
      const w = r.words.find((x) => x.tags.includes('확인 대상'));
      assert(w && (await p.locator('.xp-panel').innerText()).includes('확인 대상’'), '표시 없음');
      return `${w.w} ${w.f['발음']}`;
    });
    await check('골 1:15 · 롬 3:24 — 헬라어 형용사 · 분사 · 격', async () => { same(await see('COL', 1, 15), 'COL', '1:15'); const r = await see('ROM', 3, 24); same(r, 'ROM', '3:24'); assert(r.words[0].f['문법'].includes('분사'), r.words[0].f['문법']); return r.words[0].f['문법']; });
    await check('HOLD · 합친 절 · 본문 없는 절 — 원어를 싣지 않고 이유를 보임', async () => {
      const out = [];
      for (const [bk, ch, v, st, re] of [['2CO', 13, 11, 'hold', /원어 연결 보류: ./], ['1CH', 16, 13, 'hold', /합친 절/], ['ACT', 8, 37, 'absent', /THGNT/]]) { const r = await see(bk, ch, v, st + bk); assert(r.status === st && re.test(r.hold) && !r.words.length && !r.text, JSON.stringify(r)); out.push(r.hold); }
      assert(await p.locator('.xp-panel button:has-text("STEP Bible")').count(), '외부 링크'); return out.join(' | ').slice(0, 160);
    });
    await check('외부 원어 성경 · 판본 · 라이선스 유지', async () => {
      await see('JHN', 1, 14); await p.click('.xo-src summary'); const t = await p.locator('.xo-src').innerText();
      assert(t.includes('CC BY 4.0') && t.includes('STEPBible') && t.includes('THGNT'), t.slice(0, 200));
      const go = []; await p.exposeFunction('__go', (u) => go.push(u)).catch(() => {});
      await p.evaluate(() => { window.open = (u) => { window.__go(u); return null; }; });
      await p.click('.xp-panel button:has-text("STEP Bible")'); await p.click('.xp-panel button:has-text("Bible Hub")');
      assert(go[0]?.includes('stepbible.org/?q=reference=John.1.14') && go[1]?.includes('biblehub.com/interlinear/john/1-14'), go.join());
    });
    await check('발음 · 음역을 따로 끄기 · 새로고침 뒤에도 기억', async () => {
      await see('GEN', 1, 1); await p.locator('.xo-opts label', { hasText: '한글 발음' }).click();
      let r = await read(p); assert(r.reads.length === 1 && !('발음' in r.words[0].f) && r.words[0].f['음역'] === 'bərēʾšît', '발음 끄기');
      await p.reload(); await p.waitForSelector('.verse'); r = await see('GEN', 1, 1); assert(!('발음' in r.words[0].f) && '음역' in r.words[0].f, '기억');
      await p.locator('.xo-opts label', { hasText: '학술 음역' }).click(); r = await read(p); assert(!r.reads.length && !('음역' in r.words[0].f), '음역 끄기');
      for (const l of ['한글 발음', '학술 음역']) await p.locator('.xo-opts label', { hasText: l }).click();
      assert((await read(p)).reads.length === 2, '다시 켜기');
    });
    await check('오프라인: 본 책은 열리고, 안 본 책은 이유와 다시 읽기를 보임', async () => {
      await p.waitForFunction(async () => { const k = await caches.keys(); let m = 0; for (const x of k) m += (await (await caches.open(x)).keys()).length; return m > 555 && (await (await caches.open('biblenote-original')).keys()).some((r) => r.url.endsWith('GEN.json')); }, null, { timeout: 60000, polling: 500 });
      await c.setOffline(true);
      try {
        await p.reload(); await p.waitForSelector('.verse'); same(await see('GEN', 1, 1), 'GEN', '1:1'); same(await see('JHN', 1, 1), 'JHN', '1:1');
        await openVerse(p, 'JON', 1, 1); await unfold(p); assert((await p.locator('.xo-msg').innerText()).includes('인터넷 연결'), '안내');
      } finally { await c.setOffline(false); }
      await p.click('.xo-msg button'); await p.waitForSelector('.xo-verse'); same(await read(p), 'JON', '1:1');
    });
    await check('기록 불변 · 오류 0 · 외부 요청 0', async () => { assert((await db(p)) === before, '기록이 바뀜'); assert(!errs.length && !ext.length, [...errs, ...ext].slice(0, 3).join()); });
    await c.close();
  }
  await b.close();
  console.log(`\n${n - bad}/${n} 통과`);
  process.exit(bad ? 1 : 0);
})();
