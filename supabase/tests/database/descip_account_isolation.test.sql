-- REC04: role matrix and two-account isolation across every account-private store.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(40);

insert into auth.users(id,email) values
 ('a0000000-0000-4000-8000-00000000000a','owner@example.invalid'),
 ('b0000000-0000-4000-8000-00000000000b','member-a@example.invalid'),
 ('c0000000-0000-4000-8000-00000000000c','member-b@example.invalid'),
 ('d0000000-0000-4000-8000-00000000000d','pending@example.invalid'),
 ('e0000000-0000-4000-8000-00000000000e','rejected@example.invalid'),
 ('f0000000-0000-4000-8000-00000000000f','suspended@example.invalid');
select is((select count(*) from public.profiles where status='pending' and role='member'),6::bigint,'sign-up always provisions a pending member');
update public.profiles set role='owner', status='approved' where id='a0000000-0000-4000-8000-00000000000a';
update public.profiles set status='approved' where id in ('b0000000-0000-4000-8000-00000000000b','c0000000-0000-4000-8000-00000000000c','f0000000-0000-4000-8000-00000000000f');
update public.profiles set status='rejected' where id='e0000000-0000-4000-8000-00000000000e';

create function pg_temp.as_user(uid uuid, anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',anon)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.as_user(uuid,boolean) to authenticated;

-- Member A writes into every private store.
select pg_temp.as_user('b0000000-0000-4000-8000-00000000000b');
select lives_ok($$insert into public.user_recipe_favorites(recipe_id) values ('IDN-0001')$$,'member A saves a favorite');
select lives_ok($$insert into public.user_pantry(ingredient_id,quantity,unit,sort_order) values ('ing_garlic',3,'siung',0)$$,'member A saves pantry');
select lives_ok($$insert into public.personal_recipes(body) values ('{"titleId":"Resep A"}')$$,'member A saves a private recipe');
select is(public.save_meal_plan_week('2026-12-14',0,'[{"id":"m1","dateISO":"2026-12-15","slot":"lunch","recipeId":"IDN-0001","servings":2}]'),1,'member A saves a planner week');
select is(public.save_shopping_list(0,'[{"id":"s1","nameId":"Serai","nameEn":"Lemongrass","quantity":3,"unit":"pcs","purchased":false,"sourceLabel":"x"}]'),1,'member A saves a shopping list');
select lives_ok($$update public.profile_details set display_name='A' where user_id='b0000000-0000-4000-8000-00000000000b'$$,'member A edits own profile');
select throws_ok($$insert into public.user_pantry(user_id,ingredient_id,quantity,unit,sort_order) values ('c0000000-0000-4000-8000-00000000000c','ing_x',1,'g',0)$$,'42501',null,'member A cannot write into member B (user_id is not writable)');
select throws_ok($$update public.profiles set role='owner' where id='b0000000-0000-4000-8000-00000000000b'$$,'42501',null,'member A cannot promote itself');
select throws_ok($$update public.profiles set status='approved' where id='d0000000-0000-4000-8000-00000000000d'$$,'42501',null,'member A cannot approve anyone');
select throws_ok($$select * from public.owner_membership_queue('pending',25,null)$$,'42501',null,'member A cannot read the Owner queue');
reset role;

-- Member B sees none of A's rows and cannot change them.
select pg_temp.as_user('c0000000-0000-4000-8000-00000000000c');
select is((select count(*) from public.user_recipe_favorites),0::bigint,'B sees no favorites of A');
select is((select count(*) from public.user_pantry),0::bigint,'B sees no pantry of A');
select is((select count(*) from public.personal_recipes),0::bigint,'B sees no private recipe of A');
select is((select count(*) from public.meal_plan_weeks),0::bigint,'B sees no planner of A');
select is((select count(*) from public.user_shopping_lists),0::bigint,'B sees no shopping list of A');
select is((select count(*) from public.profile_details),1::bigint,'B sees only its own profile details');
select is((select count(*) from public.profiles),1::bigint,'B sees only its own membership row');
update public.user_pantry set quantity=99;
delete from public.personal_recipes;
delete from public.user_recipe_favorites;
reset role;
select is((select quantity from public.user_pantry where user_id='b0000000-0000-4000-8000-00000000000b'),3::numeric,'B update did not touch A pantry');
select is((select count(*) from public.personal_recipes),1::bigint,'B delete did not touch A recipe');
select is((select count(*) from public.user_recipe_favorites),1::bigint,'B delete did not touch A favorite');

-- Pending, rejected and suspended accounts are closed on every store.
select pg_temp.as_user('d0000000-0000-4000-8000-00000000000d');
select throws_ok($$insert into public.user_pantry(ingredient_id,quantity,unit,sort_order) values ('ing_x',1,'g',0)$$,'42501',null,'pending cannot write pantry');
select throws_ok($$insert into public.personal_recipes(body) values ('{"titleId":"x"}')$$,'42501',null,'pending cannot write recipes');
select throws_ok($$select public.save_shopping_list(0,'[]')$$,null,null,'pending cannot save shopping');
reset role;
select pg_temp.as_user('e0000000-0000-4000-8000-00000000000e');
select throws_ok($$insert into public.user_recipe_favorites(recipe_id) values ('IDN-0001')$$,'42501',null,'rejected cannot write favorites');
reset role;
update public.profiles set status='suspended' where id='f0000000-0000-4000-8000-00000000000f';
select pg_temp.as_user('f0000000-0000-4000-8000-00000000000f');
select throws_ok($$insert into public.user_pantry(ingredient_id,quantity,unit,sort_order) values ('ing_x',1,'g',0)$$,'42501',null,'suspended cannot write pantry');
select is((select count(*) from public.profile_details),0::bigint,'suspended reads no profile details');
reset role;

-- Anonymous sessions and the anon role get nothing.
select pg_temp.as_user('b0000000-0000-4000-8000-00000000000b', true);
select is((select count(*) from public.user_pantry),0::bigint,'anonymous-token session of an approved id reads nothing');
reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select count(*) from public.user_pantry$$,'42501',null,'anon has no table access');
select throws_ok($$select count(*) from public.profiles$$,'42501',null,'anon cannot list profiles');
select throws_ok($$select public.save_meal_plan_week('2026-12-14',0,'[]')$$,'42501',null,'anon cannot call planner RPC');
reset role;

-- Owner: queue and allowed transitions only.
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select is((select count(*) from public.owner_membership_queue('pending',25,null)),1::bigint,'Owner sees the pending member');
select is((select status from public.owner_set_membership_status('d0000000-0000-4000-8000-00000000000d','pending','approved')),'approved','Owner approves pending');
select throws_ok($$select * from public.owner_set_membership_status('c0000000-0000-4000-8000-00000000000c','approved','pending')$$,'22023',null,'Owner cannot move approved back to pending');
select throws_ok($$select * from public.owner_set_membership_status('a0000000-0000-4000-8000-00000000000a','approved','suspended')$$,'42501',null,'Owner cannot change its own status');
select throws_ok($$select * from public.owner_set_membership_status('b0000000-0000-4000-8000-00000000000b','pending','approved')$$,'40001',null,'stale expected status is refused');
select is((select count(*) from public.user_pantry),0::bigint,'Owner does not see member pantry');
select is((select count(*) from public.personal_recipes),0::bigint,'Owner does not see member private recipes');
reset role;
select is((select count(*) from descip_private.membership_status_audit),1::bigint,'one audited transition');
select is((select status from public.profiles where id='d0000000-0000-4000-8000-00000000000d'),'approved','approval persisted');

select * from finish();
rollback;
