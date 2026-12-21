-- QA07-R01 (Owner approved 2026-12-20, scope CP01/CP02/CP04 of the QA07-R01 brief).
-- Additive and backward-compatible: new functions, one nullable column, widened checks, extra storage policies.
-- Existing functions keep their signatures. No existing row is changed. Rollback: supabase/rollback/20261220060205_descip_qa07r01_admin_completion_rollback.sql. Applied hosted 2026-12-20 as 20261220060205.
begin;

-- ============================================================ CP01 shared helpers
-- Audit detail (reason, short before/after). Nullable; old rows unchanged. Never credentials or private data.
alter table descip_private.owner_audit_log add column if not exists detail jsonb
  check (detail is null or (jsonb_typeof(detail) = 'object' and length(detail::text) <= 4000));

create function descip_private.r01_require_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  perform descip_private.require_approved_member();
  if not descip_private.is_owner(v) then raise exception 'owner_only' using errcode = '42501'; end if;
  return v;
end $$;

create function descip_private.r01_reason(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or length(btrim(p)) < 3 or length(p) > 500 then raise exception 'reason_required' using errcode = '22023'; end if;
  return btrim(p);
end $$;

-- Owner reads the reason/before/after of audit events (additive; the existing page function is unchanged).
create function descip_private.owner_audit_details(p_event_ids bigint[]) returns table (event_id bigint, detail jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform descip_private.r01_require_owner();
  if p_event_ids is null or cardinality(p_event_ids) > 200 then raise exception 'invalid_input' using errcode = '22023'; end if;
  return query select l.event_id, l.detail from descip_private.owner_audit_log l
    where l.event_id = any(p_event_ids) and l.detail is not null;
end $$;

-- ============================================================ CP01 community moderation
-- Reject (pending) or hide/withdraw (any status) with a reason. 'flagged' = not published (existing status set).
create function descip_private.owner_reject_post(p_post_id uuid, p_reason text, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_reason text := descip_private.r01_reason(p_reason); v_old text;
begin
  if p_kind not in ('rejected', 'hidden') then raise exception 'invalid_input' using errcode = '22023'; end if;
  select status into v_old from public.community_posts where id = p_post_id for update;
  if v_old is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.community_posts set status = 'flagged' where id = p_post_id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'community.post.' || p_kind, p_post_id::text, jsonb_build_object('reason', v_reason, 'before', v_old, 'after', 'flagged'));
end $$;

-- Edit the public text of a post. Author, recipe link, photo and the member's private recipe stay untouched.
create function descip_private.owner_edit_post(p_post_id uuid, p_recipe_title text, p_caption text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_title text; v_caption text;
begin
  if p_recipe_title is null or length(btrim(p_recipe_title)) not between 1 and 160 or p_caption is null or length(p_caption) > 1000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select recipe_title, caption into v_title, v_caption from public.community_posts where id = p_post_id for update;
  if v_title is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.community_posts set recipe_title = btrim(p_recipe_title), caption = p_caption where id = p_post_id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'community.post.edited', p_post_id::text, jsonb_build_object(
      'before', jsonb_build_object('title', left(v_title, 160), 'caption', left(v_caption, 300)),
      'after', jsonb_build_object('title', left(btrim(p_recipe_title), 160), 'caption', left(p_caption, 300))));
end $$;

create function descip_private.owner_delete_post(p_post_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_reason text := descip_private.r01_reason(p_reason); v_title text;
begin
  select recipe_title into v_title from public.community_posts where id = p_post_id for update;
  if v_title is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  -- Likes, comments and reports go with the post (existing cascades). The photo file stays the author's own upload.
  delete from public.community_posts where id = p_post_id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'community.post.deleted', p_post_id::text, jsonb_build_object('reason', v_reason, 'title', left(v_title, 160)));
end $$;

create function descip_private.owner_delete_comment(p_comment_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_reason text := descip_private.r01_reason(p_reason); v_post uuid;
begin
  select post_id into v_post from public.community_comments where id = p_comment_id for update;
  if v_post is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  delete from public.community_comments where id = p_comment_id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'community.comment.deleted', p_comment_id::text, jsonb_build_object('reason', v_reason, 'post', v_post::text));
end $$;

-- Community recipes (shared copies). The member's own private recipe is a separate row and is never touched.
create function descip_private.owner_reject_community_recipe(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_reason text := descip_private.r01_reason(p_reason); v_old text;
begin
  select status into v_old from public.community_recipes where id = p_id for update;
  if v_old is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.community_recipes set status = 'rejected', updated_at = clock_timestamp() where id = p_id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'community.recipe.rejected', p_id::text, jsonb_build_object('reason', v_reason, 'before', v_old, 'after', 'rejected'));
end $$;

create function descip_private.owner_delete_community_recipe(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_reason text := descip_private.r01_reason(p_reason); v_title text;
begin
  select coalesce(body ->> 'titleId', '') into v_title from public.community_recipes where id = p_id for update;
  if v_title is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  delete from public.community_recipes where id = p_id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'community.recipe.deleted', p_id::text, jsonb_build_object('reason', v_reason, 'title', left(v_title, 160)));
end $$;

-- ============================================================ CP01 member management
-- Owner deletes a MEMBER account. Owners are never a target; the actor cannot target self.
-- Confirmations: the member's exact email and a reason. Community photo files must be gone from Storage
-- first (the Owner removes them through the Storage API, allowed by descip_media_owner_member_delete).
create function descip_private.owner_delete_member(p_user_id uuid, p_confirm_email text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_reason text := descip_private.r01_reason(p_reason);
        v_role text; v_email text;
begin
  if p_user_id is null or p_user_id = v_actor then raise exception 'cannot_delete_self' using errcode = '42501'; end if;
  select p.role into v_role from public.profiles p where p.id = p_user_id for update;
  if v_role is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_role <> 'member' then raise exception 'owner_protected' using errcode = '42501'; end if;
  select u.email into v_email from auth.users u where u.id = p_user_id;
  if v_email is null or lower(v_email) <> lower(btrim(coalesce(p_confirm_email, ''))) then
    raise exception 'confirm_required' using errcode = '22023';
  end if;
  if exists (select 1 from public.media_assets m join storage.objects o on o.bucket_id = 'descip-media' and o.name = m.object_path
             where m.owner_id = p_user_id and m.scope = 'community') then
    raise exception 'media_remaining' using errcode = '55000';
  end if;
  -- Audit keeps only the bare UUID and the reason (no email or name).
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'member.deleted', p_user_id::text, jsonb_build_object('reason', v_reason));
  -- Cascades remove the profile and every row keyed on it (same path as delete_own_account).
  delete from auth.users where id = p_user_id;
  return jsonb_build_object('deleted', true);
end $$;

-- The Owner may remove a MEMBER's community photo files (needed before deleting that member). Read access is unchanged.
create function descip_private.is_member_community_object(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.media_assets m join public.profiles p on p.id = m.owner_id
                 where m.object_path = p_name and m.scope = 'community' and p.role = 'member');
$$;
revoke all on function descip_private.is_member_community_object(text) from public, anon, authenticated, service_role;
grant execute on function descip_private.is_member_community_object(text) to authenticated;
create policy descip_media_owner_member_delete on storage.objects for delete to authenticated
  using (bucket_id = 'descip-media' and name not like 'library/%'
    and descip_private.current_member_approved() and descip_private.is_owner((select auth.uid()))
    and descip_private.is_member_community_object(name));

-- Reactivate a suspended or rejected Member (audited in membership_status_audit as before).
alter table descip_private.membership_status_audit drop constraint membership_status_audit_check1;
alter table descip_private.membership_status_audit add constraint membership_status_audit_check1 check (
  (from_status = 'pending' and to_status in ('approved', 'rejected'))
  or (from_status = 'approved' and to_status = 'suspended')
  or (from_status in ('suspended', 'rejected') and to_status = 'approved')
);
create or replace function descip_private.owner_set_membership_status(p_user_id uuid, p_expected_status text, p_new_status text)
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
    or (p_expected_status in ('suspended', 'rejected') and p_new_status = 'approved')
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

-- ============================================================ CP02 taxonomy labels (+ CP04-B settings rule)
-- Same function, same signature. Old documents still pass; the stored values (canonical IDs) are untouched.
create or replace function descip_private.validate_app_document(p_key text, p_body jsonb)
returns void language plpgsql immutable security invoker set search_path = '' as $$
declare v_item jsonb; v_group text;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'object' then
    raise exception 'Invalid document' using errcode = '22023';
  end if;
  if p_key = 'owner_settings' then
    if octet_length(p_body::text) > 65536
      or jsonb_typeof(p_body -> 'aiEnabled') is distinct from 'boolean'
      or (p_body ->> 'communityPublishMode') not in ('direct', 'moderation')
      -- QA07-R01 CP04-B: the Owner may turn automatic approval on later (it stays off now). It only
      -- applies to new sign-ups after the switch, after email confirmation (descip_private.registration_*).
      or jsonb_typeof(p_body -> 'registrationAutoApprove') is distinct from 'boolean'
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
    -- QA07-R01 CP02: no duplicate stored values per group, and optional bilingual labels keyed by stored value.
    for v_group in select unnest(array['categories', 'cuisines', 'countries']) loop
      if exists (select 1 from jsonb_array_elements(p_body -> v_group) e where jsonb_typeof(e) <> 'string' or length(btrim(e #>> '{}')) not between 1 and 80)
        or (select count(*) from jsonb_array_elements_text(p_body -> v_group)) <> (select count(distinct lower(btrim(x))) from jsonb_array_elements_text(p_body -> v_group) x) then
        raise exception 'Invalid categories config' using errcode = '22023';
      end if;
    end loop;
    if p_body ? 'labels' then
      if jsonb_typeof(p_body -> 'labels') <> 'object' or exists (select 1 from jsonb_object_keys(p_body -> 'labels') k where k not in ('categories', 'cuisines', 'countries')) then
        raise exception 'Invalid categories labels' using errcode = '22023';
      end if;
      for v_group in select jsonb_object_keys(p_body -> 'labels') loop
        if jsonb_typeof(p_body -> 'labels' -> v_group) <> 'object' then raise exception 'Invalid categories labels' using errcode = '22023'; end if;
        for v_item in select value from jsonb_each(p_body -> 'labels' -> v_group) loop
          if jsonb_typeof(v_item) <> 'object' or (v_item - array['id', 'en']) <> '{}'::jsonb
            or jsonb_typeof(v_item -> 'id') <> 'string' or jsonb_typeof(v_item -> 'en') <> 'string'
            or length(btrim(v_item ->> 'id')) not between 1 and 80 or length(btrim(v_item ->> 'en')) not between 1 and 80 then
            raise exception 'Invalid categories labels' using errcode = '22023';
          end if;
        end loop;
      end loop;
    end if;
  elsif p_key = 'catalog_checkpoints' then
    if octet_length(p_body::text) > 524288 then
      raise exception 'Invalid checkpoints' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown document' using errcode = '22023';
  end if;
end;
$$;

-- ============================================================ CP04-A private recipe limit (server-side)
-- Uses the Owner setting maxPersonalRecipesPerMember; 250 only when the Owner never saved settings (existing default).
-- New rows only: editing or deleting existing recipes is never limited, and lowering the limit deletes nothing.
-- A per-member transaction lock makes concurrent inserts count one after another.
create function descip_private.enforce_personal_recipe_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_limit integer; v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('descip.personal_recipes:' || new.user_id::text, 0));
  select (d.body ->> 'maxPersonalRecipesPerMember')::integer into v_limit
    from descip_private.app_documents d where d.doc_key = 'owner_settings';
  v_limit := coalesce(v_limit, 250);
  select count(*) into v_count from public.personal_recipes r where r.user_id = new.user_id;
  if v_count >= v_limit then
    raise exception 'personal_recipe_limit' using errcode = '54000', hint = 'Batas resep pribadi Anda telah tercapai.';
  end if;
  return new;
end $$;
revoke all on function descip_private.enforce_personal_recipe_limit() from public, anon, authenticated, service_role;
create trigger personal_recipes_limit before insert on public.personal_recipes
  for each row execute function descip_private.enforce_personal_recipe_limit();

-- ============================================================ CP04-B automatic approval (stays OFF)
-- Only sign-ups created after the Owner switches it on, only after email confirmation, only role member,
-- never the existing queue. Switching on/off is audited. Never blocks Auth: errors are swallowed.
create table descip_private.registration_policy (
  id boolean primary key default true check (id),
  auto_approve_since timestamptz
);
alter table descip_private.registration_policy enable row level security;
revoke all on table descip_private.registration_policy from public, anon, authenticated, service_role;
insert into descip_private.registration_policy (id, auto_approve_since) values (true, null);

create function descip_private.registration_policy_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_new boolean := coalesce((new.body ->> 'registrationAutoApprove')::boolean, false);
        v_old boolean := case when tg_op = 'UPDATE' then coalesce((old.body ->> 'registrationAutoApprove')::boolean, false) else false end;
begin
  if new.doc_key <> 'owner_settings' or v_new = v_old then return new; end if;
  update descip_private.registration_policy set auto_approve_since = case when v_new then clock_timestamp() else null end where id;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (new.updated_by, 'settings.registration_auto_approve.' || case when v_new then 'on' else 'off' end, 'owner_settings',
            jsonb_build_object('before', v_old, 'after', v_new));
  return new;
end $$;
revoke all on function descip_private.registration_policy_follow() from public, anon, authenticated, service_role;
create trigger app_documents_registration_policy after insert or update on descip_private.app_documents
  for each row execute function descip_private.registration_policy_follow();

create function descip_private.registration_auto_approve() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_since timestamptz;
begin
  begin
    if new.email_confirmed_at is null or (tg_op = 'UPDATE' and old.email_confirmed_at is not null) then return new; end if;
    select auto_approve_since into v_since from descip_private.registration_policy where id;
    if v_since is null or new.created_at < v_since then return new; end if;
    update public.profiles set status = 'approved' where id = new.id and role = 'member' and status = 'pending';
    if found then
      insert into descip_private.owner_audit_log (actor_id, action, target, detail)
        values (new.id, 'member.auto_approved', new.id::text, jsonb_build_object('policy_since', v_since));
    end if;
  exception when others then
    return new; -- never block sign-up or email confirmation
  end;
  return new;
end $$;
revoke all on function descip_private.registration_auto_approve() from public, anon, authenticated, service_role;
create trigger descip_registration_auto_approve after insert or update of email_confirmed_at on auth.users
  for each row execute function descip_private.registration_auto_approve();

-- ============================================================ CP04-C media rename / replace / in-use protection
-- Library media referenced by a recipe edit (descip-media:<path>) is "in use".
create function descip_private.library_media_in_use(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path like 'library/%' and exists (
    select 1 from descip_private.catalog_recipe_edits e where strpos(e.body::text, 'descip-media:' || p_path) > 0);
$$;
revoke all on function descip_private.library_media_in_use(text) from public, anon, authenticated, service_role;
grant execute on function descip_private.library_media_in_use(text) to authenticated;

create function descip_private.owner_media_rename(p_object_path text, p_title text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_old text;
begin
  if p_title is null or length(btrim(p_title)) not between 1 and 120 then raise exception 'invalid_input' using errcode = '22023'; end if;
  select title into v_old from public.media_assets where object_path = p_object_path and scope = 'library' for update;
  if v_old is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.media_assets set title = btrim(p_title) where object_path = p_object_path;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'media.renamed', p_object_path, jsonb_build_object('before', left(v_old, 120), 'after', left(btrim(p_title), 120)));
end $$;

-- Replace keeps the same object path, so every recipe reference stays valid. The size is recorded (with the
-- library quota checked) before the file is overwritten; the client puts the old size back if the upload fails.
create function descip_private.owner_media_replace(p_object_path text, p_new_size_kb integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.r01_require_owner(); v_old integer; v_total bigint;
begin
  if p_new_size_kb is null or p_new_size_kb not between 1 and 2048 then raise exception 'invalid_input' using errcode = '22023'; end if;
  select size_kb into v_old from public.media_assets where object_path = p_object_path and scope = 'library' for update;
  if v_old is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select coalesce(sum(size_kb), 0) into v_total from public.media_assets where scope = 'library';
  if v_total - v_old + p_new_size_kb > 400 * 1024 then raise exception 'Media library quota reached' using errcode = '54000'; end if;
  update public.media_assets set size_kb = p_new_size_kb where object_path = p_object_path;
  insert into descip_private.owner_audit_log (actor_id, action, target, detail)
    values (v_actor, 'media.replaced', p_object_path, jsonb_build_object('before_kb', v_old, 'after_kb', p_new_size_kb));
  return v_old;
end $$;

-- Overwrite (upsert) of an existing library object by an Owner: needs INSERT and UPDATE on storage.objects.
create policy descip_media_library_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'descip-media' and name like 'library/%' and descip_private.current_member_approved()
    and descip_private.is_owner((select auth.uid()))
    and exists (select 1 from public.media_assets m where m.object_path = name and m.scope = 'library'));
create policy descip_media_library_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'descip-media' and name like 'library/%' and descip_private.current_member_approved()
    and descip_private.is_owner((select auth.uid())))
  with check (bucket_id = 'descip-media' and name like 'library/%' and descip_private.current_member_approved()
    and descip_private.is_owner((select auth.uid()))
    and exists (select 1 from public.media_assets m where m.object_path = name and m.scope = 'library'));

-- In-use library files cannot be deleted (same rule otherwise).
drop policy descip_media_delete on storage.objects;
create policy descip_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'descip-media' and descip_private.current_member_approved() and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (name like 'library/%' and descip_private.is_owner((select auth.uid())) and not descip_private.library_media_in_use(name))));

-- The quota row goes only once the file is really gone (a refused Storage delete can no longer orphan a file).
create or replace function descip_private.media_release(p_object_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := descip_private.require_approved_member();
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'descip-media' and o.name = p_object_path) then
    raise exception 'media_still_stored' using errcode = '55000';
  end if;
  delete from public.media_assets m
    where m.object_path = p_object_path
      and (m.owner_id = v_user or (m.scope = 'library' and descip_private.is_owner(v_user)));
  if not found then
    raise exception 'Unknown media' using errcode = '22023';
  end if;
end;
$$;


-- ============================================================ wrappers and grants
create function public.owner_audit_details(p_event_ids bigint[]) returns table (event_id bigint, detail jsonb)
language sql stable security invoker set search_path = '' begin atomic select * from descip_private.owner_audit_details(p_event_ids); end;
create function public.owner_reject_post(p_post_id uuid, p_reason text, p_kind text default 'rejected') returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_reject_post(p_post_id, p_reason, p_kind); end;
create function public.owner_edit_post(p_post_id uuid, p_recipe_title text, p_caption text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_edit_post(p_post_id, p_recipe_title, p_caption); end;
create function public.owner_delete_post(p_post_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_delete_post(p_post_id, p_reason); end;
create function public.owner_delete_comment(p_comment_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_delete_comment(p_comment_id, p_reason); end;
create function public.owner_delete_member(p_user_id uuid, p_confirm_email text, p_reason text) returns jsonb
language sql security invoker set search_path = '' begin atomic select descip_private.owner_delete_member(p_user_id, p_confirm_email, p_reason); end;
create function public.owner_reject_community_recipe(p_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_reject_community_recipe(p_id, p_reason); end;
create function public.owner_delete_community_recipe(p_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_delete_community_recipe(p_id, p_reason); end;
create function public.owner_media_rename(p_object_path text, p_title text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_media_rename(p_object_path, p_title); end;
create function public.owner_media_replace(p_object_path text, p_new_size_kb integer) returns integer
language sql security invoker set search_path = '' begin atomic select descip_private.owner_media_replace(p_object_path, p_new_size_kb); end;

do $$
declare f text;
begin
  foreach f in array array[
    'descip_private.r01_require_owner()', 'descip_private.r01_reason(text)', 'descip_private.owner_audit_details(bigint[])',
    'descip_private.owner_reject_post(uuid, text, text)', 'descip_private.owner_edit_post(uuid, text, text)',
    'descip_private.owner_delete_post(uuid, text)', 'descip_private.owner_delete_comment(uuid, text)',
    'descip_private.owner_delete_member(uuid, text, text)',
    'public.owner_audit_details(bigint[])', 'public.owner_reject_post(uuid, text, text)', 'public.owner_edit_post(uuid, text, text)',
    'public.owner_delete_post(uuid, text)', 'public.owner_delete_comment(uuid, text)', 'public.owner_delete_member(uuid, text, text)'
    , 'descip_private.owner_reject_community_recipe(uuid, text)', 'descip_private.owner_delete_community_recipe(uuid, text)'
    , 'public.owner_reject_community_recipe(uuid, text)', 'public.owner_delete_community_recipe(uuid, text)'
    , 'descip_private.owner_media_rename(text, text)', 'descip_private.owner_media_replace(text, integer)'
    , 'public.owner_media_rename(text, text)', 'public.owner_media_replace(text, integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
