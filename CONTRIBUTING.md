# Contributing

Thank you! Descip is for home cooks everywhere. 🇮🇩 [Bahasa Indonesia](CONTRIBUTING.id.md)

## Ways to help
Bug reports (`BUG_REPORT.md`), feature ideas (`FEATURE_REQUEST.md`), translations and wording, recipes (`RECIPE_CONTRIBUTION.md`), photos (`PHOTO_CONTRIBUTION.md`), code, tests, docs.

## Workflow
1. Open an issue first for anything larger than a small fix.
2. Fork, branch from `main`: `feat/short-name` or `fix/short-name`.
3. Install and check: `npm ci`, then `npm run lint`, `npm run build`, `node --import tsx --test`. Database changes also need `bash supabase/tests/local-shim/run.sh "$PWD"`.
4. Sign off every commit (`git commit -s`): you certify the Developer Certificate of Origin (`DCO.md`) and license your work as described in `CONTENT-LICENSE.md`.
5. Open a pull request using the template. Keep it focused; one concern per PR.

## Rules of the project
- Keep the Garden Kitchen look, Light/Dark, Indonesian **and** English text for every visible string, and reduced-motion support.
- Do not add payments, ads, trackers, AI services, or marketplace features.
- Taste scoring stays deterministic. Never auto-publish pending content when moderation is switched.
- Database: new numbered migration files only (never edit old ones); include a pgTAP test and a rollback note.
- Never commit secrets, real user data, or content you do not have the right to license.
