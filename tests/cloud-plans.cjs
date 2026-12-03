const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
const fake = require('./sync-fake-server.cjs');
require('./_noguide.cjs');

const url = new URL(process.env.APP_URL || 'http://127.0.0.1:4180/biblenote/');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const api = 'http://localhost:54321';
const plans = {
  'user-a': { plan: 'PREMIUM' },
  'user-b': { plan: 'FREE' },
  'user-admin': { plan: 'FREE', is_admin: true },
};
const getCalls = () => fetch(api + '/__test/dump').then((r) => r.json());
const expiry = (hours) => new Date(Date.now() + hours * 3600000).toISOString();
const localFormDate = (hours) => {
  const d = new Date(expiry(hours));
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const openSettings = (page) => page.getByRole('button', { name: '설정', exact: true }).click();
const closeSettings = (page) => page.locator('.sheet-head').getByRole('button', { name: '닫기' }).click();

async function login(browser, user) {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(new URL('?sync=preview', url).href);
  await page.locator('.verse').first().waitFor();
  await fetch(api + '/__test/user?u=' + user);
  await openSettings(page);
  await page.getByRole('button', { name: 'Google 로 로그인' }).click();
  await page.locator('.verse').first().waitFor();
  await page.waitForFunction(() => !location.search.includes('code=') && !!document.querySelector('[data-testid="sync-dot"]'));
  await openSettings(page);
  await page.getByTestId('cloud-access').waitFor();
  return { context, page };
}

async function addStudy(page, title) {
  await page.evaluate((title) => new Promise((resolve, reject) => {
    const request = indexedDB.open('bible-study-notes');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('studyNotes', 'readwrite');
      const now = new Date().toISOString();
      tx.objectStore('studyNotes').put({
        id: 'plan-study', title, body: 'synthetic local data', order: 0, chapterKey: 'krv:GEN:1',
        translationId: 'krv', book: 'GEN', chapter: 1, createdAt: now, updatedAt: now,
      });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), title);
}
const section = (page) => page.locator('.sync-sec');
const state = (page, name) => page.locator(`.sync-sec[data-sync-status="${name}"]`).waitFor();
const samplePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');
const sampleId = createHash('sha256').update(samplePng).digest('hex').slice(0, 32);

async function seedFakeImage(page) {
  const token = await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('bible-study-notes');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const entry = db.transaction('meta').objectStore('meta').get('sync:session');
      entry.onsuccess = () => { db.close(); resolve(entry.result.value.access_token); };
    };
  }));
  const response = await fetch(`${api}/storage/v1/object/bn-images/user-a/${sampleId}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/png' }, body: samplePng,
  });
  assert.ok(response.ok);
}

async function main() {
  const server = await fake.start(54321, plans);
  const browser = await chromium.launch();
  try {
    const { page: a, context } = await login(browser, 'user-a');
    assert.equal((await getCalls()).calls.push, 0);
    await addStudy(a, 'cloud-research');
    await a.getByTestId('sync-start').click();
    await state(a, 'synced');
    assert.equal((await getCalls()).rows.find((row) => row.kind === 'study').data.title, 'cloud-research');
    await seedFakeImage(a);
    console.log('PASS existing owner Google login, consent and initial sync');

    plans['user-a'].ends_at = expiry(-1);
    await addStudy(a, 'offline-local-edit');
    await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    if (!(await a.evaluate(() => !!navigator.serviceWorker.controller))) {
      await a.reload();
      await a.locator('.verse').first().waitFor();
    }
    await context.setOffline(true);
    await a.reload();
    await a.locator('.verse').first().waitFor();
    await context.setOffline(false);
    await openSettings(a);
    await state(a, 'read-only');
    await a.getByTestId('cloud-access').getByText('EXPIRED', { exact: true }).waitFor();
    assert.equal(await section(a).getByRole('button', { name: '지금 동기화' }).isDisabled(), true);
    const before = (await getCalls()).calls.push;
    const [download] = await Promise.all([
      a.waitForEvent('download'),
      a.getByRole('button', { name: '클라우드 연구 백업 내려받기' }).click(),
    ]);
    const backup = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    assert.equal(backup.format, 'bible-study-notes-backup');
    assert.equal(backup.data.studyNotes[0].title, 'cloud-research');
    await a.getByRole('button', { name: '클라우드 그림 목록' }).click();
    const [image] = await Promise.all([
      a.waitForEvent('download'),
      a.getByRole('button', { name: new RegExp(sampleId.slice(0, 12)) }).click(),
    ]);
    assert.deepEqual(await fs.readFile(await image.path()), samplePng);
    assert.equal((await getCalls()).calls.push, before);
    console.log('PASS expiry, offline restart, read-only export, local changes not uploaded');

    const { page: b } = await login(browser, 'user-b');
    await state(b, 'read-only');
    assert.equal(await b.getByText('클라우드 관리', { exact: true }).count(), 0);
    const [bDownload] = await Promise.all([
      b.waitForEvent('download'),
      b.getByRole('button', { name: '클라우드 연구 백업 내려받기' }).click(),
    ]);
    assert.deepEqual(JSON.parse(await fs.readFile(await bDownload.path(), 'utf8')).data.studyNotes, []);
    await b.getByRole('button', { name: '클라우드 그림 목록' }).click();
    await b.getByText('클라우드에 저장된 그림이 없습니다.').waitFor();
    console.log('PASS second account sees only its own cloud data');

    const { page: admin } = await login(browser, 'user-admin');
    await state(admin, 'read-only');
    await admin.getByText('클라우드 관리', { exact: true }).click();
    await admin.getByText(/프로젝트 연구 데이터/).waitFor();
    assert.equal(await admin.getByText('cloud-research', { exact: true }).count(), 0);
    await admin.getByLabel('Google 이메일').fill('trial@example.test');
    await admin.getByLabel('초대 기한 (현지 시각)').fill(localFormDate(24));
    await admin.getByRole('button', { name: '초대 등록' }).click();
    await admin.getByRole('list', { name: '대기 중인 초대' }).getByText(/trial@example.test/).waitFor();
    await admin.getByLabel('이용 권한 관리 대상').selectOption('user-a');
    await admin.locator('select[name="plan"]').selectOption('TRIAL');
    await admin.getByLabel('이용 기한 (현지 시각)', { exact: true }).fill(localFormDate(24));
    await admin.getByLabel('그림 하나당 한도 (MiB)').fill('2');
    await admin.getByRole('button', { name: '이용 권한 저장' }).click();
    await admin.waitForFunction(() => document.querySelector('select option[value="user-a"]')?.textContent.includes('TRIAL'));
    assert.equal(plans['user-a'].file_limit, 2 * 1024 * 1024);
    await a.getByRole('button', { name: '이용 상태 새로고침' }).click();
    await a.getByTestId('cloud-access').getByText('TRIAL', { exact: true }).waitFor();
    await a.getByRole('button', { name: '지금 동기화' }).click();
    await state(a, 'synced');
    assert.equal((await getCalls()).rows.find((row) => row.kind === 'study').data.title, 'offline-local-edit');
    await closeSettings(a);
    console.log('PASS independent admin approval/options, renewal and unsent local changes sync');
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
