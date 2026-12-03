-- BibleNote Cloud. Apply after 0005 in a transaction. New registrations stay closed.
begin;

lock table public.bn_records, public.bn_allowed_users, storage.objects in share row exclusive mode;

alter table public.bn_allowed_users
  add column plan text not null default 'FREE' check (plan in ('FREE', 'TRIAL', 'PREMIUM')),
  add column ends_at timestamptz,
  add column text_limit bigint not null default 26214400 check (text_limit between 0 and 314572800),
  add column image_limit bigint not null default 104857600 check (image_limit between 0 and 943718400),
  add column file_limit bigint not null default 10485760 check (file_limit between 0 and 10485760),
  add constraint bn_trial_end check (plan <> 'TRIAL' or ends_at is not null),
  add constraint bn_finite_end check (ends_at is null or isfinite(ends_at));

-- Keep pre-existing allowlisted accounts working, including the original owner.
update public.bn_allowed_users
set plan = 'PREMIUM', text_limit = 314572800, image_limit = 943718400;

create table bn_private.admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table bn_private.invites (
  email text primary key,
  expires_at timestamptz not null
);
create table bn_private.cloud_capacity (
  singleton boolean primary key default true check (singleton),
  signup_enabled boolean not null default false,
  text_bytes bigint not null default 0 check (text_bytes >= 0),
  image_bytes bigint not null default 0 check (image_bytes >= 0),
  text_limit bigint not null default 314572800 check (text_limit between 0 and 314572800),
  image_limit bigint not null default 943718400 check (image_limit between 0 and 943718400)
);
insert into bn_private.cloud_capacity default values;

create table bn_private.cloud_usage (
  user_id uuid primary key,
  text_bytes bigint not null default 0 check (text_bytes >= 0),
  image_bytes bigint not null default 0 check (image_bytes >= 0)
);
revoke all on all tables in schema bn_private from public, anon, authenticated;

create function bn_private.record_bytes(v public.bn_records) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.octet_length(v.data::text), 0)
       + pg_catalog.octet_length(v.id) + coalesce(pg_catalog.octet_length(v.device), 0) + 128;
$$;

create function bn_private.object_bytes(meta jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select case when meta->>'size' ~ '^[0-9]{1,15}$' then (meta->>'size')::bigint else 0 end;
$$;

insert into bn_private.cloud_usage(user_id, text_bytes, image_bytes)
select user_id, sum(text_bytes), sum(image_bytes)
from (
  select user_id, sum(bn_private.record_bytes(r)) as text_bytes, 0::bigint as image_bytes
  from public.bn_records r group by user_id
  union all
  select split_part(name, '/', 1)::uuid, 0::bigint, sum(bn_private.object_bytes(metadata))
  from storage.objects
  where bucket_id = 'bn-images' and split_part(name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  group by split_part(name, '/', 1)
) source group by user_id;

update bn_private.cloud_capacity set
  text_bytes = coalesce((select sum(text_bytes) from bn_private.cloud_usage), 0),
  image_bytes = coalesce((select sum(bn_private.object_bytes(metadata)) from storage.objects where bucket_id = 'bn-images'), 0);

create function bn_private.caller() returns uuid
language sql stable set search_path = '' as $$
  select case when coalesce(auth.jwt()->>'is_anonymous', 'false') = 'false' then auth.uid() end;
$$;

create function bn_private.plan_status(plan text, ends_at timestamptz) returns text
language sql stable set search_path = '' as $$
  select case when plan in ('TRIAL', 'PREMIUM') and ends_at <= statement_timestamp()
    then 'EXPIRED' else coalesce(plan, 'FREE') end;
$$;

create function bn_private.assert_admin() returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from bn_private.admins where user_id = bn_private.caller()) then
    raise exception 'bn_admin_required' using errcode = '42501';
  end if;
end;
$$;

-- Private implementation for the RLS helper. The caller can check only themselves.
create function public.bn_sync_writable() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bn_allowed_users
    where user_id = bn_private.caller() and bn_private.plan_status(plan, ends_at) in ('TRIAL', 'PREMIUM')
  );
