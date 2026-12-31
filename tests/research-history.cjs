/* Isolated browser E2E. Run against a local preview with cloud disabled. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const { openCtx } = require('./_ctx.cjs');

const origin = process.env.APP_URL || 'http://127.0.0.1:4173/';
const out = path.join(__dirname, '../.test-output/research-history');
fs.mkdirSync(out, { recursive: true });
const chapter = { translationId: 'krv', book: 'GEN', chapter: 22 };
const verse = (book, chapter, verse) => ({ book, chapter, verse });
const source = { resourceId: 'rh-original', title: '합성 원전', page: 9, locator: '시험 위치', text: '원문 <그대로>\n둘째 줄', at: '2028-04-12T00:00:00.000Z' };
const note = (id, year, tags, refs) => ({
  id, ...chapter, ...(refs?.length ? { book: refs[0].book, chapter: refs[0].chapter } : {}),
  chapterKey: `krv:${refs?.[0]?.book ?? chapter.book}:${refs?.[0]?.chapter ?? chapter.chapter}`,
  title: `합성 ${id}`, body: '브라우저 시험용', order: year, createdAt: `${year}-04-12T00:00:00.000Z`,
  updatedAt: '2030-06-01T00:00:00.000Z', tags, ...(refs ? { refs } : {}),
  ...(id === '연결' ? { sources: [source] } : {}),
});
const records = [
  note('장 노트', 2026, ['사용자 태그']),
  note('첫 연구', 2027, ['사용자 태그', '원어 연구'], [verse('GEN', 22, 14)]),
  note('연결', 2028, ['정경 연결'], [verse('GEN', 22, 14), verse('HEB', 11, 17), verse('HEB', 11, 18)]),
  note('관련 본문의 노트', 2029, ['사용자 태그'], [verse('HEB', 11, 18)]),
  note('장 끝', 2030, ['개인 묵상'], [verse('GEN', 22, 24)]),
];
const reader = (id, status) => ({
  name: `${id}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    schema: 'JBC_PASSAGE_READER_COMMENTARY_v1', researchId: `SYNTHETIC_${id}`, title: `합성 ${id}`,
    version: 'v1', professionalStatus: status, qualityStatus: status === 'APPROVED_ACTIVE' ? 'VERIFIED' : 'REVIEW_ONLY',
    externalRelease: 'NOT_AUTHORIZED', passage: { book: 'GEN', chapter: 22 },
    overview: [`합성 ${id} 개요 원문`], topics: ['시험 주제'], keyVerses: [14, '창세기 22:18'],
    sections: [{ title: '시험 문학 단위', v1: 9, v2: 14, paragraphs: ['합성 단락'] }],
  })),
});

function snapshot(page, seed = false) {
  return page.evaluate(({ seed, records, chapter }) => new Promise((resolve, reject) => {
    const request = indexedDB.open('bible-study-notes');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['studyNotes', 'meta'], seed ? 'readwrite' : 'readonly');
      const store = tx.objectStore('studyNotes');
      if (seed) {
        for (const record of records) store.add(record);
        tx.objectStore('meta').put({ key: 'settings', value: { last: { ...chapter, scrollY: 0 }, guide: { auto: false, seen: [] } } });
      }
      const data = store.getAll();
      const meta = tx.objectStore('meta').getAllKeys();
      tx.oncomplete = () => { db.close(); resolve({ rows: data.result, version: db.version, stores: [...db.objectStoreNames], syncKeys: meta.result.filter((key) => key.startsWith('sync:')) }); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), { seed, records, chapter });
}

const trigger = (page) => page.getByRole('button', { name: '연구 기록', exact: true });
const panel = (page) => page.locator('#research-history-content');
const mode = (page, name) => page.locator(`.mode-btn[data-mode="${name}"]`).click();

async function seedPage(context) {
  const page = await context.newPage();
  await page.goto(origin);
  await page.locator('#v1').waitFor();
  const prior = await snapshot(page, true);
  await page.reload();
  await page.locator('.ch-num').getByText('22', { exact: true }).waitFor();
  return { page, prior };
}

async function importSources(page) {
  await page.getByRole('button', { name: '연구 서재', exact: true }).first().click();
  await page.locator('.lib-head').getByRole('button', { name: '+ 자료 등록' }).click();
  await page.getByTestId('import-input').setInputFiles([reader('승인', 'APPROVED_ACTIVE'), reader('후보', 'CANDIDATE_REVIEW_ONLY')]);
  await page.waitForFunction(() => document.querySelectorAll('.lib-preview tbody tr').length === 2);
  await page.getByTestId('rights-ok').check();
  await page.locator('.lib-import-foot .btn.primary').click();
  await page.locator('.lib-import').waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  await page.locator('.lib-head').waitFor({ state: 'hidden' });
}

const results = [];
async function check(name, run) {
  try { await run(); results.push({ name, pass: true }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, pass: false, error: error.message }); console.error(`FAIL ${name}\n${error.stack}`); }
}

(async () => {
  const browser = await chromium.launch();
  try {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    const external = [];
    await desktop.route('**/*', (route) => {
      const request = route.request().url();
      if (new URL(request).origin === new URL(origin).origin) return route.continue();
      external.push(request);
      return route.abort();
    });
    const { page, prior } = await seedPage(desktop);

    await check('기본 접힘, 실제 노트 집계, 연도 접기 및 절·태그 결합 필터', async () => {
      assert.equal(await trigger(page).getAttribute('aria-expanded'), 'false');
      assert.equal(await panel(page).isVisible(), false);
      await trigger(page).click();
      const content = panel(page);
      await content.getByRole('heading', { name: '창세기 22장 연구 노트 4개' }).waitFor();
      assert.equal(await content.locator('.rh-year').count(), 4);
      const oldest = content.locator('.rh-year').filter({ hasText: '2026년' });
      assert.equal(await oldest.getAttribute('open'), null);
      await oldest.locator('summary').click();
      await oldest.getByRole('button', { name: '합성 장 노트' }).waitFor();
      await oldest.locator('summary').click();
      assert.equal(await oldest.getAttribute('open'), null);
      await content.getByLabel('연결 본문').selectOption('14:14');
      assert.equal(await content.locator('.rh-year').count(), 2);
      await content.getByText('태그별 연구 분포', { exact: true }).click();
      // 연구 유형 태그는 정해진 순서로 앞에, 사용자 태그는 뒤에 (둘 다 그대로 보존)
      const order = (await content.locator('.rh-tags button').allInnerTexts()).map((t) => t.replace(/ \d+$/, ''));
      assert.deepEqual(order, ['모든 태그', '#원어 연구', '#정경 연결', '#개인 묵상', '#사용자 태그']);
      await content.getByRole('button', { name: '#사용자 태그 2' }).click();
      assert.equal(await content.locator('.rh-year').count(), 1);
      await content.getByRole('button', { name: '합성 첫 연구' }).waitFor();
      await content.getByRole('button', { name: '모든 태그' }).click();
    });

    await check('개요가 없는 장은 빈 상태, 승인 자료만 표시, 핵심 구절·문학 단위·범위 노트', async () => {
      await panel(page).getByText('장 개요 및 문학 단위', { exact: true }).click();
      // 개요가 없으면 승인 자료 안내 대신 직접 만들기 안내 (일반 사용자 중심)
      await panel(page).getByText('아직 이 장의 연구 개요가 없습니다. 나만의 연구 개요를 만들어 보세요.').waitFor();
      await importSources(page);
      const content = panel(page);
      assert.equal(await content.getByText('합성 후보', { exact: true }).count(), 0);
      await content.locator('[data-origin="external"] summary').filter({ hasText: '합성 승인' }).click();
      assert.equal(await content.locator('[data-origin="external"]').count(), 1);
      await content.getByText('합성 승인 개요 원문', { exact: true }).waitFor();
      assert.match(await content.innerText(), /SYNTHETIC_승인 v1 · APPROVED_ACTIVE/);
      assert.equal(await content.getByRole('list', { name: '핵심 구절' }).getByRole('button').count(), 2);
      await content.getByText('시험 주제', { exact: false }).waitFor();
      await content.getByRole('button', { name: '노트 2개 보기' }).click();
      assert.equal(await content.getByLabel('연결 본문').inputValue(), '9:14');
      await content.getByText('2개 기록', { exact: true }).waitFor();
      await content.getByRole('button', { name: '시험 문학 단위 · 창 22:9–14' }).click();
      await page.waitForFunction(() => document.getElementById('v9')?.getBoundingClientRect().top < innerHeight);
      await page.getByRole('button', { name: '이전 연구 위치로 돌아가기' }).click();
      await page.waitForFunction(() => window.scrollY < 10);
    });

    await check('정경 연결 구절·연구노트 탐색, 장 이동과 복귀, 실제 노트 편집기로 이동', async () => {
      await trigger(page).click();
      const content = panel(page);
      await content.getByText(/정경 연결 · 1곳/).click();
      await content.getByText('연결 연구 노트 2개', { exact: true }).click();
      await content.getByRole('button', { name: '합성 관련 본문의 노트' }).waitFor();
      await content.getByRole('button', { name: '히 11:17–18' }).click();
      await page.locator('.ch-book').getByText('히브리서', { exact: true }).waitFor();
      await page.waitForFunction(() => document.getElementById('v17')?.getBoundingClientRect().top < innerHeight);
      await page.getByRole('button', { name: '이전 연구 위치로 돌아가기' }).click();
      await page.locator('.ch-book').getByText('창세기', { exact: true }).waitFor();
      await page.waitForFunction(() => window.scrollY < 10);
      await trigger(page).click();
      await panel(page).getByLabel('연결 본문').selectOption('14:14');
      await panel(page).getByRole('button', { name: '합성 연결', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('.rx-title')?.value === '합성 연결');
      assert.equal(await page.locator('.mode-btn.on').getAttribute('data-mode'), 'study');
      const list = await page.locator('input[aria-label="태그 추가"]').getAttribute('list');
      assert.equal(await page.locator('datalist').filter({ has: page.locator('option[value="문학 구조"]') }).getAttribute('id'), list);
      assert.equal(await page.locator('datalist option').count(), 9);
    });

    await check('원래 스키마와 레코드 보존, 실제 JSON 백업 및 새 프로필 복원, 외부 요청 없음', async () => {
      assert.deepEqual(await snapshot(page), prior);
      await page.getByRole('button', { name: '설정', exact: true }).click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업 내려받기' }).click()]);
      const backup = fs.readFileSync(await download.path());
      assert.deepEqual(JSON.parse(backup).data.studyNotes.find((n) => n.id === '연결').sources, [source]);
      const restored = await browser.newContext();
      try {
        const restorePage = await restored.newPage();
        await restorePage.goto(origin);
        await restorePage.getByRole('button', { name: '설정', exact: true }).click();
        await restorePage.getByTestId('restore-input').setInputFiles({ name: 'fixture.json', mimeType: 'application/json', buffer: backup });
        await restorePage.locator('.toast').filter({ hasText: '복원했습니다' }).waitFor();
        const normalize = (rows) => rows.map((n) => ({ ...n, refs: n.refs?.map((r) => `${r.book}:${r.chapter}:${r.verse}`).sort() }));
        assert.deepEqual(JSON.parse(JSON.stringify(normalize((await snapshot(restorePage)).rows))), JSON.parse(JSON.stringify(normalize(prior.rows))));
      } finally { await restored.close(); }
      assert.deepEqual(external, []);
    });

    await check('같은 장의 노트가 바뀔 때 집계를 새로고침 없이 반영', async () => {
      await page.keyboard.press('Escape');
      await page.locator('.rx-item').filter({ hasText: '합성 연결' }).locator('.rx-item-main').click();
      await openCtx(page);
      const input = page.locator('input[aria-label="태그 추가"]');
      await input.fill('새 사용자 태그');
      await input.press('Enter');
      await trigger(page).click();
      await panel(page).getByText('태그별 연구 분포', { exact: true }).click();
      await panel(page).getByRole('button', { name: '#새 사용자 태그 1' }).waitFor();
      await trigger(page).click();
    });

    await check('읽기·연구·주석·설교 모드 보존, 순수 읽기의 연구 패널 숨김', async () => {
      assert.deepEqual(await page.locator('.mode-btn').evaluateAll((buttons) => buttons.map((button) => button.dataset.mode)), ['read', 'study', 'annotate', 'sermon']);
      await mode(page, 'sermon');
      assert.equal(await trigger(page).count(), 0);
      await mode(page, 'read');
      await page.getByRole('button', { name: '순수 읽기', exact: true }).click();
      assert.equal(await trigger(page).count(), 0);
      await page.getByRole('button', { name: '순수 읽기 해제' }).click();
      assert.equal(await trigger(page).count(), 1);
    });

    for (const [name, options] of [
      ['desktop', { viewport: { width: 1440, height: 960 } }],
      ['tablet', { ...devices['iPad Mini'], viewport: { width: 820, height: 1180 } }],
      ['mobile', devices['iPhone 13']],
      ['mobile-320', { ...devices['iPhone 13'], viewport: { width: 320, height: 720 } }],
    ]) await check(`${name} 주석 모드와 연구 기록 넘침 없음`, async () => {
      const context = await browser.newContext(options);
      try {
        const { page } = await seedPage(context);
        await mode(page, 'annotate');
        await trigger(page).click();
        await panel(page).getByRole('heading', { name: '연도별 연구 기록' }).waitFor();
        await panel(page).getByLabel('연결 본문').selectOption('14:14');
        await page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled' });
        const overflow = await page.evaluate(() => {
          const { clientWidth, scrollWidth } = document.documentElement;
          if (scrollWidth <= clientWidth) return [];
          return [...document.querySelectorAll('body *')].map((el) => ({ css: String(el.className), right: el.getBoundingClientRect().right + scrollX }))
            .filter((el) => el.right > clientWidth + 1).sort((a, b) => b.right - a.right).slice(0, 8);
        });
        assert.deepEqual(overflow, []);
      } finally { await context.close(); }
    });
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  }
  process.exitCode = results.every((result) => result.pass) ? 0 : 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });
