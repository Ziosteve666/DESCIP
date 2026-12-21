import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AppStartup } from '../runtimeMode';
import { armRecovery } from './bootstrapPolicy';
import type { BrowserAuthRuntime } from './browserAuthRuntime';
import type { AuthMembershipStatus, AuthScope, AuthSessionController, AuthSessionSnapshot } from './sessionController';

export type AppSessionView =
  | { kind: 'demo' }
  | { kind: 'unavailable'; retryable: boolean }
  | { kind: 'recovery' }
  | { kind: 'checking' }
  | { kind: 'signed-out' }
  | { kind: 'blocked'; status: Exclude<AuthMembershipStatus, 'approved'> }
  | { kind: 'approved'; scope: AuthScope };

export interface AppSession {
  view: AppSessionView;
  /** Email typed at the last successful sign-in (memory only, never stored). */
  email: string;
  busy: boolean;
  runtime: BrowserAuthRuntime | null;
  signIn(email: string, password: string): Promise<'ok' | 'invalid' | 'busy'>;
  signOut(): Promise<boolean>;
  register(email: string, password: string): Promise<'submitted' | 'closed' | 'invalid' | 'unavailable' | 'busy'>;
  retry(): void;
}

const CHECKING: AuthSessionSnapshot = Object.freeze({ kind: 'checking' as const });
const noopSubscribe = () => () => {};
const getStorage = () => window.sessionStorage;
const replaceLocation = (path: string) => window.history.replaceState(null, '', path);

/**
 * Bridges the fail-closed Dots session controller to the original App. The
 * controller and Supabase transport decide identity, role and membership; the
 * UI only mirrors the snapshot.
 */
export function useAppSession(startup: AppStartup): AppSession {
  const [runtime, setRuntime] = useState<BrowserAuthRuntime | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const inFlight = useRef(false);
  const recoveryArmed = useRef(false);
  const controller: AuthSessionController | null = runtime?.controller ?? null;

  useEffect(() => {
    if (startup.kind !== 'connected') return;
    let active = true;
    import('./browserAuthRuntime')
      .then((module) => {
        if (active) setRuntime(module.createBrowserAuthRuntime(startup.config));
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [startup]);

  useEffect(() => {
    if (!controller) return;
    void controller.start();
    return () => controller.stop();
  }, [controller]);

  const snapshot = useSyncExternalStore(
    controller ? controller.subscribe : noopSubscribe,
    controller ? controller.getSnapshot : () => CHECKING,
    () => CHECKING,
  );

  useEffect(() => {
    if (snapshot.kind === 'recovery' && !recoveryArmed.current) {
      recoveryArmed.current = true;
      armRecovery(getStorage, replaceLocation);
    }
  }, [snapshot.kind]);

  useEffect(() => {
    if (snapshot.kind !== 'approved' && snapshot.kind !== 'blocked' && snapshot.kind !== 'checking') setEmail('');
  }, [snapshot.kind]);

  const signIn = useCallback(async (nextEmail: string, password: string) => {
    if (!runtime || inFlight.current || runtime.controller.getSnapshot().kind !== 'signed-out') return 'busy' as const;
    inFlight.current = true;
    setBusy(true);
    try {
      await runtime.adapter.signInWithPassword({ email: nextEmail, password });
      setEmail(nextEmail);
      await runtime.controller.refresh();
      return 'ok' as const;
    } catch {
      return 'invalid' as const;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [runtime]);

  const signOut = useCallback(async () => {
    if (!runtime || inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    try {
      await runtime.controller.signOut();
      return runtime.controller.getSnapshot().kind === 'signed-out';
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [runtime]);

  const register = useCallback(async (nextEmail: string, password: string) => {
    if (!runtime || inFlight.current || runtime.controller.getSnapshot().kind !== 'signed-out') return 'busy' as const;
    inFlight.current = true;
    setBusy(true);
    try {
      return await runtime.signUp(nextEmail, password);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [runtime]);

  const retry = useCallback(() => {
    if (!runtime) return;
    const current = runtime.controller.getSnapshot();
    if (current.kind === 'unavailable' && current.reason === 'sign-out') void signOut();
    else if (current.kind === 'unavailable' && current.reason === 'transport') void runtime.controller.start();
    else void runtime.controller.refresh();
  }, [runtime, signOut]);

  let view: AppSessionView;
  if (startup.kind === 'demo') view = { kind: 'demo' };
  else if (startup.kind === 'recovery' || recoveryArmed.current || snapshot.kind === 'recovery') view = { kind: 'recovery' };
  else if (startup.kind === 'unavailable' || loadFailed) view = { kind: 'unavailable', retryable: false };
  else if (snapshot.kind === 'unavailable') view = { kind: 'unavailable', retryable: true };
  else if (snapshot.kind === 'approved') view = { kind: 'approved', scope: snapshot.scope };
  else if (snapshot.kind === 'blocked') view = { kind: 'blocked', status: snapshot.status };
  else if (snapshot.kind === 'signed-out') view = { kind: 'signed-out' };
  else view = { kind: 'checking' };

  return { view, email, busy, runtime, signIn, signOut, register, retry };
}
