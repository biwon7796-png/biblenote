-- ============================================================================
-- BibleNote Cloud-Test · 시험 계정 비밀번호 로그인 준비 (HTTP·브라우저 E2E 용)
-- ============================================================================
-- 대상   : BibleNote-Cloud-Test (qbvzoucgtbigjlemlwqn) 전용. 운영·이전 시험 프로젝트에서 실행 금지.
-- 목적   : cloud-test-signup-gate.sql 이 만든 기존 합성 계정 4개(bn-e2e-a/b/admin/c@example.test)에
--          무작위 임시 비밀번호 + 이메일 identity 를 붙여 비밀번호 로그인(password grant)으로
--          tests/sync.cjs 등 실제 HTTP·브라우저 시험을 할 수 있게 한다. 새 계정은 만들지 않는다.
--
-- 비밀값 처리
--   - 비밀번호는 **서버 안에서** gen_random_bytes 로 만들고 bcrypt 해시만 저장한다.
--   - 평문 비밀번호는 출력하지 않는다. 시험 실행 환경이 만든 **공개키**로 암호화한
--     SYNC_REAL_CREDS JSON 한 덩어리(OpenPGP armor)만 돌려준다. 복호화 개인키는 시험 실행 환경 밖으로 나가지 않는다.
--   - 이 파일과 실행 결과에는 비밀번호·해시·개인키가 없다. 공개키·암호문은 채팅에 붙여도 된다.
--
-- 매개변수 (1개)
--   :PUBKEY  → STEP 1 의 $pub$ … $pub$ 사이 자리표시자(PUBLIC_KEY 글자) 자리에 시험 실행 환경이 준 공개키(-----BEGIN PGP PUBLIC KEY BLOCK----- … 전체)를 넣는다.
--
-- 함께 바꾸는 것 (시험용 · cleanup 에서 되돌림)
--   - bn_private.admins 에 bn-e2e-admin 추가 (관리자 권한 시험)
--   - 프로젝트 전체 한도를 작게: text_limit 2 MiB, image_limit 3 MiB (전체 한도 초과 시험).
--     원래 값(기본 314572800 / 943718400)은 cloud-test-cleanup.sql STEP B 가 되돌린다.
--
-- 실행 전제조건
--   1. cloud-test-signup-gate.sql 이 끝나 bn-e2e 계정 4개가 있고, 가입은 닫혀 있다.
--   2. 시험 자료(bn_records · Storage 그림)가 0 이다 (프로젝트 사용량 0 이어야 작은 한도가 의미 있음).
--   3. 한 트랜잭션으로 실행한다. 다시 실행하면 비밀번호만 새로 바뀐다(이전 암호문은 쓸모 없어짐).
--
-- 예상 결과
--   - STEP 0: e2e_users=4, signup_enabled=false, e2e_records=0, e2e_objects=0
--   - STEP 1 마지막 select: 1행 { accounts: 4, email_identities: 4, admins: 1, text_limit: 2097152,
--                                 image_limit: 3145728, creds_pgp: '-----BEGIN PGP MESSAGE----- …' }
--     → creds_pgp 값 전체를 시험 실행 환경에 돌려준다.
-- ============================================================================

-- ── STEP 0 · 사전 확인 (읽기 전용) ─────────────────────────────────────────
select
  (select count(*) from auth.users where email like 'bn-e2e-%@example.test') as e2e_users,
  (select signup_enabled from bn_private.cloud_capacity where singleton) as signup_enabled,
  (select count(*) from public.bn_records r join auth.users u on u.id = r.user_id where u.email like 'bn-e2e-%@example.test') as e2e_records,
  (select count(*) from storage.objects where bucket_id = 'bn-images') as all_objects,
  (select count(*) from auth.identities i join auth.users u on u.id = i.user_id
     where u.email like 'bn-e2e-%@example.test' and i.provider = 'email') as e2e_email_identities;


-- ── STEP 1 · 비밀번호·identity·관리자·작은 한도 (쓰기 · 한 트랜잭션) ─────────
begin;
create temp table e2e_pub(k text) on commit drop;
insert into e2e_pub values ($pub$__PUBLIC_KEY__$pub$);

do $$begin
  if (select count(*) from auth.users where email in
      ('bn-e2e-a@example.test','bn-e2e-b@example.test','bn-e2e-admin@example.test','bn-e2e-c@example.test')) <> 4 then
    raise exception 'E2E_PRECONDITION: the 4 bn-e2e accounts from cloud-test-signup-gate.sql must exist';
  end if;
  if (select signup_enabled from bn_private.cloud_capacity where singleton) then
    raise exception 'E2E_PRECONDITION: signup must be closed';
  end if;
  if (select k from e2e_pub) not like '-----BEGIN PGP PUBLIC KEY BLOCK-----%' then
    raise exception 'E2E_PARAM: replace the public key placeholder';
  end if;
end$$;

-- 평문 비밀번호는 이 임시 표에만 잠깐 있고 커밋 시 사라진다. 출력하지 않는다.
create temp table e2e_pw on commit drop as
select u.id, u.email, v.label,
       translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', 'xyz') || 'Aa1!' as pw
from auth.users u
join (values ('bn-e2e-a@example.test', 'user-a'), ('bn-e2e-b@example.test', 'user-b'),
             ('bn-e2e-admin@example.test', 'user-admin'), ('bn-e2e-c@example.test', 'user-c')) v(email, label)
  on u.email = v.email;

update auth.users u set
  encrypted_password = extensions.crypt(p.pw, extensions.gen_salt('bf', 10)),
  email_confirmed_at = coalesce(u.email_confirmed_at, now()),
  updated_at = now()
from e2e_pw p where u.id = p.id;

insert into auth.identities(provider_id, user_id, identity_data, provider, created_at, updated_at)
select p.id::text, p.id, jsonb_build_object('sub', p.id::text, 'email', p.email, 'email_verified', true), 'email', now(), now()
from e2e_pw p
where not exists (select 1 from auth.identities i where i.user_id = p.id and i.provider = 'email');

insert into bn_private.admins(user_id)
select id from e2e_pw where label = 'user-admin'
on conflict do nothing;

update bn_private.cloud_capacity set text_limit = 2097152, image_limit = 3145728 where singleton;

select
  (select count(*) from e2e_pw) as accounts,
  (select count(*) from auth.identities i join e2e_pw p on p.id = i.user_id where i.provider = 'email') as email_identities,
  (select count(*) from bn_private.admins a join e2e_pw p on p.id = a.user_id) as admins,
  (select text_limit from bn_private.cloud_capacity where singleton) as text_limit,
  (select image_limit from bn_private.cloud_capacity where singleton) as image_limit,
  extensions.armor(extensions.pgp_pub_encrypt(
    (select jsonb_object_agg(label, jsonb_build_object('email', email, 'password', pw))::text from e2e_pw),
    extensions.dearmor((select k from e2e_pub)))) as creds_pgp;
commit;
