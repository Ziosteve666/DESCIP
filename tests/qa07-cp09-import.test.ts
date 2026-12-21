import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateImportRows, hasBlockingIssue, RECIPE_V2_IMPORT_TEMPLATE } from '../src/services/bulkImportValidation';
import { validateOfficialRecipeForPublish } from '../src/services/catalogService';

const row = (o: Record<string, unknown> = {}) => ({
  tempId: 't', recipeId: 'IDN-9001', titleId: 'Soto Uji', titleEn: 'Test Soto', subtitleId: '', country: 'Indonesia',
  cuisine: 'Indonesian', category: 'Main Dish', durationMinutes: 20, servings: 2, imageExpectedPath: 'images/IDN-9001.webp',
  hasContent: true, publicationStatus: 'draft' as const, hasImageAsset: true,
  rawIngredients: [{ rawName: 'Garam', mappedIngredientId: 'garam', quantity: 1, unit: 'g' }],
  steps: [{ id: 's1', titleId: 'A', titleEn: 'A', instructionId: 'Aduk', instructionEn: 'Stir' }],
  isDuplicateOfficial: false, matchesCatalogEntry: false, include: true, ...o,
});
const opts = { existingIds: new Set(['IDN-0001']), masterIngredientIds: new Set(['garam']) };

test('a clean row has no blocking issue', () => {
  const [issues] = validateImportRows([row()], opts);
  assert.equal(hasBlockingIssue(issues), false);
});

test('existing ID is a conflict and is never overwritten', () => {
  const [issues] = validateImportRows([row({ recipeId: 'IDN-0001' })], opts);
  assert.ok(issues.some((i) => i.code === 'conflict' && i.level === 'error'));
});

test('duplicate IDs inside one file and missing IDs are errors', () => {
  const res = validateImportRows([row(), row(), row({ recipeId: '' })], opts);
  assert.ok(res[0].some((i) => i.code === 'duplicate'));
  assert.ok(res[2].some((i) => i.code === 'id'));
});

test('published payload is only a warning (imported as draft); unmapped ingredients warn', () => {
  const [issues] = validateImportRows([row({ publicationStatus: 'published', rawIngredients: [{ rawName: 'X', mappedIngredientId: 'nope', quantity: 0, unit: '' }] })], opts);
  assert.equal(hasBlockingIssue(issues), false);
  for (const code of ['publication', 'mapping', 'reference']) assert.ok(issues.some((i) => i.code === code), code);
});

test('template uses the Recipe V2 review block, all unverified', () => {
  const r = RECIPE_V2_IMPORT_TEMPLATE.recipes[0];
  assert.deepEqual(r.review, { editorial: 'draft', kitchenTest: 'not_tested', allergenVerification: 'unverified', publication: 'draft' });
  assert.ok(r.steps[0].title.id && r.steps[0].instructions.en);
});

test('publication blocker can never pass publish validation', () => {
  const res = validateOfficialRecipeForPublish({ titleId: 'a', titleEn: 'a', subtitleId: 'a', subtitleEn: 'a', publicationBlocked: true, ingredients: [], steps: [] } as never, true);
  assert.equal(res.valid, false);
  assert.match(res.errors[0], /diblokir/);
});

test('bulk import forces draft status, has a confirm dialog and no prefilled payload', () => {
  const src = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
  assert.match(src, /status: 'draft' as const/);
  assert.match(src, /useState\(''\);\n  const \[bulkPasteOpen/);
  assert.match(src, /open=\{bulkConfirmOpen\}/);
  assert.doesNotMatch(src, /\?\? 1000/);
});
