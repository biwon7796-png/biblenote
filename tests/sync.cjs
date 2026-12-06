/* 기기 간 개인 연구 자료 동기화 — 서로 격리된 브라우저 프로필 셋(휴대폰 · 컴퓨터 · 태블릿) 모의 검증
 *
 * 외부 서비스에 접속하지 않는다: tests/sync-fake-server.cjs 가 이 기기 안에서 Supabase 의 동작(사용자별 격리 · 서버 판 번호 ·
 * 비교 후 교체 · 삭제 기록 · PKCE 로그인 모양)을 흉내 낸다. 실제 Google 로그인 · 실제 Supabase · 실제 기기는 이 시험에 포함되지 않는다.
 * 시험 자료는 모두 합성이다 ([합성] 표시).
 *
 * 사용:
 *   VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=test-anon BASE_PATH=/biblenote/ npx vite build --outDir dist-sync
 *   npx vite preview --outDir dist-sync --port 4180 --strictPort   (다른 창)
 *   APP_URL=http://localhost:4180/biblenote/ node tests/sync.cjs
 *
 * 실제 Supabase 프로젝트에서 (같은 시나리오 · tests/sync-real-backend.cjs):
 *   VITE_SUPABASE_URL=<프로젝트 URL> VITE_SUPABASE_ANON_KEY=<publishable 키> BASE_PATH=/biblenote/ npx vite build --outDir dist-real
 *   SYNC_REAL=1 SYNC_REAL_URL=… SYNC_REAL_KEY=… SYNC_REAL_CREDS=<시험 계정 JSON, 저장소 밖> APP_URL=… node tests/sync.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const fake = require('./sync-fake-server.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const REAL = process.env.SYNC_REAL === '1';
const backend = REAL ? require('./sync-real-backend.cjs').create() : null;
const FAKE = REAL ? backend.base : 'http://localhost:54321';
const TMP = path.join(__dirname, '../.test-output/sync');
const OUT = path.join(__dirname, '../docs/screenshots/sync');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('sync.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (sync.cjs:${at})` : ''}`);
    for (const [n, p] of Object.entries(global.pages ?? {})) await p.screenshot({ path: path.join(TMP, `fail-${results.length}-${n}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const ctl = (q) => (REAL ? backend.ctl(q) : fetch(FAKE + q).then((r) => r.json()));
const NOW = '2026-12-01T00:00:00.000Z';
const HEB = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const RICH = `<h2 dir="auto">[합성] 원어 연구</h2><p dir="auto"><strong>굵게</strong> <span style="color: #305EA8">파란</span> ${HEB}</p><div class="rt-table"><table><tbody><tr><th><p dir="auto">원어</p></th><th><p dir="auto">음역</p></th></tr><tr><td><p dir="auto">${GRK}</p></td><td><p dir="auto">en archē</p></td></tr></tbody></table></div><ul><li><p dir="auto">목록</p></li></ul><p dir="auto">[합성] 위키 링크 <a data-bn="study/sy-shared">공통 노트</a></p>`;
const study = (id, title, extra = {}) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: `${title} 본문`, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }, { book: 'JHN', chapter: 1, verse: 1 }], tags: ['합성'], color: '#8DB0DC', ...extra });
const vnote = (id, text) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, verse: 3, underlineId: null, text, color: '#305EA8', order: 0 });
const uline = (id, color) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, verse: 1, start: 0, end: 4, quote: '태초에', color });
const idea = (id, extra = {}) => ({ id, title: '[합성] 아이디어', createdAt: NOW, updatedAt: NOW, tags: ['합성'], refs: [{ book: 'GEN', chapter: 22, verse: 1 }, { book: 'HEB', chapter: 11, verse: 17 }], translationId: 'krv', links: [{ url: 'https://example.org/stage4', title: '원문' }], origin: 'study', author: '합성 저자', source: '합성 출처', studiedAt: '2026-11-01', body: '합성 아이디어 본문', rich: '<p>합성 아이디어 본문</p>', ...extra });
const sermon = (id, title) => ({ id, translationId: 'krv', title, mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: ['합성'], message: '[합성] 중심 메시지', materials: [{ id: 'm1', type: 'original', title: '[합성] 자료', excerpt: '발췌', note: '활용 메모', source: { kind: 'library', resourceId: 'r1', title: '[합성] 출처', locator: 'p. 3', at: NOW }, createdAt: NOW }], outline: [{ id: 'o1', label: '서론', title: '[합성] 시작', body: '개요 본문', color: '#8DB0DC', collapsed: false, materialIds: ['m1'] }], manuscript: { rich: `<p dir="auto">[합성] 원고 ${GRK}</p>`, body: `[합성] 원고 ${GRK}` }, pace: 280, pulpit: { block: 0, fontSize: 30, lineHeight: 1.8, dark: true }, createdAt: NOW, updatedAt: NOW });

// ── IndexedDB 손잡이 (앱이 쓰는 저장소를 그대로) ──
const idb = (p, fn, arg) =>
  p.evaluate(
    ([src, arg]) =>
      new Promise((res, rej) => {
        const r = indexedDB.open('bible-study-notes');
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const db = r.result;
          Promise.resolve(new Function('db', 'arg', `return (${src})(db, arg)`)(db, arg)).then((v) => (db.close(), res(v)), rej);
        };
      }),
    [fn.toString(), arg],
  );
const all = (p, store) => idb(p, (db, store) => new Promise((res) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); }), store);
const meta = (p, key) => idb(p, (db, key) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').get(key); q.onsuccess = () => res(q.result?.value ?? null); }), key);
const put = (p, store, recs) => idb(p, (db, [store, recs]) => new Promise((res) => { const tx = db.transaction(store, 'readwrite'); for (const x of recs) tx.objectStore(store).put(x); tx.oncomplete = () => res(); }), [store, recs]);
const del = (p, store, id) => idb(p, (db, [store, id]) => new Promise((res) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(id); tx.oncomplete = () => res(); }), [store, id]);
const sermons = async (p) => (await idb(p, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('sermon:', 'sermon:￿')); q.onsuccess = () => res(q.result.map((r) => r.value)); }))) ?? [];
const ids = (xs) => xs.map((x) => x.id).sort().join(',');
const putIdea = (p, { id, body, rich, ...head }) => put(p, 'meta', [{ key: `idea:${id}`, value: { id, ...head, snippet: body.slice(0, 160), chars: body.length } }, { key: `ideab:${id}`, value: { id, body, rich } }]);
const setIdeaSync = async (p, on) => {
  await openSettings(p);
  const toggle = p.locator('[data-testid="sync-ideas"]');
  if ((await toggle.isChecked()) !== on) await toggle.click();
  await p.waitForFunction(async (on) => new Promise((resolve) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => {
      const q = r.result.transaction('meta').objectStore('meta').get('sync:state');
      q.onsuccess = () => { r.result.close(); resolve(!!q.result?.value.scopes.idea === on); };
    };
  }), on);
  await closeSettings(p);
};

// ── 화면 조작 ──
async function openSettings(p) {
  if (!(await p.locator('.sheet[aria-label="설정"]').count())) await p.click('button[aria-label="설정"]');
  await p.waitForSelector('.sync-sec');
  await p.waitForTimeout(350); // 설정 창 미끄러져 들어오는 동작이 끝날 때까지
}
async function closeSettings(p) {
  if (await p.locator('.sheet[aria-label="설정"]').count()) await p.click('.sheet[aria-label="설정"] .sheet-head button[aria-label="닫기"]');
}
const dot = (p) => p.locator('[data-testid="sync-dot"]').getAttribute('data-status').catch(() => null);
/** 결과 상태가 될 때까지 (동기화 중이 아닌) */
const settled = (p, ok = ['synced', 'conflict']) => p.waitForFunction((ok) => ok.includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), ok, { timeout: 20000 }).catch(async (e) => { throw new Error(`상태 ${await dot(p)} (기다린 것 ${ok}) ${(await meta(p, 'sync:state'))?.lastError ?? ''}`); });
/** ‘지금 동기화’ — 마지막 동기화 시각이 바뀔 때까지 */
async function syncNow(p) {
  const before = (await meta(p, 'sync:state'))?.lastSync ?? null;
  await openSettings(p);
  await p.click('.sync-sec button:has-text("지금 동기화")');
  await p.waitForFunction(
    (before) =>
      new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => {
          const q = r.result.transaction('meta').objectStore('meta').get('sync:state');
          q.onsuccess = () => (r.result.close(), res((q.result?.value?.lastSync ?? null) !== before));
        };
      }),
    before,
    { timeout: 20000, polling: 200 },
  );
  await settled(p, ['synced', 'conflict', 'pending']);
  await closeSettings(p);
}
/** 앱을 다시 열기 (‘앱을 열 때’ 자동 동기화) */
async function reopen(p) {
  const before = (await meta(p, 'sync:state'))?.lastSync ?? null;
  await p.reload();
  await p.waitForSelector('.verse');
  await p.waitForFunction(
    (before) =>
      new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => {
          const q = r.result.transaction('meta').objectStore('meta').get('sync:state');
          q.onsuccess = () => (r.result.close(), res((q.result?.value?.lastSync ?? null) !== before));
        };
      }),
    before,
    { timeout: 20000, polling: 200 },
  );
  await settled(p, ['synced', 'conflict', 'pending']);
}
async function login(p, user) {
  if (REAL) await backend.login(p, user);
  else {
    await ctl(`/__test/user?u=${user}`);
    await openSettings(p);
    await p.click('.sync-sec button:has-text("Google 로 로그인")');
    await p.waitForSelector('.verse');
    await p.waitForFunction(() => !location.search.includes('code='));
  }
  await startIfAsked(p);
}
/** 처음 동기화하는 기기는 ‘동기화 시작’ 확인에서 멈춘다 — 그때까지 동기화 요청(bn_*) 0 을 확인하고 직접 시작 */
async function startIfAsked(p) {
  await p.waitForFunction(() => ['consent', 'synced', 'conflict', 'pending', 'account', 'expired', 'error'].includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), null, { timeout: 20000 });
  if ((await dot(p)) !== 'consent') return false;
  const rpc = p.cloud.filter((u) => /\/rest\/v1\/rpc\/bn_/.test(u)).length;
  await openSettings(p);
  await p.waitForSelector('[data-testid="sync-consent"]');
  await p.waitForTimeout(500);
  const rpc2 = p.cloud.filter((u) => /\/rest\/v1\/rpc\/bn_/.test(u)).length;
  assert(rpc2 === rpc && (p.rpcBeforeStart ?? 0) === 0, `시작 전 동기화 요청 ${rpc2}`);
  await p.click('[data-testid="sync-start"]');
  await closeSettings(p);
  return true;
}

