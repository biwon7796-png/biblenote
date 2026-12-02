-- BibleNote 동기화 — 초기 제한 운영 · 보안 보강 (0002 다음에 한 번 실행)
--
-- 1) 허용 사용자 목록: 이 목록에 있는 계정만 동기화 자료를 읽고 쓸 수 있다 (초기 시험 운영 — 일반 사용자 공개는 별도 승인).
--    기존 사용자별 정책 4개(bn_*_own)는 그대로 두고, 그 위에 ‘제한(RESTRICTIVE)’ 정책 하나를 더한다 → 두 조건을 모두 만족해야 함.
--    목록 추가 · 삭제는 관리자(대시보드 · SQL)만. 앱 사용자는 자기 줄이 있는지만 볼 수 있다.
-- 2) 익명 로그인 사용자는 동기화 불가 (익명 로그인을 켜더라도 — Supabase 는 익명 사용자도 authenticated 역할로 들여보낸다).
-- 3) Supabase 가 만든 새 표 RLS 자동 켜기 이벤트 트리거 함수의 외부 실행 권한 회수 (트리거 자체는 계속 동작).
--
-- 공개 확대: `drop policy bn_limited on public.bn_records;` (익명 차단을 남기려면 bn_no_anonymous 만 남긴 정책으로 교체)

create table if not exists public.bn_allowed_users (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  note     text check (note is null or char_length(note) <= 200),
  added_at timestamptz not null default now()
);
alter table public.bn_allowed_users enable row level security;
alter table public.bn_allowed_users force row level security;
revoke all on public.bn_allowed_users from anon, authenticated, public;
grant select on public.bn_allowed_users to authenticated;
drop policy if exists bn_allowed_self on public.bn_allowed_users;
create policy bn_allowed_self on public.bn_allowed_users for select to authenticated using (user_id = auth.uid());

drop policy if exists bn_limited on public.bn_records;
create policy bn_limited on public.bn_records as restrictive for all to authenticated
  using (
    coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (select 1 from public.bn_allowed_users a where a.user_id = auth.uid())
  )
  with check (
    coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (select 1 from public.bn_allowed_users a where a.user_id = auth.uid())
  );

do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
