import type { BrowserAuthRuntime } from '../auth/browserAuthRuntime';
import type { AuthScope } from '../auth/sessionController';
import { fail, withVerifiedBearer, type ConnectedResult, type RestFetch } from './verifiedBearer';

/**
 * Released catalogue photos in the private `catalog-photos` bucket (revision R2-2).
 * Approved members get batch signed URLs (one request per page of photos); the Owner can
 * upload. RLS in the database decides every path; reserve recipes are never listed there.
 * When the bucket is missing or empty the caller falls back to the authenticated API.
 */
export type PhotoSize = 'thumb' | 'full';
const BUCKET = 'catalog-photos';
const ID = /^[A-Z]{3}-[0-9]{4}$/;
const TTL_SECONDS = 6 * 3600;
const MAX_UPLOAD = 600 * 1024;
export const photoPath = (id: string, size: PhotoSize) => `v1/${size}/${id}.webp`;

export interface CatalogPhotoStore {
  /** id → signed URL for the ids that exist; null when the store answered nothing usable. */
  sign(ids: string[], size: PhotoSize): Promise<Map<string, string> | null>;
  upload(id: string, size: PhotoSize, blob: Blob): Promise<ConnectedResult<null>>;
  /** QA07: ids whose file really exists in the bucket (Storage list, not catalogue references); null on error. */
  listStored?(size: PhotoSize): Promise<Set<string> | null>;
}

export function createCatalogPhotoStore(opts: {
  runtime: Pick<BrowserAuthRuntime, 'config' | 'authPort' | 'controller'>;
  scope: AuthScope;
  fetch: RestFetch;
  signal: AbortSignal;
  cache?: Pick<Storage, 'getItem' | 'setItem'> | null;
}): CatalogPhotoStore {
  const { runtime, scope, signal } = opts;
  const base = runtime.config.url.replace(/\/+$/, '') + '/storage/v1';
  const cacheKey = (id: string, size: PhotoSize) => `descip-photo:${scope.uid}:${size}:${id}`;
  const readCache = (id: string, size: PhotoSize): string | null => {
    try {
      const raw = opts.cache?.getItem(cacheKey(id, size));
      if (!raw) return null;
      const [until, url] = JSON.parse(raw) as [number, string];
      return typeof url === 'string' && url.startsWith(base + '/object/sign/') && until > Date.now() + 60000 ? url : null;
    } catch { return null; }
  };

  return {
    async sign(ids, size) {
      const out = new Map<string, string>();
      const missing: string[] = [];
      for (const id of ids) {
        if (!ID.test(id)) continue;
        const hit = readCache(id, size);
        if (hit) out.set(id, hit); else missing.push(id);
      }
      if (missing.length === 0) return out;
      const got = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
        try {
          const response = await opts.fetch(new URL(`${base}/object/sign/${BUCKET}`), {
            method: 'POST', signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
            headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
            body: JSON.stringify({ expiresIn: TTL_SECONDS, paths: missing.map((id) => photoPath(id, size)) }),
          });
          if (!response.ok) return fail('unavailable');
          return { ok: true, value: (await response.json()) as unknown } as const;
        } catch { return fail('unavailable'); }
      });
      if (!got.ok || !Array.isArray(got.value)) return out.size ? out : null;
      const until = Date.now() + (TTL_SECONDS - 300) * 1000;
      for (const row of got.value as { path?: unknown; signedURL?: unknown; error?: unknown }[]) {
        if (!row || row.error || typeof row.path !== 'string' || typeof row.signedURL !== 'string') continue;
        const m = /^v1\/(thumb|full)\/([A-Z]{3}-[0-9]{4})\.webp$/.exec(row.path);
        if (!m || m[1] !== size || !row.signedURL.startsWith(`/object/sign/${BUCKET}/`)) continue;
        const url = base + row.signedURL;
        out.set(m[2], url);
        try { opts.cache?.setItem(cacheKey(m[2], size), JSON.stringify([until, url])); } catch { /* storage full: memory only */ }
      }
      return out;
    },
    async listStored(size) {
      const have = new Set<string>();
      for (let offset = 0; offset < 5000; offset += 1000) {
        const got = await withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
          try {
            const response = await opts.fetch(new URL(`${base}/object/list/${BUCKET}`), {
              method: 'POST', signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
              headers: { apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
              body: JSON.stringify({ prefix: `v1/${size}/`, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
            });
            if (!response.ok) return fail('unavailable');
            return { ok: true, value: (await response.json()) as unknown } as const;
          } catch { return fail('unavailable'); }
        });
        if (!got.ok || !Array.isArray(got.value)) return null;
        for (const row of got.value as { name?: unknown; id?: unknown }[]) {
          const m = typeof row?.name === 'string' && row.id ? /^([A-Z]{3}-[0-9]{4})\.webp$/.exec(row.name) : null;
          if (m) have.add(m[1]);
        }
        if (got.value.length < 1000) break;
      }
      return have;
    },
    async upload(id, size, blob) {
      if (!ID.test(id) || blob.type !== 'image/webp' || blob.size === 0 || blob.size > MAX_UPLOAD) return fail('invalid_input');
      return withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
        try {
          const response = await opts.fetch(new URL(`${base}/object/${BUCKET}/${photoPath(id, size)}`), {
            method: 'POST', body: blob, signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
            headers: {
              apikey: runtime.config.publishableKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'image/webp',
              'x-upsert': 'true', 'cache-control': 'max-age=86400',
            },
          });
          return response.ok ? { ok: true, value: null } as const : fail(response.status === 401 || response.status === 403 ? 'forbidden' : 'unavailable');
        } catch { return fail('unavailable'); }
      });
    },
  };
}

/** Grid thumbnail (~400px, WebP) drawn in the Owner's browser from the released photo. */
export async function makeThumbnail(full: Blob, maxSide = 400): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(full);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.72));
    return blob && blob.type === 'image/webp' ? blob : null;
  } catch { return null; }
}
