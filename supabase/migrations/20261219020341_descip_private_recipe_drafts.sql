-- Owner-bound Recipe Studio drafts. No community/publication or media surface.
create table public.personal_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  status text not null default 'draft' check (status = 'draft'),
  body jsonb not null check (
    jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536
  ),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create index personal_recipes_user_updated_idx
  on public.personal_recipes (user_id, updated_at desc, id);
alter table public.personal_recipes enable row level security;
revoke all on table public.personal_recipes from public, anon, authenticated, service_role;
grant select (id, user_id, status, body, created_at, updated_at) on public.personal_recipes to authenticated;
grant insert (body), update (body) on public.personal_recipes to authenticated;
grant delete on public.personal_recipes to authenticated;

-- The current membership row controls every operation. Workspace Owner is still a normal
-- authenticated user here. No user-provided role, owner ID, or membership claim is trusted.
create policy personal_recipes_approved_self
  on public.personal_recipes for all to authenticated
  using (
    user_id = (select auth.uid())
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
    and (select exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'
    ))
  )
  with check (
    user_id = (select auth.uid())
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
    and (select exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved'
    ))
  );

-- The API edits only shaped recipe content. Identity, visibility, and timestamps
-- are authoritative row fields, not JSON. There is no executable browser API here.
create function descip_private.validate_personal_recipe_body()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d jsonb := new.body;
  item jsonb;
  element jsonb;
  k text;
  allowed_keys text[] := array[
    'slug','titleId','titleEn','subtitleId','subtitleEn','country','cuisine','category',
    'durationMinutes','prepMinutes','cookMinutes','difficulty','servings','tableRole',
    'flavors','dietaryTags','allergens','equipment','ingredients','steps',
    'tipsId','tipsEn','alternativesId','alternativesEn'
  ];
  ingredient_keys text[] := array[
    'ingredientId','nameId','nameEn','quantity','unit','optional','substituteHintId','substituteHintEn'
  ];
  step_keys text[] := array[
    'id','titleId','titleEn','instructionId','instructionEn','timerSeconds','isPrep','animationType'
  ];
  seen_step_ids text[] := array[]::text[];
  n numeric;