$$;

-- The singleton row serializes writes and limit changes across accounts and devices.
create function bn_private.lock_capacity() returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from bn_private.cloud_capacity where singleton for update;
end;
$$;

create function bn_private.require_write(uid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if uid is null or not exists (
    select 1 from public.bn_allowed_users a where a.user_id = uid
    and a.plan in ('TRIAL', 'PREMIUM') and (a.ends_at is null or a.ends_at > clock_timestamp())
  ) then
    raise exception 'bn_plan_read_only' using errcode = '42501';
  end if;
end;
$$;

create function bn_private.charge(uid uuid, text_delta bigint, image_delta bigint, file_bytes bigint default null)
returns void language plpgsql set search_path = '' as $$
declare
  capacity bn_private.cloud_capacity;
  usage bn_private.cloud_usage;
  limits public.bn_allowed_users;
begin
  select * into strict capacity from bn_private.cloud_capacity where singleton for update;
  if file_bytes is not null then perform bn_private.require_write(uid); end if;
  if text_delta = 0 and image_delta = 0 then return; end if;
  select * into usage from bn_private.cloud_usage where user_id = uid;
  select * into limits from public.bn_allowed_users where user_id = uid;
  if (text_delta > 0 and (limits.user_id is null or coalesce(usage.text_bytes, 0) + text_delta > limits.text_limit
       or capacity.text_bytes + text_delta > capacity.text_limit))
     or (image_delta > 0 and (limits.user_id is null or coalesce(usage.image_bytes, 0) + image_delta > limits.image_limit
       or capacity.image_bytes + image_delta > capacity.image_limit)) then
    raise exception 'bn_cloud_quota' using errcode = '23514';
  end if;
  if file_bytes > limits.file_limit then
    raise exception 'bn_file_quota' using errcode = '23514';
  end if;
  update bn_private.cloud_capacity set text_bytes = text_bytes + text_delta, image_bytes = image_bytes + image_delta where singleton;
  if usage.user_id is null then
    insert into bn_private.cloud_usage(user_id, text_bytes, image_bytes) values (uid, text_delta, image_delta);
  else
    update bn_private.cloud_usage set text_bytes = text_bytes + text_delta, image_bytes = image_bytes + image_delta
    where user_id = uid;
  end if;
end;
$$;

create function bn_private.record_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform bn_private.charge(new.user_id, bn_private.record_bytes(new), 0);
  elsif tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then raise exception 'bn_owner_immutable'; end if;
    perform bn_private.charge(new.user_id, bn_private.record_bytes(new) - bn_private.record_bytes(old), 0);
  else
    perform bn_private.charge(old.user_id, -bn_private.record_bytes(old), 0);
  end if;
  return null;
end;
$$;
create trigger bn_record_quota after insert or update or delete on public.bn_records
for each row execute function bn_private.record_quota();

create function bn_private.image_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  previous_size bigint := 0;
  next_size bigint;
begin
  if tg_op <> 'INSERT' and old.bucket_id = 'bn-images' then
    previous_size := bn_private.object_bytes(old.metadata);
  end if;
  if tg_op = 'DELETE' then
    if old.bucket_id <> 'bn-images' or previous_size = 0 then return null; end if;
    -- Historic non-account-shaped objects still count toward the project budget.
    if split_part(old.name, '/', 1) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      update bn_private.cloud_capacity set image_bytes = image_bytes - previous_size where singleton;
      return null;
    end if;
    owner_id := split_part(old.name, '/', 1)::uuid;
    perform bn_private.charge(owner_id, 0, -previous_size);
    return null;
  end if;
  if tg_op = 'UPDATE' and (old.bucket_id = 'bn-images' or new.bucket_id = 'bn-images')
      and (old.bucket_id, old.name) is distinct from (new.bucket_id, new.name) then
    raise exception 'bn_image_path_immutable' using errcode = '42501';
  end if;
  if new.bucket_id <> 'bn-images' then return null; end if;
  if new.name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{32}$' then
    raise exception 'bn_image_path_invalid' using errcode = '42501';
  end if;
  owner_id := split_part(new.name, '/', 1)::uuid;
  next_size := bn_private.object_bytes(new.metadata);
  -- Storage checks permissions in a rolled-back transaction before the upload.
  -- Completion supplies the server-measured size and goes through the same trigger.
  perform bn_private.charge(owner_id, 0, next_size - previous_size, next_size);
  return null;
end;
$$;
create trigger bn_image_quota after insert or update or delete on storage.objects
for each row execute function bn_private.image_quota();

drop policy bn_img_insert on storage.objects;
create policy bn_img_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'bn-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{32}$'
  and (select public.bn_sync_writable())
);
drop policy bn_img_delete on storage.objects;
create policy bn_img_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'bn-images' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select public.bn_sync_writable())
);
-- Restrictive rules protect this bucket even if the project has wider permissive
-- policies for a different bucket. Keep the existing per-action allow policies.
create policy bn_img_authenticated_read on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'bn-images' or (
  (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bn_sync_allowed())
));
create policy bn_img_authenticated_insert on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'bn-images' or (
  (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bn_sync_writable())
));
create policy bn_img_authenticated_delete on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'bn-images' or (
  (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bn_sync_writable())
));
create policy bn_img_authenticated_immutable on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'bn-images') with check (bucket_id <> 'bn-images');
create policy bn_img_no_anon on storage.objects as restrictive for all to anon
using (bucket_id <> 'bn-images') with check (bucket_id <> 'bn-images');

