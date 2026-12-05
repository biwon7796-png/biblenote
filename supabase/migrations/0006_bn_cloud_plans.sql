-- BibleNote Cloud — 다중 사용자 · 이용 권한(플랜) · 사용량 한도 · 관리자 기능 (0005 다음에 한 번 실행 · 다시 실행해도 안전)
--
-- 이 파일은 신규 가입 정책을 바꾸지 않는다 (새 계정 막기 0004 그대로). 초대 가입은 0007 (별도 승인 뒤에만 적용).
-- 기존 정책은 하나도 완화하지 않는다 — 더하기 · 조이기만:
--  · bn_records 의 bn_*_own · bn_limited(허용 목록) 그대로. 그 위에 ‘쓰기는 이용 권한이 살아 있을 때만’ 제한(RESTRICTIVE) 정책을 더한다.
--  · Storage 올리기 정책(bn_img_insert)은 같은 이름으로 다시 만들되 조건을 더한다 (이용 권한 · 사용자별 한도 · 프로젝트 전체 한도).
--  · 읽기(bn_pull · 그림 받기)와 그림 지우기는 그대로 → 만료돼도 클라우드 자료를 받아 내보낼 수 있고, 아무것도 자동 삭제되지 않는다.
--
-- 플랜 (서버가 판단 — 앱이 보낸 값 · 로그인 토큰의 값은 쓰지 않는다)
--   ADMIN   — 프로젝트 관리자. 쓰기 가능 · 관리자 함수 사용. 다른 사용자의 노트 본문은 볼 수 없다 (RLS 는 본인 줄만).
--   PREMIUM — 쓰기 가능. cloud_until 이 있으면 그때까지.
--   TRIAL   — 쓰기 가능. cloud_until 까지 (기한 필수).
--   FREE    — 이 기기 기능만. 클라우드 쓰기 없음 (읽기 · 내보내기는 가능).
--   EXPIRED — 기한이 지났거나 관리자가 멈춤. 읽기 · 내보내기만 (자료 보존).
--   TRIAL · PREMIUM 의 기한이 지나면 저장된 플랜과 관계없이 EXPIRED 로 본다 (bn_effective_plan).
--
-- 행 수준 보안(RLS)은 종단 간 암호화가 아니다 — 프로젝트 운영 측(데이터베이스 관리자)은 기술적으로 자료를 볼 수 있다.
-- 앱 안의 관리자 기능은 집계(건수 · 바이트)만 돌려주고 본문은 돌려주지 않는다.

-- 1) 허용 목록에 이용 권한 열을 더한다 (기존 줄 보존)
alter table public.bn_allowed_users add column if not exists plan text;
alter table public.bn_allowed_users add column if not exists cloud_until timestamptz;
alter table public.bn_allowed_users add column if not exists image_quota bigint;
alter table public.bn_allowed_users add column if not exists record_quota bigint;
alter table public.bn_allowed_users add column if not exists updated_at timestamptz not null default now();
-- 이 파일 이전에 허용 목록에 있던 계정은 프로젝트 관리자 한 명뿐이다 (2026-12-03 확인: 1명) → ADMIN.
-- 혹시 여러 명이면 아무도 관리자로 올리지 않고 모두 PREMIUM(기한 없음)으로 두어 지금처럼 동기화가 이어지게 한다.
update public.bn_allowed_users
   set plan = case when (select count(*) from public.bn_allowed_users) = 1 then 'ADMIN' else 'PREMIUM' end
 where plan is null;
alter table public.bn_allowed_users alter column plan set default 'FREE';
alter table public.bn_allowed_users alter column plan set not null;
alter table public.bn_allowed_users drop constraint if exists bn_allowed_users_plan_check;
alter table public.bn_allowed_users add constraint bn_allowed_users_plan_check check (plan in ('FREE', 'TRIAL', 'PREMIUM', 'EXPIRED', 'ADMIN'));
alter table public.bn_allowed_users drop constraint if exists bn_allowed_users_trial_until;
alter table public.bn_allowed_users add constraint bn_allowed_users_trial_until check (plan <> 'TRIAL' or cloud_until is not null);
alter table public.bn_allowed_users drop constraint if exists bn_allowed_users_quota_range;
alter table public.bn_allowed_users add constraint bn_allowed_users_quota_range check (
  (image_quota is null or image_quota between 0 and 943718400) and (record_quota is null or record_quota between 0 and 209715200)
);
-- 앱 사용자는 여전히 자기 줄 읽기만 (0003 그대로) — 쓰기 권한 없음 → 자기 플랜 · 기한 · 한도를 스스로 바꿀 수 없다
revoke insert, update, delete on public.bn_allowed_users from anon, authenticated, public;

