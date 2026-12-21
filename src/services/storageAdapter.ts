import { INITIAL_INGREDIENTS } from '../data/ingredients';
import {
  DEFAULT_AI_PROVIDERS,
  DEFAULT_TASTE_PROFILE,
  INITIAL_OWNER_SETTINGS,
} from '../data/defaults';
// Resolved by vite.config.ts: demo fixtures in the local demo mode only,
// an empty seed set in every other build (production included).
import { SEEDS } from '@descip/workspace-seeds';
import {
  ActiveTimer,
  AIUsageLogEntry,
  AuditLogEntry,
  CatalogImageCheckpoint,
  CommunityPost,
  IngredientMasterItem,
  MealPlanEntry,
  MediaAssetItem,
  OwnerSystemSettings,
  PantryItem,
  Recipe,
  ShoppingListItem,
  TasteProfile,
  UserAccount,
} from '../types/domain';

const KEYS = {
  SESSION_USER_ID: 'dk_v1_session_user_id',
  USERS: 'dk_v1_users',
  OFFICIAL_RECIPES: 'dk_v1_official_recipes',
  COMMUNITY_PUBLISHED_RECIPES: 'dk_v1_community_published_recipes',
  COMMUNITY_POSTS: 'dk_v1_community_posts',
  INGREDIENTS_MASTER: 'dk_v1_ingredients_master',
  CATEGORIES_CUISINES: 'dk_v1_categories_cuisines',
  MEDIA_LIBRARY: 'dk_v2_media_library',
  OWNER_SETTINGS: 'dk_v2_owner_settings',
  AI_USAGE_LOGS: 'dk_v2_ai_usage_logs',
  AUDIT_LOGS: 'dk_v1_audit_logs',
  CATALOG_CHECKPOINTS: 'dk_v1_catalog_checkpoints',
};

/**
 * Storage scope. The local demo build keeps the original unscoped keys. A
 * connected build only reads or writes while an approved, server-verified
 * account is active, and every key is namespaced by that account's id so two
 * accounts on one browser never see each other's workspace.
 */
let connectedScope: string | null = null;

/** Connected builds: server mirror for the account-private stores (null in the demo build). */
export interface RemoteMirror {
  pantry?(items: PantryItem[]): void;
  mealPlan?(entries: MealPlanEntry[]): void;
  shopping?(items: ShoppingListItem[]): void;
  favorites?(ids: string[]): void;
  saved?(ids: string[]): void;
  taste?(profile: TasteProfile): void;
  personalRecipes?(recipes: Recipe[]): void;
  profile?(account: UserAccount): void;
}
let mirror: RemoteMirror | null = null;
let mirrorUid: string | null = null;
let muted = 0;
function mirrorFor(userId: string): RemoteMirror | null {
  return mirror && !muted && SEEDS.kind !== 'demo' && userId === mirrorUid && userId === connectedScope ? mirror : null;
}

function scopedKey(key: string): string | null {
  if (SEEDS.kind === 'demo') return key;
  return connectedScope ? `dk_c1_${connectedScope}__${key}` : null;
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    const k = scopedKey(key);
    if (!k) return fallback;
    const raw = localStorage.getItem(k);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON<T>(key: string, value: T): void {
  try {
    const k = scopedKey(key);
    if (!k) return;
    localStorage.setItem(k, JSON.stringify(value));
  } catch {
    // ignore storage quota overflow in prototype
  }
}

function removeKey(key: string): void {
  try {
    const k = scopedKey(key);
    if (k) localStorage.removeItem(k);
  } catch {
    // ignore unavailable storage
  }
}

function userKey(userId: string, suffix: string): string {
  return `dk_v1_user_${userId}_${suffix}`;
}

export interface CategoriesCuisinesConfig {
  categories: string[];
  cuisines: string[];
  countries: string[];
  /** QA07-R01: bilingual display labels keyed by the stored value (which never changes). */
  labels?: import('../data/catalogLabels').TaxonomyLabels;
}

const DEFAULT_CATEGORIES_CONFIG: CategoriesCuisinesConfig = {
  categories: ['Main Dish', 'Soup & Soto', 'Noodles & Pasta', 'Side & Sambal', 'Garden Bowl', 'Dessert & Pastry'],
  cuisines: ['Indonesian', 'Japanese', 'Italian', 'Thai', 'Korean', 'Vietnamese', 'Indian', 'Mexican', 'French', 'Spanish', 'Mediterranean', 'Fusion'],
  countries: ['Indonesia', 'Japan', 'Italy', 'Thailand', 'South Korea', 'Vietnam', 'India', 'Mexico', 'France', 'Spain', 'Morocco', 'Greece', 'Singapore', 'Taiwan', 'Peru'],
};


let aiLogMirror: ((entry: Omit<AIUsageLogEntry, 'id' | 'timestamp'>) => void) | null = null;

/**
 * QA07-R01 CP04-E: connected builds remove password values left in this browser by the old prototype
 * ('dk_v1_users') or by the QA06 profile bug (scoped '__dk_v1_users'). Only the passwordHash field of
 * those two user caches is blanked; no other key or field is touched, nothing is logged or sent.
 */
export function scrubLegacyPasswordHashes(store: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'> = localStorage): number {
  if (SEEDS.kind === 'demo') return 0;
  let scrubbed = 0;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && (k === KEYS.USERS || /^dk_c1_[A-Za-z0-9-]{1,64}__dk_v1_users$/.test(k))) keys.push(k);
  }
  for (const k of keys) {
    try {
      const raw = store.getItem(k);
      if (!raw) continue;
      const list = JSON.parse(raw) as unknown;
      if (!Array.isArray(list)) continue;
      let changed = false;
      const next = list.map((u) => {
        if (u && typeof u === 'object' && typeof (u as Record<string, unknown>).passwordHash === 'string' && (u as Record<string, unknown>).passwordHash !== '') {
          changed = true; scrubbed++;
          return { ...(u as Record<string, unknown>), passwordHash: '' };
        }
        return u;
      });
      if (changed) store.setItem(k, JSON.stringify(next));
    } catch {
      // unreadable value: leave it as it is
    }
  }
  return scrubbed;
}

