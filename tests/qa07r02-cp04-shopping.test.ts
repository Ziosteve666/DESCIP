import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeShoppingItems, subtractPantryFromShopping } from '../src/data/recipes';
import type { ShoppingListItem } from '../src/types/domain';

const item = (o: Partial<ShoppingListItem>): ShoppingListItem => ({ id: 'a', nameId: 'Mi telur', nameEn: 'Egg noodles', ingredientId: 'ing_egg_noodle', quantity: 400, unit: 'g', purchased: false, sourceLabel: 'R', ...o });
const pantry = [{ ingredientId: 'ing_egg_noodle', quantity: 1, unit: 'g', order: 0 }];

test('toggle subtracts stock from raw needs only, never from a pantry shortage (no double deduction)', () => {
  const raw = subtractPantryFromShopping([item({})], pantry, true)[0];
  assert.equal(raw.quantity, 399);
  const shortage = subtractPantryFromShopping([item({ quantity: 399, quantityBasis: 'pantry-shortage' })], pantry, true)[0];
  assert.equal(shortage.quantity, 399);
  assert.equal(pantry[0].quantity, 1); // stock itself is never changed
});

test('toggle keeps bought lines visible and manual lines unchanged', () => {
  const out = subtractPantryFromShopping([item({ id: 'b', quantity: 1, purchased: true }), item({ id: 'm', ingredientId: undefined, nameEn: 'Custom', quantity: 2, unit: 'bh' })], pantry, true);
  assert.deepEqual(out.map((i) => [i.id, i.quantity, i.purchased]), [['b', 1, true], ['m', 2, false]]);
  assert.equal(subtractPantryFromShopping([item({})], pantry, false)[0].quantity, 400);
});

test('shortage and raw quantities never merge; compatible units still merge', () => {
  const merged = mergeShoppingItems([item({ quantity: 399, quantityBasis: 'pantry-shortage' })], [{ nameId: 'Mi telur', nameEn: 'Egg noodles', ingredientId: 'ing_egg_noodle', quantity: 100, unit: 'g', sourceLabel: 'S' }]);
  assert.equal(merged.length, 2);
  const kg = mergeShoppingItems([item({ quantity: 500 })], [{ nameId: 'Mi telur', nameEn: 'Egg noodles', ingredientId: 'ing_egg_noodle', quantity: 0.5, unit: 'kg', sourceLabel: 'S' }]);
  assert.equal(kg.length, 1);
});

test('shopping page copy and one responsive form grid', () => {
  const src = readFileSync(new URL('../src/components/modules/PlannerAndShoppingPage.tsx', import.meta.url), 'utf8');
  for (const s of ['Perhitungkan stok Dapur Saya', 'Kebutuhan belanja dikurangi bahan yang sudah tersedia.', 'Cari atau tambah bahan...', "'Bahan'", "'Jumlah'", "'Satuan'", "'Tambah'", 'Daftar belanja masih kosong', 'Tambahkan bahan dari resep, rencana makan, atau secara manual.', 'Buka Rencana Makan', 'Pindahkan ke Dapur Saya'])
    assert.ok(src.includes(s), s);
  assert.match(src, /grid-cols-2 sm:grid-cols-\[minmax\(0,1fr\)_7\.5rem_9rem_auto\] gap-3 items-end/);
  const tr = readFileSync(new URL('../src/i18n/translations.ts', import.meta.url), 'utf8');
  assert.match(tr, /title: 'Rencana Makan & Daftar Belanja'/);
  assert.match(tr, /plannerTab: 'Rencana Makan'/);
  assert.match(tr, /shoppingTab: 'Daftar Belanja'/);
});
