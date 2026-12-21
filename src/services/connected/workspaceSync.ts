import type { BrowserAuthRuntime } from '../auth/browserAuthRuntime';
import { pantryUnits, type ConnectedPantryItem, type ConnectedPantryUnit, type PantryCursor } from '../auth/connectedPantry';
import type { AuthScope } from '../auth/sessionController';
import {
  createPersonalRecipeDraftRepository,
  type PersonalRecipeDraft,
  type PersonalRecipeDraftBody,
  type PersonalRecipeDraftRepository,
} from '../personalRecipeDraftRepository';
import type { MealPlanEntry, PantryItem, Recipe, ShoppingListItem, TasteProfile, UserAccount } from '../../types/domain';
import { restCall, withVerifiedBearer, type ConnectedResult, type RestFetch } from './verifiedBearer';

export type SyncDomain = 'pantry' | 'planner' | 'shopping' | 'favorites' | 'personalRecipes' | 'profile' | 'saved' | 'taste';

export interface ConnectedProfile {
  name: string;
  bio: string;
  location: string;
  avatarId: string;
  preferences: UserAccount['preferences'];
  /** Present when the profile privacy/notification columns are deployed (socialProfile). */
  privacy?: UserAccount['privacy'];
  notifications?: UserAccount['notifications'];
}

export interface WorkspaceSnapshot {
  pantry?: PantryItem[];
  mealPlan?: MealPlanEntry[];
  shoppingList?: ShoppingListItem[];
  favoriteIds?: string[];
  savedIds?: string[];
  tasteProfile?: TasteProfile;
  personalRecipes?: Recipe[];
  profile?: ConnectedProfile;
}

export interface WorkspaceSync {
  hydrate(local: { personalRecipes: Recipe[]; mealPlan: MealPlanEntry[] }): Promise<{ data: WorkspaceSnapshot; failed: SyncDomain[] }>;
  pushPantry(items: PantryItem[]): void;
  pushMealPlan(entries: MealPlanEntry[]): void;
  pushShopping(items: ShoppingListItem[]): void;
  pushFavorites(ids: string[]): void;
  pushSaved(ids: string[]): void;
  pushTaste(profile: TasteProfile): void;
  pushPersonalRecipes(recipes: Recipe[]): void;
  pushProfile(account: UserAccount): void;
  /** Resolves when every queued push has settled. */
  idle(): Promise<void>;
  dispose(): void;
}

export interface WorkspaceSyncOptions {
  runtime: Pick<BrowserAuthRuntime, 'config' | 'authPort' | 'controller' | 'pantry' | 'plannerShopping'>;
  scope: AuthScope;
  fetch: RestFetch;
  /** Called when the server refused or could not take a change; the local copy is kept. */
  onIssue(domain: SyncDomain, code: string): void;
  /** A locally created recipe received its server id. */
  onRecipeId(localId: string, serverId: string): void;
  /** Bookmarks + Taste Profile tables (pending-approval migration); off until deployed. */
  savedAndTaste?: boolean;
  /** Profile privacy + notification settings columns (pending-approval migration). */
  socialProfile?: boolean;
  weeksBack?: number;
  weeksAhead?: number;
  today?: () => Date;
}