begin
  if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text) > 65536 then
    raise exception using errcode = '23514', message = 'invalid private recipe draft body';
  end if;

  if (d - allowed_keys) <> '{}'::jsonb then
    raise exception using errcode = '23514', message = 'unsupported private recipe draft fields';
  end if;

  foreach k in array array['titleId','titleEn','subtitleId','subtitleEn','country','cuisine','category','slug'] loop
    if d ? k and (jsonb_typeof(d -> k) <> 'string'
       or char_length(d ->> k) > (case when k in ('subtitleId','subtitleEn') then 1000 else 160 end)) then
      raise exception using errcode = '23514', message = 'invalid private recipe draft text';
    end if;
  end loop;
  if coalesce(d ->> 'titleId','') !~ '[^[:space:]]'
     and coalesce(d ->> 'titleEn','') !~ '[^[:space:]]' then
    raise exception using errcode = '23514', message = 'private recipe draft requires a title';
  end if;
  if (d ? 'difficulty' and (jsonb_typeof(d -> 'difficulty') <> 'string' or (d ->> 'difficulty') not in ('easy','medium','hard')))
     or (d ? 'tableRole' and (jsonb_typeof(d -> 'tableRole') <> 'string' or (d ->> 'tableRole') not in ('main','soup','side','sambal','staple','drink'))) then
    raise exception using errcode = '23514', message = 'invalid private recipe draft classification';
  end if;
  foreach k in array array['durationMinutes','prepMinutes','cookMinutes','servings'] loop
    if d ? k then
      if jsonb_typeof(d -> k) <> 'number' then
        raise exception using errcode = '23514', message = 'invalid private recipe draft number';
      end if;
      n := (d ->> k)::numeric;
      if trunc(n) <> n or n < (case when k = 'servings' then 1 else 0 end)
          or n > (case when k = 'servings' then 500 else 10080 end) then
        raise exception using errcode = '23514', message = 'private recipe draft number out of bounds';
      end if;
    end if;
  end loop;

  foreach k in array array['flavors','dietaryTags','allergens','equipment','tipsId','tipsEn','alternativesId','alternativesEn'] loop
    if not (d ? k) then continue; end if;
    if jsonb_typeof(d -> k) <> 'array' then
      raise exception using errcode = '23514', message = 'invalid private recipe draft list';
    end if;
    if jsonb_array_length(d -> k) > 40 then
      raise exception using errcode = '23514', message = 'private recipe draft list too long';
    end if;
    for element in select jsonb_array_elements(d -> k) loop
      if jsonb_typeof(element) <> 'string' or char_length(element #>> '{}') > 500 then
        raise exception using errcode = '23514', message = 'invalid private recipe draft list value';
      end if;
    end loop;
  end loop;

  if d ? 'ingredients' then
    if jsonb_typeof(d -> 'ingredients') <> 'array' then
      raise exception using errcode = '23514', message = 'ingredients must be a private recipe draft array';
    end if;
    if jsonb_array_length(d -> 'ingredients') > 120 then
      raise exception using errcode = '23514', message = 'too many private recipe draft ingredients';
    end if;
    for item in select jsonb_array_elements(d -> 'ingredients') loop
      if jsonb_typeof(item) <> 'object' then
        raise exception using errcode = '23514', message = 'invalid private recipe draft ingredient';
      end if;
      if (item - ingredient_keys) <> '{}'::jsonb
         or jsonb_typeof(item -> 'quantity') is distinct from 'number' then
        raise exception using errcode = '23514', message = 'invalid private recipe draft ingredient fields';
      end if;
      if (item ->> 'quantity')::numeric not between 0 and 100000 then
        raise exception using errcode = '23514', message = 'private recipe draft ingredient quantity out of bounds';
      end if;
      foreach k in array array['nameId','nameEn','unit'] loop
        if jsonb_typeof(item -> k) is distinct from 'string'
           or char_length(item ->> k) > (case when k = 'unit' then 32 else 160 end) then
          raise exception using errcode = '23514', message = 'invalid private recipe draft ingredient text';
        end if;
      end loop;
      foreach k in array array['substituteHintId','substituteHintEn'] loop
        if item ? k and (jsonb_typeof(item -> k) <> 'string' or char_length(item ->> k) > 500) then
          raise exception using errcode = '23514', message = 'invalid private recipe draft substitution hint';
        end if;
      end loop;
      if (item ? 'ingredientId' and (jsonb_typeof(item -> 'ingredientId') <> 'string'
                                  or (item ->> 'ingredientId') !~ '^ing_[a-zA-Z0-9_-]{1,92}$'))
          or (item ? 'optional' and jsonb_typeof(item -> 'optional') <> 'boolean') then
        raise exception using errcode = '23514', message = 'invalid private recipe draft ingredient metadata';
      end if;
    end loop;
  end if;

  if d ? 'steps' then
    if jsonb_typeof(d -> 'steps') <> 'array' then
      raise exception using errcode = '23514', message = 'steps must be a private recipe draft array';
    end if;
    if jsonb_array_length(d -> 'steps') > 80 then
      raise exception using errcode = '23514', message = 'too many private recipe draft steps';
    end if;
    for item in select jsonb_array_elements(d -> 'steps') loop
      if jsonb_typeof(item) <> 'object' then
        raise exception using errcode = '23514', message = 'invalid private recipe draft step';
      end if;
      if (item - step_keys) <> '{}'::jsonb or jsonb_typeof(item -> 'id') is distinct from 'string'
         or (item ->> 'id') !~ '^[a-zA-Z0-9_-]{1,96}$' or (item ->> 'id') = any(seen_step_ids) then
        raise exception using errcode = '23514', message = 'invalid or duplicate private recipe draft step ID';
      end if;
      seen_step_ids := array_append(seen_step_ids,item ->> 'id');
      foreach k in array array['titleId','titleEn','instructionId','instructionEn'] loop
        if jsonb_typeof(item -> k) is distinct from 'string'
           or char_length(item ->> k) > (case when k in ('titleId','titleEn') then 160 else 2000 end) then
          raise exception using errcode = '23514', message = 'invalid private recipe draft step text';
        end if;
      end loop;
      if item ? 'timerSeconds' then
        if jsonb_typeof(item -> 'timerSeconds') <> 'number' then
          raise exception using errcode = '23514', message = 'invalid private recipe draft timer';
        end if;
        n := (item ->> 'timerSeconds')::numeric;
        if trunc(n) <> n or n not between 0 and 86400 then
          raise exception using errcode = '23514', message = 'private recipe draft timer out of bounds';
        end if;
      end if;
      if (item ? 'isPrep' and jsonb_typeof(item -> 'isPrep') <> 'boolean') or
         (item ? 'animationType' and (jsonb_typeof(item -> 'animationType') <> 'string'
           or (item ->> 'animationType') not in ('steam','sizzle','prep','plate'))) then
        raise exception using errcode = '23514', message = 'invalid private recipe draft step metadata';
      end if;
    end loop;
  end if;

  if tg_op = 'INSERT' then
    new.created_at := clock_timestamp();
    new.updated_at := new.created_at;
  else
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id
       or new.status is distinct from old.status or new.created_at is distinct from old.created_at then
      raise exception using errcode = '23514', message = 'immutable private recipe draft metadata';
    end if;
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function descip_private.validate_personal_recipe_body() from public, anon, authenticated, service_role;
create trigger descip_validate_personal_recipe_body before insert or update on public.personal_recipes
for each row execute function descip_private.validate_personal_recipe_body();

-- Restrict web-role writes to one row per statement, including accidentally
-- unfiltered PostgREST updates/deletes. Trusted Auth cascade remains separate.
create function descip_private.limit_personal_recipe_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon','authenticated','service_role') then
    if (select count(*) from (select 1 from changed_drafts limit 2) affected) > 1 then
      raise exception using errcode = '23514', message = 'write one private recipe draft at a time';
    end if;
  end if;
  return null;
end;
$$;
revoke all on function descip_private.limit_personal_recipe_write() from public, anon, authenticated, service_role;

create trigger descip_single_personal_recipe_insert after insert on public.personal_recipes
referencing new table as changed_drafts for each statement
execute function descip_private.limit_personal_recipe_write();

create trigger descip_single_personal_recipe_update after update on public.personal_recipes
referencing new table as changed_drafts for each statement
execute function descip_private.limit_personal_recipe_write();

create trigger descip_single_personal_recipe_delete after delete on public.personal_recipes
referencing old table as changed_drafts for each statement
execute function descip_private.limit_personal_recipe_write();
