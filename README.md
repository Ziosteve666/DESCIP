# Descip

**Free, open-source recipe, pantry and cooking app — Indonesian and English.**
🇮🇩 Bahasa Indonesia: [README.id.md](README.id.md)

Descip helps home cooks find what to cook from what they already have: recipe browser, pantry matching (what you can cook now,
what is missing), a step-by-step Cooking Mode with timers and optional spoken guidance, meal planner, shopping list, private recipe
drafts, and a moderated community (Cooksnap photos, shared recipes). It runs on React + Vite with an optional Supabase backend
(free tier is enough to start).

- No payments, no ads, no analytics or trackers (fonts load from Google Fonts), and **no AI service or key required** (AI features are off and simulated).
- Garden Kitchen design, Light/Dark mode, Indonesian/English, reduced-motion friendly.
- Your private recipes, pantry and profile are protected by row-level security; the app owner approves members and moderates content.

## Quick start

```bash
git clone <this repository>
cd descip
npm ci
npm run dev -- --mode demo    # local-only demo, no backend, sample data, http://localhost:3000
```

For a real instance with accounts and community, follow [INSTALLATION.md](INSTALLATION.md) (Supabase setup takes ~15 minutes).

## Documentation

| | |
|---|---|
| [INSTALLATION.md](INSTALLATION.md) · [.id](INSTALLATION.id.md) | Install, Supabase, build, deploy, troubleshooting |
| [ENVIRONMENT.md](ENVIRONMENT.md) | Every environment variable |
| [DATABASE_SETUP.md](DATABASE_SETUP.md) | Migrations, storage, first owner, tests |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the code is organised |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [.id](CONTRIBUTING.id.md) | How to contribute |
| [RECIPE_CONTRIBUTION.md](RECIPE_CONTRIBUTION.md) · [PHOTO_CONTRIBUTION.md](PHOTO_CONTRIBUTION.md) | Contribute recipes and photos |
| [COMMUNITY_GUIDELINES.md](COMMUNITY_GUIDELINES.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Behaviour, moderation, takedown |
| [SECURITY.md](SECURITY.md) · [SUPPORT.md](SUPPORT.md) | Report vulnerabilities, get help |
| [CONTENT-LICENSE.md](CONTENT-LICENSE.md) · [ASSET-PROVENANCE.md](ASSET-PROVENANCE.md) · [NOTICE](NOTICE) | Licences and asset origins |
| [AUTH_SETUP.md](AUTH_SETUP.md) · [COMMUNITY_CENTER.md](COMMUNITY_CENTER.md) · [TAKEDOWN.md](TAKEDOWN.md) · [DCO.md](DCO.md) | Registration hardening, Community Center guide, takedown, DCO |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Plans and history |

## Licences in one line

Code: MIT. Documentation, recipes and photos: CC BY 4.0 where cleared (see `CONTENT-LICENSE.md`). The dish photos of the original
project are **not** included; the demo shows neutral placeholders.

## AI-generated visuals

Some food photographs and illustrations shown in Descip were generated with AI image tools (for example the official catalogue photos and the built-in demo dishes). The app marks recipe images that are confirmed AI-generated with an "AI-generated image" label. Photos uploaded by members are never labelled that way. Where the origin of an image is unknown we make no claim either way; see [ASSET-PROVENANCE.md](ASSET-PROVENANCE.md). This public repository ships neutral placeholder images instead of those photos.

## Status

Beta. Use at your own risk, back up your Supabase project, and read [SECURITY.md](SECURITY.md) before opening registration.

## Community Center
A separate area (avatar menu → Community Center) with six pages: Roadmap, Contributors, Knowledge Center, What's New, Feedback & Ideas and Support Descip. The Knowledge Center works offline with built-in bilingual articles; the other pages need a connected Supabase project and the `center_*` migration. Contributors are listed only with their consent and the Owner's verification; votes never promise a feature; the Support page is **hidden by default** and Descip never handles payments (it only shows external links the Owner enables). The Owner manages everything from Owner HQ → Community Center (draft/preview/publish, moderation, audit log).
