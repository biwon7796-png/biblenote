-- BibleNote Cloud (0006 플랜 · 한도 · 관리자, 0007 초대 가입) 실제 PostgreSQL 검증 — 0001~0007 을 차례로 적용하고 정책을 실제로 시험한다.
-- Supabase 가 주는 것만 흉내 (storage-rls-check.sql 과 같은 방식) + auth.users 의 email · is_anonymous · raw_app_meta_data.
-- 하나라도 기대와 다르면 'FAIL:' 오류로 멈춘다 (ON_ERROR_STOP). 끝까지 가면 'ALL PASS'.
--   sudo -u postgres psql -X -q -f tests/sql/cloud-plans-check.sql   (저장소 최상위에서 · 빈 시험용 DB 를 만들고 끝나면 지움)
\set ON_ERROR_STOP on
drop database if exists bn_cloud_test;
create database bn_cloud_test;
\c bn_cloud_test
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, raw_app_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;
grant usage on schema public to anon, authenticated;
-- A = 기존 허용 사용자(관리자 Captain 역할) · B, C, D = 다른 사용자 · E = 허용 목록 밖
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'admin@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.test'),
  ('dddddddd-0000-0000-0000-000000000004', 'd@example.test'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'e@example.test');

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
\i supabase/migrations/0004_bn_block_new_signups.sql
\i supabase/migrations/0005_bn_images.sql
-- 지금 운영과 같은 상태: 허용 목록에 관리자 한 명 + 그 사람의 기존 자료
insert into public.bn_allowed_users (user_id, note) values ('aaaaaaaa-0000-0000-0000-000000000001', 'owner');
insert into public.bn_records (user_id, kind, id, rev, data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'study', 'keep-1', nextval('public.bn_rev_seq'), '{"id":"keep-1","title":"기존 연구","rich":"<p>본문 비밀</p>"}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'note', 'keep-2', nextval('public.bn_rev_seq'), '{"id":"keep-2","text":"기존 필기"}');
create temp table before_rows as select user_id, kind, id, rev, data from public.bn_records;

\i supabase/migrations/0006_bn_cloud_plans.sql
\echo '== 0006 두 번 적용해도 그대로 (다시 실행 안전)'
\i supabase/migrations/0006_bn_cloud_plans.sql

\pset tuples_only on
\pset format unaligned
create function public.t_as(uid text, anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
  perform set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anon)::text end, false);
end $$;
grant execute on function public.t_as(text, boolean) to anon, authenticated;
-- sql 이 거절되어야 함 (권한 · 검사 오류 · 앱용 오류 코드 P0001 · 잘못된 값). 실행되면 FAIL
create function public.t_denied(sql text, what text) returns void language plpgsql as $$
declare n int; ran boolean := false;
begin
  begin
    execute sql;
    get diagnostics n = row_count;
    ran := n > 0 or sql ilike 'select%';
  exception when insufficient_privilege or check_violation or raise_exception or invalid_parameter_value or not_null_violation then null;
  end;
  -- 오류 처리 바깥에서 알린다 (FAIL 자체가 위 처리에 삼켜지지 않게)
  if ran then raise exception 'FAIL: % — 허용됨', what; end if;
end $$;
grant execute on function public.t_denied(text, text) to anon, authenticated;
create function public.t_push(kind text, id text, data jsonb, base bigint default 0, del boolean default false) returns text language sql as $$
  select public.bn_push(jsonb_build_array(jsonb_build_object('kind', kind, 'id', id, 'base_rev', base, 'deleted', del, 'data', data, 'seen', 999999999))) -> 0 ->> 'status';
$$;
grant execute on function public.t_push(text, text, jsonb, bigint, boolean) to authenticated;

