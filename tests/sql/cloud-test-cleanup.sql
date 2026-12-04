-- ============================================================================
-- BibleNote Cloud-Test · 시험 자산 정리 (cloud-test-signup-gate.sql 및 이후 E2E 가 만든 것만)
-- ============================================================================
-- 대상   : BibleNote-Cloud-Test (qbvzoucgtbigjlemlwqn) 전용. 운영·이전 시험 프로젝트 금지.
-- 범위   : 이메일이 bn-e2e-%@example.test 인 합성 계정과 그 계정의 세션·연구 기록·사용량, bn-e2e 초대.
--          다른 계정·다른 자료는 건드리지 않는다.
--
-- 실행 전제조건
--   1. 시험 계정이 Storage(bn-images)에 올린 그림이 있으면 **먼저 Storage API 로 지운다**
--      (각 시험 계정으로 로그인해 DELETE /storage/v1/object/bn-images 에 자기 폴더의 경로들).
--      Supabase 는 storage.objects 를 SQL 로 직접 지우는 것을 막는다. STEP A 결과 e2e_objects 가 0 이어야 STEP B 를 실행한다.
--   2. STEP B 는 한 트랜잭션으로 실행한다.
--
-- 예상 결과 (STEP C): 모든 값 0, signup_enabled=false, capacity.text_limit=314572800, image_limit=943718400.
-- ============================================================================

-- ── STEP A · 남은 시험 자산 확인 (읽기 전용) ───────────────────────────────
select
  (select count(*) from auth.users where email like 'bn-e2e-%@example.test') as e2e_users,
  (select count(*) from auth.sessions s join auth.users u on u.id = s.user_id where u.email like 'bn-e2e-%@example.test') as e2e_sessions,
  (select count(*) from public.bn_records r join auth.users u on u.id = r.user_id where u.email like 'bn-e2e-%@example.test') as e2e_records,
  (select count(*) from storage.objects o where o.bucket_id = 'bn-images'
     and split_part(o.name, '/', 1) in (select id::text from auth.users where email like 'bn-e2e-%@example.test')) as e2e_objects,
  (select count(*) from bn_private.invites where email like 'bn-e2e-%@example.test') as e2e_invites,
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled;


-- ── STEP B · 정리 (쓰기 · 한 트랜잭션) ────────────────────────────────────
begin;
do $$begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'bn-images'
             and split_part(o.name, '/', 1) in (select id::text from auth.users where email like 'bn-e2e-%@example.test')) then
    raise exception 'E2E_OBJECTS_REMAIN: delete test images through the Storage API first';
  end if;
end$$;

-- cloud-test-credential-bootstrap.sql 이 줄인 프로젝트 전체 한도를 마이그레이션 기본값으로 되돌린다
update bn_private.cloud_capacity set signup_enabled = false, text_limit = 314572800, image_limit = 943718400 where singleton;
delete from bn_private.invites where email like 'bn-e2e-%@example.test';
-- 기록 삭제 시 사용량 트리거가 계정·프로젝트 사용량을 줄인다
delete from public.bn_records where user_id in (select id from auth.users where email like 'bn-e2e-%@example.test');
delete from bn_private.cloud_usage where user_id in (select id from auth.users where email like 'bn-e2e-%@example.test');
delete from bn_private.admins where user_id in (select id from auth.users where email like 'bn-e2e-%@example.test');
delete from public.bn_allowed_users where user_id in (select id from auth.users where email like 'bn-e2e-%@example.test');
-- 세션·갱신 토큰·identity 는 auth 스키마의 외래 키로 함께 지워진다
delete from auth.users where email like 'bn-e2e-%@example.test';
commit;


-- ── STEP C · 종료 상태 확인 (읽기 전용) ────────────────────────────────────
-- 기대: 아래 e2e_* 모두 0, signup_enabled=false. all_* 는 시험 전(STEP 0) 값과 같아야 한다.
select
  (select count(*) from auth.users where email like 'bn-e2e-%@example.test') as e2e_users,
  (select count(*) from bn_private.invites where email like 'bn-e2e-%@example.test') as e2e_invites,
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled,
  (select count(*) from auth.users) as all_users,
  (select count(*) from auth.sessions) as all_sessions,
  (select count(*) from public.bn_allowed_users) as all_allowed,
  (select count(*) from public.bn_records) as all_records,
  (select count(*) from storage.objects where bucket_id = 'bn-images') as all_objects,
  (select row_to_json(c) from bn_private.cloud_capacity c) as capacity;
