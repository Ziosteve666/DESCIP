export type Language = 'id' | 'en';
export type ThemeMode = 'light' | 'dark';
export type UnitSystem = 'metric' | 'imperial';

export type UserRole = 'owner' | 'member';
export type MembershipStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: MembershipStatus;
  avatarId: string;
  avatarUrl?: string;
  bio: string;
  location: string;
  joinedAt: string;
  followersCount: number;
  followingIds: string[];
  privacy: {
    showProfileInCommunity: boolean;
    allowFollowers: boolean;
  };
  notifications: {
    communityReplies: boolean;
    mealReminders: boolean;
    ownerAnnouncements: boolean;
  };
  preferences: {
    language: Language;
    theme: ThemeMode;
    unitSystem: UnitSystem;
  };
}

export type IngredientCategory =
  | 'meat'
  | 'seafood'
  | 'vegetables'
  | 'fruits'
  | 'spices'
  | 'sauces'
  | 'eggs'
  | 'carbs'
  | 'other';

export interface IngredientMasterItem {
  id: string;
  nameId: string;
  nameEn: string;
  category: IngredientCategory;
  defaultUnit: string;
  illustrationKey: string;
  accentHex: string;
  aliases: string[];
  substitutions: string[]; // ingredient IDs
  allergenTag?: string;
}

export interface PantryItem {
  ingredientId: string;
  quantity: number;
  unit: string;
  order: number;
}

export interface RecipeIngredient {
  ingredientId?: string;
  nameId: string;
  nameEn: string;
  quantity: number;
  unit: string;
  optional?: boolean;
  substituteHintId?: string;
  substituteHintEn?: string;
}

export interface RecipeStep {
  id: string;
  titleId: string;
  titleEn: string;
  instructionId: string;
  instructionEn: string;
  timerSeconds?: number;
  isPrep?: boolean;
  animationType?: 'steam' | 'sizzle' | 'prep' | 'plate';
  /** QA06 Recipe V2 (editorial draft): step kind, heat, time range, doneness cue, internal temperature, mistakes. */
  kind?: 'prep' | 'cook' | 'rest' | 'assemble' | 'serve';
  heat?: 'off' | 'low' | 'medium_low' | 'medium' | 'medium_high' | 'high';
  durationMinutes?: [number, number];
  donenessId?: string;
  donenessEn?: string;
  internalTempC?: number;
  mistakesId?: string[];
  mistakesEn?: string[];
  /** QA07-R02: ingredient line indexes used in this step, only when the recipe data states them. */
  ingredientRefs?: number[];
}
/** QA06 Recipe V2 storage guidance (editorial draft; fridge claims capped at 4 days). */
export interface RecipeStorage {
  fridgeDays: number | null;
  freezerDays: number | null;
  roomTempId?: string; roomTempEn?: string;
  reheatId?: string; reheatEn?: string;
  notSuitableId?: string; notSuitableEn?: string;
}

export type RecipeDifficulty = 'easy' | 'medium' | 'hard';
export type RecipeSource = 'official' | 'personal' | 'community';
export type RecipeVisibilityStatus = 'draft' | 'private' | 'pending_review' | 'published' | 'archived';
export type MealStyle = 'daily' | 'family' | 'brothy' | 'fresh';

