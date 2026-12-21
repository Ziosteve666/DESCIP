import type { WorkspaceSeeds } from './types';

/** Production seed set: no simulated accounts or content. */
export const SEEDS: WorkspaceSeeds = {
  kind: 'connected',
  users: () => [],
  officialRecipes: () => [],
  communityPosts: () => [],
  mediaLibrary: () => [],
  auditLogs: () => [],
  savedRecipeIds: () => [],
  favoriteRecipeIds: () => [],
  pantry: () => [],
  mealPlan: () => [],
  shoppingList: () => [],
};
