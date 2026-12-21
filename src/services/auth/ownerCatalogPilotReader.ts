import type { AuthScope, AuthSessionController } from './sessionController';

const pageSize = 12;
const summarySelect = 'recipe_id,payload_sha256,publication_status,image_expected_path,title_id:projection->>title_id,title_en:projection->>title_en';
const detailSelect = summarySelect +
  ',description_id:projection->>description_id,description_en:projection->>description_en' +
  ',servings:projection->servings,prep_minutes:projection->prep_minutes,cook_minutes:projection->cook_minutes' +
  ',ingredients:projection->ingredients,steps:projection->steps' +
  ',allergen_status:projection->allergens->>status,known_allergens:projection->allergens->known';
const summaryKeys = ['recipe_id', 'payload_sha256', 'publication_status', 'image_expected_path', 'title_id', 'title_en'];
const detailKeys = [...summaryKeys, 'description_id', 'description_en', 'servings', 'prep_minutes', 'cook_minutes',
  'ingredients', 'steps', 'allergen_status', 'known_allergens'];

type QueryColumn = 'recipe_id' | 'payload_sha256' | 'publication_status';
interface CatalogReadQuery extends PromiseLike<unknown> {
  eq(column: QueryColumn, value: string): CatalogReadQuery;
  order(column: QueryColumn, options: { ascending: true }): CatalogReadQuery;
  limit(count: number): CatalogReadQuery;
  or(filters: string): CatalogReadQuery;
  abortSignal(signal: AbortSignal): CatalogReadQuery;
  maybeSingle(): PromiseLike<unknown>;
}

export interface CatalogPilotReadPort {
  schema(name: 'public'): {
    from(table: 'catalog_pilot_drafts'): { select(columns: string): unknown };
  };
}

export type CatalogPilotRef = Readonly<{ recipeId: string; revision: string }>;
type Bilingual = Readonly<{ id: string; en: string }>;
export interface CatalogPilotSummary extends CatalogPilotRef {
  readonly title: Bilingual;
  readonly imageReference: string;
  readonly status: 'draft';
}
export interface CatalogPilotDetail extends CatalogPilotSummary {
  readonly description: Bilingual;
  readonly servings: number | null;
  readonly prepMinutes: number | null;
  readonly cookMinutes: number | null;
  readonly ingredients: readonly Readonly<{ name: Bilingual; quantity: number; unit: string }>[];
  readonly steps: readonly Readonly<{ id: string; title: Bilingual; instructions: Bilingual }>[];
  readonly knownAllergens: readonly string[];
}
export interface OwnerCatalogPilotReader {
  readPage(scope: AuthScope, after: CatalogPilotRef | null, signal: AbortSignal): Promise<Readonly<{
    rows: readonly CatalogPilotSummary[];
    nextCursor: CatalogPilotRef | null;
  }>>;
  readDetail(scope: AuthScope, selected: CatalogPilotRef, signal: AbortSignal): Promise<CatalogPilotDetail | null>;
}

