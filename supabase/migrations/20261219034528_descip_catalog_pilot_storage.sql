-- Private, canonical reference data only. No B34 recipe payload is seeded here.
create table descip_private.catalog_pilot_scope (
  recipe_id text primary key check (recipe_id ~ '^[A-Z]{3}-[0-9]{4}$'),
  image_sha256 text not null check (image_sha256 ~ '^[0-9a-f]{64}$'),
  unique (recipe_id,image_sha256)
);
revoke all on table descip_private.catalog_pilot_scope from public, anon, authenticated, service_role;

-- Canonical 20 pilot IDs and manifest references from the pinned 8c54a91 catalog.
-- Matching a reference is not visual approval or proof of verifying current bytes.
-- [public export] private catalogue seed data for descip_private.catalog_pilot_scope removed; the table starts empty.

create table public.catalog_pilot_drafts (
  recipe_id text not null,
  image_sha256 text not null,
  image_expected_path text generated always as ('images/' || recipe_id || '.webp') stored,
  checkpoint_sha256 text not null check (
    checkpoint_sha256 = '0000000000000000000000000000000000000000000000000000000000000000'
  ),
  publication_status text not null default 'draft' check (publication_status = 'draft'),
  projection jsonb not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default statement_timestamp(),
  primary key (recipe_id,payload_sha256),
  foreign key (recipe_id,image_sha256)
    references descip_private.catalog_pilot_scope (recipe_id,image_sha256)
);

alter table public.catalog_pilot_drafts enable row level security;
revoke all on table public.catalog_pilot_drafts from public, anon, authenticated, service_role;
grant select (recipe_id,image_sha256,image_expected_path,checkpoint_sha256,
  publication_status,projection,payload_sha256,created_at)
  on table public.catalog_pilot_drafts to authenticated;

-- Access checked against the current profile, not user-editable JWT metadata.
create policy catalog_pilot_drafts_read_approved_owner
  on public.catalog_pilot_drafts for select to authenticated
  using (
    publication_status = 'draft'
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
    and (select exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'owner' and p.status = 'approved'
    ))
  );

-- Trusted intake only, not callable through the Data API. Revisions append by
-- content digest; a browser or a trusted UPDATE cannot silently replace one.
create function descip_private.validate_catalog_pilot_draft()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p jsonb := new.projection;
  item jsonb;
  k text;
  amount numeric;
  seen_steps text[] := array[]::text[];
