/* Chromium with a fresh profile per data set. Run against a loopback Vite dev server. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
require('./_noguide.cjs');

const app = new URL(process.env.APP_URL || 'http://localhost:8875/');
assert.ok(['127.0.0.1', 'localhost'].includes(app.hostname));
const sizes = (process.env.BINDER_COUNTS || '10000,50000,100000').split(',').map(Number);
const out = path.resolve(process.env.BINDER_RESULTS || '.test-output/binder-scale.json');
const picture = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=';

async function open(browser) {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
  await context.route('**/*', (r) => new URL(r.request().url()).origin === app.origin ? r.continue() : r.abort());
  const page = await context.newPage();
  await page.goto(app.href);
  await page.waitForSelector('.verse');
  return page;
}

async function seed(page, count) {
  return page.evaluate(async ({ count, picture }) => {
    const { getDB } = await import('/src/data/db.ts');
    const db = await getDB();
    const bytes = Uint8Array.from(atob(picture), x => x.charCodeAt(0));
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('');
    const imageId = digest.slice(0, 32);
    const date = '2026-02-01T00:00:00.000Z';
    for (let start = 0; start < count; start += 500) {
      const tx = db.transaction('meta', 'readwrite');
      const requests = [];
      for (let k = start; k < Math.min(start + 500, count); k++) {
        const id = 'scale-' + String(k).padStart(6, '0');
        const body = '합성 텍스트로 복원 전후 자료와 검색 결과가 일치하는지 확인합니다. '.repeat(4) + (k === count - 1 ? 'needle-tail' : '');
        const rich = k === count - 1 ? `<figure data-bn-image="" data-img="${imageId}" data-align="center" data-w="1" data-h="1"><img data-img="${imageId}" alt="시험 그림" width="1" height="1"></figure>` : undefined;
        requests.push(tx.store.put({ key: 'idea:' + id, value: { id, title: '합성 아이디어 ' + k, tags: ['scale-fixture'], refs: [], links: [], snippet: body.slice(0, 160), chars: body.length, translationId: 'krv', createdAt: date, updatedAt: date } }));
        requests.push(tx.store.put({ key: 'ideab:' + id, value: { id, body, rich } }));
      }
      await Promise.all([...requests, tx.done]);
    }
    await db.put('meta', { key: 'img:' + imageId, value: { blob: new Blob([bytes], { type: 'image/png' }), type: 'image/png', w: 1, h: 1, pw: 1, ph: 1, size: bytes.length, kind: 'image' } });
    return { imageId, digest };
  }, { count, picture });
}

async function restore(page, filePath) {
  await page.locator('#binder-scale-file').setInputFiles(filePath);
  return page.evaluate(async () => {
    const { restoreBackup } = await import('/src/data/backup.ts');
    const start = performance.now();
    const result = await restoreBackup(document.querySelector('#binder-scale-file').files[0]);
    return { ...result, ms: Math.round(performance.now() - start) };
  });
}

async function run(browser, n) {
  const source = await open(browser);
  const target = await open(browser);
  try {
    const fixture = await seed(source, n);
    console.error(`${n}: seeded`);
    const searchMs = await source.evaluate(async () => {
      const { searchBodies } = await import('/src/ideas/store.ts');
      const start = performance.now();
      if ((await searchBodies(['needle-tail'])).size !== 1) throw new Error('unexpected search results');
      return Math.round(performance.now() - start);
    });
    const start = Date.now();
    const request = source.waitForEvent('download', { timeout: 240000 });
    await source.evaluate(async () => (await import('/src/data/backup.ts')).downloadBackup(true, true));
    const file = await (await request).path();
    const bytes = (await fs.stat(file)).size;
    const backupMs = Date.now() - start;
    console.error(`${n}: backed up ${bytes} bytes`);
    await target.evaluate(() => {
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'binder-scale-file';
      document.body.append(input);
    });
    const first = await restore(target, file);
    console.error(`${n}: restored in ${first.ms}ms`);
    assert.equal(first.added, n);
    assert.equal(first.images, 1);
    const actual = await target.evaluate(async ({ imageId }) => {
      const { getDB } = await import('/src/data/db.ts');
      const { getIdea, searchBodies } = await import('/src/ideas/store.ts');
      const db = await getDB();
      const hit = (await searchBodies(['needle-tail'])).values().next().value;
      const note = await getIdea(hit);
      const image = (await db.get('meta', 'img:' + imageId)).value;
      const hash = await crypto.subtle.digest('SHA-256', await image.blob.arrayBuffer());
      return { hit, ref: note.rich.includes(imageId), digest: Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('') };
    }, fixture);
    assert.deepEqual(actual, { hit: 'scale-' + String(n - 1).padStart(6, '0'), ref: true, digest: fixture.digest });
    if (process.env.BINDER_REPLAY === '1') {
      const replay = await restore(target, file);
      assert.equal(replay.kept, n);
      assert.equal(replay.added + replay.updated + replay.images, 0);
    }
    return { count: n, searchMs, backupMs, bytes, restoreMs: first.ms, imageRoundtrip: true, replay: process.env.BINDER_REPLAY === '1' };
  } finally {
    await Promise.all([source.context().close(), target.context().close()]);
  }
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  await fs.mkdir(path.dirname(out), { recursive: true });
  try {
    for (const n of sizes) {
      const result = await run(browser, n);
      results.push(result);
      console.log(JSON.stringify(result));
      await fs.writeFile(out, JSON.stringify(results, null, 2) + '\n');
    }
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