type CatalogReadError = 'aborted' | 'not-allowed' | 'invalid-input' | 'unavailable';
export class OwnerCatalogPilotError extends Error {
  readonly code: CatalogReadError;
  constructor(code: CatalogReadError) {
    super(code);
    this.name = 'OwnerCatalogPilotError';
    this.code = code;
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const recipeId = (value: unknown): value is string =>
  typeof value === 'string' && value.length === 8 && /^[A-Z]{3}-[0-9]{4}$/.test(value);
const revision = (value: unknown): value is string =>
  typeof value === 'string' && value.length === 64 && /^[0-9a-f]{64}$/.test(value);
const readRef = (value: unknown): CatalogPilotRef | null => record(value) && recipeId(value.recipeId) && revision(value.revision)
  ? { recipeId: value.recipeId, revision: value.revision } : null;
const text = (value: unknown, max: number, trimRequired = false): value is string =>
  typeof value === 'string' && value.length <= 2 * max && Array.from(value).length <= max &&
  (!trimRequired || value.trim().length > 0);
const boundedNumber = (value: unknown, low: number, high: number): value is number | null =>
  value === null || typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;
const keysExactly = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

function readSummary(value: unknown, keys = summaryKeys): CatalogPilotSummary | null {
  if (!record(value) || !keysExactly(value, keys) || !recipeId(value.recipe_id) || !revision(value.payload_sha256) ||
      value.publication_status !== 'draft' || value.image_expected_path !== 'images/' + value.recipe_id + '.webp' ||
      !text(value.title_id, 250, true) || !text(value.title_en, 250, true)) return null;
  return {
    recipeId: value.recipe_id, revision: value.payload_sha256, status: 'draft',
    imageReference: value.image_expected_path, title: { id: value.title_id, en: value.title_en },
  };
}

function readDetail(value: unknown): CatalogPilotDetail | null {
  const summary = readSummary(value, detailKeys);
  if (!summary || !record(value) || !text(value.description_id, 3000, true) || !text(value.description_en, 3000, true) ||
      !boundedNumber(value.servings, 1, 500) || !boundedNumber(value.prep_minutes, 0, 10080) ||
      !boundedNumber(value.cook_minutes, 0, 10080) || value.allergen_status !== 'preliminary_check_product_labels' ||
      !Array.isArray(value.known_allergens) || value.known_allergens.length > 40 ||
      !value.known_allergens.every(item => text(item, 250)) ||
      !Array.isArray(value.ingredients) || value.ingredients.length < 1 || value.ingredients.length > 120 ||
      !Array.isArray(value.steps) || value.steps.length < 1 || value.steps.length > 80) return null;

  const ingredients: CatalogPilotDetail['ingredients'][number][] = [];
  for (const item of value.ingredients) {
    if (!record(item) || !text(item.name_id, 1000) || !text(item.name_en, 1000) ||
        !text(item.unit, 100) || typeof item.quantity !== 'number' || !Number.isFinite(item.quantity) ||
        item.quantity <= 0 || item.quantity > 100000) return null;
    ingredients.push({ name: { id: item.name_id, en: item.name_en }, quantity: item.quantity, unit: item.unit });
  }
  const seen = new Set<string>();
  const steps: CatalogPilotDetail['steps'][number][] = [];
  for (const item of value.steps) {
    if (!record(item) || !text(item.id, 96, true) || !/^[a-zA-Z0-9_-]+$/.test(item.id) || seen.has(item.id) ||
        !text(item.title_id, 1000) || !text(item.title_en, 1000) ||
        !text(item.instruction_id, 4000, true) || !text(item.instruction_en, 4000, true)) return null;
    seen.add(item.id);
    steps.push({
      id: item.id, title: { id: item.title_id, en: item.title_en },
      instructions: { id: item.instruction_id, en: item.instruction_en },
    });
  }
  return { ...summary, description: { id: value.description_id, en: value.description_en },
    servings: value.servings, prepMinutes: value.prep_minutes, cookMinutes: value.cook_minutes,
    ingredients, steps, knownAllergens: [...value.known_allergens] };
}

// The SDK's fluent generic return type is recursive. Check our small read
// subset at the boundary rather than instantiating the SDK's result types.
function queryFrom(client: CatalogPilotReadPort, columns: string): CatalogReadQuery {
  const built = client.schema('public').from('catalog_pilot_drafts').select(columns);
  if (!record(built) || !['eq', 'order', 'limit', 'or', 'abortSignal', 'maybeSingle', 'then']
    .every(name => typeof built[name] === 'function')) throw new OwnerCatalogPilotError('unavailable');
  return built as unknown as CatalogReadQuery;
}

function later(next: CatalogPilotRef, previous: CatalogPilotRef) {
  return next.recipeId > previous.recipeId || next.recipeId === previous.recipeId && next.revision > previous.revision;
}

export function createOwnerCatalogPilotReader(
  client: CatalogPilotReadPort,
  auth: Pick<AuthSessionController, 'isCurrent'>,
): OwnerCatalogPilotReader {
  function assertCurrent(scope: AuthScope, signal: AbortSignal): void {
    if (signal.aborted) throw new OwnerCatalogPilotError('aborted');
    if (scope?.role !== 'owner' || !auth.isCurrent(scope)) throw new OwnerCatalogPilotError('not-allowed');
  }

  async function select(scope: AuthScope, signal: AbortSignal, run: () => PromiseLike<unknown>): Promise<unknown> {
    assertCurrent(scope, signal);
    let raw: unknown;
    try { raw = await run(); }
    catch { assertCurrent(scope, signal); throw new OwnerCatalogPilotError('unavailable'); }
    assertCurrent(scope, signal);
    if (!record(raw)) throw new OwnerCatalogPilotError('unavailable');
    if (raw.status === 401 || raw.status === 403 || record(raw.error) && raw.error.code === '42501') {
      throw new OwnerCatalogPilotError('not-allowed');
    }
    if (raw.error !== null) throw new OwnerCatalogPilotError('unavailable');
    return raw.data;
  }

  return {
    async readPage(scope, after, signal) {
      assertCurrent(scope, signal);
      const cursor = after === null ? null : readRef(after);
      if (after !== null && cursor === null) throw new OwnerCatalogPilotError('invalid-input');
      const raw = await select(scope, signal, () => {
        let q = queryFrom(client, summarySelect)
          .eq('publication_status', 'draft');
        if (cursor) {
          q = q.or('recipe_id.gt.' + cursor.recipeId + ',and(recipe_id.eq.' + cursor.recipeId +
            ',payload_sha256.gt.' + cursor.revision + ')');
        }
        return q.order('recipe_id', { ascending: true }).order('payload_sha256', { ascending: true })
          .limit(pageSize).abortSignal(signal);
      });
      assertCurrent(scope, signal);
      if (!Array.isArray(raw) || raw.length > pageSize) throw new OwnerCatalogPilotError('unavailable');
      let previous = cursor;
      const rows: CatalogPilotSummary[] = [];
      for (const candidate of raw) {
        const row = readSummary(candidate);
        if (!row || previous && !later(row, previous)) throw new OwnerCatalogPilotError('unavailable');
        rows.push(row); previous = row;
      }
      const tail = rows.at(-1);
      return { rows, nextCursor: rows.length === pageSize && tail
        ? { recipeId: tail.recipeId, revision: tail.revision } : null };
    },
    async readDetail(scope, selected, signal) {
      assertCurrent(scope, signal);
      const pinned = readRef(selected);
      if (!pinned) throw new OwnerCatalogPilotError('invalid-input');
      const raw = await select(scope, signal, () => queryFrom(client, detailSelect).eq('publication_status', 'draft')
        .eq('recipe_id', pinned.recipeId).eq('payload_sha256', pinned.revision)
        .limit(1).abortSignal(signal).maybeSingle());
      assertCurrent(scope, signal);
      if (raw === null) return null;
      const detail = readDetail(raw);
      if (!detail || detail.recipeId !== pinned.recipeId || detail.revision !== pinned.revision) {
        throw new OwnerCatalogPilotError('unavailable');
      }
      return detail;
    },
  };
}