-- 2) 판단 함수
create or replace function public.bn_effective_plan(p_plan text, p_until timestamptz)
returns text
language sql stable set search_path = public
as $$
  select case
    when p_plan in ('TRIAL', 'PREMIUM') and p_until is not null and p_until <= now() then 'EXPIRED'
    when p_plan = 'TRIAL' and p_until is null then 'EXPIRED'
    else p_plan
  end;
$$;
-- 플랜별 기본 한도 (관리자가 사용자별로 바꿀 수 있음 · 무료 플랜 1GB Storage · 500MB 데이터베이스를 여러 사용자가 나눠 씀)
create or replace function public.bn_default_quota(p_plan text, p_what text)
returns bigint
language sql immutable set search_path = public
as $$
  select case p_what
    when 'image' then case p_plan when 'ADMIN' then 943718400 when 'PREMIUM' then 314572800 when 'TRIAL' then 104857600 else 0 end
    else case p_plan when 'ADMIN' then 209715200 when 'PREMIUM' then 52428800 when 'TRIAL' then 20971520 else 0 end
  end::bigint;
$$;

-- 지금 로그인한 사용자가 클라우드에 쓸 수 있는가 (허용 목록 + 익명 아님 + 살아 있는 플랜)
create or replace function public.bn_cloud_active()
returns boolean
language sql stable security invoker set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and exists (
       select 1 from public.bn_allowed_users a
        where a.user_id = auth.uid() and public.bn_effective_plan(a.plan, a.cloud_until) in ('ADMIN', 'PREMIUM', 'TRIAL')
     );
$$;
-- 관리자인가 (ADMIN 은 기한 없음)
create or replace function public.bn_is_admin()
returns boolean
language sql stable security invoker set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and exists (select 1 from public.bn_allowed_users a where a.user_id = auth.uid() and a.plan = 'ADMIN');
$$;
-- 이 사용자의 한도 (바이트)
create or replace function public.bn_my_quota(p_what text)
returns bigint
language sql stable security invoker set search_path = public
as $$
  select coalesce(
    (select case when public.bn_effective_plan(a.plan, a.cloud_until) in ('ADMIN', 'PREMIUM', 'TRIAL')
                 then coalesce(case p_what when 'image' then a.image_quota else a.record_quota end, public.bn_default_quota(a.plan, p_what))
                 else 0 end
       from public.bn_allowed_users a where a.user_id = auth.uid()),
    0);
$$;
-- 이 사용자가 쓴 기록 크기 (본인 줄만 — RLS)
create or replace function public.bn_record_usage()
returns bigint
language sql stable security invoker set search_path = public
as $$
  select coalesce(sum(pg_column_size(r.data)), 0)::bigint from public.bn_records r where r.user_id = auth.uid();
$$;
-- 프로젝트 전체 사용량 (모든 사용자 합계 — 숫자만 돌려줌, 누구의 무엇인지는 없음)
create or replace function public.bn_project_usage()
returns jsonb
language sql stable security definer set search_path = public, storage, pg_catalog
as $$
  select jsonb_build_object(
    'image_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o where o.bucket_id = 'bn-images'),
    'image_limit', 943718400,
    'record_bytes', pg_total_relation_size('public.bn_records'),
    'record_limit', 419430400
  );
$$;
-- 프로젝트 전체에 새 자료를 받을 자리가 있는가 (무료 플랜 넘지 않게: 그림 900MB · 기록 표 400MB)
create or replace function public.bn_project_room(p_what text)
returns boolean
language sql stable security definer set search_path = public, storage, pg_catalog
as $$
  select case p_what
    when 'image' then (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o where o.bucket_id = 'bn-images') < 943718400
    else pg_total_relation_size('public.bn_records') < 419430400
  end;
