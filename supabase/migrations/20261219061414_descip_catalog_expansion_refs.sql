-- Canonical nonpilot V1 metadata, not recipe content. Pilot tables/functions stay untouched.
-- Source Git blobs: official catalog d58c626818a39201f6fc11fa52e90fe6ac074095,
-- image manifest 62ab6ef7fc9b3c1f0a61933345cec177b09632a1.
create table descip_private.catalog_expansion_scope (
  recipe_id text primary key check (recipe_id ~ '^[A-Z]{3}-[0-9]{4}$'),
  cohort_no smallint not null check (cohort_no between 1 and 26),
  image_sha256 text not null check (image_sha256 ~ '^[0-9a-f]{64}$'),
  unique (recipe_id,cohort_no)
);
create table descip_private.catalog_expansion_cohort (
  cohort_no smallint primary key check (cohort_no between 1 and 26),
  git_commit text not null check (git_commit ~ '^[0-9a-f]{40}$'),
  manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  checkpoint_sha256 text not null check (
    checkpoint_sha256='0000000000000000000000000000000000000000000000000000000000000000'
  ),
  preview_enabled boolean not null default false
);
create table descip_private.catalog_expansion_pin (
  recipe_id text primary key,
  cohort_no smallint not null references descip_private.catalog_expansion_cohort(cohort_no),
  projection_sha256 text not null check (projection_sha256 ~ '^[0-9a-f]{64}$'),
  foreign key (recipe_id,cohort_no) references descip_private.catalog_expansion_scope(recipe_id,cohort_no)
);
create index catalog_expansion_pin_cohort_idx on descip_private.catalog_expansion_pin(cohort_no);
alter table descip_private.catalog_expansion_scope enable row level security;
alter table descip_private.catalog_expansion_cohort enable row level security;
alter table descip_private.catalog_expansion_pin enable row level security;
revoke all on table descip_private.catalog_expansion_scope, descip_private.catalog_expansion_cohort,
  descip_private.catalog_expansion_pin from public, anon, authenticated, service_role;

-- Deterministic groups of 20 from v1_scope_ids, in source order with the pilot excluded.
-- [public export] private catalogue seed data for descip_private.catalog_expansion_scope removed; the table starts empty.

create function descip_private.reject_catalog_expansion_lineage_change()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'catalog_expansion_lineage_immutable' using errcode = '23514';
end;
$$;
revoke all on function descip_private.reject_catalog_expansion_lineage_change() from public, anon, authenticated, service_role;
create trigger catalog_expansion_scope_immutable
  before insert or update or delete or truncate on descip_private.catalog_expansion_scope
  for each statement execute function descip_private.reject_catalog_expansion_lineage_change();
create trigger catalog_expansion_pin_immutable
  before update or delete or truncate on descip_private.catalog_expansion_pin
  for each statement execute function descip_private.reject_catalog_expansion_lineage_change();
create trigger catalog_expansion_cohort_immutable
  before update of cohort_no,git_commit,manifest_sha256,checkpoint_sha256 or delete or truncate
  on descip_private.catalog_expansion_cohort
  for each statement execute function descip_private.reject_catalog_expansion_lineage_change();

-- A trusted direct change cannot accidentally enable a partial cohort.
create function descip_private.require_complete_catalog_expansion_preview()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.preview_enabled and (
    select count(*) from descip_private.catalog_expansion_pin p where p.cohort_no=new.cohort_no
  )<>20 then
    raise exception 'catalog_expansion_incomplete_cohort' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function descip_private.require_complete_catalog_expansion_preview()
  from public, anon, authenticated, service_role;
create trigger catalog_expansion_cohort_require_complete
  before insert or update of preview_enabled on descip_private.catalog_expansion_cohort
  for each row execute function descip_private.require_complete_catalog_expansion_preview();

