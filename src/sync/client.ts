/**
 * 개인 클라우드 동기화 — Supabase 와 직접 HTTPS 로 이야기하는 작은 클라이언트 (별도 SDK·서버 없음).
 *
 * 설정: 빌드할 때 VITE_SUPABASE_URL · VITE_SUPABASE_ANON_KEY (공개용 anon 키 — 행 수준 보안(RLS)으로만 보호되는 키).
 *       관리자 비밀키(service_role)는 앱에 절대 넣지 않는다. 설정이 없으면 동기화 메뉴는 ‘설정 전’ 으로만 보인다.
 * 로그인: Supabase Auth 의 Google 로그인, PKCE 방식 (토큰이 주소창에 남지 않음). 세션은 이 기기 IndexedDB 에만.
 */
import { getDB } from '../data/db';

export const SYNC_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const ANON = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
/**
 * 초기 제한 운영: 동기화 메뉴는 이 기기에서 한 번 `?sync=preview` 로 연 경우에만 보인다 (`?sync=off` 로 다시 숨김).
 * 그 밖의 사용자에게는 지금까지와 똑같은 앱 — 동기화 메뉴 · 상단 표시 · 클라우드 요청 모두 없음.
 * (서버도 허용 목록에 있는 계정만 받는다 — supabase/migrations/0003_bn_limited_access.sql)
 */
const PREVIEW = 'biblenote:sync-preview';
function readPreview(): boolean {
  try {
    const url = new URL(location.href);
    const raw = url.searchParams.get('sync');
    // 메신저·손 입력으로 붙은 대소문자·끝 문장부호는 무시 (`Preview`, `preview.`)
    const q = raw?.trim().toLowerCase().replace(/[^a-z]+$/, '');
    if (q === 'preview') localStorage.setItem(PREVIEW, 'on');
    if (q === 'off') localStorage.removeItem(PREVIEW);
    const on = localStorage.getItem(PREVIEW) === 'on';
    // 켜진 기기의 주소창에는 ?sync=preview 를 남겨 둔다 — 그 주소(로그인에서 돌아온 뒤 포함)를 휴대폰·태블릿에서 열어도 켜진다.
    // 꺼진 기기 · `?sync=off` 직후에는 지운다. 메뉴를 보이게 할 뿐이고 서버는 허용 목록 · 초대 · RLS 로 따로 막는다.
    const want = on ? 'preview' : null;
    if (raw !== want) {
      if (want) url.searchParams.set('sync', want);
      else url.searchParams.delete('sync');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    return on;
  } catch {
    return false;
  }
}
const PREVIEW_ON = readPreview();
export const syncConfigured = () => PREVIEW_ON && !!SYNC_URL && !!ANON && /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(SYNC_URL);

export interface Session {
  access_token: string;
  refresh_token: string;
  /** 만료 시각 (ms) */
  expires_at: number;
  user: { id: string; email?: string };
}
const SESSION_KEY = 'sync:session';
export async function loadSession(): Promise<Session | null> {
  return ((await (await getDB()).get('meta', SESSION_KEY))?.value as Session | undefined) ?? null;
}
async function saveSession(s: Session | null) {
  const db = await getDB();
  if (s) await db.put('meta', { key: SESSION_KEY, value: s });
  else await db.delete('meta', SESSION_KEY);
}

const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const VERIFIER = 'biblenote:pkce';

/** Google 로그인으로 이동 (돌아오면 completeLogin) */
export async function startLogin() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem(VERIFIER, verifier);
  const back = location.origin + location.pathname;
  location.assign(`${SYNC_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(back)}&code_challenge=${challenge}&code_challenge_method=s256`);
}
/** 로그인에서 돌아왔으면 ?code 를 세션으로 바꾼다 (주소창의 code 는 지운다) */
export async function completeLogin(): Promise<Session | null> {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  const verifier = sessionStorage.getItem(VERIFIER);
  if (!code || !verifier || !syncConfigured()) return null;
  sessionStorage.removeItem(VERIFIER);
  url.searchParams.delete('code');
  history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
  const r = await fetch(`${SYNC_URL}/auth/v1/token?grant_type=pkce`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ auth_code: code, code_verifier: verifier }) });
  if (!r.ok) throw new Error(`로그인 실패 (${r.status})`);
  return store(await r.json());
}
function store(j: { access_token: string; refresh_token: string; expires_in: number; user: { id: string; email?: string } }): Promise<Session> {
  const s: Session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in ?? 3600) * 1000, user: { id: j.user.id, email: j.user.email } };
  return saveSession(s).then(() => s);
}
let refreshing: { token: string; result: Promise<Session | null> } | undefined;
function refresh(s: Session): Promise<Session | null> {
  if (refreshing?.token === s.refresh_token) return refreshing.result;
  const entry = { token: s.refresh_token, result: refreshSession(s) };
  refreshing = entry;
  void entry.result.finally(() => { if (refreshing === entry) refreshing = undefined; }).catch(() => {});
  return entry.result;
}
async function refreshSession(s: Session): Promise<Session | null> {
  const r = await fetch(`${SYNC_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
  if (r.status === 400 || r.status === 401) return null;
  if (!r.ok) throw new Error(`세션 갱신 실패 (${r.status})`);
  const j = await r.json();
  const current = await loadSession();
  if (!current || current.user.id !== s.user.id || j.user?.id !== s.user.id) return null;
  if (current.refresh_token !== s.refresh_token) return current;
  return store(j);
}
export async function logout() {
  const s = await loadSession();
  await saveSession(null);
  if (s && syncConfigured()) await fetch(`${SYNC_URL}/auth/v1/logout`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${s.access_token}` } }).catch(() => {});
}

