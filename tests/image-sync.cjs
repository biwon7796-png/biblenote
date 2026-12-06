/* 그림(이미지) 클라우드 동기화 — 서로 격리된 브라우저 프로필(컴퓨터 · 휴대폰 · 태블릿 + 다른 계정 · 허용 목록 밖 계정) 모의 검증
 *
 * 외부 서비스에 접속하지 않는다: tests/sync-fake-server.cjs 가 Supabase(기록 · 비공개 Storage 버킷 · RLS · 허용 목록)를 이 기기 안에서 흉내.
 * 실제 Supabase · 실제 Google 로그인 · 실제 휴대폰은 이 시험에 포함되지 않는다. 시험 그림 · 노트는 모두 합성.
 *
 * 사용 (tests/sync.cjs 와 같은 빌드):
 *   VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=test-anon BASE_PATH=/biblenote/ npx vite build --outDir dist-sync
 *   BASE_PATH=/biblenote/ npx vite preview --outDir dist-sync --port 4180 --strictPort   (다른 창)
 *   APP_URL=http://localhost:4180/biblenote/ node tests/image-sync.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const fake = require('./sync-fake-server.cjs');

const URL = process.env.APP_URL || 'http://localhost:4180/biblenote/';
const FAKE = 'http://localhost:54321';
const TMP = path.join(__dirname, '../.test-output/image-sync');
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
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('image-sync.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (image-sync.cjs:${at})` : ''}`);
    for (const [n, p] of Object.entries(global.pages ?? {})) await p.screenshot({ path: path.join(TMP, `fail-${results.length}-${n}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const ctl = (q) => fetch(FAKE + q).then((r) => r.json());
const dump = () => ctl('/__test/dump');
const objs = async (u = 'user-a') => (await dump()).objects.filter((o) => o.key.startsWith(u + '/'));
const NOW = '2026-12-01T00:00:00.000Z';
const study = (id, title, rich) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['합성'], color: '#8DB0DC' });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** 앱이 저장하는 그림 형식 그대로 (figure.ts) */
const fig = (im, o = {}) => {
  const a = { align: 'center', width: null, title: '', caption: '', alt: '', source: '', mermaid: '', ...o };
  const attrs = [`data-bn-image=""`, `data-img="${im.id}"`, `data-align="${a.align}"`, a.width ? `data-width="${a.width}"` : '', `data-w="${im.w}"`, `data-h="${im.h}"`, `data-kind="${im.kind}"`, a.title && `data-title="${esc(a.title)}"`, a.caption && `data-caption="${esc(a.caption)}"`, a.alt && `data-alt="${esc(a.alt)}"`, a.source && `data-source="${esc(a.source)}"`, a.mermaid && `data-mermaid="${esc(a.mermaid)}"`, a.width ? `style="width: ${a.width}%"` : ''].filter(Boolean).join(' ');
  const cap = [a.title && `<b class="bn-fig-title">${esc(a.title)}</b>`, a.caption && `<span class="bn-fig-cap">${esc(a.caption)}</span>`, a.source && `<span class="bn-fig-src">출처: ${esc(a.source)}</span>`].filter(Boolean).join(' ');
  return `<figure ${attrs}><img data-img="${im.id}" alt="${esc(a.alt || a.title || a.caption)}" width="${im.w}" height="${im.h}">${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
};

// ── IndexedDB ──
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
const putMeta = (p, rows) => idb(p, (db, rows) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); for (const r of rows) tx.objectStore('meta').put(r); tx.oncomplete = () => res(); }), rows);
const delMeta = (p, keys) => idb(p, (db, keys) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); for (const k of keys) tx.objectStore('meta').delete(k); tx.oncomplete = () => res(); }), keys);
const put = (p, store, recs) => idb(p, (db, [store, recs]) => new Promise((res) => { const tx = db.transaction(store, 'readwrite'); for (const x of recs) tx.objectStore(store).put(x); tx.oncomplete = () => res(); }), [store, recs]);
const del = (p, store, id) => idb(p, (db, [store, id]) => new Promise((res) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(id); tx.oncomplete = () => res(); }), [store, id]);
/** 이 기기 그림 저장소: id → {sha256 전체, type, w, h, pw, ph, kind, size} */
const imgs = (p) =>
  idb(p, (db) =>
    new Promise((res) => {
      const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('img:', 'img:￿'));
      q.onsuccess = async () => {
        const out = {};
        for (const r of q.result) {
          const buf = await r.value.blob.arrayBuffer();
          const d = await crypto.subtle.digest('SHA-256', buf);
          out[r.key.slice(4)] = { sha: [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join(''), type: r.value.type, w: r.value.w, h: r.value.h, pw: r.value.pw, ph: r.value.ph, kind: r.value.kind, size: r.value.size, blobType: r.value.blob.type };
        }
        res(out);
      };
    }),
  );
/** 합성 그림을 앱 저장 형식 그대로 이 기기에 넣는다 (기존 기기에 있던 그림 = 업그레이드 전 그림과 같은 모양) */
const mkStored = (p, o) =>
  p.evaluate(async (o) => {
    const c = document.createElement('canvas');
    c.width = o.pw;
    c.height = o.ph;
    const g = c.getContext('2d');
    g.fillStyle = o.bg ?? '#ffffff';
    g.fillRect(0, 0, o.pw, o.ph);
    if (o.noise) {
      const d = g.createImageData(o.pw, o.ph);
      for (let i = 0; i < d.data.length; i += 4) (d.data[i] = (i * o.noise) % 251), (d.data[i + 1] = (i / 4) % 239), (d.data[i + 2] = ((i / 4) * 13) % 233), (d.data[i + 3] = 255);
      g.putImageData(d, 0, 0);
    }
    g.strokeStyle = '#305EA8';
    g.lineWidth = 6;
    g.strokeRect(10, 10, o.pw - 20, o.ph - 20);
    g.fillStyle = '#222';
    g.font = `${Math.round(o.ph / 9)}px sans-serif`;
    g.fillText(o.text, 30, o.ph / 2);
    const blob = await new Promise((r) => c.toBlob(r, o.type, 0.85));
    const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const id = [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
    await new Promise((res) => {
      const r = indexedDB.open('bible-study-notes');
      r.onsuccess = () => {
        const tx = r.result.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: 'img:' + id, value: { blob, type: o.type, w: o.w, h: o.h, pw: o.pw, ph: o.ph, size: blob.size, kind: o.kind, createdAt: new Date().toISOString() } });
        tx.oncomplete = () => (r.result.close(), res());
      };
    });
    const b64 = btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    return { id, w: o.w, h: o.h, pw: o.pw, ph: o.ph, kind: o.kind, type: o.type, size: blob.size, b64 };
  }, o);
/** 같은 그림(같은 바이트)을 다른 기기에도 넣기 */
const putStored = (p, im) =>
  p.evaluate(async (im) => {
    const bin = Uint8Array.from(atob(im.b64), (ch) => ch.charCodeAt(0));
    const blob = new Blob([bin], { type: im.type });
    await new Promise((res) => {
      const r = indexedDB.open('bible-study-notes');
      r.onsuccess = () => {
        const tx = r.result.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: 'img:' + im.id, value: { blob, type: im.type, w: im.w, h: im.h, pw: im.pw, ph: im.ph, size: blob.size, kind: im.kind, createdAt: new Date().toISOString() } });
        tx.oncomplete = () => (r.result.close(), res());
      };
    });
  }, im);
const sha = (im) => crypto.createHash('sha256').update(Buffer.from(im.b64, 'base64')).digest('hex');

// ── 화면 조작 (tests/sync.cjs 와 같은 방식) ──
async function openSettings(p) {
  // 휴대폰 · 태블릿에서는 연구 노트 창이 화면을 덮는다 → 먼저 닫음
  if (!(await p.locator('.sheet[aria-label="설정"]').count())) {
    if (!(await p.locator('button[aria-label="설정"]').isVisible().catch(() => false)) || (await p.locator('.study').count() && p.viewportSize().width < 1100)) await p.click('button[aria-label="연구 노트 닫기"]').catch(() => {});
    await p.click('button[aria-label="설정"]');
  }
  await p.waitForSelector('.sync-sec');
  await p.waitForTimeout(350);
}
async function closeSettings(p) {
  if (await p.locator('.sheet[aria-label="설정"]').count()) await p.click('.sheet[aria-label="설정"] .sheet-head button[aria-label="닫기"]');
}
const dot = (p) => p.locator('[data-testid="sync-dot"]').getAttribute('data-status').catch(() => null);
const settled = (p, ok = ['synced', 'conflict', 'pending']) => p.waitForFunction((ok) => ok.includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), ok, { timeout: 30000 }).catch(async () => { throw new Error(`상태 ${await dot(p)} ${(await meta(p, 'sync:state'))?.lastError ?? ''}`); });
/** before: 이전 lastSync 값(바뀌기만 하면 됨) 또는 { since: 시각 } (그 뒤에 시작한 동기화 + 그림 단계까지 끝남). 이 쪽(node)에서 IndexedDB 를 읽어 확인 */
async function lastSyncChanged(p, before) {
  const t0 = Date.now();
  for (;;) {
    const v = await meta(p, 'sync:state');
    const idle = (await dot(p)) !== 'syncing';
    let ok;
    if (before && typeof before === 'object') {
      const done = (v?.lastSync ?? '') >= before.since;
      const imgDone = (v?.images?.lastSync ?? '') >= before.since || !!v?.images?.lastError;
      ok = idle && (before.img ? imgDone : done && (!v?.images?.on || imgDone));
    } else ok = (v?.lastSync ?? null) !== before;
    if (ok) return;
    if (Date.now() - t0 > 30000) throw new Error(`동기화 기다림 시간 초과 ${JSON.stringify({ lastSync: v?.lastSync, images: v?.images, dot: await dot(p), before })}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const pageNow = (p) => p.evaluate(() => new Date().toISOString());
async function syncNow(p) {
  const since = await pageNow(p);
  await openSettings(p);
  await p.click('.sync-sec button:has-text("지금 동기화")');
  await lastSyncChanged(p, { since });
  await settled(p);
  await closeSettings(p);
}
async function reopen(p) {
  const before = (await meta(p, 'sync:state'))?.lastSync ?? null;
  await p.reload();
  await p.waitForSelector('.verse');
  await lastSyncChanged(p, before);
  await settled(p);
}
async function login(p, user, start = true) {
  await ctl(`/__test/user?u=${user}`);
  await openSettings(p);
  await p.click('.sync-sec button:has-text("Google 로 로그인")');
  await p.waitForSelector('.verse');
  await p.waitForFunction(() => !location.search.includes('code='));
  await p.waitForFunction(() => ['consent', 'synced', 'conflict', 'pending', 'account', 'expired', 'error'].includes(document.querySelector('[data-testid="sync-dot"]')?.dataset.status), null, { timeout: 20000 });
  if (start && (await dot(p)) === 'consent') {
    await openSettings(p);
    await p.click('[data-testid="sync-start"]');
    await closeSettings(p);
  }
}
/** 그림 동기화 켜기 — 처음이면 확인 창(그림 수 · 용량)을 보고 시작. 확인 창 내용을 돌려줌 */
async function enableImages(p) {
  let since = await pageNow(p);
  await openSettings(p);
  await p.click('[data-testid="sync-images-toggle"]');
  let consent = null;
  if (await p.locator('[data-testid="sync-images-consent"]').count()) {
    consent = { text: await p.locator('[data-testid="sync-images-consent"]').innerText(), storage: p.cloud.filter((u) => u.includes('/storage/')).length };
    await p.waitForTimeout(400);
    consent.storage2 = p.cloud.filter((u) => u.includes('/storage/')).length;
    since = await pageNow(p);
    await p.click('[data-testid="sync-images-start"]');
  }
  await lastSyncChanged(p, { since, img: true });
  p.dbg = { since, consent: !!consent, st: await meta(p, 'sync:state') };
  await settled(p);
  await closeSettings(p);
  return consent;
}
const openStudy = async (p) => {
  for (let i = 0; i < 3; i++) {
    if (await p.locator('.study').count()) return;
    await p.waitForTimeout(300); // 다시 열린 화면이 스스로 연구 노트 창을 여는 중일 수 있음
    if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
    if (await p.waitForSelector('.study', { timeout: 3000 }).catch(() => null)) return;
  }
  throw new Error('연구 노트 창이 열리지 않음');
};
const ED = (t) => `.study-entry:has(input[value="${t}"]) .study-body`;
/** 노트 안 그림 상태 */
const figState = (p, title) =>
  p.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    return [...el.querySelectorAll('figure[data-bn-image]')].map((f) => ({ id: f.dataset.img, nw: f.querySelector('img')?.naturalWidth ?? 0, missing: f.classList.contains('bn-missing'), why: f.getAttribute('data-why') ?? '', align: f.dataset.align, width: f.dataset.width ?? null, title: f.dataset.title ?? '', caption: f.dataset.caption ?? '', alt: f.dataset.alt ?? '', source: f.dataset.source ?? '', kind: f.dataset.kind, mermaid: f.dataset.mermaid ?? '', cap: f.querySelector('figcaption')?.textContent ?? '' }));
  }, ED(title));
