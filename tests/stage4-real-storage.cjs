/* Binder Stage 4 — 실제 Supabase 시험 프로젝트에서 아이디어 노트 그림 E2E (가짜 서버 아님)
 * 아이디어 그림 PC → 비공개 Storage → 휴대폰 원본 바이트(SHA-256) 일치 · 계정 격리(B · FREE C) · 참조 중 삭제 거절(트리거 · 제한 정책) ·
 * 충돌 사본 보존 · 참조 해제 뒤 삭제 허용 · 계정 B 독립 사용. 끝에 이 시험이 만든 아이디어 · 그림 기록과 파일을 각 계정 본인 세션으로 지운다.
 * 합성 자료만. 비밀번호 · 토큰은 출력하지 않는다. 운영 프로젝트에서 실행 금지(시험 계정 A · B · C 가 필요 — cloud-test-* SQL 절차).
 * 사용 (tests/sync.cjs 실제 서버 모드와 같은 빌드 · 같은 계정 파일, VITE_SYNC_IDEAS=1):
 *   SYNC_REAL_URL=… SYNC_REAL_KEY=<publishable> SYNC_REAL_CREDS=<저장소 밖 JSON: user-a · user-b · user-c> APP_URL=… node tests/stage4-real-storage.cjs
 *   CLEAN_ONLY=1 … : 시험 없이 남은 시험 아이디어 · 그림만 정리
 * 주의: Storage 파일 삭제 직후 소유자 본인의 받기는 CDN 캐시로 약 30초 원본을 돌려줄 수 있어(다른 계정은 그때도 거절) S5 는 목록 0 + 받기 거절이 될 때까지 최대 90초 기다린다.
 */
