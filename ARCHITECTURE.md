# Architecture

Single-page app: React 19 + TypeScript + Vite + Tailwind CSS 4 + Motion. Optional Supabase backend (Auth, Postgres with row-level security, private Storage bucket).
No server code is shipped: the browser talks to Supabase directly with the **publishable** key, and the database enforces every rule.

| Path | Role |
|---|---|
| `src/types/domain.ts` | Domain types |
| `src/services/contracts.ts` | Service interfaces |
| `src/services/recipeEngine.ts`, `src/data/recipes.ts` | Pure algorithms (pantry matching, scoring) and the built-in demo recipes. Taste scoring is deterministic, never AI |
| `src/services/storageAdapter.ts` | Local persistence adapters (drafts, timers, pantry survive view changes) |
| `src/services/auth/` | Supabase Auth adapter, session controller, startup policy (only Supabase Cloud URLs and publishable keys are accepted) |
| `src/services/connected/` | Supabase-backed repositories: community, media, favorites, pantry, planner, owner tools |
| `src/services/photoPrep.ts` | Community photo preparation on the device: signature check, WebP re-encode, metadata (EXIF/GPS) dropped |
| `src/components/` | UI. `LiquidNavbar` is the signature navigation and must stay |
| `src/services/seeds/` | `demo.ts` (local demo data) and `connected.ts` (empty start) selected by build mode |
| `supabase/migrations/` | Schema, RLS, RPCs, quotas, storage bucket. `supabase/tests/` pgTAP tests |
| `tests/` | Node unit tests (`node --import tsx --test`) |

Principles: private recipes belong only to their author; moderation status is chosen by the server, never the client; a member can never gain owner rights;
photos must be the member's own upload; Cooking Mode timers and drafts survive switching views; every animation respects `prefers-reduced-motion`.
Design tokens: see `src/` Tailwind usage (palette `#FAF8F2 #DDE7D5 #73967B #304B3B #E7B78A`; Fraunces, Plus Jakarta Sans, JetBrains Mono).
