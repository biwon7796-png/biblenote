-- BibleNote Cloud — 초대 가입 (0006 다음 · ★ 신규 가입 정책을 바꾸는 파일 — Captain 의 별도 승인 뒤에만 적용 ★)
--
-- 지금(0004): 새 계정은 모두 거절.
-- 이 파일을 적용하면: 관리자가 초대한 이메일의 Google 계정만 새로 만들 수 있고, 만들어지는 즉시 초대에 적힌 플랜으로 허용 목록에 들어간다.
--   · 초대 없음 · 초대 기한(14일) 지남 · 이미 쓴 초대 · 익명 로그인 · Google 이 아닌 가입(이메일/비밀번호 등) → 거절.
--     (Google 만 받는 까닭: 이메일 가입은 주소 확인 전에 계정이 만들어지므로, 남의 초대 주소로 먼저 가입하는 것을 막는다)
--   · 기존 계정 로그인 · 토큰 갱신은 auth.users 고치기(UPDATE)라 영향 없음.
-- 되돌리기(다시 모두 막기): supabase/migrations/0004_bn_block_new_signups.sql 을 다시 실행하고
--   drop trigger if exists bn_invite_signups on auth.users; drop trigger if exists bn_invite_signups_grant on auth.users;

create or replace function bn_private.invite_signup_check()
returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if coalesce(new.is_anonymous, false) then
    raise exception 'BibleNote: 익명 계정은 만들 수 없습니다' using errcode = '42501';
  end if;
  if coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google' then
    raise exception 'BibleNote: Google 계정으로만 가입할 수 있습니다' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.bn_invites i
     where i.email = lower(new.email) and i.used_at is null and i.expires_at > now()
  ) then
    raise exception 'BibleNote: 초대받은 계정만 가입할 수 있습니다' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function bn_private.invite_signup_grant()
returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
declare inv public.bn_invites;
begin
  update public.bn_invites set used_at = now(), used_by = new.id
   where email = lower(new.email) and used_at is null and expires_at > now()
  returning * into inv;
  if found then
    insert into public.bn_allowed_users (user_id, note, plan, cloud_until, image_quota, record_quota, updated_at)
    values (new.id, coalesce(inv.note, '초대 가입'), inv.plan,
            case when inv.days is not null then now() + make_interval(days => inv.days) end,
            inv.image_quota, inv.record_quota, now())
    on conflict (user_id) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function bn_private.invite_signup_check() from public, anon, authenticated;
revoke all on function bn_private.invite_signup_grant() from public, anon, authenticated;

drop trigger if exists bn_block_new_signups on auth.users;
drop trigger if exists bn_invite_signups on auth.users;
drop trigger if exists bn_invite_signups_grant on auth.users;
create trigger bn_invite_signups
  before insert on auth.users
  for each row execute function bn_private.invite_signup_check();
create trigger bn_invite_signups_grant
  after insert on auth.users
  for each row execute function bn_private.invite_signup_grant();
