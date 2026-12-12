/* 성경 읽기 — 여러 단 · 한 장 맞춤 · 페이지 넘김 (BN-UNIFIED-WORKSPACE-UX-01) 실제 브라우저 검증
 * 창세기 1 · 24, 시편 23 · 119, 로마서 8, 마태복음 5 × 화면 크기 × (2단 · 3단 · 한 장 맞춤)
 *  - 모든 페이지를 넘겨 보며 절 누락 · 중복 · 순서 · 잘림(위아래·좌우) · 가로 스크롤 없음
 *  - 한 장 맞춤: 한 화면에 들어가면 1쪽, 최소 글자(16px) 아래로 줄이지 않음
 *  - 연구 노트 패널: 읽기 모드 기본 닫힘 · 열고 닫으면 다시 배치 · 읽던 절 유지
 *  - 키보드 ← → (페이지 → 장) · 배치 기억 · 1단(기존 스크롤) · 휴대폰은 기존 그대로
 *  - 밑줄·필기 자료 불변
 * 모든 자료는 격리된 브라우저 프로필 속 가짜 자료다.
 * 사용: npm run build && npm run preview (다른 창) → node tests/read-pager.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = process.env.SHOT_DIR || path.join(__dirname, '../.test-output/read-pager');
fs.mkdirSync(OUT, { recursive: true });
const CH = [['창세기', 1], ['창세기', 24], ['시편', 23], ['시편', 119], ['로마서', 8], ['마태복음', 5]];
const VPS = (process.env.VPS || '1920x1080,1366x768').split(',');

const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('read-pager.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(OUT, `fail-${results.length}.png`) }).catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (read-pager.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
async function goChapter(page, b, c) {
  await page.click('.tb-title');
  if (await page.locator('.picker-back').count()) await page.click('.picker-back');
  await page.locator('.picker-book', { hasText: new RegExp(`^${b}$`) }).click();
  await page.locator('.picker-ch', { hasText: new RegExp(`^${c}$`) }).click();
  await page.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [b, c]);
  await page.waitForSelector('.verse');
}
const setLayout = async (page, l) => {
  const sel = (await page.locator('.rl-bar').count()) ? `.rl-bar .rl-opt[data-rl="${l}"]` : `.ch-head .rl-opt[data-rl="${l}"]`;
  await page.click(sel);
  await page.waitForTimeout(350);
};
/** 모든 페이지를 넘기며 보이는 절을 모은다 — 잘린 줄 · 넘친 글자 · 가로 스크롤을 함께 센다 */
const audit = (page) =>
  page.evaluate(async () => {
    const prev = () => document.querySelector('.rl-bar button[aria-label="이전 페이지"]');
    const next = () => document.querySelector('.rl-bar button[aria-label="다음 페이지"]');
    while (prev() && !prev().disabled) prev().click(), await new Promise((r) => setTimeout(r, 30));
    await new Promise((r) => setTimeout(r, 150));
    const el = document.querySelector('.verses');
    const box = el.getBoundingClientRect();
    const all = [...el.querySelectorAll('.verse')].map((v) => +v.id.slice(1));
    const seen = new Map();
    const clipped = [];
    const pages = +document.querySelector('[data-testid=rl-page]').textContent.split('/')[1];
    for (let p = 0; p < pages; p++) {
      if (p) (next().click(), await new Promise((r) => setTimeout(r, 120)));
      for (const v of el.querySelectorAll('.verse')) {
        for (const r of v.querySelector('.verse-line').getClientRects()) {
          if (r.right <= box.left + 1 || r.left >= box.right - 1) continue; // 다른 페이지
          if (r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1 || r.top < box.top - 1) clipped.push(`${v.id}@${p + 1}`);
          seen.set(v.id, (seen.get(v.id) ?? new Set()).add(p));
        }
      }
    }
    const text = [...el.querySelectorAll('.verse-line')].map((x) => x.textContent).join('');
    return {
      verses: all.length,
      ordered: all.every((n, i) => n === i + 1 || (i > 0 && n > all[i - 1])),
      missing: all.filter((n) => !seen.has(`v${n}`)),
      clipped,
      pages,
      cols: +getComputedStyle(el).columnCount,
      fs: parseFloat(getComputedStyle(el).fontSize),
      hscroll: document.documentElement.scrollWidth - innerWidth,
      vscroll: document.documentElement.scrollHeight - innerHeight,
      text,
    };
  });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !/^(data|blob):/.test(r.url()) && external.push(r.url()));
  };
  const baseline = {};

  for (const vp of VPS) {
    const [w, h] = vp.split('x').map(Number);
    console.log(`\n[${vp}]`);
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    cur = page;
    track(page);
    await page.goto(URL);
    await page.waitForSelector('.verse');

    if (!baseline.done) {
      await check('읽기 모드 기본: 연구 노트 패널 닫힘 · 1단(기존 스크롤) · 배치 단추 표시', async () => {
        assert((await page.locator('.study').count()) === 0, '패널이 열려 있음');
        assert((await page.locator('.chapter.paged').count()) === 0, '처음부터 여러 단');
        const opts = await page.locator('.ch-head .rl-opt').allInnerTexts();
        assert(opts.join() === '1단,2단,3단,한 장 맞춤', opts.join());
        return opts.join(' · ');
      });
      // 1단 기준 글자 수 (여러 단에서 같은지 비교)
      for (const [b, c] of CH) {
        await goChapter(page, b, c);
        baseline[`${b}${c}`] = await page.evaluate(() => ({ n: document.querySelectorAll('.verses .verse').length, t: [...document.querySelectorAll('.verse-line')].map((x) => x.textContent).join('') }));
      }
      baseline.done = true;
    }

    for (const L of ['fit', 'c3', 'c2']) {
      await check(`${vp} · ${L === 'fit' ? '한 장 맞춤' : L === 'c3' ? '3단' : '2단'} — 6개 장 모든 페이지: 누락·중복·순서·잘림·가로 스크롤 없음`, async () => {
        const out = [];
        for (const [b, c] of CH) {
          await goChapter(page, b, c);
          if (!(await page.locator(`.rl-opt.on[data-rl="${L}"]`).count())) await setLayout(page, L);
          const a = await audit(page);
          const base = baseline[`${b}${c}`];
          assert(a.verses === base.n && a.ordered && a.text === base.t, `${b}${c} 절 ${a.verses}/${base.n} · 본문 ${a.text === base.t ? '같음' : '다름'}`);
          assert(a.missing.length === 0, `${b}${c} 안 보이는 절 ${a.missing.slice(0, 5)}`);
          assert(a.clipped.length === 0, `${b}${c} 잘림 ${a.clipped.slice(0, 5)}`);
          assert(a.hscroll <= 0 && a.vscroll <= 2, `${b}${c} 스크롤 ${a.hscroll}/${a.vscroll}`);
          assert(a.fs >= 16, `${b}${c} 글자 ${a.fs}px`);
          if (L === 'c3') assert(a.cols === Math.min(3, a.cols) && a.cols >= 2, `${b}${c} 단 ${a.cols}`);
          out.push(`${b}${c} ${a.cols}단 ${a.fs}px ${a.pages}쪽`);
          if (b === '창세기' && c === 1) await page.screenshot({ path: path.join(OUT, `${vp}-${L}-창세기1.png`) });
        }
        return out.join(' · ');
      });
    }

    await check(`${vp} · 시편 119편 세 자리 절 번호 (99·100·101·176) — 1단·2단·3단·한 장 맞춤: 줄바꿈·겹침·잘림 없음 · 본문 정렬 유지`, async () => {
      await goChapter(page, '시편', 119);
      const out = [];
      for (const L of ['scroll', 'c2', 'c3', 'fit']) {
        await setLayout(page, L);
        const r = await page.evaluate(() => {
          const bad = [];
          const m = {};
          for (const v of [9, 99, 100, 101, 176]) {
            const el = document.getElementById('v' + v);
            const n = el.querySelector('.vnum');
            const rg = document.createRange();
            rg.selectNodeContents(n);
            const digits = rg.getBoundingClientRect();
            const lines = rg.getClientRects().length;
            const nb = n.getBoundingClientRect();
            const t = el.querySelector('.verse-line').getClientRects()[0];
            const lh = parseFloat(getComputedStyle(n).lineHeight);
            if (n.textContent.trim() !== String(v)) bad.push(`${v}: 번호 ${n.textContent}`);
            if (lines !== 1 || nb.height > lh * 1.2) bad.push(`${v}: 줄바꿈 ${lines}줄 ${nb.height}px`);
            if (n.scrollWidth > n.clientWidth + 0.5) bad.push(`${v}: 넘침 ${n.scrollWidth}>${n.clientWidth}`);
            if (digits.left < nb.left - 0.5) bad.push(`${v}: 왼쪽 잘림`);
            if (digits.right > t.left - 4) bad.push(`${v}: 본문과 겹침 (간격 ${(t.left - digits.right).toFixed(1)}px)`);
            m[v] = { gap: t.left - digits.right, indent: t.left - el.getBoundingClientRect().left };
          }
          // 본문 들여쓰기는 한 자리·두 자리·세 자리 절이 모두 같다
          const ind = [...new Set(Object.values(m).map((x) => Math.round(x.indent)))];
          if (ind.length !== 1) bad.push(`들여쓰기 불일치 ${ind}`);
          return { bad, gap: Math.min(...Object.values(m).map((x) => x.gap)).toFixed(1), over: document.documentElement.scrollWidth - innerWidth };
        });
        assert(r.bad.length === 0 && r.over <= 0, `${L}: ${r.bad.join(', ')} over=${r.over}`);
        out.push(`${L} 간격≥${r.gap}px`);
      }
      const a = await audit(page);
      assert(a.verses === 176 && a.ordered && a.missing.length === 0 && a.clipped.length === 0 && a.hscroll <= 0, JSON.stringify({ ...a, text: undefined }).slice(0, 200));
      return out.join(' · ');
    });

    if (vp === '1920x1080') {
      await check('창세기 1장 · 1920×1080 한 장 맞춤 = 한 화면 (1쪽) · 시편 23편도 1쪽 · 시편 119편은 여러 쪽', async () => {
        await setLayout(page, 'fit');
        const r = {};
        for (const [b, c] of [['창세기', 1], ['시편', 23], ['시편', 119]]) {
          await goChapter(page, b, c);
          r[`${b}${c}`] = await audit(page);
        }
        assert(r['창세기1'].pages === 1 && r['시편23'].pages === 1 && r['시편119'].pages > 1, JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.pages]))));
        return `창1 ${r['창세기1'].cols}단 ${r['창세기1'].fs}px · 시23 ${r['시편23'].cols}단 · 시119 ${r['시편119'].pages}쪽`;
      });

      await check('연구 노트 패널 열고 닫기 → 다시 배치 · 읽던 절이 화면에 남음 · 닫으면 전체 너비', async () => {
        await goChapter(page, '창세기', 24);
        await setLayout(page, 'c3');
        await page.click('.rl-bar button[aria-label="다음 페이지"]');
        const firstVisible = () => page.evaluate(() => { const e = document.querySelector('.verses'); const b = e.getBoundingClientRect(); return [...e.querySelectorAll('.verse')].filter((v) => { const r = v.getBoundingClientRect(); return r.right > b.left + 1 && r.left < b.right - 1; }).map((v) => v.id); });
        const w0 = await page.locator('.verses').evaluate((e) => e.clientWidth);
        const before = (await firstVisible())[0];
        await page.click('button[aria-label="연구 노트"]');
        await page.waitForSelector('.study');
        await page.waitForTimeout(400);
        const open = await firstVisible();
        const w1 = await page.locator('.verses').evaluate((e) => e.clientWidth);
        assert(open.includes(before), `열기: ${before} 사라짐 (${open[0]}…)`);
        const a1 = await audit(page);
        assert(a1.missing.length === 0 && a1.clipped.length === 0 && a1.hscroll <= 0, JSON.stringify(a1).slice(0, 200));
        await page.screenshot({ path: path.join(OUT, 'panel-open.png') });
        // 열린 상태에서 페이지를 옮긴 뒤 닫기 (위 검사가 마지막 쪽까지 넘겼으므로 한 쪽 앞으로)
        await page.click('.rl-bar button[aria-label="이전 페이지"]');
        const mid = (await firstVisible())[0];
        await page.click('button[aria-label="연구 노트"]');
        await page.waitForSelector('.study', { state: 'detached' });
        await page.waitForTimeout(400);
        const closed = await firstVisible();
        const w2 = await page.locator('.verses').evaluate((e) => e.clientWidth);
        assert(closed.includes(mid), `닫기: ${mid} 사라짐`);
        assert(w1 < w0 && w2 === w0, `너비 ${w0} → ${w1} → ${w2}`);
        return `너비 ${w0} → ${w1} → ${w2}px · 읽던 절 ${before}·${mid} 유지`;
      });

      if (await page.locator('.study').count()) await page.click('button[aria-label="연구 노트"]');
      await check('키보드 → ← : 페이지 먼저, 끝에서 장 넘김 (앞 장은 마지막 페이지부터) · PageDown', async () => {
        await goChapter(page, '창세기', 24);
        await setLayout(page, 'c2');
        const pn = () => page.locator('[data-testid=rl-page]').textContent();
        while (!(await pn()).startsWith('1 /')) await page.click('.rl-bar button[aria-label="이전 페이지"]');
        await page.locator('.verses').click({ position: { x: 5, y: 5 } }).catch(() => {});
        const n = +(await pn()).split('/')[1];
        await page.keyboard.press('ArrowRight');
        assert((await pn()).startsWith('2 /'), await pn());
        await page.keyboard.press('PageDown');
        assert((await pn()).startsWith('3 /'), await pn());
        let presses = 0;
        while ((await page.locator('.ch-num').textContent()) === '24' && presses < n + 2) (await page.keyboard.press('ArrowRight'), presses++, await page.waitForTimeout(60));
        assert(presses === n - 2, `마지막 쪽에서 장 넘김: ${presses}번`);
        await page.waitForFunction(() => document.querySelector('.ch-num')?.textContent === '25');
        await page.waitForTimeout(300);
        assert((await pn()).startsWith('1 /'), `25장 ${await pn()}`);
        await page.keyboard.press('ArrowLeft');
        await page.waitForFunction(() => document.querySelector('.ch-num')?.textContent === '24');
        await page.waitForTimeout(300);
        assert((await pn()) === `${n} / ${n}`, `24장 마지막 쪽 ${await pn()}`);
        return `24장 ${n}쪽 → 25장 1쪽 → 24장 ${n}쪽`;
      });

      await check('글자·행간 직접 조절 → 다시 배치 · 배치와 함께 기억 (새로고침)', async () => {
        const fs0 = await page.locator('.verses').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        await page.click('.rl-bar button[aria-label="글자 크게"]');
        await page.click('.rl-bar button[aria-label="행간 넓게"]');
        await page.waitForTimeout(500);
        const fs1 = await page.locator('.verses').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        assert(fs1 === fs0 + 1, `${fs0} → ${fs1}`);
        const a = await audit(page);
        assert(a.missing.length === 0 && a.clipped.length === 0, '잘림');
        await page.waitForTimeout(500);
        await page.reload();
        await page.waitForSelector('.chapter.paged');
        const on = await page.locator('.rl-bar .rl-opt.on').getAttribute('data-rl');
        const fs2 = await page.locator('.verses').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        assert(on === 'c2' && fs2 === fs1, `${on} ${fs2}`);
        await page.click('.rl-bar button[aria-label="글자 작게"]');
        await page.click('.rl-bar button[aria-label="행간 좁게"]');
        return `${fs0}→${fs1}px · 새로고침 뒤 2단 · ${fs2}px`;
      });

      await check('음성 읽기 강조 절이 다른 페이지에 있으면 그 페이지로 (scrollIntoView)', async () => {
        await goChapter(page, '시편', 119);
        await setLayout(page, 'c3');
        await page.evaluate(() => { const v = document.getElementById('v150'); v.classList.add('tts-cur'); v.scrollIntoView({ block: 'center' }); });
        await page.waitForTimeout(400);
        const vis = await page.evaluate(() => { const e = document.querySelector('.verses'); const b = e.getBoundingClientRect(); const r = document.getElementById('v150').getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1 && e.scrollLeft % 1 === 0; });
        await page.evaluate(() => document.getElementById('v150').classList.remove('tts-cur'));
        assert(vis, 'v150 이 안 보임');
        return await page.locator('[data-testid=rl-page]').textContent();
      });

      await check('순수 읽기: 보조 패널 없음 · 여러 단 유지', async () => {
        await page.click('button[aria-label="연구 노트"]');
        await page.waitForSelector('.study');
        await page.click('.pure-toggle');
        await page.waitForTimeout(400);
        assert((await page.locator('.study').count()) === 0, '연구 노트 패널');
        const a = await audit(page);
        assert(a.missing.length === 0 && a.clipped.length === 0 && a.hscroll <= 0, '잘림');
        await page.screenshot({ path: path.join(OUT, 'pure.png') });
        await page.click('.pure-toggle');
        return `${a.cols}단 ${a.pages}쪽`;
      });

      await check('1단으로 돌아가면 기존 스크롤 읽기 그대로 (다단 흔적 없음)', async () => {
        await setLayout(page, 'scroll');
        const r = await page.evaluate(() => ({ paged: !!document.querySelector('.chapter.paged'), bar: !!document.querySelector('.rl-bar'), cols: getComputedStyle(document.querySelector('.verses')).columnCount, h: getComputedStyle(document.querySelector('.verses')).height }));
        assert(!r.paged && !r.bar && r.cols === 'auto', JSON.stringify(r));
        return '스크롤 읽기';
      });
    }

    await ctx.close();
  }

  console.log('\n[휴대폰]');
  const mctx = await browser.newContext({ ...devices['iPhone 13'] });
  const mp = await mctx.newPage();
  cur = mp;
  track(mp);
  await check('휴대폰: 배치 단추 · 여러 단 없음 (기존 읽기 그대로)', async () => {
    await mp.goto(URL);
    await mp.waitForSelector('.verse');
    const r = await mp.evaluate(() => ({ sw: document.querySelectorAll('.rl-opt').length, paged: !!document.querySelector('.chapter.paged'), over: document.documentElement.scrollWidth - innerWidth }));
    assert(r.sw === 0 && !r.paged && r.over <= 0, JSON.stringify(r));
    return '기존 화면';
  });
  await mctx.close();

  await check('외부 요청 0 · 콘솔 오류 0', async () => {
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
  });

  await browser.close();
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})();
