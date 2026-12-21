-- Community Center: roadmap, release notes, knowledge articles (Owner-managed), feedback & ideas with votes/comments/reports,
-- contributor recognition (consent based) and voluntary-support settings/transparency reports.
-- Tables live in descip_private (not exposed by PostgREST, RLS on, no grants). All access goes through the public RPCs below:
-- approved non-anonymous members read/write their own; the Owner manages; author identity is never returned; Owner actions are audited.
-- Rollback: supabase/rollback/20261221030000_descip_community_center_rollback.sql

create table descip_private.center_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('roadmap', 'release', 'article')),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  category text not null default '' check (category ~ '^[a-z0-9_-]{0,40}$'),
  status text not null default '' check (status in ('', 'planned', 'considering', 'in_progress', 'completed')),
  version text not null default '' check (length(version) <= 24),
  title_id text not null check (length(title_id) between 1 and 160),
  title_en text not null check (length(title_en) between 1 and 160),
  summary_id text not null default '' check (length(summary_id) <= 400),
  summary_en text not null default '' check (length(summary_en) <= 400),
  body_id text not null default '' check (length(body_id) <= 12000),
  body_en text not null default '' check (length(body_en) <= 12000),
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (kind, slug),
  check ((kind = 'roadmap') = (status <> '')),
  check (kind <> 'release' or category in ('new_feature', 'improvement', 'bug_fix', 'announcement', 'maintenance')),
  check (kind <> 'article' or category in ('getting_started', 'how_to', 'cooking_guides', 'kitchen_tips', 'recipe_contribution', 'cooksnap', 'community_guidelines', 'faq', 'developer'))
);
create index center_entries_list on descip_private.center_entries (kind, published, (coalesce(published_at, created_at)) desc, id);

create table descip_private.center_entry_history (
  id bigint generated always as identity primary key,
  entry_id uuid not null references descip_private.center_entries(id) on delete cascade,
  from_status text not null,
  to_status text not null,
  changed_at timestamptz not null default clock_timestamp()
);
create index center_entry_history_entry on descip_private.center_entry_history (entry_id, id);

