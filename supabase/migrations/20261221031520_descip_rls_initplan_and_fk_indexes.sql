-- Open-source prep: targeted RLS performance + FK index fixes from the Supabase performance advisor.
-- Semantics are unchanged: every predicate is the same, only auth.jwt() is evaluated once per statement
-- ((select auth.jwt()) -> ...) instead of inside a nested select. No policy is removed or loosened;
-- roles and commands stay as they are (ALTER POLICY changes only USING / WITH CHECK).
-- Rollback: re-run the ALTER POLICY statements from the migrations that created these policies, drop the four indexes.

alter policy profiles_read_self on public.profiles
  using ((id = (select auth.uid())) and (((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true'));

alter policy personal_recipes_approved_self on public.personal_recipes
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true')
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'))
  with check ((user_id = (select auth.uid())) and (((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true')
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'));

alter policy catalog_pilot_drafts_read_approved_owner on public.catalog_pilot_drafts
  using (publication_status = 'draft' and (((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true')
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner' and p.status = 'approved'));

alter policy user_recipe_favorites_approved_self on public.user_recipe_favorites
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_recipe_favorites.user_id and p.status = 'approved'))
  with check ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_recipe_favorites.user_id and p.status = 'approved'));

alter policy user_pantry_approved_self on public.user_pantry
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_pantry.user_id and p.status = 'approved'))
  with check ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_pantry.user_id and p.status = 'approved'));

alter policy user_taste_profiles_approved_self on public.user_taste_profiles
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_taste_profiles.user_id and p.status = 'approved'))
  with check ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_taste_profiles.user_id and p.status = 'approved'));

alter policy user_saved_recipes_approved_self on public.user_saved_recipes
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_saved_recipes.user_id and p.status = 'approved'))
  with check ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_saved_recipes.user_id and p.status = 'approved'));

alter policy meal_plan_weeks_read_approved_self on public.meal_plan_weeks
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = meal_plan_weeks.user_id and p.status = 'approved'));

alter policy user_shopping_lists_read_approved_self on public.user_shopping_lists
  using ((user_id = (select auth.uid())) and (((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = user_shopping_lists.user_id and p.status = 'approved'));

alter policy ingredient_master_approved_read on public.ingredient_master
  using ((((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'));

alter policy user_follows_delete_self on public.user_follows
  using ((((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb) and (follower_id = (select auth.uid())));

alter policy user_follows_insert_self on public.user_follows
  with check ((((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb) and (follower_id = (select auth.uid()))
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved')
    and descip_private.can_follow(followee_id));

alter policy user_follows_read_self on public.user_follows
  using ((((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb) and (follower_id = (select auth.uid()))
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'));

alter policy media_assets_read on public.media_assets
  using ((((select auth.jwt()) -> 'is_anonymous') = 'false'::jsonb)
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved')
    and (owner_id = (select auth.uid()) or scope = 'library' or descip_private.is_owner((select auth.uid()))));

-- Foreign keys on account-owned rows (cascade deletes and "my rows" lookups). The three composite keys inside the
-- Owner-only catalog tables are left alone: those tables hold a few hundred rows at most.
create index if not exists community_post_likes_user on public.community_post_likes (user_id);
create index if not exists community_posts_photo_path on public.community_posts (photo_path) where photo_path is not null;
create index if not exists daily_activity_user on descip_private.daily_activity (user_id);
create index if not exists ingredient_master_merged_into on public.ingredient_master (merged_into) where merged_into is not null;
