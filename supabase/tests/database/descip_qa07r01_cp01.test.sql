begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(29);

insert into auth.users(id,email) values
 ('a7000000-0000-4000-8000-00000000000a','owner@example.invalid'),
 ('a7000000-0000-4000-8000-00000000000c','owner2@example.invalid'),
 ('b7000000-0000-4000-8000-00000000000b','member@example.invalid'),
 ('d7000000-0000-4000-8000-00000000000d','member2@example.invalid'),
 ('e7000000-0000-4000-8000-00000000000e','member3@example.invalid');
update public.profiles set role='owner', status='approved' where id in ('a7000000-0000-4000-8000-00000000000a','a7000000-0000-4000-8000-00000000000c');
update public.profiles set status='approved' where id in ('b7000000-0000-4000-8000-00000000000b','d7000000-0000-4000-8000-00000000000d','e7000000-0000-4000-8000-00000000000e');
insert into public.community_posts(id,author_id,kind,recipe_id,recipe_title,caption,status)
 values ('c7000000-0000-4000-8000-000000000001','b7000000-0000-4000-8000-00000000000b','cooksnap','IDN-0001','Soto','enak','approved'),
        ('c7000000-0000-4000-8000-000000000002','b7000000-0000-4000-8000-00000000000b','cooksnap','IDN-0002','Rendang','mantap','approved'),
        ('c7000000-0000-4000-8000-000000000003','d7000000-0000-4000-8000-00000000000d','cooksnap','IDN-0003','Gado','segar','approved');
update public.community_posts set status='approved';
insert into public.community_recipes(id,author_id,source_recipe_id,body,status)
 values ('97000000-0000-4000-8000-000000000001','b7000000-0000-4000-8000-00000000000b','rec_x','{"titleId":"Sup"}','published'),
        ('97000000-0000-4000-8000-000000000002','b7000000-0000-4000-8000-00000000000b','rec_y','{"titleId":"Nasi"}','published');
insert into public.community_comments(id,post_id,author_id,body)
 values ('f7000000-0000-4000-8000-000000000001','c7000000-0000-4000-8000-000000000002','d7000000-0000-4000-8000-00000000000d','kurang sopan');
-- member3 has one community photo with a stored file
insert into storage.buckets(id,name) values ('descip-media','descip-media') on conflict do nothing;
insert into public.media_assets(owner_id,scope,object_path,size_kb)
 values ('e7000000-0000-4000-8000-00000000000e','community','e7000000-0000-4000-8000-00000000000e/11111111-1111-4111-8111-111111111111.jpg',10);
insert into storage.objects(bucket_id,name) values ('descip-media','e7000000-0000-4000-8000-00000000000e/11111111-1111-4111-8111-111111111111.jpg');

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',false)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;

