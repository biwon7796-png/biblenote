-- BibleNote 이용권 결제 (검증용). Apply after 20261203043217_bn_cloud_plans.sql in a transaction.
--
-- Captain Gate:
--   * 결제는 기본 비활성 (pay_settings.mode = 'disabled'). 실제 결제('live') 값은 이 마이그레이션의 check 제약이 허용하지 않는다.
--     실결제는 별도 검토된 마이그레이션 + Captain 승인 없이는 켤 수 없다.
--   * 요금제 가격은 미정 (price_krw null, on_sale false). 판매 가격은 운영자가 DB 설정으로만 정한다 — 코드에 가격을 두지 않는다.
--   * 카드 번호 등 결제 수단 정보는 저장하지 않는다. PG 가 준 paymentKey(불투명 문자열)와 상태만 저장한다.
--   * 금액은 서버가 정한다 (주문 생성 시 plans.price_krw). 승인 전·후 모두 서버 금액과 비교한다.
--   * 승인·실패·환불·웹훅 기록 함수는 service_role (Edge Function) 만 실행할 수 있다.
--   * 관리자 요약에는 연구 노트 내용이 없다 (주문·금액·상태만).
begin;

create table bn_private.plans (
  code text primary key check (code ~ '^[a-z0-9_]{2,32}$'),
  name text not null check (length(name) between 1 and 60),
  grant_plan text not null default 'PREMIUM' check (grant_plan = 'PREMIUM'),
  period_days int not null check (period_days between 1 and 400),
  price_krw int check (price_krw between 100 and 10000000),
  on_sale boolean not null default false,
  text_limit bigint check (text_limit between 0 and 314572800),
  image_limit bigint check (image_limit between 0 and 943718400),
  file_limit bigint check (file_limit between 0 and 10485760),
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  sort int not null default 0,
  constraint bn_sale_needs_price check (not on_sale or price_krw is not null)
);
-- 초안: 가격 미정 · 판매 중지. 기능·한도 문구는 Captain 검토 대상.
insert into bn_private.plans(code, name, period_days, price_krw, on_sale, text_limit, image_limit, file_limit, features, sort) values
  ('premium_30', '클라우드 프리미엄 30일', 30, null, false, 314572800, 943718400, 10485760,
   '["기기 간 동기화 (쓰기)", "클라우드 연구 자료 300 MiB", "클라우드 그림 900 MiB"]', 10),
  ('premium_365', '클라우드 프리미엄 1년', 365, null, false, 314572800, 943718400, 10485760,
   '["기기 간 동기화 (쓰기)", "클라우드 연구 자료 300 MiB", "클라우드 그림 900 MiB"]', 20);

create table bn_private.pay_settings (
  singleton boolean primary key default true check (singleton),
  -- 'live' 는 의도적으로 없음 (Captain Gate)
  mode text not null default 'disabled' check (mode in ('disabled', 'mock', 'toss_test')),
  order_ttl interval not null default interval '30 minutes' check (order_ttl between interval '1 minute' and interval '1 day'),
  updated_at timestamptz not null default now()
);
insert into bn_private.pay_settings default values;

