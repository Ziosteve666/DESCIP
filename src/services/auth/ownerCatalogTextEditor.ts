import type { AuthScope, AuthSessionController } from './sessionController';
import type { CatalogPilotRef } from './ownerCatalogPilotReader';

export type CatalogTextFields = Readonly<{ titleId: string; titleEn: string; descriptionId: string; descriptionEn: string }>;
type Projection = Record<string, unknown>;
type HeadArgs = Readonly<{ p_recipe_id: string }>;
type BodyArgs = Readonly<{ p_recipe_id: string; p_expected_head_sha256: string }>;
type OwnerRpc<Args> = (args: Args, signal: AbortSignal, scope: AuthScope) => PromiseLike<unknown>;
type TextPatch = Partial<Record<'title_id' | 'title_en' | 'description_id' | 'description_en', string>>;
type PatchArgs = Readonly<{ p_recipe_id: string; p_expected_head_sha256: string; p_request_id: string; p_text_patch: TextPatch }>;
type SubmitArgs = Readonly<{ p_recipe_id: string; p_expected_parent_sha256: string; p_request_id: string; p_projection: Projection }>;
export interface OwnerCatalogTextPort {
  readHead: OwnerRpc<HeadArgs>;
  readBody: OwnerRpc<BodyArgs>;
  readBaseline(ref: CatalogPilotRef, signal: AbortSignal): PromiseLike<unknown>;
  submit: OwnerRpc<SubmitArgs>;
  patch: OwnerRpc<PatchArgs>;
}

type EditHandle = Readonly<{ kind: 'editable'; ref: CatalogPilotRef; fields: CatalogTextFields }>;
export type CatalogTextReadback = Readonly<{ kind: 'current'; recipeId: string; revision: string;
  revisionNo: number; fields: CatalogTextFields }>;
export type CatalogTextOpen = EditHandle | CatalogTextReadback | Readonly<{ kind: 'baseline-changed' }>;
export interface CatalogTextReceipt {
  readonly recipeId: string;
  readonly revisionNo: number;
  readonly status: 'draft';
  readonly revision: string;
  readonly createdAt: string;
}
export interface OwnerCatalogTextEditor {
  open(scope: AuthScope, selected: CatalogPilotRef, signal: AbortSignal): Promise<CatalogTextOpen>;
  save(scope: AuthScope, handle: EditHandle, fields: CatalogTextFields, signal: AbortSignal): Promise<CatalogTextReceipt>;
  patch(scope: AuthScope, current: CatalogTextReadback, fields: CatalogTextFields, signal: AbortSignal): Promise<CatalogTextReceipt>;
  readSaved(scope: AuthScope, receipt: CatalogTextReceipt, signal: AbortSignal): Promise<CatalogTextReadback>;
}

type Code = 'aborted' | 'not-allowed' | 'invalid-input' | 'baseline-required' | 'unchanged' |
  'stale' | 'duplicate' | 'unavailable' | 'uncertain' | 'body-stale' | 'body-unavailable' | 'patch-unavailable' | 'patch-invalid' | 'limit';
export class OwnerCatalogTextError extends Error {
  readonly code: Code;
  constructor(code: Code) { super(code); this.name = 'OwnerCatalogTextError'; this.code = code; }
}
const refuse = (code: Code): never => { throw new OwnerCatalogTextError(code); };
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const id = (x: unknown): x is string => typeof x === 'string' && x.length === 8 && /^[A-Z]{3}-[0-9]{4}$/.test(x);
const hash = (x: unknown): x is string => typeof x === 'string' && x.length === 64 && /^[0-9a-f]{64}$/.test(x);
const uuid = (x: string) => x.length === 36 && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
const hasOnly = (x: Projection, keys: readonly string[]) => Object.keys(x).every(key => keys.includes(key));
const projectionKeys = ['title_id','title_en','description_id','description_en','region','servings','difficulty',
  'prep_minutes','cook_minutes','ingredients','equipment','steps','tips','allergens','dietary_tags','flavor_tags'];
const ingredientKeys = ['ingredient_id','name_id','name_en','quantity','unit'];
const stepKeys = ['id','title_id','title_en','instruction_id','instruction_en','timer_seconds'];
const mappings = [
  ['titleId','title_id',250], ['titleEn','title_en',250],
  ['descriptionId','description_id',3000], ['descriptionEn','description_en',3000],
] as const;

function revisionRef(x: CatalogPilotRef): CatalogPilotRef {
  if (!record(x) || !id(x.recipeId) || !hash(x.revision)) return refuse('invalid-input');
  return { recipeId: x.recipeId, revision: x.revision };
}

function one(x: unknown, code: Code): Projection {
  if (!Array.isArray(x) || x.length !== 1 || !record(x[0])) return refuse(code);
  return x[0];
}

