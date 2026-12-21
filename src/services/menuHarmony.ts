/**
 * QA07-R02 CP03: deterministic "Lengkapi Hidangan" (Complete My Table) engine. No AI and no random picks:
 * candidates are ranked from the recipe metadata that exists (country, table role, category, flavours,
 * main ingredients, meal style, the user's taste and allergen settings). Nothing is invented: a role that
 * has no fitting recipe stays empty and is reported, and the mode never switches by itself.
 */
import { recommendable } from '../data/allergens';
import type { MealStyle, Recipe } from '../types/domain';

export type MenuRole = 'main' | 'soup' | 'lauk' | 'veg' | 'sambal' | 'drink' | 'dessert';
export type HarmonyMode = 'same' | 'cross';

export const ROLE_LABEL: Record<MenuRole, { id: string; en: string }> = {
  main: { id: 'Hidangan Utama', en: 'Main Dish' },
  soup: { id: 'Hidangan Berkuah', en: 'Soup' },
  lauk: { id: 'Lauk Pendamping', en: 'Side Protein' },
  veg: { id: 'Sayuran Pendamping', en: 'Vegetable Side' },
  sambal: { id: 'Sambal & Pelengkap', en: 'Sambal & Condiments' },
  drink: { id: 'Minuman', en: 'Drink' },
  dessert: { id: 'Hidangan Penutup', en: 'Dessert' },
};

export const STYLE_LABEL: Record<MealStyle, { id: string; en: string }> = {
  daily: { id: 'Menu Harian', en: 'Everyday Meal' },
  family: { id: 'Santap Keluarga', en: 'Family Meal' },
  brothy: { id: 'Hangat & Berkuah', en: 'Warm & Brothy' },
  fresh: { id: 'Ringan & Segar', en: 'Light & Fresh' },
};

/** The role a recipe can fill, from its own table role and category only. */
export function roleOf(r: Recipe): MenuRole | null {
  if (r.tableRole === 'soup' || r.category === 'Soup & Soto') return 'soup';
  if (r.tableRole === 'side' || r.category === 'Vegetables') return 'veg';
  if (r.tableRole === 'sambal' || r.category === 'Sauce & Sambal') return 'sambal';
  if (r.tableRole === 'drink' || r.category === 'Drinks') return 'drink';
  if (r.category === 'Dessert') return 'dessert';
  if (r.tableRole === 'main' || r.category === 'Main Dish') return 'main';
  if (r.category === 'Snacks') return 'lauk';
  if (r.tableRole === 'staple' || r.category === 'Rice & Noodles') return 'main';
  return null;
}

const isStaple = (r: Recipe) => r.tableRole === 'staple' || r.category === 'Rice & Noodles';

/** Which roles a menu asks for, from the main dish and the meal style. */
export function rolesFor(main: Recipe, style: MealStyle): MenuRole[] {
  const mainIsSoup = roleOf(main) === 'soup';
  const roles: MenuRole[] = [];
  if (!mainIsSoup && style !== 'fresh') roles.push('soup');
  if (isStaple(main) && (style === 'daily' || style === 'family')) roles.push('lauk');
  if (!isStaple(main) && style === 'family') roles.push('lauk');
  roles.push('veg');
  if (style !== 'fresh') roles.push('sambal');
  if (style === 'family' || style === 'fresh') roles.push('drink');
  if (style === 'family') roles.push('dessert');
  return roles;
}

const LIGHT = new Set(['Fresh', 'Sour', 'Tangy', 'Herbaceous', 'Mild', 'Refreshing', 'Light']);
const HEAVY = new Set(['Rich', 'Coconut', 'Creamy', 'Buttery']);
const PROTEIN = /chicken|beef|pork|lamb|goat|duck|fish|shrimp|prawn|squid|crab|egg|tofu|tempe|tempeh|mutton|catfish|tuna|mackerel|anchovy|clam|mussel|offal|tripe|liver/;

function mainProteins(r: Recipe): Set<string> {
  return new Set(r.ingredients.slice(0, 4).map((i) => i.ingredientId ?? '').filter((id) => PROTEIN.test(id)));
}

export interface HarmonyContext {
  style: MealStyle;
  mode: HarmonyMode;
  userAllergens?: readonly string[];
  dietPrefs?: readonly string[];
  /** Taste Profile favourite flavours: a small bonus, never a filter. */
  likedFlavors?: readonly string[];
  /** Ingredient IDs the user excluded (Taste Profile): a hard filter like allergens. */
  excludedIngredients?: readonly string[];
}

/** Hard filters: allergen/diet gate, publication blockers, the main itself, the wrong role. */
export function eligible(r: Recipe, role: MenuRole, main: Recipe, ctx: HarmonyContext): boolean {
  if (r.id === main.id || r.publicationBlocked) return false;
  if (r.status && r.status !== 'published' && r.source !== 'personal') return false;
  if (!recommendable(r, ctx.userAllergens ?? [], ctx.dietPrefs ?? [])) return false;
  if (roleOf(r) !== role) return false;
  if (ctx.excludedIngredients?.length && r.ingredients.some((i) => !!i.ingredientId && ctx.excludedIngredients!.includes(i.ingredientId))) return false;
  if (ctx.mode === 'same' && r.country !== main.country) return false;
  return true;
}

