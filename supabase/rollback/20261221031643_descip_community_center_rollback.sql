-- Rollback for 20261221030000_descip_community_center.sql. DESTRUCTIVE for Community Center data only (roadmap, release notes, articles,
-- feedback, votes, comments, contributors, support settings and reports). Export them first. No other table is touched.
do $$ declare r record; begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'center\_%' loop
    execute 'drop function ' || r.sig;
  end loop;
end $$;
drop table if exists descip_private.center_support_reports, descip_private.center_support_settings, descip_private.center_contributors,
  descip_private.center_feedback_reports, descip_private.center_feedback_comments, descip_private.center_feedback_votes,
  descip_private.center_feedback, descip_private.center_entry_history, descip_private.center_entries cascade;
drop function if exists descip_private.center_entry_before(), descip_private.center_vote_count(), descip_private.center_comment_count(),
  descip_private.center_report_hide(), descip_private.center_member(), descip_private.center_like(text), descip_private.center_page(integer, integer);