-- Trusted DB operator only. The verified Git artifact is external to the database.
-- Pinned hashes are not evidence that this RPC fetched or reviewed the Git bytes.
create function descip_private.stage_catalog_expansion_cohort(
  p_cohort_no integer, p_git_commit text, p_manifest_sha256 text, p_checkpoint_sha256 text, p_refs jsonb
)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_cohort_no is null or p_cohort_no not between 1 and 26
     or p_git_commit is null or p_git_commit !~ '^[0-9a-f]{40}$'
     or p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
     or p_checkpoint_sha256 is distinct from '0000000000000000000000000000000000000000000000000000000000000000' then
    raise exception 'catalog_expansion_invalid_manifest' using errcode = '22023';
  end if;
  if jsonb_typeof(p_refs) is distinct from 'array' or octet_length(p_refs::text)>8192 then
    raise exception 'catalog_expansion_invalid_refs' using errcode = '22023';
  end if;
  if jsonb_array_length(p_refs)<>20 or exists (
    select 1 from jsonb_array_elements(p_refs) e(item)
    where case when jsonb_typeof(e.item) is distinct from 'object' then true
      else (e.item-array['recipe_id','projection_sha256'])<>'{}'::jsonb
        or jsonb_typeof(e.item->'recipe_id') is distinct from 'string'
        or (e.item->>'recipe_id') !~ '^[A-Z]{3}-[0-9]{4}$'
        or jsonb_typeof(e.item->'projection_sha256') is distinct from 'string'
        or (e.item->>'projection_sha256') !~ '^[0-9a-f]{64}$' end
  ) or (select count(distinct e.item->>'recipe_id') from jsonb_array_elements(p_refs) e(item))<>20 then
    raise exception 'catalog_expansion_invalid_refs' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_refs) e(item)
    left join descip_private.catalog_expansion_scope s
      on s.recipe_id=e.item->>'recipe_id' and s.cohort_no=p_cohort_no
    where s.recipe_id is null
  ) then
    raise exception 'catalog_expansion_scope_mismatch' using errcode = '22023';
  end if;

  insert into descip_private.catalog_expansion_cohort(cohort_no,git_commit,manifest_sha256,checkpoint_sha256)
  values (p_cohort_no,p_git_commit,p_manifest_sha256,p_checkpoint_sha256);
  insert into descip_private.catalog_expansion_pin(recipe_id,cohort_no,projection_sha256)
  select e.item->>'recipe_id',p_cohort_no,e.item->>'projection_sha256' from jsonb_array_elements(p_refs) e(item);
end;
$$;
revoke all on function descip_private.stage_catalog_expansion_cohort(integer,text,text,text,jsonb)
  from public, anon, authenticated, service_role;

-- Trusted compare-and-swap activation/rollback affects Owner previews only.
create function descip_private.set_catalog_expansion_preview(
  p_cohort_no integer, p_manifest_sha256 text, p_expected_enabled boolean, p_enabled boolean
)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_cohort_no is null or p_cohort_no not between 1 and 26
     or p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
     or p_expected_enabled is null or p_enabled is null or p_expected_enabled=p_enabled then
    raise exception 'catalog_expansion_invalid_preview' using errcode = '22023';
  end if;
  if p_enabled and (select count(*) from descip_private.catalog_expansion_pin p where p.cohort_no=p_cohort_no)<>20 then
    raise exception 'catalog_expansion_incomplete_cohort' using errcode = '55000';
  end if;
  update descip_private.catalog_expansion_cohort c set preview_enabled=p_enabled
  where c.cohort_no=p_cohort_no and c.manifest_sha256=p_manifest_sha256 and c.preview_enabled=p_expected_enabled;
  if not found then
    raise exception 'catalog_expansion_stale_preview' using errcode = '40001';
  end if;
end;
$$;
revoke all on function descip_private.set_catalog_expansion_preview(integer,text,boolean,boolean)
  from public, anon, authenticated, service_role;

create function descip_private.require_catalog_expansion_owner()
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_claims jsonb := auth.jwt();
  v_actor uuid := auth.uid();
begin
  if (v_claims->>'role') is distinct from 'authenticated'
     or (v_claims->'is_anonymous') is distinct from 'false'::jsonb
     or v_actor is null or (v_claims->>'sub') is distinct from v_actor::text then
    raise exception 'catalog_expansion_owner_required' using errcode = '42501';
  end if;
  perform 1 from public.profiles p where p.id=v_actor and p.role='owner' and p.status='approved' for share;
  if not found then
    raise exception 'catalog_expansion_owner_required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function descip_private.require_catalog_expansion_owner() from public, anon, authenticated, service_role;

