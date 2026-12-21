import type { AuthEvent, AuthMembershipStatus, AuthRole, AuthSessionTransport } from './sessionController';

/** Structural subset of supabase-js; the runtime client and its config are injected. */
export interface SupabaseAuthSdkPort {
  auth: {
    onAuthStateChange(notify: (event: string, session?: unknown) => void): unknown;
    getUser(): PromiseLike<unknown>;
    signOut(options: { scope: 'local' }): PromiseLike<unknown>;
    signInWithPassword(input: { email: string; password: string }): PromiseLike<unknown>;
    resetPasswordForEmail(email: string): PromiseLike<unknown>;
  };
  schema(name: 'public'): {
    from(table: 'profiles'): {
      select(columns: 'id,role,status'): {
        abortSignal(signal: AbortSignal): {
          maybeSingle(): PromiseLike<unknown>;
        };
      };
    };
  };
}

export interface SupabaseAuthAdapter extends AuthSessionTransport {
  signInWithPassword(input: Readonly<{ email: string; password: string }>): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
}

type FailureCode = 'aborted' | 'identity-unavailable' | 'profile-unavailable' |
  'subscription-unavailable' | 'sign-in-failed' | 'sign-out-failed' | 'reset-failed';

export class DescipSupabaseAuthError extends Error {
  readonly code: FailureCode;

  constructor(code: FailureCode) {
    super(code);
    this.name = 'DescipSupabaseAuthError';
    this.code = code;
  }
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function userId(value: unknown): string | null {
  if (!record(value) || typeof value.id !== 'string' || !uuid.test(value.id) ||
      (value.is_anonymous !== undefined && value.is_anonymous !== false)) return null;
  return value.id;
}

function sessionMissing(value: unknown): boolean {
  // Matches the SDK's error identification without depending on its constructor.
  return record(value) && value.name === 'AuthSessionMissingError' && value.__isAuthError === true;
}

function profile(value: unknown): { uid: string; role: AuthRole; status: AuthMembershipStatus } | null {
  if (!record(value)) return null;
  const { id, role, status } = value;
  if (typeof id !== 'string' || !uuid.test(id) ||
      (role !== 'member' && role !== 'owner') ||
      (status !== 'approved' && status !== 'pending' && status !== 'rejected' && status !== 'suspended')) {
    return null;
  }
  return { uid: id, role, status };
}

/** Never forward provider errors, credentials, tokens, or SDK response objects. */
async function guarded<T>(
  code: FailureCode,
  run: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) throw new DescipSupabaseAuthError('aborted');
  try {
    const result = await run();
    if (signal?.aborted) throw new DescipSupabaseAuthError('aborted');
    return result;
  } catch {
    throw new DescipSupabaseAuthError(signal?.aborted ? 'aborted' : code);
  }
}

