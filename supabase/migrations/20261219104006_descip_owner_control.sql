-- Owner Control Panel backend: app settings, category config, catalog edits,
-- image-review checkpoints, Owner audit log and AI usage log.
-- AI stays OFF by default: no settings row means every client uses aiEnabled=false.

-- Approved, non-anonymous member check shared by the member-facing RPCs below.
create function descip_private.require_approved_member()
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_actor_id uuid := auth.uid();
begin
  if (v_claims ->> 'role') is distinct from 'authenticated'
    or (v_claims -> 'is_anonymous') is distinct from 'false'::jsonb
    or v_actor_id is null or (v_claims ->> 'sub') is distinct from v_actor_id::text then
    raise exception 'Approved member required' using errcode = '42501';
  end if;
  perform 1 from public.profiles as p where p.id = v_actor_id and p.status = 'approved' for share;
  if not found then
    raise exception 'Approved member required' using errcode = '42501';
  end if;
  return v_actor_id;
end;
$$;
revoke all on function descip_private.require_approved_member() from public, anon, authenticated, service_role;

create function descip_private.is_owner(p_user_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.profiles as p where p.id = p_user_id and p.role = 'owner' and p.status = 'approved')
$$;
revoke all on function descip_private.is_owner(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- audit log
create table descip_private.owner_audit_log (
  event_id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null check (action ~ '^[a-z][a-z0-9_.:-]{0,63}$'),
  target text not null check (length(target) <= 500),
  occurred_at timestamptz not null default clock_timestamp()
);
create index owner_audit_log_actor_time on descip_private.owner_audit_log (actor_id, occurred_at);
alter table descip_private.owner_audit_log enable row level security;
revoke all on table descip_private.owner_audit_log from public, anon, authenticated, service_role;

create function descip_private.reject_owner_log_mutation()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Owner logs are append-only' using errcode = '55000';
end;
$$;
revoke all on function descip_private.reject_owner_log_mutation() from public, anon, authenticated, service_role;
create trigger owner_audit_log_append_only before update or delete on descip_private.owner_audit_log
  for each row execute function descip_private.reject_owner_log_mutation();
create trigger owner_audit_log_no_truncate before truncate on descip_private.owner_audit_log
  for each statement execute function descip_private.reject_owner_log_mutation();

create function descip_private.write_owner_audit(p_actor_id uuid, p_action text, p_target text)
returns void language sql security invoker set search_path = '' as $$
  insert into descip_private.owner_audit_log (actor_id, action, target) values (p_actor_id, p_action, left(coalesce(p_target, ''), 500));
$$;
revoke all on function descip_private.write_owner_audit(uuid, text, text) from public, anon, authenticated, service_role;

-- Membership decisions already have their own audit table; mirror them into the Owner log.
create function descip_private.mirror_membership_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.write_owner_audit(new.actor_id, 'member.status',
    new.target_id::text || ' ' || new.from_status || '->' || new.to_status);
  return new;
end;
$$;
revoke all on function descip_private.mirror_membership_audit() from public, anon, authenticated, service_role;
create trigger membership_status_audit_mirror after insert on descip_private.membership_status_audit
  for each row execute function descip_private.mirror_membership_audit();

-- Client-side Owner actions with no server write of their own (e.g. image probe runs).
create function descip_private.owner_audit_append(p_action text, p_target text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner(); v_id bigint;
begin
  if p_action is null or p_action !~ '^[a-z][a-z0-9_.:-]{0,63}$' or length(coalesce(p_target, '')) > 500 then
    raise exception 'Invalid audit entry' using errcode = '22023';
  end if;
  if (select count(*) from descip_private.owner_audit_log l
      where l.actor_id = v_actor and l.occurred_at > clock_timestamp() - interval '1 hour') >= 600 then
    raise exception 'Audit rate limit' using errcode = '54000';
  end if;
  insert into descip_private.owner_audit_log (actor_id, action, target)
    values (v_actor, 'client.' || p_action, coalesce(p_target, '')) returning event_id into v_id;
  return v_id;
end;
$$;

create function descip_private.owner_audit_log_page(p_before_event_id bigint, p_page_size integer)
returns table (event_id bigint, actor_id uuid, actor_name text, action text, target text, occurred_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_membership_owner();
  if p_page_size is null or p_page_size not between 1 and 200 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select l.event_id, l.actor_id, coalesce(nullif(d.display_name, ''), 'Owner'), l.action, l.target, l.occurred_at
    from descip_private.owner_audit_log as l
    left join public.profile_details as d on d.user_id = l.actor_id
    where p_before_event_id is null or l.event_id < p_before_event_id
    order by l.event_id desc
    limit p_page_size;
end;
$$;

-- ---------------------------------------------------------------- AI usage log
create table descip_private.ai_usage_log (
  event_id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider_id text not null check (provider_id ~ '^[a-z0-9_]{1,32}$'),
  model text not null check (length(model) <= 64),
  feature text not null check (feature in ('recipeCapture', 'recipeGeneration', 'myKitchen', 'completeMyTable')),
  outcome text not null check (outcome in ('success', 'fallback_quota', 'fallback_unavailable')),
  note text not null default '' check (length(note) <= 200),
  occurred_at timestamptz not null default clock_timestamp()
);
create index ai_usage_log_user_time on descip_private.ai_usage_log (user_id, occurred_at);
alter table descip_private.ai_usage_log enable row level security;
revoke all on table descip_private.ai_usage_log from public, anon, authenticated, service_role;
create trigger ai_usage_log_append_only before update on descip_private.ai_usage_log
  for each row execute function descip_private.reject_owner_log_mutation();

create function descip_private.log_ai_usage(p_provider_id text, p_model text, p_feature text, p_outcome text, p_note text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_user uuid := descip_private.require_approved_member(); v_id bigint;
begin
  if (select count(*) from descip_private.ai_usage_log a
      where a.user_id = v_user and a.occurred_at > clock_timestamp() - interval '1 day') >= 300 then
    raise exception 'AI log rate limit' using errcode = '54000';
  end if;
  insert into descip_private.ai_usage_log (user_id, provider_id, model, feature, outcome, note)
    values (v_user, p_provider_id, coalesce(p_model, ''), p_feature, p_outcome, coalesce(p_note, ''))
    returning event_id into v_id;
  return v_id;
end;
$$;

create function descip_private.owner_ai_usage_page(p_before_event_id bigint, p_page_size integer)
returns table (event_id bigint, provider_id text, model text, feature text, outcome text, note text, occurred_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_membership_owner();
  if p_page_size is null or p_page_size not between 1 and 200 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select a.event_id, a.provider_id, a.model, a.feature, a.outcome, a.note, a.occurred_at
    from descip_private.ai_usage_log as a
    where p_before_event_id is null or a.event_id < p_before_event_id
    order by a.event_id desc limit p_page_size;
end;
$$;

-- ---------------------------------------------------------------- app documents
create table descip_private.app_documents (
  doc_key text primary key check (doc_key in ('owner_settings', 'categories_config', 'catalog_checkpoints')),
  body jsonb not null check (jsonb_typeof(body) = 'object'),
  revision integer not null default 1 check (revision >= 1),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table descip_private.app_documents enable row level security;
revoke all on table descip_private.app_documents from public, anon, authenticated, service_role;

create function descip_private.validate_app_document(p_key text, p_body jsonb)
returns void language plpgsql immutable security invoker set search_path = '' as $$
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
$$;
revoke all on function descip_private.validate_app_document(text, jsonb) from public, anon, authenticated, service_role;

-- Members read categories and the member-safe part of settings; the Owner reads everything.
create function descip_private.app_document_get(p_key text)
returns table (body jsonb, revision integer)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := descip_private.require_approved_member(); v_owner boolean;
begin
  v_owner := descip_private.is_owner(v_user);
  if p_key = 'catalog_checkpoints' and not v_owner then
    raise exception 'Approved Owner required' using errcode = '42501';
  end if;
  return query
    select case when d.doc_key = 'owner_settings' and not v_owner then d.body - 'aiProviders' else d.body end, d.revision
    from descip_private.app_documents as d where d.doc_key = p_key;
end;
$$;

create function descip_private.owner_app_document_save(p_key text, p_body jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner(); v_rev integer;
begin
  perform descip_private.validate_app_document(p_key, p_body);
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid revision' using errcode = '22023';
  end if;
  if p_expected_revision = 0 then
    insert into descip_private.app_documents (doc_key, body, updated_by) values (p_key, p_body, v_actor)
      on conflict (doc_key) do nothing returning revision into v_rev;
  else
    update descip_private.app_documents set body = p_body, revision = revision + 1, updated_by = v_actor, updated_at = clock_timestamp()
      where doc_key = p_key and revision = p_expected_revision returning revision into v_rev;
  end if;
  if v_rev is null then
    raise exception 'Document changed elsewhere' using errcode = '40001';
  end if;
  perform descip_private.write_owner_audit(v_actor, 'settings.' || p_key,
    case when p_key = 'owner_settings' then 'AI=' || (p_body ->> 'aiEnabled') || ', Moderation=' || (p_body ->> 'communityPublishMode') else 'revision ' || v_rev end);
  return v_rev;
end;
$$;

-- ---------------------------------------------------------------- catalog edits
-- override: Owner edit of a released catalog recipe (full edited recipe object).
-- hidden: released recipe hidden from members.
-- owner_recipe: new official recipe created in the Owner panel (never a catalog-style ID).
create table descip_private.catalog_recipe_edits (
  recipe_id text primary key check (recipe_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  kind text not null check (kind in ('override', 'hidden', 'owner_recipe')),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 131072),
  revision integer not null default 1 check (revision >= 1),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  check ((kind = 'owner_recipe') = (recipe_id !~ '^[A-Z]{3}-[0-9]{4}$'))
);
alter table descip_private.catalog_recipe_edits enable row level security;
revoke all on table descip_private.catalog_recipe_edits from public, anon, authenticated, service_role;

create function descip_private.catalog_recipe_edits_page(p_after_recipe_id text, p_page_size integer)
returns table (recipe_id text, kind text, body jsonb, revision integer)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_approved_member();
  if p_page_size is null or p_page_size not between 1 and 100 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select e.recipe_id, e.kind, e.body, e.revision from descip_private.catalog_recipe_edits as e
    where p_after_recipe_id is null or e.recipe_id > p_after_recipe_id
    order by e.recipe_id limit p_page_size;
end;
$$;

create function descip_private.owner_catalog_recipe_edit_save(p_recipe_id text, p_kind text, p_body jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner(); v_rev integer; v_released boolean;
begin
  if p_recipe_id is null or p_kind is null or p_body is null or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid catalog edit' using errcode = '22023';
  end if;
  v_released := exists (select 1 from descip_private.catalog_pilot_scope s where s.recipe_id = p_recipe_id)
    or exists (select 1 from descip_private.catalog_expansion_scope s where s.recipe_id = p_recipe_id);
  if (p_kind in ('override', 'hidden') and not v_released)
    or (p_kind = 'owner_recipe' and p_recipe_id ~ '^[A-Z]{3}-[0-9]{4}$') then
    raise exception 'Recipe is not editable here' using errcode = '22023';
  end if;
  if p_kind = 'owner_recipe' and (select count(*) from descip_private.catalog_recipe_edits e where e.kind = 'owner_recipe') >= 2000
    and not exists (select 1 from descip_private.catalog_recipe_edits e where e.recipe_id = p_recipe_id) then
    raise exception 'Owner recipe limit' using errcode = '54000';
  end if;
  if p_expected_revision = 0 then
    insert into descip_private.catalog_recipe_edits (recipe_id, kind, body, updated_by)
      values (p_recipe_id, p_kind, p_body, v_actor) on conflict (recipe_id) do nothing returning revision into v_rev;
  else
    update descip_private.catalog_recipe_edits
      set kind = p_kind, body = p_body, revision = revision + 1, updated_by = v_actor, updated_at = clock_timestamp()
      where recipe_id = p_recipe_id and revision = p_expected_revision returning revision into v_rev;
  end if;
  if v_rev is null then
    raise exception 'Catalog edit changed elsewhere' using errcode = '40001';
  end if;
  perform descip_private.write_owner_audit(v_actor, 'catalog.' || p_kind, p_recipe_id);
  return v_rev;
end;
$$;

create function descip_private.owner_catalog_recipe_edit_delete(p_recipe_id text, p_expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner();
begin
  delete from descip_private.catalog_recipe_edits where recipe_id = p_recipe_id and revision = p_expected_revision;
  if not found then
    raise exception 'Catalog edit changed elsewhere' using errcode = '40001';
  end if;
  perform descip_private.write_owner_audit(v_actor, 'catalog.revert', p_recipe_id);
end;
$$;

-- ---------------------------------------------------------------- public wrappers (invoker)
create function public.owner_audit_append(p_action text, p_target text) returns bigint
language sql security invoker set search_path = '' begin atomic select descip_private.owner_audit_append(p_action, p_target); end;
create function public.owner_audit_log_page(p_before_event_id bigint default null, p_page_size integer default 100)
returns table (event_id bigint, actor_id uuid, actor_name text, action text, target text, occurred_at timestamptz)
language sql security invoker set search_path = '' begin atomic
  select l.event_id, l.actor_id, l.actor_name, l.action, l.target, l.occurred_at
  from descip_private.owner_audit_log_page(p_before_event_id, p_page_size) as l order by l.event_id desc; end;
create function public.log_ai_usage(p_provider_id text, p_model text, p_feature text, p_outcome text, p_note text default '') returns bigint
language sql security invoker set search_path = '' begin atomic select descip_private.log_ai_usage(p_provider_id, p_model, p_feature, p_outcome, p_note); end;
create function public.owner_ai_usage_page(p_before_event_id bigint default null, p_page_size integer default 100)
returns table (event_id bigint, provider_id text, model text, feature text, outcome text, note text, occurred_at timestamptz)
language sql security invoker set search_path = '' begin atomic
  select a.event_id, a.provider_id, a.model, a.feature, a.outcome, a.note, a.occurred_at
  from descip_private.owner_ai_usage_page(p_before_event_id, p_page_size) as a order by a.event_id desc; end;
create function public.app_document_get(p_key text) returns table (body jsonb, revision integer)
language sql security invoker set search_path = '' begin atomic
  select d.body, d.revision from descip_private.app_document_get(p_key) as d; end;
create function public.owner_app_document_save(p_key text, p_body jsonb, p_expected_revision integer) returns integer
language sql security invoker set search_path = '' begin atomic select descip_private.owner_app_document_save(p_key, p_body, p_expected_revision); end;
create function public.catalog_recipe_edits_page(p_after_recipe_id text default null, p_page_size integer default 100)
returns table (recipe_id text, kind text, body jsonb, revision integer)
language sql security invoker set search_path = '' begin atomic
  select e.recipe_id, e.kind, e.body, e.revision from descip_private.catalog_recipe_edits_page(p_after_recipe_id, p_page_size) as e order by e.recipe_id; end;
create function public.owner_catalog_recipe_edit_save(p_recipe_id text, p_kind text, p_body jsonb, p_expected_revision integer) returns integer
language sql security invoker set search_path = '' begin atomic select descip_private.owner_catalog_recipe_edit_save(p_recipe_id, p_kind, p_body, p_expected_revision); end;
create function public.owner_catalog_recipe_edit_delete(p_recipe_id text, p_expected_revision integer) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_catalog_recipe_edit_delete(p_recipe_id, p_expected_revision); end;

-- ---------------------------------------------------------------- privileges
do $$
declare f text;
begin
  foreach f in array array[
    'descip_private.owner_audit_append(text,text)', 'descip_private.owner_audit_log_page(bigint,integer)',
    'descip_private.log_ai_usage(text,text,text,text,text)', 'descip_private.owner_ai_usage_page(bigint,integer)',
    'descip_private.app_document_get(text)', 'descip_private.owner_app_document_save(text,jsonb,integer)',
    'descip_private.catalog_recipe_edits_page(text,integer)', 'descip_private.owner_catalog_recipe_edit_save(text,text,jsonb,integer)',
    'descip_private.owner_catalog_recipe_edit_delete(text,integer)',
    'public.owner_audit_append(text,text)', 'public.owner_audit_log_page(bigint,integer)',
    'public.log_ai_usage(text,text,text,text,text)', 'public.owner_ai_usage_page(bigint,integer)',
    'public.app_document_get(text)', 'public.owner_app_document_save(text,jsonb,integer)',
    'public.catalog_recipe_edits_page(text,integer)', 'public.owner_catalog_recipe_edit_save(text,text,jsonb,integer)',
    'public.owner_catalog_recipe_edit_delete(text,integer)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
