import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  ImageOff,
  Lock,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
} from 'lucide-react';
import { COMMON_UNITS, formatUnitLabel, INITIAL_INGREDIENTS } from '../../data/ingredients';
import { MEDIA_LIBRARY_ASSETS } from '../../data/recipes';
import { tDict } from '../../i18n/translations';
import { validateOfficialRecipeForPublish } from '../../services/catalogService';
import {
  IngredientMasterItem,
  Language,
  MediaAssetItem,
  Recipe,
  RecipeDifficulty,
  RecipeIngredient,
  RecipeStep,
} from '../../types/domain';
import { ConfirmDialog, LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { RecipeImage } from '../ui/IngredientIllustration';

export interface RecipeEditorModalProps {
  open: boolean;
  mode: 'personal' | 'official';
  recipe: Recipe | null;
  lang: Language;
  categories: string[];
  countries: string[];
  cuisines?: string[];
  ingredientsMaster?: IngredientMasterItem[];
  mediaLibrary?: MediaAssetItem[];
  pairableRecipes?: Recipe[];
  isCatalogDraft?: boolean;
  onClose: () => void;
  onSave: (recipe: Recipe, targetStatus: Recipe['status']) => void;
  onPreview?: (recipe: Recipe) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

const FLAVOR_CHOICES = ['Savory', 'Fresh', 'Spicy', 'Sweet', 'Umami', 'Herbaceous', 'Rich', 'Tangy'];
const DIETARY_CHOICES = ['Halal', 'Vegetarian', 'Gluten-Free', 'Dairy-Free'];
const ALLERGEN_CHOICES = ['Peanut', 'Tree Nut', 'Shellfish', 'Fish', 'Egg', 'Dairy', 'Soy', 'Gluten'];
const TABLE_ROLE_CHOICES: { value: NonNullable<Recipe['tableRole']>; labelId: string; labelEn: string }[] = [
  { value: 'main', labelId: 'Lauk Utama', labelEn: 'Main Dish' },
  { value: 'soup', labelId: 'Sup / Kuah', labelEn: 'Soup / Broth' },
  { value: 'side', labelId: 'Sayur / Lauk Pendamping', labelEn: 'Side / Vegetable' },
  { value: 'sambal', labelId: 'Sambal / Saus', labelEn: 'Sambal / Condiment' },
  { value: 'staple', labelId: 'Karbo / Nasi & Mi', labelEn: 'Staple / Rice & Noodles' },
  { value: 'drink', labelId: 'Minuman / Pencuci Mulut', labelEn: 'Drink / Dessert' },
];

const DEFAULT_CUISINES = ['Indonesian', 'Chinese', 'Thai', 'Malaysian', 'Vietnamese', 'Singaporean', 'Fusion'];

export const RecipeEditorModal: React.FC<RecipeEditorModalProps> = ({
  open,
  mode,
  recipe,
  lang,
  categories,
  countries,
  cuisines = DEFAULT_CUISINES,
  ingredientsMaster = INITIAL_INGREDIENTS,
  mediaLibrary = [],
  pairableRecipes = [],
  isCatalogDraft = false,
  onClose,
  onSave,
  onPreview,
  onToast,
}) => {
  const isId = lang === 'id';
  const t = tDict(lang);

  const [draft, setDraft] = useState<Recipe | null>(null);
  const [cookMinutes, setCookMinutes] = useState<number>(20);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [quickPickIngId, setQuickPickIngId] = useState<string>(ingredientsMaster[0]?.id || '');
  const [activeIngAutocompleteIdx, setActiveIngAutocompleteIdx] = useState<number | null>(null);
  const [pairingSearch, setPairingSearch] = useState('');

  useEffect(() => {
    if (open && recipe) {
      const initialCook =
        typeof recipe.cookMinutes === 'number'
          ? recipe.cookMinutes
          : Math.max(5, (recipe.durationMinutes || 30) - (recipe.prepMinutes || 0));
      setDraft({
        ...recipe,
        flavors: recipe.flavors || [],
        dietaryTags: recipe.dietaryTags || [],
        allergens: recipe.allergens || [],
        equipment: recipe.equipment || [],
        ingredients: recipe.ingredients || [],
        steps: recipe.steps || [],
        tipsId: recipe.tipsId || [],
        tipsEn: recipe.tipsEn || [],
        alternativesId: recipe.alternativesId || [],
        alternativesEn: recipe.alternativesEn || [],
        pairedDishIds: recipe.pairedDishIds || [],
      });
      setCookMinutes(initialCook);
      setDirty(false);
      setActiveIngAutocompleteIdx(null);
      setPairingSearch('');
    } else if (!open) {
      setDraft(null);
      setDirty(false);
    }
  }, [open, recipe]);

  const galleryAssets = useMemo(() => {
    const map = new Map<string, { id: string; title: string; url: string }>();
    MEDIA_LIBRARY_ASSETS.forEach((a) => map.set(a.url, a));
    mediaLibrary.forEach((m) => {
      if (m.url && !map.has(m.url)) {
        map.set(m.url, { id: m.id, title: m.title, url: m.url });
      }
    });
    return Array.from(map.values()).slice(0, 11);
  }, [mediaLibrary]);

  const cuisineOptions = useMemo(() => {
    const set = new Set([...cuisines, ...DEFAULT_CUISINES]);
    if (draft?.cuisine) set.add(draft.cuisine);
    return Array.from(set);
  }, [cuisines, draft?.cuisine]);

  const filteredPairableRecipes = useMemo(() => {
    if (!draft) return [];
    const q = pairingSearch.trim().toLowerCase();
    return pairableRecipes
      .filter((r) => r.id !== draft.id && r.status === 'published')
      .filter((r) => !q || `${r.titleId} ${r.titleEn} ${r.country}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [pairableRecipes, draft, pairingSearch]);

  const patchDraft = (patch: Partial<Recipe>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const handlePrepChange = (nextPrep: number) => {
    const cleanPrep = Math.max(0, nextPrep);
    patchDraft({
      prepMinutes: cleanPrep,
      cookMinutes,
      durationMinutes: Math.max(1, cleanPrep + cookMinutes),
    });
  };

  const handleCookChange = (nextCook: number) => {
    const cleanCook = Math.max(0, nextCook);
    setCookMinutes(cleanCook);
    patchDraft({
      cookMinutes: cleanCook,
      durationMinutes: Math.max(1, (draft?.prepMinutes || 0) + cleanCook),
    });
  };

  const requestClose = () => {
    if (dirty) {
      setConfirmDiscardOpen(true);
    } else {
      onClose();
    }
  };

  const buildNormalizedRecipe = (targetStatus: Recipe['status']): Recipe | null => {
    if (!draft) return null;
    const now = new Date().toISOString();
    const prep = Math.max(0, draft.prepMinutes || 0);
    const cook = Math.max(0, cookMinutes);
    return {
      ...draft,
      titleId: draft.titleId.trim() || draft.titleEn.trim(),
      titleEn: draft.titleEn.trim() || draft.titleId.trim(),
      prepMinutes: prep,
      cookMinutes: cook,
      durationMinutes: Math.max(1, prep + cook),
      status: targetStatus,
      updatedAt: now,
    };
  };

  const handleCommit = (targetStatus: Recipe['status']) => {
    if (!draft) return;

    if (targetStatus === 'published' && mode === 'official') {
      const check = validateOfficialRecipeForPublish(draft, isId);
      if (!check.valid) {
        onToast(
          'error',
          isId ? 'Resep belum memenuhi syarat terbit' : 'Recipe incomplete for publishing',
          check.errors[0]
        );
        return;
      }
    } else if (!draft.titleId.trim() && !draft.titleEn.trim()) {
      onToast(
        'error',
        isId ? 'Judul resep tidak boleh kosong' : 'Recipe title cannot be empty'
      );
      return;
    }

    const normalized = buildNormalizedRecipe(targetStatus);
    if (!normalized) return;
    setDirty(false);
    onSave(normalized, targetStatus);
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    if (!draft) return;
    const target = idx + dir;
    if (target < 0 || target >= draft.steps.length) return;
    const nextSteps = [...draft.steps];
    const [item] = nextSteps.splice(idx, 1);
    nextSteps.splice(target, 0, item);
    patchDraft({ steps: nextSteps });
  };

  const toggleArrayTag = (key: 'flavors' | 'dietaryTags' | 'allergens' | 'pairedDishIds', val: string) => {
    if (!draft) return;
    const cur = draft[key] || [];
    const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
    patchDraft({ [key]: next });
  };

  const getAutocompleteSuggestions = (query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return ingredientsMaster
      .filter(
        (m) =>
          m.nameId.toLowerCase().includes(q) ||
          m.nameEn.toLowerCase().includes(q) ||
          m.aliases.some((a) => a.toLowerCase().includes(q))
      )
      .slice(0, 6);
  };

  const officialValidation = useMemo(() => {
    if (!draft || mode !== 'official') return null;
    return validateOfficialRecipeForPublish(draft, isId);
  }, [draft, mode, isId]);

  const modalTitle =
    mode === 'official'
      ? isId
        ? `Editor Resep Resmi${draft ? ` · ${draft.id}` : ''}`
        : `Official Recipe Editor${draft ? ` · ${draft.id}` : ''}`
      : isId
        ? 'Editor Resep Pribadi'
        : 'Personal Recipe Editor';

  return (
    <>
      <ModalShell open={open && !!draft} onClose={requestClose} maxWidth="max-w-5xl" title={modalTitle}>
        {draft && (
          <div className="p-5 sm:p-6 space-y-6">
            {/* Official Mode Status / Catalog Draft Banner */}
            {mode === 'official' && (
              <div className="p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-[#304B3B] text-[#FAF8F2]">
                      ID: {draft.id}
                    </span>
                    {isCatalogDraft && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-[#DDE7D5] text-[#304B3B]">
                        {isId ? 'Entri Katalog Resmi V1' : 'Official Catalog V1 Entry'}
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1 ${
                        draft.status === 'published'
                          ? 'bg-[#DDE7D5] text-[#304B3B]'
                          : draft.status === 'archived'
                            ? 'bg-[#304B3B]/10 text-[#586B5E]'
                            : 'bg-[#E7B78A]/35 text-[#7A4A21]'
                      }`}
                    >
                      {draft.status === 'published' ? (
                        <>
                          <Globe className="w-3 h-3" /> {isId ? 'Terbit (Publik)' : 'Published'}
                        </>
                      ) : draft.status === 'archived' ? (
                        isId ? (
                          'Diarsipkan'
                        ) : (
                          'Archived'
                        )
                      ) : (
                        <>
                          <Lock className="w-3 h-3" /> {isId ? 'Draf Terisolasi' : 'Isolated Draft'}
                        </>
                      )}
                    </span>
                  </div>
                  {officialValidation && !officialValidation.valid && (
                    <p className="text-xs text-[#8A4E16] dark:text-[#F4CEA8] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {isId
                        ? `Untuk terbit: ${officialValidation.errors.join(' ')}`
                        : `To publish: ${officialValidation.errors.join(' ')}`}
                    </p>
                  )}
                  {officialValidation?.valid && (
                    <p className="text-xs text-[#304B3B] dark:text-[#B8D1BD] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {isId
                        ? 'Konten resep lengkap dan siap diterbitkan atau disimpan sebagai draf.'
                        : 'Recipe content passes all publication checks.'}
                    </p>
                  )}
                </div>

                {onPreview && (
                  <LiquidButton
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const previewObj = buildNormalizedRecipe(draft.status);
                      if (previewObj) onPreview(previewObj);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t.common.preview}
                  </LiquidButton>
                )}
              </div>
            )}

            {/* 1. Bilingual Titles & Descriptions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Judul Resep (Indonesia)' : 'Title (Indonesian)'}
                </label>
                <input
                  type="text"
                  value={draft.titleId}
                  onChange={(e) => patchDraft({ titleId: e.target.value })}
                  placeholder="Ayam Kecap Kemangi"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Judul Resep (Inggris)' : 'Title (English)'}
                </label>
                <input
                  type="text"
                  value={draft.titleEn}
                  onChange={(e) => patchDraft({ titleEn: e.target.value })}
                  placeholder="Basil Sweet Soy Chicken"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Deskripsi Singkat (Indonesia)' : 'Description (Indonesian)'}
                </label>
                <textarea
                  rows={2}
                  value={draft.subtitleId}
                  onChange={(e) => patchDraft({ subtitleId: e.target.value })}
                  placeholder={isId ? 'Cita rasa hangat rumahan...' : 'Warm home-cooked flavor...'}
                  className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Deskripsi Singkat (Inggris)' : 'Description (English)'}
                </label>
                <textarea
                  rows={2}
                  value={draft.subtitleEn}
                  onChange={(e) => patchDraft({ subtitleEn: e.target.value })}
                  placeholder="Fragrant basil glaze over tender braised chicken..."
                  className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
            </div>

            {/* 2. Country, Cuisine, Category, Difficulty, Servings, Prep & Cook Time */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{t.explore.country}</label>
                <select
                  value={draft.country}
                  onChange={(e) => patchDraft({ country: e.target.value })}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  {countries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {!countries.includes(draft.country) && <option value={draft.country}>{draft.country}</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Masakan' : 'Cuisine'}</label>
                <select
                  value={draft.cuisine}
                  onChange={(e) => patchDraft({ cuisine: e.target.value })}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  {cuisineOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.explore.category}</label>
                <select
                  value={draft.category}
                  onChange={(e) => patchDraft({ category: e.target.value })}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {!categories.includes(draft.category) && <option value={draft.category}>{draft.category}</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.explore.difficulty}</label>
                <select
                  value={draft.difficulty}
                  onChange={(e) => patchDraft({ difficulty: e.target.value as RecipeDifficulty })}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  <option value="easy">{isId ? 'Mudah' : 'Easy'}</option>
                  <option value="medium">{isId ? 'Sedang' : 'Medium'}</option>
                  <option value="hard">{isId ? 'Mahir' : 'Hard'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.common.servings}</label>
                <input
                  type="number"
                  min={1}
                  value={draft.servings}
                  onChange={(e) => patchDraft({ servings: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Persiapan (mnt)' : 'Prep (min)'}</label>
                <input
                  type="number"
                  min={0}
                  value={draft.prepMinutes}
                  onChange={(e) => handlePrepChange(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Masak (mnt)' : 'Cook (min)'}</label>
                <input
                  type="number"
                  min={0}
                  value={cookMinutes}
                  onChange={(e) => handleCookChange(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs tabular-nums"
                />
              </div>
            </div>

            {/* 3. Image Upload, Path/URL Replacement & Gallery Picker */}
            <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold">
                    {isId ? 'Foto Hidangan (Unggah / Ganti Path)' : 'Dish Photography (Upload / Replace Path)'}
                  </label>
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId
                      ? `Total waktu: ${draft.prepMinutes + cookMinutes} menit`
                      : `Total duration: ${draft.prepMinutes + cookMinutes} minutes`}
                  </p>
                </div>
                <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#DDE7D5]/60">
                  <Upload className="w-3.5 h-3.5" />
                  {isId ? 'Unggah / Ganti Foto' : 'Upload / Replace Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          patchDraft({ imageUrl: reader.result });
                          onToast('info', isId ? 'Foto hidangan diperbarui' : 'Dish photo updated');
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-3 aspect-[4/3] rounded-2xl overflow-hidden border border-[#304B3B]/15 bg-[#EAEFE3] dark:bg-[#18231C]">
                  <RecipeImage
                    src={draft.imageUrl}
                    alt={isId ? draft.titleId : draft.titleEn}
                    category={draft.category}
                    cuisine={draft.cuisine}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="sm:col-span-9 space-y-2.5">
                  <input
                    type="text"
                    value={draft.imageUrl}
                    onChange={(e) => patchDraft({ imageUrl: e.target.value })}
                    placeholder="/images/IDN-0001.webp"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-mono"
                  />
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                    <button
                      type="button"
                      onClick={() => patchDraft({ imageUrl: '' })}
                      className={`rounded-xl aspect-[4/3] border-2 flex flex-col items-center justify-center gap-0.5 text-[9px] font-semibold bg-white dark:bg-[#1E2B23] text-[#586B5E] dark:text-[#A1B3A6] p-1 ${
                        !draft.imageUrl ? 'border-[#304B3B] dark:border-[#83A88B]' : 'border-[#304B3B]/15'
                      }`}
                    >
                      <ImageOff className="w-3.5 h-3.5" />
                      <span>{isId ? 'Kosong' : 'None'}</span>
                    </button>
                    {galleryAssets.slice(0, 7).map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => patchDraft({ imageUrl: asset.url })}
                        title={asset.title}
                        className={`rounded-xl overflow-hidden aspect-[4/3] border-2 transition-all ${
                          draft.imageUrl === asset.url
                            ? 'border-[#304B3B] dark:border-[#83A88B] scale-[1.03]'
                            : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                      >
                        <RecipeImage src={asset.url} alt={asset.title} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Ingredients with Quantities, Units, Optional Flag, Substitution Hint & Master Autocomplete */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-semibold">{t.detail.ingredients}</label>
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId
                      ? 'Ketik nama bahan untuk saran Master Bahan otomatis atau pilih dari daftar.'
                      : 'Type an ingredient name for Ingredient Master autocomplete or quick-add.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={quickPickIngId}
                    onChange={(e) => setQuickPickIngId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs max-w-[190px]"
                  >
                    {ingredientsMaster.map((m) => (
                      <option key={m.id} value={m.id}>
                        {isId ? m.nameId : m.nameEn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const picked = ingredientsMaster.find((m) => m.id === quickPickIngId);
                      const addition: RecipeIngredient = picked
                        ? {
                            ingredientId: picked.id,
                            nameId: picked.nameId,
                            nameEn: picked.nameEn,
                            quantity: picked.defaultUnit === 'g' || picked.defaultUnit === 'ml' ? 200 : 2,
                            unit: picked.defaultUnit,
                          }
                        : { nameId: '', nameEn: '', quantity: 100, unit: 'g' };
                      patchDraft({ ingredients: [...draft.ingredients, addition] });
                    }}
                    className="text-xs font-semibold text-[#304B3B] dark:text-[#83A88B] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#DDE7D5]/60 dark:bg-[#24342B]"
                  >
                    <Plus className="w-3.5 h-3.5" /> {t.common.add}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      patchDraft({
                        ingredients: [...draft.ingredients, { nameId: '', nameEn: '', quantity: 100, unit: 'g' }],
                      })
                    }
                    className="text-xs font-semibold text-[#586B5E] dark:text-[#A1B3A6] px-2.5 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15"
                  >
                    + {isId ? 'Baris Kosong' : 'Blank Row'}
                  </button>
                </div>
              </div>

              {draft.ingredients.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-dashed border-[#304B3B]/20 text-xs text-center text-[#586B5E]">
                  {isId ? 'Belum ada bahan. Tambahkan minimal 1 bahan.' : 'No ingredients yet. Add at least 1 ingredient.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {draft.ingredients.map((ing, idx) => {
                    const currentName = isId ? ing.nameId : ing.nameEn;
                    const suggestions =
                      activeIngAutocompleteIdx === idx ? getAutocompleteSuggestions(currentName) : [];
                    return (
                      <div
                        key={idx}
                        className="p-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2 relative"
                      >
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-12 sm:col-span-5 relative">
                            <input
                              type="text"
                              value={currentName}
                              placeholder={isId ? 'Nama bahan (ketik untuk autocomplete)...' : 'Ingredient name (type for autocomplete)...'}
                              onFocus={() => setActiveIngAutocompleteIdx(idx)}
                              onBlur={() => setTimeout(() => setActiveIngAutocompleteIdx((cur) => (cur === idx ? null : cur)), 150)}
                              onChange={(e) => {
                                const val = e.target.value;
                                const copy = [...draft.ingredients];
                                copy[idx] = {
                                  ...copy[idx],
                                  ingredientId: undefined,
                                  nameId: isId ? val : copy[idx].nameId || val,
                                  nameEn: !isId ? val : copy[idx].nameEn || val,
                                };
                                patchDraft({ ingredients: copy });
                                setActiveIngAutocompleteIdx(idx);
                              }}
                              className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                            />
                            {suggestions.length > 0 && (
                              <div className="absolute z-30 left-0 right-0 mt-1 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/20 shadow-lg overflow-hidden">
                                {suggestions.map((sug) => (
                                  <button
                                    key={sug.id}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      const copy = [...draft.ingredients];
                                      copy[idx] = {
                                        ...copy[idx],
                                        ingredientId: sug.id,
                                        nameId: sug.nameId,
                                        nameEn: sug.nameEn,
                                        unit: sug.defaultUnit || copy[idx].unit,
                                      };
                                      patchDraft({ ingredients: copy });
                                      setActiveIngAutocompleteIdx(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B] flex items-center justify-between gap-2"
                                  >
                                    <span className="font-semibold">
                                      {sug.nameId} / {sug.nameEn}
                                    </span>
                                    <span className="text-[10px] font-mono text-[#73967B]">{sug.defaultUnit}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={ing.quantity}
                            onChange={(e) => {
                              const copy = [...draft.ingredients];
                              copy[idx] = { ...copy[idx], quantity: Number(e.target.value) || 0 };
                              patchDraft({ ingredients: copy });
                            }}
                            className="col-span-4 sm:col-span-2 px-2 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs tabular-nums"
                          />

                          <select
                            value={COMMON_UNITS.includes(ing.unit as (typeof COMMON_UNITS)[number]) ? ing.unit : 'pcs'}
                            onChange={(e) => {
                              const copy = [...draft.ingredients];
                              copy[idx] = { ...copy[idx], unit: e.target.value };
                              patchDraft({ ingredients: copy });
                            }}
                            className="col-span-5 sm:col-span-2 px-2 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                          >
                            {COMMON_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {formatUnitLabel(u, lang)}
                              </option>
                            ))}
                          </select>

                          <label className="col-span-2 sm:col-span-2 inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={!!ing.optional}
                              onChange={(e) => {
                                const copy = [...draft.ingredients];
                                copy[idx] = { ...copy[idx], optional: e.target.checked };
                                patchDraft({ ingredients: copy });
                              }}
                              className="rounded accent-[#304B3B]"
                            />
                            <span>{isId ? 'Opsional' : 'Optional'}</span>
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              patchDraft({
                                ingredients: draft.ingredients.filter((_, i) => i !== idx),
                              })
                            }
                            className="col-span-1 text-[#C65243] flex justify-center p-1 hover:bg-[#C65243]/10 rounded-lg"
                            aria-label={isId ? 'Hapus bahan' : 'Remove ingredient'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={isId ? ing.nameEn : ing.nameId}
                            onChange={(e) => {
                              const copy = [...draft.ingredients];
                              copy[idx] = isId
                                ? { ...copy[idx], nameEn: e.target.value }
                                : { ...copy[idx], nameId: e.target.value };
                              patchDraft({ ingredients: copy });
                            }}
                            placeholder={isId ? 'Nama Inggris (EN)...' : 'Indonesian name (ID)...'}
                            className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#1E2B23]/80 border border-[#304B3B]/10 text-[11px]"
                          />
                          <input
                            type="text"
                            value={(isId ? ing.substituteHintId : ing.substituteHintEn) || ''}
                            onChange={(e) => {
                              const copy = [...draft.ingredients];
                              copy[idx] = {
                                ...copy[idx],
                                substituteHintId: e.target.value || undefined,
                                substituteHintEn: e.target.value || undefined,
                              };
                              patchDraft({ ingredients: copy });
                            }}
                            placeholder={isId ? 'Saran substitusi bahan (opsional)...' : 'Ingredient substitution hint (optional)...'}
                            className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#1E2B23]/80 border border-[#304B3B]/10 text-[11px]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 5. Reorderable Cooking Steps with Min + Sec Timers */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">{t.detail.steps}</label>
                <button
                  type="button"
                  onClick={() => {
                    const nextStep: RecipeStep = {
                      id: `s_${Date.now()}`,
                      titleId: `Langkah ${draft.steps.length + 1}`,
                      titleEn: `Step ${draft.steps.length + 1}`,
                      instructionId: '',
                      instructionEn: '',
                      timerSeconds: 300,
                      animationType: 'sizzle',
                    };
                    patchDraft({ steps: [...draft.steps, nextStep] });
                  }}
                  className="text-xs font-semibold text-[#304B3B] dark:text-[#83A88B] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#DDE7D5]/60 dark:bg-[#24342B]"
                >
                  <Plus className="w-3.5 h-3.5" /> {t.common.add}
                </button>
              </div>

              {draft.steps.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-dashed border-[#304B3B]/20 text-xs text-center text-[#586B5E]">
                  {isId ? 'Belum ada langkah memasak.' : 'No cooking steps yet.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {draft.steps.map((s, idx) => {
                    const totalSec = s.timerSeconds ?? 0;
                    const timerMin = Math.floor(totalSec / 60);
                    const timerSec = totalSec % 60;

                    return (
                      <div
                        key={s.id}
                        className="p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                            {t.cooking.step} {idx + 1}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              value={s.animationType || 'sizzle'}
                              onChange={(e) => {
                                const copy = [...draft.steps];
                                copy[idx] = {
                                  ...copy[idx],
                                  animationType: e.target.value as RecipeStep['animationType'],
                                  isPrep: e.target.value === 'prep',
                                };
                                patchDraft({ steps: copy });
                              }}
                              className="px-2 py-1 rounded-lg bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-[11px]"
                            >
                              <option value="prep">{isId ? 'Persiapan / Potong' : 'Prep / Chop'}</option>
                              <option value="sizzle">{isId ? 'Tumis / Goreng' : 'Sizzle / Sear'}</option>
                              <option value="steam">{isId ? 'Rebus / Kukus' : 'Simmer / Steam'}</option>
                            </select>

                            <span className="inline-flex items-center gap-1 text-[11px] text-[#586B5E] ml-1">
                              <Clock className="w-3 h-3" />
                              <input
                                type="number"
                                min={0}
                                value={timerMin}
                                onChange={(e) => {
                                  const nextMin = Math.max(0, Number(e.target.value) || 0);
                                  const copy = [...draft.steps];
                                  copy[idx] = { ...copy[idx], timerSeconds: nextMin * 60 + timerSec };
                                  patchDraft({ steps: copy });
                                }}
                                aria-label={isId ? 'Menit timer' : 'Timer minutes'}
                                className="w-12 px-1.5 py-1 rounded-lg bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs tabular-nums"
                              />
                              <span>m</span>
                              <input
                                type="number"
                                min={0}
                                max={59}
                                value={timerSec}
                                onChange={(e) => {
                                  const nextSec = Math.max(0, Math.min(59, Number(e.target.value) || 0));
                                  const copy = [...draft.steps];
                                  copy[idx] = { ...copy[idx], timerSeconds: timerMin * 60 + nextSec };
                                  patchDraft({ steps: copy });
                                }}
                                aria-label={isId ? 'Detik timer' : 'Timer seconds'}
                                className="w-12 px-1.5 py-1 rounded-lg bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs tabular-nums"
                              />
                              <span>s</span>
                            </span>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveStep(idx, -1)}
                              className="p-1 rounded hover:bg-white dark:hover:bg-[#1E2B23] disabled:opacity-30"
                              aria-label={isId ? 'Naikkan langkah' : 'Move step up'}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draft.steps.length - 1}
                              onClick={() => moveStep(idx, 1)}
                              className="p-1 rounded hover:bg-white dark:hover:bg-[#1E2B23] disabled:opacity-30"
                              aria-label={isId ? 'Turunkan langkah' : 'Move step down'}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={draft.steps.length <= 1}
                              onClick={() =>
                                patchDraft({
                                  steps: draft.steps.filter((_, i) => i !== idx),
                                })
                              }
                              className="p-1 text-[#C65243] disabled:opacity-30"
                              aria-label={isId ? 'Hapus langkah' : 'Delete step'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={s.titleId}
                            onChange={(e) => {
                              const copy = [...draft.steps];
                              copy[idx] = { ...copy[idx], titleId: e.target.value };
                              patchDraft({ steps: copy });
                            }}
                            placeholder={isId ? 'Judul langkah (ID)' : 'Step title (ID)'}
                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-medium"
                          />
                          <input
                            type="text"
                            value={s.titleEn}
                            onChange={(e) => {
                              const copy = [...draft.steps];
                              copy[idx] = { ...copy[idx], titleEn: e.target.value };
                              patchDraft({ steps: copy });
                            }}
                            placeholder={isId ? 'Judul langkah (EN)' : 'Step title (EN)'}
                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-medium"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <textarea
                            rows={2}
                            value={s.instructionId}
                            onChange={(e) => {
                              const copy = [...draft.steps];
                              copy[idx] = { ...copy[idx], instructionId: e.target.value };
                              patchDraft({ steps: copy });
                            }}
                            placeholder={isId ? 'Instruksi Bahasa Indonesia...' : 'Indonesian instruction...'}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                          />
                          <textarea
                            rows={2}
                            value={s.instructionEn}
                            onChange={(e) => {
                              const copy = [...draft.steps];
                              copy[idx] = { ...copy[idx], instructionEn: e.target.value };
                              patchDraft({ steps: copy });
                            }}
                            placeholder={isId ? 'Instruksi Bahasa Inggris...' : 'English instruction...'}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 6. Equipment, Tips, Substitutions & Known Allergens */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">{t.detail.equipment}</label>
                <input
                  type="text"
                  value={draft.equipment.join(', ')}
                  onChange={(e) =>
                    patchDraft({
                      equipment: e.target.value
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Wajan, Pisau, Talenan"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {t.detail.tips} ({isId ? 'pisahkan ;' : 'semicolon ;'})
                </label>
                <input
                  type="text"
                  value={(isId ? draft.tipsId : draft.tipsEn).join('; ')}
                  onChange={(e) => {
                    const list = e.target.value
                      .split(';')
                      .map((x) => x.trim())
                      .filter(Boolean);
                    patchDraft(isId ? { tipsId: list } : { tipsEn: list });
                  }}
                  placeholder={isId ? 'Gunakan api kecil saat menumis bumbu...' : 'Simmer gently for clear broth...'}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Alternatif & Substitusi (pisahkan ;)' : 'Alternatives & Substitutions (;)'}
                </label>
                <input
                  type="text"
                  value={(isId ? draft.alternativesId : draft.alternativesEn).join('; ')}
                  onChange={(e) => {
                    const list = e.target.value
                      .split(';')
                      .map((x) => x.trim())
                      .filter(Boolean);
                    patchDraft(isId ? { alternativesId: list } : { alternativesEn: list });
                  }}
                  placeholder={isId ? 'Ganti santan dengan susu evaporasi...' : 'Swap cream with coconut milk...'}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">{t.detail.allergens}</label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGEN_CHOICES.map((al) => {
                  const active = draft.allergens.includes(al);
                  return (
                    <button
                      key={al}
                      type="button"
                      onClick={() => toggleArrayTag('allergens', al)}
                      className={`px-3 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                        active
                          ? 'bg-[#C65243] text-white border-[#C65243]'
                          : 'bg-[#FAF8F2] dark:bg-[#1E2B23] text-[#586B5E] dark:text-[#A1B3A6] border-[#304B3B]/12'
                      }`}
                    >
                      {al}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 7. Taste Profile Tags & Meal-Pairing Configuration */}
            <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                <Sparkles className="w-4 h-4 text-[#73967B]" />
                <span>{isId ? 'Profil Rasa & Tag Padanan Meja' : 'Taste Profile & Meal-Pairing Tags'}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId ? 'Karakter Rasa' : 'Flavor Profile Tags'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {FLAVOR_CHOICES.map((fl) => {
                      const active = draft.flavors.includes(fl);
                      return (
                        <button
                          key={fl}
                          type="button"
                          onClick={() => toggleArrayTag('flavors', fl)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-[#304B3B] text-[#FAF8F2] border-[#304B3B]'
                              : 'bg-white dark:bg-[#1E2B23] text-[#586B5E] dark:text-[#A1B3A6] border-[#304B3B]/12'
                          }`}
                        >
                          {fl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId ? 'Tag Diet' : 'Dietary Tags'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DIETARY_CHOICES.map((dt) => {
                      const active = draft.dietaryTags.includes(dt);
                      return (
                        <button
                          key={dt}
                          type="button"
                          onClick={() => toggleArrayTag('dietaryTags', dt)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-[#73967B] text-white border-[#73967B]'
                              : 'bg-white dark:bg-[#1E2B23] text-[#586B5E] dark:text-[#A1B3A6] border-[#304B3B]/12'
                          }`}
                        >
                          {dt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-4 space-y-1.5">
                  <label className="block text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId ? 'Peran di Meja Makan' : 'Meal Table Role'}
                  </label>
                  <select
                    value={draft.tableRole || 'main'}
                    onChange={(e) => patchDraft({ tableRole: e.target.value as Recipe['tableRole'] })}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                  >
                    {TABLE_ROLE_CHOICES.map((tr) => (
                      <option key={tr.value} value={tr.value}>
                        {isId ? tr.labelId : tr.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-8 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6] inline-flex items-center gap-1">
                      <Utensils className="w-3.5 h-3.5" />
                      {isId
                        ? `Padanan Hidangan (${draft.pairedDishIds?.length || 0} dipilih)`
                        : `Paired Dishes (${draft.pairedDishIds?.length || 0} selected)`}
                    </label>
                    <input
                      type="text"
                      value={pairingSearch}
                      onChange={(e) => setPairingSearch(e.target.value)}
                      placeholder={isId ? 'Cari resep pendamping...' : 'Filter pairable dishes...'}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-[11px] w-44"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {filteredPairableRecipes.map((pr) => {
                      const paired = (draft.pairedDishIds || []).includes(pr.id);
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => toggleArrayTag('pairedDishIds', pr.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            paired
                              ? 'bg-[#DDE7D5] border-[#304B3B] text-[#304B3B] font-semibold'
                              : 'bg-white dark:bg-[#1E2B23] border-[#304B3B]/12 text-[#586B5E] dark:text-[#A1B3A6]'
                          }`}
                        >
                          {isId ? pr.titleId : pr.titleEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#304B3B]/10">
              <div className="flex items-center gap-2">
                {onPreview && (
                  <LiquidButton
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const previewObj = buildNormalizedRecipe(draft.status);
                      if (previewObj) onPreview(previewObj);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t.common.preview}
                  </LiquidButton>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <LiquidButton variant="ghost" onClick={requestClose}>
                  {t.common.cancel}
                </LiquidButton>

                <LiquidButton variant="secondary" onClick={() => handleCommit('draft')}>
                  {isId ? 'Simpan Draf' : 'Save Draft'}
                </LiquidButton>

                {mode === 'official' ? (
                  <>
                    {draft.status !== 'archived' && (
                      <LiquidButton variant="ghost" onClick={() => handleCommit('archived')}>
                        {isId ? 'Arsipkan' : 'Archive'}
                      </LiquidButton>
                    )}
                    <LiquidButton
                      variant="primary"
                      onClick={() => handleCommit('published')}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {isId ? 'Validasi & Terbitkan' : 'Validate & Publish'}
                    </LiquidButton>
                  </>
                ) : (
                  <LiquidButton variant="primary" onClick={() => handleCommit('private')}>
                    <Send className="w-3.5 h-3.5" />
                    {isId ? 'Simpan Privat' : 'Save Privately'}
                  </LiquidButton>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      <ConfirmDialog
        open={confirmDiscardOpen}
        title={isId ? 'Buang Perubahan Resep?' : 'Discard Unsaved Changes?'}
        description={
          isId
            ? 'Perubahan yang belum disimpan di editor akan hilang.'
            : 'Unsaved edits in the recipe editor will be lost.'
        }
        confirmLabel={isId ? 'Buang' : 'Discard'}
        cancelLabel={t.common.cancel}
        danger
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          setDirty(false);
          onClose();
        }}
      />
    </>
  );
};
