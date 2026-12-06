// 서비스 워커 업데이트 · 데이터 보존 검증 (두 단계, 같은 격리 프로필 사용)
//
//   1) 이전 버전을 띄운 상태에서:  APP_URL=… node tests/sw-update.cjs before <작업폴더>
//      → 이전 진입 번들 이름 · IndexedDB 전체 스냅숏을 <작업폴더>/before.json 에 남긴다.
//   2) 같은 주소에 새 버전을 띄운 뒤: APP_URL=… node tests/sw-update.cjs after <작업폴더>
//      → 새 서비스 워커 활성화, 새 진입 번들로 전환, 이전 "진입" 번들이 캐시에서 빠졌는지,
//        IndexedDB 기록이 한 글자도 바뀌지 않았는지, 오프라인으로 다시 열리는지 확인한다.
//
// 이전 스크립트와 달라진 점
//  - 새 번들 이름을 손으로 적지 않는다: 서버의 index.html 에서 진입 번들 이름을 읽는다.
//  - 이전 번들 판정은 "assets/index-*.js 아무거나"가 아니라 before 단계에서 기록한 진입 번들 이름 하나로 한다.
//    (지연 로딩 조각도 index-*.js 이름을 가지므로 예전 정규식은 새 버전 조각까지 "이전 번들"로 셌다.)
//  - 브라우저가 20초 안에 sw.js 를 다시 확인하지 않으면 registration.update() 로 재방문 확인을 재현하고 그 사실을 기록한다.
//  - 사용자 데이터는 읽기만 한다 (삭제·초기화 없음).
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const [, , PHASE, DIR] = process.argv;
const U = process.env.APP_URL || 'http://localhost:4173/biblenote/';
if (!['before', 'after'].includes(PHASE) || !DIR) {
  console.error('사용법: node tests/sw-update.cjs before|after <작업폴더>');
  process.exit(2);
}
fs.mkdirSync(DIR, { recursive: true });
const res = [];
const ok = (name, cond, detail = '') => { res.push({ name, ok: !!cond, detail }); console.log(`${cond ? '  ✓' : '  ✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const STORES = ['underlines', 'notes', 'studyNotes', 'meta'];

const snapshot = (p) => p.evaluate((STORES) => new Promise((resolve, reject) => {
  const r = indexedDB.open('bible-study-notes');
  r.onerror = () => reject(r.error);
  r.onsuccess = () => {
    const db = r.result;
    const out = { version: db.version, stores: [...db.objectStoreNames] };
    const tx = db.transaction(STORES);
    for (const s of STORES) tx.objectStore(s).getAll().onsuccess = (e) => (out[s] = e.target.result);
    tx.onabort = () => { db.close(); reject(tx.error); };
    tx.oncomplete = async () => {
      db.close();
      try {
        for (const row of out.meta) {
          const blob = row.value?.blob;
          if (!(blob instanceof Blob)) continue;
          const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
          row.value.blob = { size: blob.size, sha256: Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') };
        }
        resolve(out);
      } catch (error) {
        reject(error);
      }
    };
  };
}), STORES);
const keyOf = (x) => String(x.id ?? x.key);
const norm = (a) => JSON.stringify([...(a ?? [])].sort((x, y) => keyOf(x).localeCompare(keyOf(y))));
const entryOf = (html) => (html.match(/<script[^>]+src="[^"]*\/(index-[^"/]+\.js)"/) || [])[1] || '';

(async () => {
  const ctx = await chromium.launchPersistentContext(path.join(DIR, 'profile'), { viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(20000);
  const p = ctx.pages()[0] ?? (await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  const loaded = () => p.evaluate(() => ([...document.scripts].map((s) => s.src).find((s) => /\/index-[^/]+\.js/.test(s)) ?? '').split('/').pop());
  const t0 = Date.now();
  const secs = () => Math.round((Date.now() - t0) / 1000) + 's';

  await p.goto(U, { timeout: 180000 });
  await p.waitForSelector('.verse', { timeout: 180000 });
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });

  if (PHASE === 'before') {
    const withImage = process.env.SW_BINDER_STAGE5 === '1';
    if (process.env.SW_BINDER_STAGE4 === '1' || withImage) {
      await p.evaluate((withImage) => new Promise((resolve, reject) => {
        const req = indexedDB.open('bible-study-notes');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['studyNotes', 'meta'], 'readwrite');
          const date = '2026-12-06T00:00:00Z';
          const id = 'stage4-pwa-idea';
          const body = '[합성] 이전 버전에서 보관한 아이디어';
          const timestamps = { createdAt: date, updatedAt: date };
          const refs = [{ book: 'GEN', chapter: 22, verse: 1 }];
          tx.objectStore('studyNotes').put({ id: 'stage4-pwa-study', title: '[합성] 연구 노트', translationId: 'krv', chapterKey: 'krv:GEN:22', book: 'GEN', chapter: 22, body, refs, tags: ['PWA'], order: 0, ...timestamps });
          tx.objectStore('meta').put({ key: `idea:${id}`, value: { id, title: '[합성] 아이디어 노트', source: '합성 출처', translationId: 'krv', tags: ['PWA'], links: [], refs, snippet: body, chars: body.length, ...timestamps } });
          const imageId = '1234567890abcdef1234567890abcdef';
          const imageRef = withImage ? `<figure data-bn-image="" data-img="${imageId}"><img data-img="${imageId}"></figure>` : '';
          tx.objectStore('meta').put({ key: `ideab:${id}`, value: { id, body, rich: `<p>${body}</p>${imageRef}` } });
          if (withImage) {
            const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=';
            const blob = new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' });
            tx.objectStore('meta').put({ key: `img:${imageId}`, value: { blob, w: 1, h: 1, type: blob.type } });
          }
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      }), withImage);
    }
    const entry = await loaded();
    // 사전 캐시가 끝날 때까지 (진입 번들이 캐시에 들어갈 때까지) 기다린다
    await p.waitForFunction(async (entry) => {
      for (const k of await caches.keys()) for (const q of await (await caches.open(k)).keys()) if (q.url.endsWith(entry)) return true;
      return false;
    }, entry, { timeout: 120000, polling: 1000 });
    const snap = await snapshot(p);
    fs.writeFileSync(path.join(DIR, 'before.json'), JSON.stringify({ entry, url: U, snap }, null, 1));
    ok('이전 버전 진입 번들 기록 · 사전 캐시 완료', !!entry, entry);
    ok('IndexedDB 스냅숏', snap.version >= 1, `v${snap.version} · ${STORES.map((s) => `${s} ${snap[s].length}`).join(' · ')}`);
  } else {
    const before = JSON.parse(fs.readFileSync(path.join(DIR, 'before.json'), 'utf8'));
    const served = entryOf(await (await ctx.request.get(U, { headers: { 'cache-control': 'no-cache' } })).text());
    const first = await loaded();
    console.log(`이전 진입 번들 ${before.entry} · 서버의 새 진입 번들 ${served} · 처음 열린 번들 ${first}`);
    ok('서버가 새 버전을 내놓음 (진입 번들 이름이 바뀜)', served && served !== before.entry, served);

    const state = () => p.evaluate(async ({ NEW, OLD }) => {
      const r = await navigator.serviceWorker.getRegistration();
      let hasNew = false, hasOld = false;
      for (const k of await caches.keys()) for (const q of await (await caches.open(k)).keys()) {
        if (q.url.endsWith('/' + NEW)) hasNew = true;
        if (q.url.endsWith('/' + OLD)) hasOld = true;
      }
      return { active: r?.active?.state ?? null, installing: r?.installing?.state ?? null, waiting: r?.waiting?.state ?? null, hasNew, hasOld };
    }, { NEW: served, OLD: before.entry });
    let s = await state();
    let forced = false;
    while (!(s.active === 'activated' && !s.installing && !s.waiting && s.hasNew && !s.hasOld) && Date.now() - t0 < 180000) {
      await p.waitForTimeout(2000);
      if (!forced && Date.now() - t0 > 20000 && !s.hasNew) {
        forced = true;
        console.log(`  · ${secs()} 동안 브라우저가 업데이트 확인을 하지 않음 → registration.update() 로 재방문 확인 재현`);
        await p.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
      }
      s = await state();
    }
    ok('새 서비스 워커 활성화 · 새 진입 번들 사전 캐시', s.active === 'activated' && !s.waiting && s.hasNew, `${secs()} ${JSON.stringify(s)}${forced ? ' (update() 사용)' : ''}`);
    ok('이전 진입 번들이 캐시에서 빠짐 (지연 로딩 조각은 판정에서 제외)', !s.hasOld, before.entry);
    await p.reload();
    await p.waitForSelector('.verse');
    const cur = await loaded();
    const ctl = await p.evaluate(() => !!navigator.serviceWorker.controller);
    ok('다시 열면 새 버전 · 서비스 워커가 페이지를 제어', cur === served && ctl, cur);

    await p.waitForTimeout(800);
    const snap = await snapshot(p);
    ok('IndexedDB 버전·저장소 그대로', snap.version === before.snap.version && JSON.stringify(snap.stores) === JSON.stringify(before.snap.stores), `v${before.snap.version} → v${snap.version}`);
    for (const st of STORES) ok(`${st} 기록 완전 일치`, norm(snap[st]) === norm(before.snap[st]), `${before.snap[st].length} → ${snap[st].length}`);

    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('.verse', { timeout: 30000 });
    const off = await loaded();
    await ctx.setOffline(false);
    ok('오프라인에서 새 버전으로 열림', off === served, off);
    ok('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  }
  await ctx.close();
  fs.writeFileSync(path.join(DIR, `${PHASE}-results.json`), JSON.stringify(res, null, 1));
  const n = res.filter((r) => r.ok).length;
  console.log(`${n}/${res.length} 통과`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