/** ‘다시 로그인’ (가짜 서버: 단추 → PKCE 흐름 · 실제 서버: 시험 계정으로 다시 로그인) */
async function relogin(p, user = 'user-a') {
  if (REAL) return backend.login(p, user);
  await ctl(`/__test/user?u=${user}`);
  await p.click('.sync-sec button:has-text("다시 로그인")');
  await p.waitForSelector('.verse');
}

(async () => {
  const server = REAL ? null : await fake.start(54321);
  if (REAL) await backend.prepare();
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const mk = async (name, opts, preview = true) => {
    const ctx = await browser.newContext({ ...opts, acceptDownloads: true });
    // 초기 제한 운영: 동기화 메뉴는 ?sync=preview 로 한 번 연 기기에서만 (시험 기기는 미리 켜 둠)
    if (preview) await ctx.addInitScript(() => { try { localStorage.setItem('biblenote:sync-preview', 'on'); } catch {} });
    ctx.setDefaultTimeout(20000);
    ctx.on('request', (r) => {
      const u = new globalThis.URL(r.url());
      if (!['localhost', '127.0.0.1', new globalThis.URL(FAKE).hostname, new globalThis.URL(URL).hostname].includes(u.hostname) && !/^(data|blob):/.test(r.url())) external.push(r.url());
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|503|401/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    p.on('dialog', (d) => d.dismiss());
    p.ctx = ctx;
    p.cloud = [];
    p.on('request', (r) => r.url().startsWith(FAKE) && p.cloud.push(r.url()));
    if (REAL) await backend.register(p);
    await p.goto(URL);
    await p.waitForSelector('.verse');
    return p;
  };
  const phone = await mk('phone', { ...devices['iPhone 13'] });
  const desk = await mk('desktop', { viewport: { width: 1440, height: 900 } });
  const tab = await mk('tablet', { ...devices['iPad (gen 7)'] });
  global.pages = { phone, desk, tab };

  await check('초기 제한 운영 — ?sync=preview 로 켜지 않은 기기는 동기화 메뉴 · 상단 표시 · 클라우드 요청 모두 없음 (지금까지와 같은 앱) · ?sync=preview 로 켜고 ?sync=off 로 끔', async () => {
    const plain = await mk('plain', { viewport: { width: 1280, height: 800 } }, false);
    await plain.click('button[aria-label="설정"]');
    await plain.waitForSelector('.sheet[aria-label="설정"]');
    await plain.waitForTimeout(400);
    const none = await plain.locator('.sync-sec').count();
    await closeSettings(plain);
    assert(none === 0 && (await plain.locator('[data-testid="sync-dot"]').count()) === 0 && plain.cloud.length === 0, `plain ${none} ${plain.cloud.length}`);
    await plain.goto(URL + '?sync=preview');
    await plain.waitForSelector('.verse');
    // 켜진 기기의 주소창에는 sync=preview 가 남는다 (다른 기기로 그 주소를 옮겨도 켜지도록 — 실기기 결함 2026-12-04)
    assert(await plain.evaluate(() => new URLSearchParams(location.search).get('sync') === 'preview'), '켜진 기기 주소에 sync=preview 없음');
    await openSettings(plain);
    assert(await plain.locator('.sync-sec button:has-text("Google 로 로그인")').count(), 'preview 켜도 메뉴 없음');
    await closeSettings(plain);
    await plain.goto(URL + '?sync=off');
    await plain.waitForSelector('.verse');
    await plain.click('button[aria-label="설정"]');
    await plain.waitForSelector('.sheet[aria-label="설정"]');
    await plain.waitForTimeout(400);
    const off = await plain.locator('.sync-sec').count();
    assert(off === 0 && plain.cloud.length === 0, `off ${off} · 요청 ${plain.cloud.length}`);
    await plain.ctx.close();
    return '켜기 전 · 끈 뒤 메뉴 0 · 클라우드 요청 0';
  });

  await check('모바일 동기화 영역 — 켜진 PC 주소창의 주소를 그대로 연 휴대폰·태블릿(미리 켜 두지 않은 새 기기)에 ‘개인 클라우드 동기화’ 가 표시 설정 다음에 보임 · 변형 주소도 켜짐 · 매개변수 없는 주소는 지금처럼 숨김', async () => {
    // 실기기 결함(2026-12-04): 앱이 주소창에서 ?sync=preview 를 지워, PC 에서 옮긴 주소로 연 휴대폰에는 메뉴가 없었다
    const pc = await mk('preview-pc', { viewport: { width: 1280, height: 800 } }, false);
    await pc.goto(URL + '?sync=preview');
    await pc.waitForSelector('.verse');
    const shared = await pc.evaluate(() => location.href);
    await pc.ctx.close();
    const heads = async (p) => {
      await p.click('button[aria-label="설정"]');
      await p.waitForSelector('.sheet[aria-label="설정"]');
      await p.waitForTimeout(400);
      return p.locator('.sheet h3').allTextContents();
    };
    const out = [];
    for (const [name, dev, addr] of [
      ['phone-shared', devices['iPhone 13'], shared],
      ['android-shared', devices['Pixel 7'], shared],
      ['tablet-shared', devices['iPad (gen 7)'], shared],
      ['phone-variant', devices['Pixel 7'], URL + '?sync=Preview.'],
    ]) {
      const p = await mk(name, dev, false);
      await p.goto(addr);
      await p.waitForSelector('.verse');
      const h = await heads(p);
      const i = h.indexOf('표시');
      assert(i >= 0 && h[i + 1] === '문학 구조 제목' && h[i + 2] === '개인 클라우드 동기화' && h[i + 3] === '백업과 복원', `${name}: ${h.join(' / ')}`);
      assert(await p.locator('.sync-sec button:has-text("Google 로 로그인")').isVisible(), `${name}: 로그인 단추 안 보임`);
      assert(p.cloud.length === 0, `${name}: 로그인 전 클라우드 요청 ${p.cloud.length}`);
      out.push(name);
      await p.ctx.close();
    }
    const bare = await mk('phone-bare', devices['iPhone 13'], false);
    const hb = await heads(bare);
    assert(!hb.includes('개인 클라우드 동기화') && !(await bare.evaluate(() => location.search.includes('sync='))), `bare: ${hb.join(' / ')}`);
    await bare.ctx.close();
    return `주소 ${new globalThis.URL(shared).search} · 표시됨 ${out.join(', ')} · 매개변수 없는 휴대폰은 숨김`;
  });

  await check('로그인하지 않으면 기존 방식 그대로 — 클라우드 요청 0 · 상단 표시 없음 · 설정에 ‘Google 로 로그인’ 과 보내는 범위 안내', async () => {
    await openSettings(desk);
    const txt = await desk.locator('.sync-sec').innerText();
    await closeSettings(desk);
    assert(txt.includes('Google 로 로그인') && txt.includes('가지 않는 것') && txt.includes('종단 간 암호화는 아닙니다'), txt);
    assert((await desk.locator('[data-testid="sync-dot"]').count()) === 0, 'dot');
    assert(phone.cloud.length + desk.cloud.length + tab.cloud.length === 0, 'cloud requests before login');
    return '세 기기 모두 요청 0';
  });

  // 로그인 전 각 기기에 서로 다른 자료 (한 건은 같은 ID · 같은 내용)
  await put(desk, 'studyNotes', [study('sy-d1', '[합성] 데스크톱 노트'), study('sy-shared', '[합성] 공통 노트')]);
  await put(desk, 'underlines', [uline('sy-u1', '#C0392B')]);
  await put(phone, 'studyNotes', [study('sy-p1', '[합성] 휴대폰 원어 노트', { rich: RICH, body: `[합성] 원어 연구 ${HEB} ${GRK}` }), study('sy-shared', '[합성] 공통 노트')]);
  await put(phone, 'notes', [vnote('sy-n1', '[합성] 휴대폰 필기')]);
  await idb(tab, (db, s) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: `sermon:${s.id}`, value: s }); tx.oncomplete = () => res(); }), sermon('sy-s1', '[합성] 태블릿 설교'));
  for (const p of [phone, desk, tab]) await p.reload(), await p.waitForSelector('.verse');

  await check('첫 동기화 병합 — 세 기기 자료를 합침 · 지우거나 덮어쓴 것 0 · 같은 노트 중복 0 · 첫 동기화 직전 복구용 사본', async () => {
    await login(desk, 'user-a');
    await settled(desk);
    await login(phone, 'user-a');
    await settled(phone);
    await login(tab, 'user-a');
    await settled(tab);
    await syncNow(desk);
    await syncNow(phone);
    const want = 'sy-d1,sy-p1,sy-shared';
    for (const [n, p] of Object.entries({ phone, desk, tab })) {
      assert(ids(await all(p, 'studyNotes')) === want, `${n} study ${ids(await all(p, 'studyNotes'))}`);
      assert(ids(await all(p, 'notes')) === 'sy-n1' && ids(await all(p, 'underlines')) === 'sy-u1', `${n} notes/underlines`);
      assert(ids(await sermons(p)) === 'sy-s1', `${n} sermons ${ids(await sermons(p))}`);
      const pre = await meta(p, 'sync:prebackup');
      assert(pre && Array.isArray(pre.data.studyNotes), `${n} prebackup`);
    }
    const { rows } = await ctl('/__test/dump');
    assert(rows.length === 6 && new Set(rows.map((r) => r.kind + r.id)).size === 6, `server rows ${rows.length}`);
    assert((await dot(desk)) === 'synced', await dot(desk));
    return '연구 노트 3 · 필기 1 · 밑줄 1 · 설교 1 — 세 기기 같음, 서버 6줄';
  });

  await check('컴퓨터(A)에서 화면으로 고친 연구 노트 → 휴대폰(B) · 태블릿(C) 반영 (저장 대기열을 먼저 비움)', async () => {
    if (!(await desk.locator('.study').count())) await desk.click('button[aria-label="연구 노트"]');
    const input = desk.locator('.study-entry input[value="[합성] 데스크톱 노트"]');
    await input.fill('[합성] 데스크톱 노트 — 고침');
    await syncNow(desk); // 입력 직후 (저장 지연 중) — flushSaves 로 먼저 저장
    await reopen(phone); // 앱을 다시 열 때
    await syncNow(tab);
    for (const [n, p] of Object.entries({ phone, tab })) {
      const t = (await all(p, 'studyNotes')).find((x) => x.id === 'sy-d1').title;
      assert(t === '[합성] 데스크톱 노트 — 고침', `${n}: ${t}`);
    }
    return '휴대폰은 다시 열 때, 태블릿은 지금 동기화로';
  });

  await check('휴대폰(B)에서 고친 내용 → 컴퓨터(A) · 태블릿(C), 컴퓨터 화면도 새 내용으로 다시 그림', async () => {
    const n = (await all(phone, 'notes'))[0];
    await put(phone, 'notes', [{ ...n, text: '[합성] 휴대폰 필기 — 고침', updatedAt: '2026-12-01T01:00:00.000Z' }]);
    await syncNow(phone);
    await syncNow(desk);
    await syncNow(tab);
    for (const [k, p] of Object.entries({ desk, tab })) assert((await all(p, 'notes'))[0].text === '[합성] 휴대폰 필기 — 고침', k);
    await desk.waitForFunction(() => (document.body.innerText + [...document.querySelectorAll('textarea,input')].map((x) => x.value).join(' ')).includes('[합성] 휴대폰 필기 — 고침'));
    return '컴퓨터 화면의 필기 갱신 확인';
  });

  await check('서식 · 표 · 히브리어 · 헬라어 · 성구 연결 · 태그 · 색 · 설교(자료함 · 개요 · 원고 · 출처) 그대로 전달 · 강단 보기 설정은 기기별', async () => {
    const a = (await all(phone, 'studyNotes')).find((x) => x.id === 'sy-p1');
    const b = (await all(desk, 'studyNotes')).find((x) => x.id === 'sy-p1');
    assert(b.rich.includes('<table') && b.rich.includes(HEB) && b.rich.includes(GRK) && b.rich.includes('color: #305EA8') && b.rich.includes('<strong>') && b.rich.includes('<a data-bn="study/sy-shared">공통 노트</a>'), b.rich.slice(-200));
    // 내용 비교는 키 순서와 무관하게 (실제 PostgreSQL jsonb 는 객체 키 순서를 바꿔 저장한다 — 앱의 변경 판정도 키를 정렬해 비교)
    const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${k}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
    assert(canon(a.refs) === canon(b.refs) && a.refs.length === 2 && a.tags.join() === b.tags.join() && a.color === b.color, `refs/tags/color ${JSON.stringify([a.refs, b.refs])}`);
    const s = (await sermons(desk))[0];
    assert(s.materials[0].source.title === '[합성] 출처' && s.outline[0].materialIds[0] === 'm1' && s.manuscript.body.includes(GRK) && s.message === '[합성] 중심 메시지', 'sermon');
    assert(s.pulpit.fontSize !== 30 || !s.pulpit.dark, '강단 설정이 다른 기기로 넘어감');
    const { rows } = await ctl('/__test/dump');
    assert(!rows.some((r) => r.kind === 'sermon' && 'pulpit' in r.data), 'pulpit on server');
    // 컴퓨터 화면에서 표 · 원어가 실제로 보임
    await desk.waitForFunction((h) => [...document.querySelectorAll('.study-entry table')].some((t) => t.innerText.includes('en archē')) && document.body.innerText.includes(h), HEB);
    return '표 · 원어 화면 표시 확인';
  });

  // DoD-01 (Captain approved 2026-12-04): actual physical devices are a separate
  // acceptance gate. Browser emulation, including SYNC_REAL=1, cannot pass that gate.
  // DoD-01 시험용 긴 합성 연구 노트 (AI 연구 결과 모양: 제목 · 문단 · 원어 · 표 · 목록 · 서식이 수십 개)
  const longAi = () => {
    const parts = ['<h1 dir="auto">[합성] AI 연구 결과 — 창세기 1장과 요한복음 1장</h1>'];
    const plain = ['[합성] AI 연구 결과 — 창세기 1장과 요한복음 1장'];
    for (let i = 1; i <= 40; i++) {
      parts.push(`<h2 dir="auto">${i}. [합성] 소주제 ${i}</h2>`);
      const para = `[합성] ${i}번째 해설 — 히브리어 ${HEB} 와 헬라어 ${GRK} 를 비교한다. `.repeat(6);
      parts.push(`<p dir="auto"><strong>요점 ${i}</strong> <em>강조</em> <span style="color: #305EA8">${para}</span></p>`);
      plain.push(`${i}. [합성] 소주제 ${i}`, `요점 ${i} 강조 ${para}`);
      if (i % 5 === 0) {
        parts.push(`<table><tbody><tr><th><p dir="auto">원어</p></th><th><p dir="auto">음역</p></th><th><p dir="auto">번호</p></th></tr><tr><td><p dir="auto">${GRK}</p></td><td><p dir="auto">en archē ${i}</p></td><td><p dir="auto">${i}</p></td></tr><tr><td><p dir="auto">${HEB}</p></td><td><p dir="auto">bereshit ${i}</p></td><td><p dir="auto">${i + 100}</p></td></tr></tbody></table>`);
        plain.push(`원어 음역 번호 ${GRK} en archē ${i} ${i} ${HEB} bereshit ${i} ${i + 100}`);
      }
      if (i % 4 === 0) {
        parts.push(`<ul><li dir="auto"><p dir="auto">[합성] 적용 ${i}-가</p></li><li dir="auto"><p dir="auto">[합성] 적용 ${i}-나</p></li></ul>`);
        plain.push(`• [합성] 적용 ${i}-가`, `• [합성] 적용 ${i}-나`);
      }
    }
    parts.push('<p dir="auto">[합성] 끝 표시 — 마지막 문단</p>');
    plain.push('[합성] 끝 표시 — 마지막 문단');
    return study('sy-ai', '[합성] AI 연구 결과 (긴 노트)', { rich: parts.join(''), body: plain.join('\n'), updatedAt: '2026-12-01T02:00:00.000Z' });
  };

  await check('DoD-01 — 긴 AI 연구 노트 · 원어 · 표 · 서식: 세 기기 + 새 기기에서 누락·손상·중복 없이 표시 · 내용 일치', async () => {
    // 비교 원칙: 앱 편집기를 거치지 않고 넣은 원본 rich 는 받는 기기에서 보안상 정제(sanitizeRich)되어 저장되므로
    // 원본과 바이트가 다를 수 있다 (설계). 그래서 제목 · 일반 텍스트 본문은 글자 그대로, 받는 기기끼리 저장본 동일,
    // 모든 기기 화면 문서(블록 · 서식 · 표 칸 · 글자 순서) 동일, 잘못 겹친 HTML(<p><table>) 없음, 핵심 내용 포함을 확인한다.
    const ai = longAi();
    assert(Buffer.byteLength(ai.rich) > 50000, 'long note too short ' + Buffer.byteLength(ai.rich));
    await put(desk, 'studyNotes', [ai]);
    await desk.reload(); // IndexedDB 에 직접 넣은 시험 자료를 앱 화면이 다시 읽도록 (다른 시험 준비와 같은 방식)
    await desk.waitForSelector('.verse');
    await settled(desk, ['synced', 'conflict', 'pending']);
    await syncNow(desk);
    const notes = { 'sy-p1': { origin: 'phone' }, 'sy-ai': { origin: 'desk' } };
    for (const [id, n] of Object.entries(notes)) {
      n.src = (await all(n.origin === 'phone' ? phone : desk, 'studyNotes')).find((x) => x.id === id);
      assert(n.src && n.src.rich.includes(HEB) && n.src.rich.includes(GRK), id + ': source missing');
      n.stored = {};
      n.screen = {};
    }
    const SCREEN = (entry) => {
      const body = entry.querySelector('.ProseMirror') ?? entry.querySelector('.rt');
      const KEEP = /^(H1|H2|H3|P|STRONG|EM|U|S|TABLE|TR|TH|TD|UL|OL|LI|BLOCKQUOTE)$/;
      const out = [];
      const walk = (n) => {
        if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t) out.push(JSON.stringify(t)); return; }
        if (n.nodeType !== 1) return;
        const tag = n.tagName === 'SPAN' && n.style.color ? 'COLOR' : n.tagName;
        const keep = KEEP.test(tag) || tag === 'COLOR';
        if (keep) out.push('<' + tag + '>');
        for (const c of n.childNodes) walk(c);
        if (keep) out.push('</' + tag + '>');
      };
      walk(body);
      return out.join('').replace(/<P><\/P>/g, '');
    };
    const inspect = async (name, p, shot) => {
      for (const [id, n] of Object.entries(notes)) {
        const matches = (await all(p, 'studyNotes')).filter((x) => x.id === id);
        assert(matches.length === 1, `${name} ${id}: missing or duplicate (${matches.length})`);
        const m = matches[0];
        assert(m.title === n.src.title && m.body === n.src.body, `${name} ${id}: title/body mismatch`);
        for (const part of [HEB, GRK, 'en archē', '<strong>', 'color: #305EA8', '<table', '<li']) assert(m.rich.includes(part), `${name} ${id}: rich lacks ${part}`);
        assert(!/<p[^>]*>\s*<table/.test(m.rich), `${name} ${id}: malformed <p><table> nesting`);
        if (id === 'sy-ai') assert((m.rich.match(/<table/g) ?? []).length === 8 && m.rich.includes('[합성] 끝 표시'), `${name}: long note truncated`);
        n.stored[name] = m.rich;
      }
      const opened = !(await p.locator('.study').count());
      if (opened) await p.click('button[aria-label="연구 노트"]');
      for (const [id, n] of Object.entries(notes)) {
        const handle = await p.waitForFunction(({ title, heb, grk }) => [...document.querySelectorAll('.study-entry')].find((entry) => {
          const input = entry.querySelector('input');
          const table = entry.querySelector('table');
          return input && input.value === title && table && table.innerText.includes(grk) &&
            table.innerText.includes('en archē') && entry.innerText.includes(heb) &&
            table.getBoundingClientRect().width > 0 && table.getBoundingClientRect().height > 0;
        }) ?? null, { title: n.src.title, heb: HEB, grk: GRK });
        n.screen[name] = await handle.evaluate(SCREEN);
        if (id === 'sy-p1' && shot) await handle.evaluate((e) => e.scrollIntoView()), await p.screenshot({ path: path.join(OUT, 'dod01-' + name + '.png') });
      }
      if (opened) {
        const close = p.locator('.study button[aria-label="연구 노트 닫기"]');
        if (await close.count()) await close.first().click();
        else await p.click('button[aria-label="연구 노트"]');
        await p.locator('.study').waitFor({ state: 'detached' });
      }
    };
    for (const [name, p] of Object.entries({ desk, phone, tab })) {
      await syncNow(p);
      await inspect(name, p, true);
    }
    // 새 기기: 이 계정으로 처음 로그인하는 컴퓨터 — 서버에서 받은 자료만으로 같은 화면
    const fresh = await mk('newpc', { viewport: { width: 1280, height: 800 } });
    await login(fresh, 'user-a');
    await settled(fresh);
    await inspect('newpc', fresh, true);
    await fresh.ctx.close();
    for (const [id, n] of Object.entries(notes)) {
      const receivers = Object.keys(n.stored).filter((k) => k !== n.origin);
      assert(receivers.every((k) => n.stored[k] === n.stored[receivers[0]]), `${id}: receivers stored different rich`);
      const screens = Object.values(n.screen);
      assert(screens.every((x) => x === screens[0]), `${id}: screen documents differ ` + JSON.stringify(Object.fromEntries(Object.entries(n.screen).map(([k, v]) => [k, v.length]))));
    }
    const { rows } = await ctl('/__test/dump');
    for (const id of Object.keys(notes)) assert(rows.filter((r) => r.kind === 'study' && r.id === id).length === 1, id + ': server duplicate');
    return `긴 노트 ${Math.round(Buffer.byteLength(notes['sy-ai'].src.rich) / 1024)}KB · 표 8 · 4개 브라우저(PC · 휴대폰 · 태블릿 · 새 PC) 화면 문서 동일 · 중복 0 — 실제 기기 확인 별도`;
  });

  await check('오프라인에서 쓴 기록 → 상태 ‘오프라인’ · 기기에 저장 → 다시 연결되면 자동으로 보냄', async () => {
    await phone.ctx.setOffline(true);
    await phone.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'offline');
    await put(phone, 'studyNotes', [study('sy-off', '[합성] 오프라인 노트')]);
    await openSettings(phone);
    await phone.locator('.sync-sec').screenshot({ path: path.join(OUT, 'phone-offline.png') });
    await closeSettings(phone);
    await phone.ctx.setOffline(false);
    const t0 = Date.now();
    while (!(await ctl('/__test/dump')).rows.some((r) => r.id === 'sy-off')) {
      assert(Date.now() - t0 < 20000, `not pushed ${await dot(phone)}`);
      await new Promise((r) => setTimeout(r, 200));
    }
    await settled(phone);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    await syncNow(desk);
    assert((await all(desk, 'studyNotes')).some((x) => x.id === 'sy-off'), 'desk');
    return `재연결 후 ${secs}초 안에 자동 전송`;
  });

  await check('동시 수정 — 다른 칸은 자동 병합, 같은 칸을 다르게 고치면 양쪽 보존(충돌 사본) · 충돌 표시', async () => {
    await syncNow(tab);
    // 다른 칸: 컴퓨터는 제목, 태블릿은 태그
    const d = (await all(desk, 'studyNotes')).find((x) => x.id === 'sy-shared');
    const t = (await all(tab, 'studyNotes')).find((x) => x.id === 'sy-shared');
    await put(desk, 'studyNotes', [{ ...d, title: '[합성] 공통 노트 (컴퓨터 제목)', updatedAt: '2026-12-01T02:00:00.000Z' }]);
    await put(tab, 'studyNotes', [{ ...t, tags: ['합성', '태블릿 태그'], updatedAt: '2026-12-01T01:00:00.000Z' }]);
    await syncNow(desk);
    await syncNow(tab);
    await syncNow(desk);
    for (const [k, p] of Object.entries({ desk, tab })) {
      const x = (await all(p, 'studyNotes')).find((y) => y.id === 'sy-shared');
      assert(x.title === '[합성] 공통 노트 (컴퓨터 제목)' && x.tags.includes('태블릿 태그'), `${k} merge ${JSON.stringify([x.title, x.tags])}`);
    }
    assert(!(await all(tab, 'studyNotes')).some((x) => x.id.startsWith('sy-shared-c')), 'unexpected copy');
    // 같은 칸: 둘 다 본문
    const d2 = (await all(desk, 'studyNotes')).find((x) => x.id === 'sy-d1');
    const t2 = (await all(tab, 'studyNotes')).find((x) => x.id === 'sy-d1');
    await put(desk, 'studyNotes', [{ ...d2, body: '[합성] 컴퓨터에서 쓴 본문', updatedAt: '2026-12-01T03:00:00.000Z' }]);
    await put(tab, 'studyNotes', [{ ...t2, body: '[합성] 태블릿에서 쓴 본문', updatedAt: '2026-12-01T09:00:00.000Z' }]);
    await syncNow(desk);
    await syncNow(tab);
    await syncNow(desk);
    // 어느 기기가 먼저 서버에 닿느냐(자동 동기화 시점)에 따라 ‘원본 자리’ 와 ‘충돌 사본’ 이 바뀔 수 있다 → 그 순서와 무관하게:
    // 사본은 정확히 하나 · 두 본문 모두 남음 · 두 기기가 같은 상태 · 충돌을 받은 기기에 표시
    const BODIES = ['[합성] 컴퓨터에서 쓴 본문', '[합성] 태블릿에서 쓴 본문'];
    const views = [];
    for (const [k, p] of Object.entries({ desk, tab })) {
      const xs = await all(p, 'studyNotes');
      const main = xs.find((y) => y.id === 'sy-d1');
      const copies = xs.filter((y) => y.id.startsWith('sy-d1-c'));
      const copy = copies[0];
      assert(copies.length === 1 && main && BODIES.includes(main.body) && BODIES.includes(copy.body) && main.body !== copy.body && copy.title.includes('(충돌)') && copy.tags.includes('충돌'), `${k} ${JSON.stringify(xs.map((y) => [y.id, y.body]))}`);
      views.push(`${main.body}|${copy.id}|${copy.body}`);
    }
    assert(views[0] === views[1], `기기 상태 다름 ${JSON.stringify(views)}`);
    const holder = (await dot(tab)) === 'conflict' ? tab : (await dot(desk)) === 'conflict' ? desk : null;
    assert(holder, `conflict dot ${await dot(desk)} / ${await dot(tab)}`);
    await openSettings(holder);
    const c = await holder.locator('[data-testid="sync-conflicts"]').innerText();
    await holder.locator('.sync-sec').screenshot({ path: path.join(OUT, 'tablet-conflict.png') });
    await holder.click('[data-testid="sync-conflicts"] button:has-text("확인함")');
    await holder.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'synced');
    await closeSettings(holder);
    assert(c.includes('충돌 1건'), c);
    return `두 본문 모두 남음 (어느 쪽도 버리지 않음) · 원본 자리: ${views[0].split('|')[0].includes('태블릿') ? '태블릿' : '컴퓨터'} 판 · ${holder === tab ? '태블릿' : '컴퓨터'}에서 확인 후 표시 해제`;
  });

  await check('밑줄 동시 변경 — 두 기기가 같은 밑줄 색을 다르게 바꾸면 나중에 동기화한 기기 판으로 통일 · 사본·충돌 표시 없음 · 위치·원문 그대로', async () => {
    for (const p of [phone, desk, tab]) await syncNow(p);
    const u = (await all(desk, 'underlines'))[0];
    await put(desk, 'underlines', [{ ...u, color: '#C0392B', updatedAt: '2026-12-01T05:00:00.000Z' }]);
    await put(tab, 'underlines', [{ ...(await all(tab, 'underlines'))[0], color: '#1F5FAD', updatedAt: '2026-12-01T04:00:00.000Z' }]);
    await syncNow(desk);
    await syncNow(tab);
    await syncNow(desk);
    await syncNow(phone);
    const cs = [];
    for (const p of [phone, desk, tab]) {
      const xs = await all(p, 'underlines');
      assert(xs.length === 1 && xs[0].quote === u.quote && xs[0].start === u.start && xs[0].end === u.end, 'underline shape');
      cs.push(xs[0].color);
    }
    assert(new Set(cs).size === 1 && cs[0] === '#1F5FAD', cs.join());
    assert(!(await meta(tab, 'sync:state')).conflicts.some((c) => c.kind === 'underline'), 'conflict entry');
    return `세 기기 ${cs[0]} (기기 시계가 아니라 서버 순서로 결정)`;
  });

  await check('삭제 동기화 · 지운 자료가 되살아나지 않음 · 한쪽 삭제/한쪽 수정은 수정본을 살림 · 백업 복원은 다시 올라감', async () => {
    await del(desk, 'notes', 'sy-n1');
    await syncNow(desk);
    await syncNow(phone);
    await syncNow(tab);
    await syncNow(phone);
    assert(!(await all(phone, 'notes')).length && !(await all(tab, 'notes')).length, 'not deleted');
    const r = (await ctl('/__test/dump')).rows.find((x) => x.id === 'sy-n1');
    assert(r.deleted && r.data === null, 'tombstone');
    // 삭제 vs 수정 (밑줄)
    await del(tab, 'underlines', 'sy-u1');
    const u = (await all(phone, 'underlines'))[0];
    await put(phone, 'underlines', [{ ...u, color: '#2E7D32' }]);
    await syncNow(tab);
    await syncNow(phone);
    await syncNow(tab);
    await syncNow(desk);
    for (const [k, p] of Object.entries({ phone, desk, tab })) assert((await all(p, 'underlines'))[0]?.color === '#2E7D32', `${k} underline`);
    // 지운 필기를 백업으로 되살리기 (복원 = 이 기기에 다시 생김 → 다시 올라감)
    await put(desk, 'notes', [vnote('sy-n1', '[합성] 백업에서 되살린 필기')]);
    await syncNow(desk);
    await syncNow(phone);
    assert((await all(phone, 'notes'))[0]?.text === '[합성] 백업에서 되살린 필기', 'restore');
    return '삭제 기록(tombstone) · 수정본 우선 · 복원 전파';
  });

  await check('중복 전송 없음 — 바뀐 것이 없으면 다시 동기화해도 보내는 항목 0', async () => {
    for (const p of [phone, desk, tab]) await syncNow(p);
    const a = (await ctl('/__test/dump')).calls.pushedItems;
    for (const p of [phone, desk, tab]) await syncNow(p), await syncNow(p);
    const b = (await ctl('/__test/dump')).calls.pushedItems;
    const { rows } = await ctl('/__test/dump');
    assert(a === b, `pushed ${b - a} more`);
    assert(new Set(rows.map((r) => r.user_id + r.kind + r.id)).size === rows.length, 'dup rows');
    for (const p of [phone, desk, tab]) assert(Number(await (await openSettings(p), p.locator('[data-testid="sync-pending"]').innerText())) === 0, 'pending'), await closeSettings(p);
    return `6번 더 동기화 · 추가 전송 0 · 보낼 변경 0`;
  });

  if (process.env.SYNC_STAGE4 === '1') {
    const key = 'sy-idea';
    const head = (p) => meta(p, `idea:${key}`);
    const body = (p) => meta(p, `ideab:${key}`);
    await check('Stage 4 기기별 동의 · PC → 휴대폰 → 태블릿 · 출처/범위/날짜 유지', async () => {
      await putIdea(desk, idea(key));
      await syncNow(desk);
      assert(!(await ctl('/__test/dump')).rows.some((r) => r.id === key), 'opt-in 전 전송');
      await setIdeaSync(desk, true);
      await syncNow(desk);
      await syncNow(phone);
      assert(!(await head(phone)), '받는 기기 미동의');
      await setIdeaSync(phone, true);
      await syncNow(phone);
      await setIdeaSync(tab, true);
      await syncNow(tab);
      const { body: _body, rich: _rich, ...expected } = idea(key);
      for (const p of [phone, tab]) {
        const h = await head(p);
        for (const [k, v] of Object.entries(expected)) assert(JSON.stringify(h?.[k]) === JSON.stringify(v), k);
        assert((await body(p))?.body === idea(key).body, '본문');
      }
    });
    await check('Stage 4 오프라인 작성 · 휴대폰 → PC · 태그와 본문 자동 병합 · 중복 전송 0', async () => {
      await phone.ctx.setOffline(true);
      try {
        await putIdea(phone, idea(key, { body: '휴대폰 오프라인 수정', rich: '<p>휴대폰 오프라인 수정</p>' }));
        assert((await body(phone)).body === '휴대폰 오프라인 수정', '오프라인 저장');
        await putIdea(desk, idea(key, { tags: ['합성', 'PC 태그'] }));
        await syncNow(desk);
      } finally {
        await phone.ctx.setOffline(false);
      }
      await syncNow(phone);
      await syncNow(desk);
      assert((await body(desk)).body === '휴대폰 오프라인 수정', 'PC에서 모바일 편집 수신');
      assert((await head(desk)).tags.includes('PC 태그'), '독립 변경 병합');
      const before = (await ctl('/__test/dump')).calls.pushedItems;
      await syncNow(desk);
      await syncNow(phone);
      assert((await ctl('/__test/dump')).calls.pushedItems === before, '중복 전송');
    });
    await check('Stage 4 본문/서식 충돌 양쪽 보존 · 삭제 표식 적용 · 범위 재활성화 후 부활 없음', async () => {
      const tags = ['합성', 'PC 태그'];
      await putIdea(desk, idea(key, { tags, body: 'PC 충돌 수정', rich: '<p>PC 충돌 수정</p>' }));
      await putIdea(phone, idea(key, { tags, body: '휴대폰 충돌 수정', rich: '<p>휴대폰 충돌 수정</p>' }));
      await syncNow(desk);
      await syncNow(phone);
      await syncNow(phone);
      const live = (await ctl('/__test/dump')).rows.filter((r) => r.kind === 'idea' && !r.deleted);
      assert(live.length === 2 && live.some((r) => r.data.body === 'PC 충돌 수정') && live.some((r) => r.data.body === '휴대폰 충돌 수정'), '충돌 사본');
      await syncNow(tab);
      await setIdeaSync(tab, false);
      for (const r of live) {
        await del(phone, 'meta', `idea:${r.id}`);
        await del(phone, 'meta', `ideab:${r.id}`);
      }
      await syncNow(phone);
      await syncNow(tab);
      assert(await head(tab), '기기 범위 끈 뒤의 로컬 노트');
      await setIdeaSync(tab, true);
      await syncNow(tab);
      await syncNow(desk);
      assert(!(await head(tab)) && !(await body(tab)) && !(await head(desk)), '삭제 전파');
      assert((await ctl('/__test/dump')).rows.filter((r) => r.kind === 'idea').every((r) => r.deleted), '서버 삭제 기록');
    });
    await check('Stage 4 용량 초과 아이디어는 이 기기에 남고 기존 자료는 전송', async () => {
      await putIdea(desk, idea('sy-idea-large', { body: '가'.repeat(340_000) }));
      await put(desk, 'studyNotes', [study('sy-idea-large-control', '[합성] 같은 실행의 기존 연구 노트')]);
      await syncNow(desk);
      const { rows } = await ctl('/__test/dump');
      assert(rows.some((r) => r.id === 'sy-idea-large-control'), '기존 기록 전송');
      assert(!rows.some((r) => r.id === 'sy-idea-large'), '초과 아이디어 전송');
      assert((await meta(desk, 'ideab:sy-idea-large'))?.body.length === 340_000, '초과 아이디어 로컬 원문 보존');
      await del(desk, 'meta', 'idea:sy-idea-large');
      await del(desk, 'meta', 'ideab:sy-idea-large');
      await del(desk, 'studyNotes', 'sy-idea-large-control');
      await syncNow(desk);
    });
  }

  await check('동기화 범위 — 기기 전용 자료(관련 본문 연결 · 직접 쓴 장 개요)는 보내지 않음 · 보낼 변경으로 세지 않음 · 기존 동기화 그대로', async () => {
    const put = (p, rows) => p.evaluate((rows) => new Promise((res, rej) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); for (const x of rows) x.del ? tx.objectStore('meta').delete(x.key) : tx.objectStore('meta').put(x); tx.oncomplete = () => (r.result.close(), res()); tx.onerror = () => rej(tx.error); }; }), rows);
    const now = new Date().toISOString();
    const rows = [
      { key: 'xref:xref-sync-probe', value: { id: 'xref-sync-probe', from: { book: 'GEN', c1: 22, v1: 2 }, to: [{ book: 'HEB', c1: 11, v1: 17 }], reason: '[합성] 기기 전용', createdAt: now, updatedAt: now } },
      { key: 'lib:outline-sync-probe', value: { id: 'outline-sync-probe', title: '[합성] 장 개요', type: 'personal', origin: 'personal', source: { kind: 'manual' }, refs: [{ book: 'GEN', c1: 22 }], crossRefs: [], mentions: [], topics: [], tags: [], langs: [], lemmas: [], sections: [], chars: 0, hash: 'own:outline-sync-probe', rights: 'private', importedAt: now, updatedAt: now } },
    ];
    await put(desk, rows);
    const before = (await ctl('/__test/dump')).calls.pushedItems;
    await syncNow(desk);
    const dump = await ctl('/__test/dump');
    assert(dump.calls.pushedItems === before, `pushed ${dump.calls.pushedItems - before}`);
    assert(!dump.rows.some((r) => /sync-probe/.test(r.id) || /sync-probe/.test(JSON.stringify(r.data ?? {}))), 'probe uploaded');
    assert(Number(await (await openSettings(desk), desk.locator('[data-testid="sync-pending"]').innerText())) === 0, 'pending');
    await closeSettings(desk);
    await put(desk, rows.map((x) => ({ key: x.key, del: true })));
    return '보낸 항목 0 · 서버 기록 0 · 보낼 변경 0';
  });

  await check('서버 장애 — 이 기기 저장 · 사용은 그대로, 오류 표시 · 복구되면 실패한 것만 다시 보냄', async () => {
    await ctl('/__test/down?on=1');
    const x = (await all(desk, 'studyNotes')).find((y) => y.id === 'sy-p1');
    await put(desk, 'studyNotes', [{ ...x, title: '[합성] 장애 중에 고침' }]);
    await openSettings(desk);
    await desk.click('.sync-sec button:has-text("지금 동기화")');
    await desk.waitForSelector('.toast:has-text("동기화하지 못했습니다")');
    await desk.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'error');
    const t = await desk.locator('.sync-sec').innerText();
    await desk.locator('.sync-sec').screenshot({ path: path.join(OUT, 'desktop-error.png') });
    await closeSettings(desk);
    assert(t.includes('오류') && t.includes('이 기기에 그대로'), t);
    assert((await all(desk, 'studyNotes')).find((y) => y.id === 'sy-p1').title === '[합성] 장애 중에 고침', 'local lost');
    // 장애 중에도 앱 사용 — 다른 장으로 이동
    await desk.keyboard.press('Escape');
    const pushed0 = (await ctl('/__test/dump')).calls.pushedItems;
    await ctl('/__test/down?on=0');
    await syncNow(desk);
    const pushed1 = (await ctl('/__test/dump')).calls.pushedItems;
    assert(pushed1 - pushed0 === 1, `resent ${pushed1 - pushed0}`);
    assert((await dot(desk)) === 'synced', await dot(desk));
    return '복구 후 1건만 다시 보냄';
  });

  await check('로그인 만료 — 접근 토큰 만료는 자동 갱신 · 갱신도 만료면 ‘다시 로그인’ 안내, 자료는 기기에 그대로', async () => {
    await ctl('/__test/expire');
    await put(desk, 'notes', [vnote('sy-n2', '[합성] 만료 뒤 필기')]);
    await syncNow(desk);
    assert((await ctl('/__test/dump')).rows.some((r) => r.id === 'sy-n2'), 'refresh failed');
    await ctl('/__test/expire?all=1');
    await put(desk, 'notes', [vnote('sy-n3', '[합성] 완전 만료 뒤 필기')]);
    await openSettings(desk);
    await desk.click('.sync-sec button:has-text("지금 동기화")');
    await desk.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'expired');
    assert(await desk.locator('.sync-sec button:has-text("다시 로그인")').waitFor().then(() => true, () => false), 'no relogin'); // 상태 점이 먼저 바뀌고 설정 화면이 뒤따라 그려진다
    assert((await all(desk, 'notes')).some((n) => n.id === 'sy-n3'), 'local');
    await relogin(desk);
    await settled(desk);
    assert((await ctl('/__test/dump')).rows.some((r) => r.id === 'sy-n3'), 'not pushed after relogin');
    // 같은 계정의 다른 기기도 세션이 끊겼다 → 앱을 열면 ‘다시 로그인’ 안내, 다시 로그인하면 이어서
    for (const p of [phone, tab]) {
      await p.reload();
      await p.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'expired');
      await openSettings(p);
      assert(await p.locator('.sync-sec button:has-text("다시 로그인")').waitFor().then(() => true, () => false), 'no relogin button');
      await relogin(p);
      await settled(p);
    }
    return '자동 갱신 → 완전 만료(세 기기 모두 안내) → 다시 로그인 후 이어서 보냄';
  });

  await check('계정 바꾸기 — 로그아웃 경고(보내지 않은 변경 · 백업 제안) · 다른 계정으로 들어오면 아무것도 보내지 않고 묻기', async () => {
    await syncNow(tab);
    await put(tab, 'notes', [vnote('sy-n4', '[합성] 로그아웃 전 필기')]);
    await openSettings(tab);
    await tab.click('.sync-sec button:has-text("로그아웃")');
    const w = await tab.locator('.sync-warn').innerText();
    assert(w.includes('보내지 않은 변경이 1건') && w.includes('먼저 백업 내려받기'), w);
    const [dl] = await Promise.all([tab.waitForEvent('download'), tab.click('.sync-warn button:has-text("먼저 백업 내려받기")')]);
    const bk = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert(bk.data.notes.some((n) => n.id === 'sy-n4'), 'backup');
    await tab.click('.sync-warn button:has-text("그대로 로그아웃")');
    await tab.waitForSelector('.sync-sec button:has-text("Google 로 로그인")');
    assert((await tab.locator('[data-testid="sync-dot"]').count()) === 0 && (await all(tab, 'notes')).some((n) => n.id === 'sy-n4'), 'local kept');
    await closeSettings(tab);
    await login(tab, 'user-b');
    await tab.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'account');
    await openSettings(tab);
    const m = await tab.locator('.sync-warn').innerText();
    await tab.locator('.sync-sec').screenshot({ path: path.join(OUT, 'tablet-account.png') });
    // 안내에 나오는 이전 계정 주소: 가짜 서버는 user-a@example.test, 실제 서버는 시험 계정 이메일
    assert(m.includes(REAL ? backend.email('user-a') : 'user-a@example.test') && m.includes('새 계정과 합치기'), m);
    assert(!(await ctl('/__test/dump')).rows.some((r) => r.user_id === 'user-b'), 'sent to user-b without asking');
    await tab.click('.sync-warn button:has-text("로그아웃 (아무것도 보내지 않음)")');
    await tab.waitForSelector('.sync-sec button:has-text("Google 로 로그인")');
    await closeSettings(tab);
    assert(!(await ctl('/__test/dump')).rows.some((r) => r.user_id === 'user-b'), 'user-b rows');
    // 같은 계정으로 다시 들어오면 이어서
    await login(tab, 'user-a');
    await settled(tab);
    assert((await ctl('/__test/dump')).rows.some((r) => r.id === 'sy-n4' && r.user_id === 'user-a'), 'resume');
    return '백업 파일 확인 · 다른 계정에 0건 · 원래 계정으로 이어서';
  });

  await check('사용자 격리 — 다른 계정(새 기기)은 A 의 자료를 받지 못하고, A 기기에도 B 의 자료가 오지 않음', async () => {
    const other = await mk('other', { viewport: { width: 1280, height: 800 } });
    global.pages.other = other;
    await put(other, 'studyNotes', [study('sy-b1', '[합성] 다른 사용자 노트')]);
    await other.reload();
    await other.waitForSelector('.verse');
    await login(other, 'user-b');
    await settled(other);
    assert(ids(await all(other, 'studyNotes')) === 'sy-b1', `other sees ${ids(await all(other, 'studyNotes'))}`);
    await syncNow(desk);
    assert(!(await all(desk, 'studyNotes')).some((x) => x.id === 'sy-b1'), 'leak to A');
    const { rows } = await ctl('/__test/dump');
    assert(rows.filter((r) => r.user_id === 'user-b').length === 1, 'user-b rows');
    await other.ctx.close();
    delete global.pages.other;
    return '서버: user-b 1줄, user-a 기기에 0';
  });

  await check('설교 동기화 끄기 — 설교는 보내지도 받지도 않음 (다른 자료는 계속)', async () => {
    await openSettings(phone);
    await phone.locator('.sync-sec label:has-text("설교 준비 자료도 동기화") input').uncheck();
    await closeSettings(phone);
    const s = (await sermons(tab))[0];
    await idb(tab, (db, s) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: `sermon:${s.id}`, value: s }); tx.oncomplete = () => res(); }), { ...s, title: '[합성] 태블릿 설교 — 고침' });
    await syncNow(tab);
    await syncNow(phone);
    assert((await sermons(phone))[0].title === '[합성] 태블릿 설교', 'phone got sermon while off');
    await openSettings(phone);
    await phone.locator('.sync-sec label:has-text("설교 준비 자료도 동기화") input').check();
    await closeSettings(phone);
    await syncNow(phone);
    assert((await sermons(phone))[0].title === '[합성] 태블릿 설교 — 고침', 'phone after on');
    return '끄면 그대로, 다시 켜면 받음';
  });

  await check('첫 동기화 전 복구용 사본 내려받기 · JSON 백업/복원은 동기화 중에도 그대로', async () => {
    await openSettings(desk);
    await desk.click('.sync-more summary');
    const [dl] = await Promise.all([desk.waitForEvent('download'), desk.click('.sync-more button:has-text("내려받기")')]);
    const pre = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert(ids(pre.data.studyNotes) === 'sy-d1,sy-shared' && pre.data.underlines.length === 1, ids(pre.data.studyNotes));
    const [dl2] = await Promise.all([desk.waitForEvent('download'), desk.click('button:has-text("JSON 백업 내려받기")')]);
    const full = fs.readFileSync(await dl2.path(), 'utf8');
    const bk = JSON.parse(full);
    assert(!full.includes('access_token') && !full.includes('refresh_token'), 'session in backup');
    bk.data.studyNotes.push(study('sy-r1', '[합성] 백업 파일로 복원한 노트'));
    const f = path.join(TMP, 'restore.json');
    fs.writeFileSync(f, JSON.stringify(bk));
    await desk.setInputFiles('[data-testid="restore-input"]', f);
    await desk.waitForSelector('.toast:has-text("복원했습니다")');
    await closeSettings(desk);
    await syncNow(desk);
    await syncNow(phone);
    assert((await all(phone, 'studyNotes')).some((x) => x.id === 'sy-r1'), 'restored not synced');
    return '복구 사본 = 동기화 전 이 기기 자료 · 백업에 로그인 토큰 없음';
  });

  await check('클라우드 자료 삭제 — 모든 기기 자료는 그대로 · 지운 기기와 다른 기기 모두 다시 올리지 않고 동기화를 멈춤', async () => {
    for (const p of [phone, desk, tab]) await syncNow(p);
    const before = {};
    for (const [k, p] of Object.entries({ phone, desk, tab })) before[k] = { s: ids(await all(p, 'studyNotes')), n: ids(await all(p, 'notes')), u: ids(await all(p, 'underlines')), m: ids(await sermons(p)) };
    await openSettings(phone);
    await phone.click('.sync-more summary');
    await phone.click('.sync-more button:has-text("클라우드 자료 삭제")');
    await phone.locator('.sync-sec').screenshot({ path: path.join(OUT, 'phone-wipe-confirm.png') });
    await phone.click('.sync-warn button:has-text("클라우드에서 삭제")');
    await phone.waitForSelector('.toast:has-text("클라우드 자료")');
    await phone.waitForSelector('.sync-sec button:has-text("Google 로 로그인")');
    await closeSettings(phone);
    const dataRows = async () => (await ctl('/__test/dump')).rows.filter((r) => r.user_id === 'user-a' && r.kind !== 'meta');
    assert(!(await dataRows()).length, 'wipe');
    assert((await ctl('/__test/dump')).rows.some((r) => r.user_id === 'user-b'), 'wiped other user');
    // 컴퓨터: 자료를 고친 뒤 동기화 → 삭제 표시를 보고 멈춤 (고친 것도, 고치지 않은 것도 올리지 않음)
    const x = (await all(desk, 'studyNotes')).find((y) => y.id === 'sy-p1');
    await put(desk, 'studyNotes', [{ ...x, title: '[합성] 삭제 뒤 고침' }, study('sy-new', '[합성] 삭제 뒤 새 노트')]);
    await openSettings(desk);
    // 앱의 자동 동기화(주기 · 다시 보일 때)가 먼저 삭제 표시를 보고 멈췄을 수도 있다 (실제 네트워크에서는 흔함) — 그렇지 않으면 직접 동기화
    if (!(await desk.locator('[data-testid="sync-wiped"]').count())) await desk.click('.sync-sec button:has-text("지금 동기화")').catch(() => {});
    await desk.waitForSelector('[data-testid="sync-wiped"]');
    await desk.locator('.sync-sec').screenshot({ path: path.join(OUT, 'desktop-wiped.png') });
    await closeSettings(desk);
    // 태블릿: 앱을 다시 열 때 멈춤
    await tab.reload();
    await tab.waitForSelector('.verse');
    await openSettings(tab);
    await tab.waitForSelector('[data-testid="sync-wiped"]');
    await closeSettings(tab);
    await new Promise((r) => setTimeout(r, 1500));
    assert(!(await dataRows()).length, `re-uploaded ${(await dataRows()).map((r) => r.id)}`);
    for (const [k, p] of Object.entries({ phone, desk, tab })) {
      assert(!(await meta(p, 'sync:session')), `${k} session left`);
      assert((await p.locator('[data-testid="sync-dot"]').count()) === 0, `${k} dot`);
      const now = { s: ids(await all(p, 'studyNotes')), n: ids(await all(p, 'notes')), u: ids(await all(p, 'underlines')), m: ids(await sermons(p)) };
      const want = k === 'desk' ? { ...before[k], s: ids([...before[k].s.split(','), 'sy-new'].map((id) => ({ id }))) } : before[k];
      assert(JSON.stringify(now) === JSON.stringify(want), `${k} local changed ${JSON.stringify(now)}`);
    }
    return '서버 자료 줄 0 유지 · 세 기기 자료 그대로 · 세 기기 모두 로그아웃 상태';
  });

  await check('삭제 뒤 다시 로그인하면 그때만 새로 올림 · 이 기기 동기화 해제 · 전체 자료 내보내기(JSON)', async () => {
    await login(desk, 'user-a');
    await settled(desk);
    const rows = (await ctl('/__test/dump')).rows.filter((r) => r.user_id === 'user-a' && r.kind !== 'meta');
    const local = (await all(desk, 'studyNotes')).length + (await all(desk, 'notes')).length + (await all(desk, 'underlines')).length + (await sermons(desk)).length;
    assert(rows.length === local, `uploaded ${rows.length} / local ${local}`);
    assert(!(await desk.locator('[data-testid="sync-wiped"]').count()), 'wiped notice left');
    const before = ids(await all(desk, 'studyNotes'));
    await openSettings(desk);
    const [dl] = await Promise.all([desk.waitForEvent('download'), desk.click('button:has-text("JSON 백업 내려받기")')]);
    const bk = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    await desk.click('.sync-more summary');
    await desk.click('.sync-more button:has-text("이 기기 동기화 해제")');
    await desk.click('.sync-warn button:has-text("해제")');
    await desk.waitForSelector('.sync-sec button:has-text("Google 로 로그인")');
    await closeSettings(desk);
    assert(ids(await all(desk, 'studyNotes')) === before && !(await meta(desk, 'sync:session')), 'disconnect changed local');
    assert(ids(bk.data.studyNotes) === before && bk.data.sermons.length === (await sermons(desk)).length && !JSON.stringify(bk).includes('refresh_token'), 'export');
    return `다시 올림 ${rows.length}건 = 기기 자료 · 해제 뒤 자료 그대로 · 내보내기 연구 노트 ${bk.data.studyNotes.length}`;
  });

  await check('휴대폰 설정 화면 — 가로 넘침 없음 (스크린샷)', async () => {
    await openSettings(desk);
    await desk.locator('.sync-sec').screenshot({ path: path.join(OUT, 'desktop-settings.png') });
    await closeSettings(desk);
    await openSettings(phone);
    const w = await phone.evaluate(() => { const s = document.querySelector('.sheet'); return [s.scrollWidth, s.clientWidth]; });
    await phone.locator('.sync-sec').screenshot({ path: path.join(OUT, 'phone-settings-loggedout.png') });
    await closeSettings(phone);
    assert(w[0] <= w[1] + 1, JSON.stringify(w));
    return '시각 품질은 스크린샷으로 사람이 확인';
  });

  await check(REAL ? '외부 요청은 이 Supabase 프로젝트뿐 · 페이지 오류 0' : '외부 요청 0 (이 기기의 가짜 서버만) · 페이지 오류 0', async () => {
    assert(!external.length, external.slice(0, 3).join(' '));
    assert(!errors.length, errors.slice(0, 3).join(' | '));
  });

  await browser.close();
  server?.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} passed`);
  process.exit(ok === results.length ? 0 : 1);
})();