create table bn_private.payment_orders (
  order_no text primary key check (order_no ~ '^bn_[0-9a-f]{32}$'),
  user_id uuid not null, -- 계정 삭제 후에도 거래 기록 보존 (FK 없음)
  plan_code text not null references bn_private.plans(code),
  plan_name text not null,
  period_days int not null,
  amount int not null check (amount > 0),
  currency text not null default 'KRW' check (currency = 'KRW'),
  provider text not null check (provider in ('mock', 'toss_test')),
  status text not null default 'PENDING' check (status in ('PENDING', 'PAID', 'FAILED', 'CANCELED', 'REFUNDED', 'EXPIRED')),
  idem_key text not null check (idem_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  payment_key text unique check (length(payment_key) between 1 and 200),
  fail_code text check (length(fail_code) <= 64),
  fail_message text check (length(fail_message) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  paid_at timestamptz,
  refunded_at timestamptz,
  grant_starts_at timestamptz,
  grant_ends_at timestamptz,
  grant_applied boolean not null default false,
  unique (user_id, idem_key)
);
create index bn_orders_user on bn_private.payment_orders(user_id, created_at desc);

create table bn_private.payment_events (
  provider text not null,
  event_key text not null check (length(event_key) between 1 and 300),
  order_no text,
  kind text not null check (length(kind) <= 64),
  received_at timestamptz not null default now(),
  primary key (provider, event_key)
);
revoke all on bn_private.plans, bn_private.pay_settings, bn_private.payment_orders, bn_private.payment_events
  from public, anon, authenticated;

-- ── 내부 ──
create function bn_private.order_json(o bn_private.payment_orders) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('order_no', o.order_no, 'plan_code', o.plan_code, 'plan_name', o.plan_name,
    'period_days', o.period_days, 'amount', o.amount, 'currency', o.currency, 'provider', o.provider,
    'status', o.status, 'fail_code', o.fail_code, 'created_at', o.created_at, 'expires_at', o.expires_at,
    'paid_at', o.paid_at, 'refunded_at', o.refunded_at, 'grant_starts_at', o.grant_starts_at, 'grant_ends_at', o.grant_ends_at);
$$;

create function bn_private.expire_orders(uid uuid) returns void
language sql set search_path = '' as $$
  update bn_private.payment_orders set status = 'EXPIRED', fail_code = 'ORDER_EXPIRED'
  where status = 'PENDING' and expires_at <= statement_timestamp() and (uid is null or user_id = uid);
$$;

-- 결제 완료 → 이용 기간 연장. 이미 기한 없는 PREMIUM (운영자가 준 계정) 은 바꾸지 않는다.
create function bn_private.apply_grant(o bn_private.payment_orders) returns jsonb
language plpgsql set search_path = '' as $$
declare
  acct public.bn_allowed_users;
  p bn_private.plans;
  base timestamptz;
  finish timestamptz;
begin
  perform bn_private.lock_capacity();
  select * into acct from public.bn_allowed_users where user_id = o.user_id for update;
  if not found then
    return jsonb_build_object('applied', false, 'reason', 'ACCOUNT_MISSING');
  end if;
  if acct.plan = 'PREMIUM' and acct.ends_at is null then
    return jsonb_build_object('applied', false, 'reason', 'UNLIMITED_ACCOUNT');
  end if;
  select * into p from bn_private.plans where code = o.plan_code;
  base := greatest(statement_timestamp(),
    case when bn_private.plan_status(acct.plan, acct.ends_at) in ('TRIAL', 'PREMIUM') then acct.ends_at end);
  finish := base + make_interval(days => o.period_days);
  update public.bn_allowed_users set plan = 'PREMIUM', ends_at = finish,
    text_limit = greatest(text_limit, coalesce(p.text_limit, text_limit)),
    image_limit = greatest(image_limit, coalesce(p.image_limit, image_limit)),
    file_limit = greatest(file_limit, coalesce(p.file_limit, file_limit))
  where user_id = o.user_id;
  update bn_private.payment_orders set grant_starts_at = base, grant_ends_at = finish, grant_applied = true
  where order_no = o.order_no;
  return jsonb_build_object('applied', true, 'ends_at', finish);
end;
$$;

-- 환불 → 그 주문이 준 남은 기간을 회수. 남은 기간이 없으면 즉시 만료(읽기·내보내기만).
create function bn_private.revoke_grant(o bn_private.payment_orders) returns void
language plpgsql set search_path = '' as $$
declare
  acct public.bn_allowed_users;
  remaining interval;
  finish timestamptz;
begin
  if not o.grant_applied then return; end if;
  perform bn_private.lock_capacity();
  select * into acct from public.bn_allowed_users where user_id = o.user_id for update;
  remaining := greatest(interval '0', o.grant_ends_at - greatest(statement_timestamp(), o.grant_starts_at));
  if found and acct.plan = 'PREMIUM' and acct.ends_at is not null then
    finish := greatest(statement_timestamp(), acct.ends_at - remaining);
    update public.bn_allowed_users set ends_at = finish where user_id = o.user_id;
  end if;
  -- 뒤에 이어 붙은 결제 기간을 앞으로 당긴다 (이후 환불 계산이 맞도록)
  update bn_private.payment_orders set grant_starts_at = grant_starts_at - remaining, grant_ends_at = grant_ends_at - remaining
  where user_id = o.user_id and grant_applied and status = 'PAID' and order_no <> o.order_no
    and grant_starts_at >= o.grant_ends_at;
  update bn_private.payment_orders set grant_applied = false where order_no = o.order_no;
end;
$$;

-- ── 사용자 · 공개 ──
create function public.bn_plans() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mode', (select mode from bn_private.pay_settings where singleton),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'period_days', period_days,
        'price_krw', price_krw, 'on_sale', on_sale and price_krw is not null, 'features', features,
        'text_limit', text_limit, 'image_limit', image_limit, 'file_limit', file_limit) order by sort, code)
      from bn_private.plans), '[]'::jsonb));
