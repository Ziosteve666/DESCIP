import React, { useEffect, useMemo, useRef, useState } from 'react';
import { categoryLabel, countryLabel } from '../../data/catalogLabels';
import { scrollToListMenu } from '../ui/scrollToListMenu';
import { RotateCcw, Search } from 'lucide-react';
import { Pagination } from '../ui/Pagination';
import { tDict } from '../../i18n/translations';
import { queryRecipesPaginated } from '../../data/recipes';
import { isPrivateImageSrc, resolveCatalogImage } from '../../services/connected/catalogLibrary';
import { Language, Recipe } from '../../types/domain';
import { ShimmerSkeleton, StaggerGrid } from '../ui/MotionPrimitives';
import { CulinaryEmptyState } from '../ui/IngredientIllustration';
import { RecipeCard } from './RecipeCard';
import { ChipRow } from '../ui/ChipRow';
import { useCatalogStatus } from '../../context/CatalogStatusContext';
import { CatalogLoadState } from '../ui/CatalogLoadState';

interface ExplorePageProps {
  recipes: Recipe[];
  countries: string[];
  categories: string[];
  lang: Language;
  favoriteIds: string[];
  onToggleFavorite: (id: string) => void;
  onOpenRecipe: (recipe: Recipe) => void;
}

export const ExplorePage: React.FC<ExplorePageProps> = ({
  recipes,
  countries,
  categories,
  lang,
  favoriteIds,
  onToggleFavorite,
  onOpenRecipe,
}) => {
  const t = tDict(lang);
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('all');
  const [category, setCategory] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [maxDuration, setMaxDuration] = useState(0);
  const [sortBy, setSortBy] = useState<'featured' | 'fastest' | 'name'>('featured');
  const [page, setPage] = useState(1);
  const menuRef = useRef<HTMLDivElement>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);

  // QA07: 4 x 4 cards per page on wide desktop.
  const pageSize = 16;
  const catalog = useCatalogStatus();
  const catalogPending = catalog.status !== 'ready' && recipes.length === 0;

  useEffect(() => {
    setPage(1);
  }, [search, country, category, difficulty, maxDuration, sortBy]);

  const result = useMemo(
    () =>
      queryRecipesPaginated(
        recipes,
        { search, country, category, difficulty, maxDuration, sortBy, page, pageSize },
        lang
      ),
    [recipes, search, country, category, difficulty, maxDuration, sortBy, page, lang]
  );

  // Prefetch the next page's private photos shortly after this page settles, so paging feels instant.
  useEffect(() => {
    if (result.page >= result.totalPages) return;
    const timer = window.setTimeout(() => {
      const next = queryRecipesPaginated(
        recipes,
        { search, country, category, difficulty, maxDuration, sortBy, page: result.page + 1, pageSize },
        lang
      );
      next.items.forEach((r) => { if (isPrivateImageSrc(r.imageUrl)) void resolveCatalogImage(r.imageUrl, 'thumb'); });
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.page, result.totalPages, result.totalItems]);

  const handlePageChange = (nextPage: number) => {
    setIsTransitioning(true);
    setPage(nextPage);
    // Stev R3-1 (corrected): paging returns to the list menu (category chips), not to the header.
    scrollToListMenu(menuRef.current);
    window.setTimeout(() => setIsTransitioning(false), 140);
  };

  const resetFilters = () => {
    setSearch('');
    setCountry('all');
    setCategory('all');
    setDifficulty('all');
    setMaxDuration(0);
    setSortBy('featured');
    setPage(1);
  };

  const startNum = result.totalItems === 0 ? 0 : (result.page - 1) * pageSize + 1;
  const endNum = Math.min(result.totalItems, result.page * pageSize);

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {t.explore.title}
          </h1>
          <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.explore.subtitle}</p>
        </div>
        <span className="text-xs font-medium text-[#73967B] dark:text-[#83A88B]">
          {t.explore.indexedHint}
        </span>
      </div>

      {/* Category Segmented Bar */}
      <div ref={menuRef}>
      <ChipRow gapClass="gap-2">
        <button
          type="button"
          onClick={() => setCategory('all')} aria-pressed={category === 'all'}
          className={`px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            category === 'all'
              ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
              : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 hover:text-[#304B3B]'
          }`}
        >
          {t.common.all} ({catalogPending ? '…' : recipes.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)} aria-pressed={category === cat}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              category === cat
                ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 hover:text-[#304B3B]'
            }`}
          >
            {categoryLabel(cat, lang)}
          </button>
        ))}
      </ChipRow>
      </div>

      {/* Search & Multi-Facet Filter Controls */}
      <div className="p-4 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.search}
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label={t.explore.country}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full px-3 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#73967B]"
          >
            <option value="all">{t.explore.country}: {t.common.all}</option>
            {countries.map((c) => (
              <option key={c} value={c}>{countryLabel(c, lang)}</option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label={t.explore.difficulty}
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="w-full px-3 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#73967B]"
          >
            <option value="all">{t.explore.difficulty}: {t.common.all}</option>
            <option value="easy">{lang === 'id' ? 'Mudah' : 'Easy'}</option>
            <option value="medium">{lang === 'id' ? 'Sedang' : 'Medium'}</option>
            <option value="hard">{lang === 'id' ? 'Mahir' : 'Chef'}</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label={t.explore.maxTime}
            value={maxDuration}
            onChange={(e) => setMaxDuration(Number(e.target.value))}
            className="w-full px-3 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#73967B]"
          >
            <option value={0}>{t.explore.maxTime}: {t.common.all}</option>
            <option value={20}>≤ 20 {t.common.minutes}</option>
            <option value={35}>≤ 35 {t.common.minutes}</option>
            <option value={60}>≤ 60 {t.common.minutes}</option>
          </select>
        </div>

        <div className="lg:col-span-2 flex items-center gap-2">
          <select
            aria-label={t.explore.sortBy}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'featured' | 'fastest' | 'name')}
            className="w-full px-3 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#73967B]"
          >
            <option value="featured">{t.explore.sortFeatured}</option>
            <option value="fastest">{t.explore.sortFastest}</option>
            <option value="name">{t.explore.sortName}</option>
          </select>
          <button
            type="button"
            onClick={resetFilters}
            title={t.common.reset}
            aria-label={t.common.reset}
            className="min-w-[40px] min-h-[40px] rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 flex items-center justify-center text-[#586B5E] hover:text-[#304B3B] dark:text-[#A1B3A6] dark:hover:text-[#EDF2EC]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Results Count */}
      {!catalogPending && <div className="flex items-center justify-between text-xs text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
        <span>
          {t.explore.showing} {startNum}–{endNum} {t.explore.of} {result.totalItems}{' '}
          {lang === 'id' ? 'resep' : 'recipes'}
        </span>
        <span>
          {lang === 'id' ? `Halaman ${result.page} / ${result.totalPages}` : `Page ${result.page} of ${result.totalPages}`}
        </span>
      </div>}

      {/* Recipe Grid or Empty / Shimmer */}
      {catalogPending ? (
        <CatalogLoadState status={catalog.status} lang={lang} onRetry={catalog.retry} />
      ) : isTransitioning ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <ShimmerSkeleton key={i} className="h-80 w-full rounded-3xl" />
          ))}
        </div>
      ) : result.items.length === 0 ? (
        <CulinaryEmptyState
          title={lang === 'id' ? 'Tidak ada resep yang cocok' : 'No matching recipes found'}
          description={
            lang === 'id'
              ? 'Coba ubah kata kunci pencarian atau atur ulang filter kategori dan waktu memasak Anda.'
              : 'Try adjusting your search query or resetting category and duration filters.'
          }
          actionLabel={t.common.reset}
          onAction={resetFilters}
        />
      ) : (
        <StaggerGrid
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6"
          rebootKey={`explore_${result.page}_${category}_${country}_${sortBy}`}
        >
          {result.items.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              lang={lang}
              isFavorite={favoriteIds.includes(r.id)}
              onToggleFavorite={onToggleFavorite}
              onOpen={onOpenRecipe}
            />
          ))}
        </StaggerGrid>
      )}

      {/* Single-Row Pagination (shared component) */}
      <Pagination page={result.page} totalPages={result.totalPages} lang={lang} onPage={handlePageChange} />
    </div>
  );
};