\echo '== 이전: 기존 허용 사용자는 ADMIN · 기존 자료 그대로 · 열 기본값'
do $$ begin
  if (select plan from public.bn_allowed_users where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') <> 'ADMIN' then raise exception 'FAIL: owner not ADMIN'; end if;
  if exists (select user_id, kind, id, rev, data from before_rows except select user_id, kind, id, rev, data from public.bn_records) then raise exception 'FAIL: data changed by migration'; end if;
  if (select count(*) from public.bn_records) <> 2 then raise exception 'FAIL: row count'; end if;
  if (select column_default from information_schema.columns where table_name = 'bn_allowed_users' and column_name = 'plan') not like '%FREE%' then raise exception 'FAIL: default plan'; end if;
end $$;

\echo '== 관리자 A: 상태 · 쓰기 가능 · 사용자 승인 · 플랜 · 기한 · 한도'
set role authenticated;
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001');
do $$ declare me jsonb := public.bn_me();
begin
  if me ->> 'effective' <> 'ADMIN' or not (me ->> 'active')::boolean or not (me ->> 'admin')::boolean then raise exception 'FAIL: admin me %', me; end if;
  if (me ->> 'record_count')::int <> 2 or (me ->> 'image_quota')::bigint <> 943718400 then raise exception 'FAIL: admin usage %', me; end if;
  if public.t_push('study', 'a-new', '{"id":"a-new"}') <> 'ok' then raise exception 'FAIL: admin push'; end if;
  perform public.bn_admin_set('bbbbbbbb-0000-0000-0000-000000000002', 'PREMIUM', null, null, 1000, '시험 B');
  perform public.bn_admin_set('cccccccc-0000-0000-0000-000000000003', 'TRIAL', now() + interval '7 days', 0, null, '시험 C');
  perform public.bn_admin_set('dddddddd-0000-0000-0000-000000000004', 'PREMIUM', now() - interval '1 day', null, null, '기한 지난 D');
end $$;
\echo '== 관리자 보호: 자기 자신 · ADMIN 주기 · 잘못된 값 · 기한 없는 체험 · 없는 사용자 거절'
select public.t_denied($q$select public.bn_admin_set('aaaaaaaa-0000-0000-0000-000000000001', 'FREE')$q$, '자기 자신 강등');
select public.t_denied($q$select public.bn_admin_set('bbbbbbbb-0000-0000-0000-000000000002', 'ADMIN')$q$, 'ADMIN 주기');
select public.t_denied($q$select public.bn_admin_set('bbbbbbbb-0000-0000-0000-000000000002', 'GOLD')$q$, '없는 플랜');
select public.t_denied($q$select public.bn_admin_set('bbbbbbbb-0000-0000-0000-000000000002', 'TRIAL', null)$q$, '기한 없는 체험');
select public.t_denied($q$select public.bn_admin_set('bbbbbbbb-0000-0000-0000-000000000002', 'PREMIUM', null, 999999999999)$q$, '한도 범위 밖');
select public.t_denied($q$select public.bn_admin_set('99999999-0000-0000-0000-000000000009', 'PREMIUM')$q$, '없는 사용자');
\echo '== 관리자 목록: 집계만 · 노트 본문 없음 · 관리자도 남의 기록 줄은 못 봄'
do $$ declare j jsonb := public.bn_admin_users(); t text := j::text;
begin
  if jsonb_array_length(j -> 'users') <> 5 then raise exception 'FAIL: users %', jsonb_array_length(j -> 'users'); end if;
  if t like '%본문 비밀%' or t like '%기존 연구%' or t like '%"rich"%' or t like '%"data"%' then raise exception 'FAIL: admin list leaks content'; end if;
  if (select (u ->> 'record_count')::int from jsonb_array_elements(j -> 'users') u where u ->> 'email' = 'admin@example.test') <> 3 then raise exception 'FAIL: admin count'; end if;
  if (select u ->> 'effective' from jsonb_array_elements(j -> 'users') u where u ->> 'email' = 'd@example.test') <> 'EXPIRED' then raise exception 'FAIL: D effective'; end if;
  if (select u ->> 'allowed' from jsonb_array_elements(j -> 'users') u where u ->> 'email' = 'e@example.test') <> 'false' then raise exception 'FAIL: E allowed'; end if;
  if j ->> 'signups' <> 'closed' then raise exception 'FAIL: signups %', j ->> 'signups'; end if;
end $$;

\echo '== PREMIUM B: 쓰기 가능 · 자기 것만 보임 · 기록 한도(1000B) 넘으면 bn_quota · 삭제 표시는 한도와 관계없이 됨'
select public.t_as('bbbbbbbb-0000-0000-0000-000000000002');
do $$ declare me jsonb := public.bn_me();
begin
  if me ->> 'effective' <> 'PREMIUM' or not (me ->> 'active')::boolean or (me ->> 'admin')::boolean then raise exception 'FAIL: B me %', me; end if;
  if (me ->> 'record_quota')::bigint <> 1000 or (me ->> 'image_quota')::bigint <> 314572800 then raise exception 'FAIL: B quotas %', me; end if;
  if (select count(*) from public.bn_records) <> 0 then raise exception 'FAIL: B sees others'; end if;
  if public.t_push('study', 'b1', jsonb_build_object('id', 'b1', 'rich', repeat('가', 600))) <> 'ok' then raise exception 'FAIL: B first push'; end if;
  begin perform public.t_push('study', 'b2', '{"id":"b2"}'); raise exception 'FAIL: B over quota accepted';
  exception when raise_exception then if sqlerrm <> 'bn_quota' then raise; end if; end;
  perform public.t_denied($q$insert into public.bn_records (user_id, kind, id, rev, data) values ('bbbbbbbb-0000-0000-0000-000000000002', 'study', 'direct', 1, '{"x":1}')$q$, 'B 직접 넣기 (한도 넘음)');
  if public.t_push('study', 'b1', null, (select rev from public.bn_records where id = 'b1'), true) <> 'ok' then raise exception 'FAIL: B delete over quota'; end if;
  if public.t_push('study', 'b3', '{"id":"b3"}') <> 'ok' then raise exception 'FAIL: B write after freeing space'; end if;
end $$;
\echo '== 위조 방지: 앱 사용자는 플랜 · 기한 · 한도 · 허용 목록 · 초대를 바꿀 수 없다 (토큰 값도 무시)'
select public.t_denied($q$update public.bn_allowed_users set plan = 'ADMIN' where user_id = auth.uid()$q$, 'B 자기 플랜 올리기');
select public.t_denied($q$update public.bn_allowed_users set cloud_until = null, record_quota = 209715200$q$, 'B 한도 바꾸기');
select public.t_denied($q$insert into public.bn_allowed_users (user_id, plan) values ('eeeeeeee-0000-0000-0000-000000000005', 'PREMIUM')$q$, 'B 남 승인');
select public.t_denied($q$delete from public.bn_allowed_users$q$, 'B 허용 목록 지우기');
select public.t_denied($q$select * from public.bn_invites$q$, 'B 초대 목록 보기');
select public.t_denied($q$select public.bn_admin_users()$q$, 'B 관리자 목록');
select public.t_denied($q$select public.bn_admin_set('cccccccc-0000-0000-0000-000000000003', 'PREMIUM')$q$, 'B 관리자 설정');
select public.t_denied($q$select public.bn_admin_invite('x@example.test', 'PREMIUM')$q$, 'B 초대');
do $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'bbbbbbbb-0000-0000-0000-000000000002', 'role', 'authenticated', 'plan', 'ADMIN', 'app_metadata', json_build_object('plan', 'ADMIN'))::text, false);
  if public.bn_is_admin() or (public.bn_me() ->> 'effective') <> 'PREMIUM' then raise exception 'FAIL: token claim trusted'; end if;
