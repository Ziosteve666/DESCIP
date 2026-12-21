-- Rollback for 20261220024112_descip_qa06_publication_blocks.sql: restores the QA04/REC definitions exactly.
begin;
drop policy catalog_photos_read on storage.objects;
create policy catalog_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'catalog-photos' and descip_private.current_member_approved()
    and descip_private.catalog_photo_path_ok(name));
create or replace function descip_private.catalog_recipe_edits_page(p_after_recipe_id text, p_page_size integer)
returns table (recipe_id text, kind text, body jsonb, revision integer)
language plpgsql security definer set search_path = '' as $$
begin
  perform descip_private.require_approved_member();
  if p_page_size is null or p_page_size not between 1 and 100 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;
  return query
    select e.recipe_id, e.kind, e.body, e.revision from descip_private.catalog_recipe_edits as e
    where p_after_recipe_id is null or e.recipe_id > p_after_recipe_id
    order by e.recipe_id limit p_page_size;
end;
$$;
create or replace function descip_private.catalog_ingredient_map_page(p_after_recipe_id text, p_page_size integer)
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
drop function descip_private.catalog_recipe_visible(text);
drop table descip_private.catalog_publication_blocks;
commit;
