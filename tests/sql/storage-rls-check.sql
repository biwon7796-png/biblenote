-- 그림 동기화 SQL(supabase/migrations/0005_bn_images.sql) 실제 PostgreSQL 검증 — 0001~0005 를 차례로 적용하고 정책을 실제로 시험한다.
-- Supabase 가 주는 것만 흉내: auth.users · auth.uid() · auth.jwt() · 역할 anon / authenticated ·
--   storage.buckets / storage.objects (열 이름 · RLS 켬 · anon/authenticated 에 표 권한 — Supabase 와 같은 방식) · storage.foldername().
-- 하나라도 기대와 다르면 'FAIL:' 오류로 멈춘다 (ON_ERROR_STOP). 끝까지 가면 'ALL PASS'.
--   sudo -u postgres psql -X -q -f tests/sql/storage-rls-check.sql   (저장소 최상위에서)
\set ON_ERROR_STOP on
drop database if exists bn_storage_test;
create database bn_storage_test;
\c bn_storage_test
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;
grant usage on schema public to anon, authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222'), ('33333333-3333-3333-3333-333333333333');

create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text not null,
  owner uuid default auth.uid(), owner_id text, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), unique (bucket_id, name)
);
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end $$;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
grant execute on function storage.foldername(text) to anon, authenticated;

\i supabase/migrations/0001_bn_sync.sql
\i supabase/migrations/0002_bn_wipe_marker.sql
\i supabase/migrations/0003_bn_limited_access.sql
\i supabase/migrations/0005_bn_images.sql
\echo '== 0005 두 번 적용해도 그대로 (다시 실행 안전)'
\i supabase/migrations/0005_bn_images.sql
insert into public.bn_allowed_users (user_id, note) values ('11111111-1111-1111-1111-111111111111', 'A'), ('22222222-2222-2222-2222-222222222222', 'B');
-- 같은 프로젝트의 다른(공개) 버킷 — 그림 정책이 다른 버킷에 새지 않는지
insert into storage.buckets (id, name, public) values ('other', 'other', true);
\pset tuples_only on
\pset format unaligned

create function public.t_as(uid text, anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
  perform set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text end, false);
end $$;
grant execute on function public.t_as(text, boolean) to anon, authenticated;
create function public.t_expect_denied(sql text, what text) returns void language plpgsql as $$
declare n int;
begin
  begin
    execute sql;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'FAIL: % — 허용됨 (% 줄)', what, n; end if;
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;
grant execute on function public.t_expect_denied(text, text) to anon, authenticated;

\echo '== 버킷: 비공개 · 파일 10MB · 그림 형식 4가지'
do $$ declare b storage.buckets;
begin
  select * into b from storage.buckets where id = 'bn-images';
  if b.public is distinct from false or b.file_size_limit <> 10485760 or b.allowed_mime_types <> array['image/png', 'image/jpeg', 'image/webp', 'image/gif'] then raise exception 'FAIL: bucket %', row_to_json(b); end if;
end $$;
\echo '== 이미 공개로 바뀌어 있던 버킷도 다시 적용하면 비공개로'
update storage.buckets set public = true where id = 'bn-images';
\i supabase/migrations/0005_bn_images.sql
do $$ begin if (select public from storage.buckets where id = 'bn-images') then raise exception 'FAIL: bucket stayed public'; end if; end $$;

\echo '== A: 자기 폴더에 올리기 · 읽기 · 지우기 가능'
set role authenticated;
select public.t_as('11111111-1111-1111-1111-111111111111');
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', '11111111-1111-1111-1111-111111111111/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"size": 1000}');
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', '11111111-1111-1111-1111-111111111111/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '{"size": 2000}');
do $$ begin
  if (select count(*) from storage.objects) <> 2 then raise exception 'FAIL: A sees %', (select count(*) from storage.objects); end if;
  if (public.bn_image_usage() ->> 'bytes')::bigint <> 3000 or (public.bn_image_usage() ->> 'count')::int <> 2 then raise exception 'FAIL: usage %', public.bn_image_usage(); end if;
end $$;
\echo '== A: 남의 폴더 · 잘못된 이름 · 다른 버킷 · 덮어쓰기(update) 거절'
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '22222222-2222-2222-2222-222222222222/cccccccccccccccccccccccccccccccc')$q$, 'A → B 폴더');
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '11111111-1111-1111-1111-111111111111/../x')$q$, '경로 이름');
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '11111111-1111-1111-1111-111111111111/sub/dddddddddddddddddddddddddddddddd')$q$, '하위 폴더');
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '11111111-1111-1111-1111-111111111111/NOTHEX')$q$, 'id 형식');
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('other', '11111111-1111-1111-1111-111111111111/eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')$q$, '다른 버킷');
select public.t_expect_denied($q$update storage.objects set metadata = '{"size":1}' where name like '11111111%'$q$, '덮어쓰기(update)');

\echo '== B: A 의 그림을 못 봄 · 못 지움 · 사용량에 안 잡힘'
select public.t_as('22222222-2222-2222-2222-222222222222');
do $$ begin
  if (select count(*) from storage.objects) <> 0 then raise exception 'FAIL: B sees A objects'; end if;
  if (public.bn_image_usage() ->> 'count')::int <> 0 then raise exception 'FAIL: B usage'; end if;
end $$;
select public.t_expect_denied($q$delete from storage.objects where name like '11111111%'$q$, 'B 가 A 그림 지우기');

