-- Owner-authored text drafts are separate from B34 archive projections.
-- The migration seeds no recipes and adds no image, publish, or catalog update route.
create table descip_private.catalog_pilot_recipe_revisions (
  recipe_id text not null,
  revision_no integer not null check (revision_no between 1 and 50),
  publication_status text not null default 'draft' check (publication_status = 'draft'),
  baseline_payload_sha256 text not null check (baseline_payload_sha256 ~ '^[0-9a-f]{64}$'),
  expected_parent_sha256 text not null check (expected_parent_sha256 ~ '^[0-9a-f]{64}$'),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  projection jsonb not null,
  submitted_by uuid not null,
  request_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  primary key (recipe_id,revision_no),
  unique (recipe_id,payload_sha256),
  unique (submitted_by,request_id),
  foreign key (recipe_id,baseline_payload_sha256)
    references public.catalog_pilot_drafts(recipe_id,payload_sha256)
);
alter table descip_private.catalog_pilot_recipe_revisions enable row level security;
revoke all on table descip_private.catalog_pilot_recipe_revisions from public, anon, authenticated, service_role;

-- Share validation and DB-normalized SHA with existing B34 storage, without
-- copying B34 provenance rules or letting Owner writes touch the B34 table.
create trigger descip_owner_catalog_revision_validate
  before insert or update on descip_private.catalog_pilot_recipe_revisions
  for each row execute function descip_private.validate_catalog_pilot_draft();

create function descip_private.prevent_catalog_pilot_revision_removal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'catalog_intake_append_only' using errcode = '23514';
end;
$$;
revoke all on function descip_private.prevent_catalog_pilot_revision_removal()
  from public, anon, authenticated, service_role;
create trigger descip_catalog_pilot_revision_no_retire
  before delete or truncate on descip_private.catalog_pilot_recipe_revisions
  for each statement execute function descip_private.prevent_catalog_pilot_revision_removal();

