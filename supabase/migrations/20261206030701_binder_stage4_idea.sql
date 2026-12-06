-- Stage 4 uses the existing scope, owner RLS, revision and tombstone model.
alter table public.bn_records drop constraint bn_records_kind_check;
alter table public.bn_records add constraint bn_records_kind_check
  check (kind in ('study', 'note', 'underline', 'sermon', 'position', 'meta', 'image', 'idea'));

-- Older clients do not see idea references when proposing orphan cleanup.
-- Enforce the reference check even through a plan-aware SECURITY DEFINER push.
create function bn_private.bn_keep_idea_image()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if exists (
    select 1 from public.bn_records r
    where r.user_id = new.user_id and r.kind = 'idea' and not r.deleted
      and strpos(r.data->>'rich', 'data-img="' || new.id || '"') > 0
  ) then
    raise exception 'This image is still linked to an idea note' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function bn_private.bn_keep_idea_image() from public, anon, authenticated;
create trigger bn_keep_idea_image
  before update of deleted on public.bn_records
  for each row when (old.kind = 'image' and not old.deleted and new.deleted)
  execute function bn_private.bn_keep_idea_image();

create policy bn_img_keep_idea_ref on storage.objects as restrictive for delete to authenticated
  using (
    bucket_id <> 'bn-images' or not exists (
      select 1 from public.bn_records r
      where r.user_id = (select auth.uid()) and r.kind = 'idea' and not r.deleted
        and strpos(r.data->>'rich', 'data-img="' || storage.filename(storage.objects.name) || '"') > 0
    )
  );
