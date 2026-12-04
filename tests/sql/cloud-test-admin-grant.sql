-- ============================================================================
-- BibleNote Cloud-Test · 시험 관리자 1명 지정 (최소 SQL · 비밀값 없음)
-- ============================================================================
-- 대상 : BibleNote-Cloud-Test (qbvzoucgtbigjlemlwqn) 전용. 운영·이전 시험 프로젝트에서 실행 금지.
-- 목적 : 합성 계정 bn-e2e-admin@example.test 를 bn_private.admins 에 넣는다. 그 뒤 이용 상태(TRIAL 등)는
--        시험 환경이 이 관리자로 로그인해 앱의 공식 관리 함수 bn_cloud_set_plan 으로 바꾼다.
--        (service_role 은 bn_allowed_users 수정 · bn_private 접근 · bn_cloud_set_plan 실행 권한이 없다 — 2026-12-04 확인)
-- 바꾸는 것: bn_private.admins 1행. 비밀번호·인증 표(auth.*)·한도는 건드리지 않는다.
-- 되돌리기: tests/sql/cloud-test-cleanup.sql (bn-e2e 관리자 행 삭제 포함).
-- 실행 위치: Supabase 대시보드 → 프로젝트 qbvzoucgtbigjlemlwqn → SQL Editor (Captain).
-- 예상 결과: 마지막 select 가 1행 { e2e_admins: 1, signup_enabled: false }.
-- ============================================================================
begin;
do $$begin
  if (select count(*) from auth.users where email like 'bn-e2e-%@example.test') <> 4 then
    raise exception 'E2E_PRECONDITION: expected the 4 bn-e2e accounts';
  end if;
end$$;
insert into bn_private.admins(user_id)
select id from auth.users where email = 'bn-e2e-admin@example.test'
on conflict do nothing;
select
  (select count(*) from bn_private.admins a join auth.users u on u.id = a.user_id where u.email like 'bn-e2e-%@example.test') as e2e_admins,
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled;
commit;
