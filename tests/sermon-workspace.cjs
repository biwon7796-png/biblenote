/* 설교 개요·원고 공통 작업 환경 (BN-SERMON-WORKSPACE-UX-001) — 실제 브라우저 검증
 * 화면 구성 4가지(작성만 · 성경+작성 · 자료+작성 · 자료+성경+작성)를 개요·원고 두 탭에서 모두 바꿔 보며
 *  - 칸 배치 · 독립 스크롤 · 너비 조절 · 구성 기억(새로고침) · 집중 전 구성 기억
 *  - 바꾸는 동안 편집기를 다시 만들지 않고 입력이 저장되는지 (한글 입력 포함)
 *  - 왼쪽 자료 패널(설교 목록 · 자료함 · 개요) — 읽기 전용, 원본 열람
 *  - 원고 속 연구 카드 ✕: 원고에서만 빠지고 자료함 발췌와 원본 연구는 그대로
 * 모든 자료는 격리된 브라우저 프로필 속 가짜 자료다 (실제 사용자 자료 아님).
 * 사용: npm run build && npm run preview (다른 창) → node tests/sermon-workspace.cjs
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = process.env.SHOT_DIR || path.join(__dirname, '../.test-output/sermon-workspace');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('sermon-workspace.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(OUT, `fail-${results.length}.png`) }).catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (sermon-workspace.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const idb = (page, fn, arg) =>
  page.evaluate(
    ([src, arg]) =>
      new Promise((res, rej) => {
        const r = indexedDB.open('bible-study-notes');
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const f = new Function('db', 'arg', `return (${src})(db, arg)`);
          Promise.resolve(f(r.result, arg)).then((v) => (r.result.close(), res(v)), rej);
        };
      }),
    [fn.toString(), arg],
  );
const getAllOf = (page, store) => idb(page, (db, store) => new Promise((res) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); }), store);
const putStudies = (page, recs) => idb(page, (db, recs) => new Promise((res) => { const tx = db.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => res(); }), recs);
const putSermon = (page, v) => idb(page, (db, v) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: 'sermon:' + v.id, value: v }); tx.oncomplete = () => res(); }), v);
const sermonsOf = async (page) => (await getAllOf(page, 'meta')).filter((m) => String(m.key).startsWith('sermon:')).map((m) => m.value);
const settingsOf = async (page) => (await getAllOf(page, 'meta')).find((m) => m.key === 'settings')?.value;
const active = async (page) => {
  const id = await page.locator('[data-sermon-work]').first().getAttribute('data-sermon-work');
  return (await sermonsOf(page)).find((s) => s.id === id);
};
const until = async (page, fn, what, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`시간 초과: ${what}`);
    await page.waitForTimeout(120);
  }
};
const tab = (page, t) => page.click(`.sm-tab[data-tab="${t}"]`);
const setView = (page, v) => page.click(`.sm-work-wrap .sm-view[data-view="${v}"]`);
const ms = '.sm-ms-scroll .ProseMirror';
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
/** 칸 배치: 왼쪽 자료 · 가운데 성경 · 오른쪽 작성 — 보이는지와 너비 */
const panes = (page) =>
  page.evaluate(() => {
    const box = (sel) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return { w: Math.round(r.width), x: Math.round(r.x), shown: cs.display !== 'none' && r.width > 0, pos: cs.position };
    };
    return { side: box('.sm-side-wrap'), folded: !!document.querySelector('.sm-side-wrap.folded'), page: box('.layout > .page'), work: box('.sm-work-wrap'), focus: !!document.querySelector('.sm-work-wrap.focus'), vw: innerWidth };
  });
