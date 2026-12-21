// QA07: data-integrity rules touched by the UAT fixes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { regeneratePlanShopping } from '../src/data/recipes.ts';
import type { ShoppingListItem } from '../src/types/domain.ts';

const line = (ingredientId: string, quantity: number, unit = 'g') =>
  ({ nameId: ingredientId, nameEn: ingredientId, ingredientId, quantity, unit, sourceLabel: 'Plan' });

test('meal plan → shopping: regenerating never doubles the plan quantities and never touches manual lines', () => {
  const manual: ShoppingListItem = { id: 'shop_1', nameId: 'Garam', nameEn: 'Salt', ingredientId: 'ing_salt', quantity: 5, unit: 'g', purchased: false, sourceLabel: 'Manual' };
  const once = regeneratePlanShopping([manual], [line('ing_rice', 200), line('ing_rice', 100), line('ing_salt', 2)]);
  const twice = regeneratePlanShopping(once, [line('ing_rice', 200), line('ing_rice', 100), line('ing_salt', 2)]);
  const qty = (list: ShoppingListItem[], id: string) => list.filter((i) => i.ingredientId === id && i.id.startsWith('plan_')).reduce((a, b) => a + b.quantity, 0);
  assert.equal(qty(once, 'ing_rice'), 300);
  assert.equal(qty(twice, 'ing_rice'), 300, 'second run replaces, not adds');
  assert.deepEqual(twice.find((i) => i.id === 'shop_1'), manual, 'manual line unchanged');
  // a plan line already bought is kept and not bought again
  const bought = twice.map((i) => i.ingredientId === 'ing_rice' && i.id.startsWith('plan_') ? { ...i, purchased: true } : i);
  const third = regeneratePlanShopping(bought, [line('ing_rice', 400)]);
  assert.equal(third.filter((i) => i.ingredientId === 'ing_rice' && !i.purchased).reduce((a, b) => a + b.quantity, 0), 100);
  // no guessing across units
  const fourth = regeneratePlanShopping(bought, [line('ing_rice', 2, 'cup')]);
  assert.equal(fourth.find((i) => i.ingredientId === 'ing_rice' && i.unit === 'cup')!.quantity, 2);
});

test('connected password change never writes the password into the local user record', () => {
  const page = readFileSync(new URL('../src/components/modules/ProfileAndTastePage.tsx', import.meta.url), 'utf8');
  const i = page.indexOf('if (!onChangePassword) {');
  assert.ok(i > 0, 'local passwordHash write only in the demo branch');
  assert.equal(page.split('passwordHash').length - 1, 1, 'one demo-only write');
  const rt = readFileSync(new URL('../src/services/auth/browserAuthRuntime.ts', import.meta.url), 'utf8');
  assert.match(rt, /async changePassword\(email, currentPassword, newPassword\)[\s\S]*?signInWithPassword[\s\S]*?client\.auth\.updateUser\(\{ password: newPassword \}\)/);
  assert.match(rt, /storageKey: 'descip-reauth-once'/);
});

test('Storage photo count uses the Storage list (real files), not catalogue references', () => {
  const store = readFileSync(new URL('../src/services/connected/catalogPhotoStore.ts', import.meta.url), 'utf8');
  assert.match(store, /object\/list\/\$\{BUCKET\}/);
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /store\.listStored \? await store\.listStored\('full'\)/);
});