end $$;

\echo '== TRIAL C (그림 한도 0): 기록 쓰기 됨 · 그림 올리기 거절'
select public.t_as('cccccccc-0000-0000-0000-000000000003');
do $$ begin
  if public.bn_me() ->> 'effective' <> 'TRIAL' then raise exception 'FAIL: C plan'; end if;
  if public.t_push('study', 'c1', '{"id":"c1"}') <> 'ok' then raise exception 'FAIL: C push'; end if;
end $$;
select public.t_denied($q$insert into storage.objects (bucket_id, name, metadata) values ('bn-images', 'cccccccc-0000-0000-0000-000000000003/cccccccccccccccccccccccccccccccc', '{"size":10}')$q$, 'C 그림 한도 0');

\echo '== 기한 지난 D (PREMIUM, 어제까지): EXPIRED — 받기 · 내보내기 · 그림 받기/지우기 됨 · 새 쓰기 · 올리기 거절 · 자료 삭제 없음'
reset role;
insert into public.bn_records (user_id, kind, id, rev, data) values ('dddddddd-0000-0000-0000-000000000004', 'study', 'd-old', nextval('public.bn_rev_seq'), '{"id":"d-old"}');
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', 'dddddddd-0000-0000-0000-000000000004/dddddddddddddddddddddddddddddddd', '{"size":10}');
set role authenticated;
select public.t_as('dddddddd-0000-0000-0000-000000000004');
do $$ declare me jsonb := public.bn_me();
begin
  if me ->> 'effective' <> 'EXPIRED' or (me ->> 'active')::boolean or me ->> 'plan' <> 'PREMIUM' then raise exception 'FAIL: D me %', me; end if;
  if (select count(*) from public.bn_pull(0, 500)) <> 1 then raise exception 'FAIL: D pull'; end if;
  if (select count(*) from storage.objects) <> 1 then raise exception 'FAIL: D image read'; end if;
  begin perform public.t_push('study', 'd-new', '{"id":"d-new"}'); raise exception 'FAIL: D push accepted';
  exception when insufficient_privilege then if sqlerrm <> 'bn_read_only' then raise; end if; end;
