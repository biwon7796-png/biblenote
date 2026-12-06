-- Run only in the disposable PostgreSQL fixture from cloud-plans-db.cjs.
-- Its owner and other accounts are synthetic. All changes here roll back.
begin;

update public.bn_allowed_users set plan = 'PREMIUM', ends_at = null
where user_id in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","is_anonymous":false}', true);
do $$
declare
  image_id constant text := repeat('a', 32);
  file_name constant text := auth.uid()::text || '/' || image_id;
  note_rev bigint;
  image_rev bigint;
  removed int;
begin
  note_rev := (public.bn_push(jsonb_build_array(jsonb_build_object(
    'kind','idea','id','binder-stage4','base_rev',0,'device','stage4-synthetic',
    'data',jsonb_build_object('id','binder-stage4','rich','<img data-img="' || image_id || '">','source','synthetic')
  )))->0->>'rev')::bigint;
  image_rev := (public.bn_push(jsonb_build_array(jsonb_build_object(
    'kind','image','id',image_id,'base_rev',0,'device','stage4-synthetic','data','{"size":1}'::jsonb
  )))->0->>'rev')::bigint;
  assert note_rev > 0 and image_rev > 0, 'the entitled owner can push the two records';
  insert into storage.objects (bucket_id, name, metadata) values ('bn-images', file_name, '{"size":1}');
  assert exists (select 1 from public.bn_pull(0) where id='binder-stage4' and data->>'source'='synthetic'), 'the owner can pull the idea';

  begin
    perform public.bn_push(jsonb_build_array(jsonb_build_object(
      'kind','image','id',image_id,'base_rev',image_rev,'device','legacy-client','deleted',true
    )));
    raise exception 'image tombstone unexpectedly succeeded';
  exception when check_violation then
    assert sqlerrm = 'This image is still linked to an idea note', 'linked image guard';
  end;
  delete from storage.objects where name = file_name;
  get diagnostics removed = row_count;
  assert removed = 0, 'Storage RLS protects an image still linked to a live idea';

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","is_anonymous":false}', true);
  assert not exists (select 1 from public.bn_pull(0) where id in ('binder-stage4', image_id)), 'other user cannot pull records';
  assert not exists (select 1 from storage.objects where name = file_name), 'other user cannot read the object';
  delete from storage.objects where name = file_name;
  get diagnostics removed = row_count;
  assert removed = 0, 'other user cannot remove the object';
end;
$$;

reset role;
update public.bn_allowed_users set plan = 'FREE', ends_at = null
where user_id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","is_anonymous":false}', true);
do $$
begin
  assert exists (select 1 from public.bn_pull(0) where id='binder-stage4'), 'FREE can still read';
  begin
    perform public.bn_push('[{"kind":"idea","id":"free-write","data":{"id":"free-write"}}]'::jsonb);
    raise exception 'FREE unexpectedly wrote a record';
  exception when insufficient_privilege then
    assert sqlerrm = 'bn_plan_read_only', 'FREE uses existing write restriction';
  end;
end;
$$;

reset role;
update public.bn_allowed_users set plan = 'TRIAL', ends_at = now() + interval '1 hour'
where user_id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$
declare
  image_id constant text := repeat('a', 32);
  file_name constant text := auth.uid()::text || '/' || image_id;
  removed int;
begin
  perform public.bn_push(jsonb_build_array(jsonb_build_object(
    'kind','idea','id','binder-stage4','base_rev',(select rev from public.bn_pull(0) where id='binder-stage4'),
    'device','stage4-synthetic','deleted',true
  )));
  assert exists (select 1 from public.bn_pull(0) where id='binder-stage4' and deleted), 'trial can write an idea tombstone';
  perform public.bn_push(jsonb_build_array(jsonb_build_object(
    'kind','image','id',image_id,'base_rev',(select rev from public.bn_pull(0) where id=image_id),
    'device','stage4-synthetic','deleted',true
  )));
  assert exists (select 1 from public.bn_pull(0) where id=image_id and deleted), 'unlinking permits image tombstone';
  delete from storage.objects where name = file_name;
  get diagnostics removed = row_count;
  assert removed = 1, 'unlinking permits Storage cleanup';
end;
$$;

rollback;
