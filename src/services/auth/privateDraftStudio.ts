import type { AuthScope, AuthSessionController } from './sessionController';
import type { PublicAuthConfig } from './bootstrapPolicy';
import {
  createPersonalRecipeDraftRepository,
  type DraftErrorCode,
  type DraftResult,
  type DraftSession,
  type DraftTransport,
  type PersonalRecipeDraft,
  type PersonalRecipeDraftBody,
  type PersonalRecipeDraftRepository,
} from '../personalRecipeDraftRepository.ts';

export type DraftEditorFields = Readonly<{
  titleId: string;
  titleEn: string;
  subtitleId: string;
  subtitleEn: string;
}>;
export interface PrivateDraftTokenPort {
  getSession(): PromiseLike<unknown>;
  getUser(accessToken: string): PromiseLike<unknown>;
}
export interface PrivateDraftStudio {
  readLatest(scope: AuthScope, signal: AbortSignal): Promise<DraftResult<PersonalRecipeDraft | null>>;
  save(scope: AuthScope, previous: PersonalRecipeDraft | null, fields: DraftEditorFields,
    signal: AbortSignal): Promise<DraftResult<PersonalRecipeDraft>>;
}

const editorFields = ['titleId', 'titleEn', 'subtitleId', 'subtitleEn'] as const;
const tokenPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const fail = (code: DraftErrorCode) => ({ ok: false, code } as const);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function sessionToken(raw: unknown, uid: string): string | null {
  if (!isRecord(raw) || raw.error !== null || !isRecord(raw.data) || !isRecord(raw.data.session)) return null;
  const { user, access_token } = raw.data.session;
  if (!isRecord(user) || user.id !== uid || typeof access_token !== 'string' ||
      access_token.length > 8192 || access_token.trim() !== access_token ||
      !tokenPattern.test(access_token)) return null;
  return access_token;
}

function verifiedTokenBelongsTo(raw: unknown, uid: string): boolean {
  if (!isRecord(raw) || raw.error !== null || !isRecord(raw.data) || !isRecord(raw.data.user)) return false;
  const verified = raw.data.user;
  return verified.id === uid && (verified.is_anonymous === undefined || verified.is_anonymous === false);
}

function mergeEditableFields(previous: PersonalRecipeDraft | null, fields: DraftEditorFields): PersonalRecipeDraftBody | null {
  const body: Partial<PersonalRecipeDraftBody> = { ...previous?.body };
  for (const key of editorFields) {
    const input = fields?.[key];
    const max = key === 'titleId' || key === 'titleEn' ? 160 : 1000;
    if (typeof input !== 'string' || input.length > max * 2) return null;
    const value = input.trim();
    if (Array.from(value).length > max) return null;
    if (value) body[key] = value;
    else delete body[key];
  }
  return body.titleId || body.titleEn ? body as PersonalRecipeDraftBody : null;
}

export function createPrivateDraftStudio(
  config: PublicAuthConfig, provider: PrivateDraftTokenPort,
  auth: Pick<AuthSessionController, 'isCurrent'>, fetchDrafts: DraftTransport,
): PrivateDraftStudio {
  function guard(scope: AuthScope, signal: AbortSignal): DraftErrorCode | null {
    if (signal.aborted) return 'aborted';
    return auth.isCurrent(scope) ? null : 'session_changed';
  }

  async function scoped<T>(scope: AuthScope, signal: AbortSignal,
    run: (repo: PersonalRecipeDraftRepository) => Promise<DraftResult<T>>): Promise<DraftResult<T>> {
    const initial = guard(scope, signal);
    if (initial) return fail(initial);
    try {
      // The SDK's cached session is used only to transport a bearer. A cached UUID
      // cannot authorize even a create, which has no caller-supplied owner filter.
      const raw = await provider.getSession();
      const afterSession = guard(scope, signal);
      if (afterSession) return fail(afterSession);
      const accessToken = sessionToken(raw, scope.uid);
      if (!accessToken) return fail('session_required');
      const verified = await provider.getUser(accessToken);
      const afterVerification = guard(scope, signal);
      if (afterVerification) return fail(afterVerification);
      if (!verifiedTokenBelongsTo(verified, scope.uid)) return fail('forbidden');

      const snapshot: DraftSession = Object.freeze({
        uid: scope.uid, generation: scope.epoch, accessToken, approved: true,
      });
      const repo = createPersonalRecipeDraftRepository({
        projectUrl: config.url,
        publishableKey: config.publishableKey,
        currentSession: () => auth.isCurrent(scope) ? snapshot : null,
        fetch: fetchDrafts,
      });
      const answer = await run(repo);
      const afterRequest = guard(scope, signal);
      return afterRequest ? fail(afterRequest) : answer;
    } catch {
      return fail(guard(scope, signal) ?? 'unavailable');
    }
  }

  return {
    readLatest(scope, signal) {
      return scoped(scope, signal, async repo => {
        const page = await repo.list({ limit: 1, signal });
        return page.ok ? { ok: true, value: page.value.drafts[0] ?? null } : page;
      });
    },
    async save(scope, previous, fields, signal) {
      const denied = guard(scope, signal);
      if (denied) return fail(denied);
      if (previous && previous.userId !== scope.uid) return fail('forbidden');
      const body = mergeEditableFields(previous, fields);
      if (!body) return fail('invalid_input');
      return scoped(scope, signal, repo => previous
        ? repo.update({ id: previous.id, expectedUpdatedAt: previous.updatedAt, body }, { signal })
        : repo.create(body, { signal }));
    },
  };
}
