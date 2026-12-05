// 연구 노트 연결선 · 좌우 괄호 기하 시험 (연구 모드 · 넓은 화면)
// 실행: APP_URL=http://localhost:4173/biblenote/ node tests/curve-link.cjs
// 합성 자료만 (격리 브라우저 컨텍스트). 스크린샷: docs/screenshots/curve-link/
//
// 확인: 좌우 괄호가 강조 상자(절 글 + 그 아래 개인 필기 + 오른쪽 + 칸) 전체를 바깥에서 감싸는지,
//       곡선이 오른쪽 괄호의 정확한 세로 가운데에서 출발해 연구 제목 연결점(제목 왼쪽 8px · 세로 가운데)에 닿는지,
//       곡선이 어떤 절 · 필기 상자도 지나지 않는지 — 여러 절 · 떨어진 절 · 필기 추가/수정(여러 줄)/삭제 ·
//       글자 크기 · 줄 간격 · 브라우저 크기 · 패널 너비 · 스크롤 · 읽기 테마 변경 뒤에도.
//       휴대폰 · 태블릿(1000px 미만)은 기존 정책대로 곡선을 그리지 않는다.
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/biblenote/';
const OUT = path.join(__dirname, '../docs/screenshots/curve-link');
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

/** 합성 자료: 연구 A(창 1:3–5 · 1:8 — 떨어진 범위 둘), 연구 B(창 1:4 — 다른 연구 막대가 남는지), 필기 2개 */
async function seed(p) {
  await p.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction(['studyNotes', 'notes'], 'readwrite');
      const t = '2026-12-05T00:00:00.000Z';
      const base = { translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: t, updatedAt: t };
      const ref = (v) => ({ book: 'GEN', chapter: 1, verse: v });
      tx.objectStore('studyNotes').put({ ...base, id: 'cvA', title: '[합성] 빛의 창조 — 연결선 시험', body: '연구 내용', order: 0, refs: [3, 4, 5, 8].map(ref), color: '#a33d32' });
      tx.objectStore('studyNotes').put({ ...base, id: 'cvB', title: '[합성] 다른 연구', body: 'x', order: 1, refs: [ref(4)], color: '#3d6aa3' });
      tx.objectStore('notes').put({ ...base, id: 'cvN1', verse: 4, underlineId: null, text: '[합성] 빛과 어둠을 나누심 — 개인 필기.', color: '#2b4a8a', order: 0 });
      tx.objectStore('notes').put({ ...base, id: 'cvN2', verse: 5, underlineId: null, text: '[합성] 첫째 날', color: '#2b4a8a', order: 0 });
      tx.oncomplete = () => (db.close(), res());
    };
  }));
}

