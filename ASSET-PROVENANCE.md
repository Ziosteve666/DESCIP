# Asset provenance register / Daftar asal-usul aset

Status key: **ORIGINAL** (written by the owner/contributors, no outside source) · **OWNER_AUTHORIZED** (made with AI tools under
the owner's account; owner declares the right to license) · **OPEN_LICENSE** · **THIRD_PARTY_LICENSED** · **UNKNOWN** · **RESTRICTED**.
Rule: `UNKNOWN` and `RESTRICTED` items are never part of the public distribution. They stay in the private production source.

Evidence below comes from the private repository at release-candidate time (image manifest, git history, build files).
Nothing here is a legal opinion. / Bukti di bawah berasal dari repositori privat; ini bukan nasihat hukum.

| # | Material | Count | Evidence | Class | In public export? |
|---|---|---|---|---|---|
| 1 | Application source code | ~470 files in `src/` | Git history: authored by the owner and AI coding assistants working for the owner | OWNER_AUTHORIZED | Yes (MIT) |
| 2 | Public documentation (this set) | 25 files | Written for this release | ORIGINAL | Yes (CC BY 4.0) |
| 3 | Built-in demo recipes `src/data/recipes.ts` | 86 | Written in the project with AI assistance; no external source recorded | OWNER_AUTHORIZED, **declaration needed** | Yes, after declaration |
| 4 | Ingredient master data (`src/data/ingredients.ts`, SQL seed) | 447 IDs / 430 active | Project taxonomy; facts (names, categories) | OWNER_AUTHORIZED | Yes |
| 5 | Ingredient icons `src/assets/ingredients/` | 363 SVG | Hand-written vector drawings from this project | OWNER_AUTHORIZED, **declaration needed** | Yes, after declaration |
| 6 | Brand mark `src/assets/brand/` | 4 files | Descip logo/favicons | OWNER_AUTHORIZED, trademark reserved | Yes (logo not licensed for forks) |
| 7 | Dish photos used by the demo recipes `src/assets/images/` | 12 JPG | Generated with Google AI Studio image tools (file names carry generation timestamps) | **UNKNOWN** (output terms not confirmed) | **No** — placeholders are generated |
| 8 | Official catalogue photos `public/images/` | 540 WebP | Image manifest: 493 × `aistudio_generate_image`, 47 × `gemini-image-generation` | **UNKNOWN** (same reason) | **No** |
| 9 | Official catalogue recipes (Recipe V2 corpus) | 540 (520 member-eligible, 20 blocked) | Drafted with ChatGPT under the owner's account, reviewed by the owner; stored in `private-catalog-build-source/` | OWNER_AUTHORIZED, **declaration needed**; blocked items RESTRICTED | **No** (private catalogue) |
| 10 | Internal QA reports, audit ZIP, Owner HQ review data | — | Internal operations | RESTRICTED | **No** |
| 11 | Fonts (Fraunces, Plus Jakarta Sans, JetBrains Mono) | 3 | Google Fonts, SIL OFL 1.1; loaded from the CDN, not bundled | OPEN_LICENSE | Referenced only |
| 12 | Icons (lucide-react) | package | ISC | OPEN_LICENSE | Dependency |
| 13 | npm dependencies | 209 MIT, 31 Apache-2.0, 13 BSD-3, 12 MPL-2.0 (lightningcss), 5 ISC, … | `package-lock.json` | OPEN_LICENSE | Dependencies, see `NOTICE` |

## What the owner must confirm before publishing / Yang harus dikonfirmasi pemilik

1. **Declaration** (copy into the first public commit message or an issue, signed by the owner):
   "I created or commissioned items 1, 3, 4, 5 and 6 using my own accounts. I have no knowledge of third-party material in them,
   and I license them as stated in CONTENT-LICENSE.md."
2. **Photos (items 7 and 8):** read the current terms of the Google tool used for each batch and decide: (a) the terms allow
   you to license the output under CC BY 4.0 → move them to OWNER_AUTHORIZED and add them in a later release, keeping the
   AI-generated label and any watermark; or (b) keep them private and replace with your own photographs. Until then they stay out.
3. **Recipe corpus (item 9):** decide whether to publish it. If yes, export it from the private build source into a separate
   `descip-recipes` repository under CC BY 4.0 so code and content can be versioned and credited separately.
4. **Name/holder** in `COPYRIGHT`.

AI-generated material may have weak or no copyright protection in some countries; CC BY on such items is a statement of permission, not a
guarantee of exclusivity. Label AI-generated photos clearly in the app and docs.
