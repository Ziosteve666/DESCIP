# Environment variables / Variabel lingkungan

All variables are read at **build time** by Vite. Files: `.env`, `.env.local`, `.env.[mode]`. Never commit them. / Semua dibaca saat build.

| Variable | Required | Meaning / Arti |
|---|---|---|
| `DESCIP_SUPABASE_URL` | for a real instance | `https://<20-char-ref>.supabase.co`. Anything else is rejected. |
| `DESCIP_SUPABASE_PUBLISHABLE_KEY` | for a real instance | `sb_publishable_…` (public by design). Secret/service-role/legacy JWT keys are rejected on purpose. |
| `VITE_DESCIP_SHARED_BACKEND` | for community, favorites, pantry and planner sync | `true` turns the Supabase-backed features on. Default off. |

Build modes: `vite build` (connected, default) and `--mode demo` (local sample data; refuses to run when `VERCEL`/`VERCEL_ENV` is set).

There is **no** AI key, no analytics key and no server-side secret in this project. If a tutorial tells you to add a `service_role` key to the app, do not.
Tidak ada kunci AI, analitik, atau secret server di proyek ini.
