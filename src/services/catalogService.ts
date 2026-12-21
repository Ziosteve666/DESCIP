import {
  CatalogImageCheckpoint,
  DiskImageProbeResult,
  ImageManifestData,
  ImageManifestItem,
  IngredientMasterItem,
  OfficialCatalogData,
  OfficialCatalogImageStatus,
  OfficialCatalogRecipeEntry,
  OfficialCatalogReviewStatus,
  Recipe,
} from '../types/domain';

export interface CountryProgressStat {
  code: string;
  country: string;
  total: number;
  completed: number;
  approved: number;
  awaitingReview: number;
  needsReview: number;
  failed: number;
  regenerationRequired: number;
  remaining: number;
}

export interface CatalogTrackerStats {
  masterCatalogTotal: number;
  activeV1Target: number;
  expansionReserveTotal: number;
  totalEntries: number;
  completedImages: number;
  generatedAwaitingReview: number;
  approvedImages: number;
  needsReviewImages: number;
  missingImages: number;
  failedImages: number;
  regenerationRequiredImages: number;
  remainingImages: number;
  v1CompletionPercent: number;
  pilotTotal: number;
  pilotCompleted: number;
  pilotApproved: number;
  pilotRemaining: number;
  lastCompletedId: string | null;
  nextPendingId: string | null;
  nextBatchIds: string[];
  countryBreakdown: CountryProgressStat[];
}

export async function probeImageAssetOnDisk(expectedPath: string, recipeId: string): Promise<DiskImageProbeResult> {
  const cleanPath = expectedPath.startsWith('/') ? expectedPath : `/${expectedPath}`;
  try {
    const res = await fetch(cleanPath, { method: 'HEAD', cache: 'no-store' });
    const contentType = res.headers.get('content-type');
    const contentLen = res.headers.get('content-length');
    // Vite SPA fallback returns 200 text/html for missing files; require image/* MIME type.
    const isImage = !!(res.ok && contentType && contentType.toLowerCase().startsWith('image/'));
    return {
      recipe_id: recipeId,
      exists: isImage,
      bytes: isImage && contentLen ? Number(contentLen) : null,
      contentType,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return {
      recipe_id: recipeId,
      exists: false,
      bytes: null,
      contentType: null,
      checkedAt: new Date().toISOString(),
    };
  }
}

export async function verifyManifestAssetsOnDisk(
  manifest: ImageManifestData,
  extraIdsToProbe: string[] = []
): Promise<Record<string, DiskImageProbeResult>> {
  const probeTargets = new Map<string, ImageManifestItem>();
  const targetIdSet = new Set([
    ...(manifest.v1_scope_ids || []),
    ...(manifest.pilot_recipe_ids || []),
    ...extraIdsToProbe,
  ]);

  for (const item of manifest.items) {
    if (
      item.status === 'generated' ||
      item.status === 'approved' ||
      item.status === 'needs_review' ||
      item.status === 'regeneration_required' ||
      targetIdSet.has(item.recipe_id)
    ) {
      probeTargets.set(item.recipe_id, item);
    }
  }

  const entries = Array.from(probeTargets.values());
  const map: Record<string, DiskImageProbeResult> = {};
  const CHUNK_SIZE = 32;

  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const slice = entries.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      slice.map((item) => probeImageAssetOnDisk(item.expected_path, item.recipe_id))
    );
    for (const res of results) {
      map[res.recipe_id] = res;
    }
  }

  return map;
}

interface V1ProductionSpecPayload {
  v1_target?: number;
  reserve_target?: number;
  counts_by_country?: Record<string, number>;
  scope_ids?: string[];
  reserve_ids?: string[];
  missing_ids_in_priority_order?: string[];
  recipes?: { recipe_id: string; visual_description?: string }[];
}

