/**
 * Optional ingredient images in src/assets/ingredients/<permanent id>:
 * - <id>.webp: 512x512 raster, drawn inside the badge (32px box);
 * - <id>.svg: vector subject on the same 48x48 canvas as the original drawings (full badge).
 * A WebP wins over an SVG. Vite resolves the folder at build time; with no file (or outside
 * Vite, e.g. tests) the map is empty and every icon keeps its original inline SVG drawing.
 */
let files: Record<string, string> = {};
try {
  files = import.meta.glob(['../assets/ingredients/*.webp', '../assets/ingredients/*.svg'], {
    eager: true, query: '?no-inline', import: 'default',
  }) as Record<string, string>;
} catch {
  files = {};
}
export interface IngredientImage { url: string; vector: boolean }
const byId = new Map<string, IngredientImage>();
for (const [path, url] of Object.entries(files)) {
  const m = /\/(ing_[a-z0-9_]{1,60})\.(webp|svg)$/.exec(path);
  if (!m || typeof url !== 'string') continue;
  const vector = m[2] === 'svg';
  if (vector && byId.has(m[1])) continue;
  byId.set(m[1], { url, vector });
}
export function ingredientImage(id: string | undefined): IngredientImage | null {
  return id ? byId.get(id) ?? null : null;
}
export function ingredientImageUrl(id: string | undefined): string | null {
  return ingredientImage(id)?.url ?? null;
}
export const ingredientImageCount = byId.size;