/** 화면의 강조 상자 · 괄호 · 곡선을 읽어 규칙을 검사한다. 어긋나면 이유를 던진다 */
async function geometry(p) {
  const g = await p.evaluate(() => {
    const HL = 6; // research.css .verse.v-active box-shadow
    const top = document.querySelector('.topbar').getBoundingClientRect().bottom;
    const act = [...document.querySelectorAll('.chapter .verse.v-active')];
    const groups = [];
    for (const v of act) {
      const r = v.getBoundingClientRect();
      const n = +v.dataset.verse;
      const last = groups[groups.length - 1];
      const notes = [...v.querySelectorAll('.note')].map((x) => x.getBoundingClientRect()).map((b) => ({ top: b.top, bottom: b.bottom, left: b.left, right: b.right }));
      if (last && last.end === n - 1) {
        last.end = n; last.bottom = Math.max(last.bottom, r.bottom); last.right = Math.max(last.right, r.right); last.notes.push(...notes);
      } else groups.push({ start: n, end: n, top: r.top, bottom: r.bottom, left: r.left - HL, right: r.right, notes });
    }
    const svg = document.querySelector('.curve-overlay');
    const num = (d) => d.match(/-?[\d.]+/g).map(Number);
    const L = svg ? [...svg.querySelectorAll('path.bracket.left')].map((e) => num(e.getAttribute('d'))) : [];
    const R = svg ? [...svg.querySelectorAll('path.bracket.right')].map((e) => num(e.getAttribute('d'))) : [];
    const link = svg?.querySelector('path.link')?.getAttribute('d');
    const a = document.querySelector('[data-rx-editor] [data-curve-anchor]')?.getBoundingClientRect();
    const blocks = [...document.querySelectorAll('.chapter .verse, .chapter .note, .chapter .vplus')].map((e) => e.getBoundingClientRect()).filter((b) => b.width && b.bottom > top && b.top < innerHeight).map((b) => ({ top: b.top, bottom: b.bottom, left: b.left, right: b.right }));
    const barOn = [...document.querySelectorAll('.vbar.on')].map((e) => getComputedStyle(e).visibility);
    const barOther = [...document.querySelectorAll('.vbar:not(.on)')].map((e) => getComputedStyle(e).visibility);
    return { top, ih: innerHeight, groups, L, R, link: link ? num(link) : null, a: a ? { left: a.left, cy: a.top + a.height / 2 } : null, blocks, barOn, barOther, stroke: svg ? getComputedStyle(svg.querySelector('path.link')).stroke : null, curveVar: getComputedStyle(document.documentElement).getPropertyValue('--curve').trim() };
  });
  assert(g.link, '곡선 없음');
  const vis = g.groups.filter((x) => Math.min(x.bottom, g.ih - 2) - Math.max(x.top, g.top + 2) > 4);
  assert(vis.length === g.R.length && vis.length === g.L.length, `괄호 수 ${g.L.length}/${g.R.length} ≠ 보이는 범위 ${vis.length}`);
  vis.forEach((box, i) => {
    // 오른쪽 괄호: M x-7 top H x V bottom H x-7 → [x-7, top, x, bottom, x-7]
    const [, rt, rx, rb] = g.R[i];
    // 왼쪽 괄호: M lx+la top H lx V bottom H lx+la → [lx+la, top, lx, bottom, lx+la]
    const [, lt, lx, lb] = g.L[i];
    const ct = Math.max(box.top, g.top + 2), cb = Math.min(box.bottom, g.ih - 2);
    assert(rx > box.right + 1 && rx <= box.right + 10, `오른쪽 괄호가 상자 바깥이 아님 x=${rx} 상자 오른쪽 ${box.right}`);
    assert(lx < box.left - 1 && lx >= box.left - 30, `왼쪽 괄호가 상자 바깥이 아님 x=${lx} 상자 왼쪽 ${box.left}`);
    assert(Math.abs(rt - ct) < 1 && Math.abs(rb - cb) < 1 && Math.abs(lt - ct) < 1 && Math.abs(lb - cb) < 1, `괄호 위아래가 상자와 다름 ${[lt, lb, rt, rb].map(Math.round)} 상자 ${[ct, cb].map(Math.round)}`);
    for (const n of box.notes) if (n.bottom > g.top && n.top < g.ih) assert(n.top >= ct - 1 && n.bottom <= cb + 1 && n.left > lx && n.right < rx, `필기가 괄호 밖 ${JSON.stringify(n)}`);
  });
  // 곡선: M x1 y1 C c1x c1y, c2x c2y, x2 y2
  const [x1, y1, c1x, c1y, c2x, c2y, x2, y2] = g.link;
  const near = g.R.reduce((m, r) => (Math.abs((r[1] + r[3]) / 2 - g.a.cy) < Math.abs((m[1] + m[3]) / 2 - g.a.cy) ? r : m));
  assert(Math.abs(x1 - near[2]) < 0.01, `출발점이 오른쪽 괄호 선 위가 아님 ${x1} vs ${near[2]}`);
  assert(Math.abs(y1 - (near[1] + near[3]) / 2) < 0.01, `출발점이 괄호 세로 가운데가 아님 ${y1} vs ${(near[1] + near[3]) / 2}`);
  assert(Math.abs(x2 - (g.a.left - 8)) < 0.6 && Math.abs(y2 - g.a.cy) < 0.6, `도착점이 제목 연결점이 아님 ${[x2, y2]} vs ${[g.a.left - 8, g.a.cy]}`);
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, u = 1 - t;
    const x = u * u * u * x1 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x2;
    const y = u * u * u * y1 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y2;
    const hit = g.blocks.find((b) => x > b.left + 0.5 && x < b.right - 0.5 && y > b.top + 0.5 && y < b.bottom - 0.5);
    assert(!hit, `곡선이 본문/필기 상자를 지남 (${Math.round(x)}, ${Math.round(y)})`);
  }
  assert(g.barOn.every((v) => v === 'hidden') && g.barOther.every((v) => v === 'visible'), `막대 표시 ${JSON.stringify([g.barOn, g.barOther])}`);
  return { ...g, x1, y1, x2, y2, vis: vis.length };
}
const fmt = (g) => `괄호 ${g.vis}쌍 · 출발 (${Math.round(g.x1)}, ${Math.round(g.y1)}) → 도착 (${Math.round(g.x2)}, ${Math.round(g.y2)})`;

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
  await p.waitForSelector('.rx-item');
  await p.click('.rx-item[data-rx="cvA"] .rx-item-main');
  await p.waitForSelector('[data-rx-editor="cvA"]');
  const center = async (v) => {
    await p.evaluate((v) => document.getElementById(`v${v}`).scrollIntoView({ block: 'center', behavior: 'instant' }), v);
    await settle(p, 500);
  };
  await center(4);

  console.log('\n[PC 1440×900 · 종이]');
  await check('여러 절(3–5) + 필기: 좌우 괄호가 강조 상자 전체를 바깥에서 감쌈 · 오른쪽 괄호 가운데 → 제목 연결점 · 본문/필기 가로지름 없음', async () => {
    const g = await geometry(p);
    await p.screenshot({ path: path.join(OUT, 'pc-paper.png') });
    return fmt(g);
  });
  await check('떨어진 절(1:8)도 따로 괄호 · 곡선은 제목에 가까운 범위에서', async () => {
    await p.evaluate(() => window.scrollBy(0, 160));
    await settle(p);
    const g = await geometry(p);
    assert(g.vis >= 1, '괄호 없음');
    return `${fmt(g)} · 범위 ${g.groups.length}개(${g.groups.map((x) => `${x.start}–${x.end}`).join(', ')})`;
  });
  await center(4);
  await check('개인 필기 추가 (3절, 선택 → 필기만) → 괄호 아래로 늘어남', async () => {
    const before = await geometry(p);
    await p.evaluate(() => {
      const el = document.querySelector('[data-vt="3"]');
      const t = el.firstChild.nodeType === 3 ? el.firstChild : el.querySelector('span').firstChild;
      const i = t.data.indexOf('빛이');
      const r = document.createRange();
      r.setStart(t, i); r.setEnd(t, i + 2);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await p.waitForSelector('.sel-toolbar');
    await p.click('.sel-toolbar button:has-text("필기만")');
    await p.waitForSelector('[data-verse="3"] .note textarea:focus');
    await p.keyboard.insertText('[합성] 새 필기 — 빛');
    await settle(p);
    const g = await geometry(p);
    assert(g.groups[0].bottom > before.groups[0].bottom + 10, '상자가 커지지 않음');
    return `${fmt(g)} · 상자 아래 +${Math.round(g.groups[0].bottom - before.groups[0].bottom)}px`;
  });
  await check('필기 수정: 여러 줄 줄바꿈 (5절) → 괄호 · 출발점 따라감', async () => {
    const before = await geometry(p);
    await p.click('[data-note="cvN2"] textarea');
    await p.keyboard.press('End');
    await p.keyboard.insertText(' — 저녁과 아침, 하루의 시작이 저녁이라는 히브리식 시간 이해를 적어 둔다.\n둘째 줄: 날(욤)의 뜻.\n셋째 줄: 반복 구조 “저녁이 되며 아침이 되니”.');
    await p.locator('body').click({ position: { x: 1200, y: 880 } });
    await settle(p);
    const g = await geometry(p);
    assert(g.groups[0].bottom > before.groups[0].bottom + 30, '상자가 커지지 않음');
    await p.screenshot({ path: path.join(OUT, 'pc-multiline-note.png') });
    return `${fmt(g)} · 상자 아래 +${Math.round(g.groups[0].bottom - before.groups[0].bottom)}px`;
  });
  await check('필기 삭제 (4절) → 괄호 줄어듦', async () => {
    const before = await geometry(p);
    await p.click('[data-note="cvN1"] textarea');
    await p.click('[data-note="cvN1"] .note-tools button:has-text("지우기")');
    await settle(p);
    const g = await geometry(p);
    assert((await p.locator('[data-note="cvN1"]').count()) === 0, '지워지지 않음');
    assert(g.groups[0].bottom < before.groups[0].bottom - 10, '상자가 줄지 않음');
    return `${fmt(g)} · 상자 아래 ${Math.round(g.groups[0].bottom - before.groups[0].bottom)}px`;
  });
  await check('본문 글자 크기 28px · 줄 간격 2.2 → 다시 계산', async () => {
    await p.click('button[aria-label="설정"]');
    await p.locator('.slider input').nth(0).fill('28');
    await p.locator('.slider input').nth(1).fill('2.2');
    await p.keyboard.press('Escape');
    await center(4);
    const g = await geometry(p);
    await p.screenshot({ path: path.join(OUT, 'pc-28px.png') });
    await p.click('button[aria-label="설정"]');
    await p.locator('.slider input').nth(0).fill('21');
    await p.locator('.slider input').nth(1).fill('1.9');
    await p.keyboard.press('Escape');
    await center(4);
    const g2 = await geometry(p);
    return `28px: ${fmt(g)} / 되돌림: ${fmt(g2)}`;
  });
  await check('브라우저 크기 1440 → 1180 → 1024 → 1440', async () => {
    const out = [];
    for (const w of [1180, 1024, 1440]) {
      await p.setViewportSize({ width: w, height: 900 });
      await center(4);
      const g = await geometry(p);
      if (w === 1024) await p.screenshot({ path: path.join(OUT, 'pc-1024.png') });
      out.push(`${w}: (${Math.round(g.x1)}→${Math.round(g.x2)})`);
    }
    return out.join(' · ');
  });
  await check('좌우 패널 너비 변경 (끌기)', async () => {
    const out = [];
    for (const [sel, d] of [['.rx-resizer.right', -90], ['.rx-resizer.left', 60]]) {
      const r = await p.locator(sel).boundingBox();
      await p.mouse.move(r.x + r.width / 2, r.y + 300);
      await p.mouse.down();
      await p.mouse.move(r.x + r.width / 2 + d, r.y + 300, { steps: 6 });
      await p.mouse.up();
      await settle(p);
      const g = await geometry(p);
      out.push(`${sel.includes('right') ? '편집기' : '목록'} ${d > 0 ? '+' : ''}${d}: ${Math.round(g.x1)}→${Math.round(g.x2)}`);
    }
    return out.join(' · ');
  });
  await check('본문 스크롤: 위로 일부 잘린 상태 → 보이는 괄호의 가운데에서 출발', async () => {
    const a = await geometry(p);
    const box = await p.locator('#v3').boundingBox();
    await p.evaluate((dy) => window.scrollBy(0, dy), box.y - 60 + 40);
    await settle(p);
    const g = await geometry(p);
    assert(Math.abs(g.y1 - a.y1) > 10, '스크롤 뒤 갱신 안 됨');
    return `${fmt(g)}`;
  });
  await center(4);
  for (const t of ['white', 'sepia', 'sage', 'dark']) {
    await check(`읽기 테마 ${t}: 위치 그대로 · 곡선 색은 테마 --curve`, async () => {
      const a = await geometry(p);
      await p.click('button[aria-label="설정"]');
      await p.click(`.theme-opt[data-theme-id="${t}"]`);
      await p.waitForFunction((t) => document.documentElement.dataset.theme === t, t);
      await p.keyboard.press('Escape');
      await settle(p);
      const g = await geometry(p);
      assert(Math.abs(g.x1 - a.x1) < 0.5 && Math.abs(g.y1 - a.y1) < 0.5, '위치 바뀜');
      if (t === 'dark') await p.screenshot({ path: path.join(OUT, 'pc-dark.png') });
      return `stroke ${g.stroke} (--curve ${g.curveVar})`;
    });
  }
  await check('연결 범위가 화면 밖이면 곡선 · 괄호를 그리지 않고 원래 왼쪽 막대로', async () => {
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await settle(p);
    const r = await p.evaluate(() => ({ svg: !!document.querySelector('.curve-overlay'), on: document.querySelector('.chapter').classList.contains('curve-on') }));
    assert(!r.svg && !r.on, JSON.stringify(r));
    return '곡선 · 괄호 숨김, 막대 원래대로';
  });
  await ctx.close();

  console.log('\n[휴대폰 · 태블릿 — 기존 정책: 곡선 없음]');
  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['태블릿 820', { viewport: { width: 820, height: 1180 } }]]) {
    const c = await browser.newContext(opt);
    const m = await c.newPage();
    cur = m;
    m.on('pageerror', (e) => errors.push(e.message));
    await m.goto(URL);
    await m.waitForSelector('.verse');
    await seed(m);
    await m.reload();
    await m.waitForSelector('.verse');
    await check(`${name}: 연구 모드에서 곡선 · 괄호 그리지 않음 (기존 그대로)`, async () => {
      await m.click('.mode-btn[data-mode="study"]');
      await settle(m, 800);
      const r = await m.evaluate(() => ({ svg: document.querySelectorAll('.curve-overlay').length, on: !!document.querySelector('.chapter.curve-on'), ov: document.documentElement.scrollWidth - innerWidth }));
      assert(!r.svg && !r.on && r.ov <= 0, JSON.stringify(r));
      return '곡선 0 · 넘침 0';
    });
    await c.close();
  }

  await browser.close();
  if (errors.length) console.log('\n페이지 오류:', errors);
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} 통과${errors.length ? ` · 페이지 오류 ${errors.length}` : ''}`);
  process.exit(bad || errors.length ? 1 : 0);
})();