const AVATARS = new Set(['av_botanical', 'av_apron', 'av_chefhat', 'av_herb', 'av_mortar', 'av_teacup']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BODY_KEYS = [
  'slug', 'titleId', 'titleEn', 'subtitleId', 'subtitleEn', 'country', 'cuisine', 'category',
  'durationMinutes', 'prepMinutes', 'cookMinutes', 'difficulty', 'servings', 'tableRole',
  'flavors', 'dietaryTags', 'allergens', 'equipment', 'ingredients', 'steps',
  'tipsId', 'tipsEn', 'alternativesId', 'alternativesEn',
] as const;
const INGREDIENT_KEYS = ['ingredientId', 'nameId', 'nameEn', 'quantity', 'unit', 'optional', 'substituteHintId', 'substituteHintEn'] as const;
const STEP_KEYS = ['id', 'titleId', 'titleEn', 'instructionId', 'instructionEn', 'timerSeconds', 'isPrep', 'animationType'] as const;

function pick<T extends object>(source: T, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = (source as Record<string, unknown>)[k];
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out;
}

/** Original Recipe fields the server stores; identity, visibility, media and timestamps are row data. */
export function recipeToDraftBody(r: Recipe): PersonalRecipeDraftBody {
  const body = pick(r, BODY_KEYS);
  if (Array.isArray(r.ingredients)) body.ingredients = r.ingredients.map((i) => pick(i, INGREDIENT_KEYS));
  if (Array.isArray(r.steps)) body.steps = r.steps.map((s) => pick(s, STEP_KEYS));
  for (const k of ['durationMinutes', 'prepMinutes', 'cookMinutes', 'servings'] as const) {
    if (typeof body[k] === 'number') body[k] = Math.round(body[k] as number);
  }
  return body as PersonalRecipeDraftBody;
}

export function draftToRecipe(d: PersonalRecipeDraft, cached: Recipe | undefined, author: { id: string; name: string }): Recipe {
  const b = d.body as Partial<Recipe>;
  return {
    slug: '', titleId: '', titleEn: '', subtitleId: '', subtitleEn: '', country: '', cuisine: '', category: '',
    durationMinutes: 0, prepMinutes: 0, difficulty: 'easy', servings: 1, flavors: [], dietaryTags: [], allergens: [],
    equipment: [], ingredients: [], steps: [], tipsId: [], tipsEn: [], alternativesId: [], alternativesEn: [],
    ...b,
    id: d.id,
    // Media and visibility are not server fields yet; keep the local presentation values.
    imageUrl: cached?.imageUrl ?? '',
    source: 'personal',
    status: cached?.status === 'draft' ? 'draft' : 'private',
    authorId: author.id,
    authorName: author.name,
    forkedFromRecipeId: cached?.forkedFromRecipeId,
    forkedFromTitle: cached?.forkedFromTitle,
    forkedFromAuthor: cached?.forkedFromAuthor,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  } as Recipe;
}

/** ISO date (YYYY-MM-DD) of the Monday starting the date's week. */
export function weekStartOf(dateISO: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return null;
  const d = new Date(dateISO + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const stable = (v: unknown) => JSON.stringify(v);
const isUnit = (u: string): u is ConnectedPantryUnit => (pantryUnits as readonly string[]).includes(u);
const cleanShopping = (i: ShoppingListItem): ShoppingListItem =>
  pick(i, ['id', 'nameId', 'nameEn', 'ingredientId', 'quantity', 'unit', 'purchased', 'sourceLabel', 'excludedByKitchen']) as unknown as ShoppingListItem;
const cleanMeal = (e: MealPlanEntry): MealPlanEntry =>
  ({ id: e.id, dateISO: e.dateISO, slot: e.slot, recipeId: e.recipeId, servings: e.servings });

export function createWorkspaceSync(opts: WorkspaceSyncOptions): WorkspaceSync {
  const { runtime, scope } = opts;
  const life = new AbortController();
  const signal = life.signal;
  const author = { id: scope.uid, name: '' };

  // Last state confirmed by the server, used to compute minimal changes.
  let pantryServer = new Map<string, ConnectedPantryItem>();
  const weeks = new Map<string, { revision: number; entries: MealPlanEntry[] }>();
  let shoppingRevision: number | null = null;
  let shoppingServer = '[]';
  let favoritesServer = new Set<string>();
  let savedServer = new Set<string>();
  let tasteServer: string | null = null;
  const drafts = new Map<string, PersonalRecipeDraft>();
  let profileServer = '';
  let hydrated = new Set<SyncDomain>();

  const queues = new Map<SyncDomain, { running: boolean; next: (() => Promise<void>) | null; done: Promise<void>; resolve: () => void }>();
  function schedule(domain: SyncDomain, job: () => Promise<void>) {
    if (signal.aborted || !hydrated.has(domain)) return;
    let q = queues.get(domain);
    if (!q) {
      let resolve = () => {};
      q = { running: false, next: null, done: Promise.resolve(), resolve };
      queues.set(domain, q);
    }
    q.next = job; // latest state wins; intermediate states are coalesced
    if (q.running) return;
    q.running = true;
    q.done = new Promise<void>((res) => { q!.resolve = res; });
    void (async () => {
      while (q!.next && !signal.aborted) {
        const run = q!.next;
        q!.next = null;
        try { await run(); } catch { opts.onIssue(domain, 'unavailable'); }
      }
      q!.running = false;
      q!.resolve();
    })();
  }

  const draftRepo = async <T>(run: (repo: PersonalRecipeDraftRepository) => Promise<ConnectedResult<T>>) =>
    withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, (bearer) => run(createPersonalRecipeDraftRepository({
      projectUrl: runtime.config.url,
      publishableKey: runtime.config.publishableKey,
      currentSession: () => runtime.controller.isCurrent(scope)
        ? { uid: scope.uid, generation: scope.epoch, accessToken: bearer, approved: true } : null,
      fetch: opts.fetch,
    })) as Promise<ConnectedResult<T>>);

  const rest = (path: string, init: Omit<Parameters<typeof restCall>[5], 'signal'>) =>
    withVerifiedBearer(runtime.authPort, runtime.controller, scope, signal, (bearer) =>
      restCall(opts.fetch, runtime.config.url, runtime.config.publishableKey, bearer, path, { ...init, signal }));

  async function loadPantry(): Promise<PantryItem[] | null> {
    const rows: ConnectedPantryItem[] = [];
    let cursor: PantryCursor | null = null;
    for (let i = 0; i < 100; i++) {
      const page = await runtime.pantry.readPage(scope, cursor, signal);
      if (!page.ok) return null;
      rows.push(...page.value.rows);
      cursor = page.value.next;
      if (!cursor) break;
    }
    pantryServer = new Map(rows.map((r) => [r.ingredientId, r]));
    return rows.map((r) => ({ ingredientId: r.ingredientId, quantity: r.quantity, unit: r.unit, order: r.order }));
  }

  async function loadWeeks(localPlan: MealPlanEntry[]): Promise<MealPlanEntry[] | null> {
    const today = (opts.today ?? (() => new Date()))().toISOString().slice(0, 10);
    const base = weekStartOf(today)!;
    const wanted = new Set<string>();
    for (let w = -(opts.weeksBack ?? 4); w <= (opts.weeksAhead ?? 8); w++) wanted.add(addDays(base, w * 7));
    for (const e of localPlan) { const ws = weekStartOf(e.dateISO); if (ws) wanted.add(ws); }
    const all: MealPlanEntry[] = [];
    for (const ws of [...wanted].sort()) {
      const res = await runtime.plannerShopping.loadWeek(scope, ws, signal);
      if (!res.ok) return null;
      weeks.set(ws, { revision: res.value.revision, entries: res.value.entries.map(cleanMeal) });
      all.push(...res.value.entries.map(cleanMeal));
    }
    return all;
  }

  async function loadIdSet(table: string): Promise<string[] | null> {
    const res = await rest(`rest/v1/${table}?select=recipe_id&order=recipe_id.asc&limit=2000`, { method: 'GET' });
    if (!res.ok || !Array.isArray(res.value)) return null;
    return res.value.map((r) => (r && typeof r === 'object' ? (r as { recipe_id?: unknown }).recipe_id : null))
      .filter((v): v is string => typeof v === 'string');
  }

  async function pushIdSet(domain: SyncDomain, table: string, server: Set<string>, ids: string[]) {
    const want = new Set(ids.filter((id) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)));
    for (const id of [...server]) {
      if (want.has(id)) continue;
      const r = await rest(`rest/v1/${table}?recipe_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (r.ok) server.delete(id); else opts.onIssue(domain, r.code);
    }
    for (const id of want) {
      if (server.has(id)) continue;
      const r = await rest(`rest/v1/${table}`, { method: 'POST', body: { recipe_id: id }, prefer: 'return=minimal' });
      if (r.ok || r.code === 'conflict') server.add(id); else opts.onIssue(domain, r.code);
    }
  }

  async function loadFavorites(): Promise<string[] | null> {
    const res = await rest('rest/v1/user_recipe_favorites?select=recipe_id&order=recipe_id.asc&limit=1000', { method: 'GET' });
    if (!res.ok || !Array.isArray(res.value)) return null;
    const ids = res.value.map((r) => (r && typeof r === 'object' ? (r as { recipe_id?: unknown }).recipe_id : null))
      .filter((v): v is string => typeof v === 'string');
    favoritesServer = new Set(ids);
    return ids;
  }

  async function loadPersonal(local: Recipe[]): Promise<Recipe[] | null> {
    const cache = new Map(local.map((r) => [r.id, r]));
    const all: PersonalRecipeDraft[] = [];
    const res = await draftRepo(async (repo) => {
      let cursor: { id: string; updatedAt: string } | undefined;
      for (let i = 0; i < 50; i++) {
        const page = await repo.list({ limit: 50, cursor, signal });
        if (!page.ok) return { ok: false as const, code: page.code === 'not_found' ? 'unavailable' as const : page.code as 'unavailable' };
        all.push(...page.value.drafts);
        if (!page.value.nextCursor) break;
        cursor = page.value.nextCursor;
      }
      return { ok: true as const, value: null };
    });
    if (!res.ok) return null;
    drafts.clear();
    for (const d of all) drafts.set(d.id, d);
    // Unsynced local recipes (no server id yet) stay and are created on the next push.
    const unsynced = local.filter((r) => !UUID.test(r.id));
    return [...all.map((d) => draftToRecipe(d, cache.get(d.id), author)), ...unsynced];
  }

  async function loadProfile(): Promise<ConnectedProfile | null> {
    const cols = 'display_name,bio,location,avatar_id,language,theme,unit_system' + (opts.socialProfile ? ',privacy,notifications' : '');
    const res = await rest(`rest/v1/profile_details?select=${cols}&user_id=eq.${scope.uid}&limit=1`, { method: 'GET' });
    if (!res.ok || !Array.isArray(res.value) || !res.value[0]) return null;
    const p = res.value[0] as Record<string, string>;
    const raw = res.value[0] as Record<string, unknown>;
    const flag = (o: unknown, k: string, d: boolean) => (o && typeof o === 'object' && typeof (o as Record<string, unknown>)[k] === 'boolean' ? (o as Record<string, boolean>)[k] : d);
    const profile: ConnectedProfile = {
      name: p.display_name || '',
      bio: p.bio || '',
      location: p.location || '',
      avatarId: AVATARS.has(p.avatar_id) ? p.avatar_id : 'av_herb',
      preferences: {
        language: p.language === 'en' ? 'en' : 'id',
        theme: p.theme === 'dark' ? 'dark' : 'light',
        unitSystem: p.unit_system === 'imperial' ? 'imperial' : 'metric',
      },
    };
    if (opts.socialProfile) {
      profile.privacy = { showProfileInCommunity: flag(raw.privacy, 'showProfileInCommunity', true), allowFollowers: flag(raw.privacy, 'allowFollowers', true) };
      profile.notifications = {
        communityReplies: flag(raw.notifications, 'communityReplies', true),
        mealReminders: flag(raw.notifications, 'mealReminders', true),
        ownerAnnouncements: flag(raw.notifications, 'ownerAnnouncements', true),
      };
    }
    profileServer = stable(profile);
    return profile;
  }

  return {
    async hydrate(local) {
      const data: WorkspaceSnapshot = {};
      const failed: SyncDomain[] = [];
      const take = <T>(domain: SyncDomain, value: T | null, set: (v: T) => void) => {
        if (value === null) failed.push(domain);
        else { set(value); hydrated.add(domain); }
      };
      const profile = await loadProfile().catch(() => null);
      take('profile', profile, (v) => { data.profile = v; author.name = v.name; });
      take('pantry', await loadPantry().catch(() => null), (v) => { data.pantry = v; });
      take('planner', await loadWeeks(local.mealPlan).catch(() => null), (v) => { data.mealPlan = v; });
      const shopping = await runtime.plannerShopping.loadShopping(scope, signal).catch(() => null);
      if (shopping && shopping.ok) {
        shoppingRevision = shopping.value.revision;
        data.shoppingList = shopping.value.items.map(cleanShopping);
        shoppingServer = stable(data.shoppingList);
        hydrated.add('shopping');
      } else failed.push('shopping');
      take('favorites', await loadFavorites().catch(() => null), (v) => { data.favoriteIds = v; });
      take('personalRecipes', await loadPersonal(local.personalRecipes).catch(() => null), (v) => { data.personalRecipes = v; });
      if (opts.savedAndTaste) {
        take('saved', await loadIdSet('user_saved_recipes').catch(() => null), (v) => { data.savedIds = v; savedServer = new Set(v); });
        const taste = await rest('rest/v1/user_taste_profiles?select=profile&limit=1', { method: 'GET' }).catch(() => null);
        if (taste && taste.ok && Array.isArray(taste.value)) {
          const row = taste.value[0] as { profile?: TasteProfile } | undefined;
          if (row?.profile && typeof row.profile === 'object') { data.tasteProfile = row.profile; tasteServer = stable(row.profile); }
          hydrated.add('taste');
        } else failed.push('taste');
      }
      return { data, failed };
    },

    pushPantry(items) {
      schedule('pantry', async () => {
        const desired = new Map<string, PantryItem>();
        for (const it of items) {
          if (!isUnit(it.unit) || !(it.quantity > 0)) { opts.onIssue('pantry', 'invalid_input'); continue; }
          desired.set(it.ingredientId, it);
        }
        for (const [id, prior] of pantryServer) {
          if (desired.has(id)) continue;
          const r = await runtime.pantry.remove(scope, prior, signal);
          if (r.ok) pantryServer.delete(id); else opts.onIssue('pantry', r.code);
        }
        for (const [id, it] of desired) {
          const prior = pantryServer.get(id);
          const unit = it.unit as ConnectedPantryUnit;
          if (!prior) {
            const r = await runtime.pantry.add(scope, { ingredientId: id, quantity: it.quantity, unit, order: Math.max(0, Math.min(100000, it.order | 0)) }, signal);
            if (r.ok) pantryServer.set(id, r.value); else opts.onIssue('pantry', r.code);
          } else if (prior.quantity !== it.quantity || prior.unit !== unit) {
            const r = await runtime.pantry.update(scope, prior, { quantity: it.quantity, unit }, signal);
            if (r.ok) pantryServer.set(id, r.value); else opts.onIssue('pantry', r.code);
          }
        }
      });
    },

    pushMealPlan(entries) {
      schedule('planner', async () => {
        const byWeek = new Map<string, MealPlanEntry[]>();
        for (const e of entries) {
          const ws = weekStartOf(e.dateISO);
          if (!ws) { opts.onIssue('planner', 'invalid_input'); continue; }
          (byWeek.get(ws) ?? byWeek.set(ws, []).get(ws)!).push(cleanMeal(e));
        }
        for (const ws of weeks.keys()) if (!byWeek.has(ws)) byWeek.set(ws, []);
        for (const [ws, list] of byWeek) {
          const known = weeks.get(ws);
          if (known && stable(known.entries) === stable(list)) continue;
          if (!known && list.length === 0) continue;
          const r = await runtime.plannerShopping.saveWeek(scope, { weekStart: ws, expectedRevision: known?.revision ?? 0, entries: list }, signal);
          if (r.ok) weeks.set(ws, { revision: r.value.revision, entries: list });
          else opts.onIssue('planner', r.code);
        }
      });
    },

    pushShopping(items) {
      schedule('shopping', async () => {
        const list = items.map(cleanShopping);
        if (stable(list) === shoppingServer) return;
        const r = await runtime.plannerShopping.saveShopping(scope, { expectedRevision: shoppingRevision ?? 0, items: list }, signal);
        if (r.ok) { shoppingRevision = r.value.revision; shoppingServer = stable(list); }
        else opts.onIssue('shopping', r.code);
      });
    },

    pushSaved(ids) {
      schedule('saved', () => pushIdSet('saved', 'user_saved_recipes', savedServer, ids));
    },

    pushTaste(profile) {
      schedule('taste', async () => {
        if (stable(profile) === tasteServer) return;
        const body = { profile };
        const r = tasteServer === null
          ? await rest('rest/v1/user_taste_profiles', { method: 'POST', body, prefer: 'return=minimal' })
          : await rest(`rest/v1/user_taste_profiles?user_id=eq.${scope.uid}`, { method: 'PATCH', body, prefer: 'return=minimal' });
        if (r.ok) tasteServer = stable(profile); else opts.onIssue('taste', r.code);
      });
    },

    pushFavorites(ids) {
      schedule('favorites', async () => {
        const want = new Set(ids.filter((id) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)));
        for (const id of favoritesServer) {
          if (want.has(id)) continue;
          const r = await rest(`rest/v1/user_recipe_favorites?recipe_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
          if (r.ok) favoritesServer.delete(id); else opts.onIssue('favorites', r.code);
        }
        for (const id of want) {
          if (favoritesServer.has(id)) continue;
          const r = await rest('rest/v1/user_recipe_favorites', { method: 'POST', body: { recipe_id: id }, prefer: 'return=minimal' });
          if (r.ok || r.code === 'conflict') favoritesServer.add(id); else opts.onIssue('favorites', r.code);
        }
      });
    },

    pushPersonalRecipes(recipes) {
      schedule('personalRecipes', async () => {
        const res = await draftRepo<null>(async (repo) => {
          const present = new Set<string>();
          for (const r of recipes) {
            const body = recipeToDraftBody(r);
            const known = drafts.get(r.id);
            if (known) {
              present.add(r.id);
              if (stable(known.body) === stable(body)) continue;
              const u = await repo.update({ id: known.id, expectedUpdatedAt: known.updatedAt, body }, { signal });
              if (u.ok) drafts.set(u.value.id, u.value); else opts.onIssue('personalRecipes', u.code);
            } else if (!UUID.test(r.id)) {
              const c = await repo.create(body, { signal });
              if (c.ok) { drafts.set(c.value.id, c.value); present.add(c.value.id); opts.onRecipeId(r.id, c.value.id); }
              else opts.onIssue('personalRecipes', c.code);
            }
          }
          for (const [id, d] of [...drafts]) {
            if (present.has(id)) continue;
            const del = await repo.delete({ id, expectedUpdatedAt: d.updatedAt }, { signal });
            if (del.ok || del.code === 'not_found') drafts.delete(id); else opts.onIssue('personalRecipes', del.code);
          }
          return { ok: true, value: null };
        });
        if (!res.ok) opts.onIssue('personalRecipes', res.code);
      });
    },

    pushProfile(account) {
      schedule('profile', async () => {
        const profile: ConnectedProfile = {
          name: account.name.slice(0, 120),
          bio: account.bio.slice(0, 1000),
          location: account.location.slice(0, 160),
          avatarId: AVATARS.has(account.avatarId) ? account.avatarId : 'av_herb',
          preferences: account.preferences,
        };
        if (opts.socialProfile) {
          profile.privacy = { showProfileInCommunity: account.privacy.showProfileInCommunity, allowFollowers: account.privacy.allowFollowers };
          profile.notifications = {
            communityReplies: account.notifications.communityReplies,
            mealReminders: account.notifications.mealReminders,
            ownerAnnouncements: account.notifications.ownerAnnouncements,
          };
        }
        if (stable(profile) === profileServer) return;
        const r = await rest(`rest/v1/profile_details?user_id=eq.${scope.uid}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: {
            display_name: profile.name, bio: profile.bio, location: profile.location, avatar_id: profile.avatarId,
            language: profile.preferences.language, theme: profile.preferences.theme, unit_system: profile.preferences.unitSystem,
            ...(opts.socialProfile ? { privacy: profile.privacy, notifications: profile.notifications } : {}),
          },
        });
        if (r.ok) profileServer = stable(profile); else opts.onIssue('profile', r.code);
      });
    },

    async idle() {
      for (let i = 0; i < 20; i++) {
        const pending = [...queues.values()].filter((q) => q.running);
        if (!pending.length) return;
        await Promise.all(pending.map((q) => q.done));
      }
    },

    dispose() {
      life.abort();
      hydrated = new Set();
    },
  };
}
