-- Account-private snapshots match the planner's and shopping list's batch saves.
create table public.meal_plan_weeks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_start date not null check (
    week_start between date '1900-01-01' and date '2200-12-31'
    and extract(isodow from week_start) = 1
  ),
  revision integer not null default 0 check (revision >= 0),
  entries jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(entries) = 'array' then jsonb_array_length(entries) <= 100 else false end
    and octet_length(entries::text) <= 131072
  ),
  primary key (user_id, week_start)
);

create table public.user_shopping_lists (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  revision integer not null default 0 check (revision >= 0),
  items jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) <= 250 else false end
    and octet_length(items::text) <= 131072
  )
);

alter table public.meal_plan_weeks enable row level security;
alter table public.user_shopping_lists enable row level security;
revoke all on table public.meal_plan_weeks, public.user_shopping_lists from public, anon, authenticated, service_role;
grant select (user_id, week_start, revision, entries) on table public.meal_plan_weeks to authenticated;
grant select (user_id, revision, items) on table public.user_shopping_lists to authenticated;

create policy meal_plan_weeks_read_approved_self on public.meal_plan_weeks for select to authenticated
  using (
    user_id = (select auth.uid())
    and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles p where p.id = meal_plan_weeks.user_id and p.status = 'approved')
  );

create policy user_shopping_lists_read_approved_self on public.user_shopping_lists for select to authenticated
  using (
    user_id = (select auth.uid())
    and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles p where p.id = user_shopping_lists.user_id and p.status = 'approved')
  );

create function descip_private.reject_planning_scope_mutation()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  raise exception 'Planning snapshot scope cannot change' using errcode = '23514';
end;
$$;

create trigger descip_meal_plan_scope_immutable before update on public.meal_plan_weeks
  for each row when (old.user_id is distinct from new.user_id or old.week_start is distinct from new.week_start)
  execute function descip_private.reject_planning_scope_mutation();
create trigger descip_shopping_scope_immutable before update on public.user_shopping_lists
  for each row when (old.user_id is distinct from new.user_id)
  execute function descip_private.reject_planning_scope_mutation();