create function descip_private.queue_catalog_pilot_recipe_draft(
  p_recipe_id text, p_expected_parent_sha256 text, p_request_id uuid, p_projection jsonb
)
returns table (
  recipe_id text, revision_no integer, publication_status text,
  payload_sha256 text, created_at timestamptz, replayed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_actor uuid := auth.uid();
  v_existing descip_private.catalog_pilot_recipe_revisions%rowtype;
  v_latest descip_private.catalog_pilot_recipe_revisions%rowtype;
  v_saved descip_private.catalog_pilot_recipe_revisions%rowtype;
  v_baseline public.catalog_pilot_drafts%rowtype;
  v_digest text;
  v_parent text;
begin
  if (v_claims ->> 'role') is distinct from 'authenticated'
     or (v_claims -> 'is_anonymous') is distinct from 'false'::jsonb
     or v_actor is null or (v_claims ->> 'sub') is distinct from v_actor::text then
    raise exception 'catalog_intake_owner_required' using errcode = '42501';
  end if;
  -- Orders this write against revocation and serializes the per-actor replay
  -- key even when concurrent calls use different recipe IDs.
  perform 1 from public.profiles p
  where p.id=v_actor and p.role='owner' and p.status='approved'
  for update;
  if not found then
    raise exception 'catalog_intake_owner_required' using errcode = '42501';
  end if;
  if p_recipe_id is null or p_recipe_id !~ '^[A-Z]{3}-[0-9]{4}$'
     or p_request_id is null or p_expected_parent_sha256 is null or p_expected_parent_sha256 !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_projection) is distinct from 'object' or octet_length(p_projection::text)>131072 then
    raise exception 'catalog_intake_invalid_request' using errcode = '22023';
  end if;
  v_digest := encode(sha256(convert_to(p_projection::text,'UTF8')),'hex');

  select r.* into v_existing
  from descip_private.catalog_pilot_recipe_revisions r
  where r.submitted_by=v_actor and r.request_id=p_request_id;
  if found then
    if v_existing.recipe_id is distinct from p_recipe_id
       or v_existing.expected_parent_sha256 is distinct from p_expected_parent_sha256
       or v_existing.payload_sha256 is distinct from v_digest
       or v_existing.projection is distinct from p_projection then
      raise exception 'catalog_intake_replay_conflict' using errcode = '23505';
    end if;
    return query select v_existing.recipe_id,v_existing.revision_no,v_existing.publication_status,
      v_existing.payload_sha256,v_existing.created_at,true;
    return;
  end if;

  -- Serialize each pilot ID across owners. This row also anchors the B34
  -- image-pair FK, so a concurrent trusted baseline insert must wait here.
  perform 1 from descip_private.catalog_pilot_scope s
  where s.recipe_id=p_recipe_id for update;
  if not found then
    raise exception 'catalog_intake_pilot_id_required' using errcode = '22023';
  end if;
  select b.* into v_baseline
  from public.catalog_pilot_drafts b
  where b.recipe_id=p_recipe_id and b.publication_status='draft'
  order by b.created_at desc,b.payload_sha256 desc limit 1;
  if not found then
    raise exception 'catalog_intake_b34_baseline_required' using errcode = '55000';
  end if;
  select r.* into v_latest
  from descip_private.catalog_pilot_recipe_revisions r
  where r.recipe_id=p_recipe_id order by r.revision_no desc limit 1;
  if found and v_latest.baseline_payload_sha256 is distinct from v_baseline.payload_sha256 then
    raise exception 'catalog_intake_baseline_changed' using errcode = '40001';
  end if;

  v_parent := coalesce(v_latest.payload_sha256,v_baseline.payload_sha256);
  if v_parent is distinct from p_expected_parent_sha256 then
    raise exception 'catalog_intake_stale_revision' using errcode = '40001';
  end if;
  if v_baseline.projection=p_projection or exists (
    select 1 from descip_private.catalog_pilot_recipe_revisions r
    where r.recipe_id=p_recipe_id and (r.payload_sha256=v_digest or r.projection=p_projection)
  ) then
    raise exception 'catalog_intake_duplicate_projection' using errcode = '23505';
  end if;
  if coalesce(v_latest.revision_no,0)>=50 then
    raise exception 'catalog_intake_revision_limit' using errcode = '54000';
  end if;

  insert into descip_private.catalog_pilot_recipe_revisions as q (
    recipe_id,revision_no,baseline_payload_sha256,expected_parent_sha256,projection,submitted_by,request_id
  ) values (
    p_recipe_id,coalesce(v_latest.revision_no,0)+1,v_baseline.payload_sha256,v_parent,p_projection,v_actor,p_request_id
  ) returning q.* into v_saved;
  return query select v_saved.recipe_id,v_saved.revision_no,v_saved.publication_status,
    v_saved.payload_sha256,v_saved.created_at,false;
end;
$$;
revoke all on function descip_private.queue_catalog_pilot_recipe_draft(text,text,uuid,jsonb)
  from public, anon, authenticated, service_role;

-- Parsed SQL body binds the private helper at migration time. No private
-- schema USAGE, table access, or public SECURITY DEFINER is granted.
create function public.submit_catalog_pilot_recipe_draft(
  p_recipe_id text, p_expected_parent_sha256 text, p_request_id uuid, p_projection jsonb
)
returns table (
  recipe_id text, revision_no integer, publication_status text,
  payload_sha256 text, created_at timestamptz, replayed boolean
)
language sql
security invoker
set search_path = ''
begin atomic
  select r.recipe_id,r.revision_no,r.publication_status,r.payload_sha256,r.created_at,r.replayed
  from descip_private.queue_catalog_pilot_recipe_draft(p_recipe_id,p_expected_parent_sha256,p_request_id,p_projection) r;
end;
revoke all on function public.submit_catalog_pilot_recipe_draft(text,text,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_catalog_pilot_recipe_draft(text,text,uuid,jsonb),
  descip_private.queue_catalog_pilot_recipe_draft(text,text,uuid,jsonb) to authenticated;
