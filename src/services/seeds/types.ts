import type {
  AuditLogEntry,
  CommunityPost,
  MealPlanEntry,
  MediaAssetItem,
  PantryItem,
  Recipe,
  ShoppingListItem,
  UserAccount,
} from '../../types/domain';

/**
 * Initial data for an empty browser store. The demo set is the original
 * prototype fixture data; the connected set is empty so a production build
 * never shows simulated accounts, posts, recipes or pantry content.
 */
export interface WorkspaceSeeds {
  readonly kind: 'demo' | 'connected';
  users(): UserAccount[];
  officialRecipes(): Recipe[];
  communityPosts(): CommunityPost[];
  mediaLibrary(): MediaAssetItem[];
  auditLogs(): AuditLogEntry[];
  savedRecipeIds(): string[];
  favoriteRecipeIds(): string[];
  pantry(): PantryItem[];
  mealPlan(todayISO: string): MealPlanEntry[];
  shoppingList(): ShoppingListItem[];
}
