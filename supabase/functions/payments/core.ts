/**
 * 결제 Edge Function 본체 (실행 환경과 무관 — 시험은 Node 22, 배포는 Supabase Edge(Deno)).
 *
 * 경로 (모두 POST · JSON):
 *   /mock/authorize  가짜 PG 결제창 (mock 모드에서만). 결제 성공 시 successUrl 이 받는 값 {paymentKey, orderId, amount} 를 돌려준다.
 *   /confirm         결제 승인. 로그인 사용자 본인 주문 + 서버 금액과 일치할 때만 PG 승인 API 호출 → 이용권 부여.
 *   /fail            결제창 실패·취소 기록 (승인 호출 없음).
 *   /webhook         PG 웹훅. 서명 검증 → 중복 제거 → PG 조회 API 로 다시 확인 → 상태 반영.
 *   /admin/refund    관리자 환불. PG 취소 성공 후에만 이용권 회수.
 *
 * 원칙: 클라이언트가 보낸 금액·성공 메시지·사용자 메타데이터를 믿지 않는다. 카드 정보는 다루지 않는다.
 * 승인·환불 기록은 service_role 전용 DB 함수만 바꾼다 (supabase/migrations/20261203120000_bn_commerce.sql).
 */
import type { Provider, ProviderPayment } from './providers.ts';
import { MockProvider } from './providers.ts';

export interface Deps {
  provider: Provider;
  /** service_role 로 DB 함수 호출 */
  rpcService<T>(fn: string, args: Record<string, unknown>): Promise<T>;
  /** 사용자 토큰으로 DB 함수 호출 (관리자 확인 등) — 실패하면 Error(message = DB 오류 메시지) */
  rpcUser<T>(token: string, fn: string, args: Record<string, unknown>): Promise<T>;
  /** 토큰 → 사용자 id (Supabase Auth 가 확인). 익명 계정은 null */
  userFromToken(token: string): Promise<string | null>;
  allowedOrigins: string[];
  now?: () => number;
}

interface SrvResult { ok: boolean; code?: string; already_paid?: boolean; duplicate?: boolean; needs_cancel?: boolean; payment_key?: string; order?: { order_no: string; amount: number; status: string } }

const ORDER_RE = /^bn_[0-9a-f]{32}$/;
const MAX_BODY = 16 * 1024;

