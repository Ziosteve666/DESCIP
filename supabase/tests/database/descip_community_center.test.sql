-- Community Center: authorization, privacy, anti-spam, moderation and Owner-only management.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
grant usage on schema extensions to anon, authenticated, service_role;
select plan(35);

insert into auth.users(id,email) values
 ('a4000000-0000-4000-8000-00000000000a','owner-cc@example.invalid'),
 ('b4000000-0000-4000-8000-00000000000b','member-cc-a@example.invalid'),
 ('c4000000-0000-4000-8000-00000000000c','member-cc-b@example.invalid'),
 ('e4000000-0000-4000-8000-00000000000e','member-cc-c@example.invalid'),
 ('f4000000-0000-4000-8000-00000000000f','member-cc-d@example.invalid'),
 ('d4000000-0000-4000-8000-00000000000d','pending-cc@example.invalid');
update public.profiles set role='owner', status='approved' where id='a4000000-0000-4000-8000-00000000000a';
update public.profiles set status='approved' where id in ('b4000000-0000-4000-8000-00000000000b','c4000000-0000-4000-8000-00000000000c','e4000000-0000-4000-8000-00000000000e','f4000000-0000-4000-8000-00000000000f');
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',uid,'role','authenticated','is_anonymous',false)::text, true);
  execute 'set local role authenticated';
end $$;

