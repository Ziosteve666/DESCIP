import { createClient } from '@supabase/supabase-js';
import { createConnectedPantry, type ConnectedPantry } from './connectedPantry';
import type { PublicAuthConfig } from './bootstrapPolicy';
import { createAuthSessionController, type AuthSessionController, type AuthScope } from './sessionController';
import { createPrivateDraftStudio, type PrivateDraftStudio } from './privateDraftStudio';
import { createConnectedPlannerShopping, type ConnectedPlannerShopping } from './connectedPlannerShopping';
import { bindCatalogOwnerPatch, bindCatalogOwnerRpc, bindCatalogOwnerSubmit, createOwnerCatalogTextEditor, type OwnerCatalogTextEditor } from './ownerCatalogTextEditor';
import { createOwnerCatalogPilotReader, type OwnerCatalogPilotReader } from './ownerCatalogPilotReader';
import { createOwnerMembershipQueue, type OwnerMembershipQueue } from './ownerMembershipQueue';
import { createSupabaseAuthAdapter, type SupabaseAuthAdapter } from './supabaseAuthAdapter';
import { createOwnerCatalogExpansionController, type OwnerCatalogExpansionController } from './ownerCatalogExpansionController';
import { createOwnerCatalogExpansionTransport } from './ownerCatalogExpansionTransport';
import { createReleasedCatalogController, type ReleasedCatalogController } from './releasedCatalogController';
import { releasedCatalogEnabled, createReleasedCatalogTransport, type ReleasedCatalogTransport } from './releasedCatalogTransport';

export interface RuntimeAuthPort {
  getSession(): PromiseLike<unknown>;
  getUser(accessToken: string): PromiseLike<unknown>;
}

export interface OwnerMembershipStatusPort {
  setStatus(userId: string, expected: 'pending' | 'approved' | 'suspended' | 'rejected', next: 'approved' | 'rejected' | 'suspended',
    signal: AbortSignal): PromiseLike<{ data: unknown; error: unknown }>;
}

export type SignUpOutcome = 'submitted' | 'closed' | 'invalid' | 'unavailable';
export type ResetRequestOutcome = 'sent' | 'rate_limited' | 'unavailable';
export type ResetCompleteOutcome = 'done' | 'invalid_code' | 'weak_password' | 'unavailable';

export interface BrowserAuthRuntime {
  /**
   * Member application. The database always provisions a new account as a pending
   * member (Owner approves); the browser never keeps the sign-up session.
   */
  signUp(email: string, password: string): Promise<SignUpOutcome>;
  /**
   * Password recovery by emailed one-time code (Supabase recovery OTP). The answer never
   * says whether the address has an account. Completion runs on a separate in-memory
   * client, sets the new password, then signs that client out: the person signs in again
   * through the normal gate (approval checks unchanged). No token touches the URL or storage.
   */
  requestPasswordReset(email: string): Promise<ResetRequestOutcome>;
  completePasswordReset(email: string, code: string, newPassword: string): Promise<ResetCompleteOutcome>;
  /**
   * QA07: change the signed-in account's password. The current password is checked on a separate
   * in-memory client first; the new one goes only to Supabase Auth (never to a profile row, storage or logs).
   */
  changePassword?(email: string, currentPassword: string, newPassword: string): Promise<'done' | 'wrong_password' | 'weak_password' | 'unavailable'>;
  /** Owner Member Management directory (pending-approval RPC); null when not deployed. */
  ownerMemberDirectory?(signal: AbortSignal): Promise<unknown[] | null>;
  /** Public project origin and publishable key only (never a secret). */
  config: PublicAuthConfig;
  /** Bearer transport for the account-private REST repositories. */
  authPort: RuntimeAuthPort;
  ownerMembershipStatus: OwnerMembershipStatusPort;
  releasedCatalogTransport?: ReleasedCatalogTransport;
  controller: AuthSessionController;
  adapter: SupabaseAuthAdapter;
  ownerMembership: OwnerMembershipQueue;
  ownerCatalogPilot: OwnerCatalogPilotReader;
  ownerCatalogTextEditor: OwnerCatalogTextEditor;
  ownerCatalogExpansion?: (scope: AuthScope) => OwnerCatalogExpansionController;
  releasedCatalog?: (scope: AuthScope) => ReleasedCatalogController;
  privateDraftStudio: PrivateDraftStudio;
  plannerShopping: ConnectedPlannerShopping;
  pantry: ConnectedPantry;
}

