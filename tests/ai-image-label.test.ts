// AI image transparency: label only provenance-confirmed images; never user photos; bilingual disclosure.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { isAiGeneratedImage } from '../src/services/imageProvenance.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// Private repo keeps the READMEs under open-source/root/; the public export has them at the root.
const readme = (name: string) => read(existsSync(new URL('../open-source/root/' + name, import.meta.url)) ? 'open-source/root/' + name : name);

test('official catalogue photos and built-in demo dish photos are labelled', () => {
  assert.equal(isAiGeneratedImage('descip-catalog:IDN-0001'), true);
  // The public export ships neutral placeholders under the same file names and turns this flag off.
  const demoFlag = /BUILTIN_DEMO_PHOTOS_ARE_AI_GENERATED = true/.test(read('src/services/imageProvenance.ts'));
  assert.equal(isAiGeneratedImage('/src/assets/images/dish_ayam_bakar_char_1796967627915.jpg'), demoFlag);
});

test('user uploads, library media, unknown or empty sources are never labelled', () => {
  for (const src of ['descip-media:library/a.webp', 'descip-media:users/u1/photo.webp', 'blob:https://x/1', 'https://example.org/p.jpg', '/images/foo.jpg', '/src/assets/images/hero_garden_kitchen_1796958127204.jpg', '', undefined, null])
    assert.equal(isAiGeneratedImage(src as string), false, String(src));
});

test('label is bilingual and wired into the recipe card and detail hero only', () => {
  const label = read('src/components/ui/AiImageLabel.tsx');
  assert.match(label, /Gambar buatan AI/); assert.match(label, /AI-generated image/);
  assert.match(read('src/components/modules/RecipeCard.tsx'), /<AiImageLabel imageUrl=\{recipe\.imageUrl\}/);
  assert.match(read('src/components/modules/RecipeDetailModal.tsx'), /<AiImageLabel imageUrl=\{recipe\.imageUrl\}/);
});

test('disclosures exist in the in-app welcome article and in both public READMEs', () => {
  const art = read('src/data/knowledgeArticles.ts');
  assert.match(art, /AI-generated and carry an "AI-generated image" label/); assert.match(art, /dibuat dengan AI dan diberi label "Gambar buatan AI"/);
  assert.match(readme('README.md'), /## AI-generated visuals/); assert.match(readme('README.id.md'), /## Visual buatan AI/);
});
