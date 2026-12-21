import type { ReleasedCatalogTransport } from '../auth/releasedCatalogTransport';
import type { AuthScope } from '../auth/sessionController';
import type { CatalogReviewDetail } from '../../components/modules/OwnerCatalogReviewShell';
import type { Recipe, RecipeDifficulty, RecipeStep } from '../../types/domain';
import type { CatalogPhotoStore, PhotoSize } from './catalogPhotoStore';
import type { ReleasedCatalogMeta } from '../auth/releasedCatalogTransport';
import { normalizeAllergenList } from '../../data/allergens';

/** RecipeImage source scheme for released catalogue photos: fetched with the member's bearer, never a public URL. */
export const CATALOG_IMAGE_SCHEME = 'descip-catalog:';
const ID = /^[A-Z]{3}-[0-9]{4}$/;
const COUNTRY: Record<string, string> = {
  IDN: 'Indonesia', CHN: 'China', THA: 'Thailand', MYS: 'Malaysia', VNM: 'Vietnam', SGP: 'Singapore',
};
/** Cuisine names in the same form the Taste Profile uses (Indonesian, Thai…). */
const CUISINE: Record<string, string> = {
  IDN: 'Indonesian', CHN: 'Chinese', THA: 'Thai', MYS: 'Malaysian', VNM: 'Vietnamese', SGP: 'Singaporean',
};

export function catalogImageSrc(recipeId: string): string {
  return ID.test(recipeId) ? CATALOG_IMAGE_SCHEME + recipeId : '';
}

/**
 * Summary row → original Recipe card shape. QA03: the light index carries times, servings, menu
 * category, tags, unverified allergens and ingredient lines (Ingredient IDs; names come from the
 * Ingredient Master in the app). Steps and descriptions still arrive with the detail.
 */
export function summaryToRecipe(row: { recipeId: string; title: { id: string; en: string }; region?: string; difficulty?: string; meta?: ReleasedCatalogMeta; blocked?: true }): Recipe {
  const m = row.meta;
  const now = '2026-12-19T00:00:00.000Z';
  const difficulty: RecipeDifficulty = row.difficulty === 'medium' || row.difficulty === 'hard' ? row.difficulty : 'easy';
  return {
    id: row.recipeId, slug: row.recipeId.toLowerCase(), titleId: row.title.id, titleEn: row.title.en,
    subtitleId: '', subtitleEn: '', imageUrl: catalogImageSrc(row.recipeId),
    country: COUNTRY[row.recipeId.slice(0, 3)] ?? '', cuisine: CUISINE[row.recipeId.slice(0, 3)] ?? '',
    category: m?.category ?? '', durationMinutes: (m?.prepMinutes ?? 0) + (m?.cookMinutes ?? 0),
    prepMinutes: m?.prepMinutes ?? 0, ...(m?.cookMinutes != null ? { cookMinutes: m.cookMinutes } : {}),
    difficulty, servings: m?.servings ?? 1,
    flavors: [...(m?.flavors ?? [])], dietaryTags: [...(m?.dietaryTags ?? [])],
    allergens: [...(m?.allergens.contains ?? [])], mayContainAllergens: [...(m?.allergens.mayContain ?? [])],
    allergenStatus: 'unverified', equipment: [...(m?.equipment ?? [])],
    ingredients: (m?.ingredients ?? []).map(([ingredientId, q, unit, nameId, nameEn]) => ({
      ingredientId, nameId, nameEn, quantity: Number(q) || 0, unit,
    })),
    steps: [],
    ...(m?.tableRole ? { tableRole: m.tableRole as Recipe['tableRole'] } : {}),
    ...(row.region ? { originRegion: row.region } : {}),
    tipsId: [], tipsEn: [], alternativesId: [...(m?.alternatives.id ?? [])], alternativesEn: [...(m?.alternatives.en ?? [])],
    source: 'official', status: 'published', authorId: 'descip', authorName: 'Descip',
    ...(row.blocked ? { publicationBlocked: true } : {}),
    createdAt: now, updatedAt: now,
  };
}

