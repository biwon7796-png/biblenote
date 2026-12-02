-- BibleNote 동기화 — 클라우드 자료 삭제 뒤 다른 기기가 자료를 다시 올리지 않게 (0001 다음에 한 번 실행)
--
--  · bn_wipe: 이 계정의 줄을 모두 지우고 삭제 표시 한 줄(kind 'meta', id 'wiped')을 새 판 번호로 남긴다.
--    → 전에 동기화하던 다른 기기는 다음 받기에서 이 표시를 보고 동기화를 멈춘다 (기기 안 자료는 그대로).
--  · bn_push: 서버에 없는 기록을 ‘알고 있던 판(base_rev > 0)’ 과 함께 보내면 넣지 않고 'gone' 을 돌려준다.
--    (그 기록이 있던 판을 알았다는 것은 서버에서 지워졌다는 뜻 — 삭제된 자료를 되살리지 않는다)
--    처음 올리는 기록(base_rev = 0)은 그대로 받는다 → 사용자가 다시 로그인해 올리기로 한 경우만.

alter table public.bn_records drop constraint if exists bn_records_kind_check;
alter table public.bn_records add constraint bn_records_kind_check check (kind in ('study', 'note', 'underline', 'sermon', 'position', 'meta'));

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
  base bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then raise exception 'bad items'; end if;
  for it in select * from jsonb_array_elements(items) loop
    if it->>'kind' = 'meta' then raise exception 'reserved kind'; end if;
    base := coalesce((it->>'base_rev')::bigint, 0);
    select * into cur from public.bn_records where user_id = uid and kind = it->>'kind' and id = it->>'id' for update;
    if not found then
      if base = 0 and (it->>'deleted')::boolean is not true then
        new_rev := nextval('public.bn_rev_seq');
        insert into public.bn_records (user_id, kind, id, rev, deleted, data, device)
        values (uid, it->>'kind', it->>'id', new_rev, false, it->'data', it->>'device');
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'ok', 'rev', new_rev);
      elsif base = 0 then
        -- 서버에 없던 기록의 삭제 → 할 일 없음
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'ok', 'rev', 0);
      else
        -- 알던 판이 서버에서 사라짐 (클라우드 자료 삭제) → 다시 넣지 않는다
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'gone', 'rev', 0);
      end if;
    elsif cur.rev = base then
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

create or replace function public.bn_wipe()
returns int
language plpgsql security invoker set search_path = public
as $$
declare n int;
uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.bn_records where user_id = uid and kind <> 'meta';
  get diagnostics n = row_count;
  insert into public.bn_records (user_id, kind, id, rev, deleted, data, device)
  values (uid, 'meta', 'wiped', nextval('public.bn_rev_seq'), false, jsonb_build_object('at', now()), null)
  on conflict (user_id, kind, id) do update set rev = excluded.rev, data = excluded.data, updated_at = now();
  return n;
end;
$$;

revoke all on function public.bn_push(jsonb) from public, anon;
revoke all on function public.bn_wipe() from public, anon;
grant execute on function public.bn_push(jsonb) to authenticated;
grant execute on function public.bn_wipe() to authenticated;
