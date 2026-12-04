-- ============================================================================
-- BibleNote Cloud-Test · 초대 가입 관문(signup gate) 실제 서버 시험
-- ============================================================================
-- 대상   : BibleNote-Cloud-Test (project ref qbvzoucgtbigjlemlwqn) 전용.
--          운영 프로젝트(Biblenote)·이전 시험 프로젝트에서 실행 금지.
-- 기준   : 마이그레이션 0001~0005 + 20261203043217_bn_cloud_plans 적용 상태 (commit b60e7c1 기준).
--          결제(commerce) 마이그레이션은 필요 없고 적용하지 않는다.
--
-- 목적
--   bn_private.block_new_signups() 트리거(auth.users AFTER INSERT)가 실제 Supabase DB 에서
--   다음 규칙대로 동작하는지 확인한다. Google 로그인 화면 자체는 이 시험 범위 밖이다.
--   (Google 이 가입시킬 때와 같은 모양의 auth.users 행을 SQL 로 넣는 "SQL 기반 시험"이다.
--    실제 Google OAuth 가입 검증은 별도 — 아래 '보고 구분' 참고)
--     - 가입 닫힘(cloud_capacity.signup_enabled=false)이면 초대가 있어도 차단
--     - 가입 열림이어도 초대 없는 주소 차단
--     - 만료된 초대 차단
--     - Google 이 아닌 제공자(이메일·비밀번호) 차단
--     - 이메일 미인증 차단
--     - 익명 계정 차단
--     - 유효 초대 + Google + 인증된 이메일이면 가입 성공, FREE 로 시작, 초대 소진
--     - 실패한 시도는 초대를 소모하지 않음 (B1 에서 막힌 C 의 초대로 B7-c 가 성공)
--
-- 예상 결과 (마지막 SELECT)
--   B1~B6 : expect=blocked, got 에 bn_invitation_required → PASS
--   B7 a/b/admin/c : expect=ok, got=ok → PASS
--   B8 남은 시험 초대 0 · B9 가입자 4명 모두 FREE · B10 가입 다시 닫힘(false) → PASS
--   모든 행 r = PASS 가 정상. FAIL 이 하나라도 있으면 그 행의 got 을 기록하고 원인 분석.
--
-- 실행 전제조건
--   1. STEP 0(읽기 전용)을 먼저 실행해 대상이 맞고, 이 시험이 아직 실행되지 않았는지 확인한다.
--      - 시험 계정(bn-e2e-%@example.test) 0명, 시험 초대 0건, signup_enabled=false 이어야 한다.
--      - 이전 실행 기록이 있으면 cloud-test-cleanup.sql 로 정리한 뒤 다시 확인한다 (중복 실행 방지).
--   2. postgres(또는 auth.users 에 INSERT 가능한) 권한으로 실행한다. 서비스 키·관리 토큰을 이 파일에 넣지 않는다.
--   3. STEP 1 은 한 번에(하나의 트랜잭션으로) 실행한다. 중간에 실패하면 전체가 되돌려지고 가입은 닫힌 채로 남는다.
--   4. 매개변수 :PW_HASH_* (선택)
--      - 이후 HTTP·브라우저 동기화 시험에서 비밀번호 로그인을 하려면, 각 시험 계정의 bcrypt 해시를 넣는다.
--        해시는 실행하는 쪽에서 로컬로 만든다 (예: 로컬 PostgreSQL `select crypt('<무작위 비밀번호>', gen_salt('bf', 10))`).
--        비밀번호·해시는 대화·로그·Git 에 남기지 않는다.
--      - 비워 두면(자리표시자 그대로 '__NONE__') 비밀번호 로그인이 불가능한 계정으로 만들어진다. 가입 관문 시험에는 지장 없다.
--   5. 이 시험은 auth.users · auth.identities · bn_private.invites · public.bn_allowed_users · bn_private.cloud_capacity 만 바꾼다.
--      정리는 tests/sql/cloud-test-cleanup.sql.
--
-- 보고 구분
--   이 파일 결과 = "SQL 기반 가입 관문 시험 (실제 Supabase DB · Google 형식 합성 행)".
--   "실제 Google OAuth 가입 시험"(브라우저에서 Google 계정으로 로그인) 과 섞어 보고하지 않는다.
-- ============================================================================


