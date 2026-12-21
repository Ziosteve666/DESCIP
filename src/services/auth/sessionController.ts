/** Session gating only. The transport and server enforce identity and row access. */
export type AuthMembershipStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type AuthRole = 'member' | 'owner';
export type AuthEvent = 'session-changed' | 'signed-out' | 'password-recovery';

export interface AuthSessionTransport {
  /** Notify synchronously, without sending identity, credentials, or tokens. */
  subscribe(notify: (event: AuthEvent) => void): () => void;
  /** Ask the identity authority; return null only for a confirmed signed-out session. */
  verifyIdentity(signal: AbortSignal): Promise<unknown>;
  /** Read the authenticated subject's own server profile; the caller cannot choose a user. */
  readOwnProfile(signal: AbortSignal): Promise<unknown>;
  signOut(): Promise<void>;
}

/** Invalidate asynchronous workspace work when this scope is no longer current. */
export interface AuthScope {
  readonly uid: string;
  readonly role: AuthRole;
  readonly epoch: number;
}

export type AuthSessionSnapshot =
  | Readonly<{ kind: 'checking' | 'signed-out' | 'recovery' }>
  | Readonly<{ kind: 'blocked'; status: Exclude<AuthMembershipStatus, 'approved'> }>
  | Readonly<{ kind: 'unavailable'; reason: 'transport' | 'identity' | 'profile' | 'sign-out' }>
  | Readonly<{ kind: 'approved'; scope: AuthScope }>;

