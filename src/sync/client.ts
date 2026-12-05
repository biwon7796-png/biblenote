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
    const q = url.searchParams.get('sync');
    if (q === 'preview') localStorage.setItem(PREVIEW, 'on');
    if (q === 'off') localStorage.removeItem(PREVIEW);
    if (q) {
      url.searchParams.delete('sync');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    return localStorage.getItem(PREVIEW) === 'on';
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
async function refresh(s: Session): Promise<Session | null> {
  const r = await fetch(`${SYNC_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
  if (r.status === 400 || r.status === 401) return null;
  if (!r.ok) throw new Error(`세션 갱신 실패 (${r.status})`);
  return store(await r.json());
}
export async function logout() {
  const s = await loadSession();
  await saveSession(null);
  if (s && syncConfigured()) await fetch(`${SYNC_URL}/auth/v1/logout`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${s.access_token}` } }).catch(() => {});
}

export class AuthExpired extends Error {}
/** 로그인은 됐지만 서버가 막음 — 초기 시험 운영의 허용 목록 밖이거나 익명 로그인 계정 */
export class NotAllowed extends Error {
  constructor() {
    super('이 계정은 아직 클라우드 동기화가 허용되지 않았습니다 (초기 시험 운영)');
  }
}
/** 로그인한 사용자 권한으로 요청 (만료 1분 전이면 먼저 갱신, 401 이면 한 번 갱신 후 다시) */
async function authed(call: (tok: string) => Promise<Response>): Promise<Response> {
  let s = await loadSession();
  if (!s) throw new AuthExpired('로그인이 필요합니다');
  if (s.expires_at - Date.now() < 60000) {
    s = await refresh(s);
    if (!s) throw new AuthExpired('로그인이 만료되었습니다');
  }
  let r = await call(s.access_token);
  if (r.status === 401) {
    const n = await refresh(s);
    if (!n) throw new AuthExpired('로그인이 만료되었습니다');
    r = await call(n.access_token);
  }
  return r;
}
export type RpcName = 'bn_pull' | 'bn_push' | 'bn_wipe' | 'bn_image_usage' | 'bn_me' | 'bn_admin_users' | 'bn_admin_set' | 'bn_admin_invite' | 'bn_admin_revoke_invite';
/** 이용 기간이 끝났거나 클라우드 쓰기가 없는 플랜 — 받기 · 내보내기만 (서버 bn_push 의 'bn_read_only') */
export class ReadOnly extends Error {
  constructor() {
    super('이용 기간이 끝나 클라우드에 새로 보내지 않습니다 (받기 · 내보내기는 가능)');
  }
}
/** 이 계정 또는 프로젝트 전체의 클라우드 저장 한도에 이름 (서버 'bn_quota') */
export class QuotaFull extends Error {
  constructor() {
    super('클라우드 저장 한도에 이르러 새 자료를 보내지 못했습니다');
  }
}
/** 서버가 돌려준 BibleNote 오류 코드 → 사용자에게 보일 말 (관리자 기능) */
const SERVER_MSG: Record<string, string> = {
  bn_admin_only: '관리자만 할 수 있습니다',
  bn_not_self: '자기 계정의 플랜은 여기서 바꿀 수 없습니다',
  bn_admin_protected: '관리자 계정은 여기서 바꿀 수 없습니다',
  bn_bad_plan: '알 수 없는 플랜입니다',
  bn_trial_needs_end: '체험은 끝나는 날짜가 필요합니다',
  bn_no_user: '그런 사용자가 없습니다',
};
/** 로그인한 사용자 권한으로 RPC 호출 */
export async function rpc<T>(fn: RpcName, body: unknown): Promise<T> {
  const r = await authed((tok) => fetch(`${SYNC_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  if (!r.ok) {
    const msg = String(((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? '');
    if (msg === 'bn_read_only') throw new ReadOnly();
    if (msg === 'bn_quota') throw new QuotaFull();
    if (SERVER_MSG[msg]) throw new Error(SERVER_MSG[msg]);
    if (r.status === 403) throw new NotAllowed();
    if (r.status === 404) throw new MissingRpc(fn);
    if (r.status === 400 && /violates check constraint|invalid input/i.test(msg)) throw new Error('값이 허용 범위를 벗어났습니다');
    throw new Error(`동기화 서버 오류 (${r.status})`);
  }
  return (await r.json()) as T;
}
/** 서버에 아직 없는 함수 (예: 플랜 기능 적용 전 서버) */
export class MissingRpc extends Error {
  constructor(fn: string) {
    super(`서버에 ${fn} 기능이 아직 없습니다`);
  }
}

/** 이 계정의 이용 권한 · 사용량 (서버가 판단 — supabase/migrations/0006_bn_cloud_plans.sql) */
export type Plan = 'FREE' | 'TRIAL' | 'PREMIUM' | 'EXPIRED' | 'ADMIN' | 'NONE';
export interface Me {
  allowed: boolean;
  plan: Plan;
  effective: Plan;
  cloud_until: string | null;
  active: boolean;
  admin: boolean;
  image_quota: number;
  record_quota: number;
  image_bytes: number;
  image_count: number;
  record_bytes: number;
  record_count: number;
  project: { image_bytes: number; image_limit: number; record_bytes: number; record_limit: number };
}
/** 내 상태 — 플랜 기능이 없는 서버면 null (그때는 예전처럼 허용 목록만으로 동작) */
export async function fetchMe(): Promise<Me | null> {
  try {
    return await rpc<Me>('bn_me', {});
  } catch (e) {
    if (e instanceof MissingRpc) return null;
    throw e;
  }
}

/**
 * 그림 파일 — Supabase Storage 비공개 버킷 (공개 주소 없음 · 로그인한 본인 폴더 `<사용자 id>/` 만 · supabase/migrations/0005_bn_images.sql).
 * 받기는 인증 요청으로만 하고, 브라우저 · 서비스 워커 캐시에 남기지 않는다 (cache: 'no-store' · 서비스 워커는 다른 주소 요청을 저장하지 않음).
 */
export const IMAGE_BUCKET = 'bn-images';
export class StorageFail extends Error {
  constructor(
    public reason: 'too-big' | 'type' | 'denied' | 'server',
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
    if (r.status === 413 || /EntityTooLarge|too large|exceeded the maximum/i.test(t)) throw new StorageFail('too-big', `${what}: 파일이 너무 큽니다`);
    if (/InvalidMimeType|mime type/i.test(t)) throw new StorageFail('type', `${what}: 허용되지 않는 파일 형식`);
    if (r.status === 403 || /row-level security|Unauthorized|AccessDenied/i.test(t)) throw new StorageFail('denied', `${what}: 서버가 받지 않았습니다`);
    throw new StorageFail('server', `${what}: 서버 오류 (${r.status})`);
  };
  return {
    /** 올리기 — 이미 있으면(같은 내용 = 같은 id) 'exists'. 덮어쓰지 않는다 (x-upsert: false) */
    async put(id: string, blob: Blob, type: string): Promise<'ok' | 'exists'> {
      const r = await authed((tok) => fetch(`${base}/${IMAGE_BUCKET}/${path(id)}`, { method: 'POST', headers: sx(tok, { 'Content-Type': type, 'x-upsert': 'false', 'cache-control': 'max-age=0' }), body: blob, cache: 'no-store' }));
      if (r.ok) return 'ok';
      const t = await r.clone().text().catch(() => '');
      if (r.status === 409 || /Duplicate|already exists|KeyAlreadyExists|ResourceAlreadyExists/i.test(t)) return 'exists';
      return fail(r, '그림 올리기');
    },
    /** 받기 (인증 필요) — 없으면 null */
    async get(id: string): Promise<Blob | null> {
      const r = await authed((tok) => fetch(`${base}/authenticated/${IMAGE_BUCKET}/${path(id)}`, { headers: sx(tok), cache: 'no-store' }));
      if (r.ok) return r.blob();
      const t = await r.clone().text().catch(() => '');
      if (r.status === 404 || /not.?found|NoSuchKey/i.test(t)) return null;
      return fail(r, '그림 받기');
    },
    /** 이 계정 폴더의 파일 목록 (정리 · 삭제용) */
    async list(): Promise<StoredObject[]> {
      const out: StoredObject[] = [];
      for (let offset = 0; ; offset += 1000) {
        const r = await authed((tok) => fetch(`${base}/list/${IMAGE_BUCKET}`, { method: 'POST', headers: sx(tok, { 'Content-Type': 'application/json' }), body: JSON.stringify({ prefix: `${uid}/`, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }), cache: 'no-store' }));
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
        const r = await authed((tok) => fetch(`${base}/${IMAGE_BUCKET}`, { method: 'DELETE', headers: sx(tok, { 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: chunk.map((id) => `${uid}/${id}`) }), cache: 'no-store' }));
        if (!r.ok) await fail(r, '그림 지우기');
        n += ((await r.json().catch(() => [])) as unknown[]).length;
      }
      return n;
    },
  };
}
export type ImageStorage = ReturnType<typeof imageStorage>;
