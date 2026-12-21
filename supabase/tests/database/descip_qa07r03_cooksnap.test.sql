-- QA07-R03 CP03: the Cooksnap submission path the client now uses (insert, return the server's own status).
-- No schema change: this checks the existing server rules the new composer relies on.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(12);

insert into auth.users(id,email) values
 ('a3000000-0000-4000-8000-00000000000a','owner-r03@example.invalid'),
 ('b3000000-0000-4000-8000-00000000000b','member-r03-a@example.invalid'),
 ('c3000000-0000-4000-8000-00000000000c','member-r03-b@example.invalid'),
 ('d3000000-0000-4000-8000-00000000000d','pending-r03@example.invalid');
update public.profiles set role='owner', status='approved' where id='a3000000-0000-4000-8000-00000000000a';
update public.profiles set status='approved' where id in ('b3000000-0000-4000-8000-00000000000b','c3000000-0000-4000-8000-00000000000c');
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',false)::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.post_status() returns text language plpgsql as $$
declare v text;
begin
  insert into public.community_posts(kind,recipe_id,recipe_title,caption,photo_path,photo_ref,rating)
    values ('cooksnap','CHN-0001','Mapo','enak',null,null,0) returning status into v;
  return v;
end $$;

select pg_temp.as_user('b3000000-0000-4000-8000-00000000000b');
select is(pg_temp.post_status(), 'pending', 'member insert returns the server status (moderation: pending); rating 0 is accepted');
select is((select count(*) from public.community_posts where author_id = 'b3000000-0000-4000-8000-00000000000b'), 1::bigint, 'author can read the own pending post');
select throws_ok($$insert into public.community_posts(kind,recipe_id,recipe_title,status) values ('cooksnap','CHN-0001','Mapo','approved')$$, '42501', null, 'member still cannot choose the status');
reset role;
select pg_temp.as_user('c3000000-0000-4000-8000-00000000000c');
select is((select count(*) from public.community_posts where author_id = 'b3000000-0000-4000-8000-00000000000b'), 0::bigint, 'another member does not see the pending post');
reset role;
select pg_temp.as_user('d3000000-0000-4000-8000-00000000000d');
select throws_ok($$select pg_temp.post_status()$$, '42501', null, 'a member waiting for approval cannot post');
reset role;
select pg_temp.as_user('a3000000-0000-4000-8000-00000000000a');
select is((select count(*) from public.community_posts where author_id = 'b3000000-0000-4000-8000-00000000000b' and status = 'pending'), 1::bigint, 'Owner sees it in moderation');
reset role;
-- CP02 (production integration): the server refuses built-in/catalogue photo references and foreign or invented photo paths.
reset role;
insert into public.media_assets(owner_id,scope,object_path,size_kb) values
 ('b3000000-0000-4000-8000-00000000000b','community','b3000000-0000-4000-8000-00000000000b/11111111-1111-4111-8111-111111111111.jpg',10),
 ('c3000000-0000-4000-8000-00000000000c','community','c3000000-0000-4000-8000-00000000000c/22222222-2222-4222-8222-222222222222.jpg',10);
select pg_temp.as_user('b3000000-0000-4000-8000-00000000000b');
select throws_ok($$insert into public.community_posts(kind,recipe_id,recipe_title,caption,photo_ref) values ('cooksnap','CHN-0001','Mapo','x','med_1')$$, '42501', null, 'built-in photo_ref is refused by the server');
select throws_ok($$insert into public.community_posts(kind,recipe_id,recipe_title,caption,photo_ref) values ('recipe_share','CHN-0001','Mapo','x','med_2')$$, '42501', null, 'photo_ref is refused for every kind of new post');
select throws_ok($$insert into public.community_posts(kind,recipe_id,recipe_title,photo_path) values ('cooksnap','CHN-0001','Mapo','c3000000-0000-4000-8000-00000000000c/22222222-2222-4222-8222-222222222222.jpg')$$, '42501', null, 'another member''s photo is refused');
select throws_ok($$insert into public.community_posts(kind,recipe_id,recipe_title,photo_path) values ('cooksnap','CHN-0001','Mapo','b3000000-0000-4000-8000-00000000000b/99999999-9999-4999-8999-999999999999.jpg')$$, '42501', null, 'an invented photo path is refused');
select lives_ok($$insert into public.community_posts(kind,recipe_id,recipe_title,photo_path) values ('cooksnap','CHN-0002','Soto','b3000000-0000-4000-8000-00000000000b/11111111-1111-4111-8111-111111111111.jpg')$$, 'own upload is accepted');
select is((select status from public.community_posts where recipe_id='CHN-0002'), 'pending', 'and its status is still decided by the server');
reset role;
select * from finish();
rollback;
