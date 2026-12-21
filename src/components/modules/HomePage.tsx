import React, { useMemo } from 'react';
import { ArrowRight, CalendarDays, ChefHat, Compass, ShieldCheck, ShoppingBag, Sparkles } from 'lucide-react';
import { tDict } from '../../i18n/translations';
import { scoreRecipesByTaste } from '../../data/recipes';
import {
  CommunityPost,
  Language,
  MainNavTab,
  MealPlanEntry,
  PantryItem,
  Recipe,
  ShoppingListItem,
  TasteProfile,
  UserAccount,
} from '../../types/domain';
import { CountUp, LiquidButton, StaggerGrid } from '../ui/MotionPrimitives';
import { CulinaryEmptyState, RecipeImage, UserAvatarBadge } from '../ui/IngredientIllustration';
import { RecipeCard } from './RecipeCard';
import { useCatalogStatus } from '../../context/CatalogStatusContext';
import { CatalogLoadState } from '../ui/CatalogLoadState';

interface HomePageProps {
  user: UserAccount;
  lang: Language;
  recipes: Recipe[];
  pantry: PantryItem[];
  mealPlan: MealPlanEntry[];
  shoppingList: ShoppingListItem[];
  tasteProfile: TasteProfile;
  communityPosts: CommunityPost[];
  favoriteIds: string[];
  onToggleFavorite: (id: string) => void;
  onOpenRecipe: (recipe: Recipe) => void;
  onNavigate: (tab: MainNavTab) => void;
  onOpenPlanner: (tab: 'planner' | 'shopping') => void;
  /** QA07: "Atur Preferensi" opens Taste Profile. */
  onOpenProfile?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  user,
  lang,
  recipes,
  pantry,
  mealPlan,
  shoppingList,
  tasteProfile,
  communityPosts,
  favoriteIds,
  onToggleFavorite,
  onOpenRecipe,
  onNavigate,
  onOpenPlanner,
  onOpenProfile,
}) => {
  const t = tDict(lang);
  const firstName = user.name.split(' ')[0];

  // QA07: at most four picks; allergens and excluded ingredients stay hard filters inside the scorer.
  const tasteRecommendations = useMemo(
    () => scoreRecipesByTaste(recipes, tasteProfile).slice(0, 4),
    [recipes, tasteProfile]
  );
  const catalog = useCatalogStatus();
  const catalogPending = catalog.status !== 'ready' && recipes.length === 0;
  // QA07: the table inspiration opens a recipe the account can really open (a main dish, picked by day).
  const featured = useMemo(() => {
    const mains = recipes.filter((r) => r.tableRole === 'main' || r.category === 'Main Dish');
    const pool = mains.length ? mains : recipes;
    if (!pool.length) return null;
    const day = Math.floor(Date.now() / 86400000);
    return [...pool].sort((a, b) => a.id.localeCompare(b.id))[day % pool.length];
  }, [recipes]);

  const todayISO = new Date().toISOString().slice(0, 10);
  const todayMeals = useMemo(
    () =>
      mealPlan
        .filter((m) => m.dateISO === todayISO)
        .map((m) => ({ entry: m, recipe: recipes.find((r) => r.id === m.recipeId) }))
        .filter((x): x is { entry: MealPlanEntry; recipe: Recipe } => !!x.recipe),
    [mealPlan, recipes, todayISO]
  );

  const pendingShopCount = shoppingList.filter((i) => !i.purchased).length;

  return (
    <div className="space-y-9 pb-8">
      {/* Section 1: Editorial Garden Kitchen Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-9 rounded-3xl bg-[#DDE7D5]/65 dark:bg-[#1B2720] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12">
          <div className="space-y-3.5">
            <p className="text-xs font-semibold tracking-wide text-[#304B3B] dark:text-[#E7B78A]">
              {t.home.greeting}, {firstName} · {t.home.heroEyebrow}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold leading-[1.14] text-[#1E2E24] dark:text-[#EDF2EC]">
              {t.home.heroTitle}
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-[#586B5E] dark:text-[#A1B3A6] max-w-xl">
              {t.home.heroDesc}
            </p>
          </div>

          <div className="pt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <LiquidButton variant="primary" size="lg" onClick={() => onNavigate('kitchen')}>
                <ChefHat className="w-4 h-4" />
                {t.home.openKitchen}
              </LiquidButton>
              <LiquidButton variant="secondary" size="lg" onClick={() => onNavigate('explore')}>
                <Compass className="w-4 h-4" />
                {t.home.exploreLibrary}
              </LiquidButton>
            </div>

            {/* Clean KPI strip directly beneath hero actions */}
            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
              <div>
                <p className="font-display text-2xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                  {catalogPending ? '…' : <CountUp target={recipes.length} />}
                </p>
                <p
                  className="text-xs text-[#586B5E] dark:text-[#A1B3A6]"
                  title={lang === 'id' ? 'Resep yang dapat Anda buka: katalog resmi, resep komunitas yang diterbitkan, dan resep pribadi Anda.' : 'Recipes you can open: the official catalogue, published community recipes and your own recipes.'}
                >
                  {lang === 'id' ? 'Koleksi Resep' : 'Recipe Collection'}
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                  <CountUp target={pantry.length} />
                </p>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {lang === 'id' ? 'Stok Dapur' : 'Pantry Stock'}
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                  <CountUp target={pendingShopCount} />
                </p>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {lang === 'id' ? 'Item Belanja' : 'Shopping Items'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-3xl overflow-hidden min-h-[280px] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 shadow-md">
          <RecipeImage
            src="/src/assets/images/hero_garden_kitchen_1796958127204.jpg"
            alt={lang === 'id' ? 'Sajian Meja Keluarga Descip' : 'Descip Family Table'}
            category="Main Dish"
            cuisine="Indonesian"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-3 text-white">
            <div>
              <p className="text-xs text-[#E7B78A] font-medium">
                {lang === 'id' ? 'Inspirasi Meja Hari Ini' : 'Featured Table Spread'}
              </p>
              <p className="font-display text-xl font-semibold">
                {featured ? (lang === 'id' ? featured.titleId : featured.titleEn) : catalogPending ? '…' : (lang === 'id' ? 'Belum ada resep' : 'No recipes yet')}
              </p>
            </div>
            <button
              type="button"
              disabled={!featured}
              onClick={() => { if (featured) onOpenRecipe(featured); }}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#FAF8F2] text-[#304B3B] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 hover:bg-[#E7B78A] transition-colors"
            >
              {lang === 'id' ? 'Lihat' : 'View'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Tactile Quick Kitchen Shortcuts */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onOpenPlanner('planner')}
          className="group text-left p-5 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 hover:border-[#73967B] hover:-translate-y-0.5 hover:shadow-md transition-all flex items-center justify-between gap-4 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-[#73967B]">{lang === 'id' ? 'Rencana Makan' : 'Meal Plan'}</p>
            <p className="font-display text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">
              {todayMeals.length > 0
                ? todayMeals.map((m) => (lang === 'id' ? m.recipe.titleId : m.recipe.titleEn)).join(' · ')
                : lang === 'id'
                ? 'Susun Jadwal Makan'
                : 'Plan Weekly Meals'}
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#586B5E] dark:text-[#A1B3A6] group-hover:text-[#304B3B] dark:group-hover:text-[#DDE7D5]">
              {lang === 'id' ? 'Buka perencana mingguan' : 'Open weekly planner'}
              <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <CalendarDays className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenPlanner('shopping')}
          className="group text-left p-5 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 hover:border-[#E7B78A] hover:-translate-y-0.5 hover:shadow-md transition-all flex items-center justify-between gap-4 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-[#8E5331] dark:text-[#E7B78A]">{lang === 'id' ? 'Daftar Belanja Pintar' : 'Smart Shopping List'}</p>
            <p className="font-display text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">
              {pendingShopCount} {lang === 'id' ? 'bahan perlu dibeli' : 'items left to buy'}
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#586B5E] dark:text-[#A1B3A6] group-hover:text-[#304B3B] dark:group-hover:text-[#DDE7D5]">
              {lang === 'id' ? 'Kelola daftar belanja' : 'Manage shopping list'}
              <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#E7B78A]/35 text-[#304B3B] dark:text-[#E7B78A] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <ShoppingBag className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="group text-left p-5 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 hover:border-[#73967B] hover:-translate-y-0.5 hover:shadow-md transition-all flex items-center justify-between gap-4 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-[#73967B]">{lang === 'id' ? 'Studio Resep' : 'Recipe Studio'}</p>
            <p className="font-display text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">
              {lang === 'id' ? 'Tulis & Impor Resep' : 'Write & Import Recipes'}
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#586B5E] dark:text-[#A1B3A6] group-hover:text-[#304B3B] dark:group-hover:text-[#DDE7D5]">
              {lang === 'id' ? 'Masuk ke Studio Resep' : 'Open Recipe Studio'}
              <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Sparkles className="w-5 h-5" />
          </div>
        </button>
      </section>

      {/* Section 3: Personalized Taste Recommendations */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
              {lang === 'id' ? 'Pilihan Sesuai Seleramu' : 'Picks for Your Taste'}
            </h2>
            <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">
              {lang === 'id' ? 'Disusun berdasarkan profil rasa dan preferensi Anda.' : 'Based on your taste profile and preferences.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="text-sm font-semibold text-[#304B3B] dark:text-[#DDE7D5] hover:underline inline-flex items-center gap-1 self-start"
          >
            {t.home.exploreLibrary}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {catalogPending ? (
          <CatalogLoadState status={catalog.status} lang={lang} onRetry={catalog.retry} count={4} />
        ) : tasteRecommendations.length === 0 ? (
          <div className="space-y-3">
            <CulinaryEmptyState
              compact
              title={lang === 'id' ? 'Belum ada resep yang sesuai' : 'No matching recipes yet'}
              description={lang === 'id' ? 'Coba sesuaikan preferensi selera atau jelajahi resep lainnya.' : 'Try adjusting your taste preferences or explore other recipes.'}
              actionLabel={lang === 'id' ? 'Atur Preferensi' : 'Set Preferences'}
              onAction={onOpenProfile}
            />
            <div className="flex justify-center">
              <LiquidButton variant="secondary" size="sm" onClick={() => onNavigate('explore')}>
                {lang === 'id' ? 'Jelajah Resep' : 'Explore Recipes'}
              </LiquidButton>
            </div>
          </div>
        ) : (
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6" rebootKey={`home_taste_${lang}`}>
            {tasteRecommendations.map(({ recipe, score }) => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                lang={lang}
                isFavorite={favoriteIds.includes(recipe.id)}
                onToggleFavorite={onToggleFavorite}
                onOpen={onOpenRecipe}
                extraFooter={
                  <p className="text-[11px] font-medium text-[#304B3B] dark:text-[#E7B78A]">
                    {lang === 'id' ? `Kecocokan selera ${score}%` : `${score}% palate match`}
                  </p>
                }
              />
            ))}
          </StaggerGrid>
        )}

        <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-[#EFEBE0]/70 dark:bg-[#1B2720] text-xs text-[#586B5E] dark:text-[#A1B3A6]">
          <ShieldCheck className="w-4 h-4 text-[#73967B] shrink-0 mt-0.5" />
          <span>{t.home.allergyNotice}</span>
        </div>
      </section>

      {/* Section 4: Community Cooksnap Spotlight */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {t.home.communitySpotlight}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className="text-sm font-semibold text-[#304B3B] dark:text-[#DDE7D5] hover:underline inline-flex items-center gap-1"
          >
            {t.nav.community}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {communityPosts
            .filter((p) => p.status === 'approved')
            .slice(0, 4)
            .map((post) => (
              <div
                key={post.id}
                onClick={() => onNavigate('community')}
                className="cursor-pointer rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 p-3 flex gap-3 items-center hover:shadow-md hover:border-[#73967B]/50 transition-all"
              >
                <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0">
                  <RecipeImage src={post.photoUrl} alt={post.recipeTitle} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <UserAvatarBadge avatarId={post.authorAvatar} name={post.authorName} size="sm" />
                    <span className="text-xs font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">
                      {post.authorName}
                    </span>
                  </div>
                  <p className="font-display text-base font-semibold text-[#304B3B] dark:text-[#DDE7D5] truncate">
                    {post.recipeTitle}
                  </p>
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] line-clamp-2">{post.caption}</p>
                </div>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
};
