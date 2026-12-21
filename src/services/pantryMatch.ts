/**
 * QA07-R02 CP05: "Masak dari Stok Dapur" matching. Deterministic and transparent:
 * - A recipe is a candidate as soon as one of its required ingredients is in stock; it never has to use
 *   every ingredient the user has (eggs alone can match an egg recipe while noodles are also in stock).
 * - Kecocokan Bahan = required ingredient types in stock / required types.
 * - Kecukupan Takaran = required ingredient types in stock in a large enough amount / required types.
 *   Same denominator for both; grams, millilitres and pieces are never added into one raw ratio.
 * - Units that cannot be converted are never guessed: that line reads "Takaran perlu diperiksa" and the
 *   recipe is never "Siap Dimasak". Optional ingredients do not count. Nothing is assumed in stock.
 */
import { recommendable } from '../data/allergens';
import type { PantryItem, Recipe, RecipeIngredient } from '../types/domain';

const UNIT_FAMILY: Record<string, { base: 'g' | 'ml' | 'count'; factor: number }> = {
  g: { base: 'g', factor: 1 }, gr: { base: 'g', factor: 1 }, gram: { base: 'g', factor: 1 }, kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 }, l: { base: 'ml', factor: 1000 }, liter: { base: 'ml', factor: 1000 },
  sdm: { base: 'ml', factor: 15 }, tbsp: { base: 'ml', factor: 15 }, sdt: { base: 'ml', factor: 5 }, tsp: { base: 'ml', factor: 5 },
  butir: { base: 'count', factor: 1 }, pcs: { base: 'count', factor: 1 }, buah: { base: 'count', factor: 1 }, bh: { base: 'count', factor: 1 },
  siung: { base: 'count', factor: 1 }, batang: { base: 'count', factor: 1 }, lembar: { base: 'count', factor: 1 },
  clove: { base: 'count', factor: 1 }, cloves: { base: 'count', factor: 1 }, stalk: { base: 'count', factor: 1 }, stalks: { base: 'count', factor: 1 },
  leaf: { base: 'count', factor: 1 }, leaves: { base: 'count', factor: 1 },
};

