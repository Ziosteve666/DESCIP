-- QA06 CP01: publication blocks (Owner approved 2026-12-20 for the hosted project).
-- Closes the 20 HUMAN REVIEW recipes to non-Owner accounts in the database too:
--   1) catalog photos (storage policy), 2) catalog edit bodies (RPC), 3) catalog ingredient map (RPC).
-- The released API already hides them (server code). Applied to hosted 2026-12-20 (version 20261220024112). Rollback: supabase/rollback/20261220024112_rollback.sql

create table descip_private.catalog_publication_blocks (
  recipe_id text primary key check (recipe_id ~ '^[A-Z]{3}-[0-9]{4}$'),
  created_at timestamptz not null default now()
);
alter table descip_private.catalog_publication_blocks enable row level security;
revoke all on descip_private.catalog_publication_blocks from public, anon, authenticated, service_role;
-- [public export] private catalogue seed data for descip_private.catalog_publication_blocks removed; the table starts empty.

-- True when the recipe is not blocked, or the caller is the approved Owner.
create function descip_private.catalog_recipe_visible(p_recipe_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from descip_private.catalog_publication_blocks b where b.recipe_id = p_recipe_id)
    or descip_private.is_owner((select auth.uid()))
$$;
revoke all on function descip_private.catalog_recipe_visible(text) from public, anon, authenticated, service_role;
grant execute on function descip_private.catalog_recipe_visible(text) to authenticated;

-- 1) Photos: members can no longer read or sign a blocked recipe's photo.
drop policy catalog_photos_read on storage.objects;
create policy catalog_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'catalog-photos' and descip_private.current_member_approved()
    and descip_private.catalog_photo_path_ok(name)
    and descip_private.catalog_recipe_visible(substring(name from '([A-Z]{3}-[0-9]{4})\.webp$')));

-- 2) Catalog edits: a blocked recipe's override body is returned to the Owner only.
create or replace function descip_private.catalog_recipe_edits_page(p_after_recipe_id text, p_page_size integer)
returns table (recipe_id text, kind text, body jsonb, revision integer)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_approved_member();
  if p_page_size is null or p_page_size not between 1 and 100 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select e.recipe_id, e.kind, e.body, e.revision from descip_private.catalog_recipe_edits as e
    where (p_after_recipe_id is null or e.recipe_id > p_after_recipe_id)
      and descip_private.catalog_recipe_visible(e.recipe_id)
    order by e.recipe_id limit p_page_size;
end;
$$;

-- 3) Ingredient map: blocked recipes are left out for non-Owner accounts.
create or replace function descip_private.catalog_ingredient_map_page(p_after_recipe_id text, p_page_size integer)
returns table (recipe_id text, ingredient_ids text[])
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_approved_member();
  if p_page_size is null or p_page_size not between 1 and 600 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select m.recipe_id, array_agg(m.ingredient_id order by m.line_no)
    from descip_private.catalog_ingredient_map as m
    where (p_after_recipe_id is null or m.recipe_id > p_after_recipe_id)
      and descip_private.catalog_recipe_visible(m.recipe_id)
    group by m.recipe_id order by m.recipe_id limit p_page_size;
end;
$$;

