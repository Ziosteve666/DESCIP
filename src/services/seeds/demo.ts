import {
  INITIAL_AUDIT_LOGS,
  INITIAL_COMMUNITY_POSTS,
  INITIAL_MEDIA_ASSETS,
  INITIAL_USERS,
} from '../../data/mockUsersAndCommunity';
import { INITIAL_RECIPES } from '../../data/recipes';
import type { MealPlanEntry, PantryItem, ShoppingListItem } from '../../types/domain';
import type { WorkspaceSeeds } from './types';

/** Original prototype fixtures. Only resolved by the local demo build mode. */
const DEMO_PANTRY: PantryItem[] = [
  { ingredientId: 'ing_chicken', quantity: 500, unit: 'g', order: 0 },
  { ingredientId: 'ing_garlic', quantity: 5, unit: 'pcs', order: 1 },
  { ingredientId: 'ing_shallot', quantity: 6, unit: 'pcs', order: 2 },
  { ingredientId: 'ing_kecap', quantity: 4, unit: 'sdm', order: 3 },
  { ingredientId: 'ing_lime', quantity: 2, unit: 'pcs', order: 4 },
  { ingredientId: 'ing_tempeh', quantity: 250, unit: 'g', order: 5 },
  { ingredientId: 'ing_rice', quantity: 400, unit: 'g', order: 6 },
];

export const SEEDS: WorkspaceSeeds = {
  kind: 'demo',
  users: () => INITIAL_USERS,
  officialRecipes: () => INITIAL_RECIPES,
  communityPosts: () => INITIAL_COMMUNITY_POSTS,
  mediaLibrary: () => INITIAL_MEDIA_ASSETS,
  auditLogs: () => INITIAL_AUDIT_LOGS,
  savedRecipeIds: () => ['rec_ayam_bakar_taliwang', 'rec_miso_ramen'],
  favoriteRecipeIds: () => ['rec_rendang_padang', 'rec_klepon_pandan'],
  pantry: () => DEMO_PANTRY,
  mealPlan: (today: string): MealPlanEntry[] => [
      { id: 'mp_seed_1', dateISO: today, slot: 'lunch', recipeId: 'rec_ayam_bakar_taliwang', servings: 4 },
      { id: 'mp_seed_2', dateISO: today, slot: 'dinner', recipeId: 'rec_miso_ramen', servings: 2 },
    ],
  shoppingList: (): ShoppingListItem[] => [
      {
        id: 'shop_seed_1',
        nameId: 'Serai',
        nameEn: 'Lemongrass',
        ingredientId: 'ing_lemongrass',
        quantity: 3,
        unit: 'pcs',
        purchased: false,
        sourceLabel: 'Rencana Makan',
      },
      {
        id: 'shop_seed_2',
        nameId: 'Santan Kelapa',
        nameEn: 'Coconut Milk',
        ingredientId: 'ing_coconut_milk',
        quantity: 400,
        unit: 'ml',
        purchased: false,
        sourceLabel: 'Dapur Mingguan',
      },
    ],
};