end $$;
select public.t_denied($q$insert into public.bn_records (user_id, kind, id, rev, data) values ('dddddddd-0000-0000-0000-000000000004', 'study', 'direct', 1, '{}')$q$, 'D 직접 넣기');
select public.t_denied($q$update public.bn_records set data = '{"x":1}' where id = 'd-old'$q$, 'D 직접 고치기');
select public.t_denied($q$insert into storage.objects (bucket_id, name, metadata) values ('bn-images', 'dddddddd-0000-0000-0000-000000000004/eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', '{"size":10}')$q$, 'D 그림 올리기');
reset role;
do $$ begin
  if (select count(*) from public.bn_records where user_id = 'dddddddd-0000-0000-0000-000000000004') <> 1 then raise exception 'FAIL: D data removed'; end if;
  if (select count(*) from storage.objects where name like 'dddddddd%') <> 1 then raise exception 'FAIL: D image removed'; end if;
end $$;
\echo '== 다시 구독(관리자가 기한 연장): D 쓰기 다시 됨 · 예전 자료 그대로'
set role authenticated;
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.bn_admin_set('dddddddd-0000-0000-0000-000000000004', 'PREMIUM', now() + interval '30 days') is not null;
select public.t_as('dddddddd-0000-0000-0000-000000000004');
do $$ begin
  if public.bn_me() ->> 'effective' <> 'PREMIUM' then raise exception 'FAIL: D resumed'; end if;
  if public.t_push('study', 'd-new', '{"id":"d-new"}') <> 'ok' then raise exception 'FAIL: D push after resume'; end if;
  if (select count(*) from public.bn_records) <> 2 then raise exception 'FAIL: D rows after resume'; end if;