const HOT = new Set(['high', 'medium_high']);
/** QA06: V2 step extras on the original step shape; the animation reuses the existing Cooking Mode art. */
function v2StepFields(x: NonNullable<CatalogReviewDetail['v2']>['steps'][number] | undefined): Partial<RecipeStep> {
  if (!x) return {};
  return {
    kind: x.kind as RecipeStep['kind'], heat: x.heat as RecipeStep['heat'], durationMinutes: [x.minutes[0], x.minutes[1]],
    animationType: x.kind === 'prep' ? 'prep' : x.kind === 'cook' && HOT.has(x.heat) ? 'sizzle' : 'steam',
    ...(x.doneness ? { donenessId: x.doneness.id, donenessEn: x.doneness.en } : {}),
    ...(x.internalTempC !== null ? { internalTempC: x.internalTempC } : {}),
    ...(x.mistakes.length ? { mistakesId: x.mistakes.map((m) => m.id), mistakesEn: x.mistakes.map((m) => m.en) } : {}),
  };
}
function v2RecipeFields(v: CatalogReviewDetail['v2']): Partial<Recipe> {
  if (!v) return {};
  const s = v.storage;
  return {
    recipeV2Draft: true,
    troubleshooting: v.troubleshooting.map((t) => ({ problemId: t.problem.id, problemEn: t.problem.en, fixId: t.fix.id, fixEn: t.fix.en })),
    storage: {
      fridgeDays: s.fridgeDays, freezerDays: s.freezerDays,
      ...(s.roomTemp ? { roomTempId: s.roomTemp.id, roomTempEn: s.roomTemp.en } : {}),
      ...(s.reheat ? { reheatId: s.reheat.id, reheatEn: s.reheat.en } : {}),
      ...(s.notSuitable ? { notSuitableId: s.notSuitable.id, notSuitableEn: s.notSuitable.en } : {}),
    },
    commonMistakesId: v.commonMistakes.map((m) => m.id), commonMistakesEn: v.commonMistakes.map((m) => m.en),
    ...(v.restMinutes !== null ? { restMinutes: v.restMinutes } : {}),
    ...(v.marinateMinutes !== null ? { marinateMinutes: v.marinateMinutes } : {}),
  };
}

/** Detail DTO → full Recipe. Quantities keep the approved decimal text; no Ingredient Master mapping is invented. */
export function detailToRecipe(base: Recipe, d: CatalogReviewDetail): Recipe {
  const prep = d.prepMinutes ?? 0;
  const cook = d.cookMinutes ?? 0;
  return {
    ...base,
    titleId: d.title?.id ?? base.titleId,
    titleEn: d.title?.en ?? base.titleEn,
    subtitleId: d.description?.id ?? '',
    subtitleEn: d.description?.en ?? '',
    servings: d.servings ?? base.servings,
    prepMinutes: prep,
    cookMinutes: d.cookMinutes ?? undefined,
    durationMinutes: prep + cook,
    // Known labels are free text: keep the fixed keys only, merged with what the index already knows.
    allergens: [...new Set([...base.allergens, ...normalizeAllergenList(d.knownAllergens ?? [])])],
    allergenStatus: 'unverified',
    // Same lines, same order as the light index: keep each line's permanent Ingredient ID.
    ingredients: (d.ingredients ?? []).map((i, idx) => {
      const id = (d.ingredients ?? []).length === base.ingredients.length ? base.ingredients[idx]?.ingredientId : undefined;
      return {
        ...(id ? { ingredientId: id } : {}),
        nameId: i.name.id ?? '', nameEn: i.name.en ?? '', quantity: Number(i.quantityText) || 0, unit: i.unit,
      };
    }),
    steps: (d.steps ?? []).map((s, i) => ({
      id: s.id, titleId: s.title.id ?? '', titleEn: s.title.en ?? '', instructionId: s.instructions.id ?? '', instructionEn: s.instructions.en ?? '',
      ...(typeof s.timerSeconds === 'number' ? { timerSeconds: s.timerSeconds } : {}),
      ...v2StepFields(d.v2?.steps[i]?.id === s.id ? d.v2.steps[i] : undefined),
    })),
    ...v2RecipeFields(d.v2),
    ...(d.publicationBlock ? { publicationBlocked: true, publicationBlock: { ...d.publicationBlock } } : {}),
    tipsId: [...(d.tips?.id ?? [])],
    tipsEn: [...(d.tips?.en ?? [])],
    ...(d.sources ? { sources: [...d.sources] } : {}),
    ...(d.ownerNotes ? { ownerNotes: { ...d.ownerNotes, editorialNotes: [...d.ownerNotes.editorialNotes] } } : {}),
  };
}

export interface CatalogLibrary {
  /** Loads every released summary page in order; partial pages are delivered as they arrive. */
  loadAll(onPage: (recipes: Recipe[]) => void): Promise<'ok' | 'denied' | 'unavailable'>;
  loadDetail(base: Recipe): Promise<Recipe | null>;
  resolveImage(src: string, size?: PhotoSize): Promise<string | null>;
  dispose(): void;
}

