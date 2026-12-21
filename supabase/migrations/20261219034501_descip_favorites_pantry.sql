-- Private account storage, intentionally independent of any catalog or draft table.
create table public.user_recipe_favorites (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipe_id text collate "C" not null check (recipe_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  primary key (user_id, recipe_id)
);

create table public.user_pantry (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  ingredient_id text collate "C" not null check (ingredient_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  quantity numeric not null check (
    case when quantity between 0 and 100000
      then scale(trim_scale(quantity)) <= 6
      else false
    end
  ),
  unit text collate "C" not null check (unit in (
    'g', 'gram', 'kg', 'ml', 'l', 'pcs', 'buah', 'butir', 'siung', 'batang', 'lembar',
    'bh', 'clove', 'cloves', 'stalk', 'stalks', 'leaf', 'leaves', 'sdm', 'tbsp', 'sdt', 'tsp'
  )),
  sort_order integer not null check (sort_order between 0 and 100000),
  primary key (user_id, ingredient_id)
);

alter table public.user_recipe_favorites enable row level security;
alter table public.user_pantry enable row level security;

-- Clients never supply an owner, and a PUT/PATCH cannot alter provenance.
revoke all on table public.user_recipe_favorites, public.user_pantry from public, anon, authenticated, service_role;
grant select (user_id, recipe_id), insert (recipe_id), delete
  on table public.user_recipe_favorites to authenticated;
grant select (user_id, ingredient_id, quantity, unit, sort_order),
  insert (ingredient_id, quantity, unit, sort_order), update (quantity, unit, sort_order), delete
  on table public.user_pantry to authenticated;

-- Current approved membership is required on reads and writes, including DELETE.
-- The same conditions apply to members and Owners.
create policy user_recipe_favorites_approved_self
  on public.user_recipe_favorites for all to authenticated
  using (
    user_id = (select auth.uid())
    and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (
      select 1 from public.profiles as p
      where p.id = user_recipe_favorites.user_id and p.status = 'approved'
    )
  )
  with check (
    user_id = (select auth.uid())
    and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (
      select 1 from public.profiles as p
      where p.id = user_recipe_favorites.user_id and p.status = 'approved'
    )
  );

create policy user_pantry_approved_self
  on public.user_pantry for all to authenticated
  using (
    user_id = (select auth.uid())
    and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (
      select 1 from public.profiles as p
      where p.id = user_pantry.user_id and p.status = 'approved'
    )
  )
  with check (
    user_id = (select auth.uid())
    and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (
      select 1 from public.profiles as p
      where p.id = user_pantry.user_id and p.status = 'approved'
    )
  );

-- A trigger guard preserves identities even if trusted SQL later patches rows.
create function descip_private.reject_workspace_provenance_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Workspace owner and reference identity cannot change' using errcode = '23514';
end;
$$;
revoke all on function descip_private.reject_workspace_provenance_change()
  from public, anon, authenticated, service_role;

create trigger descip_favorite_provenance_immutable
before update on public.user_recipe_favorites
for each row when (old.user_id is distinct from new.user_id or old.recipe_id is distinct from new.recipe_id)
execute function descip_private.reject_workspace_provenance_change();

create trigger descip_pantry_provenance_immutable
before update on public.user_pantry
for each row when (old.user_id is distinct from new.user_id or old.ingredient_id is distinct from new.ingredient_id)
execute function descip_private.reject_workspace_provenance_change();
