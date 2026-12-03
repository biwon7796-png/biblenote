/* 이용권 결제 검증용 로컬 DB 준비 — 빈 로컬 PostgreSQL 에 Supabase 역할·auth·storage 대역을 만들고
 * supabase/migrations/*.sql 을 순서대로 적용한다. (tests/cloud-plans-db.cjs 와 같은 방식, 실제 Supabase 접속 없음)
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ids = {
  owner: '00000000-0000-0000-0000-00000000000a',
  buyer: '00000000-0000-0000-0000-00000000000b',
  other: '00000000-0000-0000-0000-00000000000c',
  admin: '00000000-0000-0000-0000-00000000000d',
  outsider: '00000000-0000-0000-0000-00000000000e',
};

async function setup(db) {
  const empty = (await db.query("select to_regnamespace('auth') is null value")).rows[0].value;
  assert.equal(empty, true, 'Use an empty database');
  await db.query(`
    do $$begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    end$$;
    create schema auth;
    create schema storage;
    create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
    create function auth.jwt() returns jsonb language sql stable as
      $$select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub', '')::uuid$$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
    create table storage.objects (bucket_id text references storage.buckets(id), name text, metadata jsonb, unique(bucket_id,name));
    create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to authenticated;
    alter table storage.objects enable row level security;
  `);
  const people = Object.entries(ids);
  for (const [name, id] of people) {
    await db.query("insert into auth.users(id, email, raw_app_meta_data) values ($1, $2, '{}')", [id, `${name}@example.test`]);
  }
  const dir = path.join(__dirname, '../supabase/migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (file.endsWith('bn_cloud_plans.sql')) {
      // 기존 운영 계정 상황 재현: 원래 사용자 + 시험 사용자들은 이미 허용 목록, 기존 연구 자료 1건
      await db.query('insert into public.bn_allowed_users(user_id) values ($1)', [ids.owner]);
      await db.query("insert into public.bn_records(user_id,kind,id,rev,data) values ($1,'study','legacy',nextval('public.bn_rev_seq'),'{\"title\":\"original\"}')", [ids.owner]);
    }
    await db.query(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
  // 초대로 들어온 계정과 같은 상태 (FREE). outsider 는 허용 목록 밖.
  await db.query('insert into public.bn_allowed_users(user_id) values ($1),($2),($3)', [ids.buyer, ids.other, ids.admin]);
  await db.query('grant usage on schema public to service_role');
}

module.exports = { setup, ids };
