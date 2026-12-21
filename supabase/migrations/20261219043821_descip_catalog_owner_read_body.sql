-- Read back only one current Owner-queued text projection, never the baseline body or history.
create function descip_private.read_catalog_pilot_recipe_body(
  p_recipe_id text, p_expected_head_sha256 text
)
returns table (
  recipe_id text,
  baseline_payload_sha256 text,
  head_revision_no integer,
  head_payload_sha256 text,
  projection jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_head record;
  v_body_text text;
begin
  -- Reuse the existing JWT/current Owner check and baseline/head resolution.
  -- Bind the immutable queue row to that exact head in the same statement;
  -- if concurrent snapshots disagree, a missing join fails closed.
  with head as materialized (
    select h.recipe_id, h.baseline_payload_sha256, h.head_revision_no, h.head_payload_sha256
    from descip_private.read_catalog_pilot_recipe_head(p_recipe_id) h
  )
  select h.recipe_id, h.baseline_payload_sha256, h.head_revision_no, h.head_payload_sha256, q.projection
  into v_head
  from head h
  left join descip_private.catalog_pilot_recipe_revisions q
    on q.recipe_id=h.recipe_id and q.revision_no=h.head_revision_no
    and q.payload_sha256=h.head_payload_sha256 and q.baseline_payload_sha256=h.baseline_payload_sha256
    and h.head_payload_sha256=p_expected_head_sha256 and q.publication_status='draft';

  if p_expected_head_sha256 is null or p_expected_head_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'catalog_intake_invalid_request' using errcode = '22023';
  end if;
  if v_head.head_payload_sha256 is distinct from p_expected_head_sha256 then
    raise exception 'catalog_intake_stale_revision' using errcode = '40001';
  end if;
  if v_head.head_revision_no=0 then
    raise exception 'catalog_intake_queued_body_required' using errcode = '55000';
  end if;
  if v_head.projection is null then
    raise exception 'catalog_intake_stale_revision' using errcode = '40001';
  end if;

  v_body_text := v_head.projection::text;
  if octet_length(v_body_text)>131072 then
    raise exception 'catalog_intake_body_too_large' using errcode = '54000';
  end if;
  if jsonb_typeof(v_head.projection) is distinct from 'object'
     or encode(sha256(convert_to(v_body_text,'UTF8')),'hex') is distinct from v_head.head_payload_sha256 then
    raise exception 'catalog_intake_body_invalid' using errcode = '55000';
  end if;
  return query select v_head.recipe_id, v_head.baseline_payload_sha256,
    v_head.head_revision_no, v_head.head_payload_sha256, v_head.projection;
end;
$$;
revoke all on function descip_private.read_catalog_pilot_recipe_body(text,text)
  from public, anon, authenticated, service_role;

-- Pre-bound invoker: no private schema USAGE, direct queue/table grants, or new writes.
create function public.owner_catalog_pilot_recipe_body(p_recipe_id text, p_expected_head_sha256 text)
returns table (
  recipe_id text,
  baseline_payload_sha256 text,
  head_revision_no integer,
  head_payload_sha256 text,
  projection jsonb
)
language sql
security invoker
set search_path = ''
begin atomic
  select b.recipe_id, b.baseline_payload_sha256, b.head_revision_no, b.head_payload_sha256, b.projection
  from descip_private.read_catalog_pilot_recipe_body(p_recipe_id,p_expected_head_sha256) b;
end;
revoke all on function public.owner_catalog_pilot_recipe_body(text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.owner_catalog_pilot_recipe_body(text,text),
  descip_private.read_catalog_pilot_recipe_body(text,text) to authenticated;