$$;

create function public.bn_pay_create_order(plan_code text, idem_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := bn_private.caller();
  settings bn_private.pay_settings;
  p bn_private.plans;
  existing bn_private.payment_orders;
  created bn_private.payment_orders;
begin
  if uid is null then raise exception 'bn_auth_required' using errcode = '42501'; end if;
  select * into settings from bn_private.pay_settings where singleton;
  if settings.mode = 'disabled' then raise exception 'bn_payments_disabled' using errcode = '42501'; end if;
  if not exists (select 1 from public.bn_allowed_users where user_id = uid) then
    raise exception 'bn_account_not_allowed' using errcode = '42501';
  end if;
  if idem_key is null or idem_key !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'bn_idempotency_key_invalid' using errcode = '22023';
  end if;
  perform bn_private.expire_orders(uid);
  select * into existing from bn_private.payment_orders o where o.user_id = uid and o.idem_key = bn_pay_create_order.idem_key;
  if found then
    if existing.plan_code <> bn_pay_create_order.plan_code then
      raise exception 'bn_idempotency_conflict' using errcode = '22023';
    end if;
    return bn_private.order_json(existing);
  end if;
  select * into p from bn_private.plans where code = bn_pay_create_order.plan_code and on_sale and price_krw is not null;
  if not found then raise exception 'bn_plan_unavailable' using errcode = '22023'; end if;
  if (select count(*) from bn_private.payment_orders o where o.user_id = uid and o.status = 'PENDING') >= 5 then
    raise exception 'bn_too_many_pending' using errcode = '54000';
  end if;
  insert into bn_private.payment_orders(order_no, user_id, plan_code, plan_name, period_days, amount, provider, idem_key, expires_at)
  values ('bn_' || replace(gen_random_uuid()::text, '-', ''), uid, p.code, p.name, p.period_days, p.price_krw,
          settings.mode, bn_pay_create_order.idem_key, statement_timestamp() + settings.order_ttl)
  returning * into created;
  return bn_private.order_json(created);
end;
$$;

create function public.bn_pay_orders() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := bn_private.caller();
begin
  if uid is null then raise exception 'bn_auth_required' using errcode = '42501'; end if;
  perform bn_private.expire_orders(uid);
  return coalesce((select jsonb_agg(bn_private.order_json(o) order by o.created_at desc)
    from (select * from bn_private.payment_orders where user_id = uid order by created_at desc limit 50) o), '[]'::jsonb);
end;
$$;

-- 결제 전 주문 취소 (결제된 주문은 환불 절차로만)
create function public.bn_pay_cancel_order(order_no text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := bn_private.caller();
  o bn_private.payment_orders;
begin
  if uid is null then raise exception 'bn_auth_required' using errcode = '42501'; end if;
  update bn_private.payment_orders p set status = 'CANCELED', fail_code = 'USER_CANCELED'
  where p.order_no = bn_pay_cancel_order.order_no and p.user_id = uid and p.status = 'PENDING'
  returning * into o;
  if not found then raise exception 'bn_order_not_cancelable' using errcode = '22023'; end if;
  return bn_private.order_json(o);
end;
$$;

-- 관리자: 결제 현황 (연구 노트 내용 없음)
create function public.bn_pay_admin_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bn_private.assert_admin();
  perform bn_private.expire_orders(null);
  return jsonb_build_object(
    'settings', (select jsonb_build_object('mode', mode, 'order_ttl', order_ttl::text) from bn_private.pay_settings where singleton),
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from bn_private.payment_orders group by status) s),
    'paid_total', (select coalesce(sum(amount), 0) from bn_private.payment_orders where status = 'PAID'),
    'refunded_total', (select coalesce(sum(amount), 0) from bn_private.payment_orders where status = 'REFUNDED'),
    'monthly', (select coalesce(jsonb_agg(m order by m->>'month' desc), '[]'::jsonb) from (
       select jsonb_build_object('month', to_char(date_trunc('month', paid_at), 'YYYY-MM'),
         'paid', sum(amount) filter (where status in ('PAID', 'REFUNDED')),
         'refunded', coalesce(sum(amount) filter (where status = 'REFUNDED'), 0), 'orders', count(*)) m
       from bn_private.payment_orders where paid_at is not null group by date_trunc('month', paid_at)
       order by date_trunc('month', paid_at) desc limit 12) x),
    'recent', (select coalesce(jsonb_agg(bn_private.order_json(o) || jsonb_build_object('email', u.email) order by o.created_at desc), '[]'::jsonb)
       from (select * from bn_private.payment_orders order by created_at desc limit 50) o
       left join auth.users u on u.id = o.user_id));
