-- BibleNote — 초기 제한 운영: 새 계정 만들기 막기 (기존 계정 로그인은 그대로)
--
-- auth.users 에 새 줄이 들어가는 것(새 Google 사용자 · 이메일 가입 · 익명 로그인)을 데이터베이스에서 거절한다.
-- 기존 계정의 로그인 · 토큰 갱신은 auth.users 를 고치기(UPDATE)만 하므로 영향 없음.
-- 함수는 API 로 드러나지 않는 별도 스키마(bn_private)에 둔다.
-- 다시 열기(일반 공개 — 별도 승인): drop trigger if exists bn_block_new_signups on auth.users;

create schema if not exists bn_private;
revoke all on schema bn_private from public, anon, authenticated;

create or replace function bn_private.block_new_signups()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'BibleNote: 새 계정 만들기는 현재 닫혀 있습니다 (초기 시험 운영)'
    using errcode = '42501';
end;
$$;
revoke all on function bn_private.block_new_signups() from public, anon, authenticated;

drop trigger if exists bn_block_new_signups on auth.users;
create trigger bn_block_new_signups
  before insert on auth.users
  for each row execute function bn_private.block_new_signups();