create function descip_private.read_catalog_expansion_ref_page(p_after_recipe_id text,p_page_size integer)
returns table (
  recipe_id text, cohort_no smallint, git_commit text,
  manifest_sha256 text, projection_sha256 text, image_sha256 text
)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_catalog_expansion_owner();
  if p_page_size is null or p_page_size not between 1 and 20
     or (p_after_recipe_id is not null and p_after_recipe_id !~ '^[A-Z]{3}-[0-9]{4}$') then
    raise exception 'catalog_expansion_invalid_page' using errcode = '22023';
  end if;
  if p_after_recipe_id is not null and not exists (
    select 1 from descip_private.catalog_expansion_pin p
    join descip_private.catalog_expansion_cohort c using (cohort_no)
    where p.recipe_id=p_after_recipe_id and c.preview_enabled
  ) then
    raise exception 'catalog_expansion_stale_cursor' using errcode = '40001';
  end if;
  return query
  select p.recipe_id,p.cohort_no,c.git_commit,c.manifest_sha256,p.projection_sha256,s.image_sha256
  from descip_private.catalog_expansion_pin p
  join descip_private.catalog_expansion_cohort c using (cohort_no)
  join descip_private.catalog_expansion_scope s using (recipe_id,cohort_no)
  where p.recipe_id>coalesce(p_after_recipe_id,'') and c.preview_enabled
  order by p.recipe_id limit p_page_size;
end;
$$;
revoke all on function descip_private.read_catalog_expansion_ref_page(text,integer)
  from public, anon, authenticated, service_role;

create function descip_private.read_catalog_expansion_ref(p_recipe_id text)
returns table (
  recipe_id text, cohort_no smallint, git_commit text,
  manifest_sha256 text, projection_sha256 text, image_sha256 text
)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_catalog_expansion_owner();
  if p_recipe_id is null or p_recipe_id !~ '^[A-Z]{3}-[0-9]{4}$' then
    raise exception 'catalog_expansion_invalid_id' using errcode = '22023';
  end if;
  return query
  select p.recipe_id,p.cohort_no,c.git_commit,c.manifest_sha256,p.projection_sha256,s.image_sha256
  from descip_private.catalog_expansion_pin p
  join descip_private.catalog_expansion_cohort c using (cohort_no)
  join descip_private.catalog_expansion_scope s using (recipe_id,cohort_no)
  where p.recipe_id=p_recipe_id and c.preview_enabled;
end;
$$;
revoke all on function descip_private.read_catalog_expansion_ref(text)
  from public, anon, authenticated, service_role;

create function public.owner_catalog_expansion_ref_page(
  p_after_recipe_id text default null,p_page_size integer default 20
)
returns table (
  recipe_id text, cohort_no smallint, git_commit text,
  manifest_sha256 text, projection_sha256 text, image_sha256 text
)
language sql security invoker set search_path = ''
begin atomic
  select e.recipe_id,e.cohort_no,e.git_commit,e.manifest_sha256,e.projection_sha256,e.image_sha256
  from descip_private.read_catalog_expansion_ref_page(p_after_recipe_id,p_page_size) e;
end;
create function public.owner_catalog_expansion_ref(p_recipe_id text)
returns table (
  recipe_id text, cohort_no smallint, git_commit text,
  manifest_sha256 text, projection_sha256 text, image_sha256 text
)
language sql security invoker set search_path = ''
begin atomic
  select e.recipe_id,e.cohort_no,e.git_commit,e.manifest_sha256,e.projection_sha256,e.image_sha256
  from descip_private.read_catalog_expansion_ref(p_recipe_id) e;
end;
revoke all on function public.owner_catalog_expansion_ref_page(text,integer),
  public.owner_catalog_expansion_ref(text) from public, anon, authenticated, service_role;
grant execute on function public.owner_catalog_expansion_ref_page(text,integer),
  public.owner_catalog_expansion_ref(text), descip_private.read_catalog_expansion_ref_page(text,integer),
  descip_private.read_catalog_expansion_ref(text) to authenticated;