function textFields(x: Projection, code: Code): CatalogTextFields {
  const normalized: Record<string, string> = {};
  for (const [field, key, max] of mappings) {
    const v = x[key];
    if (typeof v !== 'string' || v.length > max * 2 || !v.trim() || Array.from(v).length > max) return refuse(code);
    normalized[field] = v;
  }
  return normalized as CatalogTextFields;
}

function cloneBaseline(raw: unknown): Projection {
  if (!record(raw) || !hasOnly(raw, projectionKeys) ||
      !Array.isArray(raw.ingredients) || raw.ingredients.length < 1 || raw.ingredients.length > 120 ||
      !raw.ingredients.every(x => record(x) && hasOnly(x, ingredientKeys) &&
        typeof x.name_id === 'string' && typeof x.name_en === 'string' &&
        typeof x.unit === 'string' && typeof x.quantity === 'number' && Number.isFinite(x.quantity) && x.quantity > 0) ||
      !Array.isArray(raw.steps) || raw.steps.length < 1 || raw.steps.length > 80 ||
      !raw.steps.every(x => record(x) && hasOnly(x, stepKeys) && typeof x.id === 'string' &&
        typeof x.title_id === 'string' && typeof x.title_en === 'string' &&
        typeof x.instruction_id === 'string' && typeof x.instruction_en === 'string') ||
      !record(raw.allergens) || !hasOnly(raw.allergens, ['status','known']) ||
      raw.allergens.status !== 'preliminary_check_product_labels' ||
      !Array.isArray(raw.allergens.known) || raw.allergens.known.length > 40 ||
      !raw.allergens.known.every(x => typeof x === 'string')) return refuse('unavailable');
  for (const key of ['equipment','tips','dietary_tags','flavor_tags']) {
    if (!Object.hasOwn(raw, key)) continue;
    const arr = raw[key];
    if (!Array.isArray(arr) || arr.length > 60 || !arr.every(x => typeof x === 'string')) return refuse('unavailable');
  }
  const bytes = JSON.stringify(raw);
  if (new TextEncoder().encode(bytes).length > 131072) return refuse('unavailable');
  return JSON.parse(bytes) as Projection;
}

export interface CatalogOwnerTokenSdk {
  getSession(): PromiseLike<unknown>;
  getUser(token: string): PromiseLike<unknown>;
}

/** Pin each sensitive catalog RPC to the exact bearer verified for this Owner scope. */
export function bindCatalogOwnerRpc<Args>(sdk: CatalogOwnerTokenSdk, auth: Pick<AuthSessionController, 'isCurrent'>,
  dispatch: (args: Args, signal: AbortSignal, token: string) => PromiseLike<unknown>): OwnerRpc<Args> {
  function assertScope(scope: AuthScope, signal: AbortSignal): void {
    if (signal.aborted) refuse('aborted');
    if (scope?.role !== 'owner' || !auth.isCurrent(scope)) refuse('not-allowed');
  }

  return async (args, signal, scope) => {
    assertScope(scope, signal);
    let token: string;
    try {
      const cached = await sdk.getSession();
      assertScope(scope, signal);
      if (!record(cached) || cached.error !== null || !record(cached.data) ||
          !record(cached.data.session) || !record(cached.data.session.user) ||
          cached.data.session.user.id !== scope.uid) return refuse('not-allowed');
      const bearer = cached.data.session.access_token;
      if (typeof bearer !== 'string' || bearer.length > 8192 || bearer.trim() !== bearer ||
          !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)) return refuse('not-allowed');
      const verified = await sdk.getUser(bearer);
      assertScope(scope, signal);
      if (!record(verified) || verified.error !== null || !record(verified.data) || !record(verified.data.user) ||
          verified.data.user.id !== scope.uid ||
          verified.data.user.is_anonymous !== undefined && verified.data.user.is_anonymous !== false) return refuse('not-allowed');
      token = bearer;
    } catch (error) {
      assertScope(scope, signal);
      if (error instanceof OwnerCatalogTextError) throw error;
      return refuse('unavailable');
    }
    assertScope(scope, signal);
    return dispatch(args, signal, token);
  };
}

export const bindCatalogOwnerSubmit = bindCatalogOwnerRpc<SubmitArgs>;
export const bindCatalogOwnerPatch = bindCatalogOwnerRpc<PatchArgs>;