end $$;
\echo '== 관리자가 멈춤(EXPIRED): 만료와 같음 · 만료된 사용자도 자기 클라우드 자료 삭제(bn_wipe)는 가능'
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.bn_admin_set('dddddddd-0000-0000-0000-000000000004', 'EXPIRED') is not null;
select public.t_as('dddddddd-0000-0000-0000-000000000004');
do $$ begin
  if (public.bn_me() ->> 'active')::boolean then raise exception 'FAIL: D stopped active'; end if;
  if public.bn_wipe() <> 2 then raise exception 'FAIL: D wipe'; end if;
  if (select count(*) from public.bn_records where kind <> 'meta') <> 0 then raise exception 'FAIL: D wipe rows'; end if;
end $$;
select public.t_denied($q$insert into public.bn_records (user_id, kind, id, rev, data) values ('dddddddd-0000-0000-0000-000000000004', 'meta', 'other', 1, '{}')$q$, 'D 다른 meta 줄');

\echo '== 허용 목록 밖 E · 익명 로그인 A · anon: 기존처럼 전부 거절'
select public.t_as('eeeeeeee-0000-0000-0000-000000000005');
do $$ declare me jsonb := public.bn_me();
begin
  if (me ->> 'allowed')::boolean or me ->> 'effective' <> 'NONE' or (me ->> 'active')::boolean then raise exception 'FAIL: E me %', me; end if;
  if (select count(*) from public.bn_records) <> 0 then raise exception 'FAIL: E sees'; end if;
end $$;
select public.t_denied($q$select public.t_push('study', 'e1', '{"id":"e1"}')$q$, 'E 보내기');
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001', true);
do $$ begin
  if public.bn_is_admin() or public.bn_cloud_active() then raise exception 'FAIL: anonymous admin'; end if;
end $$;
select public.t_denied($q$select public.bn_admin_users()$q$, '익명 로그인 관리자 목록');
reset role;
set role anon;
select public.t_as(null);
select public.t_denied($q$select public.bn_me()$q$, 'anon bn_me');
select public.t_denied($q$select public.bn_admin_users()$q$, 'anon 관리자 목록');
select public.t_denied($q$select public.bn_project_usage()$q$, 'anon 프로젝트 사용량');
reset role;

\echo '== 프로젝트 전체 한도: 버킷 합계가 900MB 에 이르면 누구의 새 그림도 거절'
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', 'bbbbbbbb-0000-0000-0000-000000000002/ffffffffffffffffffffffffffffffff', '{"size":943718400}');
set role authenticated;
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.t_denied($q$insert into storage.objects (bucket_id, name, metadata) values ('bn-images', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"size":10}')$q$, '프로젝트 한도');
reset role;
delete from storage.objects where name like 'bbbbbbbb%';
set role authenticated;
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"size":10}');
\echo '== 초대 (0006: 목록만 · 가입 정책은 그대로 막힘)'
select public.bn_admin_invite('New@Example.test', 'TRIAL', 14, null, null, '초대 시험') is not null;
select public.bn_admin_invite('later@example.test', 'PREMIUM') is not null;
select public.t_denied($q$select public.bn_admin_invite('bad', 'PREMIUM')$q$, '잘못된 이메일');
select public.t_denied($q$select public.bn_admin_invite('x@example.test', 'ADMIN')$q$, 'ADMIN 초대');
do $$ begin if jsonb_array_length(public.bn_admin_users() -> 'invites') <> 2 then raise exception 'FAIL: invites'; end if; end $$;
do $$ begin if not public.bn_admin_revoke_invite('later@example.test') then raise exception 'FAIL: revoke'; end if; end $$;
reset role;
select public.t_denied($q$insert into auth.users (id, email, raw_app_meta_data) values ('12121212-0000-0000-0000-000000000012', 'new@example.test', '{"provider":"google"}')$q$, '0006 만으로는 가입 여전히 막힘');

