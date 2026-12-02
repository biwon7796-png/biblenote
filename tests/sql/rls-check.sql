-- Supabase 동기화 SQL(supabase/migrations/0001_bn_sync.sql + 0002_bn_wipe_marker.sql) 실제 PostgreSQL 검증용 — Supabase 가 주는 것만 흉내:
-- auth.users · auth.uid()(요청 JWT 의 sub) · 역할 anon / authenticated.
\set ON_ERROR_STOP on
drop database if exists bn_rls_test;
create database bn_rls_test;
\c bn_rls_test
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
\i supabase/migrations/0001_bn_sync.sql
\i supabase/migrations/0002_bn_wipe_marker.sql
\i supabase/migrations/0003_bn_limited_access.sql
-- 초기 제한 운영: A · B 만 허용 (C 는 허용 목록 밖)
insert into public.bn_allowed_users (user_id, note) values ('11111111-1111-1111-1111-111111111111', 'A'), ('22222222-2222-2222-2222-222222222222', 'B');

\echo '== 사용자 A: 새 기록 2개'
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.bn_push('[{"kind":"study","id":"n1","base_rev":0,"deleted":false,"data":{"id":"n1","title":"A 연구","body":"בָּרָא λόγος"}},{"kind":"note","id":"v1","base_rev":0,"deleted":false,"data":{"id":"v1","text":"A 필기"}}]'::jsonb);
select kind, id, rev from public.bn_pull(0);
\echo '== 사용자 B: A 의 기록이 보이지 않음 · 같은 ID 로 써도 A 기록은 그대로'
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as b_sees from public.bn_records;
select count(*) as b_pull from public.bn_pull(0);
select public.bn_push('[{"kind":"study","id":"n1","base_rev":0,"deleted":false,"data":{"id":"n1","title":"B 연구"}}]'::jsonb);
update public.bn_records set data = '{"hack":1}' where user_id = '11111111-1111-1111-1111-111111111111';
delete from public.bn_records where user_id = '11111111-1111-1111-1111-111111111111';
select public.bn_wipe() as b_wiped;
\echo '== B 가 A 소유로 직접 넣기 시도 (거부되어야 함)'
\set ON_ERROR_STOP off
insert into public.bn_records (user_id, kind, id, rev, data) values ('11111111-1111-1111-1111-111111111111', 'study', 'x', 999, '{}');
\set ON_ERROR_STOP on
\echo '== A: 자기 기록은 그대로 (B 의 수정·삭제·wipe 가 닿지 않음)'
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select kind, id, data->>'title' as title from public.bn_records order by id;
\echo '== A: 오래된 판(base_rev)으로 고치기 → 충돌 · 맞는 판 → 성공 · 삭제 기록'
select public.bn_push('[{"kind":"study","id":"n1","base_rev":0,"deleted":false,"data":{"id":"n1","title":"낡은 판"}}]'::jsonb)->0->>'status' as stale;
select public.bn_push(jsonb_build_array(jsonb_build_object('kind','study','id','n1','base_rev',(select rev from public.bn_records where id='n1'),'deleted',false,'data','{"id":"n1","title":"A 수정"}'::jsonb)))->0->>'status' as fresh;
select public.bn_push(jsonb_build_array(jsonb_build_object('kind','note','id','v1','base_rev',(select rev from public.bn_records where id='v1'),'deleted',true)))->0->>'status' as del;
select id, deleted, data is null as data_null, data->>'title' as title from public.bn_records order by id;
\echo '== 익명(anon): 아무것도 못 함'
reset role;
set role anon;
\set ON_ERROR_STOP off
select count(*) from public.bn_records;
select public.bn_pull(0);
\set ON_ERROR_STOP on
reset role;
\echo '== 허용되지 않는 종류 · 1MB 넘는 기록 거부'
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
\set ON_ERROR_STOP off
select public.bn_push('[{"kind":"pdf","id":"p1","base_rev":0,"deleted":false,"data":{}}]'::jsonb);
select public.bn_push(jsonb_build_array(jsonb_build_object('kind','study','id','big','base_rev',0,'deleted',false,'data',jsonb_build_object('body',repeat(md5(random()::text), 70000)))));
\set ON_ERROR_STOP on
reset role;
\echo '== RLS 켜짐 · 정책 목록'
select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = 'bn_records';
select policyname, cmd, roles from pg_policies where tablename = 'bn_records' order by policyname;

\echo '== 0002: A 의 클라우드 자료 삭제 → 자료 줄 0 · 삭제 표시 1 · 알던 판으로 보내면 gone (되살리지 않음) · 새 기록(base 0)만 받음 · meta 종류는 앱이 못 씀'
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.bn_wipe() as a_wiped;
select kind, id, rev > 0 as has_rev from public.bn_records order by kind, id;
select public.bn_push('[{"kind":"study","id":"n1","base_rev":5,"deleted":false,"data":{"id":"n1","title":"삭제 뒤 고침"}}]'::jsonb)->0->>'status' as stale_after_wipe;
select public.bn_push('[{"kind":"note","id":"v1","base_rev":5,"deleted":true}]'::jsonb)->0->>'status' as stale_delete_after_wipe;
select count(*) filter (where kind <> 'meta') as data_rows_after_stale_push from public.bn_records;
select public.bn_push('[{"kind":"study","id":"n9","base_rev":0,"deleted":false,"data":{"id":"n9","title":"다시 로그인해 올림"}}]'::jsonb)->0->>'status' as fresh_upload;
\set ON_ERROR_STOP off
select public.bn_push('[{"kind":"meta","id":"wiped","base_rev":0,"deleted":false,"data":{}}]'::jsonb);
\set ON_ERROR_STOP on
\echo '== B 는 A 의 삭제 표시도 못 봄'
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as b_sees_a from public.bn_records where user_id = '11111111-1111-1111-1111-111111111111';
reset role;

\echo '== 0003: 허용 목록 밖 C — 읽기 0 · 쓰기 거절 · 허용 목록도 자기 줄만'
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
set request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
select count(*) as c_pull from public.bn_pull(0);
\set ON_ERROR_STOP off
select public.bn_push('[{"kind":"study","id":"c1","base_rev":0,"deleted":false,"data":{"id":"c1"}}]'::jsonb);
\set ON_ERROR_STOP on
select count(*) as c_sees_allowlist from public.bn_allowed_users;
\echo '== 0003: 허용된 A 라도 익명 로그인 토큰(is_anonymous)이면 거절'
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
set request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","is_anonymous":true}';
select count(*) as anon_a_pull from public.bn_pull(0);
\set ON_ERROR_STOP off
select public.bn_push('[{"kind":"study","id":"x9","base_rev":0,"deleted":false,"data":{"id":"x9"}}]'::jsonb);
\set ON_ERROR_STOP on
\echo '== 0003: 정상 A (익명 아님) 는 그대로'
set request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","is_anonymous":false}';
select count(*) as a_pull from public.bn_pull(0);
select public.bn_push('[{"kind":"study","id":"a9","base_rev":0,"deleted":false,"data":{"id":"a9"}}]'::jsonb)->0->>'status' as a_push;
select count(*) as a_sees_allowlist from public.bn_allowed_users;
reset role;
select policyname, permissive, cmd from pg_policies where tablename = 'bn_records' order by policyname;