-- Member: no admin action works
select pg_temp.as_user('b7000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.owner_reject_post('c7000000-0000-4000-8000-000000000003','spam')$$, '42501', null, 'member cannot reject');
select throws_ok($$select public.owner_edit_post('c7000000-0000-4000-8000-000000000003','x','y')$$, '42501', null, 'member cannot edit others');
select throws_ok($$select public.owner_delete_comment('f7000000-0000-4000-8000-000000000001','spam akun')$$, '42501', null, 'member cannot delete comments');
select throws_ok($$select public.owner_delete_member('d7000000-0000-4000-8000-00000000000d','member2@example.invalid','spam akun')$$, '42501', null, 'member cannot delete accounts');
select throws_ok($$select public.owner_audit_details(array[1::bigint])$$, '42501', null, 'member cannot read audit detail');
select is((select count(*)::int from storage.objects where bucket_id='descip-media'), 0, 'member still cannot read another member file');
reset role;

-- anon: nothing
set local role anon;
select throws_ok($$select public.owner_reject_post('c7000000-0000-4000-8000-000000000003','spam')$$, '42501', null, 'anon cannot call owner RPCs');
reset role;

-- Owner
select pg_temp.as_user('a7000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.owner_reject_post('c7000000-0000-4000-8000-000000000001','')$$, '22023', null, 'a reason is required');
select lives_ok($$select public.owner_reject_post('c7000000-0000-4000-8000-000000000001','Foto tidak sesuai')$$, 'Owner rejects with a reason');
select lives_ok($$select public.owner_edit_post('c7000000-0000-4000-8000-000000000002','Rendang Padang','caption baru')$$, 'Owner edits public text');
select lives_ok($$select public.owner_reject_post('c7000000-0000-4000-8000-000000000002','Ditarik sementara','hidden')$$, 'Owner hides a published post');
select lives_ok($$select public.owner_delete_comment('f7000000-0000-4000-8000-000000000001','Bahasa kurang sopan')$$, 'Owner deletes a comment with a reason');
select lives_ok($$select public.owner_reject_community_recipe('97000000-0000-4000-8000-000000000001','Tidak sesuai')$$, 'Owner rejects a community recipe with a reason');
select lives_ok($$select public.owner_delete_community_recipe('97000000-0000-4000-8000-000000000002','Duplikat')$$, 'Owner deletes a community recipe with a reason');
select throws_ok($$select public.owner_delete_member('a7000000-0000-4000-8000-00000000000c','owner2@example.invalid','tes hapus')$$, '42501', null, 'an Owner can never be deleted');
select throws_ok($$select public.owner_delete_member('a7000000-0000-4000-8000-00000000000a','owner@example.invalid','tes hapus')$$, '42501', null, 'the actor cannot delete self');
select throws_ok($$select public.owner_delete_member('d7000000-0000-4000-8000-00000000000d','wrong@example.invalid','spam akun')$$, '22023', null, 'the exact email is required');
select throws_ok($$select public.owner_delete_member('e7000000-0000-4000-8000-00000000000e','member3@example.invalid','Akun uji')$$, '55000', null, 'member with stored photos cannot be deleted yet');
select is((select count(*)::int from storage.objects where bucket_id='descip-media'), 1, 'Owner can see the member photo (existing read rule)');
delete from storage.objects where bucket_id='descip-media';
select lives_ok($$select public.owner_delete_member('e7000000-0000-4000-8000-00000000000e','member3@example.invalid','Akun uji')$$, 'after the file is removed the member is deleted');
select lives_ok($$select public.owner_delete_member('d7000000-0000-4000-8000-00000000000d','MEMBER2@example.invalid','Akun uji')$$, 'Owner deletes a member with email + reason');
select lives_ok($$select * from public.owner_set_membership_status('b7000000-0000-4000-8000-00000000000b','approved','suspended')$$, 'Owner suspends a member');
select lives_ok($$select * from public.owner_set_membership_status('b7000000-0000-4000-8000-00000000000b','suspended','approved')$$, 'Owner reactivates a suspended member');
select ok((select count(*)::int from public.owner_audit_details(array(select generate_series(1,200)::bigint))) >= 5, 'Owner reads audit details through the RPC');
reset role;

select is((select status from public.community_posts where id='c7000000-0000-4000-8000-000000000002'), 'flagged', 'hidden post is not published');
select is((select recipe_title||'|'||author_id::text from public.community_posts where id='c7000000-0000-4000-8000-000000000002'), 'Rendang Padang|b7000000-0000-4000-8000-00000000000b', 'edit keeps the author');
select is((select count(*)::int from auth.users where id in ('d7000000-0000-4000-8000-00000000000d','e7000000-0000-4000-8000-00000000000e'))
  + (select count(*)::int from public.media_assets where owner_id='e7000000-0000-4000-8000-00000000000e')
  + (select count(*)::int from public.community_posts where author_id='d7000000-0000-4000-8000-00000000000d'), 0, 'deleted members leave no rows behind');
select is((select count(*)::int from descip_private.owner_audit_log where detail is not null and action in
  ('community.post.rejected','community.post.hidden','community.post.edited','community.comment.deleted','member.deleted','community.recipe.rejected','community.recipe.deleted')), 8, 'every action is audited with detail');
select is((select count(*)::int from public.community_recipes where author_id='b7000000-0000-4000-8000-00000000000b'), 1, 'only the deleted community copy is gone');
select * from finish();
rollback;
