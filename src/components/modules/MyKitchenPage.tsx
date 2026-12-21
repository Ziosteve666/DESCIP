import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChefHat,
  ChevronRight,
  Clock,
  Save,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { COMMON_UNITS, formatUnitLabel, INGREDIENT_CATEGORIES } from '../../data/ingredients';
import { countryLabel } from '../../data/catalogLabels';
import { matchPantry, MatchSort, MatchStatus, PantryMatch, shortageItems, sortMatches } from '../../services/pantryMatch';
import { useUserAllergens } from '../../context/UserAllergensContext';
import { tDict } from '../../i18n/translations';
import { AIRouteDecision } from '../../services/contracts';
import {
  IngredientCategory,
  IngredientMasterItem,
  Language,
  PantryItem,
  Recipe,
  RecipeIngredient,
} from '../../types/domain';
import { BarUnfold, ConfirmDialog, LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { Pagination, pageSlice } from '../ui/Pagination';
import { CulinaryEmptyState, IngredientIllustration, RecipeImage } from '../ui/IngredientIllustration';
import { ChipRow } from '../ui/ChipRow';

interface MyKitchenPageProps {
  ingredients: IngredientMasterItem[];
  recipes: Recipe[];
  pantry: PantryItem[];
  lang: Language;
  aiDecision: AIRouteDecision;
  onRecordAIInvocation: (decision: AIRouteDecision, usedAI: boolean, note: string) => void;
  onSavePantry: (items: PantryItem[]) => void;
  onOpenRecipe: (recipe: Recipe) => void;
  /** QA07-R02: the real shortage after stock (quantities already net of the pantry). */
  onAddMissingToShopping: (recipe: Recipe, shortage: { ingredient: RecipeIngredient; quantity: number }[]) => void;
  /** Taste Profile dietary choices that act as hard limits (Halal, Gluten-Free, Dairy-Free). */
  dietPrefs?: string[];
  likedFlavors?: string[];
  excludedIngredients?: string[];
}

const PAGE_SIZE = 16;
const DURATIONS = [0, 15, 30, 60] as const;

export const MyKitchenPage: React.FC<MyKitchenPageProps> = ({
  ingredients,
  recipes,
  dietPrefs = [],
  likedFlavors = [],
  excludedIngredients = [],
  pantry,
  lang,
  aiDecision,
  onRecordAIInvocation,
  onSavePantry,
  onOpenRecipe,
  onAddMissingToShopping,
}) => {
  const t = tDict(lang);
  const [activeCategory, setActiveCategory] = useState<IngredientCategory | 'all'>('all');
  const [searchIng, setSearchIng] = useState('');
  const [draftPantry, setDraftPantry] = useState<PantryItem[]>(pantry);
  const [matchPantrySnapshot, setMatchPantrySnapshot] = useState<PantryItem[] | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | MatchStatus>('all');
  const [sortBy, setSortBy] = useState<MatchSort>('best');
  const [maxMinutes, setMaxMinutes] = useState<number>(0);
  const [matchServings, setMatchServings] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  // QA07-R03: the full shortage list opens in a dialog; opening it changes no stock, ranking, filter, portion or page.
  const [shortageFor, setShortageFor] = useState<PantryMatch | null>(null);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(new Set());
  const [savedNote, setSavedNote] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);
  // QA07: unsaved-change indicator (same items, amounts, units and order as the saved stock).
  const dirty = useMemo(() => JSON.stringify(draftPantry.map((p) => [p.ingredientId, p.quantity, p.unit])) !==
    JSON.stringify(pantry.map((p) => [p.ingredientId, p.quantity, p.unit])), [draftPantry, pantry]);
  const invalidQty = draftPantry.some((p) => !(p.quantity > 0));

  const ingredientMap = useMemo(
    () => Object.fromEntries(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );

  const selectedIds = useMemo(() => new Set(draftPantry.map((p) => p.ingredientId)), [draftPantry]);

  const filteredIngredients = useMemo(() => {
    const q = searchIng.trim().toLowerCase();
    return ingredients.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (q) {
        const hay = `${item.nameId} ${item.nameEn} ${item.aliases.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (lang === 'id' ? a.nameId : a.nameEn).localeCompare(lang === 'id' ? b.nameId : b.nameEn, lang));
  }, [ingredients, activeCategory, searchIng, lang]);

  const toggleIngredient = (item: IngredientMasterItem) => {
    if (selectedIds.has(item.id)) {
      setDraftPantry((prev) =>
        prev.filter((p) => p.ingredientId !== item.id).map((p, idx) => ({ ...p, order: idx }))
      );
    } else {
      // QA07-R02: the Ingredient Master has no suggested amount, so the amount starts empty and the user
      // fills it in (no 1 g or 250 g guess); saving and matching wait until every amount is above 0.
      const defaultQty = 0;
      setDraftPantry((prev) => [
        ...prev,
        { ingredientId: item.id, quantity: defaultQty, unit: item.defaultUnit, order: prev.length },
      ]);
    }
  };

  const updateQty = (ingredientId: string, qty: number) => {
    setDraftPantry((prev) =>
      prev.map((p) => (p.ingredientId === ingredientId ? { ...p, quantity: Math.max(0, qty) } : p))
    );
  };

  const updateUnit = (ingredientId: string, unit: string) => {
    setDraftPantry((prev) =>
      prev.map((p) => (p.ingredientId === ingredientId ? { ...p, unit } : p))
    );
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draftPantry.length) return;
    const copy = [...draftPantry];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    setDraftPantry(copy.map((p, idx) => ({ ...p, order: idx })));
  };

  const handlePersistPantry = () => {
    if (invalidQty) return;
    onSavePantry(draftPantry);
    setSavedNote(true);
  };
  useEffect(() => { if (dirty) setSavedNote(false); }, [dirty]);

  const userAllergens = useUserAllergens();

  // Matching runs ONLY when user explicitly clicks the single Search CTA (deterministic; AI stays off).
  const handleRunMatch = () => {
    if (invalidQty) return;
    onSavePantry(draftPantry);
    setSavedNote(true);
    setMatchPantrySnapshot(draftPantry.map((p) => ({ ...p })));
    setHasSearched(true);
    setPage(1);
    setShortageFor(null);
    setAddedKeys(new Set());
    if (aiDecision.providerId) {
      onRecordAIInvocation(aiDecision, false, `Deterministic pantry match on ${draftPantry.length} pantry items (AI not used)`);
    }
  };

  // Portions, filters and sorting recompute needs, metrics, shortages and ranking from the same snapshot.
  const allMatches = useMemo(
    () => (matchPantrySnapshot ? matchPantry(recipes, matchPantrySnapshot, { servings: matchServings, userAllergens, dietPrefs, excludedIngredients, likedFlavors }) : []),
    [matchPantrySnapshot, recipes, matchServings, userAllergens, dietPrefs, excludedIngredients, likedFlavors],
  );
  const counts = useMemo(() => ({
    all: allMatches.length,
    ready: allMatches.filter((m) => m.status === 'ready').length,
    almost: allMatches.filter((m) => m.status === 'almost').length,
    needs: allMatches.filter((m) => m.status === 'needs').length,
  }), [allMatches]);
  const shown = useMemo(() => sortMatches(
    allMatches.filter((m) => (statusFilter === 'all' || m.status === statusFilter) && (!maxMinutes || (m.minutes > 0 && m.minutes <= maxMinutes))),
    sortBy,
  ), [allMatches, statusFilter, maxMinutes, sortBy]);
  const paged = pageSlice(shown, page, PAGE_SIZE);
  useEffect(() => { setPage(1); }, [statusFilter, maxMinutes, sortBy, matchServings]);

  const statusBadge = (st: MatchStatus) => st === 'ready'
    ? { label: lang === 'id' ? 'Siap Dimasak' : 'Ready to Cook', cls: 'bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]' }
    : st === 'almost'
    ? { label: lang === 'id' ? 'Hampir Lengkap' : 'Almost Complete', cls: 'bg-[#E7B78A]/30 text-[#7A4A23] dark:text-[#E7B78A]' }
    : { label: lang === 'id' ? 'Perlu Bahan' : 'Needs Ingredients', cls: 'bg-[#FAF8F2] text-[#586B5E] border border-[#304B3B]/12 dark:bg-[#111914] dark:text-[#A1B3A6]' };

  const ingName = (i: RecipeIngredient) => (lang === 'id' ? i.nameId : i.nameEn);
  const qty = (n: number, unit: string) => `${Math.round(n * 100) / 100} ${formatUnitLabel(unit, lang)}`;
  const resultKey = (m: PantryMatch) => `${m.recipe.id}:${m.servings}`;

  const addShortage = (m: PantryMatch) => {
    const k = resultKey(m);
    if (addedKeys.has(k)) return; // double-click / retry: added once per result
    const { lines } = shortageItems(m);
    if (lines.length === 0) return;
    setAddedKeys((prev) => new Set(prev).add(k));
    onAddMissingToShopping(m.recipe, lines);
  };

  return (
    <div className="space-y-8 pb-8">
      {/* Header (Save Pantry only, avoiding duplicate Search CTA) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {t.kitchen.title}
          </h1>
          <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] max-w-2xl">{t.kitchen.subtitle}</p>
        </div>

        <div className="flex items-center gap-3 self-start md:self-auto">
          {dirty ? (
            <span className="text-xs font-medium text-[#8E5331] dark:text-[#E7B78A]" role="status">
              {lang === 'id' ? 'Ada perubahan yang belum disimpan' : 'You have unsaved changes'}
            </span>
          ) : savedNote ? (
            <span className="text-xs font-medium text-[#304B3B] dark:text-[#83A88B] inline-flex items-center gap-1" role="status">
              <Check className="w-3.5 h-3.5" /> {lang === 'id' ? 'Tersimpan' : 'Saved'}
            </span>
          ) : null}
          <LiquidButton variant="secondary" onClick={handlePersistPantry} disabled={!dirty || invalidQty}
            title={invalidQty ? (lang === 'id' ? 'Isi jumlah lebih dari 0 untuk setiap bahan' : 'Enter an amount above 0 for every ingredient') : !dirty ? (lang === 'id' ? 'Tidak ada perubahan' : 'No changes') : undefined}>
            <Save className="w-4 h-4" />
            {t.kitchen.savePantry}
          </LiquidButton>
        </div>
      </div>

      {/* Main Two-Column Pantry Selector + Selected Stock List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Signature 56px Soft 3D Clay / Sticker Illustrated Picker */}
        <div className="lg:col-span-7 p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 space-y-5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
            <input
              type="text"
              value={searchIng}
              onChange={(e) => setSearchIng(e.target.value)}
              placeholder={lang === 'id' ? 'Cari bahan di dapur...' : 'Search ingredients...'}
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
            />
          </div>

          {/* Category Filter Tabs */}
          <ChipRow gapClass="gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCategory('all')} aria-pressed={activeCategory === 'all'}
              className={`px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeCategory === 'all'
                  ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                  : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              {t.common.all} ({ingredients.length})
            </button>
            {INGREDIENT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)} aria-pressed={activeCategory === cat.id}
                className={`px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                    : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6] hover:text-[#304B3B]'
                }`}
              >
                {lang === 'id' ? cat.labelId : cat.labelEn}
              </button>
            ))}
          </ChipRow>

          {/* Signature Illustrated Grid */}
          {filteredIngredients.length === 0 ? (
            <CulinaryEmptyState
              compact
              title={lang === 'id' ? 'Bahan tidak ditemukan' : 'No ingredients found'}
              description={lang === 'id' ? 'Coba kata kunci lain atau pilih kategori Semua.' : 'Try another search keyword or choose All categories.'}
              actionLabel={t.common.reset}
              onAction={() => {
                setSearchIng('');
                setActiveCategory('all');
              }}
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[480px] overflow-y-auto pr-1">
              {filteredIngredients.map((item) => {
                const selected = selectedIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleIngredient(item)}
                    className={`liquid-btn relative p-3.5 rounded-2xl border text-center flex flex-col items-center gap-2 transition-all ${
                      selected
                        ? 'bg-[#DDE7D5]/85 dark:bg-[#26382D] border-[#304B3B] dark:border-[#83A88B] shadow-sm ring-1 ring-[#304B3B]/15'
                        : 'bg-[#FAF8F2] dark:bg-[#111914] border-[#304B3B]/10 dark:border-[#DDE7D5]/10 hover:border-[#73967B] hover:-translate-y-0.5'
                    }`}
                  >
                    {selected && (
                      <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#304B3B] dark:bg-[#83A88B] text-white dark:text-[#111914] flex items-center justify-center shadow-xs">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    <IngredientIllustration
                      illustrationKey={item.illustrationKey}
                      ingredientId={item.id}
                      accentHex={item.accentHex}
                      size={56}
                    />
                    <span className="text-xs font-semibold leading-tight text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-2">
                      {lang === 'id' ? item.nameId : item.nameEn}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Pantry Manager */}
        <div className="lg:col-span-5 p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
              {t.kitchen.selectedPantry} ({draftPantry.length})
            </h2>
            {draftPantry.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs font-semibold text-[#C65243] hover:underline"
              >
                {t.kitchen.clearAll}
              </button>
            )}
          </div>

          {draftPantry.length === 0 ? (
            <CulinaryEmptyState
              compact
              title={lang === 'id' ? 'Belum ada bahan dipilih' : 'No ingredients selected yet'}
              description={t.kitchen.emptyPrompt}
            />
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {draftPantry.map((p, idx) => {
                const master = ingredientMap[p.ingredientId];
                if (!master) return null;
                const unitOptions = Array.from(new Set([p.unit, master.defaultUnit, ...COMMON_UNITS]));
                return (
                  <div
                    key={p.ingredientId}
                    className="p-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 flex items-center gap-2.5"
                  >
                    <IngredientIllustration
                      illustrationKey={master.illustrationKey}
                      ingredientId={master.id}
                      accentHex={master.accentHex}
                      size={40}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">
                        {lang === 'id' ? master.nameId : master.nameEn}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          value={p.quantity > 0 ? p.quantity : ''}
                          placeholder={lang === 'id' ? 'Isi' : 'Qty'}
                          onChange={(e) => updateQty(p.ingredientId, Number(e.target.value))}
                          aria-label={lang === 'id' ? 'Jumlah' : 'Quantity'}
                          aria-invalid={!(p.quantity > 0)}
                          className={`w-16 px-2 py-1 rounded-lg bg-white dark:bg-[#18231C] border text-xs tabular-nums ${p.quantity > 0 ? 'border-[#304B3B]/15' : 'border-[#C65243]'}`}
                        />
                        <select
                          value={p.unit}
                          onChange={(e) => updateUnit(p.ingredientId, e.target.value)}
                          aria-label={lang === 'id' ? 'Satuan' : 'Unit'}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs"
                        >
                          {unitOptions.map((u) => (
                            <option key={u} value={u}>
                              {formatUnitLabel(u, lang)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        aria-label={lang === 'id' ? 'Naikkan' : 'Move up'}
                        title={lang === 'id' ? 'Naikkan urutan' : 'Move up'}
                        className="p-1.5 rounded-lg hover:bg-[#DDE7D5] dark:hover:bg-[#24342B] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftPantry.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        aria-label={lang === 'id' ? 'Turunkan' : 'Move down'}
                        title={lang === 'id' ? 'Turunkan urutan' : 'Move down'}
                        className="p-1.5 rounded-lg hover:bg-[#DDE7D5] dark:hover:bg-[#24342B] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleIngredient(master)}
                        aria-label={lang === 'id' ? 'Hapus bahan' : 'Remove ingredient'}
                        title={lang === 'id' ? 'Hapus bahan' : 'Remove ingredient'}
                        className="p-1.5 rounded-lg hover:bg-[#C65243]/15 text-[#C65243]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Single Prominent Search CTA */}
          <LiquidButton
            variant="primary"
            size="lg"
            disabled={draftPantry.length === 0 || invalidQty}
            onClick={handleRunMatch}
            className="w-full"
          >
            <ChefHat className="w-4 h-4" />
            {t.kitchen.searchCta}
          </LiquidButton>

        </div>
      </div>

      {/* Match Results (Rendered ONLY after clicking Search CTA) */}
      {hasSearched && matchPantrySnapshot && (
        <section ref={resultsRef} className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
                {lang === 'id' ? 'Masak dari Stok Dapur' : 'Cook from Your Stock'}
              </h2>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">
                {lang === 'id' ? 'Porsi' : 'Servings'}
                <select value={matchServings ?? ''} onChange={(e) => setMatchServings(e.target.value ? Number(e.target.value) : null)}
                  className="min-h-[44px] px-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-sm font-normal">
                  <option value="">{lang === 'id' ? 'Sesuai resep' : 'As in recipe'}</option>
                  {[1, 2, 3, 4, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">
                {lang === 'id' ? 'Durasi' : 'Time'}
                <select value={maxMinutes} onChange={(e) => setMaxMinutes(Number(e.target.value))}
                  className="min-h-[44px] px-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-sm font-normal">
                  {DURATIONS.map((d) => <option key={d} value={d}>{d === 0 ? (lang === 'id' ? 'Semua durasi' : 'Any time') : `≤ ${d} ${t.common.minutes}`}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">
                {lang === 'id' ? 'Urutkan' : 'Sort'}
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as MatchSort)}
                  className="min-h-[44px] px-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-sm font-normal">
                  <option value="best">{lang === 'id' ? 'Kecocokan Terbaik' : 'Best Match'}</option>
                  <option value="fewest_missing">{lang === 'id' ? 'Bahan Kurang Paling Sedikit' : 'Fewest Missing'}</option>
                  <option value="fastest">{lang === 'id' ? 'Paling Cepat Dimasak' : 'Quickest to Cook'}</option>
                </select>
              </label>
            </div>
          </div>

          <ChipRow gapClass="gap-1.5">
            {([
              ['all', lang === 'id' ? 'Semua' : 'All', counts.all],
              ['ready', lang === 'id' ? 'Siap Dimasak' : 'Ready to Cook', counts.ready],
              ['almost', lang === 'id' ? 'Hampir Lengkap' : 'Almost Complete', counts.almost],
              ['needs', lang === 'id' ? 'Perlu Bahan' : 'Needs Ingredients', counts.needs],
            ] as const).map(([id, label, n]) => (
              <button key={id} type="button" onClick={() => setStatusFilter(id)} aria-pressed={statusFilter === id}
                className={`min-h-[40px] px-3.5 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                  statusFilter === id ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]' : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10'}`}>
                {label} <span className="tabular-nums">({n})</span>
              </button>
            ))}
          </ChipRow>

          {allMatches.length === 0 ? (
            <CulinaryEmptyState
              title={lang === 'id' ? 'Belum ada resep yang memakai stok ini' : 'No recipe uses this stock yet'}
              description={lang === 'id'
                ? 'Tidak ada resep yang tersedia (setelah filter alergen dan preferensi) memakai bahan di stokmu. Tambahkan bahan lain lalu cari lagi.'
                : 'No available recipe (after allergen and preference filters) uses the ingredients in your stock. Add more ingredients and search again.'}
            />
          ) : shown.length === 0 ? (
            <CulinaryEmptyState compact
              title={lang === 'id' ? 'Tidak ada resep untuk filter ini' : 'No recipe for this filter'}
              description={lang === 'id' ? 'Ubah filter status atau durasi untuk melihat resep lain.' : 'Change the status or time filter to see other recipes.'}
            />
          ) : (
            <>
              {counts.ready === 0 && (
                <p role="status" className="px-4 py-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 text-sm text-[#304B3B] dark:text-[#DDE7D5]">
                  {lang === 'id'
                    ? 'Belum ada resep yang siap dimasak dari stokmu. Berikut resep terdekat yang membutuhkan bahan tambahan.'
                    : 'No recipe is ready to cook from your stock yet. Here are the closest recipes that need a few more ingredients.'}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {paged.items.map((m) => {
                  const title = lang === 'id' ? m.recipe.titleId : m.recipe.titleEn;
                  const badge = statusBadge(m.status);
                  const notEnough = m.lines.filter((l) => l.state !== 'enough');
                  const have = m.lines.filter((l) => l.state === 'enough');
                  const summary = [
                    ...have.slice(0, 1).map((l) => ({ ok: true, text: lang === 'id' ? `${ingName(l.ingredient)} tersedia` : `${ingName(l.ingredient)} in stock` })),
                    ...notEnough.slice(0, have.length ? 1 : 2).map((l) => ({
                      ok: false,
                      text: l.state === 'check'
                        ? `${ingName(l.ingredient)}: ${lang === 'id' ? 'takaran perlu diperiksa' : 'amount needs checking'}`
                        : `${ingName(l.ingredient)} ${lang === 'id' ? 'kurang' : 'short'} ${qty(l.missing ?? 0, l.ingredient.unit)}`,
                    })),
                  ];
                  const shownNotEnough = summary.filter((x) => !x.ok).length;
                  const more = notEnough.length - shownNotEnough;
                  const k = resultKey(m);
                  const shortage = shortageItems(m);
                  return (
                    <article key={k} className="h-full rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 p-4 flex flex-col gap-3 min-w-0">
                      <button type="button" onClick={() => onOpenRecipe(m.recipe)} className="flex items-start gap-3 text-left min-w-0">
                        <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0">
                          <RecipeImage size="thumb" src={m.recipe.imageUrl} alt={title} category={m.recipe.category} cuisine={m.recipe.cuisine} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className={`inline-flex px-2 py-0.5 rounded-lg text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
                          <h3 title={title} className="font-display text-base font-semibold leading-snug text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-2">{title}</h3>
                          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] inline-flex items-center gap-1">
                            {countryLabel(m.recipe.country, lang)}
                            {m.minutes > 0 && (<><span aria-hidden>·</span><Clock className="w-3 h-3" />{m.minutes} {t.common.minutes}</>)}
                          </p>
                        </div>
                      </button>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold mb-1">
                            <span className="text-[#586B5E] dark:text-[#A1B3A6]">{t.kitchen.coverage}</span>
                            <span className="tabular-nums text-[#304B3B] dark:text-[#DDE7D5]">{m.coveragePercent}%</span>
                          </div>
                          <BarUnfold percent={m.coveragePercent} colorClass="bg-[#73967B]" />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold mb-1">
                            <span className="text-[#586B5E] dark:text-[#A1B3A6]">{t.kitchen.sufficiency}</span>
                            <span className="tabular-nums text-[#7A4A23] dark:text-[#E7B78A]">{m.sufficiencyPercent}%</span>
                          </div>
                          <BarUnfold percent={m.sufficiencyPercent} colorClass="bg-[#E7B78A]" />
                        </div>
                      </div>

                      <ul className="space-y-1 text-xs">
                        {summary.map((x, i) => (
                          <li key={i} className={`flex items-start gap-1.5 ${x.ok ? 'text-[#304B3B] dark:text-[#83A88B]' : 'text-[#7A4A23] dark:text-[#E7B78A]'}`}>
                            <span aria-hidden className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${x.ok ? 'bg-[#73967B]' : 'bg-[#E7B78A]'}`} />
                            <span className="min-w-0 break-words">{x.text}</span>
                          </li>
                        ))}
                        {more > 0 && (
                          <li className="text-[#586B5E] dark:text-[#A1B3A6]">
                            {lang === 'id' ? `+${more} bahan lain belum cukup` : `+${more} more not enough`}
                          </li>
                        )}
                      </ul>

                      {notEnough.length > 0 && (
                        <button type="button" onClick={() => setShortageFor(m)} aria-haspopup="dialog"
                          className="w-full min-h-[40px] px-3 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] inline-flex items-center justify-between hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]">
                          {lang === 'id' ? 'Lihat Semua Kekurangan' : 'View All Shortages'}
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}

                      <div className="mt-auto grid grid-cols-2 gap-2 pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                        <LiquidButton variant="primary" size="sm" onClick={() => onOpenRecipe(m.recipe)} className="w-full">
                          {lang === 'id' ? 'Buka Resep' : 'Open Recipe'}
                        </LiquidButton>
                        <LiquidButton variant="secondary" size="sm" className="w-full" disabled={shortage.lines.length === 0 || addedKeys.has(k)} onClick={() => addShortage(m)}
                          aria-label={lang === 'id' ? 'Tambahkan bahan yang kurang ke daftar belanja' : 'Add the missing ingredients to the shopping list'}
                          title={shortage.lines.length === 0 ? (shortage.toCheck.length ? (lang === 'id' ? 'Takaran perlu diperiksa' : 'Amounts need checking') : (lang === 'id' ? 'Semua bahan cukup' : 'Everything is in stock')) : undefined}>
                          <ShoppingBag className="w-3.5 h-3.5" />
                          {addedKeys.has(k) ? (lang === 'id' ? 'Sudah Ditambahkan' : 'Added') : (lang === 'id' ? '+ Belanja Bahan' : '+ Shop Ingredients')}
                        </LiquidButton>
                      </div>
                    </article>
                  );
                })}
              </div>
              <Pagination page={paged.page} totalPages={paged.totalPages} lang={lang} onPage={(p) => { setPage(p); resultsRef.current?.scrollIntoView({ block: 'start' }); }} />
            </>
          )}
        </section>
      )}
      {shortageFor && (() => {
        const m = shortageFor;
        const title = lang === 'id' ? m.recipe.titleId : m.recipe.titleEn;
        const notEnough = m.lines.filter((l) => l.state !== 'enough');
        const enoughCount = m.lines.length - notEnough.length;
        const k = resultKey(m);
        const shortage = shortageItems(m);
        const added = addedKeys.has(k);
        return (
          <ModalShell open onClose={() => setShortageFor(null)} maxWidth="max-w-lg" title={lang === 'id' ? 'Kekurangan Bahan' : 'Missing Ingredients'}>
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0">
                  <RecipeImage size="thumb" src={m.recipe.imageUrl} alt={title} category={m.recipe.category} cuisine={m.recipe.cuisine} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-2">{title}</p>
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {m.servings} {t.common.servings} · {lang === 'id' ? `${enoughCount} dari ${m.lines.length} bahan cukup` : `${enoughCount} of ${m.lines.length} ingredients in stock`} · {m.coveragePercent}% {t.kitchen.coverage.toLowerCase()}
                  </p>
                </div>
              </div>
              <dl className="max-h-[50dvh] overflow-y-auto overscroll-contain pr-1 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm" style={{ scrollbarWidth: 'thin' }}>
                {notEnough.map((l, i) => (
                  <React.Fragment key={i}>
                    <dt className="text-[#1E2E24] dark:text-[#EDF2EC] break-words">{ingName(l.ingredient)}</dt>
                    <dd className="font-mono-tabular text-right text-[#7A4A23] dark:text-[#E7B78A]">
                      {l.state === 'check' ? (lang === 'id' ? 'Takaran perlu diperiksa' : 'Amount needs checking') : qty(l.missing ?? 0, l.ingredient.unit)}
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
              {shortage.toCheck.length > 0 && (
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {lang === 'id'
                    ? 'Bahan dengan takaran yang perlu diperiksa tidak ditambahkan otomatis ke daftar belanja.'
                    : 'Ingredients whose amounts need checking are not added to the shopping list automatically.'}
                </p>
              )}
              <div className="flex gap-2 sm:justify-end pt-1">
                <LiquidButton variant="ghost" size="md" className="flex-1 sm:flex-none" onClick={() => setShortageFor(null)}>
                  {lang === 'id' ? 'Tutup' : 'Close'}
                </LiquidButton>
                <LiquidButton variant="primary" size="md" className="flex-1 sm:flex-none" disabled={shortage.lines.length === 0 || added} onClick={() => addShortage(m)}>
                  <ShoppingBag className="w-4 h-4" />
                  {added ? (lang === 'id' ? 'Sudah Ditambahkan' : 'Added') : (lang === 'id' ? 'Tambahkan ke Daftar Belanja' : 'Add to Shopping List')}
                </LiquidButton>
              </div>
            </div>
          </ModalShell>
        );
      })()}
      <ConfirmDialog
        open={confirmClear}
        title={lang === 'id' ? 'Kosongkan Stok Dapur?' : 'Empty Your Kitchen Stock?'}
        description={lang === 'id'
          ? `Seluruh daftar stok dapurmu (${draftPantry.length} bahan) akan dikosongkan dan disimpan. Resep tersimpan dan daftar belanja tidak terhapus.`
          : `Your whole kitchen stock list (${draftPantry.length} items) will be emptied and saved. Saved recipes and your shopping list stay.`}
        confirmLabel={lang === 'id' ? 'Kosongkan' : 'Clear'}
        cancelLabel={lang === 'id' ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => { setConfirmClear(false); setDraftPantry([]); onSavePantry([]); setMatchPantrySnapshot(null); setHasSearched(false); }}
      />
    </div>
  );
};