const { chromium, devices } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const backend = require('./sync-real-backend.cjs').create();
const B = process.env.SYNC_REAL_URL, K = process.env.SYNC_REAL_KEY, URL = process.env.APP_URL;
const creds = JSON.parse(fs.readFileSync(process.env.SYNC_REAL_CREDS, 'utf8'));
const results = [];
const assert = (c, m) => { if (!c) throw new Error(m); };
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ' — ' + d : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${String(e.message).split('\n')[0].slice(0, 400)}`); }
}
// ── API (각 계정 본인 세션 · RLS 그대로) ──
const tok = {};
async function T(u) {
  if (tok[u] && tok[u].exp > Date.now() + 60e3) return tok[u];
  const r = await fetch(`${B}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: K, 'Content-Type': 'application/json' }, body: JSON.stringify(creds[u]) });
  const j = await r.json(); if (!r.ok) throw new Error('login ' + u + ' ' + r.status);
  return (tok[u] = { t: j.access_token, uid: j.user.id, exp: Date.now() + j.expires_in * 1000 });
}
const H = async (u, extra = {}) => ({ apikey: K, Authorization: 'Bearer ' + (await T(u)).t, ...extra });
const rpc = async (u, fn, body) => { if (fn === 'bn_push') { const s = Math.max(0, ...(await pull(u)).map((x) => x.rev)); body = { items: body.items.map((i) => ({ ...i, seen: s })) }; } const r = await fetch(`${B}/rest/v1/rpc/${fn}`, { method: 'POST', headers: await H(u, { 'Content-Type': 'application/json' }), body: JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
const pull = async (u) => (await rpc(u, 'bn_pull', { since: 0, max_rows: 1000 })).j;
const getObj = async (u, owner, id) => { const r = await fetch(`${B}/storage/v1/object/authenticated/bn-images/${owner}/${id}`, { headers: await H(u) }); return { status: r.status, cf: r.headers.get('cf-cache-status'), buf: r.ok ? Buffer.from(await r.arrayBuffer()) : null }; };
const listObj = async (u, prefix) => { const r = await fetch(`${B}/storage/v1/object/list/bn-images`, { method: 'POST', headers: await H(u, { 'Content-Type': 'application/json' }), body: JSON.stringify({ prefix, limit: 1000, offset: 0 }) }); return { status: r.status, j: r.ok ? await r.json() : await r.text() }; };
const delObj = async (u, paths) => { const r = await fetch(`${B}/storage/v1/object/bn-images`, { method: 'DELETE', headers: await H(u, { 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: paths }) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
const putObj = async (u, pathx, buf, type = 'image/png') => { const r = await fetch(`${B}/storage/v1/object/bn-images/${pathx}`, { method: 'POST', headers: await H(u, { 'Content-Type': type, 'x-upsert': 'false' }), body: buf }); return { status: r.status, t: (await r.text()).slice(0, 160) }; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ── 기기 (앱 그대로) ──
const idb = (p, fn, arg) => p.evaluate(([src, arg]) => new Promise((res, rej) => { const r = indexedDB.open('bible-study-notes'); r.onerror = () => rej(r.error); r.onsuccess = () => { const db = r.result; Promise.resolve(new Function('db', 'arg', `return (${src})(db, arg)`)(db, arg)).then((v) => (db.close(), res(v)), rej); }; }), [fn.toString(), arg]);
const meta = (p, key) => idb(p, (db, key) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').get(key); q.onsuccess = () => res(q.result?.value ?? null); }), key);
const putMeta = (p, rows) => idb(p, (db, rows) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); for (const r of rows) tx.objectStore('meta').put(r); tx.oncomplete = () => res(); }), rows);
const delMeta = (p, keys) => idb(p, (db, keys) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); for (const k of keys) tx.objectStore('meta').delete(k); tx.oncomplete = () => res(); }), keys);
const localSha = (p, id) => idb(p, (db, id) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').get('img:' + id); q.onsuccess = async () => { if (!q.result) return res(null); const d = await crypto.subtle.digest('SHA-256', await q.result.value.blob.arrayBuffer()); res([...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('')); }; }), id);
const mkStored = (p, o) => p.evaluate(async (o) => {
  const c = document.createElement('canvas'); c.width = o.w; c.height = o.h; const g = c.getContext('2d');
  const d = g.createImageData(o.w, o.h); for (let i = 0; i < d.data.length; i += 4) (d.data[i] = (i * o.seed) % 251), (d.data[i + 1] = (i / 4) % 239), (d.data[i + 2] = ((i / 4) * 13) % 233), (d.data[i + 3] = 255); g.putImageData(d, 0, 0);
  g.fillStyle = '#222'; g.font = '28px sans-serif'; g.fillText(o.text, 20, o.h / 2);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const dg = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const full = [...new Uint8Array(dg)].map((x) => x.toString(16).padStart(2, '0')).join(''); const id = full.slice(0, 32);
  await new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: 'img:' + id, value: { blob, type: 'image/png', w: o.w, h: o.h, pw: o.w, ph: o.h, size: blob.size, kind: 'image', createdAt: new Date().toISOString() } }); tx.oncomplete = () => (r.result.close(), res()); }; });
  return { id, full, size: blob.size, w: o.w, h: o.h };
}, o);
const fig = (im) => `<figure data-bn-image="" data-img="${im.id}" data-align="center" data-w="${im.w}" data-h="${im.h}" data-kind="image"><img data-img="${im.id}" alt="" width="${im.w}" height="${im.h}"></figure>`;
const NOW = new Date().toISOString();
const head = (id, extra = {}) => ({ id, title: '[합성] 그림 아이디어', tags: ['합성'], refs: [{ book: 'GEN', chapter: 1, verse: 1 }], links: [], snippet: '[합성]', chars: 4, translationId: 'krv', createdAt: NOW, updatedAt: NOW, ...extra });
const putIdea = (p, id, rich, body = '[합성]', h = {}) => putMeta(p, [{ key: `idea:${id}`, value: head(id, h) }, { key: `ideab:${id}`, value: { id, body, rich } }]);

