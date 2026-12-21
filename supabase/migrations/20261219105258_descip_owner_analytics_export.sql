-- Owner analytics (aggregates only) and Owner backup/export.
-- Analytics never return one member's private data; export never includes members'
-- private recipes, pantry, planner, shopping or emails.

-- One row per member per active day, written by triggers on the account workspace tables.
create table descip_private.daily_activity (
  day date not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (day, user_id)
);
alter table descip_private.daily_activity enable row level security;
revoke all on table descip_private.daily_activity from public, anon, authenticated, service_role;

create function descip_private.touch_daily_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is not null then
    insert into descip_private.daily_activity (day, user_id)
      select (clock_timestamp() at time zone 'Asia/Jakarta')::date, v_user
      where exists (select 1 from public.profiles p where p.id = v_user)
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke all on function descip_private.touch_daily_activity() from public, anon, authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['public.user_pantry', 'public.meal_plan_weeks', 'public.user_shopping_lists',
    'public.user_recipe_favorites', 'public.user_saved_recipes', 'public.personal_recipes',
    'public.community_posts', 'public.community_comments'] loop
    execute format('create trigger descip_daily_activity after insert or update on %s for each statement execute function descip_private.touch_daily_activity()', t);
  end loop;
end $$;

create function descip_private.owner_analytics()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_today date := (clock_timestamp() at time zone 'Asia/Jakarta')::date; v_members integer;
begin
  perform descip_private.require_membership_owner();
  select count(*) into v_members from public.profiles where status = 'approved';
  return jsonb_build_object(
    'generatedAt', clock_timestamp(),
    'members', (select jsonb_object_agg(s, n) from (select status s, count(*) n from public.profiles group by status) x),
    'activeMembersLast7Days', (select coalesce(jsonb_agg(n order by d), '[]'::jsonb) from (
        select g.d, (select count(*) from descip_private.daily_activity a where a.day = g.d) n
        from generate_series(v_today - 6, v_today, interval '1 day') as g(d)) x),
    'releasedCatalogRecipes', (select count(*) from descip_private.catalog_pilot_scope) + (select count(*) from descip_private.catalog_expansion_scope),
    'catalogEdits', (select jsonb_object_agg(kind, n) from (select kind, count(*) n from descip_private.catalog_recipe_edits group by kind) x),
    'favorites', (select count(*) from public.user_recipe_favorites),
    'saved', (select count(*) from public.user_saved_recipes),
    'catalogShareOfFavorites', (select case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where recipe_id ~ '^[A-Z]{3}-[0-9]{4}$') / count(*)) end from public.user_recipe_favorites),
    'pantryMembersPct', case when v_members = 0 then 0 else round(100.0 * (select count(distinct user_id) from public.user_pantry) / v_members) end,
    'plannerWeeks', (select count(*) from public.meal_plan_weeks),
    'personalRecipes', (select count(*) from public.personal_recipes),
    'communityPosts', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.community_posts group by status) x),
    'communityRecipes', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.community_recipes group by status) x),
    'comments', (select count(*) from public.community_comments),
    'mediaFiles', (select count(*) from public.media_assets),
    'aiRequests30Days', (select jsonb_object_agg(feature, n) from (select feature, count(*) n from descip_private.ai_usage_log
        where occurred_at > clock_timestamp() - interval '30 days' group by feature) x),
    'topFavoriteRecipes', (select coalesce(jsonb_agg(jsonb_build_object('recipeId', recipe_id, 'count', n) order by n desc, recipe_id), '[]'::jsonb)
        from (select recipe_id, count(*) n from public.user_recipe_favorites group by recipe_id order by n desc, recipe_id limit 10) x)
  );
end;
$$;

create function descip_private.owner_export()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner();
begin
  perform descip_private.write_owner_audit(v_actor, 'backup.export', 'owner export');
  return jsonb_build_object(
    'format', 'descip-owner-export-v1',
    'exportedAt', clock_timestamp(),
    'documents', (select coalesce(jsonb_object_agg(doc_key, jsonb_build_object('revision', revision, 'body', body)), '{}'::jsonb) from descip_private.app_documents),
    'catalogEdits', (select coalesce(jsonb_agg(jsonb_build_object('recipeId', recipe_id, 'kind', kind, 'revision', revision, 'body', body) order by recipe_id), '[]'::jsonb) from descip_private.catalog_recipe_edits),
    'ingredientMaster', (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb) from public.ingredient_master i),
    'catalogIngredientMapOwnerEdits', (select coalesce(jsonb_agg(to_jsonb(m) order by m.recipe_id, m.line_no), '[]'::jsonb)
        from descip_private.catalog_ingredient_map m where m.match_kind = 'owner'),
    'mediaLibrary', (select coalesce(jsonb_agg(jsonb_build_object('path', object_path, 'title', title, 'category', category, 'sizeKb', size_kb, 'createdAt', created_at) order by created_at), '[]'::jsonb)
        from public.media_assets where scope = 'library'),
    'communityPosts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'authorId', author_id, 'kind', kind, 'recipeId', recipe_id, 'recipeTitle', recipe_title,
        'caption', caption, 'photoPath', photo_path, 'rating', rating, 'status', status, 'createdAt', created_at) order by created_at), '[]'::jsonb) from public.community_posts),
    'communityRecipes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'authorId', author_id, 'status', status, 'body', body, 'createdAt', created_at) order by created_at), '[]'::jsonb)
        from public.community_recipes where status = 'published'),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'role', p.role, 'status', p.status, 'displayName', coalesce(d.display_name, '')) order by p.id), '[]'::jsonb)
        from public.profiles p left join public.profile_details d on d.user_id = p.id),
    'auditLog', (select coalesce(jsonb_agg(to_jsonb(x) order by x.event_id desc), '[]'::jsonb) from (select * from descip_private.owner_audit_log order by event_id desc limit 2000) x),
    'aiUsageLog', (select coalesce(jsonb_agg(jsonb_build_object('eventId', event_id, 'providerId', provider_id, 'model', model, 'feature', feature, 'outcome', outcome, 'occurredAt', occurred_at) order by event_id desc), '[]'::jsonb)
        from (select * from descip_private.ai_usage_log order by event_id desc limit 2000) x)
  );
end;
$$;

create function public.owner_analytics() returns jsonb
language sql security invoker set search_path = '' begin atomic select descip_private.owner_analytics(); end;
create function public.owner_export() returns jsonb
language sql security invoker set search_path = '' begin atomic select descip_private.owner_export(); end;

do $$
declare f text;
begin
  foreach f in array array['descip_private.owner_analytics()', 'descip_private.owner_export()', 'public.owner_analytics()', 'public.owner_export()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