export interface AuthSessionController {
  getSnapshot(): AuthSessionSnapshot;
  subscribe(notify: () => void): () => void;
  start(): Promise<void>;
  stop(): void;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
  isCurrent(scope: AuthScope): boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readUid(value: unknown): string | null {
  if (!isRecord(value) || typeof value.uid !== 'string' || !value.uid || value.uid.trim() !== value.uid) {
    return null;
  }
  return value.uid;
}

function readProfile(value: unknown, uid: string): { role: AuthRole; status: AuthMembershipStatus } | null {
  if (!isRecord(value) || value.uid !== uid) return null;
  const { role, status } = value;
  if ((role !== 'owner' && role !== 'member') ||
      (status !== 'approved' && status !== 'pending' && status !== 'rejected' && status !== 'suspended')) {
    return null;
  }
  return { role, status };
}

interface Verification {
  generation: number;
  epoch: number;
  abort: AbortController;
}

export function createAuthSessionController(transport: AuthSessionTransport): AuthSessionController {
  let snapshot: AuthSessionSnapshot = Object.freeze({ kind: 'checking' });
  let started = false;
  let epoch = 0;
  let generation = 0;
  let subscription = 0;
  let cleanup: (() => void) | undefined;
  let active: Verification | undefined;
  let task: Promise<void> | undefined;
  let logoutTask: Promise<void> | undefined;
  let gate: 'open' | 'recovery' | 'sign-out-pending' | 'sign-out-failed' = 'open';
  const observers = new Set<() => void>();

  function publish(next: AuthSessionSnapshot): void {
    snapshot = Object.freeze(next);
    observers.forEach(notify => notify());
  }

  function invalidate(): void {
    generation++;
    epoch++;
    const previous = active;
    active = undefined;
    task = undefined;
    previous?.abort.abort();
  }

  function verificationCurrent(request: Verification): boolean {
    return started && gate === 'open' && active === request &&
      generation === request.generation && epoch === request.epoch && !request.abort.signal.aborted;
  }

  async function verify(request: Verification): Promise<void> {
    if (!verificationCurrent(request)) return;
    const { signal } = request.abort;
    try {
      const identity = await transport.verifyIdentity(signal);
      if (!verificationCurrent(request)) return;
      if (identity === null) {
        publish({ kind: 'signed-out' });
        return;
      }
      const uid = readUid(identity);
      if (uid === null) {
        publish({ kind: 'unavailable', reason: 'identity' });
        return;
      }

      try {
        const profile = readProfile(await transport.readOwnProfile(signal), uid);
        if (!verificationCurrent(request)) return;
        if (profile === null) {
          publish({ kind: 'unavailable', reason: 'profile' });
        } else if (profile.status !== 'approved') {
          publish({ kind: 'blocked', status: profile.status });
        } else {
          const scope: AuthScope = Object.freeze({ uid, role: profile.role, epoch: request.epoch });
          publish({ kind: 'approved', scope });
        }
      } catch {
        if (verificationCurrent(request)) publish({ kind: 'unavailable', reason: 'profile' });
      }
    } catch {
      if (verificationCurrent(request)) publish({ kind: 'unavailable', reason: 'identity' });
    } finally {
      if (active === request) {
        active = undefined;
        task = undefined;
      }
    }
  }

  function refresh(): Promise<void> {
    if (!started || gate !== 'open') return Promise.resolve();
    invalidate();
    const request: Verification = { generation, epoch, abort: new AbortController() };
    active = request;
    publish({ kind: 'checking' });
    const verification = verify(request);
    if (active === request) task = verification;
    return verification;
  }

  function onEvent(event: AuthEvent): void {
    if (gate === 'sign-out-pending') return;
    if (event === 'signed-out') {
      invalidate();
      gate = 'open';
      publish({ kind: 'signed-out' });
    } else if (gate === 'sign-out-failed') {
      return;
    } else if (event === 'password-recovery') {
      invalidate();
      gate = 'recovery';
      publish({ kind: 'recovery' });
    } else if (event === 'session-changed' && gate === 'open') {
      // Clear access before returning to the auth event source. Queue verification
      // outside its callback, and cancel it if a newer event wins during publish.
      invalidate();
      const expected = generation;
      task = Promise.resolve().then(() => {
        if (expected === generation) return refresh();
      });
      publish({ kind: 'checking' });
    }
  }

  function start(): Promise<void> {
    if (started) return task ?? Promise.resolve();
    started = true;
    const expectedSubscription = ++subscription;
    const initialGeneration = generation;
    try {
      const unsubscribe = transport.subscribe(event => {
        if (started && subscription === expectedSubscription) onEvent(event);
      });
      if (!started || subscription !== expectedSubscription) {
        unsubscribe();
        return Promise.resolve();
      }
      cleanup = unsubscribe;
    } catch {
      if (started && subscription === expectedSubscription) {
        started = false;
        invalidate();
        publish({ kind: 'unavailable', reason: 'transport' });
      }
      return Promise.resolve();
    }
    if (initialGeneration !== generation) return task ?? Promise.resolve();
    if (gate === 'recovery') publish({ kind: 'recovery' });
    if (gate === 'sign-out-failed') publish({ kind: 'unavailable', reason: 'sign-out' });
    return refresh();
  }

  function stop(): void {
    started = false;
    subscription++;
    const unsubscribe = cleanup;
    cleanup = undefined;
    invalidate();
    publish({ kind: 'signed-out' });
    unsubscribe?.();
  }

  function signOut(): Promise<void> {
    if (logoutTask) return logoutTask;
    gate = 'sign-out-pending';
    const signingOut = Promise.resolve().then(() => transport.signOut()).then(
      () => {
        if (logoutTask !== signingOut) return;
        logoutTask = undefined;
        gate = 'open';
        publish({ kind: 'signed-out' });
      },
      () => {
        if (logoutTask !== signingOut) return;
        logoutTask = undefined;
        gate = 'sign-out-failed';
        if (started) publish({ kind: 'unavailable', reason: 'sign-out' });
      },
    );
    logoutTask = signingOut;
    invalidate();
    publish({ kind: 'signed-out' });
    return signingOut;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(notify) {
      observers.add(notify);
      return () => { observers.delete(notify); };
    },
    start,
    stop,
    refresh,
    signOut,
    isCurrent: scope => snapshot.kind === 'approved' && snapshot.scope === scope,
  };
}
