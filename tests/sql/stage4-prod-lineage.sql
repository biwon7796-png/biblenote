-- Stage 4 운영 적용 리허설 — 운영 DB와 같은 계보(0001~0005, #23/#25 없음 · bn_push 는 SECURITY INVOKER) 위에
-- 20261206030701_binder_stage4_idea.sql 을 적용하고, 기존 자료 보존 · 이전 클라이언트 호환 · 아이디어 그림 보호 ·
-- 비파괴 복구 절차를 실제 PostgreSQL 에서 확인한다. 운영 · 시험 Supabase 프로젝트에 접속하지 않는다.
-- Supabase 가 주는 것만 흉내: auth.users · auth.uid() · auth.jwt() · anon/authenticated · storage.buckets/objects ·
--   storage.foldername() · storage.filename().  (운영 전용 `revoke_rls_auto_enable_execute` 는 bn_* 와 무관해 생략)
-- 하나라도 기대와 다르면 'FAIL:' 로 멈춘다. 끝까지 가면 'ALL PASS'.
--   sudo -u postgres psql -X -q -f tests/sql/stage4-prod-lineage.sql   (저장소 최상위에서)
\set ON_ERROR_STOP on
drop database if exists bn_stage4_lineage;
create database bn_stage4_lineage;
\c bn_stage4_lineage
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
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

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
create function storage.filename(name text) returns text language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[array_length(_parts, 1)];
end $$;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
grant execute on function storage.foldername(text) to anon, authenticated;
grant execute on function storage.filename(text) to anon, authenticated;

\echo '== 운영 계보 0001 → 0002 → 0003 → 0004 → 0005'
\i supabase/migrations/0001_bn_sync.sql
\i supabase/migrations/0002_bn_wipe_marker.sql
\i supabase/migrations/0003_bn_limited_access.sql
\i supabase/migrations/0004_bn_block_new_signups.sql
\i supabase/migrations/0005_bn_images.sql
insert into public.bn_allowed_users (user_id, note) values ('11111111-1111-1111-1111-111111111111', 'A'), ('22222222-2222-2222-2222-222222222222', 'B');
insert into storage.buckets (id, name, public) values ('other', 'other', true) on conflict do nothing;
\pset tuples_only on
\pset format unaligned

create function public.t_as(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
  perform set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', false)::text end, false);
end $$;
grant execute on function public.t_as(text) to anon, authenticated;
create function public.t_push(items jsonb) returns jsonb language sql as $$ select public.bn_push(items) $$;
grant execute on function public.t_push(jsonb) to authenticated;

do $$ begin
  if (select prosecdef from pg_proc where oid = 'public.bn_push(jsonb)'::regprocedure) then raise exception 'FAIL: 운영과 달리 bn_push 가 SECURITY DEFINER'; end if;
end $$;

\echo '== 적용 전: 이전 클라이언트가 만든 운영 모양 자료 (A · B, 모든 기존 종류 + 그림 파일)'
set role authenticated;
select public.t_as('11111111-1111-1111-1111-111111111111');
do $$ declare k text; i int; begin
  foreach k in array array['study', 'note', 'underline', 'sermon', 'position'] loop
    for i in 1..5 loop
      perform public.bn_push(jsonb_build_array(jsonb_build_object('kind', k, 'id', 'a-' || k || i, 'base_rev', 0, 'deleted', false, 'data', jsonb_build_object('id', 'a-' || k || i, 'title', '[합성] ' || k || i))));
    end loop;
  end loop;
  perform public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'image', 'id', repeat('a', 32), 'base_rev', 0, 'deleted', false, 'data', '{"size":10}'::jsonb)));
  perform public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'study', 'id', 'a-study1', 'base_rev', (select rev from public.bn_records where id = 'a-study1'), 'deleted', true, 'data', null)));
end $$;
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', '11111111-1111-1111-1111-111111111111/' || repeat('a', 32), '{"size":10}');
select public.t_as('22222222-2222-2222-2222-222222222222');
select public.bn_push('[{"kind":"study","id":"b-study1","base_rev":0,"deleted":false,"data":{"id":"b-study1","title":"[합성] B"}}]'::jsonb);
insert into storage.objects (bucket_id, name, metadata) values ('bn-images', '22222222-2222-2222-2222-222222222222/' || repeat('b', 32), '{"size":10}');
reset role;
create table public.t_before as
  select (select md5(string_agg(user_id || kind || id || rev || deleted || coalesce(data::text, '') || coalesce(device, ''), '|' order by user_id, kind, id)) from public.bn_records) as rec_hash,
         (select count(*) from public.bn_records) as rec_n,
         (select md5(string_agg(bucket_id || name || metadata::text, '|' order by bucket_id, name)) from storage.objects) as obj_hash,
         (select count(*) from pg_policies where schemaname in ('public', 'storage')) as policies,
         (select nextval('public.bn_rev_seq')) as seq;

