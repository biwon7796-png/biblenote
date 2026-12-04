/**
 * 사용자 연구 자산 보호 정책 E2E — "구독은 끝나도, 당신의 말씀 연구는 남습니다." (docs/COMMERCE.md §0)
 *
 * PREMIUM 에서 연구 축적 → 만료(EXPIRED) → 무손실 · 로컬 열람/작성/수정 · 클라우드 내려받기 · 새 업로드 차단 ·
 * 백업/복원 · 새 기기 이전 → 구독 재개 → 동기화 복구 (중복 · 누락 · 손상 0) · 만료 안내 문구.
 *
 * 외부 서비스에 접속하지 않는다: tests/sync-fake-server.cjs (Supabase 흉내, 만료 판정은 실제 마이그레이션과 같은 규칙).
 * 서버 쪽 실제 규칙(실제 마이그레이션 · 로컬 PostgreSQL)은 tests/cloud-plans-db.cjs · tests/commerce-db.cjs 가 검증한다.
 * 합성 자료만 쓴다 (실제 개인 연구 자료 아님).
 *
 *   VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=test-anon BASE_PATH=/biblenote/ npx vite build --outDir dist-sync
 *   BASE_PATH=/biblenote/ npx vite preview --outDir dist-sync --port 4180 &
 *   APP_URL=http://localhost:4180/biblenote/ node tests/asset-protection.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium, devices } = require('playwright');
const fake = require('./sync-fake-server.cjs');
require('./_noguide.cjs');

const URL_ = new URL(process.env.APP_URL || 'http://localhost:4180/biblenote/');
if (!['localhost', '127.0.0.1'].includes(URL_.hostname)) throw new Error('로컬 주소에서만 실행합니다');
const API = 'http://localhost:54321';
const OUT = path.join(__dirname, '..', 'docs', 'screenshots', 'asset-protection');
fs.mkdirSync(OUT, { recursive: true });

const NOTICE = [
  '구독이 종료되었습니다.',
  '기존 연구 자료는 안전하게 보존됩니다.',
  '로컬에서 계속 연구하고 자료를 백업할 수 있습니다.',
  '새로운 클라우드 업로드 및 자동 동기화는 중단됩니다.',
];
const hours = (h) => new Date(Date.now() + h * 3600000).toISOString();
const plans = { 'user-a': { plan: 'PREMIUM', ends_at: hours(24 * 30) } };

// ── 합성 연구 자료 ──
const NOW = '2026-12-01T00:00:00.000Z';
const HEB = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const RICH = `<h2 dir="auto">[합성] 원어 연구</h2><p dir="auto"><strong>굵게</strong> <span style="color: #305EA8">파란</span> ${HEB}</p><table><tbody><tr><th><p dir="auto">원어</p></th><th><p dir="auto">뜻</p></th></tr><tr><td><p dir="auto">${GRK}</p></td><td><p dir="auto">말씀</p></td></tr></tbody></table>`;
const base = { translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW };
const study = (id, title, extra = {}) => ({ ...base, id, title, body: `${title} 본문`, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['합성'], color: '#8DB0DC', ...extra });
const SEED = {
  studyNotes: [study('ap-s1', '[합성] 창조 연구', { rich: RICH, body: `[합성] 원어 연구 ${HEB} ${GRK}` }), study('ap-s2', '[합성] 빛 연구')],
  notes: [{ ...base, id: 'ap-n1', verse: 3, underlineId: null, text: '[합성] 만료 전 필기', color: '#305EA8', order: 0 }],
  underlines: [
    { ...base, id: 'ap-u1', verse: 1, start: 0, end: 3, quote: '태초에', color: '#B83232' },
    { ...base, id: 'ap-h1', verse: 2, start: 0, end: 2, quote: '땅이', color: '#FBE7A1', kind: 'highlight' },
  ],
};
const SERMON = { id: 'ap-sm1', translationId: 'krv', title: '[합성] 만료 전 설교', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: ['합성'], message: '[합성] 중심 메시지', materials: [], outline: [{ id: 'o1', label: '서론', title: '[합성] 시작', body: '개요', color: '#8DB0DC', collapsed: false, materialIds: [] }], manuscript: { rich: `<p dir="auto">[합성] 원고 ${GRK}</p>`, body: `[합성] 원고 ${GRK}` }, pace: 280, pulpit: { block: 0, fontSize: 30, lineHeight: 1.8, dark: true }, createdAt: NOW, updatedAt: NOW };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');
const PNG_ID = createHash('sha256').update(PNG).digest('hex').slice(0, 32);

// ── IndexedDB (앱이 쓰는 저장소 그대로) ──
const idb = (p, fn, arg) => p.evaluate(([src, arg]) => new Promise((res, rej) => {
  const r = indexedDB.open('bible-study-notes');
  r.onerror = () => rej(r.error);
  r.onsuccess = () => Promise.resolve(new Function('db', 'arg', `return (${src})(db, arg)`)(r.result, arg)).then((v) => (r.result.close(), res(v)), rej);
}), [fn.toString(), arg]);
const getAll = (p, store) => idb(p, (db, s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); }), store);
const put = (p, store, recs) => idb(p, (db, [s, recs]) => new Promise((res) => { const tx = db.transaction(s, 'readwrite'); for (const x of recs) tx.objectStore(s).put(x); tx.oncomplete = () => res(); }), [store, recs]);
const metaGet = (p, key) => idb(p, (db, k) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').get(k); q.onsuccess = () => res(q.result?.value ?? null); }), key);
const sermons = async (p) => (await idb(p, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('sermon:', 'sermon:￿')); q.onsuccess = () => res(q.result.map((r) => r.value)); }))) ?? [];
/** 연구 자산 전체 (밑줄 · 형광펜 · 필기 · 연구 노트 · 설교) — 정렬된 비교용 */
async function assets(p) {
  const sort = (xs) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
  return { underlines: sort(await getAll(p, 'underlines')), notes: sort(await getAll(p, 'notes')), studyNotes: sort(await getAll(p, 'studyNotes')), sermons: sort(await sermons(p)) };
}
/** 강단 보기 설정(pulpit)은 기기별 화면 설정 — 동기화 · 클라우드에 올리지 않으므로 기기 사이 비교에서만 뺀다 (같은 기기 비교는 그대로 포함) */
const noPulpit = (a) => ({ ...a, sermons: a.sermons.map(({ pulpit, ...x }) => x) });
const ids = (a) => Object.entries(a).map(([k, xs]) => `${k}:${xs.map((x) => x.id).join('+')}`).join(' ');
const ctl = (q) => fetch(API + q).then((r) => r.json());

