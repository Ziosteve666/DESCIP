export const RECOVERY_URL = '/?descip_auth=recovery';
const recoveryMarker = 'descip.connected.recovery.v1';
const recoveryPath = /(?:^|\/)(?:auth\/(?:recovery|callback)|reset-password)(?:\/|$)/i;
const callbackParams = new Set([
  'code', 'token_hash', 'access_token', 'refresh_token', 'provider_token',
  'error', 'error_code', 'error_description', 'descip_auth',
]);
const authTypes = new Set(['recovery', 'signup', 'invite', 'magiclink', 'email_change', 'email']);

export type PublicAuthConfig = Readonly<{ url: string; publishableKey: string }>;
type RecoveryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type AuthStartup =
  | { kind: 'connected'; config: PublicAuthConfig }
  | { kind: 'recovery' | 'unavailable' };

export function readConnectedAuthConfig(value: unknown): PublicAuthConfig | null {
  if (!value || typeof value !== 'object' || !('url' in value) || !('publishableKey' in value)) return null;
  const { url, publishableKey } = value;
  if (typeof url !== 'string' || typeof publishableKey !== 'string' ||
      url.trim() !== url || publishableKey.trim() !== publishableKey ||
      !/^sb_publishable_[A-Za-z0-9_-]{24,100}$/.test(publishableKey)) return null;
  // Restrict credentials to the standard Supabase Cloud project origin. Prefix
  // validation also keeps mistaken secret/legacy JWT keys out of the client build.
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) return null;
  return Object.freeze({ url: new URL(url).origin, publishableKey });
}

function paramsLookLikeCallback(value: string): boolean {
  for (const [key, item] of new URLSearchParams(value)) {
    const name = key.toLowerCase();
    if (callbackParams.has(name) || (name === 'type' && authTypes.has(item.toLowerCase()))) return true;
  }
  return false;
}

function isRecoveryOrCallback(url: URL): boolean {
  const fragment = url.hash.slice(1);
  const [fragmentPath, ...fragmentQuery] = fragment.split('?');
  if (paramsLookLikeCallback(url.search) || paramsLookLikeCallback(fragment) ||
      paramsLookLikeCallback(fragmentQuery.join('?'))) return true;
  try {
    return recoveryPath.test(decodeURIComponent(url.pathname)) ||
      recoveryPath.test(decodeURIComponent(fragmentPath));
  } catch {
    // Malformed auth-only navigation cannot skip the barrier or leave a
    // callback token behind merely because another URL segment is invalid.
    return true;
  }
}

/** Record only an opaque barrier; never put a token, URL, or code in storage. */
export function armRecovery(getStorage: () => RecoveryStorage, replaceLocation: (path: string) => void): boolean {
  let stored = false;
  try {
    const storage = getStorage();
    storage.setItem(recoveryMarker, '1');
    stored = storage.getItem(recoveryMarker) === '1';
  } catch { /* A denied storage backend must not start authentication. */ }
  try {
    // Scrub callback parameters even when persistence failed; this fixed path
    // itself remains fail-closed if the person reloads.
    replaceLocation(RECOVERY_URL);
  } catch { return false; }
  return stored;
}

export function planConnectedAuthStartup(input: {
  href: string;
  config: unknown;
  getStorage: () => RecoveryStorage;
  replaceLocation: (path: string) => void;
}): AuthStartup {
  try {
    const url = new URL(input.href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'unavailable' };
    if (isRecoveryOrCallback(url)) {
      return armRecovery(input.getStorage, input.replaceLocation) ? { kind: 'recovery' } : { kind: 'unavailable' };
    }
    if (input.getStorage().getItem(recoveryMarker) !== null) {
      input.replaceLocation(RECOVERY_URL);
      return { kind: 'recovery' };
    }
    const config = readConnectedAuthConfig(input.config);
    return config ? { kind: 'connected', config } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** Invoke only after cancelling a pre-client callback or successful local sign-out. */
export function discardRecovery(getStorage: () => RecoveryStorage, navigate: (path: string) => void): boolean {
  try {
    const storage = getStorage();
    storage.removeItem(recoveryMarker);
    if (storage.getItem(recoveryMarker) !== null) return false;
    navigate('/');
    return true;
  } catch {
    return false;
  }
}