export function createSupabaseAuthAdapter(client: SupabaseAuthSdkPort): SupabaseAuthAdapter {
  // In-memory interlock for this adapter instance. Detecting recovery before a
  // reload can render any workspace belongs to routing/session integration.
  let gate: 'open' | 'recovery' | 'fresh-sign-in' = 'open';
  let recoveryEpoch = 0;
  let lastUser: string | null = null;
  let lastToken: string | null = null;
  const observers = new Set<(event: AuthEvent) => void>();

  return {
    subscribe(notify) {
      let active = true;
      try {
        // This callback reads only the user id and token of the payload and never starts a query.
        const reply = client.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          // A persisted session re-announces itself (tab focus, token refresh) for the same user.
          // Re-verifying then would drop the workspace to "checking" and restart every load, so only
          // a change of user (or of access token on SIGNED_IN) counts. Server reads verify each request.
          const sessionUser = record(session) && record(session.user) ? session.user : null;
          const user = sessionUser && typeof sessionUser.id === 'string' ? sessionUser.id : null;
          const token = record(session) && typeof session.access_token === 'string' ? session.access_token : null;
          if (gate === 'open' && user !== null && user === lastUser &&
              (event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && token === lastToken))) {
            lastToken = token;
            return;
          }
          if (event === 'SIGNED_OUT') { lastUser = null; lastToken = null; }
          else if (user !== null) { lastUser = user; lastToken = token; }
          if (event === 'PASSWORD_RECOVERY') {
            if (gate !== 'recovery') {
              gate = 'recovery';
              recoveryEpoch++;
            }
            notify('password-recovery');
          } else if (gate === 'open') {
            if (event === 'SIGNED_OUT') notify('signed-out');
            else if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' ||
                     event === 'USER_UPDATED' || event === 'MFA_CHALLENGE_VERIFIED') {
              notify('session-changed');
            }
          }
        });
        const subscription = record(reply) && record(reply.data) ? reply.data.subscription : null;
        if (!record(subscription) || typeof subscription.unsubscribe !== 'function') throw new Error();
        const unsubscribe = subscription.unsubscribe.bind(subscription);
        observers.add(notify);
        return () => {
          if (!active) return;
          active = false;
          observers.delete(notify);
          try { unsubscribe(); } catch { /* An inactive callback cannot forward events. */ }
        };
      } catch {
        active = false;
        throw new DescipSupabaseAuthError('subscription-unavailable');
      }
    },

    verifyIdentity(signal) {
      return guarded('identity-unavailable', async () => {
        if (gate === 'recovery') throw new Error();
        if (gate === 'fresh-sign-in') return null;
        const epoch = recoveryEpoch;
        const result = await client.auth.getUser();
        if (epoch !== recoveryEpoch || !record(result) || !record(result.data)) throw new Error();
        if (result.data.user === null && sessionMissing(result.error)) return null;
        const uid = result.error === null ? userId(result.data.user) : null;
        if (!uid) throw new Error();
        return { uid };
      }, signal);
    },

    readOwnProfile(signal) {
      return guarded('profile-unavailable', async () => {
        if (gate !== 'open') throw new Error();
        const epoch = recoveryEpoch;
        // No caller-chosen subject: the profiles_read_self RLS policy supplies it.
        const result = await client.schema('public').from('profiles').select('id,role,status')
          .abortSignal(signal).maybeSingle();
        if (epoch !== recoveryEpoch || !record(result) || result.error !== null) throw new Error();
        if (result.data === null) return null;
        const own = profile(result.data);
        if (own === null) throw new Error();
        return own;
      }, signal);
    },

    signOut() {
      return guarded('sign-out-failed', async () => {
        const result = await client.auth.signOut({ scope: 'local' });
        if (!record(result) || result.error !== null) throw new Error();
        if (gate !== 'open') {
          gate = 'fresh-sign-in';
          recoveryEpoch++;
          observers.forEach(notify => notify('signed-out'));
        }
      });
    },

    signInWithPassword(input) {
      return guarded('sign-in-failed', async () => {
        if (gate === 'recovery' || typeof input?.email !== 'string' ||
            typeof input?.password !== 'string' || !input.email.trim() || !input.password) throw new Error();
        const epoch = recoveryEpoch;
        const result = await client.auth.signInWithPassword({ email: input.email.trim(), password: input.password });
        if (epoch !== recoveryEpoch || !record(result) || result.error !== null ||
            !record(result.data) || !record(result.data.session)) throw new Error();
        const uid = userId(result.data.user);
        if (!uid || userId(result.data.session.user) !== uid) throw new Error();
        if (gate === 'fresh-sign-in') {
          gate = 'open';
          recoveryEpoch++;
          // The controller will still verify the user and server profile from scratch.
          observers.forEach(notify => notify('session-changed'));
        }
      });
    },

    requestPasswordReset(email) {
      return guarded('reset-failed', async () => {
        if (typeof email !== 'string' || !email.trim()) throw new Error();
        // No caller-supplied URL. The configured provider destination is used.
        const result = await client.auth.resetPasswordForEmail(email.trim());
        if (!record(result) || result.error !== null || !record(result.data)) throw new Error();
      });
    },
  };
}
