/* Runs repository migrations and concurrent requests against a fresh local PostgreSQL database.
 * Supabase Auth and Storage tables are local stand-ins. No network calls to Supabase.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { Client } = require('pg');

const url = new URL(process.env.BN_TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:55463/postgres');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Local verification database only');
const owner = '00000000-0000-0000-0000-000000000001';
const other = '00000000-0000-0000-0000-000000000002';
const admin = '00000000-0000-0000-0000-000000000003';
const invitee = '00000000-0000-0000-0000-000000000004';
const procedures = 'public.bn_cloud_status()';
const clients = [];

async function open() {
  const client = new Client({ connectionString: url.href });
  clients.push(client);
  await client.connect();
  return client;
}
async function act(client, user, extra = {}, role = 'authenticated') {
  await client.query('begin');
  await client.query(role === 'anon' ? 'set local role anon' : 'set local role authenticated');
  await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, ...extra })]);
}
const first = async (client, sql, params = []) => (await client.query(sql, params)).rows[0]?.value;
async function call(user, sql, params = [], extra, role) {
  const client = await open();
  try {
    await act(client, user, extra, role);
    const value = await first(client, sql, params);
    await client.query('commit');
    return value;
  } finally {
    await client.end();
    clients.splice(clients.indexOf(client), 1);
  }
}
function item(id, title, more = {}) {
  return JSON.stringify([{ id, kind: 'study', data: { id, title }, base_rev: 0, ...more }]);
}
const push = (uid, payload) => call(uid, 'select public.bn_push($1::jsonb) value', [payload]);
const profile = (uid) => call(uid, `select ${procedures} value`);
const img = (uid, number) => uid + '/' + number.toString(16).padStart(32, '0');
const image = "insert into storage.objects (bucket_id, name, metadata) values ('bn-images', $1, jsonb_build_object('size', $2::bigint))";

async function race(db, a, b, leftUid, rightUid, i, expected) {
  await act(a, leftUid);
  await act(b, rightUid);
  await a.query(image, [img(leftUid, i), 60]);
  const second = b.query(image, [img(rightUid, i + 1), 60]).then(() => null, (error) => error);
  try {
    let waiting = false;
    for (let attempts = 0; attempts < 35; attempts++) {
      waiting = await first(db, "select wait_event_type = 'Lock' value from pg_stat_activity where pid = $1", [b.processID]);
      if (waiting) break;
      await pause(25);
    }
    assert.equal(waiting, true, 'second connection must wait on the server quota lock');
  } finally {
    await a.query('commit');
  }
  assert.match((await second)?.message ?? '', expected);
  await b.query('rollback');
}

async function main() {
  const db = await open();
  assert.equal(await first(db, "select coalesce(to_regnamespace('auth')::text, '') value"), '', 'Use an empty database');
  await db.query(`
    do $$begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    end$$;
    create schema auth;
    create schema storage;
    create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
    create function auth.jwt() returns jsonb language sql stable as
      $$select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
    create table storage.objects (bucket_id text references storage.buckets(id), name text, metadata jsonb, unique(bucket_id,name));
    create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
    grant usage on schema auth, storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    alter table storage.objects enable row level security;
  `);
  await db.query("insert into auth.users(id, email, raw_app_meta_data) values ($1,'owner@example.test','{}'),($2,'other@example.test','{}'),($3,'admin@example.test','{}')", [owner, other, admin]);
  const migrations = path.join(__dirname, '../supabase/migrations');
  const files = fs.readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    if (file.endsWith('bn_cloud_plans.sql')) {
      await db.query('insert into public.bn_allowed_users(user_id) values ($1),($2)', [owner, other]);
      await db.query("insert into public.bn_records(user_id,kind,id,rev,data) values ($1,'study','legacy',nextval('public.bn_rev_seq'),'{\"title\":\"original\"}')", [owner]);
      await db.query(image, [img(owner, 1), 15]);
    }
    await db.query(fs.readFileSync(path.join(migrations, file), 'utf8'));
  }
  assert.equal((await profile(owner)).can_write, true);
  assert.equal((await profile(owner)).image_bytes, 15);
  assert.equal(await call(owner, "select data->>'title' value from public.bn_pull(0) where id='legacy'"), 'original');
  assert.equal(await call(other, "select count(*)::int value from public.bn_pull(0) where id='legacy'"), 0);
  assert.equal(await call(other, "select count(*)::int value from storage.objects"), 0);
  assert.equal(await call(owner, 'select count(*)::int value from public.bn_pull(0)', [], { is_anonymous: true }), 0);
  await assert.rejects(call(null, `select ${procedures}`, [], {}, 'anon'), /permission denied/);
  await assert.rejects(call(other, 'select public.bn_cloud_admin_list()', [], { user_metadata: { is_admin: true }, app_metadata: { role: 'ADMIN' } }), /bn_admin_required/);
  await assert.rejects(call(other, "update public.bn_allowed_users set plan = 'PREMIUM'"), /permission denied/);
  await assert.rejects(call(other, "update public.bn_records set data = '{}'"), /permission denied/);
  console.log('PASS legacy upgrade, ownership, anonymous rejection, server-only roles and RPC-only writes');

  await db.query('insert into bn_private.admins(user_id) values ($1)', [admin]);
  const adminState = await call(admin, 'select public.bn_cloud_admin_list() value');
  await db.query('create policy fixture_other_storage_policy on storage.objects for all to authenticated using (true) with check (true)');
  assert.equal(await call(other, "select count(*)::int value from storage.objects where name like $1", [owner + '/%']), 0);
  assert.equal(adminState.capacity.signup_enabled, false);
  assert.equal((await profile(admin)).is_admin, true);
  assert.equal((await profile(admin)).can_write, false);
  assert.ok(!JSON.stringify(adminState).includes('original'));
  await assert.rejects(push(admin, item('admin', 'cloud')), /bn_plan_read_only/);
  await call(admin, "select public.bn_cloud_invite(' INVITEE@EXAMPLE.TEST ', now() + interval '1 day') value");
  const signup = "insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values ($1,$2,jsonb_build_object('provider',$3::text),jsonb_build_object('email_verified',$4::boolean))";
  await assert.rejects(db.query(signup, [invitee, 'invitee@example.test', 'google', true]), /bn_invitation_required/);
  await db.query('update bn_private.cloud_capacity set signup_enabled = true');
  await assert.rejects(db.query(signup, [invitee, 'not-invited@example.test', 'google', true]), /bn_invitation_required/);
  await assert.rejects(db.query(signup, [invitee, 'invitee@example.test', 'google', false]), /bn_invitation_required/);
  await assert.rejects(db.query(signup, [invitee, 'invitee@example.test', 'email', true]), /bn_invitation_required/);
  await db.query(signup, [invitee, 'Invitee@example.test', 'google', true]);
  assert.equal((await profile(invitee)).status, 'FREE');
  assert.equal((await profile(invitee)).can_read, true);
  await assert.rejects(push(invitee, item('new', 'free')), /bn_plan_read_only/);
  assert.equal((await call(admin, 'select public.bn_cloud_admin_list() value')).invites.length, 0);
  console.log('PASS closed-by-default signup, single-use Google invitation, independent app administrator');

  const set = (uid, plan, window, text = 4096, images = 100, file = 85) =>
    call(admin, 'select public.bn_cloud_set_plan($1,$2,now()+$3::interval,$4,$5,$6)', [uid, plan, window, text, images, file]);
  await assert.rejects(call(admin, "select public.bn_cloud_set_plan($1,'TRIAL','infinity',4096,100,85)", [other]), /bn_plan_invalid/);
  await set(other, 'TRIAL', '1 hour');
  const before = (await push(other, item('private', 'trial note')))[0].rev;
  await call(other, image, [img(other, 2), 10]);
  await set(other, 'TRIAL', '-1 hour');
  assert.equal((await profile(other)).status, 'EXPIRED');
  assert.equal(await call(other, 'select count(*)::int value from public.bn_pull(0)'), 1);
  assert.equal(await call(other, 'select count(*)::int value from storage.objects'), 1);
  await assert.rejects(push(other, item('private', 'change', { base_rev: before })), /bn_plan_read_only/);
  await assert.rejects(call(other, image, [img(other, 3), 1]), /row-level security|bn_plan_read_only/);
  await assert.rejects(call(other, 'select public.bn_wipe()'), /bn_plan_read_only/);
  await set(other, 'PREMIUM', '1 day');
  assert.equal((await push(other, item('private', 'after renewal', { base_rev: before })))[0].status, 'ok');
  console.log('PASS trial expiry preserves private read/export, blocks writes and resumes on renewal');

  await assert.rejects(call(other, image, [img(owner, 10), 10]), /row-level security/);
  await assert.rejects(call(other, image, [img(other, 10), 86]), /bn_file_quota/);
  await assert.rejects(push(other, item('large', 'x'.repeat(5000))), /bn_cloud_quota/);
  assert.equal((await profile(other)).image_bytes, 10);
  const a = await open();
  await act(a, owner);
  // Storage API performs a permission probe inside a transaction which it rolls back.
  await a.query("insert into storage.objects (bucket_id,name,metadata) values ('bn-images',$1,null)", [img(owner, 9)]);
  await a.query('rollback');
  assert.equal((await profile(owner)).image_bytes, 15);
  const b = await open();
  await race(db, a, b, other, other, 20, /bn_cloud_quota/);
  assert.equal((await profile(other)).image_bytes, 70);
  await db.query('update bn_private.cloud_capacity set image_limit = 180');
  await set(other, 'PREMIUM', '1 day', 4096, 200);
  await race(db, a, b, owner, other, 30, /bn_cloud_quota/);
  assert.equal((await profile(owner)).image_bytes, 75);
  assert.equal((await profile(other)).image_bytes, 70);
  const used = await first(db, 'select image_bytes::int value from bn_private.cloud_capacity');
  assert.equal(used, 145);
  console.log('PASS upload size, record quota, no charge for denied writes, real concurrent account and project quotas');

  await call(other, "delete from storage.objects where name=$1 returning 1 value", [img(other, 20)]);
  assert.equal((await profile(other)).image_bytes, 10);
  await assert.rejects(call(other, "select bn_private.bn_wipe()"), /permission denied/);
  assert.equal(await call(other, 'select public.bn_wipe() value'), 1);
  assert.deepEqual(await call(other, 'select array_agg(id order by id) value from public.bn_pull(0)'), ['wiped']);
  assert.equal(await call(owner, "select data->>'title' value from public.bn_pull(0) where id='legacy'"), 'original');
  console.log('PASS explicit cleanup frees quota, existing wipe marker and other-account data preserved');
}

main().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => Promise.allSettled(clients.map((client) => client.end())));
