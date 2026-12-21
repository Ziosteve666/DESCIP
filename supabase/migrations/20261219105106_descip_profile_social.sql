-- Account data that the original app kept only in the browser: privacy and notification
-- settings, and who a member follows. Approved members only; each account edits its own.

alter table public.profile_details
  add column privacy jsonb not null default '{"showProfileInCommunity": true, "allowFollowers": true}'::jsonb
    check (jsonb_typeof(privacy) = 'object' and octet_length(privacy::text) <= 512
      and coalesce(jsonb_typeof(privacy -> 'showProfileInCommunity'), 'boolean') = 'boolean'
      and coalesce(jsonb_typeof(privacy -> 'allowFollowers'), 'boolean') = 'boolean'),
  add column notifications jsonb not null default '{"communityReplies": true, "mealReminders": true, "ownerAnnouncements": true}'::jsonb
    check (jsonb_typeof(notifications) = 'object' and octet_length(notifications::text) <= 512);
grant select (privacy, notifications), update (privacy, notifications) on table public.profile_details to authenticated;

create table public.user_follows (
  follower_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index user_follows_followee on public.user_follows (followee_id);
alter table public.user_follows enable row level security;
revoke all on table public.user_follows from public, anon, authenticated, service_role;
grant select (follower_id, followee_id), insert (followee_id), delete on table public.user_follows to authenticated;

create function descip_private.can_follow(p_followee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.profile_details d on d.user_id = p.id
    where p.id = p_followee and p.status = 'approved' and coalesce((d.privacy ->> 'allowFollowers')::boolean, true)
  )
$$;
revoke all on function descip_private.can_follow(uuid) from public, anon, authenticated, service_role;
grant execute on function descip_private.can_follow(uuid) to authenticated;

create policy user_follows_read_self on public.user_follows for select to authenticated
  using ((select auth.jwt() -> 'is_anonymous') = 'false'::jsonb and follower_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'));
create policy user_follows_insert_self on public.user_follows for insert to authenticated
  with check ((select auth.jwt() -> 'is_anonymous') = 'false'::jsonb and follower_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved')
    and descip_private.can_follow(followee_id));
create policy user_follows_delete_self on public.user_follows for delete to authenticated
  using ((select auth.jwt() -> 'is_anonymous') = 'false'::jsonb and follower_id = (select auth.uid()));

create function descip_private.limit_follows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.user_follows f where f.follower_id = new.follower_id) >= 2000 then
    raise exception 'Follow limit reached' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function descip_private.limit_follows() from public, anon, authenticated, service_role;
create trigger user_follows_limit before insert on public.user_follows for each row execute function descip_private.limit_follows();

-- Follower counts only (never who follows whom), for profile cards.
create function descip_private.follower_counts(p_user_ids uuid[])
returns table (user_id uuid, followers bigint)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_approved_member();
  if p_user_ids is null or cardinality(p_user_ids) > 200 then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  return query
    select u.id, (select count(*) from public.user_follows f where f.followee_id = u.id)
    from unnest(p_user_ids) as u(id);
end;
$$;
create function public.follower_counts(p_user_ids uuid[]) returns table (user_id uuid, followers bigint)
language sql security invoker set search_path = '' begin atomic
  select c.user_id, c.followers from descip_private.follower_counts(p_user_ids) as c; end;
do $$
declare f text;
begin
  foreach f in array array['descip_private.follower_counts(uuid[])', 'public.follower_counts(uuid[])'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
