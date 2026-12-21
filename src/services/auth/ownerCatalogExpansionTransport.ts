import type { CatalogReviewDetail } from '../../components/modules/OwnerCatalogReviewShell';
import type { AuthScope, AuthSessionController } from './sessionController';

const path = '/api/owner/catalog-expansion';
const maxJson = 256 * 1024;
export const ownerCatalogExpansionImageMax = 512 * 1024;
const previewAllergenStatus = 'preliminary_check_product_labels';
export type ExpansionReadCode = 'denied' | 'invalid' | 'missing' | 'stale' | 'unavailable' | 'aborted';
export type ExpansionReadResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: ExpansionReadCode }>;
export interface ExpansionPage {
  readonly rows: readonly Readonly<{ recipeId: string; cohortNo: number }>[];
  readonly next: string | null;
}
export interface OwnerCatalogExpansionTransport {
  readPage(scope: AuthScope, after: string | null, signal: AbortSignal): Promise<ExpansionReadResult<ExpansionPage>>;
  readDetail(scope: AuthScope, recipeId: string, signal: AbortSignal): Promise<ExpansionReadResult<CatalogReviewDetail>>;
  readImage(scope: AuthScope, recipeId: string, signal: AbortSignal): Promise<ExpansionReadResult<Blob>>;
}
interface TokenPort {
  getSession(): PromiseLike<unknown>;
  getUser(token: string): PromiseLike<unknown>;
}
type FetchPort = (url: URL, init: RequestInit) => Promise<Response>;
type Fields = Record<string, unknown>;
type Kind = 'page' | 'detail' | 'image';
const bad = (code: ExpansionReadCode) => ({ ok: false, code } as const);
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
const quantity = (x: unknown): x is string => typeof x === 'string' && x.length <= 128 &&
  /^[0-9]+(?:\.[0-9]+)?(?:e[+-]?[0-9]+)?$/i.test(x) && x.trim() === x;

function pageData(raw: unknown, after: string | null): ExpansionPage | null {
  if (!exact(raw,['rows','next']) || !Array.isArray(raw.rows) || raw.rows.length > 12 ||
      raw.next !== null && !recipeId(raw.next)) return null;
  let previous = after;
  const rows: ExpansionPage['rows'][number][] = [];
  for (const row of raw.rows) {
    if (!exact(row,['recipeId','cohortNo']) || !recipeId(row.recipeId) || !natural(row.cohortNo,1,26) ||
        previous !== null && row.recipeId <= previous) return null;
    previous = row.recipeId;
    rows.push({ recipeId: row.recipeId, cohortNo: row.cohortNo });
  }
  if (raw.next !== (rows.length === 12 ? rows.at(-1)!.recipeId : null)) return null;
  return { rows, next: raw.next };
}

function detailData(raw: unknown, selected: string): CatalogReviewDetail | null {
  if (!exact(raw,['recipeId','title','description','servings','prepMinutes','cookMinutes','ingredients','steps',
    'knownAllergens','allergenStatus']) || raw.recipeId !== selected || !localized(raw.title,250) ||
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
  return { recipeId: selected, title: { ...raw.title }, description: { ...raw.description }, servings: raw.servings,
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

/** The future same-origin route is injected and dormant. No credentials are persisted or returned. */
export function createOwnerCatalogExpansionTransport(origin: string, sdk: TokenPort,
  auth: Pick<AuthSessionController, 'isCurrent'>, request: FetchPort): OwnerCatalogExpansionTransport {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.origin !== origin) throw new Error('invalid_origin');

  const guard = (scope: AuthScope, signal: AbortSignal): ExpansionReadCode | null =>
    signal.aborted ? 'aborted' : scope?.role === 'owner' && auth.isCurrent(scope) ? null : 'denied';

  async function read<T>(scope: AuthScope, kind: Kind, selector: string | null,
    signal: AbortSignal, decode: (bytes: Uint8Array<ArrayBuffer>)=>T | null): Promise<ExpansionReadResult<T>> {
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

      const route = new URL(kind === 'page' ? path : path + '/' + selector + (kind === 'image' ? '/image' : ''), base);
      if (kind === 'page' && selector !== null) route.searchParams.set('after',selector);
      const contentType = kind === 'image' ? 'image/webp' : 'application/json';
      const response = await request(route, { method:'GET', headers:{ Authorization:'Bearer '+token, Accept:contentType },
        signal, cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer' });
      const afterRequest = guard(scope,signal);
      if (afterRequest) { void response.body?.cancel().catch(() => undefined); return bad(afterRequest); }
      const cache = tokens(response.headers.get('Cache-Control'));
      const vary = tokens(response.headers.get('Vary'));
      const readType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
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
          !vary.includes('authorization')) {
        void response.body?.cancel().catch(() => undefined); return bad('unavailable');
      }
      const bytes = await boundedBytes(response,kind === 'image' ? ownerCatalogExpansionImageMax : maxJson,signal);
      const afterBytes = guard(scope,signal);
      if (afterBytes) return bad(afterBytes);
      if (!bytes) return bad('unavailable');
      const value = decode(bytes);
      return value === null ? bad('unavailable') : good(value);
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