export class AuthExpired extends Error {}
export class MissingRpc extends Error {}
export class PlanReadOnly extends Error {}
/** 로그인은 됐지만 서버가 막음 — 초기 시험 운영의 허용 목록 밖이거나 익명 로그인 계정 */
export class NotAllowed extends Error {
  constructor() {
    super('이 계정은 아직 클라우드 동기화가 허용되지 않았습니다 (초기 시험 운영)');
  }
}
/** 로그인한 사용자 권한으로 요청 (만료 1분 전이면 먼저 갱신, 401 이면 한 번 갱신 후 다시) */
async function authed(call: (tok: string) => Promise<Response>, expectedUser?: string): Promise<Response> {
  let s = await loadSession();
  if (!s) throw new AuthExpired('로그인이 필요합니다');
  if (expectedUser && s.user.id !== expectedUser) throw new AuthExpired('계정이 바뀌었습니다');
  if (s.expires_at - Date.now() < 60000) {
    s = await refresh(s);
    if (!s || (expectedUser && s.user.id !== expectedUser)) throw new AuthExpired('로그인이 만료되었습니다');
  }
  let r = await call(s.access_token);
  if (r.status === 401) {
    const n = await refresh(s);
    if (!n || (expectedUser && n.user.id !== expectedUser)) throw new AuthExpired('로그인이 만료되었습니다');
    r = await call(n.access_token);
  }
  return r;
}
export type RpcName = 'bn_pull' | 'bn_push' | 'bn_wipe' | 'bn_image_usage'
  | 'bn_cloud_status' | 'bn_cloud_admin_list' | 'bn_cloud_invite' | 'bn_cloud_set_plan'
  | 'bn_plans' | 'bn_pay_create_order' | 'bn_pay_orders' | 'bn_pay_cancel_order' | 'bn_pay_admin_summary';
