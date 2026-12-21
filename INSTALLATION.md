# Installation

Tested on a clean copy of the public export: `npm ci`, `npm run lint`, `npm run build`, `npm run build -- --mode demo` and the unit tests all pass
(Node 22). The Supabase steps were tested against the migrations with a local PostgreSQL 16 + pgTAP shim, **not** against a fresh hosted project; tell us if a step is wrong.

## Requirements
- Node.js 22 or newer and npm.
- For a real instance: a free Supabase account (https://supabase.com). The client accepts **Supabase Cloud** project URLs only
  (`https://<20-char-ref>.supabase.co`) and `sb_publishable_…` keys; a local Supabase stack is not accepted by the client (see Troubleshooting).

## 1. Try the demo (no backend)
```bash
npm ci
npm run dev -- --mode demo      # http://localhost:3000
```
Demo mode keeps everything in your browser's local storage and shows sample data. It can never be deployed to a hosting provider that sets `VERCEL`.

## 2. Create a real instance
1. Create a Supabase project (Free plan). Note the **Project URL** and the **publishable key** (API Keys page). Do not copy the secret key anywhere.
2. Apply the database: follow [DATABASE_SETUP.md](DATABASE_SETUP.md) (all files in `supabase/migrations/`, in name order).
3. Authentication → Providers: keep **Email** on and **Confirm email** on. Authentication → URL Configuration: set **Site URL** to where the app will run
   (`http://localhost:3000` while developing) and add the same URL under Redirect URLs. Do not enable other providers; the app does not use them.
4. Create `.env.local` from `.env.example` and fill the two values ([ENVIRONMENT.md](ENVIRONMENT.md)).
5. Run:
```bash
npm ci
npm run dev
```
6. Register in the app, confirm your email, then make yourself the first owner (SQL in DATABASE_SETUP.md). Sign in again; the Owner panel appears.
7. New members start as **pending** until you approve them in the Owner panel (closed beta). Turn on auto-approve there only when you are ready for open registration.

## 3. Build and deploy
```bash
npm run lint && npm run build     # output in dist/ (static files)
node --import tsx --test          # unit tests
```
`dist/` is a static single-page app: host it on any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages with a rewrite to `index.html`).
Set `DESCIP_SUPABASE_URL`, `DESCIP_SUPABASE_PUBLISHABLE_KEY` and `VITE_DESCIP_SHARED_BACKEND` as **build-time** variables on the host, then add the final
site URL to Supabase Site URL / Redirect URLs.

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| Page says the service is unavailable | The two Supabase variables are missing or invalid at **build** time. Rebuild after fixing `.env.local`. |
| `http://127.0.0.1:54321` is rejected | The client only accepts Supabase Cloud URLs by design (blocks look-alike hosts). Use a free hosted dev project. |
| Confirmation email opens the wrong site | Authentication → URL Configuration → Site URL. |
| Login works but "waiting for approval" | New accounts are `pending`; approve in the Owner panel or via SQL. |
| Cooksnap upload says invalid | JPG/PNG/WebP only, 10 MB original (it is shrunk to WebP ≤ 2 MB on your device before upload); daily upload limits apply. |
| `npm run dev -- --mode demo` fails on a host | Demo mode refuses to run when `VERCEL`/`VERCEL_ENV` is set. |
| Fonts look different offline | Fonts come from Google Fonts; see SECURITY.md (privacy) and ROADMAP.md (self-hosting). |
