/**
 * Supabase Edge Function 진입점 (Deno). 배포는 Captain 승인 후에만 — 이 저장소의 워크플로는 이 함수를 배포하지 않는다.
 *
 * 비밀 값 (Edge Function Secrets 에만, 프런트엔드·저장소 금지):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY  — Supabase 가 자동 제공
 *   BN_PAY_PROVIDER        'mock' | 'toss_test'  (없으면 결제 경로 전체 503)
 *   BN_PAY_MOCK_SECRET     mock 결제키·웹훅 서명용 임의 문자열 (16자 이상)
 *   TOSS_SECRET_KEY        토스페이먼츠 테스트 시크릿 키 (test_sk_…)
 *   TOSS_WEBHOOK_SECRET    토스페이먼츠 웹훅 보안 키
 *   BN_ALLOWED_ORIGINS     쉼표로 구분한 앱 주소 (예: https://biwon7796-png.github.io)
 */
import { createHandler, type Deps } from './core.ts';
import { MockProvider, TossProvider, type Provider } from './providers.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response> | Response): void };

const env = (name: string) => Deno.env.get(name) ?? '';
const base = env('SUPABASE_URL').replace(/\/$/, '');
const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
const anonKey = env('SUPABASE_ANON_KEY');

function makeProvider(): Provider | null {
  const kind = env('BN_PAY_PROVIDER');
  if (kind === 'mock') return new MockProvider(env('BN_PAY_MOCK_SECRET'));
  if (kind === 'toss_test') return new TossProvider(env('TOSS_SECRET_KEY'), env('TOSS_WEBHOOK_SECRET'));
  return null;
}

async function rpc<T>(key: string, bearer: string, fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message ?? `rpc_${r.status}`);
  return j as T;
}

let handler: ((req: Request) => Promise<Response>) | null = null;
try {
  const provider = makeProvider();
  if (provider && base && serviceKey && anonKey) {
    const deps: Deps = {
      provider,
      rpcService: (fn, args) => rpc(serviceKey, serviceKey, fn, args),
      rpcUser: (token, fn, args) => rpc(anonKey, token, fn, args),
      async userFromToken(token) {
        const r = await fetch(`${base}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
        if (!r.ok) return null;
        const u = (await r.json()) as { id?: string; is_anonymous?: boolean };
        return u.id && !u.is_anonymous ? u.id : null;
      },
      allowedOrigins: env('BN_ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean),
    };
    handler = createHandler(deps);
  }
} catch (error) {
  console.error('payments disabled:', (error as Error).message);
}

Deno.serve((req) => handler ? handler(req) : new Response(JSON.stringify({ error: 'payments_disabled' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
