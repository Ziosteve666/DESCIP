# Changelog

## 0.1.0 — first public beta (unreleased)
- Added AUTH_SETUP, COMMUNITY_CENTER, TAKEDOWN and DCO documents; provenance statement required for recipe/photo contributions; security disclosure process.
- Public migrations no longer contain the private catalogue's recipe IDs, photo hashes or ingredient lines (tables are created empty).
- Community Center (Roadmap, Contributors, Knowledge Center, What's New, Feedback & Ideas, Support Descip) — one avatar-menu entry; Owner management inside Owner HQ. Migration `20261221031643` adds only new tables/functions (rollback in `supabase/rollback/`). Support page is hidden by default and no payment provider is active.
- First open-source distribution: sanitized source, bilingual documentation, MIT code licence with separate content licences.
- Cooksnap: the server refuses built-in/catalogue photo references; photos are prepared on the device (WebP, metadata dropped).
- Demo accounts and prefilled demo credentials removed; demo mode has no passwords.
- RLS performance (initplan) and foreign-key index migration; Supabase advisor reviewed.
- Single-screen Cooking Mode, theme-following Focus Mode with optional voice guidance, pantry matching with shortage dialog, planner and shopping list.