\echo '== Stage 4 마이그레이션 적용 (한 트랜잭션)'
begin;
\i supabase/migrations/20261206030701_binder_stage4_idea.sql
commit;

\echo '== 기존 자료 · 그림 파일 · 기존 정책 그대로 (해시 비교)'
do $$ declare b public.t_before; begin
  select * into b from public.t_before;
  if b.rec_hash <> (select md5(string_agg(user_id || kind || id || rev || deleted || coalesce(data::text, '') || coalesce(device, ''), '|' order by user_id, kind, id)) from public.bn_records) then raise exception 'FAIL: 기록이 바뀜'; end if;
  if b.rec_n <> (select count(*) from public.bn_records) then raise exception 'FAIL: 기록 수'; end if;
  if b.obj_hash <> (select md5(string_agg(bucket_id || name || metadata::text, '|' order by bucket_id, name)) from storage.objects) then raise exception 'FAIL: 그림 파일이 바뀜'; end if;
  if (select count(*) from pg_policies where schemaname in ('public', 'storage')) <> b.policies + 1 then raise exception 'FAIL: 정책 수 (추가 1개만 기대)'; end if;
  if (select permissive from pg_policies where policyname = 'bn_img_keep_idea_ref') <> 'RESTRICTIVE' then raise exception 'FAIL: 보호 정책이 RESTRICTIVE 아님'; end if;
  if (select count(*) from pg_policies where tablename = 'bn_records') <> 5 then raise exception 'FAIL: bn_records 정책이 바뀜'; end if;
  if pg_get_constraintdef((select oid from pg_constraint where conname = 'bn_records_kind_check')) not like '%idea%' then raise exception 'FAIL: kind 제약'; end if;
end $$;

\echo '== 이전 클라이언트(아이디어 모름) 동작 그대로: 기존 종류 쓰기 · 받기 · 충돌'
set role authenticated;
select public.t_as('11111111-1111-1111-1111-111111111111');
do $$ declare r jsonb; begin
  r := public.bn_push('[{"kind":"note","id":"a-new-note","base_rev":0,"deleted":false,"data":{"id":"a-new-note"}}]'::jsonb);
  if r->0->>'status' <> 'ok' then raise exception 'FAIL: 이전 클라이언트 쓰기 %', r; end if;
  r := public.bn_push('[{"kind":"note","id":"a-note1","base_rev":1,"deleted":false,"data":{"id":"a-note1"}}]'::jsonb);
  if r->0->>'status' <> 'conflict' then raise exception 'FAIL: 충돌 응답 %', r; end if;
  if (select count(*) from public.bn_pull(0)) < 26 then raise exception 'FAIL: 받기'; end if;
end $$;

\echo '== 새 클라이언트: 아이디어 + 그림 참조 (SECURITY INVOKER 경로에서 트리거 · 정책 동작)'
do $$ declare r jsonb; img_rev bigint; begin
  r := public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'idea', 'id', 'a-idea', 'base_rev', 0, 'deleted', false,
        'data', jsonb_build_object('id', 'a-idea', 'body', '[합성]', 'rich', '<figure data-bn-image="" data-img="' || repeat('a', 32) || '"></figure>'))));
  if r->0->>'status' <> 'ok' then raise exception 'FAIL: 아이디어 쓰기 %', r; end if;
  img_rev := (select rev from public.bn_records where kind = 'image' and id = repeat('a', 32));
  begin
    perform public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'image', 'id', repeat('a', 32), 'base_rev', img_rev, 'deleted', true, 'data', null)));
    raise exception 'FAIL: 참조 중인 그림 삭제 표시가 허용됨';
  exception when check_violation then null;
  end;
  if (select deleted from public.bn_records where kind = 'image' and id = repeat('a', 32)) then raise exception 'FAIL: 그림 기록이 지워짐'; end if;
end $$;
delete from storage.objects where bucket_id = 'bn-images' and name = '11111111-1111-1111-1111-111111111111/' || repeat('a', 32);
do $$ begin
  if (select count(*) from storage.objects where name = '11111111-1111-1111-1111-111111111111/' || repeat('a', 32)) <> 1 then raise exception 'FAIL: 참조 중인 그림 파일이 지워짐'; end if;
end $$;

\echo '== 다른 계정(B) 격리: A 아이디어 안 보임 · B 의 참조 없는 파일 삭제는 그대로 가능 · 다른 버킷 영향 없음'
select public.t_as('22222222-2222-2222-2222-222222222222');
do $$ begin
  if exists (select 1 from public.bn_records where kind = 'idea') then raise exception 'FAIL: B 가 A 아이디어를 봄'; end if;
  if exists (select 1 from public.bn_pull(0) where kind = 'idea') then raise exception 'FAIL: B 받기에 A 아이디어'; end if;
