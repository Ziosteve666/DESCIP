import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  FileJson,
  FileText,
  Globe,
  Lock,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { INITIAL_INGREDIENTS } from '../../data/ingredients';
import { tDict } from '../../i18n/translations';
import { AIRouteDecision } from '../../services/contracts';
import {
  IngredientMasterItem,
  Language,
  Recipe,
  UserAccount,
} from '../../types/domain';
import { ConfirmDialog, LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { CulinaryEmptyState, RecipeImage } from '../ui/IngredientIllustration';
import { RecipeEditorModal } from './RecipeEditorModal';
import { ChipRow } from '../ui/ChipRow';
import { Pagination, pageSlice } from '../ui/Pagination';
import { scrollToListMenu } from '../ui/scrollToListMenu';

interface RecipeStudioPageProps {
  user: UserAccount;
  personalRecipes: Recipe[];
  savedRecipes: Recipe[];
  categories: string[];
  countries: string[];
  ingredients?: IngredientMasterItem[];
  lang: Language;
  aiCaptureDecision: AIRouteDecision;
  aiGenerateDecision: AIRouteDecision;
  onLogAICapture: (decision: AIRouteDecision, note: string) => void;
  onGenerateAIDraft: (prompt: string) => { recipe: Recipe | null; decision: AIRouteDecision };
  onSavePersonalRecipe: (recipe: Recipe) => void;
  onDeletePersonalRecipe: (recipeId: string) => void;
  onPublishPersonalRecipe: (recipe: Recipe) => void;
  onUnpublishPersonalRecipe?: (recipe: Recipe) => void;
  onOpenPreview: (recipe: Recipe) => void;
  /** QA07: saved official recipes offer "Buat Versi Saya" and "Hapus dari Tersimpan". */
  onMakeItMine?: (recipe: Recipe) => void;
  onUnsaveRecipe?: (recipeId: string) => void;
  onExplore?: () => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

type StudioTab = 'myRecipes' | 'saved' | 'drafts' | 'published';

function createBlankRecipe(user: UserAccount): Recipe {
  const id = `rec_personal_${Date.now()}`;
  return {
    id,
    slug: id,
    titleId: '',
    titleEn: '',
    subtitleId: '',
    subtitleEn: '',
    imageUrl: '',
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Main Dish',
    durationMinutes: 30,
    prepMinutes: 10,
    cookMinutes: 20,
    difficulty: 'easy',
    servings: 4,
    flavors: ['Savory'],
    dietaryTags: [], // QA04: no unverified Halal claim by default
    allergens: [],
    equipment: ['Wajan / Panci', 'Pisau & Talenan'],
    ingredients: [
      { ingredientId: 'ing_chicken', nameId: 'Daging Ayam', nameEn: 'Chicken', quantity: 400, unit: 'g' },
      { ingredientId: 'ing_garlic', nameId: 'Bawang Putih', nameEn: 'Garlic', quantity: 3, unit: 'siung' },
    ],
    steps: [
      {
        id: `${id}_s1`,
        titleId: 'Persiapan Bahan',
        titleEn: 'Prepare Ingredients',
        instructionId: 'Cuci dan potong bahan sesuai ukuran saji.',
        instructionEn: 'Wash and chop ingredients evenly.',
        timerSeconds: 300,
        isPrep: true,
        animationType: 'prep',
      },
      {
        id: `${id}_s2`,
        titleId: 'Masak Hingga Matang',
        titleEn: 'Cook Until Done',
        instructionId: 'Tumis bumbu hingga harum lalu masak bahan utama sampai matang merata.',
        instructionEn: 'Sauté aromatics until fragrant and cook primary ingredients evenly.',
        timerSeconds: 600,
        animationType: 'sizzle',
      },
    ],
    tipsId: ['Sajikan hangat untuk cita rasa terbaik.'],
    tipsEn: ['Serve warm for best aroma.'],
    alternativesId: ['Sesuaikan tingkat pedas sesuai selera.'],
    alternativesEn: ['Adjust chili heat to taste.'],
    source: 'personal',
    status: 'private',
    authorId: user.id,
    authorName: user.name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export const RecipeStudioPage: React.FC<RecipeStudioPageProps> = ({
  user,
  personalRecipes,
  savedRecipes,
  categories,
  countries,
  ingredients = INITIAL_INGREDIENTS,
  lang,
  aiCaptureDecision,
  aiGenerateDecision,
  onLogAICapture,
  onGenerateAIDraft,
  onSavePersonalRecipe,
  onDeletePersonalRecipe,
  onPublishPersonalRecipe,
  onUnpublishPersonalRecipe,
  onOpenPreview,
  onMakeItMine,
  onUnsaveRecipe,
  onExplore,
  onToast,
}) => {
  const t = tDict(lang);
  const [tab, setTab] = useState<StudioTab>('myRecipes');
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const [unsaveTarget, setUnsaveTarget] = useState<Recipe | null>(null);

  // Optional Simulated AI Recipe Generation Modal
  const [aiGenOpen, setAiGenOpen] = useState(false);
  const [aiGenPrompt, setAiGenPrompt] = useState('');

  // Module 07: Recipe Import State (Import -> Preview -> Correct -> Validate -> Confirm -> Save)
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMethod, setCaptureMethod] = useState<'paste' | 'structured' | 'photo' | 'ai'>('paste');
  const [captureStage, setCaptureStage] = useState<'input' | 'preview'>('input');
  const [rawCaptureText, setRawCaptureText] = useState(
    'Judul: Tumis Buncis Bawang Putih\nPorsi: 3\nDurasi: 15\nBahan:\n- 250 g Buncis\n- 4 siung Bawang Putih\n- 1 sdm Kecap Asin\nLangkah:\n1. Potong serong buncis dan cincang bawang putih.\n2. Tumis bawang putih hingga harum lalu masukkan buncis dan kecap asin selama 5 menit.'
  );
  const [photoFileName, setPhotoFileName] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [capturedDraft, setCapturedDraft] = useState<Recipe | null>(null);

  const openEditor = (recipe: Recipe) => {
    setEditingRecipe(recipe);
  };

  const aiUnavailableText = (decision: AIRouteDecision) => {
    if (decision.reason === 'quota_exceeded') {
      return lang === 'id'
        ? 'Kuota asisten AI tercapai untuk sementara.'
        : 'AI quota reached for now.';
    }
    if (decision.reason === 'provider_error' || decision.reason === 'provider_disabled') {
      return lang === 'id'
        ? `Asisten AI (${decision.providerName || 'default'}) sedang tidak tersedia.`
        : `Default AI provider (${decision.providerName || 'default'}) unavailable.`;
    }
    return t.common.aiUnavailable;
  };

  const baseItems = useMemo(() => {
    if (tab === 'saved') return savedRecipes;
    if (tab === 'drafts') return personalRecipes.filter((r) => r.status === 'draft');
    if (tab === 'published') return personalRecipes.filter((r) => r.status === 'published' || r.status === 'pending_review');
    return personalRecipes.filter((r) => r.status !== 'archived');
  }, [tab, personalRecipes, savedRecipes]);
  // QA07: search, sort and 16 per page.
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<'newest' | 'edited' | 'az'>('newest');
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setPage(1); }, [tab, query, sortKey]);
  const tabItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? baseItems.filter((r) => `${r.titleId} ${r.titleEn}`.toLowerCase().includes(q)) : [...baseItems];
    const title = (r: Recipe) => (lang === 'id' ? r.titleId : r.titleEn);
    list.sort((a, b) => sortKey === 'az' ? title(a).localeCompare(title(b), lang)
      : sortKey === 'edited' ? (b.updatedAt || '').localeCompare(a.updatedAt || '')
      : (b.createdAt || '').localeCompare(a.createdAt || ''));
    return list;
  }, [baseItems, query, sortKey, lang]);
  const paged = pageSlice(tabItems, page, 16);

  const handleDuplicate = (r: Recipe) => {
    const now = new Date().toISOString();
    const copy: Recipe = {
      ...r,
      id: `rec_personal_${Date.now()}`,
      slug: `${r.slug}-copy`,
      titleId: `${r.titleId} (Salinan)`,
      titleEn: `${r.titleEn} (Copy)`,
      source: 'personal',
      status: 'draft',
      authorId: user.id,
      authorName: user.name,
      createdAt: now,
      updatedAt: now,
    };
    onSavePersonalRecipe(copy);
    onToast('success', lang === 'id' ? 'Resep diduplikasi ke Draf' : 'Duplicated to Drafts');
  };

  // Module 07 Import & Validation Parsers
  const handleExtractCapture = () => {
    const base = createBlankRecipe(user);
    base.status = 'private'; // NEVER auto-publish imported recipes

    if (captureMethod === 'structured') {
      try {
        const trimmed = rawCaptureText.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          const parsed = JSON.parse(trimmed);
          const obj = Array.isArray(parsed) ? parsed[0] : parsed;
          base.titleId = obj.titleId || obj.title || 'Resep Impor JSON';
          base.titleEn = obj.titleEn || obj.title || 'Imported JSON Recipe';
          base.subtitleId = obj.subtitle || 'Resep hasil impor JSON.';
          base.subtitleEn = obj.subtitle || 'Structured JSON imported recipe.';
          base.servings = Number(obj.servings) || 4;
          base.durationMinutes = Number(obj.durationMinutes) || 30;
          if (Array.isArray(obj.ingredients) && obj.ingredients.length > 0) {
            base.ingredients = obj.ingredients.map((i: { name?: string; quantity?: number; unit?: string }) => ({
              nameId: i.name || 'Bahan',
              nameEn: i.name || 'Ingredient',
              quantity: Number(i.quantity) || 100,
              unit: i.unit || 'g',
            }));
          }
          if (Array.isArray(obj.steps) && obj.steps.length > 0) {
            base.steps = obj.steps.map((s: string | { instruction?: string }, idx: number) => ({
              id: `${base.id}_s${idx + 1}`,
              titleId: `Langkah ${idx + 1}`,
              titleEn: `Step ${idx + 1}`,
              instructionId: typeof s === 'string' ? s : s.instruction || '',
              instructionEn: typeof s === 'string' ? s : s.instruction || '',
              timerSeconds: 300,
              animationType: 'sizzle',
            }));
          }
        } else {
          const lines = trimmed.split('\n').filter(Boolean);
          const dataLine = lines.length > 1 && lines[0].toLowerCase().includes('title') ? lines[1] : lines[0];
          const cols = dataLine.split(',').map((c) => c.trim());
          base.titleId = cols[0] || 'Resep Impor CSV';
          base.titleEn = cols[0] || 'Imported CSV Recipe';
          base.country = cols[1] || 'Indonesia';
          base.category = cols[2] || 'Main Dish';
          base.durationMinutes = Number(cols[3]) || 25;
          base.servings = Number(cols[4]) || 4;
          base.subtitleId = 'Diimpor dari berkas CSV.';
          base.subtitleEn = 'Imported from structured CSV.';
        }
      } catch {
        onToast('error', lang === 'id' ? 'Format JSON/CSV tidak valid' : 'Invalid JSON/CSV format');
        return;
      }
    } else if (captureMethod === 'photo') {
      base.titleId = photoFileName ? `Catatan Foto: ${photoFileName.replace(/\.[^.]+$/, '')}` : 'Draf Resep dari Foto';
      base.titleEn = photoFileName ? `Photo Note: ${photoFileName.replace(/\.[^.]+$/, '')}` : 'Photo Recipe Draft';
      base.subtitleId = 'Draf kosong dengan foto Anda. Isi bahan dan langkah sendiri; foto tidak dibaca otomatis.';
      base.subtitleEn = 'Empty draft with your photo. Add ingredients and steps yourself; the photo is not read automatically.';
      if (photoPreviewUrl) {
        base.imageUrl = photoPreviewUrl;
      }
      // QA04 / QA-030: nothing is read from the photo, so the draft carries no sample ingredients or steps.
      base.ingredients = [];
      base.steps = [];
      base.tipsId = []; base.tipsEn = []; base.alternativesId = []; base.alternativesEn = [];
    } else if (captureMethod === 'ai') {
      if (!aiCaptureDecision.canUseAI) {
        onLogAICapture(aiCaptureDecision, 'Blocked Smart AI capture while unavailable/over quota');
        onToast('warning', aiUnavailableText(aiCaptureDecision));
        return;
      }
      base.titleId = 'Sup Krim Labu Jahe (Draf AI)';
      base.titleEn = 'Roasted Pumpkin Ginger Velouté (AI Draft)';
      base.subtitleId = `Diekstrak dengan ${aiCaptureDecision.providerName} · ${aiCaptureDecision.model} (Simulasi).`;
      base.subtitleEn = `Extracted with ${aiCaptureDecision.providerName} · ${aiCaptureDecision.model} (Simulated).`;
      onLogAICapture(aiCaptureDecision, 'Smart AI recipe capture extraction preview');
    } else {
      const lines = rawCaptureText.split('\n').map((l) => l.trim()).filter(Boolean);
      const titleLine = lines.find((l) => /^judul:|^title:/i.test(l)) || lines[0] || 'Resep Baru';
      const cleanTitle = titleLine.replace(/^judul:|^title:/i, '').trim();
      base.titleId = cleanTitle;
      base.titleEn = cleanTitle;
      base.subtitleId = 'Diimpor dari catatan teks resep pribadi.';
      base.subtitleEn = 'Imported from pasted recipe notes.';

      const ingLines = lines.filter((l) => l.startsWith('-'));
      if (ingLines.length > 0) {
        base.ingredients = ingLines.map((l) => {
          const body = l.replace(/^-\s*/, '');
          const m = body.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(.+)$/);
          if (m) {
            return { quantity: Number(m[1]), unit: m[2], nameId: m[3], nameEn: m[3] };
          }
          return { quantity: 1, unit: 'pcs', nameId: body, nameEn: body };
        });
      }

      const stepLines = lines.filter((l) => /^\d+\./.test(l));
      if (stepLines.length > 0) {
        base.steps = stepLines.map((l, idx) => ({
          id: `${base.id}_s${idx + 1}`,
          titleId: `Langkah ${idx + 1}`,
          titleEn: `Step ${idx + 1}`,
          instructionId: l.replace(/^\d+\.\s*/, ''),
          instructionEn: l.replace(/^\d+\.\s*/, ''),
          timerSeconds: 300,
          animationType: idx === 0 ? 'prep' : 'sizzle',
        }));
      }
    }

    setCapturedDraft(base);
    setCaptureStage('preview');
  };

  const handleConfirmCaptured = () => {
    if (!capturedDraft || !capturedDraft.titleId.trim()) {
      onToast('error', lang === 'id' ? 'Judul resep wajib diisi' : 'Recipe title is required');
      return;
    }
    capturedDraft.status = 'private';
    onSavePersonalRecipe(capturedDraft);
    setCaptureOpen(false);
    setCaptureStage('input');
    setCapturedDraft(null);
    setTab('myRecipes');
    onToast(
      'success',
      lang === 'id' ? 'Resep disimpan privat ke Studio' : 'Saved privately to Recipe Studio',
      lang === 'id' ? 'Resep impor selalu disimpan privat terlebih dahulu.' : 'Imported recipes remain private by default.'
    );
  };

  const handleSaveEditor = (updated: Recipe, targetStatus: Recipe['status']) => {
    onSavePersonalRecipe(updated);
    setEditingRecipe(null);
    onToast(
      'success',
      targetStatus === 'draft'
        ? lang === 'id'
          ? 'Draf tersimpan'
          : 'Draft saved'
        : lang === 'id'
          ? 'Resep pribadi tersimpan'
          : 'Personal recipe saved'
    );
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {t.studio.title}
          </h1>
          <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] max-w-2xl">{t.studio.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* QA07: hidden while AI is OFF (the AI draft flow itself stays in the code). */}
          {aiGenerateDecision.canUseAI && <button
            type="button"
            disabled={!aiGenerateDecision.canUseAI}
            onClick={() => aiGenerateDecision.canUseAI && setAiGenOpen(true)}
            title={
              aiGenerateDecision.canUseAI
                ? `${aiGenerateDecision.providerName} · ${aiGenerateDecision.model}`
                : aiUnavailableText(aiGenerateDecision)
            }
            className="min-h-[44px] px-4 py-2.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-2 border border-[#304B3B]/15 bg-[#EFEBE0] dark:bg-[#1E2B23] text-[#304B3B] dark:text-[#DDE7D5] hover:bg-[#DDE7D5] transition-colors disabled:opacity-45 disabled:bg-gray-200 dark:disabled:bg-gray-800 disabled:text-gray-500 disabled:border-gray-300 disabled:cursor-not-allowed"
          >
            <Sparkles className="w-4 h-4" />
            {lang === 'id' ? 'Buat Draf AI (Opsional)' : 'AI Idea Draft (Optional)'}
          </button>}
          <LiquidButton
            variant="secondary"
            onClick={() => {
              if (!aiCaptureDecision.canUseAI && captureMethod === 'ai') {
                setCaptureMethod('paste');
              }
              setCaptureStage('input');
              setCaptureOpen(true);
            }}
          >
            <Upload className="w-4 h-4" />
            {t.studio.captureRecipe}
          </LiquidButton>
          <LiquidButton variant="primary" onClick={() => openEditor(createBlankRecipe(user))}>
            <Plus className="w-4 h-4" />
            {t.studio.newRecipe}
          </LiquidButton>
        </div>
      </div>

      {/* Studio Tabs */}
      <ChipRow gapClass="gap-2">
        {(
          [
            ['myRecipes', `${t.studio.tabs.myRecipes} (${personalRecipes.filter((r) => r.status !== 'archived').length})`],
            ['saved', `${t.studio.tabs.saved} (${savedRecipes.length})`],
            ['drafts', `${t.studio.tabs.drafts} (${personalRecipes.filter((r) => r.status === 'draft').length})`],
            ['published', `${t.studio.tabs.published} (${personalRecipes.filter((r) => r.status === 'published' || r.status === 'pending_review').length})`],
          ] as [StudioTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)} aria-pressed={tab === key}
            className={`px-4 py-2.5 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === key
                ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10'
            }`}
          >
            {label}
          </button>
        ))}
      </ChipRow>

      <div ref={listRef} className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === 'id' ? 'Cari resep...' : 'Search recipes...'}
            aria-label={lang === 'id' ? 'Cari resep' : 'Search recipes'}
            className="w-full min-h-[40px] pl-9 pr-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 text-sm" />
        </div>
        <select value={sortKey} onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
          aria-label={lang === 'id' ? 'Urutkan' : 'Sort'}
          className="min-h-[40px] px-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 text-sm">
          <option value="newest">{lang === 'id' ? 'Terbaru' : 'Newest'}</option>
          <option value="edited">{lang === 'id' ? 'Terakhir diedit' : 'Last edited'}</option>
          <option value="az">A–Z</option>
        </select>
      </div>

      {/* Recipe List */}
      {tabItems.length === 0 ? (
        query.trim() ? (
          <CulinaryEmptyState compact
            title={lang === 'id' ? 'Tidak ada resep yang cocok' : 'No matching recipes'}
            description={lang === 'id' ? 'Coba kata kunci lain.' : 'Try another keyword.'} />
        ) : (
        <CulinaryEmptyState
          title={{
            myRecipes: lang === 'id' ? 'Belum ada resep pribadi.' : 'No personal recipes yet.',
            saved: lang === 'id' ? 'Belum ada resep yang disimpan.' : 'No saved recipes yet.',
            drafts: lang === 'id' ? 'Tidak ada draf resep.' : 'No recipe drafts.',
            published: lang === 'id' ? 'Belum ada resep yang dibagikan ke komunitas.' : 'No recipes shared with the community yet.',
          }[tab]}
          description=""
          actionLabel={{
            myRecipes: lang === 'id' ? 'Tulis Resep Baru' : 'Write New Recipe',
            saved: lang === 'id' ? 'Jelajah Resep' : 'Explore Recipes',
            drafts: lang === 'id' ? 'Buat Draf' : 'Create Draft',
            published: lang === 'id' ? 'Buka Resep Saya' : 'Open My Recipes',
          }[tab]}
          onAction={tab === 'saved' ? onExplore : tab === 'published' ? () => setTab('myRecipes')
            : tab === 'drafts' ? () => openEditor({ ...createBlankRecipe(user), status: 'draft' }) : () => openEditor(createBlankRecipe(user))}
        />
        )
      ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {paged.items.map((r) => {
            const isOwned = r.authorId === user.id && r.source === 'personal';
            const title = lang === 'id' ? r.titleId : r.titleEn;
            const statusText =
              r.status === 'published'
                ? lang === 'id'
                  ? 'Terbit di Komunitas'
                  : 'Published'
                : r.status === 'pending_review'
                ? lang === 'id'
                  ? 'Menunggu Moderasi'
                  : 'Pending Moderation'
                : r.status === 'draft'
                ? lang === 'id'
                  ? 'Draf'
                  : 'Draft'
                : r.source !== 'personal'
                ? lang === 'id'
                  ? 'Resep Resmi'
                  : 'Official Recipe'
                : lang === 'id'
                ? 'Privat'
                : 'Private';

            return (
              <div
                key={r.id}
                className="rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/10] w-full overflow-hidden">
                    <RecipeImage
                      src={r.imageUrl}
                      alt={title}
                      category={r.category}
                      cuisine={r.cuisine}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#73967B]">
                      <span>
                        {r.category} · {r.durationMinutes} {t.common.minutes}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#586B5E] dark:text-[#A1B3A6]">
                        {r.status === 'published' ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {statusText}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-1">
                      {title}
                    </h3>
                    {r.forkedFromTitle && (
                      <p className="text-[11px] text-[#8E5331] dark:text-[#E7B78A] truncate">
                        {t.detail.forkedFrom}: {r.forkedFromTitle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-[#304B3B]/8 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenPreview(r)}
                    className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#DDE7D5] dark:hover:bg-[#24342B]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {tab === 'saved' ? (lang === 'id' ? 'Lihat Resep' : 'View Recipe') : t.common.preview}
                  </button>
                  {tab === 'saved' && !isOwned && onMakeItMine && (
                    <button type="button" onClick={() => onMakeItMine(r)}
                      className="px-3 py-1.5 rounded-xl bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5] text-xs font-semibold inline-flex items-center gap-1">
                      <Copy className="w-3.5 h-3.5" />
                      {lang === 'id' ? 'Buat Versi Saya' : 'Make My Version'}
                    </button>
                  )}
                  {tab === 'saved' && onUnsaveRecipe && (
                    <button type="button" onClick={() => setUnsaveTarget(r)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#C65243] hover:bg-[#C65243]/10 inline-flex items-center gap-1">
                      {lang === 'id' ? 'Hapus dari Tersimpan' : 'Remove from Saved'}
                    </button>
                  )}

                  {isOwned && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditor(r)}
                        className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#DDE7D5] dark:hover:bg-[#24342B]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {t.common.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(r)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#DDE7D5] dark:hover:bg-[#24342B]"
                        title={t.common.duplicate}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {r.status !== 'published' && r.status !== 'pending_review' ? (
                        <button
                          type="button"
                          onClick={() => onPublishPersonalRecipe(r)}
                          className="px-3 py-1.5 rounded-xl bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {t.common.publish}
                        </button>
                      ) : (
                        onUnpublishPersonalRecipe && (
                          <button
                            type="button"
                            onClick={() => onUnpublishPersonalRecipe(r)}
                            className="px-3 py-1.5 rounded-xl bg-[#EFEBE0] dark:bg-[#1E2B23] text-[#8E5331] dark:text-[#E7B78A] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            {t.common.unpublish}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => onSavePersonalRecipe({ ...r, status: 'archived' })}
                        className="px-2.5 py-1.5 rounded-xl text-xs text-[#586B5E] dark:text-[#A1B3A6] hover:bg-[#EFEBE0] dark:hover:bg-[#1E2B23]"
                        title={t.common.archive}
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="px-2.5 py-1.5 rounded-xl text-xs text-[#C65243] hover:bg-[#C65243]/10"
                        title={t.common.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <Pagination page={paged.page} totalPages={paged.totalPages} lang={lang}
          onPage={(p) => { setPage(p); scrollToListMenu(listRef.current); }} />
        </>
      )}

      {/* Unified Complete Recipe Editor Modal */}
      <RecipeEditorModal
        open={!!editingRecipe}
        mode="personal"
        recipe={editingRecipe}
        lang={lang}
        categories={categories}
        countries={countries}
        ingredientsMaster={ingredients}
        pairableRecipes={[...personalRecipes, ...savedRecipes]}
        onClose={() => setEditingRecipe(null)}
        onSave={handleSaveEditor}
        onPreview={onOpenPreview}
        onToast={onToast}
      />

      {/* Module 07: Recipe Import Modal */}
      <ModalShell
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        maxWidth="max-w-2xl"
        title={t.studio.captureRecipe}
      >
        <div className="p-6 space-y-5">
          {captureStage === 'input' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setCaptureMethod('paste')}
                  className={`p-3 rounded-2xl border text-xs font-semibold flex flex-col items-center gap-1.5 ${
                    captureMethod === 'paste'
                      ? 'bg-[#304B3B] text-[#FAF8F2] border-[#304B3B]'
                      : 'bg-white dark:bg-[#1E2B23] border-[#304B3B]/15'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  {lang === 'id' ? 'Tempel Teks' : 'Paste Text'}
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMethod('structured')}
                  className={`p-3 rounded-2xl border text-xs font-semibold flex flex-col items-center gap-1.5 ${
                    captureMethod === 'structured'
                      ? 'bg-[#304B3B] text-[#FAF8F2] border-[#304B3B]'
                      : 'bg-white dark:bg-[#1E2B23] border-[#304B3B]/15'
                  }`}
                >
                  <FileJson className="w-4 h-4" />
                  JSON / CSV
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMethod('photo')}
                  className={`p-3 rounded-2xl border text-xs font-semibold flex flex-col items-center gap-1.5 ${
                    captureMethod === 'photo'
                      ? 'bg-[#304B3B] text-[#FAF8F2] border-[#304B3B]'
                      : 'bg-white dark:bg-[#1E2B23] border-[#304B3B]/15'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  {lang === 'id' ? 'Dari Foto' : 'From Photo'}
                </button>
                <button
                  type="button"
                  disabled={!aiCaptureDecision.canUseAI}
                  onClick={() => aiCaptureDecision.canUseAI && setCaptureMethod('ai')}
                  className={`p-3 rounded-2xl border text-xs font-semibold flex flex-col items-center gap-1.5 disabled:opacity-45 disabled:bg-gray-200 dark:disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-not-allowed ${
                    captureMethod === 'ai' && aiCaptureDecision.canUseAI
                      ? 'bg-[#304B3B] text-[#FAF8F2] border-[#304B3B]'
                      : 'bg-white dark:bg-[#1E2B23] border-[#304B3B]/15'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  Smart AI
                </button>
              </div>

              {!aiCaptureDecision.canUseAI ? (
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{aiUnavailableText(aiCaptureDecision)}</p>
              ) : (
                <p className="text-[11px] text-[#304B3B] dark:text-[#83A88B]">
                  {aiCaptureDecision.providerName} · {aiCaptureDecision.model}
                </p>
              )}

              {captureMethod === 'photo' ? (
                <div className="p-6 rounded-2xl border-2 border-dashed border-[#73967B]/40 text-center space-y-3">
                  {photoPreviewUrl ? (
                    <div className="w-40 h-28 mx-auto rounded-2xl overflow-hidden border border-[#304B3B]/15">
                      <img src={photoPreviewUrl} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <Camera className="w-8 h-8 mx-auto text-[#73967B]" />
                  )}
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] max-w-md mx-auto">
                    {lang === 'id'
                      ? 'Foto dipakai sebagai gambar draf. Isi foto belum dibaca otomatis (belum ada pembaca teks), jadi bahan dan langkah Anda tulis sendiri di tahap berikutnya.'
                      : 'The photo becomes the draft image. Its text is not read automatically yet (no text reader), so you add ingredients and steps yourself on the next step.'}
                  </p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      setPhotoFileName(file?.name || 'catatan_resep.jpg');
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') setPhotoPreviewUrl(reader.result);
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="text-xs"
                  />
                </div>
              ) : captureMethod === 'ai' ? (
                <div className="p-4 rounded-2xl bg-[#DDE7D5]/60 dark:bg-[#24342B] text-xs space-y-2">
                  <p className="font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                    {lang === 'id' ? 'Impor Cerdas AI (Simulasi)' : 'Smart AI Import (Simulated)'}
                  </p>
                  <textarea
                    rows={4}
                    value={rawCaptureText}
                    onChange={(e) => setRawCaptureText(e.target.value)}
                    className="w-full p-3 rounded-xl bg-white dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                  />
                </div>
              ) : (
                <textarea
                  rows={8}
                  value={rawCaptureText}
                  onChange={(e) => setRawCaptureText(e.target.value)}
                  className="w-full p-3.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-mono"
                />
              )}

              <div className="flex justify-end gap-2">
                <LiquidButton variant="ghost" onClick={() => setCaptureOpen(false)}>
                  {t.common.cancel}
                </LiquidButton>
                <LiquidButton variant="primary" onClick={handleExtractCapture}>
                  {lang === 'id' ? 'Pratinjau & Koreksi →' : 'Preview & Correct →'}
                </LiquidButton>
              </div>
            </>
          ) : (
            capturedDraft && (
              <div className="space-y-4">
                <div className="p-3 rounded-2xl bg-[#DDE7D5]/60 dark:bg-[#24342B] text-xs font-medium text-[#304B3B] dark:text-[#DDE7D5] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'id'
                      ? 'Tahap Validasi: Periksa dan koreksi resep impor sebelum disimpan privat.'
                      : 'Validation Step: Review & correct imported fields before saving privately.'}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{lang === 'id' ? 'Judul' : 'Title'}</label>
                  <input
                    type="text"
                    value={capturedDraft.titleId}
                    onChange={(e) =>
                      setCapturedDraft({ ...capturedDraft, titleId: e.target.value, titleEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t.common.servings}</label>
                    <input
                      type="number"
                      value={capturedDraft.servings}
                      onChange={(e) => setCapturedDraft({ ...capturedDraft, servings: Number(e.target.value) || 2 })}
                      className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">{lang === 'id' ? 'Durasi (mnt)' : 'Duration (min)'}</label>
                    <input
                      type="number"
                      value={capturedDraft.durationMinutes}
                      onChange={(e) =>
                        setCapturedDraft({ ...capturedDraft, durationMinutes: Number(e.target.value) || 20 })
                      }
                      className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                    />
                  </div>
                </div>
                <div className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {capturedDraft.ingredients.length} {lang === 'id' ? 'bahan terdeteksi' : 'ingredients detected'} ·{' '}
                  {capturedDraft.steps.length} {lang === 'id' ? 'langkah' : 'steps'}
                </div>
                <div className="flex justify-between pt-2">
                  <LiquidButton variant="ghost" onClick={() => setCaptureStage('input')}>
                    ← {t.common.back}
                  </LiquidButton>
                  <LiquidButton variant="primary" onClick={handleConfirmCaptured}>
                    {lang === 'id' ? 'Konfirmasi & Simpan Privat' : 'Confirm & Save Privately'}
                  </LiquidButton>
                </div>
              </div>
            )
          )}
        </div>
      </ModalShell>

      {/* Optional AI Idea Draft Modal */}
      <ModalShell
        open={aiGenOpen}
        onClose={() => setAiGenOpen(false)}
        maxWidth="max-w-lg"
        title={lang === 'id' ? 'Buat Draf Ide Resep (Simulasi AI)' : 'AI Idea Draft (Simulated)'}
      >
        <div className="p-6 space-y-4">
          <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
            {lang === 'id'
              ? `Menggunakan penyedia aktif ${aiGenerateDecision.providerName || 'Simulasi'} (${aiGenerateDecision.model || '-'}). Hasil disimpan sebagai Draf Pribadi dan tidak pernah diterbitkan otomatis.`
              : `Uses active provider ${aiGenerateDecision.providerName || 'Simulated'} (${aiGenerateDecision.model || '-'}). Saved privately as a Draft and never auto-published.`}
          </p>
          <div>
            <label className="block text-xs font-semibold mb-1.5">
              {lang === 'id' ? 'Tema / Ide Hidangan' : 'Dish Theme / Idea'}
            </label>
            <input
              type="text"
              value={aiGenPrompt}
              onChange={(e) => setAiGenPrompt(e.target.value)}
              placeholder={lang === 'id' ? 'Contoh: Sup Tahu Jahe Hangat' : 'e.g. Warm Ginger Tofu Soup'}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <LiquidButton variant="ghost" onClick={() => setAiGenOpen(false)}>
              {t.common.cancel}
            </LiquidButton>
            <LiquidButton
              variant="primary"
              disabled={!aiGenerateDecision.canUseAI}
              onClick={() => {
                const { recipe, decision } = onGenerateAIDraft(aiGenPrompt);
                if (!recipe) {
                  onToast('warning', aiUnavailableText(decision));
                  setAiGenOpen(false);
                  return;
                }
                onSavePersonalRecipe(recipe);
                setAiGenOpen(false);
                setAiGenPrompt('');
                setTab('drafts');
                openEditor(recipe);
                onToast(
                  'success',
                  lang === 'id' ? 'Draf AI dibuat di Studio' : 'AI Draft created in Studio',
                  `${decision.providerName} · ${decision.model}`
                );
              }}
            >
              <Sparkles className="w-4 h-4" />
              {lang === 'id' ? 'Susun Draf' : 'Generate Draft'}
            </LiquidButton>
          </div>
        </div>
      </ModalShell>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!unsaveTarget}
        title={lang === 'id' ? 'Hapus dari Tersimpan?' : 'Remove from Saved?'}
        description={lang === 'id' ? 'Resep ini hanya dihapus dari daftar Tersimpan Anda. Resep resmi tidak berubah.' : 'This only removes the recipe from your Saved list. The official recipe is not changed.'}
        confirmLabel={lang === 'id' ? 'Hapus dari Tersimpan' : 'Remove from Saved'}
        cancelLabel={lang === 'id' ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setUnsaveTarget(null)}
        onConfirm={() => { if (unsaveTarget && onUnsaveRecipe) onUnsaveRecipe(unsaveTarget.id); setUnsaveTarget(null); }}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        title={lang === 'id' ? 'Hapus Resep Pribadi?' : 'Delete Personal Recipe?'}
        description={
          lang === 'id'
            ? `Resep "${deleteTarget?.titleId}" akan dihapus permanen dari Studio Pribadi Anda.`
            : `"${deleteTarget?.titleEn}" will be permanently removed from your Studio.`
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeletePersonalRecipe(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
