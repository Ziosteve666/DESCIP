import {
  AIFeatureKey,
  AIProviderSlotConfig,
  AIUsageLogEntry,
  Language,
  OwnerSystemSettings,
  Recipe,
  UserAccount,
} from '../types/domain';
import { AIRouteDecision } from './contracts';
import { StorageAdapter } from './storageAdapter';

/**
 * Simulated AI Routing Engine (Zero real API calls, zero paid auto-failover)
 *
 * Rules:
 * 1. If master AI OFF -> deterministic non-AI engine.
 * 2. Check global feature toggle + default provider config.
 * 3. Never automatically switch to another paid provider if default is disabled, errored, or over quota.
 * 4. Fall back strictly to deterministic non-AI behavior on quota/unavailability.
 */
export const AIRouter = {
  getActiveProvider(settings: OwnerSystemSettings): AIProviderSlotConfig | undefined {
    return settings.aiProviders.find((p) => p.id === settings.defaultAiProviderId);
  },

  evaluateFeatureAccess(settings: OwnerSystemSettings, feature: AIFeatureKey): AIRouteDecision {
    if (!settings.aiEnabled) {
      return { canUseAI: false, reason: 'ai_disabled' };
    }

    const globalFeatureFlag =
      feature === 'recipeCapture'
        ? settings.aiRecipeCapture
        : feature === 'recipeGeneration'
        ? settings.aiRecipeGeneration
        : feature === 'myKitchen'
        ? settings.aiKitchenEnhance
        : settings.aiTablePairing;

    if (!globalFeatureFlag) {
      return { canUseAI: false, reason: 'feature_disabled' };
    }

    const provider = AIRouter.getActiveProvider(settings);
    if (!provider || !provider.enabled) {
      return {
        canUseAI: false,
        reason: 'provider_disabled',
        providerId: provider?.id,
        providerName: provider?.displayName,
      };
    }

    if (provider.connectionStatus === 'error') {
      return {
        canUseAI: false,
        reason: 'provider_error',
        providerId: provider.id,
        providerName: provider.displayName,
      };
    }

    if (!provider.permissions[feature]) {
      return {
        canUseAI: false,
        reason: 'feature_disabled',
        providerId: provider.id,
        providerName: provider.displayName,
      };
    }

    if (provider.dailyUsed >= provider.dailyLimit || provider.monthlyUsed >= provider.monthlyLimit) {
      return {
        canUseAI: false,
        reason: 'quota_exceeded',
        providerId: provider.id,
        providerName: provider.displayName,
      };
    }

    return {
      canUseAI: true,
      reason: 'ok',
      providerId: provider.id,
      providerName: provider.displayName,
      model: provider.selectedModel,
    };
  },

  recordFeatureInvocation(
    settings: OwnerSystemSettings,
    feature: AIFeatureKey,
    decision: AIRouteDecision,
    note: string
  ): { updatedSettings: OwnerSystemSettings; logs: AIUsageLogEntry[] } {
    const provider = AIRouter.getActiveProvider(settings);
    let updatedSettings = settings;

    if (decision.canUseAI && provider) {
      updatedSettings = {
        ...settings,
        aiProviders: settings.aiProviders.map((p) =>
          p.id === provider.id
            ? { ...p, dailyUsed: p.dailyUsed + 1, monthlyUsed: p.monthlyUsed + 1 }
            : p
        ),
      };
      StorageAdapter.saveOwnerSettings(updatedSettings);
    }

    const outcome: AIUsageLogEntry['outcome'] = decision.canUseAI
      ? 'success'
      : decision.reason === 'quota_exceeded'
      ? 'fallback_quota'
      : 'fallback_unavailable';

    const logs = StorageAdapter.appendAIUsageLog({
      providerId: provider?.id || settings.defaultAiProviderId,
      providerName: provider?.displayName || 'Deterministic Engine',
      model: provider?.selectedModel || 'non-ai-rules',
      feature,
      outcome,
      note,
    });

    return { updatedSettings, logs };
  },

  generateSimulatedRecipeDraft(
    prompt: string,
    author: UserAccount,
    lang: Language,
    settings: OwnerSystemSettings
  ): {
    recipe: Recipe | null;
    decision: AIRouteDecision;
    updatedSettings: OwnerSystemSettings;
  } {
    const decision = AIRouter.evaluateFeatureAccess(settings, 'recipeGeneration');
    if (!decision.canUseAI) {
      const { updatedSettings } = AIRouter.recordFeatureInvocation(
        settings,
        'recipeGeneration',
        decision,
        `Blocked AI generation (${decision.reason}); no paid failover triggered.`
      );
      return { recipe: null, decision, updatedSettings };
    }

    const cleanPrompt = prompt.trim() || (lang === 'id' ? 'Tumis Ayam Kebun Kemangi' : 'Garden Basil Chicken Skillet');
    const id = `rec_personal_ai_${Date.now()}`;
    const draft: Recipe = {
      id,
      slug: id,
      titleId: `${cleanPrompt} (Draf AI)`,
      titleEn: `${cleanPrompt} (AI Draft)`,
      subtitleId: `Disusun oleh simulasi ${decision.providerName} (${decision.model}) sebagai draf pribadi.`,
      subtitleEn: `Drafted via simulated ${decision.providerName} (${decision.model}) as a private studio draft.`,
      imageUrl: '',
      country: 'Indonesia',
      cuisine: 'Indonesian',
      category: 'Main Dish',
      durationMinutes: 30,
      prepMinutes: 10,
      difficulty: 'easy',
      servings: 3,
      flavors: ['Savory', 'Fresh'],
      dietaryTags: [], // QA04: no unverified Halal claim by default
      allergens: [],
      equipment: ['Wajan', 'Pisau & Talenan'],
      ingredients: [
        { ingredientId: 'ing_chicken', nameId: 'Daging Ayam', nameEn: 'Chicken', quantity: 350, unit: 'g' },
        { ingredientId: 'ing_garlic', nameId: 'Bawang Putih', nameEn: 'Garlic', quantity: 4, unit: 'siung' },
        { ingredientId: 'ing_tomato', nameId: 'Tomat Merah', nameEn: 'Tomato', quantity: 150, unit: 'g' },
        { ingredientId: 'ing_kecap', nameId: 'Kecap Manis', nameEn: 'Sweet Soy Sauce', quantity: 2, unit: 'sdm' },
      ],
      steps: [
        {
          id: `${id}_s1`,
          titleId: 'Persiapan & Potong Bahan',
          titleEn: 'Prep & Dice Aromatics',
          instructionId: 'Potong dadu ayam dan tomat, cincang halus bawang putih.',
          instructionEn: 'Cube chicken and tomatoes; finely mince garlic.',
          timerSeconds: 300,
          isPrep: true,
          animationType: 'prep',
        },
        {
          id: `${id}_s2`,
          titleId: 'Tumis Cepat Berbumbu',
          titleEn: 'Sear & Glaze',
          instructionId: 'Tumis bawang putih hingga harum, masukkan ayam dan kecap manis, masak hingga matang merata.',
          instructionEn: 'Sauté garlic until fragrant, sear chicken with sweet soy glaze until cooked through.',
          timerSeconds: 600,
          animationType: 'sizzle',
        },
      ],
      tipsId: ['Periksa seluruh takaran sebelum memasak atau menerbitkan.'],
      tipsEn: ['Verify quantities and allergens before cooking or publishing.'],
      alternativesId: ['Gunakan tempe sebagai pengganti protein nabati.'],
      alternativesEn: ['Swap chicken for tempeh for a plant-based option.'],
      source: 'personal',
      status: 'draft', // Never auto-published
      authorId: author.id,
      authorName: author.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { updatedSettings } = AIRouter.recordFeatureInvocation(
      settings,
      'recipeGeneration',
      decision,
      `Generated private draft "${cleanPrompt}"`
    );

    return { recipe: draft, decision, updatedSettings };
  },
};
