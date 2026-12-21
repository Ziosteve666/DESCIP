-- REC03 security backlog (advisor findings, verified read-only 2026-12-19).
-- 1. Pilot scope metadata: deny-all RLS like the other descip_private tables.
--    Access stays through the Owner RPCs (security definer, owner-checked).
alter table descip_private.catalog_pilot_scope enable row level security;
revoke all on table descip_private.catalog_pilot_scope from public, anon, authenticated;

-- 2. public.rls_auto_enable() is the platform's event-trigger function (ensure_rls).
--    It is not an API: remove EXECUTE from API roles. Event triggers fire as the
--    function owner, so automatic RLS on new public tables keeps working.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
