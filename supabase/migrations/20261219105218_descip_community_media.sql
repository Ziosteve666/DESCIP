-- Community (cooksnaps, shared recipes, likes, comments, reports) and Media Upload
-- on Supabase Storage. Approved members only; each account writes only its own rows;
-- the Owner moderates. Publish mode comes from the Owner settings (moderation by default).

create function descip_private.community_initial_status(p_kind text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when coalesce((select d.body ->> 'communityPublishMode' from descip_private.app_documents d where d.doc_key = 'owner_settings'), 'moderation') = 'direct'
      then case when p_kind = 'recipe' then 'published' else 'approved' end
    else case when p_kind = 'recipe' then 'pending_review' else 'pending' end
  end
$$;
revoke all on function descip_private.community_initial_status(text) from public, anon, authenticated, service_role;

-- Bounded daily writes per account (rows created in the last 24 hours).
create function descip_private.enforce_daily_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_limit integer := tg_argv[0]::integer; v_count integer;
begin
  execute format('select count(*) from %s where %I = $1 and created_at > clock_timestamp() - interval ''1 day''', tg_relid::regclass, tg_argv[1])
    into v_count using (to_jsonb(new) ->> tg_argv[1])::uuid;
  if v_count >= v_limit then
    raise exception 'Daily limit reached' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function descip_private.enforce_daily_quota() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- media
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('descip-media', 'descip-media', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- A row must exist before the object can be uploaded: it carries the quota check.
-- community: <uid>/<uuid>.<ext>, max 60 files and 60 MB per account.
-- library (Owner only): library/<uuid>.<ext>, max 500 files and 400 MB in total.
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  scope text not null check (scope in ('community', 'library')),
  object_path text not null unique check (object_path ~ '^(library|[0-9a-f-]{36})/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  title text not null default '' check (length(title) <= 120),
  category text not null default '' check (length(category) <= 60),
  size_kb integer not null check (size_kb between 1 and 2048),
  created_at timestamptz not null default clock_timestamp(),
  check ((scope = 'library') = (object_path like 'library/%')),
  check (scope = 'library' or object_path like owner_id::text || '/%')
);
create index media_assets_owner on public.media_assets (owner_id, scope);
alter table public.media_assets enable row level security;
revoke all on table public.media_assets from public, anon, authenticated, service_role;
grant select on table public.media_assets to authenticated;
create policy media_assets_read on public.media_assets for select to authenticated
  using ((select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved')
    and (owner_id = (select auth.uid()) or scope = 'library' or descip_private.is_owner((select auth.uid()))));

create function descip_private.media_reserve(p_scope text, p_ext text, p_size_kb integer, p_title text, p_category text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid := descip_private.require_approved_member(); v_path text; v_n integer; v_kb bigint;
begin
  if p_scope not in ('community', 'library') or p_ext not in ('jpg', 'png', 'webp')
    or p_size_kb is null or p_size_kb not between 1 and 2048 then
    raise exception 'Invalid upload' using errcode = '22023';
  end if;
  if p_scope = 'library' then
    perform descip_private.require_membership_owner();
    select count(*), coalesce(sum(size_kb), 0) into v_n, v_kb from public.media_assets where scope = 'library';
    if v_n >= 500 or v_kb + p_size_kb > 400 * 1024 then
      raise exception 'Media library quota reached' using errcode = '54000';
    end if;
    v_path := 'library/' || gen_random_uuid() || '.' || p_ext;
  else
    select count(*), coalesce(sum(size_kb), 0) into v_n, v_kb from public.media_assets where owner_id = v_user and scope = 'community';
    if v_n >= 60 or v_kb + p_size_kb > 60 * 1024 then
      raise exception 'Upload quota reached' using errcode = '54000';
    end if;
    v_path := v_user || '/' || gen_random_uuid() || '.' || p_ext;
  end if;
  insert into public.media_assets (owner_id, scope, object_path, title, category, size_kb)
    values (v_user, p_scope, v_path, left(coalesce(p_title, ''), 120), left(coalesce(p_category, ''), 60), p_size_kb);
  if p_scope = 'library' then
    perform descip_private.write_owner_audit(v_user, 'media.add', v_path);
  end if;
  return v_path;
end;
$$;

create function descip_private.media_release(p_object_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := descip_private.require_approved_member();
begin
  delete from public.media_assets m
    where m.object_path = p_object_path
      and (m.owner_id = v_user or (m.scope = 'library' and descip_private.is_owner(v_user)));
  if not found then
    raise exception 'Unknown media' using errcode = '22023';
  end if;
  -- The client removes the object through the Storage API first (storage keeps the file
  -- and its row in step); this only drops the quota row.
end;
$$;

-- ---------------------------------------------------------------- community posts
create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('cooksnap', 'recipe_share')),
  recipe_id text not null check (recipe_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  recipe_title text not null check (length(recipe_title) between 1 and 160),
  caption text not null default '' check (length(caption) <= 1000),
  photo_path text references public.media_assets(object_path) on delete set null,
  -- built-in app photo (MEDIA_LIBRARY_ASSETS id) when the member picked one instead of uploading
  photo_ref text check (photo_ref is null or photo_ref ~ '^med_[0-9]{1,3}$'),
  rating smallint not null default 0 check (rating between 0 and 5),
  status text not null check (status in ('approved', 'pending', 'flagged')),
  created_at timestamptz not null default clock_timestamp(),
  check (photo_path is null or photo_ref is null)
);
create index community_posts_feed on public.community_posts (status, created_at desc);
create index community_posts_author on public.community_posts (author_id, created_at);

create table public.community_post_likes (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (post_id, user_id)
);
create table public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default clock_timestamp()
);
create index community_comments_post on public.community_comments (post_id, created_at);
create index community_comments_author on public.community_comments (author_id, created_at);
create table public.community_reports (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason text not null check (length(reason) between 1 and 200),
  created_at timestamptz not null default clock_timestamp(),
  primary key (post_id, user_id)
);
create index community_reports_user on public.community_reports (user_id, created_at);

-- Shared personal recipes (Community recipes).
create table public.community_recipes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  source_recipe_id text not null check (source_recipe_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536),
  status text not null check (status in ('pending_review', 'published', 'rejected')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (author_id, source_recipe_id)
);
create index community_recipes_status on public.community_recipes (status, created_at desc);

create function descip_private.community_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'community_posts' then
    new.status := descip_private.community_initial_status('post');
    if new.photo_path is not null and not exists (
      select 1 from public.media_assets m where m.object_path = new.photo_path and m.owner_id = new.author_id and m.scope = 'community') then
      raise exception 'Photo must be your own upload' using errcode = '42501';
    end if;
  elsif tg_table_name = 'community_recipes' then
    new.status := descip_private.community_initial_status('recipe');
    new.updated_at := clock_timestamp();
  elsif tg_table_name in ('community_post_likes', 'community_comments', 'community_reports') then
    if not exists (select 1 from public.community_posts p where p.id = new.post_id and p.status = 'approved') then
      raise exception 'Post is not open' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function descip_private.community_before_insert() from public, anon, authenticated, service_role;

-- Three distinct reports flag a post for Owner review.
create function descip_private.community_after_report()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.community_reports r where r.post_id = new.post_id) >= 3 then
    update public.community_posts set status = 'flagged' where id = new.post_id and status = 'approved';
  end if;
  return new;
end;
$$;
revoke all on function descip_private.community_after_report() from public, anon, authenticated, service_role;

create trigger community_posts_before_insert before insert on public.community_posts for each row execute function descip_private.community_before_insert();
create trigger community_posts_quota before insert on public.community_posts for each row execute function descip_private.enforce_daily_quota('20', 'author_id');
create trigger community_likes_before_insert before insert on public.community_post_likes for each row execute function descip_private.community_before_insert();
create trigger community_comments_before_insert before insert on public.community_comments for each row execute function descip_private.community_before_insert();
create trigger community_comments_quota before insert on public.community_comments for each row execute function descip_private.enforce_daily_quota('100', 'author_id');
create trigger community_reports_before_insert before insert on public.community_reports for each row execute function descip_private.community_before_insert();
create trigger community_reports_quota before insert on public.community_reports for each row execute function descip_private.enforce_daily_quota('30', 'user_id');
create trigger community_reports_flag after insert on public.community_reports for each row execute function descip_private.community_after_report();
create trigger community_recipes_before_insert before insert on public.community_recipes for each row execute function descip_private.community_before_insert();
create trigger community_recipes_quota before insert on public.community_recipes for each row execute function descip_private.enforce_daily_quota('10', 'author_id');

-- RLS: approved, non-anonymous members; own rows for writes; Owner sees everything.
alter table public.community_posts enable row level security;
alter table public.community_post_likes enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_recipes enable row level security;
revoke all on table public.community_posts, public.community_post_likes, public.community_comments,
  public.community_reports, public.community_recipes from public, anon, authenticated, service_role;

create function descip_private.current_member_approved()
returns boolean language sql stable security invoker set search_path = '' as $$
  select (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved')
$$;
revoke all on function descip_private.current_member_approved() from public, anon, authenticated, service_role;
grant execute on function descip_private.current_member_approved() to authenticated;
grant execute on function descip_private.is_owner(uuid) to authenticated;

grant select (id, author_id, kind, recipe_id, recipe_title, caption, photo_path, photo_ref, rating, status, created_at),
  insert (kind, recipe_id, recipe_title, caption, photo_path, photo_ref, rating), delete on public.community_posts to authenticated;
create policy community_posts_read on public.community_posts for select to authenticated
  using (descip_private.current_member_approved()
    and (status = 'approved' or author_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))));
create policy community_posts_insert on public.community_posts for insert to authenticated
  with check (descip_private.current_member_approved() and author_id = (select auth.uid()));
create policy community_posts_delete on public.community_posts for delete to authenticated
  using (descip_private.current_member_approved() and (author_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))));

