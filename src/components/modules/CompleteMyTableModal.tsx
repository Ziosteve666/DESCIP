import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, Info, Plus, RefreshCw, Search, ShoppingBag, Trash2, UtensilsCrossed } from 'lucide-react';
import { recommendable } from '../../data/allergens';
import { countryLabel } from '../../data/catalogLabels';
import { useUserAllergens } from '../../context/UserAllergensContext';
import { AIRouteDecision } from '../../services/contracts';
import {
  addDish,
  roleOf,
  clampServings,
  composeMenu,
  HarmonyMode,
  MAX_SERVINGS,
  MenuPlan,
  MIN_SERVINGS,
  removeDish,
  replaceDish,
  ROLE_LABEL,
  scaleServings,
  STYLE_LABEL,
} from '../../services/menuHarmony';
import { Language, MealPlanEntry, MealStyle, Recipe } from '../../types/domain';
import { LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { CulinaryEmptyState, RecipeImage } from '../ui/IngredientIllustration';

export type TableDish = { recipe: Recipe; servings: number };

interface CompleteMyTableModalProps {
  open: boolean;
  initialMainRecipe: Recipe | null;
  allRecipes: Recipe[];
  lang: Language;
  aiDecision: AIRouteDecision;
  onRecordAIInvocation: (decision: AIRouteDecision, usedAI: boolean, note: string) => void;
  onClose: () => void;
  /** Adds the whole menu to one date and meal time (existing entries are kept, never replaced). */
  onPushToPlanner: (dishes: TableDish[], target: { dateISO: string; slot: MealPlanEntry['slot'] }) => void;
  onPushToShopping: (dishes: TableDish[]) => void;
  onOpenRecipe?: (recipe: Recipe) => void;
  /** Entries already planned, to warn before adding to a busy meal time. */
  mealPlan?: MealPlanEntry[];
  likedFlavors?: string[];
  excludedIngredients?: string[];
  dietPrefs?: string[];
}

const STYLES: MealStyle[] = ['daily', 'family', 'brothy', 'fresh'];
const SLOTS: { id: MealPlanEntry['slot']; id_: string; en: string }[] = [
  { id: 'breakfast', id_: 'Sarapan', en: 'Breakfast' },
  { id: 'lunch', id_: 'Makan Siang', en: 'Lunch' },
  { id: 'dinner', id_: 'Makan Malam', en: 'Dinner' },
  { id: 'snack', id_: 'Camilan', en: 'Snack' },
];
const field = 'w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm';
const labelCls = 'block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1.5';

/** Searchable recipe picker for a large catalogue (the input filters; the list shows up to 40 matches). */
const RecipePicker: React.FC<{
  recipes: Recipe[];
  value: string;
  onChange: (id: string) => void;
  lang: Language;
  label: string;
  placeholder: string;
}> = ({ recipes, value, onChange, lang, label, placeholder }) => {
  const isId = lang === 'id';
  const current = recipes.find((r) => r.id === value);
  const [query, setQuery] = useState('');
  const [openList, setOpenList] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const name = (r: Recipe) => (isId ? r.titleId : r.titleEn);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? recipes.filter((r) => `${r.titleId} ${r.titleEn}`.toLowerCase().includes(q)) : recipes;
    return list.slice(0, 40);
  }, [query, recipes]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpenList(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div ref={boxRef} className="relative">
      <label className={labelCls}>{label}</label>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#73967B]" />
        <input
          type="search"
          role="combobox"
          aria-expanded={openList}
          aria-label={label}
          value={openList ? query : current ? name(current) : ''}
          placeholder={placeholder}
          onFocus={() => { setQuery(''); setOpenList(true); }}
          onChange={(e) => { setQuery(e.target.value); setOpenList(true); }}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpenList(false); if (e.key === 'Enter' && matches[0]) { e.preventDefault(); onChange(matches[0].id); setOpenList(false); } }}
          title={current ? name(current) : undefined}
          className={`${field} pl-9`}
        />
      </div>
      {openList && (
        <ul role="listbox" className="absolute z-30 mt-1 w-full max-h-64 overflow-y-auto rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 shadow-lg py-1">
          {matches.length === 0 ? (
            <li className="px-3.5 py-2 text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Resep tidak ditemukan.' : 'No recipe found.'}</li>
          ) : matches.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                role="option"
                aria-selected={r.id === value}
                onClick={() => { onChange(r.id); setOpenList(false); }}
                className="w-full text-left px-3.5 py-2 text-sm hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B] flex items-center justify-between gap-2"
              >
                <span className="truncate">{name(r)}</span>
                <span className="text-[11px] text-[#73967B] shrink-0">{countryLabel(r.country, lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const CompleteMyTableModal: React.FC<CompleteMyTableModalProps> = ({
  open,
  initialMainRecipe,
  allRecipes,
  lang,
  aiDecision,
  onRecordAIInvocation,
  onClose,
  onPushToPlanner,
  onPushToShopping,
  onOpenRecipe,
  mealPlan = [],
  likedFlavors = [],
  excludedIngredients = [],
  dietPrefs = [],
}) => {
  const isId = lang === 'id';
  const userAllergens = useUserAllergens();
  // Main dishes: no publication blockers; dishes with the user's allergens stay out (an opened recipe stays selectable).
  const addable = useMemo(() => allRecipes.filter(
    (r) => !r.publicationBlocked && (r.id === initialMainRecipe?.id || recommendable(r, userAllergens, dietPrefs)),
  ), [allRecipes, initialMainRecipe?.id, userAllergens, dietPrefs]);
  const mainCandidates = useMemo(
    () => addable.filter((r) => r.id === initialMainRecipe?.id || roleOf(r) === 'main' || roleOf(r) === 'soup'),
    [addable, initialMainRecipe?.id],
  );
  const [selectedMainId, setSelectedMainId] = useState<string>(initialMainRecipe?.id || mainCandidates[0]?.id || '');
  const [style, setStyle] = useState<MealStyle>('daily');
  const [mode, setMode] = useState<HarmonyMode>('same');
  const [mainServings, setMainServings] = useState<number>(4);
  const [plan, setPlan] = useState<MenuPlan | null>(null);
  const [servings, setServings] = useState<Record<string, number>>({});
  const [overridden, setOverridden] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addId, setAddId] = useState('');
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [planDate, setPlanDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [planSlot, setPlanSlot] = useState<MealPlanEntry['slot']>('dinner');
  const sentRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    if (initialMainRecipe) {
      setSelectedMainId(initialMainRecipe.id);
      setMainServings(clampServings(initialMainRecipe.servings || 4));
    }
    setPlan(null);
    setNotice(null);
    setPlannerOpen(false);
    setAdding(false);
    sentRef.current = new Set();
  }, [initialMainRecipe?.id, open]);

  const ctx = { style, mode, userAllergens, dietPrefs, likedFlavors, excludedIngredients };

  const build = (m: HarmonyMode = mode) => {
    const main = allRecipes.find((r) => r.id === selectedMainId);
    if (!main) return;
    const next = composeMenu(main, allRecipes, { ...ctx, mode: m });
    setPlan(next);
    setNotice(null);
    setOverridden(new Set());
    setServings(Object.fromEntries(next.dishes.map((d) => [d.key, mainServings])));
    sentRef.current = new Set();
    if (aiDecision.providerId) {
      onRecordAIInvocation(aiDecision, false, `Deterministic ${style}/${m} menu for "${main.titleEn}" (AI not used)`);
    }
  };

  const changeMainServings = (n: number) => {
    const v = clampServings(n);
    setMainServings(v);
    if (plan) setServings((cur) => scaleServings(cur, overridden, plan.dishes.map((d) => d.key), v));
  };

  const setDishServings = (key: string, n: number) => {
    setServings((cur) => ({ ...cur, [key]: clampServings(n) }));
    setOverridden((o) => new Set(o).add(key));
  };

  const onReplace = (key: string) => {
    if (!plan) return;
    const next = replaceDish(plan, key, allRecipes, ctx);
    if (!next) {
      setNotice(isId ? 'Tidak ada alternatif lain yang cocok untuk peran ini.' : 'No other fitting option for this role.');
      return;
    }
    const newDish = next.dishes.find((d) => !plan.dishes.some((p) => p.key === d.key));
    setPlan(next);
    if (newDish) {
      setServings((cur) => {
        const { [key]: old, ...rest } = cur;
        return { ...rest, [newDish.key]: old ?? mainServings };
      });
      setOverridden((o) => {
        const n = new Set(o);
        if (n.delete(key)) n.add(newDish.key);
        return n;
      });
    }
    setNotice(null);
  };

  const onRemove = (key: string) => plan && setPlan(removeDish(plan, key));

  const onAdd = () => {
    if (!plan) return;
    const recipe = allRecipes.find((r) => r.id === addId);
    if (!recipe) return;
    const next = addDish(plan, recipe);
    if (!next) {
      setNotice(isId ? 'Hidangan ini sudah ada di susunan menu.' : 'This dish is already on the menu.');
      return;
    }
    const added = next.dishes[next.dishes.length - 1];
    setPlan(next);
    setServings((cur) => ({ ...cur, [added.key]: mainServings }));
    setAdding(false);
    setAddId('');
    setNotice(null);
  };

  const dishes = (): TableDish[] => (plan ? plan.dishes.map((d) => ({ recipe: d.recipe, servings: servings[d.key] ?? mainServings })) : []);
  const keyOf = (kind: string, extra = '') => `${kind}|${extra}|${dishes().map((d) => `${d.recipe.id}:${d.servings}`).join(',')}`;

  const pushShopping = () => {
    const k = keyOf('shop');
    if (sentRef.current.has(k)) return; // double-click or retry: the same menu is sent once
    sentRef.current.add(k);
    onPushToShopping(dishes());
  };

  const busySlot = mealPlan.filter((m) => m.dateISO === planDate && m.slot === planSlot).length;
  const pushPlanner = () => {
    const k = keyOf('plan', `${planDate}/${planSlot}`);
    if (sentRef.current.has(k)) return;
    sentRef.current.add(k);
    onPushToPlanner(dishes(), { dateISO: planDate, slot: planSlot });
  };

  const name = (r: Recipe) => (isId ? r.titleId : r.titleEn);
  const roleText = (role: keyof typeof ROLE_LABEL) => ROLE_LABEL[role][lang];
  const mainRecipe = allRecipes.find((r) => r.id === selectedMainId);

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-3xl" title={isId ? 'Lengkapi Hidangan' : 'Complete the Table'}>
      <div className="p-5 sm:p-6 space-y-5">
        <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">
          {isId ? 'Susun menu yang serasi untuk meja makanmu.' : 'Put together a well-matched menu for your table.'}
        </p>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_8rem] gap-3 items-end">
            <RecipePicker
              recipes={mainCandidates}
              value={selectedMainId}
              onChange={(id) => { setSelectedMainId(id); setPlan(null); }}
              lang={lang}
              label={isId ? 'Hidangan Utama' : 'Main Dish'}
              placeholder={isId ? 'Cari hidangan utama...' : 'Search a main dish...'}
            />
            <div>
              <label className={labelCls} htmlFor="cmt-servings">{isId ? 'Jumlah Porsi' : 'Servings'}</label>
              <input
                id="cmt-servings"
                type="number"
                min={MIN_SERVINGS}
                max={MAX_SERVINGS}
                value={mainServings}
                onChange={(e) => changeMainServings(Number(e.target.value))}
                className={`${field} tabular-nums`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="cmt-style">{isId ? 'Gaya Hidangan' : 'Meal Style'}</label>
              <select id="cmt-style" value={style} onChange={(e) => setStyle(e.target.value as MealStyle)} className={field}>
                {STYLES.map((s) => <option key={s} value={s}>{STYLE_LABEL[s][lang]}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="cmt-mode">{isId ? 'Keselarasan Masakan' : 'Cuisine Match'}</label>
              <select id="cmt-mode" value={mode} onChange={(e) => setMode(e.target.value as HarmonyMode)} className={field}>
                <option value="same">{isId ? 'Masakan Sejenis' : 'Same Cuisine'}</option>
                <option value="cross">{isId ? 'Lintas Negara' : 'Across Countries'}</option>
              </select>
            </div>
          </div>
          <LiquidButton variant="primary" onClick={() => build()} disabled={!mainRecipe} className="w-full">
            <UtensilsCrossed className="w-4 h-4" />
            {isId ? 'Susun Hidangan' : 'Build the Menu'}
          </LiquidButton>
        </div>

        {!plan ? (
          <CulinaryEmptyState
            compact
            title={isId ? 'Siap menyusun meja makanmu' : 'Ready to set your table'}
            description={isId
              ? 'Pilih hidangan utama, jumlah porsi, dan gaya hidangan, lalu tekan Susun Hidangan.'
              : 'Choose a main dish, servings and meal style, then press Build the Menu.'}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="font-display text-lg font-semibold text-[#304B3B] dark:text-[#EDF2EC]">{isId ? 'Susunan Menu' : 'Your Menu'}</h4>
              <span className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                {STYLE_LABEL[plan.style][lang]} · {plan.mode === 'same' ? (isId ? 'Masakan Sejenis' : 'Same Cuisine') : (isId ? 'Lintas Negara' : 'Across Countries')}
              </span>
            </div>

            {plan.limitedRoles.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#E7B78A]/20 border border-[#E7B78A]/50 text-xs text-[#304B3B] dark:text-[#EDF2EC] flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-start gap-2 min-w-0">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  {plan.mode === 'same'
                    ? (isId
                        ? `Pilihan ${countryLabel(plan.main.country, lang)} terbatas: belum ada resep untuk ${plan.limitedRoles.map(roleText).join(', ')}.`
                        : `Limited ${countryLabel(plan.main.country, lang)} options: no recipe yet for ${plan.limitedRoles.map(roleText).join(', ')}.`)
                    : (isId
                        ? `Belum ada resep yang sesuai untuk ${plan.limitedRoles.map(roleText).join(', ')}.`
                        : `No fitting recipe yet for ${plan.limitedRoles.map(roleText).join(', ')}.`)}
                </span>
                {plan.mode === 'same' && (
                  <LiquidButton variant="secondary" size="sm" onClick={() => { setMode('cross'); build('cross'); }}>
                    {isId ? 'Coba Lintas Negara' : 'Try Across Countries'}
                  </LiquidButton>
                )}
              </div>
            )}
            {plan.mode === 'cross' && (
              <p className="text-[11px] text-[#73967B]">
                {isId ? 'Lintas Negara memilih pendamping berdasarkan peran dan keseimbangan rasa, bukan klaim tradisi kuliner.' : 'Across Countries picks sides by role and flavour balance, not by a culinary tradition claim.'}
              </p>
            )}
            {notice && <p role="status" className="text-xs font-semibold text-[#9A5B22] dark:text-[#E7B78A]">{notice}</p>}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {plan.dishes.map((d) => (
                <div key={d.key} className="p-3 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 flex items-start gap-3 min-w-0">
                  <button type="button" onClick={() => onOpenRecipe?.(d.recipe)} className="w-16 h-16 rounded-2xl overflow-hidden shrink-0" aria-label={name(d.recipe)}>
                    <RecipeImage src={d.recipe.imageUrl} alt={name(d.recipe)} category={d.recipe.category} cuisine={d.recipe.cuisine} className="w-full h-full object-cover" />
                  </button>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-[11px] font-semibold text-[#73967B]">{roleText(d.role)}</p>
                    <button
                      type="button"
                      onClick={() => onOpenRecipe?.(d.recipe)}
                      title={name(d.recipe)}
                      className="block text-left font-display text-sm font-semibold text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-2 hover:underline"
                    >
                      {name(d.recipe)}
                    </button>
                    <label className="flex items-center gap-2">
                      <input
                        type="number"
                        min={MIN_SERVINGS}
                        max={MAX_SERVINGS}
                        value={servings[d.key] ?? mainServings}
                        onChange={(e) => setDishServings(d.key, Number(e.target.value))}
                        aria-label={isId ? `Porsi ${name(d.recipe)}` : `Servings for ${name(d.recipe)}`}
                        className="w-16 min-h-[36px] px-2 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs tabular-nums"
                      />
                      <span className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'porsi' : 'servings'}</span>
                    </label>
                  </div>
                  {d.role !== 'main' && (
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onReplace(d.key)}
                        aria-label={isId ? `Ganti ${name(d.recipe)}` : `Replace ${name(d.recipe)}`}
                        title={isId ? 'Ganti' : 'Replace'}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-[#FAF8F2] dark:bg-[#111914] hover:bg-[#DDE7D5] flex items-center justify-center text-[#304B3B] dark:text-[#DDE7D5]"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(d.key)}
                        aria-label={isId ? `Hapus ${name(d.recipe)} dari menu` : `Remove ${name(d.recipe)} from the menu`}
                        title={isId ? 'Hapus dari menu' : 'Remove from menu'}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-[#FAF8F2] dark:bg-[#111914] hover:bg-[#C65243]/15 flex items-center justify-center text-[#C65243]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {adding ? (
              <div className="p-3 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-2 items-end">
                <RecipePicker
                  recipes={addable.filter((r) => !plan.dishes.some((d) => d.recipe.id === r.id))}
                  value={addId}
                  onChange={setAddId}
                  lang={lang}
                  label={isId ? 'Tambah Hidangan' : 'Add a Dish'}
                  placeholder={isId ? 'Cari resep...' : 'Search recipes...'}
                />
                <LiquidButton variant="ghost" onClick={() => { setAdding(false); setAddId(''); }}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
                <LiquidButton variant="primary" disabled={!addId} onClick={onAdd}>{isId ? 'Tambah' : 'Add'}</LiquidButton>
              </div>
            ) : (
              <LiquidButton variant="ghost" onClick={() => setAdding(true)}>
                <Plus className="w-4 h-4" /> {isId ? 'Tambah Hidangan' : 'Add a Dish'}
              </LiquidButton>
            )}

            {plannerOpen && (
              <div className="p-3 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="cmt-date">{isId ? 'Tanggal' : 'Date'}</label>
                    <input id="cmt-date" type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} className={field} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="cmt-slot">{isId ? 'Waktu Makan' : 'Meal Time'}</label>
                    <select id="cmt-slot" value={planSlot} onChange={(e) => setPlanSlot(e.target.value as MealPlanEntry['slot'])} className={field}>
                      {SLOTS.map((s) => <option key={s.id} value={s.id}>{isId ? s.id_ : s.en}</option>)}
                    </select>
                  </div>
                </div>
                {busySlot > 0 && (
                  <p className="text-xs text-[#9A5B22] dark:text-[#E7B78A]">
                    {isId
                      ? `Waktu makan ini sudah berisi ${busySlot} menu. Menu baru ditambahkan dan menu yang ada tidak dihapus.`
                      : `This meal time already has ${busySlot} dish(es). The new menu is added and nothing is removed.`}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <LiquidButton variant="ghost" onClick={() => setPlannerOpen(false)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
                  <LiquidButton variant="primary" disabled={!planDate} onClick={pushPlanner}>
                    <CalendarPlus className="w-4 h-4" /> {isId ? 'Masukkan ke Rencana Makan' : 'Add to Meal Planner'}
                  </LiquidButton>
                </div>
              </div>
            )}

            <div className="sticky bottom-0 -mx-5 sm:-mx-6 px-5 sm:px-6 py-3 bg-[#FAF8F2]/95 dark:bg-[#16201A]/95 backdrop-blur-md border-t border-[#304B3B]/10 flex flex-wrap items-center justify-end gap-2">
              <LiquidButton variant="secondary" onClick={() => setPlannerOpen(true)} disabled={plannerOpen}>
                <CalendarPlus className="w-4 h-4" /> {isId ? 'Ke Rencana Makan' : 'To Meal Planner'}
              </LiquidButton>
              <LiquidButton variant="primary" onClick={pushShopping}>
                <ShoppingBag className="w-4 h-4" /> {isId ? 'Ke Daftar Belanja' : 'To Shopping List'}
              </LiquidButton>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
