import type { CatalogReviewDetail } from '../../components/modules/OwnerCatalogReviewShell';
import type { AuthScope, AuthSessionController } from './sessionController';

const path = '/api/catalog-v1';
/** Must match server/catalogV1Api.mjs PAGE_ROWS. */
const PAGE_ROWS = 540;
const maxJson = 256 * 1024;
/** QA07: the one-page index with light meta is ~660 KB for 540 recipes (gzip on the wire). The old 256 KB cap
 * rejected every page since QA03, so the catalogue never loaded. Pages get their own bounded cap. */
export const releasedCatalogPageMax = 2 * 1024 * 1024;
export const releasedCatalogImageMax = 512 * 1024;
const previewAllergenStatus = 'preliminary_check_product_labels';
export type ReleasedCatalogReadCode = 'denied' | 'invalid' | 'missing' | 'stale' | 'unavailable' | 'aborted';
export type ReleasedCatalogReadResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: ReleasedCatalogReadCode }>;
export interface ReleasedCatalogPage {
  readonly rows: readonly Readonly<{ recipeId: string; title: Readonly<{ id:string; en:string }>; region?: string;
    difficulty?: 'easy' | 'medium' | 'hard'; meta?: ReleasedCatalogMeta;
    /** QA06: present (true) only on Owner rows of recipes blocked from Member access. */
    blocked?: true }>[];
  readonly next: string | null;
}
export interface ReleasedCatalogTransport {
  readPage(scope: AuthScope, after: string | null, signal: AbortSignal): Promise<ReleasedCatalogReadResult<ReleasedCatalogPage>>;
  readDetail(scope: AuthScope, recipeId: string, signal: AbortSignal): Promise<ReleasedCatalogReadResult<CatalogReviewDetail>>;
  readImage(scope: AuthScope, recipeId: string, signal: AbortSignal): Promise<ReleasedCatalogReadResult<Blob>>;
}
interface TokenPort {
  getSession(): PromiseLike<unknown>;
  getUser(token: string): PromiseLike<unknown>;
}
type FetchPort = (url: URL, init: RequestInit) => Promise<Response>;
type Fields = Record<string, unknown>;
type Kind = 'page' | 'detail' | 'image';
const bad = (code: ReleasedCatalogReadCode) => ({ ok: false, code } as const);
const good = <T>(value: T) => ({ ok: true, value } as const);
const record = (x: unknown): x is Fields => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x: unknown, keys: readonly string[]): x is Fields =>
  record(x) && Object.keys(x).length === keys.length && keys.every(key => Object.hasOwn(x, key));
const recipeId = (id: unknown): id is string => typeof id === 'string' && id.length === 8 && /^[A-Z]{3}-[0-9]{4}$/.test(id);
const natural = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const optionalNumber = (x: unknown, min: number, max: number): x is number | null => x === null || natural(x, min, max);
const text = (x: unknown, max: number, nonempty = true): x is string =>
  typeof x === 'string' && x.length <= max * 2 && Array.from(x).length <= max && (!nonempty || x.trim().length > 0);
const localized = (value: unknown, max: number, nonempty = true): value is { id: string; en: string } =>
  exact(value, ['id','en']) && text(value.id,max,nonempty) && text(value.en,max,nonempty);
const SOURCE_URL = /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^\s<>"'\\]{0,480}$/;
const difficulty = (x: unknown): boolean => x === 'easy' || x === 'medium' || x === 'hard';
const quantity = (x: unknown): x is string => typeof x === 'string' && x.length <= 128 &&
  /^[0-9]+(?:\.[0-9]+)?(?:e[+-]?[0-9]+)?$/i.test(x) && x.trim() === x;