export const StorageAdapter = {
  /** True only for the local demo build that uses the original fixtures. */
  isDemoWorkspace(): boolean {
    return SEEDS.kind === 'demo';
  },
  /** Connected builds: bind storage to the server-verified account, or close it. */
  setConnectedScope(uid: string | null): void {
    connectedScope = uid && /^[A-Za-z0-9-]{1,64}$/.test(uid) ? uid : null;
  },
  /** Attach the server mirror for the verified account (after hydration), or detach it. */
  setRemoteMirror(uid: string | null, next: RemoteMirror | null): void {
    mirrorUid = uid;
    mirror = uid ? next : null;
  },
  /** Write the local cache without echoing the change back to the server (hydration, id remaps). */
  withoutMirror(run: () => void): void {
    muted++;
    try {
      run();
    } finally {
      muted--;
    }
  },
  getSessionUserId(): string | null {
    // Connected sessions live in the Supabase auth client, never in local storage.
    if (SEEDS.kind !== 'demo') return null;
    try {
      return localStorage.getItem(KEYS.SESSION_USER_ID);
    } catch {
      return null;
    }
  },
  setSessionUserId(userId: string | null): void {
    if (SEEDS.kind !== 'demo') return;
    if (userId) localStorage.setItem(KEYS.SESSION_USER_ID, userId);
    else localStorage.removeItem(KEYS.SESSION_USER_ID);
  },
  getUsers(): UserAccount[] {
    return readJSON<UserAccount[]>(KEYS.USERS, SEEDS.users());
  },
  saveUsers(users: UserAccount[]): void {
    if (SEEDS.kind === 'demo') {
      writeJSON(KEYS.USERS, users);
      return;
    }
    // Connected builds cache only the signed-in account's own profile, never other members,
    // and never a password field (QA07-R01: passwords live only in Supabase Auth).
    const self = users.find((u) => u.id === connectedScope);
    writeJSON(KEYS.USERS, self ? [{ ...self, passwordHash: '' }] : []);
    if (self) mirrorFor(self.id)?.profile?.(self);
  },

  getOfficialRecipes(): Recipe[] {
    return readJSON<Recipe[]>(KEYS.OFFICIAL_RECIPES, SEEDS.officialRecipes());
  },
  saveOfficialRecipes(recipes: Recipe[]): void {
    // Released catalogue content stays in memory only in connected builds (no local copy on shared devices).
    if (SEEDS.kind !== 'demo') return;
    writeJSON(KEYS.OFFICIAL_RECIPES, recipes);
  },
  getPublishedCommunityRecipes(): Recipe[] {
    return readJSON<Recipe[]>(KEYS.COMMUNITY_PUBLISHED_RECIPES, []);
  },
  savePublishedCommunityRecipes(recipes: Recipe[]): void {
    writeJSON(KEYS.COMMUNITY_PUBLISHED_RECIPES, recipes);
  },
  getIngredientsMaster(): IngredientMasterItem[] {
    return readJSON<IngredientMasterItem[]>(KEYS.INGREDIENTS_MASTER, INITIAL_INGREDIENTS);
  },
  saveIngredientsMaster(items: IngredientMasterItem[]): void {
    writeJSON(KEYS.INGREDIENTS_MASTER, items);
  },
  getCategoriesConfig(): CategoriesCuisinesConfig {
    return readJSON<CategoriesCuisinesConfig>(KEYS.CATEGORIES_CUISINES, DEFAULT_CATEGORIES_CONFIG);
  },
  saveCategoriesConfig(cfg: CategoriesCuisinesConfig): void {
    writeJSON(KEYS.CATEGORIES_CUISINES, cfg);
  },
  getMediaLibrary(): MediaAssetItem[] {
    return readJSON<MediaAssetItem[]>(KEYS.MEDIA_LIBRARY, SEEDS.mediaLibrary());
  },
  saveMediaLibrary(items: MediaAssetItem[]): void {
    writeJSON(KEYS.MEDIA_LIBRARY, items);
  },

  getCommunityPosts(): CommunityPost[] {
    return readJSON<CommunityPost[]>(KEYS.COMMUNITY_POSTS, SEEDS.communityPosts());
  },
  saveCommunityPosts(posts: CommunityPost[]): void {
    writeJSON(KEYS.COMMUNITY_POSTS, posts);
  },

  getOwnerSettings(): OwnerSystemSettings {
    const stored = readJSON<OwnerSystemSettings>(KEYS.OWNER_SETTINGS, INITIAL_OWNER_SETTINGS);
    return {
      ...INITIAL_OWNER_SETTINGS,
      ...stored,
      aiProviders:
        Array.isArray(stored.aiProviders) && stored.aiProviders.length === 6
          ? stored.aiProviders
          : DEFAULT_AI_PROVIDERS,
    };
  },
  saveOwnerSettings(settings: OwnerSystemSettings): void {
    writeJSON(KEYS.OWNER_SETTINGS, settings);
  },

  getAIUsageLogs(): AIUsageLogEntry[] {
    return readJSON<AIUsageLogEntry[]>(KEYS.AI_USAGE_LOGS, []);
  },
  appendAIUsageLog(entry: Omit<AIUsageLogEntry, 'id' | 'timestamp'>): AIUsageLogEntry[] {
    const existing = StorageAdapter.getAIUsageLogs();
    const next: AIUsageLogEntry[] = [
      { id: `ai_log_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, timestamp: new Date().toISOString(), ...entry },
      ...existing,
    ].slice(0, 100);
    writeJSON(KEYS.AI_USAGE_LOGS, next);
    aiLogMirror?.(entry);
    return next;
  },
  /** Connected builds: also send AI usage entries to the server AI log. */
  setAiLogMirror(next: ((entry: Omit<AIUsageLogEntry, 'id' | 'timestamp'>) => void) | null): void {
    aiLogMirror = StorageAdapter.isDemoWorkspace() ? null : next;
  },

  getAuditLogs(): AuditLogEntry[] {
    return readJSON<AuditLogEntry[]>(KEYS.AUDIT_LOGS, SEEDS.auditLogs());
  },
  appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry[] {
    const existing = StorageAdapter.getAuditLogs();
    const next: AuditLogEntry[] = [
      {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        ...entry,
      },
      ...existing,
    ].slice(0, 120);
    writeJSON(KEYS.AUDIT_LOGS, next);
    return next;
  },

  getCatalogCheckpoints(): Record<string, CatalogImageCheckpoint> {
    return readJSON<Record<string, CatalogImageCheckpoint>>(KEYS.CATALOG_CHECKPOINTS, {});
  },
  saveCatalogCheckpoints(checkpoints: Record<string, CatalogImageCheckpoint>): void {
    writeJSON(KEYS.CATALOG_CHECKPOINTS, checkpoints);
  },

  // Per-User Isolated Workspace State
  getUserPersonalRecipes(userId: string): Recipe[] {
    return readJSON<Recipe[]>(userKey(userId, 'personal_recipes'), []);
  },
  saveUserPersonalRecipes(userId: string, recipes: Recipe[]): void {
    writeJSON(userKey(userId, 'personal_recipes'), recipes);
    mirrorFor(userId)?.personalRecipes?.(recipes);
  },

  getUserSavedRecipeIds(userId: string): string[] {
    return readJSON<string[]>(userKey(userId, 'saved_ids'), SEEDS.savedRecipeIds());
  },
  saveUserSavedRecipeIds(userId: string, ids: string[]): void {
    writeJSON(userKey(userId, 'saved_ids'), ids);
    mirrorFor(userId)?.saved?.(ids);
  },

  getUserFavoriteRecipeIds(userId: string): string[] {
    return readJSON<string[]>(userKey(userId, 'fav_ids'), SEEDS.favoriteRecipeIds());
  },
  saveUserFavoriteRecipeIds(userId: string, ids: string[]): void {
    writeJSON(userKey(userId, 'fav_ids'), ids);
    mirrorFor(userId)?.favorites?.(ids);
  },

  getUserPantry(userId: string): PantryItem[] {
    return readJSON<PantryItem[]>(userKey(userId, 'pantry'), SEEDS.pantry());
  },
  saveUserPantry(userId: string, items: PantryItem[]): void {
    writeJSON(userKey(userId, 'pantry'), items);
    mirrorFor(userId)?.pantry?.(items);
  },

  getUserMealPlan(userId: string): MealPlanEntry[] {
    const today = new Date().toISOString().slice(0, 10);
    return readJSON<MealPlanEntry[]>(userKey(userId, 'meal_plan'), SEEDS.mealPlan(today));
  },
  saveUserMealPlan(userId: string, entries: MealPlanEntry[]): void {
    writeJSON(userKey(userId, 'meal_plan'), entries);
    mirrorFor(userId)?.mealPlan?.(entries);
  },

  getUserShoppingList(userId: string): ShoppingListItem[] {
    return readJSON<ShoppingListItem[]>(userKey(userId, 'shopping_list'), SEEDS.shoppingList());
  },
  saveUserShoppingList(userId: string, items: ShoppingListItem[]): void {
    writeJSON(userKey(userId, 'shopping_list'), items);
    mirrorFor(userId)?.shopping?.(items);
  },

  getUserTasteProfile(userId: string): TasteProfile {
    return readJSON<TasteProfile>(userKey(userId, 'taste_profile'), DEFAULT_TASTE_PROFILE);
  },
  saveUserTasteProfile(userId: string, profile: TasteProfile): void {
    writeJSON(userKey(userId, 'taste_profile'), profile);
    mirrorFor(userId)?.taste?.(profile);
  },

  getUserTimers(userId: string): ActiveTimer[] {
    return readJSON<ActiveTimer[]>(userKey(userId, 'timers'), []);
  },
  saveUserTimers(userId: string, timers: ActiveTimer[]): void {
    writeJSON(userKey(userId, 'timers'), timers);
  },

  /** QA07-R02: this user's open Cooking Mode session (one at a time), so cooking can be resumed. */
  getUserCookingSession(userId: string): unknown {
    return readJSON<unknown>(userKey(userId, 'cooking_session'), null);
  },
  saveUserCookingSession(userId: string, session: unknown): void {
    writeJSON(userKey(userId, 'cooking_session'), session);
  },
  clearUserCookingSession(userId: string): void {
    removeKey(userKey(userId, 'cooking_session'));
  },
  /** QA07-R02: non-sensitive voice guidance preferences (no audio is ever stored). */
  getUserVoicePrefs(userId: string): unknown {
    return readJSON<unknown>(userKey(userId, 'voice_prefs'), null);
  },
  saveUserVoicePrefs(userId: string, prefs: unknown): void {
    writeJSON(userKey(userId, 'voice_prefs'), prefs);
  },

  exportUserPersonalBundle(user: UserAccount) {
    return {
      exportedAt: new Date().toISOString(),
      app: 'Descip',
      account: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        location: user.location,
        preferences: user.preferences,
      },
      personalRecipes: StorageAdapter.getUserPersonalRecipes(user.id),
      savedRecipeIds: StorageAdapter.getUserSavedRecipeIds(user.id),
      pantry: StorageAdapter.getUserPantry(user.id),
      mealPlan: StorageAdapter.getUserMealPlan(user.id),
      shoppingList: StorageAdapter.getUserShoppingList(user.id),
      tasteProfile: StorageAdapter.getUserTasteProfile(user.id),
    };
  },

  deleteUserPersonalData(userId: string): void {
    const suffixes = ['personal_recipes', 'saved_ids', 'fav_ids', 'pantry', 'meal_plan', 'shopping_list', 'taste_profile', 'timers', 'cooking_session', 'voice_prefs'];
    suffixes.forEach((s) => removeKey(userKey(userId, s)));
    const users = StorageAdapter.getUsers().filter((u) => u.id !== userId);
    StorageAdapter.saveUsers(users);
    if (StorageAdapter.getSessionUserId() === userId) {
      StorageAdapter.setSessionUserId(null);
    }
  },
};