export function createBrowserAuthRuntime(config: PublicAuthConfig): BrowserAuthRuntime {
  const client = createClient(config.url, config.publishableKey, {
    auth: {
      // Owner decision (REC05 UAT): stay signed in across reloads. The session lives in this
      // browser's localStorage under storageKey; callbacks still cannot install a session.
      persistSession: true,
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      detectSessionInUrl: false,
      autoRefreshToken: true,
      flowType: 'pkce',
      storageKey: 'descip-connected-auth-v1',
    },
  });
  const adapter = createSupabaseAuthAdapter(client);
  const controller = createAuthSessionController(adapter);
  const expansionEnabled = import.meta.env?.VITE_VERCEL_ENV === 'preview' &&
    import.meta.env?.VITE_DESCIP_OWNER_CATALOG_EXPANSION === 'true' &&
    import.meta.env?.VITE_DESCIP_RECOVERY_UAT_PREVIEW !== 'true';
  const releasedEnabled = import.meta.env?.VITE_DESCIP_CATALOG_V1_RELEASE === 'true' &&
    releasedCatalogEnabled('true', import.meta.env?.VITE_VERCEL_ENV, import.meta.env?.VITE_DESCIP_RECOVERY_UAT_PREVIEW);
  const releasedTransport = releasedEnabled
    ? createReleasedCatalogTransport(window.location.origin, client.auth, controller, (url, init) => fetch(url, init),
      import.meta.env?.VITE_DESCIP_RECOVERY_UAT_PREVIEW === 'true' ? 'same-origin' : 'omit')
    : undefined;
  return {
    async signUp(email, password) {
      try {
        const res = await client.auth.signUp({ email, password });
        // Never keep a sign-up session: approval and sign-in happen separately.
        if (res.data?.session) await client.auth.signOut({ scope: 'local' });
        if (!res.error) return 'submitted';
        const status = (res.error as { status?: number }).status;
        const code = (res.error as { code?: string }).code ?? '';
        if (code === 'signup_disabled' || status === 403) return 'closed';
        if (status === 400 || status === 422 || code.startsWith('weak_password') || code === 'email_address_invalid') return 'invalid';
        return 'unavailable';
      } catch {
        return 'unavailable';
      }
    },
    async requestPasswordReset(email) {
      try {
        const res = await client.auth.resetPasswordForEmail(email);
        if (!res.error) return 'sent';
        const status = (res.error as { status?: number }).status;
        if (status === 429) return 'rate_limited';
        // Unknown addresses and invalid input answer like a sent reset (no account probing).
        return status === 400 || status === 422 || status === 404 ? 'sent' : 'unavailable';
      } catch {
        return 'unavailable';
      }
    },
    async completePasswordReset(email, code, newPassword) {
      if (!/^[0-9]{6,10}$/.test(code)) return 'invalid_code';
      const temp = createClient(config.url, config.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'descip-recovery-once' },
      });
      try {
        const verified = await temp.auth.verifyOtp({ email, token: code, type: 'recovery' });
        if (verified.error || !verified.data?.session) return 'invalid_code';
        const updated = await temp.auth.updateUser({ password: newPassword });
        if (updated.error) {
          const c = (updated.error as { code?: string }).code ?? '';
          return c.startsWith('weak_password') || c === 'same_password' || (updated.error as { status?: number }).status === 422
            ? 'weak_password' : 'unavailable';
        }
        return 'done';
      } catch {
        return 'unavailable';
      } finally {
        try { await temp.auth.signOut({ scope: 'local' }); } catch { /* memory-only client */ }
      }
    },
    async changePassword(email, currentPassword, newPassword) {
      const temp = createClient(config.url, config.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'descip-reauth-once' },
      });
      try {
        const check = await temp.auth.signInWithPassword({ email, password: currentPassword });
        if (check.error || !check.data?.session) return 'wrong_password';
        const updated = await client.auth.updateUser({ password: newPassword });
        if (updated.error) {
          const c = (updated.error as { code?: string }).code ?? '';
          return c.startsWith('weak_password') || c === 'same_password' || (updated.error as { status?: number }).status === 422
            ? 'weak_password' : 'unavailable';
        }
        return 'done';
      } catch {
        return 'unavailable';
      } finally {
        try { await temp.auth.signOut({ scope: 'local' }); } catch { /* memory-only client */ }
      }
    },
    async ownerMemberDirectory(signal) {
      const rows: unknown[] = [];
      let after: string | null = null;
      for (let i = 0; i < 40; i++) {
        const res = await client.schema('public').rpc('owner_member_directory', { p_page_size: 50, p_after_user_id: after }).abortSignal(signal);
        if (res.error || !Array.isArray(res.data)) return i === 0 ? null : rows;
        rows.push(...res.data);
        if (res.data.length < 50) break;
        after = (res.data[res.data.length - 1] as { user_id?: string }).user_id ?? null;
        if (!after) break;
      }
      return rows;
    },
    config,
    authPort: { getSession: () => client.auth.getSession(), getUser: (token: string) => client.auth.getUser(token) },
    ownerMembershipStatus: {
      // Server RPC re-checks the approved Owner and the allowed transition.
      setStatus: (userId, expected, next, signal) => client.schema('public')
        .rpc('owner_set_membership_status', { p_user_id: userId, p_expected_status: expected, p_new_status: next })
        .abortSignal(signal),
    },
    releasedCatalogTransport: releasedTransport,
    controller, adapter,
    releasedCatalog: releasedTransport ? (scope) => createReleasedCatalogController(
      scope, controller, releasedTransport,
      { create: blob => URL.createObjectURL(blob), revoke: url => URL.revokeObjectURL(url) },
    ) : undefined,
    ownerCatalogExpansion: expansionEnabled ? (scope) => createOwnerCatalogExpansionController(
      scope, controller, createOwnerCatalogExpansionTransport(window.location.origin, client.auth, controller, (url, init) => fetch(url, init)),
      { create: blob => URL.createObjectURL(blob), revoke: url => URL.revokeObjectURL(url) },
    ) : undefined,
    pantry: createConnectedPantry(config, client.auth, controller, (url, init) => fetch(url, init)),
    ownerMembership: createOwnerMembershipQueue(client, controller),
    ownerCatalogPilot: createOwnerCatalogPilotReader(client, controller),
    ownerCatalogTextEditor: createOwnerCatalogTextEditor({
      readHead: bindCatalogOwnerRpc(client.auth, controller, (args: { p_recipe_id: string }, signal, bearer) =>
        client.schema('public').rpc('owner_catalog_pilot_recipe_head', args)
          .setHeader('Authorization', 'Bearer ' + bearer).abortSignal(signal)),
      readBody: bindCatalogOwnerRpc(client.auth, controller,
        (args: { p_recipe_id: string; p_expected_head_sha256: string }, signal, bearer) =>
          client.schema('public').rpc('owner_catalog_pilot_recipe_body', args)
            .setHeader('Authorization', 'Bearer ' + bearer).abortSignal(signal)),
      readBaseline: (ref, signal) => client.schema('public').from('catalog_pilot_drafts')
        .select('recipe_id,payload_sha256,publication_status,projection')
        .eq('recipe_id', ref.recipeId).eq('payload_sha256', ref.revision).eq('publication_status', 'draft')
        .limit(1).abortSignal(signal).maybeSingle(),
      patch: bindCatalogOwnerPatch(client.auth, controller, (args, signal, bearer) =>
        client.schema('public').rpc('submit_catalog_pilot_recipe_text_patch', args)
          .setHeader('Authorization', 'Bearer ' + bearer).abortSignal(signal)),
      submit: bindCatalogOwnerSubmit(client.auth, controller, (args, signal, bearer) =>
        client.schema('public').rpc('submit_catalog_pilot_recipe_draft', args)
          .setHeader('Authorization', 'Bearer ' + bearer).abortSignal(signal)),
    }, controller, () => globalThis.crypto.randomUUID()),
    privateDraftStudio: createPrivateDraftStudio(config, client.auth, controller, (url, init) => fetch(url, init)),
    plannerShopping: createConnectedPlannerShopping(config, client.auth, controller, (url, init) => fetch(url, init)),
  };
}