grant select (post_id, user_id), insert (post_id), delete on public.community_post_likes to authenticated;
create policy community_likes_read on public.community_post_likes for select to authenticated
  using (descip_private.current_member_approved() and user_id = (select auth.uid()));
create policy community_likes_write on public.community_post_likes for insert to authenticated
  with check (descip_private.current_member_approved() and user_id = (select auth.uid()));
create policy community_likes_delete on public.community_post_likes for delete to authenticated
  using (descip_private.current_member_approved() and user_id = (select auth.uid()));

grant select (id, post_id, author_id, body, created_at), insert (post_id, body), delete on public.community_comments to authenticated;
create policy community_comments_read on public.community_comments for select to authenticated
  using (descip_private.current_member_approved() and (author_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))
    or exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'approved')));
create policy community_comments_insert on public.community_comments for insert to authenticated
  with check (descip_private.current_member_approved() and author_id = (select auth.uid()));
create policy community_comments_delete on public.community_comments for delete to authenticated
  using (descip_private.current_member_approved() and (author_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))));

grant select (post_id, user_id, reason, created_at), insert (post_id, reason) on public.community_reports to authenticated;
create policy community_reports_read on public.community_reports for select to authenticated
  using (descip_private.current_member_approved() and (user_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))));
create policy community_reports_insert on public.community_reports for insert to authenticated
  with check (descip_private.current_member_approved() and user_id = (select auth.uid()));