end $$;
-- B 가 A 그림 파일과 같은 이름(파일명)을 참조하는 아이디어를 만들어도 A 파일 보호에 영향 없음 (정책은 본인 기록만 봄)
select public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'idea', 'id', 'b-idea', 'base_rev', 0, 'deleted', false, 'data', jsonb_build_object('rich', 'data-img="' || repeat('c', 32) || '"'))));
delete from storage.objects where bucket_id = 'bn-images' and name = '22222222-2222-2222-2222-222222222222/' || repeat('b', 32);
do $$ begin
  if exists (select 1 from storage.objects where name = '22222222-2222-2222-2222-222222222222/' || repeat('b', 32)) then raise exception 'FAIL: 참조 없는 B 파일 삭제가 막힘'; end if;
end $$;

\echo '== 참조를 지우면 그림 삭제 표시 · 파일 삭제 허용 (A)'
select public.t_as('11111111-1111-1111-1111-111111111111');
do $$ declare r jsonb; begin
  r := public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'idea', 'id', 'a-idea', 'base_rev', (select rev from public.bn_records where kind = 'idea' and id = 'a-idea'), 'deleted', true, 'data', null)));
  if r->0->>'status' <> 'ok' then raise exception 'FAIL: 아이디어 삭제 %', r; end if;
  r := public.bn_push(jsonb_build_array(jsonb_build_object('kind', 'image', 'id', repeat('a', 32), 'base_rev', (select rev from public.bn_records where kind = 'image' and id = repeat('a', 32)), 'deleted', true, 'data', null)));
  if r->0->>'status' <> 'ok' then raise exception 'FAIL: 참조 해제 뒤 그림 삭제 표시 %', r; end if;
end $$;
delete from storage.objects where bucket_id = 'bn-images' and name = '11111111-1111-1111-1111-111111111111/' || repeat('a', 32);
do $$ begin
  if exists (select 1 from storage.objects where name = '11111111-1111-1111-1111-111111111111/' || repeat('a', 32)) then raise exception 'FAIL: 참조 해제 뒤 파일 삭제가 막힘'; end if;
end $$;

\echo '== 클라우드 자료 삭제(bn_wipe)는 아이디어도 함께 지우고 삭제 표시를 남김'
select public.bn_push('[{"kind":"idea","id":"a-idea2","base_rev":0,"deleted":false,"data":{"rich":"x"}}]'::jsonb);
select public.bn_wipe();
do $$ begin
  if exists (select 1 from public.bn_records where kind <> 'meta') then raise exception 'FAIL: wipe 뒤 남은 기록'; end if;
  if not exists (select 1 from public.bn_records where kind = 'meta' and id = 'wiped') then raise exception 'FAIL: wipe 표시 없음'; end if;
end $$;
reset role;

\echo '== 비파괴 복구 절차 (서버 보호 장치만 제거 · 자료 보존) — 운영에서는 Captain 승인 시에만'
select public.t_as('22222222-2222-2222-2222-222222222222');
create table public.t_rb as select count(*) n, md5(string_agg(kind || id || rev || deleted || coalesce(data::text, ''), '|' order by kind, id)) h from public.bn_records;
begin;
drop policy if exists bn_img_keep_idea_ref on storage.objects;
drop trigger if exists bn_keep_idea_image on public.bn_records;
drop function if exists bn_private.bn_keep_idea_image();
-- kind 제약은 넓힌 채 둔다: 저장된 idea 기록을 지우지 않기 위함 (제약을 되돌리면 idea 줄이 있는 한 실패하고, 줄을 지우면 자료 손실)
commit;
do $$ begin
  if (select n from public.t_rb) <> (select count(*) from public.bn_records)
     or (select h from public.t_rb) <> (select md5(string_agg(kind || id || rev || deleted || coalesce(data::text, ''), '|' order by kind, id)) from public.bn_records) then raise exception 'FAIL: 복구 절차가 자료를 바꿈'; end if;
  if not exists (select 1 from public.bn_records where kind = 'idea' and id = 'b-idea') then raise exception 'FAIL: idea 기록 유실'; end if;
  if exists (select 1 from pg_policies where policyname = 'bn_img_keep_idea_ref') or exists (select 1 from pg_trigger where tgname = 'bn_keep_idea_image') then raise exception 'FAIL: 보호 장치 남음'; end if;
end $$;
\echo '== 복구 뒤 다시 적용 가능 (같은 마이그레이션의 보호 장치 부분)'
begin;
\i supabase/migrations/20261206030701_binder_stage4_idea.sql
rollback;
select 'ALL PASS';
\c postgres
drop database bn_stage4_lineage;
