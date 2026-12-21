-- Keep the existing self-only profile RLS. The Owner sees a narrow queue via
-- approved RPCs, not through broader policies or direct table grants.
create index descip_member_queue_status_id
  on public.profiles (status, id) where role = 'member';

create table descip_private.membership_status_audit (
  event_id bigint generated always as identity primary key,
  actor_id uuid not null,
  target_id uuid not null,
  from_status text not null,
  to_status text not null,
  occurred_at timestamptz not null default clock_timestamp(),
  check (actor_id <> target_id),
  check (
    (from_status = 'pending' and to_status in ('approved', 'rejected'))
    or (from_status = 'approved' and to_status = 'suspended')
  )
);
alter table descip_private.membership_status_audit enable row level security;
revoke all on table descip_private.membership_status_audit from public, anon, authenticated, service_role;
revoke all on sequence descip_private.membership_status_audit_event_id_seq
  from public, anon, authenticated, service_role;

create function descip_private.reject_membership_audit_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Membership status audit is append-only' using errcode = '55000';
end;
$$;
revoke all on function descip_private.reject_membership_audit_mutation()
  from public, anon, authenticated, service_role;

create trigger descip_membership_status_audit_append_only
before update or delete or truncate on descip_private.membership_status_audit
for each statement execute function descip_private.reject_membership_audit_mutation();

-- Called only by the two private privileged routines, never by browser roles.
-- Lock the actor row for this transaction so a decision and concurrent
-- revocation are ordered, rather than authorizing from a stale JWT role.
create function descip_private.require_membership_owner()
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_actor_id uuid;
begin
  if (v_claims ->> 'role') is distinct from 'authenticated'
    or (v_claims -> 'is_anonymous') is distinct from 'false'::jsonb then
    raise exception 'Approved Owner required' using errcode = '42501';
  end if;

  v_actor_id := auth.uid();
  if v_actor_id is null or (v_claims ->> 'sub') is distinct from v_actor_id::text then
    raise exception 'Approved Owner required' using errcode = '42501';
  end if;

  perform 1 from public.profiles as p
  where p.id = v_actor_id and p.role = 'owner' and p.status = 'approved'
  for share;
  if not found then
    raise exception 'Approved Owner required' using errcode = '42501';
  end if;
  return v_actor_id;
end;
$$;
revoke all on function descip_private.require_membership_owner()
  from public, anon, authenticated, service_role;

create function descip_private.owner_membership_queue(p_queue_status text, p_page_size integer, p_after_user_id uuid)
returns table (user_id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform descip_private.require_membership_owner();
  if p_queue_status is null or p_queue_status not in ('pending', 'approved')
    or p_page_size is null or p_page_size not between 1 and 50 then
    raise exception 'Invalid membership queue options' using errcode = '22023';
  end if;

  return query
    select p.id, p.status
    from public.profiles as p
    where p.role = 'member' and p.status = p_queue_status and
      (p_after_user_id is null or p.id > p_after_user_id)
    order by p.id
    limit p_page_size;
end;
$$;
revoke all on function descip_private.owner_membership_queue(text, integer, uuid)
  from public, anon, authenticated, service_role;

create function descip_private.owner_set_membership_status(p_user_id uuid, p_expected_status text, p_new_status text)
returns table (user_id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := descip_private.require_membership_owner();
  v_current_status text;
begin
  if p_user_id is null or p_user_id = v_actor_id then
    raise exception 'Membership target is not eligible' using errcode = '42501';
  end if;

  if p_expected_status is null or p_new_status is null or not (
    (p_expected_status = 'pending' and p_new_status in ('approved', 'rejected'))
    or (p_expected_status = 'approved' and p_new_status = 'suspended')
  ) then
    raise exception 'Membership transition is not allowed' using errcode = '22023';
  end if;

  select p.status into v_current_status
  from public.profiles as p
  where p.id = p_user_id and p.role = 'member'
  for update;
  if not found then
    raise exception 'Membership target is not eligible' using errcode = '42501';
  end if;
  if v_current_status is distinct from p_expected_status then
    raise exception 'Membership status changed; refresh the queue' using errcode = '40001';
  end if;

  update public.profiles as p set status = p_new_status where p.id = p_user_id;
  insert into descip_private.membership_status_audit (actor_id, target_id, from_status, to_status)
  values (v_actor_id, p_user_id, v_current_status, p_new_status);

  return query select p_user_id, p_new_status;
end;
$$;
revoke all on function descip_private.owner_set_membership_status(uuid, text, text)
  from public, anon, authenticated, service_role;

-- Pre-bound SQL bodies call only the approved private routines. Grant EXECUTE
-- on those routines, not USAGE on the private schema; no public definer RPC.
create function public.owner_membership_queue(
  p_queue_status text default 'pending',
  p_page_size integer default 25,
  p_after_user_id uuid default null
)
returns table (user_id uuid, status text)
language sql
security invoker
set search_path = ''
begin atomic
  select q.user_id, q.status
  from descip_private.owner_membership_queue(p_queue_status, p_page_size, p_after_user_id) as q
  order by q.user_id;
end;

create function public.owner_set_membership_status(p_user_id uuid, p_expected_status text, p_new_status text)
returns table (user_id uuid, status text)
language sql
security invoker
set search_path = ''
begin atomic
  select m.user_id, m.status
  from descip_private.owner_set_membership_status(p_user_id, p_expected_status, p_new_status) as m;
end;

revoke all on function public.owner_membership_queue(text, integer, uuid),
  public.owner_set_membership_status(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.owner_membership_queue(text, integer, uuid),
  public.owner_set_membership_status(uuid, text, text) to authenticated;
grant execute on function descip_private.owner_membership_queue(text, integer, uuid),
  descip_private.owner_set_membership_status(uuid, text, text) to authenticated;