\echo '== 0007 적용 (초대 가입): 초대받은 Google 계정만 · 즉시 체험 플랜 · 초대는 한 번만'
\i supabase/migrations/0007_bn_invite_signups.sql
\i supabase/migrations/0007_bn_invite_signups.sql
select public.t_denied($q$insert into auth.users (id, email, raw_app_meta_data) values ('13131313-0000-0000-0000-000000000013', 'stranger@example.test', '{"provider":"google"}')$q$, '초대 없음');
select public.t_denied($q$insert into auth.users (id, email, raw_app_meta_data) values ('14141414-0000-0000-0000-000000000014', 'new@example.test', '{"provider":"email"}')$q$, 'Google 아닌 가입');
select public.t_denied($q$insert into auth.users (id, email, is_anonymous, raw_app_meta_data) values ('15151515-0000-0000-0000-000000000015', null, true, '{"provider":"anonymous"}')$q$, '익명 가입');
insert into auth.users (id, email, raw_app_meta_data) values ('12121212-0000-0000-0000-000000000012', 'new@example.test', '{"provider":"google"}');
do $$ declare a public.bn_allowed_users;
begin
  select * into a from public.bn_allowed_users where user_id = '12121212-0000-0000-0000-000000000012';
  if a.plan <> 'TRIAL' or a.cloud_until < now() + interval '13 days' or a.cloud_until > now() + interval '15 days' then raise exception 'FAIL: invited user %', row_to_json(a); end if;
  if (select used_by from public.bn_invites where email = 'new@example.test') <> '12121212-0000-0000-0000-000000000012' then raise exception 'FAIL: invite not used'; end if;
end $$;
delete from auth.users where id = '12121212-0000-0000-0000-000000000012';
select public.t_denied($q$insert into auth.users (id, email, raw_app_meta_data) values ('16161616-0000-0000-0000-000000000016', 'new@example.test', '{"provider":"google"}')$q$, '쓴 초대 다시');
update public.bn_invites set used_at = null, expires_at = now() - interval '1 minute' where email = 'new@example.test';
select public.t_denied($q$insert into auth.users (id, email, raw_app_meta_data) values ('17171717-0000-0000-0000-000000000017', 'new@example.test', '{"provider":"google"}')$q$, '기한 지난 초대');
update auth.users set email = 'admin2@example.test' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update auth.users set email = 'admin@example.test' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select public.t_as('aaaaaaaa-0000-0000-0000-000000000001');
do $$ begin if public.bn_admin_users() ->> 'signups' <> 'invite' then raise exception 'FAIL: signups invite'; end if; end $$;
reset role;

\echo '== 기존 정책은 그대로 (완화 없음): 0005 까지의 정책 이름 · 조건 유지 + 제한 정책 2개 추가'
do $$ begin
  if (select count(*) from pg_policies where tablename = 'bn_records') <> 7 then raise exception 'FAIL: bn_records policies %', (select count(*) from pg_policies where tablename = 'bn_records'); end if;
  if (select count(*) from pg_policies where tablename = 'bn_records' and permissive = 'RESTRICTIVE') <> 3 then raise exception 'FAIL: restrictive'; end if;
  if (select qual from pg_policies where tablename = 'bn_records' and policyname = 'bn_select_own') not like '%auth.uid()%' then raise exception 'FAIL: select_own'; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and cmd = 'UPDATE') then raise exception 'FAIL: update policy'; end if;
  if exists (select 1 from pg_policies where roles::text like '%anon%') then raise exception 'FAIL: anon policy'; end if;
  if (select with_check from pg_policies where policyname = 'bn_img_insert') not like '%bn_sync_allowed%943718400%' then raise exception 'FAIL: img insert lost 0005 conditions'; end if;
  if exists (select 1 from information_schema.role_table_grants where table_name in ('bn_allowed_users', 'bn_invites') and grantee in ('authenticated', 'anon') and privilege_type <> 'SELECT') then raise exception 'FAIL: write grants'; end if;
  if exists (select 1 from information_schema.role_table_grants where table_name = 'bn_invites' and grantee in ('authenticated', 'anon')) then raise exception 'FAIL: invites grants'; end if;
end $$;
\echo 'ALL PASS'
\c postgres
drop database bn_cloud_test;
