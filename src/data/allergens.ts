import type { Recipe } from '../types/domain';
import { INGREDIENT_ALLERGENS } from './ingredientAllergens';

/**
 * QA03 allergen vocabulary: one fixed key per major allergen, ID/EN labels.
 * Recipe data is unverified until reviewed, so an empty list never means "allergen-free".
 */
export type AllergenKey =
  | 'gluten' | 'crustacean' | 'mollusc' | 'fish' | 'egg' | 'milk' | 'peanut' | 'tree_nut' | 'soy'
  | 'sesame' | 'celery' | 'mustard' | 'sulphite' | 'lupin';

export const ALLERGENS: readonly { key: AllergenKey; id: string; en: string }[] = [
  { key: 'gluten', id: 'Gluten / Gandum', en: 'Gluten / Wheat' },
  { key: 'crustacean', id: 'Udang & Kepiting', en: 'Crustaceans' },
  { key: 'mollusc', id: 'Cumi & Kerang', en: 'Molluscs' },
  { key: 'fish', id: 'Ikan', en: 'Fish' },
  { key: 'egg', id: 'Telur', en: 'Egg' },
  { key: 'milk', id: 'Susu & Olahan Susu', en: 'Milk & Dairy' },
  { key: 'peanut', id: 'Kacang Tanah', en: 'Peanut' },
  { key: 'tree_nut', id: 'Kacang Pohon (mete, kemiri)', en: 'Tree Nuts (cashew, candlenut)' },
  { key: 'soy', id: 'Kedelai', en: 'Soy' },
  { key: 'sesame', id: 'Wijen', en: 'Sesame' },
  { key: 'celery', id: 'Seledri', en: 'Celery' },
  { key: 'mustard', id: 'Mustard (termasuk sawi)', en: 'Mustard (incl. mustard greens)' },
  { key: 'sulphite', id: 'Sulfit', en: 'Sulphites' },
  { key: 'lupin', id: 'Lupin', en: 'Lupin' },
];
const KEYS = new Set<string>(ALLERGENS.map((a) => a.key));

/** Old Taste Profile keys and free-text recipe labels → fixed keys. Unknown text maps to nothing. */
const LABEL_RULES: [AllergenKey[], RegExp][] = [
  [['gluten'], /gluten|wheat|terigu|gandum/i],
  [['crustacean', 'mollusc'], /^shellfish$|kerang & udang/i],
  [['crustacean'], /crustacean|shrimp|prawn|udang|kepiting|terasi/i],
  [['mollusc'], /mollus|oyster|squid|cumi|kerang/i],
  [['fish'], /\bfish\b|^ikan$/i],
  [['egg'], /\begg|telur/i],
  [['milk'], /\bmilk\b|dairy|susu/i],
  [['peanut'], /peanut|kacang tanah/i],
  [['tree_nut'], /tree ?nut|cashew|almond|walnut|candlenut|kacang pohon|kemiri|mete/i],
  [['soy'], /\bsoy|kedelai/i],
  [['sesame'], /sesame|wijen/i],
  [['celery'], /celery|seledri/i],
  [['mustard'], /mustard|moster/i],
  [['sulphite'], /sulphite|sulfite|sulfit/i],
  [['lupin'], /lupin/i],
];
export function normalizeAllergen(label: string): AllergenKey[] {
  const s = (label ?? '').trim();
  if (!s) return [];
  if (KEYS.has(s)) return [s as AllergenKey];
  if (/no major allergen|gluten-free|bebas gluten/i.test(s)) return [];
  const out = new Set<AllergenKey>();
  for (const [keys, re] of LABEL_RULES) if (re.test(s)) keys.forEach((k) => out.add(k));
  return [...out];
}
export function normalizeAllergenList(list: readonly string[] | undefined): AllergenKey[] {
  const out = new Set<AllergenKey>();
  for (const l of list ?? []) normalizeAllergen(l).forEach((k) => out.add(k));
  return [...out];
}
export function allergenLabel(key: string, lang: 'id' | 'en'): string {
  const a = ALLERGENS.find((x) => x.key === key);
  return a ? (lang === 'id' ? a.id : a.en) : key;
}

