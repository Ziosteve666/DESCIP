# Database setup / Setup database

## 1. Apply migrations
Files in `supabase/migrations/` are timestamped and must run **in name order** on an empty Supabase project.
- Easiest: Supabase Dashboard → SQL Editor, paste and run each file in order.
- Or with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push` (the CLI expects `supabase/migrations/`, which is this layout).
They create the schema, row-level-security policies, private helper schema `descip_private`, quotas, and the private storage bucket `descip-media`
(JPG/PNG/WebP, 2 MB). `supabase/rollback/` holds rollback scripts for the larger changes.

## 2. First owner (once)
Register in the app and confirm the email. Then, in the SQL Editor:
```sql
update public.profiles set role = 'owner', status = 'approved'
where id = (select id from auth.users where email = 'you@example.com');
```
Members can never do this themselves: `role` and `status` are not writable by the app roles.

## 3. Membership mode
New accounts are `pending`. The Owner panel approves, rejects or suspends them. Auto-approve for open registration is a switch in the same panel (table `descip_private.registration_policy`).

## 4. Tests (no Docker needed)
PostgreSQL 16 + the pgTAP extension, then:
```bash
bash supabase/tests/local-shim/run.sh "$PWD"
```
It builds a throw-away database on port 54329 with a Supabase shim, applies every migration and runs all pgTAP files in `supabase/tests/database/`.
See the script header for the expected local setup.

## 5. Free-plan notes
Storage is capped per account (60 files / 60 MB) and 20 posts per day; photos are shrunk to WebP on the device before upload. Check your project's usage in the Dashboard.
Leaked-password protection is, per Supabase documentation at the time of writing, available on Pro and above (verify in your Dashboard under Authentication → Password security); on Free, rely on the password length rules and encourage a password manager.

## Community Center tables
Migration `20261221031643_descip_community_center.sql` only adds new tables and RPCs (`public.center_*`); it changes no existing data. A rollback script is in `supabase/rollback/`. Owner-only writes are audited; members only read and send feedback, votes, comments and reports (daily limits enforced in the database).

## What is not in the public migrations / Yang tidak ada di migration publik
The original project's private recipe catalogue (recipe IDs, photo hashes, ingredient lines, publication blocks) is **not** included. The tables that would hold it (`descip_private.catalog_*`) are created empty, so a fresh instance works without any internal data. The pgTAP files that check that private catalogue are not part of the public test suite.
Katalog resep privat proyek asli (ID resep, hash foto, baris bahan) **tidak** disertakan; tabelnya dibuat kosong, sehingga instance baru berjalan tanpa data internal.