export async function fetchOfficialCatalogAndManifest(): Promise<{
  catalog: OfficialCatalogData;
  manifest: ImageManifestData;
  diskProbes: Record<string, DiskImageProbeResult>;
}> {
  const [catRes, manRes, prodRes] = await Promise.all([
    fetch('/data/official-catalog-v1.json', { cache: 'no-store' }),
    fetch('/data/image-manifest-v1.json', { cache: 'no-store' }),
    fetch('/assets/aistudio/Dapur_Kami_Image_Production_V1_540_B34_22ba6c92.json', { cache: 'no-store' }).catch(
      () => null
    ),
  ]);

  const catalog: OfficialCatalogData = catRes.ok
    ? await catRes.json()
    : await fetch('/assets/aistudio/master-recipe-catalog-v1_c8008831.json', { cache: 'no-store' }).then((r) =>
        r.json()
      );

  const manifest: ImageManifestData = manRes.ok
    ? await manRes.json()
    : await fetch('/assets/aistudio/image-manifest_7f94c6a0.json', { cache: 'no-store' }).then((r) => r.json());

  if (prodRes && prodRes.ok) {
    const prodSpec: V1ProductionSpecPayload = await prodRes.json();
    if (Array.isArray(prodSpec.scope_ids) && prodSpec.scope_ids.length > 0) {
      catalog.v1_scope_ids = prodSpec.scope_ids;
      manifest.v1_scope_ids = prodSpec.scope_ids;
      catalog.v1_release_target = prodSpec.v1_target ?? prodSpec.scope_ids.length;
      manifest.v1_target = prodSpec.v1_target ?? prodSpec.scope_ids.length;
    }
    if (Array.isArray(prodSpec.reserve_ids) && prodSpec.reserve_ids.length > 0) {
      catalog.expansion_reserve_ids = prodSpec.reserve_ids;
      manifest.expansion_reserve_ids = prodSpec.reserve_ids;
      catalog.reserve_target = prodSpec.reserve_target ?? prodSpec.reserve_ids.length;
      manifest.reserve_target = prodSpec.reserve_target ?? prodSpec.reserve_ids.length;
    }
    if (prodSpec.counts_by_country) {
      catalog.v1_country_counts = prodSpec.counts_by_country;
      manifest.v1_country_counts = prodSpec.counts_by_country;
    }
    if (Array.isArray(prodSpec.missing_ids_in_priority_order) && !manifest.v1_missing_priority_order) {
      manifest.v1_missing_priority_order = prodSpec.missing_ids_in_priority_order;
    }
    if (Array.isArray(prodSpec.recipes)) {
      const descMap: Record<string, string> = {};
      for (const r of prodSpec.recipes) {
        if (r.recipe_id && r.visual_description) {
          descMap[r.recipe_id] = r.visual_description;
        }
      }
      catalog.v1_visual_descriptions = descMap;
    }
  }

  const diskProbes = await verifyManifestAssetsOnDisk(manifest);
  return { catalog, manifest, diskProbes };
}

export function resolveEffectiveEntryState(
  entry: OfficialCatalogRecipeEntry,
  manifestItem: ImageManifestItem | undefined,
  checkpoint: CatalogImageCheckpoint | undefined,
  diskProbe: DiskImageProbeResult | undefined,
  uploadedBlobUrl?: string
): {
  fileExists: boolean;
  imageSrc: string | null;
  effectiveImageStatus: OfficialCatalogImageStatus;
  effectiveReviewStatus: OfficialCatalogReviewStatus;
  regenerationQueued: boolean;
  reviewNotes: string;
  bytes: number | null;
  width: number | null;
  height: number | null;
  reviewedAt: string | null;
} {
  const hasUploadedWebp = !!uploadedBlobUrl;
  const diskExists = diskProbe
    ? diskProbe.exists
    : manifestItem?.status === 'generated' ||
      manifestItem?.status === 'approved' ||
      manifestItem?.status === 'needs_review' ||
      manifestItem?.status === 'regeneration_required';
  const fileExists = hasUploadedWebp || diskExists;
  const reviewNotes = checkpoint?.review_notes ?? manifestItem?.review_notes ?? '';

  let effectiveReviewStatus: OfficialCatalogReviewStatus =
    checkpoint?.review_status ?? entry.review_status ?? 'unreviewed';

  const regenerationQueued =
    checkpoint?.regeneration_queued === true ||
    (checkpoint?.regeneration_queued !== false && manifestItem?.regeneration_queued === true) ||
    (checkpoint == null && manifestItem?.status === 'regeneration_required') ||
    (fileExists && checkpoint?.manual_failed !== true && effectiveReviewStatus === 'rejected');

  const isNeedsReview =
    !regenerationQueued &&
    fileExists &&
    checkpoint?.manual_failed !== true &&
    (effectiveReviewStatus === 'needs_review' ||
      (checkpoint == null && manifestItem?.status === 'needs_review'));

  let effectiveImageStatus: OfficialCatalogImageStatus;
  if (checkpoint?.manual_failed || (!fileExists && manifestItem?.status === 'failed')) {
    effectiveImageStatus = 'failed';
  } else if (!fileExists) {
    effectiveImageStatus = regenerationQueued ? 'regeneration_required' : 'pending';
    // Never mark missing file as approved
    if (effectiveReviewStatus === 'approved') {
      effectiveReviewStatus = 'unreviewed';
    }
  } else if (regenerationQueued) {
    // Existing image stays preserved on disk while queued for future replacement
    effectiveImageStatus = 'regeneration_required';
  } else if (isNeedsReview) {
    effectiveImageStatus = 'needs_review';
  } else if (effectiveReviewStatus === 'approved') {
    effectiveImageStatus = 'approved';
  } else {
    effectiveImageStatus = 'generated';
  }

  const imageSrc = hasUploadedWebp
    ? uploadedBlobUrl
    : fileExists
      ? `/${entry.image_expected_path}`
      : null;

  return {
    fileExists,
    imageSrc,
    effectiveImageStatus,
    effectiveReviewStatus,
    regenerationQueued,
    reviewNotes,
    bytes: diskProbe?.bytes ?? manifestItem?.bytes ?? null,
    width: fileExists ? manifestItem?.width ?? 1024 : null,
    height: fileExists ? manifestItem?.height ?? 768 : null,
    reviewedAt: checkpoint?.updated_at ?? manifestItem?.reviewed_at ?? null,
  };
}

