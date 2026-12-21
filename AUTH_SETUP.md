# Registration & Supabase Auth hardening / Pendaftaran & pengamanan Supabase Auth

**Rule: do not open public registration until steps 1–5 are done. / Jangan buka pendaftaran publik sebelum langkah 1–5 selesai.**

## How membership works / Cara kerja keanggotaan
- New sign-ups are `pending` and need Owner approval (**manual approval = default, recommended for a closed beta**).
- Optional **auto-approval** (Owner HQ → Settings, default OFF): approves only people who **confirmed their e-mail** and signed up **after** you switched it on, and only as **Member**. It never creates an Owner and never touches the existing queue. Switching is logged.
- The Owner role can only be set in the database by the project operator (see DATABASE_SETUP.md). Never from the app.
- Invite-only mode is **not implemented**; use manual approval instead.
- Pendaftar baru berstatus `pending` dan menunggu persetujuan Owner (**persetujuan manual = default, disarankan untuk beta tertutup**). Persetujuan otomatis (opsional, default MATI) hanya untuk email yang sudah terkonfirmasi, hanya sebagai Member, tidak pernah Owner.

## Dashboard steps (Supabase → Authentication) / Langkah dashboard
1. **Attack Protection → CAPTCHA** (hCaptcha or Cloudflare Turnstile) for sign-up and sign-in. The Descip UI does not yet include a CAPTCHA widget; until it does, keep registration closed or manual and keep rate limits strict.
2. **Rate Limits:** lower the limits for sign-ups, sign-ins and e-mails per hour to small values for your community size.
3. **Providers → Email:** keep **Confirm email ON**; set a minimum password length of 10–12.
4. **Password security:** enable **leaked-password protection** (availability depends on your Supabase plan; if unavailable keep manual approval and long passwords).
5. **URL Configuration:** Site URL = your real site; Redirect URLs = only exact URLs you use (no wildcards to hosts you do not control).
6. Then, and only then, consider auto-approval. Re-run the Supabase Security Advisor and test with a throw-away account.
7. Never put a `service_role`/secret key in the frontend or in build variables.
