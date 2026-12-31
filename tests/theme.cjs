/* 읽기 테마 — 실제 브라우저(Chromium) E2E
 * 준비: BASE_PATH=/biblenote/ npx vite build --outDir <dist> → BASE_PATH=/biblenote/ npx vite preview --outDir <dist> --port 4191
 * 실행: APP_URL=http://localhost:4191/biblenote/ [BASE_URL=<테마 이전 빌드 주소 — 기본 화면 픽셀 비교>] node tests/theme.cjs
 * 합성 자료만 쓴다. 스크린샷: docs/screenshots/theme/
 * 모의 태블릿(iPad 화면 크기)은 화면 배치 확인일 뿐 실제 태블릿 검증이 아니다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { ratio, hex } = require('./lib/contrast.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const BASE = process.env.BASE_URL || '';
const OUT = path.join(__dirname, '../docs/screenshots/theme');
fs.mkdirSync(OUT, { recursive: true });
const THEMES = ['white', 'paper', 'sepia', 'sage', 'dark'];
const NAMES = { white: '기본', paper: '종이', sepia: '세피아', sage: '세이지', dark: '다크' };
const BG = { white: '#ffffff', paper: '#fbf7ee', sepia: '#ede0ca', sage: '#e4ebe2', dark: '#181818' };

let pass = 0, fail = 0;
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    pass++;
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    fail++;
    console.log(`  ✗ ${name} — ${process.env.FULLERR ? e.message.split("\n").slice(0, 4).join(" | ") : e.message.split("\n")[0]}`);
  }
  results.push(name);
}
const assert = (c, m) => { if (!c) throw new Error(m); };

// ── 합성 자료 ──
const NOW = '2026-12-04T00:00:00.000Z';
const at = { translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW };
const HEB = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const RICH = [
  '<h2 dir="auto">[합성] 창조의 말씀</h2>',
  `<p dir="auto"><strong>굵게</strong> 본문 · 히브리어 <span data-font="hebrew">${HEB}</span> · 헬라어 <span data-font="greek">${GRK}</span></p>`,
  '<p dir="auto"><span style="color: #B83232">빨강 글자</span> · <span style="color: #305EA8">파랑 글자</span> · <span style="color: #2F6B45">초록 글자</span> · <mark data-color="#FBE38E" style="background-color: #FBE38E; color: inherit">노랑 형광</mark> · <u data-color="#305EA8" style="text-decoration-color: #305EA8">파랑 밑줄</u></p>',
  '<table><tbody><tr><th><p dir="auto">원어</p></th><th><p dir="auto">뜻</p></th></tr><tr><td><p dir="auto">בָּרָא</p></td><td><p dir="auto">창조하다</p></td></tr><tr><td><p dir="auto">λόγος</p></td><td><p dir="auto">말씀</p></td></tr></tbody></table>',
  '<blockquote><p dir="auto">[합성] 인용 문단</p></blockquote><ul><li><p dir="auto">목록 하나</p></li><li><p dir="auto">목록 둘</p></li></ul>',
].join('');
// 글자색 + 형광 겹침(편집기 저장 형식: 글자색 span 안에 mark) · 칸 배경색 — 원래 대비가 가장 낮은 조합
const OVERLAP = [['#7A7268', '#F6CFD8', '회색+분홍'], ['#7A7268', '#E0D4F2', '회색+연보라'], ['#A8520E', '#F6CFD8', '주황+분홍'], ['#B83232', '#E0D4F2', '빨강+연보라'], ['#2F6B45', '#E0D4F2', '초록+연보라']];
const RICH2 = [
  '<p dir="auto">' + OVERLAP.map(([c, h, n], i) => `<span style="color: ${c}"><mark data-color="${h}" style="background-color: ${h}; color: inherit" data-ov="${i}">${n} 겹침</mark></span>`).join(' · ') + '</p>',
  '<p dir="auto"><span style="color: #B83232" data-sw="red">견본 비교 빨강</span></p>',
  '<table><tbody><tr><td data-bg="#C9EBC1" style="background-color: #C9EBC1"><p dir="auto">연두 칸 글자 <span style="color: #B83232">빨강</span></p></td></tr></tbody></table>',
].join('');
const SEED = {
  underlines: [
    { ...at, id: 'th-u1', verse: 1, start: 0, end: 3, quote: '태초에', color: '#B83232' },
    { ...at, id: 'th-h1', verse: 2, start: 0, end: 2, quote: '땅이', color: '#FBE7A1', kind: 'highlight' },
    { ...at, id: 'th-h2', verse: 4, start: 0, end: 3, quote: '빛이', color: '#CDE5F4', kind: 'highlight' },
    { ...at, id: 'th-u2', verse: 5, start: 0, end: 3, quote: '하나님', color: '#305EA8' },
  ],
  notes: [
    { ...at, id: 'th-n1', verse: 3, underlineId: null, text: '[합성] 빨강 필기', color: '#B83232', order: 0 },
    { ...at, id: 'th-n2', verse: 3, underlineId: null, text: '[합성] 파랑 필기', color: '#305EA8', order: 1 },
    { ...at, id: 'th-n3', verse: 3, underlineId: null, text: '[합성] 초록 필기', color: '#34734D', order: 2 },
    { ...at, id: 'th-n4', verse: 3, underlineId: null, text: '[합성] 검정 필기', color: '#333333', order: 3 },
  ],
  studyNotes: [
    { ...at, id: 'th-s2', title: '[합성] 겹친 서식', body: '[합성] 겹친 서식', rich: RICH2, order: 1, refs: [{ book: 'GEN', chapter: 1, verse: 3 }], tags: ['합성'], color: '#8DB0DC' },
    { ...at, id: 'th-s1', title: '[합성] 창조 연구', body: '[합성] 창조의 말씀', rich: RICH, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }, { book: 'GEN', chapter: 1, verse: 2 }], tags: ['합성'], color: '#8DB0DC' },
  ],
};
async function seed(p) {
  await p.evaluate((d) => new Promise((res, rej) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => {
      const tx = r.result.transaction(['underlines', 'notes', 'studyNotes'], 'readwrite');
      for (const [s, rows] of Object.entries(d)) for (const row of rows) tx.objectStore(s).put(row);
      tx.oncomplete = () => { r.result.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
    r.onerror = () => rej(r.error);
  }), SEED);
}
/** 사용자 자료 전체 (설정 제외) — 테마를 바꿔도 같아야 한다 */
const dump = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('bible-study-notes');
  r.onsuccess = async () => {
    const db = r.result;
    const out = {};
    const get = (s) => new Promise((ok) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => ok(q.result); });
    for (const s of ['underlines', 'notes', 'studyNotes']) out[s] = await get(s);
    out.meta = (await get('meta')).filter((m) => m.key !== 'settings');
    const st = (await get('meta')).find((m) => m.key === 'settings');
    db.close();
    res({ data: JSON.stringify(out), theme: st?.value?.theme ?? null, hasSettings: !!st });
  };
}));

