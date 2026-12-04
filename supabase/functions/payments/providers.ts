/**
 * 결제 대행(PG) 어댑터. 실행 환경(Deno · Node 22) 공통 — Web Crypto 와 fetch 만 쓴다.
 *
 * MockProvider: 계약·비밀키 없이 결제 흐름을 검증하는 가짜 PG. 돈이 오가지 않는다. 운영 배포 금지.
 * TossProvider: 토스페이먼츠 결제 승인·조회·취소 API (docs.tosspayments.com 기준, 2026-12-03 확인).
 *   - 시크릿 키는 서버(Edge Function 비밀 값)에만. 'test_' 로 시작하는 테스트 키만 받는다 (실결제 키는 Captain Gate).
 *   - 웹훅 서명: tosspayments-webhook-signature = v1:<base64(HMAC-SHA256(보안 키, `${본문}:${전송 시각}`))> (여러 개면 쉼표).
 */

export interface ProviderPayment {
  ok: boolean;
  paymentKey?: string;
  orderId?: string;
  amount?: number;
  status?: string; // 'DONE' | 'CANCELED' | ...
  code?: string;
  message?: string;
}

export interface Provider {
  name: 'mock' | 'toss_test';
  confirm(input: { paymentKey: string; orderId: string; amount: number; idempotencyKey: string }): Promise<ProviderPayment>;
  get(paymentKey: string): Promise<ProviderPayment>;
  cancel(input: { paymentKey: string; reason: string; idempotencyKey: string }): Promise<ProviderPayment>;
  verifyWebhook(rawBody: string, headers: Headers, now: number): Promise<boolean>;
  /** 웹훅 본문에서 결제키·중복 판별 키를 꺼낸다 (본문 내용은 믿지 않고 get 으로 다시 조회) */
  parseWebhook(body: unknown, headers: Headers): { paymentKey: string; eventKey: string; kind: string } | null;
}

const enc = new TextEncoder();
export const b64 = (bytes: ArrayBuffer | Uint8Array): string => {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s);
};
const b64url = (bytes: ArrayBuffer | Uint8Array) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Toss 와 같은 방식의 서명 검증: v1:<base64> 여러 개 중 하나라도 맞고, 전송 시각이 5분 이내 */
export async function verifySignature(secret: string, rawBody: string, signatureHeader: string | null, timeHeader: string | null, now: number): Promise<boolean> {
  if (!secret || !signatureHeader || !timeHeader) return false;
  const sent = Date.parse(timeHeader);
  if (!Number.isFinite(sent) || Math.abs(now - sent) > 5 * 60 * 1000) return false;
  const expected = await hmac(secret, `${rawBody}:${timeHeader}`);
  for (const part of signatureHeader.split(',')) {
    const value = part.trim();
    if (!value.startsWith('v1:')) continue;
    try {
      const got = Uint8Array.from(atob(value.slice(3)), (c) => c.charCodeAt(0));
      if (sameBytes(got, expected)) return true;
    } catch {
      // 잘못된 base64 는 무시
    }
  }
  return false;
}

export async function signWebhook(secret: string, rawBody: string, time: string): Promise<string> {
  return 'v1:' + b64(await hmac(secret, `${rawBody}:${time}`));
}

/**
 * 가짜 PG. 결제창 단계(/mock/authorize)에서 '인증된 결제' 를 서명된 paymentKey 로 발급하고,
 * 승인(confirm) 때 그 결제키에 묶인 주문 번호·금액과 요청 값이 같은지 확인한다 (실제 PG 처럼).
 * 취소 상태만 메모리에 둔다 (검증용).
 */