$$;
revoke all on function public.bn_effective_plan(text, timestamptz) from public, anon;
revoke all on function public.bn_default_quota(text, text) from public, anon;
revoke all on function public.bn_cloud_active() from public, anon;
revoke all on function public.bn_is_admin() from public, anon;
revoke all on function public.bn_my_quota(text) from public, anon;
revoke all on function public.bn_record_usage() from public, anon;
revoke all on function public.bn_project_usage() from public, anon;
revoke all on function public.bn_project_room(text) from public, anon;
grant execute on function public.bn_effective_plan(text, timestamptz) to authenticated;
grant execute on function public.bn_default_quota(text, text) to authenticated;
grant execute on function public.bn_cloud_active() to authenticated;
grant execute on function public.bn_is_admin() to authenticated;
grant execute on function public.bn_my_quota(text) to authenticated;
grant execute on function public.bn_record_usage() to authenticated;
grant execute on function public.bn_project_usage() to authenticated;
grant execute on function public.bn_project_room(text) to authenticated;

-- 3) 기록 쓰기 제한 — 이용 권한이 살아 있을 때만 (읽기 · 지우기 정책은 그대로)
--    새 내용을 쓰는 경우(data 있음)는 사용자별 한도와 프로젝트 전체 한도 안에서만. 삭제 표시(data 없음)는 한도와 관계없이 허용.
--    예외 하나: ‘클라우드 자료 삭제’(bn_wipe)의 작은 삭제 표시 — 만료된 사용자도 자기 클라우드 자료를 지울 수 있어야 한다.
drop policy if exists bn_plan_insert on public.bn_records;
drop policy if exists bn_plan_update on public.bn_records;
create policy bn_plan_insert on public.bn_records as restrictive for insert to authenticated
  with check (
    (kind = 'meta' and id = 'wiped' and coalesce(pg_column_size(data), 0) <= 256)
    or ((select public.bn_cloud_active())
        and (data is null or ((select public.bn_record_usage()) < (select public.bn_my_quota('record')) and (select public.bn_project_room('record')))))
  );
create policy bn_plan_update on public.bn_records as restrictive for update to authenticated
  using ((kind = 'meta' and id = 'wiped') or (select public.bn_cloud_active()))
  with check (
    (kind = 'meta' and id = 'wiped' and coalesce(pg_column_size(data), 0) <= 256)
    or ((select public.bn_cloud_active())
        and (data is null or ((select public.bn_record_usage()) < (select public.bn_my_quota('record')) and (select public.bn_project_room('record')))))
  );

-- 4) 그림 올리기 정책 — 0005 의 조건 그대로 + 이용 권한 · 사용자별 한도 · 프로젝트 전체 한도
drop policy if exists bn_img_insert on storage.objects;
create policy bn_img_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'bn-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
    and (select public.bn_sync_allowed())
    and ((select public.bn_image_usage()) ->> 'bytes')::bigint < 943718400
    and (select public.bn_cloud_active())
    and ((select public.bn_image_usage()) ->> 'bytes')::bigint < (select public.bn_my_quota('image'))
    and (select public.bn_project_room('image'))
  );

-- 5) bn_push: 0005 와 같고, 맨 앞에서 이용 권한 · 한도를 확인해 앱이 알아들을 수 있는 이유로 거절한다
--    (정책도 같은 것을 막지만, 그때는 이유 없는 ‘권한 없음’ 이 되므로 여기서 먼저 알린다)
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
  if not public.bn_sync_allowed() then raise exception 'bn_not_allowed' using errcode = '42501'; end if;
  if not public.bn_cloud_active() then raise exception 'bn_read_only' using errcode = '42501', hint = 'plan'; end if;
  if exists (select 1 from jsonb_array_elements(items) x where x ->> 'deleted' is distinct from 'true')
     and (public.bn_record_usage() >= public.bn_my_quota('record') or not public.bn_project_room('record')) then
    raise exception 'bn_quota' using errcode = 'P0001', hint = 'record';
  end if;
  select rev into wiped_rev from public.bn_records where user_id = uid and kind = 'meta' and id = 'wiped';
  for it in select * from jsonb_array_elements(items) loop
    if it->>'kind' = 'meta' then raise exception 'reserved kind'; end if;
    base := coalesce((it->>'base_rev')::bigint, 0);
    if wiped_rev is not null and it ? 'seen' and coalesce((it->>'seen')::bigint, 0) < wiped_rev then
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