begin
  if tg_op = 'UPDATE' then
    raise exception using errcode = '23514', message = 'catalog pilot projection is append-only';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 131072 then
    raise exception using errcode = '23514', message = 'invalid catalog pilot projection';
  end if;
  if (p - array['title_id','title_en','description_id','description_en','region',
      'servings','difficulty','prep_minutes','cook_minutes','ingredients','equipment',
      'steps','tips','allergens','dietary_tags','flavor_tags']) <> '{}'::jsonb then
    raise exception using errcode = '23514', message = 'unexpected catalog pilot projection fields';
  end if;
  foreach k in array array['title_id','title_en','description_id','description_en'] loop
    if jsonb_typeof(p -> k) is distinct from 'string' or (p ->> k) !~ '[^[:space:]]'
       or char_length(p ->> k) > (case when k in ('title_id','title_en') then 250 else 3000 end) then
      raise exception using errcode = '23514', message = 'invalid catalog pilot title or description';
    end if;
  end loop;
  if (p ? 'region' and (jsonb_typeof(p -> 'region') <> 'string' or char_length(p ->> 'region') > 250))
     or (p ? 'difficulty' and (jsonb_typeof(p -> 'difficulty') <> 'string'
                               or (p ->> 'difficulty') not in ('easy','medium','hard'))) then
    raise exception using errcode = '23514', message = 'invalid catalog pilot classification';
  end if;
  foreach k in array array['servings','prep_minutes','cook_minutes'] loop
    if not (p ? k) then continue; end if;
    if jsonb_typeof(p -> k) <> 'number' then
      raise exception using errcode = '23514', message = 'invalid catalog pilot numeric field';
    end if;
    amount := (p ->> k)::numeric;
    if trunc(amount) <> amount or amount < (case when k='servings' then 1 else 0 end)
       or amount > (case when k='servings' then 500 else 10080 end) then
      raise exception using errcode = '23514', message = 'catalog pilot numeric field out of bounds';
    end if;
  end loop;
  foreach k in array array['equipment','tips','dietary_tags','flavor_tags'] loop
    if not (p ? k) then continue; end if;
    if jsonb_typeof(p -> k) <> 'array' then
      raise exception using errcode = '23514', message = 'invalid catalog pilot metadata list';
    end if;
    if jsonb_array_length(p -> k) > 60 or exists (
      select 1 from jsonb_array_elements(p -> k) as e(value)
      where jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 1000
    ) then
      raise exception using errcode = '23514', message = 'catalog pilot metadata list out of bounds';
    end if;
  end loop;
  if jsonb_typeof(p -> 'ingredients') is distinct from 'array'
     or jsonb_typeof(p -> 'steps') is distinct from 'array'
     or jsonb_typeof(p -> 'allergens') is distinct from 'object' then
    raise exception using errcode = '23514', message = 'missing catalog pilot ingredients, steps or allergens';
  end if;
  if jsonb_array_length(p -> 'ingredients') not between 1 and 120
     or jsonb_array_length(p -> 'steps') not between 1 and 80 then
    raise exception using errcode = '23514', message = 'catalog pilot ingredient or step list out of bounds';
  end if;
  for item in select jsonb_array_elements(p -> 'ingredients') loop
    if jsonb_typeof(item) is distinct from 'object' then
      raise exception using errcode = '23514', message = 'invalid catalog pilot ingredient';
    end if;
    if (item - array['ingredient_id','name_id','name_en','quantity','unit']) <> '{}'::jsonb
       or jsonb_typeof(item -> 'name_id') is distinct from 'string'
       or jsonb_typeof(item -> 'name_en') is distinct from 'string'
       or jsonb_typeof(item -> 'unit') is distinct from 'string'
       or jsonb_typeof(item -> 'quantity') is distinct from 'number' then
      raise exception using errcode = '23514', message = 'invalid catalog pilot ingredient fields';
    end if;
    if (item ->> 'quantity')::numeric <= 0 or (item ->> 'quantity')::numeric > 100000 then
      raise exception using errcode = '23514', message = 'catalog pilot ingredient amount out of bounds';
    end if;
    if item ? 'ingredient_id' and jsonb_typeof(item -> 'ingredient_id') <> 'null'
       and (jsonb_typeof(item -> 'ingredient_id') <> 'string' or (item ->> 'ingredient_id') !~ '^ing_[a-zA-Z0-9_-]{1,92}$') then
      raise exception using errcode = '23514', message = 'invalid catalog pilot ingredient reference';
    end if;
  end loop;
  for item in select jsonb_array_elements(p -> 'steps') loop
    if jsonb_typeof(item) is distinct from 'object' then
      raise exception using errcode = '23514', message = 'invalid catalog pilot step';
    end if;
    if (item - array['id','title_id','title_en','instruction_id','instruction_en','timer_seconds']) <> '{}'::jsonb
       or jsonb_typeof(item -> 'id') is distinct from 'string'
       or (item ->> 'id') !~ '^[a-zA-Z0-9_-]{1,96}$'
       or (item ->> 'id') = any(seen_steps)
       or jsonb_typeof(item -> 'title_id') is distinct from 'string'
       or jsonb_typeof(item -> 'title_en') is distinct from 'string'
       or jsonb_typeof(item -> 'instruction_id') is distinct from 'string'
       or jsonb_typeof(item -> 'instruction_en') is distinct from 'string'
       or (item ->> 'instruction_id') !~ '[^[:space:]]'
       or (item ->> 'instruction_en') !~ '[^[:space:]]' then
      raise exception using errcode = '23514', message = 'invalid catalog pilot step fields';
    end if;
    seen_steps := array_append(seen_steps, item ->> 'id');
    if item ? 'timer_seconds' then
      if jsonb_typeof(item -> 'timer_seconds') <> 'number' then
        raise exception using errcode = '23514', message = 'invalid catalog pilot step timer';
      end if;
      amount := (item ->> 'timer_seconds')::numeric;
      if trunc(amount) <> amount or amount not between 0 and 86400 then
        raise exception using errcode = '23514', message = 'catalog pilot step timer out of bounds';
      end if;
    end if;
  end loop;
  if ((p -> 'allergens') - array['status','known']) <> '{}'::jsonb
     or (p -> 'allergens' ->> 'status') is distinct from 'preliminary_check_product_labels'
     or jsonb_typeof(p -> 'allergens' -> 'known') is distinct from 'array' then
    raise exception using errcode = '23514', message = 'catalog pilot allergens must remain preliminary';
  end if;

  if jsonb_array_length(p -> 'allergens' -> 'known') > 40 or exists (
    select 1 from jsonb_array_elements(p -> 'allergens' -> 'known') as e(value)
    where jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 250
  ) then
    raise exception using errcode = '23514', message = 'invalid catalog pilot preliminary allergen list';
  end if;

  new.payload_sha256 := encode(sha256(convert_to(p::text,'UTF8')),'hex');
  new.created_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function descip_private.validate_catalog_pilot_draft() from public, anon, authenticated, service_role;

create trigger descip_catalog_pilot_on_draft_write
  before insert or update on public.catalog_pilot_drafts for each row
  execute function descip_private.validate_catalog_pilot_draft();
