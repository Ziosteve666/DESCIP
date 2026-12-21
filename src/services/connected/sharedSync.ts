import type { BrowserAuthRuntime } from '../auth/browserAuthRuntime';
import type { AuthScope } from '../auth/sessionController';
import type {
  AIUsageLogEntry, AuditLogEntry, CatalogImageCheckpoint, CommunityComment, CommunityPost,
  IngredientMasterItem, MediaAssetItem, OwnerSystemSettings, Recipe,
} from '../../types/domain';
import type { CategoriesCuisinesConfig } from '../storageAdapter';
import { createCenterApi } from './communityCenter';
import { fail, restCall, withVerifiedBearer, type ConnectedResult, type RestFetch } from './verifiedBearer';

/**
 * Shared (multi-account) data of the original app, now on Supabase: Owner settings,
 * categories, image checkpoints, catalog edits, Ingredient Master + 540-recipe map,
 * Community, Media and the Owner logs. Every call carries the verified bearer of the
 * current scope; RLS and the server RPCs decide what each account may read or write.
 */
export const MEDIA_SCHEME = 'descip-media:';
const BUCKET = 'descip-media';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CATALOG_ID = /^[A-Z]{3}-[0-9]{4}$/;
const MEDIA_PATH = /^(library|[0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const MAX_UPLOAD = 2 * 1024 * 1024;
const MIME_EXT: Record<string, 'jpg' | 'png' | 'webp'> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

type Doc<T> = { body: T; revision: number } | null;
export type DocKey = 'owner_settings' | 'categories_config' | 'catalog_checkpoints';
export interface CatalogEdit { recipeId: string; kind: 'override' | 'hidden' | 'owner_recipe'; body: Record<string, unknown>; revision: number }

export interface SharedSnapshot {
  ownerSettings: Doc<OwnerSystemSettings>;
  categories: Doc<CategoriesCuisinesConfig>;
  checkpoints: Doc<Record<string, CatalogImageCheckpoint>>;
  catalogEdits: CatalogEdit[];
  ingredients: IngredientMasterItem[] | null;
  ingredientMap: Map<string, string[]> | null;
  posts: CommunityPost[] | null;
  communityRecipes: Recipe[] | null;
  mediaLibrary: MediaAssetItem[] | null;
  auditLogs: AuditLogEntry[] | null;
  aiLogs: AIUsageLogEntry[] | null;
}

export interface SharedSyncOptions {
  runtime: Pick<BrowserAuthRuntime, 'config' | 'authPort' | 'controller'>;
  scope: AuthScope;
  isOwner: boolean;
  fetch: RestFetch;
  /** Built-in app photos a member may pick for a cooksnap (id → bundled URL). */
  builtInPhotos: ReadonlyArray<{ id: string; url: string }>;
}

const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(rec) : []);

export function ingredientFromRow(r: Record<string, unknown>): IngredientMasterItem | null {
  if (typeof r.id !== 'string' || !/^ing_[a-z0-9_]{1,60}$/.test(r.id)) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const item: IngredientMasterItem = {
    id: r.id, nameId: str(r.name_id, 120), nameEn: str(r.name_en, 120),
    category: str(r.category, 20) as IngredientMasterItem['category'], defaultUnit: str(r.default_unit, 16),
    illustrationKey: str(r.illustration_key, 32), accentHex: str(r.accent_hex, 7),
    aliases: list(r.aliases), substitutions: list(r.substitutions),
  };
  if (typeof r.allergen_tag === 'string' && r.allergen_tag) item.allergenTag = r.allergen_tag;
  return item;
}

export function ingredientToBody(i: IngredientMasterItem, archived = false): Record<string, unknown> {
  return {
    id: i.id, nameId: i.nameId, nameEn: i.nameEn, category: i.category, defaultUnit: i.defaultUnit,
    illustrationKey: i.illustrationKey, accentHex: i.accentHex, aliases: i.aliases, substitutions: i.substitutions,
    allergenTag: i.allergenTag ?? '', archived,
  };
}

export function postFromFeedRow(r: Record<string, unknown>, uid: string, photos: ReadonlyArray<{ id: string; url: string }>,
  reports: Map<string, CommunityPost['reports']>): CommunityPost | null {
  if (typeof r.id !== 'string' || !UUID.test(r.id)) return null;
  const likeCount = Math.max(0, Math.min(100000, Number(r.like_count) || 0));
  const liked = r.liked_by_me === true;
  // The feed gives a count and "liked by me", never who else liked.
  const likes = Array.from({ length: likeCount }, (_, i) => (liked && i === 0 ? uid : `like_${i}`));
  const comments: CommunityComment[] = rows(r.comments).map((c) => ({
    id: str(c.id, 64), authorId: str(c.authorId, 64), authorName: str(c.authorName, 120),
    authorAvatar: str(c.authorAvatar, 40), text: str(c.text, 500), createdAt: str(c.createdAt, 40),
  }));
  const path = typeof r.photo_path === 'string' && MEDIA_PATH.test(r.photo_path) ? r.photo_path : null;
  const builtIn = typeof r.photo_ref === 'string' ? photos.find((p) => p.id === r.photo_ref)?.url ?? '' : '';
  return {
    id: r.id,
    type: r.kind === 'recipe_share' ? 'recipe_share' : 'cooksnap',
    recipeId: str(r.recipe_id, 128), recipeTitle: str(r.recipe_title, 160),
    authorId: str(r.author_id, 64), authorName: str(r.author_name, 120), authorAvatar: str(r.author_avatar, 40),
    caption: str(r.caption, 1000), photoUrl: path ? MEDIA_SCHEME + path : builtIn,
    rating: Math.max(0, Math.min(5, Number(r.rating) || 0)), likes, comments,
    status: r.status === 'approved' || r.status === 'flagged' ? r.status : 'pending',
    reports: reports.get(r.id) ?? [], createdAt: str(r.created_at, 40),
  };
}

export function communityRecipeFromRow(r: Record<string, unknown>): Recipe | null {
  if (typeof r.id !== 'string' || !UUID.test(r.id) || !rec(r.body) || typeof r.source_recipe_id !== 'string') return null;
  const status = r.status === 'published' ? 'published' : r.status === 'rejected' ? 'archived' : 'pending_review';
  return { ...(r.body as unknown as Recipe), id: r.source_recipe_id, source: 'community', status, authorId: str(r.author_id, 64) } as Recipe;
}

/** Owner edits applied to the released catalog: override replaces, hidden removes, owner_recipe adds. */
export function applyCatalogEdits(base: Recipe[], edits: CatalogEdit[]): Recipe[] {
  const byId = new Map(edits.map((e) => [e.recipeId, e]));
  const out: Recipe[] = [];
  for (const r of base) {
    const e = byId.get(r.id);
    if (e?.kind === 'hidden') continue;
    out.push(e?.kind === 'override' ? ({ ...r, ...(e.body as Partial<Recipe>), id: r.id } as Recipe) : r);
  }
  for (const e of edits) if (e.kind === 'owner_recipe') out.push({ ...(e.body as unknown as Recipe), id: e.recipeId });
  return out;
}

/** QA06: catalog edits are readable by every approved Member, so Owner-only fields never go into an edit body. */
function shareableBody(r: Recipe): Record<string, unknown> {
  const { ownerNotes: _n, publicationBlock: _b, publicationBlocked: _x, ...rest } = r;
  return rest as unknown as Record<string, unknown>;
}

/** Owner panel saves the whole list; turn it into per-recipe edits against the released base. */
export function diffCatalogEdits(base: Recipe[], next: Recipe[], current: CatalogEdit[]):
  { save: Array<Omit<CatalogEdit, 'revision'>>; revert: string[] } {
  const baseById = new Map(base.map((r) => [r.id, r]));
  const nextById = new Map(next.map((r) => [r.id, r]));
  const currentById = new Map(current.map((e) => [e.recipeId, e]));
  const save: Array<Omit<CatalogEdit, 'revision'>> = [];
  const revert: string[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const [id, b] of baseById) {
    const n = nextById.get(id);
    const cur = currentById.get(id);
    if (!n) { if (cur?.kind !== 'hidden') save.push({ recipeId: id, kind: 'hidden', body: {} }); continue; }
    if (same(n, b)) { if (cur) revert.push(id); continue; }
    // QA06: an edit of a recipe blocked for food-safety review is never saved (Members would read its body).
    if (n.publicationBlocked || b.publicationBlocked) continue;
    const body = shareableBody(n);
    if (!(cur?.kind === 'override' && same({ ...b, ...cur.body, id }, { ...b, ...body, id }))) save.push({ recipeId: id, kind: 'override', body });
  }
  for (const [id, n] of nextById) {
    if (baseById.has(id) || CATALOG_ID.test(id)) continue;
    const cur = currentById.get(id);
    const body = shareableBody(n);
    if (!cur || !same(cur.body, body)) save.push({ recipeId: id, kind: 'owner_recipe', body });
  }
  for (const e of current) if (e.kind === 'owner_recipe' && !nextById.has(e.recipeId)) revert.push(e.recipeId);
  return { save, revert };
}

export function createSharedSync(opts: SharedSyncOptions) {
  const { runtime, scope } = opts;
  const controller = new AbortController();
  const signal = controller.signal;
  const docRev = new Map<DocKey, number>();
  const ingredientRev = new Map<string, number>();
  let edits: CatalogEdit[] = [];
  const communityRecipeIds = new Map<string, string>(); // source recipe id → server row id

  const rest = (path: string, init: Omit<Parameters<typeof restCall>[5], 'signal'>) =>
    withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, (bearer) =>
      restCall(opts.fetch, runtime.config.url, runtime.config.publishableKey, bearer, path, { ...init, signal }));
  const rpc = (name: string, body: Record<string, unknown>) => rest('rest/v1/rpc/' + name, { method: 'POST', body });

  async function getDoc<T>(key: DocKey): Promise<Doc<T>> {
    const res = await rpc('app_document_get', { p_key: key });
    if (!res.ok) return null;
    const row = rows(res.value)[0];
    if (!row || !rec(row.body)) { docRev.set(key, 0); return null; }
    docRev.set(key, Number(row.revision) || 0);
    return { body: row.body as T, revision: Number(row.revision) || 0 };
  }

  async function paged<T>(fn: (after: string | null) => Promise<ConnectedResult<unknown>>, key: string, size: number, map: (r: Record<string, unknown>) => T | null): Promise<T[] | null> {
    const out: T[] = [];
    let after: string | null = null;
    for (let i = 0; i < 50; i++) {
      const res = await fn(after);
      if (!res.ok) return i === 0 ? null : out;
      const page = rows(res.value);
      for (const r of page) { const m = map(r); if (m !== null) out.push(m); }
      if (page.length < size) break;
      after = str(page[page.length - 1][key], 128) || null;
      if (!after) break;
    }
    return out;
  }

  async function loadIngredients(): Promise<IngredientMasterItem[] | null> {
    const res = await rest('rest/v1/ingredient_master?select=*&order=id.asc&limit=6000', { method: 'GET' });
    if (!res.ok) return null;
    const out: IngredientMasterItem[] = [];
    for (const r of rows(res.value)) {
      const item = ingredientFromRow(r);
      if (!item) continue;
      ingredientRev.set(item.id, Number(r.revision) || 1);
      if (r.archived !== true) out.push(item);
    }
    return out;
  }

  async function loadIngredientMap(): Promise<Map<string, string[]> | null> {
    const list = await paged((after) => rpc('catalog_ingredient_map_page', { p_after_recipe_id: after, p_page_size: 600 }), 'recipe_id', 600,
      (r) => (typeof r.recipe_id === 'string' && Array.isArray(r.ingredient_ids) ? [r.recipe_id, r.ingredient_ids.filter((x): x is string => typeof x === 'string')] as const : null));
    return list ? new Map(list) : null;
  }

  async function loadEdits(): Promise<CatalogEdit[]> {
    const list = await paged((after) => rpc('catalog_recipe_edits_page', { p_after_recipe_id: after, p_page_size: 100 }), 'recipe_id', 100,
      (r) => (typeof r.recipe_id === 'string' && rec(r.body) && (r.kind === 'override' || r.kind === 'hidden' || r.kind === 'owner_recipe')
        ? { recipeId: r.recipe_id, kind: r.kind, body: r.body, revision: Number(r.revision) || 1 } as CatalogEdit : null));
    edits = list ?? edits;
    return edits;
  }

  async function loadPosts(): Promise<CommunityPost[] | null> {
    const reports = new Map<string, CommunityPost['reports']>();
    if (opts.isOwner) {
      const rr = await rest('rest/v1/community_reports?select=post_id,user_id,reason,created_at&order=created_at.asc&limit=5000', { method: 'GET' });
      if (rr.ok) for (const r of rows(rr.value)) {
        const id = str(r.post_id, 64);
        reports.set(id, [...(reports.get(id) ?? []), { userId: str(r.user_id, 64), reason: str(r.reason, 200), createdAt: str(r.created_at, 40) }]);
      }
    }
    const res = await rpc('community_feed', { p_before: null, p_page_size: 100 });
    if (!res.ok) return null;
    return rows(res.value).map((r) => postFromFeedRow(r, scope.uid, opts.builtInPhotos, reports)).filter((p): p is CommunityPost => p !== null);
  }

  async function loadCommunityRecipes(): Promise<Recipe[] | null> {
    const res = await rest('rest/v1/community_recipes?select=id,author_id,source_recipe_id,body,status,created_at&order=created_at.desc&limit=500', { method: 'GET' });
    if (!res.ok) return null;
    const out: Recipe[] = [];
    for (const r of rows(res.value)) {
      const recipe = communityRecipeFromRow(r);
      if (!recipe) continue;
      communityRecipeIds.set(recipe.id, String(r.id));
      out.push(recipe);
    }
    return out;
  }

  async function loadMediaLibrary(): Promise<MediaAssetItem[] | null> {
    const res = await rest('rest/v1/media_assets?select=id,object_path,title,category,size_kb,created_at&scope=eq.library&order=created_at.desc&limit=500', { method: 'GET' });
    if (!res.ok) return null;
    return rows(res.value).filter((r) => typeof r.object_path === 'string' && MEDIA_PATH.test(r.object_path)).map((r) => ({
      id: str(r.object_path, 200), title: str(r.title, 120), url: MEDIA_SCHEME + str(r.object_path, 200),
      category: str(r.category, 60), sizeKb: Number(r.size_kb) || 0, uploadedAt: str(r.created_at, 40),
    }));
  }

  async function loadAudit(): Promise<AuditLogEntry[] | null> {
    const res = await rpc('owner_audit_log_page', { p_before_event_id: null, p_page_size: 200 });
    if (!res.ok) return null;
    const list: AuditLogEntry[] = rows(res.value).map((r) => ({
      id: 'audit_' + str(String(r.event_id), 20), actorId: str(r.actor_id, 64), actorName: str(r.actor_name, 120),
      action: str(r.action, 64), target: str(r.target, 500), timestamp: str(r.occurred_at, 40),
    }));
    // QA07-R01: attach reasons/before-after when the server has them (older servers simply return none).
    const det = await rpc('owner_audit_details', { p_event_ids: list.map((l) => Number(l.id.slice(6))).filter((n) => n > 0) });
    if (det.ok) {
      const byId = new Map<string, Record<string, unknown>>();
      for (const r of rows(det.value)) if (r.detail && typeof r.detail === 'object' && !Array.isArray(r.detail)) byId.set('audit_' + String(r.event_id), r.detail as Record<string, unknown>);
      for (const l of list) { const d = byId.get(l.id); if (d) l.detail = d; }
    }
    return list;
  }

  async function loadAi(): Promise<AIUsageLogEntry[] | null> {
    const res = await rpc('owner_ai_usage_page', { p_before_event_id: null, p_page_size: 200 });
    if (!res.ok) return null;
    return rows(res.value).map((r) => ({
      id: 'ai_' + str(String(r.event_id), 20), timestamp: str(r.occurred_at, 40),
      providerId: str(r.provider_id, 32) as AIUsageLogEntry['providerId'], providerName: str(r.provider_id, 32),
      model: str(r.model, 64), feature: str(r.feature, 32) as AIUsageLogEntry['feature'],
      outcome: str(r.outcome, 32) as AIUsageLogEntry['outcome'], note: str(r.note, 200),
    }));
  }

  async function saveDoc(key: DocKey, body: unknown): Promise<ConnectedResult<number>> {
    const res = await rpc('owner_app_document_save', { p_key: key, p_body: body, p_expected_revision: docRev.get(key) ?? 0 });
    if (!res.ok) { if (res.code === 'conflict' || res.code === 'unavailable') await getDoc(key); return res; }
    const rev = Number(res.value);
    if (!Number.isInteger(rev) || rev < 1) return fail('invalid_response');
    docRev.set(key, rev);
    return { ok: true, value: rev };
  }

  /** Upload a picked photo (data URL from the original file input) to the account's folder. */
  async function uploadPhoto(dataUrl: string, scopeName: 'community' | 'library', title = '', category = ''): Promise<ConnectedResult<string>> {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) return fail('invalid_input');
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)); } catch { return fail('invalid_input'); }
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD) return fail('invalid_input');
    const reserved = await rpc('media_reserve', { p_scope: scopeName, p_ext: MIME_EXT[m[1]], p_size_kb: Math.max(1, Math.ceil(bytes.byteLength / 1024)), p_title: title, p_category: category });
    if (!reserved.ok) return reserved as ConnectedResult<never>;
    const path = typeof reserved.value === 'string' ? reserved.value : '';
    if (!MEDIA_PATH.test(path)) return fail('invalid_response');
    const put = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
      const url = new URL(`storage/v1/object/${BUCKET}/${path}`, runtime.config.url + '/');
      try {
        const response = await opts.fetch(url, {
          method: 'POST', body: new Blob([bytes as BlobPart], { type: m[1] }), signal, cache: 'no-store', credentials: 'omit',
          redirect: 'error', referrerPolicy: 'no-referrer',
          headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': m[1], 'x-upsert': 'false' },
        });
        return response.ok ? { ok: true, value: path } as const : fail(response.status === 403 || response.status === 401 ? 'forbidden' : response.status === 413 || response.status === 400 ? 'invalid_input' : 'unavailable');
      } catch { return fail('unavailable'); }
    });
    if (!put.ok) { await rpc('media_release', { p_object_path: path }); return put; }
    return { ok: true, value: path };
  }

  async function removeMedia(path: string): Promise<ConnectedResult<null>> {
    if (!MEDIA_PATH.test(path)) return fail('invalid_input');
    const del = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
      try {
        const response = await opts.fetch(new URL(`storage/v1/object/${BUCKET}`, runtime.config.url + '/'), {
          method: 'DELETE', body: JSON.stringify({ prefixes: [path] }), signal, cache: 'no-store', credentials: 'omit',
          redirect: 'error', referrerPolicy: 'no-referrer',
          headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
        });
        return response.ok ? { ok: true, value: null } as const : fail('unavailable');
      } catch { return fail('unavailable'); }
    });
    if (!del.ok) return del;
    const rel = await rpc('media_release', { p_object_path: path });
    return rel.ok ? { ok: true, value: null } : rel as ConnectedResult<never>;
  }

  /** Authenticated download of a private media object into a blob URL (revoked on dispose). */
  const blobUrls = new Map<string, string>();
  async function resolveMedia(src: string): Promise<string | null> {
    if (!src.startsWith(MEDIA_SCHEME)) return null;
    const path = src.slice(MEDIA_SCHEME.length);
    if (!MEDIA_PATH.test(path)) return null;
    const cached = blobUrls.get(path);
    if (cached) return cached;
    const got = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
      try {
        const response = await opts.fetch(new URL(`storage/v1/object/authenticated/${BUCKET}/${path}`, runtime.config.url + '/'), {
          method: 'GET', signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
          headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer },
        });
        if (!response.ok) return fail('unavailable');
        const blob = await response.blob();
        if (!/^image\/(jpeg|png|webp)$/.test(blob.type) || blob.size > MAX_UPLOAD) return fail('invalid_response');
        return { ok: true, value: URL.createObjectURL(blob) } as const;
      } catch { return fail('unavailable'); }
    });
    if (!got.ok) return null;
    blobUrls.set(path, got.value);
    return got.value;
  }

  return {
    /** Community Center (roadmap, release notes, articles, feedback, contributors, support). */
    center: createCenterApi(rpc),
    async hydrate(): Promise<SharedSnapshot> {
      const [ownerSettings, categories, checkpoints, catalogEdits, ingredients, ingredientMap, posts, communityRecipes, mediaLibrary, auditLogs, aiLogs] =
        await Promise.all([
          getDoc<OwnerSystemSettings>('owner_settings'), getDoc<CategoriesCuisinesConfig>('categories_config'),
          opts.isOwner ? getDoc<Record<string, CatalogImageCheckpoint>>('catalog_checkpoints') : Promise.resolve(null),
          loadEdits(), loadIngredients(), loadIngredientMap(), loadPosts(), loadCommunityRecipes(), loadMediaLibrary(),
          opts.isOwner ? loadAudit() : Promise.resolve(null), opts.isOwner ? loadAi() : Promise.resolve(null),
        ]);
      return { ownerSettings, categories, checkpoints, catalogEdits, ingredients, ingredientMap, posts, communityRecipes, mediaLibrary, auditLogs, aiLogs };
    },
    edits: () => edits,
    loadPosts, loadCommunityRecipes, loadMediaLibrary, loadAudit, loadAi, loadIngredients, resolveMedia,
    saveOwnerSettings: (s: OwnerSystemSettings) => saveDoc('owner_settings', s),
    saveCategories: (c: CategoriesCuisinesConfig) => saveDoc('categories_config', c),
    saveCheckpoints: (c: Record<string, CatalogImageCheckpoint>) => saveDoc('catalog_checkpoints', c),

    async saveOfficialRecipes(base: Recipe[], next: Recipe[]): Promise<ConnectedResult<number>> {
      const { save, revert } = diffCatalogEdits(base, next, edits);
      for (const e of save) {
        const cur = edits.find((x) => x.recipeId === e.recipeId);
        const res = await rpc('owner_catalog_recipe_edit_save', { p_recipe_id: e.recipeId, p_kind: e.kind, p_body: e.body, p_expected_revision: cur?.revision ?? 0 });
        if (!res.ok) { await loadEdits(); return res as ConnectedResult<never>; }
      }
      for (const id of revert) {
        const cur = edits.find((x) => x.recipeId === id);
        if (!cur) continue;
        const res = await rpc('owner_catalog_recipe_edit_delete', { p_recipe_id: id, p_expected_revision: cur.revision });
        if (!res.ok) { await loadEdits(); return res as ConnectedResult<never>; }
      }
      await loadEdits();
      return { ok: true, value: save.length + revert.length };
    },

    async saveIngredients(prev: IngredientMasterItem[], next: IngredientMasterItem[]): Promise<ConnectedResult<number>> {
      const prevById = new Map(prev.map((i) => [i.id, i]));
      const nextIds = new Set(next.map((i) => i.id));
      let n = 0;
      const send = async (item: IngredientMasterItem, archived: boolean) => {
        const res = await rpc('owner_ingredient_save', { p_item: ingredientToBody(item, archived), p_expected_revision: ingredientRev.get(item.id) ?? 0 });
        if (res.ok) { ingredientRev.set(item.id, Number(res.value) || 1); n++; }
        return res;
      };
      for (const item of next) {
        const before = prevById.get(item.id);
        if (before && JSON.stringify(before) === JSON.stringify(item)) continue;
        const res = await send(item, false);
        if (!res.ok) { await loadIngredients(); return res as ConnectedResult<never>; }
      }
      // IDs are permanent: a removed item is archived, never deleted.
      for (const item of prev) if (!nextIds.has(item.id)) {
        const res = await send(item, true);
        if (!res.ok) { await loadIngredients(); return res as ConnectedResult<never>; }
      }
      return { ok: true, value: n };
    },

    async addLibraryAsset(item: MediaAssetItem, dataUrl?: string): Promise<ConnectedResult<string>> {
      if (dataUrl) return uploadPhoto(dataUrl, 'library', item.title, item.category);
      // The original panel registers an entry without a file: reserve the slot (quota counted).
      const res = await rpc('media_reserve', { p_scope: 'library', p_ext: 'webp', p_size_kb: Math.max(1, Math.min(2048, Math.round(item.sizeKb) || 1)), p_title: item.title, p_category: item.category });
      return res.ok && typeof res.value === 'string' ? { ok: true, value: res.value } : res.ok ? fail('invalid_response') : res as ConnectedResult<never>;
    },
    removeMedia,

    /**
     * QA04 / QA-028: delete the signed-in account for real. Own community photos are removed through the
     * Storage API first (so no file is left behind), then the server deletes the account and everything
     * keyed on it. 'unavailable' while the server function is not installed: nothing is deleted then.
     */
    async deleteOwnAccount(): Promise<ConnectedResult<null>> {
      const list = await rest(`rest/v1/media_assets?select=object_path&owner_id=eq.${scope.uid}&scope=eq.community&limit=1000`, { method: 'GET' });
      if (!list.ok) return list as ConnectedResult<never>;
      for (const r of rows(list.value)) {
        const path = typeof r.object_path === 'string' ? r.object_path : '';
        const del = await removeMedia(path);
        if (!del.ok) return del;
      }
      const res = await rpc('delete_own_account', { p_confirm: 'HAPUS AKUN' });
      if (!res.ok) return res as ConnectedResult<never>;
      return res.value && typeof res.value === 'object' && (res.value as Record<string, unknown>).deleted === true
        ? { ok: true, value: null } : fail('invalid_response');
    },

    /**
     * QA07-R03: a Cooksnap is always the member's own uploaded photo (a data URL from the file picker); a built-in
     * or catalogue photo is refused here before anything is sent. The server's own status for the new post comes back.
     */
    async createPost(draft: Pick<CommunityPost, 'type' | 'recipeId' | 'recipeTitle' | 'caption' | 'photoUrl' | 'rating'>): Promise<ConnectedResult<{ status: CommunityPost['status'] | null }>> {
      if (!draft.photoUrl.startsWith('data:')) return fail('invalid_input');
      const up = await uploadPhoto(draft.photoUrl, 'community');
      if (!up.ok) return up as ConnectedResult<never>;
      const photoPath = up.value;
      const res = await rest('rest/v1/community_posts?select=status', { method: 'POST', prefer: 'return=representation', body: {
        kind: draft.type, recipe_id: draft.recipeId, recipe_title: draft.recipeTitle.slice(0, 160), caption: draft.caption.slice(0, 1000),
        photo_path: photoPath, photo_ref: null, rating: Math.max(0, Math.min(5, Math.round(draft.rating))) } });
      if (!res.ok) { await removeMedia(photoPath); return res as ConnectedResult<never>; }
      const st = rows(res.value)[0]?.status;
      return { ok: true, value: { status: st === 'approved' || st === 'pending' || st === 'flagged' ? st : null } };
    },
    setLike: (postId: string, liked: boolean) => liked
      ? rest('rest/v1/community_post_likes', { method: 'POST', prefer: 'return=minimal', body: { post_id: postId } })
      : rest(`rest/v1/community_post_likes?post_id=eq.${encodeURIComponent(postId)}&user_id=eq.${scope.uid}`, { method: 'DELETE' }),
    addComment: (postId: string, text: string) =>
      rest('rest/v1/community_comments', { method: 'POST', prefer: 'return=minimal', body: { post_id: postId, body: text.slice(0, 500) } }),
    report: (postId: string, reason: string) =>
      rest('rest/v1/community_reports', { method: 'POST', prefer: 'return=minimal', body: { post_id: postId, reason: reason.slice(0, 200) || 'report' } }),
    moderatePost: (postId: string, status: 'approved' | 'flagged' | 'pending') =>
      rpc('owner_moderate_post', { p_post_id: postId, p_status: status }),
    deletePost: (postId: string) => rest(`rest/v1/community_posts?id=eq.${encodeURIComponent(postId)}`, { method: 'DELETE' }),
    // QA07-R01 CP04-C: rename and replace a library file. Replace keeps the object path (recipe links stay valid);
    // the new size is recorded first (quota check), then the file is overwritten; on failure the old size is put back.
    renameMedia: (path: string, title: string) => rpc('owner_media_rename', { p_object_path: path, p_title: title }),
    async replaceMedia(path: string, dataUrl: string): Promise<ConnectedResult<null>> {
      if (!MEDIA_PATH.test(path) || !path.startsWith('library/')) return fail('invalid_input');
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!m || MIME_EXT[m[1]] !== path.slice(path.lastIndexOf('.') + 1)) return fail('invalid_input');
      let bytes: Uint8Array;
      try { bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)); } catch { return fail('invalid_input'); }
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD) return fail('invalid_input');
      const sized = await rpc('owner_media_replace', { p_object_path: path, p_new_size_kb: Math.max(1, Math.ceil(bytes.byteLength / 1024)) });
      if (!sized.ok) return sized as ConnectedResult<never>;
      const oldKb = Number(sized.value);
      const put = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
        try {
          const response = await opts.fetch(new URL(`storage/v1/object/${BUCKET}/${path}`, runtime.config.url + '/'), {
            method: 'PUT', body: new Blob([bytes as BlobPart], { type: m[1] }), signal, cache: 'no-store', credentials: 'omit',
            redirect: 'error', referrerPolicy: 'no-referrer',
            headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': m[1], 'x-upsert': 'true' },
          });
          return response.ok ? { ok: true, value: null } as const : fail(response.status === 403 || response.status === 401 ? 'forbidden' : 'unavailable');
        } catch { return fail('unavailable'); }
      });
      if (!put.ok) {
        if (Number.isInteger(oldKb) && oldKb > 0) await rpc('owner_media_replace', { p_object_path: path, p_new_size_kb: oldKb });
        return put;
      }
      const cached = blobUrls.get(path);
      if (cached) { URL.revokeObjectURL(cached); blobUrls.delete(path); }
      return { ok: true, value: null };
    },
    // QA07-R01: Owner moderation with server-side authorization and an audited reason.
    rejectPost: (postId: string, reason: string, kind: 'rejected' | 'hidden') =>
      rpc('owner_reject_post', { p_post_id: postId, p_reason: reason, p_kind: kind }),
    editPost: (postId: string, recipeTitle: string, caption: string) =>
      rpc('owner_edit_post', { p_post_id: postId, p_recipe_title: recipeTitle, p_caption: caption }),
    ownerDeletePost: (postId: string, reason: string) => rpc('owner_delete_post', { p_post_id: postId, p_reason: reason }),
    deleteComment: (commentId: string, reason: string) => rpc('owner_delete_comment', { p_comment_id: commentId, p_reason: reason }),
    async rejectCommunityRecipe(recipeId: string, reason: string): Promise<ConnectedResult<unknown>> {
      const rowId = communityRecipeIds.get(recipeId);
      return rowId ? rpc('owner_reject_community_recipe', { p_id: rowId, p_reason: reason }) : fail('invalid_input');
    },
    async deleteCommunityRecipe(recipeId: string, reason: string): Promise<ConnectedResult<unknown>> {
      const rowId = communityRecipeIds.get(recipeId);
      return rowId ? rpc('owner_delete_community_recipe', { p_id: rowId, p_reason: reason }) : fail('invalid_input');
    },
    /** Owner deletes a Member: their community photo files go first (Storage API), then the audited server RPC. */
    async deleteMember(userId: string, confirmEmail: string, reason: string): Promise<ConnectedResult<unknown>> {
      const list = await rest(`rest/v1/media_assets?select=object_path&owner_id=eq.${encodeURIComponent(userId)}&scope=eq.community&limit=200`, { method: 'GET' });
      if (!list.ok) return list as ConnectedResult<never>;
      const paths = rows(list.value).map((r) => str(r.object_path, 200)).filter((x) => MEDIA_PATH.test(x));
      if (paths.length) {
        const del = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
          try {
            const response = await opts.fetch(new URL(`storage/v1/object/${BUCKET}`, runtime.config.url + '/'), {
              method: 'DELETE', body: JSON.stringify({ prefixes: paths }), signal, cache: 'no-store', credentials: 'omit',
              redirect: 'error', referrerPolicy: 'no-referrer',
              headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
            });
            return response.ok ? { ok: true, value: null } as const : fail('unavailable');
          } catch { return fail('unavailable'); }
        });
        if (!del.ok) return del;
      }
      return rpc('owner_delete_member', { p_user_id: userId, p_confirm_email: confirmEmail, p_reason: reason });
    },

    async shareRecipe(recipe: Recipe): Promise<ConnectedResult<null>> {
      await rest(`rest/v1/community_recipes?source_recipe_id=eq.${encodeURIComponent(recipe.id)}&author_id=eq.${scope.uid}`, { method: 'DELETE' });
      const res = await rest('rest/v1/community_recipes', { method: 'POST', prefer: 'return=minimal', body: { source_recipe_id: recipe.id, body: recipe } });
      return res.ok ? { ok: true, value: null } : res as ConnectedResult<never>;
    },
    unshareRecipe: (recipeId: string) =>
      rest(`rest/v1/community_recipes?source_recipe_id=eq.${encodeURIComponent(recipeId)}&author_id=eq.${scope.uid}`, { method: 'DELETE' }),
    async moderateRecipe(recipeId: string, approve: boolean): Promise<ConnectedResult<unknown>> {
      const rowId = communityRecipeIds.get(recipeId);
      if (!rowId) return fail('invalid_input');
      return rpc('owner_moderate_recipe', { p_id: rowId, p_status: approve ? 'published' : 'rejected' });
    },

    async loadFollowing(): Promise<string[] | null> {
      const res = await rest(`rest/v1/user_follows?select=followee_id&follower_id=eq.${scope.uid}&limit=2000`, { method: 'GET' });
      return res.ok ? rows(res.value).map((r) => str(r.followee_id, 64)).filter((id) => UUID.test(id)) : null;
    },
    async followerCount(): Promise<number | null> {
      const res = await rpc('follower_counts', { p_user_ids: [scope.uid] });
      return res.ok ? Number(rows(res.value)[0]?.followers) || 0 : null;
    },
    setFollow: (targetId: string, follow: boolean) => !UUID.test(targetId) ? Promise.resolve(fail('invalid_input')) : follow
      ? rest('rest/v1/user_follows', { method: 'POST', prefer: 'return=minimal', body: { followee_id: targetId } })
      : rest(`rest/v1/user_follows?follower_id=eq.${scope.uid}&followee_id=eq.${targetId}`, { method: 'DELETE' }),

    logAi: (e: Omit<AIUsageLogEntry, 'id' | 'timestamp'>) =>
      rpc('log_ai_usage', { p_provider_id: e.providerId, p_model: e.model, p_feature: e.feature, p_outcome: e.outcome, p_note: e.note.slice(0, 200) }),
    analytics: () => rpc('owner_analytics', {}),
    exportBackup: () => rpc('owner_export', {}),

    dispose() {
      controller.abort();
      for (const url of blobUrls.values()) URL.revokeObjectURL(url);
      blobUrls.clear();
    },
  };
}

export type SharedSync = ReturnType<typeof createSharedSync>;
