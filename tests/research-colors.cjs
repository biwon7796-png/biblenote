// 연구 노트 색 체계 시험 — 표시 팔레트 · 강도 · 대비 · 색각 이상 구별 · 연결선 색
// 실행: APP_URL=http://localhost:4173/biblenote/ node tests/research-colors.cjs
// 합성 자료만 (격리 브라우저 컨텍스트). 스크린샷: docs/screenshots/research-colors/
//
// 확인: 저장된 색 ID(예전 파스텔 hex)는 바뀌지 않고 화면만 새 기준색으로 칠하는지,
//       색 단추(선명) · 본문 배경(연하게) · 괄호/곡선/연결점/막대(중간)가 한 연구에서 같은 색 계열인지,
//       활성 연구의 곡선만 그 연구 색으로 하나 그리는지,
//       8색이 서로 구별되는지(정상 · 적색맹 · 녹색맹 · 청색맹 모의 ΔE — 숫자는 보고, 번호 표시는 늘 함께),
//       다섯 테마 × 8색에서 연구 번호 · 글자 대비(4.5:1) · 선 대비(3:1).
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/biblenote/';
const OUT = path.join(__dirname, '../docs/screenshots/research-colors');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const errors = [];
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
let cur = null;
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`);
    if (cur) await cur.screenshot({ path: path.join(OUT, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const settle = (p, ms = 350) => p.waitForTimeout(ms);

// src/types.ts RESEARCH_COLORS 와 같아야 한다 (저장 ID → 기준색)
const PALETTE = [
  ['#8DB0DC', '#3978C5'], ['#9BC88E', '#32965D'], ['#B39CD9', '#8957C7'], ['#E3AE78', '#D98232'],
  ['#D896A6', '#CE5276'], ['#7FBDB4', '#218F95'], ['#D2BA62', '#C5A02E'], ['#98A4BE', '#64748B'],
];
const THEMES = ['white', 'paper', 'sepia', 'sage', 'dark'];

// ── 색 계산 ──
const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** getComputedStyle 값(rgb()/rgba()/color(srgb …)) → [r,g,b,a] 0–1 */
function parse(s) {
  let m = s.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/);
  if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
  m = s.match(/rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:[,/] ?([\d.]+))?\)/);
  if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] == null ? 1 : +m[4]];
  throw new Error(`색 읽기 실패 ${s}`);
}
const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
function lab(c) {
  const [r, g, b] = c.slice(0, 3).map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
/** CIEDE2000 */
function de2000(c1, c2) {
  const [L1, a1, b1] = lab(c1), [L2, a2, b2] = lab(c2);
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b, a) => { const v = Math.atan2(b, a) / rad; return v < 0 ? v + 360 : v; };
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = h2p - h1p; if (C1p * C2p === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
  let hm = h1p + h2p; if (C1p * C2p !== 0) hm = Math.abs(h1p - h2p) > 180 ? (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2 : (h1p + h2p) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cmp, SH = 1 + 0.015 * Cmp * T;
  const RT = -2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}
// Machado · Oliveira · Fernandes (2009), 정도 1.0 — 선형 RGB 에 적용
const CVD = {
  적색맹: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  녹색맹: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  청색맹: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const unlin = (c) => { c = Math.min(1, Math.max(0, c)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const sim = (c, M) => { const l = c.slice(0, 3).map(lin); return M.map((row) => unlin(row[0] * l[0] + row[1] * l[1] + row[2] * l[2])).concat(1); };
const pairs = (cols, f) => {
  const out = [];
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) out.push({ i, j, d: f(cols[i], cols[j]) });
  return out.sort((a, b) => a.d - b.d);
};

/** 합성 자료: 창 1장에 연구 8개 (저장 색 ID 8가지 — 예전 파스텔 hex 그대로), 2·3절에 개인 필기 */
async function seed(p) {
  await p.evaluate((PALETTE) => new Promise((res) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction(['studyNotes', 'notes'], 'readwrite');
      const t = '2026-12-05T00:00:00.000Z';
      const base = { translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: t, updatedAt: t };
      const ref = (v) => ({ book: 'GEN', chapter: 1, verse: v });
      PALETTE.forEach(([id], i) => {
        const refs = i === 0 ? [2, 3, 4] : [2 + i * 2, 3 + i * 2];
        tx.objectStore('studyNotes').put({ ...base, id: `rc${i}`, title: `[합성] 색 시험 ${i + 1}`, body: '연구 내용', order: i, refs: refs.map(ref), color: id });
      });
      tx.objectStore('notes').put({ ...base, id: 'rcN1', verse: 3, underlineId: null, text: '[합성] 필기 — 땅이 혼돈하고 공허하며.', color: '#2b4a8a', order: 0 });
      tx.objectStore('notes').put({ ...base, id: 'rcN2', verse: 4, underlineId: null, text: '[합성] 둘째 필기 — 빛과 어둠을 나누심.\n여러 줄.', color: '#2b4a8a', order: 0 });
      tx.oncomplete = () => (db.close(), res());
    };
  }), PALETTE);
}
const stored = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('bible-study-notes');
  r.onsuccess = () => {
    const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll();
    q.onsuccess = () => (r.result.close(), res(q.result.filter((n) => n.id.startsWith('rc')).sort((a, b) => a.order - b.order).map((n) => n.color)));
  };
}));

/** 현재 테마에서 연구 i 의 표시 색을 모두 읽는다 */
const read = (p, id) => p.evaluate((id) => {
  const cs = (sel, prop) => { const e = document.querySelector(sel); return e ? getComputedStyle(e)[prop] : null; };
  const cs2 = (sel, prop) => { const e = document.querySelector(sel); return e ? getComputedStyle(e, '::before')[prop] : null; };
  const html = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.querySelector('.chapter') || document.body);
  return {
    paper: html.getPropertyValue('--paper').trim(), surface: html.getPropertyValue('--surface').trim(), chapterBg: body.backgroundColor,
    numBg: cs(`.rx-item[data-rx="${id}"] .rx-num`, 'backgroundColor'), numFg: cs(`.rx-item[data-rx="${id}"] .rx-num`, 'color'),
    rcNum: getComputedStyle(document.querySelector(`.rx-item[data-rx="${id}"]`)).getPropertyValue('--rc').trim(),
    badgeBg: cs(`.vbadge[data-study-badge="${id}"]`, 'backgroundColor'), badgeFg: cs(`.vbadge[data-study-badge="${id}"]`, 'color'),
    bar: cs(`.vbar[data-bar="${id}"]`, 'borderLeftColor'),
  };
}, id);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => void d.accept());
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await seed(p);
  await p.reload();
  await p.waitForSelector('.verse');
  await p.click('.mode-btn[data-mode="study"]');
  await p.waitForSelector('.rx-item[data-rx="rc7"]');
  const before = await stored(p);

  console.log('\n[팔레트]');
  await check('8색 기준색 서로 구별 (CIEDE2000 최소 ΔE ≥ 10)', async () => {
    const ps = pairs(PALETTE.map(([, c]) => hex2(c).concat(1)), de2000);
    assert(ps[0].d >= 10, `가장 가까운 쌍 ${ps[0].i + 1}·${ps[0].j + 1} ΔE ${ps[0].d.toFixed(1)}`);
    return `최소 ΔE ${ps[0].d.toFixed(1)} (${ps[0].i + 1}·${ps[0].j + 1}) · 예전 파스텔 최소 ΔE ${pairs(PALETTE.map(([c]) => hex2(c).concat(1)), de2000)[0].d.toFixed(1)}`;
  });
  // 보고용: 완전 색맹(정도 1.0)에서는 지정 팔레트의 몇 쌍이 색만으로 거의 같아진다 (예: 녹색맹 파랑·보라).
  // 그래서 번호를 늘 함께 보이는 것이 1차 구별 수단이다 — 다음 검사가 그것을 확인한다.
  await check('색각 이상 모의 (Machado 2009, 정도 1.0): 쌍별 ΔE 보고 — 색으로 가까운 쌍은 번호로 구별', async () => {
    const NAMES = ['파랑', '초록', '보라', '주황', '장미', '청록', '금색', '회청'];
    const out = [];
    for (const [k, M] of Object.entries(CVD)) {
      const ps = pairs(PALETTE.map(([, c]) => sim(hex2(c).concat(1), M)), de2000);
      const close = ps.filter((x) => x.d < 10);
      out.push(`${k} ${28 - close.length}/28쌍 ΔE≥10${close.length ? ` (가까움: ${close.map((x) => `${NAMES[x.i]}·${NAMES[x.j]} ${x.d.toFixed(1)}`).join(', ')})` : ''}`);
    }
    return out.join(' · ');
  });
  await check('색만으로 구별하지 않음: 모든 연구 목록 · 본문 표시에 번호가 함께 보임', async () => {
    const r = await p.evaluate(() => ({
      list: [...document.querySelectorAll('.rx-item[data-rx^="rc"] .rx-num')].map((e) => e.textContent.trim()),
      badges: [...document.querySelectorAll('.vbadge[data-study-badge^="rc"]')].map((e) => e.textContent.trim()),
    }));
    assert(r.list.length === 8 && r.list.every(Boolean) && new Set(r.list).size === 8, `목록 번호 ${r.list}`);
    assert(r.badges.length >= 8 && r.badges.every(Boolean), `본문 번호 ${r.badges.length}`);
    return `목록 ${r.list.join(' ')} · 본문 번호 ${r.badges.length}개`;
  });

  console.log('\n[표시 색 = 기준색 · 저장 ID 그대로]');
  await check('목록 · 본문 번호 · 막대의 --rc 가 저장 ID 의 기준색 (8색)', async () => {
    for (let i = 0; i < 8; i++) {
      const c = await read(p, `rc${i}`);
      assert(c.rcNum.toUpperCase() === PALETTE[i][1], `rc${i} --rc ${c.rcNum} ≠ ${PALETTE[i][1]}`);
    }
    return '8/8';
  });
  await p.click('.rx-item[data-rx="rc0"] .rx-item-main');
  await p.waitForSelector('[data-rx-editor="rc0"]');
  await p.evaluate(() => document.getElementById('v3').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await settle(p, 600);
  await check('색 고르기 단추: 선명한 기준색 그대로 · 고른 단추 표시는 저장 ID 로', async () => {
    await p.click('[data-rx-editor="rc0"] [data-testid="rx-color"]');
    const r = await p.evaluate(() => [...document.querySelectorAll('.rx-color-pop .rx-color')].map((e) => ({ bg: getComputedStyle(e).backgroundColor, on: e.getAttribute('aria-checked') })));
    assert(r.length === 8, `단추 ${r.length}`);
    r.forEach((x, i) => {
      const c = parse(x.bg), want = hex2(PALETTE[i][1]);
      assert(c.slice(0, 3).every((v, k) => Math.abs(v - want[k]) < 0.01), `단추 ${i + 1} ${x.bg} ≠ ${PALETTE[i][1]}`);
    });
    assert(r[0].on === 'true' && r.filter((x) => x.on === 'true').length === 1, `고른 단추 ${r.map((x) => x.on)}`);
    return r.map((x) => x.bg.replace(/\s/g, '')).join(' ');
  });
  await check('활성 연구: 본문 배경(연하게) · 괄호 · 곡선 · 연결점(중간)이 같은 색 계열 · 곡선은 하나', async () => {
    const r = await p.evaluate(() => {
      const svg = document.querySelector('.curve-overlay');
      return {
        links: document.querySelectorAll('.curve-overlay path.link').length,
        stroke: getComputedStyle(svg.querySelector('path.link')).stroke,
        bracket: getComputedStyle(svg.querySelector('path.bracket')).stroke,
        dot: getComputedStyle(svg.querySelector('circle')).fill,
        hl: getComputedStyle(document.querySelector('.verse.v-active')).backgroundColor,
        annot: null,
      };
    });
    assert(r.links === 1, `곡선 ${r.links}개`);
    assert(r.stroke === r.bracket && r.stroke === r.dot, `곡선/괄호/점 색 다름 ${r.stroke} ${r.bracket} ${r.dot}`);
    const base = hex2(PALETTE[0][1]).concat(1);
    const line = parse(r.stroke), hl = parse(r.hl);
    // 중간: 기준색과 가깝게(ΔE<25) · 배경: 같은 색을 옅게(알파 0.08–0.25)
    assert(de2000(line, base) < 25, `선 색이 기준색과 멂 ΔE ${de2000(line, base).toFixed(1)}`);
    assert(hl[3] > 0.08 && hl[3] < 0.25 && hl.slice(0, 3).every((v, k) => Math.abs(v - base[k]) < 0.01), `강조 배경 ${r.hl}`);
    await p.screenshot({ path: path.join(OUT, 'pc-paper-blue.png') });
    return `선 ${r.stroke} (기준색과 ΔE ${de2000(line, base).toFixed(1)}) · 배경 ${r.hl}`;
  });
  await check('다른 연구(장미)로 바꾸면 곡선 · 괄호 · 배경이 그 연구 색으로 · 곡선은 여전히 하나', async () => {
    await p.click('.rx-item[data-rx="rc4"] .rx-item-main');
    await p.waitForSelector('[data-rx-editor="rc4"]');
    await p.evaluate(() => document.getElementById('v10').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await settle(p, 600);
    const r = await p.evaluate(() => ({
      links: document.querySelectorAll('.curve-overlay path.link').length,
      curve: document.querySelector('.curve-overlay')?.dataset.curve,
      stroke: getComputedStyle(document.querySelector('.curve-overlay path.link')).stroke,
      hl: [...document.querySelectorAll('.verse.v-active')].map((e) => e.dataset.verse),
    }));
    assert(r.links === 1 && r.curve === 'rc4', `곡선 ${r.links} ${r.curve}`);
    const d = de2000(parse(r.stroke), hex2(PALETTE[4][1]).concat(1));
    assert(d < 25, `장미 선 ΔE ${d.toFixed(1)}`);
    assert(r.hl.join() === '10,11', `강조 절 ${r.hl}`);
    await p.screenshot({ path: path.join(OUT, 'pc-paper-rose.png') });
    return `선 ${r.stroke} · 강조 ${r.hl}`;
  });

  console.log('\n[다섯 테마 × 8색 대비]');
  await p.click('.rx-item[data-rx="rc0"] .rx-item-main');
  await p.waitForSelector('[data-rx-editor="rc0"]');
  await p.evaluate(() => document.getElementById('v3').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await settle(p, 500);
  for (const t of THEMES) {
    await check(`${t}: 번호 · 본문 번호 글자 4.5:1 · 막대 · 선 3:1 · 강조 위 본문 글자 4.5:1`, async () => {
      await p.click('button[aria-label="설정"]');
      await p.click(`.theme-opt[data-theme-id="${t}"]`);
      await p.keyboard.press('Escape');
      await settle(p, 500);
      let minText = 99, minLine = 99, worst = '';
      for (let i = 0; i < 8; i++) {
        const c = await read(p, `rc${i}`);
        const page = parse(c.chapterBg)[3] > 0 ? parse(c.chapterBg) : hex2(c.paper).concat(1);
        const surf = hex2(c.surface).concat(1);
        const num = contrast(parse(c.numFg), over(parse(c.numBg), surf));
        const badge = contrast(parse(c.badgeFg), over(parse(c.badgeBg), page));
        const bar = contrast(parse(c.bar), page);
        if (Math.min(num, badge) < minText) { minText = Math.min(num, badge); worst = `rc${i}`; }
        minLine = Math.min(minLine, bar);
        assert(num >= 4.5 && badge >= 4.5, `rc${i} 번호 대비 목록 ${num.toFixed(2)} · 본문 ${badge.toFixed(2)}`);
        assert(bar >= 3, `rc${i} 막대 대비 ${bar.toFixed(2)}`);
      }
      const r = await p.evaluate(() => {
        const v = document.querySelector('.verse.v-active');
        return { fg: getComputedStyle(v.querySelector('.verse-line') || v).color, hl: getComputedStyle(v).backgroundColor, stroke: getComputedStyle(document.querySelector('.curve-overlay path.link')).stroke, on: getComputedStyle(document.querySelector('.vbadge.on')).backgroundColor, onFg: getComputedStyle(document.querySelector('.vbadge.on')).color };
      });
      const c = await read(p, 'rc0');
      const page = parse(c.chapterBg)[3] > 0 ? parse(c.chapterBg) : hex2(c.paper).concat(1);
      const text = contrast(parse(r.fg), over(parse(r.hl), page));
      const line = contrast(parse(r.stroke), page);
      const on = contrast(parse(r.onFg), parse(r.on));
      assert(text >= 4.5, `강조 위 본문 ${text.toFixed(2)}`);
      assert(line >= 3, `곡선 대비 ${line.toFixed(2)}`);
      assert(on >= 4.5, `선택된 본문 번호 ${on.toFixed(2)}`);
      await p.screenshot({ path: path.join(OUT, `pc-${t}.png`) });
      return `번호 최저 ${minText.toFixed(2)}(${worst}) · 막대 최저 ${minLine.toFixed(2)} · 강조 위 본문 ${text.toFixed(2)} · 곡선 ${line.toFixed(2)} · 선택 번호 ${on.toFixed(2)}`;
    });
  }
  await check('다섯 테마 × 8색: 활성 곡선 대비 3:1 (연구마다 바꿔 가며)', async () => {
    const out = [];
    for (const t of THEMES) {
      await p.click('button[aria-label="설정"]');
      await p.click(`.theme-opt[data-theme-id="${t}"]`);
      await p.keyboard.press('Escape');
      let min = 99;
      for (let i = 0; i < 8; i++) {
        await p.click(`.rx-item[data-rx="rc${i}"] .rx-item-main`);
        await p.waitForSelector(`[data-rx-editor="rc${i}"]`);
        const v = i === 0 ? 3 : 2 + i * 2;
        await p.evaluate((v) => document.getElementById(`v${v}`).scrollIntoView({ block: 'center', behavior: 'instant' }), v);
        await p.waitForFunction((id) => document.querySelector('.curve-overlay')?.dataset.curve === id && document.querySelector('.curve-overlay path.link'), `rc${i}`, { timeout: 5000 });
        const r = await p.evaluate(() => ({ s: getComputedStyle(document.querySelector('.curve-overlay path.link')).stroke, bg: getComputedStyle(document.querySelector('.chapter')).backgroundColor, paper: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() }));
        const page = parse(r.bg)[3] > 0 ? parse(r.bg) : hex2(r.paper).concat(1);
        const c = contrast(parse(r.s), page);
        assert(c >= 3, `${t} rc${i} 곡선 대비 ${c.toFixed(2)}`);
        min = Math.min(min, c);
      }
      out.push(`${t} ${min.toFixed(2)}`);
    }
    return out.join(' · ');
  });
  // 종이 테마로 되돌림
  await p.click('button[aria-label="설정"]');
  await p.click('.theme-opt[data-theme-id="paper"]');
  await p.keyboard.press('Escape');

  console.log('\n[주석 모드 카드]');
  await check('주석 모드: 카드 왼쪽 띠 · 번호가 연구 색, 제목 글자 대비 4.5:1', async () => {
    await p.click('.mode-btn[data-mode="annotate"]').catch(async () => p.click('.mode-btn:nth-child(2)'));
    if (await p.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await p.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    await p.waitForSelector('[data-annot]', { timeout: 8000 });
    const r = await p.evaluate(() => [...document.querySelectorAll('[data-annot]')].slice(0, 8).map((e) => {
      const s = getComputedStyle(e);
      const book = e.querySelector('.annot-book');
      return { rc: s.getPropertyValue('--rc').trim(), left: s.borderLeftColor, bg: s.backgroundColor, fg: book ? getComputedStyle(book).color : null };
    }));
    assert(r.length >= 1, '카드 없음');
    for (const x of r) {
      assert(PALETTE.some(([, c]) => c === x.rc.toUpperCase()), `카드 --rc ${x.rc}`);
      assert(de2000(parse(x.left), hex2(x.rc).concat(1)) < 25, `카드 띠 ${x.left}`);
      if (x.fg) assert(contrast(parse(x.fg), parse(x.bg)) >= 4.5, `카드 글자 대비 ${contrast(parse(x.fg), parse(x.bg)).toFixed(2)}`);
    }
    await p.screenshot({ path: path.join(OUT, 'annotate.png') });
    return `카드 ${r.length}개 · ${r.map((x) => x.rc).join(' ')}`;
  });

  console.log('\n[저장 자료]');
  await check('저장된 색 ID 는 화면을 바꾼 뒤에도 그대로 (예전 파스텔 hex)', async () => {
    const after = await stored(p);
    assert(JSON.stringify(after) === JSON.stringify(before) && after.every((c, i) => c === PALETTE[i][0]), `${after}`);
    return after.join(' ');
  });
  await check('색 단추로 바꾸면 저장 ID(예전 hex)로 저장 · 화면은 기준색', async () => {
    await p.click('.mode-btn[data-mode="study"]');
    await p.click('.rx-item[data-rx="rc1"] .rx-item-main');
    await p.waitForSelector('[data-rx-editor="rc1"]');
    await p.click('[data-rx-editor="rc1"] [data-testid="rx-color"]');
    await p.locator('.rx-color-pop .rx-color').nth(5).click();
    await settle(p, 1200);
    const after = await stored(p);
    assert(after[1] === PALETTE[5][0], `저장값 ${after[1]}`);
    const rc = await p.evaluate(() => getComputedStyle(document.querySelector('.rx-item[data-rx="rc1"]')).getPropertyValue('--rc').trim());
    assert(rc.toUpperCase() === PALETTE[5][1], `화면 ${rc}`);
    await p.click('[data-rx-editor="rc1"] [data-testid="rx-color"]');
    await p.locator('.rx-color-pop .rx-color').nth(1).click();
    await settle(p, 1200);
    assert((await stored(p))[1] === PALETTE[1][0], '되돌리기 실패');
    return `${PALETTE[5][0]} 저장 → 화면 ${rc}`;
  });
  await check('페이지 오류 없음', async () => {
    assert(errors.length === 0, errors.join(' | '));
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
