-- Owner-only Member Management directory: identify pending applicants by email and
-- display name. Members never see other members; the browser never reads auth.users.
create function descip_private.owner_member_directory(p_page_size integer, p_after_user_id uuid)
returns table (user_id uuid, email text, display_name text, status text, joined_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform descip_private.require_membership_owner();
  if p_page_size is null or p_page_size not between 1 and 50 then
    raise exception 'Invalid directory page size' using errcode = '22023';
  end if;
  return query
    select p.id, u.email::text, coalesce(d.display_name, ''), p.status, u.created_at
    from public.profiles as p
    join auth.users as u on u.id = p.id
    left join public.profile_details as d on d.user_id = p.id
    where p.role = 'member' and (p_after_user_id is null or p.id > p_after_user_id)
    order by p.id
    limit p_page_size;
end;
$$;
revoke all on function descip_private.owner_member_directory(integer, uuid) from public, anon, authenticated, service_role;

create function public.owner_member_directory(p_page_size integer default 25, p_after_user_id uuid default null)
returns table (user_id uuid, email text, display_name text, status text, joined_at timestamptz)
language sql
security invoker
set search_path = ''
begin atomic
  select m.user_id, m.email, m.display_name, m.status, m.joined_at
  from descip_private.owner_member_directory(p_page_size, p_after_user_id) as m
  order by m.user_id;
end;
revoke all on function public.owner_member_directory(integer, uuid) from public, anon, authenticated, service_role;
grant execute on function public.owner_member_directory(integer, uuid) to authenticated;
grant execute on function descip_private.owner_member_directory(integer, uuid) to authenticated;
