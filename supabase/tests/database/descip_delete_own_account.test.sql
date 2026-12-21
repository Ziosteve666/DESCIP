begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(14);

insert into auth.users(id,email) values
 ('a4000000-0000-4000-8000-00000000000a','owner1@example.invalid'),
 ('a4000000-0000-4000-8000-00000000000b','owner2@example.invalid'),
 ('b4000000-0000-4000-8000-00000000000c','member@example.invalid'),
 ('b4000000-0000-4000-8000-00000000000d','other@example.invalid');
update public.profiles set role='owner', status='approved' where id in ('a4000000-0000-4000-8000-00000000000a','a4000000-0000-4000-8000-00000000000b');
update public.profiles set status='approved' where id in ('b4000000-0000-4000-8000-00000000000c','b4000000-0000-4000-8000-00000000000d');
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',false)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;

-- member data that must go with the account; another member's data must stay
insert into public.user_taste_profiles(user_id, profile) values
 ('b4000000-0000-4000-8000-00000000000c', '{}'::jsonb), ('b4000000-0000-4000-8000-00000000000d', '{}'::jsonb);
insert into public.media_assets(owner_id, scope, object_path, size_kb) values
 ('b4000000-0000-4000-8000-00000000000c','community','b4000000-0000-4000-8000-00000000000c/11111111-1111-4111-8111-111111111111.webp',10),
 ('a4000000-0000-4000-8000-00000000000a','library','library/22222222-2222-4222-8222-222222222222.webp',10);

select has_function('public','delete_own_account',array['text'],'public wrapper exists');
select is(has_function_privilege('anon','public.delete_own_account(text)','execute'), false, 'anon cannot call it');

reset role;
select throws_ok($$select public.delete_own_account('HAPUS AKUN')$$, '42501', null, 'no signed-in user: refused');

select pg_temp.as_user('b4000000-0000-4000-8000-00000000000c');
select throws_ok($$select public.delete_own_account('ya')$$, '22023', null, 'wrong confirm text: refused');
select throws_ok($$select public.delete_own_account('HAPUS AKUN')$$, '55000', null, 'own photos still in Storage: refused (no orphan files)');
reset role;
delete from public.media_assets where owner_id='b4000000-0000-4000-8000-00000000000c';

select pg_temp.as_user('b4000000-0000-4000-8000-00000000000c');
select is(public.delete_own_account('HAPUS AKUN'), '{"deleted": true}'::jsonb, 'member deletes own account');
reset role;
select is((select count(*)::int from auth.users where id='b4000000-0000-4000-8000-00000000000c'), 0, 'auth user gone');
select is((select count(*)::int from public.profiles where id='b4000000-0000-4000-8000-00000000000c'), 0, 'profile gone');
select is((select count(*)::int from public.user_taste_profiles where user_id='b4000000-0000-4000-8000-00000000000c'), 0, 'personal data gone (cascade)');
select is((select count(*)::int from public.profiles where id='b4000000-0000-4000-8000-00000000000d'), 1, 'other member untouched');
select is((select count(*)::int from descip_private.owner_audit_log where action='account.self_delete' and actor_id='b4000000-0000-4000-8000-00000000000c'), 1, 'audit keeps the bare id only');

-- Owner: library files are handed to the other Owner; the last Owner cannot delete
select pg_temp.as_user('a4000000-0000-4000-8000-00000000000a');
select is(public.delete_own_account('HAPUS AKUN'), '{"deleted": true}'::jsonb, 'Owner deletes own account while another Owner remains');
reset role;
select is((select owner_id from public.media_assets where object_path='library/22222222-2222-4222-8222-222222222222.webp'), 'a4000000-0000-4000-8000-00000000000b'::uuid, 'library file now belongs to the remaining Owner');
select pg_temp.as_user('a4000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.delete_own_account('HAPUS AKUN')$$, '55000', null, 'last Owner cannot delete own account');
reset role;

select * from finish();
rollback;
