import {
  ActiveTimer,
  AIFeatureKey,
  AIUsageLogEntry,
  AuditLogEntry,
  CommunityPost,
  IngredientMasterItem,
  Language,
  MealPlanEntry,
  MediaAssetItem,
  MembershipStatus,
  OwnerSystemSettings,
  PantryItem,
  Recipe,
  ShoppingListItem,
  TasteProfile,
  UserAccount,
} from '../types/domain';

/**
 * Typed Backend-Ready Service Contracts
 * Batch 1/2 uses LocalStorage implementations; Batch 3+ swaps in Supabase adapters
 * implementing these identical async/sync boundaries without rewriting UI components.
 */

export interface IAuthService {
  getSessionUserId(): string | null;
  setSessionUserId(userId: string | null): void;
  getUsers(): UserAccount[];
  saveUsers(users: UserAccount[]): void;
}

export interface IRecipeService {
  getOfficialRecipes(): Recipe[];
  saveOfficialRecipes(recipes: Recipe[]): void;
  getPublishedCommunityRecipes(): Recipe[];
  savePublishedCommunityRecipes(recipes: Recipe[]): void;
  getUserPersonalRecipes(userId: string): Recipe[];
  saveUserPersonalRecipes(userId: string, recipes: Recipe[]): void;
}

export interface IKitchenService {
  getIngredientsMaster(): IngredientMasterItem[];
  saveIngredientsMaster(items: IngredientMasterItem[]): void;
  getUserPantry(userId: string): PantryItem[];
  saveUserPantry(userId: string, items: PantryItem[]): void;
}

export interface IPlannerService {
  getUserMealPlan(userId: string): MealPlanEntry[];
  saveUserMealPlan(userId: string, entries: MealPlanEntry[]): void;
  getUserShoppingList(userId: string): ShoppingListItem[];
  saveUserShoppingList(userId: string, items: ShoppingListItem[]): void;
  getUserTimers(userId: string): ActiveTimer[];
  saveUserTimers(userId: string, timers: ActiveTimer[]): void;
}

export interface ICommunityService {
  getCommunityPosts(): CommunityPost[];
  saveCommunityPosts(posts: CommunityPost[]): void;
}

export interface IOwnerService {
  getOwnerSettings(): OwnerSystemSettings;
  saveOwnerSettings(settings: OwnerSystemSettings): void;
  getMediaLibrary(): MediaAssetItem[];
  saveMediaLibrary(items: MediaAssetItem[]): void;
  getAuditLogs(): AuditLogEntry[];
  appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry[];
  updateMemberStatus?(userId: string, status: MembershipStatus): void;
}

export interface AIRouteDecision {
  canUseAI: boolean;
  reason: 'ok' | 'ai_disabled' | 'feature_disabled' | 'provider_disabled' | 'quota_exceeded' | 'provider_error';
  providerId?: string;
  providerName?: string;
  model?: string;
}

export interface IAIRouterService {
  evaluateFeatureAccess(settings: OwnerSystemSettings, feature: AIFeatureKey): AIRouteDecision;
  recordUsage(log: Omit<AIUsageLogEntry, 'id' | 'timestamp'>): AIUsageLogEntry[];
  getUsageLogs(): AIUsageLogEntry[];
  generateMockRecipeDraft(
    prompt: string,
    author: UserAccount,
    lang: Language,
    settings: OwnerSystemSettings
  ): { recipe: Recipe | null; decision: AIRouteDecision };
  getUserTasteProfile?(userId: string): TasteProfile;
}