export class MockProvider implements Provider {
  readonly name = 'mock' as const;
  private readonly secret: string;
  private readonly canceled = new Set<string>();
  private readonly approved = new Set<string>();
  constructor(secret: string) {
    if (!secret || secret.length < 16) throw new Error('mock secret required');
    this.secret = secret;
  }
  async authorize(orderId: string, amount: number): Promise<string> {
    const nonce = b64url(crypto.getRandomValues(new Uint8Array(9)));
    const body = b64url(enc.encode(JSON.stringify({ o: orderId, a: amount, n: nonce })));
    const sig = b64url((await hmac(this.secret, 'pay:' + body)).slice(0, 18));
    return `mock_${body}.${sig}`;
  }
  private async decode(paymentKey: string): Promise<{ o: string; a: number } | null> {
    const m = /^mock_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(paymentKey);
    if (!m) return null;
    const sig = (await hmac(this.secret, 'pay:' + m[1])).slice(0, 18);
    if (!sameBytes(sig, fromB64url(m[2]))) return null;
    try {
      return JSON.parse(new TextDecoder().decode(fromB64url(m[1])));
    } catch {
      return null;
    }
  }
  async confirm(input: { paymentKey: string; orderId: string; amount: number }): Promise<ProviderPayment> {
    const p = await this.decode(input.paymentKey);
    if (!p) return { ok: false, code: 'NOT_FOUND_PAYMENT', message: '존재하지 않는 결제' };
    if (p.o !== input.orderId || p.a !== input.amount) return { ok: false, code: 'INVALID_REQUEST', message: '인증된 결제와 요청 값이 다릅니다' };
    this.approved.add(input.paymentKey);
    return { ok: true, paymentKey: input.paymentKey, orderId: p.o, amount: p.a, status: 'DONE' };
  }
  async get(paymentKey: string): Promise<ProviderPayment> {
    const p = await this.decode(paymentKey);
    if (!p) return { ok: false, code: 'NOT_FOUND_PAYMENT' };
    const status = this.canceled.has(paymentKey) ? 'CANCELED' : this.approved.has(paymentKey) ? 'DONE' : 'READY';
    return { ok: true, paymentKey, orderId: p.o, amount: p.a, status };
  }
  async cancel(input: { paymentKey: string }): Promise<ProviderPayment> {
    const p = await this.decode(input.paymentKey);
    if (!p) return { ok: false, code: 'NOT_FOUND_PAYMENT' };
    this.canceled.add(input.paymentKey);
    return { ok: true, paymentKey: input.paymentKey, orderId: p.o, amount: p.a, status: 'CANCELED' };
  }
  verifyWebhook(rawBody: string, headers: Headers, now: number): Promise<boolean> {
    return verifySignature(this.secret, rawBody, headers.get('bn-mock-webhook-signature'), headers.get('bn-mock-webhook-transmission-time'), now);
  }
  parseWebhook(body: unknown): { paymentKey: string; eventKey: string; kind: string } | null {
    const b = body as { eventId?: string; eventType?: string; data?: { paymentKey?: string; status?: string } };
    if (typeof b?.data?.paymentKey !== 'string' || typeof b.eventType !== 'string') return null;
    return { paymentKey: b.data.paymentKey, kind: b.eventType, eventKey: b.eventId ?? `${b.eventType}:${b.data.paymentKey}:${b.data.status ?? ''}` };
  }
}

/** 토스페이먼츠 (테스트 키 전용). 자격 증명이 없으면 만들 수 없다. */
export class TossProvider implements Provider {
  readonly name = 'toss_test' as const;
  private readonly auth: string;
  private readonly webhookKey: string;
  private readonly fetcher: typeof fetch;
  private readonly base: string;
  constructor(secretKey: string, webhookSecurityKey: string, fetcher: typeof fetch = fetch, base = 'https://api.tosspayments.com') {
    if (!/^test_/.test(secretKey ?? '')) throw new Error('토스페이먼츠 테스트 시크릿 키(test_…)만 허용됩니다');
    this.auth = 'Basic ' + btoa(secretKey + ':');
    this.webhookKey = webhookSecurityKey;
    this.fetcher = fetcher;
    this.base = base;
  }
  private async call(path: string, init: { method: string; body?: unknown; idempotencyKey?: string }): Promise<ProviderPayment> {
    const headers: Record<string, string> = { Authorization: this.auth, 'Content-Type': 'application/json' };
    if (init.idempotencyKey) headers['Idempotency-Key'] = init.idempotencyKey.slice(0, 300);
    const r = await this.fetcher(this.base + path, { method: init.method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    const j = (await r.json().catch(() => ({}))) as { paymentKey?: string; orderId?: string; totalAmount?: number; status?: string; code?: string; message?: string };
    if (!r.ok) return { ok: false, code: j.code ?? `HTTP_${r.status}`, message: j.message };
    return { ok: true, paymentKey: j.paymentKey, orderId: j.orderId, amount: j.totalAmount, status: j.status };
  }
  confirm(input: { paymentKey: string; orderId: string; amount: number; idempotencyKey: string }): Promise<ProviderPayment> {
    return this.call('/v1/payments/confirm', { method: 'POST', idempotencyKey: input.idempotencyKey, body: { paymentKey: input.paymentKey, orderId: input.orderId, amount: input.amount } });
  }
  get(paymentKey: string): Promise<ProviderPayment> {
    return this.call('/v1/payments/' + encodeURIComponent(paymentKey), { method: 'GET' });
  }
  cancel(input: { paymentKey: string; reason: string; idempotencyKey: string }): Promise<ProviderPayment> {
    return this.call('/v1/payments/' + encodeURIComponent(input.paymentKey) + '/cancel', { method: 'POST', idempotencyKey: input.idempotencyKey, body: { cancelReason: input.reason.slice(0, 200) } });
  }
  verifyWebhook(rawBody: string, headers: Headers, now: number): Promise<boolean> {
    return verifySignature(this.webhookKey, rawBody, headers.get('tosspayments-webhook-signature'), headers.get('tosspayments-webhook-transmission-time'), now);
  }
  parseWebhook(body: unknown): { paymentKey: string; eventKey: string; kind: string } | null {
    const b = body as { eventId?: string; eventType?: string; data?: { paymentKey?: string; status?: string } };
    if (b?.eventType !== 'PAYMENT_STATUS_CHANGED' || typeof b.data?.paymentKey !== 'string') return null;
    // PAYMENT_STATUS_CHANGED 에는 eventId 가 없을 수 있다 → 결제키+상태로 중복 판별 (처리 자체도 멱등)
    return { paymentKey: b.data.paymentKey, kind: b.eventType, eventKey: b.eventId ?? `${b.eventType}:${b.data.paymentKey}:${b.data.status ?? ''}` };
  }
}
