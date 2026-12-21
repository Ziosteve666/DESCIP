-- Rollback for 20261220060205_descip_qa07r01_admin_completion.sql (QA07-R01, applied hosted 2026-12-20).
-- Keeps every existing row: audit rows (and their new detail column), profiles, recipes, media rows stay.
-- Restores the exact pre-migration definitions read from the hosted project on 2026-12-20.
-- Constraint is restored NOT VALID so reactivation audit rows written meanwhile are kept.
begin;

-- wrappers
drop function if exists public.owner_audit_details(bigint[]);
drop function if exists public.owner_reject_post(uuid, text, text);
drop function if exists public.owner_edit_post(uuid, text, text);
drop function if exists public.owner_delete_post(uuid, text);
drop function if exists public.owner_delete_comment(uuid, text);
drop function if exists public.owner_delete_member(uuid, text, text);
drop function if exists public.owner_reject_community_recipe(uuid, text);
drop function if exists public.owner_delete_community_recipe(uuid, text);
drop function if exists public.owner_media_rename(text, text);
drop function if exists public.owner_media_replace(text, integer);

-- triggers
drop trigger if exists personal_recipes_limit on public.personal_recipes;
drop trigger if exists app_documents_registration_policy on descip_private.app_documents;
drop trigger if exists descip_registration_auto_approve on auth.users;

-- storage policies (new ones), then the original delete policy
drop policy if exists descip_media_owner_member_delete on storage.objects;
drop policy if exists descip_media_library_owner_insert on storage.objects;
drop policy if exists descip_media_library_owner_update on storage.objects;
drop policy if exists descip_media_delete on storage.objects;
create policy descip_media_delete on storage.objects for delete to authenticated
  using ((bucket_id = 'descip-media'::text) and descip_private.current_member_approved() and (
    ((storage.foldername(name))[1] = ((select auth.uid() as uid))::text)
    or ((name ~~ 'library/%'::text) and descip_private.is_owner((select auth.uid() as uid)))));

-- original media_release
create or replace function descip_private.media_release(p_object_path text)
 returns void language plpgsql security definer set search_path to '' as $function$
declare v_user uuid := descip_private.require_approved_member();
begin
  delete from public.media_assets m
    where m.object_path = p_object_path
      and (m.owner_id = v_user or (m.scope = 'library' and descip_private.is_owner(v_user)));
  if not found then
    raise exception 'Unknown media' using errcode = '22023';
  end if;
  -- The client removes the object through the Storage API first (storage keeps the file
  -- and its row in step); this only drops the quota row.
end;
$function$;

-- original owner_set_membership_status
create or replace function descip_private.owner_set_membership_status(p_user_id uuid, p_expected_status text, p_new_status text)
 returns table(user_id uuid, status text) language plpgsql security definer set search_path to '' as $function$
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
$function$;

alter table descip_private.membership_status_audit drop constraint membership_status_audit_check1;
alter table descip_private.membership_status_audit add constraint membership_status_audit_check1 check (
  ((from_status = 'pending'::text) and (to_status = any (array['approved'::text, 'rejected'::text])))
  or ((from_status = 'approved'::text) and (to_status = 'suspended'::text))) not valid;

-- original validate_app_document (auto-approval forced false again). A saved owner_settings row with
-- registrationAutoApprove=true would then fail its next save: set it to false in the app before rollback.
create or replace function descip_private.validate_app_document(p_key text, p_body jsonb)
 returns void language plpgsql immutable set search_path to '' as $function$
declare v_item jsonb;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object' then
    raise exception 'Invalid document' using errcode = '22023';
  end if;
  if p_key = 'owner_settings' then
    if octet_length(p_body::text) > 65536
      or jsonb_typeof(p_body -> 'aiEnabled') is distinct from 'boolean'
      or (p_body ->> 'communityPublishMode') not in ('direct', 'moderation')
      -- Owner rule: self-registration always waits for Owner approval.
      or (p_body -> 'registrationAutoApprove') is distinct from 'false'::jsonb
      or jsonb_typeof(p_body -> 'maxPersonalRecipesPerMember') is distinct from 'number'
      or (p_body ->> 'maxPersonalRecipesPerMember')::numeric not between 10 and 5000
      or length(coalesce(p_body ->> 'maintenanceBanner', '')) > 300
      or jsonb_typeof(coalesce(p_body -> 'aiProviders', '[]'::jsonb)) <> 'array' then
      raise exception 'Invalid owner settings' using errcode = '22023';
    end if;
    -- Provider slots carry a display mask only, never a real credential.
    for v_item in select value from jsonb_array_elements(coalesce(p_body -> 'aiProviders', '[]'::jsonb)) loop
      if coalesce(v_item ->> 'maskedCredential', '') <> ''
        and ((v_item ->> 'maskedCredential') !~ '[*•]' or length(v_item ->> 'maskedCredential') > 32
          or (v_item ->> 'maskedCredential') ~ '[A-Za-z0-9_-]{9,}') then
        raise exception 'Provider credential must be masked' using errcode = '22023';
      end if;
    end loop;
  elsif p_key = 'categories_config' then
    if octet_length(p_body::text) > 32768
      or jsonb_typeof(p_body -> 'categories') <> 'array' or jsonb_typeof(p_body -> 'cuisines') <> 'array'
      or jsonb_typeof(p_body -> 'countries') <> 'array'
      or jsonb_array_length(p_body -> 'categories') > 100 or jsonb_array_length(p_body -> 'cuisines') > 200
      or jsonb_array_length(p_body -> 'countries') > 250 then
      raise exception 'Invalid categories config' using errcode = '22023';
    end if;
  elsif p_key = 'catalog_checkpoints' then
    if octet_length(p_body::text) > 524288 then
      raise exception 'Invalid checkpoints' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown document' using errcode = '22023';
  end if;
end;
$function$;

-- new private functions and the policy table (holds no user data)
drop function if exists descip_private.owner_audit_details(bigint[]);
drop function if exists descip_private.owner_reject_post(uuid, text, text);
drop function if exists descip_private.owner_edit_post(uuid, text, text);
drop function if exists descip_private.owner_delete_post(uuid, text);
drop function if exists descip_private.owner_delete_comment(uuid, text);
drop function if exists descip_private.owner_delete_member(uuid, text, text);
drop function if exists descip_private.owner_reject_community_recipe(uuid, text);
drop function if exists descip_private.owner_delete_community_recipe(uuid, text);
drop function if exists descip_private.owner_media_rename(text, text);
drop function if exists descip_private.owner_media_replace(text, integer);
drop function if exists descip_private.enforce_personal_recipe_limit();
drop function if exists descip_private.registration_policy_follow();
drop function if exists descip_private.registration_auto_approve();
drop function if exists descip_private.library_media_in_use(text);
drop function if exists descip_private.is_member_community_object(text);
drop function if exists descip_private.r01_reason(text);
drop function if exists descip_private.r01_require_owner();
drop table if exists descip_private.registration_policy;
-- owner_audit_log.detail is kept on purpose (nullable, holds audit history). Old code ignores it.

commit;
