import { readConnectedAuthConfig, type PublicAuthConfig } from './bootstrapPolicy';
import type { PrivateDraftTokenPort } from './privateDraftStudio';
import type { AuthScope, AuthSessionController } from './sessionController';

export const pantryUnits = ['g', 'gram', 'kg', 'ml', 'l', 'pcs', 'buah', 'butir', 'siung', 'batang',
  'lembar', 'bh', 'clove', 'cloves', 'stalk', 'stalks', 'leaf', 'leaves', 'sdm', 'tbsp', 'sdt', 'tsp'] as const;
export type ConnectedPantryUnit = typeof pantryUnits[number];
export type PantryCursor = Readonly<{ ingredientId: string; order: number }>;
export type PantryValues = Readonly<{ quantity: number; unit: ConnectedPantryUnit }>;
export type ConnectedPantryItem = PantryCursor & PantryValues;
export type PantryPage = Readonly<{ rows: readonly ConnectedPantryItem[]; next: PantryCursor | null }>;
export type PantryError = 'session_changed' | 'session_required' | 'forbidden' | 'invalid_input' |
  'invalid_response' | 'conflict' | 'unavailable' | 'aborted' | 'busy';
type Result<T> = { ok: true; value: T } | { ok: false; code: PantryError };
export interface ConnectedPantry {
  readPage(scope: AuthScope, after: PantryCursor | null, signal: AbortSignal): Promise<Result<PantryPage>>;
  add(scope: AuthScope, item: ConnectedPantryItem, signal: AbortSignal): Promise<Result<ConnectedPantryItem>>;
  update(scope: AuthScope, prior: ConnectedPantryItem, values: PantryValues, signal: AbortSignal): Promise<Result<ConnectedPantryItem>>;
  remove(scope: AuthScope, prior: ConnectedPantryItem, signal: AbortSignal): Promise<Result<ConnectedPantryItem>>;
}
type Operation =
  | { kind: 'page'; after: PantryCursor | null }
  | { kind: 'add'; item: ConnectedPantryItem }
  | { kind: 'update'; prior: ConnectedPantryItem; values: PantryValues }
  | { kind: 'remove'; prior: ConnectedPantryItem };
type Transport = (url: URL, init: RequestInit) => Promise<Response>;

const pageSize = 12;
const fields = ['user_id', 'ingredient_id', 'quantity', 'unit', 'sort_order'];
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const uidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const tokenPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ok = <T>(value: T) => ({ ok: true, value } as const);
const fail = (code: PantryError) => ({ ok: false, code } as const);
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const ingredientId = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 128 && idPattern.test(value);
const order = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100000;
const quantity = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000 &&
  Number(value.toFixed(6)) === value;
const unit = (value: unknown): value is ConnectedPantryUnit =>
  typeof value === 'string' && (pantryUnits as readonly string[]).includes(value);
const cursor = (value: unknown): value is PantryCursor =>
  record(value) && exact(value, ['ingredientId', 'order']) && ingredientId(value.ingredientId) && order(value.order);
const amounts = (value: unknown): value is PantryValues =>
  record(value) && exact(value, ['quantity', 'unit']) && quantity(value.quantity) && unit(value.unit);
const item = (value: unknown): value is ConnectedPantryItem =>
  record(value) && exact(value, ['ingredientId', 'order', 'quantity', 'unit']) &&
  ingredientId(value.ingredientId) && order(value.order) && quantity(value.quantity) && unit(value.unit);

function row(value: unknown, uid: string): ConnectedPantryItem | null {
  if (!record(value) || !exact(value, fields) || value.user_id !== uid || !ingredientId(value.ingredient_id) ||
      !order(value.sort_order) || !quantity(value.quantity) || !unit(value.unit)) return null;
  return { ingredientId: value.ingredient_id, order: value.sort_order, quantity: value.quantity, unit: value.unit };
}

function tokenFrom(raw: unknown, uid: string): string | null {
  if (!record(raw) || raw.error !== null || !record(raw.data) || !record(raw.data.session)) return null;
  const { user, access_token } = raw.data.session;
  return record(user) && user.id === uid && typeof access_token === 'string' && access_token.length <= 8192 &&
    tokenPattern.test(access_token) ? access_token : null;
}

function verified(raw: unknown, uid: string) {
  return record(raw) && raw.error === null && record(raw.data) && record(raw.data.user) &&
    raw.data.user.id === uid && (raw.data.user.is_anonymous === undefined || raw.data.user.is_anonymous === false);
}

const later = (next: PantryCursor, previous: PantryCursor) =>
  next.order > previous.order || next.order === previous.order && next.ingredientId > previous.ingredientId;