export interface Recipe {
  id: string;
  slug: string;
  titleId: string;
  titleEn: string;
  subtitleId: string;
  subtitleEn: string;
  imageUrl: string;
  country: string;
  cuisine: string;
  category: string;
  durationMinutes: number;
  prepMinutes: number;
  cookMinutes?: number;
  difficulty: RecipeDifficulty;
  servings: number;
  rating?: number;
  ratingCount?: number;
  caloriesPerServing?: number;
  flavors: string[];
  dietaryTags: string[];
  allergens: string[];
  /** QA03: free-text region of origin from the catalog (not a menu category). */
  originRegion?: string;
  /** QA03: allergens that processed ingredients may contain (label dependent). */
  mayContainAllergens?: string[];
  /** QA03: 'unverified' until a reviewer checks the recipe; never treat empty allergens as safe. */
  allergenStatus?: 'unverified' | 'verified';
  /** QA04: checked https reference links from the editorial draft (not a verification of the recipe). */
  sources?: string[];
  /** QA04: Owner only; never present for members (the server sends it to role owner). */
  ownerNotes?: { visualDescription: string; editorialNotes: string[]; kitchenTested: boolean; contentStatus: string };
  /** QA06 Recipe V2 extras (editorial draft: not kitchen-tested, allergens unverified). */
  troubleshooting?: { problemId: string; problemEn: string; fixId: string; fixEn: string }[];
  storage?: RecipeStorage;
  commonMistakesId?: string[];
  commonMistakesEn?: string[];
  restMinutes?: number;
  marinateMinutes?: number;
  /** QA06: true when the detail came from Recipe V2 (kitchenTest not_tested, allergenVerification unverified). */
  recipeV2Draft?: boolean;
  /** QA06: Owner only. The recipe is blocked from Member access and publication (HUMAN REVIEW). */
  publicationBlocked?: boolean;
  publicationBlock?: { reason: string; review: string };
  equipment: string[];
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  tipsId: string[];
  tipsEn: string[];
  alternativesId: string[];
  alternativesEn: string[];
  pairedDishIds?: string[];
  tableRole?: 'main' | 'soup' | 'side' | 'sambal' | 'staple' | 'drink';
  source: RecipeSource;
  status: RecipeVisibilityStatus;
  authorId: string;
  authorName: string;
  forkedFromRecipeId?: string;
  forkedFromTitle?: string;
  forkedFromAuthor?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KitchenMatchResult {
  recipe: Recipe;
  coveragePercent: number;
  sufficiencyPercent: number;
  matchTier: 'ready' | 'almost' | 'needs_extra';
  availableIngredients: {
    ingredient: RecipeIngredient;
    haveQty: number;
    haveUnit: string;
    sufficient: boolean;
    missingQty: number;
  }[];
  missingIngredients: RecipeIngredient[];
  shoppingAdditions: RecipeIngredient[];
  substitutions: {
    missingNameId: string;
    missingNameEn: string;
    substituteId: string;
    substituteNameId: string;
    substituteNameEn: string;
  }[];
  aiChefNote?: string;
  engineUsed: 'deterministic' | 'ai_enhanced';
}

export interface ActiveTimer {
  id: string;
  recipeId: string;
  recipeTitle: string;
  stepIndex: number;
  label: string;
  durationSec: number;
  startedAt: number | null;
  pausedRemainingSec: number;
  status: 'running' | 'paused' | 'completed';
}

export interface MealPlanEntry {
  id: string;
  dateISO: string;
  slot: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  recipeId: string;
  servings: number;
}

export interface ShoppingListItem {
  id: string;
  nameId: string;
  nameEn: string;
  ingredientId?: string;
  quantity: number;
  unit: string;
  purchased: boolean;
  sourceLabel: string;
  excludedByKitchen?: boolean;
  /** 'pantry-shortage': the quantity is already what is missing after the user's stock, so the
   * "Perhitungkan stok Dapur Saya" toggle must not subtract the same stock again. */
  quantityBasis?: 'raw' | 'pantry-shortage';
}

export interface CommunityComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  type: 'cooksnap' | 'recipe_share';
  recipeId: string;
  recipeTitle: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  caption: string;
  photoUrl: string;
  rating: number;
  likes: string[];
  comments: CommunityComment[];
  status: 'approved' | 'pending' | 'flagged';
  reports: { userId: string; reason: string; createdAt: string }[];
  createdAt: string;
}

export interface TasteProfile {
  favoriteCuisines: string[];
  favoriteIngredients: string[];
  preferredFlavors: string[];
  dietaryPreferences: string[];
  maxDurationMinutes: number;
  skillLevel: 'beginner' | 'intermediate' | 'advanced';
  dislikedIngredients: string[];
  knownAllergens: string[];
}

// Batch 2: Configurable Simulated AI Providers & Routing
export type AIProviderId =
  | 'google_gemini'
  | 'openai'
  | 'anthropic_claude'
  | 'deepseek'
  | 'openrouter'
  | 'custom_api';

export type AIFeatureKey = 'recipeCapture' | 'recipeGeneration' | 'myKitchen' | 'completeMyTable';

export interface AIProviderSlotConfig {
  id: AIProviderId;
  displayName: string;
  enabled: boolean;
  selectedModel: string;
  availableModels: string[];
  endpointUrl: string; // Primarily for custom_api
  maskedCredential: string; // Simulated mask only, never real secret
  connectionStatus: 'untested' | 'connected' | 'error';
  lastTestedAt?: string;
  dailyLimit: number;
  monthlyLimit: number;
  dailyUsed: number;
  monthlyUsed: number;
  permissions: Record<AIFeatureKey, boolean>;
}

export interface AIUsageLogEntry {
  id: string;
  timestamp: string;
  providerId: AIProviderId;
  providerName: string;
  model: string;
  feature: AIFeatureKey;
  outcome: 'success' | 'fallback_quota' | 'fallback_unavailable';
  note: string;
}

export interface MediaAssetItem {
  id: string;
  title: string;
  url: string;
  category: string;
  sizeKb: number;
  uploadedAt: string;
}

