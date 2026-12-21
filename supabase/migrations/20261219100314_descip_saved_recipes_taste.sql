-- Account-private "Tersimpan" bookmarks and Taste Profile, same approved-self rule as favorites.
create table public.user_saved_recipes (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipe_id text collate "C" not null check (recipe_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  primary key (user_id, recipe_id)
);
create table public.user_taste_profiles (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  profile jsonb not null check (jsonb_typeof(profile) = 'object' and octet_length(profile::text) <= 8192),
  updated_at timestamptz not null default statement_timestamp()
);
alter table public.user_saved_recipes enable row level security;
alter table public.user_taste_profiles enable row level security;
revoke all on table public.user_saved_recipes, public.user_taste_profiles from public, anon, authenticated, service_role;
grant select (user_id, recipe_id), insert (recipe_id), delete on table public.user_saved_recipes to authenticated;
grant select (user_id, profile, updated_at), insert (profile), update (profile) on table public.user_taste_profiles to authenticated;

create policy user_saved_recipes_approved_self on public.user_saved_recipes for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles as p where p.id = user_saved_recipes.user_id and p.status = 'approved'))
  with check (user_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles as p where p.id = user_saved_recipes.user_id and p.status = 'approved'));
create policy user_taste_profiles_approved_self on public.user_taste_profiles for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles as p where p.id = user_taste_profiles.user_id and p.status = 'approved'))
  with check (user_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles as p where p.id = user_taste_profiles.user_id and p.status = 'approved'));

-- Bound each account's bookmark count like favorites' practical ceiling.
create function descip_private.limit_saved_recipes()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.user_saved_recipes s where s.user_id = new.user_id) >= 2000 then
    raise exception 'Too many saved recipes' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function descip_private.limit_saved_recipes() from public, anon, authenticated, service_role;
create trigger user_saved_recipes_limit before insert on public.user_saved_recipes
  for each row execute function descip_private.limit_saved_recipes();