grant select (id, author_id, source_recipe_id, body, status, created_at, updated_at),
  insert (source_recipe_id, body), delete on public.community_recipes to authenticated;
create policy community_recipes_read on public.community_recipes for select to authenticated
  using (descip_private.current_member_approved()
    and (status = 'published' or author_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))));
create policy community_recipes_insert on public.community_recipes for insert to authenticated
  with check (descip_private.current_member_approved() and author_id = (select auth.uid()));
create policy community_recipes_delete on public.community_recipes for delete to authenticated
  using (descip_private.current_member_approved() and (author_id = (select auth.uid()) or descip_private.is_owner((select auth.uid()))));

-- Feed with display names and like counts; never exposes who liked or other members' emails.
create function descip_private.community_feed(p_before timestamptz, p_page_size integer)
returns table (id uuid, author_id uuid, author_name text, author_avatar text, kind text, recipe_id text, recipe_title text,
  caption text, photo_path text, photo_ref text, rating smallint, status text, created_at timestamptz, like_count bigint, liked_by_me boolean,
  comments jsonb, report_count bigint)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := descip_private.require_approved_member(); v_owner boolean;
begin
  v_owner := descip_private.is_owner(v_user);
  if p_page_size is null or p_page_size not between 1 and 100 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    -- Authors who hide their profile in Community appear as "Member" to everyone but themselves and the Owner.
    select p.id, p.author_id,
      case when p.author_id = v_user or v_owner or coalesce((d.privacy ->> 'showProfileInCommunity')::boolean, true)
        then coalesce(nullif(d.display_name, ''), 'Member') else 'Member' end,
      case when p.author_id = v_user or v_owner or coalesce((d.privacy ->> 'showProfileInCommunity')::boolean, true)
        then coalesce(d.avatar_id, '') else 'av_herb' end,
      p.kind, p.recipe_id,
      p.recipe_title, p.caption, p.photo_path, p.photo_ref, p.rating, p.status, p.created_at,
      (select count(*) from public.community_post_likes l where l.post_id = p.id),
      exists (select 1 from public.community_post_likes l where l.post_id = p.id and l.user_id = v_user),
      coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'authorId', c.author_id,
          'authorName', coalesce(nullif(cd.display_name, ''), 'Member'), 'authorAvatar', coalesce(cd.avatar_id, ''),
          'text', c.body, 'createdAt', c.created_at) order by c.created_at)
        from (select * from public.community_comments c0 where c0.post_id = p.id order by c0.created_at limit 200) c
        left join public.profile_details cd on cd.user_id = c.author_id), '[]'::jsonb),
      case when v_owner then (select count(*) from public.community_reports r where r.post_id = p.id) else 0 end
    from public.community_posts p
    left join public.profile_details d on d.user_id = p.author_id
    where (p.status = 'approved' or p.author_id = v_user or v_owner)
      and (p_before is null or p.created_at < p_before)
    order by p.created_at desc limit p_page_size;
