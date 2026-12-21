# Security policy / Kebijakan keamanan

## Reporting / Melapor
Please report vulnerabilities **privately**: use GitHub → Security → "Report a vulnerability" on this repository. Do not open a public issue for a vulnerability.
Report privately by e-mail to **Casanostra1414@gmail.com**, or through GitHub private vulnerability reporting when it is enabled on this repository (check the Security tab). Do not include real user data in reports. Jangan membuka issue publik untuk kerentanan.

## Our process / Proses kami
- **Report:** use GitHub private vulnerability reporting or email **Casanostra1414@gmail.com**. Include steps to reproduce, affected version/commit, and impact. Do not include real user data.
- **Response:** acknowledgement within 7 days; triage and a fix plan within 30 days for confirmed issues; we tell you when it is fixed. Volunteer project, no bug bounty, no SLA.
- **Disclosure:** coordinated. Please give us up to 90 days (or until a fix is released, whichever is first) before publishing details. We credit reporters who want credit in the advisory/CHANGELOG.
- **Good faith:** testing your own instance or a local copy is welcome. Do not access other people's data, run denial-of-service or social-engineering tests, or test instances you do not operate.
- Tanggapan: konfirmasi ≤ 7 hari, rencana perbaikan ≤ 30 hari untuk temuan terkonfirmasi; pengungkapan terkoordinasi hingga 90 hari. Uji hanya instance Anda sendiri; jangan akses data orang lain.

## Model / Model keamanan
- The browser only holds the Supabase **publishable** key. A `service_role`/secret key must never be added to this project, its build variables, or a hosting dashboard that builds the frontend.
- All authorisation is in Postgres: row-level security on every table, `security definer` RPCs in the private schema `descip_private`, owner checks on server side.
- Members cannot change `role` or `status`; moderation status of posts/recipes is set by a database trigger; photo paths must be the author's own uploads; built-in photo references are refused.
- Uploads: bucket is private; JPG/PNG/WebP only, 2 MB, per-account quotas; the app re-encodes to WebP on the device and drops EXIF/GPS. The server checks the declared type, size, ownership and quota; it does not inspect pixel content.
- Anonymous visitors cannot read member data.

## Known limitations (beta)
- Leaked-password protection depends on your Supabase plan. Rate limiting and CAPTCHA for open registration must be configured in the Supabase dashboard (Authentication → Rate Limits / Attack Protection); keep registration closed (manual approval) until you have.
- Fonts load from Google Fonts, so visitors' browsers contact Google. Self-host them if that matters in your jurisdiction (see ROADMAP).
- Tables in `descip_private` show "RLS enabled, no policy" in the Supabase advisor on purpose: they are default-deny and only reachable through the owner RPCs.

## Operator checklist
Keep Confirm-email on · approve members manually at first · never commit `.env*` · rotate any key you suspect leaked (Dashboard → API Keys).
