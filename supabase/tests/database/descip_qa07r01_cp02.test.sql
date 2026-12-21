begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(7);
insert into auth.users(id,email) values ('a8000000-0000-4000-8000-00000000000a','owner@example.invalid'),('b8000000-0000-4000-8000-00000000000b','member@example.invalid');
update public.profiles set role='owner', status='approved' where id='a8000000-0000-4000-8000-00000000000a';
update public.profiles set status='approved' where id='b8000000-0000-4000-8000-00000000000b';
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',false)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;
create function pg_temp.cfg(extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object('categories', '["Main Dish","Soup & Soto"]'::jsonb, 'cuisines', '["Indonesian"]'::jsonb, 'countries', '["Indonesia","Laos"]'::jsonb) || extra $$;
grant execute on function pg_temp.cfg(jsonb) to authenticated;

select pg_temp.as_user('a8000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.owner_app_document_save('categories_config', pg_temp.cfg('{}'), 0)$$, 'old shape without labels still saves');
select lives_ok($$select public.owner_app_document_save('categories_config', pg_temp.cfg('{"labels":{"countries":{"Laos":{"id":"Laos","en":"Laos"}},"categories":{"Main Dish":{"id":"Hidangan Utama","en":"Main Dish"}}}}'), 1)$$, 'bilingual labels save');
select throws_ok($$select public.owner_app_document_save('categories_config', pg_temp.cfg('{"countries":["Laos","laos"]}'), 2)$$, '22023', null, 'duplicate stored values are refused');
select throws_ok($$select public.owner_app_document_save('categories_config', pg_temp.cfg('{"labels":{"countries":{"Laos":{"id":""," en":"x"}}}}'), 2)$$, '22023', null, 'empty or malformed labels are refused');
select throws_ok($$select public.owner_app_document_save('categories_config', pg_temp.cfg('{"labels":{"tags":{}}}'), 2)$$, '22023', null, 'unknown label group is refused');
reset role;
select pg_temp.as_user('b8000000-0000-4000-8000-00000000000b');
select is((select body -> 'labels' -> 'countries' -> 'Laos' ->> 'id' from public.app_document_get('categories_config')), 'Laos', 'members read the saved labels');
select throws_ok($$select public.owner_app_document_save('categories_config', pg_temp.cfg('{}'), 2)$$, '42501', null, 'members cannot save taxonomy');
reset role;
select * from finish();
rollback;