-- ── STEP 0 · 사전 확인 (읽기 전용) ────────────────────────────────────────
-- 기대: e2e_users=0, e2e_invites=0, signup_enabled=false, cloud_plans_applied=true, commerce_applied=false
select
  (select count(*) from auth.users where email like 'bn-e2e-%@example.test')              as e2e_users,
  (select count(*) from bn_private.invites where email like 'bn-e2e-%@example.test')      as e2e_invites,
  (select signup_enabled from bn_private.cloud_capacity where singleton)                  as signup_enabled,
  (select count(*) from auth.users)                                                        as all_users,
  to_regprocedure('public.bn_cloud_status()') is not null                                  as cloud_plans_applied,
  to_regclass('bn_private.payment_orders') is not null                                     as commerce_applied,
  exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'bn_block_new_signups') as gate_trigger;


-- ── STEP 1 · 가입 관문 시험 (쓰기 · 한 트랜잭션) ─────────────────────────
begin;

-- 중복 실행 방지: 시험 계정·초대가 이미 있으면 여기서 멈춘다 (전체 되돌림)
do $$begin
  if exists (select 1 from auth.users where email like 'bn-e2e-%@example.test')
     or exists (select 1 from bn_private.invites where email like 'bn-e2e-%@example.test') then
    raise exception 'E2E_ALREADY_PRESENT: run cloud-test-cleanup.sql first';
  end if;
  if (select signup_enabled from bn_private.cloud_capacity where singleton) then
    raise exception 'E2E_PRECONDITION: signup must be closed before the test';
  end if;
end$$;

-- 매개변수 (비밀 값 없음). 해시를 쓰지 않으면 '__NONE__' 그대로 둔다.
create temp table e2e_param (key text primary key, value text) on commit drop;
insert into e2e_param values
  ('PW_HASH_A',     '__NONE__'),   -- :PW_HASH_A     bn-e2e-a@example.test
  ('PW_HASH_B',     '__NONE__'),   -- :PW_HASH_B     bn-e2e-b@example.test
  ('PW_HASH_ADMIN', '__NONE__'),   -- :PW_HASH_ADMIN bn-e2e-admin@example.test
  ('PW_HASH_C',     '__NONE__');   -- :PW_HASH_C     bn-e2e-c@example.test

create temp table e2e_case (
  ord int primary key, name text, uid uuid, email text,
  provider text, verified boolean, anon boolean, signup_open boolean, expect text, hash_key text
) on commit drop;
insert into e2e_case values
  (1, 'B1 가입 닫힘 + 초대 있음 → 차단',          'e2e00000-0000-4000-8000-00000000000c', 'bn-e2e-c@example.test',         'google', true,  false, false, 'blocked', null),
  (2, 'B2 가입 열림 + 미초대 → 차단',             'e2e00000-0000-4000-8000-0000000000f1', 'bn-e2e-uninvited@example.test', 'google', true,  false, true,  'blocked', null),
  (3, 'B3 만료된 초대 → 차단',                    'e2e00000-0000-4000-8000-0000000000f1', 'bn-e2e-expired@example.test',   'google', true,  false, true,  'blocked', null),
  (4, 'B4 초대 있음 + 이메일·비밀번호 가입 → 차단','e2e00000-0000-4000-8000-0000000000f1', 'bn-e2e-pw@example.test',        'email',  true,  false, true,  'blocked', null),
  (5, 'B5 초대 있음 + 이메일 미인증 → 차단',       'e2e00000-0000-4000-8000-0000000000f1', 'bn-e2e-pw@example.test',        'google', false, false, true,  'blocked', null),
  (6, 'B6 초대 있음 + 익명 → 차단',               'e2e00000-0000-4000-8000-0000000000f1', 'bn-e2e-pw@example.test',        'google', true,  true,  true,  'blocked', null),
  (7, 'B7 유효 초대 Google 형식 가입 user-a',     'e2e00000-0000-4000-8000-00000000000a', 'bn-e2e-a@example.test',         'google', true,  false, true,  'ok', 'PW_HASH_A'),
  (8, 'B7 유효 초대 Google 형식 가입 user-b',     'e2e00000-0000-4000-8000-00000000000b', 'bn-e2e-b@example.test',         'google', true,  false, true,  'ok', 'PW_HASH_B'),
  (9, 'B7 유효 초대 Google 형식 가입 user-admin', 'e2e00000-0000-4000-8000-0000000000ad', 'bn-e2e-admin@example.test',     'google', true,  false, true,  'ok', 'PW_HASH_ADMIN'),
  (10,'B7 유효 초대 Google 형식 가입 user-c (B1 에서 막힌 초대 재사용)', 'e2e00000-0000-4000-8000-00000000000c', 'bn-e2e-c@example.test', 'google', true, false, true, 'ok', 'PW_HASH_C');

