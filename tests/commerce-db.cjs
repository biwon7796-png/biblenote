/* 이용권 결제 DB 검증 — 새 로컬 PostgreSQL 에 저장소의 모든 마이그레이션을 적용한 뒤 실제 함수·권한을 시험한다.
 * Supabase Auth·Storage 는 로컬 대역. 실제 Supabase·PG 에 접속하지 않는다.
 * 실행: BN_TEST_DATABASE_URL=postgres://postgres:pg@127.0.0.1:5432/<빈 DB> node tests/commerce-db.cjs
 */
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { setup, ids } = require('./commerce-stack.cjs');

const url = new URL(process.env.BN_TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5432/bn_commerce_t');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Local verification database only');
const { owner, buyer, other, admin, outsider } = ids;

async function main() {
  const db = new Client({ connectionString: url.href });
  await db.connect();
  const call = async (user, sql, params = [], role = 'authenticated', extra = {}) => {
    await db.query('begin');
    try {
      await db.query(`set local role ${role}`);
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(user ? { sub: user, role, ...extra } : { role })]);
      const value = (await db.query(sql, params)).rows[0]?.value;
      await db.query('commit');
      return value;
    } catch (error) {
      await db.query('rollback');
      throw error;
    }
  };
  const srv = (sql, params) => call(null, sql, params, 'service_role');
  const order = (uid, plan = 'premium_30', key = 'idem-' + Math.random().toString(36).slice(2, 12)) =>
    call(uid, 'select public.bn_pay_create_order($1, $2) value', [plan, key]);
  const status = (uid) => call(uid, 'select public.bn_cloud_status() value');
  const check = (no, uid, amount) => srv("select public.bn_pay_srv_check($1, $2, $3, 'mock') value", [no, uid, amount]);
  const paid = (no, key, amount) => srv('select public.bn_pay_srv_paid($1, $2, $3) value', [no, key, amount]);
  const refund = (no, key) => srv("select public.bn_pay_srv_refund($1, $2, '시험 환불') value", [no, key]);
  const push = (uid, id, title) => call(uid, 'select public.bn_push($1::jsonb) value',
    [JSON.stringify([{ id, kind: 'study', data: { id, title }, base_rev: 0 }])]);

  await setup(db);
  const legacy = await call(owner, "select data->>'title' value from public.bn_pull(0) where id = 'legacy'");
  assert.equal(legacy, 'original', 'existing research row preserved');
  assert.equal((await status(owner)).status, 'PREMIUM');
  assert.equal((await status(owner)).ends_at, null, 'original owner stays unlimited');

  // 1. 기본값: 결제 꺼짐 · 가격 미정 · 판매 안 함
  const plans = await call(null, 'select public.bn_plans() value', [], 'anon');
  assert.equal(plans.mode, 'disabled');
  assert.ok(plans.plans.length >= 2 && plans.plans.every((p) => p.price_krw === null && p.on_sale === false));
  await assert.rejects(order(buyer), /bn_payments_disabled/);
  await assert.rejects(db.query("update bn_private.pay_settings set mode = 'live'"), /check constraint/);
  await assert.rejects(call(buyer, "update bn_private.pay_settings set mode = 'mock'"), /permission denied/);
  await assert.rejects(call(buyer, "update bn_private.plans set price_krw = 100"), /permission denied/);
  await assert.rejects(call(buyer, 'select count(*) value from bn_private.payment_orders'), /permission denied/);
  console.log('PASS 기본 상태: 결제 비활성 · 가격 미정 · live 모드 불가 · 설정/주문 테이블 직접 접근 불가');

  // 검증용 설정 (로컬 DB 에서만)
  await db.query("update bn_private.pay_settings set mode = 'mock'");
  await assert.rejects(order(buyer), /bn_plan_unavailable/, '가격 없는 요금제는 판매 불가');
  await db.query("update bn_private.plans set price_krw = 4900, on_sale = true where code = 'premium_30'");
  await db.query("update bn_private.plans set price_krw = 49000, on_sale = true where code = 'premium_365'");

  // 2. 무료 사용자 쓰기 차단 · 권한 없는 결제 기능 차단
  assert.equal((await status(buyer)).status, 'FREE');
  await assert.rejects(push(buyer, 'n1', 'free write'), /bn_plan_read_only/);
  await assert.rejects(order(outsider), /bn_account_not_allowed/, '허용 목록 밖 계정은 주문 불가');
  await assert.rejects(call(buyer, 'select public.bn_pay_create_order($1,$2) value', ['premium_30', 'x'.repeat(10)], 'authenticated', { is_anonymous: true }), /bn_auth_required/);
  await assert.rejects(call(null, "select public.bn_pay_create_order('premium_30','anon-key-1') value", [], 'anon'), /permission denied/);
  await assert.rejects(call(buyer, "select public.bn_pay_srv_paid('bn_x','k',1) value"), /permission denied/);
  await assert.rejects(call(buyer, "select public.bn_pay_srv_check('bn_x',$1,1,'mock') value", [buyer]), /permission denied/);
  await assert.rejects(call(buyer, 'select public.bn_pay_admin_summary() value', [], 'authenticated', { app_metadata: { role: 'ADMIN' }, user_metadata: { is_admin: true } }), /bn_admin_required/);
  await assert.rejects(call(buyer, "select bn_private.apply_grant(o) value from bn_private.payment_orders o"), /permission denied/);
  console.log('PASS 무료 계정 쓰기 차단 · 비허용/익명/anon 주문 차단 · 서버 전용 함수·관리자 함수 차단 (메타데이터 위조 포함)');

  // 3. 정상 시험 결제 — 금액은 서버가 정함
  const o1 = await order(buyer, 'premium_30', 'idem-normal-1');
  assert.equal(o1.amount, 4900);
  assert.equal(o1.status, 'PENDING');
  assert.match(o1.order_no, /^bn_[0-9a-f]{32}$/);
  assert.deepEqual(await order(buyer, 'premium_30', 'idem-normal-1'), o1, '같은 멱등 키는 같은 주문');
  await assert.rejects(order(buyer, 'premium_365', 'idem-normal-1'), /bn_idempotency_conflict/);
  assert.equal((await check(o1.order_no, buyer, 4900)).ok, true);
  const p1 = await paid(o1.order_no, 'mock_pay_1', 4900);
  assert.equal(p1.ok, true);
  assert.equal(p1.grant.applied, true);
  const s1 = await status(buyer);
  assert.equal(s1.status, 'PREMIUM');
  assert.equal(s1.can_write, true);
  const days = (Date.parse(s1.ends_at) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1, 'ends in 30 days: ' + days);
  assert.equal((await push(buyer, 'n1', 'paid write'))[0].status, 'ok');
  console.log('PASS 정상 시험 결제 → 서버 금액 · 멱등 주문 · 30일 PREMIUM · 동기화 쓰기 허용');

  // 4. 중복 결제 · 중복 승인
  const dup = await paid(o1.order_no, 'mock_pay_1', 4900);
  assert.equal(dup.duplicate, true);
  assert.equal((await status(buyer)).ends_at, s1.ends_at, '중복 승인은 기간을 늘리지 않음');
  assert.equal((await check(o1.order_no, buyer, 4900)).already_paid, true);
  assert.equal((await paid(o1.order_no, 'mock_pay_other', 4900)).code, 'bn_order_already_paid');
  const o2 = await order(buyer, 'premium_30', 'idem-normal-2');
  assert.equal((await paid(o2.order_no, 'mock_pay_1', 4900)).code, 'bn_payment_key_reused', '한 결제로 두 주문 불가');
  console.log('PASS 중복 승인 무시 · 다른 결제키 재승인 거절 · 결제키 재사용 거절');

  // 5. 금액 변조 · 주문 소유권 위조
  assert.equal((await check(o2.order_no, buyer, 100)).code, 'bn_amount_mismatch');
  assert.equal((await call(buyer, 'select public.bn_pay_orders() value')).find((o) => o.order_no === o2.order_no).status, 'FAILED');
  const o3 = await order(buyer, 'premium_30', 'idem-forge-3');
  assert.equal((await check(o3.order_no, other, 4900)).code, 'bn_order_forbidden');
  assert.equal((await check(o3.order_no, null, 4900)).code, 'bn_order_forbidden');
  assert.equal((await check('bn_' + '0'.repeat(32), buyer, 4900)).code, 'bn_order_not_found');
  assert.equal((await call(other, 'select public.bn_pay_orders() value')).length, 0, '남의 주문은 보이지 않음');
  await assert.rejects(call(other, 'select public.bn_pay_cancel_order($1) value', [o3.order_no]), /bn_order_not_cancelable/);
  const o4 = await order(buyer, 'premium_30', 'idem-approved-4');
  const bad = await paid(o4.order_no, 'mock_pay_4', 5000);
  assert.equal(bad.code, 'bn_amount_mismatch');
  assert.equal(bad.needs_cancel, true, '승인 금액이 다르면 PG 취소 필요 표시');
  console.log('PASS 금액 변조(승인 전·후) · 남의 주문 승인/취소/조회 거절');

  // 6. 결제 실패 · 사용자 취소 · 주문 만료
  const o5 = await order(buyer, 'premium_30', 'idem-fail-5');
  assert.equal((await srv("select public.bn_pay_srv_fail($1,$2,'PAY_PROCESS_CANCELED','사용자가 결제를 취소') value", [o5.order_no, other])).ok, false);
  assert.equal((await srv("select public.bn_pay_srv_fail($1,$2,'PAY_PROCESS_CANCELED','사용자가 결제를 취소') value", [o5.order_no, buyer])).ok, true);
  assert.equal((await check(o5.order_no, buyer, 4900)).code, 'bn_order_not_payable');
  assert.equal((await call(buyer, 'select public.bn_pay_cancel_order($1) value', [o3.order_no])).status, 'CANCELED');
  const o6 = await order(buyer, 'premium_30', 'idem-expire-6');
  await db.query("update bn_private.payment_orders set expires_at = now() - interval '1 second' where order_no = $1", [o6.order_no]);
  assert.equal((await check(o6.order_no, buyer, 4900)).code, 'bn_order_not_payable');
  const before = (await status(buyer)).ends_at;
  assert.equal(before, s1.ends_at, '실패·취소·만료는 권한을 바꾸지 않음');
  console.log('PASS 결제 실패 · 결제 전 취소 · 주문 만료 → 권한 변화 없음');

  // 7. 이어 붙는 결제 · 환불 시 권한 회수
  const o7 = await order(buyer, 'premium_30', 'idem-stack-7');
  await paid(o7.order_no, 'mock_pay_7', 4900);
  const stacked = await status(buyer);
  assert.ok(Math.abs(Date.parse(stacked.ends_at) - Date.parse(s1.ends_at) - 30 * 86400000) < 1000, '두 번째 결제는 기존 기한 뒤에 이어짐');
  assert.equal((await refund(o1.order_no, 'wrong-key')).code, 'bn_payment_key_mismatch');
  assert.equal((await refund(o1.order_no, 'mock_pay_1')).ok, true);
  const afterOne = await status(buyer);
  assert.ok(Math.abs(Date.parse(afterOne.ends_at) - Date.parse(s1.ends_at)) < 5000, '첫 결제 환불 → 30일 회수');
  assert.equal((await refund(o1.order_no, 'mock_pay_1')).duplicate, true, '중복 환불 무시');
  assert.equal((await status(buyer)).ends_at, afterOne.ends_at);
  await refund(o7.order_no, 'mock_pay_7');
  const none = await status(buyer);
  assert.equal(none.status, 'EXPIRED', '모든 결제 환불 → 만료');
  assert.equal(none.can_write, false);
  await assert.rejects(push(buyer, 'n2', 'after refund'), /bn_plan_read_only/);
  assert.equal(await call(buyer, "select data->>'title' value from public.bn_pull(0) where id = 'n1'"), 'paid write', '환불 후에도 내 자료 읽기·내보내기 가능');
  assert.equal((await paid(o1.order_no, 'mock_pay_1', 4900)).code, 'bn_order_refunded', '환불된 주문 재승인 불가');
  console.log('PASS 이어 붙는 기간 · 환불 시 기간 회수 · 전부 환불 → 쓰기 차단/읽기 유지 · 중복 환불 무시');

  // 8. 구독 만료 · 갱신
  const o8 = await order(buyer, 'premium_30', 'idem-renew-8');
  await paid(o8.order_no, 'mock_pay_8', 4900);
  assert.equal((await status(buyer)).can_write, true);
  await db.query("update public.bn_allowed_users set ends_at = now() - interval '1 minute' where user_id = $1", [buyer]);
  assert.equal((await status(buyer)).status, 'EXPIRED');
  await assert.rejects(push(buyer, 'n3', 'expired'), /bn_plan_read_only/);
  const o9 = await order(buyer, 'premium_30', 'idem-renew-9');
  await paid(o9.order_no, 'mock_pay_9', 4900);
  const renewed = await status(buyer);
  const renewDays = (Date.parse(renewed.ends_at) - Date.now()) / 86400000;
  assert.ok(renewDays > 29.9 && renewDays < 30.1, '만료 후 결제는 지금부터 30일');
  console.log('PASS 기간 만료 → 쓰기 차단 · 재결제 → 지금부터 다시 30일');

  // 9. 기한 없는 운영 계정 · TRIAL 뒤에 이어짐 · 웹훅 중복
  const o10 = await order(owner, 'premium_365', 'idem-owner-10');
  assert.equal(o10.amount, 49000);
  assert.equal((await paid(o10.order_no, 'mock_pay_10', 49000)).grant.reason, 'UNLIMITED_ACCOUNT');
  assert.equal((await status(owner)).ends_at, null, '기한 없는 계정은 줄어들지 않음');
  await db.query("update public.bn_allowed_users set plan = 'TRIAL', ends_at = now() + interval '3 days' where user_id = $1", [other]);
  const o11 = await order(other, 'premium_30', 'idem-trial-11');
  await paid(o11.order_no, 'mock_pay_11', 4900);
  const trialDays = (Date.parse((await status(other)).ends_at) - Date.now()) / 86400000;
  assert.ok(trialDays > 32.9 && trialDays < 33.1, '체험 남은 기간 뒤에 이어짐');
  assert.equal(await srv("select public.bn_pay_srv_event('mock','evt-1','PAYMENT_STATUS_CHANGED',$1) value", [o11.order_no]), true);
  assert.equal(await srv("select public.bn_pay_srv_event('mock','evt-1','PAYMENT_STATUS_CHANGED',$1) value", [o11.order_no]), false);
  console.log('PASS 운영자 계정 기한 유지 · 체험 기간 뒤 연장 · 웹훅 이벤트 중복 기록 거절');

  // 10. 관리자 요약 — 연구 노트 없음
  await db.query('insert into bn_private.admins(user_id) values ($1)', [admin]);
  const summary = await call(admin, 'select public.bn_pay_admin_summary() value');
  assert.ok(summary.counts.PAID >= 4 && summary.counts.REFUNDED === 2);
  assert.equal(summary.refunded_total, 9800);
  const text = JSON.stringify(summary);
  assert.ok(!text.includes('paid write') && !text.includes('original') && !text.includes('payment_key') && !text.includes('mock_pay'), '관리자 요약에 노트·결제키 없음');
  assert.equal((await call(admin, 'select public.bn_pay_admin_refund_info($1) value', [o9.order_no])).payment_key, 'mock_pay_9');
  await assert.rejects(call(buyer, 'select public.bn_pay_admin_refund_info($1) value', [o9.order_no]), /bn_admin_required/);
  console.log('PASS 관리자 결제 요약 (노트 내용·결제키 없음) · 환불 정보는 관리자만');

  // 11. 사용자 격리 (기존 동기화 표)
  assert.equal(await call(other, "select count(*)::int value from public.bn_pull(0) where id in ('legacy','n1')"), 0);
  assert.equal(await call(owner, "select data->>'title' value from public.bn_pull(0) where id = 'legacy'"), 'original');
  await assert.rejects(call(buyer, "update public.bn_allowed_users set plan = 'PREMIUM', ends_at = null"), /permission denied/);
  console.log('PASS 사용자 간 자료 격리 · 기존 자료 보존 · 권한 표 직접 수정 불가');
  await db.end();
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
