/* BibleNote Cloud — 이용 권한(플랜) · 만료 · 다시 이용 · 한도 · 관리자 · 위조 방지 · 격리 모의 검증
 *
 * 외부 서비스에 접속하지 않는다: tests/sync-fake-server.cjs 가 0006_bn_cloud_plans.sql 의 판단(플랜 · 기한 · 한도 · 관리자 함수)을 흉내 낸다.
 * 서버 쪽 실제 정책은 tests/sql/cloud-plans-check.sql (실제 PostgreSQL) 이 따로 검증한다. 시험 자료는 모두 합성이다.
 *
 * 사용 (sync.cjs 와 같은 빌드):
 *   VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=test-anon BASE_PATH=/biblenote/ npx vite build --outDir dist-sync
 *   npx vite preview --outDir dist-sync --port 4180 --strictPort   (다른 창)
 *   APP_URL=http://localhost:4180/biblenote/ node tests/cloud-plans.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const fake = require('./sync-fake-server.cjs');

const URL = process.env.APP_URL || 'http://localhost:4180/biblenote/';
const FAKE = 'http://localhost:54321';
const TMP = path.join(__dirname, '../.test-output/cloud-plans');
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
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('cloud-plans.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (cloud-plans.cjs:${at})` : ''}`);
    for (const [n, p] of Object.entries(global.pages ?? {})) await p.screenshot({ path: path.join(TMP, `fail-${results.length}-${n}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const ctl = (q) => fetch(FAKE + q).then((r) => r.json());
const dump = () => ctl('/__test/dump');
const rowsOf = async (u) => (await dump()).rows.filter((r) => r.user_id === u && r.kind !== 'meta');
const NOW = '2026-12-01T00:00:00.000Z';
const study = (id, title) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: `${title} 본문`, rich: `<p dir="auto">${title} 본문 [합성 비밀 내용]</p>`, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['합성'], color: '#8DB0DC' });
const DAY = 864e5;
const iso = (ms) => new Date(Date.now() + ms).toISOString();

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

async function openSettings(p) {
  if (!(await p.locator('.sheet[aria-label="설정"]').count())) await p.click('button[aria-label="설정"]');
  await p.waitForSelector('.sync-sec');
  await p.waitForTimeout(350);
}
async function closeSettings(p) {
  if (await p.locator('.sheet[aria-label="설정"]').count()) await p.click('.sheet[aria-label="설정"] .sheet-head button[aria-label="닫기"]');
}
const dot = (p) => p.locator('[data-testid="sync-dot"]').getAttribute('data-status').catch(() => null);
const settled = (p, ok) => p.waitForFunction((ok) => ok.includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), ok, { timeout: 20000 }).catch(async () => { throw new Error(`상태 ${await dot(p)} (기다린 것 ${ok}) ${(await meta(p, 'sync:state'))?.lastError ?? ''}`); });
/** ‘지금 동기화’ — 동기화가 한 번 끝날 때까지 (받기 전용이면 lastSync 가 바뀌므로 그것으로) */
async function syncNow(p, ok = ['synced', 'pending', 'conflict', 'readonly', 'error']) {
  const before = (await meta(p, 'sync:state'))?.lastSync ?? null;
  const err0 = (await meta(p, 'sync:state'))?.lastError ?? null;
  await openSettings(p);
  await p.click('.sync-sec button:has-text("지금 동기화")');
  await p.waitForFunction(
    ([before, err0]) =>
      new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => {
          const q = r.result.transaction('meta').objectStore('meta').get('sync:state');
          q.onsuccess = () => (r.result.close(), res((q.result?.value?.lastSync ?? null) !== before || (q.result?.value?.lastError ?? null) !== err0));
        };
      }),
    [before, err0],
    { timeout: 20000, polling: 200 },
  );
  await settled(p, ok);
}
async function login(p, user) {
  await ctl(`/__test/user?u=${user}`);
  await openSettings(p);
  await p.click('.sync-sec button:has-text("Google 로 로그인")');
  await p.waitForSelector('.verse');
  await p.waitForFunction(() => !location.search.includes('code='));
  await p.waitForFunction(() => ['consent', 'synced', 'pending', 'readonly', 'error'].includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), null, { timeout: 20000 });
  if ((await dot(p)) === 'consent') {
    await openSettings(p);
    await p.click('[data-testid="sync-start"]');
  }
  await closeSettings(p);
}
const token = async (p) => (await meta(p, 'sync:session')).access_token;
const call = (tok, fn, body = {}) => fetch(`${FAKE}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: 'test-anon', Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

(async () => {
  const server = await fake.start(54321);
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const mk = async (name, opts) => {
    const ctx = await browser.newContext({ ...opts, acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem('biblenote:sync-preview', 'on'); } catch {} });
    ctx.setDefaultTimeout(20000);
    ctx.on('request', (r) => {
      const u = new globalThis.URL(r.url());
      if (!['localhost', '127.0.0.1'].includes(u.hostname) && !/^(data|blob):/.test(r.url())) external.push(r.url());
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|40[0-4]|503/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    p.ctx = ctx;
    await p.goto(URL);
    await p.waitForSelector('.verse');
    return p;
  };

  // ── 1) 예전 서버 (플랜 기능 적용 전 — 지금 운영과 같음): 동기화 그대로 · 플랜 표시 없음 ──
  await check('플랜 기능이 없는 서버(지금 운영) — bn_me 없음(404)이어도 동기화 그대로 · 이용 권한 표시 없음 · 오류 없음', async () => {
    await ctl('/__test/reset');
    const p = await mk('legacy', { viewport: { width: 1280, height: 800 } });
    await put(p, 'studyNotes', [study('legacy-1', '[합성] 예전 서버')]);
    await login(p, 'legacy');
    await syncNow(p, ['synced']);
    const n = (await rowsOf('legacy')).length;
    await openSettings(p);
    const panel = await p.locator('[data-testid="sync-plan"]').count();
    await p.ctx.close();
    assert(n === 1 && panel === 0, `rows ${n} panel ${panel}`);
    return '보냄 1 · 패널 0';
  });

  await ctl('/__test/reset');
  await ctl('/__test/plans?on=1');
  await ctl('/__test/plan?u=captain&plan=ADMIN');
  await ctl(`/__test/plan?u=bora&plan=PREMIUM&until=${iso(30 * DAY)}`);
  const admin = await mk('admin-desktop', { viewport: { width: 1440, height: 900 } });
  const bora = await mk('bora-phone', { ...devices['iPhone 13'] });
  global.pages = { admin, bora };

  await check('PREMIUM 사용자 — 이용 권한 · 기한 · 사용량 표시 · 동기화로 보냄 · 관리자 메뉴 없음', async () => {
    await put(bora, 'studyNotes', [study('b-1', '[합성] 보라 노트 1'), study('b-2', '[합성] 보라 노트 2')]);
    await login(bora, 'bora');
    await syncNow(bora, ['synced']);
    await openSettings(bora);
    const plan = bora.locator('[data-testid="sync-plan"]');
    await plan.waitFor();
    const t = await plan.innerText();
    assert((await plan.getAttribute('data-plan')) === 'PREMIUM' && /프리미엄/.test(t) && /까지/.test(t) && /기록 2건/.test(t), t);
    assert((await bora.locator('[data-testid="sync-admin"]').count()) === 0, '관리자 메뉴 보임');
    await plan.screenshot({ path: path.join(OUT, 'cloud-plan-phone.png') });
    await closeSettings(bora);
    return `서버 ${(await rowsOf('bora')).length}건`;
  });

  await check('격리 — 다른 사용자(관리자 포함)의 기록은 받지 않음', async () => {
    await put(admin, 'studyNotes', [study('c-1', '[합성] 관리자 노트')]);
    await login(admin, 'captain');
    await syncNow(admin, ['synced']);
    const notes = await all(admin, 'studyNotes');
    assert(!notes.some((n) => n.id.startsWith('b-')), '관리자 기기에 보라 노트');
    assert(!(await all(bora, 'studyNotes')).some((n) => n.id === 'c-1'), '보라 기기에 관리자 노트');
    return '서로 0건';
  });

  await check('위조 방지 — 일반 사용자 토큰으로 관리자 함수 호출 거절 (목록 · 설정 · 초대) · 자기 플랜 올리기 거절', async () => {
    const tok = await token(bora);
    const a = await call(tok, 'bn_admin_users');
    const b = await call(tok, 'bn_admin_set', { p_user: 'bora', p_plan: 'PREMIUM', p_until: null });
    const c = await call(tok, 'bn_admin_invite', { p_email: 'x@example.test', p_plan: 'PREMIUM' });
    assert(a.status === 403 && b.status === 403 && c.status === 403, `${a.status} ${b.status} ${c.status}`);
    const me = await (await call(tok, 'bn_me')).json();
    assert(me.effective === 'PREMIUM' && !me.admin, JSON.stringify(me));
    return '403 ×3 · 여전히 PREMIUM';
  });

  await check('관리자 화면 — 사용자 목록(건수 · 크기만, 노트 내용 없음) · 자기 줄은 바꿀 수 없음 · 승인 대기 사용자 체험 승인', async () => {
    // 아직 승인되지 않은 사용자(dana)가 로그인만 해 둔 상태
    const dana = await mk('dana-tablet', { ...devices['iPad (gen 7)'] });
    global.pages.dana = dana;
    await put(dana, 'studyNotes', [study('d-1', '[합성] 다나 노트')]);
    await ctl('/__test/user?u=dana');
    await openSettings(dana);
    await dana.click('.sync-sec button:has-text("Google 로 로그인")');
    await dana.waitForSelector('.verse');
    const resp = admin.waitForResponse((r) => r.url().includes('bn_admin_users'));
    await openSettings(admin);
    await admin.click('[data-testid="sync-admin"] summary');
    const body = await (await resp).text();
    assert(!/비밀 내용|보라 노트|rich/.test(body), '관리자 응답에 노트 내용');
    await admin.waitForSelector('[data-testid="cloud-admin"] .ca-user[data-email="bora@example.test"]');
    const row = admin.locator('.ca-user[data-email="bora@example.test"]');
    assert(/기록 2건/.test(await row.innerText()), await row.innerText());
    const self = admin.locator('.ca-user[data-email="captain@example.test"]');
    assert((await self.locator('button').count()) === 0, '관리자 자기 줄에 바꾸기 단추');
    await admin.locator('[data-testid="cloud-admin"]').screenshot({ path: path.join(OUT, 'cloud-admin-desktop.png') });
    return '내용 없음 · 자기 줄 잠김';
  });

  await check('만료 — 기한이 지나면 받기 전용: 이 기기 자료 그대로 · 새 변경은 보내지 않음 · 안내와 내보내기 · 자동 재시도 폭주 없음', async () => {
    await ctl(`/__test/plan?u=bora&plan=PREMIUM&until=${iso(-DAY)}`);
    await put(bora, 'studyNotes', [study('b-3', '[합성] 만료 뒤 노트')]);
    const pushes0 = (await dump()).calls.push;
    await syncNow(bora, ['readonly']);
    await openSettings(bora);
    const ro = bora.locator('[data-testid="sync-readonly"]');
    await ro.waitFor();
    assert((await bora.locator('[data-testid="sync-plan"]').getAttribute('data-plan')) === 'EXPIRED', 'plan');
    const server = (await rowsOf('bora')).map((r) => r.id).sort().join(',');
    const local = (await all(bora, 'studyNotes')).map((n) => n.id).sort().join(',');
    assert(server === 'b-1,b-2' && local === 'b-1,b-2,b-3', `server ${server} local ${local}`);
    assert((await dump()).calls.push === pushes0, '만료 상태에서 보내기 요청');
    const [dl] = await Promise.all([bora.waitForEvent('download'), ro.locator('button:has-text("백업 파일로 내보내기")').click()]);
    const file = path.join(TMP, 'expired-backup.json');
    await dl.saveAs(file);
    const backup = fs.readFileSync(file, 'utf8');
    assert(/b-1/.test(backup) && /b-3/.test(backup), '백업에 노트 없음');
    await ro.screenshot({ path: path.join(OUT, 'cloud-expired-phone.png') });
    await closeSettings(bora);
    const pulls = (await dump()).calls.pull;
    await bora.waitForTimeout(16500); // 15초 주기 점검 한 번
    assert((await dump()).calls.pull - pulls <= 1 && (await dump()).calls.push === pushes0, '받기 전용에서 자동 반복');
    return `서버 그대로 ${server} · 이 기기 ${local} · 백업 내려받음`;
  });

  await check('만료 — 새 기기에서 로그인해도 클라우드 자료를 받아 옴 (내보내기 가능) · 아무것도 지워지지 않음', async () => {
    const lap = await mk('bora-laptop', { viewport: { width: 1280, height: 800 } });
    await login(lap, 'bora');
    await settled(lap, ['readonly']);
    const ids = (await all(lap, 'studyNotes')).map((n) => n.id).sort().join(',');
    await lap.ctx.close();
    assert(ids === 'b-1,b-2' && (await rowsOf('bora')).length === 2, ids);
    return `받음 ${ids}`;
  });

  await check('다시 이용 — 관리자가 화면에서 기한 연장 → 만료 동안 쌓인 변경을 이어서 보냄 (손실 없음)', async () => {
    const row = admin.locator('.ca-user[data-email="bora@example.test"]');
    await admin.click('[data-testid="sync-admin"] summary'); // 닫기
    await admin.click('[data-testid="sync-admin"] summary'); // 다시 열어 새로 읽음
    await row.waitFor();
    await row.locator('button:has-text("권한 · 한도 바꾸기")').click();
    await row.locator('select[aria-label="플랜"]').selectOption('PREMIUM');
    await row.locator('input[aria-label="끝나는 날"]').fill(new Date(Date.now() + 60 * DAY).toLocaleDateString('sv-SE'));
    await row.locator('button:has-text("저장")').click();
    await admin.waitForFunction(() => document.querySelector('.ca-user[data-email="bora@example.test"]')?.dataset.plan === 'PREMIUM');
    await syncNow(bora, ['synced']);
    const server = (await rowsOf('bora')).map((r) => r.id).sort().join(',');
    assert(server === 'b-1,b-2,b-3', server);
    return `서버 ${server}`;
  });

  await check('관리자 승인 — 승인 전 사용자 체험(14일) 승인 → 그 사용자 동기화 시작', async () => {
    const dana = global.pages.dana;
    await admin.click('[data-testid="sync-admin"] summary');
    await admin.click('[data-testid="sync-admin"] summary');
    const row = admin.locator('.ca-user[data-email="dana@example.test"]');
    await row.waitFor();
    assert((await row.getAttribute('data-plan')) === 'NONE', 'dana not pending');
    await row.locator('button:has-text("승인하기")').click();
    await row.locator('button:has-text("저장")').click();
    await admin.waitForFunction(() => document.querySelector('.ca-user[data-email="dana@example.test"]')?.dataset.plan === 'TRIAL');
    const plan = await ctl('/__test/plan-of?u=dana');
    assert(plan.plan === 'TRIAL' && new Date(plan.until) > new Date(Date.now() + 13 * DAY), JSON.stringify(plan));
    await dana.reload();
    await dana.waitForSelector('.verse');
    await dana.waitForFunction(() => ['consent', 'synced'].includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status));
    if ((await dot(dana)) === 'consent') {
      await openSettings(dana);
      await dana.click('[data-testid="sync-start"]');
    }
    await settled(dana, ['synced']);
    assert((await rowsOf('dana')).length === 1, 'dana rows');
    return `TRIAL ${plan.until.slice(0, 10)}까지 · 보냄 1`;
  });

  await check('관리자 보호 — 관리자 계정은 화면 · 함수 모두로 바꿀 수 없음 · 체험은 끝 날짜 필수', async () => {
    const tok = await token(admin);
    const self = await call(tok, 'bn_admin_set', { p_user: 'captain', p_plan: 'FREE' });
    const noEnd = await call(tok, 'bn_admin_set', { p_user: 'dana', p_plan: 'TRIAL', p_until: null });
    const bad = await call(tok, 'bn_admin_set', { p_user: 'dana', p_plan: 'ADMIN' });
    assert(self.status === 403 && noEnd.status === 400 && bad.status === 400, `${self.status} ${noEnd.status} ${bad.status}`);
    assert((await ctl('/__test/plan-of?u=captain')).plan === 'ADMIN', 'admin changed');
    return '403 · 400 · 400';
  });

  await check('한도 — 사용자별 기록 한도를 넘으면 새 자료는 보내지 않고 이유 표시 · 이 기기 자료 그대로 · 한도를 늘리면 이어서 보냄', async () => {
    await ctl(`/__test/plan?u=bora&plan=PREMIUM&until=${iso(60 * DAY)}&rq=100`);
    await put(bora, 'studyNotes', [study('b-4', '[합성] 한도 넘는 노트')]);
    await syncNow(bora, ['error']);
    const st = await meta(bora, 'sync:state');
    assert(/한도/.test(st.lastError ?? ''), st.lastError);
    assert((await all(bora, 'studyNotes')).some((n) => n.id === 'b-4') && !(await rowsOf('bora')).some((r) => r.id === 'b-4'), 'b-4');
    await ctl(`/__test/plan?u=bora&plan=PREMIUM&until=${iso(60 * DAY)}`);
    await syncNow(bora, ['synced']);
    assert((await rowsOf('bora')).some((r) => r.id === 'b-4'), 'b-4 not sent after raise');
    return st.lastError;
  });

  await check('초대 — 관리자 화면에서 초대 저장 · 목록 · 취소 (가입 정책이 닫혀 있음을 안내)', async () => {
    await admin.click('[data-testid="sync-admin"] summary');
    await admin.click('[data-testid="sync-admin"] summary');
    const inv = admin.locator('.ca-invite');
    await inv.waitFor();
    assert(/새 가입이 닫혀/.test(await inv.innerText()), '닫힘 안내 없음');
    await inv.locator('input[aria-label="초대할 이메일"]').fill('New.Member@Example.test');
    await inv.locator('button:has-text("초대 저장")').click();
    await admin.waitForSelector('.ca-invites li:has-text("new.member@example.test")');
    await admin.locator('.ca-invites li:has-text("new.member@example.test") button:has-text("취소")').click();
    await admin.waitForFunction(() => !document.querySelector('.ca-invites li'));
    return '저장 → 취소';
  });

  await check('휴대폰 폭 — 관리자 화면 가로 넘침 없음', async () => {
    await admin.setViewportSize({ width: 390, height: 844 });
    await admin.waitForTimeout(300);
    const over = await admin.evaluate(() => [...document.querySelectorAll('.cloud-admin *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length);
    await admin.locator('[data-testid="cloud-admin"]').screenshot({ path: path.join(OUT, 'cloud-admin-phone.png') });
    await admin.setViewportSize({ width: 1440, height: 900 });
    assert(over === 0, `넘침 ${over}`);
    return '0';
  });

  await check('페이지 오류 없음 · 외부 요청 없음', async () => {
    assert(!errors.length, errors.slice(0, 3).join(' | '));
    assert(!external.length, external.slice(0, 3).join(' '));
  });

  await browser.close();
  server.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`cloud-plans ${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
