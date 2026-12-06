const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
require('./_noguide.cjs');
const url = new URL(process.env.APP_URL || 'http://localhost:8875/');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', (r) => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
    const p = await context.newPage();
    await p.goto(url.href);
    await p.waitForSelector('.verse');
    const result = await p.evaluate(async () => {
      const { getDB } = await import('/src/data/db.ts');
      const { restoreBackup, createBackup } = await import('/src/data/backup.ts');
      const { getIdea, getAllIdeaHeads } = await import('/src/ideas/store.ts');
      const db = await getDB();
      const file = (data) => new File([JSON.stringify(data)], 'fixture.json', { type: 'application/json' });
      const wrap = (fields = {}) => ({ format: 'bible-study-notes-backup', schemaVersion: 1, data: { underlines: [], notes: [], studyNotes: [], ...fields } });
      const t1 = '2026-01-01T00:00:00.000Z', t2 = '2026-01-02T00:00:00.000Z', t3 = '2026-01-03T00:00:00.000Z';
      const idea = (id, body, updatedAt = t1, rich) => ({ id, title: id, body, rich, updatedAt, createdAt: t1, tags: ['합성'], refs: [], links: [], translationId: 'krv' });
      const legacyId = '0'.repeat(32);
      const older = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=';
      await restoreBackup(file(wrap({
        ideas: [idea('legacy-image', '임의 ID 구형 자료', t1, `<figure data-bn-image="" data-img="${legacyId}"><img data-img="${legacyId}" alt="구형"></figure>`)],
        images: [{ id: legacyId, type: 'image/png', data: older, w: 1, h: 1 }],
      })));
      const backed = await createBackup();
      const image = backed.data.images[0];
      const matchesLegacy = image.id === legacyId && image.data === older;
      const attachmentSha = /^[a-f0-9]{64}$/.test(image.sha256);
      const damaged = { ...image, data: 'AAAA' + image.data.slice(4) };
      let checksumRejected = false;
      try { await restoreBackup(file(wrap({ images: [damaged], ideas: [idea('must-not-land', '손상 후 쓰기 금지')] }))); }
      catch (e) { checksumRejected = e.message.includes('첨부 파일이 손상'); }
      const unaffected = !(await getIdea('must-not-land')) && (await getIdea('legacy-image')).rich.includes(legacyId);
      const orphan = await restoreBackup(file(wrap({ library: { resources: [], sections: [], files: [
        { id: 'orphan', name: 'orphan.pdf', type: 'application/pdf', size: 1, hash: '', data: 'AA==', sha256: '0'.repeat(64) },
      ] } })));
      const orphanIgnored = orphan.added === 0 && !(await db.get('meta', 'libf:orphan'));

      const padded = Array.from({ length: 600 }, (_, i) => idea(`bulk-${i}`, '합성'));
      await restoreBackup(file(wrap({ ideas: [idea('dup', '최신 본문', t3), idea('dup', '같은 날짜', t3), ...padded, idea('dup', '이전 본문', t2)] })));
      const duplicateWinner = (await getIdea('dup')).body;
      const before = (await getAllIdeaHeads()).length;
      const put = IDBObjectStore.prototype.put;
      let injected = false;
      IDBObjectStore.prototype.put = function (value, key) {
        if (value?.key === 'ideab:late-532') {
          injected = true;
          this.transaction.abort();
          throw new DOMException('simulated storage failure', 'QuotaExceededError');
        }
        return put.call(this, value, key);
      };
      let failureReported = false;
      try { await restoreBackup(file(wrap({ ideas: Array.from({ length: 650 }, (_, i) => idea(`late-${i}`, '장애 시험')), }))); }
      catch (e) { failureReported = e.message.includes('자료는 바뀌지 않았습니다'); }
      finally { IDBObjectStore.prototype.put = put; }
      const rolledBack = (await getAllIdeaHeads()).length === before && !(await getIdea('late-1')) && !(await getIdea('late-532'));
      await restoreBackup(file(wrap({ ideas: [idea('retry', '장애 후 복원')] })));
      const readableAgain = (await getIdea('retry')).body === '장애 후 복원';
      return { matchesLegacy, attachmentSha, checksumRejected, unaffected, orphanIgnored, duplicateWinner, injected, failureReported, rolledBack, readableAgain, storedImage: Boolean(await db.get('meta', 'img:' + legacyId)) };
    });
    assert.deepEqual(result, { matchesLegacy: true, attachmentSha: true, checksumRejected: true, unaffected: true, orphanIgnored: true, duplicateWinner: '최신 본문', injected: true, failureReported: true, rolledBack: true, readableAgain: true, storedImage: true });
    const oversized = '1'.repeat(32);
    await p.evaluate(async (id) => {
      const { getDB } = await import('/src/data/db.ts');
      const bytes = new Uint8Array(2 * 1024 * 1024).fill(23);
      const blob = new Blob([bytes], { type: 'image/png' });
      await (await getDB()).put('meta', { key: 'img:' + id, value: { blob, type: blob.type, w: 1, h: 1, size: blob.size, kind: 'image' } });
    }, oversized);
    const pending = p.waitForEvent('download');
    await p.evaluate(async () => (await import('/src/data/backup.ts')).downloadBackup());
    const dumped = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
    const attachment = dumped.data.images.find(({ id }) => id === oversized);
    const bytes = Buffer.from(attachment.data, 'base64');
    assert.equal(bytes.length, 2 * 1024 * 1024);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), attachment.sha256);
    console.log('PASS v1 random image ID / corrupted attachment rejected / duplicate dates / late failure atomic rollback / retry / attachment bigger than a JSON chunk');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