async function openSettings(p) {
  if (!(await p.locator('.sheet[aria-label="설정"]').count())) {
    if (!(await p.locator('button[aria-label="설정"]').isVisible().catch(() => false)) || ((await p.locator('.study').count()) && p.viewportSize().width < 1100)) await p.click('button[aria-label="연구 노트 닫기"]').catch(() => {});
    await p.click('button[aria-label="설정"]');
  }
  await p.waitForSelector('.sync-sec'); await p.waitForTimeout(300);
}
async function closeSettings(p) { if (await p.locator('.sheet[aria-label="설정"]').count()) await p.click('.sheet[aria-label="설정"] .sheet-head button[aria-label="닫기"]'); }
const dot = (p) => p.locator('[data-testid="sync-dot"]').getAttribute('data-status').catch(() => null);
const pageNow = (p) => p.evaluate(() => new Date().toISOString());
async function waitSync(p, since, img) {
  const t0 = Date.now();
  for (;;) {
    const v = await meta(p, 'sync:state'); const idle = (await dot(p)) !== 'syncing';
    const done = (v?.lastSync ?? '') >= since; const imgDone = (v?.images?.lastSync ?? '') >= since || !!v?.images?.lastError;
    if (idle && (img ? imgDone : done && (!v?.images?.on || imgDone))) return v;
    if (Date.now() - t0 > 45000) throw new Error('sync timeout ' + JSON.stringify({ last: v?.lastSync, err: v?.lastError, images: v?.images, dot: await dot(p) }));
    await new Promise((r) => setTimeout(r, 250));
  }
}
async function syncNow(p) { const since = await pageNow(p); await openSettings(p); await p.click('.sync-sec button:has-text("지금 동기화")'); const v = await waitSync(p, since); await closeSettings(p); return v; }
async function start(p) {
  await p.waitForFunction(() => ['consent', 'synced', 'conflict', 'pending', 'account', 'expired', 'error'].includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), null, { timeout: 30000 });
  if ((await dot(p)) === 'consent') { await openSettings(p); await p.click('[data-testid="sync-start"]'); await closeSettings(p); }
}
async function enable(p) {
  await openSettings(p);
  const ideas = p.locator('[data-testid="sync-ideas"]'); if (!(await ideas.isChecked())) await ideas.click();
  await p.waitForFunction(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('sync:state'); q.onsuccess = () => { r.result.close(); res(!!q.result?.value.scopes?.idea); }; }; }));
  const st = await meta(p, 'sync:state');
  if (!st?.images?.on) {
    const since = await pageNow(p);
    await p.click('[data-testid="sync-images-toggle"]');
    if (await p.locator('[data-testid="sync-images-start"]').waitFor({ timeout: 4000 }).then(() => true, () => false)) await p.click('[data-testid="sync-images-start"]');
    await waitSync(p, since, true);
  }
  await closeSettings(p);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (name, opts) => {
    const ctx = await browser.newContext(opts); await ctx.addInitScript(() => { try { localStorage.setItem('biblenote:sync-preview', 'on'); } catch {} });
    ctx.setDefaultTimeout(30000); const p = await ctx.newPage(); p.ctx = ctx;
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`)); p.on('dialog', (d) => d.dismiss());
    await p.goto(URL); await p.waitForSelector('.verse'); return p;
  };
  const A = await T('user-a'), Bu = await T('user-b');
  // 시작 전 점검: A/B 서버 자료(meta 제외)와 그림 파일 0
  for (const u of ['user-a', 'user-b']) {
    const live = (await pull(u)).filter((r) => r.kind !== 'meta' && !r.deleted);
    const objs = (await listObj(u, (await T(u)).uid + '/')).j;
    console.log(`  · 시작 전 ${u}: 서버 살아 있는 기록 ${live.length} · 그림 파일 ${Array.isArray(objs) ? objs.length : objs}`);
  }
  if (process.env.CLEAN_ONLY !== '1') {
  const desk = await mk('desk', { viewport: { width: 1440, height: 900 } });
  const phone = await mk('phone', { ...devices['iPhone 13'] });
  for (const p of [desk, phone]) { await backend.login(p, 'user-a'); await start(p); await syncNow(p); await enable(p); }
  let im, im2;

  await check('S1 아이디어 그림 PC → 실제 비공개 Storage → 휴대폰 · 원본 바이트 동일(SHA-256 3곳)', async () => {
    im = await mkStored(desk, { w: 420, h: 300, seed: 7, text: '[합성] S4 그림' });
    await putIdea(desk, 's4r-idea', `<p>[합성] 그림 아이디어</p>${fig(im)}`);
    await syncNow(desk); await syncNow(desk);
    const srv = await getObj('user-a', A.uid, im.id);
    assert(srv.status === 200, 'server get ' + srv.status);
    const s0 = await localSha(desk, im.id); const s1 = sha(srv.buf);
    await syncNow(phone); await syncNow(phone);
    const s2 = await localSha(phone, im.id);
    assert(s0 === im.full && s1 === im.full && s2 === im.full, JSON.stringify({ s0, s1, s2 }));
    const rows = await pull('user-a');
    const ir = rows.find((r) => r.kind === 'idea' && r.id === 's4r-idea' && !r.deleted);
    const imr = rows.find((r) => r.kind === 'image' && r.id === im.id && !r.deleted);
    assert(ir && ir.data.rich.includes(`data-img="${im.id}"`) && imr && imr.data.size === im.size, 'server rows');
    assert((await meta(phone, 'ideab:s4r-idea'))?.rich.includes(`data-img="${im.id}"`), 'phone ref');
    return `${im.size} B · sha256 ${im.full.slice(0, 12)}… PC=서버=휴대폰`;
  });

  await check('S2 계정 격리 — 다른 계정(B)은 A 그림 읽기 · 목록 · 지우기 · A 폴더에 쓰기 모두 불가, A 기록도 안 보임', async () => {
    const g = await getObj('user-b', A.uid, im.id);
    const l = await listObj('user-b', A.uid + '/');
    const d = await delObj('user-b', [`${A.uid}/${im.id}`]);
    const w = await putObj('user-b', `${A.uid}/${'0'.repeat(32)}`, Buffer.from('x'));
    const bRows = await pull('user-b');
    const still = await getObj('user-a', A.uid, im.id);
    assert(g.status !== 200 && !g.buf, 'B read ' + g.status);
    assert(Array.isArray(l.j) && l.j.length === 0, 'B list ' + JSON.stringify(l.j).slice(0, 100));
    assert(Array.isArray(d.j) ? d.j.length === 0 : d.status >= 400, 'B delete ' + JSON.stringify(d.j).slice(0, 100));
    assert(w.status >= 400, 'B write into A ' + w.status);
    assert(!bRows.some((r) => r.id === 's4r-idea' || r.id === im.id), 'B sees A rows');
    assert(still.status === 200 && sha(still.buf) === im.full, 'A object changed');
    // C(FREE · 읽기 전용)는 쓰기 불가
    const c = await rpc('user-c', 'bn_push', { items: [{ kind: 'idea', id: 's4r-c', base_rev: 0, deleted: false, data: { title: '[합성]' }, device: 'probe', seen: 0 }] });
    const cw = await putObj('user-c', `${(await T('user-c')).uid}/${'1'.repeat(32)}`, Buffer.from('x'));
    assert(c.status >= 400 || (Array.isArray(c.j) && c.j.every((x) => x.status !== 'ok')), 'C push ' + JSON.stringify(c.j).slice(0, 120));
    assert(cw.status >= 400, 'C upload ' + cw.status);
    return `B 읽기 ${g.status} · 목록 0 · 지우기 0건 · A 폴더 쓰기 ${w.status} · C(FREE) 기록 ${c.status} · 업로드 ${cw.status}`;
  });

  await check('S3 아이디어가 참조 중인 그림은 삭제 표시(트리거)와 파일 삭제(제한 정책) 모두 서버에서 거절', async () => {
    const rows = await pull('user-a'); const imr = rows.find((r) => r.kind === 'image' && r.id === im.id);
    const p1 = await rpc('user-a', 'bn_push', { items: [{ kind: 'image', id: im.id, base_rev: imr.rev, deleted: true, data: null, device: 'probe', seen: 0 }] });
    const d = await delObj('user-a', [`${A.uid}/${im.id}`]);
    const after = (await pull('user-a')).find((r) => r.kind === 'image' && r.id === im.id);
    const still = await getObj('user-a', A.uid, im.id);
    assert(p1.status >= 400 && /linked to an idea|23514/.test(JSON.stringify(p1.j)), 'mark deleted ' + p1.status + ' ' + JSON.stringify(p1.j).slice(0, 160));
    assert(Array.isArray(d.j) && d.j.length === 0, 'file delete ' + JSON.stringify(d.j).slice(0, 100));
    assert(after && !after.deleted && still.status === 200 && sha(still.buf) === im.full, 'image changed');
    return `삭제 표시 ${p1.status} (23514) · 파일 삭제 0건 · 서버 파일 그대로`;
  });

  await check('S4 충돌 — 두 기기가 같은 그림 아이디어를 동시에 고침 → 양쪽 사본 보존 · 둘 다 그림 참조 · 바이트 그대로', async () => {
    await putIdea(desk, 's4r-idea', `<p>[합성] PC 수정</p>${fig(im)}`, '[합성] PC 수정');
    await putIdea(phone, 's4r-idea', `<p>[합성] 휴대폰 수정</p>${fig(im)}`, '[합성] 휴대폰 수정');
    await syncNow(desk); await syncNow(phone); await syncNow(phone); await syncNow(desk);
    const live = (await pull('user-a')).filter((r) => r.kind === 'idea' && !r.deleted);
    assert(live.length === 2 && live.some((r) => r.data.body === '[합성] PC 수정') && live.some((r) => r.data.body === '[합성] 휴대폰 수정'), 'copies ' + live.map((r) => r.data.body).join('|'));
    assert(live.every((r) => r.data.rich.includes(`data-img="${im.id}"`)), 'ref lost');
    assert((await localSha(desk, im.id)) === im.full && (await localSha(phone, im.id)) === im.full && (await listObj('user-a', A.uid + '/')).j.filter((o) => o.name === im.id).length === 1, 'bytes/dup');
    global.copies = live.map((r) => r.id);
    return `살아 있는 사본 ${live.length} · 서버 파일 1개`;
  });

  await check('S5 사본 하나만 지우면 그림은 계속 보호 · 모두 지우면 삭제 전파 후 그림 삭제 허용 · 기기 원본은 남음', async () => {
    const [c1, c2] = global.copies;
    await delMeta(desk, [`idea:${c1}`, `ideab:${c1}`]); await syncNow(desk);
    let imr = (await pull('user-a')).find((r) => r.kind === 'image' && r.id === im.id);
    const p1 = await rpc('user-a', 'bn_push', { items: [{ kind: 'image', id: im.id, base_rev: imr.rev, deleted: true, data: null, device: 'probe', seen: 0 }] });
    assert(p1.status >= 400, 'still protected? ' + p1.status);
    await delMeta(desk, [`idea:${c2}`, `ideab:${c2}`]); await syncNow(desk); await syncNow(phone); await syncNow(desk);
    const ideas = (await pull('user-a')).filter((r) => r.kind === 'idea');
    assert(ideas.every((r) => r.deleted) && !(await meta(phone, `ideab:${c1}`)) && !(await meta(phone, `ideab:${c2}`)), 'delete not propagated');
    // 앱은 바로 지우지 않는다(14일 유예 · 확인) — 확인한 정리와 같은 순서(삭제 기록 → 파일 삭제)를 API 로 실행
    assert((await localSha(desk, im.id)) === im.full && (await localSha(phone, im.id)) === im.full, 'local original lost');
    await desk.ctx.close(); await phone.ctx.close(); // 기기 자동 동기화와 겹치지 않게 닫고 서버만 확인
    imr = (await pull('user-a')).find((r) => r.kind === 'image' && r.id === im.id);
    assert(imr && !imr.deleted, 'image removed before grace');
    const p2 = await rpc('user-a', 'bn_push', { items: [{ kind: 'image', id: im.id, base_rev: imr.rev, deleted: true, data: null, device: 'probe', seen: 0 }] });
    const d = await delObj('user-a', [`${A.uid}/${im.id}`]);
    assert(p2.status === 200 && p2.j[0]?.status === 'ok', 'mark ' + JSON.stringify(p2.j).slice(0, 120));
    const left = (await listObj('user-a', A.uid + '/')).j; const t0 = Date.now(); const seen = [];
    let g2;
    for (;;) { const g = await getObj('user-a', A.uid, im.id); seen.push(`${Math.round((Date.now() - t0) / 1000)}s:${g.status}/${g.cf}${g.buf ? '/sha=' + (sha(g.buf) === im.full) : ''}`); g2 = g.status; if (g2 !== 200 || Date.now() - t0 > 90000) break; await new Promise((r) => setTimeout(r, 5000)); }
    const g1 = seen[0]; console.log('    · 파일 삭제 뒤 받기: ' + seen.join(' '));
    assert(Array.isArray(d.j) && d.j.length === 1 && Array.isArray(left) && !left.some((o) => o.name === im.id) && g2 !== 200, 'file delete ' + JSON.stringify({ d: d.j.length, g1, g2, left: left.length }));
    return `사본 1개 남았을 때 거절 ${p1.status} · 모두 지운 뒤 삭제 기록 ok · 파일 1건 삭제(목록 0 · 받기 ${g1}→${g2}) · 두 기기 원본 그대로`;
  });

  await check('S6 계정 B 독립 사용 — B 의 아이디어 그림은 B 폴더에만, A 는 못 읽음', async () => {
    const other = await mk('other', { viewport: { width: 1280, height: 800 } });
    await backend.login(other, 'user-b'); await start(other); await syncNow(other); await enable(other);
    im2 = await mkStored(other, { w: 300, h: 200, seed: 11, text: '[합성] B 그림' });
    await putIdea(other, 's4r-b', `<p>[합성] B</p>${fig(im2)}`); await syncNow(other); await syncNow(other);
    const own = await getObj('user-b', Bu.uid, im2.id); const cross = await getObj('user-a', Bu.uid, im2.id);
    assert(own.status === 200 && sha(own.buf) === im2.full, 'B own ' + own.status);
    assert(cross.status !== 200, 'A read B ' + cross.status);
    assert(!(await pull('user-a')).some((r) => r.id === 's4r-b' || r.id === im2.id), 'A sees B');
    await other.ctx.close();
    return `B 원본 바이트 일치 · A 읽기 ${cross.status}`;
  });

  }
  // 시험 자료 정리 (각 계정 본인 세션): 아이디어 삭제 기록 → 그림 삭제 기록 → 파일 삭제
  for (const u of ['user-a', 'user-b']) {
    const rows = await pull(u);
    const ideas = rows.filter((r) => r.kind === 'idea' && !r.deleted);
    if (ideas.length) await rpc(u, 'bn_push', { items: ideas.map((r) => ({ kind: 'idea', id: r.id, base_rev: r.rev, deleted: true, data: null, device: 'probe', seen: 0 })) });
    const imgsLive = (await pull(u)).filter((r) => r.kind === 'image' && !r.deleted);
    if (imgsLive.length) await rpc(u, 'bn_push', { items: imgsLive.map((r) => ({ kind: 'image', id: r.id, base_rev: r.rev, deleted: true, data: null, device: 'probe', seen: 0 })) });
    const objs = (await listObj(u, (await T(u)).uid + '/')).j;
    if (Array.isArray(objs) && objs.length) await delObj(u, objs.map((o) => `${tok[u].uid}/${o.name}`));
    const left = (await listObj(u, (await T(u)).uid + '/')).j;
    console.log(`  · 정리 ${u}: 남은 그림 파일 ${Array.isArray(left) ? left.length : left}`);
  }
  console.log(`  · 페이지 오류 ${errors.length}${errors.length ? ' ' + errors.slice(0, 3).join(' | ') : ''}`);
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error('FATAL', e.message); process.exit(2); });