/** QA03 light-index extras (approved members only). Every allergen status is 'unverified'. */
export interface ReleasedCatalogMeta {
  category: string; tableRole: string | null; country: string;
  prepMinutes: number | null; cookMinutes: number | null; servings: number | null;
  flavors: string[]; dietaryTags: string[];
  /** QA04: draft equipment (Indonesian text) and ingredient alternatives (ID/EN), as written. */
  equipment: string[]; alternatives: { id: string[]; en: string[] };
  allergens: { contains: string[]; mayContain: string[]; status: 'unverified' };
  /** [Ingredient ID, quantity text, unit, name ID, name EN] in the recipe's own line order. */
  ingredients: [string, string, string, string, string][];
}
const strList = (x: unknown, n: number, size: number): x is string[] =>
  Array.isArray(x) && x.length <= n && x.every((v) => text(v, size));
function metaData(m: unknown): ReleasedCatalogMeta | null {
  if (!exact(m, ['allergens','alternatives','category','cookMinutes','country','dietaryTags','equipment','flavors','ingredients','prepMinutes','servings','tableRole'])) return null;
  const a = m.allergens;
  const alt = m.alternatives;
  if (!text(m.category,60) || !(m.tableRole === null || text(m.tableRole,20)) || !text(m.country,3) ||
      !optionalNumber(m.prepMinutes,0,10080) || !optionalNumber(m.cookMinutes,0,10080) || !optionalNumber(m.servings,1,500) ||
      !strList(m.flavors,30,60) || !strList(m.dietaryTags,20,60) || !strList(m.equipment,30,120) ||
      !exact(alt,['en','id']) || !strList(alt.id,20,600) || !strList(alt.en,20,600) ||
      !exact(a,['contains','mayContain','status']) || a.status !== 'unverified' ||
      !strList(a.contains,20,30) || !strList(a.mayContain,20,30) ||
      !Array.isArray(m.ingredients) || m.ingredients.length < 1 || m.ingredients.length > 120) return null;
  const lines: [string, string, string, string, string][] = [];
  for (const l of m.ingredients as unknown[]) {
    if (!Array.isArray(l) || l.length !== 5 || typeof l[0] !== 'string' || !/^ing_[a-z0-9_]{1,60}$/.test(l[0]) ||
        !quantity(l[1]) || !text(l[2],80) || !text(l[3],250) || !text(l[4],250)) return null;
    lines.push([l[0], l[1], l[2], l[3], l[4]]);
  }
  return {
    category: m.category, tableRole: m.tableRole as string | null, country: m.country,
    prepMinutes: m.prepMinutes as number | null, cookMinutes: m.cookMinutes as number | null, servings: m.servings as number | null,
    flavors: [...m.flavors], dietaryTags: [...m.dietaryTags], equipment: [...m.equipment],
    alternatives: { id: [...(alt as { id: string[] }).id], en: [...(alt as { en: string[] }).en] },
    allergens: { contains: [...a.contains], mayContain: [...a.mayContain], status: 'unverified' }, ingredients: lines,
  };
}

function pageData(raw: unknown, after: string | null): ReleasedCatalogPage | null {
  if (!exact(raw,['rows','next']) || !Array.isArray(raw.rows) || raw.rows.length > PAGE_ROWS ||
      raw.next !== null && !recipeId(raw.next)) return null;
  let previous = after;
  const rows: ReleasedCatalogPage['rows'][number][] = [];
  for (const row of raw.rows) {
    // QA06: Owner rows of blocked recipes carry blocked: true; anything else under that key fails closed.
    const isBlocked = record(row) && Object.hasOwn(row,'blocked');
    if (isBlocked && row.blocked !== true) return null;
    const base = isBlocked ? ['recipeId','title','region','difficulty','blocked'] : ['recipeId','title','region','difficulty'];
    const withMeta = exact(row,[...base,'meta']);
    if (!(withMeta || exact(row,base)) || !recipeId(row.recipeId) ||
        !localized(row.title,250) || !text(row.region,120,false) || !difficulty(row.difficulty) ||
        previous !== null && row.recipeId <= previous) return null;
    const meta = withMeta ? metaData(row.meta) : null;
    if (withMeta && !meta) return null;
    previous = row.recipeId;
    rows.push({ recipeId: row.recipeId, title: { ...row.title }, region: row.region, difficulty: row.difficulty as 'easy' | 'medium' | 'hard',
      ...(meta ? { meta } : {}), ...(isBlocked ? { blocked: true as const } : {}) });
  }
  if (raw.next !== null && (rows.length !== PAGE_ROWS || raw.next !== rows.at(-1)?.recipeId)) return null;
  return { rows, next: raw.next };
}

