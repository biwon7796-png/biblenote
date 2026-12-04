/* 동기화 시험 — 실제 Supabase 프로젝트용 시험 조작 (tests/sync.cjs 가 SYNC_REAL=1 일 때 가짜 서버 대신 씀)
 *
 * 가짜 서버(sync-fake-server.cjs)의 /__test/* 조작을 실제 서버에서 같은 뜻으로 재현한다:
 *  - 로그인: 합성 시험 계정(이메일 · 비밀번호, 실제 Supabase Auth)으로 세션을 받아 기기(브라우저 프로필)의 세션 자리에 넣고 앱을 다시 연다.
 *            기기마다 따로 로그인한 세션 — 실제 기기와 같다. (Google 로그인 화면 자체는 사람이 해야 해서 이 시험 밖)
 *  - 서버 장애: 그 기기의 Supabase 요청을 503 으로 돌려준다 (실제 서버는 건드리지 않음)
 *  - 토큰 만료: 기기 세션의 만료 시각을 지나게 해 실제 갱신 토큰으로 갱신하게 함 · all 이면 갱신 토큰도 못 쓰게
 *  - 서버 상태 보기: 각 시험 계정으로 bn_pull (RLS 가 걸린 그대로 — 관리자 권한 없음)
 *
 * 환경 변수: SYNC_REAL_URL · SYNC_REAL_KEY(공개용 publishable 키) · SYNC_REAL_CREDS(시험 계정 JSON 파일 — 저장소 밖)
 * 실제 개인 연구 자료는 쓰지 않는다. 시험 자료는 모두 [합성].
 */
const fs = require('fs');

function create() {
  const BASE = process.env.SYNC_REAL_URL;
  const KEY = process.env.SYNC_REAL_KEY;
  const creds = JSON.parse(fs.readFileSync(process.env.SYNC_REAL_CREDS, 'utf8'));
  if (!BASE || !KEY) throw new Error('SYNC_REAL_URL / SYNC_REAL_KEY 필요');
  let next = 'user-a';
  let down = false;
  const calls = { pushedItems: 0 };
  const pages = new Set();
  const reads = {};

  async function signIn(user) {
    const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: creds[user].email, password: creds[user].password }) });
    const j = await r.json();
    if (!r.ok) throw new Error(`시험 계정 로그인 실패 ${user}: ${r.status}`);
    return j;
  }
  const stored = (j) => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + j.expires_in * 1000, user: { id: j.user.id, email: j.user.email } });
  const idb = (p, fn, arg) =>
    p.evaluate(
      ([src, arg]) =>
        new Promise((res, rej) => {
          const r = indexedDB.open('bible-study-notes');
          r.onerror = () => rej(r.error);
          r.onsuccess = () => {
            const db = r.result;
            const tx = db.transaction('meta', 'readwrite');
            const st = tx.objectStore('meta');
            const g = st.get('sync:session');
            g.onsuccess = () => {
              const v = new Function('cur', 'arg', `return (${src})(cur, arg)`)(g.result?.value ?? null, arg);
              if (v) st.put({ key: 'sync:session', value: v });
            };
            tx.oncomplete = () => (db.close(), res());
          };
        }),
      [fn.toString(), arg],
    );

  /** 기기 하나에 실제 로그인 세션을 넣고 앱을 다시 연다 (앱을 열 때 자동 동기화) */
  async function login(p, user = next) {
    const s = stored(await signIn(user));
    await idb(p, (_cur, s) => s, s);
    await p.reload();
    await p.waitForSelector('.verse');
  }
  /** 서버 쪽 상태 — 각 시험 계정으로 bn_pull (RLS 그대로) */
  /** 시작 전 점검: 같은 시험 서버를 다시 쓸 때 이전 실행의 ‘클라우드 자료 삭제’ 표시(meta)만 남아 있어야 한다.
   *  그 표시는 이번 실행의 서버 줄 수에서 뺀다 (이번 실행 중 새로 생긴 표시는 rev 가 커서 그대로 센다). 자료가 남아 있으면 멈춘다. */
  const baseline = {};
  async function prepare() {
    for (const user of ['user-a', 'user-b']) {
      const rows = await rowsOf(user);
      const data = rows.filter((r) => r.kind !== 'meta');
      if (data.length) throw new Error(`시험 서버에 ${user} 자료 ${data.length}줄이 남아 있음 — 먼저 정리`);
      baseline[user] = Math.max(0, ...rows.map((r) => r.rev));
    }
  }
  async function rowsOf(user) {
    if (!reads[user] || reads[user].exp < Date.now() + 120000) {
      const j = await signIn(user);
      reads[user] = { tok: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    }
    const out = [];
    for (let since = 0; ; ) {
      const r = await fetch(`${BASE}/rest/v1/rpc/bn_pull`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${reads[user].tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ since, max_rows: 1000 }) });
      if (!r.ok) throw new Error(`bn_pull ${user} ${r.status}`);
      const rows = await r.json();
      out.push(...rows.map(({ user_id: _u, ...x }) => ({ ...x, user_id: user })));
      if (rows.length < 1000) break;
      since = rows[rows.length - 1].rev;
    }
    return out;
  }
  async function ctl(q) {
    const u = new URL(q, 'http://x');
    if (u.pathname === '/__test/user') return (next = u.searchParams.get('u')), { ok: true };
    if (u.pathname === '/__test/down') return (down = u.searchParams.get('on') === '1'), { down };
    if (u.pathname === '/__test/expire') {
      const all = u.searchParams.get('all') === '1';
      for (const p of pages) if (!p.isClosed()) await idb(p, (cur, all) => cur && { ...cur, expires_at: 0, ...(all ? { refresh_token: 'revoked-by-test' } : {}) }, all);
      return { ok: true };
    }
    if (u.pathname === '/__test/dump') return { rows: [...(await rowsOf('user-a')), ...(await rowsOf('user-b'))].filter((r) => !(r.kind === 'meta' && r.rev <= (baseline[r.user_id] ?? 0))), calls: { ...calls } };
    throw new Error(`알 수 없는 조작 ${q}`);
  }
  /** 기기(브라우저 문맥) 등록: 장애 흉내 · 보낸 항목 수 세기 */
  async function register(p) {
    pages.add(p);
    await p.context().route(`${BASE}/**`, (route) => (down ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"service unavailable (test)"}' }) : route.continue()));
    p.on('requestfinished', async (req) => {
      if (!req.url().includes('/rest/v1/rpc/bn_push')) return;
      const res = await req.response();
      if (res && res.ok()) calls.pushedItems += JSON.parse(req.postData() || '{"items":[]}').items.length;
    });
  }
  return { base: BASE, ctl, login, register, prepare, email: (user) => creds[user].email };
}
module.exports = { create };