-- Keep the existing revision and wipe implementations. The new public entry points
-- check the caller and lock before calling the owner-scoped original functions.
alter function public.bn_push(jsonb) set schema bn_private;
alter function public.bn_wipe() set schema bn_private;
alter function bn_private.bn_push(jsonb) set search_path = '';
alter function bn_private.bn_wipe() set search_path = '';
revoke all on function bn_private.bn_push(jsonb), bn_private.bn_wipe() from public, anon, authenticated;
revoke insert, update, delete on public.bn_records from authenticated;
revoke usage on sequence public.bn_rev_seq from authenticated;

create function public.bn_push(items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bn_private.lock_capacity();
  perform bn_private.require_write(bn_private.caller());
  return bn_private.bn_push(items);
end;
$$;
create function public.bn_wipe() returns int
language plpgsql security definer set search_path = '' as $$
begin
  perform bn_private.lock_capacity();
  perform bn_private.require_write(bn_private.caller());
  return bn_private.bn_wipe();
end;
$$;

-- Extend 0004 in place. After INSERT the auth user is available to the foreign key;
-- any rejection still rolls back the entire signup transaction.
-- Auth's Google provider supplies email_verified on this first INSERT. The
-- trusted app metadata provider and the invitation must both match.
create or replace function bn_private.block_new_signups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from bn_private.cloud_capacity where singleton and signup_enabled)
     or new.is_anonymous is distinct from false
     or new.raw_user_meta_data->>'email_verified' is distinct from 'true'
     or new.raw_app_meta_data->>'provider' is distinct from 'google' or new.email is null then
    raise exception 'bn_invitation_required' using errcode = '42501';
  end if;
  delete from bn_private.invites
  where email = lower(btrim(new.email)) and expires_at > clock_timestamp();
  if not found then raise exception 'bn_invitation_required' using errcode = '42501'; end if;
  -- Invited accounts start approved for download. A plan is assigned separately.
  insert into public.bn_allowed_users(user_id) values (new.id);
  return new;
end;
$$;
drop trigger bn_block_new_signups on auth.users;
create trigger bn_block_new_signups after insert on auth.users
for each row execute function bn_private.block_new_signups();

