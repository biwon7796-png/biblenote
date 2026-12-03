-- BibleNote 그림(이미지) 클라우드 동기화 (0003 다음에 한 번 실행 — Captain 승인 뒤)
--
-- 설계 (기존 정책은 하나도 완화하지 않는다 — 더하기만)
--  · 그림 파일은 비공개 Storage 버킷 'bn-images' 에 `<사용자 id>/<그림 id>` 경로로 둔다.
--    그림 id = 파일 내용 SHA-256 앞 32자(16진) → 같은 그림은 한 번만 올라간다 (경로가 같으면 서버가 중복을 거절).
--    공개 주소 없음 (public = false) · 로그인한 본인만 자기 폴더를 읽고 쓰고 지운다 · 고치기(update/upsert) 없음.
--  · 그림의 작은 정보(형식 · 크기 · 표시 크기 · 종류)는 기존 bn_records 에 kind 'image' 로 둔다 (그림 내용 · Base64 없음).
--    → 기존 받기(bn_pull) · 판 번호 · 삭제 기록 · 클라우드 자료 삭제(bn_wipe) 를 그대로 쓴다.
--  · 허용 목록(bn_allowed_users) · 익명 차단을 Storage 에도 똑같이 적용한다.
--  · 무료 용량 보호: 버킷 파일 하나 10MB · 그림 형식 4가지만 · 사용자별 합계 900MB 를 넘으면 서버가 새 그림을 받지 않는다.
--  · 클라우드 자료 삭제와 그림 올리기가 겹쳐도 되살아나지 않게: 보내는 항목에 ‘이 기기가 받아 본 마지막 판(seen)’ 을 붙이고,
--    그 뒤에 삭제 표시가 생겼으면 'gone' 으로 거절한다 (모든 종류 공통 · seen 이 없는 예전 앱은 기존 동작 그대로).
--
-- 행 수준 보안(RLS)은 종단 간 암호화가 아니다 — 서버 운영 측(프로젝트 관리자)은 기술적으로 파일을 볼 수 있다.

-- 1) 기록 종류에 'image' 추가
alter table public.bn_records drop constraint if exists bn_records_kind_check;
alter table public.bn_records add constraint bn_records_kind_check check (kind in ('study', 'note', 'underline', 'sermon', 'position', 'meta', 'image'));
-- 그림 정보 기록은 작다 (그림 내용이 실수로 들어오지 못하게) · id 형식 고정
alter table public.bn_records drop constraint if exists bn_records_image_small;
alter table public.bn_records add constraint bn_records_image_small check (
  kind <> 'image' or (id ~ '^[0-9a-f]{32}$' and (data is null or pg_column_size(data) <= 2048))
);

-- 2) 동기화가 허용된 로그인 사용자인가 (0003 의 bn_limited 와 같은 조건)
create or replace function public.bn_sync_allowed()
returns boolean
language sql stable security invoker set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and exists (select 1 from public.bn_allowed_users a where a.user_id = auth.uid());
$$;
revoke all on function public.bn_sync_allowed() from public, anon;
grant execute on function public.bn_sync_allowed() to authenticated;

-- 3) 비공개 버킷 (이미 있으면 설정만 맞춤 — 공개로 바뀌어 있었다면 비공개로 되돌림)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bn-images', 'bn-images', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 4) 이 계정이 버킷에 둔 그림 합계 (본인 것만 보임 — 아래 읽기 정책)
create or replace function public.bn_image_usage()
returns jsonb
language sql stable security invoker set search_path = public, storage
as $$
  select jsonb_build_object(
    'bytes', coalesce(sum((o.metadata ->> 'size')::bigint), 0),
    'count', count(*)
  )
  from storage.objects o
  where o.bucket_id = 'bn-images' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke all on function public.bn_image_usage() from public, anon;
grant execute on function public.bn_image_usage() to authenticated;

-- 5) Storage 정책 (storage.objects) — 로그인 사용자 · 허용 목록 · 본인 폴더만
drop policy if exists bn_img_select on storage.objects;
drop policy if exists bn_img_insert on storage.objects;
drop policy if exists bn_img_delete on storage.objects;
create policy bn_img_select on storage.objects for select to authenticated
  using (
    bucket_id = 'bn-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.bn_sync_allowed())
  );
create policy bn_img_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'bn-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
    and (select public.bn_sync_allowed())
    and ((select public.bn_image_usage()) ->> 'bytes')::bigint < 943718400
  );
create policy bn_img_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'bn-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.bn_sync_allowed())
  );
-- update 정책은 두지 않는다 → 올린 그림은 바꿀 수 없다 (같은 id = 같은 내용)

-- 6) bn_push: 0002 와 같고, 항목에 seen 이 있으면 그 뒤에 생긴 ‘클라우드 자료 삭제’ 를 확인해 거절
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
  wiped_rev bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then raise exception 'bad items'; end if;
  select rev into wiped_rev from public.bn_records where user_id = uid and kind = 'meta' and id = 'wiped';
  for it in select * from jsonb_array_elements(items) loop
    if it->>'kind' = 'meta' then raise exception 'reserved kind'; end if;
    base := coalesce((it->>'base_rev')::bigint, 0);
    if wiped_rev is not null and it ? 'seen' and coalesce((it->>'seen')::bigint, 0) < wiped_rev then
      -- 이 기기가 받아 보지 못한 사이에 클라우드 자료가 삭제됨 → 다시 넣지 않는다
      out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'gone', 'rev', 0);
      continue;
    end if;
    select * into cur from public.bn_records where user_id = uid and kind = it->>'kind' and id = it->>'id' for update;
    if not found then
      if base = 0 and (it->>'deleted')::boolean is not true then
        new_rev := nextval('public.bn_rev_seq');
        insert into public.bn_records (user_id, kind, id, rev, deleted, data, device)
        values (uid, it->>'kind', it->>'id', new_rev, false, it->'data', it->>'device');
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'ok', 'rev', new_rev);
      elsif base = 0 then
        out := out || jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'status', 'ok', 'rev', 0);
      else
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
revoke all on function public.bn_push(jsonb) from public, anon;
grant execute on function public.bn_push(jsonb) to authenticated;