export function createCatalogLibrary(
  transport: ReleasedCatalogTransport,
  scope: AuthScope,
  urls: { create(blob: Blob): string; revoke(url: string): void },
  store?: CatalogPhotoStore | null,
): CatalogLibrary {
  const life = new AbortController();
  const images = new Map<string, Promise<string | null>>();
  const issued: string[] = [];
  let active = 0;
  const waiting: (() => void)[] = [];
  const slot = async () => {
    if (active >= 6) await new Promise<void>((r) => waiting.push(r));
    active++;
  };
  const release = () => { active--; waiting.shift()?.(); };
  // Private Storage: batch signed URLs per size; anything the bucket lacks falls back to the API.
  let storeOn = true;
  const signed = new Map<string, Promise<string | null>>();
  const queue: Record<PhotoSize, Map<string, (url: string | null) => void>> = { thumb: new Map(), full: new Map() };
  const timers: Record<PhotoSize, ReturnType<typeof setTimeout> | null> = { thumb: null, full: null };
  const flush = (size: PhotoSize) => {
    if (timers[size]) { clearTimeout(timers[size]!); timers[size] = null; }
    const batch = [...queue[size]];
    queue[size].clear();
    if (!batch.length || !store) return;
    void store.sign(batch.map(([id]) => id), size).then((urlsById) => {
      if (urlsById === null || urlsById.size === 0) storeOn = false; // no bucket or empty: API for this session
      for (const [id, resolve] of batch) {
        const url = urlsById?.get(id);
        if (url) resolve(url);
        else { signed.delete(size + ':' + id); void viaApi(id).then(resolve); }
      }
    }, () => { storeOn = false; for (const [id, resolve] of batch) void viaApi(id).then(resolve); });
  };

  return {
    async loadAll(onPage) {
      let after: string | null = null;
      const seen = new Set<string>();
      for (let i = 0; i < 200; i++) {
        let page = await transport.readPage(scope, after, life.signal);
        // A cold or busy server answers 'unavailable': retry the same page a few times.
        for (let attempt = 1; !page.ok && page.code === 'unavailable' && attempt <= 4 && !life.signal.aborted; attempt++) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
          page = await transport.readPage(scope, after, life.signal);
        }
        if (!page.ok) return page.code === 'denied' ? 'denied' : 'unavailable';
        const rows = page.value.rows.filter((r) => ID.test(r.recipeId) && !seen.has(r.recipeId));
        rows.forEach((r) => seen.add(r.recipeId));
        if (rows.length) onPage(rows.map(summaryToRecipe));
        after = page.value.next;
        if (!after) return 'ok';
      }
      return 'ok';
    },
    async loadDetail(base) {
      if (!ID.test(base.id)) return null;
      const r = await transport.readDetail(scope, base.id, life.signal);
      return r.ok ? detailToRecipe(base, r.value) : null;
    },
    resolveImage(src, size = 'full') {
      if (!src.startsWith(CATALOG_IMAGE_SCHEME)) return Promise.resolve(null);
      const id = src.slice(CATALOG_IMAGE_SCHEME.length);
      if (!ID.test(id)) return Promise.resolve(null);
      if (store && storeOn) {
        const key = size + ':' + id;
        let s = signed.get(key);
        if (!s) {
          s = new Promise<string | null>((resolve) => {
            const q = queue[size];
            q.set(id, resolve);
            if (q.size >= 60) flush(size); else if (!timers[size]) timers[size] = setTimeout(() => flush(size), 16);
          });
          signed.set(key, s);
        }
        return s;
      }
      return viaApi(id);
    },
    dispose() {
      life.abort();
      issued.splice(0).forEach((u) => urls.revoke(u));
      images.clear();
      signed.clear();
    },
  };

  // Released photo through the authenticated API (fallback; full size only).
  function viaApi(id: string): Promise<string | null> {
      let p = images.get(id);
      if (!p) {
        p = (async () => {
          await slot();
          try {
            const r = await transport.readImage(scope, id, life.signal);
            if (!r.ok || life.signal.aborted) return null;
            const url = urls.create(r.value);
            issued.push(url);
            return url;
          } finally {
            release();
          }
        })().catch(() => null);
        images.set(id, p);
      }
      return p;
  }
}

// RecipeImage resolver registry (one active member session at a time).
let resolver: ((src: string, size?: PhotoSize) => Promise<string | null>) | null = null;
export function setCatalogImageResolver(next: typeof resolver): void {
  resolver = next;
}
let mediaResolver: ((src: string) => Promise<string | null>) | null = null;
/** Private Community/Media uploads (descip-media:) resolve through the shared sync of the session. */
export function setMediaImageResolver(next: typeof mediaResolver): void {
  mediaResolver = next;
}
export const MEDIA_IMAGE_SCHEME = 'descip-media:';
export function isPrivateImageSrc(src: string): boolean {
  return src.startsWith(CATALOG_IMAGE_SCHEME) || src.startsWith(MEDIA_IMAGE_SCHEME);
}
export function resolveCatalogImage(src: string, size: PhotoSize = 'full'): Promise<string | null> {
  if (src.startsWith(MEDIA_IMAGE_SCHEME)) return mediaResolver ? mediaResolver(src) : Promise.resolve(null);
  return resolver ? resolver(src, size) : Promise.resolve(null);
}
