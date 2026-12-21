-- Metadata only for one pilot ID. No table/schema grants, payload reader or writes.
create function descip_private.read_catalog_pilot_recipe_head(p_recipe_id text)
returns table (
  recipe_id text,
  baseline_payload_sha256 text,
  head_revision_no integer,
  head_payload_sha256 text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_actor uuid := auth.uid();
  v_baseline_sha text;
  v_revision_baseline_sha text;
  v_revision_no integer;
  v_revision_sha text;
begin
  if (v_claims ->> 'role') is distinct from 'authenticated'
     or (v_claims -> 'is_anonymous') is distinct from 'false'::jsonb
     or v_actor is null or (v_claims ->> 'sub') is distinct from v_actor::text then
    raise exception 'catalog_intake_owner_required' using errcode = '42501';
  end if;
  -- Order access against approval changes; no row values or audit data change.
  perform 1 from public.profiles p
  where p.id=v_actor and p.role='owner' and p.status='approved'
  for share;
  if not found then
    raise exception 'catalog_intake_owner_required' using errcode = '42501';
  end if;
  if p_recipe_id is null or p_recipe_id !~ '^[A-Z]{3}-[0-9]{4}$' then
    raise exception 'catalog_intake_pilot_id_required' using errcode = '22023';
  end if;

  -- Baseline and latest revision use the same ordering as the intake routine
  -- and are resolved in one statement (one MVCC snapshot).
  select b.payload_sha256,r.baseline_payload_sha256,r.revision_no,r.payload_sha256
  into v_baseline_sha,v_revision_baseline_sha,v_revision_no,v_revision_sha
  from descip_private.catalog_pilot_scope s
  left join lateral (
    select p.payload_sha256 from public.catalog_pilot_drafts p
    where p.recipe_id=s.recipe_id and p.publication_status='draft'
    order by p.created_at desc,p.payload_sha256 desc limit 1
  ) b on true
  left join lateral (
    select q.baseline_payload_sha256,q.revision_no,q.payload_sha256
    from descip_private.catalog_pilot_recipe_revisions q where q.recipe_id=s.recipe_id
    order by q.revision_no desc limit 1
  ) r on true
  where s.recipe_id=p_recipe_id;

  if not found then
    raise exception 'catalog_intake_pilot_id_required' using errcode = '22023';
  end if;
  if v_baseline_sha is null then
    raise exception 'catalog_intake_b34_baseline_required' using errcode = '55000';
  end if;
  if v_revision_no is not null and v_revision_baseline_sha is distinct from v_baseline_sha then
    raise exception 'catalog_intake_baseline_changed' using errcode = '40001';
  end if;
  return query select p_recipe_id,v_baseline_sha,coalesce(v_revision_no,0),coalesce(v_revision_sha,v_baseline_sha);
end;
$$;
revoke all on function descip_private.read_catalog_pilot_recipe_head(text)
  from public, anon, authenticated, service_role;

-- Bound SQL body: expose only this invoker, never the private schema or queue.
create function public.owner_catalog_pilot_recipe_head(p_recipe_id text)
returns table (
  recipe_id text,
  baseline_payload_sha256 text,
  head_revision_no integer,
  head_payload_sha256 text
)
language sql
security invoker
set search_path = ''
begin atomic
  select h.recipe_id,h.baseline_payload_sha256,h.head_revision_no,h.head_payload_sha256
  from descip_private.read_catalog_pilot_recipe_head(p_recipe_id) h;
end;
revoke all on function public.owner_catalog_pilot_recipe_head(text)
  from public, anon, authenticated, service_role;
grant execute on function public.owner_catalog_pilot_recipe_head(text),
  descip_private.read_catalog_pilot_recipe_head(text) to authenticated;
