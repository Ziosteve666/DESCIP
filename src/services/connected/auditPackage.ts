import type { BrowserAuthRuntime } from '../auth/browserAuthRuntime';
import type { AuthScope } from '../auth/sessionController';
import { fail, withVerifiedBearer, type ConnectedResult } from './verifiedBearer';

const NAME = /^descip-audit-recipe-v2_[A-Za-z0-9._-]{1,60}_\d{4}-\d{2}-\d{2}\.zip$/;
const MAX = 8 * 1024 * 1024;

/** QA07-R01 CP03: download the Owner-only Recipe V2 audit ZIP (server refuses members and anonymous callers). */
export async function downloadAuditV2(
  runtime: Pick<BrowserAuthRuntime, 'authPort' | 'controller'>,
  scope: AuthScope,
  signal: AbortSignal,
  fetchImpl: typeof fetch = (u, i) => fetch(u, i),
): Promise<ConnectedResult<{ blob: Blob; filename: string }>> {
  return withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, async (bearer) => {
    try {
      const res = await fetchImpl(new URL('/api/catalog-v1?export=audit-v2', window.location.origin), {
        method: 'GET', signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { Authorization: 'Bearer ' + bearer, Accept: 'application/zip' },
      });
      if (res.status === 401 || res.status === 403) return fail('forbidden');
      if (!res.ok || res.headers.get('Content-Type') !== 'application/zip') return fail('unavailable');
      const blob = await res.blob();
      if (blob.size < 22 || blob.size > MAX) return fail('invalid_response');
      const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
      if (head[0] !== 0x50 || head[1] !== 0x4b) return fail('invalid_response');
      const cd = res.headers.get('Content-Disposition') ?? '';
      const m = /filename="([^"]+)"/.exec(cd);
      const filename = m && NAME.test(m[1]) ? m[1] : `descip-audit-recipe-v2_${new Date().toISOString().slice(0, 10)}.zip`;
      return { ok: true, value: { blob, filename } };
    } catch {
      return fail('unavailable');
    }
  });
}