// ── 화면 ──
const sheet = (p) => p.locator('.sheet[aria-label="설정"]');
async function openSettings(p) {
  if (!(await sheet(p).count())) await p.click('button[aria-label="설정"]');
  await p.waitForSelector('.sync-sec');
  await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
}
async function closeSettings(p) {
  if (await sheet(p).count()) await p.click('.sheet[aria-label="설정"] .sheet-head button[aria-label="닫기"]');
  await p.waitForSelector('.sheet[aria-label="설정"]', { state: 'detached' });
}
const status = (p, s) => p.waitForSelector(`.sync-sec[data-sync-status="${s}"]`, { timeout: 20000 }).catch(async () => { const st = await metaGet(p, 'sync:state'); throw new Error(`상태 ${await p.locator('.sync-sec').getAttribute('data-sync-status')} (기다린 것 ${s}) ${st?.lastError ?? ''} 충돌 ${JSON.stringify(st?.conflicts ?? [])}`); });
async function login(p, user) {
  await ctl('/__test/user?u=' + user);
  await openSettings(p);
  await p.click('.sync-sec button:has-text("Google 로 로그인")');
  await p.waitForFunction(() => !location.search.includes('code=') && !!document.querySelector('[data-testid="sync-dot"]'));
  await openSettings(p);
  await p.waitForSelector('[data-testid="cloud-access"]');
}
async function download(p, click) {
  const [d] = await Promise.all([p.waitForEvent('download'), click()]);
  return fs.readFileSync(await d.path());
}
async function restore(p, buf, name) {
  const tmp = path.join(require('node:os').tmpdir(), `ap-${Date.now()}-${name}`);
  fs.writeFileSync(tmp, buf);
  await openSettings(p);
  await p.setInputFiles('[data-testid="restore-input"]', tmp);
  const msg = await p.waitForSelector('.toast:has-text("복원했습니다")').then((t) => t.innerText());
  fs.rmSync(tmp);
  return msg;
}
const token = (p) => metaGet(p, 'sync:session').then((s) => s.access_token);

