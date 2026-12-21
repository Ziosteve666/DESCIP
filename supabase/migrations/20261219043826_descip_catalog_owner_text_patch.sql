-- Follow-on edits merge four text fields into the exact current queued JSONB in PostgreSQL.
create function descip_private.queue_catalog_pilot_recipe_text_patch(
  p_recipe_id text, p_expected_head_sha256 text, p_request_id uuid, p_text_patch jsonb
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
  v_projection jsonb;
begin
  if (v_claims ->> 'role') is distinct from 'authenticated'
     or (v_claims -> 'is_anonymous') is distinct from 'false'::jsonb
     or v_actor is null or (v_claims ->> 'sub') is distinct from v_actor::text then
    raise exception 'catalog_intake_owner_required' using errcode = '42501';
  end if;
  -- Same lock order as full intake: current authorization/request namespace,
  -- then the canonical recipe that anchors both revisions and baseline inserts.
  perform 1 from public.profiles p
  where p.id=v_actor and p.role='owner' and p.status='approved'
  for update;
  if not found then
    raise exception 'catalog_intake_owner_required' using errcode = '42501';
  end if;
  if p_recipe_id is null or p_recipe_id !~ '^[A-Z]{3}-[0-9]{4}$'
     or p_request_id is null or p_expected_head_sha256 is null
     or p_expected_head_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'catalog_intake_invalid_request' using errcode = '22023';
  end if;
  if jsonb_typeof(p_text_patch) is distinct from 'object'
     or p_text_patch='{}'::jsonb or octet_length(p_text_patch::text)>32768 then
    raise exception 'catalog_intake_invalid_text_patch' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(p_text_patch) e
    where e.key not in ('title_id','title_en','description_id','description_en')
       or jsonb_typeof(e.value) is distinct from 'string'
       or (e.value #>> '{}') !~ '[^[:space:]]'
       or char_length(e.value #>> '{}') >
         (case when e.key in ('title_id','title_en') then 250 else 3000 end)
  ) then
    raise exception 'catalog_intake_invalid_text_patch' using errcode = '22023';
  end if;

  -- This endpoint does not replay. Omitting a durable intent log means we
  -- cannot authoritatively reapply original intent to a now-different head.
  if exists (
    select 1 from descip_private.catalog_pilot_recipe_revisions r
    where r.submitted_by=v_actor and r.request_id=p_request_id
  ) then
    raise exception 'catalog_intake_patch_request_used' using errcode = '23505';
  end if;
  perform 1 from descip_private.catalog_pilot_scope s
  where s.recipe_id=p_recipe_id for update;
  if not found then
    raise exception 'catalog_intake_pilot_id_required' using errcode = '22023';
  end if;

  -- The existing reader rechecks Owner, baseline and CAS, rejects revision
  -- zero and verifies body size/digest. The existing writer rechecks these
  -- locks and enforces whole-body validation, history, and receipt semantics.
  select b.projection into v_projection
  from descip_private.read_catalog_pilot_recipe_body(p_recipe_id,p_expected_head_sha256) b;
  if not found then
    raise exception 'catalog_intake_stale_revision' using errcode = '40001';
  end if;
  return query
  select r.recipe_id,r.revision_no,r.publication_status,r.payload_sha256,r.created_at,r.replayed
  from descip_private.queue_catalog_pilot_recipe_draft(
    p_recipe_id,p_expected_head_sha256,p_request_id,v_projection || p_text_patch
  ) r;
end;
$$;
revoke all on function descip_private.queue_catalog_pilot_recipe_text_patch(text,text,uuid,jsonb)
  from public, anon, authenticated, service_role;

-- Pre-bound invoker, no private schema USAGE or table grants.
create function public.submit_catalog_pilot_recipe_text_patch(
  p_recipe_id text, p_expected_head_sha256 text, p_request_id uuid, p_text_patch jsonb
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
  from descip_private.queue_catalog_pilot_recipe_text_patch(
    p_recipe_id,p_expected_head_sha256,p_request_id,p_text_patch
  ) r;
end;
revoke all on function public.submit_catalog_pilot_recipe_text_patch(text,text,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_catalog_pilot_recipe_text_patch(text,text,uuid,jsonb),
  descip_private.queue_catalog_pilot_recipe_text_patch(text,text,uuid,jsonb) to authenticated;
