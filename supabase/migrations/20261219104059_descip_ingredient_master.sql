-- Ingredient Master with permanent IDs, and the ingredient map of the 540 released recipes.
-- IDs are never renamed or deleted: retire an item with archived = true.

create table public.ingredient_master (
  id text primary key check (id ~ '^ing_[a-z0-9_]{1,60}$'),
  name_id text not null check (length(name_id) between 1 and 120),
  name_en text not null check (length(name_en) between 1 and 120),
  category text not null check (category in ('meat', 'seafood', 'vegetables', 'fruits', 'spices', 'sauces', 'eggs', 'carbs', 'other')),
  default_unit text not null check (length(default_unit) between 1 and 16),
  illustration_key text not null check (illustration_key ~ '^[a-z_]{1,32}$'),
  accent_hex text not null check (accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  aliases text[] not null default '{}' check (cardinality(aliases) <= 40),
  substitutions text[] not null default '{}' check (cardinality(substitutions) <= 20),
  allergen_tag text check (allergen_tag is null or length(allergen_tag) between 1 and 40),
  origin text not null check (origin in ('seed', 'catalog', 'owner')),
  archived boolean not null default false,
  -- A synonym joined into another item keeps its permanent ID here, archived, pointing to the kept ID.
  merged_into text references public.ingredient_master(id),
  revision integer not null default 1 check (revision >= 1),
  updated_at timestamptz not null default clock_timestamp(),
  check (merged_into is null or (archived and merged_into <> id))
);
alter table public.ingredient_master enable row level security;
revoke all on table public.ingredient_master from public, anon, authenticated, service_role;
grant select on table public.ingredient_master to authenticated;
create policy ingredient_master_approved_read on public.ingredient_master for select to authenticated
  using ((select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles as p where p.id = (select auth.uid()) and p.status = 'approved'));

create function descip_private.keep_ingredient_id()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Ingredient IDs are permanent; archive instead' using errcode = '55000';
  end if;
  if new.id is distinct from old.id or new.origin is distinct from old.origin or new.merged_into is distinct from old.merged_into then
    raise exception 'Ingredient IDs are permanent' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function descip_private.keep_ingredient_id() from public, anon, authenticated, service_role;
create trigger ingredient_master_permanent_id before update or delete on public.ingredient_master
  for each row execute function descip_private.keep_ingredient_id();

create table descip_private.catalog_ingredient_map (
  recipe_id text not null check (recipe_id ~ '^[A-Z]{3}-[0-9]{4}$'),
  line_no smallint not null check (line_no between 0 and 199),
  ingredient_id text not null references public.ingredient_master(id),
  match_kind text not null check (match_kind in ('source', 'exact', 'group', 'new', 'alias', 'owner')),
  primary key (recipe_id, line_no)
);
create index catalog_ingredient_map_ingredient on descip_private.catalog_ingredient_map (ingredient_id);
alter table descip_private.catalog_ingredient_map enable row level security;
revoke all on table descip_private.catalog_ingredient_map from public, anon, authenticated, service_role;

-- One row per recipe: ingredient IDs in catalog line order. Approved members only.
create function descip_private.catalog_ingredient_map_page(p_after_recipe_id text, p_page_size integer)
returns table (recipe_id text, ingredient_ids text[])
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_approved_member();
  if p_page_size is null or p_page_size not between 1 and 600 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select m.recipe_id, array_agg(m.ingredient_id order by m.line_no)
    from descip_private.catalog_ingredient_map as m
    where p_after_recipe_id is null or m.recipe_id > p_after_recipe_id
    group by m.recipe_id order by m.recipe_id limit p_page_size;
end;
$$;

create function descip_private.validate_ingredient(p_item jsonb)
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_item is null or jsonb_typeof(p_item) <> 'object' or octet_length(p_item::text) > 8192
    or jsonb_typeof(coalesce(p_item -> 'aliases', '[]')) <> 'array'
    or jsonb_typeof(coalesce(p_item -> 'substitutions', '[]')) <> 'array'
    or exists (select 1 from jsonb_array_elements(coalesce(p_item -> 'aliases', '[]')) a
               where jsonb_typeof(a) <> 'string' or length(a #>> '{}') not between 1 and 80)
    or exists (select 1 from jsonb_array_elements_text(coalesce(p_item -> 'substitutions', '[]')) s
               where not exists (select 1 from public.ingredient_master i where i.id = s)) then
    raise exception 'Invalid ingredient' using errcode = '22023';
  end if;
end;
$$;
revoke all on function descip_private.validate_ingredient(jsonb) from public, anon, authenticated, service_role;

-- Create (p_expected_revision = 0, new ID only) or update an item. IDs and origin never change.
create function descip_private.owner_ingredient_save(p_item jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner(); v_rev integer; v_id text := p_item ->> 'id';
begin
  perform descip_private.validate_ingredient(p_item);
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid revision' using errcode = '22023';
  end if;
  if p_expected_revision = 0 then
    if (select count(*) from public.ingredient_master) >= 5000 then
      raise exception 'Ingredient limit' using errcode = '54000';
    end if;
    insert into public.ingredient_master (id, name_id, name_en, category, default_unit, illustration_key, accent_hex,
      aliases, substitutions, allergen_tag, origin)
    values (v_id, p_item ->> 'nameId', p_item ->> 'nameEn', p_item ->> 'category', p_item ->> 'defaultUnit',
      p_item ->> 'illustrationKey', p_item ->> 'accentHex',
      array(select jsonb_array_elements_text(coalesce(p_item -> 'aliases', '[]'))),
      array(select jsonb_array_elements_text(coalesce(p_item -> 'substitutions', '[]'))),
      nullif(p_item ->> 'allergenTag', ''), 'owner')
    on conflict (id) do nothing returning revision into v_rev;
  else
    update public.ingredient_master set
      name_id = p_item ->> 'nameId', name_en = p_item ->> 'nameEn', category = p_item ->> 'category',
      default_unit = p_item ->> 'defaultUnit', illustration_key = p_item ->> 'illustrationKey', accent_hex = p_item ->> 'accentHex',
      aliases = array(select jsonb_array_elements_text(coalesce(p_item -> 'aliases', '[]'))),
      substitutions = array(select jsonb_array_elements_text(coalesce(p_item -> 'substitutions', '[]'))),
      allergen_tag = nullif(p_item ->> 'allergenTag', ''),
      archived = case when merged_into is not null then true else coalesce((p_item ->> 'archived')::boolean, archived) end,
      revision = revision + 1, updated_at = clock_timestamp()
    where id = v_id and revision = p_expected_revision returning revision into v_rev;
  end if;
  if v_rev is null then
    raise exception 'Ingredient changed elsewhere' using errcode = '40001';
  end if;
  perform descip_private.write_owner_audit(v_actor, 'ingredient.save', v_id);
  return v_rev;
end;
$$;

-- Owner correction of one catalog line's ingredient.
create function descip_private.owner_catalog_ingredient_remap(p_recipe_id text, p_line_no integer, p_ingredient_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner();
begin
  update descip_private.catalog_ingredient_map set ingredient_id = p_ingredient_id, match_kind = 'owner'
    where recipe_id = p_recipe_id and line_no = p_line_no;
  if not found then
    raise exception 'Unknown catalog line' using errcode = '22023';
  end if;
  perform descip_private.write_owner_audit(v_actor, 'ingredient.remap', p_recipe_id || '#' || p_line_no || '=' || p_ingredient_id);
end;
$$;

create function public.catalog_ingredient_map_page(p_after_recipe_id text default null, p_page_size integer default 600)
returns table (recipe_id text, ingredient_ids text[])
language sql security invoker set search_path = '' begin atomic
  select m.recipe_id, m.ingredient_ids from descip_private.catalog_ingredient_map_page(p_after_recipe_id, p_page_size) as m order by m.recipe_id; end;
create function public.owner_ingredient_save(p_item jsonb, p_expected_revision integer) returns integer
language sql security invoker set search_path = '' begin atomic select descip_private.owner_ingredient_save(p_item, p_expected_revision); end;
create function public.owner_catalog_ingredient_remap(p_recipe_id text, p_line_no integer, p_ingredient_id text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_catalog_ingredient_remap(p_recipe_id, p_line_no, p_ingredient_id); end;

do $$
declare f text;
begin
  foreach f in array array[
    'descip_private.catalog_ingredient_map_page(text,integer)', 'descip_private.owner_ingredient_save(jsonb,integer)',
    'descip_private.owner_catalog_ingredient_remap(text,integer,text)',
    'public.catalog_ingredient_map_page(text,integer)', 'public.owner_ingredient_save(jsonb,integer)',
    'public.owner_catalog_ingredient_remap(text,integer,text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