const results = [];
async function check(name, fn) {
  try {
    const info = await fn();
    results.push(true);
    console.log(`  ✓ ${name}${info ? ` — ${info}` : ''}`);
  } catch (e) {
    results.push(false);
    console.log(`  ✗ ${name}\n      ${String(e.stack || e).split('\n').slice(0, 4).join('\n      ')}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
/** 키 순서와 무관한 비교 (engine.ts 의 stable 과 같은 규칙: undefined 칸은 없는 것) */
const stable = (v) => Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v ?? null);
function diff(a, b, at = '') {
  if (stable(a) === stable(b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = diff(a[k], b[k], `${at}.${k}`); if (d) return d; }
  }
  return `${at}: 기대 ${JSON.stringify(b)?.slice(0, 160)} · 실제 ${JSON.stringify(a)?.slice(0, 160)}`;
}
const same = (a, b, m) => { const d = diff(a, b); assert(!d, `${m} — ${d}`); };

(async () => {
  const server = await fake.start(54321, plans);
  const browser = await chromium.launch();
  const errors = [];
  const pc = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })).newPage();
  const phoneCtx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const phone = await phoneCtx.newPage();
  for (const p of [pc, phone]) p.on('pageerror', (e) => errors.push(e.message));
  let snapshot; // 만료 직전 PC 의 연구 자산
  let localBackup; // 만료 뒤 PC 에서 내려받은 이 기기 백업
  let cloudBackup; // 만료 뒤 새 기기에서 내려받은 클라우드 백업
  const NEW_TITLE = '[합성] 만료 뒤 새 연구';
  const EDITED = '[합성] 빛 연구 — 만료 뒤 고침';
  try {
    await pc.goto(new URL('?sync=preview', URL_).href);
    await pc.waitForSelector('.verse');
    for (const [store, recs] of Object.entries(SEED)) await put(pc, store, recs);
    await idb(pc, (db, s) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: `sermon:${s.id}`, value: s }); tx.oncomplete = () => res(); }), SERMON);
    await pc.reload();
    await pc.waitForSelector('.verse');

    await check('PREMIUM 에서 연구 축적 — 연구 노트(원어 · 표 서식) · 필기 · 밑줄 · 형광펜 · 설교 · 그림이 클라우드에 동기화', async () => {
      await login(pc, 'user-a');
      await pc.click('[data-testid="sync-start"]');
      await status(pc, 'synced');
      const r = await fetch(`${API}/storage/v1/object/bn-images/user-a/${PNG_ID}`, { method: 'POST', headers: { Authorization: `Bearer ${await token(pc)}`, 'Content-Type': 'image/png' }, body: PNG });
      assert(r.ok, 'image upload while PREMIUM');
      const { rows, objects } = await ctl('/__test/dump');
      const kinds = rows.map((x) => x.kind).sort().join(',');
      assert(kinds === 'note,sermon,study,study,underline,underline', kinds);
      assert(rows.find((x) => x.id === 'ap-s1').data.rich === RICH, 'rich on server');
      assert(objects.length === 1, 'image on server');
      snapshot = await assets(pc);
      return `서버 기록 ${rows.length} · 그림 ${objects.length}`;
    });

    const before = await ctl('/__test/dump');
    plans['user-a'].ends_at = hours(-1); // 구독 기간 만료 (서버 시각 기준 EXPIRED)

    await check('구독 만료 → 앱을 다시 열면 EXPIRED · 쓰기 중지 상태로 전환, 승인된 안내 문구 4문장 표시', async () => {
      await pc.reload();
      await pc.waitForSelector('.verse');
      await openSettings(pc);
      await status(pc, 'read-only');
      const box = pc.locator('[data-testid="plan-ended"]');
      const txt = (await box.innerText()).replace(/\s+/g, ' ');
      for (const s of NOTICE) assert(txt.includes(s), `안내 문구 빠짐: ${s}\n${txt}`);
      assert((await box.getAttribute('role')) === 'status', 'role=status');
      const syncBtn = pc.locator('.sync-sec button:has-text("지금 동기화")');
      assert(await syncBtn.isDisabled(), '지금 동기화 열림');
      assert(Number(await syncBtn.evaluate((b) => getComputedStyle(b).opacity)) < 0.6, '막힌 단추가 눌리는 것처럼 보임');
      assert(await pc.locator('.sync-sec label:has-text("자동 동기화") input').isDisabled(), '자동 동기화 열림');
      await box.screenshot({ path: path.join(OUT, 'desktop-expired-notice.png') });
      return txt.slice(0, 80) + '…';
    });

    await check('기존 연구 자료 무손실 — 만료 전후 이 기기 자료 · 클라우드 기록 · 그림이 한 글자도 같음 (삭제 · 잠금 0)', async () => {
      same(await assets(pc), snapshot, '이 기기 자료가 바뀜');
      const now = await ctl('/__test/dump');
      same(now.rows, before.rows, '클라우드 기록이 바뀜');
      same(now.objects, before.objects, '클라우드 그림이 바뀜');
      assert(now.calls.removes === 0, '삭제 요청');
      return ids(snapshot);
    });

    await check('로컬 열람 · 작성 · 수정 — 만료 상태에서 화면으로 새 연구 노트를 쓰고 기존 노트를 고침', async () => {
      await closeSettings(pc);
      assert(await pc.locator('.note:has-text("[합성] 만료 전 필기")').count(), '필기 안 보임');
      await pc.click('.mode-btn[data-mode="study"]');
      await pc.waitForSelector('.rx-item');
      assert((await pc.locator('.rx-item').count()) === 2, '연구 노트 목록');
      await pc.locator('#v4').scrollIntoViewIfNeeded();
      await pc.click('#v4 .vplus');
      await pc.waitForSelector('.rx-title:focus');
      await pc.keyboard.insertText(NEW_TITLE);
      await pc.waitForTimeout(500);
      await pc.click('.rx-item[data-rx="ap-s2"] .rx-item-main');
      await pc.waitForFunction(() => document.querySelector('.rx-title')?.value === '[합성] 빛 연구');
      await pc.click('.rx-title');
      await pc.keyboard.press('Control+A');
      await pc.keyboard.insertText(EDITED);
      await pc.waitForTimeout(500);
      await pc.click('.mode-btn[data-mode="read"]');
      await pc.waitForFunction(([a, b]) => new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { r.result.close(); const t = q.result.map((x) => x.title); res(t.includes(a) && t.includes(b)); }; };
      }), [NEW_TITLE, EDITED]);
      const local = await getAll(pc, 'studyNotes');
      assert(local.length === 3 && local.find((x) => x.id === 'ap-s1').rich === RICH, '기존 노트 손상');
      return `연구 노트 ${local.length} (새 1 · 고침 1)`;
    });

    await check('신규 클라우드 업로드 차단 — 앱은 보내지 않고 대기열에 보관, 서버도 직접 쓰기 · 그림 · 삭제를 거절', async () => {
      await openSettings(pc);
      await pc.waitForFunction(() => Number(document.querySelector('[data-testid="sync-pending"]')?.textContent) >= 2);
      const pending = await pc.locator('[data-testid="sync-pending"]').innerText();
      const t = await token(pc);
      const push = await fetch(`${API}/rest/v1/rpc/bn_push`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ kind: 'study', id: 'ap-x', base_rev: 0, data: { title: 'x' } }] }) });
      const img = await fetch(`${API}/storage/v1/object/bn-images/user-a/${'f'.repeat(32)}`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'image/png' }, body: PNG });
      const wipe = await fetch(`${API}/rest/v1/rpc/bn_wipe`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: '{}' });
      for (const [n, r] of [['push', push], ['image', img], ['wipe', wipe]]) assert(r.status === 403 && (await r.json()).message === 'bn_plan_read_only', `${n} ${r.status}`);
      const now = await ctl('/__test/dump');
      same(now.rows, before.rows, '클라우드 기록이 바뀜');
      assert(now.calls.push === before.calls.push, `앱이 보낸 push ${now.calls.push - before.calls.push}`); // 서버가 거절한 요청은 세지 않는다
      assert(!(await pc.locator('.sync-sec .image-sync, .sync-sec button:has-text("그림 동기화")').count()), '그림 동기화 노출');
      return `보낼 변경 ${pending}건 보관 · 서버 거절 3/3 · 앱 전송 0`;
    });

    await check('기존 클라우드 자료 내려받기 — 연구 백업(JSON) · 그림 파일이 만료 뒤에도 원본 그대로', async () => {
      const json = JSON.parse(await download(pc, () => pc.click('button:has-text("클라우드 연구 백업 내려받기")')));
      same(json.data.studyNotes.map((x) => x.title).sort(), ['[합성] 빛 연구', '[합성] 창조 연구'], '클라우드 연구 노트');
      assert(json.data.studyNotes.find((x) => x.id === 'ap-s1').rich === RICH && json.data.sermons[0].manuscript.rich === SERMON.manuscript.rich, '서식 손상');
      await pc.click('button:has-text("클라우드 그림 목록")');
      const png = await download(pc, () => pc.click(`button:has-text("${PNG_ID.slice(0, 12)}")`));
      assert(png.equals(PNG), '그림 손상');
      return `연구 노트 ${json.counts.studyNotes} · 필기 ${json.counts.notes} · 밑줄 ${json.counts.underlines} · 설교 ${json.counts.sermons} · 그림 1 (바이트 동일)`;
    });

    await check('연구 자료 백업 — 만료 안내의 ‘이 기기 자료 백업’ 과 기존 JSON 백업이 만료 뒤 고친 내용까지 포함', async () => {
      localBackup = await download(pc, () => pc.click('[data-testid="plan-ended"] button:has-text("이 기기 자료 백업")'));
      const b = JSON.parse(localBackup);
      const titles = b.data.studyNotes.map((x) => x.title);
      assert(titles.includes(NEW_TITLE) && titles.includes(EDITED) && b.data.sermons.length === 1, titles.join());
      const b2 = JSON.parse(await download(pc, () => pc.click('button:has-text("JSON 백업 내려받기")')));
      same(b2.data.studyNotes.map((x) => x.id).sort(), b.data.studyNotes.map((x) => x.id).sort(), '두 백업 다름');
      return `연구 노트 ${b.counts.studyNotes} · 필기 ${b.counts.notes} · 밑줄 ${b.counts.underlines} · 설교 ${b.counts.sermons}`;
    });

    await check('새 기기로 이전 (휴대폰, 만료 계정) — 로그인 · 만료 안내 · 클라우드 백업 내려받기 → 복원 · 이 기기 백업 복원 → 무손실', async () => {
      await phone.goto(new URL('?sync=preview', URL_).href);
      await phone.waitForSelector('.verse');
      await login(phone, 'user-a');
      await status(phone, 'read-only');
      assert(!(await phone.locator('[data-testid="sync-start"]').count()), '만료 계정에 동기화 시작 노출');
      const txt = (await phone.locator('[data-testid="plan-ended"]').innerText()).replace(/\s+/g, ' ');
      for (const s of NOTICE) assert(txt.includes(s), `휴대폰 안내 문구 빠짐: ${s}`);
      await phone.locator('[data-testid="plan-ended"]').scrollIntoViewIfNeeded();
      await phone.waitForSelector('.toast', { state: 'detached' }).catch(() => {});
      await phone.screenshot({ path: path.join(OUT, 'phone-expired-settings.png') });
      cloudBackup = await download(phone, () => phone.click('button:has-text("클라우드 연구 백업 내려받기")'));
      const m1 = await restore(phone, cloudBackup, 'cloud.json');
      const fromCloud = await assets(phone);
      // 강단 보기 설정(pulpit: 글자 크기 · 줄 간격)은 기기별 화면 설정이라 클라우드에 올리지 않는다 (engine.ts canon) — 연구 내용만 비교
      same(noPulpit(fromCloud), noPulpit(snapshot), '클라우드 백업 복원 결과가 만료 전 자료와 다름');
      const m2 = await restore(phone, localBackup, 'local.json');
      const moved = await assets(phone);
      same(noPulpit(moved), noPulpit(await assets(pc)), '이 기기 백업 복원 결과가 PC 와 다름');
      return `${m1.replace(/\s+/g, ' ')} → ${m2.replace(/\s+/g, ' ')} · ${ids(moved)}`;
    });

    await check('구독 재개 → 동기화 복구 — 보관한 변경을 보내고, 새 기기도 합류 · 중복 · 누락 · 손상 · 충돌 0', async () => {
      plans['user-a'].ends_at = hours(24 * 30);
      await closeSettings(pc).catch(() => {});
      await openSettings(pc);
      await pc.click('button:has-text("이용 상태 새로고침")');
      await pc.waitForSelector('[data-testid="cloud-access"] strong:text-is("PREMIUM")');
      assert(!(await pc.locator('[data-testid="plan-ended"]').count()), '재개 뒤에도 만료 안내');
      await pc.click('.sync-sec button:has-text("지금 동기화")');
      await status(pc, 'synced');
      await closeSettings(phone).catch(() => {});
      await openSettings(phone);
      await phone.click('button:has-text("이용 상태 새로고침")');
      await phone.click('[data-testid="sync-start"]');
      await status(phone, 'synced');
      await pc.click('.sync-sec button:has-text("지금 동기화")');
      await status(pc, 'synced');
      const { rows } = await ctl('/__test/dump');
      const live = rows.filter((x) => !x.deleted && x.kind !== 'meta' && x.kind !== 'position');
      const keys = live.map((x) => `${x.kind}:${x.id}`);
      assert(new Set(keys).size === keys.length, `서버 중복 ${keys}`);
      assert(live.length === 7, `서버 기록 ${live.length} ${keys}`);
      const a = await assets(pc);
      const b = await assets(phone);
      same(noPulpit(b), noPulpit(a), 'PC 와 휴대폰 자료 다름');
      same(a.sermons[0].pulpit, SERMON.pulpit, 'PC 강단 설정 바뀜');
      assert(a.studyNotes.length === 3 && a.studyNotes.some((x) => x.title === NEW_TITLE) && a.studyNotes.some((x) => x.title === EDITED), '만료 중 작업 누락');
      assert(a.studyNotes.find((x) => x.id === 'ap-s1').rich === RICH && stable(a.sermons[0]) === stable(snapshot.sermons[0]), '손상');
      assert(!a.studyNotes.some((x) => /충돌/.test(x.title)), '충돌 사본');
      for (const p of [pc, phone]) assert(!((await metaGet(p, 'sync:state'))?.conflicts ?? []).length, '충돌 기록');
      assert(rows.find((x) => x.id === 'ap-s2').data.title === EDITED, '고친 제목이 서버에 없음');
      return `서버 ${live.length}건 (중복 0) · 두 기기 같음 · ${ids(a)}`;
    });

    await check('페이지 오류 0', async () => assert(!errors.length, errors.join('\n')));
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} passed`);
  process.exitCode = ok === results.length ? 0 : 1;
})();