export interface OwnerSystemSettings {
  communityPublishMode: 'direct' | 'moderation';
  aiEnabled: boolean;
  defaultAiProviderId: AIProviderId;
  aiProviders: AIProviderSlotConfig[];
  aiKitchenEnhance: boolean;
  aiTablePairing: boolean;
  aiRecipeCapture: boolean;
  aiRecipeGeneration: boolean;
  maintenanceBanner: string;
  maxPersonalRecipesPerMember: number;
  registrationAutoApprove: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  target: string;
  timestamp: string;
  /** QA07-R01: server audit detail (reason, short before/after), Owner only. */
  detail?: Record<string, unknown>;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

export type MainNavTab = 'home' | 'explore' | 'kitchen' | 'studio' | 'community';
export type SubView = 'none' | 'planner' | 'profile' | 'owner' | 'center';

// Official Recipe Library V1 & Image Production Tracker
export type OfficialCatalogImageStatus =
  | 'pending'
  | 'generated'
  | 'approved'
  | 'failed'
  | 'needs_review'
  | 'regeneration_required';
export type OfficialCatalogReviewStatus = 'unreviewed' | 'approved' | 'needs_review' | 'rejected';

export interface OfficialCatalogContentPayload {
  title_id?: string | null;
  title_en?: string | null;
  description_id?: string | null;
  description_en?: string | null;
  region?: string | null;
  servings?: number | null;
  difficulty?: RecipeDifficulty | null;
  prep_minutes?: number | null;
  cook_minutes?: number | null;
  ingredients?: {
    ingredient_id?: string;
    name_id?: string;
    name_en?: string;
    quantity?: number;
    unit?: string;
    optional?: boolean;
  }[];
  equipment?: string[];
  steps?: {
    id?: string;
    title_id?: string;
    title_en?: string;
    instruction_id?: string;
    instruction_en?: string;
    timer_seconds?: number;
  }[];
  tips?: string[];
  allergens?: { status?: string; known?: string[] };
  dietary_tags?: string[];
  flavor_tags?: string[];
}

export interface OfficialCatalogRecipeEntry {
  recipe_id: string;
  title: string;
  cuisine_country_code: string;
  cuisine_country: string;
  category_id: string;
  category_label_id: string;
  visual_cue: string;
  image_expected_path: string;
  image_status: OfficialCatalogImageStatus;
  content_status: 'pending' | 'complete' | string;
  publication_status: 'draft' | 'published' | 'archived' | string;
  content: OfficialCatalogContentPayload | null;
  review_status: OfficialCatalogReviewStatus;
}

export interface OfficialCatalogData {
  catalog_id: string;
  schema_version: string;
  catalog_version: string;
  total_recipes: number;
  v1_release_target?: number;
  reserve_target?: number;
  v1_country_counts?: Record<string, number>;
  v1_scope_ids?: string[];
  expansion_reserve_ids?: string[];
  v1_visual_descriptions?: Record<string, string>;
  production_checkpoint?: string;
  country_counts: Record<string, number>;
  category_counts: Record<string, number>;
  status: string;
  notes: string[];
  image_style: {
    aspect_ratio: string;
    master_dimensions_hint: string;
    target_format: string;
    target_size_kb: [number, number];
    prompt_prefix: string;
    prompt_suffix: string;
  };
  pilot_recipe_ids: string[];
  recipes: OfficialCatalogRecipeEntry[];
}

export interface ImageManifestItem {
  recipe_id: string;
  expected_path: string;
  status: OfficialCatalogImageStatus;
  sha256: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  provider: string | null;
  generated_at: string | null;
  review_notes: string | null;
  regeneration_queued?: boolean;
  reviewed_at?: string | null;
}

export interface ImageManifestData {
  catalog_id: string;
  catalog_sha256: string;
  synced_at?: string;
  v1_target?: number;
  reserve_target?: number;
  v1_country_counts?: Record<string, number>;
  v1_scope_ids?: string[];
  expansion_reserve_ids?: string[];
  v1_missing_priority_order?: string[];
  v1_status_counts?: Record<string, number>;
  production_checkpoint?: string;
  status_counts: Record<string, number>;
  pilot_recipe_ids: string[];
  items: ImageManifestItem[];
}

export interface CatalogImageCheckpoint {
  recipe_id: string;
  review_status: OfficialCatalogReviewStatus;
  review_notes?: string;
  manual_failed?: boolean;
  regeneration_queued?: boolean;
  updated_at: string;
}

export interface DiskImageProbeResult {
  recipe_id: string;
  exists: boolean;
  bytes: number | null;
  contentType: string | null;
  checkedAt: string;
}