function releaseTips(value: unknown): CatalogReviewDetail['tips'] | null {
  if (!record(value) || !Object.keys(value).length || Object.keys(value).some(k=>k!=='id'&&k!=='en')) return null;
  const copy: Partial<Record<'id'|'en',string[]>> = {};
  for (const key of ['id','en'] as const) {
    if (!Object.hasOwn(value,key)) continue;
    const notes = value[key];
    if (!Array.isArray(notes) || !notes.length || notes.length>40 || !notes.every(note=>text(note,3000))) return null;
    copy[key] = [...notes];
  }
  return copy;
}

type Bi = { id: string; en: string };
const HEATS = ['off','low','medium_low','medium','medium_high','high'];
const KINDS = ['prep','cook','rest','assemble','serve'];
const biCopy = (x: unknown, n = 1000): Bi | null => localized(x,n) ? { id: x.id, en: x.en } : null;
function biListCopy(x: unknown, count: number): Bi[] | null {
  if (!Array.isArray(x) || x.length > count) return null;
  const out: Bi[] = [];
  for (const item of x) { const c = biCopy(item); if (!c) return null; out.push(c); }
  return out;
}
const days = (x: unknown): x is number | null => x === null || natural(x,0,365);
/** QA06 Recipe V2 extras: one entry per step, same ids and order; review statuses are never upgraded. */
function recipeV2Data(raw: unknown, stepIds: string[]): NonNullable<CatalogReviewDetail['v2']> | null {
  if (!exact(raw,['commonMistakes','marinateMinutes','restMinutes','review','steps','storage','troubleshooting']) ||
      !Array.isArray(raw.steps) || raw.steps.length !== stepIds.length) return null;
  const steps: NonNullable<CatalogReviewDetail['v2']>['steps'][number][] = [];
  for (const [i, s] of (raw.steps as unknown[]).entries()) {
    if (!exact(s,['doneness','heat','id','internalTempC','kind','minutes','mistakes']) || s.id !== stepIds[i] ||
        typeof s.heat !== 'string' || !HEATS.includes(s.heat) || typeof s.kind !== 'string' || !KINDS.includes(s.kind) ||
        !Array.isArray(s.minutes) || s.minutes.length !== 2 || !s.minutes.every((m) => natural(m,0,10080)) ||
        !(s.internalTempC === null || natural(s.internalTempC,40,100))) return null;
    const doneness = s.doneness === null ? null : biCopy(s.doneness);
    const mistakes = biListCopy(s.mistakes,12);
    if (doneness === undefined || (s.doneness !== null && !doneness) || !mistakes) return null;
    steps.push({ id: s.id as string, kind: s.kind, heat: s.heat, minutes: [s.minutes[0] as number, s.minutes[1] as number],
      doneness, internalTempC: s.internalTempC as number | null, mistakes });
  }
  const st = raw.storage;
  if (!exact(st,['freezerDays','fridgeDays','notSuitable','reheat','roomTemp']) || !days(st.fridgeDays) || !days(st.freezerDays) ||
      (st.fridgeDays ?? 0) > 4) return null;
  const opt = (x: unknown): Bi | null | undefined => x === null ? null : (biCopy(x) ?? undefined);
  const roomTemp = opt(st.roomTemp), reheat = opt(st.reheat), notSuitable = opt(st.notSuitable);
  if (roomTemp === undefined || reheat === undefined || notSuitable === undefined) return null;
  const commonMistakes = biListCopy(raw.commonMistakes,20);
  if (!commonMistakes || !Array.isArray(raw.troubleshooting) || raw.troubleshooting.length > 20) return null;
  const troubleshooting: { problem: Bi; fix: Bi }[] = [];
  for (const t of raw.troubleshooting as unknown[]) {
    if (!exact(t,['fix','problem'])) return null;
    const problem = biCopy(t.problem), fix = biCopy(t.fix);
    if (!problem || !fix) return null;
    troubleshooting.push({ problem, fix });
  }
  const r = raw.review;
  if (!exact(r,['allergenVerification','editorial','kitchenTest','publication']) || r.editorial !== 'draft' ||
      r.kitchenTest !== 'not_tested' || r.allergenVerification !== 'unverified' || r.publication !== 'draft' ||
      !optionalNumber(raw.restMinutes,0,10080) || !optionalNumber(raw.marinateMinutes,0,10080)) return null;
  return { steps, troubleshooting, commonMistakes,
    storage: { fridgeDays: st.fridgeDays, freezerDays: st.freezerDays, roomTemp, reheat, notSuitable },
    restMinutes: raw.restMinutes, marinateMinutes: raw.marinateMinutes,
    review: { editorial: 'draft', kitchenTest: 'not_tested', allergenVerification: 'unverified', publication: 'draft' } };
}

