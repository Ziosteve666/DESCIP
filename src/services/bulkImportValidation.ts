import type { ExpansionPackRecipeRow } from './catalogService';

/** QA07 CP09: one validation finding for an import row. Errors block the row; warnings do not. */
export interface ImportIssue {
  level: 'error' | 'warning';
  code: 'schema' | 'id' | 'duplicate' | 'conflict' | 'mapping' | 'translation' | 'photo' | 'publication' | 'reference' | 'content';
  textId: string;
  textEn: string;
}

const CATALOG_ID = /^[A-Z]{3}-[0-9]{4}$/;

/**
 * Template in the Recipe V2 shape used by the live catalogue (title/instructions as {id,en},
 * review block). Every value is a placeholder to replace; nothing here is real recipe data.
 */
export const RECIPE_V2_IMPORT_TEMPLATE = {
  expansion_pack_id: 'NAMA-PAKET',
  recipes: [
    {
      recipe_id: 'XXX-0000',
      title: { id: 'Judul resep (Bahasa Indonesia)', en: 'Recipe title (English)' },
      description: { id: 'Ringkasan singkat', en: 'Short summary' },
      country: 'Indonesia',
      cuisine: 'Indonesian',
      category: 'Main Dish',
      servings: 0,
      prepMinutes: 0,
      cookMinutes: 0,
      ingredients: [
        { ingredient_id: 'id-bahan-dari-master', name: { id: 'Nama bahan', en: 'Ingredient name' }, quantity: 0, unit: 'g' },
      ],
      steps: [
        {
          id: 's1',
          title: { id: 'Judul langkah', en: 'Step title' },
          instructions: { id: 'Instruksi langkah', en: 'Step instructions' },
          timerSeconds: null,
          kind: 'prep',
          heat: 'off',
          minutes: [0, 0],
          doneness: null,
          internalTempC: null,
          mistakes: [],
        },
      ],
      tips: [],
      troubleshooting: [],
      storage: { fridgeDays: null, freezerDays: null },
      commonMistakes: [],
      restMinutes: null,
      marinateMinutes: null,
      review: { editorial: 'draft', kitchenTest: 'not_tested', allergenVerification: 'unverified', publication: 'draft' },
    },
  ],
};

const issue = (level: ImportIssue['level'], code: ImportIssue['code'], textId: string, textEn: string): ImportIssue =>
  ({ level, code, textId, textEn });

/** Validates parsed rows against the payload itself, the master ingredient list and existing recipes. */
export function validateImportRows(
  rows: ExpansionPackRecipeRow[],
  opts: { existingIds: Set<string>; masterIngredientIds: Set<string>; rawRows?: Record<string, unknown>[] },
): ImportIssue[][] {
  const seen = new Map<string, number>();
  rows.forEach((r) => { const k = r.recipeId.trim().toUpperCase(); if (k) seen.set(k, (seen.get(k) ?? 0) + 1); });
  return rows.map((r, idx) => {
    const out: ImportIssue[] = [];
    const id = r.recipeId.trim();
    const raw = opts.rawRows?.[idx];
    if (raw !== undefined && (raw === null || typeof raw !== 'object' || Array.isArray(raw))) {
      out.push(issue('error', 'schema', 'Baris bukan objek resep.', 'Row is not a recipe object.'));
    }
    if (!id) out.push(issue('error', 'id', 'ID resep wajib diisi.', 'Recipe ID is required.'));
    else if (!CATALOG_ID.test(id.toUpperCase()) && !/^rec_[a-z0-9_]+$/i.test(id)) {
      out.push(issue('error', 'id', 'Format ID harus XXX-0000.', 'ID format must be XXX-0000.'));
    }
    if (id && (seen.get(id.toUpperCase()) ?? 0) > 1) {
      out.push(issue('error', 'duplicate', 'ID muncul lebih dari sekali di berkas.', 'ID appears more than once in the file.'));
    }
    if (id && opts.existingIds.has(id.toUpperCase())) {
      out.push(issue('error', 'conflict', 'ID sudah ada. Impor tidak menimpa resep yang ada.', 'ID already exists. Import never overwrites an existing recipe.'));
    } else if (r.isDuplicateOfficial) {
      out.push(issue('error', 'conflict', 'Judul sama dengan resep yang sudah ada.', 'Title matches an existing recipe.'));
    }
    if (!r.titleId.trim()) out.push(issue('error', 'schema', 'Judul Bahasa Indonesia wajib diisi.', 'Indonesian title is required.'));
    if (!r.titleEn.trim()) out.push(issue('warning', 'translation', 'Judul Bahasa Inggris belum ada.', 'English title is missing.'));
    const missingEnSteps = r.steps.filter((s) => !s.instructionEn.trim() || s.instructionEn === s.instructionId).length;
    if (missingEnSteps > 0) out.push(issue('warning', 'translation', `${missingEnSteps} langkah belum diterjemahkan ke Bahasa Inggris.`, `${missingEnSteps} steps lack an English translation.`));
    const unmapped = r.rawIngredients.filter((i) => !i.mappedIngredientId || !opts.masterIngredientIds.has(i.mappedIngredientId)).length;
    if (unmapped > 0) out.push(issue('warning', 'mapping', `${unmapped} bahan belum terpetakan ke Master Bahan.`, `${unmapped} ingredients are not mapped to the Ingredient Master.`));
    const noQty = r.rawIngredients.filter((i) => !(i.quantity > 0) || !i.unit).length;
    if (noQty > 0) out.push(issue('warning', 'reference', `${noQty} bahan tanpa jumlah atau satuan.`, `${noQty} ingredients have no quantity or unit.`));
    if (!r.hasContent) out.push(issue('warning', 'content', 'Bahan atau langkah belum lengkap.', 'Ingredients or steps are incomplete.'));
    if (!r.hasImageAsset) out.push(issue('warning', 'photo', 'Foto belum ada.', 'Photo is missing.'));
    if (r.publicationStatus === 'published') {
      out.push(issue('warning', 'publication', 'Status terbit diabaikan: resep diimpor sebagai draf.', 'Published status is ignored: the recipe is imported as a draft.'));
    }
    return out;
  });
}

export const hasBlockingIssue = (issues: ImportIssue[]) => issues.some((i) => i.level === 'error');
