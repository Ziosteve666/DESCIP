import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { categoryLabel, countryLabel, cuisineLabel, setTaxonomyLabels } from '../src/data/catalogLabels';

test('saved bilingual labels follow the app language; built-in labels stay as fallback', () => {
  setTaxonomyLabels({ countries: { Laos: { id: 'Laos (ID)', en: 'Laos' } }, cuisines: { Lao: { id: 'Masakan Laos', en: 'Lao' } } });
  assert.equal(countryLabel('Laos', 'id'), 'Laos (ID)');
  assert.equal(countryLabel('Laos', 'en'), 'Laos');
  assert.equal(cuisineLabel('Lao', 'id'), 'Masakan Laos');
  assert.equal(categoryLabel('Main Dish', 'id'), 'Hidangan Utama');
  assert.equal(countryLabel('China', 'id'), 'Tiongkok');
  setTaxonomyLabels({ countries: { X: { id: '', en: 'X' } } } as never);
  assert.equal(countryLabel('X', 'id'), 'X', 'empty labels are ignored');
  setTaxonomyLabels(undefined);
});

test('owner modal: Nama Indonesia / Nama English, stored ID never changes on edit', () => {
  const src = readFileSync('src/components/modules/OwnerControlPanel.tsx', 'utf8');
  assert.match(src, /Nama Indonesia/);
  assert.match(src, /Nama English/);
  assert.match(src, /const key = taxModal\.existing \?\? enL;/);
  assert.match(src, /taxModal\.existing \? categoriesConfig\[g\] : \[\.\.\.categoriesConfig\[g\], key\]/);
});
