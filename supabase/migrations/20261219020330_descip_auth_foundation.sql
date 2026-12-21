-- Membership is keyed to verified Supabase Auth UUIDs, not browser IDs or metadata.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'owner')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended'))
);

create table public.profile_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  bio text not null default '' check (char_length(bio) <= 1000),
  location text not null default '' check (char_length(location) <= 160),
  avatar_id text not null default 'av_herb'
    check (avatar_id in ('av_botanical', 'av_apron', 'av_chefhat', 'av_herb', 'av_mortar', 'av_teacup')),
  language text not null default 'id' check (language in ('id', 'en')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  unit_system text not null default 'metric' check (unit_system in ('metric', 'imperial'))
);

alter table public.profiles enable row level security;
alter table public.profile_details enable row level security;

-- Reset any automatic public-schema grants, then expose only the needed columns.
revoke all on table public.profiles, public.profile_details from public, anon, authenticated, service_role;
grant select (id, role, status) on table public.profiles to authenticated;
grant select (user_id, display_name, bio, location, avatar_id, language, theme, unit_system)
  on table public.profile_details to authenticated;
grant update (display_name, bio, location, avatar_id, language, theme, unit_system)
  on table public.profile_details to authenticated;

create policy profiles_read_self
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  );

-- Membership is checked against the current row on every query, even while an
-- old JWT is still valid. Owner has the same self-only private data policy.
create policy profile_details_read_approved_self
  on public.profile_details for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles as p where p.id = profile_details.user_id and p.status = 'approved')
  );

create policy profile_details_update_approved_self
  on public.profile_details for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles as p where p.id = profile_details.user_id and p.status = 'approved')
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles as p where p.id = profile_details.user_id and p.status = 'approved')
  );

create schema descip_private;
revoke all on schema descip_private from public, anon, authenticated, service_role;

-- Auth inserts are trusted; signup metadata is deliberately not read.
-- This function is trigger-only and its schema must stay out of the Data API.
create function descip_private.provision_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, status) values (new.id, 'member', 'pending');
  insert into public.profile_details (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function descip_private.provision_profile() from public, anon, authenticated, service_role;

create trigger descip_on_auth_user_created
after insert on auth.users
for each row execute function descip_private.provision_profile();