end;
$$;

-- 관리자 환불 요청: Edge Function 이 PG 취소에 쓸 정보만 돌려준다
create function public.bn_pay_admin_refund_info(order_no text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bn_private.payment_orders;
begin
  perform bn_private.assert_admin();
  select * into o from bn_private.payment_orders p where p.order_no = bn_pay_admin_refund_info.order_no;
  if not found then raise exception 'bn_order_not_found' using errcode = '22023'; end if;
  if o.status not in ('PAID', 'REFUNDED') then raise exception 'bn_order_not_refundable' using errcode = '22023'; end if;
  return bn_private.order_json(o) || jsonb_build_object('payment_key', o.payment_key);
end;
$$;

-- ── service_role 전용 (Edge Function) — 업무 오류는 예외 대신 {ok:false, code} 로 돌려 상태 변경을 남긴다 ──
create function public.bn_pay_srv_check(p_order_no text, p_user uuid, p_amount bigint, p_provider text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bn_private.payment_orders;
begin
  perform bn_private.expire_orders(null);
  select * into o from bn_private.payment_orders where order_no = p_order_no for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'bn_order_not_found'); end if;
  if p_user is null or o.user_id <> p_user then return jsonb_build_object('ok', false, 'code', 'bn_order_forbidden'); end if;
  if o.provider <> p_provider or (select mode from bn_private.pay_settings where singleton) <> o.provider then
    return jsonb_build_object('ok', false, 'code', 'bn_provider_mismatch');
  end if;
  if o.status = 'PAID' then return jsonb_build_object('ok', true, 'already_paid', true, 'order', bn_private.order_json(o), 'payment_key', o.payment_key); end if;
  if o.status <> 'PENDING' then return jsonb_build_object('ok', false, 'code', 'bn_order_not_payable', 'status', o.status); end if;
  if p_amount is distinct from o.amount then
    update bn_private.payment_orders set status = 'FAILED', fail_code = 'AMOUNT_MISMATCH', fail_message = '결제 금액이 주문 금액과 다릅니다'
    where order_no = o.order_no;
    return jsonb_build_object('ok', false, 'code', 'bn_amount_mismatch');
  end if;
  return jsonb_build_object('ok', true, 'already_paid', false, 'order', bn_private.order_json(o));
end;
$$;

create function public.bn_pay_srv_paid(p_order_no text, p_payment_key text, p_approved_amount bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o bn_private.payment_orders;
  grant_result jsonb;
begin
  select * into o from bn_private.payment_orders where order_no = p_order_no for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'bn_order_not_found'); end if;
  if o.status = 'PAID' then
    if o.payment_key = p_payment_key then return jsonb_build_object('ok', true, 'duplicate', true, 'order', bn_private.order_json(o)); end if;
    return jsonb_build_object('ok', false, 'code', 'bn_order_already_paid');
  end if;
  if o.status = 'REFUNDED' then return jsonb_build_object('ok', false, 'code', 'bn_order_refunded'); end if;
  if p_payment_key is null or length(p_payment_key) not between 1 and 200 then
    return jsonb_build_object('ok', false, 'code', 'bn_payment_key_invalid');
  end if;
  if exists (select 1 from bn_private.payment_orders where payment_key = p_payment_key and order_no <> o.order_no) then
    return jsonb_build_object('ok', false, 'code', 'bn_payment_key_reused');
  end if;
  if p_approved_amount is distinct from o.amount then
    update bn_private.payment_orders set status = 'FAILED', fail_code = 'APPROVED_AMOUNT_MISMATCH', payment_key = p_payment_key
    where order_no = o.order_no;
    return jsonb_build_object('ok', false, 'code', 'bn_amount_mismatch', 'needs_cancel', true);
  end if;
  -- PENDING · EXPIRED · FAILED(승인 대기 중 만료 등) 인데 PG 가 실제로 승인한 경우에도 결제는 인정한다 (돈은 이미 나갔으므로)
  update bn_private.payment_orders set status = 'PAID', payment_key = p_payment_key, paid_at = statement_timestamp(),
    fail_code = null, fail_message = null
  where order_no = o.order_no returning * into o;
  grant_result := bn_private.apply_grant(o);
  select * into o from bn_private.payment_orders where order_no = p_order_no;
  return jsonb_build_object('ok', true, 'duplicate', false, 'order', bn_private.order_json(o), 'grant', grant_result);
end;
$$;

create function public.bn_pay_srv_fail(p_order_no text, p_user uuid, p_code text, p_message text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bn_private.payment_orders;
begin
  update bn_private.payment_orders set status = 'FAILED', fail_code = left(coalesce(p_code, 'UNKNOWN'), 64),
    fail_message = left(p_message, 300)
  where order_no = p_order_no and status = 'PENDING' and (p_user is null or user_id = p_user)
  returning * into o;
  if not found then return jsonb_build_object('ok', false, 'code', 'bn_order_not_pending'); end if;
  return jsonb_build_object('ok', true, 'order', bn_private.order_json(o));
end;
$$;

create function public.bn_pay_srv_refund(p_order_no text, p_payment_key text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bn_private.payment_orders;
begin
  select * into o from bn_private.payment_orders where order_no = p_order_no for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'bn_order_not_found'); end if;
  if p_payment_key is distinct from o.payment_key then return jsonb_build_object('ok', false, 'code', 'bn_payment_key_mismatch'); end if;
  if o.status = 'REFUNDED' then return jsonb_build_object('ok', true, 'duplicate', true, 'order', bn_private.order_json(o)); end if;
  if o.status not in ('PAID', 'FAILED') then return jsonb_build_object('ok', false, 'code', 'bn_order_not_refundable'); end if;
  perform bn_private.revoke_grant(o);
  update bn_private.payment_orders set status = 'REFUNDED', refunded_at = statement_timestamp(),
    fail_message = left(p_reason, 300)
  where order_no = o.order_no returning * into o;
  return jsonb_build_object('ok', true, 'duplicate', false, 'order', bn_private.order_json(o));
end;
$$;

-- 웹훅 중복 방지: 처음 보는 이벤트면 true
create function public.bn_pay_srv_event(p_provider text, p_event_key text, p_kind text, p_order_no text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into bn_private.payment_events(provider, event_key, kind, order_no)
  values (p_provider, p_event_key, p_kind, p_order_no) on conflict do nothing;
  return found;
end;
$$;

-- 처리 실패한 웹훅은 재전송 때 다시 처리되도록 기록을 지운다
create function public.bn_pay_srv_event_forget(p_provider text, p_event_key text) returns void
language sql security definer set search_path = '' as $$
  delete from bn_private.payment_events where provider = p_provider and event_key = p_event_key;
$$;

create function public.bn_pay_srv_order_by_key(p_payment_key text) returns text
language sql stable security definer set search_path = '' as $$
  select order_no from bn_private.payment_orders where payment_key = p_payment_key;
$$;

revoke all on all functions in schema bn_private from public, anon, authenticated;
revoke all on function public.bn_plans(), public.bn_pay_create_order(text, text), public.bn_pay_orders(),
  public.bn_pay_cancel_order(text), public.bn_pay_admin_summary(), public.bn_pay_admin_refund_info(text),
  public.bn_pay_srv_check(text, uuid, bigint, text), public.bn_pay_srv_paid(text, text, bigint),
  public.bn_pay_srv_fail(text, uuid, text, text), public.bn_pay_srv_refund(text, text, text),
  public.bn_pay_srv_event(text, text, text, text), public.bn_pay_srv_event_forget(text, text),
  public.bn_pay_srv_order_by_key(text)
  from public, anon, authenticated;
grant execute on function public.bn_plans() to anon, authenticated;
grant execute on function public.bn_pay_create_order(text, text), public.bn_pay_orders(), public.bn_pay_cancel_order(text),
  public.bn_pay_admin_summary(), public.bn_pay_admin_refund_info(text) to authenticated;
-- Supabase 에는 service_role 이 항상 있다 (로컬 시험 DB 에 없으면 아무도 실행 못 함)
do $$begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function public.bn_plans(), public.bn_pay_create_order(text, text), public.bn_pay_orders(),
      public.bn_pay_cancel_order(text), public.bn_pay_admin_summary(), public.bn_pay_admin_refund_info(text) from service_role;
    grant execute on function public.bn_pay_srv_check(text, uuid, bigint, text), public.bn_pay_srv_paid(text, text, bigint),
      public.bn_pay_srv_fail(text, uuid, text, text), public.bn_pay_srv_refund(text, text, text),
      public.bn_pay_srv_event(text, text, text, text), public.bn_pay_srv_event_forget(text, text),
      public.bn_pay_srv_order_by_key(text) to service_role;
  end if;
end$$;
commit;
