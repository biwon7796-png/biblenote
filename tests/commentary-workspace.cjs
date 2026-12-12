/* 주석 모드 3단 연구 작업실 (BN-COMMENTARY-WORKSPACE-01) — 실제 브라우저 검증
 *
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/commentary-workspace.cjs
 *
 * 자료
 *  - WS_FIXTURE=<폴더> : backup.json(앱 백업 형식) + expect.json({ roles, meta:[{id,title,refs,tags,richMd5}], full:[id] }).
 *    실제 연구 자료로 시험할 때 쓴다. 이 폴더는 저장소에 넣지 않는다 (개인 연구 원고).
 *  - 없으면 같은 구조의 합성 자료를 만든다 (제목 · 원고 모두 ‘시험’ 글자 — 실제 연구 아님).
 *  - WS_SHOTS=<폴더> : 화면 사진 저장 위치 (기본 .test-output/commentary). 실제 자료 화면은 저장소에 넣지 않는다.
 *
 * 연구 원고 보존: 시험 전후로 모든 연구 노트의 id · 제목 · 연결 · 태그 · 원고(rich) MD5 · 고친 때가 같아야 한다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL: WebURL } = require('url');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output');
const SHOTS = process.env.WS_SHOTS || path.join(TMP, 'commentary');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const md5 = (s) => crypto.createHash('md5').update(s ?? '', 'utf8').digest('hex');

// ── 자료 ──
function synthetic() {
  const T = (k) => `시험 연구 ${k}`;
  const hebTable = '<table><tbody><tr><th><p dir="auto">원어</p></th><th><p dir="auto">발음</p></th></tr><tr><td><p dir="auto">צֶלֶם</p></td><td><p dir="auto">첼렘</p></td></tr><tr><td><p dir="auto">εἰκών</p></td><td><p dir="auto">에이콘</p></td></tr></tbody></table>';
  const full = (title, extra) =>
    `<p dir="auto"><span style="color: #B83232"><strong>${title}</strong></span></p><p dir="auto"><span style="color: #B83232">핵심 요약 문단 (시험).</span></p><p dir="auto"><span style="color: #B83232">관주: 창 1:26–27, 시 8:5, 골 1:15, 3:10.</span></p><hr><p dir="auto"><strong>[더 깊은 연구]</strong></p><h3 dir="auto">1. 원어</h3>${hebTable}<p dir="auto">본문 시험 문장.</p>` +
    '<p dir="auto">가</p>'.repeat(40) +
    `<h3 dir="auto">2. 관찰</h3>${hebTable}<h3 dir="auto">학술적 근거</h3><p dir="auto"><a href="https://example.org/ws-source" target="_blank" rel="noopener noreferrer nofollow">https://example.org/ws-source</a></p>${extra}<h2 dir="auto">후속 연구 질문</h2><p dir="auto">질문 (시험).</p>`;
  const mk = (id, title, verses, tags, rich, order) => ({
    id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', title, order, color: '#8DB0DC', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    ...(verses.length ? { refs: verses.map((v) => ({ book: 'GEN', chapter: 1, verse: v })) } : {}), ...(tags.length ? { tags } : {}), ...(rich ? { rich, body: rich.replace(/<[^>]+>/g, ' ') } : { body: '' }),
  });
  const notes = [
    mk('wsN', T('장 전체'), [], [], '<p dir="auto">표지가 없는 원고 (시험).</p>', 1),
    mk('wsV1a', T('1:1 가'), [1], ['창조론', '구원론'], '<p dir="auto">ㄱ</p>', 2),
    mk('wsV1b', T('1:1 나'), [1], ['창조론'], '<p dir="auto">ㄴ</p>', 3),
    mk('wsR', T('범위 2–3'), [2, 3], ['창조론'], '<p dir="auto">ㄷ</p>', 4),
    mk('wsA', T('형상'), [26, 27], ['하나님의 형상', '우상숭배', '창조 질서'], full(T('형상'), ''), 5),
    mk('wsD', T('형상 2'), [26, 27, 28], ['하나님의 형상', '창조 질서'], '<p dir="auto">ㄹ</p>', 6),
    mk('wsC', T('말씀과 믿음'), [3], [], '<p dir="auto">ㅁ</p>', 7),
    mk('wsB', T('창조하는 말씀'), [3], ['하나님의 말씀'], full(T('창조하는 말씀'), `<p dir="auto">다음 연구 후보: ${T('말씀과 믿음')}</p>`), 8),
  ];
  const backup = {
    format: 'bible-study-notes-backup', schemaVersion: 1, appVersion: 'fixture', exportedAt: '2026-12-12T00:00:00.000Z',
    counts: { underlines: 0, notes: 0, studyNotes: notes.length, xrefs: 1 },
    data: { underlines: [], notes: [], studyNotes: notes, xrefs: [{ id: 'wsfixturexref1', from: { book: 'GEN', c1: 1, v1: 26, c2: 1, v2: 26 }, to: [{ book: 'ROM', c1: 1, v1: 23, c2: 1, v2: 23 }], reason: '시험용 개인 관주', createdAt: '2026-12-12T00:00:00.000Z', updatedAt: '2026-12-12T00:00:00.000Z' }] },
  };
  const meta = notes.map((n) => ({ id: n.id, title: n.title, refs: n.refs ?? null, tags: n.tags ?? null, richMd5: md5(n.rich ?? '') }));
  return { backup, expect: { roles: { A: 'wsA', B: 'wsB', C: 'wsC', R: 'wsR', N: 'wsN' }, meta, full: notes.filter((n) => n.rich).map((n) => n.id), real: false } };
}
let FX;
if (process.env.WS_FIXTURE) {
  FX = { backup: JSON.parse(fs.readFileSync(path.join(process.env.WS_FIXTURE, 'backup.json'), 'utf8')), expect: JSON.parse(fs.readFileSync(path.join(process.env.WS_FIXTURE, 'expect.json'), 'utf8')) };
} else FX = synthetic();
// 실제 자료는 그 폴더의 파일을 그대로 쓴다 (저장소 안에 사본을 만들지 않음)
const BACKUP = process.env.WS_FIXTURE ? path.join(process.env.WS_FIXTURE, 'backup.json') : path.join(TMP, 'ws-fixture-backup.json');
if (!process.env.WS_FIXTURE) fs.writeFileSync(BACKUP, JSON.stringify(FX.backup));
const { roles, meta } = FX.expect;
const M = Object.fromEntries(meta.map((m) => [m.id, m]));
const versesOf = (id) => (M[id].refs ?? []).filter((r) => r.book === 'GEN' && r.chapter === 1).map((r) => r.verse).sort((a, b) => a - b);
const studiesAt = (v) => meta.filter((m) => versesOf(m.id).includes(v)).map((m) => m.id);

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('commentary-workspace.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (:${at})` : ''}`);
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name) });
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
  page.evaluate(
    (store) =>
      new Promise((res, rej) => {
        const r = indexedDB.open('bible-study-notes');
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const q = r.result.transaction(store).objectStore(store).getAll();
          q.onsuccess = () => {
            res(q.result);
            r.result.close();
          };
        };
      }),
    store,
  );
const settingsOf = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => {
          const q = r.result.transaction('meta').objectStore('meta').get('settings');
          q.onsuccess = () => {
            res(q.result?.value);
            r.result.close();
          };
        };
      }),
  );
const settle = (page, ms = 400) => page.waitForTimeout(ms);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const selectedVerses = (page) => page.evaluate(() => [...document.querySelectorAll('.verse.selected')].map((v) => +v.dataset.verse));
const openTitle = (page) => page.locator('.ws-reader-head h2').innerText();
const snapshot = async (page) =>
  (await db(page, 'studyNotes'))
    .map((n) => ({ id: n.id, title: n.title, refs: JSON.stringify(n.refs ?? null), tags: JSON.stringify(n.tags ?? null), rich: md5(n.rich ?? ''), body: md5(n.body), updatedAt: n.updatedAt }))
    .sort((a, b) => a.id.localeCompare(b.id));
async function iconClick(page, v) {
  await page.locator(`.ws-vicon[data-ws-verse="${v}"]`).scrollIntoViewIfNeeded();
  await page.click(`.ws-vicon[data-ws-verse="${v}"]`);
}
const bodyTop = (page, sel) =>
  page.evaluate((sel) => {
    const box = document.querySelector('.ws-body');
    const el = [...document.querySelectorAll('.ws-rt p, .ws-rt h1, .ws-rt h2, .ws-rt h3')].find((x) => x.textContent.trim() === sel);
    return el ? Math.round(el.getBoundingClientRect().top - box.getBoundingClientRect().top) : null;
  }, sel);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    page.on('dialog', (d) => void d.accept());
  };
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  // 원고 속 외부 링크는 실제로 접속하지 않는다 (새 창이 열리는지만 본다)
  await pc.route(/^https?:\/\/(?!localhost)/, (r) => (external.push(r.request().url()), r.fulfill({ status: 200, contentType: 'text/html', body: '<title>blocked</title>' })));
  const page = await pc.newPage();
  track(page);
  await page.goto(URL);
  await ready(page);

  console.log(`\n[자료: ${FX.expect.real ? '실제 BibleNote 창세기 1장 연구 (읽기 전용 사본)' : '합성 시험 자료'} — ${meta.length}편]`);
  let before;
  await check('백업 복원 → 연구 id · 원고(MD5) 원본과 일치', async () => {
    await page.click('button[aria-label="설정"]');
    await page.setInputFiles('[data-testid="restore-input"]', BACKUP);
    await page.waitForSelector('.toast:has-text("복원했습니다")');
    await page.keyboard.press('Escape');
    const recs = await db(page, 'studyNotes');
    const byId = Object.fromEntries(recs.map((r) => [r.id, r]));
    for (const m of meta) {
      const r = byId[m.id];
      assert(r, `없음 ${m.id}`);
      assert(r.title === m.title, `제목 ${m.id}`);
      const nr = (x) => JSON.stringify((x ?? []).map((v) => [v.book, v.chapter, v.verse]));
      assert(nr(r.refs) === nr(m.refs), `연결 ${m.id}`);
      assert(JSON.stringify(r.tags ?? null) === JSON.stringify(m.tags ?? null), `태그 ${m.id}`);
      if (FX.expect.full.includes(m.id)) assert(md5(r.rich) === m.richMd5, `원고 MD5 ${m.id} ${md5(r.rich)} ≠ ${m.richMd5}`);
    }
    before = await snapshot(page);
    return `${meta.length}편 id·제목·연결·태그 일치, 원고 전문 ${FX.expect.full.length}편 MD5 일치`;
  });

  await goChapter(page, '창세기', 1);
  await mode(page, 'annotate');

  await check('데스크톱 주석 모드 = 3단 작업실 (성경 · 주석/연구 · 연결), 인라인 카드 없음', async () => {
    await page.waitForSelector('[data-testid="ws-center"]');
    const g = await page.evaluate(() => {
      const L = document.querySelector('.layout');
      const cols = getComputedStyle(L).gridTemplateColumns.split(' ').length;
      return { cols, annot: document.querySelectorAll('.annot').length, links: !!document.querySelector('[data-testid="ws-links"]'), tabs: [...document.querySelectorAll('.ws-tab')].map((t) => t.textContent) };
    });
    assert(g.cols === 3 && g.annot === 0 && g.links, JSON.stringify(g));
    assert(g.tabs.join('|') === '개인 주석|핵심 연구|더 깊은 연구', g.tabs.join('|'));
    await shot(page, '01-desktop-3pane.png');
    return `열 ${g.cols} · 탭 ${g.tabs.join(' | ')}`;
  });

  await check('창 1:1 복수 연구 — 절 표시 → 목록(연결된 연구 모두)', async () => {
    const want = studiesAt(1);
    const n = await page.locator('.ws-vicon[data-ws-verse="1"]').innerText();
    await iconClick(page, 1);
    if (want.length === 1) {
      assert((await openTitle(page)) === M[want[0]].title, '단일 연구가 열리지 않음');
      return '1편 — 바로 열림';
    }
    await page.waitForSelector('[data-testid="ws-list"]');
    const ids = await page.locator('.ws-item').evaluateAll((els) => els.map((e) => e.dataset.wsStudy));
    assert(JSON.stringify([...ids].sort()) === JSON.stringify([...want].sort()), `${ids} ≠ ${want}`);
    assert((await selectedVerses(page)).join() === '1', '1절 강조');
    assert(n.trim() === String(want.length), `표시 숫자 ${n}`);
    await shot(page, '02-gen1-1-multi.png');
    return `${ids.length}편 (${ids.map((i) => M[i].title.slice(0, 12)).join(' · ')}) · 1절 강조`;
  });

  await check('창 1:2–3 범위 연구 — 열면 두 절 함께 강조', async () => {
    await iconClick(page, 2);
    if (await page.locator('.ws-reader').count()) await page.click('.ws-icon[aria-label="연구 목록"]');
    await page.click(`.ws-item[data-ws-study="${roles.R}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.R}"]`);
    const sel = await selectedVerses(page);
    assert(sel.join() === versesOf(roles.R).join(), `${sel} ≠ ${versesOf(roles.R)}`);
    const label = await page.locator('.ws-reader-head .ws-ref').innerText();
    return `강조 ${sel.join(',')}절 · 범위 ‘${label.trim()}’`;
  });

  await check('창 1:26–27 복수 절 강조 · 형상과 우상숭배 원고 렌더 (원어 표 · 히브리어/헬라어 · 표지)', async () => {
    await iconClick(page, 26);
    const at26 = studiesAt(26);
    if (at26.length > 1) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    assert((await openTitle(page)) === M[roles.A].title, '제목');
    const sel = await selectedVerses(page);
    assert(sel.join() === versesOf(roles.A).join(), `강조 ${sel}`);
    const r = await page.evaluate(() => {
      const rt = document.querySelector('.ws-rt');
      const heb = [...rt.querySelectorAll('td p')].find((p) => /[֐-׿]/.test(p.textContent));
      const grk = [...rt.querySelectorAll('td p')].find((p) => /[Ͱ-Ͽἀ-῿]/.test(p.textContent));
      return {
        tables: rt.querySelectorAll('table').length,
        heb: heb?.textContent, hebFont: heb ? getComputedStyle(heb).fontFamily : '', hebDir: heb?.getAttribute('dir'),
        grk: grk?.textContent,
        toc: [...document.querySelectorAll('.ws-toc li')].length,
        overflowX: rt.scrollWidth - rt.clientWidth,
        ws: getComputedStyle(rt).fontSize,
      };
    });
    assert(r.tables >= 2 && r.heb && r.grk, JSON.stringify(r));
    await page.click('.ws-icon[aria-label="목차"]');
    const toc = await page.locator('[data-testid="ws-toc"] li').allInnerTexts();
    assert(toc.some((t) => /더 깊은 연구/.test(t)), `목차에 표지 없음 ${toc.join('|')}`);
    await page.click('.ws-icon[aria-label="목차"]');
    await shot(page, '03-image-idolatry-26-27.png');
    return `강조 ${sel.join(',')}절 · 표 ${r.tables} · ${r.heb} / ${r.grk} · 목차 ${toc.length}항목`;
  });

  await check('핵심 연구 ↔ 더 깊은 연구 — 원고의 [더 깊은 연구] 표지로 이동 (원고 분할 없음)', async () => {
    const len0 = await page.evaluate(() => document.querySelector('.ws-rt').textContent.length);
    await page.click('.ws-tab[data-ws-tab="deep"]');
    await settle(page, 150);
    const t = await bodyTop(page, '[더 깊은 연구]');
    assert(t !== null && t < 120 && t >= 0, `표지 위치 ${t}`);
    const len1 = await page.evaluate(() => document.querySelector('.ws-rt').textContent.length);
    await page.click('.ws-tab[data-ws-tab="core"]');
    await settle(page, 150);
    const top = await page.evaluate(() => document.querySelector('.ws-body').scrollTop);
    assert(top === 0, `핵심 연구 처음 ${top}`);
    assert(len0 === len1, '원고 전문 길이가 바뀜');
    await page.click('.ws-tab[data-ws-tab="deep"]');
    await settle(page, 150);
    await shot(page, '04-deeper-marker.png');
    await page.click('.ws-tab[data-ws-tab="core"]');
    return `더 깊은 연구 표지 = 본문 위 ${t}px · 핵심 = 처음 · 원고 전문 그대로 (${len0}자)`;
  });

  await check('표지 없는 원고 — 더 깊은 연구 탭에서 전문 그대로 + 안내', async () => {
    if (await page.locator('.ws-reader').count()) await page.click('.ws-icon[aria-label="연구 목록"]');
    await page.click('.ws-x[aria-label="범위 해제"]').catch(() => {});
    await page.click(`.ws-item[data-ws-study="${roles.N}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.N}"]`);
    await page.click('.ws-tab[data-ws-tab="deep"]');
    await page.waitForSelector('.ws-nomarker');
    const top = await page.evaluate(() => document.querySelector('.ws-body').scrollTop);
    await page.click('.ws-tab[data-ws-tab="core"]');
    assert(top === 0, `${top}`);
    return '안내 표시 · 처음부터';
  });

  await check('원고 속 출처 링크 — 새 창 · 오른쪽 출처 목록 · 원고 위치 이동', async () => {
    await iconClick(page, 26);
    if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    const href = await page.locator('.ws-rt a[href^="http"]').first().getAttribute('href');
    const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('.ws-rt a[href^="http"]').first().click()]);
    const popUrl = pop.url();
    await pop.close();
    assert(popUrl === href || decodeURI(popUrl) === decodeURI(href), `${popUrl} ≠ ${href}`);
    const srcCount = await page.locator('[data-ws-sec="sources"] .ws-src li').count();
    assert(srcCount >= 1, '출처 목록 없음');
    const listHref = await page.locator('[data-ws-sec="sources"] a.ws-link').first().getAttribute('href');
    await page.evaluate(() => (document.querySelector('.ws-body').scrollTop = 0));
    await page.locator('[data-ws-sec="sources"] [data-ws-jump]').first().click();
    await settle(page, 120);
    const flash = await page.evaluate(() => {
      const f = document.querySelector('.ws-rt .ws-flash');
      const box = document.querySelector('.ws-body').getBoundingClientRect();
      return f ? { text: f.textContent.slice(0, 60), top: Math.round(f.getBoundingClientRect().top - box.top), h: Math.round(box.height) } : null;
    });
    assert(flash && flash.top >= 0 && flash.top < flash.h - 20, JSON.stringify(flash));
    await shot(page, '05-sources.png');
    return `새 창 ${new WebURL(popUrl).host} · 출처 ${srcCount}건 · 목록 첫 링크 ${new WebURL(listHref).host} · 원고 위치로 이동(${flash.top}px)`;
  });

  await check('관련 연구 — 제목 · 본문 범위 · 연결 이유, 이동 후 이전 위치 복귀', async () => {
    const rel = await page.locator('[data-ws-sec="related"] .ws-rel li').evaluateAll((els) => els.map((li) => ({ id: li.querySelector('[data-ws-related]').dataset.wsRelated, ref: li.querySelector('.ws-meta-ref').textContent, why: li.querySelector('.ws-why').textContent })));
    assert(rel.length >= 1 && rel.every((r) => r.ref && r.why), JSON.stringify(rel));
    const target = rel[0].id;
    await page.click(`[data-ws-related="${target}"]`);
    await page.waitForSelector(`[data-ws-open="${target}"]`);
    await page.click('.ws-icon[aria-label="이전 연구"]');
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    assert((await selectedVerses(page)).join() === versesOf(roles.A).join(), '복귀 뒤 강조');
    await page.click('.ws-icon[aria-label="다음 연구"]');
    await page.waitForSelector(`[data-ws-open="${target}"]`);
    await page.click('.ws-icon[aria-label="이전 연구"]');
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    return `${rel.length}편 — 첫째 ‘${M[target].title.slice(0, 16)}’ (${rel[0].why}) → 이전 · 다음 · 이전`;
  });

  await check('백링크 — 원고에서 이 연구 제목을 언급한 연구로 이동', async () => {
    await iconClick(page, versesOf(roles.C)[0]);
    if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.C}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.C}"]`);
    await page.waitForSelector(`[data-ws-backlink="${roles.B}"]`, { timeout: 5000 });
    const why = await page.locator(`li:has([data-ws-backlink="${roles.B}"]) .ws-why`).innerText();
    await page.click(`[data-ws-backlink="${roles.B}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.B}"]`);
    const r = await page.evaluate(() => ({ tables: document.querySelectorAll('.ws-rt table').length, figs: document.querySelectorAll('.ws-rt figure').length, links: document.querySelectorAll('.ws-rt a[href]').length }));
    await shot(page, '06-backlink-creating-word.png');
    await page.click('.ws-icon[aria-label="이전 연구"]');
    await page.waitForSelector(`[data-ws-open="${roles.C}"]`);
    return `‘${M[roles.B].title.slice(0, 14)}’ → ‘${M[roles.C].title.slice(0, 14)}’ (${why}) · 열린 원고 표 ${r.tables} · 그림 ${r.figs} · 링크 ${r.links} · 이전 복귀`;
  });

  await check('개인 관주 — 연결 본문으로 이동 → 이전 위치(창 1장 · 연구) 복귀', async () => {
    await iconClick(page, 26);
    if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    const items = await page.locator('[data-ws-sec="xrefs"] .ws-vl li').allInnerTexts();
    assert(items.some((t) => /롬 1:23/.test(t)), items.join(' | '));
    await page.click('[data-ws-sec="xrefs"] .ws-link:has-text("롬 1:23")');
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '로마서');
    await page.waitForFunction(() => [...document.querySelectorAll('.verse.selected')].map((v) => v.dataset.verse).join() === '23');
    await page.click('.ws-icon[aria-label="이전 연구"]');
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '창세기');
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    await page.waitForFunction((want) => [...document.querySelectorAll('.verse.selected')].map((v) => v.dataset.verse).join() === want, versesOf(roles.A).join());
    const vs = await page.locator('[data-ws-sec="verses"] .ws-vl li').count();
    return `개인 관주 ${items.length} · 롬 1:23 이동 · 창 1장 · 연구 · 강조 복귀 · 관련 구절 ${vs}`;
  });

  await check('원고 속 관주 — 상자 표시 · 성경 인용은 누르면 본문으로 (원고 글자 그대로) → 이전 위치 복귀', async () => {
    if (!(await page.locator(`[data-ws-open="${roles.A}"]`).count())) {
      await iconClick(page, 26);
      if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
      await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    }
    const r = await page.evaluate(() => {
      const box = document.querySelector('.ws-rt .ws-xref-p');
      return { box: !!box, refs: box ? [...box.querySelectorAll('a.ws-vref')].map((a) => a.textContent) : [], all: document.querySelectorAll('.ws-rt a.ws-vref').length, bg: box ? getComputedStyle(box).backgroundColor : '' };
    });
    assert(r.box && r.refs.includes('골 1:15') && r.refs.includes('3:10'), JSON.stringify(r));
    // 원고 저장본은 그대로 (화면에서만 연결)
    const stored = (await db(page, 'studyNotes')).find((x) => x.id === roles.A).rich;
    assert(!stored.includes('ws-vref') && !stored.includes('ws-xref-p') && !stored.includes('ws-table'), '저장된 원고가 바뀜');
    await page.click('.ws-rt .ws-xref-p a.ws-vref:text-is("3:10")');
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '골로새서');
    await page.waitForFunction(() => [...document.querySelectorAll('.verse.selected')].map((v) => v.dataset.verse).join() === '10');
    await page.click('.ws-icon[aria-label="이전 연구"]');
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '창세기');
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    return `관주 상자 · 연결 ${r.refs.length}개(원고 전체 ${r.all}) · ‘3:10’ → 골 3:10 이동 · 복귀 · 저장 원고 그대로`;
  });

  await check('개인 주석 — 필기 새로 쓰기 · 수정 · 저장 (본문 필기와 같은 기록 · 한글 입력)', async () => {
    await page.click('.ws-tab[data-ws-tab="personal"]');
    await page.waitForSelector('[data-testid="ws-personal"]');
    const v = versesOf(roles.A)[0];
    await page.click(`[data-ws-pv="${v}"] .ws-add-note`);
    await page.waitForSelector('[data-testid="ws-personal"] .note-text:focus');
    await page.keyboard.insertText('형상 — 개인 필기 시험');
    await page.keyboard.press('Escape');
    await settle(page, 600);
    let ns = (await db(page, 'notes')).filter((n) => n.verse === v && n.chapterKey === 'krv:GEN:1');
    assert(ns.some((n) => n.text === '형상 — 개인 필기 시험'), JSON.stringify(ns.map((n) => n.text)));
    const inBible = await page.locator(`#v${v} .note-text`).first().inputValue();
    assert(inBible === '형상 — 개인 필기 시험', `본문 쪽 ${inBible}`);
    const ta = page.locator(`[data-ws-pv="${v}"] .note-text`).first();
    await ta.click();
    await page.keyboard.press('End');
    await page.keyboard.insertText(' (수정)');
    await page.keyboard.press('Escape');
    await settle(page, 600);
    await page.reload();
    await ready(page);
    ns = (await db(page, 'notes')).filter((n) => n.verse === v && n.chapterKey === 'krv:GEN:1');
    assert(ns.some((n) => n.text === '형상 — 개인 필기 시험 (수정)'), JSON.stringify(ns.map((n) => n.text)));
    await shot(page, '07-personal-notes.png');
    await page.click('.ws-tab[data-ws-tab="core"]');
    return `${v}절 필기 저장 · 수정 · 새로고침 뒤 유지 · 본문 필기와 같음`;
  });

  await check('글자 크기 · 집중 읽기 · 패널 접기 · 설정 기억 (새로고침)', async () => {
    await iconClick(page, 26);
    if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await page.waitForSelector(`[data-ws-open="${roles.A}"]`);
    const fs0 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ws-rt')).fontSize));
    await page.click('.ws-icon[aria-label="글자 크게"]');
    await page.click('.ws-icon[aria-label="글자 크게"]');
    const fs1 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ws-rt')).fontSize));
    assert(fs1 === fs0 + 2, `${fs0} → ${fs1}`);
    const y0 = await page.evaluate(() => scrollY);
    await page.click('.ws-icon[aria-label="집중 읽기"]');
    const zen = await page.evaluate(() => ({ main: getComputedStyle(document.querySelector('main.page')).display, links: !!document.querySelector('[data-testid="ws-links"]'), w: document.querySelector('.ws-center-wrap').getBoundingClientRect().width }));
    assert(zen.main === 'none' && !zen.links && zen.w > 1200, JSON.stringify(zen));
    await shot(page, '08-focus-reading.png');
    await page.click('.ws-icon[aria-label="집중 읽기"]');
    await settle(page, 100);
    const y1 = await page.evaluate(() => scrollY);
    assert(Math.abs(y1 - y0) < 4, `본문 위치 ${y0} → ${y1}`);
    await page.click('.ws-x[aria-label="연구 연결 닫기"]');
    assert(!(await page.locator('[data-testid="ws-links"]').count()), '연결 패널 닫기');
    await page.click('.ws-links-wrap.folded .rx-rail');
    await page.waitForSelector('[data-testid="ws-links"]');
    await page.click('[data-ws-sec="tags"] .ws-sec-head');
    await settle(page);
    const s = await settingsOf(page);
    await page.reload();
    await ready(page);
    const after = await page.evaluate(() => ({ ws: !!document.querySelector('[data-testid="ws-center"]'), tags: document.querySelector('[data-ws-sec="tags"]')?.classList.contains('open') }));
    assert(s.annotWs.readerFs === fs1 && s.annotWs.folded.includes('tags') && after.ws && after.tags === false, JSON.stringify({ s: s.annotWs, after }));
    await page.click('[data-ws-sec="tags"] .ws-sec-head');
    return `글자 ${fs0}→${fs1}px · 집중 읽기(본문 · 연결 숨김, 본문 위치 유지) · 연결 접기/펴기 · 새로고침 뒤 설정 유지`;
  });

  await check('주제어 — 같은 주제어의 연구 목록', async () => {
    await iconClick(page, 26);
    if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
    const tag = (M[roles.A].tags ?? [])[0];
    await page.click(`[data-ws-sec="tags"] .ws-tag:text-is("${tag}")`);
    const ids = await page.locator('.ws-item').evaluateAll((els) => els.map((e) => e.dataset.wsStudy));
    const want = meta.filter((m) => (m.tags ?? []).includes(tag)).map((m) => m.id);
    assert(JSON.stringify([...ids].sort()) === JSON.stringify([...want].sort()), `${ids} ≠ ${want}`);
    return `‘${tag}’ ${ids.length}편`;
  });

  await check('인라인 보기 ↔ 작업실 전환 — 기존 인라인 주석 그대로', async () => {
    await page.click('[data-testid="ws-toggle"]');
    await page.waitForSelector('.annot');
    const n = await page.locator('.annot').count();
    const ws = await page.locator('[data-testid="ws-center"]').count();
    await page.locator(`.annot[data-annot="${roles.A}"]`).scrollIntoViewIfNeeded();
    await page.click(`.annot[data-annot="${roles.A}"] .annot-head`);
    const html = await page.locator(`.annot[data-annot="${roles.A}"] .annot-body .rt`).innerHTML();
    await page.click('[data-testid="ws-toggle"]');
    await page.waitForSelector('[data-testid="ws-center"]');
    assert(n >= 1 && ws === 0 && html.length > 0, `${n} / ${ws}`);
    return `인라인 카드 ${n}개 · 펼침 정상 · 다시 작업실`;
  });

  await check('예전에 저장된 인라인 보기 설정이 있어도 데스크톱은 새 탭에서 3단 작업실로 연다 · 인라인 선택은 그 탭에서만 유지', async () => {
    await page.click('[data-testid="ws-toggle"]');
    await page.waitForSelector('.annot');
    await page.waitForTimeout(600);
    await page.evaluate(() => new Promise((res, rej) => {
      const r = indexedDB.open('bible-study-notes');
      r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); const g = st.get('settings');
        g.onsuccess = () => { const v = g.result; v.value.annotWs = { ...(v.value.annotWs ?? {}), wide: 'inline' }; v.value.mode = 'annotate'; st.put(v); };
        tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
      r.onerror = () => rej(r.error);
    }));
    await page.reload();
    await page.waitForSelector('.verse');
    const sameTab = await page.locator('[data-testid="ws-center"]').count();
    const p2 = await page.context().newPage();
    await p2.goto(URL);
    await p2.waitForSelector('.verse');
    if (!(await p2.locator('.layout.annot-ws').count())) await p2.click('.mode-btn[data-mode="annotate"]');
    await p2.waitForSelector('[data-testid="ws-center"]');
    await p2.close();
    await page.click('[data-testid="ws-toggle"]');
    await page.waitForSelector('[data-testid="ws-center"]');
    assert(sameTab === 0, `같은 탭 인라인 유지 실패 ${sameTab}`);
    return '새 탭 = 작업실 · 같은 탭 = 인라인 유지';
  });

  await check('편집기에서 열기 → 연구 모드 기존 편집기 (같은 연구 id)', async () => {
    await iconClick(page, 26);
    if (await page.locator('.ws-item').count()) await page.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await page.click('.ws-reader-actions button:has-text("편집기에서 열기")');
    await page.waitForSelector('.rx-title');
    assert((await page.inputValue('.rx-title')) === M[roles.A].title, '편집기 제목');
    assert((await page.locator('.mode-btn.on').getAttribute('data-mode')) === 'study', '연구 모드');
    await mode(page, 'annotate');
    return '연구 모드 · 같은 연구';
  });

  await check('가로 넘침 0 · 오른쪽 패널 · 가운데 패널 독립 스크롤', async () => {
    const o = await overflow(page);
    const sc = await page.evaluate(() => {
      const b = document.querySelector('.ws-body');
      const y = scrollY;
      b.scrollTop = 200;
      return { y0: y, y1: scrollY, inner: b.scrollTop };
    });
    assert(o <= 0 && sc.y0 === sc.y1, JSON.stringify({ o, sc }));
    return `넘침 ${o} · 가운데 스크롤 ${sc.inner}px 동안 본문 위치 그대로`;
  });

  await check('연구 원고 보존 — 시험 전후 모든 연구의 id · 제목 · 연결 · 태그 · 원고 · 고친 때 동일', async () => {
    const now = await snapshot(page);
    const diff = now.flatMap((n, i) => Object.keys(n).filter((k) => JSON.stringify(n[k]) !== JSON.stringify(before[i]?.[k])).map((k) => `${n.id.slice(0, 6)}.${k}`));
    assert(now.length === before.length && !diff.length, `연구 노트가 바뀜: ${diff.join(', ')} (${before.length}→${now.length})`);
    return `${now.length}편 동일 (새 연구 생성 0)`;
  });

  // ── 태블릿 ──
  console.log('\n[태블릿 900×1180]');
  const tab = await browser.newContext({ viewport: { width: 900, height: 1180 }, deviceScaleFactor: 1, hasTouch: true });
  await tab.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 200, body: '' }));
  const tp = await tab.newPage();
  track(tp);
  await tp.goto(URL);
  await ready(tp);
  await tp.click('button[aria-label="설정"]');
  await tp.setInputFiles('[data-testid="restore-input"]', BACKUP);
  await tp.waitForSelector('.toast:has-text("복원했습니다")');
  await tp.keyboard.press('Escape');
  await goChapter(tp, '창세기', 1);
  await mode(tp, 'annotate');
  await check('태블릿 — 성경 / 주석·연구 2단, 연결 패널은 서랍', async () => {
    await tp.waitForSelector('[data-testid="ws-center"]');
    const cols = await tp.evaluate(() => getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(' ').length);
    assert(cols === 2 && !(await tp.locator('[data-testid="ws-links"]').count()), `${cols}`);
    await iconClick(tp, 26);
    if (await tp.locator('.ws-item').count()) await tp.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await tp.click('.ws-head .ws-text-btn:has-text("연결")');
    await tp.waitForSelector('.ws-links-wrap.ws-sheet [data-testid="ws-links"]');
    await tp.waitForTimeout(260); // 서랍 미끄러짐 끝
    await shot(tp, '09-tablet.png');
    // 서랍은 위쪽 도구줄 아래에서 화면 바닥까지 — 길이가 화면을 넘지 않고 안에서 스크롤
    const dr = await tp.evaluate(() => {
      const e = document.querySelector('.ws-links-wrap.ws-sheet').getBoundingClientRect();
      const bar = document.querySelector('.topbar').getBoundingClientRect().bottom;
      const sc = document.querySelector('.ws-links-wrap.ws-sheet .ws-links-body');
      return { top: Math.round(e.top), bottom: Math.round(e.bottom), bar: Math.round(bar), vh: innerHeight, scroll: sc ? sc.scrollHeight > sc.clientHeight : null };
    });
    assert(dr.top >= dr.bar && dr.bottom <= dr.vh + 1, `서랍 위치 ${JSON.stringify(dr)}`);
    await tp.click('.ws-x[aria-label="연구 연결 닫기"]');
    assert((await overflow(tp)) <= 0, '넘침');
    return `2열 · 서랍(도구줄 아래 ${dr.top}–${dr.bottom}px${dr.scroll ? ' · 안에서 스크롤' : ''}) 열고 닫기 · 넘침 0`;
  });
  await tab.close();

  // ── 휴대폰 ──
  console.log('\n[휴대폰 iPhone 13]');
  const ph = await browser.newContext({ ...devices['iPhone 13'] });
  await ph.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 200, body: '' }));
  const mp = await ph.newPage();
  track(mp);
  await mp.goto(URL);
  await ready(mp);
  await mp.click('button[aria-label="설정"]');
  await mp.setInputFiles('[data-testid="restore-input"]', BACKUP);
  await mp.waitForSelector('.toast:has-text("복원했습니다")');
  await mp.keyboard.press('Escape');
  await goChapter(mp, '창세기', 1);
  await mode(mp, 'annotate');
  await check('휴대폰 — 기존 인라인 주석이 기본 (모바일 주석 경험 보존)', async () => {
    await mp.waitForSelector('.annot');
    assert(!(await mp.locator('[data-testid="ws-center"]').count()), '작업실이 기본이 됨');
    return `인라인 카드 ${await mp.locator('.annot').count()}개`;
  });
  await check('휴대폰 작업실 — 성경 / 주석·연구 / 연결 화면 전환 · 위치 복귀', async () => {
    await mp.click('[data-testid="ws-toggle"]');
    await mp.waitForSelector('.ws-switch');
    await iconClick(mp, 26);
    if (await mp.locator('.ws-item').count()) await mp.click(`.ws-item[data-ws-study="${roles.A}"]`);
    await mp.waitForSelector(`[data-ws-open="${roles.A}"]`);
    const on = await mp.locator('.ws-switch button.on').getAttribute('data-ws-screen');
    const mainHidden = await mp.evaluate(() => getComputedStyle(document.querySelector('main.page')).display === 'none');
    assert(on === 'center' && mainHidden, `${on} ${mainHidden}`);
    await shot(mp, '10-phone-center.png');
    await mp.click('.ws-switch [data-ws-screen="links"]');
    await mp.waitForSelector('[data-testid="ws-links"]');
    await shot(mp, '11-phone-links.png');
    await mp.click('.ws-switch [data-ws-screen="bible"]');
    await mp.waitForFunction(() => getComputedStyle(document.querySelector('main.page')).display !== 'none');
    await settle(mp, 200);
    const vis = await mp.evaluate(() => {
      const r = document.getElementById('v26').getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight;
    });
    const o = await overflow(mp);
    assert(vis && o <= 0, `${vis} ${o}`);
    await mp.click('[data-testid="ws-toggle"]');
    await mp.waitForSelector('.annot');
    return '본문 → 주석·연구 → 연결 → 본문(26절 그대로) · 넘침 0 · 인라인 복귀';
  });
  await ph.close();

  await check('콘솔 오류 0', async () => {
    assert(!errors.length, errors.slice(0, 3).join(' | '));
    return '';
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length}`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