/** Higher is better. Every term comes from metadata the recipe carries. */
export function harmonyScore(r: Recipe, role: MenuRole, main: Recipe, ctx: HarmonyContext): number {
  let s = 0;
  if (r.country === main.country) s += 30;
  if (main.originRegion && r.originRegion === main.originRegion) s += 10;
  const mainHeavy = main.flavors.some((f) => HEAVY.has(f));
  const light = r.flavors.some((f) => LIGHT.has(f));
  const heavy = r.flavors.some((f) => HEAVY.has(f));
  if (mainHeavy && light) s += 8;
  if (mainHeavy && heavy) s -= 6;
  if (main.flavors.includes('Spicy') && r.flavors.includes('Spicy') && role !== 'sambal') s -= 3;
  if (ctx.style === 'fresh') {
    if (light) s += 10;
    if (heavy) s -= 10;
  }
  if (ctx.style === 'brothy' && role === 'soup' && !heavy) s += 4;
  const shared = [...mainProteins(r)].filter((p) => mainProteins(main).has(p)).length;
  s -= shared * 12; // avoid serving the same main ingredient twice
  for (const f of ctx.likedFlavors ?? []) if (r.flavors.includes(f)) s += 3;
  return s;
}

export function rankCandidates(pool: readonly Recipe[], role: MenuRole, main: Recipe, ctx: HarmonyContext, exclude: ReadonlySet<string> = new Set()): Recipe[] {
  return pool
    .filter((r) => !exclude.has(r.id) && eligible(r, role, main, ctx))
    .map((r) => ({ r, s: harmonyScore(r, role, main, ctx) }))
    .sort((a, b) => b.s - a.s || a.r.id.localeCompare(b.r.id))
    .map((x) => x.r);
}

export interface MenuDish { key: string; role: MenuRole; recipe: Recipe }
export interface MenuPlan {
  main: Recipe;
  dishes: MenuDish[];
  /** Roles the menu asked for that no eligible recipe could fill in this mode. */
  limitedRoles: MenuRole[];
  mode: HarmonyMode;
  style: MealStyle;
}

export function composeMenu(main: Recipe, pool: readonly Recipe[], ctx: HarmonyContext): MenuPlan {
  const used = new Set<string>([main.id]);
  const dishes: MenuDish[] = [{ key: `main_${main.id}`, role: 'main', recipe: main }];
  const limitedRoles: MenuRole[] = [];
  for (const role of rolesFor(main, ctx.style)) {
    const pick = rankCandidates(pool, role, main, ctx, used)[0];
    if (!pick) { limitedRoles.push(role); continue; }
    used.add(pick.id);
    dishes.push({ key: `${role}_${pick.id}`, role, recipe: pick });
  }
  return { main, dishes, limitedRoles, mode: ctx.mode, style: ctx.style };
}

/** Next candidate for one dish: same role, other dishes untouched, never a dish already on the table. */
export function replaceDish(plan: MenuPlan, key: string, pool: readonly Recipe[], ctx: HarmonyContext): MenuPlan | null {
  const target = plan.dishes.find((d) => d.key === key);
  if (!target || target.role === 'main') return null;
  const onTable = new Set(plan.dishes.map((d) => d.recipe.id));
  const ranked = rankCandidates(pool, target.role, plan.main, ctx);
  const pos = ranked.findIndex((r) => r.id === target.recipe.id);
  const next = [...ranked.slice(pos + 1), ...ranked.slice(0, Math.max(0, pos))].find((r) => !onTable.has(r.id));
  if (!next) return null;
  return { ...plan, dishes: plan.dishes.map((d) => (d.key === key ? { key: `${d.role}_${next.id}`, role: d.role, recipe: next } : d)) };
}

export function removeDish(plan: MenuPlan, key: string): MenuPlan {
  return { ...plan, dishes: plan.dishes.filter((d) => d.key !== key || d.role === 'main') };
}

/** "+ Tambah Hidangan": any accessible, non-blocked recipe that is not on the table yet. */
export function addDish(plan: MenuPlan, recipe: Recipe): MenuPlan | null {
  if (recipe.publicationBlocked || plan.dishes.some((d) => d.recipe.id === recipe.id)) return null;
  const role = roleOf(recipe) ?? 'lauk';
  return { ...plan, dishes: [...plan.dishes, { key: `${role}_${recipe.id}`, role, recipe }] };
}

/** Main portions move every dish the user has not set by hand. */
export function scaleServings(current: Record<string, number>, overridden: ReadonlySet<string>, keys: readonly string[], mainServings: number): Record<string, number> {
  const next: Record<string, number> = { ...current };
  for (const k of keys) if (!overridden.has(k)) next[k] = mainServings;
  return next;
}

export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 20;
export const clampServings = (n: number) => Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(Number.isFinite(n) ? n : MIN_SERVINGS)));
