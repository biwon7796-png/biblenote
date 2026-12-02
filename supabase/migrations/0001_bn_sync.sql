-- BibleNote 개인 연구 자료 동기화 (Supabase / PostgreSQL)
-- 이 SQL 은 Captain 이 승인한 Supabase 프로젝트의 SQL 편집기에서 한 번 실행한다. 관리자 비밀키(service_role)는 앱에 넣지 않는다.
--
-- 설계
--  - 기록 한 줄 = (사용자, 종류, 기록 ID). data 는 앱이 보낸 JSON 그대로 (연구 노트·필기·밑줄·설교).
--  - rev 는 서버가 매기는 전역 증가 번호 → 기기 시계에 기대지 않고 “어느 쪽이 더 새 판인지” 를 판단하고, rev > since 로 증분 동기화.
--  - 삭제는 지우지 않고 deleted = true (삭제 기록) → 다른 기기가 지운 자료를 되살리지 않는다.
--  - 행 수준 보안(RLS): 로그인한 사용자 자신의 줄만 읽고 쓴다. 익명(anon) 은 아무것도 못 한다.
--  - 쓰기는 bn_push 로만: 기기가 알고 있던 판(base_rev) 과 서버 판이 같을 때만 고친다(비교 후 교체) — 다르면 충돌을 돌려준다.

create table if not exists public.bn_records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('study', 'note', 'underline', 'sermon', 'position')),
  id         text        not null check (char_length(id) between 1 and 128),
  rev        bigint      not null,
  deleted    boolean     not null default false,
  data       jsonb,
  device     text        check (device is null or char_length(device) <= 64),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id),
  -- 한 기록 1MB 이하 (무료 용량 보호 · 저작권 원본·PDF 같은 큰 파일은 보내지 않는다)
  constraint bn_records_data_size check (data is null or pg_column_size(data) <= 1048576)
);
create sequence if not exists public.bn_rev_seq;
create index if not exists bn_records_user_rev on public.bn_records (user_id, rev);

alter table public.bn_records enable row level security;
alter table public.bn_records force row level security;
-- 기본 권한 정리: 익명은 아무 권한 없음, 로그인 사용자는 정책이 허락한 범위만
revoke all on public.bn_records from anon, authenticated, public;
grant select, insert, update, delete on public.bn_records to authenticated;
grant usage on sequence public.bn_rev_seq to authenticated;

drop policy if exists bn_select_own on public.bn_records;
drop policy if exists bn_insert_own on public.bn_records;
drop policy if exists bn_update_own on public.bn_records;
drop policy if exists bn_delete_own on public.bn_records;
create policy bn_select_own on public.bn_records for select to authenticated using (user_id = auth.uid());
create policy bn_insert_own on public.bn_records for insert to authenticated with check (user_id = auth.uid());
create policy bn_update_own on public.bn_records for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy bn_delete_own on public.bn_records for delete to authenticated using (user_id = auth.uid());

-- 증분 받기: since 보다 새 판만, 오래된 판부터
create or replace function public.bn_pull(since bigint, max_rows int default 500)
returns setof public.bn_records
language sql stable security invoker set search_path = public
as $$
  select * from public.bn_records
  where user_id = auth.uid() and rev > since
  order by rev
  limit least(greatest(max_rows, 1), 1000);
$$;

-- 보내기 (여러 건): 항목마다 {kind, id, base_rev, deleted, data, device}
--  · 서버에 없고 base_rev = 0 → 새로 넣음
--  · 서버 판 = base_rev → 고침 (새 rev)
--  · 그 밖 → 충돌: 서버의 지금 판을 돌려줌 (앱이 합치거나 양쪽 보존)
create or replace function public.bn_push(items jsonb)
returns jsonb
language plpgsql security invoker set search_path = public
as $$
declare
  it jsonb;
  cur public.bn_records;
  new_rev bigint;
  out jsonb := '[]'::jsonb;
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then raise exception 'bad items'; end if;
  for it in select * from jsonb_array_elements(items) loop
    select * into cur from public.bn_records where user_id = uid and kind = it->>'kind' and id = it->>'id' for update;
    if not found then
      if coalesce((it->>'base_rev')::bigint, 0) = 0 or (it->>'deleted')::boolean is not true then
        new_rev := nextval('public.bn_rev_seq');
        insert into public.bn_records (user_id, kind, id, rev, deleted, data, device)
        values (uid, it->>'kind', it->>'id', new_rev, coalesce((it->>'deleted')::boolean, false), case when (it->>'deleted')::boolean then null else it->'data' end, it->>'device');
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'ok', 'rev', new_rev);
      else
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'ok', 'rev', 0);
      end if;
    elsif cur.rev = coalesce((it->>'base_rev')::bigint, 0) then
      new_rev := nextval('public.bn_rev_seq');
      update public.bn_records
         set rev = new_rev, deleted = coalesce((it->>'deleted')::boolean, false),
             data = case when (it->>'deleted')::boolean then null else it->'data' end,
             device = it->>'device', updated_at = now()
       where user_id = uid and kind = cur.kind and id = cur.id;
      out := out || jsonb_build_object('kind', cur.kind, 'id', cur.id, 'status', 'ok', 'rev', new_rev);
    else
      out := out || jsonb_build_object('kind', cur.kind, 'id', cur.id, 'status', 'conflict', 'rev', cur.rev, 'deleted', cur.deleted, 'data', cur.data);
    end if;
  end loop;
  return out;
end;
$$;

-- 이 계정의 클라우드 동기화 자료를 모두 지움 (기기 안 자료는 그대로)
create or replace function public.bn_wipe()
returns int
language plpgsql security invoker set search_path = public
as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.bn_records where user_id = auth.uid();
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.bn_pull(bigint, int) from public, anon;
revoke all on function public.bn_push(jsonb) from public, anon;
revoke all on function public.bn_wipe() from public, anon;
grant execute on function public.bn_pull(bigint, int) to authenticated;
grant execute on function public.bn_push(jsonb) to authenticated;
grant execute on function public.bn_wipe() to authenticated;