export interface RecipeAllergenProfile {
  contains: Set<AllergenKey>;
  mayContain: Set<AllergenKey>;
  verified: boolean;
}
/** Declared allergens + what the recipe's ingredients (by permanent ID) contain or may contain. */
export function recipeAllergens(r: Pick<Recipe, 'allergens' | 'ingredients'> & { mayContainAllergens?: string[]; allergenStatus?: string }): RecipeAllergenProfile {
  const contains = new Set<AllergenKey>(normalizeAllergenList(r.allergens));
  const mayContain = new Set<AllergenKey>(normalizeAllergenList(r.mayContainAllergens));
  for (const ing of r.ingredients ?? []) {
    const hit = ing.ingredientId ? INGREDIENT_ALLERGENS[ing.ingredientId] : undefined;
    if (!hit) continue;
    hit.c.forEach((k) => contains.add(k as AllergenKey));
    hit.m.forEach((k) => mayContain.add(k as AllergenKey));
  }
  contains.forEach((k) => mayContain.delete(k));
  return { contains, mayContain, verified: r.allergenStatus === 'verified' };
}

export interface AllergenCheck {
  conflicts: AllergenKey[];
  possible: AllergenKey[];
  /** The user has allergies and the recipe's allergen data has not been reviewed. */
  unverified: boolean;
}
export function checkAllergens(r: Parameters<typeof recipeAllergens>[0], userAllergens: readonly string[]): AllergenCheck {
  const mine = normalizeAllergenList(userAllergens);
  if (mine.length === 0) return { conflicts: [], possible: [], unverified: false };
  const p = recipeAllergens(r);
  return {
    conflicts: mine.filter((k) => p.contains.has(k)),
    possible: mine.filter((k) => p.mayContain.has(k)),
    unverified: !p.verified,
  };
}
/** Recommendation gate: anything that contains or may contain one of the user's allergens is left out. */
export function excludedForAllergies(r: Parameters<typeof recipeAllergens>[0], userAllergens: readonly string[]): boolean {
  const c = checkAllergens(r, userAllergens);
  return c.conflicts.length > 0 || c.possible.length > 0;
}

/**
 * Dietary choices that work like a hard limit: Halal leaves out recipes tagged as containing pork or
 * alcohol, Gluten-Free and Dairy-Free leave out recipes that contain or may contain gluten or milk.
 */
export function blockedByDiet(r: Parameters<typeof recipeAllergens>[0] & { dietaryTags?: string[] }, prefs: readonly string[]): boolean {
  if (!prefs.length) return false;
  const tags = r.dietaryTags ?? [];
  if (prefs.includes('Halal') && (tags.includes('Contains pork') || tags.includes('Contains alcohol'))) return true;
  const extra: string[] = [];
  if (prefs.includes('Gluten-Free')) extra.push('gluten');
  if (prefs.includes('Dairy-Free')) extra.push('milk');
  return extra.length > 0 && excludedForAllergies(r, extra);
}
/** One gate for every recommendation path (Taste Profile, Dapur Saya, Complete My Table). */
export function recommendable(r: Parameters<typeof blockedByDiet>[0], userAllergens: readonly string[], dietPrefs: readonly string[] = []): boolean {
  return !excludedForAllergies(r, userAllergens) && !blockedByDiet(r, dietPrefs);
}

/** QA04: Ingredient Master allergen_tag ("c:soy m:gluten") as readable labels; other text is shown as written. */
export function formatAllergenTag(tag: string | undefined, lang: 'id' | 'en'): string {
  if (!tag) return '';
  const m = /^(?:c:([a-z_,]+))?\s*(?:m:([a-z_,]+))?$/.exec(tag.trim());
  if (!m || (!m[1] && !m[2])) return tag;
  const part = (keys: string | undefined) => (keys ? keys.split(',').map((k) => allergenLabel(k, lang)).join(', ') : '');
  return [m[1] ? part(m[1]) : '', m[2] ? (lang === 'id' ? 'mungkin: ' : 'may: ') + part(m[2]) : ''].filter(Boolean).join(' · ');
}
