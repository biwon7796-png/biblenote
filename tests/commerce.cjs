/* 이용권 결제 — 실제 브라우저(Chromium) E2E. 로컬 PostgreSQL + 로컬 결제 함수(MockProvider)만 사용, 실제 결제 없음.
 * 준비: 앱을 VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=test-anon 로 빌드해 APP_URL 로 띄운다.
 * 실행: BN_TEST_DATABASE_URL=postgres://postgres:pg@127.0.0.1:5432/<빈 DB> APP_URL=http://127.0.0.1:4180/biblenote/ node tests/commerce.cjs
 * 스크린샷: BN_SHOTS=<폴더> 일 때만 (합성 시험 데이터만 화면에 있음)
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { Client } = require('pg');
const { chromium, devices } = require('playwright');
const { setup, ids } = require('./commerce-stack.cjs');
const { start } = require('./commerce-local-server.cjs');
require('./_noguide.cjs');

const url = new URL(process.env.APP_URL || 'http://127.0.0.1:4180/biblenote/');
const dbUrl = process.env.BN_TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5432/bn_commerce_ui';
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && ['localhost', '127.0.0.1'].includes(new URL(dbUrl).hostname));
const shots = process.env.BN_SHOTS;
const api = 'http://localhost:54321';
const openSettings = (page) => page.getByRole('button', { name: '설정', exact: true }).click();
const state = (page, name) => page.locator(`.sync-sec[data-sync-status="${name}"]`).waitFor();
const shot = async (page, name, locator) => { if (shots) await (locator ?? page).screenshot({ path: path.join(shots, name + '.png') }); };

async function login(browser, user, { pay = true, mobile = false } = {}) {
  const context = await browser.newContext(mobile ? { ...devices['iPhone 13'], acceptDownloads: true } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  await page.goto(new URL(pay ? '?sync=preview&pay=preview' : '?sync=preview', url).href);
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
      tx.objectStore('studyNotes').put({ id: 'pay-study', title, body: 'synthetic', order: 0, chapterKey: 'krv:GEN:1', translationId: 'krv', book: 'GEN', chapter: 1, createdAt: now, updatedAt: now });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), title);
}

async function main() {
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  await setup(db);
  await db.query('insert into bn_private.admins(user_id) values ($1)', [ids.admin]);
  const stack = await start({ dbUrl, port: 54321, ids });
  const browser = await chromium.launch();
  try {
    // 1. 기본 상태: 결제 꺼짐 · 가격 미정 · 구매 불가
    const { page: off, context: offCtx } = await login(browser, 'buyer');
    const commerceOff = off.getByTestId('commerce');
    await commerceOff.getByText('결제 준비 중', { exact: false }).waitFor();
    assert.equal(await commerceOff.getByText('가격 미정').count(), 2);
    const sale = commerceOff.getByRole('button', { name: '판매 전' });
    assert.equal(await sale.count(), 2);
    assert.equal(await sale.first().isDisabled(), true);
    await shot(off, 'commerce-disabled', commerceOff);
    await offCtx.close();
    console.log('PASS 기본: 결제 준비 중 · 가격 미정 · 구매 버튼 꺼짐');

    // 검증용 설정 (로컬 DB 에서만)
    await db.query("update bn_private.pay_settings set mode = 'mock'");
    await db.query("update bn_private.plans set price_krw = 4900, on_sale = true where code = 'premium_30'");

    // 2. 결제 미리보기 표시 안 함 → 기존 화면 그대로
    const { page: plain, context: plainCtx } = await login(browser, 'buyer', { pay: false });
    await state(plain, 'read-only');
    assert.equal(await plain.getByTestId('commerce').count(), 0);
    await plainCtx.close();
    console.log('PASS 미리보기 표시가 없으면 이용권 화면 없음 (기존 동기화 화면 그대로)');

    // 3. 무료 계정 → 시험 결제 → PREMIUM → 동기화 쓰기
    const { page, context } = await login(browser, 'buyer');
    await state(page, 'read-only');
    const commerce = page.getByTestId('commerce');
    await commerce.getByText('시험 결제 모드', { exact: false }).waitFor();
    await page.getByTestId('cloud-access').getByText('FREE', { exact: true }).waitFor();
    await commerce.locator('[data-plan="premium_30"]').getByText('4,900원').waitFor();
    await shot(page, 'commerce-plans', commerce);
    await commerce.getByRole('button', { name: '시험 결제로 구매' }).click();
    const checkout = page.getByTestId('checkout');
    await checkout.getByText('시험 결제 — 실제 결제 아님').waitFor();
    await checkout.getByText('4,900원').waitFor();
    await shot(page, 'commerce-checkout', commerce);
    await checkout.getByRole('button', { name: '시험 결제 승인' }).click();
    await page.getByTestId('pay-result').getByText('시험 결제 완료', { exact: false }).waitFor();
    await page.getByTestId('cloud-access').getByText('PREMIUM', { exact: true }).waitFor();
    await shot(page, 'commerce-paid', commerce);
    const paidRow = await db.query("select status, amount, payment_key like 'mock_%' mock from bn_private.payment_orders where user_id = $1", [ids.buyer]);
    assert.deepEqual(paidRow.rows, [{ status: 'PAID', amount: 4900, mock: true }]);
    await addStudy(page, 'paid-sync-note');
    await page.getByTestId('sync-start').click();
    await state(page, 'synced');
    const synced = await db.query("select data->>'title' t from public.bn_records where user_id = $1 and kind = 'study'", [ids.buyer]);
    assert.equal(synced.rows[0]?.t, 'paid-sync-note');
    console.log('PASS 무료 → 시험 결제 → PREMIUM → 실제 DB 로 동기화 (권한은 서버가 부여)');

    // 4. 결제 실패 (결제창 취소) → 결제 내역
    await commerce.getByRole('button', { name: '시험 결제로 구매' }).click();
    await checkout.getByRole('button', { name: '결제 취소' }).click();
    await page.getByTestId('pay-result').getByText('결제하지 않았습니다', { exact: false }).waitFor();
    await commerce.getByText('결제 내역', { exact: true }).click();
    const history = commerce.getByRole('list', { name: '결제 내역' });
    await history.locator('li[data-status="FAILED"]').waitFor();
    await history.locator('li[data-status="PAID"]').waitFor();
    assert.equal(await history.locator('li').count(), 2);
    console.log('PASS 결제 실패 표시 · 결제 내역 (완료 1 · 실패 1)');

    // 5. 화면 변조: 브라우저에서 금액을 바꿔 승인 요청해도 서버가 거절
    const tampered = await page.evaluate(async () => {
      const req = indexedDB.open('bible-study-notes');
      const token = await new Promise((resolve) => { req.onsuccess = () => { const g = req.result.transaction('meta').objectStore('meta').get('sync:session'); g.onsuccess = () => resolve(g.result.value.access_token); }; });
      const h = { Authorization: 'Bearer ' + token, apikey: 'test-anon', 'Content-Type': 'application/json' };
      const order = await (await fetch('http://localhost:54321/rest/v1/rpc/bn_pay_create_order', { method: 'POST', headers: h, body: JSON.stringify({ plan_code: 'premium_30', idem_key: 'browser-tamper-1' }) })).json();
      const auth = await (await fetch('http://localhost:54321/functions/v1/payments/mock/authorize', { method: 'POST', headers: h, body: JSON.stringify({ orderId: order.order_no, amount: 1, outcome: 'success' }) })).json();
      const r = await fetch('http://localhost:54321/functions/v1/payments/confirm', { method: 'POST', headers: h, body: JSON.stringify(auth) });
      return { status: r.status, body: await r.json() };
    });
    assert.equal(tampered.status, 409);
    assert.equal(tampered.body.error, 'bn_amount_mismatch');
    console.log('PASS 브라우저에서 금액 1원으로 변조 → 서버 거절');

    // 6. 모바일 390 — 가로 넘침 없음
    const { page: phone, context: phoneCtx } = await login(browser, 'other', { mobile: true });
    const phoneCommerce = phone.getByTestId('commerce');
    await phoneCommerce.getByText('4,900원').waitFor();
    const overflow = await phone.evaluate(() => {
      const sheet = document.querySelector('[data-testid="commerce"]');
      const r = sheet.getBoundingClientRect();
      return { doc: document.documentElement.scrollWidth > innerWidth + 1, right: r.right > innerWidth + 1, width: innerWidth };
    });
    assert.deepEqual(overflow, { doc: false, right: false, width: 390 });
    await phoneCommerce.getByRole('button', { name: '시험 결제로 구매' }).click();
    await phone.getByTestId('checkout').getByText('시험 결제 — 실제 결제 아님').waitFor();
    await phone.getByTestId('checkout').scrollIntoViewIfNeeded();
    await shot(phone, 'commerce-mobile-390');
    await phone.getByTestId('checkout').getByRole('button', { name: '결제 취소' }).click();
    await phone.getByTestId('pay-result').waitFor();
    await phoneCtx.close();
    console.log('PASS 모바일 390 표시 · 가로 넘침 없음 · 시험 결제창');

    // 7. 관리자 결제 관리 → 환불 → 구매자 권한 회수 (노트 내용 노출 없음)
    const { page: admin, context: adminCtx } = await login(browser, 'admin');
    await admin.getByTestId('pay-admin').getByText('결제 관리', { exact: true }).click();
    const recent = admin.getByRole('list', { name: '최근 주문' });
    await recent.locator('li[data-status="PAID"]').waitFor();
    assert.equal(await admin.getByText('paid-sync-note').count(), 0, '관리 화면에 연구 노트 없음');
    await shot(admin, 'commerce-admin', admin.getByTestId('pay-admin'));
    await recent.locator('li[data-status="PAID"]').getByRole('button', { name: '환불' }).click();
    await recent.locator('li[data-status="REFUNDED"]').waitFor();
    await adminCtx.close();
    await page.getByRole('button', { name: '이용 상태 새로고침' }).click();
    await page.getByTestId('cloud-access').getByText('EXPIRED', { exact: true }).waitFor();
    await state(page, 'read-only');
    assert.equal(await page.locator('.sync-sec').getByRole('button', { name: '지금 동기화' }).isDisabled(), true);
    const kept = await db.query("select count(*)::int n from public.bn_records where user_id = $1 and kind = 'study'", [ids.buyer]);
    assert.equal(kept.rows[0].n, 1, '환불 후에도 클라우드 자료 보존 (읽기 전용)');
    await context.close();
    console.log('PASS 관리자 환불 → 구매자 만료 · 읽기 전용 · 클라우드 자료 보존 · 관리 화면에 노트 없음');
  } finally {
    await browser.close();
    await stack.close();
    await db.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
