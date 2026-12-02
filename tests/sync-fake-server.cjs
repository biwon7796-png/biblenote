/* 시험용 가짜 Supabase (외부 서비스 대신 이 기기에서만) — 동기화 시험(tests/sync.cjs)이 쓴다.
 * supabase/migrations/0001_bn_sync.sql + 0002_bn_wipe_marker.sql 의 동작을 그대로 흉내: 사용자별 격리(RLS 와 같음) · 서버 판 번호 · 비교 후 교체 · 삭제 기록.
 * 로그인은 Supabase Auth 의 Google PKCE 흐름 모양만 (실제 Google 에 접속하지 않음).
 * 시험 조작: /__test/user?u=… (다음 로그인 사용자) · /__test/down?on=1 (서버 장애) · /__test/expire[?all=1] (접근 토큰 만료 · all 이면 갱신 토큰도) · /__test/dump · /__test/reset
 */
const http = require('http');
const crypto = require('crypto');

function start(port = 54321) {
  let seq = 0;
  let rows = []; // {user_id, kind, id, rev, deleted, data, device}
  const codes = new Map(); // code → {user, challenge}
  const access = new Map(); // token → user
  const refresh = new Map(); // token → user
  let nextUser = 'user-a';
  let down = false;
  const calls = { push: 0, pull: 0, pushedItems: 0 };
  const KINDS = ['study', 'note', 'underline', 'sermon', 'position']; // 'meta' 는 서버만 씀 (삭제 표시)
  const issue = (user) => {
    const at = crypto.randomBytes(16).toString('hex');
    const rt = crypto.randomBytes(16).toString('hex');
    access.set(at, user);
    refresh.set(rt, user);
    return { access_token: at, refresh_token: rt, expires_in: 3600, token_type: 'bearer', user: { id: user, email: `${user}@example.test` } };
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    const send = (code, body, extra = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json', ...cors, ...extra });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(204);
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      const p = url.pathname;
      // ── 시험 조작 ──
      if (p === '/__test/user') return (nextUser = url.searchParams.get('u')), send(200, { ok: true });
      if (p === '/__test/down') return (down = url.searchParams.get('on') === '1'), send(200, { down });
      if (p === '/__test/expire') return access.clear(), url.searchParams.get('all') === '1' && refresh.clear(), send(200, { ok: true });
      if (p === '/__test/reset') return (rows = []), (seq = 0), access.clear(), refresh.clear(), Object.assign(calls, { push: 0, pull: 0, pushedItems: 0 }), send(200, { ok: true });
      if (p === '/__test/dump') return send(200, { rows, calls });
      if (down) return send(503, { message: 'service unavailable' });
      // ── 로그인 (PKCE) ──
      if (p === '/auth/v1/authorize') {
        const code = crypto.randomBytes(8).toString('hex');
        codes.set(code, { user: nextUser, challenge: url.searchParams.get('code_challenge') });
        res.writeHead(302, { Location: `${url.searchParams.get('redirect_to')}?code=${code}` });
        return res.end();
      }
      if (p === '/auth/v1/token') {
        if (!req.headers.apikey) return send(401, { message: 'no apikey' });
        const gt = url.searchParams.get('grant_type');
        if (gt === 'pkce') {
          const c = codes.get(body.auth_code);
          const ch = crypto.createHash('sha256').update(body.code_verifier ?? '').digest('base64url');
          if (!c || c.challenge !== ch) return send(400, { message: 'bad code' });
          codes.delete(body.auth_code);
          return send(200, issue(c.user));
        }
        if (gt === 'refresh_token') {
          const u = refresh.get(body.refresh_token);
          if (!u) return send(400, { message: 'bad refresh' });
          refresh.delete(body.refresh_token);
          return send(200, issue(u));
        }
        return send(400, {});
      }
      if (p === '/auth/v1/logout') return send(204);
      // ── RPC (인증 필수 · 사용자별 격리) ──
      const user = access.get((req.headers.authorization ?? '').replace(/^Bearer /, ''));
      if (p.startsWith('/rest/v1/rpc/') && !user) return send(401, { message: 'JWT expired' });
      if (p === '/rest/v1/rpc/bn_pull') {
        calls.pull++;
        const out = rows.filter((r) => r.user_id === user && r.rev > Number(body.since)).sort((a, b) => a.rev - b.rev).slice(0, Math.min(body.max_rows ?? 500, 1000));
        return send(200, out.map(({ user_id, ...r }) => r));
      }
      if (p === '/rest/v1/rpc/bn_push') {
        calls.push++;
        const out = [];
        for (const it of body.items) {
          calls.pushedItems++;
          if (!KINDS.includes(it.kind)) return send(400, { message: 'bad kind' });
          const cur = rows.find((r) => r.user_id === user && r.kind === it.kind && r.id === it.id);
          if (!cur) {
            const base = it.base_rev || 0;
            if (base === 0 && !it.deleted) {
              const r = { user_id: user, kind: it.kind, id: it.id, rev: ++seq, deleted: false, data: it.data, device: it.device };
              rows.push(r);
              out.push({ kind: it.kind, id: it.id, status: 'ok', rev: r.rev });
            } else if (base === 0) out.push({ kind: it.kind, id: it.id, status: 'ok', rev: 0 });
            else out.push({ kind: it.kind, id: it.id, status: 'gone', rev: 0 });
          } else if (cur.rev === (it.base_rev || 0)) {
            Object.assign(cur, { rev: ++seq, deleted: !!it.deleted, data: it.deleted ? null : it.data, device: it.device });
            out.push({ kind: it.kind, id: it.id, status: 'ok', rev: cur.rev });
          } else out.push({ kind: cur.kind, id: cur.id, status: 'conflict', rev: cur.rev, deleted: cur.deleted, data: cur.data });
        }
        return send(200, out);
      }
      if (p === '/rest/v1/rpc/bn_wipe') {
        const n = rows.filter((r) => r.user_id === user && r.kind !== 'meta').length;
        rows = rows.filter((r) => r.user_id !== user);
        rows.push({ user_id: user, kind: 'meta', id: 'wiped', rev: ++seq, deleted: false, data: { at: new Date().toISOString() }, device: null });
        return send(200, n);
      }
      send(404, {});
    });
  });
  return new Promise((res) => server.listen(port, () => res(server)));
}
module.exports = { start };
if (require.main === module) start(Number(process.argv[2] ?? 54321)).then(() => console.log('fake supabase on', process.argv[2] ?? 54321));