/** Converts only within one family (mass, volume, pieces); anything else is null, never a guess. */
export function convertCompatible(qty: number, from: string, to: string): number | null {
  const a = from.toLowerCase(), b = to.toLowerCase();
  if (a === b) return qty;
  const fa = UNIT_FAMILY[a], fb = UNIT_FAMILY[b];
  return fa && fb && fa.base === fb.base ? (qty * fa.factor) / fb.factor : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export type LineState = 'enough' | 'short' | 'missing' | 'check';
export interface MatchLine {
  ingredient: RecipeIngredient;
  /** Needed for the chosen portions, in the recipe's unit. */
  need: number;
  /** In stock, converted to the recipe's unit (null when the units cannot be compared). */
  have: number | null;
  state: LineState;
  /** What is still missing in the recipe's unit (0 when enough; null for "check"). */
  missing: number | null;
}
export type MatchStatus = 'ready' | 'almost' | 'needs';
export interface PantryMatch {
  recipe: Recipe;
  servings: number;
  lines: MatchLine[];
  requiredCount: number;
  availableCount: number;
  sufficientCount: number;
  coveragePercent: number;
  sufficiencyPercent: number;
  /** Required types not yet enough (missing, short or to check). */
  notEnoughCount: number;
  status: MatchStatus;
  tasteScore: number;
  minutes: number;
}

export interface MatchOptions {
  /** Portions to cook; null keeps each recipe's own portions. */
  servings?: number | null;
  userAllergens?: readonly string[];
  dietPrefs?: readonly string[];
  excludedIngredients?: readonly string[];
  likedFlavors?: readonly string[];
}

export function matchRecipe(recipe: Recipe, pantry: ReadonlyMap<string, PantryItem>, opt: MatchOptions = {}): PantryMatch | null {
  const required = recipe.ingredients.filter((i) => !i.optional);
  if (required.length === 0) return null;
  const servings = opt.servings && opt.servings > 0 ? opt.servings : Math.max(1, recipe.servings);
  const factor = servings / Math.max(1, recipe.servings);
  const lines: MatchLine[] = required.map((ing) => {
    const need = round2(ing.quantity * factor);
    const stock = ing.ingredientId ? pantry.get(ing.ingredientId) : undefined;
    if (!stock || !(stock.quantity > 0)) return { ingredient: ing, need, have: 0, state: 'missing', missing: need };
    const have = convertCompatible(stock.quantity, stock.unit, ing.unit);
    if (have === null || !(need > 0)) return { ingredient: ing, need, have: null, state: 'check', missing: null };
    const short = round2(need - have);
    return short > 0
      ? { ingredient: ing, need, have: round2(have), state: 'short', missing: short }
      : { ingredient: ing, need, have: round2(have), state: 'enough', missing: 0 };
  });
  const availableCount = lines.filter((l) => l.state !== 'missing').length;
  if (availableCount === 0) return null; // no ingredient in stock: not shown as a match
  const sufficientCount = lines.filter((l) => l.state === 'enough').length;
  const n = lines.length;
  const coveragePercent = Math.round((availableCount / n) * 100);
  const sufficiencyPercent = Math.round((sufficientCount / n) * 100);
  const status: MatchStatus = sufficientCount === n ? 'ready' : sufficientCount / n >= 0.8 ? 'almost' : 'needs';
  const tasteScore = (opt.likedFlavors ?? []).filter((f) => recipe.flavors.includes(f)).length;
  return {
    recipe, servings, lines, requiredCount: n, availableCount, sufficientCount, coveragePercent, sufficiencyPercent,
    notEnoughCount: n - sufficientCount, status, tasteScore, minutes: recipe.durationMinutes || 0,
  };
}

/** Ranking 1–7 of the brief: ready first, fewest not-enough types, sufficiency, coverage, taste, time, ID. */
export function compareBest(a: PantryMatch, b: PantryMatch): number {
  return (Number(b.status === 'ready') - Number(a.status === 'ready'))
    || a.notEnoughCount - b.notEnoughCount
    || b.sufficiencyPercent - a.sufficiencyPercent
    || b.coveragePercent - a.coveragePercent
    || b.tasteScore - a.tasteScore
    || a.minutes - b.minutes
    || a.recipe.id.localeCompare(b.recipe.id);
}
export type MatchSort = 'best' | 'fewest_missing' | 'fastest';
export function sortMatches(list: PantryMatch[], sort: MatchSort): PantryMatch[] {
  const copy = [...list];
  if (sort === 'fewest_missing') return copy.sort((a, b) => a.notEnoughCount - b.notEnoughCount || compareBest(a, b));
  if (sort === 'fastest') return copy.sort((a, b) => a.minutes - b.minutes || compareBest(a, b));
  return copy.sort(compareBest);
}

/**
 * Every eligible recipe with at least one required ingredient in stock (no result cap; the page paginates).
 * Hard filters stay as before: allergens, diet limits, excluded ingredients, publication blockers.
 */
export function matchPantry(recipes: readonly Recipe[], pantry: readonly PantryItem[], opt: MatchOptions = {}): PantryMatch[] {
  if (pantry.length === 0) return [];
  const map = new Map(pantry.map((p) => [p.ingredientId, p]));
  const out: PantryMatch[] = [];
  for (const r of recipes) {
    if (r.publicationBlocked) continue;
    if (!recommendable(r, opt.userAllergens ?? [], opt.dietPrefs ?? [])) continue;
    if (opt.excludedIngredients?.length && r.ingredients.some((i) => !!i.ingredientId && opt.excludedIngredients!.includes(i.ingredientId))) continue;
    const m = matchRecipe(r, map, opt);
    if (m) out.push(m);
  }
  return out.sort(compareBest);
}

/**
 * "+ Belanja Kekurangan": exactly what is missing after the stock (400 g needed, 1 g in stock → 399 g).
 * Lines to check are left out (never an invented shortage); enough lines are left out.
 */
export function shortageItems(m: PantryMatch): { lines: { ingredient: RecipeIngredient; quantity: number }[]; toCheck: RecipeIngredient[] } {
  const lines = m.lines.filter((l) => (l.state === 'missing' || l.state === 'short') && (l.missing ?? 0) > 0)
    .map((l) => ({ ingredient: l.ingredient, quantity: l.missing as number }));
  return { lines, toCheck: m.lines.filter((l) => l.state === 'check').map((l) => l.ingredient) };
}

