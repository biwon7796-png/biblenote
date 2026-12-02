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
/** 로그인한 사용자 권한으로 RPC 호출 (만료 1분 전이면 먼저 갱신, 401 이면 한 번 갱신 후 다시) */
export async function rpc<T>(fn: 'bn_pull' | 'bn_push' | 'bn_wipe', body: unknown): Promise<T> {
  let s = await loadSession();
  if (!s) throw new AuthExpired('로그인이 필요합니다');
  if (s.expires_at - Date.now() < 60000) {
    s = await refresh(s);
    if (!s) throw new AuthExpired('로그인이 만료되었습니다');
  }
  const call = (tok: string) => fetch(`${SYNC_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let r = await call(s.access_token);
  if (r.status === 401) {
    const n = await refresh(s);
    if (!n) throw new AuthExpired('로그인이 만료되었습니다');
    r = await call(n.access_token);
  }
  // 403: 로그인은 됐지만 서버가 막음 — 초기 시험 운영의 허용 목록 밖이거나 익명 로그인 계정
  if (r.status === 403) throw new Error('이 계정은 아직 클라우드 동기화가 허용되지 않았습니다 (초기 시험 운영)');
  if (!r.ok) throw new Error(`동기화 서버 오류 (${r.status})`);
  return (await r.json()) as T;
}
