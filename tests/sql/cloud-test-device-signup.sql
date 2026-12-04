-- ============================================================================
-- BibleNote Cloud-Test · 실기기 시험(DoD-01 ③)용 Google 시험 계정 임시 가입 열기·닫기·정리
-- ============================================================================
-- 대상   : BibleNote-Cloud-Test (qbvzoucgtbigjlemlwqn) 전용. 운영·이전 시험 프로젝트에서 실행 금지.
-- 목적   : 앱 로그인은 Google 전용이라 실기기 시험에는 Captain 의 **Google 시험 계정 1개**가 필요하다.
--          그 이메일 하나만 초대하고 가입을 잠깐 연다 → 첫 로그인 → 바로 닫는다 → 시험 뒤 그 계정을 지운다.
--          bn-e2e 합성 계정은 건드리지 않는다. 관리자 지정·결제 관련 변경 없음.
--
-- 매개변수 (1개) — 아래 세 곳의 __DEVICE_EMAIL__ 을 모두 같은 값으로 바꾼다 (소문자)
--   :DEVICE_EMAIL  → 실기기 시험에 쓸 Google 계정 이메일. 평소 연구 자료를 쓰는 계정이 아니어도 된다.
--   (이 파일·저장소·채팅에 실제 이메일을 남기지 않는다. 실행 창에서만 바꾼다.)
--
-- 순서
--   STEP 1 (열기)   : PC 에서 터널 주소가 정해지고 Redirect URL 을 넣은 뒤 실행.
--   → PC 에서 그 Google 계정으로 앱에 첫 로그인 (계정 생성 · 초대 소진 · FREE 로 시작)
--   STEP 2 (닫기)   : 첫 로그인 직후 바로 실행. 이후 기기(휴대폰·태블릿)는 이미 있는 계정으로 로그인하므로 가입이 필요 없다.
--   → 시험 환경이 공식 관리 함수 bn_cloud_set_plan 으로 그 계정을 TRIAL(짧게)로 바꾼다 (쓰기 허용)
--   → 실기기 시험 → 마지막에 앱의 ‘클라우드 자료 삭제’ (기록·그림을 앱이 지움)
--   STEP 3 (정리)   : 그 계정의 남은 흔적 삭제. 그림이 남아 있으면 멈춘다.
--
-- 예상 결과
--   STEP 1 마지막 select: invited=1, signup_enabled=true, account_exists=false
--   STEP 2 마지막 select: signup_enabled=false, device_invites=0, account_exists=true, plan='FREE'
--   STEP 3 마지막 select: device_users=0, device_invites=0, signup_enabled=false, e2e_users=4(합성 계정 유지)
-- ============================================================================


-- ── STEP 1 · 초대 1건 + 가입 열기 (쓰기 · 한 트랜잭션) ─────────────────────
begin;
create temp table dev_param(email text) on commit drop;
insert into dev_param values (lower(btrim('__DEVICE_EMAIL__')));
do $$begin
  if (select email from dev_param) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'DEVICE_PARAM: replace __DEVICE_EMAIL__ with the Google test account email';
  end if;
  if (select email from dev_param) like 'bn-e2e-%' then
    raise exception 'DEVICE_PARAM: use a real Google test account, not a synthetic bn-e2e address';
  end if;
  if exists (select 1 from auth.users u join dev_param p on lower(u.email) = p.email) then
    raise exception 'DEVICE_PRECONDITION: this account already exists in the test project — skip STEP 1';
  end if;
end$$;
-- 초대는 6시간만 유효 (bn_cloud_invite 와 같은 표 · 같은 정규화)
insert into bn_private.invites(email, expires_at)
select email, now() + interval '6 hours' from dev_param
on conflict (email) do update set expires_at = excluded.expires_at;
update bn_private.cloud_capacity set signup_enabled = true where singleton;
select
  (select count(*) from bn_private.invites i join dev_param p on i.email = p.email) as invited,
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled,
  exists (select 1 from auth.users u join dev_param p on lower(u.email) = p.email) as account_exists;
commit;


-- ── STEP 2 · 가입 닫기 + 남은 초대 삭제 (첫 로그인 직후 · 한 트랜잭션) ───────
-- 첫 로그인이 실패했어도 반드시 실행한다 (가입을 열어 둔 채로 두지 않는다).
begin;
create temp table dev_param(email text) on commit drop;
insert into dev_param values (lower(btrim('__DEVICE_EMAIL__')));
update bn_private.cloud_capacity set signup_enabled = false where singleton;
delete from bn_private.invites i using dev_param p where i.email = p.email;
select
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled,
  (select count(*) from bn_private.invites i join dev_param p on i.email = p.email) as device_invites,
  exists (select 1 from auth.users u join dev_param p on lower(u.email) = p.email) as account_exists,
  (select a.plan from public.bn_allowed_users a join auth.users u on u.id = a.user_id
     join dev_param p on lower(u.email) = p.email) as plan;
commit;


-- ── STEP 3 · 실기기 시험 계정 정리 (시험 종료 뒤 · 한 트랜잭션) ─────────────
-- 전제: 앱에서 ‘클라우드 자료 삭제’를 먼저 해 그림(Storage)을 지웠다. 남아 있으면 멈춘다.
begin;
create temp table dev_param(email text) on commit drop;
insert into dev_param values (lower(btrim('__DEVICE_EMAIL__')));
create temp table dev_user on commit drop as
select u.id from auth.users u join dev_param p on lower(u.email) = p.email
where p.email not like 'bn-e2e-%';
do $$begin
  if (select count(*) from dev_user) > 1 then raise exception 'DEVICE_GUARD: more than one account matched'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'bn-images'
             and split_part(o.name, '/', 1) in (select id::text from dev_user)) then
    raise exception 'DEVICE_OBJECTS_REMAIN: run the app''s cloud delete (or Storage API) first';
  end if;
end$$;
update bn_private.cloud_capacity set signup_enabled = false where singleton;
delete from bn_private.invites i using dev_param p where i.email = p.email;
delete from public.bn_records where user_id in (select id from dev_user);
delete from bn_private.cloud_usage where user_id in (select id from dev_user);
delete from bn_private.admins where user_id in (select id from dev_user);
delete from public.bn_allowed_users where user_id in (select id from dev_user);
delete from auth.users where id in (select id from dev_user);
select
  (select count(*) from auth.users u join dev_param p on lower(u.email) = p.email) as device_users,
  (select count(*) from bn_private.invites i join dev_param p on i.email = p.email) as device_invites,
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled,
  (select count(*) from auth.users where email like 'bn-e2e-%@example.test') as e2e_users;
commit;