const expectLayout = async (page, v) => {
  const p = await panes(page);
  const ok =
    v === 'focus'
      ? p.focus && p.work.pos === 'fixed' && p.work.w >= p.vw - 2
      : v === 'two'
        ? p.folded && p.side.w <= 44 && p.page.shown && !p.focus
        : v === 'refs'
          ? !p.folded && p.side.w >= 200 && !p.page.shown && p.work.w >= p.vw - p.side.w - 4 && !p.focus
          : !p.folded && p.side.w >= 200 && p.page.shown && p.work.w >= 360 && !p.focus;
  assert(ok, `${v}: ${JSON.stringify(p)}`);
  return p;
};
const VIEWS = ['focus', 'two', 'refs', 'three'];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  cur = page;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !/^(data|blob):/.test(r.url()) && external.push(r.url()));
  page.on('dialog', (d) => void d.accept());

  console.log('\n[PC 1440×900 — 설교 작성 화면 구성]');
  await page.goto(URL);
  await ready(page);
  const tid = await page.evaluate(async () => (await (await fetch('bible/krv/index.json')).json()).id);
  const STUDY = {
    id: 't-ws', translationId: tid, book: 'JHN', chapter: 3, chapterKey: `${tid}:JHN:3`, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    title: '[테스트] 원본 연구', body: '원본 연구 전문 — 고치면 안 됨', rich: '<p dir="auto">원본 연구 <strong>전문</strong> — 고치면 안 됨</p>', order: 0, refs: [{ book: 'JHN', chapter: 3, verse: 16 }],
  };
  await putStudies(page, [STUDY]);
  await page.reload();
  await ready(page);
  await goChapter(page, '요한복음', 3);
  await page.click('.mode-btn[data-mode="sermon"]');
  await page.click('.sm-new');
  await page.waitForSelector('[data-sermon-work]');
  const base = await until(page, () => active(page), '새 설교 저장');
  const CARD = '<aside data-ref-card data-study="t-ws" data-material="m1" data-title="[테스트] 원본 연구" data-refs="요 3:16" data-text="설교용 발췌 문장" data-at="2026-02-01T00:00:00.000Z"></aside>';
  await putSermon(page, {
    ...base,
    title: '[테스트] 화면 구성 설교',
    mainRefs: [{ book: 'JHN', chapter: 3, verse: 16 }],
    message: '하나님은 세상을 이처럼 사랑하셨다',
    outline: [
      { id: 'b1', label: '서론', title: '사랑의 질문', body: '서론 개요 내용', color: '#d9a441', materialIds: ['m1'] },
      { id: 'b2', label: '본론', title: '주신 사랑', body: '본론 개요 내용', color: '#7d9a6a', materialIds: [] },
    ],
    materials: [
      { id: 'm1', type: 'study', title: '[테스트] 원본 연구', excerpt: '설교용 발췌 문장', note: '서론에서 인용', source: { kind: 'study', studyId: 't-ws', title: '[테스트] 원본 연구', refs: [{ book: 'JHN', chapter: 3, verse: 16 }], at: '2026-02-01T00:00:00.000Z' }, createdAt: '2026-02-01T00:00:00.000Z' },
      { id: 'm2', type: 'verse', title: '요 3:16', excerpt: '하나님이 세상을 이처럼 사랑하사', note: '', source: { kind: 'verse', refs: [{ book: 'JHN', chapter: 3, verse: 16 }] }, createdAt: '2026-02-01T00:00:00.000Z' },
    ],
    manuscript: { rich: '<p dir="auto">원고 첫 문단</p>' + CARD + '<p dir="auto">원고 끝 문단</p>', body: '원고 첫 문단\n원고 끝 문단' },
    updatedAt: '2030-01-01T00:00:00.000Z',
  });
  await page.reload();
  await ready(page);
  await page.waitForSelector('[data-sermon-work]');
  const studyBefore = JSON.stringify((await getAllOf(page, 'studyNotes')).find((x) => x.id === 't-ws'));

  await check('구성 단추 4개 — 개요·원고·자료함 탭 모두 같은 자리 (자료+성경+작성이 기본)', async () => {
    const got = {};
    for (const t of ['materials', 'outline', 'manuscript']) {
      await tab(page, t);
      got[t] = await page.locator('.sm-work-wrap .sm-view').evaluateAll((bs) => bs.map((b) => `${b.dataset.view}:${b.getAttribute('aria-label')}`));
    }
    assert(Object.values(got).every((g) => g.length === 4 && g.join() === got.manuscript.join()), JSON.stringify(got));
    assert((await page.locator('.sm-view.on').getAttribute('data-view')) === 'three', '기본 구성');
    await expectLayout(page, 'three');
    return got.manuscript.map((x) => x.split(':')[1]).join(' · ');
  });

  for (const t of ['outline', 'manuscript']) {
    await check(`${t === 'outline' ? '개요' : '원고'} — 4가지 구성 모두 칸 배치 확인 (작성만 · 성경+작성 · 자료+작성 · 자료+성경+작성)`, async () => {
      await tab(page, t);
      const seen = [];
      for (const v of VIEWS) {
        await setView(page, v);
        await page.waitForTimeout(80);
        const p = await expectLayout(page, v);
        seen.push(`${v} 작성 ${p.work.w}px`);
        await page.screenshot({ path: path.join(OUT, `${t}-${v}.png`) });
      }
      return seen.join(' · ');
    });
  }

  await check('원고 — 입력 직후 구성을 연달아 바꿔도 편집기가 다시 만들어지지 않고 입력이 저장됨 (한글)', async () => {
    await tab(page, 'manuscript');
    await setView(page, 'three');
    await page.waitForSelector(ms);
    await page.evaluate((sel) => (document.querySelector(sel).__keep = 'same-editor'), ms);
    await page.locator(`${ms} p`, { hasText: '원고 끝 문단' }).click();
    await page.keyboard.press('End');
    await page.keyboard.insertText(' 바꾸는 중 입력한 문장');
    for (const v of ['refs', 'focus', 'two', 'three']) await setView(page, v);
    assert((await page.evaluate((sel) => document.querySelector(sel)?.__keep, ms)) === 'same-editor', '편집기가 다시 만들어짐');
    const s = await until(page, async () => { const x = await active(page); return x.manuscript.body.includes('바꾸는 중 입력한 문장') && x; }, '원고 저장');
    assert(s.manuscript.rich.includes('원고 첫 문단') && s.manuscript.rich.includes('data-ref-card'), '기존 원고 손실');
    assert(!s.manuscript.rich.includes('ref-card-x'), '저장된 원고에 빼기 단추가 섞임');
    return '같은 편집기 · 저장됨';
  });

  await check('개요 — 핵심 메시지·구성 내용 입력 뒤 구성 전환해도 값 유지·저장 (원고와 따로 저장)', async () => {
    await tab(page, 'outline');
    const msg = page.locator('.sm-message input');
    await msg.fill('하나님은 세상을 이처럼 사랑하셨다 — 고침');
    await page.locator('.sm-block').nth(1).locator('textarea').fill('본론 개요 내용 — 고침');
    for (const v of ['focus', 'refs', 'two', 'three']) await setView(page, v);
    assert((await msg.inputValue()).endsWith('고침'), '입력 사라짐');
    const s = await until(page, async () => { const x = await active(page); return x.message.endsWith('고침') && x.outline[1].body.endsWith('고침') && x; }, '개요 저장');
    assert(!s.manuscript.body.includes('고침') && s.manuscript.body.includes('바꾸는 중 입력한 문장'), '원고와 섞임');
    return '개요·원고 독립';
  });

  await check('원고 작성 중 왼쪽에 설교 개요를 펴 두고 보기 (읽기 전용)', async () => {
    await tab(page, 'manuscript');
    await setView(page, 'refs');
    await page.click('.sm-ref-tab[data-ref-tab="outline"]');
    const box = page.locator('.sm-ref-outline');
    await box.waitFor();
    const txt = await box.innerText();
    assert(txt.includes('고침') && txt.includes('서론. 사랑의 질문') && txt.includes('본론 개요 내용'), txt);
    assert((await box.locator('input, textarea, [contenteditable="true"]').count()) === 0, '참조 패널에 입력칸');
    await page.screenshot({ path: path.join(OUT, 'manuscript-refs-outline.png') });
    return '핵심 메시지 + 구성 2개';
  });

  await check('자료함 참조 — 설교 발췌와 원본 구분 · ‘원본 열람’ 은 원본 연구를 읽기 전용으로 엶', async () => {
    await page.click('.sm-ref-tab[data-ref-tab="materials"]');
    const m1 = page.locator('.sm-ref-mat[data-ref-material="m1"]');
    await m1.waitFor();
    const t = await m1.innerText();
    assert(t.includes('설교용 발췌 문장') && t.includes('원본과 따로 저장') && t.includes('서론에서 인용'), t);
    await m1.locator('button:has-text("원본 열람")').click();
    // 플로팅 창 없이 왼쪽 패널 ‘연구 전문’ 탭에 펼쳐진다
    await page.waitForSelector('.sm-refpanel[data-ref-tab="study"] .sm-peek.inline');
    const peek = await page.locator('.sm-peek.inline').innerText();
    assert(peek.includes('원본 연구') && peek.includes('고치면 안 됨'), peek);
    assert((await page.locator('.modal-backdrop .sm-peek').count()) === 0, '플로팅 창이 열림');
    await page.screenshot({ path: path.join(OUT, 'manuscript-refs-materials-peek.png') });
    await page.click('.sm-ref-tab[data-ref-tab="materials"]');
    await page.waitForSelector('.sm-ref-mat');
    return '발췌 표시 · 원본 열람(왼쪽 패널 전문)';
  });

  await check('구성·왼쪽 패널 선택을 기억 (새로고침 뒤 자료+작성 · 자료함 그대로)', async () => {
    await until(page, async () => { const s = await settingsOf(page); return s?.sermonPanels?.view === 'refs' && s.sermonPanels.ref === 'materials'; }, '설정 저장');
    await page.reload();
    await page.waitForSelector('[data-sermon-work]');
    await page.waitForSelector('.sm-ref-mat');
    await expectLayout(page, 'refs');
    return 'view=refs · ref=materials';
  });

  await check('3단 기본 너비 30:30:40 (왼쪽 연구·개요 / 가운데 성경 / 오른쪽 작성) · 연구 목록 → 왼쪽 패널에 전문 · 탭을 바꿔도 원고 내용·커서 그대로', async () => {
    await setView(page, 'three');
    await tab(page, 'manuscript');
    const p = await expectLayout(page, 'three');
    const r = [p.side.w, p.page.w, p.work.w].map((w) => w / p.vw);
    assert(Math.abs(r[0] - 0.3) < 0.03 && Math.abs(r[1] - 0.3) < 0.03 && Math.abs(r[2] - 0.4) < 0.03, r.map((x) => x.toFixed(2)).join(':'));
    await page.click(ms);
    await page.keyboard.press('Control+End');
    await page.keyboard.type('AAA');
    await page.keyboard.press('ArrowLeft');
    await page.click('.sm-ref-tab[data-ref-tab="studies"]');
    await page.click('.sm-ref-study[data-ref-study="t-ws"]');
    await page.waitForSelector('.sm-refpanel[data-ref-tab="study"] .sm-peek.inline[data-peek-study="t-ws"]');
    assert((await page.locator('.modal-backdrop').count()) === 0, '플로팅 창이 열림');
    const full = await page.locator('.sm-peek.inline .sm-peek-body').innerText();
    await page.click('.sm-ref-tab[data-ref-tab="outline"]');
    await page.waitForSelector('.sm-refpanel[data-ref-tab="outline"]');
    await page.click('.sm-ref-tab[data-ref-tab="study"]');
    await page.waitForSelector('.sm-peek.inline[data-peek-study="t-ws"]');
    // 설교 목록은 필요할 때만 (☰)
    await page.click('.sm-ref-listbtn');
    await page.waitForSelector('.sm-refpanel[data-ref-tab="list"]');
    await page.click('.sm-ref-listbtn');
    await page.waitForSelector('.sm-refpanel[data-ref-tab="studies"]');
    await page.focus(ms);
    await page.keyboard.type('Z');
    const txt = await page.locator(ms).innerText();
    assert(txt.includes('AAZA'), `커서 위치 바뀜: …${txt.slice(-30)}`);
    await until(page, async () => (await active(page))?.manuscript?.body?.includes('AAZA'), '원고 저장');
    const independent = await page.evaluate(() => {
      const a = document.querySelector('.sm-ref-scroll');
      return a && getComputedStyle(a).overflowY === 'auto';
    });
    assert(full.includes('고치면 안 됨') && independent, `${full} / ${independent}`);
    await page.screenshot({ path: path.join(OUT, 'three-30-30-40-study-inline.png') });
    await page.click('.sm-ref-tab[data-ref-tab="materials"]');
    await setView(page, 'refs'); // 다음 시험의 출발점(자료+작성) 그대로
    return `${r.map((x) => Math.round(x * 100)).join(':')} · 전문 왼쪽 · 커서·저장 유지`;
  });

  await check('집중 보기는 이전 구성을 기억하고, 왼쪽 패널 ‹ 접기는 성경+작성으로', async () => {
    await setView(page, 'focus');
    await expectLayout(page, 'focus');
    const s = await until(page, async () => { const x = await settingsOf(page); return x?.sermonPanels?.view === 'focus' && x; }, '집중 저장');
    assert(s.sermonPanels.prev === 'refs', JSON.stringify(s.sermonPanels));
    await setView(page, 'refs');
    await page.click('.sm-ref-tabs button[aria-label="자료 패널 접기"]');
    await expectLayout(page, 'two');
    await page.click('.sm-side-wrap .rx-rail');
    await expectLayout(page, 'three');
    return 'prev=refs · 접기 → 2단 · 펼치기 → 3단';
  });

  await check('성경을 감췄다 다시 펴면 읽던 자리로 · 각 칸 독립 스크롤', async () => {
    await tab(page, 'manuscript');
    await page.waitForSelector(ms);
    await page.locator('#v30').scrollIntoViewIfNeeded();
    const y0 = await page.evaluate(() => scrollY);
    assert(y0 > 200, `읽던 자리 ${y0}`);
    await setView(page, 'refs');
    await setView(page, 'three');
    await page.waitForTimeout(100);
    const y1 = await page.evaluate(() => scrollY);
    assert(Math.abs(y1 - y0) < 6, `${y0} → ${y1}`);
    await page.click('.sm-ref-tab[data-ref-tab="outline"]');
    const ov = await page.evaluate(() => ['.sm-ref-scroll', '.sm-ms-scroll'].map((s) => getComputedStyle(document.querySelector(s)).overflowY));
    assert(ov.every((o) => o === 'auto'), JSON.stringify(ov));
    const st = await page.evaluate(() => { const side = document.querySelector('.sm-side-wrap'), work = document.querySelector('.sm-work-wrap'); return [getComputedStyle(side).position, getComputedStyle(work).position]; });
    assert(st.every((p) => p === 'sticky'), JSON.stringify(st));
    return `scrollY ${y0} → ${y1} · 자료/원고 각자 스크롤`;
  });

  await check('너비 조절 — 3단: 자료·작성 칸 / 자료+작성: 자료 칸 (작성 칸은 남은 너비)', async () => {
    await setView(page, 'three');
    const drag = async (sel, dx) => {
      const b = await page.locator(sel).boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + 200);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + dx, b.y + 200, { steps: 6 });
      await page.mouse.up();
    };
    const w0 = (await panes(page)).side.w;
    await drag('.sm-side-wrap .rx-resizer', 40);
    const w1 = (await panes(page)).side.w;
    const k0 = (await panes(page)).work.w;
    await drag('.sm-work-wrap .rx-resizer', -40);
    const k1 = (await panes(page)).work.w;
    assert(w1 - w0 >= 30 && k1 - k0 >= 30, `${w0}→${w1} · ${k0}→${k1}`);
    await setView(page, 'refs');
    assert((await page.locator('.sm-work-wrap .rx-resizer').count()) === 0, '자료+작성에서 작성 칸 조절 손잡이');
    const p = await expectLayout(page, 'refs');
    assert(Math.abs(p.side.w - w1) <= 2, `자료 칸 ${p.side.w} vs ${w1}`);
    const s = await until(page, async () => { const x = await settingsOf(page); return x?.sermonPanels?.list === w1 && x; }, '너비 저장');
    return `자료 ${w0}→${w1}px · 작성 ${k0}→${k1}px (저장 ${s.sermonPanels.list}px)`;
  });

  await check('원고 속 연구 카드 ✕ — 원고에서만 빠짐 · 자료함 발췌·원본 연구 그대로 · 열람 창 안 열림', async () => {
    await setView(page, 'three');
    await tab(page, 'manuscript');
    const card = page.locator(`${ms} aside[data-ref-card]`);
    await card.waitFor();
    const x = card.locator('.ref-card-x');
    assert((await x.getAttribute('aria-label')).includes('원본 연구는 그대로'), await x.getAttribute('aria-label'));
    const b = await x.boundingBox();
    const cb = await card.boundingBox();
    assert(b.x + b.width > cb.x + cb.width - 12 && b.y < cb.y + 12, '오른쪽 위가 아님');
    await page.screenshot({ path: path.join(OUT, 'refcard-x.png'), clip: { x: cb.x - 20, y: cb.y - 20, width: cb.width + 40, height: cb.height + 40 } });
    await x.click();
    await page.waitForTimeout(150);
    assert((await page.locator('.sm-peek').count()) === 0, '열람 창이 열림');
    assert((await page.locator(`${ms} aside[data-ref-card]`).count()) === 0, '카드 남음');
    const s = await until(page, async () => { const v = await active(page); return !v.manuscript.rich.includes('data-ref-card') && v; }, '카드 빠진 원고 저장');
    assert(s.manuscript.rich.includes('원고 첫 문단') && s.manuscript.rich.includes('바꾸는 중 입력한 문장'), '다른 원고 손실');
    assert(s.materials.some((m) => m.id === 'm1' && m.excerpt === '설교용 발췌 문장'), '자료함 발췌가 지워짐');
    assert(s.outline[0].materialIds.includes('m1'), '개요 연결이 지워짐');
    const after = JSON.stringify((await getAllOf(page, 'studyNotes')).find((y) => y.id === 't-ws'));
    assert(after === studyBefore, '원본 연구가 바뀜');
    await page.keyboard.press('Control+z');
    const back = await until(page, async () => (await page.locator(`${ms} aside[data-ref-card]`).count()) === 1, '되돌리기');
    return `원고 카드만 삭제 · 되돌리기 ${back ? '가능' : ''}`;
  });

  await check('강단 보기 · 인쇄용 원고에는 ✕ 없음', async () => {
    await page.waitForTimeout(800);
    await page.click('.sm-btn.primary:has-text("강단 보기")');
    await page.waitForSelector('.pulpit');
    assert((await page.locator('.pulpit .ref-card-x').count()) === 0, '강단에 ✕');
    await page.click('.pulpit button:has-text("닫기")');
    await page.waitForSelector('.pulpit', { state: 'detached' });
    const s = await active(page);
    assert(!s.manuscript.rich.includes('ref-card-x'), '저장 원고에 ✕');
    return '읽기 전용 화면에 단추 없음';
  });

  await check('작업실이 겹쳐 열리는 좁은 화면(태블릿 세로)은 기존 화면 그대로 — 구성 단추 없음', async () => {
    await page.setViewportSize({ width: 820, height: 1100 });
    await page.waitForTimeout(200);
    await page.click('.mode-extra[aria-label="설교 작업실 열기"]');
    await page.waitForSelector('.sm-work.overlay');
    await page.screenshot({ path: path.join(OUT, 'tablet-overlay.png') });
    const n = await page.locator('.sm-work.overlay .sm-view').count();
    assert(n === 0, `겹친 작업실에 구성 단추 ${n}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    return '겹친 작업실 · 구성 단추 0';
  });

  await check('외부 요청 0 · 콘솔 오류 0', async () => {
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
  });

  await browser.close();
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})();
