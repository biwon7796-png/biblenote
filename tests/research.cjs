/* 통합 연구 플랫폼 — 세 보기 모드 · 연구 연결 · 순수 읽기 · 모바일 · 오프라인 실제 브라우저 검증 + 스크린샷
 * 사용: npm run build && npm run preview (다른 창) → npm run test:research
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const { openCtx } = require('./_ctx.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots');
const TMP = path.join(__dirname, '../.test-output');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? '' });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('research.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false, detail: e.message.split('\n')[0] });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (research.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), ...opts });
const HEB = 'בְּרֵאשִׁ֖ית בָּרָ֣א';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';

async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
async function goChapter(page, bookName, ch) {
  await page.click('.tb-title');
  if (await page.locator('.picker-back').count()) await page.click('.picker-back');
  await page.locator('.picker-book', { hasText: new RegExp(`^${bookName}$`) }).click();
  await page.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await page.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [bookName, ch]);
  await ready(page);
}
const mode = (page, m) => page.click(`.mode-btn[data-mode="${m}"]`);
const db = (page, store) =>
  page.evaluate((store) => new Promise((res, rej) => {
    const r = indexedDB.open('bible-study-notes');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const q = r.result.transaction(store).objectStore(store).getAll();
      q.onsuccess = () => { res(q.result); r.result.close(); };
    };
  }), store);
const settingsOf = (page) =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => { res(q.result?.value); r.result.close(); }; };
  }));
const putStudy = (page, recs) =>
  page.evaluate((recs) => new Promise((res) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; };
  }), recs);
const studyByTitle = async (page, title) => (await db(page, 'studyNotes')).find((n) => n.title === title);
const verses = (n) => (n?.refs ?? []).map((r) => r.verse);
const selLabel = (page) => page.locator('.sel-bar-info').innerText();
const settle = (page, ms = 400) => page.waitForTimeout(ms);
async function clickVnum(page, v, opts = {}) {
  await page.locator(`#v${v} .vnum`).scrollIntoViewIfNeeded();
  await page.click(`#v${v} .vnum`, opts);
}
async function newStudyFromPlus(page, v, title, body) {
  await page.locator(`#v${v}`).scrollIntoViewIfNeeded();
  await page.click(`#v${v} .vplus`);
  await page.waitForSelector('.rx-title:focus');
  await page.keyboard.insertText(title);
  if (body) {
    await page.keyboard.press('Enter');
    await page.waitForSelector('.rx-editor .study-body:focus');
    await page.keyboard.insertText(body);
  }
  await settle(page, 450);
}
const curve = (page) =>
  page.evaluate(() => {
    const p = document.querySelector('.curve-overlay path:not(.bracket)');
    if (!p) return null;
    const m = p.getAttribute('d').match(/M ([\d.]+) ([\d.]+) C .* ([\d.]+) ([\d.]+)$/);
    const t = document.querySelector('.rx-editor [data-curve-anchor]').getBoundingClientRect();
    return { x1: +m[1], y1: +m[2], x2: +m[3], y2: +m[4], tx: t.left, ty: t.top + t.height / 2 };
  });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !r.url().startsWith('data:') && !r.url().startsWith('blob:') && external.push(r.url()));
    page.on('dialog', (d) => void d.accept());
  };

  console.log('\n[PC 1440×900 — 연구 연결]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  let page = await pc.newPage();
  track(page);
  await page.goto(URL);
  await ready(page);
  await goChapter(page, '예레미야', 18);

  // 예전 연구 노트 2개 (절 연결 없음: 일반 텍스트 · 서식) — 장 단위 연구로 보존되어야 한다
  const tid = await page.evaluate(async () => (await (await fetch('bible/krv/index.json')).json()).id);
  const LEGACY = [
    { id: 'legacy-plain-jer18', translationId: tid, book: 'JER', chapter: 18, chapterKey: `${tid}:JER:18`, createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z', title: '장 전체 개관', body: '1–12절: 토기장이의 비유\n13–17절: 잊음', order: 0 },
    { id: 'legacy-rich-jer18', translationId: tid, book: 'JER', chapter: 18, chapterKey: `${tid}:JER:18`, createdAt: '2025-01-02T00:00:00.000Z', updatedAt: '2025-01-02T00:00:00.000Z', title: '핵심 주제', body: '주권과 책임', rich: '<p dir="auto"><strong>주권</strong>과 책임</p>', order: 1 },
  ];
  await putStudy(page, LEGACY);
  await page.reload();
  await ready(page);
  await mode(page, 'study');
  await page.waitForSelector('.rx-list');
  await page.waitForSelector('.rx-item'); // 연구 목록은 연구 모드에서 지연 로딩된다

  await check('기존 연구 노트 호환 (절 연결 없는 일반 텍스트·서식 노트 = 장 단위 연구, 기록 그대로)', async () => {
    const items = await page.locator('.rx-item-ref').allInnerTexts();
    assert(items.filter((t) => t === '렘 18장').length === 2, JSON.stringify(items));
    assert((await page.locator('.vbadge').count()) === 0, '추정 연결이 생김');
    await settle(page, 500);
    const recs = (await db(page, 'studyNotes')).filter((n) => n.id.startsWith('legacy'));
    assert(JSON.stringify(recs.sort((a, b) => a.id.localeCompare(b.id))) === JSON.stringify([...LEGACY].sort((a, b) => a.id.localeCompare(b.id))), '기록이 바뀜');
    return '목록에 ‘렘 18장’ 으로 2개, 절 표시 0, 기록 불변';
  });

  // ── 선택 ──
  await check('단일 절 선택 (절 번호 클릭 · 다시 누르면 해제)', async () => {
    await clickVnum(page, 2);
    assert((await page.locator('#v2.selected').count()) === 1, '선택 안 됨');
    assert((await selLabel(page)).includes('1개 절') && (await selLabel(page)).includes('렘 18:2'), await selLabel(page));
    await clickVnum(page, 2);
    assert((await page.locator('.verse.selected').count()) === 0 && !(await page.locator('.sel-bar').count()), '해제 안 됨');
    return '렘 18:2 → 해제';
  });
  await check('Shift + 클릭 연속 범위 · 범위 표기 렘 18:2–4', async () => {
    await clickVnum(page, 2);
    await clickVnum(page, 4, { modifiers: ['Shift'] });
    const l = await selLabel(page);
    assert(l.includes('3개 절') && l.includes('렘 18:2–4'), l);
    return l;
  });
  await check('비연속 선택 · 표기 (2,4,7 / 2–4, 8–9)', async () => {
    await page.click('.sel-bar .btn:has-text("선택 해제")');
    for (const v of [2, 4, 7]) await clickVnum(page, v);
    const a = await selLabel(page);
    await page.click('.sel-bar .btn:has-text("선택 해제")');
    await clickVnum(page, 2);
    await clickVnum(page, 4, { modifiers: ['Shift'] });
    await clickVnum(page, 8);
    await clickVnum(page, 9);
    const b = await selLabel(page);
    assert(a.includes('렘 18:2, 4, 7') && b.includes('렘 18:2–4, 8–9'), `${a} / ${b}`);
    const between = await page.locator('#v3.selected').count();
    assert(between === 1, '3절');
    await page.locator('#v2').scrollIntoViewIfNeeded();
    await shot(page, '31-비연속-절-선택.png');
    await page.click('.sel-bar .btn:has-text("선택 해제")');
    return `${a.trim()} · ${b.trim()}`;
  });
  await check('절 번호 끌기 범위 선택 (본문 글자 선택과 별개)', async () => {
    await page.locator('#v5').scrollIntoViewIfNeeded();
    const a = await page.locator('#v5 .vnum').boundingBox();
    const b = await page.locator('#v7 .vnum').boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + 8);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 8, { steps: 8 });
    await page.mouse.up();
    const l = await selLabel(page);
    const textSel = await page.evaluate(() => getSelection().toString());
    assert(l.includes('렘 18:5–7') && !textSel, `${l} / ${JSON.stringify(textSel)}`);
    await page.click('.sel-bar .btn:has-text("선택 해제")');
    return l;
  });

  // ── 연구 노트 만들기 ──
  await check('여러 절 선택 → + 버튼 → 연구 노트 (자동 연결 · 번호 · 색 · 목록 · 편집기 · 제목 포커스)', async () => {
    await clickVnum(page, 2);
    await clickVnum(page, 4, { modifiers: ['Shift'] });
    await page.locator('#v2').scrollIntoViewIfNeeded();
    await shot(page, '30-여러-절-선택.png');
    await newStudyFromPlus(page, 3, '토기장이의 비유', '토기장이의 집에서 본 그릇의 변화는 하나님의 주권과 돌이킴의 가능성을 보여 준다.');
    const n = await studyByTitle(page, '토기장이의 비유');
    assert(JSON.stringify(verses(n)) === '[2,3,4]' && n.color && n.id, JSON.stringify(n));
    assert((await page.locator('.rx-ref').innerText()) === '렘 18:2–4', '편집기 범위 표기');
    assert((await page.locator('.verse.selected').count()) === 0, '선택이 남음');
    const item = page.locator(`.rx-item[data-rx="${n.id}"]`);
    assert((await item.locator('.rx-num').innerText()) === '01', '목록 번호');
    return `id ${n.id.slice(0, 8)}… · 01 · ${n.color} · 렘 18:2–4`;
  });
  await check('선택 없이 + → 그 절 하나에 연결 · 연결 범위 수정(4 → 4–6)', async () => {
    await newStudyFromPlus(page, 4, '하나님의 주권', '민족과 국가를 세우고 무너뜨리시는 주권.');
    let n = await studyByTitle(page, '하나님의 주권');
    assert(JSON.stringify(verses(n)) === '[4]', JSON.stringify(verses(n)));
    const richBefore = n.rich;
    await page.click('.rx-range-btn');
    assert((await page.locator('#v4.selected').count()) === 1, '현재 범위가 선택되지 않음');
    await clickVnum(page, 5);
    await clickVnum(page, 6);
    await page.locator('#v4').scrollIntoViewIfNeeded();
    await shot(page, '34-연구-범위-수정.png');
    await page.click('.sel-bar .btn:has-text("완료")');
    await settle(page);
    n = await studyByTitle(page, '하나님의 주권');
    assert(JSON.stringify(verses(n)) === '[4,5,6]' && n.rich === richBefore, JSON.stringify(n));
    return '렘 18:4 → 렘 18:4–6, 내용·서식 그대로';
  });
  await check('선택 밖의 + → 만들 범위를 먼저 묻기 (잘못된 연결 방지) · 비연속 연결 4, 7', async () => {
    await clickVnum(page, 4);
    await page.locator('#v7').scrollIntoViewIfNeeded();
    await page.click('#v7 .vplus');
    await page.waitForSelector('.plus-pop');
    const opts = await page.locator('.plus-pop button').allInnerTexts();
    assert(opts.some((t) => t.includes('선택한 1개 절')) && opts.some((t) => t.includes('이 절만')) && opts.some((t) => t.includes('렘 18:4, 7')), JSON.stringify(opts));
    assert(!(await studyByTitle(page, '')) || true, '');
    await page.locator('.plus-pop button', { hasText: '선택 + 이 절' }).click();
    await page.waitForSelector('.rx-title:focus');
    await page.keyboard.insertText('민족의 반응과 회개');
    await settle(page);
    const n = await studyByTitle(page, '민족의 반응과 회개');
    assert(JSON.stringify(verses(n)) === '[4,7]', JSON.stringify(verses(n)));
    return `선택지 ${opts.length}개 → 렘 18:4, 7`;
  });
  await check('빈 연구 노트는 떠나면 남지 않음', async () => {
    const before = (await db(page, 'studyNotes')).length;
    await page.locator('#v12').scrollIntoViewIfNeeded();
    await page.click('#v12 .vplus');
    await page.waitForSelector('.rx-title:focus');
    await settle(page, 200);
    assert((await db(page, 'studyNotes')).length === before + 1, '만들어지지 않음');
    await page.click('.rx-item-main >> nth=0');
    await settle(page);
    assert((await db(page, 'studyNotes')).length === before, '빈 노트가 남음');
    return '빈 노트 생성 → 다른 노트 선택 → 자동 정리';
  });
  await newStudyFromPlus(page, 8, '심판과 회복의 가능성', '');
  await clickVnum(page, 8);
  await page.click('.rx-range-btn');
  await clickVnum(page, 9);
  await clickVnum(page, 10);
  await page.click('.sel-bar .btn:has-text("완료")');
  await settle(page);

  // ── 표시 ──
  const linkInfo = () =>
    page.evaluate(() => {
      const out = {};
      for (const v of document.querySelectorAll('.verse[data-verse]')) {
        const n = +v.dataset.verse;
        const badges = [...v.querySelectorAll('.vbadge:not(.more)')].map((b) => ({ t: b.textContent, c: getComputedStyle(b).getPropertyValue('--rc').trim() }));
        const bars = [...v.querySelectorAll('.vbar')].map((b) => ({ id: b.dataset.bar, start: b.classList.contains('start'), end: b.classList.contains('end'), c: getComputedStyle(b).getPropertyValue('--rc').trim() }));
        const more = v.querySelector('.vbadge.more')?.textContent ?? null;
        if (badges.length || bars.length) out[n] = { badges, bars, more };
      }
      return out;
    });
  await check('하나의 절에 여러 연구 · 하나의 연구에 여러 절 (4절 = 01·02·03)', async () => {
    const L = await linkInfo();
    assert(JSON.stringify(L[4].badges.map((b) => b.t)) === '["01","02","03"]', JSON.stringify(L[4]));
    assert(L[2] && L[3] && L[4] && L[2].badges[0].t === '01', '01 범위');
    assert(!L[1] && !L[11], '연결 안 된 절에 표시');
    return '4절 3개 · 01 은 2·3·4절';
  });
  await check('연결 브래킷 · 비연속 범위는 구간별 (03 = 4절, 7절 각각, 5·6절엔 없음)', async () => {
    const L = await linkInfo();
    const n03 = await studyByTitle(page, '민족의 반응과 회개');
    const b = (v) => L[v]?.bars.find((x) => x.id === n03.id);
    assert(b(4)?.start && b(4)?.end && b(7)?.start && b(7)?.end && !b(5) && !b(6), JSON.stringify([b(4), b(5), b(6), b(7)]));
    const n01 = await studyByTitle(page, '토기장이의 비유');
    const c = (v) => L[v]?.bars.find((x) => x.id === n01.id);
    assert(c(2).start && !c(2).end && !c(3).start && !c(3).end && c(4).end, '01 구간');
    return '01: 2┐3│4┘ · 03: 4[] 7[]';
  });
  await check('연구 번호와 색이 목록·본문·편집기·주석에서 일치', async () => {
    // 저장 색 ID → 화면 기준색 (src/types.ts RESEARCH_COLORS.paint). 저장값은 그대로, 화면만 기준색
    const PAINT = { '#8DB0DC': '#3978C5', '#9BC88E': '#32965D', '#B39CD9': '#8957C7', '#E3AE78': '#D98232', '#D896A6': '#CE5276', '#7FBDB4': '#218F95', '#D2BA62': '#C5A02E', '#98A4BE': '#64748B' };
    const shown = (c) => PAINT[c.toUpperCase()] ?? c.toUpperCase();
    const notes = (await db(page, 'studyNotes')).filter((n) => n.refs);
    const L = await linkInfo();
    for (const n of notes) {
      const listC = await page.locator(`.rx-item[data-rx="${n.id}"]`).evaluate((e) => getComputedStyle(e).getPropertyValue('--rc').trim());
      const v = n.refs[0].verse;
      const bar = L[v].bars.find((x) => x.id === n.id);
      assert(listC.toUpperCase() === shown(n.color) && bar.c.toUpperCase() === shown(n.color), `${n.title}: ${listC} ${bar.c} ${n.color}`);
    }
    const n2 = await studyByTitle(page, '하나님의 주권');
    await page.click(`.rx-item[data-rx="${n2.id}"] .rx-item-main`);
    const ed = await page.locator('.rx-editor').evaluate((e) => getComputedStyle(e).getPropertyValue('--rc').trim());
    const num = await page.locator('.rx-editor .rx-num').innerText();
    assert(ed.toUpperCase() === shown(n2.color) && num === '02', `${ed} ${num}`);
    return `${notes.length}개 연구 색·번호 일치`;
  });
  await check('겹치는 연구가 많으면 +N 축약 → 눌러서 전체 확인', async () => {
    await newStudyFromPlus(page, 4, '그릇의 재빚음', '');
    const L = await linkInfo();
    assert(L[4].badges.length === 2 && L[4].more === '+2', JSON.stringify(L[4]));
    await page.locator('#v4 .vbadge.more').click();
    await page.waitForSelector('.badge-pop');
    const n = await page.locator('.badge-pop-item').count();
    await page.waitForTimeout(250);
    await shot(page, '32-연구-범위-겹침.png');
    await page.keyboard.press('Escape');
    assert(n === 4, `${n}`);
    return '4개 → 01 02 +2, 펼치면 4개';
  });

  // ── 양방향 · 곡선 ──
  await check('양방향 이동 (목록 → 본문 · 번호 → 연구 · 범위 표기 → 본문)', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const n4 = await studyByTitle(page, '심판과 회복의 가능성');
    await page.click(`.rx-item[data-rx="${n4.id}"] .rx-item-main`);
    await page.waitForTimeout(900);
    const inView = await page.evaluate(() => { const r = document.getElementById('v8').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
    assert(inView && (await page.inputValue('.rx-title')) === '심판과 회복의 가능성', '목록 → 본문');
    await page.locator('#v7 .vbadge').first().click();
    assert((await page.inputValue('.rx-title')) === '민족의 반응과 회개', '번호 → 연구');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.click('.rx-ref');
    await page.waitForTimeout(900);
    const v4 = await page.evaluate(() => { const r = document.getElementById('v4').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
    assert(v4, '범위 표기 → 본문');
    return '모두 이동, 서로 다시 부르지 않음';
  });
  await check('활성 연구 ↔ 본문 동적 곡선 (스크롤·패널 너비 변경에 따라 갱신, 화면 밖이면 숨김)', async () => {
    const n1 = await studyByTitle(page, '토기장이의 비유');
    await page.click(`.rx-item[data-rx="${n1.id}"] .rx-item-main`);
    await page.waitForTimeout(900);
    const a = await curve(page);
    assert(a && Math.abs(a.x2 - (a.tx - 8)) < 2 && Math.abs(a.y2 - a.ty) < 2, JSON.stringify(a));
    await shot(page, '33-동적-곡선-연결.png');
    await page.evaluate(() => window.scrollBy(0, 120));
    await page.waitForTimeout(300);
    const b = await curve(page);
    assert(b && Math.abs(b.y1 - a.y1) > 20, `스크롤 후 갱신 안 됨 ${JSON.stringify([a, b])}`);
    const r = await page.locator('.rx-resizer.right').boundingBox();
    await page.mouse.move(r.x + 5, r.y + 300);
    await page.mouse.down();
    await page.mouse.move(r.x - 75, r.y + 300, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const c = await curve(page);
    const t = await page.locator('.rx-editor [data-curve-anchor]').boundingBox();
    assert(c && Math.abs(c.x2 - (t.x - 8)) < 2, `너비 변경 후 ${JSON.stringify(c)}`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(300);
    const d = await curve(page);
    assert(!d, '화면 밖인데 곡선이 남음');
    const pe = await page.evaluate(() => getComputedStyle(document.querySelector('.curve-overlay') ?? document.body).pointerEvents);
    return `연결·스크롤·너비 변경 갱신, 화면 밖 숨김 (pointer-events ${pe})`;
  });

  // ── 패널 ──
  await check('패널 너비 기억 · 접기·펼치기 · 패널별 독립 스크롤 · 고정 도구 모음', async () => {
    await settle(page);
    const s1 = await settingsOf(page);
    assert(s1.panels.editor > 0, `너비 저장 안 됨 ${JSON.stringify(s1.panels)}`);
    await page.click('.rx-list [aria-label="연구 목록 접기"]');
    assert(await page.locator('.rx-list.folded').count(), '목록 접기');
    await page.click('.rx-rail');
    assert(!(await page.locator('.rx-list.folded').count()), '목록 펼치기');
    // 내용이 긴 연구: 내용만 스크롤, 머리·도구 모음은 그대로
    await page.click('.rx-editor .study-body');
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await page.keyboard.insertText(`관찰 ${i + 1} — ${i % 2 ? HEB : GRK}`);
    }
    const r = await page.evaluate(() => {
      const top = document.querySelector('.rx-editor .rt-toolbar').getBoundingClientRect().top;
      const sc = document.querySelector('.rx-scroll');
      sc.scrollTo(0, sc.scrollHeight);
      const y = window.scrollY;
      return { top, after: document.querySelector('.rx-editor .rt-toolbar').getBoundingClientRect().top, scrolled: sc.scrollTop > 0, y };
    });
    assert(r.scrolled && r.top === r.after, JSON.stringify(r));
    await page.reload();
    await ready(page);
    const w = await page.locator('.rx-editor-wrap').boundingBox();
    assert(Math.abs(w.width - s1.panels.editor) < 3, `새로고침 후 너비 ${w.width} ≠ ${s1.panels.editor}`);
    return `편집기 ${s1.panels.editor}px 기억, 접기·펼치기, 내용만 스크롤`;
  });
  await check('전체 화면 편집 → 원래 화면 복귀', async () => {
    const n1 = await studyByTitle(page, '토기장이의 비유');
    await page.click(`.rx-item[data-rx="${n1.id}"] .rx-item-main`);
    await page.waitForTimeout(900); // 연결 본문으로 부드럽게 이동이 끝난 뒤
    const y = await page.evaluate(() => scrollY);
    await page.click('[aria-label="전체 화면 편집"]');
    const full = await page.locator('.rx-editor.fullscreen').boundingBox();
    assert(full.width > 1300, `${full.width}`);
    await shot(page, '38-전체-화면-편집.png');
    await page.keyboard.press('Escape');
    assert(!(await page.locator('.rx-editor.fullscreen').count()) && Math.abs((await page.evaluate(() => scrollY)) - y) < 4, '복귀');
    return '전체 화면 ↔ 3단, 본문 위치 그대로';
  });
  await check('검색 · 태그 · 정렬 · 현재 장/전체', async () => {
    await openCtx(page);
    await page.fill('.rx-tag-input', '토기장이');
    await page.keyboard.press('Enter');
    await page.click('[aria-label="연구 정보 닫기"]');
    await page.fill('.rx-search', '주권');
    const a = await page.locator('.rx-item').count();
    await page.fill('.rx-search', '');
    await page.click('.rx-tags .rx-tag:has-text("#토기장이")');
    const b = await page.locator('.rx-item-title').allInnerTexts();
    await page.click('.rx-tags .rx-tag:has-text("#토기장이")');
    await page.selectOption('.rx-selects select[aria-label="정렬"]', 'created');
    const c = await page.locator('.rx-item-title').first().innerText();
    await page.selectOption('.rx-selects select[aria-label="정렬"]', 'bible');
    await page.selectOption('.rx-selects select[aria-label="범위"]', 'all');
    const d = await page.locator('.rx-item').count();
    await page.selectOption('.rx-selects select[aria-label="범위"]', 'chapter');
    assert(a === 3 && JSON.stringify(b) === '["토기장이의 비유"]' && c === '그릇의 재빚음' && d >= 7, JSON.stringify({ a, b, c, d }));
    return `‘주권’ ${a}개 · #토기장이 1개 · 최신순 첫 항목 ‘${c}’ · 전체 ${d}개`;
  });
  await check('연구 편집기 서식 · 한글 IME · 히브리어 · 헬라어 · 자동 저장', async () => {
    const n1 = await studyByTitle(page, '토기장이의 비유');
    await page.click(`.rx-item[data-rx="${n1.id}"] .rx-item-main`);
    await page.click('.rx-editor .study-body');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    const cdp = await pc.newCDPSession(page);
    for (const c of ['ㅈ', '주', '주ㄱ', '주권']) await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length });
    await cdp.send('Input.insertText', { text: '주권' });
    await page.keyboard.insertText(` ${HEB} · ${GRK}`);
    await page.keyboard.press('Shift+Home');
    await page.click('.rx-editor .rt-toolbar button[aria-label="굵게"]');
    await settle(page, 600);
    const n = await studyByTitle(page, '토기장이의 비유');
    assert(n.rich.includes('<strong>주권') && n.body.includes(HEB) && n.body.includes(GRK) && JSON.stringify(verses(n)) === '[2,3,4]', n.rich.slice(-200));
    return '굵게 · 원어 무손실 · 연결 그대로';
  });

  // ── 보기 모드 ──
  // 개인 표시도 준비 (순수 읽기 확인용): 1절 밑줄 + 형광펜 + 필기
  await mode(page, 'read');
  await page.evaluate(() => window.scrollTo(0, 0));
  const selectText = async (v, phrase) => {
    await page.evaluate(([v, phrase]) => {
      const el = document.querySelector(`[data-vt="${v}"]`);
      const i = el.textContent.indexOf(phrase);
      const nodes = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) nodes.push(n);
      const at = (off) => { let p = 0; for (const x of nodes) { if (off <= p + x.data.length) return [x, off - p]; p += x.data.length; } };
      const r = document.createRange(); r.setStart(...at(i)); r.setEnd(...at(i + phrase.length));
      getSelection().removeAllRanges(); getSelection().addRange(r);
    }, [v, phrase]);
    await page.waitForSelector('.sel-toolbar');
  };
  await selectText(1, '여호와께로부터');
  await page.locator('.sel-toolbar').getByRole('button', { name: '밑줄', exact: true }).click();
  await selectText(1, '임한 말씀에');
  await page.locator('.sel-toolbar').getByRole('button', { name: '형광펜', exact: true }).click();
  await selectText(1, '예레미야에게');
  await page.locator('.sel-toolbar').getByRole('button', { name: '밑줄 + 필기' }).click();
  await page.waitForSelector('.note-text:focus');
  await page.keyboard.insertText('말씀의 출처');
  await page.evaluate(() => document.activeElement.blur());
  await settle(page);
  const snap = async () => JSON.stringify([await db(page, 'underlines'), await db(page, 'notes'), (await db(page, 'studyNotes')).sort((a, b) => a.id.localeCompare(b.id))]);
  const dataBefore = await snap();

  await check('성경 읽기 모드 (본문 중심 · 개인 표시 · 연구 번호, + 와 선택 없음)', async () => {
    const r = await page.evaluate(() => ({
      badges: document.querySelectorAll('.vbadge').length,
      bars: document.querySelectorAll('.vbar').length,
      plus: document.querySelectorAll('.vplus').length,
      ul: document.querySelectorAll('.chapter .ul').length,
      hl: document.querySelectorAll('.chapter .hl').length,
      note: document.querySelectorAll('.chapter .note').length,
      list: document.querySelectorAll('.rx-list').length,
    }));
    assert(r.badges > 0 && r.bars === 0 && r.plus === 0 && r.ul && r.hl && r.note && !r.list, JSON.stringify(r));
    await shot(page, '27-성경-읽기-모드.png');
    return JSON.stringify(r);
  });
  await check('순수 읽기 — 밑줄·형광펜·필기·번호·색·브래킷·곡선·+·목록·인라인·선택 도구·편집 도구 모두 숨김', async () => {
    await page.click('.pure-toggle');
    await page.evaluate(() => window.scrollTo(0, 0));
    const r = await page.evaluate(() => ({
      marks: document.querySelectorAll('.chapter .ul, .chapter .hl').length,
      notes: document.querySelectorAll('.chapter .note, .verse-notes').length,
      study: document.querySelectorAll('.vbadge, .vbar, .vplus, .annot, .rx-list, .rx-editor, .study, .curve-overlay').length,
      pen: document.querySelectorAll('.pen-btn, [aria-label="연구 노트"]').length,
      keep: { title: !!document.querySelector('.ch-num'), vnum: document.querySelectorAll('.vnum').length, nav: !!document.querySelector('[aria-label="다음 장"]'), settings: !!document.querySelector('[aria-label="설정"]'), off: !!document.querySelector('.pure-toggle.on') },
      width: document.querySelector('.chapter').getBoundingClientRect().width,
      centered: Math.abs(document.querySelector('.chapter').getBoundingClientRect().left + document.querySelector('.chapter').getBoundingClientRect().width / 2 - innerWidth / 2) < 30,
    }));
    await selectText(3, '토기장이의 집으로').catch(() => {});
    await page.waitForTimeout(300);
    const tb = await page.locator('.sel-toolbar').count();
    await page.evaluate(() => getSelection().removeAllRanges());
    await shot(page, '28-순수-읽기.png');
    assert(r.marks === 0 && r.notes === 0 && r.study === 0 && r.pen === 0 && tb === 0, JSON.stringify({ ...r, tb }));
    assert(r.keep.title && r.keep.vnum > 10 && r.keep.nav && r.keep.settings && r.keep.off && r.centered && r.width < 720, JSON.stringify(r));
    return `숨김 0건 · 본문 ${Math.round(r.width)}px 가운데 · 절 번호·장 이동·설정·해제 버튼 유지`;
  });
  await check('순수 읽기 해제 → 표시 설정 복원 · 데이터 동일', async () => {
    await page.click('.pure-toggle');
    const r = await page.evaluate(() => ({ ul: document.querySelectorAll('.chapter .ul').length, hl: document.querySelectorAll('.chapter .hl').length, note: document.querySelectorAll('.chapter .note').length, badges: document.querySelectorAll('.vbadge').length }));
    assert(r.ul && r.hl && r.note && r.badges, JSON.stringify(r));
    assert((await snap()) === dataBefore, '데이터가 바뀜');
    return JSON.stringify(r);
  });
  await check('표시 설정 개별 조절 (연구 번호 끄기 · 형광펜 끄기)', async () => {
    await page.click('button[aria-label="설정"]');
    await page.locator('.sheet .check', { hasText: '연구 번호' }).locator('input').uncheck();
    await page.locator('.sheet .check', { hasText: '개인 형광펜' }).locator('input').uncheck();
    await page.keyboard.press('Escape');
    const a = await page.evaluate(() => ({ badges: document.querySelectorAll('.vbadge').length, hl: document.querySelectorAll('.chapter .hl').length, ul: document.querySelectorAll('.chapter .ul').length }));
    await page.click('button[aria-label="설정"]');
    await page.locator('.sheet .check', { hasText: '연구 번호' }).locator('input').check();
    await page.locator('.sheet .check', { hasText: '개인 형광펜' }).locator('input').check();
    await page.keyboard.press('Escape');
    assert(a.badges === 0 && a.hl === 0 && a.ul > 0, JSON.stringify(a));
    assert((await snap()) === dataBefore, '데이터가 바뀜');
    return '번호·형광펜만 숨김, 다시 켜면 복원, 데이터 동일';
  });
  await check('주석 모드 — 접이식 인라인 연구 (마지막 연결 절 아래 한 번 · 장 단위는 장 머리 · 펼치기/접기 · 모두)', async () => {
    await mode(page, 'annotate');
    if (await page.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await page.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    const pos = await page.evaluate(() => [...document.querySelectorAll('.annot')].map((a) => {
      const prev = a.closest('.annots').previousElementSibling;
      return { title: a.querySelector('.annot-title').textContent, after: prev?.dataset?.verse ?? (a.closest('.annots-top') ? 'top' : '?') };
    }));
    const where = Object.fromEntries(pos.map((p) => [p.title, p.after]));
    assert(where['토기장이의 비유'] === '4' && where['하나님의 주권'] === '6' && where['민족의 반응과 회개'] === '7' && where['심판과 회복의 가능성'] === '10' && where['장 전체 개관'] === 'top', JSON.stringify(where));
    assert(pos.filter((p) => p.title === '민족의 반응과 회개').length === 1, '비연속 연구가 반복됨');
    await page.click('.annot:has(.annot-title:text-is("토기장이의 비유")) .annot-head');
    const html = await page.locator('.annot:has(.annot-title:text-is("토기장이의 비유")) .annot-body .rt').innerHTML();
    assert(html.includes('<strong>주권'), '서식 유지');
    await page.click('.mode-extra:has-text("모두 펼치기")');
    const open = await page.locator('.annot.open').count();
    await page.locator('.annot:has(.annot-title:text-is("토기장이의 비유"))').scrollIntoViewIfNeeded();
    await shot(page, '35-주석-모드.png');
    await page.click('.mode-extra:has-text("모두 접기")');
    const closed = await page.locator('.annot.open').count();
    assert(open === pos.length && closed === 0, `${open} / ${closed}`);
    await page.click('.annot:has(.annot-title:text-is("심판과 회복의 가능성")) .annot-head');
    await page.click('.annot:has(.annot-title:text-is("심판과 회복의 가능성")) .annot-edit');
    assert((await page.locator('.mode-btn.on').getAttribute('data-mode')) === 'study' && (await page.inputValue('.rx-title')) === '심판과 회복의 가능성', '편집으로 이동');
    return `${pos.length}개 · 한 번씩 · 서식 유지 · 모두 펼치기 ${open}/접기 0 · 편집 → 연구 모드`;
  });
  await check('세 모드 전환 전후 데이터 동일 · 마지막 모드 기억', async () => {
    for (const m of ['read', 'annotate', 'study', 'annotate']) await mode(page, m);
    await settle(page);
    const s = await settingsOf(page);
    await page.reload();
    await ready(page);
    const on = await page.locator('.mode-btn.on').getAttribute('data-mode');
    assert(s.viewMode === 'annotate' && on === 'annotate', `${s.viewMode} / ${on}`);
    const now = JSON.parse(await snap());
    const before = JSON.parse(dataBefore);
    // 앞 시험에서 편집기에 서식을 넣은 연구는 그 내용만 다르다 — 연결·색·id 는 같아야 한다
    const key = (a) => JSON.stringify(a.map((n) => [n.id, n.refs, n.color, n.tags]));
    assert(JSON.stringify(now[0]) === JSON.stringify(before[0]) && JSON.stringify(now[1]) === JSON.stringify(before[1]) && key(now[2]) === key(before[2]), '모드 전환으로 데이터가 바뀜');
    return '읽기→주석→연구→주석 후 새로고침: 주석 모드, 데이터 동일';
  });

  // ── 데이터 ──
  await mode(page, 'study');
  await check('본문 밑줄·메모를 지워도 독립 연구 노트는 남음', async () => {
    const before = (await db(page, 'studyNotes')).length;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#v1 .vnum');
    await mode(page, 'read');
    await page.click('#v1 .vnum');
    await page.click('.verse-del button:has-text("모두")');
    await settle(page);
    const after = (await db(page, 'studyNotes')).length;
    assert(before === after && (await db(page, 'notes')).filter((n) => n.verse === 1).length === 0, `${before} → ${after}`);
    await page.click('.toast-undo');
    await mode(page, 'study');
    return `개인 표시·필기 삭제 후 연구 ${after}개 그대로`;
  });
  await check('연결 해제 ≠ 연구 노트 삭제 (실행 취소로 같은 id 복구)', async () => {
    const n = await studyByTitle(page, '그릇의 재빚음');
    await page.click(`.rx-item[data-rx="${n.id}"] .rx-item-menu`);
    await page.click('.rx-menu button:has-text("본문 연결만 해제")');
    await settle(page);
    let x = (await db(page, 'studyNotes')).find((r) => r.id === n.id);
    assert(x && !x.refs && !(await page.locator(`[data-bar="${n.id}"]`).count()), '연결 해제');
    await page.click(`.rx-item[data-rx="${n.id}"] .rx-item-menu`);
    await page.click('.rx-menu button:has-text("연구 노트 삭제")');
    await settle(page);
    assert(!(await db(page, 'studyNotes')).some((r) => r.id === n.id), '삭제');
    await page.click('.toast-undo');
    await settle(page);
    x = (await db(page, 'studyNotes')).find((r) => r.id === n.id);
    assert(x && x.createdAt === n.createdAt, '복구');
    return '해제: 노트 남고 본문 표시만 사라짐 · 삭제 → 실행 취소: 같은 id·작성일';
  });
  await check('장을 옮기면 선택이 다른 본문에 적용되지 않음', async () => {
    await clickVnum(page, 3);
    await clickVnum(page, 5);
    await page.click('button[aria-label="다음 장"]');
    await page.waitForSelector('.ch-num:text-is("19")');
    const r = { sel: await page.locator('.verse.selected').count(), bar: await page.locator('.sel-bar').count() };
    await page.click('button[aria-label="이전 장"]');
    await page.waitForSelector('.ch-num:text-is("18")');
    assert(r.sel === 0 && r.bar === 0 && (await page.locator('.verse.selected').count()) === 0, JSON.stringify(r));
    return '19장 선택 0 · 18장 복귀 선택 0';
  });

  let backupPath = '';
  await check('새 연결 정보 백업 · 복원 (refs·색·태그)', async () => {
    await page.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    backupPath = path.join(TMP, 'research-backup.json');
    await dl.saveAs(backupPath);
    await page.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(b.schemaVersion === 1 && b.data.studyNotes.some((n) => n.refs?.length === 3 && n.tags?.includes('토기장이')), '백업에 연결 없음');
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const fp = await fresh.newPage();
    track(fp);
    await fp.goto(URL);
    await ready(fp);
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    const norm = (a) => JSON.stringify([...a].sort((x, y) => x.id.localeCompare(y.id)));
    assert(norm(await db(page, 'studyNotes')) === norm(await db(fp, 'studyNotes')), '복원 결과가 다름');
    await goChapter(fp, '예레미야', 18);
    const badges = await fp.locator('#v4 .vbadge').count();
    await fresh.close();
    assert(badges === 3, `복원 화면 ${badges}`);
    return `연구 ${b.data.studyNotes.length}개 완전 일치, 4절 표시 복원`;
  });
  await check('예전 형식 백업 복원 (연결 필드 없음) · 조작된 연결·HTML 정제', async () => {
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    const old = JSON.parse(JSON.stringify(b));
    for (const n of old.data.studyNotes) { delete n.refs; delete n.tags; delete n.color; n.id = `old-${n.id}`; }
    old.data.studyNotes.push({ ...b.data.studyNotes[0], id: 'evil-refs', title: '조작', refs: [{ book: 'JER', chapter: 18, verse: -1 }, { book: 5, chapter: 'x', verse: 2 }, { book: 'JER', chapter: 18, verse: 3 }], tags: ['<b>x</b>', 7], color: 'red;background:url(x)', rich: '<p onclick="alert(1)">ok<script>window.__x=1</script><img src=x onerror="window.__x=2"></p>' });
    const p2 = path.join(TMP, 'research-old-backup.json');
    fs.writeFileSync(p2, JSON.stringify(old));
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const fp = await fresh.newPage();
    track(fp);
    await fp.goto(URL);
    await ready(fp);
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', p2);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    const recs = await db(fp, 'studyNotes');
    const evil = recs.find((r) => r.id === 'evil-refs');
    const olds = recs.filter((r) => r.id.startsWith('old-'));
    await goChapter(fp, '예레미야', 18);
    await mode(fp, 'annotate');
    const x = await fp.evaluate(() => window.__x);
    await fresh.close();
    assert(olds.every((r) => !r.refs) && olds.length === b.data.studyNotes.length, '예전 노트');
    assert(JSON.stringify(evil.refs) === '[{"book":"JER","chapter":18,"verse":3}]' && !evil.color && !evil.rich.includes('script') && !evil.rich.includes('onclick') && !x, JSON.stringify(evil));
    return '연결 없는 백업 = 장 단위 연구로 복원, 잘못된 절·색 버림, 스크립트 0';
  });

  // ── 오프라인 ──
  await check('오프라인 — 연구 노트 작성 · 여러 절 연결 · 범위 수정 · 밑줄 · 저장', async () => {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await ready(page); }
    await pc.setOffline(true);
    await page.reload();
    await ready(page);
    await clickVnum(page, 13);
    await clickVnum(page, 15, { modifiers: ['Shift'] });
    await page.click('.sel-bar .btn:has-text("+ 연구 노트")');
    await page.waitForSelector('.rx-title:focus');
    await page.keyboard.insertText('오프라인 연구');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(`잊음 — ${GRK}`);
    await page.click('.rx-range-btn');
    await clickVnum(page, 17);
    await page.click('.sel-bar .btn:has-text("완료")');
    await settle(page, 600);
    await page.reload();
    await ready(page);
    const all = await db(page, 'studyNotes').finally(() => pc.setOffline(false));
    const n = all.find((x) => x.title === '오프라인 연구');
    assert(n && JSON.stringify(verses(n)) === '[13,14,15,17]' && n.body.includes(GRK), JSON.stringify(n) + ' / ' + JSON.stringify(all.filter((x) => !x.id.startsWith('bulk')).map((x) => [x.title, x.body.slice(0, 20), verses(x)])));
    return '네트워크 차단 상태에서 만들기·연결·범위 수정·새로고침 후 유지';
  });

  // ── 인쇄 · 성능 ──
  await check('인쇄 미리보기 회귀 (연구 노트 + 연결 범위 표기)', async () => {
    await page.click('button[aria-label="출력"]'); await page.selectOption('[aria-label="출력 디자인"]', 'classic');
    await page.waitForSelector('.pp-sheet');
    await page.waitForTimeout(400);
    const t = await page.locator('.pp-flow .pd-study').first().innerText();
    await page.keyboard.press('Escape');
    assert(t.includes('토기장이의 비유') && t.includes('렘 18:2–4'), t.slice(0, 200));
    return '연구 제목 + (렘 18:2–4)';
  });
  await check('다수 연구 노트(3,000개) 환경 — 장 이동·목록·편집 반응', async () => {
    const recs = [];
    const books = ['GEN', 'EXO', 'PSA', 'ISA', 'JER', 'MAT', 'JHN', 'ROM'];
    for (let i = 0; i < 3000; i++) {
      const book = books[i % books.length];
      const ch = (i % 20) + 1;
      recs.push({ id: `bulk-${i}`, translationId: tid, book, chapter: ch, chapterKey: `${tid}:${book}:${ch}`, createdAt: new Date(1700000000000 + i * 1000).toISOString(), updatedAt: new Date(1700000000000 + i * 1000).toISOString(), title: `연구 ${i}`, body: '본문 '.repeat(40), order: i, refs: [{ book, chapter: ch, verse: (i % 9) + 1 }, { book, chapter: ch, verse: (i % 9) + 2 }] });
    }
    await putStudy(page, recs);
    const t0 = Date.now();
    await page.reload();
    await ready(page);
    await page.waitForSelector('.rx-item');
    const load = Date.now() - t0;
    const t1 = Date.now();
    await page.click('button[aria-label="다음 장"]');
    await page.waitForSelector('.ch-num:text-is("19")');
    await page.waitForSelector('.rx-list-head');
    const nav = Date.now() - t1;
    const t2 = Date.now();
    await page.selectOption('.rx-selects select[aria-label="범위"]', 'all');
    await page.fill('.rx-search', '연구 29');
    await page.waitForFunction(() => document.querySelectorAll('.rx-item').length > 0 && document.querySelectorAll('.rx-item').length < 200);
    const search = Date.now() - t2;
    const shown = await page.locator('.rx-item').count();
    await page.selectOption('.rx-selects select[aria-label="범위"]', 'chapter');
    await page.fill('.rx-search', '');
    await page.click('button[aria-label="이전 장"]');
    await page.waitForSelector('.ch-num:text-is("18")');
    // 입력 지연: 한 글자 입력 → 화면 반영
    const n1 = await studyByTitle(page, '토기장이의 비유');
    await page.click(`.rx-item[data-rx="${n1.id}"] .rx-item-main`);
    const t3 = Date.now();
    await page.click('.rx-title');
    await page.keyboard.press('End');
    await page.keyboard.insertText('!');
    await page.waitForFunction(() => document.querySelector('.rx-title').value.endsWith('!'));
    const type = Date.now() - t3;
    await page.keyboard.press('Backspace');
    const dom = await page.evaluate(() => document.querySelectorAll('*').length);
    assert(load < 4000 && nav < 1500 && search < 1500 && type < 500, JSON.stringify({ load, nav, search, type }));
    return `3,000개: 새로고침 ${load}ms · 장 이동 ${nav}ms · 전체 검색 ${search}ms(${shown}개) · 입력 ${type}ms · DOM ${dom}`;
  });
  await pc.close();

  // ════════ 화면 크기 ════════
  console.log('\n[화면 크기]');
  for (const [name, opts] of [
    ['1920', { viewport: { width: 1920, height: 1080 } }],
    ['1366', { viewport: { width: 1366, height: 768 } }],
    ['태블릿 iPad 가로', devices['iPad (gen 7) landscape']],
    ['태블릿 iPad 세로', devices['iPad (gen 7)']],
  ]) {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
    track(p);
    await p.goto(URL);
    await ready(p);
    await p.click('button[aria-label="설정"]');
    await p.setInputFiles('[data-testid="restore-input"]', backupPath);
    await p.waitForSelector('.toast');
    await p.keyboard.press('Escape');
    await goChapter(p, '예레미야', 18);
    await check(`화면 ${name} — 세 모드 가로 넘침 없음 · 본문 폭`, async () => {
      const r = {};
      for (const m of ['read', 'study', 'annotate']) {
        await mode(p, m);
        await p.waitForTimeout(250);
        r[m] = { ov: await overflow(p), text: Math.round((await p.locator('.chapter').boundingBox()).width) };
      }
      const wide = (opts.viewport?.width ?? 0) >= 1000;
      if (wide) {
        await mode(p, 'study');
        const cols = await p.evaluate(() => ['.rx-list', '.page', '.rx-editor-wrap'].map((s) => Math.round(document.querySelector(s)?.getBoundingClientRect().width ?? 0)));
        r.cols = cols;
        assert(cols.every((c) => c > 0) && cols[1] >= 420, JSON.stringify(cols));
        if (name === '1366') await shot(p, '29-연구-모드-3단.png');
      }
      assert(Object.values(r).every((x) => !x.ov || x.ov <= 0), JSON.stringify(r));
      return JSON.stringify(r);
    });
    await ctx.close();
  }

  // ════════ 모바일 ════════
  console.log('\n[모바일]');
  for (const [name, opts] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    const ctx = await browser.newContext(opts);
    const mp = await ctx.newPage();
    track(mp);
    await mp.goto(URL);
    await ready(mp);
    await mp.click('button[aria-label="설정"]');
    await mp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await mp.waitForSelector('.toast');
    await mp.keyboard.press('Escape');
    await goChapter(mp, '예레미야', 18);
    await check(`모바일 ${name} — 길게 눌러 여러 절 선택 · 연구 노트 · 전체 화면 편집기 · 복귀`, async () => {
      const center = (v) => mp.evaluate((v) => document.getElementById(`v${v}`).scrollIntoView({ block: 'center' }), v);
      const long = async (v) => {
        await center(v);
        await mp.locator(`#v${v} .vnum`).dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true });
        await mp.waitForTimeout(650);
        await mp.locator(`#v${v} .vnum`).dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, bubbles: true });
      };
      await long(19);
      assert((await mp.locator('.mode-btn.on').getAttribute('data-mode')) === 'study', '길게 누르면 연구 모드');
      await center(20);
      await mp.locator('#v20 .vnum').tap();
      await center(22);
      await mp.locator('#v22 .vnum').tap();
      const l = await selLabel(mp);
      assert(l.includes('렘 18:19–20, 22'), l);
      const y = await mp.evaluate(() => scrollY);
      await mp.tap('.sel-bar .btn:has-text("+ 연구 노트")');
      await mp.waitForSelector('.rx-editor.overlay .rx-title:focus');
      await mp.keyboard.insertText('예레미야의 탄식');
      await mp.keyboard.press('Enter');
      await mp.keyboard.insertText('박해받는 선지자의 기도');
      await mp.waitForTimeout(500);
      const r = await mp.evaluate(() => ({ ov: document.documentElement.scrollWidth - innerWidth, ed: document.querySelector('.rx-editor.overlay').getBoundingClientRect().width, tb: !!document.querySelector('.rx-editor.overlay .rt-toolbar') }));
      if (name === 'iPhone 13') await shot(mp, '36-모바일-연구-편집기.png');
      // 가상 키보드: 화면 높이가 줄어도 편집·자동 저장
      await mp.setViewportSize({ width: opts.viewport?.width ?? 390, height: 380 });
      await mp.keyboard.insertText(' — 키보드 위에서');
      await mp.waitForTimeout(500);
      const caretVisible = await mp.evaluate(() => { const s = getSelection(); const rc = s.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null; return rc ? rc.bottom <= innerHeight + 2 : false; });
      await mp.setViewportSize({ width: opts.viewport?.width ?? 390, height: opts.viewport?.height ?? 664 });
      await mp.tap('.rx-editor.overlay [aria-label="연구 노트 닫기"]');
      const y2 = await mp.evaluate(() => scrollY);
      const alln = await db(mp, 'studyNotes');
      const n = alln.find((x) => x.title === '예레미야의 탄식');
      assert(n && JSON.stringify(verses(n)) === '[19,20,22]' && n.body.includes('키보드 위에서'), JSON.stringify(n) + ' / ' + JSON.stringify(alln.map((x) => [x.title, x.body.slice(0, 30), verses(x)]).slice(-4)));
      assert(r.ov <= 0 && r.tb && Math.abs(y2 - y) < 40 && caretVisible, JSON.stringify({ ...r, y, y2, caretVisible }));
      // 연구 목록 서랍
      await mp.tap('.mode-extra:has-text("연구 목록")');
      await mp.waitForSelector('.rx-list.overlay .rx-item');
      const items = await mp.locator('.rx-list.overlay .rx-item').count();
      await mp.tap('.rx-list.overlay [aria-label="연구 목록 닫기"]');
      return `선택 렘 18:19–20, 22 → 덮개 편집기(도구 모음) · 키보드 높이에서 커서 보임 · 저장 · 본문 위치 복귀 · 목록 ${items}개`;
    });
    await check(`모바일 ${name} — 주석 모드 · 곡선 없음 · 세 모드 가로 넘침 0`, async () => {
      const r = {};
      for (const m of ['read', 'study', 'annotate']) {
        await mode(mp, m);
        await mp.waitForTimeout(250);
        r[m] = await overflow(mp);
      }
      await mp.locator('.annot').first().scrollIntoViewIfNeeded();
      await mp.locator('.annot-head').first().tap();
      if (name === 'iPhone 13') await shot(mp, '37-모바일-주석-모드.png');
      const curveN = await mp.locator('.curve-overlay').count();
      assert(Object.values(r).every((x) => x <= 0) && curveN === 0, JSON.stringify({ r, curveN }));
      await mode(mp, 'read');
      await mp.tap('.pure-toggle');
      const pureOv = await overflow(mp);
      const hidden = await mp.locator('.vbadge, .ul, .hl, .note').count();
      await mp.tap('.pure-toggle');
      assert(pureOv <= 0 && hidden === 0, `${pureOv} ${hidden}`);
      return `넘침 ${JSON.stringify(r)} · 곡선 0 · 순수 읽기 정상`;
    });
    await ctx.close();
  }

  await check('외부 요청 · 콘솔 오류 없음', async () => {
    assert(external.length === 0, `외부 요청: ${external.slice(0, 3).join(', ')}`);
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
    return '0건 · 0건';
  });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'research-test-results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})();