const openSettings = async (p) => {
  await p.click('button[aria-label="설정"]');
  await p.waitForSelector('.sheet[aria-label="설정"] .theme-pick');
  // 시트가 미끄러져 들어오는 동안 찍으면 반투명 — 애니메이션이 끝난 뒤에 재고 찍는다
  await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
};
const closeSettings = async (p) => {
  await p.keyboard.press('Escape');
  await p.waitForSelector('.sheet[aria-label="설정"]', { state: 'detached' });
};
const pick = async (p, t) => {
  await p.click(`.theme-opt[data-theme-id="${t}"]`);
  await p.waitForFunction((t) => document.documentElement.dataset.theme === t, t, { timeout: 3000 });
};
const settle = (p) => p.evaluate(async () => { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });

/** 화면에서 실제로 쓰인 글자색과 그 뒤의 바탕(투명이면 부모로) — 대비 측정 */
const measure = (p, sels) => p.evaluate((sels) => {
  // rgb()/rgba() 는 0–255, color-mix 결과인 color(srgb r g b / a) 는 0–1
  const rgb = (s) => { const m = s.match(/[\d.]+/g); if (!m) return null; const v = m.map(Number); return s.startsWith('color(') ? [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1] : v; };
  const blend = (fg, bg) => { const a = fg[3] ?? 1; return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a)); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor);
      if (c && (c[3] ?? 1) > 0) { layers.push(c); if ((c[3] ?? 1) >= 1) break; }
    }
    let base = [255, 255, 255];
    for (const l of layers.reverse()) base = blend(l, base);
    return base;
  };
  const out = [];
  for (const [label, sel] of sels) {
    const el = document.querySelector(sel);
    if (!el) { out.push({ label, missing: true }); continue; }
    const fg = rgb(getComputedStyle(el).color);
    const bg = bgOf(el);
    out.push({ label, fg: blend(fg, bg), bg });
  }
  return out;
}, sels);
const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** 두 PNG 가 픽셀까지 같은지 (브라우저 canvas 로 비교) */
async function samePixels(browser, a, b) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const r = await p.evaluate(async ([a, b]) => {
    const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = 'data:image/png;base64,' + s; });
    const [x, y] = await Promise.all([load(a), load(b)]);
    if (x.width !== y.width || x.height !== y.height) return { diff: -1, size: [x.width, x.height, y.width, y.height] };
    const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const [d1, d2] = [px(x), px(y)];
    let diff = 0;
    const box = [1e9, 1e9, -1, -1];
    for (let i = 0; i < d1.length; i += 4)
      if (d1[i] !== d2[i] || d1[i + 1] !== d2[i + 1] || d1[i + 2] !== d2[i + 2]) {
        diff++;
        const q = i / 4, X = q % x.width, Y = (q / x.width) | 0;
        box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y);
      }
    return { diff, total: d1.length / 4, box: diff ? box : null };
  }, [a.toString('base64'), b.toString('base64')]);
  await ctx.close();
  return r;
}

