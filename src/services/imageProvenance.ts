import { CATALOG_IMAGE_SCHEME } from './connected/catalogLibrary';

/**
 * AI image transparency. A recipe image is labelled "AI-generated" ONLY when the project's own provenance
 * records confirm it (ASSET-PROVENANCE.md, image-manifest-v1 `provider`):
 *  - official catalogue photos (`descip-catalog:` scheme): provider aistudio_generate_image / gemini-image-generation;
 *  - the built-in demo dish photos `src/assets/images/dish_*_<13-digit generation timestamp>.jpg`: generated with Google AI Studio.
 * Everything else (user/community uploads, `descip-media:` library photos, Cooksnap photos, unknown sources) is never labelled.
 * The public export replaces the built-in demo photos with a neutral placeholder and sets this flag to false.
 */
const BUILTIN_DEMO_PHOTOS_ARE_AI_GENERATED = false;
const BUILTIN_DEMO_PHOTO = /^\/src\/assets\/images\/dish_[a-z0-9_]+_\d{13}\.jpg$/;

export function isAiGeneratedImage(imageUrl: string | undefined | null): boolean {
  if (!imageUrl) return false;
  if (imageUrl.startsWith(CATALOG_IMAGE_SCHEME)) return true;
  return BUILTIN_DEMO_PHOTOS_ARE_AI_GENERATED && BUILTIN_DEMO_PHOTO.test(imageUrl);
}
