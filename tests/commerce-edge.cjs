/* 결제 Edge Function (supabase/functions/payments/core.ts) 을 실제 로컬 DB 와 함께 HTTP 로 시험한다.
 * 외부 PG 접속 없음 (MockProvider · Toss 는 가짜 fetch 로 요청 모양만 확인).
 * 실행: BN_TEST_DATABASE_URL=postgres://postgres:pg@127.0.0.1:5432/<빈 DB> node tests/commerce-edge.cjs
 */
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { setup, ids } = require('./commerce-stack.cjs');
const { start } = require('./commerce-local-server.cjs');

const dbUrl = process.env.BN_TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5432/bn_commerce_edge';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(dbUrl).hostname));
const PORT = 54331;
const base = `http://localhost:${PORT}`;

async function main() {
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  await setup(db);
  await db.query("update bn_private.pay_settings set mode = 'mock'");
  await db.query("update bn_private.plans set price_krw = 4900, on_sale = true where code = 'premium_30'");
  await db.query('insert into bn_private.admins(user_id) values ($1)', [ids.admin]);
  const stack = await start({ dbUrl, port: PORT, ids, origins: ['http://127.0.0.1:4180'] });
  const { signWebhook } = await import('../supabase/functions/payments/providers.ts');
  const tok = { buyer: stack.tokenFor('buyer'), other: stack.tokenFor('other'), admin: stack.tokenFor('admin') };
  const post = async (path, body, token, headers = {}) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
  };
  const rpc = (fn, args, token) => post('/rest/v1/rpc/' + fn, args, token);
  const pay = (path, body, token) => post('/functions/v1/payments' + path, body, token);
  const status = async (token) => (await rpc('bn_cloud_status', {}, token)).body;
  const newOrder = async (token, key) => (await rpc('bn_pay_create_order', { plan_code: 'premium_30', idem_key: key }, token)).body;
  const authorize = async (token, order, amount = order.amount, outcome = 'success') => (await pay('/mock/authorize', { orderId: order.order_no, amount, outcome }, token)).body;
  const webhook = async (event, { time = new Date().toISOString(), secret = stack.mockSecret, raw } = {}) => {
    const body = raw ?? JSON.stringify(event);
    return post('/functions/v1/payments/webhook', body, null, {
      'bn-mock-webhook-transmission-time': time,
      'bn-mock-webhook-signature': await signWebhook(secret, body, time),
    });
  };

  try {
    // 인증 · CORS
    assert.equal((await pay('/confirm', {}, null)).status, 401);
    assert.equal((await pay('/confirm', {}, 'forged-token')).status, 401);
    const pre = await fetch(base + '/functions/v1/payments/confirm', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.equal(pre.status, 204);
    const evilCors = (await stack.handler(new Request('http://x/functions/v1/payments/confirm', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }))).headers.get('access-control-allow-origin');
    assert.equal(evilCors, null, '허용하지 않은 출처에 CORS 허용 없음');
    const goodCors = (await stack.handler(new Request('http://x/functions/v1/payments/confirm', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:4180' } }))).headers.get('access-control-allow-origin');
    assert.equal(goodCors, 'http://127.0.0.1:4180');
    console.log('PASS 로그인 없는 요청 · 위조 토큰 거절 · CORS 허용 출처만');

    // 정상 결제
    const o1 = await newOrder(tok.buyer, 'edge-normal-1');
    const a1 = await authorize(tok.buyer, o1);
    assert.match(a1.paymentKey, /^mock_/);
    const c1 = await pay('/confirm', a1, tok.buyer);
    assert.equal(c1.status, 200, JSON.stringify(c1.body));
    assert.equal(c1.body.status, 'PAID');
    const s1 = await status(tok.buyer);
    assert.equal(s1.status, 'PREMIUM');
    console.log('PASS 정상 시험 결제 (결제창 → 승인 → 30일 PREMIUM)');

    // 중복 결제 (같은 결과 재전송) · 다른 결제키로 재승인
    const c1b = await pay('/confirm', a1, tok.buyer);
    assert.equal(c1b.status, 200);
    assert.equal(c1b.body.duplicate, true);
    assert.equal((await status(tok.buyer)).ends_at, s1.ends_at);
    const a1other = await authorize(tok.buyer, o1);
    assert.equal((await pay('/confirm', a1other, tok.buyer)).body.error, 'bn_order_already_paid');
    console.log('PASS 중복 승인 요청 → 기간 한 번만 · 다른 결제로 같은 주문 재결제 거절');

    // 금액 변조: 결제창에서 100원으로 인증한 뒤 승인 요청
    const o2 = await newOrder(tok.buyer, 'edge-tamper-2');
    const a2 = await authorize(tok.buyer, o2, 100);
    const c2 = await pay('/confirm', a2, tok.buyer);
    assert.equal(c2.status, 409);
    assert.equal(c2.body.error, 'bn_amount_mismatch');
    // 결제창 금액은 맞지만 승인 요청 금액만 바꾼 경우 — PG 가 인증 금액과 다르다고 거절
    const o2b = await newOrder(tok.buyer, 'edge-tamper-2b');
    const a2b = await authorize(tok.buyer, o2b);
    assert.equal((await pay('/confirm', { ...a2b, amount: 100 }, tok.buyer)).body.error, 'bn_amount_mismatch');
    console.log('PASS 금액 변조 (결제창·승인 요청 모두) → 승인 호출 전에 거절, 주문 실패 처리');

    // 주문 소유권 위조
    const o3 = await newOrder(tok.buyer, 'edge-forge-3');
    const a3 = await authorize(tok.other, o3);
    const c3 = await pay('/confirm', a3, tok.other);
    assert.equal(c3.status, 404);
    assert.equal(c3.body.error, 'bn_order_forbidden');
    assert.equal((await status(tok.other)).status, 'FREE', '남의 주문으로 권한을 얻지 못함');
    // 다른 주문에서 받은 결제키를 붙여 넣기
    const c3b = await pay('/confirm', { ...a1, orderId: o3.order_no }, tok.buyer);
    assert.notEqual(c3b.status, 200, '다른 주문의 결제키로 승인 불가');
    console.log('PASS 주문 소유권 위조 · 다른 주문 결제키 재사용 거절');

    // 결제 실패 (결제창 취소)
    const o4 = await newOrder(tok.buyer, 'edge-fail-4');
    const f4 = await authorize(tok.buyer, o4, o4.amount, 'fail');
    assert.equal(f4.code, 'PAY_PROCESS_CANCELED');
    assert.equal((await pay('/fail', { orderId: o4.order_no, code: f4.code, message: f4.message }, tok.buyer)).body.status, 'FAILED');
    assert.equal((await pay('/fail', { orderId: o1.order_no, code: 'X', message: '' }, tok.buyer)).status, 409, '결제된 주문은 실패 처리 불가');
    assert.equal((await pay('/fail', { orderId: o3.order_no, code: 'X', message: '' }, tok.other)).status, 409, '남의 주문 실패 처리 불가');
    assert.equal((await status(tok.buyer)).ends_at, s1.ends_at);
    console.log('PASS 결제 실패 기록 · 권한 변화 없음 · 결제된/남의 주문은 실패 처리 불가');

    // 웹훅 위조 · 오래된 웹훅 · 중복 웹훅
    const done = { eventType: 'PAYMENT_STATUS_CHANGED', data: { paymentKey: a1.paymentKey, status: 'DONE' } };
    assert.equal((await webhook(done, { secret: 'wrong-secret-wrong-secret' })).status, 401);
    assert.equal((await webhook(done, { time: new Date(Date.now() - 10 * 60000).toISOString() })).status, 401);
    const raw = JSON.stringify(done);
    const time = new Date().toISOString();
    const sig = await signWebhook(stack.mockSecret, raw, time);
    const tampered = raw.replace('DONE', 'CANCELED');
    assert.equal((await post('/functions/v1/payments/webhook', tampered, null, { 'bn-mock-webhook-transmission-time': time, 'bn-mock-webhook-signature': sig })).status, 401, '본문 변조 거절');
    assert.equal((await post('/functions/v1/payments/webhook', raw, null, {})).status, 401, '서명 없음 거절');
    // 위조 CANCELED 본문(서명 없음)으로 남의 권한을 지우지 못함
    assert.equal((await status(tok.buyer)).status, 'PREMIUM');
    const w1 = await webhook({ ...done, eventId: 'evt-done-1' });
    assert.equal(w1.status, 200);
    assert.equal(w1.body.handled, 'paid');
    assert.equal((await webhook({ ...done, eventId: 'evt-done-1' })).body.duplicate, true);
    assert.equal((await status(tok.buyer)).ends_at, s1.ends_at, '웹훅은 기간을 두 번 주지 않음');
    // 본문이 CANCELED 라고 해도 PG 조회가 DONE 이면 환불 처리하지 않음 (본문을 믿지 않음)
    const lie = await webhook({ eventType: 'PAYMENT_STATUS_CHANGED', eventId: 'evt-lie', data: { paymentKey: a1.paymentKey, status: 'CANCELED' } });
    assert.equal(lie.body.handled, 'paid');
    assert.equal((await status(tok.buyer)).status, 'PREMIUM');
    console.log('PASS 웹훅 위조(서명·시각·본문) 거절 · 중복 웹훅 무시 · 본문 대신 PG 조회 결과 사용');

    // 환불: 관리자만 · PG 취소 후 권한 회수 · 중복 환불
    assert.equal((await pay('/admin/refund', { orderId: o1.order_no, reason: '시험' }, tok.buyer)).status, 403);
    const r1 = await pay('/admin/refund', { orderId: o1.order_no, reason: '시험 환불' }, tok.admin);
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.equal((await stack.provider.get(a1.paymentKey)).status, 'CANCELED', 'PG 쪽도 취소됨');
    const s2 = await status(tok.buyer);
    assert.equal(s2.status, 'EXPIRED');
    assert.equal(s2.can_write, false);
    assert.equal((await pay('/admin/refund', { orderId: o1.order_no, reason: '시험 환불' }, tok.admin)).body.duplicate, true);
    console.log('PASS 관리자 환불 → PG 취소 → 권한 회수(만료·읽기 전용) · 중복 환불 무시 · 일반 사용자 환불 불가');

    // PG 측 취소 웹훅으로 환불 반영
    const o5 = await newOrder(tok.buyer, 'edge-hook-5');
    const a5 = await authorize(tok.buyer, o5);
    assert.equal((await pay('/confirm', a5, tok.buyer)).status, 200);
    assert.equal((await status(tok.buyer)).status, 'PREMIUM');
    await stack.provider.cancel({ paymentKey: a5.paymentKey });
    const w5 = await webhook({ eventType: 'PAYMENT_STATUS_CHANGED', data: { paymentKey: a5.paymentKey, status: 'CANCELED' } });
    assert.equal(w5.body.handled, 'canceled');
    assert.equal((await status(tok.buyer)).status, 'EXPIRED');
    console.log('PASS PG 콘솔 취소 웹훅 → 주문 환불 · 권한 회수');

    // 결제 꺼짐: 주문 생성 불가 · 기존 주문 승인 불가
    const o6 = await newOrder(tok.buyer, 'edge-off-6');
    await db.query("update bn_private.pay_settings set mode = 'disabled'");
    assert.equal((await rpc('bn_pay_create_order', { plan_code: 'premium_30', idem_key: 'edge-off-7' }, tok.buyer)).body.message, 'bn_payments_disabled');
    assert.equal((await pay('/confirm', await authorize(tok.buyer, o6), tok.buyer)).body.error, 'bn_provider_mismatch');
    console.log('PASS 결제 비활성화 → 새 주문·승인 모두 차단');

    // Toss 어댑터: 테스트 키만 · 요청 모양 (가짜 fetch, 외부 접속 없음)
    const { TossProvider, verifySignature } = await import('../supabase/functions/payments/providers.ts');
    assert.throws(() => new TossProvider('live_sk_xxx', 'k'), /테스트 시크릿 키/);
    assert.throws(() => new TossProvider('', 'k'), /테스트 시크릿 키/);
    const seen = [];
    const fakeFetch = async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify({ paymentKey: 'pk', orderId: 'bn_x', totalAmount: 4900, status: 'DONE' }), { status: 200 }); };
    const toss = new TossProvider('test_sk_dummy', 'whsec', fakeFetch);
    const tr = await toss.confirm({ paymentKey: 'pk', orderId: 'bn_x', amount: 4900, idempotencyKey: 'confirm-bn_x' });
    assert.equal(tr.amount, 4900);
    assert.equal(seen[0].url, 'https://api.tosspayments.com/v1/payments/confirm');
    assert.equal(seen[0].init.headers.Authorization, 'Basic ' + Buffer.from('test_sk_dummy:').toString('base64'));
    assert.equal(seen[0].init.headers['Idempotency-Key'], 'confirm-bn_x');
    assert.deepEqual(JSON.parse(seen[0].init.body), { paymentKey: 'pk', orderId: 'bn_x', amount: 4900 });
    await toss.cancel({ paymentKey: 'p/k', reason: '환불', idempotencyKey: 'refund-bn_x' });
    assert.equal(seen[1].url, 'https://api.tosspayments.com/v1/payments/p%2Fk/cancel');
    assert.deepEqual(JSON.parse(seen[1].init.body), { cancelReason: '환불' });
    const t = new Date().toISOString();
    const two = (await signWebhook('other', '{}', t)) + ',' + (await signWebhook('whsec', '{}', t));
    assert.equal(await verifySignature('whsec', '{}', two, t, Date.now()), true, '서명 여러 개 중 하나 일치');
    assert.equal(await verifySignature('whsec', '{}', 'v1:@@@', t, Date.now()), false);
    console.log('PASS 토스 어댑터: 실결제 키 거부 · Basic 인증 · Idempotency-Key · 승인/취소 본문 · 다중 서명 검증 (요청 모양만, 실연동 아님)');
  } finally {
    await stack.close();
    await db.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
