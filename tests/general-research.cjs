/* 일반 사용자 연구 환경 — 장 개요 직접 작성 · 관련 본문 직접 연결 · 연구 서재 보편 분류 (격리 브라우저 · 합성 자료만)
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/general-research.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');

const origin = process.env.APP_URL || 'http://127.0.0.1:4173/';
const out = path.join(__dirname, '../.test-output/general-research');
fs.mkdirSync(out, { recursive: true });
const chapter = { translationId: 'krv', book: 'GEN', chapter: 22 };
const verse = (book, c, v) => ({ book, chapter: c, verse: v });
const note = (id, year, tags, refs) => ({
  id, ...chapter, ...(refs?.length ? { book: refs[0].book, chapter: refs[0].chapter } : {}),
  chapterKey: `krv:${refs?.[0]?.book ?? chapter.book}:${refs?.[0]?.chapter ?? chapter.chapter}`,
  title: `[합성] ${id}`, body: '브라우저 시험용', order: year, createdAt: `${year}-04-12T00:00:00.000Z`,
  updatedAt: '2030-06-01T00:00:00.000Z', tags, ...(refs ? { refs } : {}),
});
const records = [
  note('장노트', 2026, ['내 강해 시리즈']),
  note('첫연구', 2027, ['원어 연구'], [verse('GEN', 22, 10), verse('GEN', 22, 14)]),
  note('연결노트', 2028, ['정경 연결'], [verse('GEN', 22, 14), verse('HEB', 11, 17), verse('HEB', 11, 18)]),
];
// 기존 서재 자료(합성): 사용자 태그가 붙은 독서 노트 · 사용자 유형 묶음 · 예전 형식 (origin 없음)
const oldResource = {
  id: 'oldres1', title: '[합성] 예전 독서 노트', type: 'reading-note', source: { kind: 'excerpt' }, refs: [{ book: 'GEN', c1: 22 }], crossRefs: [], mentions: [],
  topics: [], tags: ['내가 붙인 태그'], langs: [], lemmas: [], sections: [{ kind: 'text' }], chars: 10, hash: 'x1', rights: 'private',
  importedAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z',
};
const reader = (id, status, extra = {}) => ({
  name: `${id}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    schema: 'JBC_PASSAGE_READER_COMMENTARY_v1', researchId: `SYNTHETIC_${id}`, title: `[합성] ${id}`,
    version: 'v1', professionalStatus: status, qualityStatus: status === 'APPROVED_ACTIVE' ? 'VERIFIED' : 'REVIEW_ONLY',
    externalRelease: 'NOT_AUTHORIZED', passage: { book: 'GEN', chapter: 22 },
    overview: [`[합성] ${id} 개요 원문`], topics: ['시험 주제'], keyVerses: [14],
    sections: [{ title: '전문 문학 단위', v1: 1, v2: 19, paragraphs: ['합성 단락'] }], ...extra,
  })),
});

function idb(page, fn, arg) {
  return page.evaluate(({ fn, arg }) => new Promise((resolve, reject) => {
    const req = indexedDB.open('bible-study-notes');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      // eslint-disable-next-line no-new-func
      Promise.resolve(new Function('db', 'arg', fn)(db, arg)).then((v) => (db.close(), resolve(v)), (e) => (db.close(), reject(e)));
    };
  }), { fn: fn.toString().replace(/^[^{]*{|}$/g, ''), arg });
}
const readAll = (page) => idb(page, function () {
  return new Promise((res) => {
    const tx = db.transaction(['studyNotes', 'meta']);
    const notes = tx.objectStore('studyNotes').getAll();
    const meta = tx.objectStore('meta').getAll();
    tx.oncomplete = () => res({ notes: notes.result, lib: meta.result.filter((r) => r.key.startsWith('lib:')).map((r) => r.value), xrefs: meta.result.filter((r) => r.key.startsWith('xref:')).map((r) => r.value), types: meta.result.find((r) => r.key === 'libtypes')?.value ?? null, syncKeys: meta.result.filter((r) => r.key.startsWith('sync')).map((r) => r.key) });
  });
});
const seed = (page) => idb(page, function () {
  return new Promise((res, rej) => {
    const tx = db.transaction(['studyNotes', 'meta'], 'readwrite');
    for (const r of arg.records) tx.objectStore('studyNotes').put(r);
    tx.objectStore('meta').put({ key: 'lib:' + arg.oldResource.id, value: arg.oldResource });
    tx.objectStore('meta').put({ key: 'libc:' + arg.oldResource.id + ':000000', value: { kind: 'text', text: '예전 본문 조각' } });
    tx.objectStore('meta').put({ key: 'settings', value: { last: { ...arg.chapter, scrollY: 0 }, guide: { auto: false, seen: [] } } });
    tx.oncomplete = () => res(true);
    tx.onerror = () => rej(tx.error);
  });
}, { records, oldResource, chapter });

const trigger = (page) => page.getByRole('button', { name: '연구 기록', exact: true });
const panel = (page) => page.locator('#research-history-content');
const group = (page, g) => panel(page).locator(`[data-group="${g}"]`);
async function openGroup(page, g) {
  if (!(await panel(page).isVisible())) await trigger(page).click();
  const d = group(page, g);
  await d.waitFor();
  if ((await d.getAttribute('open')) === null) await d.locator('> summary').click();
}
async function openLibrary(page) {
  await page.getByRole('button', { name: '연구 서재', exact: true }).first().click();
  await page.locator('.lib-head').waitFor();
}
async function closeLibrary(page) {
  await page.getByRole('button', { name: '연구 서재 닫기' }).click();
  await page.locator('.lib-head').waitFor({ state: 'hidden' });
}
async function seedPage(context) {
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(origin);
  await page.locator('#v1').waitFor();
  await seed(page);
  await page.reload();
  await page.locator('.ch-num').getByText('22', { exact: true }).waitFor();
  return page;
}

const results = [];
async function check(name, run) {
  try { const d = await run(); results.push({ name, pass: true, detail: d ?? '' }); console.log(`PASS ${name}${d ? ` — ${d}` : ''}`); }
  catch (error) { results.push({ name, pass: false, error: error.message }); console.error(`FAIL ${name}\n${error.stack}`); await global.cur?.screenshot({ path: path.join(out, `fail-${results.length}.png`) }).catch(() => {}); }
}

(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
    const external = [];
    await ctx.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === new URL(origin).origin) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    const page = await seedPage(ctx);
    global.cur = page;
    const prior = await readAll(page);

    // ── A. 장 개요 및 문학 단위 ──
    await check('A1 전문 자료 없이 빈 상태 안내 → 장 개요 직접 작성 (개요·중심 메시지·문학 단위 3개·핵심 구절·주제·출처)', async () => {
      await openGroup(page, 'outline');
      await group(page, 'outline').getByText('아직 이 장의 연구 개요가 없습니다. 나만의 연구 개요를 만들어 보세요.', { exact: true }).waitFor();
      await group(page, 'outline').getByRole('button', { name: '+ 연구 개요 만들기' }).click();
      const f = page.getByRole('form', { name: '장 개요 작성' });
      await f.getByLabel('장 개요', { exact: true }).fill('[합성] 아브라함의 시험과 하나님의 예비하심');
      await f.getByLabel('중심 메시지').fill('[합성] 여호와 이레');
      for (let i = 0; i < 3; i++) await f.getByRole('button', { name: '+ 문학 단위 추가' }).click();
      const units = [['시험의 명령', '1', '8'], ['모리아의 제단', '9', '14'], ['맹세의 복', '15', '19']];
      for (const [i, [t, a, b]] of units.entries()) {
        await f.getByLabel(`문학 단위 ${i + 1} 제목`).fill(t);
        await f.getByLabel(`문학 단위 ${i + 1} 시작 절`).fill(a);
        await f.getByLabel(`문학 단위 ${i + 1} 마지막 절`).fill(b);
      }
      await f.getByLabel('문학 단위 2 설명').fill('[합성] 이삭을 결박함');
      // 절 유효성: 장 범위 밖 · 거꾸로 된 범위
      await f.getByLabel('문학 단위 3 마지막 절').fill('99');
      await f.getByText('이 장은 24절까지입니다').waitFor();
      assert.equal(await f.getByRole('button', { name: '개요 만들기' }).isDisabled(), true);
      await f.getByLabel('문학 단위 3 마지막 절').fill('12');
      await f.getByText('마지막 절이 시작 절보다 앞섭니다').waitFor();
      await f.getByLabel('문학 단위 3 마지막 절').fill('19');
      await f.getByLabel('핵심 구절').fill('14, 99');
      await f.getByText(/읽지 못한 구절: 99/).waitFor();
      await f.getByLabel('핵심 구절').fill('14, 18; 히 11:17-19');
      await f.getByLabel('핵심 주제').fill('시험, 믿음, 예비하심');
      await f.getByLabel('참고 출처').fill('[합성] 나의 묵상 노트');
      assert.equal(await f.getByLabel('출처 구분').inputValue(), 'personal');
      await f.getByRole('button', { name: '개요 만들기' }).click();
      await f.waitFor({ state: 'detached' });
      const own = (await readAll(page)).lib.filter((r) => r.origin);
      assert.equal(own.length, 1);
      assert.equal(own[0].origin, 'personal');
      assert.equal(own[0].type, 'personal');
      assert.equal(own[0].authority, undefined);
      assert.deepEqual(own[0].topics, ['시험', '믿음', '예비하심']);
      assert.deepEqual(own[0].sections.map((s) => s.title), ['개관', '중심 메시지', '시험의 명령', '모리아의 제단', '맹세의 복', '핵심 구절']);
      return `서재 자료 ${own[0].id} (개인 작성 · 승인 정보 없음)`;
    });

    await check('A2 표시 · 문학 단위 → 본문 이동 · 범위 연구노트 조회 · 핵심 구절', async () => {
      const v = group(page, 'outline').locator('[data-origin="personal"]');
      await v.locator('summary').click();
      await v.getByText('개인 작성', { exact: true }).waitFor();
      await v.getByText('[합성] 여호와 이레', { exact: true }).waitFor();
      assert.deepEqual(await v.locator('.rh-units .rh-unit > button:first-child').allInnerTexts(), ['시험의 명령 · 창 22:1–8', '모리아의 제단 · 창 22:9–14', '맹세의 복 · 창 22:15–19']);
      await v.getByText('[합성] 이삭을 결박함').waitFor();
      assert.equal(await v.getByRole('list', { name: '핵심 구절' }).getByRole('button').count(), 3);
      await v.getByText('시험 · 믿음 · 예비하심').waitFor();
      await v.locator('.rh-unit').nth(1).getByRole('button', { name: '노트 2개 보기' }).click();
      assert.equal(await panel(page).getByLabel('연결 본문').inputValue(), '9:14');
      await panel(page).getByText('2개 기록', { exact: true }).waitFor();
      await panel(page).getByRole('button', { name: '[합성] 연결노트' }).waitFor();
      await v.getByRole('button', { name: '모리아의 제단 · 창 22:9–14' }).click();
      await page.waitForFunction(() => { const r = document.getElementById('v9')?.getBoundingClientRect(); return r && r.top >= 0 && r.top < innerHeight; });
      await page.getByRole('button', { name: '이전 연구 위치로 돌아가기' }).click();
    });

    await check('A3 개요 수정 · 문학 단위 순서 변경 (같은 자료를 고침 · 새로 만들지 않음)', async () => {
      await openGroup(page, 'outline');
      const v = group(page, 'outline').locator('[data-origin="personal"]');
      if ((await v.getAttribute('open')) === null) await v.locator('summary').click();
      const before = (await readAll(page)).lib.find((r) => r.origin);
      await v.getByRole('button', { name: '수정', exact: true }).click();
      const f = page.getByRole('form', { name: '장 개요 작성' });
      assert.equal(await f.getByLabel('문학 단위 2 제목').inputValue(), '모리아의 제단');
      assert.equal(await f.getByLabel('핵심 구절').inputValue(), '14, 18, 히 11:17–19');
      await f.getByLabel('장 개요', { exact: true }).fill('[합성] 고친 개요');
      await f.getByRole('button', { name: '문학 단위 3 위로' }).click();
      assert.equal(await f.getByLabel('문학 단위 2 제목').inputValue(), '맹세의 복');
      await f.getByRole('button', { name: '개요 저장' }).click();
      await f.waitFor({ state: 'detached' });
      const own = (await readAll(page)).lib.filter((r) => r.origin);
      assert.equal(own.length, 1);
      assert.equal(own[0].id, before.id);
      assert.equal(own[0].importedAt, before.importedAt);
      assert.notEqual(own[0].updatedAt, before.updatedAt);
      assert.deepEqual(own[0].sections.map((s) => s.title).slice(2, 5), ['시험의 명령', '맹세의 복', '모리아의 제단']);
      const v2 = group(page, 'outline').locator('[data-origin="personal"]');
      await v2.locator('summary').click();
      await v2.getByText('[합성] 고친 개요', { exact: true }).waitFor();
    });

    await check('A4 AI 연구 결과 가져오기 (글) → ‘AI 연구 참고’ · 승인 상태 없음 · 개인 자료와 따로 · 삭제는 그 개요만', async () => {
      await group(page, 'outline').getByRole('button', { name: 'AI 연구 결과 가져오기' }).click();
      await panel(page).getByLabel('AI 연구 결과', { exact: true }).fill('개요: [합성] AI가 정리한 창세기 22장\n중심 메시지: [합성] 믿음의 순종\n1-8절: 부르심 — 하나님이 아브라함을 시험하심\n9-19절: 순종과 복\n핵심 구절: 12\n주제: 순종, 경외');
      await panel(page).getByRole('button', { name: '양식으로 불러오기' }).click();
      const f = page.getByRole('form', { name: '장 개요 작성' });
      assert.equal(await f.getByLabel('출처 구분').inputValue(), 'ai');
      assert.equal(await f.getByLabel('문학 단위 1 제목').inputValue(), '부르심');
      assert.equal(await f.getByLabel('문학 단위 1 설명').inputValue(), '하나님이 아브라함을 시험하심');
      assert.equal(await f.getByLabel('문학 단위 2 마지막 절').inputValue(), '19');
      assert.equal(await f.getByLabel('핵심 구절').inputValue(), '12');
      await f.getByRole('button', { name: '개요 만들기' }).click();
      await f.waitFor({ state: 'detached' });
      const ai = (await readAll(page)).lib.find((r) => r.origin === 'ai');
      assert.ok(ai && !ai.authority && !ai.source.external);
      await group(page, 'outline').locator('[data-origin="ai"] summary').getByText('AI 연구 참고').waitFor();
      assert.equal(await group(page, 'outline').locator('[data-origin="personal"]').count(), 1);
      // 삭제: 확인 단계 → 그 개요만 지운다
      const v = group(page, 'outline').locator('[data-origin="ai"]');
      await v.locator('summary').click();
      await v.getByRole('button', { name: '삭제', exact: true }).click();
      await v.getByRole('button', { name: '개요 삭제 확인' }).click();
      await v.waitFor({ state: 'detached' });
      const lib = (await readAll(page)).lib;
      assert.equal(lib.filter((r) => r.origin === 'ai').length, 0);
      assert.equal(lib.filter((r) => r.origin === 'personal').length, 1);
    });

    await check('A5 AI 결과(JSON · 승인 표기 포함) → 기존 가져오기 엔진으로 읽되 승인 상태를 옮기지 않음', async () => {
      await group(page, 'outline').getByRole('button', { name: 'AI 연구 결과 가져오기' }).click();
      const json = JSON.parse(reader('AI위조', 'APPROVED_ACTIVE').buffer.toString());
      await panel(page).getByLabel('AI 연구 결과', { exact: true }).fill(JSON.stringify(json));
      await panel(page).getByRole('button', { name: '양식으로 불러오기' }).click();
      const f = page.getByRole('form', { name: '장 개요 작성' });
      assert.equal(await f.getByLabel('출처 구분').inputValue(), 'ai');
      assert.match(await f.getByLabel('장 개요', { exact: true }).inputValue(), /AI위조 개요 원문/);
      assert.equal(await f.getByLabel('문학 단위 1 제목').inputValue(), '전문 문학 단위');
      await f.getByRole('button', { name: '개요 만들기' }).click();
      await f.waitFor({ state: 'detached' });
      const ai = (await readAll(page)).lib.find((r) => r.origin === 'ai');
      assert.ok(ai, 'AI 개요 저장');
      assert.equal(ai.authority, undefined, '승인 상태가 옮겨지면 안 됨');
      assert.equal(ai.source.external, undefined);
      assert.match(await group(page, 'outline').locator('[data-origin="ai"] summary').innerText(), /AI 연구 참고/);
    });

    await check('A6 전문 승인 자료 정상 가져오기 · 개인 자료와 동시 표시 · 미승인 자료는 숨김 · 승인 정보 보존', async () => {
      await openLibrary(page);
      await page.locator('.lib-head').getByRole('button', { name: '+ 자료 등록' }).click();
      await page.getByTestId('import-input').setInputFiles([reader('승인', 'APPROVED_ACTIVE'), reader('후보', 'CANDIDATE_REVIEW_ONLY')]);
      await page.waitForFunction(() => document.querySelectorAll('.lib-preview tbody tr').length === 2);
      // 미리보기의 유형 칸: 원래 분류를 보존한 채 ‘개인 연구’ 로 표시
      const opt = await page.locator('.lib-preview tbody tr').first().locator('select[aria-label="유형"] option:checked').innerText();
      assert.match(opt, /개인 연구 \(원래 분류: WORBS\)/);
      await page.getByTestId('rights-ok').check();
      await page.locator('.lib-import-foot .btn.primary').click();
      await page.locator('.lib-import').waitFor({ state: 'detached' });
      await closeLibrary(page);
      await openGroup(page, 'outline');
      const g = group(page, 'outline');
      await g.locator('[data-origin="external"]').getByText('[합성] 승인', { exact: false }).waitFor();
      assert.equal(await g.locator('[data-origin="external"]').count(), 1, '미승인 후보는 표시하지 않음');
      assert.equal(await g.locator('[data-origin="personal"]').count(), 1);
      assert.equal(await g.locator('[data-origin="ai"]').count(), 1);
      await g.locator('[data-origin="external"] summary').click();
      await g.locator('[data-origin="external"]').getByText(/SYNTHETIC_승인 v1 · APPROVED_ACTIVE/).waitFor();
      const ext = (await readAll(page)).lib.filter((r) => r.source.external);
      const ok = ext.find((r) => r.source.external.id === 'SYNTHETIC_승인');
      assert.equal(ok.type, 'worbs');
      assert.equal(ok.authority.professionalStatus, 'APPROVED_ACTIVE');
      assert.equal(ok.authority.externalRelease, 'NOT_AUTHORIZED');
      assert.equal(ok.version, 'v1');
      assert.equal(ok.origin, undefined);
      assert.equal(ext.find((r) => r.source.external.id === 'SYNTHETIC_후보').authority.professionalStatus, 'CANDIDATE_REVIEW_ONLY');
    });

    // ── B. 관련 본문 연결 ──
    let firstLink;
    await check('B1 관련 본문 직접 연결 — 복수 본문 · 범위 · 관계 유형 · 이유 · 관련 연구노트', async () => {
      await openGroup(page, 'canon');
      const g = group(page, 'canon');
      await g.getByText(/정경 연결: 성경 안에서 서로 비추는/).waitFor();
      await g.getByRole('button', { name: '관련 본문 연결' }).click();
      const f = page.getByRole('form', { name: '관련 본문 연결' });
      assert.equal(await f.getByLabel('기준 본문').inputValue(), '창 22');
      await f.getByLabel('기준 본문').fill('창 22:1-14');
      await f.getByLabel('연결 본문').fill('히 11:17-19; 롬 4:17');
      await f.getByLabel('연결 관계').selectOption({ label: '모형과 성취' });
      await f.getByLabel('연결 이유').fill('[합성] 부활 신앙으로 읽는 이삭 사건');
      await f.getByLabel('관련 연구노트').selectOption({ label: '[합성] 첫연구' });
      await f.getByRole('button', { name: '연결하기' }).click();
      await f.waitFor({ state: 'detached' });
      const link = g.locator('.rh-link');
      assert.deepEqual(await link.locator('.rh-passage').allInnerTexts(), ['창 22:1–14', '히 11:17–19', '롬 4:17']);
      await link.getByText('모형과 성취', { exact: true }).waitFor();
      await link.getByText('[합성] 부활 신앙으로 읽는 이삭 사건').waitFor();
      const x = (await readAll(page)).xrefs;
      assert.equal(x.length, 1);
      firstLink = x[0];
      assert.deepEqual(x[0].from, { book: 'GEN', c1: 22, v1: 1, v2: 14 });
      assert.deepEqual(x[0].to, [{ book: 'HEB', c1: 11, v1: 17, v2: 19 }, { book: 'ROM', c1: 4, v1: 17 }]);
      assert.equal(x[0].relation, 'typology');
      assert.equal(x[0].noteId, '첫연구');
    });

    await check('B2 관계 유형 생략 · 같은 연결(방향 무관) 중복 방지 · 잘못된 본문 거절', async () => {
      const g = group(page, 'canon');
      await g.getByRole('button', { name: '관련 본문 연결' }).click();
      const f = page.getByRole('form', { name: '관련 본문 연결' });
      await f.getByLabel('기준 본문').fill('창 22:2');
      await f.getByLabel('연결 본문').fill('대하 3:1');
      await f.getByRole('button', { name: '연결하기' }).click();
      await f.waitFor({ state: 'detached' });
      await g.getByRole('button', { name: '관련 본문 연결' }).click();
      await f.getByLabel('기준 본문').fill('대하 3:1');
      await f.getByLabel('연결 본문').fill('창 22:2');
      await f.getByRole('button', { name: '연결하기' }).click();
      await f.getByText(/이미 같은 연결이 있습니다/).waitFor();
      await f.getByLabel('연결 본문').fill('창 99:1');
      await f.getByRole('button', { name: '연결하기' }).click();
      await f.getByText(/없는 장입니다|연결할 본문을 적으세요/).waitFor();
      await f.getByRole('button', { name: '취소' }).click();
      const x = (await readAll(page)).xrefs;
      assert.equal(x.length, 2);
      assert.equal(x.find((l) => l.to[0].book === '2CH').relation, undefined);
    });

    await check('B3 연결 본문 이동 → 그 장에서도 연결이 보임(양방향) · 관련 연구노트 열기 · 이전 위치 복귀', async () => {
      const g = group(page, 'canon');
      await g.locator('.rh-link').first().getByRole('button', { name: '히 11:17–19' }).click();
      await page.locator('.ch-book').getByText('히브리서', { exact: true }).waitFor();
      await openGroup(page, 'canon');
      const back = group(page, 'canon').locator('.rh-link');
      assert.equal(await back.count(), 1);
      assert.equal(await back.locator('.rh-passage.is-here').innerText(), '히 11:17–19');
      await back.getByText('[합성] 부활 신앙으로 읽는 이삭 사건').waitFor();
      await page.getByRole('button', { name: '이전 연구 위치로 돌아가기' }).click();
      await page.locator('.ch-book').getByText('창세기', { exact: true }).waitFor();
      await openGroup(page, 'canon');
      await group(page, 'canon').locator('.rh-link').first().getByRole('button', { name: /연구노트: \[합성\] 첫연구/ }).click();
      await page.waitForFunction(() => document.querySelector('.rx-title')?.value === '[합성] 첫연구');
      await page.keyboard.press('Escape');
    });

    await check('B4 연결 수정 · 삭제 (연구노트·본문은 그대로) · 기존 연구노트 기반 정경 연결 보존', async () => {
      await openGroup(page, 'canon');
      const g = group(page, 'canon');
      const item = g.locator(`[data-link="${firstLink.id}"]`);
      await item.getByRole('button', { name: '수정', exact: true }).click();
      const f = page.getByRole('form', { name: '관련 본문 연결' });
      assert.equal(await f.getByLabel('연결 본문').inputValue(), '히 11:17–19; 롬 4:17');
      await f.getByLabel('연결 이유').fill('[합성] 고친 이유');
      await f.getByRole('button', { name: '연결 저장' }).click();
      await f.waitFor({ state: 'detached' });
      await item.getByText('[합성] 고친 이유').waitFor();
      const after = (await readAll(page)).xrefs.find((l) => l.id === firstLink.id);
      assert.equal(after.createdAt, firstLink.createdAt);
      assert.equal(after.reason, '[합성] 고친 이유');
      // 연구노트 기반 자동 연결은 그대로
      await g.getByText('연구노트에서 연결된 본문', { exact: true }).waitFor();
      await g.locator('.rh-connections').getByRole('button', { name: '히 11:17–18' }).waitFor();
      const other = g.locator('.rh-link').filter({ hasText: '대하 3:1' });
      await other.getByRole('button', { name: '삭제', exact: true }).click();
      await other.getByRole('button', { name: '연결 삭제 확인' }).click();
      await other.waitFor({ state: 'detached' });
      const now = await readAll(page);
      assert.equal(now.xrefs.length, 1);
      assert.deepEqual(now.notes, prior.notes, '연구노트 불변');
    });

    // ── C. 연구 서재 보편 분류 ──
    await check('C1 유형 필터 = 보편 분류 10개 · 전문 프로젝트 이름 없음 · 개인 연구에서 전문 자료 조회 · 이름 검색 유지', async () => {
      await openLibrary(page);
      const labels = (await page.locator('select[aria-label="자료 유형"] option').allInnerTexts()).map((t) => t.replace(/ \(\d+\)$/, ''));
      assert.deepEqual(labels, ['모든 유형', '개인 연구', '성경 주석', '신학 자료', '역사·문화', '성경 지리', '독서 기록', '설교 자료', '교육 자료', '시각 자료', '기타 자료']);
      await page.selectOption('select[aria-label="자료 유형"]', 'personal');
      const titles = await page.locator('.lib-side > .lib-rows .rx-item-title').allInnerTexts();
      assert.ok(titles.includes('[합성] 승인') && titles.includes('[합성] 후보') && titles.some((t) => t.includes('연구 개요')), JSON.stringify(titles));
      assert.ok(!titles.includes('[합성] 예전 독서 노트'));
      await page.selectOption('select[aria-label="자료 유형"]', 'reading');
      assert.deepEqual(await page.locator('.lib-side > .lib-rows .rx-item-title').allInnerTexts(), ['[합성] 예전 독서 노트']);
      await page.selectOption('select[aria-label="자료 유형"]', '');
      await page.fill('input[aria-label="연구 서재 검색"]', 'WORBS');
      const found = await page.locator('.lib-side > .lib-rows .rx-item-title').allInnerTexts();
      assert.ok(found.includes('[합성] 승인') && found.includes('[합성] 후보'), JSON.stringify(found));
      await page.fill('input[aria-label="연구 서재 검색"]', '');
      const badges = await page.locator('.lib-row', { hasText: '[합성] 승인' }).locator('.lib-type').allInnerTexts();
      assert.deepEqual(badges, ['개인 연구']);
    });

    await check('C2 자료 상세: 원래 유형·연구 ID·버전·승인·공개 상태 확인 · 유형 고르기에 전문 이름 없음 · 저장값 불변', async () => {
      const before = (await readAll(page)).lib.find((r) => r.source.external?.id === 'SYNTHETIC_승인');
      await page.locator('.lib-row', { hasText: '[합성] 승인' }).locator('.lib-row-main').click();
      const d = page.locator('.lib-detail');
      await d.locator('[data-origtype="worbs"]').getByText(/원래 자료 유형: WORBS/).waitFor();
      await d.getByText(/WORBS ID SYNTHETIC_승인/).waitFor();
      await d.getByText(/APPROVED_ACTIVE · VERIFIED · 공개 NOT_AUTHORIZED/).waitFor();
      const opts = await d.locator('select[aria-label="자료 유형 바꾸기"] option').allInnerTexts();
      assert.equal(opts[0], '개인 연구 (원래 분류: WORBS)');
      assert.ok(!opts.slice(1).some((o) => /WORBS|BICS|Book Profile|유대교·랍비/.test(o)), JSON.stringify(opts));
      const after = (await readAll(page)).lib.find((r) => r.id === before.id);
      assert.deepEqual(after, before);
    });

    await check('C3 등록 방식 = 행동 기준 5가지 · 직접 작성 · 텍스트 붙여넣기 · 파일(Markdown) 가져오기 · 기존 자료·태그 보존', async () => {
      const before = (await readAll(page)).lib;
      await page.locator('.lib-head').getByRole('button', { name: '+ 자료 등록' }).click();
      const dlg = page.locator('.lib-import');
      assert.deepEqual(await dlg.locator('[role="tab"]').allInnerTexts(), ['직접 작성', '파일 가져오기', '텍스트 붙여넣기', '웹사이트 등록', '이미지 등록']);
      const typeOpts = await dlg.locator('select[aria-label="가져올 자료 유형"] option').allInnerTexts();
      assert.ok(!typeOpts.some((o) => /WORBS|BICS|Book Profile|유대교·랍비/.test(o)), JSON.stringify(typeOpts));
      assert.ok(typeOpts.includes('교육 자료'));
      await dlg.getByRole('tab', { name: '직접 작성' }).click();
      await dlg.getByLabel('작성 제목').fill('[합성] 나의 창세기 묵상');
      await dlg.getByLabel('작성 성경 범위').fill('창 22:1-19');
      await dlg.getByLabel('작성 내용').fill('[합성] 직접 쓴 연구 글');
      await dlg.getByRole('button', { name: '목록에 추가' }).click();
      await dlg.getByRole('tab', { name: '텍스트 붙여넣기' }).click();
      await dlg.getByLabel('발췌 서명').fill('[합성] 붙여넣은 글');
      await dlg.getByLabel('발췌 글').fill('[합성] 붙여넣은 본문 텍스트');
      await dlg.getByRole('button', { name: '목록에 추가' }).click();
      await dlg.getByRole('tab', { name: '파일 가져오기' }).click();
      await page.getByTestId('import-input').setInputFiles({ name: 'synth-note.md', mimeType: 'text/markdown', buffer: Buffer.from('# [합성] 마크다운 자료\n\n창 22:14 여호와 이레') });
      await page.waitForFunction(() => document.querySelectorAll('.lib-preview tbody tr').length === 3);
      await page.getByTestId('rights-ok').check();
      await dlg.locator('.lib-import-foot .btn.primary').click();
      await dlg.waitFor({ state: 'detached' });
      const after = (await readAll(page)).lib;
      assert.equal(after.length, before.length + 3);
      for (const r of before) assert.deepEqual(after.find((x) => x.id === r.id), r, `기존 자료 ${r.title} 그대로`);
      const w = after.find((r) => r.title === '[합성] 나의 창세기 묵상');
      assert.equal(w.source.kind, 'manual');
      assert.equal(w.type, 'personal');
      assert.deepEqual(w.refs, [{ book: 'GEN', c1: 22, v1: 1, v2: 19 }]);
      assert.equal(after.find((r) => r.title === '[합성] 붙여넣은 글').source.kind, 'excerpt');
      assert.ok(after.find((r) => r.source.name === 'synth-note.md'));
      assert.deepEqual(after.find((r) => r.id === 'oldres1').tags, ['내가 붙인 태그']);
      // 화면 목록 누락 0건: 모든 자료가 ‘모든 유형’ 목록에 있고, 분류별 합이 전체와 같다
      const total = await page.locator('.lib-side > .lib-rows .lib-row').count();
      const counts = (await page.locator('select[aria-label="자료 유형"] option').allInnerTexts()).slice(1).map((t) => Number(/\((\d+)\)$/.exec(t)[1]));
      assert.equal(total, after.length);
      assert.equal(counts.reduce((a, b) => a + b, 0), after.length);
      return `서재 ${after.length}건 · 분류 합 ${counts.reduce((a, b) => a + b, 0)}`;
    });

    await check('C4 유형 관리: 전문 프로젝트 유형은 목록에서 숨김(저장된 유형 정의는 지우지 않음)', async () => {
      await page.locator('.lib-head').getByRole('button', { name: '유형 관리' }).click();
      const names = await page.locator('.lib-type-list input').evaluateAll((xs) => xs.map((x) => x.getAttribute('aria-label')));
      assert.ok(!names.some((n) => /^(worbs|bics|book-profile|judaica) /.test(n)), JSON.stringify(names));
      await page.locator('.lib-types').getByRole('button', { name: '저장' }).click();
      const types = (await readAll(page)).types;
      assert.ok(['worbs', 'bics', 'book-profile', 'judaica'].every((k) => types.some((t) => t.key === k)), '유형 정의 보존');
      await closeLibrary(page);
    });

    // ── 데이터 무결성 ──
    await check('D1 JSON 백업 → 새 프로필 복원: 연구노트·서재(개인 개요·전문 자료)·관련 본문 연결 일치 · 외부 요청 없음 · 동기화 기록 없음', async () => {
      const cur = await readAll(page);
      await page.getByRole('button', { name: '설정', exact: true }).click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업 내려받기' }).click()]);
      const backup = JSON.parse(fs.readFileSync(await download.path()));
      await page.keyboard.press('Escape');
      assert.equal(backup.counts.xrefs, 1);
      assert.equal(backup.data.xrefs[0].id, firstLink.id);
      assert.ok(backup.data.library.resources.some((r) => r.origin === 'personal'));
      const fresh = await browser.newContext();
      try {
        const p2 = await fresh.newPage();
        await p2.goto(origin);
        await p2.getByRole('button', { name: '설정', exact: true }).click();
        await p2.getByTestId('restore-input').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
        await p2.locator('.toast').filter({ hasText: '복원했습니다' }).waitFor();
        const got = await readAll(p2);
        const byId = (xs) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
        assert.deepEqual(byId(got.xrefs), byId(cur.xrefs));
        const pick = (xs) => JSON.parse(JSON.stringify(byId(xs).map((r) => [r.id, r.origin, r.type, r.version, r.hash, r.authority, r.source.external, r.topics, r.tags, r.sections])));
        assert.deepEqual(pick(got.lib), pick(cur.lib));
        assert.deepEqual(byId(got.notes).map((n) => n.id), byId(cur.notes).map((n) => n.id));
        assert.deepEqual(got.syncKeys, []);
      } finally { await fresh.close(); }
      assert.deepEqual(external, []);
      assert.deepEqual(cur.syncKeys, []);
    });

    await check('D2 예전 형식 백업(관련 본문 연결·출처 구분 칸 없음) 복원 → 정상 · 기존 자료 그대로', async () => {
      const old = { format: 'bible-study-notes-backup', schemaVersion: 1, appVersion: 'old', exportedAt: '2025-01-01T00:00:00.000Z', counts: {}, data: { underlines: [], notes: [], studyNotes: [records[0]], library: { resources: [oldResource], sections: [{ key: 'oldres1:000000', value: { kind: 'text', text: '예전 본문 조각' } }] } } };
      const fresh = await browser.newContext();
      try {
        const p2 = await fresh.newPage();
        await p2.goto(origin);
        await p2.getByRole('button', { name: '설정', exact: true }).click();
        await p2.getByTestId('restore-input').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
        await p2.locator('.toast').filter({ hasText: '복원했습니다' }).waitFor();
        const got = await readAll(p2);
        assert.equal(got.xrefs.length, 0);
        assert.equal(got.lib.length, 1);
        assert.deepEqual(got.lib[0].tags, ['내가 붙인 태그']);
        assert.equal(got.lib[0].origin, undefined);
      } finally { await fresh.close(); }
    });

    await check('D3 콘솔 오류 없음 (데스크톱 전 과정)', async () => {
      assert.deepEqual(page.errors.filter((e) => !/favicon/.test(e)), []);
    });

    // ── 화면 크기 ──
    for (const [name, options] of [
      ['desktop-1440', { viewport: { width: 1440, height: 960 } }],
      ['tablet-820', { ...devices['iPad Mini'], viewport: { width: 820, height: 1180 } }],
      ['mobile-390', devices['iPhone 13']],
      ['mobile-320', { ...devices['iPhone 13'], viewport: { width: 320, height: 720 } }],
    ]) await check(`E ${name} 장 개요 작성기 · 관련 본문 연결 양식 · 서재 등록 창 — 가로 넘침 없음 · 콘솔 오류 없음`, async () => {
      const c = await browser.newContext(options);
      try {
        const p = await seedPage(c);
        const overflow = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        await openGroup(p, 'outline');
        await group(p, 'outline').getByRole('button', { name: '+ 연구 개요 만들기' }).click();
        const f = p.getByRole('form', { name: '장 개요 작성' });
        await f.getByRole('button', { name: '+ 문학 단위 추가' }).click();
        await f.getByLabel('문학 단위 1 제목').fill('아주 긴 문학 단위 제목이 좁은 화면에서도 넘치지 않는지 확인합니다');
        await f.screenshot({ path: path.join(out, `${name}-outline.png`) });
        assert.equal(await overflow(), 0, '개요 작성기 넘침');
        await f.getByRole('button', { name: '취소' }).click();
        await openGroup(p, 'canon');
        await group(p, 'canon').getByRole('button', { name: '관련 본문 연결' }).click();
        await p.getByRole('form', { name: '관련 본문 연결' }).screenshot({ path: path.join(out, `${name}-link.png`) });
        assert.equal(await overflow(), 0, '연결 양식 넘침');
        await openLibrary(p);
        await p.locator('.lib-head').getByRole('button', { name: '+ 자료 등록' }).click();
        await p.locator('.lib-import').getByRole('tab', { name: '직접 작성' }).click();
        await p.screenshot({ path: path.join(out, `${name}-import.png`) });
        assert.equal(await overflow(), 0, '등록 창 넘침');
        assert.deepEqual(p.errors.filter((e) => !/favicon/.test(e)), []);
      } finally { await c.close(); }
    });
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  }
  const failed = results.filter((r) => !r.pass).length;
  console.log(`${results.length - failed}/${results.length} 통과`);
  process.exitCode = failed ? 1 : 0;
})().catch((error) => { console.error(error); process.exitCode = 1; });