export function createConnectedPantry(rawConfig: PublicAuthConfig, provider: PrivateDraftTokenPort,
  auth: Pick<AuthSessionController, 'isCurrent'>, fetchRows: Transport): ConnectedPantry {
  const config = readConnectedAuthConfig(rawConfig);
  if (!config) throw new Error('invalid_configuration');
  const endpoint = new URL('/rest/v1/user_pantry', config.url).href;
  let inFlight = false;

  const guard = (scope: AuthScope, signal: AbortSignal): PantryError | null =>
    signal.aborted ? 'aborted' : scope && auth.isCurrent(scope) && uidPattern.test(scope.uid) ? null : 'session_changed';

  async function request<T>(scope: AuthScope, signal: AbortSignal, op: Operation,
    project: (rows: ConnectedPantryItem[]) => Result<T>): Promise<Result<T>> {
    const blocked = guard(scope, signal);
    if (blocked) return fail(blocked);
    // The SDK identity check may outlive an aborted view. Keep the single slot
    // until it settles instead of allowing repeated view mounts to overlap it.
    if (inFlight) return fail('busy');
    if (op.kind === 'page' ? op.after !== null && !cursor(op.after)
        : op.kind === 'add' ? !item(op.item)
        : !item(op.prior) || op.kind === 'update' && !amounts(op.values)) return fail('invalid_input');

    inFlight = true;
    const uid = scope.uid;
    try {
      const raw = await provider.getSession();
      const beforeVerify = guard(scope, signal);
      if (beforeVerify) return fail(beforeVerify);
      const token = tokenFrom(raw, uid);
      if (token === null) return fail('session_required');
      const user = await provider.getUser(token);
      const beforeRequest = guard(scope, signal);
      if (beforeRequest) return fail(beforeRequest);
      if (!verified(user, uid)) return fail('forbidden');

      const url = new URL(endpoint);
      url.searchParams.set('select', fields.join(','));
      if (op.kind !== 'add') url.searchParams.set('user_id', 'eq.' + uid);
      const headers: Record<string, string> = { Accept: 'application/json', apikey: config!.publishableKey,
        Authorization: 'Bearer ' + token };
      let method = 'GET';
      let body: string | undefined;
      if (op.kind === 'page') {
        url.searchParams.set('order', 'sort_order.asc,ingredient_id.asc');
        url.searchParams.set('limit', String(pageSize + 1));
        if (op.after) url.searchParams.set('or', '(sort_order.gt.' + op.after.order + ',and(sort_order.eq.' +
          op.after.order + ',ingredient_id.gt.' + op.after.ingredientId + '))');
      } else if (op.kind === 'add') {
        method = 'POST';
        headers.Prefer = 'return=representation';
        body = JSON.stringify({ ingredient_id: op.item.ingredientId, quantity: op.item.quantity,
          unit: op.item.unit, sort_order: op.item.order });
      } else {
        method = op.kind === 'update' ? 'PATCH' : 'DELETE';
        headers.Prefer = 'return=representation,handling=strict,max-affected=1';
        url.searchParams.set('ingredient_id', 'eq.' + op.prior.ingredientId);
        url.searchParams.set('quantity', 'eq.' + op.prior.quantity);
        url.searchParams.set('unit', 'eq.' + op.prior.unit);
        url.searchParams.set('sort_order', 'eq.' + op.prior.order);
        if (op.kind === 'update') body = JSON.stringify({ quantity: op.values.quantity, unit: op.values.unit });
      }
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetchRows(url, { method, body, headers, signal, cache: 'no-store',
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
      const afterRequest = guard(scope, signal);
      if (afterRequest) return fail(afterRequest);
      if (response.status === 401) return fail('session_required');
      if (response.status === 403) return fail('forbidden');
      if (response.status === 409) return fail('conflict');
      if (response.status === 429 || response.status >= 500) return fail('unavailable');
      if (!response.ok || Number(response.headers.get('Content-Length')) > 8192) return fail('invalid_response');

      const rawBody = await response.text();
      const afterRead = guard(scope, signal);
      if (afterRead) return fail(afterRead);
      if (rawBody.length > 8192) return fail('invalid_response');
      let parsed: unknown;
      try { parsed = JSON.parse(rawBody); } catch { return fail('invalid_response'); }
      if (!Array.isArray(parsed) || parsed.length > (op.kind === 'page' ? pageSize + 1 : 1)) return fail('invalid_response');
      const rows: ConnectedPantryItem[] = [];
      const seen = new Set<string>();
      let previous = op.kind === 'page' ? op.after : null;
      for (const rawRow of parsed) {
        const value = row(rawRow, uid);
        if (!value || seen.has(value.ingredientId) || previous && !later(value, previous)) return fail('invalid_response');
        seen.add(value.ingredientId);
        previous = value;
        rows.push(value);
      }
      return project(rows);
    } catch {
      return fail(guard(scope, signal) ?? 'unavailable');
    } finally {
      inFlight = false;
    }
  }

  function one(scope: AuthScope, signal: AbortSignal, op: Exclude<Operation, {kind:'page'}>,
    expected: ConnectedPantryItem): Promise<Result<ConnectedPantryItem>> {
    return request(scope, signal, op, rows => {
      const [reported] = rows;
      if (!reported) return fail(op.kind === 'add' ? 'invalid_response' : 'conflict');
      return reported.ingredientId === expected.ingredientId && reported.order === expected.order &&
        reported.quantity === expected.quantity && reported.unit === expected.unit ? ok(reported) : fail('invalid_response');
    });
  }

  return {
    async readPage(scope, after, signal) {
      const pinned = after === null ? null : { ...after };
      return request(scope, signal, { kind: 'page', after: pinned }, all => {
        const rows = all.slice(0, pageSize);
        const tail = rows.at(-1);
        return ok({ rows, next: all.length > pageSize && tail ? { ingredientId: tail.ingredientId, order: tail.order } : null });
      });
    },
    add(scope, source, signal) {
      const item = { ...source };
      return one(scope, signal, { kind: 'add', item }, item);
    },
    update(scope, source, change, signal) {
      const prior = { ...source };
      const values = { ...change };
      return one(scope, signal, { kind: 'update', prior, values }, { ...prior, ...values });
    },
    remove(scope, source, signal) {
      const prior = { ...source };
      return one(scope, signal, { kind: 'remove', prior }, prior);
    },
  };
}