end;
$$;

create function descip_private.owner_moderate_post(p_post_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner();
begin
  if p_status not in ('approved', 'pending', 'flagged') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  update public.community_posts set status = p_status where id = p_post_id;
  if not found then raise exception 'Unknown post' using errcode = '22023'; end if;
  if p_status = 'approved' then delete from public.community_reports where post_id = p_post_id; end if;
  perform descip_private.write_owner_audit(v_actor, 'community.post.' || p_status, p_post_id::text);
end;
$$;

create function descip_private.owner_moderate_recipe(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := descip_private.require_membership_owner();
begin
  if p_status not in ('pending_review', 'published', 'rejected') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  update public.community_recipes set status = p_status, updated_at = clock_timestamp() where id = p_id;
  if not found then raise exception 'Unknown recipe' using errcode = '22023'; end if;
  perform descip_private.write_owner_audit(v_actor, 'community.recipe.' || p_status, p_id::text);
end;
$$;

-- ---------------------------------------------------------------- storage policies
-- Upload only to a reserved path of your own; read your own, the library, and photos of
-- posts you can see; delete your own files (the Owner also library files).
create policy descip_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'descip-media' and descip_private.current_member_approved()
    and exists (select 1 from public.media_assets m where m.object_path = name and m.owner_id = (select auth.uid())));
create policy descip_media_read on storage.objects for select to authenticated
  using (bucket_id = 'descip-media' and descip_private.current_member_approved() and (
    name like 'library/%'
    or (storage.foldername(name))[1] = (select auth.uid())::text
    or descip_private.is_owner((select auth.uid()))
    or exists (select 1 from public.community_posts p where p.photo_path = name and p.status = 'approved')));

create policy descip_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'descip-media' and descip_private.current_member_approved() and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (name like 'library/%' and descip_private.is_owner((select auth.uid())))));

-- ---------------------------------------------------------------- wrappers
create function public.media_reserve(p_scope text, p_ext text, p_size_kb integer, p_title text default '', p_category text default '') returns text
language sql security invoker set search_path = '' begin atomic select descip_private.media_reserve(p_scope, p_ext, p_size_kb, p_title, p_category); end;
create function public.media_release(p_object_path text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.media_release(p_object_path); end;
create function public.community_feed(p_before timestamptz default null, p_page_size integer default 50)
returns table (id uuid, author_id uuid, author_name text, author_avatar text, kind text, recipe_id text, recipe_title text,
  caption text, photo_path text, photo_ref text, rating smallint, status text, created_at timestamptz, like_count bigint, liked_by_me boolean,
  comments jsonb, report_count bigint)
language sql security invoker set search_path = '' begin atomic
  select f.id, f.author_id, f.author_name, f.author_avatar, f.kind, f.recipe_id, f.recipe_title, f.caption, f.photo_path, f.photo_ref,
    f.rating, f.status, f.created_at, f.like_count, f.liked_by_me, f.comments, f.report_count
  from descip_private.community_feed(p_before, p_page_size) as f order by f.created_at desc; end;
create function public.owner_moderate_post(p_post_id uuid, p_status text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_moderate_post(p_post_id, p_status); end;
create function public.owner_moderate_recipe(p_id uuid, p_status text) returns void
language sql security invoker set search_path = '' begin atomic select descip_private.owner_moderate_recipe(p_id, p_status); end;

do $$
declare f text;
begin
  foreach f in array array[
    'descip_private.media_reserve(text,text,integer,text,text)', 'descip_private.media_release(text)',
    'descip_private.community_feed(timestamptz,integer)', 'descip_private.owner_moderate_post(uuid,text)',
    'descip_private.owner_moderate_recipe(uuid,text)',
    'public.media_reserve(text,text,integer,text,text)', 'public.media_release(text)',
    'public.community_feed(timestamptz,integer)', 'public.owner_moderate_post(uuid,text)', 'public.owner_moderate_recipe(uuid,text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
