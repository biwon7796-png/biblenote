/* 시험용 가짜 Supabase (외부 서비스 대신 이 기기에서만) — 동기화 시험(tests/sync.cjs)이 쓴다.
 * supabase/migrations/0001_bn_sync.sql + 0002_bn_wipe_marker.sql 의 동작을 그대로 흉내: 사용자별 격리(RLS 와 같음) · 서버 판 번호 · 비교 후 교체 · 삭제 기록.
 * 로그인은 Supabase Auth 의 Google PKCE 흐름 모양만 (실제 Google 에 접속하지 않음).
 * 0005_bn_images.sql 의 그림 저장소도 흉내: 비공개 버킷 bn-images · `<사용자>/<그림 id>` 본인 폴더만 · 형식 4가지 · 파일 10MB · 사용자별 합계 한도 · 덮어쓰기 없음 ·
 *   공개 주소 없음 · 허용 목록 밖 계정 거절 · 보내는 항목의 seen 이 클라우드 삭제 표시보다 오래되면 'gone'.
 * 플랜(0006): /__test/plans?on=1 이면 bn_me · bn_admin_* 가 생기고 쓰기 · 올리기가 이용 권한을 따른다 (꺼져 있으면 예전 서버 — bn_me 404)
 *   /__test/plan?u=…&plan=…[&until=ISO][&iq=bytes][&rq=bytes]
 * 시험 조작: /__test/user?u=… (다음 로그인 사용자) · /__test/down?on=1 (서버 장애) · /__test/expire[?all=1] (접근 토큰 만료 · all 이면 갱신 토큰도) · /__test/dump · /__test/reset
 *   /__test/deny?u=…&on=1 (허용 목록에서 뺌) · /__test/cap?bytes=… (사용자별 그림 합계 한도) · /__test/cut?up=n&down=n (다음 n 번 전송을 중간에 끊음)
 *   /__test/corrupt?id=… (그 그림을 받을 때 내용을 바꿔 보냄) · /__test/drop?u=…&id=… (기록은 두고 파일만 사라진 상황) · /__test/object?u=…&id=… (파일 내용 sha256)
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
  const calls = { push: 0, pull: 0, pushedItems: 0, uploads: 0, downloads: 0, lists: 0, removes: 0 };
  const KINDS = ['study', 'note', 'underline', 'sermon', 'position', 'image']; // 'meta' 는 서버만 씀 (삭제 표시)
  const MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  let objects = new Map(); // `${user}/${id}` → {buf, type, created}
  const deny = new Set();
  let cap = 943718400;
  const cut = { up: 0, down: 0 };
  const corrupt = new Set();
  // ── 플랜 (0006 흉내) ──
  let plansOn = false;
  const plans = new Map(); // user → { plan, until, iq, rq, note }
  let invites = [];
  const DEF = { image: { ADMIN: 943718400, PREMIUM: 314572800, TRIAL: 104857600 }, record: { ADMIN: 209715200, PREMIUM: 52428800, TRIAL: 20971520 } };
  const effective = (u) => {
    const x = plans.get(u);
    if (!x) return 'NONE';
    if ((x.plan === 'TRIAL' || x.plan === 'PREMIUM') && x.until && new Date(x.until) <= new Date()) return 'EXPIRED';
    if (x.plan === 'TRIAL' && !x.until) return 'EXPIRED';
    return x.plan;
  };
  const active = (u) => !plansOn || ['ADMIN', 'PREMIUM', 'TRIAL'].includes(effective(u));
  const quota = (u, what) => {
    if (!plansOn) return what === 'image' ? cap : Infinity;
    if (!active(u)) return 0;
    const x = plans.get(u);
    return (what === 'image' ? x.iq : x.rq) ?? DEF[what][x.plan] ?? 0;
  };
  const recBytes = (u) => rows.filter((r) => r.user_id === u && r.data).reduce((n, r) => n + JSON.stringify(r.data).length, 0);
  const usage = (user) => [...objects].filter(([k]) => k.startsWith(user + '/')).reduce((n, [, o]) => n + o.buf.length, 0);
  const known = new Set(); // 로그인한 적 있는 계정 (auth.users 흉내)
  const issue = (user) => {
    known.add(user);
    const at = crypto.randomBytes(16).toString('hex');
    const rt = crypto.randomBytes(16).toString('hex');
    access.set(at, user);
    refresh.set(rt, user);
    return { access_token: at, refresh_token: rt, expires_in: 3600, token_type: 'bearer', user: { id: user, email: `${user}@example.test` } };
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-upsert, cache-control', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' };
    const send = (code, body, extra = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json', ...cors, ...extra });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(204);
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      const isJson = !/^image\//.test(req.headers['content-type'] ?? '');
      let body = {};
      try {
        body = isJson && buf.length ? JSON.parse(buf.toString('utf8')) : {};
      } catch {
        return send(400, { message: 'bad json' });
      }
      const p = url.pathname;
      // ── 시험 조작 ──
      if (p === '/__test/plans') return (plansOn = url.searchParams.get('on') === '1'), send(200, { plansOn });
      if (p === '/__test/plan') {
        const q = url.searchParams;
        plans.set(q.get('u'), { plan: q.get('plan'), until: q.get('until') || null, iq: q.get('iq') ? Number(q.get('iq')) : null, rq: q.get('rq') ? Number(q.get('rq')) : null, note: null });
        return send(200, plans.get(q.get('u')));
      }
      if (p === '/__test/plan-of') return send(200, plans.get(url.searchParams.get('u')) ?? null);
      if (p === '/__test/user') return (nextUser = url.searchParams.get('u')), send(200, { ok: true });
      if (p === '/__test/down') return (down = url.searchParams.get('on') === '1'), send(200, { down });
      if (p === '/__test/expire') return access.clear(), url.searchParams.get('all') === '1' && refresh.clear(), send(200, { ok: true });
      if (p === '/__test/reset') return (rows = []), (seq = 0), (objects = new Map()), deny.clear(), (cap = 943718400), corrupt.clear(), Object.assign(cut, { up: 0, down: 0 }), access.clear(), refresh.clear(), (plansOn = false), plans.clear(), known.clear(), (invites = []), Object.assign(calls, { push: 0, pull: 0, pushedItems: 0, uploads: 0, downloads: 0, lists: 0, removes: 0 }), send(200, { ok: true });
      if (p === '/__test/dump') return send(200, { rows, calls, objects: [...objects].map(([k, o]) => ({ key: k, size: o.buf.length, type: o.type })) });
      if (p === '/__test/deny') return (url.searchParams.get('on') === '1' ? deny.add(url.searchParams.get('u')) : deny.delete(url.searchParams.get('u'))), send(200, { ok: true });
      if (p === '/__test/cap') return (cap = Number(url.searchParams.get('bytes'))), send(200, { cap });
      if (p === '/__test/cut') return (cut.up = Number(url.searchParams.get('up') ?? 0)), (cut.down = Number(url.searchParams.get('down') ?? 0)), send(200, cut);
      if (p === '/__test/corrupt') return corrupt.add(url.searchParams.get('id')), send(200, { ok: true });
      if (p === '/__test/drop') return objects.delete(`${url.searchParams.get('u')}/${url.searchParams.get('id')}`), send(200, { ok: true });
      if (p === '/__test/object') {
        const o = objects.get(`${url.searchParams.get('u')}/${url.searchParams.get('id')}`);
        return send(200, o ? { sha: crypto.createHash('sha256').update(o.buf).digest('hex'), size: o.buf.length, type: o.type } : null);
      }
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
      if ((p.startsWith('/rest/v1/rpc/') || p.startsWith('/storage/v1/object/authenticated/') || (p.startsWith('/storage/v1/object/') && req.method !== 'GET')) && !user) return send(401, { message: 'JWT expired' });
      // 허용 목록 밖 (RLS 제한 정책 bn_limited · bn_sync_allowed 와 같음)
      if (user && deny.has(user) && (p.startsWith('/rest/v1/rpc/') || p.startsWith('/storage/'))) return send(403, { message: 'new row violates row-level security policy', statusCode: '403' });
      // ── Storage (비공개 버킷 bn-images) ──
      if (p.startsWith('/storage/v1/object/public/')) return send(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
      const so = p.match(/^\/storage\/v1\/object\/(authenticated\/)?bn-images\/([^/]+)\/([^/]+)$/);
      if (so) {
        const [, auth, owner, id] = so;
        const key = `${decodeURIComponent(owner)}/${id}`;
        if (req.method === 'POST' && !auth) {
          calls.uploads++;
          if (cut.up > 0) return cut.up--, req.socket.destroy();
          if (owner !== user || !/^[0-9a-f]{32}$/.test(id) || usage(user) >= cap || !active(user) || usage(user) >= quota(user, 'image')) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
          if (!MIME.includes(req.headers['content-type'])) return send(400, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type not supported' });
          if (buf.length > 10485760) return send(413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
          if (objects.has(key)) return send(409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
          objects.set(key, { buf, type: req.headers['content-type'], created: new Date().toISOString() });
          return send(200, { Key: `bn-images/${key}` });
        }
        if (req.method === 'GET' && auth) {
          calls.downloads++;
          if (cut.down > 0) return cut.down--, req.socket.destroy();
          const o = owner === user ? objects.get(key) : null;
          if (!o) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
          const out = corrupt.has(id) ? Buffer.concat([o.buf, Buffer.from('x')]) : o.buf;
          res.writeHead(200, { 'Content-Type': o.type, ...cors });
          return res.end(out);
        }
        return send(400, { message: 'bad request' });
      }
      if (p === '/storage/v1/object/list/bn-images' && req.method === 'POST') {
        calls.lists++;
        const pre = String(body.prefix ?? '');
        if (!pre.startsWith(user + '/')) return send(200, []);
        const all = [...objects].filter(([k]) => k.startsWith(pre)).map(([k, o]) => ({ name: k.slice(pre.length), id: k, created_at: o.created, metadata: { size: o.buf.length, mimetype: o.type } }));
        return send(200, all.slice(body.offset ?? 0, (body.offset ?? 0) + (body.limit ?? 100)));
      }
      if (p === '/storage/v1/object/bn-images' && req.method === 'DELETE') {
        calls.removes++;
        const out = [];
        for (const k of body.prefixes ?? []) if (k.startsWith(user + '/') && objects.delete(k)) out.push({ name: k });
        return send(200, out);
      }
      if (p === '/rest/v1/rpc/bn_image_usage') {
        const mine = [...objects].filter(([k]) => k.startsWith(user + '/'));
        return send(200, { bytes: mine.reduce((n, [, o]) => n + o.buf.length, 0), count: mine.length });
      }
      if (p === '/rest/v1/rpc/bn_pull') {
        calls.pull++;
        const out = rows.filter((r) => r.user_id === user && r.rev > Number(body.since)).sort((a, b) => a.rev - b.rev).slice(0, Math.min(body.max_rows ?? 500, 1000));
        return send(200, out.map(({ user_id, ...r }) => r));
      }
      if (plansOn && p === '/rest/v1/rpc/bn_me') {
        const x = plans.get(user);
        const mine = [...objects].filter(([k]) => k.startsWith(user + '/'));
        return send(200, {
          allowed: !!x, plan: x?.plan ?? 'NONE', effective: effective(user), cloud_until: x?.until ?? null, active: !!x && active(user), admin: x?.plan === 'ADMIN',
          image_quota: x ? quota(user, 'image') : 0, record_quota: x ? quota(user, 'record') : 0,
          image_bytes: usage(user), image_count: mine.length, record_bytes: recBytes(user),
          record_count: rows.filter((r) => r.user_id === user && !r.deleted && r.kind !== 'meta').length,
          project: { image_bytes: [...objects.values()].reduce((n, o) => n + o.buf.length, 0), image_limit: 943718400, record_bytes: rows.length * 200, record_limit: 419430400 },
        });
      }
      if (plansOn && p.startsWith('/rest/v1/rpc/bn_admin_')) {
        if (plans.get(user)?.plan !== 'ADMIN') return send(403, { code: '42501', message: 'bn_admin_only' });
        if (p === '/rest/v1/rpc/bn_admin_users') {
          const ids = [...new Set([...plans.keys(), ...known, ...rows.map((r) => r.user_id)])];
          return send(200, {
            users: ids.map((u) => {
              const x = plans.get(u);
              const mine = [...objects].filter(([k]) => k.startsWith(u + '/'));
              return { user_id: u, email: `${u}@example.test`, allowed: !!x, plan: x?.plan ?? null, effective: effective(u), cloud_until: x?.until ?? null, image_quota: x ? (x.iq ?? DEF.image[x.plan] ?? 0) : null, record_quota: x ? (x.rq ?? DEF.record[x.plan] ?? 0) : null, note: x?.note ?? null, record_count: rows.filter((r) => r.user_id === u && !r.deleted && r.kind !== 'meta').length, record_bytes: recBytes(u), image_count: mine.length, image_bytes: mine.reduce((n, [, o]) => n + o.buf.length, 0), last_sync: null };
            }),
            invites,
            project: { image_bytes: [...objects.values()].reduce((n, o) => n + o.buf.length, 0), image_limit: 943718400, record_bytes: rows.length * 200, record_limit: 419430400 },
            signups: 'closed',
          });
        }
        if (p === '/rest/v1/rpc/bn_admin_set') {
          if (!['FREE', 'TRIAL', 'PREMIUM', 'EXPIRED'].includes(body.p_plan)) return send(400, { code: '22023', message: 'bn_bad_plan' });
          if (body.p_plan === 'TRIAL' && !body.p_until) return send(400, { code: '22023', message: 'bn_trial_needs_end' });
          if (body.p_user === user) return send(403, { code: '42501', message: 'bn_not_self' });
          if (plans.get(body.p_user)?.plan === 'ADMIN') return send(403, { code: '42501', message: 'bn_admin_protected' });
          plans.set(body.p_user, { plan: body.p_plan, until: body.p_until ?? null, iq: body.p_image_quota ?? null, rq: body.p_record_quota ?? null, note: body.p_note ?? null });
          return send(200, { user_id: body.p_user, plan: body.p_plan });
        }
        if (p === '/rest/v1/rpc/bn_admin_invite') {
          if (!['FREE', 'TRIAL', 'PREMIUM'].includes(body.p_plan)) return send(400, { code: '22023', message: 'bn_bad_plan' });
          const email = String(body.p_email).trim().toLowerCase();
          invites = [{ email, plan: body.p_plan, days: body.p_days ?? null, expires_at: new Date(Date.now() + 14 * 864e5).toISOString(), used_at: null }, ...invites.filter((i) => i.email !== email)];
          return send(200, { email, plan: body.p_plan });
        }
        if (p === '/rest/v1/rpc/bn_admin_revoke_invite') {
          const n = invites.length;
          invites = invites.filter((i) => i.email !== String(body.p_email).toLowerCase() || i.used_at);
          return send(200, invites.length < n);
        }
      }
      if (p === '/rest/v1/rpc/bn_push') {
        calls.push++;
        if (!active(user)) return send(403, { code: '42501', message: 'bn_read_only', hint: 'plan' });
        if (plansOn && body.items.some((it) => !it.deleted) && recBytes(user) >= quota(user, 'record')) return send(400, { code: 'P0001', message: 'bn_quota', hint: 'record' });
        const out = [];
        const wiped = rows.find((r) => r.user_id === user && r.kind === 'meta' && r.id === 'wiped');
        for (const it of body.items) {
          calls.pushedItems++;
          if (!KINDS.includes(it.kind)) return send(400, { message: 'bad kind' });
          if (it.kind === 'image' && (!/^[0-9a-f]{32}$/.test(it.id) || JSON.stringify(it.data ?? null).length > 2048)) return send(400, { message: 'bn_records_image_small' });
          if (wiped && 'seen' in it && Number(it.seen ?? 0) < wiped.rev) {
            out.push({ kind: it.kind, id: it.id, status: 'gone', rev: 0 });
            continue;
          }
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