\echo '== C (허용 목록 밖) · 익명 로그인 A · anon 역할: 읽기 0 · 쓰기 거절'
select public.t_as('33333333-3333-3333-3333-333333333333');
do $$ begin if (select count(*) from storage.objects) <> 0 then raise exception 'FAIL: C sees'; end if; end $$;
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '33333333-3333-3333-3333-333333333333/ffffffffffffffffffffffffffffffff')$q$, '허용 목록 밖 C');
select public.t_as('11111111-1111-1111-1111-111111111111', true);
do $$ begin if (select count(*) from storage.objects) <> 0 then raise exception 'FAIL: anonymous A sees'; end if; end $$;
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '11111111-1111-1111-1111-111111111111/ffffffffffffffffffffffffffffffff')$q$, '익명 로그인 A');
reset role;
set role anon;
select public.t_as(null);
do $$ begin if (select count(*) from storage.objects) <> 0 then raise exception 'FAIL: anon sees'; end if; end $$;
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '11111111-1111-1111-1111-111111111111/ffffffffffffffffffffffffffffffff')$q$, 'anon');
do $$ begin
  begin perform public.bn_image_usage(); raise exception 'FAIL: anon usage allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

\echo '== 사용자별 합계 한도(900MB): 넘으면 새 그림 거절 · 지우기는 됨'
set role authenticated;
select public.t_as('11111111-1111-1111-1111-111111111111');
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', '11111111-1111-1111-1111-111111111111/cccccccccccccccccccccccccccccccc', '{"size": 943718400}');
select public.t_expect_denied($q$insert into storage.objects (bucket_id, name) values ('bn-images', '11111111-1111-1111-1111-111111111111/dddddddddddddddddddddddddddddddd')$q$, '한도 넘음');
delete from storage.objects where name = '11111111-1111-1111-1111-111111111111/cccccccccccccccccccccccccccccccc';
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', '11111111-1111-1111-1111-111111111111/dddddddddddddddddddddddddddddddd', '{"size": 10}');

\echo '== 그림 정보 기록 (bn_records kind image): 작은 정보만 · id 형식 · Base64 큰 내용 거절'
do $$ begin
  if public.bn_push('[{"kind":"image","id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","base_rev":0,"deleted":false,"data":{"type":"image/png","w":800,"h":450,"size":1000,"kind":"diagram"},"seen":0}]'::jsonb)->0->>'status' <> 'ok' then raise exception 'FAIL: image record'; end if;
  begin perform public.bn_push('[{"kind":"image","id":"nothex","base_rev":0,"deleted":false,"data":{}}]'::jsonb); raise exception 'FAIL: bad image id accepted';
  exception when check_violation then null; end;
  begin perform public.bn_push(jsonb_build_array(jsonb_build_object('kind','image','id','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','base_rev',0,'deleted',false,'data',jsonb_build_object('b64', repeat('A', 5000))))); raise exception 'FAIL: big image record accepted';
  exception when check_violation then null; end;
end $$;

\echo '== 삭제와 겹친 업로드: seen 이 삭제 표시보다 오래되면 gone (모든 종류) · seen 없는 예전 앱은 기존 동작 · 삭제 뒤 새로 받은 기기는 정상'
do $$ declare before bigint; marker bigint;
begin
  select max(rev) into before from public.bn_records;
  perform public.bn_wipe();
  select rev into marker from public.bn_records where kind = 'meta' and id = 'wiped';
  if public.bn_push(jsonb_build_array(jsonb_build_object('kind','image','id','dddddddddddddddddddddddddddddddd','base_rev',0,'deleted',false,'data','{"size":10}'::jsonb,'seen',before)))->0->>'status' <> 'gone' then raise exception 'FAIL: late image accepted'; end if;
  if public.bn_push(jsonb_build_array(jsonb_build_object('kind','study','id','late','base_rev',0,'deleted',false,'data','{"id":"late"}'::jsonb,'seen',before)))->0->>'status' <> 'gone' then raise exception 'FAIL: late study accepted'; end if;
  if (select count(*) from public.bn_records where kind <> 'meta') <> 0 then raise exception 'FAIL: revived rows'; end if;
  if public.bn_push(jsonb_build_array(jsonb_build_object('kind','image','id','dddddddddddddddddddddddddddddddd','base_rev',0,'deleted',false,'data','{"size":10}'::jsonb,'seen',marker)))->0->>'status' <> 'ok' then raise exception 'FAIL: fresh device rejected'; end if;
  if public.bn_push('[{"kind":"study","id":"old","base_rev":0,"deleted":false,"data":{"id":"old"}}]'::jsonb)->0->>'status' <> 'ok' then raise exception 'FAIL: old client changed'; end if;
end $$;
\echo '== B 는 A 의 그림 기록을 못 봄'
select public.t_as('22222222-2222-2222-2222-222222222222');
do $$ begin if (select count(*) from public.bn_records where kind = 'image') <> 0 then raise exception 'FAIL: B sees image records'; end if; end $$;
reset role;

\echo '== 기존 정책은 그대로 (완화 없음): bn_records 정책 5개 · 제한 정책 유지'
do $$ begin
  if (select count(*) from pg_policies where tablename = 'bn_records') <> 5 then raise exception 'FAIL: bn_records policies %', (select count(*) from pg_policies where tablename = 'bn_records'); end if;
  if (select permissive from pg_policies where tablename = 'bn_records' and policyname = 'bn_limited') <> 'RESTRICTIVE' then raise exception 'FAIL: bn_limited'; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and cmd = 'UPDATE') then raise exception 'FAIL: update policy'; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and roles::text like '%anon%') then raise exception 'FAIL: anon policy'; end if;
end $$;
select policyname, cmd, roles from pg_policies where schemaname = 'storage' order by policyname;
\echo 'ALL PASS'
\c postgres
drop database bn_storage_test;