/** 로그인한 사용자 권한으로 RPC 호출 */
export async function rpc<T>(fn: RpcName, body: unknown, expectedUser?: string): Promise<T> {
  const r = await authed((tok) => fetch(`${SYNC_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }), expectedUser);
  if (!r.ok) {
    const error = await r.json().catch(() => ({})) as { message?: string; code?: string };
    if (r.status === 404 && error.code === 'PGRST202') throw new MissingRpc(fn);
    if (error.message === 'bn_plan_read_only') throw new PlanReadOnly('클라우드 이용 기간이 만료되었거나 쓰기 권한이 없습니다');
    if (error.message === 'bn_cloud_quota') throw new Error('클라우드 저장 한도를 초과했습니다');
    if (error.message === 'bn_admin_required') throw new Error('관리자 권한이 필요합니다');
    if (error.message === 'bn_invite_invalid') throw new Error('초대 주소나 기한을 확인해 주세요. 이미 가입한 계정은 목록에서 관리합니다');
    if (error.message === 'bn_plan_invalid' || error.code === '23514') throw new Error('이용 기간과 저장 한도를 확인해 주세요');
    const pay = error.message && PAY_ERRORS[error.message];
    if (pay) throw new Error(pay);
    if (r.status === 403) throw new NotAllowed();
    throw new Error(`동기화 서버 오류 (${r.status})`);
  }
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

export const PAY_ERRORS: Record<string, string> = {
  bn_payments_disabled: '지금은 결제를 받지 않습니다',
  bn_plan_unavailable: '판매 중인 이용권이 아닙니다',
  bn_account_not_allowed: '이 계정은 아직 이용권을 구매할 수 없습니다',
  bn_too_many_pending: '결제 대기 중인 주문이 많습니다. 결제 내역에서 정리해 주세요',
  bn_idempotency_conflict: '주문 요청이 겹쳤습니다. 다시 시도해 주세요',
  bn_order_not_cancelable: '취소할 수 없는 주문입니다',
  bn_order_not_refundable: '환불할 수 없는 주문입니다',
  bn_amount_mismatch: '결제 금액이 주문 금액과 달라 승인하지 않았습니다',
  bn_order_not_payable: '결제할 수 없는 주문입니다 (만료·취소·실패)',
  bn_order_forbidden: '주문을 찾을 수 없습니다',
  bn_order_not_found: '주문을 찾을 수 없습니다',
  bn_order_already_paid: '이미 결제된 주문입니다',
  bn_provider_mismatch: '결제 방식 설정이 바뀌었습니다. 새로 주문해 주세요',
  payment_failed: '결제가 승인되지 않았습니다',
  refund_failed: '결제 대행사 환불 요청이 실패했습니다',
  payments_disabled: '결제 서버가 꺼져 있습니다',
};

/** 결제 Edge Function (supabase/functions/payments) — 금액·승인 판단은 모두 서버 */
export async function payCall<T>(path: string, body: unknown, expectedUser?: string): Promise<T> {
  const r = await authed((tok) => fetch(`${SYNC_URL}/functions/v1/payments${path}`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }), expectedUser);
  const j = await r.json().catch(() => ({})) as { error?: string };
  if (!r.ok) throw new Error((j.error && PAY_ERRORS[j.error]) || `결제 서버 오류 (${r.status})`);
  return j as T;
}

/**
 * 그림 파일 — Supabase Storage 비공개 버킷 (공개 주소 없음 · 로그인한 본인 폴더 `<사용자 id>/` 만 · supabase/migrations/0005_bn_images.sql).
 * 받기는 인증 요청으로만 하고, 브라우저 · 서비스 워커 캐시에 남기지 않는다 (cache: 'no-store' · 서비스 워커는 다른 주소 요청을 저장하지 않음).
 */
export const IMAGE_BUCKET = 'bn-images';
export class StorageFail extends Error {
  constructor(
    public reason: 'too-big' | 'type' | 'denied' | 'quota' | 'server',
    message: string,
  ) {
    super(message);
  }
}
const sx = (tok: string, extra: Record<string, string> = {}) => ({ apikey: ANON, Authorization: `Bearer ${tok}`, ...extra });
export interface StoredObject {
  id: string;
  size: number;
  createdAt: string;
}
export function imageStorage(uid: string) {
  const base = `${SYNC_URL}/storage/v1/object`;
  const path = (id: string) => `${encodeURIComponent(uid)}/${id}`;
  const fail = async (r: Response, what: string): Promise<never> => {
    const t = await r.text().catch(() => '');
    if (t.includes('bn_cloud_quota')) throw new StorageFail('quota', '클라우드 저장 한도를 초과했습니다');
    if (t.includes('bn_file_quota')) throw new StorageFail('too-big', '계정의 그림 하나당 크기 한도를 초과했습니다');
    if (r.status === 413 || /EntityTooLarge|too large|exceeded the maximum/i.test(t)) throw new StorageFail('too-big', `${what}: 파일이 너무 큽니다`);
    if (/InvalidMimeType|mime type/i.test(t)) throw new StorageFail('type', `${what}: 허용되지 않는 파일 형식`);
    if (r.status === 403 || /row-level security|Unauthorized|AccessDenied/i.test(t)) throw new StorageFail('denied', `${what}: 서버가 받지 않았습니다`);
    throw new StorageFail('server', `${what}: 서버 오류 (${r.status})`);
  };
  return {
    /** 올리기 — 이미 있으면(같은 내용 = 같은 id) 'exists'. 덮어쓰지 않는다 (x-upsert: false) */
    async put(id: string, blob: Blob, type: string): Promise<'ok' | 'exists'> {
      const r = await authed((tok) => fetch(`${base}/${IMAGE_BUCKET}/${path(id)}`, { method: 'POST', headers: sx(tok, { 'Content-Type': type, 'x-upsert': 'false', 'cache-control': 'max-age=0' }), body: blob, cache: 'no-store' }), uid);
      if (r.ok) return 'ok';
      const t = await r.clone().text().catch(() => '');
      if (r.status === 409 || /Duplicate|already exists|KeyAlreadyExists|ResourceAlreadyExists/i.test(t)) return 'exists';
      return fail(r, '그림 올리기');
    },
    /** 받기 (인증 필요) — 없으면 null */
    async get(id: string): Promise<Blob | null> {
      const r = await authed((tok) => fetch(`${base}/authenticated/${IMAGE_BUCKET}/${path(id)}`, { headers: sx(tok), cache: 'no-store' }), uid);
      if (r.ok) return r.blob();
      const t = await r.clone().text().catch(() => '');
      if (r.status === 404 || /not.?found|NoSuchKey/i.test(t)) return null;
      return fail(r, '그림 받기');
    },
    /** 이 계정 폴더의 파일 목록 (정리 · 삭제용) */
    async list(): Promise<StoredObject[]> {
      const out: StoredObject[] = [];
      for (let offset = 0; ; offset += 1000) {
        const r = await authed((tok) => fetch(`${base}/list/${IMAGE_BUCKET}`, { method: 'POST', headers: sx(tok, { 'Content-Type': 'application/json' }), body: JSON.stringify({ prefix: `${uid}/`, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }), cache: 'no-store' }), uid);
        if (!r.ok) await fail(r, '그림 목록');
        const rows = (await r.json()) as { name: string; created_at?: string; metadata?: { size?: number } | null }[];
        for (const x of rows) if (/^[a-f0-9]{32}$/.test(x.name)) out.push({ id: x.name, size: x.metadata?.size ?? 0, createdAt: x.created_at ?? '' });
        if (rows.length < 1000) return out;
      }
    },
    /** 지우기 (사용자가 확인한 클라우드 자료 삭제 · 정리에서만) */
    async remove(ids: string[]): Promise<number> {
      let n = 0;
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100);
        const r = await authed((tok) => fetch(`${base}/${IMAGE_BUCKET}`, { method: 'DELETE', headers: sx(tok, { 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: chunk.map((id) => `${uid}/${id}`) }), cache: 'no-store' }), uid);
        if (!r.ok) await fail(r, '그림 지우기');
        n += ((await r.json().catch(() => [])) as unknown[]).length;
      }
      return n;
    },
  };
}
export type ImageStorage = ReturnType<typeof imageStorage>;