const waitFig = async (p, title, pred, what) =>
  (await openStudy(p),
  p
    .waitForFunction(
      ([sel, src]) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        const figs = [...el.querySelectorAll('figure[data-bn-image]')].map((f) => ({ id: f.dataset.img, nw: f.querySelector('img')?.naturalWidth ?? 0, missing: f.classList.contains('bn-missing'), why: f.getAttribute('data-why') ?? '' }));
        return new Function('figs', `return (${src})(figs)`)(figs);
      },
      [ED(title), pred.toString()],
      { timeout: 20000, polling: 200 },
    )
    .catch(async () => {
      throw new Error(`${what}: ${JSON.stringify(await figState(p, title))}`);
    }));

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
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|503|401|403|404|409|400|ERR_/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    p.on('dialog', (d) => d.dismiss());
    p.ctx = ctx;
    p.cloud = [];
    p.on('request', (r) => r.url().startsWith(FAKE) && p.cloud.push(r.url()));
    await p.goto(URL);
    await p.waitForSelector('.verse');
    return p;
  };
  const desk = await mk('desktop', { viewport: { width: 1440, height: 900 } });
  const phone = await mk('phone', { ...devices['iPhone 13'] });
  const tab = await mk('tablet', { ...devices['iPad (gen 7)'] });
  global.pages = { desk, phone, tab };
  const storageCalls = (p) => p.cloud.filter((u) => u.includes('/storage/')).length;

  // 업그레이드 전 그대로의 기기: 그림과 그림 노트가 이미 있음 (컴퓨터)
  const P = await mkStored(desk, { w: 800, h: 450, pw: 800, ph: 450, type: 'image/png', kind: 'diagram', text: '[합성] 지도 — 갈릴리 바다 주변 지명 (작은 글자)' });
  const P0 = { ...(await imgs(desk))[P.id] };
  await put(desk, 'studyNotes', [study('is-n1', '[합성] 그림 노트 1', `<p dir="auto">[합성] 지도 앞 문단</p>${fig(P, { align: 'left', width: 60, title: '갈릴리 지도', caption: '[합성] 지명 표시', alt: '갈릴리 바다 주변 지도', source: '[합성] 지도 출처' })}<p dir="auto">뒤 문단</p>`)]);
  await desk.reload();
  await desk.waitForSelector('.verse');

  await check('그림 동기화는 기본 꺼짐 — 노트 동기화를 켜도 그림 요청 0 · 그림 기록 0 · 다른 기기는 ‘이 기기에 없음’ 표시', async () => {
    await login(desk, 'user-a');
    await settled(desk);
    await login(phone, 'user-a');
    await settled(phone);
    await openStudy(phone);
    await waitFig(phone, '[합성] 그림 노트 1', (f) => f.length === 1 && f[0].missing, '휴대폰 없음 표시');
    const d = await dump();
    assert(!d.objects.length && !d.rows.some((r) => r.kind === 'image'), `objects ${d.objects.length}`);
    assert(storageCalls(desk) + storageCalls(phone) === 0, 'storage calls');
    return '연구 노트는 동기화 · 그림 파일 0 · Storage 요청 0';
  });

  await check('첫 그림 동기화 — 기존 그림 수 · 용량을 먼저 보여 주고 직접 시작해야 올림 · 올린 파일 = 원본 바이트 · 기록에는 작은 정보만 (Base64 없음)', async () => {
    const c = await enableImages(desk);
    assert(c && /이 기기의 그림 1개/.test(c.text) && /노트에서 쓰는 1개/.test(c.text) && /유료 전환은 하지 않습니다/.test(c.text), c?.text);
    assert(c.storage === 0 && c.storage2 === 0, `시작 전 요청 ${c.storage2}`);
    const o = await objs();
    assert(o.length === 1 && o[0].key === `user-a/${P.id}` && o[0].type === 'image/png', JSON.stringify([o, await meta(desk, 'sync:state'), await meta(desk, 'sync:ifail'), (await dump()).calls, desk.cloud.slice(-6)]));
    const srv = await ctl(`/__test/object?u=user-a&id=${P.id}`);
    assert(srv.sha === sha(P) && srv.sha.startsWith(P.id), 'sha');
    const rec = (await dump()).rows.find((r) => r.kind === 'image');
    const j = JSON.stringify(rec.data);
    assert(rec.id === P.id && j.length < 400 && !/base64|data:image/.test(j) && rec.data.kind === 'diagram' && rec.data.w === 800, j);
    await openSettings(desk);
    const info = await desk.locator('[data-testid="sync-images-info"]').innerText();
    await desk.locator('.sync-sec').screenshot({ path: path.join(OUT, 'desktop-images.png') });
    await closeSettings(desk);
    assert(/클라우드 그림 1개/.test(info) && /올릴 그림 0개/.test(info) && /추정/.test(info), info);
    return `확인 창: ${c.text.split('\n')[1]?.slice(0, 40)}… · 기록 ${j.length}B`;
  });

  await check('컴퓨터 → 휴대폰 — 꺼져 있으면 ‘켜면 받습니다’ 안내 · 켜면 받음 · 캡션 · 출처 · 대체 텍스트 · 정렬 · 크기 그대로 · 바이트 동일(무결성)', async () => {
    await syncNow(phone);
    await waitFig(phone, '[합성] 그림 노트 1', (f) => f[0]?.missing && /그림도 동기화/.test(f[0].why), '꺼짐 안내');
    assert(storageCalls(phone) === 0, 'phone storage before enable');
    await enableImages(phone);
    await waitFig(phone, '[합성] 그림 노트 1', (f) => f[0]?.nw > 0 && !f[0].missing, '받은 그림 표시 (다시 열지 않고)');
    const f = (await figState(phone, '[합성] 그림 노트 1'))[0];
    assert(f.align === 'left' && f.width === '60' && f.title === '갈릴리 지도' && f.caption === '[합성] 지명 표시' && f.alt === '갈릴리 바다 주변 지도' && f.source === '[합성] 지도 출처' && /출처: \[합성\] 지도 출처/.test(f.cap), JSON.stringify(f));
    const got = (await imgs(phone))[P.id];
    assert(got && got.sha === P0.sha && got.w === 800 && got.h === 450 && got.kind === 'diagram' && got.type === 'image/png' && got.blobType === 'image/png', JSON.stringify(got));
    return `받은 그림 ${got.size}B · SHA-256 동일`;
  });

  await check('휴대폰 → 컴퓨터 — 휴대폰에서 편집기 사진 단추로 넣은 사진(JPEG)이 컴퓨터에 그대로', async () => {
    await openStudy(phone);
    const ed = `${ED('[합성] 그림 노트 1')}.ProseMirror`;
    await phone.evaluate((sel) => document.querySelector(sel).editor.commands.focus('end'), ed);
    const jpg = await phone.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 600;
      const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 900, 600);
      gr.addColorStop(0, '#d9a066');
      gr.addColorStop(1, '#3b6ea5');
      g.fillStyle = gr;
      g.fillRect(0, 0, 900, 600);
      g.fillStyle = '#fff';
      g.font = '48px sans-serif';
      g.fillText('[합성] 현장 사진', 40, 300);
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      return btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer())));
    });
    await phone.setInputFiles('.rt-toolbar input[data-testid="image-input"]', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
    await waitFig(phone, '[합성] 그림 노트 1', (f) => f.length === 2 && f.every((x) => x.nw > 0), '휴대폰 사진 넣기');
    await phone.waitForTimeout(900);
    await syncNow(phone);
    await openStudy(phone);
    const photo = (await figState(phone, '[합성] 그림 노트 1')).find((x) => x.id !== P.id);
    assert((await objs()).some((o) => o.key.endsWith(photo.id) && o.type === 'image/jpeg'), 'uploaded photo');
    await syncNow(desk);
    await openStudy(desk);
    const dn = (await all(desk, 'studyNotes')).find((n) => n.id === 'is-n1');
    const pn = (await all(phone, 'studyNotes')).find((n) => n.id === 'is-n1');
    const sr = (await dump()).rows.find((r) => r.id === 'is-n1');
    assert((dn.rich.match(/<figure/g) ?? []).length === 2, `desk idb ${(dn.rich.match(/<figure/g) ?? []).length} phone ${(pn.rich.match(/<figure/g) ?? []).length} server ${(sr.data.rich.match(/<figure/g) ?? []).length} rev ${sr.rev} conflicts ${JSON.stringify((await meta(desk, 'sync:state')).conflicts)}`);
    await waitFig(desk, '[합성] 그림 노트 1', (f) => f.length === 2 && f.every((x) => x.nw > 0), '컴퓨터에 사진');
    const a = (await imgs(phone))[photo.id];
    const b = (await imgs(desk))[photo.id];
    assert(a.sha === b.sha && b.kind === 'photo' && b.type === 'image/jpeg', JSON.stringify([a, b]));
    return `사진 ${b.w}×${b.h} · ${b.size}B · 바이트 동일`;
  });

  await check('태블릿 — 로그인 · 그림 동기화 켜면 두 그림 모두 받음 · Mermaid 다이어그램(고해상도 PNG · 원본 코드 · 비율) 그대로', async () => {
    await login(tab, 'user-a');
    await settled(tab);
    await enableImages(tab);
    await openStudy(tab);
    await waitFig(tab, '[합성] 그림 노트 1', (f) => f.length === 2 && f.every((x) => x.nw > 0), '태블릿 받기');
    // 태블릿에서 만든 Mermaid 다이어그램 (2배 해상도 PNG — 표시 크기와 화소 수가 다름)
    const M = await mkStored(tab, { w: 600, h: 260, pw: 1200, ph: 520, type: 'image/png', kind: 'diagram', text: '[합성] A → B → C' });
    global.M = M;
    await put(tab, 'studyNotes', [study('is-mmd', '[합성] 다이어그램 노트', `<p dir="auto">흐름</p>${fig(M, { caption: '[합성] 흐름도', mermaid: 'flowchart LR\n A --> B --> C' })}`)]);
    await reopen(tab);
    await syncNow(desk);
    await waitFig(desk, '[합성] 다이어그램 노트', (f) => f[0]?.nw === 1200, '컴퓨터 다이어그램');
    const d = (await imgs(desk))[M.id];
    const f = (await figState(desk, '[합성] 다이어그램 노트'))[0];
    assert(d.sha === sha(M) && d.pw === 1200 && d.ph === 520 && d.w === 600 && d.h === 260 && d.kind === 'diagram' && f.mermaid.includes('A --> B --> C'), JSON.stringify([d, f]));
    return `다이어그램 ${d.pw}×${d.ph}px (표시 ${d.w}×${d.h}) · 원본 코드 보존`;
  });

  await check('중복 없음 — 같은 그림을 여러 노트 · 설교 · 여러 기기가 써도 클라우드에 한 번 · 다시 동기화해도 올리기 · 받기 0', async () => {
    await putStored(phone, P); // 휴대폰에는 이미 있음 (같은 바이트)
    await put(tab, 'studyNotes', [study('is-n2', '[합성] 그림 노트 2 (같은 지도)', `<p dir="auto">같은 지도 다시</p>${fig(P, { caption: '[합성] 두 번째 노트' })}`)]);
    await putMeta(tab, [{ key: 'sermon:is-s1', value: { id: 'is-s1', translationId: 'krv', title: '[합성] 그림 설교', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '', materials: [], outline: [], manuscript: { rich: `<p dir="auto">[합성] 원고</p>${fig(P, { caption: '[합성] 원고 속 지도' })}`, body: '[합성] 원고 본문' }, pace: 280, pulpit: { block: 0, fontSize: 30, lineHeight: 1.8, dark: false }, createdAt: NOW, updatedAt: NOW } }]);
    await reopen(tab);
    for (const p of [desk, phone, tab]) await syncNow(p); // 지금까지의 그림을 모든 기기가 받은 상태에서 시작
    const before = (await dump()).calls;
    for (const p of [desk, phone, tab, desk, phone, tab]) await syncNow(p);
    const after = (await dump()).calls;
    const o = await objs();
    assert(o.filter((x) => x.key.endsWith(P.id)).length === 1 && o.length === 3, JSON.stringify(o));
    assert(after.uploads === before.uploads && after.downloads === before.downloads, `uploads ${before.uploads}→${after.uploads} downloads ${before.downloads}→${after.downloads}`);
    return `클라우드 파일 ${o.length}개 · 추가 올리기 0 · 추가 받기 0 (6번 동기화)`;
  });

  await check('AI 답변 가져오기 — 성경 탐구의 AI 답변 칸에 붙여넣은 표 · 원어 · 그림 · 캡션이 기록 한 번으로 연구 노트가 되고 휴대폰에 그대로', async () => {
    await closeSettings(desk);
    await desk.click('.mode-btn[data-mode="read"]');
    await desk.click('#v1 .vnum');
    await desk.click('.verse-pop button:has-text("탐구")');
    await desk.click('.xp-item[data-sec="ai"]');
    await desk.click('.xp-ai-answer summary');
    const AI = '.xp-ai-editor .ProseMirror[aria-label="AI 답변"]';
    await desk.waitForSelector(AI);
    const png = await desk.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 420;
      c.height = 260;
      const g = c.getContext('2d');
      g.fillStyle = '#eef3fa';
      g.fillRect(0, 0, 420, 260);
      g.fillStyle = '#305EA8';
      g.font = '26px sans-serif';
      g.fillText('[합성] AI 답변 그림', 30, 140);
      return c.toDataURL('image/png').split(',')[1];
    });
    const html = `<div class="markdown prose"><h2>[합성] 원어 표</h2><table><thead><tr><th>원어</th><th>음역</th></tr></thead><tbody><tr><td dir="rtl">בָּרָא</td><td>bārāʾ</td></tr><tr><td>λόγος</td><td>logos</td></tr></tbody></table><figure><img src="data:image/png;base64,${png}" alt="[합성] 답변 그림"><figcaption>[합성] 답변 캡션</figcaption></figure></div>`;
    await desk.evaluate(([sel, h]) => { const el = document.querySelector(sel); el.focus(); const dt = new DataTransfer(); dt.setData('text/html', h); dt.setData('text/plain', '[합성] 원어 표'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [AI, html]);
    await desk.waitForSelector('.xp-ai-editor .rt-paste');
    await desk.locator('.xp-ai-answer button', { hasText: '새 연구 노트로 기록' }).click();
    await desk.waitForSelector('.toast:has-text("연구 노트에 기록했습니다")');
    await desk.waitForTimeout(600);
    const dn = (await all(desk, 'studyNotes')).find((n) => (n.tags ?? []).includes('AI 답변(검증 필요)') && n.rich.includes('[합성] 원어 표'));
    assert(dn && /<table/.test(dn.rich) && dn.rich.includes('בָּרָא') && dn.rich.includes('bārāʾ') && /data-caption="\[합성\] 답변 캡션"/.test(dn.rich) && !/base64,/.test(dn.rich), dn?.rich.slice(0, 200));
    const id = dn.rich.match(/data-img="([a-f0-9]{32})"/)[1];
    await syncNow(desk);
    await syncNow(phone);
    const pn = (await all(phone, 'studyNotes')).find((n) => n.id === dn.id);
    assert(pn && pn.rich === dn.rich && pn.title === dn.title && JSON.stringify(pn.refs) === JSON.stringify(dn.refs) && JSON.stringify(pn.tags) === JSON.stringify(dn.tags), 'phone note differs');
    await waitFig(phone, dn.title, (f) => f.length === 1 && f[0].nw > 0, '휴대폰 AI 노트 그림');
    const a = (await imgs(desk))[id];
    const b = (await imgs(phone))[id];
    assert(a && b && a.sha === b.sha, 'image bytes');
    return `‘${dn.title}’ · 표 · 원어 · 그림(캡션) · 휴대폰 노트 HTML 동일`;
  });

  await check('오프라인에서 넣은 그림 → 이 기기에 저장 · 다시 연결되면 자동으로 올림', async () => {
    await phone.ctx.setOffline(true);
    const Q = await mkStored(phone, { w: 400, h: 300, pw: 400, ph: 300, type: 'image/webp', kind: 'photo', text: '[합성] 오프라인 사진' });
    await put(phone, 'studyNotes', [study('is-off', '[합성] 오프라인 노트', fig(Q, { caption: '[합성] 오프라인' }))]);
    await phone.waitForTimeout(800);
    assert(!(await objs()).some((o) => o.key.endsWith(Q.id)), 'uploaded while offline');
    await phone.ctx.setOffline(false);
    await phone.evaluate(() => dispatchEvent(new Event('online')));
    const t0 = Date.now();
    while (!(await objs()).some((o) => o.key.endsWith(Q.id))) {
      if (Date.now() - t0 > 25000) throw new Error('not uploaded after reconnect');
      await new Promise((r) => setTimeout(r, 300));
    }
    global.Q = Q;
    return `재연결 후 ${((Date.now() - t0) / 1000).toFixed(1)}초 안에 자동 올림`;
  });

  await check('전송 중 끊김 — 올리기 · 받기가 끊겨도 반쪽 파일 없음 · 다음 동기화에 남은 것만 이어서 (이미 끝난 것은 다시 보내지 않음)', async () => {
    for (const p of [desk, phone, tab]) await syncNow(p); // 다른 기기에 남은 일 없음
    await ctl('/__test/cut?up=1');
    const R1 = await mkStored(desk, { w: 320, h: 200, pw: 320, ph: 200, type: 'image/png', kind: 'image', text: '[합성] R1' });
    const R2 = await mkStored(desk, { w: 320, h: 200, pw: 320, ph: 200, type: 'image/png', kind: 'image', text: '[합성] R2' });
    await put(desk, 'studyNotes', [study('is-cut', '[합성] 끊김 노트', fig(R1) + fig(R2))]);
    const u0 = (await dump()).calls.uploads;
    await syncNow(desk);
    // 끊긴 뒤: 자동 재시도(15초 점검)가 이미 이어서 했을 수 있다 → 한 번 더 동기화해 끝난 상태로
    await syncNow(desk);
    const u1 = (await dump()).calls.uploads;
    const both = (await objs()).filter((o) => o.key.endsWith(R1.id) || o.key.endsWith(R2.id));
    assert(both.length === 2 && u1 - u0 === 3 && !Object.keys((await meta(desk, 'sync:ifail')) ?? {}).length, `objects ${both.length} · 올리기 시도 ${u1 - u0} (끊김 1 + 2 기대)`);
    for (const id of [R1.id, R2.id]) assert((await ctl(`/__test/object?u=user-a&id=${id}`)).sha.startsWith(id), 'partial object');
    // 받기 끊김
    const d0 = (await dump()).calls.downloads;
    await ctl('/__test/cut?down=1');
    await syncNow(phone);
    const half = await imgs(phone);
    for (const id of [R1.id, R2.id]) if (half[id]) assert(half[id].sha.startsWith(id), 'partial file stored');
    await syncNow(phone);
    const full = await imgs(phone);
    const d1 = (await dump()).calls.downloads;
    assert(full[R1.id]?.sha.startsWith(R1.id) && full[R2.id]?.sha.startsWith(R2.id) && d1 - d0 >= 3, `resume download ${d1 - d0}`);
    return `올리기 시도 ${u1 - u0}(끊김 1) · 받기 시도 ${d1 - d0}(끊김 1) · 모든 파일 해시 일치`;
  });

  await check('무결성 — 받은 파일 내용이 그림 id(SHA-256)와 다르면 저장하지 않음 · 그림 자리에 이유 표시 · 실패 목록 · 다시 시도', async () => {
    const S = await mkStored(desk, { w: 300, h: 300, pw: 300, ph: 300, type: 'image/png', kind: 'image', text: '[합성] 변조' });
    await put(desk, 'studyNotes', [study('is-bad', '[합성] 변조 노트', fig(S, { alt: '[합성] 변조 시험' }))]);
    await syncNow(desk);
    await ctl(`/__test/corrupt?id=${S.id}`);
    await syncNow(tab);
    assert(!(await imgs(tab))[S.id], 'stored corrupt file');
    await openStudy(tab);
    await waitFig(tab, '[합성] 변조 노트', (f) => f[0]?.missing && /원본과 달라/.test(f[0].why), '변조 이유 표시');
    await openSettings(tab);
    const fails = await tab.locator('[data-testid="sync-images-fails"]').innerText();
    const d0 = (await dump()).calls.downloads;
    await closeSettings(tab);
    await syncNow(tab); // 자동 재시도하지 않음 (같은 결과)
    assert((await dump()).calls.downloads === d0, 'retried sticky failure automatically');
    await openSettings(tab);
    await tab.click('[data-testid="sync-images-retry"]');
    await tab.waitForTimeout(1500);
    await settled(tab);
    await closeSettings(tab);
    assert((await dump()).calls.downloads === d0 + 1 && !(await imgs(tab))[S.id], 'manual retry');
    global.S = S;
    return fails.split('\n')[0];
  });

  await check('도착 순서 무관 — 노트가 먼저 오면 ‘아직 올리지 않음’ → 그림이 오면 자동으로 채움 · 그림 정보가 먼저 오면(설교 끔) 받지 않고 기다렸다가 노트가 오면 받음', async () => {
    // 노트 먼저: 컴퓨터가 그림 동기화를 잠시 끈 채 노트만 보냄
    await openSettings(desk);
    await desk.click('[data-testid="sync-images-toggle"]');
    await closeSettings(desk);
    const U = await mkStored(desk, { w: 500, h: 280, pw: 500, ph: 280, type: 'image/png', kind: 'diagram', text: '[합성] 노트 먼저' });
    await put(desk, 'studyNotes', [study('is-first', '[합성] 노트 먼저', fig(U))]);
    await syncNow(desk);
    await syncNow(tab);
    await openStudy(tab);
    await waitFig(tab, '[합성] 노트 먼저', (f) => f[0]?.missing && /아직 올리지 않은/.test(f[0].why), '아직 안 올림 표시');
    await enableImages(desk); // 다시 켬 (이미 동의함 → 확인 창 없음)
    await syncNow(tab);
    await waitFig(tab, '[합성] 노트 먼저', (f) => f[0]?.nw > 0, '그림 도착 후 채움');
    // 그림 정보 먼저: 휴대폰은 설교 동기화를 끔 → 설교에만 쓰인 그림은 정보만 받고 파일은 받지 않음
    await openSettings(phone);
    await phone.locator('label.check:has-text("설교 준비 자료도 동기화") input').uncheck();
    await closeSettings(phone);
    const V = (global.V = await mkStored(desk, { w: 360, h: 240, pw: 360, ph: 240, type: 'image/png', kind: 'image', text: '[합성] 설교 그림' }));
    await putMeta(desk, [{ key: 'sermon:is-s2', value: { id: 'is-s2', translationId: 'krv', title: '[합성] 그림 먼저 설교', mainRefs: [], relatedRefs: [], date: '2026-12-13', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '', materials: [], outline: [], manuscript: { rich: `<p dir="auto">[합성]</p>${fig(V, { caption: '[합성] 설교 그림' })}`, body: '[합성] 원고 본문' }, pace: 280, pulpit: { block: 0, fontSize: 30, lineHeight: 1.8, dark: false }, createdAt: NOW, updatedAt: NOW } }]);
    await syncNow(desk);
    await syncNow(phone);
    assert((await meta(phone, `sync:i:${V.id}`))?.deleted === false && !(await imgs(phone))[V.id], 'info first');
    await openSettings(phone);
    await phone.locator('label.check:has-text("설교 준비 자료도 동기화") input').check();
    await closeSettings(phone);
    await syncNow(phone);
    assert((await imgs(phone))[V.id]?.sha.startsWith(V.id), 'downloaded after sermon arrived');
    global.V = V;
    return '두 순서 모두 같은 결과 (최종 일관성)';
  });

  if (process.env.SYNC_STAGE4 === '1') await check('Stage 4 아이디어 전용 이미지 · 기기 간 같은 바이트 · 참조 유무에 따른 정리', async () => {
    const id = 'si-idea';
    const im = await mkStored(desk, { w: 400, h: 300, pw: 400, ph: 300, type: 'image/png', kind: 'image', text: '[합성] 아이디어 그림' });
    const head = { id, title: '[합성] 그림이 있는 아이디어', tags: [], refs: [], links: [], snippet: '', chars: 0, translationId: 'krv', createdAt: NOW, updatedAt: NOW };
    await putMeta(desk, [{ key: `idea:${id}`, value: head }, { key: `ideab:${id}`, value: { id, body: '', rich: fig(im) } }]);
    await syncNow(desk);
    assert(!(await objs()).some((o) => o.key.endsWith(im.id)), '동의 전 이미지를 올림');
    const toggle = async (p) => {
      await openSettings(p);
      await p.locator('[data-testid="sync-ideas"]').click();
      await p.waitForFunction(() => document.querySelector('[data-testid="sync-ideas"]')?.checked);
      await closeSettings(p);
    };
    await toggle(desk);
    await syncNow(desk);
    await syncNow(phone);
    assert(!(await imgs(phone))[im.id], '범위를 켜지 않은 기기에 이미지 받음');
    await toggle(phone);
    await syncNow(phone);
    assert((await imgs(phone))[im.id]?.sha === (await imgs(desk))[im.id]?.sha, '이미지 바이트 불일치');
    assert((await objs()).filter((o) => o.key.endsWith(im.id)).length === 1, '중복 파일');
    assert((await meta(phone, `ideab:${id}`))?.rich.includes(`data-img="${im.id}"`), '아이디어 참조 유실');
    await delMeta(desk, [`idea:${id}`, `ideab:${id}`]);
    await syncNow(desk);
    await syncNow(phone);
    assert(!(await meta(phone, `ideab:${id}`)), '노트 삭제 미전파');
    assert((await imgs(phone))[im.id] && (await objs()).some((o) => o.key.endsWith(im.id)), '유예 전 이미지 또는 로컬 원본 제거');
  });

  await check('클라우드 용량 — 무료 1GB 기준 70% 안내 · 85% 경고 · 90%에서 새 그림 올리기만 멈춤(노트 동기화 · 받기는 계속) · 서버 한도에서도 거절 · 유료 전환 없음', async () => {
    const fakeIds = ['f0', 'f1', 'f2'].map((x) => x.padEnd(32, '0'));
    const plant = (total) => putMeta(tab, fakeIds.map((id) => ({ key: `sync:i:${id}`, value: { rev: 1, deleted: false, size: Math.round(total / 3), type: 'image/png' } })));
    const level = async () => {
      await openSettings(tab);
      const v = await tab.locator('[data-testid="sync-images"]').getAttribute('data-level');
      const t = await tab.locator('[data-testid="sync-images-usage"]').innerText();
      await closeSettings(tab);
      return [v, t];
    };
    await plant(0.72 * 1024 ** 3);
    await reopen(tab);
    const l70 = await level();
    await plant(0.86 * 1024 ** 3);
    await reopen(tab);
    const l85 = await level();
    await plant(0.95 * 1024 ** 3);
    const X = await mkStored(tab, { w: 300, h: 200, pw: 300, ph: 200, type: 'image/png', kind: 'image', text: '[합성] 용량' });
    await put(tab, 'studyNotes', [study('is-quota', '[합성] 용량 노트', fig(X))]);
    const u0 = (await dump()).calls.uploads;
    await reopen(tab);
    await syncNow(tab);
    const l90 = await level();
    await openSettings(tab);
    await tab.locator('.sync-sec').screenshot({ path: path.join(OUT, 'tablet-images-quota.png') });
    await closeSettings(tab);
    assert(l70[0] === 'notice' && l85[0] === 'warn' && l90[0] === 'stop' && /추정/.test(l90[1]), JSON.stringify([l70, l85, l90]));
    assert((await dump()).calls.uploads === u0 && (await dump()).rows.some((r) => r.id === 'is-quota'), 'paused uploads / note synced');
    await delMeta(tab, fakeIds.map((id) => `sync:i:${id}`));
    // 서버 한도 (사용자별 합계) — 서버가 거절해도 그림은 이 기기에 그대로
    await ctl('/__test/cap?bytes=1');
    await reopen(tab);
    await syncNow(tab);
    const f = await meta(tab, 'sync:ifail');
    assert(f?.[X.id]?.reason === 'denied' && (await imgs(tab))[X.id], JSON.stringify(f));
    await ctl('/__test/cap?bytes=943718400');
    await openSettings(tab);
    await tab.click('[data-testid="sync-images-retry"]');
    await tab.waitForTimeout(1500);
    await settled(tab);
    await closeSettings(tab);
    assert((await objs()).some((o) => o.key.endsWith(X.id)), 'retry after cap');
    return `${l70[0]} → ${l85[0]} → ${l90[0]} · 서버 한도 거절 후 다시 시도로 올림`;
  });

  await check('참조와 정리 — 한 노트를 지워도 다른 노트가 쓰는 그림은 그대로 · 아무도 안 써도 바로 지우지 않음(14일 · 확인) · 정리해도 기기 그림은 그대로 · 다른 기기가 다시 쓰면 되살아남', async () => {
    await del(desk, 'studyNotes', 'is-n2');
    for (const p of [desk, tab, phone]) await syncNow(p);
    assert((await objs()).some((o) => o.key.endsWith(P.id)), 'shared image deleted');
    const W = await mkStored(desk, { w: 260, h: 260, pw: 260, ph: 260, type: 'image/png', kind: 'image', text: '[합성] 정리' });
    await put(desk, 'studyNotes', [study('is-w', '[합성] 정리 노트', fig(W))]);
    await syncNow(desk);
    await syncNow(tab);
    await del(desk, 'studyNotes', 'is-w');
    await syncNow(desk);
    await syncNow(tab);
    await syncNow(desk);
    assert((await objs()).some((o) => o.key.endsWith(W.id)), 'deleted immediately');
    const find = async () => {
      await openSettings(desk);
      await desk.locator('.sync-img .sync-more summary').click();
      await desk.click('[data-testid="sync-images-find"]');
      await desk.waitForSelector('[data-testid="sync-images-clean"], [data-testid="sync-images-clean-none"]');
      return desk.locator('[data-testid="sync-images-clean"]').count();
    };
    assert((await find()) === 0, 'candidate before 14 days');
    await closeSettings(desk);
    const orphan = await meta(desk, 'sync:iorphan');
    assert(orphan[W.id] && !orphan[P.id], JSON.stringify(orphan));
    await putMeta(desk, [{ key: 'sync:iorphan', value: { ...orphan, [W.id]: '2026-11-01T00:00:00.000Z' } }]);
    assert((await find()) === 1, 'no candidate after 14 days');
    const msg = await desk.locator('[data-testid="sync-images-clean"]').innerText();
    await desk.click('[data-testid="sync-images-clean"] button:has-text("클라우드에서 정리")');
    await desk.waitForSelector('.toast:has-text("정리했습니다")');
    await closeSettings(desk);
    assert(!(await objs()).some((o) => o.key.endsWith(W.id)) && (await dump()).rows.find((r) => r.id === W.id)?.deleted, 'cleanup');
    assert((await imgs(desk))[W.id] && (await imgs(tab))[W.id], 'local image removed');
    assert(/그림 1개/.test(msg), msg);
    // 오프라인이던 태블릿이 그 그림을 다시 씀 → 태블릿이 다시 올림 (지운 기록 위에)
    await put(tab, 'studyNotes', [study('is-w2', '[합성] 다시 쓴 그림', fig(W))]);
    await syncNow(tab);
    assert((await objs()).some((o) => o.key.endsWith(W.id)) && (await dump()).rows.find((r) => r.id === W.id)?.deleted === false, 'revive');
    return '공유 그림 유지 · 14일 전 후보 없음 · 확인 후 클라우드 사본만 삭제 · 다시 쓰면 되살림';
  });

  await check('사용자 격리 — 다른 계정은 A 의 그림을 목록 · 받기 · 지우기 모두 못 함 · 비공개 버킷(공개 주소 없음)', async () => {
    const other = await mk('other', { viewport: { width: 1280, height: 800 } });
    global.pages.other = other;
    await login(other, 'user-b');
    await settled(other);
    await enableImages(other);
    const tok = (await meta(other, 'sync:session')).access_token;
    const r = await other.evaluate(
      async ([base, tok, id]) => {
        const h = { apikey: 'test-anon', Authorization: `Bearer ${tok}` };
        const get = await fetch(`${base}/storage/v1/object/authenticated/bn-images/user-a/${id}`, { headers: h });
        const list = await (await fetch(`${base}/storage/v1/object/list/bn-images`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: 'user-a/' }) })).json();
        const rm = await (await fetch(`${base}/storage/v1/object/bn-images`, { method: 'DELETE', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [`user-a/${id}`] }) })).json();
        const up = await fetch(`${base}/storage/v1/object/bn-images/user-a/${'0'.repeat(32)}`, { method: 'POST', headers: { ...h, 'Content-Type': 'image/png', 'x-upsert': 'false' }, body: new Blob([new Uint8Array([137, 80, 78, 71])]) });
        const pub = await fetch(`${base}/storage/v1/object/public/bn-images/user-a/${id}`);
        const anon = await fetch(`${base}/storage/v1/object/authenticated/bn-images/user-a/${id}`, { headers: { apikey: 'test-anon' } });
        return { get: get.status, list: list.length, rm: rm.length, up: up.status, pub: pub.status, anon: anon.status };
      },
      [FAKE, tok, P.id],
    );
    assert(r.get >= 400 && r.list === 0 && r.rm === 0 && r.up >= 400 && r.pub >= 400 && r.anon >= 400, JSON.stringify(r));
    assert((await objs()).some((o) => o.key.endsWith(P.id)) && !(await objs('user-b')).length, 'a object');
    const idx = await idb(other, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAllKeys(IDBKeyRange.bound('sync:i:', 'sync:i:￿')); q.onsuccess = () => res(q.result.length); }));
    assert(idx === 0 && !Object.keys(await imgs(other)).length, `b index ${idx}`);
    await other.ctx.close();
    delete global.pages.other;
    return JSON.stringify(r);
  });

  await check('허용 목록 밖 계정 — 로그인해도 노트 · 그림 모두 서버가 거절 · 이 기기 자료 그대로', async () => {
    await ctl('/__test/deny?u=user-c&on=1');
    const c = await mk('denied', { viewport: { width: 1280, height: 800 } });
    const Z = await mkStored(c, { w: 200, h: 200, pw: 200, ph: 200, type: 'image/png', kind: 'image', text: '[합성] C' });
    await put(c, 'studyNotes', [study('is-c', '[합성] C 노트', fig(Z))]);
    await login(c, 'user-c');
    await c.waitForFunction(() => document.querySelector('[data-testid="sync-dot"]')?.dataset.status === 'error', null, { timeout: 20000 });
    const tok = (await meta(c, 'sync:session')).access_token;
    const up = await c.evaluate(async ([base, tok, id]) => (await fetch(`${base}/storage/v1/object/bn-images/user-c/${id}`, { method: 'POST', headers: { apikey: 'test-anon', Authorization: `Bearer ${tok}`, 'Content-Type': 'image/png' }, body: new Blob([new Uint8Array([137, 80, 78, 71])]) })).status, [FAKE, tok, Z.id]);
    const err = (await meta(c, 'sync:state'))?.lastError ?? '';
    assert(up === 403 && !(await objs('user-c')).length && !(await dump()).rows.some((r) => r.user_id === 'user-c') && /허용되지/.test(err), `${up} ${err}`);
    assert((await imgs(c))[Z.id] && (await all(c, 'studyNotes')).some((n) => n.id === 'is-c'), 'local changed');
    await c.ctx.close();
    await ctl('/__test/deny?u=user-c&on=0');
    return err;
  });

  await check('백업 · 복원 — JSON 백업에 그림 포함(로그인 토큰 · 클라우드 목록 없음) · 새 기기에 복원하면 클라우드 없이 그림 표시', async () => {
    await openSettings(desk);
    const [dl] = await Promise.all([desk.waitForEvent('download'), desk.click('button:has-text("JSON 백업 내려받기")')]);
    await closeSettings(desk);
    const file = await dl.path();
    const raw = fs.readFileSync(file, 'utf8');
    const bk = JSON.parse(raw);
    assert(bk.data.images?.some((x) => x.id === P.id) && !/refresh_token|access_token|sync:i:|sync:session/.test(raw), 'backup content');
    const fresh = await mk('fresh', { viewport: { width: 1280, height: 800 } });
    await openSettings(fresh);
    await fresh.setInputFiles('input[data-testid="restore-input"]', file);
    await fresh.waitForSelector('.toast');
    await fresh.waitForTimeout(800);
    await closeSettings(fresh);
    await fresh.reload();
    await fresh.waitForSelector('.verse');
    await openStudy(fresh);
    await waitFig(fresh, '[합성] 그림 노트 1', (f) => f.length === 2 && f.every((x) => x.nw > 0), '복원 그림');
    assert((await imgs(fresh))[P.id].sha === P0.sha && !fresh.cloud.length, `cloud ${fresh.cloud.length}`);
    await fresh.ctx.close();
    return `백업 그림 ${bk.data.images.length}개 · 복원 후 표시 · 클라우드 요청 0`;
  });

  await check('강단 보기 · 인쇄 — 다른 기기에서 받은 그림이 강단 보기와 인쇄(PDF)에 나옴', async () => {
    const p = tab;
    await syncNow(tab);
    assert((await imgs(tab))[global.V.id], 'tablet has V');
    await idb(tab, (db) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); st.get('settings').onsuccess = (e) => { const v = e.target.result?.value ?? {}; st.put({ key: 'settings', value: { ...v, activeSermonId: 'is-s2', viewMode: 'sermon' } }); }; tx.oncomplete = () => res(); }));
    await p.reload();
    await p.waitForSelector('.verse');
    if (!(await p.locator('[data-sermon-work]').count())) await p.click('button:has-text("작업실")');
    await p.waitForSelector('[data-sermon-work]');
    await p.click('.sm-head button:has-text("강단 보기")');
    await p.waitForSelector('.pulpit .pl-text figure img[src]');
    await p.waitForTimeout(400);
    const nw = await p.locator('.pulpit .pl-text figure img').first().evaluate((i) => i.naturalWidth);
    await p.screenshot({ path: path.join(OUT, 'tablet-pulpit-synced-image.png') });
    await p.keyboard.press('Escape');
    // 인쇄: 연구 노트 그림 (태블릿에서 받은 그림)
    await idb(tab, (db) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); st.get('settings').onsuccess = (e) => { const v = e.target.result?.value ?? {}; st.put({ key: 'settings', value: { ...v, viewMode: 'read' } }); }; tx.oncomplete = () => res(); }));
    await tab.reload();
    await tab.waitForSelector('.verse');
    await waitFig(tab, '[합성] 그림 노트 1', (f) => f.length === 2 && f.every((x) => x.nw > 0), '인쇄 전 그림');
    await tab.emulateMedia({ media: 'print' });
    const printed = await tab.evaluate((sel) => [...document.querySelectorAll(`${sel} figure img`)].map((i) => [i.naturalWidth, getComputedStyle(i).display]), ED('[합성] 그림 노트 1'));
    await tab.emulateMedia({ media: null });
    const pdf = await desk.pdf().catch(() => null);
    assert(nw === 360 && printed.length === 2 && printed.every(([w, d]) => w > 0 && d !== 'none'), JSON.stringify([nw, printed]));
    return `강단 보기 그림 ${nw}px · 인쇄 그림 ${printed.length}${pdf ? ` · PDF ${pdf.length}B` : ''}`;
  });

  await check('업로드와 삭제 경합 — 이 기기가 모르는 사이 클라우드가 삭제되면 서버가 늦게 온 그림 기록을 거절 · 파일도 되돌려 지움 · 부활 없음', async () => {
    // 휴대폰: 받아 본 마지막 판(seen)이 삭제 표시보다 오래된 상태에서 보낸다고 가정 (실제 경합을 결정적으로 재현)
    const st = await meta(phone, 'sync:state');
    const tok = (await meta(phone, 'sync:session')).access_token;
    await ctl('/__test/user?u=user-a');
    // 태블릿에서 클라우드 자료 삭제 (그림 포함 안내)
    await openSettings(tab);
    await tab.click('.sync-sec > .sync-more summary');
    await tab.click('.sync-sec > .sync-more button:has-text("클라우드 자료 삭제")');
    const warn = await tab.locator('.sync-warn:has-text("그림 파일")').innerText();
    await tab.locator('.sync-sec').screenshot({ path: path.join(OUT, 'tablet-wipe-images.png') });
    await tab.click('.sync-warn button:has-text("클라우드에서 삭제")');
    await tab.waitForSelector('.toast:has-text("그림 파일")');
    await tab.waitForSelector('.sync-sec button:has-text("Google 로 로그인")');
    await closeSettings(tab);
    assert(!(await objs()).length && !(await dump()).rows.some((r) => r.user_id === 'user-a' && r.kind !== 'meta'), 'wipe images');
    // 늦게 도착한 올리기: 파일은 들어갔지만 기록은 거절('gone')
    const late = await phone.evaluate(
      async ([base, tok, seen, b64, id]) => {
        const h = { apikey: 'test-anon', Authorization: `Bearer ${tok}` };
        await fetch(`${base}/storage/v1/object/bn-images/user-a/${id}`, { method: 'POST', headers: { ...h, 'Content-Type': 'image/png' }, body: new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]) });
        const r = await fetch(`${base}/rest/v1/rpc/bn_push`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ kind: 'image', id, base_rev: 0, deleted: false, data: { type: 'image/png', size: 1 }, device: 'x', seen }] }) });
        return (await r.json())[0].status;
      },
      [FAKE, tok, st.lastRev, P.b64, P.id],
    );
    assert(late === 'gone', late);
    // 휴대폰 앱의 다음 동기화: 삭제 표시를 보고 멈춤 → 아무것도 다시 올리지 않음 (남은 파일은 정리 대상)
    await phone.reload();
    await phone.waitForSelector('.verse');
    await openSettings(phone);
    if (!(await phone.locator('[data-testid="sync-wiped"]').count())) await phone.click('.sync-sec button:has-text("지금 동기화")').catch(() => {});
    await phone.waitForSelector('[data-testid="sync-wiped"]');
    await closeSettings(phone);
    await openSettings(desk);
    if (!(await desk.locator('[data-testid="sync-wiped"]').count())) await desk.click('.sync-sec button:has-text("지금 동기화")').catch(() => {});
    await desk.waitForSelector('[data-testid="sync-wiped"]');
    await closeSettings(desk);
    await new Promise((r) => setTimeout(r, 1500));
    const rows = (await dump()).rows.filter((r) => r.user_id === 'user-a' && r.kind !== 'meta');
    assert(!rows.length, `revived rows ${rows.map((r) => r.kind + r.id)}`);
    // 테스트가 직접 넣은 늦은 파일은 기록이 없으므로 앱이 보여 주지 않고, 다음 클라우드 삭제 · 정리에서 지워진다
    return `안내: ${warn.split('—')[1]?.slice(0, 30)}… · 늦은 기록 'gone' · 기록 부활 0`;
  });

  await check('삭제 뒤에도 모든 기기의 그림 원본 그대로 (바이트 · 개수) · 업그레이드 전 그림은 바뀌지 않음', async () => {
    for (const [k, p] of Object.entries({ desk, phone, tab })) {
      const m = await imgs(p);
      assert(m[P.id]?.sha === P0.sha, `${k} P changed`);
      assert(Object.values(m).every((x) => x.sha.startsWith(Object.keys(m).find((id) => m[id] === x))), `${k} id/sha mismatch`);
    }
    const d = await imgs(desk);
    assert(JSON.stringify({ ...d[P.id], sha: undefined }) === JSON.stringify({ ...P0, sha: undefined }), 'meta changed');
    return `컴퓨터 ${Object.keys(d).length} · 휴대폰 ${Object.keys(await imgs(phone)).length} · 태블릿 ${Object.keys(await imgs(tab)).length} 그림 그대로`;
  });

  await check('계정 바꾸기 — 다른 계정으로 합치면 그림 동기화는 다시 확인받고(꺼짐) 이전 계정 클라우드 목록은 지움 · 이전 계정 그림을 새 계정이 받지 않음', async () => {
    await login(desk, 'user-a');
    await settled(desk);
    await enableImages(desk);
    const sx = await meta(desk, 'sync:state');
    assert((await objs()).length >= 3, `reupload after relogin ${(await objs()).length} ${JSON.stringify(sx?.images)} lastSync ${sx?.lastSync} ${await dot(desk)} ${JSON.stringify(await meta(desk, 'sync:ifail'))} ${(await all(desk, 'studyNotes')).length} ${JSON.stringify({ ...desk.dbg, st: { images: desk.dbg?.st?.images, lastSync: desk.dbg?.st?.lastSync } })}`);
    await openSettings(desk);
    await desk.click('.sync-sec button:has-text("로그아웃")');
    await desk.locator('.sync-warn button:has-text("그대로 로그아웃")').click().catch(() => {});
    await desk.waitForSelector('.sync-sec button:has-text("Google 로 로그인")');
    await closeSettings(desk);
    await login(desk, 'user-b', false);
    await openSettings(desk);
    await desk.click('.sync-sec button:has-text("이 기기 자료를 새 계정과 합치기")');
    await closeSettings(desk);
    await settled(desk);
    const st = await meta(desk, 'sync:state');
    const idx = await idb(desk, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('sync:i:', 'sync:i:￿')); q.onsuccess = () => res(q.result.length); }));
    await openSettings(desk);
    const on = await desk.locator('[data-testid="sync-images"]').getAttribute('data-on');
    await closeSettings(desk);
    assert(!st.images && on === '0' && idx === 0 && !(await objs('user-b')).length, JSON.stringify({ images: st.images, on, idx }));
    assert((await imgs(desk))[P.id], 'local image lost');
    return '새 계정: 그림 동기화 꺼짐 · 클라우드 목록 0 · 그림 파일 0 · 기기 그림 그대로';
  });

  await check('서비스 워커 · 브라우저 캐시에 비공개 그림 응답이 남지 않음', async () => {
    const leaked = [];
    for (const p of [desk, phone, tab]) {
      leaked.push(
        ...(await p.evaluate(async () => {
          const out = [];
          for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (/\/storage\/v1\/|\/rest\/v1\//.test(r.url)) out.push(r.url);
          return out;
        })),
      );
    }
    assert(!leaked.length, leaked.slice(0, 3).join(' '));
    return '캐시 0건';
  });

  await check('동기화 기록에 그림 내용(Base64) 없음 · 기록 1MB 제한 그대로', async () => {
    const rows = (await dump()).rows;
    const big = rows.filter((r) => JSON.stringify(r.data ?? null).length > 1048576);
    const b64 = rows.filter((r) => /data:image|;base64,/.test(JSON.stringify(r.data ?? null)));
    assert(!big.length && !b64.length, `${big.length} ${b64.length}`);
    return `기록 ${rows.length}줄 검사`;
  });

  await check('휴대폰 설정 — 그림 동기화 칸 가로 넘침 없음 (스크린샷)', async () => {
    await login(phone, 'user-a');
    await settled(phone);
    await openSettings(phone);
    const w = await phone.evaluate(() => { const s = document.querySelector('.sheet'); return [s.scrollWidth, s.clientWidth]; });
    await phone.locator('.sync-sec').screenshot({ path: path.join(OUT, 'phone-images.png') });
    await closeSettings(phone);
    assert(w[0] <= w[1] + 1, JSON.stringify(w));
    return '시각 품질은 스크린샷으로 사람이 확인';
  });

  await check('외부 요청 0 (이 기기의 가짜 서버만) · 페이지 오류 0', async () => {
    assert(!external.length, external.slice(0, 3).join(' '));
    assert(!errors.length, errors.slice(0, 3).join(' | '));
  });

  await browser.close();
  server.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} passed`);
  process.exit(ok === results.length ? 0 : 1);
})();