/** 요소 스크린샷에서 바탕(가장 많은 색)과 글자(바탕과 대비가 가장 큰 색, 3픽셀 이상) — 필터까지 반영된 실제 화면 대비 */
async function inkOn(browser, png) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const px = await p.evaluate(async (b64) => {
    const i = await new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const n = {};
    for (let k = 0; k < d.length; k += 4) { const key = d[k] + ',' + d[k + 1] + ',' + d[k + 2]; n[key] = (n[key] || 0) + 1; }
    return n;
  }, png.toString('base64'));
  await ctx.close();
  const cols = Object.entries(px).map(([k, n]) => [k.split(',').map(Number), n]);
  const bg = cols.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  let ink = bg, best = 1;
  for (const [c, n] of cols) if (n >= 3) { const r = ratio(c, bg); if (r > best) { best = r; ink = c; } }
  const h = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  return { bg: h(bg), ink: h(ink), ratio: best };
}

const SIZES = [
  ['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
  ['phone', { ...devices['iPhone 13'], deviceScaleFactor: 2 }],
  ['tablet', { ...devices['iPad (gen 7)'], deviceScaleFactor: 1 }],
];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (name, opt, url = URL) => {
    const ctx = await browser.newContext(opt);
    ctx.setDefaultTimeout(20000);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    p.ctx = ctx;
    await p.goto(url);
    await p.waitForSelector('.verse');
    await seed(p);
    await p.reload();
    await p.waitForSelector('.note');
    return p;
  };
  const pages = {};
  for (const [name, opt] of SIZES) pages[name] = await mk(name, opt);
  const { desktop: pc, phone, tablet } = pages;

  await check('테마를 고르지 않은 기존·새 사용자: 종이(원래 화면) · 설정에 저장값 없음 · 휴대폰 상단 색 원래 값', async () => {
    for (const [n, p] of Object.entries(pages)) {
      const s = await p.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, meta: document.querySelector('meta[name="theme-color"]').content }));
      assert(s.t === 'paper' && s.bg === 'rgb(251, 247, 238)' && s.meta === '#FBF8F1', `${n} ${JSON.stringify(s)}`);
      assert((await dump(p)).theme === null, `${n} 저장값 생김`);
    }
    return '세 화면 모두 종이 · 저장된 테마 없음';
  });

  if (BASE) {
    await check('기본 화면 유지 — 테마 이전 빌드와 픽셀 비교 (성경 읽기 · 연구 모드, 같은 합성 자료 · 이번에 바꾼 보조 글자색 · 겹침 보정만 원래대로 두고)', async () => {
      const out = [];
      for (const [name, opt] of SIZES.slice(0, 2)) {
        const a = pages[name];
        const b = await mk(`base-${name}`, opt, BASE);
        for (const mode of ['read', 'study']) {
          for (const p of [a, b]) {
            if (mode === 'study') { if (name === 'desktop') await p.click('.mode-btn[data-mode="study"]'); else continue; }
            await p.evaluate(() => window.scrollTo(0, 0));
            await settle(p);
            await p.waitForTimeout(400);
          }
          if (mode === 'study' && name !== 'desktop') continue;
          // 이번 보완에서 종이의 보조 글자색(--muted)만 바꿨다 → 그 값 하나만 원래대로 돌려 놓으면 테마 이전 빌드와 픽셀까지 같아야 한다
          await a.evaluate(() => {
            document.documentElement.style.setProperty('--muted', '#9e9486');
            // 글자색+형광 겹침의 표시 보정(아래 별도 시험)도 잠시 끈다 → 원래처럼 글자색을 그대로 물려받게
            const st = document.createElement('style');
            st.id = 'no-ov';
            st.textContent = "html .rt span[style*='color'] mark[style]:not(.x-none) { color: inherit !important; }";
            document.head.append(st);
          });
          await settle(a);
          const r = await samePixels(browser, await a.screenshot(), await b.screenshot());
          await a.evaluate(() => { document.documentElement.style.removeProperty('--muted'); document.getElementById('no-ov')?.remove(); });
          // 같은 빌드끼리도 오른쪽 아래 떠 있는 단추가 늦게 그려져 몇 픽셀(측정 0–3) 다를 수 있다 → 16 픽셀(0.001%) 까지만 허용
          assert(r.diff >= 0 && r.diff <= 16, `${name} ${mode}: 다른 픽셀 ${r.diff}${r.size ? ' 크기 ' + r.size : ''}`);
          out.push(`${name}-${mode} ${r.diff}/${r.total}${r.box ? ` (x${r.box[0]}–${r.box[2]}, y${r.box[1]}–${r.box[3]})` : ''}`);
        }
        if (name === 'desktop') { await a.click('.mode-btn[data-mode="read"]'); }
        await b.ctx.close();
      }
      return out.join(' · ');
    });
  }

  await check('설정 → 표시 → 읽기 테마: 견본·이름 5개 한 줄 · 고르면 바로 적용(새로고침 없음) · 키보드 화살표로도 이동', async () => {
    const info = [];
    for (const [n, p] of Object.entries(pages)) {
      await openSettings(p);
      const g = await p.evaluate(() => {
        const sec = document.querySelector('.sheet-sec[aria-label="표시"]');
        const opts = [...document.querySelectorAll('.theme-opt')];
        const tops = new Set(opts.map((o) => Math.round(o.getBoundingClientRect().top)));
        const pick = document.querySelector('.theme-pick').getBoundingClientRect();
        return { inDisplay: !!sec?.contains(document.querySelector('.theme-pick')), names: opts.map((o) => o.querySelector('.theme-name').textContent.trim()), rows: tops.size, height: Math.round(pick.height), overflow: document.querySelector('.sheet').scrollWidth - document.querySelector('.sheet').clientWidth, checked: opts.find((o) => o.getAttribute('aria-checked') === 'true')?.dataset.themeId };
      });
      if (!(g.inDisplay && g.names.join() === '기본,종이,세피아,세이지,다크' && g.rows === 1 && g.overflow <= 0 && g.checked === 'paper')) {
        await closeSettings(p);
        throw new Error(`${n} ${JSON.stringify(g)}`);
      }
      info.push(`${n} 높이 ${g.height}px`);
      if (n === 'phone') await p.screenshot({ path: path.join(OUT, 'phone-settings-picker.png') });
    }
    // 바로 적용: 누른 순간 지면색이 바뀐다 (저장 대기 250ms 와 무관)
    await pick(pc, 'sepia');
    assert(await pc.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(237, 224, 202)', 'sepia 바탕');
    await pc.focus('.theme-opt[data-theme-id="sepia"]');
    await pc.keyboard.press('ArrowRight');
    await pc.waitForFunction(() => document.documentElement.dataset.theme === 'sage');
    await pc.keyboard.press('ArrowLeft');
    await pc.waitForFunction(() => document.documentElement.dataset.theme === 'sepia');
    await pick(pc, 'paper');
    for (const p of Object.values(pages)) await closeSettings(p);
    return info.join(' · ');
  });

  const contrast = {};
  for (const t of THEMES) {
    await check(`테마 ‘${NAMES[t]}’ — 세 화면 적용 · 바탕색 · 글자·필기·형광펜·연구 노트 대비 AA · 스크린샷`, async () => {
      const notes = [];
      for (const [n, p] of Object.entries(pages)) {
        await openSettings(p);
        await pick(p, t);
        const meta = await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content);
        await closeSettings(p);
        await p.evaluate(() => window.scrollTo(0, 0));
        await settle(p);
        const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert(toHex(bg.match(/\d+/g).map(Number)) === BG[t], `${n} 바탕 ${bg}`);
        assert(/^#/.test(meta), 'theme-color');
        await p.screenshot({ path: path.join(OUT, `${n}-${t}-read.png`) });
        // 대비: 본문 · 절 번호 · 필기 네 색 · 형광펜 위 본문 · 머리 막대
        const m = await measure(p, [
          ['본문', '.verse-line'], ['장 이름', '.ch-book'], ['절 번호', '.vnum'],
          ['빨강 필기', '[data-note="th-n1"]'], ['파랑 필기', '[data-note="th-n2"]'], ['초록 필기', '[data-note="th-n3"]'], ['검정 필기', '[data-note="th-n4"]'],
          ['형광 위 본문', '.hl'], ['장 제목', '.tb-title'],
        ]);
        for (const x of m) {
          assert(!x.missing, `${n} ${x.label} 없음`);
          let bgc = x.bg;
          if (x.label === '형광 위 본문') {
            // 형광펜은 글자 높이만 칠하는 배경 그림 — 실제 칠해진 색을 따로 읽는다
            bgc = await p.evaluate(() => { const el = document.querySelector('.hl'); const s = getComputedStyle(el).backgroundImage; const m = s.match(/(rgba?|color)\([^)]*\)/g); return m[1] || m[0]; }).then((s) => { let v = s.match(/[\d.]+/g).map(Number); if (s.startsWith('color(')) v = [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; const a = v[3] ?? 1; return [0, 1, 2].map((i) => v[i] * a + x.bg[i] * (1 - a)); });
          }
          const r = ratio(x.fg, bgc);
          (contrast[t] ??= {})[x.label] = Math.min(contrast[t][x.label] ?? 99, r);
          const min = 4.5; // 종이의 절 번호도 AA (보조 글자 --muted 를 #9e9486 → #746a5e)
          assert(r >= min, `${n} ${x.label} ${r.toFixed(2)}:1 (${toHex(x.fg)} / ${toHex(bgc)})`);
        }
        if (n !== 'phone') {
          // 연구 모드: 노트 패널 · 표 · 원어 · 글자색 · 형광
          await p.click('.mode-btn[data-mode="study"]');
          // 노트 열기: 목록이 펼쳐진 화면은 목록에서, 좁은 화면(태블릿 세로)은 절의 연구 번호에서
          await p.waitForSelector('.vbadge');
          if (await p.locator('.rx-item').first().isVisible()) await p.click('.rx-item:has-text("창조 연구")');
          else await p.click('.vbadge');
          await p.waitForSelector('.ProseMirror table');
          await settle(p);
          await p.waitForTimeout(300);
          await p.screenshot({ path: path.join(OUT, `${n}-${t}-study.png`) });
          const r2 = await measure(p, [['노트 본문', '.ProseMirror p'], ['노트 제목', '.ProseMirror h2'], ['표 칸', '.ProseMirror td p']]);
          for (const x of r2) {
            assert(!x.missing, `${n} ${x.label} 없음`);
            const r = ratio(x.fg, x.bg);
            (contrast[t] ??= {})[x.label] = Math.min(contrast[t][x.label] ?? 99, r);
            assert(r >= 4.5, `${n} ${x.label} ${r.toFixed(2)}:1`);
          }
          // 다크: 사용자가 고른 글자색·형광은 저장 값 그대로, 보이는 색만 옮김
          const rt = await p.evaluate(() => {
            const sp = document.querySelector('.ProseMirror span[style*="rgb(184, 50, 50)"]');
            const mk = document.querySelector('.ProseMirror mark');
            return { spanStyle: sp.getAttribute('style'), filter: getComputedStyle(sp).filter, markStyle: mk.getAttribute('style'), markColor: getComputedStyle(mk).color };
          });
          assert(/rgb\(184, 50, 50\)/.test(rt.spanStyle) && /rgb\(251, 227, 142\)/.test(rt.markStyle), `글자색·형광 그대로가 아님 ${JSON.stringify(rt)}`);
          if (t === 'dark') assert(rt.filter.includes('invert') && rt.markColor === 'rgb(29, 26, 22)', JSON.stringify(rt));
          else assert(rt.filter === 'none', `${t} filter ${rt.filter}`);
          await p.click('.mode-btn[data-mode="read"]');
          await p.waitForSelector('.note');
        }
        notes.push(`${n} ${meta}`);
      }
      const c = contrast[t];
      return `본문 ${c['본문'].toFixed(1)} · 필기 최저 ${Math.min(c['빨강 필기'], c['파랑 필기'], c['초록 필기'], c['검정 필기']).toFixed(1)} · 형광 위 ${c['형광 위 본문'].toFixed(1)} · 연구 노트 ${c['노트 본문'].toFixed(1)} · 절 번호 ${c['절 번호'].toFixed(1)}`;
    });
  }

  await check('다크 — 설정 창 · 버튼 · 입력칸 · 선택 상태 · 비활성 단추 대비 (휴대폰)', async () => {
    await openSettings(phone);
    await pick(phone, 'dark');
    const m = await measure(phone, [['설정 제목', '.sheet h2'], ['섹션 이름', '.sheet-sec h3'], ['설명', '.sheet-note'], ['단추', '.sheet .btn'], ['선택된 테마 이름', '.theme-opt[aria-checked="true"] .theme-name'], ['다른 테마 이름', '.theme-opt[aria-checked="false"] .theme-name'], ['체크 항목', '.sheet .check']]);
    const out = [];
    for (const x of m) {
      assert(!x.missing, x.label);
      const r = ratio(x.fg, x.bg);
      assert(r >= 4.5, `${x.label} ${r.toFixed(2)}`);
      out.push(`${x.label} ${r.toFixed(1)}`);
    }
    await phone.screenshot({ path: path.join(OUT, 'phone-dark-settings.png') });
    await closeSettings(phone);
    return out.join(' · ');
  });

  await check('새로고침 · 앱 다시 실행 뒤에도 유지 · 그리기 전에 적용(깜빡임 없음) · 설정(IndexedDB)과 사본(localStorage) 일치', async () => {
    await openSettings(pc);
    await pick(pc, 'dark');
    await closeSettings(pc);
    await pc.reload({ waitUntil: 'domcontentloaded' });
    const early = await pc.evaluate(() => ({ t: document.documentElement.dataset.theme, rendered: !!document.querySelector('#root > *') }));
    await pc.waitForSelector('.verse');
    // 앱 다시 실행 = 같은 기기(문맥)에서 새 창
    const again = await pc.ctx.newPage();
    await again.goto(URL);
    await again.waitForSelector('.verse');
    const d = await dump(again);
    const ls = await again.evaluate(() => localStorage.getItem('biblenote:theme'));
    const now = await again.evaluate(() => document.documentElement.dataset.theme);
    await again.close();
    assert(early.t === 'dark', `그리기 전 ${JSON.stringify(early)}`);
    assert(now === 'dark' && d.theme === 'dark' && ls === 'dark', `${now} ${d.theme} ${ls}`);
    return `첫 그리기 전 data-theme=${early.t}(앱 그려짐 ${early.rendered}) · 새 창 dark · 저장 dark`;
  });

  await check('기기마다 따로 — PC 다크 · 휴대폰 세피아 · 태블릿 세이지가 서로 영향 없음 · 테마는 백업(JSON)에 들어가지 않음', async () => {
    for (const [p, t] of [[phone, 'sepia'], [tablet, 'sage']]) { await openSettings(p); await pick(p, t); await closeSettings(p); }
    for (const p of [pc, phone, tablet]) { await p.reload(); await p.waitForSelector('.verse'); }
    const got = await Promise.all([pc, phone, tablet].map((p) => p.evaluate(() => document.documentElement.dataset.theme)));
    assert(got.join() === 'dark,sepia,sage', got.join());
    await openSettings(pc);
    const [dl] = await Promise.all([pc.waitForEvent('download'), pc.click('button:has-text("JSON 백업 내려받기")')]);
    const json = fs.readFileSync(await dl.path(), 'utf8');
    await closeSettings(pc);
    assert(!/"theme"\s*:/.test(json) && !/biblenote:theme/.test(json), '백업에 테마');
    return `${got.join(' · ')} · 백업 ${Math.round(json.length / 1024)}KB 에 테마 없음`;
  });

  await check('인쇄 · PDF 는 흰 지면 그대로 — 다크에서 인쇄 매체: 흰 바탕 · 앱 화면 숨김 · 인쇄 미리보기 지면도 원래 색 · PDF 생성', async () => {
    // 인쇄 대화상자 미리보기 (화면) — 다크에서도 종이 그대로
    await pc.click('button[aria-label="출력"]');
    // 새 기본 디자인(PA-BS-18): 어두운 테마에서도 지면은 희고 글자는 진하다
    await pc.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 30000 });
    const pa = await pc.evaluate(() => { const g = document.querySelector('.bn-pa-preview .ed-page'); return { bg: getComputedStyle(g).backgroundColor, ink: getComputedStyle(g.querySelector('.ed-para')).color }; });
    assert(ratio(pa.bg.match(/\d+/g).map(Number), [255, 255, 255]) < 1.1 && ratio(pa.ink.match(/\d+/g).map(Number), [255, 255, 255]) >= 7, `새 지면 ${JSON.stringify(pa)}`);
    await pc.selectOption('[aria-label="출력 디자인"]', 'classic');
    await pc.waitForSelector('.pp-sheet', { timeout: 10000 });
    await pc.waitForTimeout(500);
    const sheet = await pc.evaluate(() => { const s = document.querySelector('.pp-sheet'); const line = s.querySelector('.pd-line, p'); return { bg: getComputedStyle(s).backgroundColor, ink: line && getComputedStyle(line).color }; });
    await pc.screenshot({ path: path.join(OUT, 'desktop-dark-print-preview.png') });
    await pc.keyboard.press('Escape');
    await pc.emulateMedia({ media: 'print' });
    const pr = await pc.evaluate(() => ({ html: getComputedStyle(document.documentElement).backgroundColor, body: getComputedStyle(document.body).backgroundColor, root: getComputedStyle(document.getElementById('root')).display, paper: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() }));
    const pdf = await pc.pdf({ format: 'A4' });
    await pc.emulateMedia({ media: 'screen' });
    assert(sheet.bg === 'rgb(255, 254, 251)' && (!sheet.ink || ratio(sheet.ink.match(/\d+/g).map(Number), [255, 254, 251]) >= 7), `미리보기 ${JSON.stringify(sheet)}`);
    assert(pr.body === 'rgb(255, 255, 255)' && pr.html === 'rgb(255, 255, 255)' && pr.root === 'none' && pr.paper === '#fbf7ee', JSON.stringify(pr));
    assert(pdf.length > 1000, 'pdf');
    return `미리보기 ${sheet.bg} · 인쇄 body ${pr.body} · 토큰 --paper ${pr.paper} · PDF ${Math.round(pdf.length / 1024)}KB`;
  });

  await check('오프라인 — 연결이 끊긴 상태에서 테마 바꾸기 · 다시 열어도 유지', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const p = await ctx.newPage();
    await p.goto(URL);
    await p.waitForSelector('.verse');
    await p.evaluate(async () => { await navigator.serviceWorker.ready; });
    await p.reload();
    await p.waitForSelector('.verse');
    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('.verse');
    await openSettings(p);
    await pick(p, 'sage');
    await closeSettings(p);
    await p.reload();
    await p.waitForSelector('.verse');
    const t = await p.evaluate(() => [document.documentElement.dataset.theme, navigator.onLine]);
    await ctx.close();
    assert(t[0] === 'sage' && t[1] === false, JSON.stringify(t));
    return '오프라인에서 세이지 선택 → 다시 열어도 세이지';
  });

  await check('연구 노트 글자색 + 형광 겹침 · 칸 배경색 — 다섯 테마 모두 실제 화면 픽셀로 AA 4.5:1 이상 · 다크 편집기 견본 = 노트에 보이는 색', async () => {
    const p = pc;
    const out = [];
    const openS2 = async () => {
      await p.click('.mode-btn[data-mode="study"]');
      await p.waitForSelector('.rx-item');
      await p.click('.rx-item:has-text("겹친 서식")');
      await p.waitForSelector('.ProseMirror mark[data-ov="0"], .ProseMirror mark');
      await p.waitForSelector('.ProseMirror td[data-bg]');
      await settle(p);
      await p.waitForTimeout(300);
    };
    for (const t of THEMES) {
      await openSettings(p);
      await pick(p, t);
      await closeSettings(p);
      await openS2();
      const marks = p.locator('.ProseMirror mark');
      let low = 99;
      for (let i = 0; i < OVERLAP.length; i++) {
        const st = await inkOn(browser, await marks.nth(i).screenshot());
        low = Math.min(low, st.ratio);
        assert(st.ratio >= 4.5, `${t} ${OVERLAP[i][2]} ${st.ratio.toFixed(2)}:1 (글자 ${st.ink} / 바탕 ${st.bg})`);
        if (i === 0) assert(ratio(st.bg, OVERLAP[0][1]) < 1.08, `${t} 형광 바탕이 파스텔이 아님 ${st.bg}`);
      }
      const cell = await inkOn(browser, await p.locator('.ProseMirror td[data-bg]').screenshot());
      assert(cell.ratio >= 4.5 && ratio(cell.bg, '#C9EBC1') < 1.08, `${t} 칸 ${cell.ratio.toFixed(2)}:1 바탕 ${cell.bg}`);
      if (t === 'dark') {
        // 노트의 빨강 글자(반전 표시)와 글자색 견본 · 도구 모음 표시가 같은 색인지
        const shown = await inkOn(browser, await p.locator('.ProseMirror span[style*="rgb(184, 50, 50)"]:has-text("견본 비교 빨강")').screenshot());
        await p.click('.ProseMirror span[style*="rgb(184, 50, 50)"]:has-text("견본 비교 빨강")');
        await p.waitForSelector('.rt-btn[aria-label="글자색"] .user-color');
        const bar = await inkOn(browser, await p.locator('.rt-btn[aria-label="글자색"]').screenshot());
        await p.click('.rt-btn[aria-label="글자색"]');
        await p.waitForSelector('.rt-sw.text[aria-label="빨강"]');
        await p.waitForTimeout(200);
        // 견본 글자는 13px 라 획 가장자리만 찍혀 원래 색까지 닿지 않는다 → 계산된 색·필터가 노트와 같은지 보고, 글자를 잠시 키워 실제 픽셀도 잰다
        const css = await p.evaluate(() => {
          const g = (el) => { const c = getComputedStyle(el); return `${c.color} ${c.filter}`; };
          const a = document.querySelector('.rt-sw.text[aria-label="빨강"] .rt-sw-ink');
          const b = [...document.querySelectorAll('.ProseMirror span')].find((x) => x.textContent === '견본 비교 빨강');
          a.style.fontSize = '40px';
          a.parentElement.style.boxShadow = 'none'; // 선택 테두리(회색)가 함께 찍히지 않게
          return { sw: g(a), note: g(b) };
        });
        assert(css.sw === css.note, `견본 계산값 ${css.sw} ≠ 노트 ${css.note}`);
        const sw = await inkOn(browser, await p.locator('.rt-sw.text[aria-label="빨강"] .rt-sw-ink').screenshot());
        await p.evaluate(() => { const a = document.querySelector('.rt-sw.text[aria-label="빨강"] .rt-sw-ink'); a.style.removeProperty('font-size'); a.parentElement.style.removeProperty('box-shadow'); });
        await p.keyboard.press('Escape');
        const near = (a, b) => hex(a).every((v, i) => Math.abs(v - hex(b)[i]) <= 24);
        assert(near(sw.ink, shown.ink), `견본 ${sw.ink} ≠ 노트 ${shown.ink}`);
        assert(near(bar.ink, shown.ink), `도구 모음 ${bar.ink} ≠ 노트 ${shown.ink}`);
        out.push(`다크 빨강: 노트 ${shown.ink} · 견본 ${sw.ink} · 도구 모음 ${bar.ink}`);
        await p.screenshot({ path: path.join(OUT, 'desktop-dark-overlap.png') });
      }
      if (t === 'paper') await p.screenshot({ path: path.join(OUT, 'desktop-paper-overlap.png') });
      out.push(`${NAMES[t]} 겹침 최저 ${low.toFixed(2)} · 칸 ${cell.ratio.toFixed(2)}`);
      await p.click('.mode-btn[data-mode="read"]');
      await p.waitForSelector('.note');
    }
    await openSettings(p);
    await pick(p, 'paper');
    await closeSettings(p);
    return out.join(' · ');
  });

  await check('기존 자료 무결성 — 다섯 테마를 오가도 밑줄·형광펜·필기·연구 노트(서식 HTML) 저장 값이 한 글자도 바뀌지 않음', async () => {
    const before = (await dump(tablet)).data;
    for (const t of THEMES) { await openSettings(tablet); await pick(tablet, t); await closeSettings(tablet); }
    await tablet.reload();
    await tablet.waitForSelector('.verse');
    const after = (await dump(tablet)).data;
    const seeded = JSON.parse(after);
    assert(before === after, '자료 바뀜');
    assert(seeded.studyNotes.find((s) => s.id === 'th-s1').rich === RICH && seeded.notes.map((n) => n.color).join() === '#B83232,#305EA8,#34734D,#333333', '합성 자료 값');
    return `저장 자료 ${Math.round(after.length / 1024)}KB 동일`;
  });

  await check('페이지 오류 0', async () => {
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
  });

  fs.writeFileSync(path.join(OUT, 'contrast.json'), JSON.stringify(Object.fromEntries(Object.entries(contrast).map(([t, v]) => [t, Object.fromEntries(Object.entries(v).map(([k, r]) => [k, +r.toFixed(2)]))])), null, 2));
  await browser.close();
  console.log(`\n${pass}/${pass + fail} passed`);
  process.exit(fail ? 1 : 0);
})();