function detailData(raw: unknown, selected: string): CatalogReviewDetail | null {
  const fields = ['recipeId','title','description','servings','prepMinutes','cookMinutes','ingredients','steps',
    'knownAllergens','allergenStatus'];
  // QA04: optional 'tips', 'sources' and (Owner only) 'ownerNotes'; QA06: optional 'v2' and (Owner only) 'publicationBlock'.
  // Any other key fails closed.
  const optional = ['tips','sources','ownerNotes','v2','publicationBlock'];
  if (!record(raw) || !Object.keys(raw).every((k) => fields.includes(k) || optional.includes(k)) ||
      !fields.every((k) => Object.hasOwn(raw, k)) || raw.recipeId !== selected || !localized(raw.title,250) ||
      !localized(raw.description,3000) || !optionalNumber(raw.servings,1,500) ||
      !optionalNumber(raw.prepMinutes,0,10080) || !optionalNumber(raw.cookMinutes,0,10080) ||
      raw.allergenStatus !== previewAllergenStatus || !Array.isArray(raw.knownAllergens) ||
      raw.knownAllergens.length > 40 || !raw.knownAllergens.every(a=>text(a,250,false)) ||
      !Array.isArray(raw.ingredients) || raw.ingredients.length > 120 || !Array.isArray(raw.steps) || raw.steps.length > 80) {
    return null;
  }
  const ingredients: NonNullable<CatalogReviewDetail['ingredients']>[number][] = [];
  for (const row of raw.ingredients) {
    if (!exact(row,['name','quantityText','unit']) || !localized(row.name,250) ||
        !quantity(row.quantityText) || !text(row.unit,80)) return null;
    ingredients.push({ name: { ...row.name }, quantityText: row.quantityText, unit: row.unit });
  }
  const steps: NonNullable<CatalogReviewDetail['steps']>[number][] = [];
  const ids = new Set<string>();
  for (const row of raw.steps) {
    if (!exact(row,['id','title','instructions','timerSeconds']) || typeof row.id !== 'string' ||
        !/^[A-Za-z0-9_-]{1,96}$/.test(row.id) || row.id.trim() !== row.id || ids.has(row.id) ||
        !localized(row.title,250,false) || !localized(row.instructions,3000) ||
        !optionalNumber(row.timerSeconds,0,86400)) return null;
    ids.add(row.id);
    steps.push({ id: row.id, title: { ...row.title }, instructions: { ...row.instructions }, timerSeconds: row.timerSeconds });
  }
  const tips = Object.hasOwn(raw,'tips') ? releaseTips(raw.tips) : undefined;
  if (tips === null) return null;
  let sources: string[] | undefined;
  if (Object.hasOwn(raw,'sources')) {
    const s = raw.sources;
    if (!Array.isArray(s) || s.length > 8 || !s.every((u) => typeof u === 'string' && SOURCE_URL.test(u))) return null;
    sources = [...s];
  }
  let ownerNotes: CatalogReviewDetail['ownerNotes'];
  if (Object.hasOwn(raw,'ownerNotes')) {
    const o = raw.ownerNotes;
    if (!exact(o,['contentStatus','editorialNotes','kitchenTested','visualDescription']) || typeof o.kitchenTested !== 'boolean' ||
        !text(o.contentStatus,60,false) || !text(o.visualDescription,600,false) || !strList(o.editorialNotes,12,1000)) return null;
    ownerNotes = { visualDescription: o.visualDescription, editorialNotes: [...o.editorialNotes], kitchenTested: o.kitchenTested, contentStatus: o.contentStatus };
  }
  const v2 = Object.hasOwn(raw,'v2') ? recipeV2Data(raw.v2, steps.map((x) => x.id)) : undefined;
  if (v2 === null) return null;
  let publicationBlock: CatalogReviewDetail['publicationBlock'];
  if (Object.hasOwn(raw,'publicationBlock')) {
    const b = raw.publicationBlock;
    if (!exact(b,['reason','review']) || !text(b.reason,1000) || !text(b.review,1000)) return null;
    publicationBlock = { reason: b.reason, review: b.review };
  }
  return { ...(tips ? { tips } : {}), ...(sources ? { sources } : {}), ...(ownerNotes ? { ownerNotes } : {}),
    ...(v2 ? { v2 } : {}), ...(publicationBlock ? { publicationBlock } : {}), recipeId: selected, title: { ...raw.title }, description: { ...raw.description }, servings: raw.servings,
    prepMinutes: raw.prepMinutes, cookMinutes: raw.cookMinutes, ingredients, steps,
    knownAllergens: [...raw.knownAllergens], allergenStatus: previewAllergenStatus };
}