-- 6) 앱이 보는 내 상태 (본인 것만)
create or replace function public.bn_me()
returns jsonb
language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'allowed', a.user_id is not null and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false,
    'plan', coalesce(a.plan, 'NONE'),
    'effective', case when a.user_id is null then 'NONE' else public.bn_effective_plan(a.plan, a.cloud_until) end,
    'cloud_until', a.cloud_until,
    'active', public.bn_cloud_active(),
    'admin', public.bn_is_admin(),
    'image_quota', public.bn_my_quota('image'),
    'record_quota', public.bn_my_quota('record'),
    'image_bytes', (public.bn_image_usage() ->> 'bytes')::bigint,
    'image_count', (public.bn_image_usage() ->> 'count')::bigint,
    'record_bytes', public.bn_record_usage(),
    'record_count', (select count(*) from public.bn_records r where r.user_id = auth.uid() and not r.deleted and r.kind <> 'meta'),
    'project', public.bn_project_usage()
  )
  from (select 1) one
  left join public.bn_allowed_users a on a.user_id = auth.uid();
$$;
revoke all on function public.bn_me() from public, anon;
grant execute on function public.bn_me() to authenticated;

-- 7) 초대 목록 (가입 허용은 0007 이 적용된 뒤에만 실제로 쓰인다) — 앱 사용자에게 표 권한 없음 · 관리자 함수로만
create table if not exists public.bn_invites (
  email        text primary key check (email = lower(email) and char_length(email) between 3 and 254 and email like '%_@_%'),
  plan         text not null check (plan in ('FREE', 'TRIAL', 'PREMIUM')),
  days         int check (days is null or days between 1 and 3660),
  image_quota  bigint check (image_quota is null or image_quota between 0 and 943718400),
  record_quota bigint check (record_quota is null or record_quota between 0 and 209715200),
  note         text check (note is null or char_length(note) <= 200),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  used_at      timestamptz,
  used_by      uuid references auth.users (id) on delete set null,
  check (plan <> 'TRIAL' or days is not null)
);
alter table public.bn_invites enable row level security;
alter table public.bn_invites force row level security;
revoke all on public.bn_invites from anon, authenticated, public;

-- 8) 관리자 함수 — 모두 security definer + 맨 앞에서 관리자 확인. 노트 본문(data)은 어떤 함수도 돌려주지 않는다.
create or replace function public.bn_admin_users()
returns jsonb
language plpgsql stable security definer set search_path = public, storage, auth, pg_catalog
as $$
begin
  if not public.bn_is_admin() then raise exception 'bn_admin_only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', u.id,
        'email', u.email,
        'allowed', a.user_id is not null,
        'plan', a.plan,
        'effective', case when a.user_id is null then 'NONE' else public.bn_effective_plan(a.plan, a.cloud_until) end,
        'cloud_until', a.cloud_until,
        'image_quota', case when a.user_id is null then null else coalesce(a.image_quota, public.bn_default_quota(a.plan, 'image')) end,
        'record_quota', case when a.user_id is null then null else coalesce(a.record_quota, public.bn_default_quota(a.plan, 'record')) end,
        'note', a.note,
        'added_at', a.added_at,
        'record_count', (select count(*) from public.bn_records r where r.user_id = u.id and not r.deleted and r.kind <> 'meta'),
        'record_bytes', (select coalesce(sum(pg_column_size(r.data)), 0) from public.bn_records r where r.user_id = u.id),
        'last_sync', (select max(r.updated_at) from public.bn_records r where r.user_id = u.id),
        'image_count', (select count(*) from storage.objects o where o.bucket_id = 'bn-images' and (storage.foldername(o.name))[1] = u.id::text),
        'image_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o where o.bucket_id = 'bn-images' and (storage.foldername(o.name))[1] = u.id::text)
      ) order by a.added_at nulls last, u.email)
      from auth.users u left join public.bn_allowed_users a on a.user_id = u.id
      where coalesce(u.is_anonymous, false) = false
    ), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(to_jsonb(i) - 'created_by' - 'used_by' order by i.created_at desc) from public.bn_invites i), '[]'::jsonb),
    'project', public.bn_project_usage(),
    'signups', case
      when exists (select 1 from pg_trigger t where t.tgname = 'bn_invite_signups' and not t.tgisinternal) then 'invite'
      when exists (select 1 from pg_trigger t where t.tgname = 'bn_block_new_signups' and not t.tgisinternal) then 'closed'
      else 'open' end
  );
