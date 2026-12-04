/* 이용권 결제 E2E 용 로컬 스택 — 이 기기에서만 동작.
 *   /auth/v1/*            Google PKCE 흐름 모양만 흉내 (tests/sync-fake-server.cjs 와 같은 방식)
 *   /rest/v1/rpc/<fn>     실제 로컬 PostgreSQL 함수 호출 (PostgREST 처럼 역할 + JWT claims 설정 → RLS·권한 그대로)
 *   /functions/v1/payments/*  supabase/functions/payments/core.ts 를 그대로 실행 (MockProvider)
 * 시험 조작: /__test/user?u=<이름>  (다음 로그인 사용자)
 */
const http = require('node:http');
const crypto = require('node:crypto');
const { Pool } = require('pg');

async function start({ dbUrl, port = 54321, ids, mockSecret = crypto.randomBytes(24).toString('hex'), origins = [] }) {
  const { createHandler } = await import('../supabase/functions/payments/core.ts');
  const { MockProvider } = await import('../supabase/functions/payments/providers.ts');
  const pool = new Pool({ connectionString: dbUrl, max: 8 });
  const retset = new Map();
  const codes = new Map();
  const access = new Map();
  const refresh = new Map();
  let next = 'buyer';

  async function rpc(fn, args, claims) {
    if (!/^bn_[a-z_]+$/.test(fn)) return { status: 404, body: { code: 'PGRST202', message: 'not found' } };
    const client = await pool.connect();
    try {
      if (!retset.has(fn)) {
        const r = await client.query("select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [fn]);
        if (!r.rows.length) return { status: 404, body: { code: 'PGRST202', message: 'not found' } };
        retset.set(fn, r.rows[0].proretset);
      }
      const names = Object.keys(args ?? {});
      names.forEach((n) => { if (!/^[a-z_]+$/.test(n)) throw new Error('bad arg'); });
      const params = names.map((n) => (args[n] !== null && typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n]));
      const call = `public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})`;
      const sql = retset.get(fn) ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) value from ${call} t` : `select to_jsonb(${call}) value`;
      await client.query('begin');
      await client.query(`set local role ${claims.role}`);
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      try {
        const value = (await client.query(sql, params)).rows[0].value;
        await client.query('commit');
        return { status: 200, body: value };
      } catch (error) {
        await client.query('rollback');
        const status = error.code === '42501' ? (claims.role === 'anon' ? 401 : 403) : 400;
        return { status, body: { code: error.code, message: error.message } };
      }
    } finally {
      client.release();
    }
  }
  const asUser = (uid) => ({ sub: uid, role: 'authenticated', aud: 'authenticated' });
  const unwrap = (r) => { if (r.status !== 200) throw new Error(r.body.message); return r.body; };
  const provider = new MockProvider(mockSecret);
  const handler = createHandler({
    provider,
    allowedOrigins: origins,
    rpcService: async (fn, args) => unwrap(await rpc(fn, args, { role: 'service_role' })),
    rpcUser: async (token, fn, args) => {
      const uid = access.get(token);
      if (!uid) throw new Error('JWT expired');
      return unwrap(await rpc(fn, args, asUser(uid)));
    },
    userFromToken: async (token) => access.get(token) ?? null,
  });
  const issue = (name) => {
    const at = crypto.randomBytes(16).toString('hex');
    const rt = crypto.randomBytes(16).toString('hex');
    access.set(at, ids[name]);
    refresh.set(rt, name);
    return { access_token: at, refresh_token: rt, expires_in: 3600, token_type: 'bearer', user: { id: ids[name], email: `${name}@example.test` } };
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-upsert, cache-control', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' };
    const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    if (req.method === 'OPTIONS') return send(204);
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const p = url.pathname;
        if (p === '/__test/user') { next = url.searchParams.get('u'); return send(200, { ok: true }); }
        if (p === '/auth/v1/authorize') {
          const code = crypto.randomBytes(8).toString('hex');
          codes.set(code, { name: next, challenge: url.searchParams.get('code_challenge') });
          res.writeHead(302, { Location: `${url.searchParams.get('redirect_to')}?code=${code}` });
          return res.end();
        }
        if (p === '/auth/v1/token') {
          const body = raw ? JSON.parse(raw) : {};
          if (url.searchParams.get('grant_type') === 'pkce') {
            const c = codes.get(body.auth_code);
            const ch = crypto.createHash('sha256').update(body.code_verifier ?? '').digest('base64url');
            if (!c || c.challenge !== ch) return send(400, { message: 'bad code' });
            codes.delete(body.auth_code);
            return send(200, issue(c.name));
          }
          const name = refresh.get(body.refresh_token);
          if (!name) return send(400, { message: 'bad refresh' });
          refresh.delete(body.refresh_token);
          return send(200, issue(name));
        }
        if (p === '/auth/v1/logout') return send(204);
        const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
        if (p.startsWith('/functions/v1/payments')) {
          const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : raw });
          const response = await handler(request);
          res.writeHead(response.status, { ...Object.fromEntries(response.headers), ...cors });
          return res.end(await response.text());
        }
        if (p.startsWith('/rest/v1/rpc/')) {
          const uid = access.get(token);
          if (!uid) return send(401, { message: 'JWT expired' });
          const r = await rpc(p.slice('/rest/v1/rpc/'.length), raw ? JSON.parse(raw) : {}, asUser(uid));
          return send(r.status, r.body);
        }
        if (p.startsWith('/storage/v1/object/list/')) return send(200, []);
        return send(404, { message: 'not found' });
      } catch (error) {
        return send(500, { message: error.message });
      }
    });
  });
  await new Promise((resolve) => server.listen(port, resolve));
  return {
    provider, mockSecret, handler,
    tokenFor: (name) => issue(name).access_token,
    close: async () => { await new Promise((r) => server.close(r)); await pool.end(); },
  };
}

module.exports = { start };