function tokens(header: string | null): string[] {
  return header?.toLowerCase().split(',').map(s=>s.trim()) ?? [];
}

async function boundedBytes(response: Response, cap: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = response.headers.get('Content-Length');
  if (signal.aborted || declared !== null && (!/^[0-9]+$/.test(declared) || Number(declared) > cap) || !response.body) {
    void response.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  let ended = false;
  try {
    while (!signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done) { ended = true; break; }
      size += chunk.value.byteLength;
      if (size > cap || parts.length >= 4096) return null;
      parts.push(chunk.value);
    }
    if (signal.aborted || !ended || size === 0) return null;
    const data = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) { data.set(part,offset); offset += part.byteLength; }
    return data;
  } finally {
    if (!ended) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function webp(data: Uint8Array): boolean {
  return data.length >= 12 &&
    data[0] === 82 && data[1] === 73 && data[2] === 70 && data[3] === 70 &&
    data[8] === 87 && data[9] === 69 && data[10] === 66 && data[11] === 80 &&
    new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(4,true) + 8 === data.byteLength;
}

/** Compile-time UI opt-in; no path can turn this into server authorization. */
export const releasedCatalogEnabled = (flag: unknown, environment: unknown, recoveryUatPreview?: unknown): boolean =>
  flag === 'true' && (environment === 'production' || (environment === 'preview' && recoveryUatPreview === 'true'));

/** Separate released-V1 route only. Never dispatch into Owner draft/Reserve routes. */
export function createReleasedCatalogTransport(origin: string, sdk: TokenPort,
  auth: Pick<AuthSessionController, 'isCurrent'>, request: FetchPort,
  /** Same-origin cookies only for a Vercel-protected preview (its access cookie); production omits them. */
  credentials: 'omit' | 'same-origin' = 'omit'): ReleasedCatalogTransport {
  if (credentials !== 'omit' && credentials !== 'same-origin') throw new Error('invalid_credentials');
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.origin !== origin) throw new Error('invalid_origin');
  let pinned: Readonly<{ scope: AuthScope; release: string }> | null = null;

  const guard = (scope: AuthScope, signal: AbortSignal): ReleasedCatalogReadCode | null =>
    signal.aborted ? 'aborted' : (scope?.role === 'owner' || scope?.role === 'member') && auth.isCurrent(scope) ? null : 'denied';

  async function read<T>(scope: AuthScope, kind: Kind, selector: string | null,
    signal: AbortSignal, decode: (bytes: Uint8Array<ArrayBuffer>)=>T | null): Promise<ReleasedCatalogReadResult<T>> {
    const stopped = guard(scope,signal);
    if (stopped) return bad(stopped);
    if (!(kind === 'page' && selector === null) && !recipeId(selector)) return bad('invalid');
    try {
      const cached = await sdk.getSession();
      const afterSession = guard(scope,signal);
      if (afterSession) return bad(afterSession);
      if (!record(cached) || cached.error !== null || !record(cached.data) || !record(cached.data.session) ||
          !record(cached.data.session.user) || cached.data.session.user.id !== scope.uid) return bad('denied');
      const token = cached.data.session.access_token;
      if (typeof token !== 'string' || token.length > 8192 ||
          !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.trim() !== token) return bad('denied');
      const verified = await sdk.getUser(token);
      const afterVerify = guard(scope,signal);
      if (afterVerify) return bad(afterVerify);
      if (!record(verified) || verified.error !== null || !record(verified.data) || !record(verified.data.user) ||
          verified.data.user.id !== scope.uid ||
          verified.data.user.is_anonymous !== undefined && verified.data.user.is_anonymous !== false) return bad('denied');

      const route = new URL(path, base);
      if (selector !== null) route.searchParams.set(kind === 'page' ? 'after' : 'recipeId',selector);
      if (kind !== 'page') route.searchParams.set('view',kind);
      const contentType = kind === 'image' ? 'image/webp' : 'application/json';
      const response = await request(route, { method:'GET', headers:{ Authorization:'Bearer '+token, Accept:contentType },
        signal, cache:'no-store', credentials, redirect:'error', referrerPolicy:'no-referrer' });
      const afterRequest = guard(scope,signal);
      if (afterRequest) { void response.body?.cancel().catch(() => undefined); return bad(afterRequest); }
      const cache = tokens(response.headers.get('Cache-Control'));
      const vary = tokens(response.headers.get('Vary'));
      const readType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
      const release = response.headers.get('X-Descip-Catalog-Release');
      if (response.redirected || response.url && response.url !== route.href) {
        void response.body?.cancel().catch(() => undefined); return bad('unavailable');
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        const status = response.status;
        return bad(status === 401 || status === 403 ? 'denied' : status === 404 ? 'missing'
          : status === 409 ? 'stale' : status === 400 ? 'invalid' : 'unavailable');
      }
      if (response.status !== 200 || readType !== contentType || !cache.includes('private') || !cache.includes('no-store') || cache.includes('public') ||
          !vary.includes('authorization') || !release || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(release)) {
        void response.body?.cancel().catch(() => undefined); return bad('unavailable');
      }
      const bytes = await boundedBytes(response,kind === 'image' ? releasedCatalogImageMax : kind === 'page' ? releasedCatalogPageMax : maxJson,signal);
      const afterBytes = guard(scope,signal);
      if (afterBytes) return bad(afterBytes);
      if (!bytes) return bad('unavailable');
      const value = decode(bytes);
      if (value === null) return bad('unavailable');
      if (pinned?.scope === scope && pinned.release !== release) return bad('stale');
      pinned = { scope, release };
      return good(value);
    } catch {
      return bad(guard(scope,signal) ?? 'unavailable');
    }
  }

  const json = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder('utf-8',{ fatal:true }).decode(bytes));
  return {
    readPage: (scope, after, signal) => read(scope,'page',after,signal,bytes=>pageData(json(bytes),after)),
    readDetail: (scope, id, signal) => read(scope,'detail',id,signal,bytes=>detailData(json(bytes),id)),
    readImage: (scope, id, signal) => read(scope,'image',id,signal,bytes=>webp(bytes) ? new Blob([bytes],{type:'image/webp'}) : null),
  };
}