create function descip_private.planning_text_ok(p_value jsonb, p_max integer)
returns boolean language sql immutable security invoker set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(p_value) = 'string'
    and char_length(p_value #>> '{}') <= p_max
    and btrim(p_value #>> '{}') <> ''
    and (p_value #>> '{}') !~ '[[:cntrl:]]',
    false
  );
$$;

create function descip_private.planning_token_ok(p_value jsonb)
returns boolean language sql immutable security invoker set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(p_value) = 'string'
    and ((p_value #>> '{}') collate pg_catalog."C") ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$',
    false
  );
$$;

create function descip_private.planning_quantity_ok(p_value jsonb, p_min numeric, p_max numeric)
returns boolean language plpgsql immutable security invoker set search_path = ''
as $$
declare
  v_quantity numeric;
begin
  if jsonb_typeof(p_value) is distinct from 'number' then return false; end if;
  v_quantity := (p_value #>> '{}')::numeric;
  return v_quantity between p_min and p_max and scale(trim_scale(v_quantity)) <= 6;
end;
$$;

create function descip_private.planning_date(p_value jsonb)
returns date language plpgsql immutable security invoker set search_path = ''
as $$
declare
  v_date date;
begin
  if jsonb_typeof(p_value) is distinct from 'string'
    or ((p_value #>> '{}') collate pg_catalog."C") !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Planning payload requires an ISO calendar date' using errcode = '22023';
  end if;
  begin
    v_date := (p_value #>> '{}')::date;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Planning payload has an invalid calendar date' using errcode = '22023';
  end;
  if v_date not between date '1900-01-01' and date '2200-12-31' then
    raise exception 'Planning calendar date is out of range' using errcode = '22023';
  end if;
  return v_date;
end;
$$;

create function descip_private.validate_planning_batch(p_kind text, p_week date, p_payload jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_item jsonb;
  v_id text;
  v_seen text[] := array[]::text[];
  v_date date;
  v_limit integer := case when p_kind = 'meal' then 100 else 250 end;
  v_required text[];
  v_allowed text[];
begin
  if jsonb_typeof(p_payload) is distinct from 'array' then
    raise exception 'Planning batch must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload) > v_limit or octet_length(p_payload::text) > 131072 then
    raise exception 'Planning batch is too large' using errcode = '22023';
  end if;

  if p_kind = 'meal' then
    v_required := array['id','dateISO','slot','recipeId','servings'];
    v_allowed := v_required;
  else
    v_required := array['id','nameId','nameEn','quantity','unit','purchased','sourceLabel'];
    v_allowed := v_required || array['ingredientId','quantityBasis','mealPlanWeekStart','mealPlanPurchasedQuantity','excludedByKitchen'];
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_payload) loop
    if jsonb_typeof(v_item) is distinct from 'object' or not (v_item ?& v_required) then
      raise exception 'Planning batch entry is missing required fields' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_object_keys(v_item) as k(field) where not (k.field = any(v_allowed)))
      or not descip_private.planning_token_ok(v_item -> 'id') then
      raise exception 'Planning batch entry contains unsupported fields or ID' using errcode = '22023';
    end if;
    v_id := v_item ->> 'id';
    if v_id = any(v_seen) then
      raise exception 'Planning batch contains a duplicate item ID' using errcode = '22023';
    end if;
    v_seen := array_append(v_seen, v_id);

    if p_kind = 'meal' then
      v_date := descip_private.planning_date(v_item -> 'dateISO');
      if v_date not between p_week and p_week + 6
        or jsonb_typeof(v_item -> 'slot') is distinct from 'string'
        or (v_item ->> 'slot') not in ('breakfast','lunch','dinner','snack')
        or not descip_private.planning_token_ok(v_item -> 'recipeId')
        or not descip_private.planning_quantity_ok(v_item -> 'servings',1,1000) then
        raise exception 'Invalid meal entry or date outside its week' using errcode = '22023';
      end if;
    else
      if not descip_private.planning_text_ok(v_item -> 'nameId',160)
        or not descip_private.planning_text_ok(v_item -> 'nameEn',160)
        or not descip_private.planning_text_ok(v_item -> 'unit',32)
        or not descip_private.planning_text_ok(v_item -> 'sourceLabel',2048)
        or not descip_private.planning_quantity_ok(v_item -> 'quantity',0,100000)
        or jsonb_typeof(v_item -> 'purchased') is distinct from 'boolean'
        or (v_item ? 'ingredientId' and not descip_private.planning_token_ok(v_item -> 'ingredientId'))
        or (v_item ? 'excludedByKitchen' and jsonb_typeof(v_item -> 'excludedByKitchen') is distinct from 'boolean')
        or (v_item ? 'quantityBasis' and (
          jsonb_typeof(v_item -> 'quantityBasis') is distinct from 'string'
          or (v_item ->> 'quantityBasis') not in ('raw','pantry-shortage')
        )) then
        raise exception 'Invalid shopping item' using errcode = '22023';
      end if;
      if v_item ? 'mealPlanWeekStart' then
        v_date := descip_private.planning_date(v_item -> 'mealPlanWeekStart');
        if extract(isodow from v_date) <> 1 or v_item ->> 'quantityBasis' = 'pantry-shortage' then
          raise exception 'Invalid shopping week provenance' using errcode = '22023';
        end if;
      end if;
      if v_item ? 'mealPlanPurchasedQuantity' and (
        not (v_item ? 'mealPlanWeekStart')
        or (v_item -> 'purchased') is distinct from 'true'::jsonb
        or not descip_private.planning_quantity_ok(v_item -> 'mealPlanPurchasedQuantity',0,100000)
      ) then
        raise exception 'Invalid shopping purchase credit' using errcode = '22023';
      end if;
    end if;
  end loop;
end;
$$;

create function descip_private.save_planning_snapshot(
  p_kind text, p_week date, p_expected_revision integer, p_payload jsonb
)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_user uuid := auth.uid();
  v_revision integer;
  v_current jsonb;
begin
  if v_user is null or (v_claims ->> 'role') is distinct from 'authenticated'
    or (v_claims ->> 'sub') is distinct from v_user::text
    or (v_claims -> 'is_anonymous') is distinct from 'false'::jsonb then
    raise exception 'Approved membership required' using errcode = '42501';
  end if;
  -- Membership changes and writes are ordered within the database.
  perform 1 from public.profiles p where p.id = v_user and p.status = 'approved' for share;
  if not found then raise exception 'Approved membership required' using errcode = '42501'; end if;

  if p_expected_revision is null or p_expected_revision < 0
    or p_kind is null or p_kind not in ('meal','shopping')
    or (p_kind = 'meal' and (
      p_week is null or p_week not between date '1900-01-01' and date '2200-12-31'
      or extract(isodow from p_week) <> 1
    ))
    or (p_kind = 'shopping' and p_week is not null) then
    raise exception 'Invalid planning scope or revision' using errcode = '22023';
  end if;

  perform descip_private.validate_planning_batch(p_kind,p_week,p_payload);
  if p_kind = 'meal' then
    insert into public.meal_plan_weeks (user_id,week_start) values (v_user,p_week)
    on conflict (user_id,week_start) do nothing;
    select p.revision,p.entries into strict v_revision,v_current
    from public.meal_plan_weeks p where p.user_id = v_user and p.week_start = p_week for update;
  else
    insert into public.user_shopping_lists (user_id) values (v_user)
    on conflict (user_id) do nothing;
    select s.revision,s.items into strict v_revision,v_current
    from public.user_shopping_lists s where s.user_id = v_user for update;
  end if;

  -- Equal payload at the current revision or an exact replay of the immediately
  -- preceding edit does not duplicate entries, generate IDs, or bump the revision.
  if p_payload = v_current and p_expected_revision in (v_revision, v_revision - 1) then
    return v_revision;
  end if;
  if p_expected_revision <> v_revision then
    raise exception 'Planning snapshot changed; reload before editing' using errcode = '40001';
  end if;
  if v_revision = 2147483647 then
    raise exception 'Planning snapshot revision limit reached' using errcode = '54000';
  end if;

  v_revision := v_revision + 1;
  if p_kind = 'meal' then
    update public.meal_plan_weeks p set revision = v_revision, entries = p_payload
    where p.user_id = v_user and p.week_start = p_week;
  else
    update public.user_shopping_lists s set revision = v_revision, items = p_payload
    where s.user_id = v_user;
  end if;
  return v_revision;
end;
$$;

revoke all on function descip_private.reject_planning_scope_mutation(),
  descip_private.planning_text_ok(jsonb,integer), descip_private.planning_token_ok(jsonb),
  descip_private.planning_quantity_ok(jsonb,numeric,numeric), descip_private.planning_date(jsonb),
  descip_private.validate_planning_batch(text,date,jsonb),
  descip_private.save_planning_snapshot(text,date,integer,jsonb)
  from public, anon, authenticated, service_role;

-- Pre-bind callers to precisely the two authorized operations without exposing
-- the private schema or granting direct write access to either table.
create function public.save_meal_plan_week(p_week_start date, p_expected_revision integer, p_entries jsonb)
returns integer language sql security invoker set search_path = ''
begin atomic
  select descip_private.save_planning_snapshot('meal',p_week_start,p_expected_revision,p_entries);
end;

create function public.save_shopping_list(p_expected_revision integer, p_items jsonb)
returns integer language sql security invoker set search_path = ''
begin atomic
  select descip_private.save_planning_snapshot('shopping',null,p_expected_revision,p_items);
end;

revoke all on function public.save_meal_plan_week(date,integer,jsonb),
  public.save_shopping_list(integer,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_meal_plan_week(date,integer,jsonb),
  public.save_shopping_list(integer,jsonb),
  descip_private.save_planning_snapshot(text,date,integer,jsonb) to authenticated;
