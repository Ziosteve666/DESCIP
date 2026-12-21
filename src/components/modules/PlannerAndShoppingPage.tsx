import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { COMMON_UNITS, formatUnitLabel, INGREDIENT_CATEGORIES, INGREDIENT_MAP } from '../../data/ingredients';

const INGREDIENT_LIST = Object.values(INGREDIENT_MAP);
import { subtractPantryFromShopping } from '../../data/recipes';
import { tDict } from '../../i18n/translations';
import {
  IngredientCategory,
  Language,
  MealPlanEntry,
  PantryItem,
  Recipe,
  ShoppingListItem,
} from '../../types/domain';
import { ConfirmDialog, IOSCheckbox, IOSToggle, LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { CulinaryEmptyState, RecipeImage } from '../ui/IngredientIllustration';

interface PlannerAndShoppingPageProps {
  initialTab: 'planner' | 'shopping';
  recipes: Recipe[];
  pantry: PantryItem[];
  mealPlan: MealPlanEntry[];
  shoppingList: ShoppingListItem[];
  lang: Language;
  onSaveMealPlan: (entries: MealPlanEntry[]) => void;
  onSaveShoppingList: (items: ShoppingListItem[]) => void;
  /** QA04: move purchased items into Dapur Saya (guarded against double transfer by the app). */
  onMovePurchasedToPantry?: () => void;
  onGenerateShoppingFromPlan: (entries: MealPlanEntry[]) => void;
  onOpenRecipe: (recipe: Recipe) => void;
}

function getWeekDates(weekOffset = 0): { dateISO: string; labelId: string; labelEn: string }[] {
  const days = [];
  const now = new Date();
  now.setDate(now.getDate() + weekOffset * 7);
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const dateISO = d.toISOString().slice(0, 10);
    days.push({
      dateISO,
      labelId: d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }),
      labelEn: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }),
    });
  }
  return days;
}

