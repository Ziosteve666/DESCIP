-- CP02 (production integration): new community posts accept only the member's own uploaded photo.
-- Closes the server gap left by QA07-R03 (client no longer sends a built-in photo, but a direct request could).
-- Function-only change: no table, column, grant, policy or data is touched. Existing rows (including those with a
-- photo_ref) stay readable and are not rewritten; the rule applies to INSERT only. Status remains server-decided.
-- Rollback: re-create descip_private.community_before_insert() from 20261219105218_descip_community_media.sql.
create or replace function descip_private.community_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'community_posts' then
    new.status := descip_private.community_initial_status('post');
    -- Built-in / catalogue photo references are no longer accepted for new posts.
    if new.photo_ref is not null then
      raise exception 'Photo must be your own upload' using errcode = '42501';
    end if;
    if new.photo_path is not null and not exists (
      select 1 from public.media_assets m where m.object_path = new.photo_path and m.owner_id = new.author_id and m.scope = 'community') then
      raise exception 'Photo must be your own upload' using errcode = '42501';
    end if;
  elsif tg_table_name = 'community_recipes' then
    new.status := descip_private.community_initial_status('recipe');
    new.updated_at := clock_timestamp();
  elsif tg_table_name in ('community_post_likes', 'community_comments', 'community_reports') then
    if not exists (select 1 from public.community_posts p where p.id = new.post_id and p.status = 'approved') then
      raise exception 'Post is not open' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function descip_private.community_before_insert() from public, anon, authenticated, service_role;
