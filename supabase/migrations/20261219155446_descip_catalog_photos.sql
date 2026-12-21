-- Catalog photos in private Storage (revision R2-2). Applied with Owner approval, 2026-12-19.
-- Bucket catalog-photos holds the 540 released photos only: v1/full/<ID>.webp and v1/thumb/<ID>.webp.
-- Approved, non-anonymous members may read (and so sign URLs for) released IDs; only the Owner
-- may upload, replace or delete. Reserve recipes are never listed, so they can never be stored.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-photos', 'catalog-photos', false, 614400, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 614400, allowed_mime_types = array['image/webp'];

create table descip_private.catalog_photo_ids (recipe_id text primary key check (recipe_id ~ '^[A-Z]{3}-[0-9]{4}$'));
alter table descip_private.catalog_photo_ids enable row level security;
revoke all on table descip_private.catalog_photo_ids from public, anon, authenticated, service_role;
-- [public export] private catalogue seed data for descip_private.catalog_photo_ids removed; the table starts empty.

-- true only for v1/full/<released ID>.webp or v1/thumb/<released ID>.webp
create function descip_private.catalog_photo_path_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_name ~ '^v1/(full|thumb)/[A-Z]{3}-[0-9]{4}\.webp$'
    and exists (select 1 from descip_private.catalog_photo_ids c
                where c.recipe_id = substring(p_name from '([A-Z]{3}-[0-9]{4})\.webp$'))
$$;
revoke all on function descip_private.catalog_photo_path_ok(text) from public, anon, authenticated, service_role;
grant execute on function descip_private.catalog_photo_path_ok(text) to authenticated;

create policy catalog_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'catalog-photos' and descip_private.current_member_approved()
    and descip_private.catalog_photo_path_ok(name));
create policy catalog_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog-photos' and descip_private.current_member_approved()
    and descip_private.is_owner((select auth.uid())) and descip_private.catalog_photo_path_ok(name));
create policy catalog_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'catalog-photos' and descip_private.current_member_approved()
    and descip_private.is_owner((select auth.uid())) and descip_private.catalog_photo_path_ok(name))
  with check (bucket_id = 'catalog-photos' and descip_private.is_owner((select auth.uid()))
    and descip_private.catalog_photo_path_ok(name));
create policy catalog_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'catalog-photos' and descip_private.current_member_approved()
    and descip_private.is_owner((select auth.uid())));