-- Owner creates content
select pg_temp.as_user('a4000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.center_owner_entry_save('{"kind":"roadmap","slug":"planner-sync","status":"planned","title_id":"Sinkron perencana","title_en":"Planner sync","published":true}')$$, 'owner creates a roadmap item');
select lives_ok($$select public.center_owner_entry_save('{"kind":"roadmap","slug":"secret-draft","status":"considering","title_id":"Draf","title_en":"Draft","published":false}')$$, 'owner keeps a draft roadmap item');
select lives_ok($$select public.center_owner_entry_save('{"kind":"release","slug":"v0-1-0","category":"announcement","version":"0.1.0","title_id":"Rilis","title_en":"Release","published":true}')$$, 'owner publishes a release note');
select throws_ok($$select public.center_owner_entry_save('{"kind":"release","slug":"bad","category":"security_internal","title_id":"x","title_en":"x"}')$$, '23514', null, 'release categories are fixed (no free-form internal topics)');
select lives_ok($$select public.center_owner_entry_save(jsonb_build_object('id', (select id from public.center_entries_page('roadmap') where slug='planner-sync'), 'kind','roadmap','slug','planner-sync','status','in_progress','title_id','Sinkron perencana','title_en','Planner sync','published',true))$$, 'owner moves the item to in progress');
reset role;
select is((select count(*) from descip_private.center_entry_history), 1::bigint, 'status change is recorded in the history');

-- Members read published only; cannot write; anonymous/pending cannot read
select pg_temp.as_user('b4000000-0000-4000-8000-00000000000b');
select is((select count(*) from public.center_entries_page('roadmap')), 1::bigint, 'member sees only the published roadmap item');
select is((select history -> 0 ->> 'to' from public.center_entry_get((select id from public.center_entries_page('roadmap') limit 1))), 'in_progress', 'member can read the status history');
select throws_ok($$select public.center_owner_entry_save('{"kind":"roadmap","slug":"x","status":"planned","title_id":"x","title_en":"x"}')$$, '42501', null, 'member cannot manage the roadmap');
select throws_ok($$select count(*) from descip_private.center_entries$$, '42501', null, 'tables are not readable directly');
reset role;
select pg_temp.as_user('d4000000-0000-4000-8000-00000000000d');
select throws_ok($$select * from public.center_entries_page('roadmap')$$, '42501', null, 'a member waiting for approval cannot read');
reset role;
set local role anon;
select throws_ok($$select * from public.center_entries_page('roadmap')$$, '42501', null, 'anonymous visitors cannot call the Center RPCs');
reset role;

-- Feedback: submit, privacy, vote once, comments, reports, hide, status
select pg_temp.as_user('b4000000-0000-4000-8000-00000000000b');
select lives_ok($$select public.center_feedback_submit('idea','cooking','Timer suara','Tambah nada timer')$$, 'member submits an idea');
select throws_ok($$select public.center_feedback_submit('idea','cooking','ab','x')$$, '23514', null, 'titles are validated');
select is((select vote_count from public.center_feedback_page() limit 1), 0, 'a new idea starts with no votes');
reset role;
select pg_temp.as_user('c4000000-0000-4000-8000-00000000000c');
select is((select mine from public.center_feedback_page() limit 1), false, 'another member sees it as not theirs');
select is((select count(*) from information_schema.columns where table_schema='public' and table_name='center_feedback_page' and column_name='author_id'), 0::bigint, 'no author identity in the feed');
select is(public.center_feedback_vote((select id from public.center_feedback_page() limit 1), true), 1, 'vote counted');
select is(public.center_feedback_vote((select id from public.center_feedback_page() limit 1), true), 1, 'a second vote by the same member does not add');
select lives_ok($$select public.center_feedback_comment((select id from public.center_feedback_page() limit 1), 'setuju')$$, 'member comments');
select lives_ok($$select public.center_feedback_report((select id from public.center_feedback_page() limit 1), 'spam')$$, 'member reports');
reset role;
select pg_temp.as_user('e4000000-0000-4000-8000-00000000000e');
select lives_ok($$select public.center_feedback_report((select id from public.center_feedback_page() limit 1), 'spam')$$, 'second reporter');
reset role;
select pg_temp.as_user('f4000000-0000-4000-8000-00000000000f');
select lives_ok($$select public.center_feedback_report((select id from public.center_feedback_page() limit 1), 'spam')$$, 'third reporter');
reset role;
select pg_temp.as_user('c4000000-0000-4000-8000-00000000000c');
select is((select count(*) from public.center_feedback_page()), 0::bigint, 'three distinct reports hide the idea from other members');
reset role;
select pg_temp.as_user('a4000000-0000-4000-8000-00000000000a');
select is((select reports from public.center_feedback_page() limit 1), 3, 'Owner still sees it, with the report count');
select lives_ok($$select public.center_owner_feedback_set((select id from public.center_feedback_page() limit 1), 'planned', false)$$, 'Owner unhides and sets the status');
reset role;
select is((select count(*) from descip_private.owner_audit_log where action like 'center.%'), 5::bigint, 'Owner actions are in the audit log');

-- Daily limit
select pg_temp.as_user('e4000000-0000-4000-8000-00000000000e');
select lives_ok($$select public.center_feedback_submit('bug','other','Bug ' || g, '') from generate_series(1,5) g$$, 'five ideas per day');
select throws_ok($$select public.center_feedback_submit('bug','other','Bug 6','')$$, '54000', null, 'the sixth idea of the day is refused');
reset role;

-- Contributors: consent, publication by Owner only
select pg_temp.as_user('b4000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.center_contributor_request('Sari', array['recipes'], false)$$, '22023', null, 'consent is required');
select lives_ok($$select public.center_contributor_request('Sari', array['recipes','photography'], true)$$, 'member asks to be listed');
reset role;
select pg_temp.as_user('c4000000-0000-4000-8000-00000000000c');
select is((select count(*) from public.center_contributors_page()), 0::bigint, 'not public before the Owner publishes');
reset role;

-- Support: invalid link refused; hidden page shows nothing to members
select pg_temp.as_user('a4000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.center_owner_support_save('{"page_visible":true,"links":[{"provider":"x1","label":"Pay","url":"http://insecure.example.com/","enabled":true}]}')$$, '22023', null, 'only https payment links are accepted');
select lives_ok($$select public.center_owner_support_save('{"page_visible":false,"goal_en":"Hosting","uses":["hosting"],"links":[{"provider":"ko-fi","label":"Ko-fi","url":"https://ko-fi.com/example","enabled":true}]}')$$, 'Owner saves support settings (hidden)');
reset role;
select pg_temp.as_user('c4000000-0000-4000-8000-00000000000c');
select is((select jsonb_array_length(links) from public.center_support_get()), 0, 'members see no payment link while the page is hidden');
reset role;

select * from finish();
rollback;
