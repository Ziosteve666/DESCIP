import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { categoryLabel, countryLabel } from '../src/data/catalogLabels';

const src = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');

test('V2 categories have Indonesian display labels without changing stored keys', () => {
  const want: Record<string, string> = { 'Main Dish': 'Hidangan Utama', Vegetables: 'Sayuran', 'Soup & Soto': 'Sup & Soto', 'Rice & Noodles': 'Nasi & Mi', Snacks: 'Camilan', Dessert: 'Hidangan Penutup', 'Sauce & Sambal': 'Saus & Sambal', Drinks: 'Minuman' };
  for (const [k, v] of Object.entries(want)) { assert.equal(categoryLabel(k, 'id'), v); assert.equal(categoryLabel(k, 'en'), k); }
  assert.equal(countryLabel('China', 'id'), 'Tiongkok');
});

test('ingredients: 16 per page, no internal scroll, referenced items cannot be archived', () => {
  assert.match(src, /pageSlice\(filteredIngredients, ingPageNo, 16\)/);
  assert.doesNotMatch(src, /max-h-\[420px\] overflow-y-auto/);
  assert.match(src, /disabled=\{used > 0\} onClick=\{\(\) => setIngDeleteTarget\(i\)\}/);
  assert.match(src, /ingredientUsage\.get\(ingDeleteTarget\.id\) \?\? 0\) === 0/);
});

test('taxonomy: no delete icon on chips, duplicate and in-use guards in the modal', () => {
  assert.doesNotMatch(src, /aria-label=\{`Remove \$\{cat\}`\}/);
  assert.match(src, /variant="danger" disabled=\{used > 0\}/);
  assert.match(src, /disabled=\{!valid\}/); // QA07-R01: bilingual names, duplicate guard inside `valid`
});
