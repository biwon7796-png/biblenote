/* 설교 준비 모드 — 실제 브라우저 E2E 검증 + 스크린샷
 * 사용: npm run build && npm run preview (다른 창) → npm run test:sermon
 * 모든 연구·설교 데이터는 이 테스트가 만든 격리된 브라우저 프로필 속 가짜 자료다 (실제 사용자 자료 아님).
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
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('sermon.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false, detail: e.message.split('\n')[0] });
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (sermon.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
// 잠깐 떴다 사라지는 안내(토스트)는 스크린샷에서만 감춘다
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), style: '.toast { visibility: hidden !important; }', ...opts });
const settle = (page, ms = 500) => page.waitForTimeout(ms);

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
const sermonsOf = async (page) => (await getAllOf(page, 'meta')).filter((m) => String(m.key).startsWith('sermon:')).map((m) => m.value);
const putStudies = (page, recs) => idb(page, (db, recs) => new Promise((res) => { const tx = db.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => res(); }), recs);
const delStudy = (page, id) => idb(page, (db, id) => new Promise((res) => { const tx = db.transaction('studyNotes', 'readwrite'); tx.objectStore('studyNotes').delete(id); tx.oncomplete = () => res(); }), id);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const active = async (page) => {
  const all = await sermonsOf(page);
  const id = await page.locator('[data-sermon-work]').first().getAttribute('data-sermon-work');
  return all.find((s) => s.id === id);
};
async function clickVnum(page, v) {
  await page.locator(`#v${v} .vnum`).scrollIntoViewIfNeeded();
  await page.click(`#v${v} .vnum`);
}
const tab = (page, t) => page.click(`.sm-tab[data-tab="${t}"]`);
const ms = '.sm-ms-scroll .ProseMirror';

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

  console.log('\n[PC 1440×900 — 설교 준비 모드]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  let page = await pc.newPage();
  track(page);
  global.cur = page;
  await page.goto(URL);
  await ready(page);
  const tid = await page.evaluate(async () => (await (await fetch('bible/krv/index.json')).json()).id);
  const mk = (id, book, chapter, title, body, refs, extra = {}) => ({
    id, translationId: tid, book, chapter, chapterKey: `${tid}:${book}:${chapter}`, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    title, body, order: 0, ...(refs ? { refs } : {}), ...extra,
  });
  const R = (book, chapter, verse) => ({ book, chapter, verse });
  // 테스트 전용 가짜 연구 노트
  const STUDIES = [
    mk('t-overlap', 'JHN', 3, '[테스트] 사랑의 동기', '테스트 연구 본문 — 같은 절', [R('JHN', 3, 16)], { rich: '<p dir="auto"><strong>테스트</strong> 연구 본문 — 같은 절</p>', color: '#e7a3a3', tags: ['테스트'] }),
    mk('t-range', 'JHN', 3, '[테스트] 16–18절 구조', '테스트 — 겹치는 범위', [R('JHN', 3, 16), R('JHN', 3, 17), R('JHN', 3, 18)]),
    mk('t-chapter', 'JHN', 3, '[테스트] 3장 개관', '테스트 — 장 단위 연구', null),
    mk('t-related', 'ROM', 5, '[테스트] 확증하신 사랑', '테스트 — 관련 본문 연구', [R('ROM', 5, 8)]),
    mk('t-other', 'GEN', 1, '[테스트] 무관한 연구', '테스트 — 다른 본문', [R('GEN', 1, 1)]),
  ];
  await putStudies(page, STUDIES);
  await page.reload();
  await ready(page);
  await goChapter(page, '요한복음', 3);

  await check('보기 모드 4개 (성경 읽기·연구 모드·주석 모드·설교 준비) · 기존 세 모드 유지', async () => {
    const modes = await page.locator('.mode-btn').evaluateAll((bs) => bs.map((b) => b.dataset.mode));
    assert(JSON.stringify(modes) === JSON.stringify(['read', 'study', 'annotate', 'sermon']), JSON.stringify(modes));
    const labels = await page.locator('.mode-btn').allInnerTexts();
    assert(labels.some((l) => l.includes('설교')), JSON.stringify(labels));
    return labels.map((l) => l.trim()).join(' / ');
  });

  await check('설교 코드 지연 로딩 (설교 모드에 들어가기 전에는 불러오지 않음)', async () => {
    const before = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /SermonUI|Pulpit/.test(n)));
    assert(before.length === 0, `미리 로드됨: ${before}`);
    await mode(page, 'sermon');
    await page.waitForSelector('.sm-side');
    const after = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name.split('/').pop()).filter((n) => /SermonUI|Pulpit/.test(n)));
    assert(after.some((n) => n.startsWith('SermonUI')), JSON.stringify(after));
    return `진입 후 로드: ${after.join(', ')}`;
  });

  await check('3단 배치 (왼쪽 연구·개요 30% · 본문 30% · 작업실 40%)', async () => {
    const w = await page.evaluate(() => ({
      l: document.querySelector('.sm-side-wrap').getBoundingClientRect().width,
      c: document.querySelector('.layout.sermon > .page').getBoundingClientRect().width,
      r: document.querySelector('.sm-work-wrap').getBoundingClientRect().width,
    }));
    const t = w.l + w.c + w.r;
    const pct = [w.l, w.c, w.r].map((x) => Math.round((x / t) * 100));
    assert(Math.abs(pct[0] - 30) <= 3 && Math.abs(pct[1] - 30) <= 3 && Math.abs(pct[2] - 40) <= 3, JSON.stringify(pct));
    assert((await overflow(page)) <= 0, '가로 넘침');
    return `${pct.join('% / ')}%`;
  });

  let A = null;
  await check('새 설교 — 필수 입력 없이 생성 · 고유 ID · 즉시 저장', async () => {
    await page.click('.sm-new');
    await page.waitForSelector('[data-sermon-work]');
    // 설교 목록은 필요할 때만 펼친다 (왼쪽 ☰) — 이후 시험은 목록을 펴 둔 채 진행
    await page.click('.sm-ref-listbtn');
    await page.waitForSelector('.sm-refpanel[data-ref-tab="list"] .sm-item');
    await settle(page);
    const all = await sermonsOf(page);
    assert(all.length === 1, `개수 ${all.length}`);
    A = all[0];
    assert(/^[A-Za-z0-9_-]{6,64}$/.test(A.id) && A.title === '' && A.mainRefs.length === 0 && A.status === 'draft', JSON.stringify(A).slice(0, 200));
    assert((await page.locator('.sm-item').count()) === 1 && (await page.locator('.sm-item .rx-item-title').innerText()) === '제목 없는 설교', '목록');
    return `id ${A.id}`;
  });
  await shot(page, 'sermon-01-projects.png');

  await check('주본문 지정 (가운데 본문 절 선택 → 주본문으로) · 관련 연구 자동 조회', async () => {
    await clickVnum(page, 16);
    await page.waitForSelector('.sm-sel-bar');
    assert((await page.locator('.sm-sel-bar .sel-bar-info').innerText()).includes('요 3:16'), await page.locator('.sm-sel-bar .sel-bar-info').innerText());
    await page.click('.sm-sel-bar button:has-text("주본문으로")');
    await page.waitForSelector('.sm-ref.main');
    assert((await page.locator('.sm-ref.main').innerText()).includes('요 3:16'), await page.locator('.sm-ref.main').innerText());
    const rel = await page.locator('.sm-related li[data-related]').evaluateAll((ls) => ls.map((l) => l.dataset.related));
    assert(rel.includes('t-overlap') && rel.includes('t-range') && rel.includes('t-chapter'), JSON.stringify(rel));
    assert(!rel.includes('t-other') && !rel.includes('t-related'), '무관한 연구가 섞임 ' + JSON.stringify(rel));
    const why = await page.locator('.sm-related li[data-related="t-chapter"] .rx-item-ref').innerText();
    assert(why.includes('장 단위'), why);
    await settle(page);
    assert(JSON.stringify((await active(page)).mainRefs) === JSON.stringify([R('JHN', 3, 16)]), 'DB 주본문');
    return `관련 연구: ${rel.join(', ')}`;
  });

  await check('관련 본문 추가 (다른 장으로 이동해도 주본문 유지) · 관련 본문 연구 조회 · 주본문으로 돌아가기', async () => {
    await goChapter(page, '로마서', 5);
    assert((await page.locator('.sm-ref.main').innerText()).includes('요 3:16'), '주본문이 바뀜');
    await clickVnum(page, 8);
    await page.click('.sm-sel-bar button:has-text("관련 본문 +")');
    await page.waitForSelector('.sm-related li[data-related="t-related"]');
    const why = await page.locator('.sm-related li[data-related="t-related"] .rx-item-ref').innerText();
    assert(why.includes('관련 본문'), why);
    await page.click('.sm-ref.main');
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '3');
    await settle(page, 600);
    const top = await page.locator('#v16').evaluate((e) => e.getBoundingClientRect().top);
    assert(top > 0 && top < 900, `16절 위치 ${top}`);
    return '롬 5:8 관련 본문 → 연구 조회, 주본문 버튼으로 요 3:16 복귀';
  });

  await check('설교 기본 정보 (제목·날짜·예배·대상·상태·태그) 자동 저장', async () => {
    await page.fill('.sm-title', '[테스트] 하나님의 사랑');
    await page.fill('input[aria-label="설교 날짜"]', '2026-12-06');
    await page.selectOption('.sm-meta select[aria-label="예배 구분"]', { index: 0 });
    await page.fill('input[aria-label="설교 대상"]', '장년부');
    await page.fill('input[aria-label="설교 태그 추가"]', '사랑');
    await page.press('input[aria-label="설교 태그 추가"]', 'Enter');
    await settle(page, 700);
    const s = await active(page);
    assert(s.title === '[테스트] 하나님의 사랑' && s.date === '2026-12-06' && s.audience === '장년부' && s.tags.includes('사랑'), JSON.stringify(s).slice(0, 300));
    assert((await page.locator('.sm-saved').innerText()).includes('저장됨'), '저장 상태 표시');
    assert((await page.locator('.sm-item.on .rx-item-title').innerText()) === '[테스트] 하나님의 사랑', '목록 제목');
    return `${s.service} · ${s.date}`;
  });

  await shot(page, 'sermon-02-three-pane.png');
  await check('관련 연구 → 설교 자료에 담기 · 중복 방지 · 원본 참조(복사·수정 없음)', async () => {
    await page.click('.sm-related li[data-related="t-overlap"] .sm-add');
    await page.waitForSelector('.sm-mat');
    assert(await page.locator('.sm-related li[data-related="t-overlap"] .sm-add').isDisabled(), '담은 뒤에도 + 활성');
    // 열람 창에서 다시 담기 → 막힘
    await page.click('.sm-related li[data-related="t-overlap"] .sm-rel-main');
    await page.waitForSelector('.sm-peek');
    assert(await page.locator('.sm-peek button:has-text("이미 담았습니다")').isDisabled(), '열람 창 중복');
    await page.click('.sm-peek button[aria-label="닫기"]');
    await settle(page);
    const s = await active(page);
    const ms0 = s.materials.filter((m) => m.source?.studyId === 't-overlap');
    assert(ms0.length === 1 && ms0[0].source.kind === 'study' && ms0[0].excerpt.includes('같은 절'), JSON.stringify(ms0));
    const studies = await getAllOf(page, 'studyNotes');
    assert(studies.length === STUDIES.length, '연구가 복제됨');
    assert(JSON.stringify(studies.find((n) => n.id === 't-overlap')) === JSON.stringify(STUDIES[0]), '원본 연구가 바뀜');
    return '자료 1개 · 연구 노트 수/내용 불변';
  });
  await page.click('.sm-related li[data-related="t-range"] .sm-add');

  await check('본문 절을 관련 성구 자료로 담기 · 같은 절 중복 방지', async () => {
    await clickVnum(page, 17);
    await page.click('.sm-sel-bar button:has-text("설교 자료에 담기")');
    await settle(page);
    await clickVnum(page, 17);
    await page.click('.sm-sel-bar button:has-text("설교 자료에 담기")');
    await page.waitForSelector('.toast:has-text("이미 담은 자료")');
    const s = await active(page);
    const vs = s.materials.filter((m) => m.type === 'verse');
    assert(vs.length === 1 && vs[0].excerpt.startsWith('17 ') && vs[0].source.kind === 'verse', JSON.stringify(vs));
    assert((await page.locator('.sm-sel-bar').count()) === 0, '담은 뒤 선택이 남음');
    return vs[0].title;
  });

  await check('자료 직접 작성 · 제목/유형 편집 · 활용 메모 · 발췌 수정은 원본에 영향 없음', async () => {
    await page.click('.sm-toolbar button:has-text("+ 자료 추가")');
    await page.fill('.sm-mat-title', '[테스트] 탕자의 귀향 예화');
    await page.selectOption('.sm-detail-head select', 'illustration');
    await page.fill('textarea[aria-label="설교용 발췌"]', '테스트 예화 내용');
    await page.fill('textarea[aria-label="설교 활용 메모"]', '서론에서 사용');
    // 연구 자료의 발췌 고치기
    await page.locator('.sm-mat', { hasText: '사랑의 동기' }).locator('.sm-mat-main').click();
    await page.fill('textarea[aria-label="설교용 발췌"]', '설교용으로 고친 발췌');
    await settle(page, 700);
    const s = await active(page);
    const ill = s.materials.find((m) => m.title === '[테스트] 탕자의 귀향 예화');
    assert(ill && ill.type === 'illustration' && ill.note === '서론에서 사용' && !ill.source, JSON.stringify(ill));
    assert(s.materials.find((m) => m.source?.studyId === 't-overlap').excerpt === '설교용으로 고친 발췌', '발췌 저장');
    const orig = (await getAllOf(page, 'studyNotes')).find((n) => n.id === 't-overlap');
    assert(orig.body === STUDIES[0].body && orig.updatedAt === STUDIES[0].updatedAt, '원본이 바뀜');
    assert((await page.locator('.sm-source').innerText()).includes('원본: 연구 노트'), await page.locator('.sm-source').innerText());
    return `자료 ${s.materials.length}개`;
  });

  await check('자료 검색·유형 필터 · 순서 바꾸기', async () => {
    await page.selectOption('.sm-toolbar select', 'illustration');
    assert((await page.locator('.sm-mat').count()) === 1, '유형 필터');
    await page.selectOption('.sm-toolbar select', '');
    await page.fill('.sm-toolbar .rx-search', '16–18');
    assert((await page.locator('.sm-mat').count()) === 1, '검색');
    await page.fill('.sm-toolbar .rx-search', '');
    const before = await page.locator('.sm-mat .rx-item-title').allInnerTexts();
    await page.locator('.sm-mat').nth(1).locator('button[aria-label="위로"]').click();
    await settle(page);
    const after = await page.locator('.sm-mat .rx-item-title').allInnerTexts();
    assert(after[0] === before[1] && after[1] === before[0], JSON.stringify({ before, after }));
    const s = await active(page);
    assert(s.materials[0].title === after[0], 'DB 순서');
    await page.locator('.sm-mat').nth(0).locator('button[aria-label="아래로"]').click();
    return after.slice(0, 2).join(' ↔ ');
  });
  await page.locator('.sm-mat', { hasText: '사랑의 동기' }).locator('.sm-mat-main').click();
  await shot(page, 'sermon-03-materials.png');

  await check('개요 — 핵심 메시지 · 기본 구성(서론/본론1–3/적용/결론) · 블록 편집', async () => {
    await tab(page, 'outline');
    await page.fill('input[aria-label="핵심 메시지"]', '[테스트] 하나님은 먼저 사랑하신다');
    await page.click('button:has-text("기본 구성으로 시작")');
    await page.waitForSelector('.sm-block');
    const labels = await page.locator('.sm-block-label').evaluateAll((xs) => xs.map((x) => x.value));
    assert(JSON.stringify(labels) === JSON.stringify(['서론', '본론 1', '본론 2', '본론 3', '적용', '결론']), JSON.stringify(labels));
    await page.locator('.sm-block').nth(0).locator('.sm-block-title').fill('사랑의 질문');
    await page.locator('.sm-block').nth(0).locator('textarea').fill('서론 내용 테스트');
    await page.locator('.sm-block').nth(1).locator('.sm-block-title').fill('주신 사랑');
    await page.locator('.sm-block').nth(1).locator('textarea').fill('본론 1 내용 테스트');
    await settle(page, 700);
    const s = await active(page);
    assert(s.message === '[테스트] 하나님은 먼저 사랑하신다' && s.outline.length === 6 && s.outline[0].title === '사랑의 질문', JSON.stringify(s.outline[0]));
    return `${s.outline.length}개 블록`;
  });

  await check('개요 — 블록 추가·삭제 · ▲▼ 이동 · 끌어 놓기 · 접기 · 색', async () => {
    await page.click('button:has-text("+ 구성 블록 추가")');
    assert((await page.locator('.sm-block').count()) === 7, '추가');
    await page.locator('.sm-block').nth(6).locator('button:has-text("삭제")').click();
    assert((await page.locator('.sm-block').count()) === 6, '삭제');
    await page.locator('.sm-block').nth(1).locator('button[aria-label="위로"]').click();
    await settle(page, 300);
    let lab = await page.locator('.sm-block-label').evaluateAll((xs) => xs.map((x) => x.value));
    assert(lab[0] === '본론 1' && lab[1] === '서론', JSON.stringify(lab));
    await page.locator('.sm-block').nth(0).locator('.sm-drag').dragTo(page.locator('.sm-block').nth(1));
    await settle(page, 300);
    lab = await page.locator('.sm-block-label').evaluateAll((xs) => xs.map((x) => x.value));
    assert(lab[0] === '서론' && lab[1] === '본론 1', '끌어 놓기 ' + JSON.stringify(lab));
    await page.locator('.sm-block').nth(5).locator('button[aria-label="접기"]').click();
    assert((await page.locator('.sm-block').nth(5).locator('textarea').count()) === 0, '접기');
    await page.locator('.sm-block').nth(0).locator('.sm-colors .rx-color').nth(2).click();
    await settle(page);
    const s = await active(page);
    assert(s.outline[5].collapsed === true && s.outline[0].color === (await page.locator('.sm-block').nth(0).locator('.sm-colors .rx-color').nth(2).getAttribute('aria-label')).replace('색 ', ''), '접기·색 저장');
    return lab.join(' · ');
  });

  await check('개요 블록 ↔ 자료 연결 · 연결된 연구 원본 열람', async () => {
    await page.locator('.sm-block').nth(1).locator('button:has-text("+ 자료 연결")').click();
    await page.locator('.rx-menu button', { hasText: '사랑의 동기' }).click();
    await page.waitForSelector('.sm-block >> nth=1 >> .sm-link-chip');
    await page.locator('.sm-block').nth(1).locator('.sm-link-title').click();
    await page.waitForSelector('.sm-peek h2:has-text("사랑의 동기")');
    await page.click('.sm-peek button[aria-label="닫기"]');
    const s = await active(page);
    const mid = s.materials.find((m) => m.source?.studyId === 't-overlap').id;
    assert(s.outline[1].materialIds.includes(mid), '연결 저장');
    return '본론 1 ↔ 연구 자료';
  });
  await shot(page, 'sermon-04-outline.png');

  await check('개요 → 원고에 선택 삽입 · 이후 개요를 고쳐도 원고는 덮어쓰지 않음', async () => {
    await page.locator('.sm-block').nth(0).locator('button:has-text("원고에 넣기")').click();
    await settle(page);
    let s = await active(page);
    assert(s.manuscript.rich.includes('<h2') && s.manuscript.rich.includes('사랑의 질문') && s.manuscript.body.includes('서론 내용 테스트'), s.manuscript.rich);
    await page.locator('.sm-block').nth(0).locator('.sm-block-title').fill('바뀐 서론 제목');
    await settle(page, 700);
    s = await active(page);
    assert(s.manuscript.rich.includes('사랑의 질문') && !s.manuscript.rich.includes('바뀐 서론 제목'), '원고가 덮어써짐');
    return '원고는 독립 보존';
  });

  await check('자료함 → 원고에 연구 참조 카드 삽입 (출처: 연구 ID·본문·제목·발췌·시각)', async () => {
    await tab(page, 'materials');
    await page.locator('.sm-mat', { hasText: '사랑의 동기' }).locator('.sm-mat-main').click();
    await page.click('button:has-text("→ 원고에 넣기")');
    await settle(page);
    const s = await active(page);
    const m = s.manuscript.rich.match(/<aside[^>]*data-ref-card[^>]*>/)?.[0] ?? '';
    assert(m.includes('data-study="t-overlap"') && m.includes('data-refs="요 3:16"') && m.includes('data-title="[테스트] 사랑의 동기"') && /data-at="\d{4}-/.test(m) && m.includes('data-text="설교용으로 고친 발췌"'), m);
    return m.slice(0, 120) + '…';
  });

  await check('원고 — Tiptap 서식(굵게)·고정 도구막대 · 글자 수 · 예상 시간(사용자 속도) · 마지막 저장 · 연결 연구 수', async () => {
    await tab(page, 'manuscript');
    await page.waitForSelector(ms);
    assert((await page.locator('.sm-manuscript .rt-toolbar').count()) === 1, '도구막대');
    await page.click(ms);
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('하나님이 세상을 이처럼 사랑하사 ');
    await page.keyboard.press('Control+b');
    await page.keyboard.insertText('독생자를 주셨으니');
    await page.keyboard.press('Control+b');
    await settle(page, 800);
    let s = await active(page);
    assert(/<strong>독생자를 주셨으니<\/strong>/.test(s.manuscript.rich), s.manuscript.rich.slice(-200));
    const foot = await page.locator('.sm-ms-foot').innerText();
    assert(/글자 \d+자/.test(foot.replace(/,/g, '')) && foot.includes('예상 약') && foot.includes('마지막 저장') && foot.includes('연결된 연구 2개'), foot);
    const chars = Number((await page.locator('.sm-ms-foot b').nth(0).innerText()).replace(/,/g, ''));
    const want = (pace) => Math.max(0.5, Math.round((chars / pace) * 2) / 2);
    const m1 = Number(await page.locator('.sm-ms-foot b').nth(1).innerText());
    assert(m1 === want(280), `280자/분 ${m1} ≠ ${want(280)}`);
    await page.fill('input[aria-label="말하는 속도(분당 글자 수)"]', '60');
    await settle(page, 300);
    const m2 = Number(await page.locator('.sm-ms-foot b').nth(1).innerText());
    assert(m2 === want(60) && (await active(page)).pace === 60, `60자/분 ${m2} ≠ ${want(60)}`);
    await page.fill('input[aria-label="말하는 속도(분당 글자 수)"]', '280');
    // 툴바 고정: 원고 영역을 스크롤해도 도구막대가 제자리
    const y0 = await page.locator('.sm-manuscript .rt-toolbar').evaluate((e) => e.getBoundingClientRect().top);
    await page.locator('.sm-ms-scroll').evaluate((e) => (e.scrollTop = 9999));
    const y1 = await page.locator('.sm-manuscript .rt-toolbar').evaluate((e) => e.getBoundingClientRect().top);
    assert(Math.abs(y0 - y1) < 1, `도구막대 이동 ${y0}→${y1}`);
    return foot.replace(/\s+/g, ' ');
  });
  await page.locator('.sm-ms-scroll').evaluate((e) => (e.scrollTop = 0));
  await shot(page, 'sermon-05-manuscript.png');

  await check('원고 속 연구 카드: 본문과 구분 · 클릭하면 원본 열람 · 숨기기', async () => {
    const card = page.locator(`${ms} aside[data-ref-card]`);
    assert((await card.count()) === 1, '카드 없음');
    const st = await card.evaluate((e) => ({ ce: e.getAttribute('contenteditable'), border: getComputedStyle(e).borderStyle, text: e.innerText }));
    assert(st.ce === 'false' && st.border === 'dashed' && st.text.includes('연구 자료'), JSON.stringify(st));
    await card.click();
    await page.waitForSelector('.sm-peek h2:has-text("사랑의 동기")');
    const used = await page.locator('.sm-peek .sm-used').innerText();
    assert(used.includes('[테스트] 하나님의 사랑'), used);
    await page.click('.sm-peek button[aria-label="닫기"]');
    await page.check('.sm-check input');
    assert(!(await card.isVisible()), '숨김 안 됨');
    await page.uncheck('.sm-check input');
    return '편집 불가 블록 · 점선 · 열람 창에 사용 설교 표시';
  });


  // ── 본문 탐색 · 열람 · 자동 저장 보강 ──
  await check('관련 본문 칩으로 이동 → 주본문으로 복귀 (주본문은 그대로)', async () => {
    await page.locator('.sm-meta button.sm-ref:not(.main)', { hasText: '롬 5:8' }).click();
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '로마서' && document.querySelector('.ch-num')?.textContent === '5');
    await settle(page, 700);
    const top = await page.locator('#v8').evaluate((e) => e.getBoundingClientRect().top);
    assert(top > 0 && top < 900, `롬 5:8 위치 ${top}`);
    assert((await page.locator('.sm-ref.main').innerText()).includes('요 3:16'), '주본문이 바뀜');
    await page.click('.sm-ref.main');
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '3');
    return '롬 5:8 → 요 3:16';
  });
  await check('본문의 연구 번호(배지) → 설교 모드에서는 읽기 전용 열람 · Esc 로 닫기', async () => {
    await page.locator('#v17 .vbadge').first().scrollIntoViewIfNeeded();
    await page.locator('#v17 .vbadge').first().click();
    await page.waitForSelector('.sm-peek h2');
    const t = await page.locator('.sm-peek h2').innerText();
    assert((await page.locator('.mode-btn.on').getAttribute('data-mode')) === 'sermon', '모드가 바뀜');
    assert((await page.locator('.sm-peek [contenteditable="true"], .sm-peek textarea, .sm-peek input').count()) === 0, '열람 창이 편집 가능');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.sm-peek', { state: 'detached' });
    return t;
  });
  await check('열람 창 → 연구 모드에서 열기(원본 편집) → 설교로 돌아오면 같은 설교', async () => {
    await page.locator('#v16 .vbadge').first().click();
    await page.waitForSelector('.sm-peek h2');
    const t = await page.locator('.sm-peek h2').innerText();
    await page.click('.sm-peek button:has-text("연구 모드에서 열기")');
    await page.waitForSelector('.rx-editor .rx-title');
    const got = await page.locator('.rx-editor .rx-title').evaluate((e) => e.value ?? e.textContent);
    assert(got === t, `${got} ≠ ${t}`);
    await mode(page, 'sermon');
    await page.waitForSelector('[data-sermon-work]');
    assert((await page.locator('.sm-title').inputValue()) === '[테스트] 하나님의 사랑', '다른 설교');
    return t;
  });
  await check('자동 저장 — 입력 직후 바로 새로고침해도 유실 없음', async () => {
    await page.fill('.sm-title', '[테스트] 하나님의 사랑 (저장 확인)');
    await page.reload();
    await ready(page);
    await page.waitForSelector('.sm-title');
    const v = await page.locator('.sm-title').inputValue();
    await page.fill('.sm-title', '[테스트] 하나님의 사랑');
    await settle(page, 700);
    assert(v === '[테스트] 하나님의 사랑 (저장 확인)', v);
    return '새로고침 직전 입력 보존';
  });
  await tab(page, 'manuscript');
  await page.waitForSelector(ms);

  await check('원고 화면 3단 / 2단 / 전체 화면 집중', async () => {
    await page.click('.sm-view[data-view="two"]');
    await page.waitForSelector('.sm-side-wrap.folded');
    await page.click('.sm-view[data-view="focus"]');
    await page.waitForSelector('.sm-work-wrap.focus');
    const r = await page.locator('.sm-work-wrap').evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, pos: getComputedStyle(e).position }; });
    assert(r.pos === 'fixed' && r.w >= 1400, JSON.stringify(r));
    await shot(page, 'sermon-06-focus.png');
    await page.click('.sm-view[data-view="three"]');
    await page.waitForSelector('.sm-side-wrap:not(.folded)');
    assert((await page.locator('.sm-work-wrap.focus').count()) === 0, '집중 해제');
    return '2단: 목록 접힘 · 집중: 고정 전체 화면';
  });

  await check('패널 크기 조절 · 접기/펼치기 · 각 패널 독립 스크롤', async () => {
    const w0 = await page.locator('.sm-side-wrap').evaluate((e) => e.getBoundingClientRect().width);
    const h = page.locator('.sm-side-wrap .rx-resizer');
    const b = await h.boundingBox();
    await page.mouse.move(b.x + 5, b.y + 300);
    await page.mouse.down();
    await page.mouse.move(b.x + 65, b.y + 300, { steps: 5 });
    await page.mouse.up();
    await settle(page);
    const w1 = await page.locator('.sm-side-wrap').evaluate((e) => e.getBoundingClientRect().width);
    assert(w1 > w0 + 40, `${w0}→${w1}`);
    const st = await idb(page, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => res(q.result.value.sermonPanels); }));
    assert(Math.round(st.list) === Math.round(w1), JSON.stringify(st));
    await page.click('.sm-side .rx-fold');
    await page.waitForSelector('.sm-side-wrap.folded');
    await page.click('.sm-side-wrap .rx-rail');
    await page.waitForSelector('.sm-side');
    const ov = await page.evaluate(() => ['.sm-side', '.sm-ms-scroll'].map((s) => getComputedStyle(document.querySelector(s)).overflowY));
    assert(ov.every((x) => x === 'auto'), JSON.stringify(ov));
    return `${Math.round(w0)}→${Math.round(w1)}px 저장`;
  });

  // ── 출처 추적 ──
  await check('연구 → 이 연구를 활용한 설교 표시 · 눌러서 설교로 이동', async () => {
    await mode(page, 'study');
    await page.waitForSelector('.rx-item');
    await page.locator('.rx-item', { hasText: '사랑의 동기' }).locator('.rx-item-main').click();
    assert(/설교 ‘\[테스트\] 하나님의 사랑’/.test(await page.locator('[data-testid="rx-used-brief"]').innerText()), '머리의 간단한 설교 정보');
    await openCtx(page);
    await page.waitForSelector('.rx-used');
    const t = await page.locator('.rx-used').innerText();
    assert(t.includes('[테스트] 하나님의 사랑'), t);
    await shot(page, 'sermon-07-source-tracking.png');
    await page.click('.rx-used .rx-used-item');
    await page.waitForSelector('[data-sermon-work]');
    assert((await page.locator('.mode-btn[data-mode="sermon"]').getAttribute('aria-pressed')) === 'true' || (await page.locator('.mode-btn[data-mode="sermon"].on').count()) === 1, '설교 모드 아님');
    assert((await page.locator('.sm-title').inputValue()) === '[테스트] 하나님의 사랑', '다른 설교');
    return t.replace(/\s+/g, ' ');
  });

  await check('원본 연구 수정 → 설교 발췌 불변', async () => {
    await putStudies(page, [{ ...STUDIES[1], body: '원본을 나중에 고침', updatedAt: '2026-06-01T00:00:00.000Z' }]);
    await settle(page);
    const s = await active(page);
    const m = s.materials.find((x) => x.source?.studyId === 't-range');
    assert(m.excerpt === STUDIES[1].body, m.excerpt);
    return '발췌는 담을 때 내용 유지';
  });

  // ── 복제 / 아카이브 ──
  let B = null;
  await check('설교 복제 → 새 ID · 원래 설교 불변', async () => {
    const before = await active(page);
    await page.click('.sm-head button[aria-label="설교 관리"]');
    await page.click('.rx-menu button:has-text("복제")');
    await page.waitForFunction((id) => document.querySelector('[data-sermon-work]')?.dataset.sermonWork !== id, before.id);
    await settle(page);
    B = await active(page);
    const all = await sermonsOf(page);
    const orig = all.find((s) => s.id === before.id);
    assert(B.id !== before.id && B.title.endsWith('(사본)') && B.materials.length === before.materials.length && B.status === 'draft', B.title);
    assert(JSON.stringify(orig) === JSON.stringify(before), '원래 설교가 바뀜');
    return `${before.id} → ${B.id}`;
  });

  await check('상태는 수동으로만 · 상태/즐겨찾기/예배/태그 필터 · 제목·원고·본문·연구 검색 (아카이브)', async () => {
    await page.fill('.sm-title', '[테스트] 지난 설교 — 빛으로 오라');
    await page.selectOption('.sm-meta select[aria-label="설교 상태"]', 'preached');
    await page.click('.sm-title-row .sm-star');
    await settle(page, 700);
    // 원래 설교 상태는 그대로 준비 중
    const all = await sermonsOf(page);
    assert(all.find((s) => s.id === A.id).status === 'draft', '다른 설교 상태가 바뀜');
    const search = async (q) => { await page.fill('.sm-side .rx-search', q); await settle(page, 200); return page.locator('.sm-item .rx-item-title').allInnerTexts(); };
    assert((await search('독생자')).length === 2, '원고 검색');
    assert((await search('빛으로')).length === 1, '제목 검색');
    assert((await search('요 3:16')).length === 2, '본문 검색');
    assert((await search('사랑의 동기')).length === 2, '사용 연구 검색');
    assert((await search('2026-12-06')).length === 1, '날짜 검색 (복제본은 날짜를 비움)');
    await search('');
    await page.click('.sm-chip:has-text("설교 완료")');
    assert((await page.locator('.sm-item').count()) === 1, '상태 필터');
    await page.click('.sm-chip:has-text("즐겨찾기")');
    assert((await page.locator('.sm-item').count()) === 1, '즐겨찾기 필터');
    await page.click('.sm-chip:has-text("전체")');
    await page.click('.sm-side .rx-tag:has-text("#사랑")');
    assert((await page.locator('.sm-item').count()) === 2, '태그 필터');
    await page.click('.sm-side .rx-tag:has-text("#사랑")');
    await shot(page, 'sermon-08-archive.png');
    return '검색 5종 · 필터 4종';
  });

  await check('같은 본문의 과거 설교 표시 · 원본을 바꾸지 않고 자료로 재사용', async () => {
    await page.locator('.sm-item', { hasText: '하나님의 사랑' }).locator('.sm-item-main').click();
    await page.waitForSelector('.sm-related li[data-past]');
    const before = (await sermonsOf(page)).find((s) => s.id === B.id);
    await page.click(`.sm-related li[data-past="${B.id}"] .sm-add`);
    await settle(page);
    const s = await active(page);
    const m = s.materials.find((x) => x.source?.kind === 'sermon');
    assert(m && m.source.sermonId === B.id && m.type === 'sermon', JSON.stringify(m));
    const after = (await sermonsOf(page)).find((s) => s.id === B.id);
    assert(JSON.stringify(after) === JSON.stringify(before), '과거 설교가 바뀜');
    return m.title;
  });

  await check('설교 삭제 → 연구 노트 보존 · 실행 취소로 복원', async () => {
    await page.locator('.sm-item', { hasText: '빛으로' }).locator('.rx-item-menu').click();
    await page.click('.rx-menu button:has-text("설교 삭제")');
    await page.waitForSelector('.toast:has-text("연구 노트는 그대로")');
    await settle(page);
    assert((await sermonsOf(page)).length === 1, '삭제 안 됨');
    assert((await getAllOf(page, 'studyNotes')).length === STUDIES.length, '연구가 지워짐');
    await page.click('.toast-undo');
    await settle(page);
    assert((await sermonsOf(page)).length === 2 && (await page.locator('.sm-item').count()) === 2, '복원 안 됨');
    return '삭제 → 연구 5개 그대로 → 실행 취소';
  });

  await check('원본 연구 삭제 → 설교 보존 · 끊긴 연결 표시', async () => {
    await page.locator('.sm-item', { hasText: '하나님의 사랑' }).locator('.sm-item-main').click();
    await delStudy(page, 't-range');
    await mode(page, 'read');
    await page.reload();
    await ready(page);
    await mode(page, 'sermon');
    await page.waitForSelector('[data-sermon-work]');
    await tab(page, 'materials');
    const t = await page.locator('.sm-mat', { hasText: '16–18절' }).locator('.rx-item-ref').innerText();
    assert(t.includes('원본 연결 끊김'), t);
    await page.locator('.sm-mat', { hasText: '16–18절' }).locator('.sm-mat-main').click();
    assert((await page.locator('.sm-source.broken').innerText()).includes('삭제'), '상세 경고');
    const s = await active(page);
    assert(s.materials.find((x) => x.source?.studyId === 't-range').excerpt === STUDIES[1].body, '발췌 사라짐');
    return t;
  });

  await check('새로고침 후 설교 모드·열린 설교·원고 유지', async () => {
    assert((await page.locator('.sm-title').inputValue()) === '[테스트] 하나님의 사랑', '열린 설교');
    await tab(page, 'manuscript');
    await page.waitForSelector(`${ms} strong:has-text("독생자를 주셨으니")`);
    return '유지';
  });

  // ── 강단 보기 ──
  await check('강단 보기 — 읽기 전용 · 편집 UI/연구 카드 숨김 · 원고 표시', async () => {
    await page.click('.sm-head button:has-text("강단 보기")');
    await page.waitForSelector('.pulpit .pl-text');
    const r = await page.evaluate(() => ({
      ce: document.querySelectorAll('.pulpit [contenteditable="true"], .pulpit input, .pulpit textarea').length,
      card: [...document.querySelectorAll('.pulpit aside[data-ref-card]')].map((a) => getComputedStyle(a).display),
      text: document.querySelector('.pl-text').innerText,
      toolbar: document.querySelectorAll('.pulpit .rt-toolbar').length,
    }));
    assert(r.ce === 0 && r.toolbar === 0, JSON.stringify(r));
    assert(r.card.length === 1 && r.card[0] === 'none', JSON.stringify(r.card));
    assert(r.text.includes('독생자를 주셨으니') && !r.text.includes('설교용으로 고친 발췌'), r.text.slice(0, 200));
    return '편집 요소 0 · 카드 숨김';
  });
  await shot(page, 'sermon-09-pulpit-light.png');

  await check('강단 보기 — 글자 크기·줄 간격·다음/이전 단락·개요 이동·진행률', async () => {
    const fs0 = await page.locator('.pl-text').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    await page.click('button[aria-label="글자 크게"]');
    await page.click('button[aria-label="글자 크게"]');
    const fs1 = await page.locator('.pl-text').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    assert(fs1 === fs0 + 4, `${fs0}→${fs1}`);
    const lh0 = await page.locator('.pl-val[aria-label="줄 간격"]').innerText();
    await page.click('button[aria-label="줄 간격 넓게"]');
    assert((await page.locator('.pl-val[aria-label="줄 간격"]').innerText()) !== lh0, '줄 간격');
    await page.click('button[aria-label="다음 단락"]');
    await settle(page, 700);
    const cur = await page.evaluate(() => [...document.querySelectorAll('.pl-text > *')].filter((e) => e.tagName !== 'ASIDE' && (e.textContent.trim() || e.querySelector('img,hr'))).findIndex((e) => e.classList.contains('pl-cur')));
    assert(cur >= 1, `현재 단락 ${cur}`);
    await page.click('button[aria-label="이전 단락"]');
    await settle(page, 700);
    await page.click('.pl-bar button:has-text("개요 이동")');
    await page.click('.pl-outline button:has-text("사랑의 질문")');
    await settle(page, 600);
    const pr = await page.locator('.pl-progress-text').innerText();
    assert(/\d+%/.test(pr), pr);
    return `글자 ${fs0}→${fs1}px · 진행 ${pr}`;
  });

  await check('강단 보기 — 경과 시간 시작/정지/초기화 · 화면 꺼짐 방지(미지원 시 안내) · 전체 화면 대체', async () => {
    await page.click('.pl-timer button:has-text("시작")');
    await page.waitForTimeout(2200);
    await page.click('.pl-timer button:has-text("정지")');
    const t = await page.locator('.pl-time').innerText();
    assert(t >= '00:02', t);
    await page.waitForTimeout(1200);
    assert((await page.locator('.pl-time').innerText()) === t, '정지 안 됨');
    await page.click('.pl-timer button:has-text("초기화")');
    assert((await page.locator('.pl-time').innerText()) === '00:00', '초기화');
    const wl = page.locator('.pl-bar button', { hasText: /꺼짐|켜짐/ });
    await wl.click();
    await settle(page, 400);
    const w = await wl.innerText();
    assert(['화면 켜짐 유지 중', '꺼짐 방지 미지원'].includes(w), w);
    await page.click('.pl-head button:has-text("전체 화면")');
    await settle(page, 400);
    assert((await page.locator('.pulpit').isVisible()), '강단 보기 사라짐');
    return `타이머 ${t} · 꺼짐 방지: ${w}`;
  });

  await check('강단 보기 — 어두운 지면 · 마지막 위치·설정 기억 · 닫으면 작업 화면 복귀', async () => {
    if (await page.evaluate(() => !!document.fullscreenElement)) await page.evaluate(() => document.exitFullscreen());
    await page.click('.pl-bar button:has-text("어두운 지면")');
    const bg = await page.locator('.pulpit').evaluate((e) => getComputedStyle(e).backgroundColor);
    assert(bg === 'rgb(22, 19, 15)', bg);
    await page.click('button[aria-label="다음 단락"]');
    await page.click('button[aria-label="다음 단락"]');
    await settle(page, 1200);
    await shot(page, 'sermon-10-pulpit-dark.png');
    const cur = await page.evaluate(() => [...document.querySelectorAll('.pl-text > *')].filter((e) => e.tagName !== 'ASIDE' && (e.textContent.trim() || e.querySelector('img,hr'))).findIndex((e) => e.classList.contains('pl-cur')));
    await page.click('.pl-btn.close');
    await page.waitForSelector('.pulpit', { state: 'detached' });
    await page.waitForSelector('[data-sermon-work]');
    await settle(page, 600);
    const s = await active(page);
    assert(s.pulpit.dark === true && s.pulpit.block === cur && s.pulpit.fontSize >= 28, JSON.stringify(s.pulpit));
    await page.click('.sm-head button:has-text("강단 보기")');
    await page.waitForSelector('.pulpit.dark .pl-text');
    await settle(page, 400);
    const cur2 = await page.evaluate(() => [...document.querySelectorAll('.pl-text > *')].filter((e) => e.tagName !== 'ASIDE' && (e.textContent.trim() || e.querySelector('img,hr'))).findIndex((e) => e.classList.contains('pl-cur')));
    assert(cur2 === cur, `${cur} → ${cur2}`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pulpit', { state: 'detached' });
    return `단락 ${cur} 기억 · 어두운 지면 기억`;
  });


  await check('강단 보기 — 화면 꺼짐 방지: 다른 앱에 갔다 돌아오면 다시 잡음 (모의 API)', async () => {
    await page.evaluate(() => {
      window.__wl = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wl++; return { release: async () => {} }; } } });
    });
    await page.click('.sm-head button:has-text("강단 보기")');
    await page.waitForSelector('.pulpit .pl-text');
    const wl = page.locator('.pl-bar button', { hasText: /꺼짐|켜짐/ });
    await wl.click();
    await page.waitForFunction(() => window.__wl === 1);
    assert((await wl.innerText()) === '화면 켜짐 유지 중', await wl.innerText());
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => window.__wl === 2);
    await wl.click();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await settle(page, 300);
    const n = await page.evaluate(() => window.__wl);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pulpit', { state: 'detached' });
    assert(n === 2, `끈 뒤에도 다시 잡음 ${n}`);
    return '켜기 1 · 복귀 시 재요청 1 · 끈 뒤 재요청 0';
  });

  // ── 인쇄 · 내보내기 ──
  await check('인쇄 — 원고만/개요만/개요+원고/자료 포함 선택 · 미리보기 · 편집 UI 없음 · 브라우저 인쇄', async () => {
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('.sm-head button:has-text("인쇄")');
    await page.waitForSelector('.sm-print');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.sm-print', { state: 'detached' });
    await page.click('.sm-head button:has-text("인쇄")');
    await page.waitForSelector('.sm-print');
    const pv = page.locator('.sm-print-preview .sp');
    assert((await pv.locator('.sp-ms').count()) === 1 && (await pv.locator('.sp-outline').count()) === 0, '기본: 원고만');
    const head = await pv.locator('.sp-head').innerText();
    assert(head.includes('[테스트] 하나님의 사랑') && head.includes('요 3:16') && head.includes('2026-12-06'), head);
    assert(!(await pv.locator('aside[data-ref-card]').isVisible()), '기본: 연구 카드 숨김');
    await page.check('input[name="sp-part"] >> nth=1');
    assert((await pv.locator('.sp-ms').count()) === 0 && (await pv.locator('.sp-outline').count()) === 1, '개요만');
    await page.check('input[name="sp-part"] >> nth=2');
    await page.check('.sm-print-side .check:has-text("연구 자료") input');
    assert((await pv.locator('.sp-ms').count()) === 1 && (await pv.locator('.sp-outline').count()) === 1 && (await pv.locator('.sp-mat').count()) >= 4, '개요+원고+자료');
    assert((await pv.locator('button, input, textarea, [contenteditable]').count()) === 0, '편집 UI 포함');
    await page.click('.sm-print-side button:has-text("인쇄 · PDF 저장")');
    await page.waitForFunction(() => window.__printed === 1);
    assert((await page.locator('#print-root .sp .sp-outline').count()) === 1, '인쇄 영역');
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: path.join(OUT, 'sermon-13-print.png'), fullPage: true });
    const vis = await page.evaluate(() => ({ root: getComputedStyle(document.getElementById('root')).display, pr: getComputedStyle(document.getElementById('print-root')).display }));
    await page.emulateMedia({ media: 'screen' });
    assert(vis.root === 'none' && vis.pr === 'block', JSON.stringify(vis));
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.waitForFunction(() => !document.querySelector('#print-root .sp'));
    return '선택 4종 · 인쇄 시 앱 화면 숨김';
  });

  await check('내보내기 — 텍스트(.txt) · 서식 HTML(.html, 정제됨)', async () => {
    await page.click('.sm-head button[aria-label="설교 관리"]');
    const [d1] = await Promise.all([page.waitForEvent('download'), page.click('.rx-menu button:has-text(".txt")')]);
    const p1 = path.join(TMP, 'sermon.txt');
    await d1.saveAs(p1);
    const txt = fs.readFileSync(p1, 'utf8');
    assert(txt.includes('[테스트] 하나님의 사랑') && txt.includes('독생자를 주셨으니') && !txt.includes('<'), txt.slice(0, 200));
    await page.click('.sm-head button[aria-label="설교 관리"]');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.click('.rx-menu button:has-text(".html")')]);
    const p2 = path.join(TMP, 'sermon.html');
    await d2.saveAs(p2);
    const html = fs.readFileSync(p2, 'utf8');
    assert(html.includes('<strong>독생자를 주셨으니</strong>') && !/<script(?![^>]*application\/ld)/i.test(html) && !/\son\w+\s*=/i.test(html), html.slice(0, 300));
    return `${d1.suggestedFilename()} · ${d2.suggestedFilename()}`;
  });

  // ── 백업 · 복원 ──
  let backupPath = '';
  await check('백업에 설교 포함 (schemaVersion 1 유지)', async () => {
    await page.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    backupPath = path.join(TMP, 'sermon-backup.json');
    await dl.saveAs(backupPath);
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(b.schemaVersion === 1 && b.data.sermons.length === 2 && b.counts.sermons === 2, JSON.stringify(b.counts));
    assert(b.data.studyNotes.length === STUDIES.length - 1, '연구');
    await page.keyboard.press('Escape');
    return JSON.stringify(b.counts);
  });

  console.log('\n[복원 — 새 프로필]');
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const fp = await fresh.newPage();
  track(fp);
  global.cur = fp;
  await fp.goto(URL);
  await ready(fp);
  await check('설교 포함 백업 복원 → 설교·자료·개요·원고·출처 그대로', async () => {
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    // 키 순서와 기본값 채움(접힘 false)만 다를 수 있으므로 정규화해 비교한다
    const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => !(k === 'collapsed' && v[k] === false)).map((k) => [k, canon(v[k])])) : v;
    const got = (await sermonsOf(fp)).sort((a, b) => a.id.localeCompare(b.id)).map(canon);
    const want = JSON.parse(fs.readFileSync(backupPath, 'utf8')).data.sermons.sort((a, b) => a.id.localeCompare(b.id)).map(canon);
    assert(want.every((x) => !('now' in x)), '저장 기록에 임시 필드');
    const diff = got.flatMap((g, i) => Object.keys({ ...g, ...want[i] }).filter((k) => JSON.stringify(g[k]) !== JSON.stringify(want[i]?.[k])).map((k) => `${k}: ${JSON.stringify(g[k]).slice(0, 160)} ≠ ${JSON.stringify(want[i]?.[k]).slice(0, 160)}`));
    assert(diff.length === 0, '내용 차이 ' + diff.join(' | '));
    await mode(fp, 'sermon');
    await fp.waitForSelector('.sm-item');
    assert((await fp.locator('.sm-item').count()) === 2, '목록');
    return `${got.length}개 동일`;
  });
  await check('설교가 없는 예전 백업도 그대로 복원 (하위 호환)', async () => {
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    delete b.data.sermons;
    delete b.counts.sermons;
    b.data.studyNotes = b.data.studyNotes.map((n) => ({ ...n, id: `old-${n.id}` }));
    const p = path.join(TMP, 'sermon-old-backup.json');
    fs.writeFileSync(p, JSON.stringify(b));
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', p);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    assert((await sermonsOf(fp)).length === 2, '설교가 사라짐');
    assert((await getAllOf(fp, 'studyNotes')).filter((n) => n.id.startsWith('old-')).length === STUDIES.length - 1, '연구');
    return '설교 2 유지 · 연구 추가';
  });
  await check('악성 설교 백업 정제 (script·on* 속성·javascript: · 위조 연구 카드)', async () => {
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    const s = { ...b.data.sermons[0], id: 'xss-sermon', title: '<img src=x onerror=alert(1)>XSS', updatedAt: '2030-01-01T00:00:00.000Z' };
    s.manuscript = {
      body: 'x',
      rich: '<p>ok<script>window.__pwned=1</script><img src=x onerror="window.__pwned=2"><a href="javascript:window.__pwned=3">l</a></p><aside data-ref-card data-study="../../evil" data-text="<b onclick=1>t</b>" onclick="window.__pwned=4" data-refs="요 3:16"></aside>',
    };
    b.data.sermons = [s];
    const p = path.join(TMP, 'sermon-xss.json');
    fs.writeFileSync(p, JSON.stringify(b));
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', p);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    const got = (await sermonsOf(fp)).find((x) => x.id === 'xss-sermon');
    const bad = await fp.evaluate((h) => {
      const d = new DOMParser().parseFromString(`<body>${h}</body>`, 'text/html');
      return [...d.body.querySelectorAll('*')].flatMap((e) => [
        ...(/^(SCRIPT|IFRAME|OBJECT|EMBED|STYLE)$/.test(e.tagName) ? [e.tagName] : []),
        ...[...e.attributes].filter((a) => /^on/i.test(a.name) || /javascript:/i.test(a.value)).map((a) => `${e.tagName}@${a.name}`),
      ]);
    }, got.manuscript.rich);
    assert(bad.length === 0, bad.join(','));
    assert(!/data-study="\.\.\//.test(got.manuscript.rich), '위조 연구 ID');
    if ((await fp.locator('.sm-side').count()) === 0) await mode(fp, 'sermon');
    await fp.locator('.sm-item', { hasText: 'XSS' }).locator('.sm-item-main').click();
    await tab(fp, 'manuscript');
    await fp.waitForSelector(ms);
    await fp.click('.sm-head button:has-text("강단 보기")');
    await fp.waitForSelector('.pulpit .pl-text');
    await settle(fp, 500);
    assert((await fp.evaluate(() => window.__pwned)) === undefined, '스크립트 실행됨');
    await fp.keyboard.press('Escape');
    return got.manuscript.rich.slice(0, 140);
  });
  await fresh.close();
  global.cur = page;

  // ── 오프라인 ──
  console.log('\n[오프라인]');
  await check('오프라인: 읽기 · 설교 생성 · 자료 담기 · 개요 · 원고 · 자동 저장 · 강단 보기', async () => {
    await page.evaluate(async () => { await Promise.race([navigator.serviceWorker.ready, new Promise((_, r) => setTimeout(() => r(new Error('SW ready 시간 초과')), 60000))]); });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await ready(page); }
    await pc.setOffline(true);
    try {
      await page.reload();
      await ready(page);
      await mode(page, 'study');
      await page.waitForSelector('.rx-item');
      await mode(page, 'sermon');
      await page.waitForSelector('.sm-side');
      await clickVnum(page, 3);
      const n0 = (await sermonsOf(page)).length;
      await page.click('.sm-new');
      await page.waitForFunction(() => document.querySelector('.sm-title')?.value === '');
      await page.fill('.sm-title', '[테스트] 오프라인 설교');
      await page.click('.sm-related li[data-related="t-chapter"] .sm-add');
      await tab(page, 'outline');
      await page.click('button:has-text("+ 구성 블록 추가")');
      await page.locator('.sm-block-title').first().fill('오프라인 개요');
      await tab(page, 'manuscript');
      await page.waitForSelector(ms);
      await page.click(ms);
      await page.keyboard.insertText('오프라인에서 쓴 원고');
      await settle(page, 900);
      const s = await active(page);
      assert((await sermonsOf(page)).length === n0 + 1, '생성');
      assert(s.title === '[테스트] 오프라인 설교' && s.mainRefs[0]?.verse === 3 && s.materials.length === 1 && s.outline[0].title === '오프라인 개요' && s.manuscript.body.includes('오프라인에서 쓴 원고'), JSON.stringify(s).slice(0, 300));
      await page.click('.sm-head button:has-text("강단 보기")');
      await page.waitForSelector('.pulpit .pl-text:has-text("오프라인에서 쓴 원고")');
      await page.keyboard.press('Escape');
      return '모두 저장됨';
    } finally {
      await pc.setOffline(false);
    }
  });

  await check('외부 네트워크 요청 없음 · 콘솔 오류 없음 (PC)', async () => {
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
    return '0 · 0';
  });
  await pc.close();


  // ── 연구 데이터 ↔ 설교 데이터 독립성 ──
  console.log('\n[연구 데이터 ↔ 설교 데이터 독립성]');
  const ind = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const ip = await ind.newPage();
  track(ip);
  global.cur = ip;
  await ip.goto(URL);
  await ready(ip);
  {
    const jn3 = (await ip.evaluate(async () => (await (await fetch('bible/krv/JHN.json')).json()).chapters[2].verses));
    const ck = `${tid}:JHN:3`;
    const T = '2026-02-01T00:00:00.000Z';
    const v16 = jn3.find((x) => x.v === 16).t;
    const UL = [
      { id: 't-ul', translationId: tid, book: 'JHN', chapter: 3, chapterKey: ck, verse: 16, start: 0, end: 4, quote: v16.slice(0, 4), color: '#c0392b', createdAt: T, updatedAt: T },
      { id: 't-hl', translationId: tid, book: 'JHN', chapter: 3, chapterKey: ck, verse: 16, start: 5, end: 9, quote: v16.slice(5, 9), color: '#f6d78b', kind: 'highlight', createdAt: T, updatedAt: T },
    ];
    const NT = [{ id: 't-note', translationId: tid, book: 'JHN', chapter: 3, chapterKey: ck, verse: 16, underlineId: 't-ul', text: '테스트 필기', color: '#c0392b', order: 0, createdAt: T, updatedAt: T }];
    await idb(ip, (db, a) => new Promise((res) => { const tx = db.transaction(['underlines', 'notes', 'studyNotes'], 'readwrite'); a.UL.forEach((x) => tx.objectStore('underlines').put(x)); a.NT.forEach((x) => tx.objectStore('notes').put(x)); a.ST.forEach((x) => tx.objectStore('studyNotes').put(x)); tx.oncomplete = () => res(); }), { UL, NT, ST: STUDIES });
    const snap = async () => JSON.stringify(await Promise.all(['underlines', 'notes', 'studyNotes'].map(async (st) => (await getAllOf(ip, st)).sort((a, b) => a.id.localeCompare(b.id)))));
    await ip.reload();
    await ready(ip);
    await goChapter(ip, '요한복음', 3);
    const before = await snap();

    await check('설교 작업 전체(생성·담기·발췌 수정·개요·원고·카드·복제·강단·삭제)가 연구·밑줄·필기 기록을 바꾸지 않음', async () => {
      await mode(ip, 'sermon');
      await ip.waitForSelector('.sm-side');
      await clickVnum(ip, 16);
      await ip.click('.sm-sel-bar button:has-text("새 설교")');
      await ip.waitForSelector('[data-sermon-work]');
      if (await ip.locator('.sm-ref-listbtn:not(.on)').count()) await ip.click('.sm-ref-listbtn'); // 설교 목록은 필요할 때만
      await ip.fill('.sm-title', '[테스트] 독립성 확인');
      await ip.click('.sm-related li[data-related="t-overlap"] .sm-add');
      await ip.click('.sm-related li[data-related="t-chapter"] .sm-add');
      await ip.locator('.sm-mat', { hasText: '사랑의 동기' }).locator('.sm-mat-main').click();
      await ip.fill('textarea[aria-label="설교용 발췌"]', '설교에서만 고친 발췌');
      await ip.fill('.sm-mat-title', '설교에서만 고친 제목');
      await ip.click('button:has-text("→ 원고에 넣기")');
      await tab(ip, 'outline');
      await ip.click('button:has-text("기본 구성으로 시작")');
      await tab(ip, 'manuscript');
      await ip.waitForSelector(ms);
      await ip.click(ms);
      await ip.keyboard.press('Control+End');
      await ip.keyboard.insertText('독립성 원고');
      await settle(ip, 700);
      await ip.click('.sm-head button:has-text("강단 보기")');
      await ip.waitForSelector('.pulpit .pl-text');
      await ip.keyboard.press('Escape');
      await ip.click('.sm-head button[aria-label="설교 관리"]');
      await ip.click('.rx-menu button:has-text("복제")');
      await settle(ip, 600);
      assert((await snap()) === before, '설교 작업 중 연구 기록이 바뀜');
      for (const s of await sermonsOf(ip)) {
        await ip.locator(`.sm-item[data-sermon="${s.id}"] .rx-item-menu`).click();
        await ip.click('.rx-menu button:has-text("설교 삭제")');
        await settle(ip, 400);
      }
      assert((await sermonsOf(ip)).length === 0, '설교가 남음');
      await mode(ip, 'read');
      await ip.reload();
      await ready(ip);
      assert((await snap()) === before, '설교 삭제 후 연구 기록이 바뀜');
      const stores = (await getAllOf(ip, 'studyNotes')).map((n) => Object.keys(n)).flat();
      assert(!stores.some((k) => /sermon|material|outline|manuscript/i.test(k)), '연구 기록에 설교 필드');
      return `밑줄·형광펜 2 · 필기 1 · 연구 ${STUDIES.length} — 기록 동일`;
    });

    await check('연구 수정·삭제(연구 모드 UI)가 설교 기록을 바꾸지 않음 (발췌·참조 보존)', async () => {
      await mode(ip, 'sermon');
      await ip.waitForSelector('.sm-side');
      await clickVnum(ip, 16);
      await ip.click('.sm-sel-bar button:has-text("새 설교")');
      await ip.waitForSelector('[data-sermon-work]');
      if (await ip.locator('.sm-ref-listbtn:not(.on)').count()) await ip.click('.sm-ref-listbtn'); // 설교 목록은 필요할 때만
      await ip.click('.sm-related li[data-related="t-overlap"] .sm-add');
      await ip.click('.sm-related li[data-related="t-range"] .sm-add');
      await settle(ip, 600);
      const s0 = JSON.stringify((await sermonsOf(ip))[0]);
      await mode(ip, 'study');
      await ip.waitForSelector('.rx-item');
      await ip.locator('.rx-item', { hasText: '사랑의 동기' }).locator('.rx-item-main').click();
      await ip.waitForSelector('.rx-editor .rx-title');
      await ip.locator('.rx-editor .rx-title').fill('[테스트] 사랑의 동기 — 연구에서 고침');
      await settle(ip, 800);
      await ip.locator('.rx-item', { hasText: '16–18절' }).locator('.rx-item-menu').click();
      await ip.click('.rx-menu button:has-text("연구 노트 삭제")');
      await settle(ip, 800);
      const studies = await getAllOf(ip, 'studyNotes');
      assert(studies.find((n) => n.id === 't-overlap').title.endsWith('연구에서 고침') && !studies.some((n) => n.id === 't-range'), '연구 수정·삭제가 안 됨');
      const s1 = JSON.stringify((await sermonsOf(ip))[0]);
      assert(s1 === s0, '설교 기록이 바뀜');
      await mode(ip, 'sermon');
      await ip.waitForSelector('.sm-mat');
      const refs = await ip.locator('.sm-mat .rx-item-ref').allInnerTexts();
      assert(refs.some((t) => t.includes('원본 연결 끊김')), JSON.stringify(refs));
      return '설교 기록 동일 · 삭제된 원본은 끊김 표시';
    });

    await check('원고가 연구 카드로 끝나도 아래 빈 곳을 눌러 이어 쓸 수 있음', async () => {
      const sm = (await sermonsOf(ip))[0];
      const card = '<aside data-ref-card data-study="t-overlap" data-title="카드" data-refs="요 3:16" data-text="카드 내용"></aside>';
      await idb(ip, (db, v) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: 'sermon:' + v.id, value: v }); tx.oncomplete = () => res(); }), { ...sm, manuscript: { rich: '<p dir="auto">앞 문단</p>' + card, body: '앞 문단' }, updatedAt: '2030-01-01T00:00:00.000Z' });
      await ip.reload();
      await ready(ip);
      await ip.waitForSelector('[data-sermon-work]');
      await tab(ip, 'manuscript');
      await ip.waitForSelector(`${ms} aside[data-ref-card]`);
      const box = await ip.locator(ms).boundingBox();
      const vh = await ip.evaluate(() => innerHeight);
      await ip.mouse.click(box.x + box.width / 2, Math.min(box.y + box.height - 20, vh - 80));
      const diag = await ip.evaluate(() => ({ ae: document.activeElement?.className?.slice?.(0, 40), sel: getSelection().anchorNode?.parentElement?.outerHTML?.slice(0, 60) }));
      await ip.keyboard.insertText('카드 뒤에 이어 쓴 문장');
      await settle(ip, 800);
      const r = (await sermonsOf(ip))[0].manuscript;
      assert(/<\/aside><p[^>]*>카드 뒤에 이어 쓴 문장<\/p>$/.test(r.rich) && r.body.includes('카드 뒤에 이어 쓴 문장'), JSON.stringify(diag) + ' ' + r.rich.slice(-120));
      assert(!(await ip.locator('.sm-peek').count()), '빈 곳 클릭이 열람 창을 엶');
      return '카드 뒤 새 문단';
    });
  }
  await ind.close();

  // ── 모바일 ──
  console.log('\n[모바일 390×844]');
  const mob = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const mp = await mob.newPage();
  track(mp);
  global.cur = mp;
  await mp.goto(URL);
  await ready(mp);
  await putStudies(mp, STUDIES);
  await mp.reload();
  await ready(mp);
  await goChapter(mp, '요한복음', 3);
  await check('모바일: 설교 목록 서랍 · 본문 전체 폭 · 작업실 전체 화면', async () => {
    await mode(mp, 'sermon');
    const pw = await mp.locator('main.page').evaluate((e) => e.getBoundingClientRect().width);
    assert(pw >= 380, `본문 폭 ${pw}`);
    await mp.click('.mode-extra[aria-label="설교 목록"]');
    await mp.waitForSelector('.rx-list.overlay .sm-side');
    await mp.click('.sm-new');
    await mp.waitForSelector('.sm-work.overlay');
    const r = await mp.locator('.sm-work.overlay').evaluate((e) => e.getBoundingClientRect());
    assert(r.width >= 389, `작업실 폭 ${r.width}`);
    assert((await overflow(mp)) <= 0, '가로 넘침');
    await mp.fill('.sm-title', '[테스트] 모바일 설교');
    await tab(mp, 'outline');
    await mp.click('button:has-text("기본 구성으로 시작")');
    await mp.locator('.sm-block').nth(1).locator('button[aria-label="위로"]').click();
    await settle(mp);
    const lab = await mp.locator('.sm-block-label').evaluateAll((xs) => xs.map((x) => x.value));
    assert(lab[0] === '본론 1', '모바일 ▲ 이동 ' + JSON.stringify(lab));
    await tab(mp, 'manuscript');
    await mp.waitForSelector(ms);
    await mp.click(ms);
    await mp.keyboard.insertText('모바일에서 쓰는 설교 원고입니다.');
    await settle(mp, 700);
    await mp.locator('.sm-work.overlay').evaluate((e) => (e.scrollTop = 0));
    await shot(mp, 'sermon-11-mobile-edit.png');
    assert((await overflow(mp)) <= 0, '가로 넘침');
    return `작업실 ${Math.round(r.width)}px`;
  });
  await check('모바일: 가상 키보드(높이 축소) 시 편집 영역 확보', async () => {
    await mp.setViewportSize({ width: 390, height: 420 });
    await mp.click(ms);
    await mp.keyboard.press('Control+End');
    await mp.keyboard.insertText(' 키보드가 올라온 상태에서 이어 쓰기');
    await settle(mp, 400);
    const r = await mp.evaluate(() => {
      const sel = getSelection().getRangeAt(0).getBoundingClientRect();
      const tb = document.querySelector('.sm-manuscript .rt-toolbar').getBoundingClientRect();
      return { caret: sel.bottom, tbTop: tb.top, tbBottom: tb.bottom, h: innerHeight, meta: !!document.querySelector('.sm-meta')?.offsetParent };
    });
    await mp.setViewportSize({ width: 390, height: 844 });
    assert(!r.meta && r.tbTop >= 0 && r.tbBottom < r.h && r.caret > r.tbBottom && r.caret <= r.h, JSON.stringify(r));
    return `도구막대 ${Math.round(r.tbTop)}–${Math.round(r.tbBottom)}px · 커서 ${Math.round(r.caret)}px / 화면 ${r.h}px`;
  });
  await check('모바일: 작업실 닫기 → 본문에서 절 선택 → 자료 담기 → 다시 열기', async () => {
    await mp.click('.sm-head button[aria-label="설교 작업실 닫기"]');
    await mp.waitForSelector('.sm-work.overlay', { state: 'detached' });
    await clickVnum(mp, 16);
    await mp.click('.sm-sel-bar button:has-text("설교 자료에 담기")');
    assert((await overflow(mp)) <= 0, '선택 막대 넘침');
    await mp.click('.mode-extra[aria-label="설교 작업실 열기"]');
    await mp.waitForSelector('.sm-work.overlay');
    await tab(mp, 'materials');
    assert((await mp.locator('.sm-mat').count()) === 1, '자료');
    return 'OK';
  });
  await check('모바일: 강단 보기 최적화 (넘침 없음 · 단락 이동)', async () => {
    await mp.click('.sm-head button:has-text("강단 보기")');
    await mp.waitForSelector('.pulpit .pl-text');
    assert((await overflow(mp)) <= 0, '넘침');
    const bar = await mp.locator('.pl-bar').evaluate((e) => e.scrollWidth - e.clientWidth);
    assert(bar <= 0, `도구 막대 넘침 ${bar}`);
    await mp.click('button[aria-label="다음 단락"]');
    await mp.keyboard.press('Escape');
    await mp.click('.pl-btn.close').catch(() => {});
    return 'OK';
  });
  await mob.close();

  console.log('\n[320px]');
  const small = await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const sp = await small.newPage();
  track(sp);
  global.cur = sp;
  await sp.goto(URL);
  await ready(sp);
  await check('320px: 설교 모드 · 목록 · 작업실 · 자료함 · 개요 · 원고 · 강단 보기 가로 넘침 없음', async () => {
    await mode(sp, 'sermon');
    const bad = [];
    const o = async (w) => { if ((await overflow(sp)) > 0) bad.push(w); };
    await o('본문');
    await sp.click('.mode-extra[aria-label="설교 목록"]');
    await sp.waitForSelector('.sm-side');
    await o('목록');
    await sp.click('.sm-new');
    await sp.waitForSelector('.sm-work.overlay');
    await settle(sp, 400); // 밀려 들어오는 애니메이션이 끝난 뒤 잰다
    await o('작업실');
    const hb = await sp.locator('.sm-work.overlay').evaluate((e) => e.getBoundingClientRect().bottom);
    if (hb > 641) bad.push(`작업실 아래로 넘침 ${hb}`);
    const wide = await sp.evaluate(() => [...document.querySelectorAll('.sm-work *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className).slice(0, 5));
    if (wide.length) bad.push('작업실 요소 ' + wide.join(','));
    await tab(sp, 'outline');
    await sp.click('button:has-text("기본 구성으로 시작")');
    await o('개요');
    const wide2 = await sp.evaluate(() => [...document.querySelectorAll('.sm-work *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className).slice(0, 5));
    if (wide2.length) bad.push('개요 요소 ' + wide2.join(','));
    await tab(sp, 'manuscript');
    await sp.waitForSelector(ms);
    await sp.click(ms);
    await sp.keyboard.insertText('320 화면 원고');
    await o('원고');
    await sp.click('.sm-head button:has-text("강단 보기")');
    await sp.waitForSelector('.pulpit .pl-text');
    await o('강단');
    assert(bad.length === 0, bad.join(' | '));
    return '넘침 0';
  });
  await small.close();

  console.log('\n[태블릿 강단 보기 — iPad]');
  const tab_ = await browser.newContext({ ...devices['iPad (gen 7) landscape'] });
  const tp = await tab_.newPage();
  track(tp);
  global.cur = tp;
  await tp.goto(URL);
  await ready(tp);
  await check('태블릿: 3단 작업 화면 · 강단 보기', async () => {
    await goChapter(tp, '요한복음', 3);
    await mode(tp, 'sermon');
    await tp.waitForSelector('.sm-side');
    await clickVnum(tp, 16);
    await tp.click('.sm-sel-bar button:has-text("새 설교")');
    await tp.waitForSelector('[data-sermon-work]');
    await tp.fill('.sm-title', '[테스트] 태블릿 강단 원고');
    await tab(tp, 'manuscript');
    await tp.waitForSelector(ms);
    await tp.click(ms);
    await tp.keyboard.press('Control+Alt+2').catch(() => {});
    await tp.keyboard.insertText('서론');
    await tp.keyboard.press('Enter');
    for (const t of ['하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 이는 그를 믿는 자마다 멸망하지 않고 영생을 얻게 하려 하심이라는 말씀을 오늘 함께 나눕니다.', '사랑은 먼저 주시는 것에서 시작합니다. 우리가 사랑하기 전에 하나님께서 먼저 우리를 사랑하셨습니다.', '이 사랑을 받은 사람은 그 사랑을 흘려보내는 사람이 됩니다.']) {
      await tp.keyboard.insertText(t);
      await tp.keyboard.press('Enter');
    }
    await settle(tp, 700);
    await tp.click('.sm-head button:has-text("강단 보기")');
    await tp.waitForSelector('.pulpit .pl-text');
    await settle(tp, 400);
    assert((await overflow(tp)) <= 0, '넘침');
    await shot(tp, 'sermon-12-tablet-pulpit.png');
    await tp.keyboard.press('Escape');
    return 'iPad 가로';
  });
  await tab_.close();

  await check('모바일·태블릿·320 외부 요청·콘솔 오류 없음', async () => {
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
    return '0 · 0';
  });

  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  fs.writeFileSync(path.join(TMP, 'sermon-results.json'), JSON.stringify(results, null, 2));
  process.exit(pass === results.length ? 0 : 1);
})();