export function createOwnerCatalogTextEditor(port: OwnerCatalogTextPort,
  auth: Pick<AuthSessionController, 'isCurrent'>, makeRequestId: () => string): OwnerCatalogTextEditor {
  const handles = new WeakMap<EditHandle, { scope: AuthScope; projection: Projection; ref: CatalogPilotRef }>();
  const receipts = new WeakMap<CatalogTextReceipt, { scope: AuthScope; baseline: string }>();
  const latest = new WeakMap<CatalogTextReadback, { scope: AuthScope; baseline: string }>();

  function assertOwner(scope: AuthScope, signal: AbortSignal): void {
    if (signal.aborted) refuse('aborted');
    if (scope?.role !== 'owner' || !auth.isCurrent(scope)) refuse('not-allowed');
  }

  async function invoke(scope: AuthScope, signal: AbortSignal, write: boolean | 'patch', run: () => PromiseLike<unknown>): Promise<unknown> {
    assertOwner(scope, signal);
    let raw: unknown;
    try { raw = await run(); } catch (error) {
      assertOwner(scope, signal);
      if (error instanceof OwnerCatalogTextError) throw error;
      return refuse(write ? 'uncertain' : 'unavailable');
    }
    assertOwner(scope, signal);
    if (!record(raw)) return refuse(write ? 'uncertain' : 'unavailable');
    const pg = record(raw.error) ? raw.error.code : null;
    if (raw.status === 401 || raw.status === 403 || pg === '42501') return refuse('not-allowed');
    if (write === 'patch' && (pg === 'PGRST202' || pg === '42883' || raw.status === 404)) return refuse('patch-unavailable');
    if (write === 'patch' && pg === '54000') return refuse('limit');
    if (pg === '40001') return refuse('stale');
    if (pg === '55000') return refuse('baseline-required');
    if (pg === '22023' || pg === '23514') return refuse(write === 'patch' ? 'patch-invalid' : 'invalid-input');
    if (pg === '23505') return refuse('duplicate');
    if (raw.error !== null) return refuse(write ? 'uncertain' : 'unavailable');
    return raw.data;
  }

  async function readBody(scope: AuthScope, recipeId: string, baseline: string,
    revision: string, revisionNo: number, signal: AbortSignal): Promise<CatalogTextReadback> {
    assertOwner(scope, signal);
    try {
      const reply = one(await invoke(scope, signal, false, () =>
        port.readBody({ p_recipe_id: recipeId, p_expected_head_sha256: revision }, signal, scope)), 'body-unavailable');
      assertOwner(scope, signal);
      if (Object.keys(reply).length !== 5 ||
          !hasOnly(reply, ['recipe_id','baseline_payload_sha256','head_revision_no','head_payload_sha256','projection']) ||
          reply.recipe_id !== recipeId || reply.baseline_payload_sha256 !== baseline ||
          reply.head_revision_no !== revisionNo || reply.head_payload_sha256 !== revision) return refuse('body-unavailable');
      const projection = cloneBaseline(reply.projection);
      const current: CatalogTextReadback = Object.freeze({ kind: 'current', recipeId, revision, revisionNo,
        fields: Object.freeze(textFields(projection, 'body-unavailable')) });
      latest.set(current, { scope, baseline });
      return current;
    } catch (error) {
      assertOwner(scope, signal);
      if (error instanceof OwnerCatalogTextError && error.code === 'not-allowed') throw error;
      return refuse(error instanceof OwnerCatalogTextError && error.code === 'stale' ? 'body-stale' : 'body-unavailable');
    }
  }

  function newRequestId(): string {
    let request: string;
    try { request = makeRequestId(); } catch { return refuse('unavailable'); }
    if (!uuid(request)) return refuse('unavailable');
    return request;
  }

  function confirmedReceipt(scope: AuthScope, raw: unknown, expected: {
    recipeId: string; parent: string; revisionNo: number; baseline: string; allowReplay: boolean;
  }): CatalogTextReceipt {
    const reply = one(raw, 'uncertain');
    if (reply.recipe_id !== expected.recipeId || reply.revision_no !== expected.revisionNo ||
        reply.publication_status !== 'draft' || !hash(reply.payload_sha256) ||
        reply.payload_sha256 === expected.parent || reply.payload_sha256 === expected.baseline ||
        typeof reply.created_at !== 'string' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(reply.created_at) ||
        !Number.isFinite(Date.parse(reply.created_at)) ||
        (expected.allowReplay ? typeof reply.replayed !== 'boolean' : reply.replayed !== false)) return refuse('uncertain');
    const receipt: CatalogTextReceipt = Object.freeze({
      recipeId: expected.recipeId, revisionNo: expected.revisionNo, status: 'draft',
      revision: reply.payload_sha256, createdAt: reply.created_at,
    });
    receipts.set(receipt, { scope, baseline: expected.baseline });
    return receipt;
  }

  return {
    async open(scope, selected, signal) {
      assertOwner(scope, signal);
      const ref = revisionRef(selected);
      const head = one(await invoke(scope, signal, false, () => port.readHead({ p_recipe_id: ref.recipeId }, signal, scope)), 'unavailable');
      assertOwner(scope, signal);
      if (head.recipe_id !== ref.recipeId || !hash(head.baseline_payload_sha256) || !hash(head.head_payload_sha256) ||
          typeof head.head_revision_no !== 'number' || !Number.isInteger(head.head_revision_no) ||
          head.head_revision_no < 0 || head.head_revision_no > 50) return refuse('unavailable');
      if (head.head_revision_no > 0) {
        if (head.head_payload_sha256 === head.baseline_payload_sha256) return refuse('unavailable');
        if (head.baseline_payload_sha256 !== ref.revision) return { kind: 'baseline-changed' };
        return readBody(scope, ref.recipeId, ref.revision, head.head_payload_sha256, head.head_revision_no, signal);
      }
      if (head.baseline_payload_sha256 !== head.head_payload_sha256) return refuse('unavailable');
      if (head.baseline_payload_sha256 !== ref.revision) return { kind: 'baseline-changed' };
      const raw = await invoke(scope, signal, false, () => port.readBaseline(ref, signal));
      assertOwner(scope, signal);
      if (!record(raw) || !hasOnly(raw, ['recipe_id','payload_sha256','publication_status','projection']) ||
          raw.recipe_id !== ref.recipeId || raw.payload_sha256 !== ref.revision || raw.publication_status !== 'draft') {
        return refuse('unavailable');
      }
      const projection = cloneBaseline(raw.projection);
      const handle: EditHandle = Object.freeze({
        kind: 'editable', ref: Object.freeze(ref), fields: Object.freeze(textFields(projection, 'unavailable')),
      });
      handles.set(handle, { scope, projection, ref });
      return handle;
    },
    async save(scope, handle, fields, signal) {
      assertOwner(scope, signal);
      const known = handles.get(handle);
      if (!known || known.scope !== scope) return refuse('stale');
      const proposed: Projection = { ...known.projection };
      for (const [field, key, max] of mappings) {
        const raw = fields?.[field];
        if (typeof raw !== 'string' || raw.length > max * 2) return refuse('invalid-input');
        const value = raw.trim();
        if (!value || Array.from(value).length > max) return refuse('invalid-input');
        // A field submitted untouched keeps the baseline's exact spelling and whitespace.
        proposed[key] = raw === known.projection[key] ? raw : value;
      }
      if (mappings.every(([, key]) => proposed[key] === known.projection[key])) return refuse('unchanged');
      if (new TextEncoder().encode(JSON.stringify(proposed)).length > 131072) return refuse('invalid-input');
      const request = newRequestId();
      // One confirmed request per handle, including ambiguous network outcomes.
      handles.delete(handle);
      const raw = await invoke(scope, signal, true, () => port.submit({
        p_recipe_id: known.ref.recipeId, p_expected_parent_sha256: known.ref.revision,
        p_request_id: request, p_projection: proposed,
      }, signal, scope));
      assertOwner(scope, signal);
      return confirmedReceipt(scope, raw, { recipeId: known.ref.recipeId, parent: known.ref.revision,
        revisionNo: 1, baseline: known.ref.revision, allowReplay: true });
    },
    async patch(scope, current, fields, signal) {
      assertOwner(scope, signal);
      const reviewed = latest.get(current);
      if (!reviewed || reviewed.scope !== scope) return refuse('stale');
      if (current.revisionNo >= 50) return refuse('limit');
      const changes: TextPatch = {};
      for (const [field, key, max] of mappings) {
        const original = current.fields[field];
        const raw = fields?.[field];
        if (typeof raw !== 'string' || raw.length > max * 2) return refuse('invalid-input');
        if (raw === original) continue;
        const text = raw.trim();
        if (!text || Array.from(text).length > max) return refuse('invalid-input');
        if (text !== original) changes[key] = text;
      }
      if (Object.keys(changes).length === 0) return refuse('unchanged');
      if (new TextEncoder().encode(JSON.stringify(changes)).length > 32768) return refuse('invalid-input');
      const request = newRequestId();
      // The server merges only changed strings, preserving the original JSONB numbers.
      // A used read-back handle never authorizes a replay or automatic rebase.
      latest.delete(current);
      const raw = await invoke(scope, signal, 'patch', () => port.patch({
        p_recipe_id: current.recipeId, p_expected_head_sha256: current.revision,
        p_request_id: request, p_text_patch: changes,
      }, signal, scope));
      assertOwner(scope, signal);
      return confirmedReceipt(scope, raw, { recipeId: current.recipeId, parent: current.revision,
        revisionNo: current.revisionNo + 1, baseline: reviewed.baseline, allowReplay: false });
    },
    async readSaved(scope, receipt, signal) {
      assertOwner(scope, signal);
      const known = receipts.get(receipt);
      if (!known || known.scope !== scope) return refuse('stale');
      return readBody(scope, receipt.recipeId, known.baseline, receipt.revision, receipt.revisionNo, signal);
    },
  };
}