export const PlannerAndShoppingPage: React.FC<PlannerAndShoppingPageProps> = ({
  initialTab,
  recipes,
  pantry,
  mealPlan,
  shoppingList,
  lang,
  onSaveMealPlan,
  onSaveShoppingList,
  onMovePurchasedToPantry,
  onGenerateShoppingFromPlan,
  onOpenRecipe,
}) => {
  const t = tDict(lang);
  const [tab, setTab] = useState<'planner' | 'shopping'>(initialTab);
  const [viewMode, setViewMode] = useState<'weekly' | 'daily'>('weekly');
  const [weekOffset, setWeekOffset] = useState(0);
  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset]);
  const [selectedDay, setSelectedDay] = useState(() => getWeekDates(0)[0].dateISO);
  const todayISO = new Date().toISOString().slice(0, 10);

  // Add Meal Modal
  const [addSlotModal, setAddSlotModal] = useState<{ dateISO: string; slot: MealPlanEntry['slot'] } | null>(null);
  const [pickedRecipeId, setPickedRecipeId] = useState(recipes[0]?.id || '');
  const [pickedServings, setPickedServings] = useState(4);

  // Move Meal Modal
  const [movingEntry, setMovingEntry] = useState<MealPlanEntry | null>(null);
  const [moveTargetDate, setMoveTargetDate] = useState(weekDates[0].dateISO);
  const [moveTargetSlot, setMoveTargetSlot] = useState<MealPlanEntry['slot']>('lunch');

  // Shopping List controls
  const [excludeKitchen, setExcludeKitchen] = useState(true);
  const [manualName, setManualName] = useState('');
  const [manualQty, setManualQty] = useState(1);
  const [manualUnit, setManualUnit] = useState<string>('pcs');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmMoveOpen, setConfirmMoveOpen] = useState(false);

  const recipeMap = useMemo(() => Object.fromEntries(recipes.map((r) => [r.id, r])), [recipes]);

  const slots: { id: MealPlanEntry['slot']; labelId: string; labelEn: string }[] = [
    { id: 'breakfast', labelId: 'Sarapan', labelEn: 'Breakfast' },
    { id: 'lunch', labelId: 'Makan Siang', labelEn: 'Lunch' },
    { id: 'dinner', labelId: 'Makan Malam', labelEn: 'Dinner' },
    { id: 'snack', labelId: 'Camilan', labelEn: 'Snack' },
  ];

  const handleConfirmAddMeal = () => {
    if (!addSlotModal || !pickedRecipeId) return;
    const entry: MealPlanEntry = {
      id: `mp_${Date.now()}`,
      dateISO: addSlotModal.dateISO,
      slot: addSlotModal.slot,
      recipeId: pickedRecipeId,
      servings: pickedServings,
    };
    onSaveMealPlan([...mealPlan, entry]);
    setAddSlotModal(null);
  };

  const handleMoveMeal = () => {
    if (!movingEntry) return;
    onSaveMealPlan(
      mealPlan.map((m) =>
        m.id === movingEntry.id ? { ...m, dateISO: moveTargetDate, slot: moveTargetSlot } : m
      )
    );
    setMovingEntry(null);
  };

  const visibleShoppingItems = useMemo(
    () => subtractPantryFromShopping(shoppingList, pantry, excludeKitchen),
    [shoppingList, pantry, excludeKitchen]
  );

  const groupedShopping = useMemo(() => {
    const groups = new Map<IngredientCategory, typeof visibleShoppingItems>();
    visibleShoppingItems.forEach((item) => {
      const cat: IngredientCategory = (item.ingredientId && INGREDIENT_MAP[item.ingredientId]?.category) || 'other';
      const arr = groups.get(cat) || [];
      arr.push(item);
      groups.set(cat, arr);
    });
    return INGREDIENT_CATEGORIES.map((c) => ({
      cat: c,
      items: groups.get(c.id) || [],
    })).filter((g) => g.items.length > 0);
  }, [visibleShoppingItems]);

  const purchasedCount = shoppingList.filter((i) => i.purchased).length;
  const remainingCount = visibleShoppingItems.filter((i) => !i.purchased).length;

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !(manualQty > 0)) return;
    // QA07: a name that matches the Ingredient Master keeps its Ingredient ID; anything else stays a custom item.
    const hit = INGREDIENT_LIST.find((i) => [i.nameId, i.nameEn].some((n) => n.toLowerCase() === manualName.trim().toLowerCase()));
    const next: ShoppingListItem = {
      id: `shop_${Date.now()}`,
      nameId: hit ? hit.nameId : manualName.trim(),
      nameEn: hit ? hit.nameEn : manualName.trim(),
      ...(hit ? { ingredientId: hit.id } : {}),
      quantity: manualQty,
      unit: manualUnit,
      purchased: false,
      sourceLabel: lang === 'id' ? 'Manual' : 'Manual',
    };
    onSaveShoppingList([next, ...shoppingList]);
    setManualName('');
    setManualQty(1);
  };

  const daysToShow =
    viewMode === 'daily'
      ? weekDates.filter((d) => d.dateISO === selectedDay).length > 0
        ? weekDates.filter((d) => d.dateISO === selectedDay)
        : [weekDates[0]]
      : weekDates;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {t.planner.title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('planner')}
            className={`min-h-[44px] px-4 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'planner'
                ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            {t.planner.plannerTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('shopping')}
            className={`min-h-[44px] px-4 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'shopping'
                ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            {t.planner.shoppingTab} ({remainingCount})
          </button>
        </div>
      </div>

      {tab === 'planner' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('weekly')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  viewMode === 'weekly'
                    ? 'bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]'
                    : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6]'
                }`}
              >
                {lang === 'id' ? 'Mingguan (7 Hari)' : 'Weekly View'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('daily')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  viewMode === 'daily'
                    ? 'bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]'
                    : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6]'
                }`}
              >
                {lang === 'id' ? 'Harian' : 'Daily View'}
              </button>

              <div className="flex items-center gap-1 ml-1 bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w - 1)}
                  aria-label={lang === 'id' ? 'Minggu sebelumnya' : 'Previous week'}
                  className="p-1.5 rounded-lg hover:bg-[#FAF8F2] dark:hover:bg-[#111914] text-[#586B5E]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className="px-2 py-1 text-[11px] font-semibold text-[#304B3B] dark:text-[#DDE7D5]"
                >
                  {weekOffset === 0
                    ? lang === 'id'
                      ? 'Minggu Ini'
                      : 'This Week'
                    : weekOffset > 0
                    ? `+${weekOffset} ${lang === 'id' ? 'mg' : 'wk'}`
                    : `${weekOffset} ${lang === 'id' ? 'mg' : 'wk'}`}
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w + 1)}
                  aria-label={lang === 'id' ? 'Minggu berikutnya' : 'Next week'}
                  className="p-1.5 rounded-lg hover:bg-[#FAF8F2] dark:hover:bg-[#111914] text-[#586B5E]"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {viewMode === 'daily' && (
                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs"
                >
                  {weekDates.map((d) => (
                    <option key={d.dateISO} value={d.dateISO}>
                      {lang === 'id' ? d.labelId : d.labelEn}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <LiquidButton
              variant="peach"
              disabled={mealPlan.length === 0}
              onClick={() => {
                onGenerateShoppingFromPlan(mealPlan);
                setTab('shopping');
              }}
            >
              <Sparkles className="w-4 h-4" />
              {lang === 'id' ? 'Buat Daftar Belanja' : 'Build Shopping List'}
            </LiquidButton>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 auto-rows-fr">
            {daysToShow.map((day) => {
              const isToday = day.dateISO === todayISO;
              return (
                <div
                  key={day.dateISO}
                  className={`p-4 rounded-3xl bg-white dark:bg-[#18231C] space-y-3 border ${
                    isToday
                      ? 'border-[#304B3B] dark:border-[#83A88B] shadow-md'
                      : 'border-[#304B3B]/10 dark:border-[#DDE7D5]/12'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-[#304B3B]/10 pb-2">
                    <h3 className="font-display text-base font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                      {lang === 'id' ? day.labelId : day.labelEn}
                    </h3>
                    {isToday && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]">
                        {lang === 'id' ? 'Hari Ini' : 'Today'}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {slots.map((slot) => {
                      const entries = mealPlan.filter((m) => m.dateISO === day.dateISO && m.slot === slot.id);
                      return (
                        <div key={slot.id} className="p-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#73967B]">
                              {lang === 'id' ? slot.labelId : slot.labelEn}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAddSlotModal({ dateISO: day.dateISO, slot: slot.id })}
                              className="text-[11px] font-semibold text-[#304B3B] dark:text-[#DDE7D5] inline-flex items-center gap-0.5 hover:underline"
                            >
                              <Plus className="w-3 h-3" /> {t.common.add}
                            </button>
                          </div>

                          {entries.map((entry) => {
                            const rec = recipeMap[entry.recipeId];
                            if (!rec) return null;
                            return (
                              <div
                                key={entry.id}
                                className="p-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 flex items-center justify-between gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenRecipe(rec)}
                                  className="flex items-center gap-2 text-left min-w-0 flex-1"
                                >
                                  <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                                    <RecipeImage
                                      src={rec.imageUrl}
                                      alt={lang === 'id' ? rec.titleId : rec.titleEn}
                                      category={rec.category}
                                      cuisine={rec.cuisine}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold truncate text-[#1E2E24] dark:text-[#EDF2EC]">
                                      {lang === 'id' ? rec.titleId : rec.titleEn}
                                    </p>
                                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
                                      {entry.servings} {t.common.servings}
                                    </p>
                                  </div>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    aria-label="Decrease servings"
                                    onClick={() =>
                                      onSaveMealPlan(
                                        mealPlan.map((m) =>
                                          m.id === entry.id ? { ...m, servings: Math.max(1, m.servings - 1) } : m
                                        )
                                      )
                                    }
                                    className="p-1 text-[#586B5E] hover:text-[#304B3B]"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Increase servings"
                                    onClick={() =>
                                      onSaveMealPlan(
                                        mealPlan.map((m) =>
                                          m.id === entry.id ? { ...m, servings: Math.min(20, m.servings + 1) } : m
                                        )
                                      )
                                    }
                                    className="p-1 text-[#586B5E] hover:text-[#304B3B]"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title={lang === 'id' ? 'Pindah jadwal' : 'Move'}
                                    onClick={() => {
                                      setMovingEntry(entry);
                                      setMoveTargetDate(entry.dateISO);
                                      setMoveTargetSlot(entry.slot);
                                    }}
                                    className="p-1 text-[#586B5E] hover:text-[#304B3B]"
                                  >
                                    <ArrowRightLeft className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title={t.common.delete}
                                    onClick={() => onSaveMealPlan(mealPlan.filter((m) => m.id !== entry.id))}
                                    className="p-1 text-[#C65243]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Smart Shopping Controls */}
          <div className="p-5 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <IOSToggle
                  checked={excludeKitchen}
                  onChange={setExcludeKitchen}
                  label={lang === 'id' ? 'Perhitungkan stok Dapur Saya' : 'Count My Kitchen stock'}
                />
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] pl-1">
                  {lang === 'id' ? 'Kebutuhan belanja dikurangi bahan yang sudah tersedia.' : 'What you need to buy minus what you already have.'}
                </p>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] pl-1 tabular-nums">
                  {lang === 'id'
                    ? `${purchasedCount} sudah dibeli · ${remainingCount} belum dibeli`
                    : `${purchasedCount} bought · ${remainingCount} still to buy`}
                </p>
                {purchasedCount + remainingCount > 0 && (
                  <div className="h-1.5 w-48 rounded-full bg-[#DDE7D5] dark:bg-[#24342B] overflow-hidden" role="progressbar"
                    aria-valuemin={0} aria-valuemax={purchasedCount + remainingCount} aria-valuenow={purchasedCount}
                    aria-label={lang === 'id' ? 'Progres belanja' : 'Shopping progress'}>
                    <div className="h-full bg-[#304B3B] dark:bg-[#73967B]" style={{ width: `${Math.round((purchasedCount / (purchasedCount + remainingCount)) * 100)}%` }} />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onMovePurchasedToPantry && (
                  <LiquidButton
                    variant="secondary"
                    size="md"
                    disabled={purchasedCount === 0}
                    onClick={() => setConfirmMoveOpen(true)}
                  >
                    {lang === 'id' ? 'Pindahkan ke Dapur Saya' : 'Move to My Kitchen'}
                  </LiquidButton>
                )}
                <LiquidButton
                  variant="ghost"
                  size="md"
                  disabled={purchasedCount === 0}
                  onClick={() => setConfirmClearOpen(true)}
                >
                  {t.planner.clearPurchased}
                </LiquidButton>
              </div>
            </div>

            {/* QA07-R02 CP04: one responsive grid, labels above inputs, equal heights, bottom-aligned action. */}
            <form onSubmit={handleAddManualItem} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_9rem_auto] gap-3 items-end">
              <label className="col-span-2 sm:col-span-1 flex flex-col gap-1.5 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6] min-w-0">
                <span>{lang === 'id' ? 'Bahan' : 'Ingredient'}</span>
                <input
                  type="text"
                  list="descip-ingredient-master"
                  value={manualName}
                  onChange={(e) => {
                    setManualName(e.target.value);
                    const hit = INGREDIENT_LIST.find((i) => (lang === 'id' ? i.nameId : i.nameEn).toLowerCase() === e.target.value.trim().toLowerCase());
                    if (hit) setManualUnit(hit.defaultUnit);
                  }}
                  placeholder={lang === 'id' ? 'Cari atau tambah bahan...' : 'Search or add an ingredient...'}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm font-normal"
                />
                <datalist id="descip-ingredient-master">
                  {INGREDIENT_LIST.map((i) => <option key={i.id} value={lang === 'id' ? i.nameId : i.nameEn} />)}
                </datalist>
              </label>
              <label className="flex flex-col gap-1.5 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6] min-w-0">
                <span>{lang === 'id' ? 'Jumlah' : 'Amount'}</span>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  inputMode="decimal"
                  value={manualQty}
                  onChange={(e) => setManualQty(Number(e.target.value))}
                  aria-invalid={!(manualQty > 0)}
                  className="w-full min-h-[44px] px-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm tabular-nums font-normal"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6] min-w-0">
                <span>{lang === 'id' ? 'Satuan' : 'Unit'}</span>
                <select
                  value={manualUnit}
                  onChange={(e) => setManualUnit(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm font-normal"
                >
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatUnitLabel(u, lang)}
                    </option>
                  ))}
                </select>
              </label>
              <LiquidButton type="submit" variant="primary" className="col-span-2 sm:col-span-1 w-full sm:w-auto" disabled={!manualName.trim() || !(manualQty > 0)}>
                <Plus className="w-4 h-4" />
                {lang === 'id' ? 'Tambah' : 'Add'}
              </LiquidButton>
            </form>
          </div>

          {visibleShoppingItems.length === 0 ? (
            <CulinaryEmptyState
              compact
              title={lang === 'id' ? 'Daftar belanja masih kosong' : 'Your shopping list is empty'}
              description={
                lang === 'id'
                  ? 'Tambahkan bahan dari resep, rencana makan, atau secara manual.'
                  : 'Add ingredients from a recipe, the meal plan, or by hand.'
              }
              actionLabel={lang === 'id' ? 'Buka Rencana Makan' : 'Open Meal Plan'}
              onAction={() => setTab('planner')}
            />
          ) : (
            <div className="space-y-4">
              {groupedShopping.map(({ cat, items }) => (
                <div
                  key={cat.id}
                  className="rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 overflow-hidden"
                >
                  <div className="px-5 py-2.5 bg-[#FAF8F2] dark:bg-[#111914] border-b border-[#304B3B]/8 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                      {lang === 'id' ? cat.labelId : cat.labelEn}
                    </span>
                    <span className="text-[11px] font-medium text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
                      {items.length}
                    </span>
                  </div>
                  <div className="divide-y divide-[#304B3B]/8">
                    {items.map((item) => (
                      <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <IOSCheckbox
                            checked={item.purchased}
                            onChange={(checked) =>
                              onSaveShoppingList(
                                shoppingList.map((s) => (s.id === item.id ? { ...s, purchased: checked } : s))
                              )
                            }
                            label={lang === 'id' ? item.nameId : item.nameEn}
                          />
                          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] pl-8 truncate">
                            {lang === 'en' ? ({ 'Rencana Makan': 'Meal Plan', 'Dapur Mingguan': 'Weekly Kitchen' } as Record<string, string>)[item.sourceLabel] ?? item.sourceLabel : item.sourceLabel}
                            {item.coveredByKitchenQty > 0 && (
                              <span className="text-[#73967B] ml-2">
                                · {lang === 'id' ? 'terkurangi stok dapur' : 'reduced by kitchen stock'} (
                                {item.coveredByKitchenQty} {formatUnitLabel(item.unit, lang)})
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={0.1}
                            step="1"
                            value={item.quantity}
                            onChange={(e) =>
                              onSaveShoppingList(
                                shoppingList.map((s) =>
                                  s.id === item.id ? { ...s, quantity: Math.max(0.1, Number(e.target.value) || 1) } : s
                                )
                              )
                            }
                            className="w-16 px-2 py-1 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-mono-tabular text-right"
                          />
                          <span className="text-xs font-medium text-[#586B5E] dark:text-[#A1B3A6] w-12">
                            {formatUnitLabel(item.unit, lang)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSaveShoppingList(shoppingList.filter((s) => s.id !== item.id))}
                            className="p-1.5 text-[#C65243]"
                            aria-label={lang === 'id' ? 'Hapus item' : 'Delete item'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Meal Modal */}
      <ModalShell
        open={!!addSlotModal}
        onClose={() => setAddSlotModal(null)}
        maxWidth="max-w-md"
        title={lang === 'id' ? 'Jadwalkan Resep' : 'Schedule Meal'}
      >
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">{lang === 'id' ? 'Pilih Resep' : 'Choose Recipe'}</label>
            <select
              value={pickedRecipeId}
              onChange={(e) => setPickedRecipeId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
            >
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {lang === 'id' ? r.titleId : r.titleEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.common.servings}</label>
            <input
              type="number"
              min={1}
              value={pickedServings}
              onChange={(e) => setPickedServings(Math.max(1, Number(e.target.value)))}
              className="w-full px-3 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <LiquidButton variant="ghost" onClick={() => setAddSlotModal(null)}>
              {t.common.cancel}
            </LiquidButton>
            <LiquidButton variant="primary" onClick={handleConfirmAddMeal}>
              {t.common.save}
            </LiquidButton>
          </div>
        </div>
      </ModalShell>

      {/* Move Meal Modal */}
      <ModalShell
        open={!!movingEntry}
        onClose={() => setMovingEntry(null)}
        maxWidth="max-w-md"
        title={lang === 'id' ? 'Pindahkan Jadwal Makan' : 'Move Planned Meal'}
      >
        <div className="p-6 space-y-4">
          <select
            value={moveTargetDate}
            onChange={(e) => setMoveTargetDate(e.target.value)}
            className="w-full px-3 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
          >
            {weekDates.map((d) => (
              <option key={d.dateISO} value={d.dateISO}>
                {lang === 'id' ? d.labelId : d.labelEn}
              </option>
            ))}
          </select>
          <select
            value={moveTargetSlot}
            onChange={(e) => setMoveTargetSlot(e.target.value as MealPlanEntry['slot'])}
            className="w-full px-3 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
          >
            {slots.map((s) => (
              <option key={s.id} value={s.id}>
                {lang === 'id' ? s.labelId : s.labelEn}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <LiquidButton variant="ghost" onClick={() => setMovingEntry(null)}>
              {t.common.cancel}
            </LiquidButton>
            <LiquidButton variant="primary" onClick={handleMoveMeal}>
              {t.common.confirm}
            </LiquidButton>
          </div>
        </div>
      </ModalShell>

      <ConfirmDialog
        open={confirmMoveOpen}
        title={lang === 'id' ? 'Pindahkan ke Dapur Saya?' : 'Move to My Kitchen?'}
        description={
          lang === 'id'
            ? `${purchasedCount} item yang sudah dicentang ditambahkan ke stok Dapur Saya lalu dihapus dari daftar belanja. Item yang sudah pernah dipindah tidak ditambahkan lagi.`
            : `${purchasedCount} checked items are added to your My Kitchen stock and removed from the shopping list. Items moved before are never added again.`
        }
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        onCancel={() => setConfirmMoveOpen(false)}
        onConfirm={() => {
          setConfirmMoveOpen(false);
          onMovePurchasedToPantry?.();
        }}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title={lang === 'id' ? 'Hapus Item Sudah Dibeli?' : 'Clear Purchased Items?'}
        description={
          lang === 'id'
            ? `${purchasedCount} item yang sudah dicentang akan dihapus dari daftar belanja.`
            : `${purchasedCount} checked items will be removed from your shopping list.`
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        danger
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          onSaveShoppingList(shoppingList.filter((i) => !i.purchased));
          setConfirmClearOpen(false);
        }}
      />
    </div>
  );
};