-- 시험 초대: c·a·b·admin·pw 는 유효(2시간), expired 는 이미 만료
insert into bn_private.invites(email, expires_at) values
  ('bn-e2e-c@example.test',       now() + interval '2 hours'),
  ('bn-e2e-a@example.test',       now() + interval '2 hours'),
  ('bn-e2e-b@example.test',       now() + interval '2 hours'),
  ('bn-e2e-admin@example.test',   now() + interval '2 hours'),
  ('bn-e2e-pw@example.test',      now() + interval '2 hours'),
  ('bn-e2e-expired@example.test', now() - interval '1 minute');

create temp table e2e_r (ord int, name text, expect text, got text) on commit drop;

do $$
declare c record; pw text;
begin
  for c in select * from e2e_case order by ord loop
    update bn_private.cloud_capacity set signup_enabled = c.signup_open where singleton;
    select case when value like '\_\_%' then '' else value end into pw from e2e_param where key = c.hash_key;
    begin
      insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, is_anonymous, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', c.uid, 'authenticated', 'authenticated', c.email, coalesce(pw, ''), now(),
        jsonb_build_object('provider', c.provider, 'providers', jsonb_build_array(c.provider)),
        jsonb_build_object('email_verified', c.verified), c.anon, now(), now(), '', '', '', '', '', '', '', '');
      insert into e2e_r values (c.ord, c.name, c.expect, 'ok');
    exception when others then
      insert into e2e_r values (c.ord, c.name, c.expect, 'err:' || sqlerrm);
    end;
  end loop;
end$$;

-- 비밀번호 해시를 준 계정에만 이메일 로그인용 identity 를 만든다 (HTTP·브라우저 시험용)
insert into auth.identities(provider_id, user_id, identity_data, provider, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now()
from auth.users u
where u.email like 'bn-e2e-%@example.test' and u.encrypted_password <> '';

-- 시험이 만든 미사용 초대 정리 · 가입 다시 닫기
delete from bn_private.invites where email in ('bn-e2e-pw@example.test', 'bn-e2e-expired@example.test');
update bn_private.cloud_capacity set signup_enabled = false where singleton;

insert into e2e_r select 11, 'B8 시험 초대 소진 (남은 bn-e2e 초대 0)', '0', count(*)::text
  from bn_private.invites where email like 'bn-e2e-%@example.test';
insert into e2e_r select 12, 'B9 가입자 4명 모두 FREE 로 시작', '4', count(*) filter (where a.plan = 'FREE')::text
  from public.bn_allowed_users a join auth.users u on u.id = a.user_id where u.email like 'bn-e2e-%@example.test';
insert into e2e_r select 13, 'B10 가입 다시 닫힘', 'false', signup_enabled::text from bn_private.cloud_capacity where singleton;

select ord, name, expect, left(got, 80) as got,
  case when (expect = 'blocked' and got like 'err:%bn_invitation_required%') or expect = got then 'PASS' else 'FAIL' end as r
from e2e_r order by ord;

commit;