export function createHandler(deps: Deps): (req: Request) => Promise<Response> {
  const now = deps.now ?? (() => Date.now());
  return async (req: Request) => {
    const origin = req.headers.get('origin') ?? '';
    const cors: Record<string, string> = {
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
    };
    if (deps.allowedOrigins.includes(origin)) cors['Access-Control-Allow-Origin'] = origin;
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

    const path = new URL(req.url).pathname.replace(/^.*\/payments/, '') || '/';
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json(413, { error: 'too_large' });
    let body: Record<string, unknown>;
    try {
      body = raw ? JSON.parse(raw) : {};
      if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error();
    } catch {
      return json(400, { error: 'bad_json' });
    }

    if (path === '/webhook') return webhook(raw, body, req.headers);

    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const uid = token ? await deps.userFromToken(token).catch(() => null) : null;
    if (!uid) return json(401, { error: 'auth_required' });

    try {
      if (path === '/mock/authorize') return await mockAuthorize(body);
      if (path === '/confirm') return await confirm(uid, body);
      if (path === '/fail') return await fail(uid, body);
      if (path === '/admin/refund') return await adminRefund(token, body);
    } catch (error) {
      console.error('payments error', path, (error as Error).message);
      return json(500, { error: 'server_error' });
    }
    return json(404, { error: 'not_found' });

    async function mockAuthorize(b: Record<string, unknown>) {
      if (!(deps.provider instanceof MockProvider)) return json(404, { error: 'not_found' });
      const orderId = String(b.orderId ?? '');
      const amount = Number(b.amount);
      if (!ORDER_RE.test(orderId) || !Number.isSafeInteger(amount) || amount <= 0) return json(400, { error: 'bad_request' });
      if (b.outcome === 'fail') return json(200, { code: 'PAY_PROCESS_CANCELED', message: '사용자가 결제를 취소했습니다 (시험)', orderId });
      return json(200, { paymentKey: await deps.provider.authorize(orderId, amount), orderId, amount });
    }

    async function confirm(user: string, b: Record<string, unknown>) {
      const orderId = String(b.orderId ?? '');
      const paymentKey = String(b.paymentKey ?? '');
      const amount = Number(b.amount);
      if (!ORDER_RE.test(orderId) || !paymentKey || paymentKey.length > 200 || !Number.isSafeInteger(amount)) return json(400, { error: 'bad_request' });
      // 1) 승인 전 확인: 본인 주문 · 결제 가능 상태 · 서버 금액 == 결제창 금액
      const check = await deps.rpcService<SrvResult>('bn_pay_srv_check', { p_order_no: orderId, p_user: user, p_amount: amount, p_provider: deps.provider.name });
      if (!check.ok) return json(check.code === 'bn_order_forbidden' || check.code === 'bn_order_not_found' ? 404 : 409, { error: check.code });
      if (check.already_paid) {
        if (check.payment_key !== paymentKey) return json(409, { error: 'bn_order_already_paid' });
        return json(200, { status: 'PAID', duplicate: true, order: check.order });
      }
      // 2) PG 승인 (멱등 키 = 주문 번호 → 재시도해도 한 번만 승인)
      const approved: ProviderPayment = await deps.provider.confirm({ paymentKey, orderId, amount: check.order!.amount, idempotencyKey: 'confirm-' + orderId });
      if (!approved.ok) {
        await deps.rpcService('bn_pay_srv_fail', { p_order_no: orderId, p_user: user, p_code: approved.code ?? 'CONFIRM_FAILED', p_message: approved.message ?? null });
        return json(402, { error: 'payment_failed', code: approved.code });
      }
      if (approved.orderId !== orderId) {
        await deps.provider.cancel({ paymentKey, reason: '주문 불일치 자동 취소', idempotencyKey: 'mismatch-' + orderId });
        await deps.rpcService('bn_pay_srv_fail', { p_order_no: orderId, p_user: user, p_code: 'ORDER_MISMATCH', p_message: null });
        return json(409, { error: 'bn_order_mismatch' });
      }
      // 3) 승인 금액 재확인 후 기록 · 이용권 부여
      const done = await deps.rpcService<SrvResult>('bn_pay_srv_paid', { p_order_no: orderId, p_payment_key: paymentKey, p_approved_amount: approved.amount ?? null });
      if (!done.ok) {
        if (done.needs_cancel) await deps.provider.cancel({ paymentKey, reason: '승인 금액 불일치 자동 취소', idempotencyKey: 'mismatch-' + orderId });
        return json(409, { error: done.code });
      }
      return json(200, { status: 'PAID', duplicate: !!done.duplicate, order: done.order });
    }

    async function fail(user: string, b: Record<string, unknown>) {
      const orderId = String(b.orderId ?? '');
      if (!ORDER_RE.test(orderId)) return json(400, { error: 'bad_request' });
      const code = String(b.code ?? 'UNKNOWN').replace(/[^A-Z0-9_]/g, '').slice(0, 64) || 'UNKNOWN';
      const r = await deps.rpcService<SrvResult>('bn_pay_srv_fail', { p_order_no: orderId, p_user: user, p_code: code, p_message: String(b.message ?? '').slice(0, 300) });
      return json(r.ok ? 200 : 409, r.ok ? { status: 'FAILED', order: r.order } : { error: r.code });
    }

    async function adminRefund(userToken: string, b: Record<string, unknown>) {
      const orderId = String(b.orderId ?? '');
      const reason = String(b.reason ?? '').trim().slice(0, 200);
      if (!ORDER_RE.test(orderId) || !reason) return json(400, { error: 'bad_request' });
      let info: { status: string; payment_key: string };
      try {
        info = await deps.rpcUser(userToken, 'bn_pay_admin_refund_info', { order_no: orderId });
      } catch (error) {
        const m = (error as Error).message;
        return json(m === 'bn_admin_required' ? 403 : 409, { error: m });
      }
      if (info.status === 'PAID') {
        const canceled = await deps.provider.cancel({ paymentKey: info.payment_key, reason, idempotencyKey: 'refund-' + orderId });
        if (!canceled.ok) return json(502, { error: 'refund_failed', code: canceled.code });
      }
      const r = await deps.rpcService<SrvResult>('bn_pay_srv_refund', { p_order_no: orderId, p_payment_key: info.payment_key, p_reason: reason });
      return json(r.ok ? 200 : 409, r.ok ? { status: 'REFUNDED', duplicate: !!r.duplicate, order: r.order } : { error: r.code });
    }

    async function webhook(rawBody: string, b: Record<string, unknown>, headers: Headers) {
      if (!(await deps.provider.verifyWebhook(rawBody, headers, now()))) return json(401, { error: 'bad_signature' });
      const event = deps.provider.parseWebhook(b, headers);
      if (!event) return json(200, { ignored: true });
      const fresh = await deps.rpcService<boolean>('bn_pay_srv_event', { p_provider: deps.provider.name, p_event_key: event.eventKey, p_kind: event.kind, p_order_no: null });
      if (!fresh) return json(200, { duplicate: true });
      try {
        // 본문 대신 PG 조회 API 결과를 믿는다
        const payment = await deps.provider.get(event.paymentKey);
        const orderNo = await deps.rpcService<string | null>('bn_pay_srv_order_by_key', { p_payment_key: event.paymentKey });
        if (!payment.ok) throw new Error('lookup_failed');
        const orderId = orderNo ?? payment.orderId ?? '';
        if (!ORDER_RE.test(orderId)) return json(200, { ignored: true });
        if (payment.status === 'DONE') {
          const r = await deps.rpcService<SrvResult>('bn_pay_srv_paid', { p_order_no: orderId, p_payment_key: event.paymentKey, p_approved_amount: payment.amount ?? null });
          if (!r.ok && r.needs_cancel) await deps.provider.cancel({ paymentKey: event.paymentKey, reason: '승인 금액 불일치 자동 취소', idempotencyKey: 'mismatch-' + orderId });
          return json(200, { handled: 'paid', ok: r.ok, code: r.code });
        }
        if (payment.status === 'CANCELED') {
          const r = await deps.rpcService<SrvResult>('bn_pay_srv_refund', { p_order_no: orderId, p_payment_key: event.paymentKey, p_reason: 'PG 취소 웹훅' });
          return json(200, { handled: 'canceled', ok: r.ok, code: r.code });
        }
        return json(200, { ignored: true });
      } catch (error) {
        // 재전송 때 다시 처리
        await deps.rpcService('bn_pay_srv_event_forget', { p_provider: deps.provider.name, p_event_key: event.eventKey });
        console.error('webhook error', (error as Error).message);
        return json(500, { error: 'retry' });
      }
    }
  };
}
