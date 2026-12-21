begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(20);
insert into auth.users(id,email) values ('a9000000-0000-4000-8000-00000000000a','owner@example.invalid'),('b9000000-0000-4000-8000-00000000000b','member@example.invalid');
update public.profiles set role='owner', status='approved' where id='a9000000-0000-4000-8000-00000000000a';
update public.profiles set status='approved' where id='b9000000-0000-4000-8000-00000000000b';
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',false)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;
create function pg_temp.settings(auto boolean, lim int) returns jsonb language sql as $$
  select jsonb_build_object('communityPublishMode','moderation','aiEnabled',false,'registrationAutoApprove',auto,'maxPersonalRecipesPerMember',lim,'maintenanceBanner','','aiProviders','[]'::jsonb) $$;
grant execute on function pg_temp.settings(boolean,int) to authenticated;

-- A. limit: default 250 when no settings; Owner setting honoured; edits and deletes stay allowed
select pg_temp.as_user('b9000000-0000-4000-8000-00000000000b');
select lives_ok($$insert into public.personal_recipes(body) values ('{"titleId":"Satu"}')$$, 'member creates a recipe under the default limit');
reset role;
select pg_temp.as_user('a9000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.owner_app_document_save('owner_settings', pg_temp.settings(false, 10), 0)$$, 'Owner sets the limit to 10');
reset role;
insert into public.personal_recipes(user_id, body) select 'b9000000-0000-4000-8000-00000000000b', jsonb_build_object('titleId','R'||g) from generate_series(1,9) g;
select pg_temp.as_user('b9000000-0000-4000-8000-00000000000b');
select throws_ok($$insert into public.personal_recipes(body) values ('{"titleId":"Sebelas"}')$$, '54000', null, 'the 11th recipe is refused at the server');
select lives_ok($$update public.personal_recipes set body='{"titleId":"Diubah"}' where body->>'titleId'='R1'$$, 'editing an existing recipe is still allowed');
select lives_ok($$delete from public.personal_recipes where body->>'titleId'='R2'$$, 'deleting is allowed');
select lives_ok($$insert into public.personal_recipes(body) values ('{"titleId":"Pengganti"}')$$, 'after a delete one more fits');
reset role;
select pg_temp.as_user('a9000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.owner_app_document_save('owner_settings', pg_temp.settings(false, 10), 1)$$, 'Owner keeps the limit (saved twice)');
reset role;
select is((select count(*)::int from public.personal_recipes where user_id='b9000000-0000-4000-8000-00000000000b'), 10, 'nothing was deleted by the limit');

-- B. auto approval stays OFF; when ON it only affects new confirmed sign-ups
insert into auth.users(id,email,email_confirmed_at) values ('c9000000-0000-4000-8000-00000000000c','old@example.invalid', null);
select is((select auto_approve_since from descip_private.registration_policy), null, 'policy is OFF by default');
update auth.users set email_confirmed_at = now() where id='c9000000-0000-4000-8000-00000000000c';
select is((select status from public.profiles where id='c9000000-0000-4000-8000-00000000000c'), 'pending', 'OFF: a confirmed sign-up still waits');
select pg_temp.as_user('a9000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.owner_app_document_save('owner_settings', pg_temp.settings(true, 10), 2)$$, 'Owner can switch automatic approval on');
reset role;
update descip_private.registration_policy set auto_approve_since = auto_approve_since - interval '1 second';
insert into auth.users(id,email,email_confirmed_at) values ('d9000000-0000-4000-8000-00000000000d','queue@example.invalid', null);
update auth.users set created_at = now() - interval '1 day' where id='d9000000-0000-4000-8000-00000000000d';
update auth.users set email_confirmed_at = now() where id='d9000000-0000-4000-8000-00000000000d';
select is((select status from public.profiles where id='d9000000-0000-4000-8000-00000000000d'), 'pending', 'ON: older queue is never approved automatically');
insert into auth.users(id,email,email_confirmed_at) values ('e9000000-0000-4000-8000-00000000000e','new@example.invalid', null);
select is((select status from public.profiles where id='e9000000-0000-4000-8000-00000000000e'), 'pending', 'ON: no approval before email confirmation');
update auth.users set email_confirmed_at = now() where id='e9000000-0000-4000-8000-00000000000e';
select is((select status||'/'||role from public.profiles where id='e9000000-0000-4000-8000-00000000000e'), 'approved/member', 'ON: new confirmed sign-up is approved as member, never owner');
select is((select count(*)::int from descip_private.owner_audit_log where action in ('settings.registration_auto_approve.on','member.auto_approved')), 2, 'switch and approval are audited');

-- C. media
insert into storage.buckets(id,name) values ('descip-media','descip-media') on conflict do nothing;
insert into public.media_assets(owner_id,scope,object_path,title,size_kb) values
 ('a9000000-0000-4000-8000-00000000000a','library','library/22222222-2222-4222-8222-222222222222.webp','Lama',100),
 ('a9000000-0000-4000-8000-00000000000a','library','library/33333333-3333-4333-8333-333333333333.webp','Dipakai',100);
insert into storage.objects(bucket_id,name) values ('descip-media','library/22222222-2222-4222-8222-222222222222.webp'),('descip-media','library/33333333-3333-4333-8333-333333333333.webp');
insert into descip_private.catalog_recipe_edits(recipe_id,kind,body,updated_by) values ('IDN-0001','override','{"imageUrl":"descip-media:library/33333333-3333-4333-8333-333333333333.webp"}','a9000000-0000-4000-8000-00000000000a');
select pg_temp.as_user('b9000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.owner_media_rename('library/22222222-2222-4222-8222-222222222222.webp','x')$$, '42501', null, 'member cannot rename');
reset role;
select pg_temp.as_user('a9000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.owner_media_rename('library/22222222-2222-4222-8222-222222222222.webp','Nama Baru')$$, 'Owner renames');
select is((select public.owner_media_replace('library/22222222-2222-4222-8222-222222222222.webp', 150)), 100, 'replace records the new size and returns the old one');
delete from storage.objects where name='library/33333333-3333-4333-8333-333333333333.webp';
select throws_ok($$select public.media_release('library/33333333-3333-4333-8333-333333333333.webp')$$, '55000', null, 'in-use file stays (delete refused), so its row cannot be released');
reset role;
select is((select title||'/'||size_kb from public.media_assets where object_path='library/22222222-2222-4222-8222-222222222222.webp'), 'Nama Baru/150', 'rename and size saved');
select * from finish();
rollback;
