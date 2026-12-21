-- QA04 / QA-028: a signed-in person deletes their own account for real (Owner approved 1A; applied hosted 20261219171350).
-- The app removes own community photos through the Storage API first, then calls public.delete_own_account('HAPUS AKUN').
-- Deleting auth.users cascades to profiles and every table keyed on profiles. Audit tables keep only the bare UUID.
-- Rollback: drop function public.delete_own_account(text); drop function descip_private.delete_own_account(text);
create function descip_private.delete_own_account(p_confirm text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_heir uuid;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if p_confirm is distinct from 'HAPUS AKUN' then
    raise exception 'confirm_required' using errcode = '22023';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_uid for update;
  if v_role is null then
    raise exception 'no_profile' using errcode = 'P0002';
  end if;
  -- Own community photos must already be gone from Storage, so no file is left without a row.
  if exists (select 1 from public.media_assets m where m.owner_id = v_uid and m.scope = 'community') then
    raise exception 'media_remaining' using errcode = '55000';
  end if;
  if v_role = 'owner' then
    select p.id into v_heir from public.profiles p
      where p.role = 'owner' and p.status = 'approved' and p.id <> v_uid order by p.id limit 1;
    if v_heir is null then
      raise exception 'last_owner' using errcode = '55000';
    end if;
    -- Shared library files stay in the app: hand them to another Owner.
    update public.media_assets set owner_id = v_heir where owner_id = v_uid and scope = 'library';
  end if;
  insert into descip_private.owner_audit_log (actor_id, action, target)
    values (v_uid, 'account.self_delete', v_uid::text);
  delete from auth.users where id = v_uid;
  return jsonb_build_object('deleted', true);
end $$;

create function public.delete_own_account(p_confirm text) returns jsonb
language sql security invoker set search_path = '' begin atomic select descip_private.delete_own_account(p_confirm); end;

do $$
declare f text;
begin
  foreach f in array array['descip_private.delete_own_account(text)', 'public.delete_own_account(text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