export function computeCatalogTrackerStats(
  catalog: OfficialCatalogData,
  manifest: ImageManifestData,
  checkpoints: Record<string, CatalogImageCheckpoint>,
  diskProbes: Record<string, DiskImageProbeResult>,
  uploadedUrls: Record<string, string> = {}
): CatalogTrackerStats {
  const manifestMap = new Map(manifest.items.map((it) => [it.recipe_id, it]));
  const countryMap = new Map<string, CountryProgressStat>();
  const COUNTRY_ORDER = ['IDN', 'CHN', 'THA', 'MYS', 'VNM', 'SGP'];

  const scopeIds =
    catalog.v1_scope_ids && catalog.v1_scope_ids.length > 0
      ? catalog.v1_scope_ids
      : manifest.v1_scope_ids && manifest.v1_scope_ids.length > 0
        ? manifest.v1_scope_ids
        : catalog.recipes.map((r) => r.recipe_id);
  const scopeSet = new Set(scopeIds);

  const reserveIds =
    catalog.expansion_reserve_ids && catalog.expansion_reserve_ids.length > 0
      ? catalog.expansion_reserve_ids
      : manifest.expansion_reserve_ids && manifest.expansion_reserve_ids.length > 0
        ? manifest.expansion_reserve_ids
        : catalog.recipes.filter((r) => !scopeSet.has(r.recipe_id)).map((r) => r.recipe_id);

  let completedImages = 0;
  let generatedAwaitingReview = 0;
  let approvedImages = 0;
  let needsReviewImages = 0;
  let missingImages = 0;
  let failedImages = 0;
  let regenerationRequiredImages = 0;

  const resolvedMap = new Map<string, ReturnType<typeof resolveEffectiveEntryState>>();

  for (const entry of catalog.recipes) {
    const resolved = resolveEffectiveEntryState(
      entry,
      manifestMap.get(entry.recipe_id),
      checkpoints[entry.recipe_id],
      diskProbes[entry.recipe_id],
      uploadedUrls[entry.recipe_id]
    );
    resolvedMap.set(entry.recipe_id, resolved);

    // Active production metrics and country progress count ONLY Active V1 Scope (540)
    if (!scopeSet.has(entry.recipe_id)) {
      continue;
    }

    const code = entry.cuisine_country_code;
    if (!countryMap.has(code)) {
      countryMap.set(code, {
        code,
        country: entry.cuisine_country,
        total: 0,
        completed: 0,
        approved: 0,
        awaitingReview: 0,
        needsReview: 0,
        failed: 0,
        regenerationRequired: 0,
        remaining: 0,
      });
    }
    const cStat = countryMap.get(code)!;
    cStat.total += 1;

    if (resolved.fileExists && resolved.effectiveImageStatus !== 'failed') {
      completedImages += 1;
      cStat.completed += 1;
      if (resolved.effectiveImageStatus === 'approved') {
        approvedImages += 1;
        cStat.approved += 1;
      } else if (resolved.effectiveImageStatus === 'regeneration_required') {
        regenerationRequiredImages += 1;
        cStat.regenerationRequired += 1;
      } else if (resolved.effectiveImageStatus === 'needs_review') {
        needsReviewImages += 1;
        cStat.needsReview += 1;
      } else {
        generatedAwaitingReview += 1;
        cStat.awaitingReview += 1;
      }
    } else if (resolved.effectiveImageStatus === 'failed') {
      failedImages += 1;
      missingImages += 1;
      cStat.failed += 1;
      cStat.remaining += 1;
    } else if (resolved.effectiveImageStatus === 'regeneration_required') {
      regenerationRequiredImages += 1;
      missingImages += 1;
      cStat.regenerationRequired += 1;
      cStat.remaining += 1;
    } else {
      missingImages += 1;
      cStat.remaining += 1;
    }
  }

  const pilotIds = (catalog.pilot_recipe_ids || []).filter((id) => scopeSet.has(id));
  let pilotCompleted = 0;
  let pilotApproved = 0;

  for (const id of pilotIds) {
    const state = resolvedMap.get(id);
    if (state?.fileExists && state.effectiveImageStatus !== 'failed') {
      pilotCompleted += 1;
      if (state.effectiveImageStatus === 'approved') pilotApproved += 1;
    }
  }

  // Compute lastCompletedId and next missing priority queue strictly within Active V1 Scope
  let lastCompletedId: string | null = null;
  for (const id of scopeIds) {
    const state = resolvedMap.get(id);
    if (state?.fileExists && state.effectiveImageStatus !== 'failed') {
      lastCompletedId = id;
    }
  }

  const priorityCandidates =
    manifest.v1_missing_priority_order && manifest.v1_missing_priority_order.length > 0
      ? manifest.v1_missing_priority_order
      : scopeIds;

  const missingQueueIds: string[] = [];
  const seenQueue = new Set<string>();
  for (const id of priorityCandidates) {
    if (!scopeSet.has(id) || seenQueue.has(id)) continue;
    const state = resolvedMap.get(id);
    if (!state?.fileExists || state.effectiveImageStatus === 'failed') {
      missingQueueIds.push(id);
      seenQueue.add(id);
    }
  }
  for (const id of scopeIds) {
    if (seenQueue.has(id)) continue;
    const state = resolvedMap.get(id);
    if (!state?.fileExists || state.effectiveImageStatus === 'failed') {
      missingQueueIds.push(id);
      seenQueue.add(id);
    }
  }

  const countryBreakdown = Array.from(countryMap.values()).sort((a, b) => {
    const ia = COUNTRY_ORDER.indexOf(a.code);
    const ib = COUNTRY_ORDER.indexOf(b.code);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const activeV1Target = scopeIds.length;

  return {
    masterCatalogTotal: catalog.recipes.length,
    activeV1Target,
    expansionReserveTotal: reserveIds.length,
    totalEntries: catalog.recipes.length,
    completedImages,
    generatedAwaitingReview,
    approvedImages,
    needsReviewImages,
    missingImages,
    failedImages,
    regenerationRequiredImages,
    remainingImages: Math.max(0, activeV1Target - completedImages),
    v1CompletionPercent: activeV1Target > 0 ? (completedImages / activeV1Target) * 100 : 0,
    pilotTotal: pilotIds.length,
    pilotCompleted,
    pilotApproved,
    pilotRemaining: Math.max(0, pilotIds.length - pilotCompleted),
    lastCompletedId,
    nextPendingId: missingQueueIds[0] || null,
    nextBatchIds: missingQueueIds.slice(0, 6),
    countryBreakdown,
  };
}

export function buildExportManifest(
  catalog: OfficialCatalogData,
  manifest: ImageManifestData,
  checkpoints: Record<string, CatalogImageCheckpoint>,
  diskProbes: Record<string, DiskImageProbeResult>
): ImageManifestData {
  const entryMap = new Map(catalog.recipes.map((r) => [r.recipe_id, r]));
  const scopeSet = new Set(
    catalog.v1_scope_ids && catalog.v1_scope_ids.length > 0
      ? catalog.v1_scope_ids
      : manifest.v1_scope_ids || []
  );

  const statusCounts: Record<string, number> = {
    pending: 0,
    generated: 0,
    approved: 0,
    needs_review: 0,
    failed: 0,
    regeneration_required: 0,
  };
  const v1StatusCounts: Record<string, number> = {
    pending: 0,
    generated: 0,
    approved: 0,
    needs_review: 0,
    failed: 0,
    regeneration_required: 0,
  };

  const items: ImageManifestItem[] = manifest.items.map((item) => {
    const entry = entryMap.get(item.recipe_id);
    if (!entry) {
      statusCounts[item.status] = (statusCounts[item.status] || 0) + 1;
      if (scopeSet.has(item.recipe_id)) {
        v1StatusCounts[item.status] = (v1StatusCounts[item.status] || 0) + 1;
      }
      return item;
    }
    const resolved = resolveEffectiveEntryState(
      entry,
      item,
      checkpoints[item.recipe_id],
      diskProbes[item.recipe_id]
    );
    statusCounts[resolved.effectiveImageStatus] = (statusCounts[resolved.effectiveImageStatus] || 0) + 1;
    if (scopeSet.has(item.recipe_id)) {
      v1StatusCounts[resolved.effectiveImageStatus] =
        (v1StatusCounts[resolved.effectiveImageStatus] || 0) + 1;
    }

    return {
      ...item,
      status: resolved.effectiveImageStatus,
      bytes: resolved.fileExists ? resolved.bytes ?? item.bytes : null,
      sha256: resolved.fileExists ? item.sha256 : null,
      width: resolved.fileExists ? resolved.width ?? item.width : null,
      height: resolved.fileExists ? resolved.height ?? item.height : null,
      generated_at: resolved.fileExists ? item.generated_at : null,
      review_notes: resolved.reviewNotes || null,
      regeneration_queued: resolved.regenerationQueued || undefined,
      reviewed_at: resolved.reviewedAt,
    };
  });

  return {
    ...manifest,
    synced_at: new Date().toISOString(),
    status_counts: statusCounts,
    ...(scopeSet.size > 0 ? { v1_status_counts: v1StatusCounts } : {}),
    items,
  };
}

export function buildExportCatalog(
  catalog: OfficialCatalogData,
  manifest: ImageManifestData,
  checkpoints: Record<string, CatalogImageCheckpoint>,
  diskProbes: Record<string, DiskImageProbeResult>
): OfficialCatalogData {
  const manifestMap = new Map(manifest.items.map((it) => [it.recipe_id, it]));
  const reserveSet = new Set(catalog.expansion_reserve_ids || manifest.expansion_reserve_ids || []);
  return {
    ...catalog,
    recipes: catalog.recipes.map((entry) => {
      if (reserveSet.has(entry.recipe_id)) {
        return entry;
      }
      const resolved = resolveEffectiveEntryState(
        entry,
        manifestMap.get(entry.recipe_id),
        checkpoints[entry.recipe_id],
        diskProbes[entry.recipe_id]
      );
      return {
        ...entry,
        image_status: resolved.effectiveImageStatus,
        review_status: resolved.effectiveReviewStatus,
      };
    }),
  };
}

export interface ExpansionPackRecipeRow {
  tempId: string;
  recipeId: string;
  titleId: string;
  titleEn: string;
  subtitleId: string;
  country: string;
  cuisine: string;
  category: string;
  durationMinutes: number;
  servings: number;
  imageExpectedPath: string;
  hasContent: boolean;
  publicationStatus: 'draft' | 'published';
  hasImageAsset: boolean;
  imageSizeWarning?: string;
  rawIngredients: { rawName: string; mappedIngredientId: string; quantity: number; unit: string }[];
  steps: {
    id: string;
    titleId: string;
    titleEn: string;
    instructionId: string;
    instructionEn: string;
    timerSeconds?: number;
  }[];
  isDuplicateOfficial: boolean;
  matchesCatalogEntry: boolean;
  include: boolean;
}

export interface ExpansionPackParseResult {
  packName: string;
  recipes: ExpansionPackRecipeRow[];
  newIngredients: IngredientMasterItem[];
  manifestUpdatesCount: number;
  warnings: string[];
}

export function mapCategoryIdToAppCategory(categoryIdOrName: string): string {
  const val = categoryIdOrName.trim().toLowerCase();
  const map: Record<string, string> = {
    main: 'Main Dish',
    'lauk utama': 'Main Dish',
    soup: 'Soup & Soto',
    'sup, soto & kuah': 'Soup & Soto',
    starch: 'Noodles & Pasta',
    'nasi, mi & bubur': 'Noodles & Pasta',
    vegetable: 'Garden Bowl',
    'sayuran & tumisan': 'Garden Bowl',
    sauce: 'Side & Sambal',
    'sambal, saus & bumbu': 'Side & Sambal',
    snack: 'Side & Sambal',
    'camilan & gorengan': 'Side & Sambal',
    dessert: 'Dessert & Pastry',
    'dessert & kue': 'Dessert & Pastry',
    drink: 'Dessert & Pastry',
    'minuman tradisional & segar': 'Dessert & Pastry',
  };
  return map[val] || categoryIdOrName || 'Main Dish';
}

export function mapCountryToCuisine(country: string): string {
  const c = country.trim().toLowerCase();
  if (c === 'indonesia') return 'Indonesian';
  if (c === 'tiongkok' || c === 'china') return 'Chinese';
  if (c === 'thailand') return 'Thai';
  if (c === 'malaysia') return 'Malaysian';
  if (c === 'vietnam') return 'Vietnamese';
  if (c === 'singapura' || c === 'singapore') return 'Singaporean';
  return country;
}

export function mapCategoryIdToTableRole(categoryId: string): Recipe['tableRole'] {
  switch (categoryId) {
    case 'soup':
      return 'soup';
    case 'sauce':
      return 'sambal';
    case 'starch':
      return 'staple';
    case 'snack':
    case 'vegetable':
      return 'side';
    case 'drink':
    case 'dessert':
      return 'drink';
    default:
      return 'main';
  }
}

export function catalogEntryToEditableRecipe(
  entry: OfficialCatalogRecipeEntry,
  existingSaved?: Recipe,
  verifiedDiskExists?: boolean
): Recipe {
  if (existingSaved) return existingSaved;
  const now = new Date().toISOString();
  const c = entry.content;
  const prepMinutes = Number(c?.prep_minutes) || 10;
  const cookMinutes = Number(c?.cook_minutes) || 20;

  return {
    id: entry.recipe_id,
    slug: `${entry.recipe_id.toLowerCase()}-${entry.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    titleId: c?.title_id || entry.title,
    titleEn: c?.title_en || entry.title,
    subtitleId: c?.description_id || '',
    subtitleEn: c?.description_en || '',
    imageUrl: verifiedDiskExists ? `/${entry.image_expected_path}` : '',
    country: entry.cuisine_country,
    cuisine: mapCountryToCuisine(entry.cuisine_country),
    category: mapCategoryIdToAppCategory(entry.category_id),
    durationMinutes: prepMinutes + cookMinutes,
    prepMinutes,
    cookMinutes,
    difficulty: c?.difficulty || 'medium',
    servings: Number(c?.servings) || 4,
    flavors: Array.isArray(c?.flavor_tags) && c.flavor_tags.length > 0 ? c.flavor_tags : ['Savory'],
    dietaryTags: Array.isArray(c?.dietary_tags) && c.dietary_tags.length > 0 ? c.dietary_tags : [],
    allergens: Array.isArray(c?.allergens?.known) ? c.allergens.known : [],
    equipment: Array.isArray(c?.equipment) && c.equipment.length > 0 ? c.equipment : ['Wajan / Panci', 'Pisau & Talenan'],
    ingredients: Array.isArray(c?.ingredients)
      ? c.ingredients.map((ing) => ({
          ingredientId: ing.ingredient_id,
          nameId: ing.name_id || '',
          nameEn: ing.name_en || ing.name_id || '',
          quantity: Number(ing.quantity) || 100,
          unit: ing.unit || 'g',
          optional: ing.optional,
        }))
      : [],
    steps: Array.isArray(c?.steps)
      ? c.steps.map((st, idx) => ({
          id: st.id || `${entry.recipe_id}_s${idx + 1}`,
          titleId: st.title_id || `Langkah ${idx + 1}`,
          titleEn: st.title_en || `Step ${idx + 1}`,
          instructionId: st.instruction_id || '',
          instructionEn: st.instruction_en || '',
          timerSeconds: Number(st.timer_seconds) || 0,
          animationType: idx === 0 ? 'prep' : 'sizzle',
        }))
      : [],
    tipsId: Array.isArray(c?.tips) ? c.tips : [],
    tipsEn: Array.isArray(c?.tips) ? c.tips : [],
    alternativesId: [],
    alternativesEn: [],
    tableRole: mapCategoryIdToTableRole(entry.category_id),
    source: 'official',
    status: 'draft',
    authorId: 'usr_owner_1',
    authorName: 'Descip Kitchen',
    createdAt: now,
    updatedAt: now,
  };
}

export function validateOfficialRecipeForPublish(
  recipe: Recipe,
  isId: boolean
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (recipe.publicationBlocked) {
    errors.push(isId
      ? 'Resep ini diblokir dari publikasi sampai tinjauan manusia selesai.'
      : 'This recipe is blocked from publication until human review is complete.');
  }
  if (!recipe.titleId.trim()) {
    errors.push(isId ? 'Judul Bahasa Indonesia wajib diisi.' : 'Indonesian title is required.');
  }
  if (!recipe.titleEn.trim()) {
    errors.push(isId ? 'Judul Bahasa Inggris wajib diisi.' : 'English title is required.');
  }
  if (!recipe.subtitleId.trim() && !recipe.subtitleEn.trim()) {
    errors.push(isId ? 'Deskripsi / ringkasan resep wajib diisi.' : 'Recipe description is required.');
  }
  const validIngs = recipe.ingredients.filter((i) => (i.nameId.trim() || i.nameEn.trim()) && i.quantity > 0);
  if (validIngs.length === 0) {
    errors.push(isId ? 'Minimal 1 bahan dengan takaran > 0 wajib diisi.' : 'At least 1 ingredient with quantity > 0 is required.');
  }
  const validSteps = recipe.steps.filter((s) => s.instructionId.trim() || s.instructionEn.trim());
  if (validSteps.length === 0) {
    errors.push(isId ? 'Minimal 1 langkah memasak lengkap wajib diisi.' : 'At least 1 non-empty cooking step is required.');
  }
  return { valid: errors.length === 0, errors };
}

export function buildRecipeFromExpansionRow(
  row: ExpansionPackRecipeRow,
  ingredientsMaster: IngredientMasterItem[],
  template: Recipe,
  uploadedImageUrl?: string
): Recipe {
  const now = new Date().toISOString();
  const mappedIngredients = row.rawIngredients.map((ri) => {
    const master = ingredientsMaster.find((m) => m.id === ri.mappedIngredientId);
    return {
      ingredientId: master?.id,
      nameId: master ? master.nameId : ri.rawName,
      nameEn: master ? master.nameEn : ri.rawName,
      quantity: ri.quantity,
      unit: ri.unit,
    };
  });

  const cleanImagePath = row.imageExpectedPath
    ? row.imageExpectedPath.startsWith('/')
      ? row.imageExpectedPath
      : `/${row.imageExpectedPath}`
    : `/images/${row.recipeId}.webp`;

  return {
    ...template,
    id: row.recipeId || `rec_official_bulk_${Date.now()}`,
    slug: `${(row.titleEn || row.titleId).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${row.recipeId.toLowerCase()}`,
    titleId: row.titleId,
    titleEn: row.titleEn,
    subtitleId: row.subtitleId,
    subtitleEn: row.subtitleId,
    imageUrl: uploadedImageUrl || cleanImagePath,
    country: row.country,
    cuisine: row.cuisine,
    category: row.category,
    durationMinutes: row.durationMinutes,
    servings: row.servings,
    ingredients: mappedIngredients,
    steps:
      row.steps.length > 0
        ? row.steps
        : [
            {
              id: `${row.recipeId}_s1`,
              titleId: 'Persiapan & Memasak',
              titleEn: 'Prep & Cook',
              instructionId: 'Siapkan bahan dan masak sesuai urutan bumbu.',
              instructionEn: 'Prepare all ingredients and cook in aromatic sequence.',
              timerSeconds: 600,
            },
          ],
    source: 'official',
    status: row.hasContent && row.publicationStatus === 'published' ? 'published' : 'draft',
    createdAt: now,
    updatedAt: now,
  };
}

export async function downloadAuditZipPackage(): Promise<{ bytes: number }> {
  const filename = 'Dapur_Kami_Recipe_Audit_V1.zip';
  const res = await fetch(`/${filename}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error('Server returned HTML instead of ZIP archive.');
  }
  const blob = await res.blob();
  if (blob.size < 1024) {
    throw new Error('Archive file appears empty or incomplete.');
  }
  const headerBytes = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (headerBytes[0] !== 0x50 || headerBytes[1] !== 0x4b) {
    throw new Error('Invalid ZIP binary header.');
  }
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
  return { bytes: blob.size };
}

