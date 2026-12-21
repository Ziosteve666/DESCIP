import type { RuntimeAuthPort } from '../auth/browserAuthRuntime';
import type { AuthScope, AuthSessionController } from '../auth/sessionController';

export type ConnectedErrorCode =
  | 'session_changed' | 'session_required' | 'forbidden' | 'invalid_input' | 'conflict'
  | 'invalid_response' | 'unavailable' | 'aborted';
export type ConnectedResult<T> = { ok: true; value: T } | { ok: false; code: ConnectedErrorCode };

const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const fail = (code: ConnectedErrorCode) => ({ ok: false, code } as const);

/**
 * Same pattern as the Dots draft/planner repositories: the SDK session only
 * transports a bearer; Supabase Auth must confirm it belongs to the scope's
 * non-anonymous uid, and the scope must still be current before and after.
 */
export async function withVerifiedBearer<T>(
  port: RuntimeAuthPort,
  auth: Pick<AuthSessionController, 'isCurrent'>,
  scope: AuthScope,
  signal: AbortSignal,
  run: (bearer: string) => Promise<ConnectedResult<T>>,
): Promise<ConnectedResult<T>> {
  const guard = () => (signal.aborted ? 'aborted' : auth.isCurrent(scope) ? null : 'session_changed') as ConnectedErrorCode | null;
  const g0 = guard();
  if (g0) return fail(g0);
  try {
    const raw = await port.getSession();
    const g1 = guard();
    if (g1) return fail(g1);
    if (!record(raw) || raw.error !== null || !record(raw.data) || !record(raw.data.session)) return fail('session_required');
    const { access_token, user } = raw.data.session;
    if (!record(user) || user.id !== scope.uid || typeof access_token !== 'string' ||
        access_token.length > 8192 || !JWT.test(access_token)) return fail('session_required');
    const verified = await port.getUser(access_token);
    const g2 = guard();
    if (g2) return fail(g2);
    if (!record(verified) || verified.error !== null || !record(verified.data) || !record(verified.data.user) ||
        verified.data.user.id !== scope.uid || verified.data.user.is_anonymous === true) return fail('forbidden');
    const result = await run(access_token);
    const g3 = guard();
    return g3 ? fail(g3) : result;
  } catch {
    return fail(guard() ?? 'unavailable');
  }
}

export type RestFetch = (url: URL, init: RequestInit) => Promise<Response>;

/** Account-private PostgREST call. RLS on the server decides every row. */
export async function restCall(
  fetchRest: RestFetch,
  projectUrl: string,
  publishableKey: string,
  bearer: string,
  path: string,
  init: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; prefer?: string; signal: AbortSignal },
): Promise<ConnectedResult<unknown>> {
  const url = new URL(path, projectUrl.endsWith('/') ? projectUrl : projectUrl + '/');
  if (url.origin !== new URL(projectUrl).origin) return fail('invalid_input');
  const headers: Record<string, string> = {
    apikey: publishableKey,
    Authorization: 'Bearer ' + bearer,
    Accept: 'application/json',
  };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.prefer) headers.Prefer = init.prefer;
  let response: Response;
  try {
    response = await fetchRest(url, {
      method: init.method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    });
  } catch {
    return fail(init.signal.aborted ? 'aborted' : 'unavailable');
  }
  if (response.status === 401) return fail('session_required');
  if (response.status === 403) return fail('forbidden');
  if (response.status === 409) return fail('conflict');
  if (response.status === 400 || response.status === 422) return fail('invalid_input');
  if (!response.ok) return fail('unavailable');
  if (response.status === 204) return { ok: true, value: null };
  try {
    const text = await response.text();
    return { ok: true, value: text ? JSON.parse(text) : null };
  } catch {
    return fail('invalid_response');
  }
}