create function bn_private.account_summary(uid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'user_id', uid, 'plan', coalesce(a.plan, 'FREE'), 'status', bn_private.plan_status(a.plan, a.ends_at),
    'ends_at', a.ends_at, 'can_read', a.user_id is not null,
    'can_write', bn_private.plan_status(a.plan, a.ends_at) in ('TRIAL', 'PREMIUM'),
    'is_admin', exists (select 1 from bn_private.admins d where d.user_id = uid),
    'text_bytes', coalesce(u.text_bytes, 0), 'image_bytes', coalesce(u.image_bytes, 0),
    'text_limit', coalesce(a.text_limit, 0), 'image_limit', coalesce(a.image_limit, 0),
    'file_limit', coalesce(a.file_limit, 0))
  from (values (uid)) as caller(id)
  left join public.bn_allowed_users a on a.user_id = caller.id
  left join bn_private.cloud_usage u on u.user_id = caller.id;
$$;

create function public.bn_cloud_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select bn_private.account_summary(bn_private.caller());
$$;

create function public.bn_cloud_admin_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bn_private.assert_admin();
  return jsonb_build_object(
    'users', (select coalesce(jsonb_agg(bn_private.account_summary(a.user_id) || jsonb_build_object('email', u.email) order by u.email), '[]'::jsonb)
              from public.bn_allowed_users a join auth.users u on u.id = a.user_id),
    'invites', (select coalesce(jsonb_agg(to_jsonb(i) order by i.email), '[]'::jsonb)
                from bn_private.invites i where i.expires_at > statement_timestamp()),
    'capacity', (select to_jsonb(c) - 'singleton' from bn_private.cloud_capacity c where singleton)
  );
end;
$$;

create function public.bn_cloud_invite(target_email text, invite_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare normalized text := lower(btrim(target_email));
begin
  perform bn_private.assert_admin();
  if normalized is null or length(normalized) > 254 or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or invite_until is null or invite_until <= statement_timestamp()
     or invite_until > statement_timestamp() + interval '30 days'
     or exists (select 1 from auth.users where lower(email) = normalized) then
    raise exception 'bn_invite_invalid' using errcode = '22023';
  end if;
  insert into bn_private.invites(email, expires_at) values (normalized, invite_until)
  on conflict (email) do update set expires_at = excluded.expires_at;
end;
$$;

create function public.bn_cloud_set_plan(target_user uuid, new_plan text, valid_until timestamptz,
                                        max_text bigint, max_images bigint, max_file bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bn_private.assert_admin();
  perform bn_private.lock_capacity();
  if new_plan is null or new_plan not in ('FREE', 'TRIAL', 'PREMIUM')
     or (new_plan <> 'FREE' and (valid_until is null or not isfinite(valid_until))) then
    raise exception 'bn_plan_invalid' using errcode = '22023';
  end if;
  update public.bn_allowed_users set plan = new_plan,
    ends_at = case when new_plan = 'FREE' then null else valid_until end,
    text_limit = max_text, image_limit = max_images, file_limit = max_file
  where user_id = target_user;
  if not found then raise exception 'bn_account_missing' using errcode = '22023'; end if;
end;
$$;

revoke all on all functions in schema bn_private from public, anon, authenticated;
revoke all on function public.bn_sync_writable(), public.bn_push(jsonb), public.bn_wipe(),
  public.bn_cloud_status(), public.bn_cloud_admin_list(), public.bn_cloud_invite(text, timestamptz),
  public.bn_cloud_set_plan(uuid, text, timestamptz, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.bn_sync_writable(), public.bn_push(jsonb), public.bn_wipe(),
  public.bn_cloud_status(), public.bn_cloud_admin_list(), public.bn_cloud_invite(text, timestamptz),
  public.bn_cloud_set_plan(uuid, text, timestamptz, bigint, bigint, bigint) to authenticated;
commit;