create table descip_private.center_feedback (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('feedback', 'bug', 'idea')),
  category text not null check (category in ('cooking', 'pantry', 'community', 'recipes', 'design', 'performance', 'other')),
  title text not null check (length(title) between 3 and 120),
  body text not null default '' check (length(body) <= 2000),
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'planned', 'in_progress', 'completed', 'declined')),
  hidden boolean not null default false,
  vote_count integer not null default 0 check (vote_count >= 0),
  comment_count integer not null default 0 check (comment_count >= 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index center_feedback_new on descip_private.center_feedback (hidden, status, created_at desc, id);
create index center_feedback_top on descip_private.center_feedback (hidden, vote_count desc, created_at desc);
create index center_feedback_author on descip_private.center_feedback (author_id, created_at);

create table descip_private.center_feedback_votes (
  feedback_id uuid not null references descip_private.center_feedback(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (feedback_id, user_id)
);
create index center_feedback_votes_user on descip_private.center_feedback_votes (user_id, created_at);

create table descip_private.center_feedback_comments (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references descip_private.center_feedback(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 500),
  hidden boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index center_feedback_comments_page on descip_private.center_feedback_comments (feedback_id, created_at, id);
create index center_feedback_comments_author on descip_private.center_feedback_comments (author_id, created_at);

create table descip_private.center_feedback_reports (
  feedback_id uuid not null references descip_private.center_feedback(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason text not null default '' check (length(reason) <= 300),
  created_at timestamptz not null default clock_timestamp(),
  primary key (feedback_id, user_id)
);
create index center_feedback_reports_user on descip_private.center_feedback_reports (user_id, created_at);

create table descip_private.center_contributors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete cascade,
  display_name text not null check (length(display_name) between 2 and 60),
  categories text[] not null default '{}' check (categories <@ array['recipes', 'photography', 'development', 'translation', 'documentation', 'moderation', 'bug_reports']::text[] and cardinality(categories) <= 7),
  contributions jsonb not null default '[]' check (jsonb_typeof(contributions) = 'array' and octet_length(contributions::text) <= 4000),
  consent_at timestamptz,
  consent_note text not null default '' check (length(consent_note) <= 300),
  published boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  check (not published or consent_at is not null)
);
create index center_contributors_list on descip_private.center_contributors (published, lower(display_name));

create table descip_private.center_support_settings (
  id boolean primary key default true check (id),
  page_visible boolean not null default false,
  goal_id text not null default '' check (length(goal_id) <= 600),
  goal_en text not null default '' check (length(goal_en) <= 600),
  uses text[] not null default '{}' check (uses <@ array['hosting', 'database', 'photo_storage', 'domain', 'maintenance', 'open_source']::text[]),
  monthly_target numeric(12, 2) check (monthly_target is null or monthly_target >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 5),
  updated_at timestamptz not null default clock_timestamp()
);
insert into descip_private.center_support_settings (id) values (true);

create table descip_private.center_support_reports (
  id uuid primary key default gen_random_uuid(),
  period_label text not null check (length(period_label) between 3 and 40),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  received numeric(14, 2) not null check (received >= 0),
  spent numeric(14, 2) not null check (spent >= 0),
  breakdown jsonb not null default '[]' check (jsonb_typeof(breakdown) = 'array' and jsonb_array_length(breakdown) <= 12),
  note_id text not null default '' check (length(note_id) <= 600),
  note_en text not null default '' check (length(note_en) <= 600),
  published boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index center_support_reports_list on descip_private.center_support_reports (published, period_end desc);

do $$ declare t text; begin
  foreach t in array array['center_entries', 'center_entry_history', 'center_feedback', 'center_feedback_votes', 'center_feedback_comments',
    'center_feedback_reports', 'center_contributors', 'center_support_settings', 'center_support_reports'] loop
    execute format('alter table descip_private.%I enable row level security', t);
    execute format('revoke all on table descip_private.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- triggers
create function descip_private.center_entry_before() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if new.published and new.published_at is null then new.published_at := clock_timestamp(); end if;
  if tg_op = 'UPDATE' and new.kind = 'roadmap' and new.status is distinct from old.status then
    insert into descip_private.center_entry_history (entry_id, from_status, to_status) values (new.id, old.status, new.status);
  end if;
  return new;
end $$;
revoke all on function descip_private.center_entry_before() from public, anon, authenticated, service_role;
create trigger center_entry_before before insert or update on descip_private.center_entries for each row execute function descip_private.center_entry_before();

create function descip_private.center_vote_count() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then update descip_private.center_feedback set vote_count = vote_count + 1 where id = new.feedback_id;
  else update descip_private.center_feedback set vote_count = greatest(vote_count - 1, 0) where id = old.feedback_id; end if;
  return null;
end $$;
revoke all on function descip_private.center_vote_count() from public, anon, authenticated, service_role;
create trigger center_vote_count after insert or delete on descip_private.center_feedback_votes for each row execute function descip_private.center_vote_count();

create function descip_private.center_comment_count() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then update descip_private.center_feedback set comment_count = comment_count + 1 where id = new.feedback_id;
  else update descip_private.center_feedback set comment_count = greatest(comment_count - 1, 0) where id = old.feedback_id; end if;
  return null;
end $$;
revoke all on function descip_private.center_comment_count() from public, anon, authenticated, service_role;
create trigger center_comment_count after insert or delete on descip_private.center_feedback_comments for each row execute function descip_private.center_comment_count();

-- Three distinct reporters hide an idea until the Owner decides.
create function descip_private.center_report_hide() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from descip_private.center_feedback_reports r where r.feedback_id = new.feedback_id) >= 3 then
    update descip_private.center_feedback set hidden = true where id = new.feedback_id;
  end if;
  return null;
end $$;
revoke all on function descip_private.center_report_hide() from public, anon, authenticated, service_role;
create trigger center_report_hide after insert on descip_private.center_feedback_reports for each row execute function descip_private.center_report_hide();

create trigger center_feedback_quota before insert on descip_private.center_feedback for each row execute function descip_private.enforce_daily_quota('5', 'author_id');
create trigger center_vote_quota before insert on descip_private.center_feedback_votes for each row execute function descip_private.enforce_daily_quota('100', 'user_id');
create trigger center_comment_quota before insert on descip_private.center_feedback_comments for each row execute function descip_private.enforce_daily_quota('30', 'author_id');
create trigger center_report_quota before insert on descip_private.center_feedback_reports for each row execute function descip_private.enforce_daily_quota('30', 'user_id');

-- ---------------------------------------------------------------- helpers
create function descip_private.center_member() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := (select auth.uid());
begin
  if v is null or not descip_private.current_member_approved() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return v;
end $$;
revoke all on function descip_private.center_member() from public, anon, authenticated, service_role;

create function descip_private.center_like(p text) returns text language sql immutable set search_path = '' as $$
  select '%' || replace(replace(replace(left(coalesce(p, ''), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;
revoke all on function descip_private.center_like(text) from public, anon, authenticated, service_role;

create function descip_private.center_page(p_size integer, p_offset integer) returns integer language sql immutable set search_path = '' as $$
  select least(greatest(coalesce(p_size, 20), 1), 50)
$$;
revoke all on function descip_private.center_page(integer, integer) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- reads (members)
create function public.center_entries_page(p_kind text, p_status text default null, p_category text default null, p_search text default null,
  p_offset integer default 0, p_page_size integer default 20)
returns table (id uuid, kind text, slug text, category text, status text, version text, title_id text, title_en text, summary_id text, summary_en text,
  published boolean, published_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_owner boolean := descip_private.is_owner(v);
begin
  if p_kind not in ('roadmap', 'release', 'article') then raise exception 'Invalid kind' using errcode = '22023'; end if;
  return query
    select e.id, e.kind, e.slug, e.category, e.status, e.version, e.title_id, e.title_en, e.summary_id, e.summary_en, e.published, e.published_at, e.updated_at
    from descip_private.center_entries e
    where e.kind = p_kind and (e.published or v_owner)
      and (p_status is null or e.status = p_status) and (p_category is null or e.category = p_category)
      and (p_search is null or p_search = '' or e.title_id ilike descip_private.center_like(p_search) or e.title_en ilike descip_private.center_like(p_search)
           or e.summary_id ilike descip_private.center_like(p_search) or e.summary_en ilike descip_private.center_like(p_search))
    order by coalesce(e.published_at, e.created_at) desc, e.id
    offset least(greatest(coalesce(p_offset, 0), 0), 5000) limit descip_private.center_page(p_page_size, p_offset);
end $$;

create function public.center_entry_get(p_id uuid)
returns table (id uuid, kind text, slug text, category text, status text, version text, title_id text, title_en text, summary_id text, summary_en text,
  body_id text, body_en text, published boolean, published_at timestamptz, updated_at timestamptz, history jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_owner boolean := descip_private.is_owner(v);
begin
  return query
    select e.id, e.kind, e.slug, e.category, e.status, e.version, e.title_id, e.title_en, e.summary_id, e.summary_en, e.body_id, e.body_en, e.published, e.published_at, e.updated_at,
      coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status, 'at', h.changed_at) order by h.id)
                from descip_private.center_entry_history h where h.entry_id = e.id), '[]'::jsonb)
    from descip_private.center_entries e where e.id = p_id and (e.published or v_owner);
end $$;

create function public.center_feedback_page(p_kind text default null, p_status text default null, p_category text default null, p_search text default null,
  p_sort text default 'new', p_mine boolean default false, p_offset integer default 0, p_page_size integer default 20)
returns table (id uuid, kind text, category text, title text, body text, status text, vote_count integer, comment_count integer, created_at timestamptz,
  mine boolean, voted boolean, hidden boolean, reports integer)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_owner boolean := descip_private.is_owner(v);
begin
  return query
    select f.id, f.kind, f.category, f.title, f.body, f.status, f.vote_count, f.comment_count, f.created_at, f.author_id = v,
      exists (select 1 from descip_private.center_feedback_votes x where x.feedback_id = f.id and x.user_id = v), f.hidden,
      case when v_owner then (select count(*)::integer from descip_private.center_feedback_reports r where r.feedback_id = f.id) else 0 end
    from descip_private.center_feedback f
    where (not f.hidden or v_owner or f.author_id = v)
      and (not p_mine or f.author_id = v)
      and (p_kind is null or f.kind = p_kind) and (p_status is null or f.status = p_status) and (p_category is null or f.category = p_category)
      and (p_search is null or p_search = '' or f.title ilike descip_private.center_like(p_search) or f.body ilike descip_private.center_like(p_search))
    order by case when p_sort = 'top' then f.vote_count end desc nulls last, f.created_at desc, f.id
    offset least(greatest(coalesce(p_offset, 0), 0), 5000) limit descip_private.center_page(p_page_size, p_offset);
end $$;

create function public.center_feedback_comments_page(p_feedback_id uuid, p_offset integer default 0, p_page_size integer default 20)
returns table (id uuid, body text, created_at timestamptz, mine boolean, hidden boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_owner boolean := descip_private.is_owner(v);
begin
  return query
    select c.id, c.body, c.created_at, c.author_id = v, c.hidden
    from descip_private.center_feedback_comments c join descip_private.center_feedback f on f.id = c.feedback_id
    where c.feedback_id = p_feedback_id and (not f.hidden or v_owner or f.author_id = v) and (not c.hidden or v_owner or c.author_id = v)
    order by c.created_at, c.id offset least(greatest(coalesce(p_offset, 0), 0), 5000) limit descip_private.center_page(p_page_size, p_offset);
end $$;

create function public.center_contributors_page(p_offset integer default 0, p_page_size integer default 30, p_all boolean default false)
returns table (id uuid, display_name text, categories text[], contributions jsonb, published boolean, consented boolean, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_owner boolean := descip_private.is_owner(v);
begin
  return query
    select c.id, c.display_name, c.categories, c.contributions, c.published, c.consent_at is not null, c.user_id = v
    from descip_private.center_contributors c
    where (c.published and c.consent_at is not null) or ((v_owner and p_all) or c.user_id = v)
    order by lower(c.display_name), c.id offset least(greatest(coalesce(p_offset, 0), 0), 5000) limit descip_private.center_page(p_page_size, p_offset);
end $$;

create function public.center_support_get()
returns table (page_visible boolean, goal_id text, goal_en text, uses text[], monthly_target numeric, currency text, links jsonb, reports jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_owner boolean := descip_private.is_owner(v);
begin
  return query
    select s.page_visible, s.goal_id, s.goal_en, s.uses, s.monthly_target, s.currency,
      case when s.page_visible or v_owner then (select coalesce(jsonb_agg(l), '[]'::jsonb) from jsonb_array_elements(s.links) l where v_owner or (l ->> 'enabled') = 'true') else '[]'::jsonb end,
      case when s.page_visible or v_owner then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'period', r.period_label, 'start', r.period_start, 'end', r.period_end,
        'currency', r.currency, 'received', r.received, 'spent', r.spent, 'breakdown', r.breakdown, 'note_id', r.note_id, 'note_en', r.note_en, 'published', r.published)
        order by r.period_end desc) from (select * from descip_private.center_support_reports x where x.published or v_owner order by x.period_end desc limit 12) r), '[]'::jsonb)
      else '[]'::jsonb end
    from descip_private.center_support_settings s;
end $$;

-- ---------------------------------------------------------------- writes (members)
create function public.center_feedback_submit(p_kind text, p_category text, p_title text, p_body text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_id uuid;
begin
  insert into descip_private.center_feedback (author_id, kind, category, title, body)
    values (v, p_kind, p_category, btrim(coalesce(p_title, '')), btrim(coalesce(p_body, ''))) returning id into v_id;
  return v_id;
end $$;

create function public.center_feedback_vote(p_id uuid, p_on boolean default true)
returns integer language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_count integer;
begin
  if not exists (select 1 from descip_private.center_feedback f where f.id = p_id and (not f.hidden)) then raise exception 'Not open' using errcode = '42501'; end if;
  if p_on then insert into descip_private.center_feedback_votes (feedback_id, user_id) values (p_id, v) on conflict do nothing;
  else delete from descip_private.center_feedback_votes where feedback_id = p_id and user_id = v; end if;
  select f.vote_count into v_count from descip_private.center_feedback f where f.id = p_id;
  return v_count;
end $$;

create function public.center_feedback_comment(p_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member(); v_new uuid;
begin
  if not exists (select 1 from descip_private.center_feedback f where f.id = p_id and not f.hidden) then raise exception 'Not open' using errcode = '42501'; end if;
  insert into descip_private.center_feedback_comments (feedback_id, author_id, body) values (p_id, v, btrim(coalesce(p_body, ''))) returning id into v_new;
  return v_new;
end $$;

create function public.center_feedback_report(p_id uuid, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member();
begin
  if not exists (select 1 from descip_private.center_feedback f where f.id = p_id and not f.hidden) then raise exception 'Not open' using errcode = '42501'; end if;
  insert into descip_private.center_feedback_reports (feedback_id, user_id, reason) values (p_id, v, left(coalesce(p_reason, ''), 300)) on conflict do nothing;
end $$;

create function public.center_feedback_delete_own(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member();
begin delete from descip_private.center_feedback where id = p_id and author_id = v; end $$;

create function public.center_contributor_request(p_display_name text, p_categories text[], p_consent boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member();
begin
  if p_consent is not true then raise exception 'Consent is required' using errcode = '22023'; end if;
  insert into descip_private.center_contributors (user_id, display_name, categories, consent_at)
    values (v, btrim(coalesce(p_display_name, '')), coalesce(p_categories, '{}'), clock_timestamp())
  on conflict (user_id) do update set display_name = excluded.display_name, categories = excluded.categories, consent_at = excluded.consent_at, published = false;
end $$;

create function public.center_contributor_withdraw()
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.center_member();
begin delete from descip_private.center_contributors where user_id = v; end $$;

-- ---------------------------------------------------------------- writes (Owner, audited)
create function public.center_owner_entry_save(p_entry jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner(); v_id uuid := nullif(p_entry ->> 'id', '')::uuid;
begin
  if v_id is null then
    insert into descip_private.center_entries (kind, slug, category, status, version, title_id, title_en, summary_id, summary_en, body_id, body_en, published, created_by)
    values (p_entry ->> 'kind', p_entry ->> 'slug', coalesce(p_entry ->> 'category', ''), coalesce(p_entry ->> 'status', ''), coalesce(p_entry ->> 'version', ''),
      p_entry ->> 'title_id', p_entry ->> 'title_en', coalesce(p_entry ->> 'summary_id', ''), coalesce(p_entry ->> 'summary_en', ''),
      coalesce(p_entry ->> 'body_id', ''), coalesce(p_entry ->> 'body_en', ''), coalesce((p_entry ->> 'published')::boolean, false), v) returning id into v_id;
  else
    update descip_private.center_entries set slug = p_entry ->> 'slug', category = coalesce(p_entry ->> 'category', ''), status = coalesce(p_entry ->> 'status', ''),
      version = coalesce(p_entry ->> 'version', ''), title_id = p_entry ->> 'title_id', title_en = p_entry ->> 'title_en',
      summary_id = coalesce(p_entry ->> 'summary_id', ''), summary_en = coalesce(p_entry ->> 'summary_en', ''),
      body_id = coalesce(p_entry ->> 'body_id', ''), body_en = coalesce(p_entry ->> 'body_en', ''), published = coalesce((p_entry ->> 'published')::boolean, false)
    where id = v_id and kind = p_entry ->> 'kind';
    if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  end if;
  perform descip_private.write_owner_audit(v, 'center.entry.save', (p_entry ->> 'kind') || ' ' || v_id::text);
  return v_id;
end $$;

create function public.center_owner_entry_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner();
begin
  delete from descip_private.center_entries where id = p_id;
  perform descip_private.write_owner_audit(v, 'center.entry.delete', p_id::text);
end $$;

create function public.center_owner_feedback_set(p_id uuid, p_status text, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner();
begin
  update descip_private.center_feedback set status = p_status, hidden = coalesce(p_hidden, hidden), updated_at = clock_timestamp() where id = p_id;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  perform descip_private.write_owner_audit(v, 'center.feedback.set', p_id::text || ' ' || p_status || case when p_hidden then ' hidden' else '' end);
end $$;

create function public.center_owner_comment_hide(p_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner();
begin
  update descip_private.center_feedback_comments set hidden = coalesce(p_hidden, true) where id = p_id;
  perform descip_private.write_owner_audit(v, 'center.comment.hide', p_id::text);
end $$;

create function public.center_owner_contributor_save(p_contributor jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner(); v_id uuid := nullif(p_contributor ->> 'id', '')::uuid;
        v_cats text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_contributor -> 'categories', '[]'::jsonb))), '{}');
        v_pub boolean := coalesce((p_contributor ->> 'published')::boolean, false);
begin
  if v_id is null then
    -- A listing for someone without an account needs a written consent note.
    if v_pub and length(btrim(coalesce(p_contributor ->> 'consent_note', ''))) < 3 then raise exception 'Consent note required' using errcode = '22023'; end if;
    insert into descip_private.center_contributors (display_name, categories, contributions, consent_at, consent_note, published)
    values (p_contributor ->> 'display_name', v_cats, coalesce(p_contributor -> 'contributions', '[]'::jsonb),
      case when length(btrim(coalesce(p_contributor ->> 'consent_note', ''))) >= 3 then clock_timestamp() end, coalesce(p_contributor ->> 'consent_note', ''), v_pub) returning id into v_id;
  else
    -- Self-requested rows already carry the member's own consent; the Owner can verify, edit contributions and publish.
    update descip_private.center_contributors set display_name = p_contributor ->> 'display_name', categories = v_cats,
      contributions = coalesce(p_contributor -> 'contributions', '[]'::jsonb), published = v_pub where id = v_id;
    if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  end if;
  perform descip_private.write_owner_audit(v, 'center.contributor.save', v_id::text);
  return v_id;
end $$;

create function public.center_owner_contributor_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner();
begin
  delete from descip_private.center_contributors where id = p_id;
  perform descip_private.write_owner_audit(v, 'center.contributor.delete', p_id::text);
end $$;

create function public.center_owner_support_save(p_settings jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner(); l jsonb;
        v_links jsonb := coalesce(p_settings -> 'links', '[]'::jsonb);
begin
  if jsonb_typeof(v_links) <> 'array' then raise exception 'Invalid links' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(v_links) loop
    -- External payment links only: https, a plain host (no credentials, no IP literal), a short provider key and label.
    if (l ->> 'url') !~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(/[A-Za-z0-9._~!$&''()*+,;=:@%/?#-]{0,200})?$'
       or (l ->> 'url') ~ '^https://[0-9.]+(/|$)' or length(l ->> 'url') > 300
       or (l ->> 'provider') !~ '^[a-z0-9_-]{2,30}$' or length(coalesce(l ->> 'label', '')) not between 1 and 40 then
      raise exception 'Invalid payment link' using errcode = '22023';
    end if;
  end loop;
  update descip_private.center_support_settings set page_visible = coalesce((p_settings ->> 'page_visible')::boolean, false),
    goal_id = coalesce(p_settings ->> 'goal_id', ''), goal_en = coalesce(p_settings ->> 'goal_en', ''),
    uses = coalesce(array(select jsonb_array_elements_text(coalesce(p_settings -> 'uses', '[]'::jsonb))), '{}'),
    monthly_target = nullif(p_settings ->> 'monthly_target', '')::numeric, currency = coalesce(p_settings ->> 'currency', 'USD'),
    links = v_links, updated_at = clock_timestamp() where id;
  perform descip_private.write_owner_audit(v, 'center.support.save', 'visible=' || coalesce(p_settings ->> 'page_visible', 'false'));
end $$;

create function public.center_owner_report_save(p_report jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner(); v_id uuid := nullif(p_report ->> 'id', '')::uuid;
begin
  if v_id is null then
    insert into descip_private.center_support_reports (period_label, period_start, period_end, currency, received, spent, breakdown, note_id, note_en, published)
    values (p_report ->> 'period_label', (p_report ->> 'period_start')::date, (p_report ->> 'period_end')::date, p_report ->> 'currency',
      (p_report ->> 'received')::numeric, (p_report ->> 'spent')::numeric, coalesce(p_report -> 'breakdown', '[]'::jsonb),
      coalesce(p_report ->> 'note_id', ''), coalesce(p_report ->> 'note_en', ''), coalesce((p_report ->> 'published')::boolean, false)) returning id into v_id;
  else
    update descip_private.center_support_reports set period_label = p_report ->> 'period_label', period_start = (p_report ->> 'period_start')::date,
      period_end = (p_report ->> 'period_end')::date, currency = p_report ->> 'currency', received = (p_report ->> 'received')::numeric, spent = (p_report ->> 'spent')::numeric,
      breakdown = coalesce(p_report -> 'breakdown', '[]'::jsonb), note_id = coalesce(p_report ->> 'note_id', ''), note_en = coalesce(p_report ->> 'note_en', ''),
      published = coalesce((p_report ->> 'published')::boolean, false) where id = v_id;
    if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  end if;
  perform descip_private.write_owner_audit(v, 'center.report.save', v_id::text);
  return v_id;
end $$;

create function public.center_owner_report_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := descip_private.require_membership_owner();
begin
  delete from descip_private.center_support_reports where id = p_id;
  perform descip_private.write_owner_audit(v, 'center.report.delete', p_id::text);
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'center_entries_page(text,text,text,text,integer,integer)', 'center_entry_get(uuid)',
    'center_feedback_page(text,text,text,text,text,boolean,integer,integer)', 'center_feedback_comments_page(uuid,integer,integer)',
    'center_contributors_page(integer,integer,boolean)', 'center_support_get()', 'center_feedback_submit(text,text,text,text)',
    'center_feedback_vote(uuid,boolean)', 'center_feedback_comment(uuid,text)', 'center_feedback_report(uuid,text)', 'center_feedback_delete_own(uuid)',
    'center_contributor_request(text,text[],boolean)', 'center_contributor_withdraw()', 'center_owner_entry_save(jsonb)', 'center_owner_entry_delete(uuid)',
    'center_owner_feedback_set(uuid,text,boolean)', 'center_owner_comment_hide(uuid,boolean)', 'center_owner_contributor_save(jsonb)',
    'center_owner_contributor_delete(uuid)', 'center_owner_support_save(jsonb)', 'center_owner_report_save(jsonb)', 'center_owner_report_delete(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