end;
$$;

-- 사용자 승인 · 플랜 · 기한 · 한도 설정 (승인 = 허용 목록에 넣기)
--  · ADMIN 은 이 함수로 주거나 뺄 수 없다 (관리자 지정은 데이터베이스 관리자만 — 관리자 보호 · 잠김 방지)
--  · 다른 ADMIN 줄과 자기 줄은 바꿀 수 없다
create or replace function public.bn_admin_set(p_user uuid, p_plan text, p_until timestamptz default null, p_image_quota bigint default null, p_record_quota bigint default null, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public, auth, pg_catalog
as $$
declare cur public.bn_allowed_users;
begin
  if not public.bn_is_admin() then raise exception 'bn_admin_only' using errcode = '42501'; end if;
  if p_plan not in ('FREE', 'TRIAL', 'PREMIUM', 'EXPIRED') then raise exception 'bn_bad_plan' using errcode = '22023'; end if;
  if p_plan = 'TRIAL' and p_until is null then raise exception 'bn_trial_needs_end' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'bn_not_self' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users u where u.id = p_user and coalesce(u.is_anonymous, false) = false) then raise exception 'bn_no_user' using errcode = '22023'; end if;
  select * into cur from public.bn_allowed_users where user_id = p_user;
  if found and cur.plan = 'ADMIN' then raise exception 'bn_admin_protected' using errcode = '42501'; end if;
  insert into public.bn_allowed_users (user_id, note, plan, cloud_until, image_quota, record_quota, updated_at)
  values (p_user, p_note, p_plan, p_until, p_image_quota, p_record_quota, now())
  on conflict (user_id) do update
    set plan = excluded.plan, cloud_until = excluded.cloud_until, image_quota = excluded.image_quota,
        record_quota = excluded.record_quota, note = coalesce(excluded.note, public.bn_allowed_users.note), updated_at = now();
  return jsonb_build_object('user_id', p_user, 'plan', p_plan, 'cloud_until', p_until);
end;
$$;

create or replace function public.bn_admin_invite(p_email text, p_plan text, p_days int default null, p_image_quota bigint default null, p_record_quota bigint default null, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog
as $$
declare e text := lower(trim(p_email));
begin
  if not public.bn_is_admin() then raise exception 'bn_admin_only' using errcode = '42501'; end if;
  if p_plan not in ('FREE', 'TRIAL', 'PREMIUM') then raise exception 'bn_bad_plan' using errcode = '22023'; end if;
  insert into public.bn_invites (email, plan, days, image_quota, record_quota, note, created_by)
  values (e, p_plan, p_days, p_image_quota, p_record_quota, p_note, auth.uid())
  on conflict (email) do update
    set plan = excluded.plan, days = excluded.days, image_quota = excluded.image_quota, record_quota = excluded.record_quota,
        note = excluded.note, created_by = excluded.created_by, created_at = now(), expires_at = now() + interval '14 days', used_at = null, used_by = null
    where public.bn_invites.used_at is null;
  return jsonb_build_object('email', e, 'plan', p_plan);
end;
$$;

create or replace function public.bn_admin_revoke_invite(p_email text)
returns boolean
language plpgsql security definer set search_path = public, pg_catalog
as $$
begin
  if not public.bn_is_admin() then raise exception 'bn_admin_only' using errcode = '42501'; end if;
  delete from public.bn_invites where email = lower(trim(p_email)) and used_at is null;
  return found;
end;
$$;

revoke all on function public.bn_admin_users() from public, anon;
revoke all on function public.bn_admin_set(uuid, text, timestamptz, bigint, bigint, text) from public, anon;
revoke all on function public.bn_admin_invite(text, text, int, bigint, bigint, text) from public, anon;
revoke all on function public.bn_admin_revoke_invite(text) from public, anon;
grant execute on function public.bn_admin_users() to authenticated;
grant execute on function public.bn_admin_set(uuid, text, timestamptz, bigint, bigint, text) to authenticated;
grant execute on function public.bn_admin_invite(text, text, int, bigint, bigint, text) to authenticated;
grant execute on function public.bn_admin_revoke_invite(text) to authenticated;
