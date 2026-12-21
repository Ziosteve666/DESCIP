import React, { useEffect, useMemo, useRef, useState } from 'react';
import { scrollToListMenu } from '../ui/scrollToListMenu';
import { formatAllergenTag } from '../../data/allergens';
import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FolderTree,
  HardDrive,
  Image as ImageIcon,
  Lock,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { COMMON_UNITS, formatUnitLabel, INGREDIENT_CATEGORIES } from '../../data/ingredients';
import {
  buildRecipeFromExpansionRow,
  catalogEntryToEditableRecipe,
  ExpansionPackRecipeRow,
  mapCategoryIdToAppCategory,
  validateOfficialRecipeForPublish,
} from '../../services/catalogService';
import { CategoriesCuisinesConfig } from '../../services/storageAdapter';
import {
  AIFeatureKey,
  AIProviderId,
  AIProviderSlotConfig,
  AIUsageLogEntry,
  AuditLogEntry,
  CatalogImageCheckpoint,
  CommunityPost,
  DiskImageProbeResult,
  ImageManifestData,
  IngredientCategory,
  IngredientMasterItem,
  Language,
  MediaAssetItem,
  MembershipStatus,
  OfficialCatalogData,
  OfficialCatalogRecipeEntry,
  OfficialCatalogReviewStatus,
  OwnerSystemSettings,
  Recipe,
  UserAccount,
} from '../../types/domain';
import {
  BarUnfold,
  ConfirmDialog,
  CountUp,
  IOSCheckbox,
  IOSToggle,
  LineDrawSVG,
  LiquidButton,
  ModalShell,
} from '../ui/MotionPrimitives';
import {
  CulinaryEmptyState,
  IngredientIllustration,
  RecipeImage,
  UserAvatarBadge,
} from '../ui/IngredientIllustration';
import { CatalogPhotoSyncCard } from './CatalogPhotoSyncCard';
import { useCatalogStatus } from '../../context/CatalogStatusContext';
import { Pagination, pageSlice } from '../ui/Pagination';
import { CatalogImageTrackerPanel } from './CatalogImageTrackerPanel';
import { RecipeEditorModal } from './RecipeEditorModal';
import { last7Days, type OwnerAnalytics } from '../../services/ownerAnalytics';
import { CommunityCenterOwner } from './CommunityCenterOwner';
import type { CenterApi } from '../../services/connected/communityCenter';
import { categoryLabel, countryLabel, cuisineLabel } from '../../data/catalogLabels';
import { RECIPE_V2_IMPORT_TEMPLATE, hasBlockingIssue, validateImportRows, type ImportIssue } from '../../services/bulkImportValidation';

type OwnerSection =
  | 'members'
  | 'official'
  | 'bulk'
  | 'ingredients'
  | 'categories'
  | 'media'
  | 'moderation'
  | 'ai'
  | 'analytics'
  | 'backup'
  | 'audit'
  | 'center'
  | 'settings';

const ILLUSTRATION_KEYS = [
  'chicken',
  'duck',
  'beef',
  'lamb',
  'minced_meat',
  'shrimp',
  'fish',
  'salmon',
  'mackerel',
  'squid',
  'tomato',
  'spinach',
  'kangkung',
  'bokchoy',
  'carrot',
  'potato',
  'cabbage',
  'corn',
  'eggplant',
  'zucchini',
  'chayote',
  'cucumber',
  'mushroom',
  'longbean',
  'greenbean',
  'pepper',
  'lime',
  'lemon',
  'mango',
  'pineapple',
  'avocado',
  'garlic',
  'shallot',
  'onion',
  'chili',
  'ginger',
  'galangal',
  'turmeric',
  'lemongrass',
  'kaffir_leaf',
  'bay_leaf',
  'pandan',
  'nut',
  'coriander',
  'cumin',
  'kecap',
  'soy_sauce',
  'coconut',
  'tamarind',
  'terasi',
  'miso',
  'fish_sauce',
  'tomato_paste',
  'egg',
  'butter',
  'milk',
  'cheese',
  'rice',
  'noodle',
  'pasta',
  'flour',
  'bread',
  'tempeh',
  'tofu',
  'peanut',
  'sugar',
  'herb_leaf',
] as const;

interface OwnerControlPanelProps {
  lang: Language;
  users: UserAccount[];
  officialRecipes: Recipe[];
  officialCatalog: OfficialCatalogData | null;
  imageManifest: ImageManifestData | null;
  catalogDiskProbes: Record<string, DiskImageProbeResult>;
  catalogCheckpoints: Record<string, CatalogImageCheckpoint>;
  ingredients: IngredientMasterItem[];
  categoriesConfig: CategoriesCuisinesConfig;
  mediaLibrary: MediaAssetItem[];
  communityPosts: CommunityPost[];
  publishedCommunityRecipes: Recipe[];
  ownerSettings: OwnerSystemSettings;
  aiUsageLogs: AIUsageLogEntry[];
  auditLogs: AuditLogEntry[];
  onUpdateCatalogCheckpoint: (
    recipeId: string,
    reviewStatus: OfficialCatalogReviewStatus,
    notes?: string,
    manualFailed?: boolean,
    regenerationQueued?: boolean
  ) => void;
  onBulkUpdateCatalogCheckpoints: (updates: CatalogImageCheckpoint[]) => void;
  onRefreshCatalogProbes: (extraIds?: string[]) => Promise<void>;
  onOpenPreview?: (recipe: Recipe) => void;
  onUpdateMemberStatus: (userId: string, status: MembershipStatus, reason?: string) => void;
  /** False when the server does not yet allow suspended/rejected -> approved. */
  canReactivateMembers?: boolean;
  onSaveOfficialRecipes: (recipes: Recipe[]) => void;
  onSaveIngredients: (items: IngredientMasterItem[]) => void;
  onSaveCategoriesConfig: (cfg: CategoriesCuisinesConfig) => void;
  onSaveMediaLibrary: (items: MediaAssetItem[]) => void;
  onModeratePost: (postId: string, status: 'approved' | 'flagged', clearReports?: boolean) => void;
  onApproveCommunityRecipe: (recipeId: string, approve: boolean) => void;
  /** QA07-R01: audited moderation actions with a reason (server-authorized in connected mode). */
  onModerationAction?: (action: ModerationAction) => void;
  /** QA07-R01: Owner deletes a Member account (exact email + reason). */
  onDeleteMember?: (userId: string, confirmEmail: string, reason: string) => void;
  onSaveOwnerSettings: (settings: OwnerSystemSettings) => void;
  onExportBackup: () => void;
  /** QA07-R01 CP04-C: rename / replace a library image (server-authorized in connected mode). */
  onRenameMedia?: (item: MediaAssetItem, title: string) => void;
  onReplaceMedia?: (item: MediaAssetItem, dataUrl: string, sizeKb: number) => Promise<boolean>;
  /** QA07-R01 CP03: Owner-only Recipe V2 audit ZIP (connected builds). Resolves true on success. */
  onDownloadAuditV2?: () => Promise<boolean>;
  /** Connected builds: real Owner analytics from the server (replaces the demo figures). */
  analytics?: OwnerAnalytics | null;
  /** QA04: shared-backend build. Demo figures, mock credentials and file-less media are not used there. */
  connected?: boolean;
  /** Community Center management API (connected builds only). */
  centerApi?: CenterApi | null;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

/** Readable audit action names; unknown codes are shown as they are. */
const AUDIT_ACTIONS: Record<string, [string, string]> = {
  MODERATED_POST_APPROVED: ['Postingan disetujui', 'Post approved'],
  MODERATED_POST_PENDING: ['Postingan dikembalikan ke antrean', 'Post set to pending'],
  MODERATED_POST_FLAGGED: ['Postingan ditandai', 'Post flagged'],
  APPROVED_MEMBER: ['Anggota disetujui', 'Member approved'],
  'membership.approved': ['Anggota disetujui', 'Member approved'],
  'membership.rejected': ['Anggota ditolak', 'Member rejected'],
  'membership.suspended': ['Anggota ditangguhkan', 'Member suspended'],
  'membership.pending': ['Anggota dikembalikan ke menunggu', 'Member set back to pending'],
  'owner.promote': ['Akun Pemilik diaktifkan', 'Owner account activated'],
  'media.add': ['Media ditambahkan', 'Media added'],
  'backup.export': ['Ekspor cadangan', 'Backup exported'],
  'community.post.approved': ['Postingan disetujui', 'Post approved'],
  'community.post.pending': ['Postingan dikembalikan ke antrean', 'Post sent back to review'],
  'community.post.flagged': ['Postingan ditandai', 'Post flagged'],
  'community.recipe.published': ['Resep komunitas diterbitkan', 'Community recipe published'],
  'community.recipe.rejected': ['Resep komunitas ditolak', 'Community recipe rejected'],
  'community.recipe.pending_review': ['Resep komunitas dikembalikan ke tinjauan', 'Community recipe sent back to review'],
};
function auditActionLabel(code: string, isId: boolean): string {
  const hit = AUDIT_ACTIONS[code];
  return hit ? hit[isId ? 0 : 1] : code;
}

export type ModerationAction =
  | { type: 'rejectPost' | 'hidePost'; postId: string; reason: string }
  | { type: 'editPost'; postId: string; recipeTitle: string; caption: string }
  | { type: 'deletePost'; postId: string; reason: string }
  | { type: 'deleteComment'; postId: string; commentId: string; reason: string }
  | { type: 'rejectRecipe' | 'deleteRecipe'; recipeId: string; reason: string };

export const OwnerControlPanel: React.FC<OwnerControlPanelProps> = ({
  lang,
  users,
  officialRecipes,
  officialCatalog,
  imageManifest,
  catalogDiskProbes,
  catalogCheckpoints,
  ingredients,
  categoriesConfig,
  mediaLibrary,
  communityPosts,
  publishedCommunityRecipes,
  ownerSettings,
  aiUsageLogs,
  auditLogs,
  onUpdateCatalogCheckpoint,
  onBulkUpdateCatalogCheckpoints,
  onRefreshCatalogProbes,
  onOpenPreview,
  onUpdateMemberStatus,
  canReactivateMembers = true,
  onSaveOfficialRecipes,
  onSaveIngredients,
  onSaveCategoriesConfig,
  onSaveMediaLibrary,
  analytics = null,
  connected = false,
  centerApi = null,
  onModeratePost,
  onApproveCommunityRecipe,
  onModerationAction,
  onDeleteMember,
  onSaveOwnerSettings,
  onExportBackup,
  onRenameMedia,
  onReplaceMedia,
  onDownloadAuditV2,
  onToast,
}) => {
  const isId = lang === 'id';
  // QA07: while the released catalogue loads, counts show '…' instead of a false 0.
  const catalogLoading = useCatalogStatus().status === 'loading' && officialRecipes.length === 0;
  const [section, setSection] = useState<OwnerSection>('members');
  const [downloadingAuditZip, setDownloadingAuditZip] = useState(false);



  // 1. Member Management Filter & Optional Reason Confirmation
  const [memberFilter, setMemberFilter] = useState<'all' | MembershipStatus>('all');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberActionTarget, setMemberActionTarget] = useState<{
    user: UserAccount;
    targetStatus: 'suspended' | 'rejected';
  } | null>(null);
  const [memberActionReason, setMemberActionReason] = useState('');

  // 2. Official Recipe CRUD & Image Production Tracker Sub-Tab
  const [officialSubTab, setOfficialSubTab] = useState<'demo' | 'tracker'>('demo');
  const [officialModalRecipe, setOfficialModalRecipe] = useState<Recipe | null>(null);
  const [officialModalIsCatalog, setOfficialModalIsCatalog] = useState(false);
  const [officialDeleteTarget, setOfficialDeleteTarget] = useState<Recipe | null>(null);
  const [officialSearch, setOfficialSearch] = useState('');
  const [officialCollectionFilter, setOfficialCollectionFilter] = useState<'active' | 'catalog' | 'drafts' | 'all'>('active');
  const [officialStatusFilter, setOfficialStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived' | 'blocked'>('all');
  const [officialCountryFilter, setOfficialCountryFilter] = useState<string>('all');
  const [officialCategoryFilter, setOfficialCategoryFilter] = useState<string>('all');
  const [officialPageSize, setOfficialPageSize] = useState<16 | 32 | 48>(16);
  const [officialPage, setOfficialPage] = useState(1);
  const officialMenuRef = useRef<HTMLDivElement>(null);
  const [selectedOfficialIds, setSelectedOfficialIds] = useState<Set<string>>(new Set());

  // 3. Bulk JSON/CSV & Recipe Expansion Pack Import State
  const [bulkInput, setBulkInput] = useState('');
  const [bulkPasteOpen, setBulkPasteOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<{ name: string; bytes: number; kind: 'data' | 'webp'; stem?: string }[]>([]);
  const [bulkIssues, setBulkIssues] = useState<ImportIssue[][]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ imported: string[]; failed: { id: string; reason: string }[] } | null>(null);
  const [bulkPreviewRows, setBulkPreviewRows] = useState<ExpansionPackRecipeRow[] | null>(null);
  const [bulkPackIngredients, setBulkPackIngredients] = useState<IngredientMasterItem[]>([]);
  const [bulkUploadedWebp, setBulkUploadedWebp] = useState<Record<string, { url: string; bytes: number; name: string }>>({});
  const [bulkPackSummary, setBulkPackSummary] = useState<{
    packName: string;
    manifestItemsCount: number;
    warnings: string[];
  } | null>(null);

  // 4. Ingredient Master Modal & Delete Confirm State
  const [ingModalItem, setIngModalItem] = useState<IngredientMasterItem | null>(null);
  const [ingDeleteTarget, setIngDeleteTarget] = useState<IngredientMasterItem | null>(null);
  const [ingAliasesText, setIngAliasesText] = useState('');
  const [ingSearch, setIngSearch] = useState('');

  // 5. Category / Cuisine / Country Management
  type TaxGroup = 'categories' | 'cuisines' | 'countries';
  const [taxModal, setTaxModal] = useState<{ group: TaxGroup; existing: string | null; idLabel: string; enLabel: string } | null>(null);
  const taxNoun = (g: TaxGroup) => g === 'categories' ? (isId ? 'Kategori' : 'Category') : g === 'cuisines' ? (isId ? 'Jenis Masakan' : 'Cuisine') : (isId ? 'Negara' : 'Country');

  // 6. Media Library Mock Upload
  type MediaKind = 'recipe_photo' | 'ingredient_illustration' | 'cooksnap' | 'other';
  const [mediaUploadOpen, setMediaUploadOpen] = useState(false);
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaKind, setNewMediaKind] = useState<MediaKind>('recipe_photo');
  const [newMediaFile, setNewMediaFile] = useState<{ dataUrl: string; sizeKb: number; name: string } | null>(null);
  const [newMediaError, setNewMediaError] = useState('');
  const [mediaSearch, setMediaSearch] = useState('');
  const [mediaKindFilter, setMediaKindFilter] = useState<'all' | MediaKind>('all');
  const [mediaPageNo, setMediaPageNo] = useState(1);
  const [mediaMenuId, setMediaMenuId] = useState<string | null>(null);
  const [mediaView, setMediaView] = useState<MediaAssetItem | null>(null);
  const [mediaRename, setMediaRename] = useState<{ item: MediaAssetItem; title: string } | null>(null);
  const [mediaReplace, setMediaReplace] = useState<{ item: MediaAssetItem; file: { dataUrl: string; sizeKb: number; name: string } | null; error: string; busy: boolean } | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaDeleteTarget, setMediaDeleteTarget] = useState<MediaAssetItem | null>(null);
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);

  // 7. Community Moderation Policy Confirmation
  const [pendingPolicyConfirm, setPendingPolicyConfirm] = useState<boolean | null>(null);

  // 8. AI Control Center Active Provider Slot Inspector
  const [focusedProviderId, setFocusedProviderId] = useState<AIProviderId>(ownerSettings.defaultAiProviderId);
  const [providerConfigOpen, setProviderConfigOpen] = useState(false);
  const [analyticsPeriod, setAnalyticsPeriod] = useState<'7d' | '30d' | 'all'>('7d');
  type AuditCat = 'member' | 'community' | 'recipe' | 'ingredient' | 'media' | 'system';
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCat, setAuditCat] = useState<'all' | AuditCat>('all');
  const [auditRange, setAuditRange] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditPageNo, setAuditPageNo] = useState(1);
  const [auditDetail, setAuditDetail] = useState<AuditLogEntry | null>(null);
  const auditCatOf = (action: string): AuditCat =>
    /member|membership|account/i.test(action) ? 'member'
      : /community|post|comment|cooksnap/i.test(action) ? 'community'
      : /ingredient/i.test(action) ? 'ingredient'
      : /recipe|catalog/i.test(action) ? 'recipe'
      : /media|photo/i.test(action) ? 'media' : 'system';
  const auditCatLabel = (c: AuditCat) => ({
    member: isId ? 'Anggota' : 'Members', community: isId ? 'Komunitas' : 'Community', recipe: isId ? 'Resep' : 'Recipes',
    ingredient: isId ? 'Bahan' : 'Ingredients', media: 'Media', system: isId ? 'Sistem' : 'System',
  })[c];
  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  const shortTarget = (t: string) => t.replace(UUID_RE, (u) => `${u.slice(0, 8)}…`);
  const fmt24 = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t)
      ? new Date(t).toLocaleString(isId ? 'id-ID' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
      : '—';
  };
  const filteredAudit = (() => {
    const q = auditSearch.trim().toLowerCase();
    const now = Date.now();
    const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
    const from = auditRange === 'today' ? startToday.getTime()
      : auditRange === '7d' ? now - 7 * 864e5 : auditRange === '30d' ? now - 30 * 864e5
      : auditRange === 'custom' && auditFrom ? Date.parse(`${auditFrom}T00:00:00`) : -Infinity;
    const to = auditRange === 'custom' && auditTo ? Date.parse(`${auditTo}T23:59:59`) : Infinity;
    return auditLogs
      .filter((l) => {
        const t = Date.parse(l.timestamp);
        if (Number.isFinite(t) && (t < from || t > to)) return false;
        if (auditCat !== 'all' && auditCatOf(l.action) !== auditCat) return false;
        return !q || `${auditActionLabel(l.action, isId)} ${l.action} ${l.actorName} ${l.target}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  })();
  const auditPage = pageSlice(filteredAudit, auditPageNo, 20);

  // System settings draft (nothing is saved until "Simpan Perubahan").
  const settingsBase = { banner: ownerSettings.maintenanceBanner, maxRecipes: String(ownerSettings.maxPersonalRecipesPerMember), autoApprove: ownerSettings.registrationAutoApprove };
  const [settingsDraft, setSettingsDraftState] = useState(settingsBase);
  const [settingsTouched, setSettingsTouched] = useState(false);
  const setSettingsDraft = (d: typeof settingsBase) => { setSettingsDraftState(d); setSettingsTouched(true); };
  // Follow server-loaded values until the Owner starts editing.
  useEffect(() => {
    if (!settingsTouched) setSettingsDraftState({ banner: ownerSettings.maintenanceBanner, maxRecipes: String(ownerSettings.maxPersonalRecipesPerMember), autoApprove: ownerSettings.registrationAutoApprove });
  }, [ownerSettings.maintenanceBanner, ownerSettings.maxPersonalRecipesPerMember, ownerSettings.registrationAutoApprove, settingsTouched]);
  const [autoApproveConfirm, setAutoApproveConfirm] = useState<boolean | null>(null);
  const settingsDirty = settingsDraft.banner !== settingsBase.banner || settingsDraft.maxRecipes !== settingsBase.maxRecipes || settingsDraft.autoApprove !== settingsBase.autoApprove;
  const maxRecipesValid = /^[0-9]{1,4}$/.test(settingsDraft.maxRecipes.trim()) && Number(settingsDraft.maxRecipes) >= 10 && Number(settingsDraft.maxRecipes) <= 5000;
  const bannerValid = settingsDraft.banner.length <= 300;
  const lastBackupAt = auditLogs
    .filter((l) => /backup\.export|BACKUP|EXPORT/i.test(l.action))
    .map((l) => l.timestamp)
    .sort()
    .pop() ?? null;
  const [providerAdvancedOpen, setProviderAdvancedOpen] = useState(false);
  const [aiLogOpen, setAiLogOpen] = useState(false);
  const [providerDraft, setProviderDraft] = useState<AIProviderSlotConfig | null>(null);

  const navGroups: {
    groupLabel: string;
    items: { id: OwnerSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
  }[] = [
    {
      groupLabel: isId ? 'Anggota & Komunitas' : 'Members & Community',
      items: [
        { id: 'members', label: isId ? 'Manajemen Anggota' : 'Member Management', icon: Users },
        { id: 'moderation', label: isId ? 'Moderasi Komunitas' : 'Community Moderation', icon: Shield },
      ],
    },
    {
      groupLabel: isId ? 'Katalog & Bahan' : 'Catalog & Pantry',
      items: [
        { id: 'official', label: isId ? 'Resep Resmi' : 'Official Recipes', icon: BookOpen },
        { id: 'bulk', label: isId ? 'Impor Massal JSON/CSV' : 'Bulk JSON/CSV Import', icon: FileSpreadsheet },
        { id: 'ingredients', label: isId ? 'Master Bahan' : 'Ingredient Master', icon: Database },
        { id: 'categories', label: isId ? 'Kategori & Masakan' : 'Categories & Cuisines', icon: FolderTree },
        { id: 'media', label: isId ? 'Media & Penyimpanan' : 'Media & Storage', icon: ImageIcon },
      ],
    },
    {
      groupLabel: isId ? 'AI & Sistem' : 'AI & System',
      items: [
        { id: 'ai', label: isId ? 'Pusat Kontrol AI' : 'AI Control Center', icon: Sparkles },
        { id: 'analytics', label: isId ? 'Analitik & Penggunaan' : 'Analytics & Usage', icon: Activity },
        { id: 'backup', label: isId ? 'Cadangan & Ekspor' : 'Backup & Export', icon: Download },
        { id: 'center', label: isId ? 'Pusat Komunitas' : 'Community Center', icon: Users },
        { id: 'audit', label: isId ? 'Log Audit' : 'Audit Logs', icon: Lock },
        { id: 'settings', label: isId ? 'Pengaturan Sistem' : 'System Settings', icon: Settings },
      ],
    },
  ];

  const statusBadge = (status: MembershipStatus) => {
    const map: Record<MembershipStatus, { label: string; cls: string }> = {
      approved: {
        label: isId ? 'Disetujui' : 'Approved',
        cls: 'bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]',
      },
      pending: {
        label: isId ? 'Menunggu' : 'Pending',
        cls: 'bg-[#E7B78A]/35 text-[#7A4A21] dark:bg-[#E7B78A]/20 dark:text-[#F4CEA8]',
      },
      suspended: {
        label: isId ? 'Ditangguhkan' : 'Suspended',
        cls: 'bg-[#D68B49]/25 text-[#8A4E16] dark:text-[#F0B982]',
      },
      rejected: {
        label: isId ? 'Ditolak' : 'Rejected',
        cls: 'bg-[#C65243]/15 text-[#C65243] dark:text-[#F29C91]',
      },
    };
    return map[status];
  };

  // Filtered Members
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (memberFilter !== 'all' && u.status !== memberFilter) return false;
      if (q && !`${u.name} ${u.email} ${u.location}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, memberFilter, memberSearch]);

  const [memberRoleFilter, setMemberRoleFilter] = useState<'all' | 'owner' | 'member'>('all');
  const [memberSort, setMemberSort] = useState<'newest' | 'oldest' | 'az'>('newest');
  const [memberPageNo, setMemberPageNo] = useState(1);
  const [memberMenuId, setMemberMenuId] = useState<string | null>(null);
  const [memberDetail, setMemberDetail] = useState<UserAccount | null>(null);
  const [memberReactivate, setMemberReactivate] = useState<UserAccount | null>(null);
  const [memberDelete, setMemberDelete] = useState<{ user: UserAccount; email: string; reason: string } | null>(null);
  const memberStats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.status === 'approved').length,
    pending: users.filter((u) => u.status === 'pending').length,
    suspended: users.filter((u) => u.status === 'suspended').length,
  }), [users]);
  const sortedMembers = useMemo(() => {
    const list = filteredMembers.filter((u) => memberRoleFilter === 'all' || u.role === memberRoleFilter);
    const time = (u: UserAccount) => { const t = Date.parse(u.joinedAt); return Number.isFinite(t) ? t : 0; };
    return [...list].sort((a, b) =>
      memberSort === 'az' ? a.name.localeCompare(b.name, isId ? 'id' : 'en')
        : memberSort === 'oldest' ? time(a) - time(b) : time(b) - time(a));
  }, [filteredMembers, memberRoleFilter, memberSort, isId]);
  const memberPage = pageSlice(sortedMembers, memberPageNo, 20);
  const formatJoined = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t)
      ? new Date(t).toLocaleDateString(isId ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      : '—';
  };

  const officialRecipesMap = useMemo(
    () => new Map(officialRecipes.map((r) => [r.id, r])),
    [officialRecipes]
  );

  const catalogEntriesMap = useMemo(
    () => new Map((officialCatalog?.recipes || []).map((c) => [c.recipe_id, c])),
    [officialCatalog]
  );

  type OfficialManagementRow = {
    recipe: Recipe;
    isSavedInLibrary: boolean;
    isCatalogEntry: boolean;
    hasVerifiedImage: boolean;
  };

  const combinedOfficialRows = useMemo<OfficialManagementRow[]>(() => {
    const rows: OfficialManagementRow[] = [];
    const seenIds = new Set<string>();

    officialRecipes.forEach((r) => {
      seenIds.add(r.id);
      const isCatalog = catalogEntriesMap.has(r.id);
      rows.push({
        recipe: r,
        isSavedInLibrary: true,
        isCatalogEntry: isCatalog,
        hasVerifiedImage: !!r.imageUrl || !!catalogDiskProbes[r.id]?.exists,
      });
    });

    if (officialCatalog) {
      officialCatalog.recipes.forEach((entry) => {
        if (seenIds.has(entry.recipe_id)) return;
        const verified = !!catalogDiskProbes[entry.recipe_id]?.exists;
        rows.push({
          recipe: catalogEntryToEditableRecipe(entry, undefined, verified),
          isSavedInLibrary: false,
          isCatalogEntry: true,
          hasVerifiedImage: verified,
        });
      });
    }

    return rows;
  }, [officialRecipes, officialCatalog, catalogEntriesMap, catalogDiskProbes]);

  const filteredOfficialRows = useMemo(() => {
    const q = officialSearch.trim().toLowerCase();
    return combinedOfficialRows.filter(({ recipe, isSavedInLibrary, isCatalogEntry }) => {
      if (officialCollectionFilter === 'active' && !isSavedInLibrary) return false;
      if (officialCollectionFilter === 'catalog' && !isCatalogEntry) return false;
      if (officialCollectionFilter === 'drafts' && recipe.status !== 'draft') return false;
      if (officialStatusFilter === 'blocked') { if (!recipe.publicationBlocked) return false; }
      else if (officialStatusFilter !== 'all' && recipe.status !== officialStatusFilter) return false;
      if (officialCountryFilter !== 'all' && recipe.country !== officialCountryFilter) return false;
      if (officialCategoryFilter !== 'all' && recipe.category !== officialCategoryFilter) return false;
      if (
        q &&
        !`${recipe.id} ${recipe.titleId} ${recipe.titleEn} ${recipe.country} ${recipe.category}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    combinedOfficialRows,
    officialCollectionFilter,
    officialStatusFilter,
    officialCountryFilter,
    officialCategoryFilter,
    officialSearch,
  ]);

  const officialStats = useMemo(() => {
    const catalogRows = officialRecipes.filter((r) => /^[A-Z]{3}-[0-9]{4}$/.test(r.id));
    return {
      catalog: catalogRows.length,
      available: catalogRows.filter((r) => r.status === 'published' && !r.publicationBlocked).length,
      blocked: catalogRows.filter((r) => r.publicationBlocked).length,
      drafts: officialRecipes.filter((r) => r.status === 'draft').length,
    };
  }, [officialRecipes]);
  const [officialMenuId, setOfficialMenuId] = useState<string | null>(null);
  const duplicateOfficial = (row: OfficialManagementRow) => {
    const id = `rec_off_${Date.now()}`;
    const { publicationBlock: _b, publicationBlocked: _x, ownerNotes: _n, ...rest } = row.recipe;
    setOfficialModalIsCatalog(false);
    setOfficialModalRecipe({
      ...rest,
      id,
      slug: id,
      titleId: `${row.recipe.titleId} (Salinan)`,
      titleEn: `${row.recipe.titleEn} (Copy)`,
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const officialTotalPages = Math.max(1, Math.ceil(filteredOfficialRows.length / officialPageSize));
  const safeOfficialPage = Math.min(officialPage, officialTotalPages);
  const officialPageItems = filteredOfficialRows.slice(
    (safeOfficialPage - 1) * officialPageSize,
    safeOfficialPage * officialPageSize
  );

  const [ingCategoryFilter, setIngCategoryFilter] = useState<'all' | IngredientCategory>('all');
  const [ingUsageFilter, setIngUsageFilter] = useState<'all' | 'used' | 'unused'>('all');
  const [ingSort, setIngSort] = useState<'az' | 'usage'>('az');
  const [ingPageNo, setIngPageNo] = useState(1);
  /** Recipe references per master ID, from the loaded official recipes (real data). */
  const ingredientUsage = useMemo(() => {
    const m = new Map<string, number>();
    officialRecipes.forEach((r) => {
      new Set(r.ingredients.map((x) => x.ingredientId).filter(Boolean) as string[]).forEach((id) => m.set(id, (m.get(id) ?? 0) + 1));
    });
    return m;
  }, [officialRecipes]);
  const filteredIngredients = useMemo(() => {
    const q = ingSearch.trim().toLowerCase();
    const list = ingredients.filter((i) => {
      if (ingCategoryFilter !== 'all' && i.category !== ingCategoryFilter) return false;
      const used = (ingredientUsage.get(i.id) ?? 0) > 0;
      if (ingUsageFilter === 'used' && !used) return false;
      if (ingUsageFilter === 'unused' && used) return false;
      return !q || `${i.id} ${i.nameId} ${i.nameEn} ${i.aliases.join(' ')}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => ingSort === 'usage'
      ? (ingredientUsage.get(b.id) ?? 0) - (ingredientUsage.get(a.id) ?? 0)
      : (isId ? a.nameId : a.nameEn).localeCompare(isId ? b.nameId : b.nameEn, isId ? 'id' : 'en'));
  }, [ingredients, ingSearch, ingCategoryFilter, ingUsageFilter, ingSort, ingredientUsage, isId]);
  const ingPage = pageSlice(filteredIngredients, ingPageNo, 16);
  const taxUsage = useMemo(() => {
    const count = (pick: (r: Recipe) => string) => {
      const m = new Map<string, number>();
      officialRecipes.forEach((r) => { const v = pick(r); if (v) m.set(v, (m.get(v) ?? 0) + 1); });
      return m;
    };
    return { categories: count((r) => r.category), cuisines: count((r) => r.cuisine), countries: count((r) => r.country) };
  }, [officialRecipes]);
  const taxLabel = (g: TaxGroup, v: string, l: 'id' | 'en') =>
    g === 'categories' ? categoryLabel(v, l) : g === 'cuisines' ? cuisineLabel(v, l) : countryLabel(v, l);
  const taxValues = (g: TaxGroup) => {
    const configured = categoriesConfig[g];
    const fromCatalog = [...taxUsage[g].keys()].filter((v) => !configured.some((c) => c.toLowerCase() === v.toLowerCase()));
    return { configured, fromCatalog };
  };
  const REQUIRED_COUNTRIES = ['Indonesia', 'China', 'Malaysia', 'Singapore', 'Thailand', 'Vietnam'];

  const ingCategoryLabel = (c: string) => {
    const hit = INGREDIENT_CATEGORIES.find((x) => x.id === c);
    return hit ? (isId ? hit.labelId : hit.labelEn) : c;
  };

  // Official Recipes CRUD Helpers
  const openNewOfficialModal = () => {
    const id = `rec_off_${Date.now()}`;
    const now = new Date().toISOString();
    setOfficialModalIsCatalog(false);
    setOfficialModalRecipe({
      ...officialRecipes[0],
      id,
      slug: id,
      titleId: '',
      titleEn: '',
      subtitleId: '',
      subtitleEn: '',
      imageUrl: '',
      prepMinutes: 10,
      cookMinutes: 20,
      durationMinutes: 30,
      flavors: ['Savory'],
      dietaryTags: [], // QA04: no unverified Halal claim by default
      allergens: [],
      tipsId: [],
      tipsEn: [],
      alternativesId: [],
      alternativesEn: [],
      pairedDishIds: [],
      tableRole: 'main',
      source: 'official',
      status: 'draft',
      authorId: 'usr_owner_1',
      authorName: 'Descip Kitchen',
      ingredients: [{ ingredientId: 'ing_chicken', nameId: 'Daging Ayam', nameEn: 'Chicken', quantity: 400, unit: 'g' }],
      steps: [
        {
          id: `${id}_s1`,
          titleId: 'Persiapan & Memasak',
          titleEn: 'Prep & Cook',
          instructionId: '',
          instructionEn: '',
          timerSeconds: 600,
          animationType: 'sizzle',
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
  };

  const openOfficialEditorForCatalogEntry = (entry: OfficialCatalogRecipeEntry) => {
    const existing = officialRecipesMap.get(entry.recipe_id);
    const verified = !!catalogDiskProbes[entry.recipe_id]?.exists;
    const editable = catalogEntryToEditableRecipe(entry, existing, verified);
    setOfficialModalIsCatalog(true);
    setOfficialModalRecipe(editable);
  };

  const handleSaveOfficialEditor = (updated: Recipe, targetStatus: Recipe['status']) => {
    const exists = officialRecipes.some((r) => r.id === updated.id);
    const next = exists
      ? officialRecipes.map((r) => (r.id === updated.id ? updated : r))
      : [updated, ...officialRecipes];
    onSaveOfficialRecipes(next);
    setOfficialModalRecipe(null);
    onToast(
      'success',
      targetStatus === 'published'
        ? isId
          ? 'Resep resmi divalidasi & diterbitkan'
          : 'Official recipe validated & published'
        : targetStatus === 'archived'
          ? isId
            ? 'Resep resmi diarsipkan'
            : 'Official recipe archived'
          : isId
            ? 'Draf resep resmi tersimpan (terisolasi dari pengguna)'
            : 'Official draft saved (isolated from users)'
    );
  };

  const handleToggleOfficialStatusRow = (row: OfficialManagementRow) => {
    const { recipe, isSavedInLibrary } = row;
    if (recipe.status !== 'published') {
      const check = validateOfficialRecipeForPublish(recipe, isId);
      if (!check.valid) {
        onToast(
          'warning',
          isId ? 'Lengkapi resep sebelum terbit' : 'Complete recipe before publishing',
          check.errors[0]
        );
        setOfficialModalIsCatalog(row.isCatalogEntry);
        setOfficialModalRecipe(recipe);
        return;
      }
    }
    const nextStatus: Recipe['status'] = recipe.status === 'published' ? 'archived' : 'published';
    const updated: Recipe = { ...recipe, status: nextStatus, updatedAt: new Date().toISOString() };
    const next = isSavedInLibrary
      ? officialRecipes.map((x) => (x.id === recipe.id ? updated : x))
      : [updated, ...officialRecipes];
    onSaveOfficialRecipes(next);
    onToast(
      'info',
      nextStatus === 'published'
        ? isId
          ? `${recipe.titleId} diterbitkan`
          : `${recipe.titleEn} published`
        : isId
          ? `${recipe.titleId} diarsipkan`
          : `${recipe.titleEn} archived`
    );
  };

  const handleBulkOfficialAction = (targetStatus: 'published' | 'draft' | 'archived') => {
    if (selectedOfficialIds.size === 0) return;
    const rowMap = new Map(combinedOfficialRows.map((r) => [r.recipe.id, r]));
    const updatedMap = new Map(officialRecipes.map((r) => [r.id, r]));
    let applied = 0;
    let skippedIncomplete = 0;
    const now = new Date().toISOString();

    selectedOfficialIds.forEach((id) => {
      const row = rowMap.get(id);
      if (!row) return;
      if (targetStatus === 'published') {
        const check = validateOfficialRecipeForPublish(row.recipe, isId);
        if (!check.valid) {
          skippedIncomplete += 1;
          return;
        }
      }
      updatedMap.set(id, { ...row.recipe, status: targetStatus, updatedAt: now });
      applied += 1;
    });

    if (applied === 0) {
      onToast(
        'warning',
        isId ? 'Tidak ada resep yang memenuhi syarat' : 'No eligible recipes updated',
        skippedIncomplete > 0
          ? isId
            ? `${skippedIncomplete} draf belum lengkap dilewati untuk menjaga isolasi.`
            : `${skippedIncomplete} incomplete drafts skipped to protect user isolation.`
          : undefined
      );
      return;
    }

    onSaveOfficialRecipes(Array.from(updatedMap.values()));
    setSelectedOfficialIds(new Set());
    onToast(
      'success',
      isId ? `${applied} resep resmi diperbarui (${targetStatus})` : `${applied} official recipes updated (${targetStatus})`,
      skippedIncomplete > 0
        ? isId
          ? `${skippedIncomplete} draf belum lengkap tetap terisolasi.`
          : `${skippedIncomplete} incomplete drafts kept isolated.`
        : undefined
    );
  };

  // Bulk JSON/CSV Preview + Ingredient Mapping + Duplicate Detection
  const matchIngredientMasterId = (rawName: string): string => {
    const norm = rawName.trim().toLowerCase();
    const hit = ingredients.find(
      (i) =>
        i.nameId.toLowerCase() === norm ||
        i.nameEn.toLowerCase() === norm ||
        i.aliases.some((a) => a.toLowerCase() === norm)
    );
    return hit?.id || '';
  };

  const handleExpansionFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const nextWebp = { ...bulkUploadedWebp };
    let jsonLoaded = false;

    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.webp')) {
        const stem = file.name.replace(/\.webp$/i, '').toUpperCase();
        setBulkFiles((prev) => [...prev.filter((f) => f.name !== file.name), { name: file.name, bytes: file.size, kind: 'webp', stem }]);
        nextWebp[stem] = {
          url: URL.createObjectURL(file),
          bytes: file.size,
          name: file.name,
        };
      } else if (lower.endsWith('.json') || lower.endsWith('.csv')) {
        const text = await file.text();
        setBulkInput(text);
        setBulkFiles((prev) => [...prev.filter((f) => f.kind !== 'data'), { name: file.name, bytes: file.size, kind: 'data' }]);
        setBulkPreviewRows(null);
        setBulkResult(null);
        jsonLoaded = true;
      }
    }

    setBulkUploadedWebp(nextWebp);
    onToast(
      'info',
      isId ? 'Berkas Expansion Pack dimuat' : 'Expansion Pack files staged',
      `${Object.keys(nextWebp).length} .webp${jsonLoaded ? (isId ? ' + JSON/CSV siap dipratinjau' : ' + JSON/CSV ready to preview') : ''}`
    );
  };

  const handleParseBulkPreview = (overrideWebpMap?: Record<string, { url: string; bytes: number; name: string }>) => {
    const webpMap = overrideWebpMap || bulkUploadedWebp;
    const trimmed = bulkInput.trim();
    if (!trimmed) {
      onToast('error', isId ? 'Input masih kosong' : 'Input is empty');
      return;
    }
    try {
      let rawList: Record<string, unknown>[] = [];
      let packIngredients: IngredientMasterItem[] = [];
      let manifestItemsCount = 0;
      let packName = isId ? 'Paket Impor Kustom' : 'Custom Import Pack';
      const warnings: string[] = [];

      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          rawList = parsed;
        } else if (parsed && typeof parsed === 'object') {
          const obj = parsed as Record<string, unknown>;
          packName = String(obj.expansion_pack_id || obj.catalog_id || packName);
          if (Array.isArray(obj.recipes)) {
            rawList = obj.recipes as Record<string, unknown>[];
          } else {
            rawList = [obj];
          }
          if (Array.isArray(obj.ingredients)) {
            const existingIngIds = new Set(ingredients.map((i) => i.id.toLowerCase()));
            const existingIngNames = new Set(
              ingredients.flatMap((i) => [i.nameId.toLowerCase(), i.nameEn.toLowerCase()])
            );
            packIngredients = (obj.ingredients as Record<string, unknown>[])
              .filter((ing) => {
                const nId = String(ing.nameId || ing.name_id || '').trim().toLowerCase();
                const nEn = String(ing.nameEn || ing.name_en || '').trim().toLowerCase();
                const id = String(ing.id || ing.ingredient_id || '').trim().toLowerCase();
                return (nId || nEn) && !existingIngIds.has(id) && !existingIngNames.has(nId) && !existingIngNames.has(nEn);
              })
              .map((ing, idx) => ({
                id: String(ing.id || ing.ingredient_id || `ing_pack_${Date.now()}_${idx}`),
                nameId: String(ing.nameId || ing.name_id || ing.nameEn || 'Bahan Baru'),
                nameEn: String(ing.nameEn || ing.name_en || ing.nameId || 'New Ingredient'),
                category: (String(ing.category || 'other') as IngredientCategory),
                defaultUnit: String(ing.defaultUnit || ing.default_unit || 'g'),
                illustrationKey: String(ing.illustrationKey || 'herb_leaf'),
                accentHex: String(ing.accentHex || '#73967B'),
                aliases: Array.isArray(ing.aliases) ? ing.aliases.map(String) : [],
                substitutions: [],
              }));
          }
          if (obj.image_manifest && typeof obj.image_manifest === 'object') {
            const man = obj.image_manifest as { items?: unknown[] };
            manifestItemsCount = Array.isArray(man.items) ? man.items.length : 0;
          }
        }
      } else {
        const lines = trimmed.split('\n').filter(Boolean);
        const startIdx = lines[0]?.toLowerCase().includes('title') ? 1 : 0;
        rawList = lines.slice(startIdx).map((line) => {
          const cols = line.split(',').map((c) => c.trim());
          const ingNames = (cols[7] || 'Bawang Putih')
            .split(';')
            .map((n) => ({ name: n.trim(), quantity: 100, unit: 'g' }));
          return {
            titleId: cols[0] || 'Resep CSV',
            titleEn: cols[1] || cols[0] || 'CSV Recipe',
            country: cols[2] || 'Indonesia',
            cuisine: cols[3] || 'Indonesian',
            category: cols[4] || 'Main Dish',
            durationMinutes: Number(cols[5]) || 30,
            servings: Number(cols[6]) || 4,
            ingredients: ingNames,
          };
        });
      }

      const existingOfficialIds = new Set(officialRecipes.map((r) => r.id.toLowerCase()));
      const existingOfficialTitles = new Set(
        officialRecipes.flatMap((r) => [r.titleId.toLowerCase(), r.titleEn.toLowerCase()])
      );
      const catalogIdSet = new Set((officialCatalog?.recipes || []).map((c) => c.recipe_id.toUpperCase()));

      const preview: ExpansionPackRecipeRow[] = rawList.map((row, idx) => {
        const contentObj =
          row.content && typeof row.content === 'object' ? (row.content as Record<string, unknown>) : null;
        const recipeId = String(row.recipe_id || row.id || '').trim();
        const v2Title = row.title && typeof row.title === 'object' ? (row.title as Record<string, unknown>) : null;
        const plainTitle = typeof row.title === 'string' ? row.title : '';
        const tId = String(contentObj?.title_id || v2Title?.id || row.titleId || plainTitle || '');
        const tEn = String(contentObj?.title_en || v2Title?.en || row.titleEn || '');

        const rawIngSource = Array.isArray(contentObj?.ingredients)
          ? contentObj.ingredients
          : Array.isArray(row.ingredients)
            ? row.ingredients
            : [];

        const mappedIngs = rawIngSource.map((item: Record<string, unknown>) => {
          const v2Name = item?.name && typeof item.name === 'object' ? (item.name as Record<string, unknown>) : null;
          const rawName = String(item?.name_id || v2Name?.id || (typeof item?.name === 'string' ? item.name : '') || item?.name_en || v2Name?.en || '');
          return {
            rawName,
            mappedIngredientId: String(item?.ingredient_id || item?.ingredientId || matchIngredientMasterId(rawName)),
            quantity: Number(item?.quantity) || 0,
            unit: String(item?.unit || ''),
          };
        });

        const rawStepSource = Array.isArray(contentObj?.steps)
          ? contentObj.steps
          : Array.isArray(row.steps)
            ? row.steps
            : [];

        const parsedSteps = rawStepSource.map((st: Record<string, unknown>, sIdx: number) => {
          const tt = st.title && typeof st.title === 'object' ? (st.title as Record<string, unknown>) : null;
          const ins = st.instructions && typeof st.instructions === 'object' ? (st.instructions as Record<string, unknown>) : null;
          return {
            id: String(st.id || `${recipeId}_s${sIdx + 1}`),
            titleId: String(st.title_id || tt?.id || st.titleId || `Langkah ${sIdx + 1}`),
            titleEn: String(st.title_en || tt?.en || st.titleEn || `Step ${sIdx + 1}`),
            instructionId: String(st.instruction_id || ins?.id || st.instructionId || ''),
            instructionEn: String(st.instruction_en || ins?.en || st.instructionEn || ''),
            timerSeconds: Number(st.timer_seconds || st.timerSeconds) || undefined,
          };
        });

        const hasContent = mappedIngs.length > 0 && parsedSteps.length > 0;
        const expectedPath = String(row.image_expected_path || `images/${recipeId}.webp`);
        const normalizedId = recipeId.toUpperCase();
        const uploadedWebp = webpMap[normalizedId];
        const diskProbe = catalogDiskProbes[normalizedId];
        const hasImageAsset = !!uploadedWebp || !!diskProbe?.exists;
        const imageSizeWarning =
          uploadedWebp && uploadedWebp.bytes > 130 * 1024
            ? `${Math.round(uploadedWebp.bytes / 1024)} KB (>120 KB)`
            : undefined;

        const isDuplicateOfficial =
          existingOfficialIds.has(recipeId.toLowerCase()) ||
          existingOfficialTitles.has(tId.toLowerCase()) ||
          existingOfficialTitles.has(tEn.toLowerCase());

        const matchesCatalogEntry = catalogIdSet.has(normalizedId);
        const reviewObj = row.review && typeof row.review === 'object' ? (row.review as Record<string, unknown>) : null;
        const pubStatus =
          String(row.publication_status || reviewObj?.publication || row.status || '').toLowerCase() === 'published'
            ? ('published' as const)
            : ('draft' as const);

        const prepMin = Number(contentObj?.prep_minutes || row.prepMinutes || 0);
        const cookMin = Number(contentObj?.cook_minutes || row.cookMinutes || 0);
        const duration = Number(row.durationMinutes) || prepMin + cookMin;

        return {
          tempId: `bulk_${Date.now()}_${idx}`,
          recipeId,
          titleId: tId,
          titleEn: tEn,
          subtitleId: String(contentObj?.description_id || (row.description && typeof row.description === 'object' ? (row.description as Record<string, unknown>).id : '') || row.subtitleId || ''),
          country: String(row.cuisine_country || row.country || 'Indonesia'),
          cuisine: String(row.cuisine || row.cuisine_country || 'Indonesian'),
          category: mapCategoryIdToAppCategory(String(row.category_id || row.category || 'Main Dish')),
          durationMinutes: duration,
          servings: Number(contentObj?.servings || row.servings) || 0,
          imageExpectedPath: expectedPath,
          hasContent,
          publicationStatus: pubStatus,
          hasImageAsset,
          imageSizeWarning,
          rawIngredients: mappedIngs,
          steps: parsedSteps,
          isDuplicateOfficial,
          matchesCatalogEntry,
          include: false,
        };
      });
      const issues = validateImportRows(preview, {
        existingIds: new Set(officialRecipes.map((r) => r.id.toUpperCase())),
        masterIngredientIds: new Set(ingredients.map((i) => i.id)),
        rawRows: rawList,
      });
      preview.forEach((p, i) => { p.include = !hasBlockingIssue(issues[i]); });
      setBulkIssues(issues);
      setBulkResult(null);

      const incompleteCount = preview.filter((p) => !p.hasContent).length;
      if (incompleteCount > 0) {
        warnings.push(
          isId
            ? `${incompleteCount} resep belum memiliki bahan/langkah lengkap dan akan tetap berstatus draf (tidak tampil ke pengguna).`
            : `${incompleteCount} recipes lack complete ingredients/steps and will remain drafts (hidden from users).`
        );
      }

      setBulkPackIngredients(packIngredients);
      setBulkPackSummary({ packName, manifestItemsCount, warnings });
      setBulkPreviewRows(preview);
    } catch {
      onToast('error', isId ? 'Format JSON/CSV tidak valid' : 'Invalid JSON/CSV payload');
    }
  };

  const handleConfirmBulkImport = () => {
    setBulkConfirmOpen(false);
    if (!bulkPreviewRows) return;
    const existing = new Set(officialRecipes.map((r) => r.id.toUpperCase()));
    const failed: { id: string; reason: string }[] = [];
    const chosen = bulkPreviewRows.filter((r, i) => {
      if (!r.include) return false;
      const blocking = (bulkIssues[i] ?? []).find((x) => x.level === 'error');
      if (blocking) { failed.push({ id: r.recipeId || '—', reason: isId ? blocking.textId : blocking.textEn }); return false; }
      if (existing.has(r.recipeId.toUpperCase())) {
        failed.push({ id: r.recipeId, reason: isId ? 'ID sudah ada; tidak ditimpa.' : 'ID already exists; not overwritten.' });
        return false;
      }
      return true;
    });
    if (chosen.length === 0) {
      setBulkResult({ imported: [], failed });
      onToast('warning', isId ? 'Tidak ada resep yang diimpor' : 'No recipes imported');
      return;
    }

    let mergedIngredients = ingredients;
    if (bulkPackIngredients.length > 0) {
      const known = new Set(ingredients.map((i) => i.id.toLowerCase()));
      const fresh = bulkPackIngredients.filter((i) => !known.has(i.id.toLowerCase()));
      if (fresh.length > 0) {
        mergedIngredients = [...ingredients, ...fresh];
        onSaveIngredients(mergedIngredients);
      }
    }

    const baseTemplate = officialRecipes[0];
    const additions: Recipe[] = chosen.map((row) => ({
      ...buildRecipeFromExpansionRow(row, mergedIngredients, baseTemplate, bulkUploadedWebp[row.recipeId.toUpperCase()]?.url),
      status: 'draft' as const,
    }));
    onSaveOfficialRecipes([...additions, ...officialRecipes]);
    setBulkPreviewRows(null);
    setBulkPackIngredients([]);
    setBulkPackSummary(null);
    setBulkIssues([]);
    setBulkResult({ imported: additions.map((a) => a.id), failed });
    onToast(
      'success',
      isId ? `${additions.length} resep diimpor sebagai draf` : `${additions.length} recipes imported as drafts`,
      failed.length > 0 ? (isId ? `${failed.length} gagal` : `${failed.length} failed`) : undefined
    );
  };

  const downloadImportTemplate = () => {
    const blob = new Blob([JSON.stringify(RECIPE_V2_IMPORT_TEMPLATE, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'descip-recipe-v2-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  // AI Control Center Helpers
  const focusedProvider =
    ownerSettings.aiProviders.find((p) => p.id === focusedProviderId) || ownerSettings.aiProviders[0];
  const activeDefaultProvider =
    ownerSettings.aiProviders.find((p) => p.id === ownerSettings.defaultAiProviderId) || ownerSettings.aiProviders[0];

  const isDefaultQuotaOk =
    activeDefaultProvider.dailyUsed < activeDefaultProvider.dailyLimit &&
    activeDefaultProvider.monthlyUsed < activeDefaultProvider.monthlyLimit;
  const isEngineReady =
    ownerSettings.aiEnabled &&
    activeDefaultProvider.enabled &&
    activeDefaultProvider.connectionStatus === 'connected' &&
    isDefaultQuotaOk;

  const updateProviderSlot = (id: AIProviderId, patch: Partial<AIProviderSlotConfig>) => {
    const nextProviders = ownerSettings.aiProviders.map((p) => (p.id === id ? { ...p, ...patch } : p));
    onSaveOwnerSettings({ ...ownerSettings, aiProviders: nextProviders });
  };

  const handleTestProvider = (slot: AIProviderSlotConfig) => {
    if (slot.id === 'custom_api' && !slot.endpointUrl.trim()) {
      updateProviderSlot(slot.id, { connectionStatus: 'error', lastTestedAt: new Date().toISOString() });
      onToast(
        'error',
        `${slot.displayName}: ${isId ? 'URL endpoint wajib diisi untuk uji koneksi' : 'Endpoint URL required for simulated test'}`
      );
      return;
    }
    if (connected) {
      // No real provider call exists yet and AI stays OFF: never report a passed check.
      updateProviderSlot(slot.id, { connectionStatus: 'untested', lastTestedAt: new Date().toISOString() });
      onToast('info', slot.displayName, isId ? 'Uji koneksi nyata belum tersedia. AI tetap OFF.' : 'A real connection test is not available yet. AI stays OFF.');
      return;
    }
    updateProviderSlot(slot.id, { connectionStatus: 'connected', lastTestedAt: new Date().toISOString() });
    onToast(
      'success',
      `${slot.displayName} (${slot.selectedModel})`,
      isId ? 'Uji koneksi simulasi berhasil' : 'Simulated connection check passed'
    );
  };

  const handleSaveAndActivateProvider = (slot: AIProviderSlotConfig) => {
    if (slot.connectionStatus !== 'connected') {
      onToast(
        'warning',
        isId ? 'Jalankan Uji Koneksi terlebih dahulu' : 'Run Test Connection first',
        isId
          ? 'Pastikan status koneksi terhubung sebelum mengaktifkan penyedia bawaan.'
          : 'Verify simulated connection status before activating this default provider.'
      );
      return;
    }
    const nextProviders = ownerSettings.aiProviders.map((p) =>
      p.id === slot.id ? { ...p, enabled: true, connectionStatus: 'connected' as const } : p
    );
    onSaveOwnerSettings({
      ...ownerSettings,
      defaultAiProviderId: slot.id,
      aiProviders: nextProviders,
    });
    onToast(
      'success',
      isId
        ? `${slot.displayName} disimpan & diaktifkan sebagai bawaan`
        : `${slot.displayName} saved & activated as default provider`
    );
  };

  const featurePermissionLabel = (fk: AIFeatureKey) => {
    const labels: Record<AIFeatureKey, { id: string; en: string }> = {
      recipeCapture: { id: 'Impor Pintar', en: 'Recipe Capture' },
      recipeGeneration: { id: 'Draf Ide Studio', en: 'Studio Idea Draft' },
      myKitchen: { id: 'Tips Dapurku', en: 'My Kitchen Chef Tips' },
      completeMyTable: { id: 'Catatan Harmoni Meja', en: 'Table Pairing Note' },
    };
    return isId ? labels[fk].id : labels[fk].en;
  };

  const totalMediaKb = mediaLibrary.reduce((acc, m) => acc + m.sizeKb, 0);
  const totalMediaMb = Math.round((totalMediaKb / 1024) * 10) / 10;
  /** Connected: the media library limit set in the server migration (400 MB, 500 files). Demo: unknown. */
  const storageQuotaMb: number | null = connected ? 400 : null;
  const MEDIA_FILE_LIMIT = connected ? 500 : null;
  const mediaKindOf = (m: MediaAssetItem): MediaKind =>
    (['recipe_photo', 'ingredient_illustration', 'cooksnap'] as string[]).includes(m.category) ? (m.category as MediaKind) : 'other';
  const mediaKindLabel = (k: MediaKind) => ({
    recipe_photo: isId ? 'Foto Resep' : 'Recipe Photo',
    ingredient_illustration: isId ? 'Ilustrasi Bahan' : 'Ingredient Illustration',
    cooksnap: 'Cooksnap',
    other: isId ? 'Aset Lainnya' : 'Other Asset',
  })[k];
  const usedMediaUrls = new Set(officialRecipes.map((r) => r.imageUrl).filter(Boolean));
  const filteredMedia = mediaLibrary.filter((m) => {
    if (mediaKindFilter !== 'all' && mediaKindOf(m) !== mediaKindFilter) return false;
    const q = mediaSearch.trim().toLowerCase();
    return !q || `${m.title} ${m.category}`.toLowerCase().includes(q);
  });
  const mediaPage = pageSlice(filteredMedia, mediaPageNo, 16);
  const mediaPercent = storageQuotaMb ? Math.min(100, (totalMediaKb / 1024 / storageQuotaMb) * 100) : null;
  const pendingPosts = communityPosts.filter((p) => p.status === 'pending');
  const reportedPosts = communityPosts.filter((p) => p.reports.length > 0);
  const pendingCommunityRecipes = publishedCommunityRecipes.filter((r) => r.status === 'pending_review');
  // QA07 moderation list: every post and community recipe the Owner can manage, normalised to one row shape.
  const [modTab, setModTab] = useState<'all' | 'cooksnap' | 'recipe' | 'reports'>('all');
  const [modStatus, setModStatus] = useState<'all' | 'pending' | 'published' | 'rejected'>('all');
  const [modQuery, setModQuery] = useState('');
  const [modPage, setModPage] = useState(1);
  const modItems = useMemo(() => [
    ...communityPosts.map((p) => ({ kind: 'post' as const, id: p.id, title: p.recipeTitle, author: p.authorName, image: p.photoUrl, date: p.createdAt,
      status: (p.status === 'approved' ? 'published' : p.status === 'pending' ? 'pending' : 'rejected') as 'published' | 'pending' | 'rejected',
      reports: p.reports.length, reasons: p.reports.map((r) => r.reason).join(' · ') })),
    ...publishedCommunityRecipes.map((r) => ({ kind: 'recipe' as const, id: r.id, title: isId ? r.titleId : r.titleEn, author: r.authorName, image: r.imageUrl, date: r.updatedAt,
      status: (r.status === 'published' ? 'published' : r.status === 'pending_review' ? 'pending' : 'rejected') as 'published' | 'pending' | 'rejected',
      reports: 0, reasons: '' })),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || '')), [communityPosts, publishedCommunityRecipes, isId]);
  const modFiltered = modItems.filter((m) => (modTab === 'all' || (modTab === 'cooksnap' && m.kind === 'post') || (modTab === 'recipe' && m.kind === 'recipe') || (modTab === 'reports' && m.reports > 0)) &&
    (modStatus === 'all' || m.status === modStatus) && (!modQuery.trim() || `${m.title} ${m.author}`.toLowerCase().includes(modQuery.trim().toLowerCase())));
  const modPaged = pageSlice(modFiltered, modPage, 20);
  type ModRow = (typeof modItems)[number];
  const [modMenuKey, setModMenuKey] = useState<string | null>(null);
  const [modDetail, setModDetail] = useState<ModRow | null>(null);
  const [modReason, setModReason] = useState<{ row: ModRow; kind: 'reject' | 'hide' } | null>(null);
  const [modEdit, setModEdit] = useState<{ row: ModRow; title: string; caption: string } | null>(null);
  const [modDelete, setModDelete] = useState<{ row: ModRow; commentId?: string } | null>(null);
  const [modReasonText, setModReasonText] = useState('');
  const reasonOk = modReasonText.trim().length >= 3 && modReasonText.length <= 500;
  const postOf = (row: ModRow | null) => (row && row.kind === 'post' ? communityPosts.find((p) => p.id === row.id) ?? null : null);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#73967B]">
            {isId ? 'Panel Kontrol Pemilik' : 'Owner Control Panel'}
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {isId ? 'Administrasi Descip' : 'Descip Administration'}
          </h1>
        </div>
        <div className="px-3.5 py-2 rounded-2xl bg-[#DDE7D5]/65 dark:bg-[#24342B] text-xs font-medium text-[#304B3B] dark:text-[#DDE7D5] inline-flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isId
              ? 'Batas privasi: Pemilik tidak dapat mengakses resep pribadi anggota.'
              : 'Privacy boundary: Owner cannot access members’ private recipes.'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Grouped Sidebar Navigation */}
        <aside className="lg:col-span-3 p-3 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 flex lg:flex-col gap-3 overflow-x-auto no-scrollbar">
          {navGroups.map((group) => (
            <div key={group.groupLabel} className="flex lg:flex-col gap-1 shrink-0">
              <p className="hidden lg:block px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#73967B]">
                {group.groupLabel}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`px-3.5 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left transition-colors ${
                      active
                        ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                        : 'text-[#586B5E] dark:text-[#A1B3A6] hover:bg-[#FAF8F2] dark:hover:bg-[#111914]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <div className="lg:col-span-9 p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-5">
          {/* 1. MEMBER MANAGEMENT */}
          {section === 'members' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold">{isId ? 'Manajemen Anggota' : 'Member Management'}</h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-1">
                  {isId
                    ? 'Kelola status keanggotaan. Owner hanya melihat data administratif, bukan resep pribadi, stok dapur atau daftar belanja anggota.'
                    : 'Manage membership status. Owners see administrative data only, never members\u2019 private recipes, pantry or shopping lists.'}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: isId ? 'Total' : 'Total', value: memberStats.total },
                  { label: isId ? 'Aktif' : 'Active', value: memberStats.active },
                  { label: isId ? 'Menunggu' : 'Pending', value: memberStats.pending },
                  { label: isId ? 'Ditangguhkan' : 'Suspended', value: memberStats.suspended },
                ].map((st) => (
                  <div key={st.label} className="rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 p-3">
                    <p className="text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">{st.label}</p>
                    <p className="font-display text-2xl font-semibold tabular-nums">{st.value}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#586B5E]" />
                  <input
                    type="search"
                    aria-label={isId ? 'Cari nama atau email' : 'Search name or email'}
                    value={memberSearch}
                    onChange={(e) => { setMemberSearch(e.target.value); setMemberPageNo(1); }}
                    placeholder={isId ? 'Cari nama atau email' : 'Search name or email'}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                  />
                </div>
                <select
                  aria-label={isId ? 'Filter status' : 'Status filter'}
                  value={memberFilter}
                  onChange={(e) => { setMemberFilter(e.target.value as 'all' | MembershipStatus); setMemberPageNo(1); }}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                >
                  <option value="all">{isId ? 'Semua Status' : 'All Statuses'}</option>
                  <option value="pending">{isId ? 'Menunggu' : 'Pending'}</option>
                  <option value="approved">{isId ? 'Aktif' : 'Active'}</option>
                  <option value="suspended">{isId ? 'Ditangguhkan' : 'Suspended'}</option>
                  <option value="rejected">{isId ? 'Ditolak' : 'Rejected'}</option>
                </select>
                <select
                  aria-label={isId ? 'Filter role' : 'Role filter'}
                  value={memberRoleFilter}
                  onChange={(e) => { setMemberRoleFilter(e.target.value as 'all' | 'owner' | 'member'); setMemberPageNo(1); }}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                >
                  <option value="all">{isId ? 'Semua Role' : 'All Roles'}</option>
                  <option value="owner">Owner</option>
                  <option value="member">Member</option>
                </select>
                <select
                  aria-label={isId ? 'Urutkan' : 'Sort'}
                  value={memberSort}
                  onChange={(e) => { setMemberSort(e.target.value as 'newest' | 'oldest' | 'az'); setMemberPageNo(1); }}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                >
                  <option value="newest">{isId ? 'Terbaru' : 'Newest'}</option>
                  <option value="oldest">{isId ? 'Terlama' : 'Oldest'}</option>
                  <option value="az">A–Z</option>
                </select>
              </div>

              {filteredMembers.length === 0 ? (
                <CulinaryEmptyState
                  compact
                  title={isId ? 'Tidak ada anggota cocok' : 'No matching members'}
                  description={isId ? 'Coba ubah filter atau kata kunci pencarian.' : 'Try adjusting the filters or search query.'}
                />
              ) : (
                <>
                  <div className="overflow-x-auto rounded-2xl border border-[#304B3B]/10">
                    <table className="w-full text-xs">
                      <thead className="bg-[#FAF8F2] dark:bg-[#111914] text-left text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">{isId ? 'Anggota' : 'Member'}</th>
                          <th scope="col" className="px-3 py-2 font-semibold hidden sm:table-cell">Role</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                          <th scope="col" className="px-3 py-2 font-semibold hidden md:table-cell">{isId ? 'Bergabung' : 'Joined'}</th>
                          <th scope="col" className="px-3 py-2 font-semibold text-right">{isId ? 'Aksi' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#304B3B]/10">
                        {memberPage.items.map((u) => {
                          const badge = statusBadge(u.status);
                          const isProtected = u.role === 'owner';
                          return (
                            <tr key={u.id}>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <UserAvatarBadge avatarId={u.avatarId} avatarUrl={u.avatarUrl} name={u.name} size="sm" />
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold truncate max-w-[220px]">{u.name}</p>
                                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate max-w-[220px]">{u.email}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 hidden sm:table-cell">
                                {u.role === 'owner'
                                  ? <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-[#304B3B] text-[#FAF8F2]">Owner</span>
                                  : 'Member'}
                              </td>
                              <td className="px-3 py-2.5">
                                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${badge.cls}`}>{badge.label}</span>
                              </td>
                              <td className="px-3 py-2.5 hidden md:table-cell tabular-nums text-[#586B5E] dark:text-[#A1B3A6]">{formatJoined(u.joinedAt)}</td>
                              <td className="px-3 py-2.5 text-right">
                                <div className="relative inline-block">
                                  <button
                                    type="button"
                                    onClick={() => setMemberMenuId(memberMenuId === u.id ? null : u.id)}
                                    aria-label={isId ? `Aksi untuk ${u.name}` : `Actions for ${u.name}`}
                                    aria-expanded={memberMenuId === u.id}
                                    className="p-1.5 rounded-xl text-[#586B5E] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>
                                  {memberMenuId === u.id && (
                                    <div className="absolute right-0 top-8 z-20 w-56 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/12 shadow-lg p-1 text-xs font-semibold text-left">
                                      <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]"
                                        onClick={() => { setMemberMenuId(null); setMemberDetail(u); }}>
                                        {isId ? 'Lihat detail administratif' : 'View admin details'}
                                      </button>
                                      {isProtected ? (
                                        <p className="px-3 py-2 text-[11px] font-normal text-[#586B5E] dark:text-[#A1B3A6]">
                                          {isId ? 'Akun Owner dilindungi dari penangguhan dan penghapusan.' : 'Owner accounts are protected from suspension and deletion.'}
                                        </p>
                                      ) : (
                                        <>
                                          {u.status === 'pending' && (
                                            <>
                                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]"
                                                onClick={() => { setMemberMenuId(null); onUpdateMemberStatus(u.id, 'approved'); }}>
                                                {isId ? 'Setujui' : 'Approve'}
                                              </button>
                                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl text-[#C65243] hover:bg-[#C65243]/10"
                                                onClick={() => { setMemberMenuId(null); setMemberActionReason(''); setMemberActionTarget({ user: u, targetStatus: 'rejected' }); }}>
                                                {isId ? 'Tolak' : 'Reject'}
                                              </button>
                                            </>
                                          )}
                                          {u.status === 'approved' && (
                                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]"
                                              onClick={() => { setMemberMenuId(null); setMemberActionReason(''); setMemberActionTarget({ user: u, targetStatus: 'suspended' }); }}>
                                              {isId ? 'Tangguhkan' : 'Suspend'}
                                            </button>
                                          )}
                                          {(u.status === 'suspended' || u.status === 'rejected') && (canReactivateMembers ? (
                                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]"
                                              onClick={() => { setMemberMenuId(null); setMemberReactivate(u); }}>
                                              {isId ? 'Aktifkan kembali' : 'Reactivate'}
                                            </button>
                                          ) : (
                                            <button type="button" disabled
                                              title={isId ? 'Server belum mengizinkan aktivasi ulang; menunggu persetujuan migration.' : 'The server does not allow reactivation yet; awaiting migration approval.'}
                                              className="w-full text-left px-3 py-2 rounded-xl text-[#586B5E]/60 cursor-not-allowed">
                                              {isId ? 'Aktifkan kembali (menunggu persetujuan server)' : 'Reactivate (awaiting server approval)'}
                                            </button>
                                          ))}
                                          {onDeleteMember && (
                                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl text-[#C65243] hover:bg-[#C65243]/10"
                                              onClick={() => { setMemberMenuId(null); setMemberDelete({ user: u, email: '', reason: '' }); }}>
                                              {isId ? 'Hapus akun' : 'Delete account'}
                                            </button>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pagination page={memberPage.page} totalPages={memberPage.totalPages} lang={isId ? 'id' : 'en'} onPage={setMemberPageNo} />
                </>
              )}
            </div>
          )}

          {/* 2. OFFICIAL RECIPE CRUD + IMAGE PRODUCTION TRACKER */}
          {section === 'official' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-semibold">
                    {isId ? 'Manajemen Resep Resmi' : 'Official Recipe Management'}
                  </h2>
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId ? 'Katalog resmi, draf dan status publikasi.' : 'Official catalogue, drafts and publication status.'}
                  </p>
                </div>

                <div className="inline-flex rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] p-1 border border-[#304B3B]/12">
                  <button
                    type="button"
                    onClick={() => setOfficialSubTab('demo')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      officialSubTab === 'demo'
                        ? 'bg-[#304B3B] text-[#FAF8F2]'
                        : 'text-[#586B5E] dark:text-[#A1B3A6]'
                    }`}
                  >
                    {isId ? `Resep & Draf (${combinedOfficialRows.length})` : `Recipes & Drafts (${combinedOfficialRows.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfficialSubTab('tracker')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      officialSubTab === 'tracker'
                        ? 'bg-[#304B3B] text-[#FAF8F2]'
                        : 'text-[#586B5E] dark:text-[#A1B3A6]'
                    }`}
                  >
                    {isId ? `Pelacak Produksi Gambar (${officialCatalog?.recipes.length ?? 0} entri)` : `Image Production Tracker (${officialCatalog?.recipes.length ?? 0} entries)`}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: isId ? 'Total Katalog' : 'Catalogue Total', value: officialStats.catalog },
                  { label: isId ? 'Tersedia untuk Member' : 'Available to Members', value: officialStats.available },
                  { label: isId ? 'Diblokir' : 'Blocked', value: officialStats.blocked },
                  { label: isId ? 'Draf' : 'Drafts', value: officialStats.drafts },
                ].map((st) => (
                  <div key={st.label} className="rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 p-3">
                    <p className="text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">{st.label}</p>
                    <p className="font-display text-2xl font-semibold tabular-nums">{catalogLoading ? '…' : st.value}</p>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                {isId
                  ? 'Total Katalog = resep katalog resmi yang dimuat. Tersedia untuk Member = katalog terbit tanpa blokir. Diblokir termasuk dalam Total Katalog. Draf dihitung dari status editorial dan dapat beririsan dengan kategori lain.'
                  : 'Catalogue Total = loaded official catalogue recipes. Available to Members = published and not blocked. Blocked is part of the Catalogue Total. Drafts count editorial status and can overlap other groups.'}
              </p>
              <CatalogPhotoSyncCard lang={lang} total={officialRecipes.filter((r) => /^[A-Z]{3}-[0-9]{4}$/.test(r.id)).length} />
              {officialSubTab === 'tracker' && (
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId
                    ? 'Pelacak ini mencatat rencana produksi gambar, bukan jumlah resep aktif. Katalog aktif ada di tab Resep & Draf.'
                    : 'This tracker lists planned image production, not active recipes. The active catalogue is in the Recipes & Drafts tab.'}
                </p>
              )}

              {officialSubTab === 'tracker' ? (
                <CatalogImageTrackerPanel
                  lang={lang}
                  catalog={officialCatalog}
                  manifest={imageManifest}
                  diskProbes={catalogDiskProbes}
                  checkpoints={catalogCheckpoints}
                  uploadedWebpUrls={Object.fromEntries(
                    Object.entries(bulkUploadedWebp).map(([k, v]) => [k, v.url])
                  )}
                  officialRecipesMap={officialRecipesMap}
                  onUpdateCheckpoint={onUpdateCatalogCheckpoint}
                  onBulkUpdateCheckpoints={onBulkUpdateCatalogCheckpoints}
                  onEditCatalogRecipe={openOfficialEditorForCatalogEntry}
                  onRefreshProbes={onRefreshCatalogProbes}
                  onToast={onToast}
                />
              ) : (
                <div className="space-y-4">
                  {/* Search + Collection / Country / Category / Status Filters */}
                  <div ref={officialMenuRef} className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <div className="relative flex-1 min-w-[180px] max-w-xs">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
                        <input
                          type="search"
                          aria-label={isId ? 'Cari ID atau nama resep' : 'Search ID or recipe name'}
                          value={officialSearch}
                          onChange={(e) => {
                            setOfficialSearch(e.target.value);
                            setOfficialPage(1);
                          }}
                          placeholder={isId ? 'Cari ID atau nama resep...' : 'Search ID or recipe name...'}
                          className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                        />
                      </div>

                      <select
                        value={officialCollectionFilter}
                        onChange={(e) => {
                          setOfficialCollectionFilter(e.target.value as typeof officialCollectionFilter);
                          setOfficialPage(1);
                        }}
                        className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                      >
                        <option value="active">
                          {isId ? `Pustaka Aktif (${catalogLoading ? '…' : officialRecipes.length})` : `Active Library (${catalogLoading ? '…' : officialRecipes.length})`}
                        </option>
                        <option value="catalog">
                          {isId ? `Daftar Produksi Gambar (${officialCatalog?.recipes.length ?? 0}, bukan katalog aktif)` : `Image Production List (${officialCatalog?.recipes.length ?? 0}, not the active catalogue)`}
                        </option>
                        <option value="drafts">{isId ? 'Hanya Draf' : 'Drafts Only'}</option>
                        <option value="all">{isId ? 'Semua Gabungan' : 'All Combined'}</option>
                      </select>

                      <select
                        value={officialCountryFilter}
                        onChange={(e) => {
                          setOfficialCountryFilter(e.target.value);
                          setOfficialPage(1);
                        }}
                        className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                      >
                        <option value="all">{isId ? 'Semua Negara' : 'All Countries'}</option>
                        {categoriesConfig.countries.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <select
                        value={officialCategoryFilter}
                        onChange={(e) => {
                          setOfficialCategoryFilter(e.target.value);
                          setOfficialPage(1);
                        }}
                        className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                      >
                        <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
                        {categoriesConfig.categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <select
                        value={officialStatusFilter}
                        onChange={(e) => {
                          setOfficialStatusFilter(e.target.value as typeof officialStatusFilter);
                          setOfficialPage(1);
                        }}
                        className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                      >
                        <option value="all">{isId ? 'Semua Status' : 'All Statuses'}</option>
                        <option value="published">{isId ? 'Terbit' : 'Published'}</option>
                        <option value="draft">{isId ? 'Draf' : 'Draft'}</option>
                        <option value="archived">{isId ? 'Arsip' : 'Archived'}</option>
                        <option value="blocked">{isId ? 'Diblokir' : 'Blocked'}</option>
                      </select>
                    </div>

                    <LiquidButton size="sm" variant="primary" onClick={openNewOfficialModal}>
                      <Plus className="w-3.5 h-3.5" /> {isId ? 'Resep Resmi Baru' : 'New Official Recipe'}
                    </LiquidButton>
                  </div>

                  {/* Bulk Selection & Actions Bar */}
                  <div className="px-3.5 py-2 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const allPageSelected =
                            officialPageItems.length > 0 &&
                            officialPageItems.every((r) => selectedOfficialIds.has(r.recipe.id));
                          setSelectedOfficialIds((prev) => {
                            const next = new Set(prev);
                            if (allPageSelected) {
                              officialPageItems.forEach((r) => next.delete(r.recipe.id));
                            } else {
                              officialPageItems.forEach((r) => next.add(r.recipe.id));
                            }
                            return next;
                          });
                        }}
                        className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 font-semibold inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {officialPageItems.length > 0 &&
                        officialPageItems.every((r) => selectedOfficialIds.has(r.recipe.id))
                          ? isId
                            ? 'Batal Pilih Halaman'
                            : 'Deselect Page'
                          : isId
                            ? 'Pilih Halaman'
                            : 'Select Page'}
                      </button>
                      <span className="text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
                        {isId ? `${selectedOfficialIds.size} terpilih` : `${selectedOfficialIds.size} selected`}
                      </span>
                      {selectedOfficialIds.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedOfficialIds(new Set())}
                          className="px-2 py-1 rounded-xl text-[#C65243] font-semibold hover:bg-[#C65243]/10"
                        >
                          {isId ? `Bersihkan (${selectedOfficialIds.size})` : `Clear (${selectedOfficialIds.size})`}
                        </button>
                      )}
                    </div>

                    {selectedOfficialIds.size > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <LiquidButton size="sm" variant="primary" onClick={() => handleBulkOfficialAction('published')}>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {isId ? 'Validasi & Terbitkan' : 'Validate & Publish'}
                        </LiquidButton>
                        <LiquidButton size="sm" variant="secondary" onClick={() => handleBulkOfficialAction('draft')}>
                          {isId ? 'Jadikan Draf' : 'Set Draft'}
                        </LiquidButton>
                        <LiquidButton size="sm" variant="ghost" onClick={() => handleBulkOfficialAction('archived')}>
                          <Archive className="w-3.5 h-3.5" />
                          {isId ? 'Arsipkan' : 'Archive'}
                        </LiquidButton>
                      </div>
                    )}
                  </div>

                  {officialPageItems.length === 0 ? (
                    <CulinaryEmptyState
                      compact
                      title={isId ? 'Belum ada resep yang cocok' : 'No matching official recipes'}
                      description={
                        isId
                          ? 'Ubah filter pencarian atau tambahkan resep resmi baru.'
                          : 'Adjust the filter or add a new official recipe.'
                      }
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                      {officialPageItems.map((row) => {
                        const r = row.recipe;
                        const isSelected = selectedOfficialIds.has(r.id);
                        const blocked = !!r.publicationBlocked;
                        const statusCls = blocked ? 'bg-[#C65243]/12 text-[#C65243]'
                          : r.status === 'published' ? 'bg-[#DDE7D5] text-[#304B3B]'
                          : r.status === 'draft' ? 'bg-[#E7B78A]/35 text-[#7A4A21]' : 'bg-[#304B3B]/10 text-[#586B5E]';
                        const statusLabel = blocked ? (isId ? 'Diblokir' : 'Blocked')
                          : r.status === 'published' ? (isId ? 'Terbit' : 'Published')
                          : r.status === 'draft' ? (isId ? 'Draf' : 'Draft') : (isId ? 'Arsip' : 'Archived');
                        const itemCls = 'w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]';
                        return (
                          <article key={r.id} className={`relative rounded-2xl border bg-white dark:bg-[#18231C] overflow-hidden flex flex-col ${isSelected ? 'border-[#304B3B] ring-1 ring-[#304B3B]/30' : 'border-[#304B3B]/10'}`}>
                            <div className="relative aspect-[4/3] bg-[#FAF8F2] dark:bg-[#111914]">
                              <RecipeImage size="thumb" src={r.imageUrl} alt={isId ? r.titleId : r.titleEn} category={r.category} cuisine={r.cuisine} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => setSelectedOfficialIds((prev) => { const next = new Set(prev); if (next.has(r.id)) next.delete(r.id); else next.add(r.id); return next; })}
                                aria-label={isId ? `Pilih ${r.id}` : `Select ${r.id}`}
                                aria-pressed={isSelected}
                                className={`absolute top-2 left-2 w-6 h-6 rounded-md flex items-center justify-center border ${isSelected ? 'bg-[#304B3B] border-[#304B3B] text-white' : 'bg-white/90 dark:bg-[#18231C]/90 border-[#73967B]/60 text-transparent'}`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="p-3 space-y-1 flex-1 flex flex-col">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {row.isCatalogEntry && (
                                      <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#304B3B]/10 text-[#304B3B] dark:bg-[#DDE7D5]/15 dark:text-[#DDE7D5]">{r.id}</span>
                                    )}
                                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${statusCls}`}>{statusLabel}</span>
                                  </div>
                                  <p className="font-semibold text-sm leading-snug line-clamp-2">{isId ? r.titleId : r.titleEn}</p>
                                </div>
                                <div className="relative shrink-0">
                                  <button type="button" onClick={() => setOfficialMenuId(officialMenuId === r.id ? null : r.id)}
                                    aria-label={isId ? `Menu ${r.id}` : `Menu for ${r.id}`} aria-expanded={officialMenuId === r.id}
                                    className="p-1.5 rounded-xl text-[#586B5E] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]">
                                    <MoreVertical className="w-4 h-4" />
                                  </button>
                                  {officialMenuId === r.id && (
                                    <div className="absolute right-0 top-8 z-20 w-52 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/12 shadow-lg p-1 text-xs font-semibold">
                                      {onOpenPreview && (
                                        <button type="button" className={itemCls} onClick={() => { setOfficialMenuId(null); onOpenPreview(r); }}>{isId ? 'Lihat' : 'View'}</button>
                                      )}
                                      <button type="button" className={itemCls} onClick={() => { setOfficialMenuId(null); setOfficialModalIsCatalog(row.isCatalogEntry); setOfficialModalRecipe(r); }}>{isId ? 'Edit' : 'Edit'}</button>
                                      {row.isCatalogEntry || blocked ? (
                                        <button type="button" disabled className="w-full text-left px-3 py-2 rounded-xl text-[#586B5E]/60 cursor-not-allowed"
                                          title={blocked ? (isId ? 'Resep diblokir tidak dapat diduplikat.' : 'Blocked recipes cannot be duplicated.') : (isId ? 'Duplikat resep katalog belum tersedia.' : 'Duplicating catalogue recipes is not available yet.')}>
                                          {isId ? 'Duplikat' : 'Duplicate'}
                                        </button>
                                      ) : (
                                        <button type="button" className={itemCls} onClick={() => { setOfficialMenuId(null); duplicateOfficial(row); }}>{isId ? 'Duplikat' : 'Duplicate'}</button>
                                      )}
                                      <button type="button" className={itemCls} onClick={() => { setOfficialMenuId(null); handleToggleOfficialStatusRow(row); }}>
                                        {r.status === 'published' ? (isId ? 'Arsipkan' : 'Archive') : (isId ? 'Terbitkan' : 'Publish')}
                                      </button>
                                      {row.isSavedInLibrary && !row.isCatalogEntry && (
                                        <button type="button" className="w-full text-left px-3 py-2 rounded-xl text-[#C65243] hover:bg-[#C65243]/10"
                                          onClick={() => { setOfficialMenuId(null); setOfficialDeleteTarget(r); }}>{isId ? 'Hapus' : 'Delete'}</button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate mt-auto">
                                {[r.country, r.category].filter(Boolean).join(' · ')} · {r.ingredients.length} {isId ? 'bahan' : 'ingredients'}
                              </p>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {/* Compact Single-Row Pagination (16 / 32 / 48) */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs flex-nowrap overflow-x-auto no-scrollbar">
                    <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
                      <span className="text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
                        {filteredOfficialRows.length === 0
                          ? '0'
                          : `${(safeOfficialPage - 1) * officialPageSize + 1}–${Math.min(
                              safeOfficialPage * officialPageSize,
                              filteredOfficialRows.length
                            )} / ${filteredOfficialRows.length}`}
                      </span>
                      <select
                        value={officialPageSize}
                        onChange={(e) => {
                          setOfficialPageSize(Number(e.target.value) as 16 | 32 | 48);
                          setOfficialPage(1);
                        }}
                        aria-label={isId ? 'Jumlah per halaman' : 'Items per page'}
                        className="px-2 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-medium"
                      >
                        <option value={16}>16 / {isId ? 'hal' : 'page'}</option>
                        <option value={32}>32 / {isId ? 'hal' : 'page'}</option>
                        <option value={48}>48 / {isId ? 'hal' : 'page'}</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                      <button
                        type="button"
                        disabled={safeOfficialPage <= 1}
                        onClick={() => { setOfficialPage((p) => Math.max(1, p - 1)); scrollToListMenu(officialMenuRef.current); }}
                        className="p-1.5 rounded-xl border border-[#304B3B]/15 disabled:opacity-40 hover:bg-[#FAF8F2] dark:hover:bg-[#111914]"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2 font-mono tabular-nums">
                        {safeOfficialPage} / {officialTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeOfficialPage >= officialTotalPages}
                        onClick={() => { setOfficialPage((p) => Math.min(officialTotalPages, p + 1)); scrollToListMenu(officialMenuRef.current); }}
                        className="p-1.5 rounded-xl border border-[#304B3B]/15 disabled:opacity-40 hover:bg-[#FAF8F2] dark:hover:bg-[#111914]"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. BULK JSON/CSV & EXPANSION PACK IMPORT */}
          {section === 'bulk' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold">
                  {isId ? 'Impor Massal & Expansion Pack' : 'Bulk Import & Expansion Pack'}
                </h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">
                  {isId
                    ? 'Unggah berkas resep dan gambar, lalu periksa kelengkapan serta validitasnya sebelum impor.'
                    : 'Upload recipe and image files, then check completeness and validity before importing.'}
                </p>
              </div>

              <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-semibold" aria-label={isId ? 'Langkah impor' : 'Import steps'}>
                {[
                  { n: 1, label: isId ? 'Unggah' : 'Upload', done: bulkFiles.length > 0 || bulkInput.trim().length > 0 },
                  { n: 2, label: isId ? 'Validasi' : 'Validate', done: !!bulkPreviewRows || !!bulkResult },
                  { n: 3, label: isId ? 'Pratinjau' : 'Preview', done: !!bulkPreviewRows || !!bulkResult },
                  { n: 4, label: isId ? 'Impor' : 'Import', done: !!bulkResult },
                ].map((st) => (
                  <li key={st.n} className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${st.done ? 'border-[#73967B]/50 bg-[#DDE7D5]/50 dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]' : 'border-[#304B3B]/12 text-[#586B5E] dark:text-[#A1B3A6]'}`}>
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${st.done ? 'bg-[#304B3B] text-[#FAF8F2]' : 'bg-[#304B3B]/10'}`}>
                      {st.done ? <Check className="w-3 h-3" /> : st.n}
                    </span>
                    {st.label}
                  </li>
                ))}
              </ol>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); void handleExpansionFilesSelected(e.dataTransfer.files); }}
                className="block rounded-2xl border-2 border-dashed border-[#73967B]/45 bg-[#FAF8F2] dark:bg-[#111914] p-6 text-center cursor-pointer hover:border-[#73967B]"
              >
                <p className="text-sm font-semibold">{isId ? 'Tarik berkas ke sini atau Pilih Berkas' : 'Drag files here or Choose Files'}</p>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-1">JSON, CSV, WebP</p>
                <input type="file" multiple accept=".json,.csv,.webp" onChange={(e) => { void handleExpansionFilesSelected(e.target.files); e.target.value = ''; }} className="sr-only" />
              </label>

              {bulkFiles.length > 0 && (
                <ul className="rounded-2xl border border-[#304B3B]/10 divide-y divide-[#304B3B]/10 text-xs">
                  {bulkFiles.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="font-mono truncate">{f.name}</span>
                      <span className="flex items-center gap-3 shrink-0 text-[#586B5E] dark:text-[#A1B3A6]">
                        <span className="tabular-nums">{f.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(f.bytes / 1024))} KB` : `${(f.bytes / 1024 / 1024).toFixed(1)} MB`}</span>
                        <span>{f.kind === 'data' ? (bulkPreviewRows ? (isId ? 'Divalidasi' : 'Validated') : (isId ? 'Siap divalidasi' : 'Ready to validate')) : (isId ? 'Gambar siap' : 'Image ready')}</span>
                        <button type="button" className="text-[#C65243] font-semibold hover:underline"
                          aria-label={isId ? `Hapus ${f.name} dari antrean` : `Remove ${f.name} from queue`}
                          onClick={() => {
                            setBulkFiles((prev) => prev.filter((x) => x.name !== f.name));
                            if (f.kind === 'data') { setBulkInput(''); setBulkPreviewRows(null); setBulkPackSummary(null); setBulkIssues([]); }
                            else if (f.stem) setBulkUploadedWebp((prev) => { const next = { ...prev }; delete next[f.stem!]; return next; });
                          }}>
                          {isId ? 'Hapus' : 'Remove'}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2">
                <LiquidButton variant="ghost" onClick={downloadImportTemplate}>
                  <Download className="w-3.5 h-3.5" /> {isId ? 'Unduh Template' : 'Download Template'}
                </LiquidButton>
                <LiquidButton variant="ghost" onClick={() => setBulkPasteOpen((v) => !v)} aria-expanded={bulkPasteOpen}>
                  {isId ? 'Tempel JSON/CSV' : 'Paste JSON/CSV'}
                </LiquidButton>
              </div>

              {bulkPasteOpen && (
                <textarea
                  rows={6}
                  value={bulkInput}
                  aria-label={isId ? 'Payload JSON atau CSV' : 'JSON or CSV payload'}
                  onChange={(e) => { setBulkInput(e.target.value); setBulkPreviewRows(null); }}
                  className="w-full p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-mono"
                />
              )}
              <div className="flex flex-wrap gap-2">
                <LiquidButton variant="secondary" disabled={!bulkInput.trim()} onClick={() => handleParseBulkPreview()}>
                  {isId ? 'Pratinjau & Validasi' : 'Preview & Validate'}
                </LiquidButton>
                {bulkPreviewRows && (
                  <LiquidButton variant="primary" disabled={bulkPreviewRows.filter((r) => r.include).length === 0} onClick={() => setBulkConfirmOpen(true)}>
                    {isId ? 'Impor sebagai Draf' : 'Import as Drafts'} ({bulkPreviewRows.filter((r) => r.include).length})
                  </LiquidButton>
                )}
              </div>

              {bulkPreviewRows && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {[
                    { label: isId ? 'Valid' : 'Valid', value: bulkIssues.filter((x) => !hasBlockingIssue(x)).length },
                    { label: isId ? 'Peringatan' : 'Warnings', value: bulkIssues.reduce((n, x) => n + x.filter((i) => i.level === 'warning').length, 0) },
                    { label: isId ? 'Error' : 'Errors', value: bulkIssues.filter((x) => hasBlockingIssue(x)).length },
                    { label: isId ? 'Konflik' : 'Conflicts', value: bulkIssues.filter((x) => x.some((i) => i.code === 'conflict' || i.code === 'duplicate')).length },
                  ].map((st) => (
                    <div key={st.label} className="rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 px-3 py-2">
                      <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{st.label}</p>
                      <p className="font-display text-lg font-semibold tabular-nums">{st.value}</p>
                    </div>
                  ))}
                </div>
              )}

              {bulkResult && (
                <div className="p-3.5 rounded-2xl border border-[#304B3B]/12 text-xs space-y-1.5" role="status">
                  <p className="font-semibold">
                    {isId ? `Berhasil: ${bulkResult.imported.length} (draf) · Gagal: ${bulkResult.failed.length}` : `Imported: ${bulkResult.imported.length} (drafts) · Failed: ${bulkResult.failed.length}`}
                  </p>
                  {bulkResult.failed.map((f, i) => (
                    <p key={i} className="text-[#C65243]"><span className="font-mono">{f.id}</span>: {f.reason}</p>
                  ))}
                </div>
              )}

              {bulkPackSummary && (
                <div className="p-3.5 rounded-2xl bg-[#DDE7D5]/40 dark:bg-[#1F2D24] border border-[#73967B]/25 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center gap-3 font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                    <span>{bulkPackSummary.packName}</span>
                    <span>· {bulkPreviewRows?.length || 0} {isId ? 'resep' : 'recipes'}</span>
                    <span>· +{bulkPackIngredients.length} {isId ? 'bahan master baru' : 'new master ingredients'}</span>
                    {bulkPackSummary.manifestItemsCount > 0 && (
                      <span>· {bulkPackSummary.manifestItemsCount} {isId ? 'entri manifest' : 'manifest entries'}</span>
                    )}
                  </div>
                  {bulkPackSummary.warnings.map((w, i) => (
                    <p key={i} className="text-[#8A4E16] dark:text-[#F0B982] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {w}
                    </p>
                  ))}
                </div>
              )}

              {bulkPreviewRows && (
                <div className="space-y-3 pt-1">
                  {bulkPreviewRows.map((row, rowIdx) => (
                    <div
                      key={row.tempId}
                      className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                              {row.recipeId}
                            </span>
                            <p className="text-sm font-semibold">
                              {row.titleId} / {row.titleEn}
                            </p>
                            {row.matchesCatalogEntry && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-[#DDE7D5] text-[#304B3B]">
                                {isId ? 'Cocok Katalog V1' : 'Catalog V1 Match'}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                                row.hasContent
                                  ? 'bg-[#73967B]/20 text-[#304B3B] dark:text-[#DDE7D5]'
                                  : 'bg-[#E7B78A]/35 text-[#7A4A21]'
                              }`}
                            >
                              {row.hasContent
                                ? isId
                                  ? 'Konten Lengkap'
                                  : 'Content Complete'
                                : isId
                                  ? 'Draf (Belum Lengkap)'
                                  : 'Draft (Incomplete)'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                                row.hasImageAsset
                                  ? 'bg-[#DDE7D5]/80 text-[#304B3B]'
                                  : 'bg-[#304B3B]/10 text-[#586B5E]'
                              }`}
                            >
                              {row.hasImageAsset
                                ? `WebP OK${row.imageSizeWarning ? ` (${row.imageSizeWarning})` : ''}`
                                : isId
                                  ? 'Gambar Belum Ada'
                                  : 'Image Missing'}
                            </span>
                          </div>
                          <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                            {row.country} · {row.category} · {row.durationMinutes} {isId ? 'mnt' : 'min'} ·{' '}
                            <span className="font-mono">{row.imageExpectedPath}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {row.isDuplicateOfficial && (
                            <span className="text-xs font-semibold text-[#C65243] inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {isId ? 'Duplikat di Pustaka Aktif' : 'Duplicate in Active Library'}
                            </span>
                          )}
                          <IOSToggle
                            checked={row.include}
                            onChange={(val) =>
                              setBulkPreviewRows((prev) =>
                                prev ? prev.map((r) => (r.tempId === row.tempId ? { ...r, include: val } : r)) : prev
                              )
                            }
                            label={row.include ? (isId ? 'Impor' : 'Import') : isId ? 'Lewati' : 'Skip'}
                          />
                        </div>
                      </div>

                      {(bulkIssues[rowIdx] ?? []).length > 0 && (
                        <ul className="space-y-0.5 text-[11px]">
                          {(bulkIssues[rowIdx] ?? []).map((iss, k) => (
                            <li key={k} className={iss.level === 'error' ? 'text-[#C65243]' : 'text-[#8A4E16] dark:text-[#F0B982]'}>
                              {iss.level === 'error' ? (isId ? 'Error: ' : 'Error: ') : (isId ? 'Peringatan: ' : 'Warning: ')}{isId ? iss.textId : iss.textEn}
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#73967B]">
                          {isId ? 'Pemetaan Master Bahan:' : 'Ingredient Master Mapping:'}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {row.rawIngredients.length === 0 ? (
                            <p className="text-xs text-[#586B5E] italic">
                              {isId ? 'Belum ada bahan (konten masih draf).' : 'No ingredients yet (draft entry).'}
                            </p>
                          ) : (
                            row.rawIngredients.map((ri, idx) => (
                              <div
                                key={idx}
                                className="flex items-center gap-2 text-xs bg-white dark:bg-[#18231C] p-2 rounded-xl"
                              >
                                <span className="truncate flex-1">
                                  {ri.rawName} ({ri.quantity} {formatUnitLabel(ri.unit, lang)})
                                </span>
                                <select
                                  value={ri.mappedIngredientId}
                                  onChange={(e) => {
                                    const nextId = e.target.value;
                                    setBulkPreviewRows((prev) =>
                                      prev
                                        ? prev.map((r) => {
                                            if (r.tempId !== row.tempId) return r;
                                            const copy = [...r.rawIngredients];
                                            copy[idx] = { ...copy[idx], mappedIngredientId: nextId };
                                            return { ...r, rawIngredients: copy };
                                          })
                                        : prev
                                    );
                                  }}
                                  className="px-2 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-[11px] max-w-[140px]"
                                >
                                  <option value="">{isId ? 'Belum dipetakan' : 'Unmapped (keep text)'}</option>
                                  {ingredients.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {isId ? m.nameId : m.nameEn}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. INGREDIENT MASTER CRUD */}
          {section === 'ingredients' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold">
                  {isId ? 'Master Bahan' : 'Ingredient Master'} ({ingredients.length})
                </h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">
                  {isId
                    ? 'ID bahan bersifat permanen. Bahan yang masih dipakai resep tidak dapat diarsipkan.'
                    : 'Ingredient IDs are permanent. Ingredients still used by recipes cannot be archived.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
                  <input
                    type="search"
                    aria-label={isId ? 'Cari bahan atau sinonim' : 'Search ingredient or synonym'}
                    value={ingSearch}
                    onChange={(e) => { setIngSearch(e.target.value); setIngPageNo(1); }}
                    placeholder={isId ? 'Cari nama ID/EN atau sinonim...' : 'Search ID/EN name or synonym...'}
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                  />
                </div>
                <select aria-label={isId ? 'Filter kategori' : 'Category filter'} value={ingCategoryFilter}
                  onChange={(e) => { setIngCategoryFilter(e.target.value as 'all' | IngredientCategory); setIngPageNo(1); }}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
                  {INGREDIENT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{isId ? c.labelId : c.labelEn}</option>)}
                </select>
                <select aria-label={isId ? 'Filter status' : 'Status filter'} value={ingUsageFilter}
                  onChange={(e) => { setIngUsageFilter(e.target.value as 'all' | 'used' | 'unused'); setIngPageNo(1); }}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="all">{isId ? 'Semua Status' : 'All Statuses'}</option>
                  <option value="used">{isId ? 'Dipakai resep' : 'Used in recipes'}</option>
                  <option value="unused">{isId ? 'Belum dipakai' : 'Not used'}</option>
                </select>
                <select aria-label={isId ? 'Urutkan' : 'Sort'} value={ingSort}
                  onChange={(e) => { setIngSort(e.target.value as 'az' | 'usage'); setIngPageNo(1); }}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="az">A–Z</option>
                  <option value="usage">{isId ? 'Paling banyak dipakai' : 'Most used'}</option>
                </select>
                <LiquidButton
                  size="sm"
                  onClick={() => {
                    setIngAliasesText('');
                    setIngModalItem({
                      id: `ing_master_${Date.now()}`,
                      nameId: '',
                      nameEn: '',
                      category: 'vegetables',
                      defaultUnit: 'g',
                      illustrationKey: 'herb_leaf',
                      accentHex: '#73967B',
                      aliases: [],
                      substitutions: [],
                    });
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> {isId ? 'Tambah Bahan' : 'Add Ingredient'}
                </LiquidButton>
              </div>

              {filteredIngredients.length === 0 ? (
                <CulinaryEmptyState
                  compact
                  title={isId ? 'Bahan tidak ditemukan' : 'No matching ingredients'}
                  description={isId ? 'Coba kata kunci atau filter lain, atau tambahkan bahan baru.' : 'Try another query or filter, or add a new ingredient.'}
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ingPage.items.map((i) => {
                      const used = ingredientUsage.get(i.id) ?? 0;
                      return (
                        <div key={i.id} className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <IngredientIllustration illustrationKey={i.illustrationKey} ingredientId={i.id} accentHex={i.accentHex} size={36} />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{i.nameId} / {i.nameEn}</p>
                              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate">
                                {ingCategoryLabel(i.category)} · {formatUnitLabel(i.defaultUnit, lang)} · {isId ? `${used} resep` : `${used} recipes`}
                                {i.allergenTag ? ` · ${isId ? 'Alergen' : 'Allergen'}: ${formatAllergenTag(i.allergenTag, isId ? 'id' : 'en')}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button type="button" onClick={() => { setIngAliasesText(i.aliases.join(', ')); setIngModalItem(i); }}
                              className="p-1.5 rounded-lg hover:bg-[#DDE7D5] dark:hover:bg-[#24342B]"
                              title={isId ? 'Ubah bahan' : 'Edit ingredient'} aria-label={isId ? `Ubah ${i.nameId}` : `Edit ${i.nameEn}`}>
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" disabled={used > 0} onClick={() => setIngDeleteTarget(i)}
                              className="p-1.5 rounded-lg text-[#C65243] hover:bg-[#C65243]/10 disabled:opacity-35 disabled:cursor-not-allowed"
                              title={used > 0
                                ? (isId ? `Masih dipakai ${used} resep, tidak dapat diarsipkan` : `Used by ${used} recipes, cannot be archived`)
                                : (isId ? 'Arsipkan bahan' : 'Archive ingredient')}
                              aria-label={isId ? `Arsipkan ${i.nameId}` : `Archive ${i.nameEn}`}>
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Pagination page={ingPage.page} totalPages={ingPage.totalPages} lang={isId ? 'id' : 'en'} onPage={setIngPageNo} />
                </>
              )}
            </div>
          )}

          {/* 5. CATEGORIES, CUISINES & COUNTRIES */}
          {section === 'categories' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-semibold">{isId ? 'Kategori, Masakan & Negara' : 'Categories, Cuisines & Countries'}</h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">
                  {isId
                    ? 'Nilai tersimpan tetap sama; label Indonesia/Inggris hanya tampilan. Angka di chip adalah jumlah resep katalog yang memakainya.'
                    : 'Stored values stay the same; Indonesian/English labels are display only. The chip number is how many catalogue recipes use it.'}
                </p>
              </div>
              {(['categories', 'cuisines', 'countries'] as TaxGroup[]).map((g, gi) => {
                const { configured, fromCatalog } = taxValues(g);
                const title = g === 'categories' ? (isId ? 'Kategori Resep' : 'Recipe Categories') : g === 'cuisines' ? (isId ? 'Jenis Masakan' : 'Cuisines') : (isId ? 'Negara' : 'Countries');
                const missing = g === 'countries' ? REQUIRED_COUNTRIES.filter((c) => !configured.some((x) => x.toLowerCase() === c.toLowerCase())) : [];
                return (
                  <section key={g} className={`space-y-2.5 ${gi > 0 ? 'pt-4 border-t border-[#304B3B]/10' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{title} ({configured.length})</h3>
                      <LiquidButton size="sm" onClick={() => setTaxModal({ group: g, existing: null, idLabel: '', enLabel: '' })}>
                        <Plus className="w-3.5 h-3.5" /> {isId ? 'Tambah' : 'Add'}
                      </LiquidButton>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {configured.map((v) => {
                        const n = taxUsage[g].get(v) ?? 0;
                        return (
                          <button key={v} type="button" onClick={() => setTaxModal({ group: g, existing: v, idLabel: taxLabel(g, v, 'id'), enLabel: taxLabel(g, v, 'en') })}
                            className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 text-xs inline-flex items-center gap-2 hover:border-[#73967B]"
                            title={isId ? 'Kelola' : 'Manage'}>
                            <span>{taxLabel(g, v, isId ? 'id' : 'en')}</span>
                            <span className={`tabular-nums text-[10px] font-semibold px-1.5 rounded ${n > 0 ? 'bg-[#DDE7D5] text-[#304B3B]' : 'bg-[#304B3B]/8 text-[#586B5E]'}`}>{n}</span>
                          </button>
                        );
                      })}
                    </div>
                    {fromCatalog.length > 0 && (
                      <p className="text-[11px] text-[#8A4E16] dark:text-[#F0B982]">
                        {isId ? 'Dipakai katalog tetapi belum ada di daftar: ' : 'Used by the catalogue but not listed: '}
                        {fromCatalog.map((v) => `${taxLabel(g, v, isId ? 'id' : 'en')} (${taxUsage[g].get(v)})`).join(', ')}
                      </p>
                    )}
                    {missing.length > 0 && (
                      <p className="text-[11px] text-[#8A4E16] dark:text-[#F0B982]">
                        {isId ? 'Negara katalog yang belum ada di daftar: ' : 'Catalogue countries not listed yet: '}
                        {missing.map((c) => countryLabel(c, isId ? 'id' : 'en')).join(', ')}
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {/* 6. MEDIA MANAGEMENT & SIMULATED STORAGE */}
          {section === 'media' && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-semibold">{isId ? 'Pustaka Media & Penyimpanan' : 'Media Library & Storage'}</h2>

              <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <HardDrive className="w-4 h-4 text-[#73967B]" />
                    {isId ? 'Penyimpanan Pustaka Media' : 'Media Library Storage'}
                  </span>
                  <span className="tabular-nums font-semibold">
                    {mediaLibrary.length}{MEDIA_FILE_LIMIT ? ` / ${MEDIA_FILE_LIMIT}` : ''} {isId ? 'berkas' : 'files'} · {totalMediaMb} MB
                    {storageQuotaMb ? ` / ${storageQuotaMb} MB · ${mediaPercent!.toFixed(1)}%` : ''}
                  </span>
                </div>
                {mediaPercent !== null ? (
                  <div className="h-2 rounded-full bg-[#304B3B]/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(mediaPercent)}>
                    <div className="h-full bg-[#73967B] rounded-full" style={{ width: `${mediaPercent}%` }} />
                  </div>
                ) : (
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Kapasitas tersedia belum dapat diverifikasi.' : 'Available capacity cannot be verified.'}</p>
                )}
                {storageQuotaMb && (
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                    {isId ? 'Batas dari aturan server pustaka media: 400 MB dan 500 berkas, maksimal 2 MB per berkas.' : 'Limit from the media library server rule: 400 MB and 500 files, 2 MB per file at most.'}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
                  <input type="search" aria-label={isId ? 'Cari media' : 'Search media'} value={mediaSearch}
                    onChange={(e) => { setMediaSearch(e.target.value); setMediaPageNo(1); }}
                    placeholder={isId ? 'Cari media...' : 'Search media...'}
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs" />
                </div>
                <select aria-label={isId ? 'Jenis media' : 'Media type'} value={mediaKindFilter}
                  onChange={(e) => { setMediaKindFilter(e.target.value as 'all' | MediaKind); setMediaPageNo(1); }}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="all">{isId ? 'Semua Jenis' : 'All Types'}</option>
                  {(['recipe_photo', 'ingredient_illustration', 'cooksnap', 'other'] as MediaKind[]).map((k) => <option key={k} value={k}>{mediaKindLabel(k)}</option>)}
                </select>
                <LiquidButton size="sm" variant="primary" onClick={() => { setNewMediaTitle(''); setNewMediaFile(null); setNewMediaError(''); setNewMediaKind('recipe_photo'); setMediaUploadOpen(true); }}>
                  <Plus className="w-3.5 h-3.5" /> {isId ? 'Unggah Media' : 'Upload Media'}
                </LiquidButton>
              </div>

              {filteredMedia.length === 0 ? (
                <CulinaryEmptyState
                  compact
                  title={isId ? 'Belum ada aset media' : 'No media assets yet'}
                  description={isId ? 'Unggah media untuk digunakan pada katalog atau aset Descip.' : 'Upload media to use in the catalogue or Descip assets.'}
                />
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                    {mediaPage.items.map((m) => {
                      const inUse = usedMediaUrls.has(m.url);
                      const item = 'w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]';
                      const off = 'w-full text-left px-3 py-2 rounded-xl text-[#586B5E]/60 cursor-not-allowed';
                      return (
                        <div key={m.id} className="rounded-2xl border border-[#304B3B]/10 flex flex-col">
                          <button type="button" className="aspect-[4/3] rounded-t-2xl overflow-hidden" onClick={() => setMediaView(m)} aria-label={isId ? `Lihat ${m.title}` : `View ${m.title}`}>
                            <RecipeImage src={m.url} alt={m.title} category={m.category} className="w-full h-full object-cover" />
                          </button>
                          <div className="p-2.5 text-xs flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold truncate">{m.title}</p>
                              <p className="text-[#586B5E] dark:text-[#A1B3A6] tabular-nums truncate">{mediaKindLabel(mediaKindOf(m))} · {m.sizeKb} KB</p>
                            </div>
                            <div className="relative shrink-0">
                              <button type="button" onClick={() => setMediaMenuId(mediaMenuId === m.id ? null : m.id)}
                                aria-label={isId ? `Menu ${m.title}` : `Menu for ${m.title}`} aria-expanded={mediaMenuId === m.id}
                                className="p-1 rounded-lg text-[#586B5E] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]">
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {mediaMenuId === m.id && (
                                <div className="absolute right-0 bottom-8 z-20 w-48 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/12 shadow-lg p-1 font-semibold">
                                  <button type="button" className={item} onClick={() => { setMediaMenuId(null); setMediaView(m); }}>{isId ? 'Lihat' : 'View'}</button>
                                  <button type="button" className={item} onClick={() => { setMediaMenuId(null); setMediaRename({ item: m, title: m.title }); }}>{isId ? 'Edit Nama' : 'Rename'}</button>
                                  <a className={`block ${item}`} href={m.url} download={m.title} onClick={() => setMediaMenuId(null)}>{isId ? 'Unduh' : 'Download'}</a>
                                  {onReplaceMedia ? (
                                    <button type="button" className={item} onClick={() => { setMediaMenuId(null); setMediaReplace({ item: m, file: null, error: '', busy: false }); }}>{isId ? 'Ganti Gambar' : 'Replace Image'}</button>
                                  ) : (
                                    <button type="button" disabled className={off}>{isId ? 'Ganti Gambar' : 'Replace Image'}</button>
                                  )}
                                  <button type="button" disabled={inUse} className={inUse ? off : 'w-full text-left px-3 py-2 rounded-xl text-[#C65243] hover:bg-[#C65243]/10'}
                                    title={inUse ? (isId ? 'Masih dipakai resep, tidak dapat dihapus.' : 'Still used by a recipe, cannot be deleted.') : undefined}
                                    onClick={() => { setMediaMenuId(null); setMediaDeleteTarget(m); }}>{isId ? 'Hapus' : 'Delete'}</button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Pagination page={mediaPage.page} totalPages={mediaPage.totalPages} lang={isId ? 'id' : 'en'} onPage={setMediaPageNo} />
                </>
              )}
            </div>
          )}

          {/* 7. COMMUNITY MODERATION & REPORTED CONTENT */}
          {section === 'moderation' && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-semibold">
                {isId ? 'Moderasi Komunitas & Laporan' : 'Community Moderation & Reports'}
              </h2>

              <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2">
                <IOSToggle
                  checked={ownerSettings.communityPublishMode === 'moderation'}
                  onChange={(mod) => setPendingPolicyConfirm(mod)}
                  label={isId ? 'Persetujuan Manual Pemilik' : 'Manual Owner Approval'}
                />
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId ? 'Unggahan baru memerlukan persetujuan sebelum diterbitkan.' : 'New posts need approval before they are published.'}
                </p>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId
                    ? 'Perubahan kebijakan hanya berlaku untuk kiriman baru. Resep dan Cooksnap yang masih menunggu tidak akan terbit otomatis.'
                    : 'Policy switching affects future submissions only. Pending recipes and Cooksnaps never auto-publish when switching to Direct mode.'}
                </p>
              </div>

              {/* QA07: all manageable community content (not only the pending queue), with stats, tabs, search and status filter */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {([
                  [isId ? 'Menunggu' : 'Pending', modItems.filter((m) => m.status === 'pending').length],
                  [isId ? 'Diterbitkan' : 'Published', modItems.filter((m) => m.status === 'published').length],
                  [isId ? 'Dilaporkan' : 'Reported', modItems.filter((m) => m.reports > 0).length],
                  [isId ? 'Ditolak' : 'Rejected', modItems.filter((m) => m.status === 'rejected').length],
                ] as [string, number][]).map(([label, n]) => (
                  <div key={label} className="p-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10">
                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{label}</p>
                    <p className="font-display text-xl font-semibold tabular-nums">{n}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([['all', isId ? 'Semua Konten' : 'All Content'], ['cooksnap', 'Cooksnap'], ['recipe', isId ? 'Resep Komunitas' : 'Community Recipes'], ['reports', isId ? 'Laporan' : 'Reports']] as [typeof modTab, string][]).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={modTab === k} onClick={() => { setModTab(k); setModPage(1); }}
                    className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold ${modTab === k ? 'bg-[#304B3B] text-[#FAF8F2]' : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10'}`}>
                    {label}
                  </button>
                ))}
                <div className="relative flex-1 min-w-[180px] max-w-xs ml-auto">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
                  <input type="search" value={modQuery} onChange={(e) => { setModQuery(e.target.value); setModPage(1); }}
                    placeholder={isId ? 'Cari judul atau anggota...' : 'Search title or member...'}
                    aria-label={isId ? 'Cari konten' : 'Search content'}
                    className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs" />
                </div>
                <select value={modStatus} onChange={(e) => { setModStatus(e.target.value as typeof modStatus); setModPage(1); }}
                  aria-label={isId ? 'Filter status' : 'Status filter'}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="all">{isId ? 'Semua status' : 'All statuses'}</option>
                  <option value="pending">{isId ? 'Menunggu' : 'Pending'}</option>
                  <option value="published">{isId ? 'Diterbitkan' : 'Published'}</option>
                  <option value="rejected">{isId ? 'Ditolak / Disembunyikan' : 'Rejected / Hidden'}</option>
                </select>
              </div>
              {modFiltered.length === 0 ? (
                <CulinaryEmptyState compact
                  title={isId ? 'Tidak ada konten' : 'No content'}
                  description={isId ? 'Tidak ada konten komunitas yang cocok dengan filter ini.' : 'No community content matches this filter.'} />
              ) : (
                <div className="divide-y divide-[#304B3B]/10 rounded-2xl border border-[#304B3B]/10 bg-white dark:bg-[#18231C]">
                  {modPaged.items.map((m) => (
                    <div key={m.kind + m.id} className="px-3 py-2.5 flex flex-wrap items-center gap-3 text-xs">
                      <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0">
                        <RecipeImage src={m.image} alt={m.title} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{m.title}</p>
                        <p className="text-[#586B5E] dark:text-[#A1B3A6] truncate">
                          {m.author} · {m.kind === 'post' ? 'Cooksnap' : (isId ? 'Resep Komunitas' : 'Community Recipe')} · {m.date ? new Date(m.date).toLocaleDateString(isId ? 'id-ID' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                          {m.reports > 0 && <span className="text-[#C65243]"> · {m.reports} {isId ? 'laporan' : 'reports'}{m.reasons ? `: ${m.reasons}` : ''}</span>}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-lg font-semibold ${m.status === 'published' ? 'bg-[#DDE7D5] text-[#304B3B]' : m.status === 'pending' ? 'bg-[#E7B78A]/35 text-[#8E5331]' : 'bg-[#C65243]/12 text-[#9E3B2F]'}`}>
                        {m.status === 'published' ? (isId ? 'Diterbitkan' : 'Published') : m.status === 'pending' ? (isId ? 'Menunggu' : 'Pending') : (isId ? 'Ditolak' : 'Rejected')}
                      </span>
                      <div className="relative shrink-0">
                        <button type="button" onClick={() => setModMenuKey(modMenuKey === m.kind + m.id ? null : m.kind + m.id)}
                          aria-label={isId ? `Aksi untuk ${m.title}` : `Actions for ${m.title}`} aria-expanded={modMenuKey === m.kind + m.id}
                          className="p-1.5 rounded-xl text-[#586B5E] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]">
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {modMenuKey === m.kind + m.id && (
                          <div className="absolute right-0 top-8 z-20 w-56 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/12 shadow-lg p-1 font-semibold">
                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]" onClick={() => { setModMenuKey(null); setModDetail(m); }}>{isId ? 'Lihat detail' : 'View details'}</button>
                            {m.status !== 'published' && (
                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]" onClick={() => { setModMenuKey(null); if (m.kind === 'post') onModeratePost(m.id, 'approved', true); else onApproveCommunityRecipe(m.id, true); }}>{isId ? 'Setujui' : 'Approve'}</button>
                            )}
                            {m.kind === 'post' && m.reports > 0 && m.status === 'published' && (
                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]" onClick={() => { setModMenuKey(null); onModeratePost(m.id, 'approved', true); }}>{isId ? 'Pertahankan & Bersihkan Laporan' : 'Keep & Clear Reports'}</button>
                            )}
                            {m.kind === 'post' && (
                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]" onClick={() => { setModMenuKey(null); const p = postOf(m); setModEdit({ row: m, title: p?.recipeTitle ?? m.title, caption: p?.caption ?? '' }); }}>{isId ? 'Edit konten' : 'Edit content'}</button>
                            )}
                            {m.status === 'pending' && (
                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]" onClick={() => { setModMenuKey(null); setModReasonText(''); setModReason({ row: m, kind: 'reject' }); }}>{isId ? 'Tolak' : 'Reject'}</button>
                            )}
                            {m.status === 'published' && (
                              <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]" onClick={() => { setModMenuKey(null); setModReasonText(''); setModReason({ row: m, kind: 'hide' }); }}>{isId ? 'Sembunyikan dari komunitas' : 'Hide from community'}</button>
                            )}
                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl text-[#C65243] hover:bg-[#C65243]/10"
                              onClick={() => { setModMenuKey(null); setModReasonText(''); setModDelete({ row: m }); }}>{isId ? 'Hapus' : 'Delete'}</button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <Pagination page={modPaged.page} totalPages={modPaged.totalPages} lang={lang} onPage={setModPage} />
              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                {isId
                  ? 'Setiap tindakan diperiksa di server dan tercatat di Log Audit beserta alasannya. Penulis asli tetap tercantum, dan resep pribadi anggota tidak ikut berubah.'
                  : 'Every action is checked on the server and recorded in the Audit Log with its reason. The original author stays credited and the member’s private recipe is never changed.'}
              </p>
            </div>
          )}

          {/* 8. OPTIONAL AI CONTROL CENTER */}
          {section === 'ai' && (() => {
            /** QA07: honest provider status. No real connection test exists while AI is OFF, so never "connected". */
            const providerStatus = (slot: AIProviderSlotConfig) =>
              !slot.enabled ? (isId ? 'Nonaktif' : 'Disabled')
                : connected || !slot.maskedCredential.trim() ? (isId ? 'Belum dikonfigurasi' : 'Not configured')
                : (isId ? 'Belum diuji' : 'Not tested');
            const draft = providerDraft && providerDraft.id === focusedProviderId ? providerDraft : focusedProvider;
            const dirty = !!providerDraft && providerDraft.id === focusedProviderId && JSON.stringify(providerDraft) !== JSON.stringify(focusedProvider);
            const setDraft = (patch: Partial<AIProviderSlotConfig>) => setProviderDraft({ ...draft, ...patch });
            const features: { key: AIFeatureKey; label: string }[] = [
              { key: 'recipeCapture', label: isId ? 'Impor Resep Pintar' : 'Smart Recipe Import' },
              { key: 'recipeGeneration', label: isId ? 'Draf Resep Studio' : 'Studio Recipe Draft' },
              { key: 'myKitchen', label: isId ? 'Tips Dapur' : 'Kitchen Tips' },
              { key: 'completeMyTable', label: isId ? 'Harmoni Meja' : 'Table Harmony' },
            ];
            return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold">{isId ? 'Pusat Kontrol AI' : 'AI Control Center'}</h2>
                <IOSToggle
                  checked={ownerSettings.aiEnabled}
                  disabled={!ownerSettings.aiEnabled}
                  onChange={(v) => { if (!v) onSaveOwnerSettings({ ...ownerSettings, aiEnabled: false }); }}
                  label={ownerSettings.aiEnabled ? (isId ? 'AI Aktif' : 'AI ON') : (isId ? 'AI Nonaktif' : 'AI OFF')}
                />
              </div>

              <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 space-y-1">
                <p className="font-semibold text-sm">{ownerSettings.aiEnabled ? (isId ? 'AI aktif' : 'AI is on') : (isId ? 'AI belum diaktifkan' : 'AI is not enabled')}</p>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId ? 'Tidak ada permintaan API AI yang dijalankan selama fitur nonaktif.' : 'No AI API requests run while the feature is off.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                {features.map((f) => (
                  <div key={f.key} className="p-3 rounded-2xl border border-[#304B3B]/10 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">{f.label}</span>
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-[#304B3B]/10 text-[#586B5E] dark:text-[#A1B3A6]">
                      {ownerSettings.aiEnabled ? (isId ? 'Menunggu aktivasi' : 'Awaiting activation') : (isId ? 'Nonaktif' : 'Disabled')}
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {ownerSettings.aiProviders.map((slot) => {
                  const isFocused = focusedProviderId === slot.id;
                  return (
                    <button key={slot.id} type="button" aria-pressed={isFocused}
                      onClick={() => { setFocusedProviderId(slot.id); setProviderDraft(null); }}
                      className={`p-3 rounded-2xl border text-left transition-colors ${isFocused ? 'bg-[#DDE7D5]/75 dark:bg-[#24342B] border-[#304B3B] dark:border-[#83A88B]' : 'bg-[#FAF8F2] dark:bg-[#111914] border-[#304B3B]/10'}`}>
                      <span className="block text-xs font-semibold truncate">{slot.displayName}</span>
                      <span className="block text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate mt-0.5">{slot.selectedModel}</span>
                      <span className="inline-block text-[10px] font-semibold mt-1.5 px-2 py-0.5 rounded-lg bg-[#304B3B]/10 text-[#586B5E] dark:text-[#A1B3A6]">{providerStatus(slot)}</span>
                    </button>
                  );
                })}
              </div>

              {draft && (
                <div className="rounded-2xl border border-[#304B3B]/15">
                  <button type="button" onClick={() => setProviderConfigOpen((v) => !v)} aria-expanded={providerConfigOpen}
                    className="w-full flex items-center justify-between gap-2 px-4 py-3 text-sm font-semibold">
                    <span>{isId ? 'Konfigurasi Provider' : 'Provider Configuration'} · {draft.displayName}{dirty ? (isId ? ' · belum disimpan' : ' · unsaved') : ''}</span>
                    <ChevronRight className={`w-4 h-4 transition-transform ${providerConfigOpen ? 'rotate-90' : ''}`} />
                  </button>
                  {providerConfigOpen && (
                    <div className="px-4 pb-4 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block text-xs font-semibold">
                          {isId ? 'Model' : 'Model'}
                          {draft.id === 'custom_api' ? (
                            <input type="text" value={draft.selectedModel} onChange={(e) => setDraft({ selectedModel: e.target.value, connectionStatus: 'untested' })}
                              className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-normal" />
                          ) : (
                            <select value={draft.selectedModel} onChange={(e) => setDraft({ selectedModel: e.target.value, connectionStatus: 'untested' })}
                              className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-normal">
                              {draft.availableModels.map((m) => <option key={m} value={m}>{m}</option>)}
                            </select>
                          )}
                        </label>
                        <div className="text-xs">
                          <p className="font-semibold">{isId ? 'Kredensial' : 'Credential'}</p>
                          <p className="mt-1 text-[#586B5E] dark:text-[#A1B3A6]">
                            {isId ? 'API key tidak dimasukkan atau disimpan di aplikasi. Kredensial hanya diatur di server setelah aktivasi disetujui.' : 'API keys are never entered or stored in the app. Credentials are set on the server only after activation is approved.'}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-semibold">{isId ? `Fitur yang diizinkan untuk ${draft.displayName}` : `Features allowed for ${draft.displayName}`}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {features.map((f) => (
                            <IOSCheckbox key={f.key} checked={draft.permissions[f.key]} label={f.label}
                              onChange={(checked) => setDraft({ permissions: { ...draft.permissions, [f.key]: checked } })} />
                          ))}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#304B3B]/10">
                        <button type="button" onClick={() => setProviderAdvancedOpen((v) => !v)} aria-expanded={providerAdvancedOpen}
                          className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold">
                          {isId ? 'Pengaturan Lanjutan' : 'Advanced Settings'}
                          <ChevronRight className={`w-3.5 h-3.5 transition-transform ${providerAdvancedOpen ? 'rotate-90' : ''}`} />
                        </button>
                        {providerAdvancedOpen && (
                          <div className="px-3 pb-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="sm:col-span-2 block text-xs font-semibold">
                              {isId ? 'Endpoint' : 'Endpoint'}
                              <input type="url" value={draft.endpointUrl} onChange={(e) => setDraft({ endpointUrl: e.target.value, connectionStatus: 'untested' })}
                                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-mono font-normal" />
                            </label>
                            <label className="block text-xs font-semibold">
                              {isId ? 'Batas Harian' : 'Daily Limit'}
                              <input type="number" min={0} value={draft.dailyLimit} onChange={(e) => setDraft({ dailyLimit: Math.max(0, Number(e.target.value) || 0) })}
                                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs tabular-nums font-normal" />
                            </label>
                            <label className="block text-xs font-semibold">
                              {isId ? 'Batas Bulanan' : 'Monthly Limit'}
                              <input type="number" min={0} value={draft.monthlyLimit} onChange={(e) => setDraft({ monthlyLimit: Math.max(0, Number(e.target.value) || 0) })}
                                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs tabular-nums font-normal" />
                            </label>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#304B3B]/10">
                        <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                          {isId ? 'Uji koneksi dan aktivasi tidak dijalankan selama AI nonaktif.' : 'Connection tests and activation do not run while AI is off.'}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <LiquidButton size="sm" variant="secondary" disabled={!dirty} onClick={() => {
                            if (!providerDraft) return;
                            updateProviderSlot(providerDraft.id, providerDraft);
                            setProviderDraft(null);
                            onToast('success', isId ? 'Konfigurasi disimpan' : 'Configuration saved', isId ? 'AI tetap nonaktif.' : 'AI stays off.');
                          }}>{isId ? 'Simpan Konfigurasi' : 'Save Configuration'}</LiquidButton>
                          <LiquidButton size="sm" variant="primary" disabled
                            title={isId ? 'Aktivasi AI memerlukan persetujuan Owner dan runtime server.' : 'AI activation needs Owner approval and a server runtime.'}>
                            {isId ? 'Aktivasi AI' : 'Activate AI'}
                          </LiquidButton>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-[#304B3B]/10">
                <button type="button" onClick={() => setAiLogOpen((v) => !v)} aria-expanded={aiLogOpen}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 text-sm font-semibold">
                  {isId ? 'Log Aktivitas AI' : 'AI Activity Log'} ({aiUsageLogs.length})
                  <ChevronRight className={`w-4 h-4 transition-transform ${aiLogOpen ? 'rotate-90' : ''}`} />
                </button>
                {aiLogOpen && (
                  <div className="px-4 pb-4">
                    {aiUsageLogs.length === 0 ? (
                      <CulinaryEmptyState compact title={isId ? 'Belum ada aktivitas AI' : 'No AI activity yet'}
                        description={isId ? 'Aktivitas muncul di sini setelah AI diaktifkan.' : 'Activity appears here once AI is enabled.'} />
                    ) : (
                      <div className="divide-y divide-[#304B3B]/10 text-xs">
                        {aiUsageLogs.map((log) => (
                          <div key={log.id} className="py-2 flex justify-between gap-3">
                            <div>
                              <p className="font-semibold">{log.feature} · {log.providerName} ({log.model})</p>
                              <p className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Hasil' : 'Outcome'}: <strong>{log.outcome}</strong> — {log.note}</p>
                            </div>
                            <span className="font-mono-tabular text-[#586B5E] shrink-0">
                              {new Date(log.timestamp).toLocaleString(isId ? 'id-ID' : 'en-GB', { hour12: false })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            );
          })()}

          {/* 9. ANALYTICS & USAGE */}
          {section === 'analytics' && (() => {
            const na = isId ? 'Data belum tersedia' : 'Data not available yet';
            const catalogCount = officialRecipes.filter((r) => /^[A-Z]{3}-[0-9]{4}$/.test(r.id)).length;
            const days = last7Days(analytics?.generatedAt ?? null);
            const weekly = analytics?.weekly ?? [];
            const maxY = Math.max(1, ...weekly);
            const chartOk = analyticsPeriod === '7d' && weekly.length === 7;
            const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(isId ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
            const titleOf = (id: string) => { const r = officialRecipes.find((x) => x.id === id); return r ? (isId ? r.titleId : r.titleEn) : id; };
            const cards = [
              { label: isId ? 'Resep Resmi' : 'Official Recipes', value: catalogLoading ? '…' : String(catalogCount), note: isId ? 'Katalog resmi yang dimuat' : 'Loaded official catalogue' },
              { label: isId ? 'Anggota Aktif' : 'Active Members', value: String(users.filter((u) => u.status === 'approved').length), note: isId ? 'Status disetujui' : 'Approved status' },
              { label: 'Cooksnap', value: analytics?.communityPosts != null ? String(analytics.communityPosts) : connected ? na : String(communityPosts.length), note: isId ? 'Seluruh waktu' : 'All time' },
              { label: isId ? 'Permintaan AI' : 'AI Requests', value: analytics?.aiRequests30Days != null ? String(analytics.aiRequests30Days) : String(aiUsageLogs.length), note: `${ownerSettings.aiEnabled ? (isId ? 'Aktif' : 'On') : (isId ? 'Nonaktif' : 'Off')} · ${analytics ? (isId ? '30 hari terakhir' : 'last 30 days') : (isId ? 'log tersimpan' : 'stored log')}` },
            ];
            const usage = [
              { label: isId ? 'Jelajah Resep' : 'Explore Recipes', value: analytics && analytics.favorites != null && analytics.saved != null ? (isId ? `${analytics.favorites} favorit · ${analytics.saved} disimpan` : `${analytics.favorites} favourites · ${analytics.saved} saved`) : null },
              { label: isId ? 'Dapur Saya' : 'My Kitchen', value: analytics?.pantryMembersPct != null ? (isId ? `${analytics.pantryMembersPct}% anggota punya stok dapur` : `${analytics.pantryMembersPct}% of members have a pantry`) : null },
              { label: isId ? 'Studio Resep' : 'Recipe Studio', value: analytics?.personalRecipes != null ? (isId ? `${analytics.personalRecipes} resep pribadi` : `${analytics.personalRecipes} personal recipes`) : null },
              { label: isId ? 'Rencana Makan' : 'Meal Plan', value: analytics?.plannerWeeks != null ? (isId ? `${analytics.plannerWeeks} minggu rencana` : `${analytics.plannerWeeks} planned weeks`) : null },
              { label: isId ? 'Komunitas' : 'Community', value: analytics?.communityPosts != null && analytics.comments != null ? (isId ? `${analytics.communityPosts} postingan · ${analytics.comments} komentar` : `${analytics.communityPosts} posts · ${analytics.comments} comments`) : null },
            ];
            return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold">{isId ? 'Analitik & Penggunaan' : 'Analytics & Usage'}</h2>
                <select aria-label={isId ? 'Periode' : 'Period'} value={analyticsPeriod} onChange={(e) => setAnalyticsPeriod(e.target.value as '7d' | '30d' | 'all')}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="7d">{isId ? '7 Hari Terakhir' : 'Last 7 Days'}</option>
                  <option value="30d">{isId ? '30 Hari Terakhir' : 'Last 30 Days'}</option>
                  <option value="all">{isId ? 'Seluruh Waktu' : 'All Time'}</option>
                </select>
              </div>
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                {cards.map((c) => (
                  <div key={c.label} className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914]">
                    <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{c.label}</p>
                    <p className={`font-display font-semibold text-[#304B3B] dark:text-[#EDF2EC] tabular-nums ${c.value === na ? 'text-sm mt-2' : 'text-3xl'}`}>{c.value}</p>
                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] mt-1">{c.note}</p>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                {isId ? 'Filter periode hanya berlaku untuk grafik aktivitas. Kartu lain menunjukkan total seperti tertulis di bawah angkanya.' : 'The period filter only applies to the activity chart. Other cards show totals as noted under each number.'}
              </p>

              <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] space-y-2">
                <p className="text-sm font-semibold">{isId ? 'Aktivitas Pengguna' : 'User Activity'}</p>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId ? 'Aktif = anggota yang mengubah stok dapur, rencana makan, belanja, favorit, simpanan atau resep pribadi pada hari itu (WIB).' : 'Active = members who changed their pantry, meal plan, shopping, favourites, saved list or personal recipes that day (WIB).'}
                </p>
                {!chartOk ? (
                  <CulinaryEmptyState compact title={na}
                    description={analyticsPeriod !== '7d'
                      ? (isId ? 'Server baru menyediakan data harian 7 hari terakhir.' : 'The server only provides daily data for the last 7 days.')
                      : (isId ? 'Ringkasan aktivitas dari server belum tersedia.' : 'The activity summary from the server is not available.')} />
                ) : (
                  <svg viewBox="0 0 360 170" className="w-full h-auto" role="img" aria-label={isId ? 'Grafik anggota aktif per hari' : 'Active members per day chart'}>
                    {[0, 0.5, 1].map((t) => {
                      const y = 140 - t * 120;
                      return (
                        <g key={t}>
                          <line x1="34" x2="352" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.12" />
                          <text x="28" y={y + 3} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.7">{Math.round(maxY * t)}</text>
                        </g>
                      );
                    })}
                    {weekly.map((n, i) => {
                      const h = (n / maxY) * 120;
                      const x = 44 + i * 44;
                      return (
                        <g key={days[i]}>
                          <rect x={x} y={140 - h} width="26" height={Math.max(h, 0)} rx="4" fill="#73967B">
                            <title>{`${fmtDay(days[i])}: ${n} ${isId ? 'anggota aktif' : 'active members'}`}</title>
                          </rect>
                          <text x={x + 13} y="156" textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.7">{fmtDay(days[i])}</text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] space-y-2">
                <p className="text-sm font-semibold">{isId ? 'Penggunaan Fitur' : 'Feature Usage'}</p>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId ? 'Jumlah total dari data server. Persentase Dapur Saya = anggota yang punya stok dapur dibagi anggota disetujui.' : 'Totals from server data. My Kitchen % = members with a pantry divided by approved members.'}
                </p>
                <ul className="divide-y divide-[#304B3B]/10 text-xs">
                  {usage.map((u) => (
                    <li key={u.label} className="py-2 flex items-center justify-between gap-3">
                      <span className="font-semibold">{u.label}</span>
                      <span className="text-[#586B5E] dark:text-[#A1B3A6] tabular-nums text-right">{u.value ?? na}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] space-y-2">
                <p className="text-sm font-semibold">{isId ? 'Resep Populer' : 'Popular Recipes'}</p>
                {analytics && analytics.topFavoriteRecipes.length > 0 ? (
                  <ol className="text-xs space-y-1 list-decimal pl-4">
                    {analytics.topFavoriteRecipes.map((t) => (
                      <li key={t.recipeId}><span className="font-semibold">{titleOf(t.recipeId)}</span> · {isId ? `${t.count} favorit` : `${t.count} favourites`}</li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{na}</p>
                )}
              </div>
            </div>
            );
          })()}

          {/* 10. BACKUP & EXPORT */}
          {section === 'backup' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold">{isId ? 'Cadangan & Ekspor Sistem' : 'System Backup & Export'}</h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">
                  {isId ? 'Unduh data sistem untuk kebutuhan pencadangan dan audit.' : 'Download system data for backup and audit.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2 flex flex-col">
                  <p className="text-sm font-semibold">{isId ? 'Cadangan Sistem' : 'System Backup'}</p>
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] flex-1">
                    {isId ? 'Katalog resep, master bahan, taksonomi dan pengaturan yang diizinkan.' : 'Recipe catalogue, ingredient master, taxonomy and permitted settings.'}
                  </p>
                  <p className="text-[11px] font-mono text-[#586B5E] dark:text-[#A1B3A6]">JSON · descip-system-backup-YYYY-MM-DD.json</p>
                  {lastBackupAt && <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Ekspor terakhir: ' : 'Last export: '}{new Date(lastBackupAt).toLocaleString(isId ? 'id-ID' : 'en-GB', { hour12: false })}</p>}
                  <LiquidButton variant="primary" onClick={onExportBackup}>
                    <Download className="w-4 h-4" /> {isId ? 'Unduh Cadangan' : 'Download Backup'}
                  </LiquidButton>
                </div>
                <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2 flex flex-col">
                  <p className="text-sm font-semibold">{isId ? 'Paket Audit Katalog V2' : 'Catalogue Audit Package V2'}</p>
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] flex-1">
                    {isId ? 'Unduh data katalog resep, manifest, status peninjauan, dan laporan validasi untuk kebutuhan audit.' : 'Download recipe catalogue data, manifest, review status and validation reports for audit.'}
                  </p>
                  <p className="text-[11px] font-mono text-[#586B5E] dark:text-[#A1B3A6]">ZIP · descip-audit-recipe-v2_RILIS_YYYY-MM-DD.zip</p>
                  {!onDownloadAuditV2 && (
                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Tersedia di aplikasi yang terhubung ke server.' : 'Available in the app connected to the server.'}</p>
                  )}
                  <LiquidButton variant="secondary" disabled={!onDownloadAuditV2 || downloadingAuditZip} onClick={async () => {
                    if (!onDownloadAuditV2 || downloadingAuditZip) return;
                    setDownloadingAuditZip(true);
                    try {
                      const ok = await onDownloadAuditV2();
                      onToast(ok ? 'success' : 'error', ok ? (isId ? 'Paket Audit V2 diunduh' : 'Audit Package V2 downloaded') : (isId ? 'Paket Audit V2 gagal diunduh' : 'Audit Package V2 download failed'));
                    } finally { setDownloadingAuditZip(false); }
                  }}>
                    <Archive className="w-4 h-4" /> {downloadingAuditZip ? (isId ? 'Menyiapkan paket…' : 'Preparing package…') : (isId ? 'Unduh Paket Audit V2' : 'Download Audit Package V2')}
                  </LiquidButton>
                </div>
              </div>
              <div className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] space-y-1">
                <p>{isId ? 'Ekspor tidak mencakup resep pribadi anggota, kata sandi atau kredensial rahasia.' : 'Exports never include members’ personal recipes, passwords or secret credentials.'}</p>
                <p>{isId ? 'Ekspor JSON aplikasi bukan full backup database Supabase dan Storage.' : 'The app JSON export is not a full backup of the Supabase database and Storage.'}</p>
              </div>
            </div>
          )}

          {section === 'center' && <CommunityCenterOwner api={centerApi} lang={lang} onToast={(k, m) => onToast(k, m)} />}

          {/* 11. AUDIT LOGS */}
          {section === 'audit' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold">{isId ? 'Log Audit & Aktivitas Sistem' : 'Audit Log & System Activity'}</h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">
                  {isId ? 'Riwayat tindakan administratif dan perubahan sistem.' : 'History of administrative actions and system changes.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
                  <input type="search" aria-label={isId ? 'Cari aktivitas, pelaku atau objek' : 'Search activity, actor or object'} value={auditSearch}
                    onChange={(e) => { setAuditSearch(e.target.value); setAuditPageNo(1); }}
                    placeholder={isId ? 'Cari aktivitas, pelaku atau objek' : 'Search activity, actor or object'}
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs" />
                </div>
                <select aria-label={isId ? 'Kategori aktivitas' : 'Activity category'} value={auditCat}
                  onChange={(e) => { setAuditCat(e.target.value as 'all' | AuditCat); setAuditPageNo(1); }}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
                  {(['member', 'community', 'recipe', 'ingredient', 'media', 'system'] as AuditCat[]).map((c) => <option key={c} value={c}>{auditCatLabel(c)}</option>)}
                </select>
                <select aria-label={isId ? 'Waktu' : 'Time'} value={auditRange}
                  onChange={(e) => { setAuditRange(e.target.value as typeof auditRange); setAuditPageNo(1); }}
                  className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs">
                  <option value="all">{isId ? 'Semua Waktu' : 'All Time'}</option>
                  <option value="today">{isId ? 'Hari Ini' : 'Today'}</option>
                  <option value="7d">{isId ? '7 Hari' : '7 Days'}</option>
                  <option value="30d">{isId ? '30 Hari' : '30 Days'}</option>
                  <option value="custom">Custom</option>
                </select>
                {auditRange === 'custom' && (
                  <>
                    <input type="date" aria-label={isId ? 'Dari tanggal' : 'From date'} value={auditFrom} onChange={(e) => { setAuditFrom(e.target.value); setAuditPageNo(1); }}
                      className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs" />
                    <input type="date" aria-label={isId ? 'Sampai tanggal' : 'To date'} value={auditTo} onChange={(e) => { setAuditTo(e.target.value); setAuditPageNo(1); }}
                      className="h-9 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs" />
                  </>
                )}
              </div>
              {filteredAudit.length === 0 ? (
                <CulinaryEmptyState compact
                  title={auditLogs.length === 0 ? (isId ? 'Belum ada catatan audit' : 'No audit events recorded') : (isId ? 'Tidak ada aktivitas yang cocok' : 'No matching activity')}
                  description={isId ? 'Tindakan anggota, resep, bahan, media dan pengaturan tercatat di sini.' : 'Member, recipe, ingredient, media and settings actions are recorded here.'} />
              ) : (
                <>
                  <div className="overflow-x-auto rounded-2xl border border-[#304B3B]/10">
                    <table className="w-full text-xs">
                      <thead className="bg-[#FAF8F2] dark:bg-[#111914] text-left text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">{isId ? 'Aktivitas' : 'Activity'}</th>
                          <th scope="col" className="px-3 py-2 font-semibold hidden sm:table-cell">{isId ? 'Pelaku' : 'Actor'}</th>
                          <th scope="col" className="px-3 py-2 font-semibold">{isId ? 'Waktu' : 'Time'}</th>
                          <th scope="col" className="px-3 py-2 font-semibold text-right">Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#304B3B]/10">
                        {auditPage.items.map((l) => (
                          <tr key={l.id}>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold">{auditActionLabel(l.action, isId)}</p>
                              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate max-w-[260px]">{auditCatLabel(auditCatOf(l.action))} · {shortTarget(l.target)}</p>
                            </td>
                            <td className="px-3 py-2.5 hidden sm:table-cell">{l.actorName || '—'}</td>
                            <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">{fmt24(l.timestamp)}</td>
                            <td className="px-3 py-2.5 text-right">
                              <button type="button" onClick={() => setAuditDetail(l)} className="px-2 py-1 rounded-lg font-semibold text-[#304B3B] dark:text-[#DDE7D5] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]">
                                {isId ? 'Lihat' : 'View'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination page={auditPage.page} totalPages={auditPage.totalPages} lang={isId ? 'id' : 'en'} onPage={setAuditPageNo} />
                </>
              )}
              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Log audit hanya dapat dibaca dan tidak dapat diubah atau dihapus dari panel ini.' : 'The audit log is read-only and cannot be edited or deleted from this panel.'}</p>
            </div>
          )}

          {/* 12. SYSTEM SETTINGS */}
          {section === 'settings' && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold">{isId ? 'Pengaturan Sistem' : 'System Settings'}</h2>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">{isId ? 'Kelola kebijakan dan pengaturan global Descip.' : 'Manage Descip global policies and settings.'}</p>
              </div>

              <section className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2">
                <h3 className="text-sm font-semibold">{isId ? 'Pengumuman Anggota' : 'Member Announcement'}</h3>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Tampilkan pengumuman di bagian atas aplikasi.' : 'Show an announcement at the top of the app.'}</p>
                <textarea rows={3} maxLength={300} aria-label={isId ? 'Teks pengumuman' : 'Announcement text'} value={settingsDraft.banner}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, banner: e.target.value.slice(0, 300) })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-sm" />
                <p className="text-[11px] text-right tabular-nums text-[#586B5E] dark:text-[#A1B3A6]">{settingsDraft.banner.length}/300</p>
                {settingsDraft.banner.trim() ? (
                  <div className="px-4 py-2 rounded-xl bg-[#E7B78A]/30 text-[#304B3B] dark:text-[#FAF8F2] text-xs" aria-label={isId ? 'Pratinjau banner' : 'Banner preview'}>{settingsDraft.banner}</div>
                ) : (
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Kosong: banner tidak tampil setelah disimpan.' : 'Empty: no banner shows after saving.'}</p>
                )}
              </section>

              <section className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2">
                <h3 className="text-sm font-semibold">{isId ? 'Batas Penggunaan' : 'Usage Limits'}</h3>
                <label className="block text-xs font-semibold">
                  {isId ? 'Maksimal Resep Pribadi per Anggota' : 'Max Personal Recipes per Member'}
                  <input type="number" min={10} max={5000} step={1} inputMode="numeric" value={settingsDraft.maxRecipes} aria-invalid={!maxRecipesValid}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, maxRecipes: e.target.value })}
                    className="mt-1 block w-40 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-sm tabular-nums font-normal" />
                </label>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Batas jumlah resep pribadi yang dapat dibuat oleh setiap anggota.' : 'How many personal recipes each member can create.'}</p>
                {!maxRecipesValid && <p className="text-xs text-[#C65243]" role="alert">{isId ? 'Masukkan bilangan bulat 10 sampai 5000.' : 'Enter a whole number from 10 to 5000.'}</p>}
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId ? 'Menurunkan batas tidak menghapus resep yang sudah ada. Server menolak resep baru setelah batas tercapai; mengedit resep lama tetap bisa.' : 'Lowering the limit never deletes existing recipes. The server refuses new recipes once the limit is reached; editing existing ones still works.'}
                </p>
              </section>

              <section className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2">
                <h3 className="text-sm font-semibold">{isId ? 'Kebijakan Pendaftaran' : 'Registration Policy'}</h3>
                <IOSToggle
                  checked={settingsDraft.autoApprove}
                  onChange={(v) => setAutoApproveConfirm(v)}
                  label={isId ? 'Persetujuan Otomatis' : 'Automatic Approval'}
                />
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Anggota baru memperoleh akses setelah memenuhi persyaratan pendaftaran.' : 'New members get access once they meet the registration requirements.'}</p>
                <p className="text-xs font-semibold">
                  {settingsDraft.autoApprove ? (isId ? 'Mode saat ini: Persetujuan otomatis.' : 'Current mode: Automatic approval.') : (isId ? 'Mode saat ini: Persetujuan manual Pemilik.' : 'Current mode: Manual Owner approval.')}
                </p>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Bila dinyalakan, hanya pendaftar baru setelah perubahan ini yang disetujui otomatis, setelah email terverifikasi, sebagai Member. Antrean lama tetap menunggu.' : 'When on, only people who sign up after the switch are approved automatically, after email confirmation, as Members. The existing queue keeps waiting.'}</p>
              </section>

              <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-white/95 dark:bg-[#18231C]/95 border border-[#304B3B]/12">
                <span className="text-xs text-[#586B5E] dark:text-[#A1B3A6]" role="status">
                  {settingsDirty ? (isId ? 'Ada perubahan yang belum disimpan' : 'You have unsaved changes') : (isId ? 'Semua perubahan tersimpan' : 'All changes saved')}
                </span>
                <div className="flex gap-2">
                  <LiquidButton variant="ghost" disabled={!settingsDirty} onClick={() => { setSettingsDraftState(settingsBase); setSettingsTouched(false); }}>{isId ? 'Batalkan' : 'Discard'}</LiquidButton>
                  <LiquidButton variant="primary" disabled={!settingsDirty || !maxRecipesValid || !bannerValid} onClick={() => {
                    onSaveOwnerSettings({
                      ...ownerSettings,
                      maintenanceBanner: settingsDraft.banner.trim(),
                      maxPersonalRecipesPerMember: Number(settingsDraft.maxRecipes.trim()),
                      registrationAutoApprove: settingsDraft.autoApprove,
                    });
                    setSettingsTouched(false);
                    if (connected) onToast('info', isId ? 'Menyimpan pengaturan ke server' : 'Saving settings to the server', isId ? 'Peringatan muncul bila server menolak.' : 'A warning appears if the server refuses.');
                    else onToast('success', isId ? 'Pengaturan disimpan' : 'Settings saved');
                  }}>{isId ? 'Simpan Perubahan' : 'Save Changes'}</LiquidButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* QA07-R01 moderation modals */}
      <ModalShell open={!!modDetail} onClose={() => setModDetail(null)} maxWidth="max-w-lg" title={modDetail?.title ?? ''}>
        {modDetail && (() => {
          const p = postOf(modDetail);
          return (
            <div className="p-6 space-y-3 text-sm">
              {modDetail.image && <div className="rounded-xl overflow-hidden max-h-64"><RecipeImage src={modDetail.image} alt={modDetail.title} className="w-full h-full object-cover" /></div>}
              <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                {modDetail.author} · {modDetail.kind === 'post' ? 'Cooksnap' : (isId ? 'Resep Komunitas' : 'Community Recipe')} · {modDetail.status === 'published' ? (isId ? 'Diterbitkan' : 'Published') : modDetail.status === 'pending' ? (isId ? 'Menunggu' : 'Pending') : (isId ? 'Ditolak / Disembunyikan' : 'Rejected / Hidden')}
              </p>
              {p?.caption && <p className="whitespace-pre-wrap">{p.caption}</p>}
              {p && p.reports.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold">{isId ? 'Laporan' : 'Reports'} ({p.reports.length})</p>
                  <ul className="text-xs text-[#9E3B2F] space-y-0.5">{p.reports.map((r, i) => <li key={i}>{r.reason}</li>)}</ul>
                </div>
              )}
              {p && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold">{isId ? 'Komentar' : 'Comments'} ({p.comments.length})</p>
                  {p.comments.length === 0 ? <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Belum ada komentar.' : 'No comments yet.'}</p> : (
                    <ul className="divide-y divide-[#304B3B]/10 text-xs">
                      {p.comments.map((c) => (
                        <li key={c.id} className="py-1.5 flex items-start justify-between gap-2">
                          <span className="min-w-0"><span className="font-semibold">{c.authorName}</span>: {c.text}</span>
                          <button type="button" className="shrink-0 text-[#C65243] font-semibold hover:underline"
                            onClick={() => { setModReasonText(''); setModDelete({ row: modDetail, commentId: c.id }); }}>{isId ? 'Hapus' : 'Delete'}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="flex justify-end"><LiquidButton variant="ghost" onClick={() => setModDetail(null)}>{isId ? 'Tutup' : 'Close'}</LiquidButton></div>
            </div>
          );
        })()}
      </ModalShell>

      <ModalShell open={!!modReason} onClose={() => setModReason(null)} maxWidth="max-w-md"
        title={modReason?.kind === 'hide' ? (isId ? 'Sembunyikan Postingan' : 'Hide Post') : (isId ? 'Tolak Postingan' : 'Reject Post')}>
        {modReason && (
          <div className="p-6 space-y-3">
            <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{modReason.row.title} · {modReason.row.author}</p>
            <label className="block text-xs font-semibold">
              {modReason.kind === 'hide' ? (isId ? 'Alasan' : 'Reason') : (isId ? 'Alasan Penolakan' : 'Rejection Reason')}
              <textarea rows={3} maxLength={500} value={modReasonText} onChange={(e) => setModReasonText(e.target.value)} aria-invalid={!reasonOk} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm font-normal" />
            </label>
            <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Minimal 3 karakter. Alasan tercatat di Log Audit.' : 'At least 3 characters. The reason is recorded in the Audit Log.'}</p>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setModReason(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
              <LiquidButton variant="danger" disabled={!reasonOk} onClick={() => {
                const r = modReason.row; const reason = modReasonText.trim();
                if (r.kind === 'post') onModerationAction?.({ type: modReason.kind === 'hide' ? 'hidePost' : 'rejectPost', postId: r.id, reason });
                else onModerationAction?.({ type: 'rejectRecipe', recipeId: r.id, reason });
                setModReason(null);
              }}>{modReason.kind === 'hide' ? (isId ? 'Sembunyikan' : 'Hide') : (isId ? 'Tolak Postingan' : 'Reject Post')}</LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell open={!!modEdit} onClose={() => setModEdit(null)} maxWidth="max-w-md" title={isId ? 'Edit Konten Komunitas' : 'Edit Community Content'}>
        {modEdit && (
          <div className="p-6 space-y-3">
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
              {isId ? 'Penulis' : 'Author'}: {modEdit.row.author} · {modEdit.row.date ? new Date(modEdit.row.date).toLocaleDateString(isId ? 'id-ID' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
            </p>
            <label className="block text-xs font-semibold">
              {isId ? 'Judul Resep' : 'Recipe Title'}
              <input type="text" maxLength={160} value={modEdit.title} onChange={(e) => setModEdit({ ...modEdit, title: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm font-normal" />
            </label>
            <label className="block text-xs font-semibold">
              {isId ? 'Keterangan' : 'Caption'}
              <textarea rows={4} maxLength={1000} value={modEdit.caption} onChange={(e) => setModEdit({ ...modEdit, caption: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm font-normal" />
            </label>
            <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Hanya teks publik yang berubah. Penulis, foto dan resep pribadi anggota tetap.' : 'Only the public text changes. The author, photo and the member’s private recipe stay as they are.'}</p>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setModEdit(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
              <LiquidButton variant="primary" disabled={!modEdit.title.trim()} onClick={() => {
                onModerationAction?.({ type: 'editPost', postId: modEdit.row.id, recipeTitle: modEdit.title.trim(), caption: modEdit.caption });
                setModEdit(null);
              }}>{isId ? 'Simpan Perubahan' : 'Save Changes'}</LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell open={!!modDelete} onClose={() => setModDelete(null)} maxWidth="max-w-md"
        title={modDelete?.commentId ? (isId ? 'Hapus Komentar?' : 'Delete Comment?') : modDelete?.row.kind === 'recipe' ? (isId ? 'Hapus Resep Komunitas?' : 'Delete Community Recipe?') : (isId ? 'Hapus Postingan?' : 'Delete Post?')}>
        {modDelete && (
          <div className="p-6 space-y-3">
            <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">
              {modDelete.commentId
                ? (isId ? 'Komentar ini dihapus permanen dari postingan.' : 'This comment is permanently removed from the post.')
                : modDelete.row.kind === 'recipe'
                  ? (isId ? 'Salinan resep di komunitas dihapus permanen. Resep pribadi anggota tidak ikut terhapus.' : 'The community copy is permanently removed. The member’s private recipe is not deleted.')
                  : (isId ? 'Postingan beserta suka, komentar dan laporannya dihapus permanen. Foto tetap milik anggota.' : 'The post with its likes, comments and reports is permanently removed. The photo stays the member’s own upload.')}
            </p>
            <label className="block text-xs font-semibold">
              {isId ? 'Alasan Penghapusan' : 'Deletion Reason'}
              <textarea rows={3} maxLength={500} value={modReasonText} onChange={(e) => setModReasonText(e.target.value)} aria-invalid={!reasonOk} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setModDelete(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
              <LiquidButton variant="danger" disabled={!reasonOk} onClick={() => {
                const r = modDelete.row; const reason = modReasonText.trim();
                if (modDelete.commentId) onModerationAction?.({ type: 'deleteComment', postId: r.id, commentId: modDelete.commentId, reason });
                else if (r.kind === 'post') onModerationAction?.({ type: 'deletePost', postId: r.id, reason });
                else onModerationAction?.({ type: 'deleteRecipe', recipeId: r.id, reason });
                if (!modDelete.commentId) setModDetail(null);
                setModDelete(null);
              }}>{isId ? 'Hapus' : 'Delete'}</LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell open={!!memberReactivate} onClose={() => setMemberReactivate(null)} maxWidth="max-w-sm" title={isId ? 'Aktifkan Kembali Anggota?' : 'Reactivate Member?'}>
        {memberReactivate && (
          <div className="p-6 space-y-3">
            <p className="text-sm">{memberReactivate.name}</p>
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Anggota dapat masuk dan memakai aplikasi lagi.' : 'The member can sign in and use the app again.'}</p>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setMemberReactivate(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
              <LiquidButton variant="primary" onClick={() => { onUpdateMemberStatus(memberReactivate.id, 'approved'); setMemberReactivate(null); }}>{isId ? 'Aktifkan Kembali' : 'Reactivate'}</LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell open={!!memberDelete} onClose={() => setMemberDelete(null)} maxWidth="max-w-md" title={isId ? 'Hapus Akun Anggota?' : 'Delete Member Account?'}>
        {memberDelete && (() => {
          const emailOk = memberDelete.email.trim().toLowerCase() === memberDelete.user.email.toLowerCase();
          const delReasonOk = memberDelete.reason.trim().length >= 3 && memberDelete.reason.length <= 500;
          return (
            <div className="p-6 space-y-3">
              <p className="text-sm font-semibold">{memberDelete.user.name}</p>
              <p className="text-xs break-all text-[#586B5E] dark:text-[#A1B3A6]">{memberDelete.user.email}</p>
              <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                {isId
                  ? 'Akun dihapus permanen beserta profil, resep pribadi, stok dapur, rencana makan, daftar belanja, postingan, komentar dan foto komunitasnya. Tindakan ini tidak dapat dibatalkan. Log Audit hanya menyimpan ID akun dan alasan.'
                  : 'The account is permanently deleted with its profile, personal recipes, pantry, meal plans, shopping list, posts, comments and community photos. This cannot be undone. The Audit Log keeps only the account ID and the reason.'}
              </p>
              <label className="block text-xs font-semibold">
                {isId ? 'Alasan Penghapusan' : 'Deletion Reason'}
                <textarea rows={2} maxLength={500} value={memberDelete.reason} onChange={(e) => setMemberDelete({ ...memberDelete, reason: e.target.value })} aria-invalid={!delReasonOk} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm font-normal" />
              </label>
              <label className="block text-xs font-semibold">
                {isId ? 'Ketik email anggota untuk konfirmasi' : 'Type the member email to confirm'}
                <input type="email" autoComplete="off" value={memberDelete.email} onChange={(e) => setMemberDelete({ ...memberDelete, email: e.target.value })} aria-invalid={!emailOk} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm font-normal" />
              </label>
              <div className="flex justify-end gap-2">
                <LiquidButton variant="ghost" onClick={() => setMemberDelete(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
                <LiquidButton variant="danger" disabled={!emailOk || !delReasonOk} onClick={() => {
                  onDeleteMember?.(memberDelete.user.id, memberDelete.email.trim(), memberDelete.reason.trim());
                  setMemberDelete(null);
                }}>{isId ? 'Hapus Akun' : 'Delete Account'}</LiquidButton>
              </div>
            </div>
          );
        })()}
      </ModalShell>

      {/* Member administrative detail (no private data) */}
      <ModalShell open={!!memberDetail} onClose={() => setMemberDetail(null)} maxWidth="max-w-md"
        title={isId ? 'Detail Administratif Anggota' : 'Member Admin Details'}>
        {memberDetail && (
          <div className="p-6 space-y-3 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Nama' : 'Name'}</dt><dd className="font-semibold break-words">{memberDetail.name}</dd>
              <dt className="text-[#586B5E] dark:text-[#A1B3A6]">Email</dt><dd className="break-all">{memberDetail.email}</dd>
              <dt className="text-[#586B5E] dark:text-[#A1B3A6]">Role</dt><dd>{memberDetail.role === 'owner' ? 'Owner' : 'Member'}</dd>
              <dt className="text-[#586B5E] dark:text-[#A1B3A6]">Status</dt><dd>{statusBadge(memberDetail.status).label}</dd>
              <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Bergabung' : 'Joined'}</dt><dd className="tabular-nums">{formatJoined(memberDetail.joinedAt)}</dd>
            </dl>
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
              {isId ? 'Resep pribadi, stok dapur dan daftar belanja anggota tidak ditampilkan kepada Owner.' : 'Members’ private recipes, pantry and shopping lists are not shown to Owners.'}
            </p>
            <div className="flex justify-end"><LiquidButton variant="ghost" onClick={() => setMemberDetail(null)}>{isId ? 'Tutup' : 'Close'}</LiquidButton></div>
          </div>
        )}
      </ModalShell>

      {/* Member Suspend / Reject Optional Reason Modal */}
      <ModalShell
        open={!!memberActionTarget}
        onClose={() => setMemberActionTarget(null)}
        maxWidth="max-w-md"
        title={
          memberActionTarget?.targetStatus === 'rejected'
            ? isId
              ? 'Tolak Permintaan Anggota?'
              : 'Reject Membership Request?'
            : isId
              ? 'Tangguhkan Akun Anggota?'
              : 'Suspend Member Account?'
        }
      >
        {memberActionTarget && (
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">
              {isId
                ? `Tindakan untuk ${memberActionTarget.user.name} (${memberActionTarget.user.email}).`
                : `Action for ${memberActionTarget.user.name} (${memberActionTarget.user.email}).`}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isId ? 'Catatan / Alasan (Opsional)' : 'Reason / Note (Optional)'}
              </label>
              <input
                type="text"
                value={memberActionReason}
                onChange={(e) => setMemberActionReason(e.target.value)}
                placeholder={isId ? 'Mis. perlu verifikasi ulang...' : 'e.g., needs verification...'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setMemberActionTarget(null)}>
                {isId ? 'Batal' : 'Cancel'}
              </LiquidButton>
              <LiquidButton
                variant={memberActionTarget.targetStatus === 'rejected' ? 'danger' : 'primary'}
                onClick={() => {
                  onUpdateMemberStatus(
                    memberActionTarget.user.id,
                    memberActionTarget.targetStatus,
                    memberActionReason
                  );
                  setMemberActionTarget(null);
                }}
              >
                {memberActionTarget.targetStatus === 'rejected'
                  ? isId
                    ? 'Tolak Anggota'
                    : 'Reject Member'
                  : isId
                    ? 'Tangguhkan'
                    : 'Suspend Member'}
              </LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Unified Complete Official Recipe Editor Modal */}
      <RecipeEditorModal
        open={!!officialModalRecipe}
        mode="official"
        recipe={officialModalRecipe}
        lang={lang}
        categories={categoriesConfig.categories}
        countries={categoriesConfig.countries}
        cuisines={categoriesConfig.cuisines}
        ingredientsMaster={ingredients}
        mediaLibrary={mediaLibrary}
        pairableRecipes={officialRecipes}
        isCatalogDraft={officialModalIsCatalog}
        onClose={() => setOfficialModalRecipe(null)}
        onSave={handleSaveOfficialEditor}
        onPreview={onOpenPreview}
        onToast={onToast}
      />

      {/* Ingredient Master Create/Edit Modal */}
      <ModalShell
        open={!!ingModalItem}
        onClose={() => setIngModalItem(null)}
        maxWidth="max-w-lg"
        title={isId ? 'Editor Master Bahan' : 'Ingredient Master Editor'}
      >
        {ingModalItem && (
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
              <IngredientIllustration
                illustrationKey={ingModalItem.illustrationKey}
                ingredientId={ingModalItem.id}
                accentHex={ingModalItem.accentHex}
                size={48}
              />
              <div>
                <p className="text-xs font-semibold">
                  {ingModalItem.nameId || (isId ? 'Nama Bahan Baru' : 'New Ingredient')}
                </p>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                  {isId ? 'Pratinjau ilustrasi bahan' : 'Ingredient illustration preview'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Nama (ID)' : 'Name (ID)'}</label>
                <input
                  type="text"
                  value={ingModalItem.nameId}
                  onChange={(e) => setIngModalItem({ ...ingModalItem, nameId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Nama (EN)' : 'Name (EN)'}</label>
                <input
                  type="text"
                  value={ingModalItem.nameEn}
                  onChange={(e) => setIngModalItem({ ...ingModalItem, nameEn: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Kategori' : 'Category'}</label>
                <select
                  value={ingModalItem.category}
                  onChange={(e) =>
                    setIngModalItem({ ...ingModalItem, category: e.target.value as IngredientCategory })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  {INGREDIENT_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isId ? c.labelId : c.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isId ? 'Satuan Bawaan' : 'Default Unit'}</label>
                <select
                  value={ingModalItem.defaultUnit}
                  onChange={(e) => setIngModalItem({ ...ingModalItem, defaultUnit: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatUnitLabel(u, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Tag Alergen (Opsional)' : 'Allergen Tag (Optional)'}
                </label>
                <input
                  type="text"
                  value={ingModalItem.allergenTag || ''}
                  onChange={(e) => setIngModalItem({ ...ingModalItem, allergenTag: e.target.value || undefined })}
                  placeholder={isId ? 'Mis. Kerang, Kedelai' : 'e.g., Shellfish, Soy'}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isId ? 'Ikon Ilustrasi' : 'Illustration Key'}
                </label>
                <select
                  value={ingModalItem.illustrationKey}
                  onChange={(e) => setIngModalItem({ ...ingModalItem, illustrationKey: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                >
                  {ILLUSTRATION_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
              {isId ? `Dipakai di ${ingredientUsage.get(ingModalItem.id) ?? 0} resep.` : `Used in ${ingredientUsage.get(ingModalItem.id) ?? 0} recipes.`}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isId ? 'Sinonim / Kata Kunci (pisahkan koma)' : 'Synonyms / Aliases (comma separated)'}
              </label>
              <input
                type="text"
                value={ingAliasesText}
                onChange={(e) => setIngAliasesText(e.target.value)}
                placeholder="ayam, paha ayam, chicken breast"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setIngModalItem(null)}>
                {isId ? 'Batal' : 'Cancel'}
              </LiquidButton>
              <LiquidButton
                variant="primary"
                onClick={() => {
                  if (!ingModalItem.nameId.trim() || !ingModalItem.nameEn.trim()) {
                    onToast(
                      'error',
                      isId
                        ? 'Nama bahan bahasa Indonesia dan Inggris wajib diisi'
                        : 'Both Indonesian & English ingredient names are required'
                    );
                    return;
                  }
                  const nameClash = ingredients.find((x) => x.id !== ingModalItem.id && (
                    x.nameId.trim().toLowerCase() === ingModalItem.nameId.trim().toLowerCase() ||
                    x.nameEn.trim().toLowerCase() === ingModalItem.nameEn.trim().toLowerCase()));
                  if (nameClash) {
                    onToast('error', isId ? `Nama sudah dipakai oleh ${nameClash.nameId}` : `Name already used by ${nameClash.nameEn}`);
                    return;
                  }
                  const updated: IngredientMasterItem = {
                    ...ingModalItem,
                    aliases: ingAliasesText
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  };
                  const exists = ingredients.some((x) => x.id === updated.id);
                  const next = exists
                    ? ingredients.map((x) => (x.id === updated.id ? updated : x))
                    : [updated, ...ingredients];
                  onSaveIngredients(next);
                  setIngModalItem(null);
                  onToast(
                    'success',
                    exists
                      ? isId
                        ? 'Bahan diperbarui'
                        : 'Ingredient updated'
                      : isId
                        ? 'Bahan ditambahkan'
                        : 'Ingredient created'
                  );
                }}
              >
                {isId ? 'Simpan Perubahan' : 'Save Changes'}
              </LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      <ConfirmDialog
        open={bulkConfirmOpen}
        title={isId ? 'Impor resep sebagai draf?' : 'Import recipes as drafts?'}
        description={isId
          ? `${bulkPreviewRows?.filter((r) => r.include).length ?? 0} resep akan masuk sebagai draf. Resep yang sudah ada tidak ditimpa, dan tidak ada resep yang terbit otomatis.`
          : `${bulkPreviewRows?.filter((r) => r.include).length ?? 0} recipes will be added as drafts. Existing recipes are not overwritten and nothing is published automatically.`}
        confirmLabel={isId ? 'Impor' : 'Import'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        onCancel={() => setBulkConfirmOpen(false)}
        onConfirm={handleConfirmBulkImport}
      />

      <ConfirmDialog
        open={!!officialDeleteTarget}
        title={isId ? 'Hapus Resep Resmi?' : 'Delete Official Recipe?'}
        description={
          isId
            ? `Hapus "${officialDeleteTarget?.titleId}" dari pustaka resmi?`
            : `Remove "${officialDeleteTarget?.titleEn}" from the official library?`
        }
        confirmLabel={isId ? 'Hapus' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setOfficialDeleteTarget(null)}
        onConfirm={() => {
          if (officialDeleteTarget) {
            onSaveOfficialRecipes(officialRecipes.filter((x) => x.id !== officialDeleteTarget.id));
            onToast('info', isId ? 'Resep resmi dihapus' : 'Official recipe deleted');
          }
          setOfficialDeleteTarget(null);
        }}
      />

      <ModalShell open={!!taxModal} onClose={() => setTaxModal(null)} maxWidth="max-w-sm"
        title={taxModal ? `${taxModal.existing ? (isId ? 'Edit' : 'Edit') : (isId ? 'Tambah' : 'Add')} ${taxNoun(taxModal.group)}` : ''}>
        {taxModal && (() => {
          const g = taxModal.group;
          const used = taxModal.existing ? taxUsage[g].get(taxModal.existing) ?? 0 : 0;
          const idL = taxModal.idLabel.trim();
          const enL = taxModal.enLabel.trim();
          const norm = (x: string) => x.trim().toLowerCase();
          const others = categoriesConfig[g].filter((x) => x !== taxModal.existing);
          const dup = others.some((x) => [x, taxLabel(g, x, 'id'), taxLabel(g, x, 'en')].some((y) => y && (norm(y) === norm(idL) || norm(y) === norm(enL))));
          const valid = !!idL && !!enL && idL.length <= 80 && enL.length <= 80 && !dup;
          return (
            <div className="p-6 space-y-3 text-sm">
              <label className="block text-xs font-semibold">
                {isId ? 'Nama Indonesia' : 'Indonesian Name'}
                <input type="text" value={taxModal.idLabel} maxLength={80} onChange={(e) => setTaxModal({ ...taxModal, idLabel: e.target.value })} aria-invalid={!idL || dup} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-normal" />
              </label>
              <label className="block text-xs font-semibold">
                {isId ? 'Nama English' : 'English Name'}
                <input type="text" value={taxModal.enLabel} maxLength={80} onChange={(e) => setTaxModal({ ...taxModal, enLabel: e.target.value })} aria-invalid={!enL || dup} className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-normal" />
              </label>
              {taxModal.existing && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                  <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Jumlah penggunaan' : 'Usage'}</dt><dd className="tabular-nums">{used}</dd>
                  <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'ID tersimpan' : 'Stored ID'}</dt><dd className="font-mono break-all">{taxModal.existing}</dd>
                </dl>
              )}
              {!taxModal.existing && enL && <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? `ID tersimpan: ${enL} (tidak berubah setelah disimpan)` : `Stored ID: ${enL} (does not change after saving)`}</p>}
              {dup && <p className="text-xs text-[#C65243]" role="alert">{isId ? 'Nama ini sudah dipakai.' : 'This name is already used.'}</p>}
              {taxModal.existing && used > 0 && <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isId ? `Masih dipakai ${used} resep, tidak dapat dihapus.` : `Still used by ${used} recipes, cannot be removed.`}</p>}
              <div className="flex justify-between gap-2 pt-1">
                {taxModal.existing ? (
                  <LiquidButton variant="danger" disabled={used > 0} onClick={() => {
                    const key = taxModal.existing!;
                    const labels = { ...(categoriesConfig.labels ?? {}) };
                    if (labels[g]) { const rest = { ...labels[g] }; delete rest[key]; labels[g] = rest; }
                    onSaveCategoriesConfig({ ...categoriesConfig, [g]: categoriesConfig[g].filter((x) => x !== key), labels });
                    setTaxModal(null);
                  }}>{isId ? 'Hapus' : 'Remove'}</LiquidButton>
                ) : <span />}
                <div className="flex gap-2">
                  <LiquidButton variant="ghost" onClick={() => setTaxModal(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
                  <LiquidButton variant="primary" disabled={!valid} onClick={() => {
                    const key = taxModal.existing ?? enL;
                    const labels = { ...(categoriesConfig.labels ?? {}) };
                    labels[g] = { ...(labels[g] ?? {}), [key]: { id: idL, en: enL } };
                    onSaveCategoriesConfig({ ...categoriesConfig, [g]: taxModal.existing ? categoriesConfig[g] : [...categoriesConfig[g], key], labels });
                    setTaxModal(null);
                  }}>{isId ? 'Simpan' : 'Save'}</LiquidButton>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalShell>

      <ModalShell open={mediaUploadOpen} onClose={() => setMediaUploadOpen(false)} maxWidth="max-w-md" title={isId ? 'Unggah Media' : 'Upload Media'}>
        <div className="p-6 space-y-3 text-sm">
          <label className="block text-xs font-semibold">
            {isId ? 'Judul aset' : 'Asset title'}
            <input type="text" value={newMediaTitle} maxLength={120} onChange={(e) => setNewMediaTitle(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-normal" />
          </label>
          <label className="block text-xs font-semibold">
            {isId ? 'Jenis aset' : 'Asset type'}
            <select value={newMediaKind} onChange={(e) => setNewMediaKind(e.target.value as MediaKind)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-normal">
              {(['recipe_photo', 'ingredient_illustration', 'cooksnap', 'other'] as MediaKind[]).map((k) => <option key={k} value={k}>{mediaKindLabel(k)}</option>)}
            </select>
          </label>
          <input ref={mediaFileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              setNewMediaError('');
              if (!file) return;
              if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setNewMediaFile(null); setNewMediaError(isId ? 'Format harus JPG, PNG atau WebP.' : 'Format must be JPG, PNG or WebP.'); return; }
              if (file.size > 2 * 1024 * 1024) { setNewMediaFile(null); setNewMediaError(isId ? 'Ukuran maksimal 2 MB.' : 'Maximum size is 2 MB.'); return; }
              const reader = new FileReader();
              reader.onload = () => typeof reader.result === 'string' && setNewMediaFile({ dataUrl: reader.result, sizeKb: Math.max(1, Math.ceil(file.size / 1024)), name: file.name });
              reader.readAsDataURL(file);
            }} />
          <div className="flex items-center gap-3">
            <LiquidButton size="sm" variant="secondary" onClick={() => mediaFileInputRef.current?.click()}>{isId ? 'Pilih Berkas' : 'Choose File'}</LiquidButton>
            <span className="text-xs text-[#586B5E] dark:text-[#A1B3A6] truncate">
              {newMediaFile ? `${newMediaFile.name} · ${newMediaFile.sizeKb} KB` : (isId ? 'Belum ada berkas' : 'No file chosen')}
            </span>
          </div>
          {newMediaFile && <img src={newMediaFile.dataUrl} alt="" className="w-full max-h-48 object-contain rounded-xl bg-[#FAF8F2] dark:bg-[#111914]" />}
          {newMediaError && <p className="text-xs text-[#C65243]" role="alert">{newMediaError}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <LiquidButton variant="ghost" onClick={() => setMediaUploadOpen(false)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
            <LiquidButton variant="primary" disabled={!newMediaTitle.trim() || !newMediaFile} onClick={() => {
              if (!newMediaTitle.trim() || !newMediaFile) return;
              const next: MediaAssetItem = {
                id: `med_${Date.now()}`, title: newMediaTitle.trim(), category: newMediaKind,
                url: newMediaFile.dataUrl, sizeKb: newMediaFile.sizeKb, uploadedAt: new Date().toISOString(),
              };
              onSaveMediaLibrary([next, ...mediaLibrary]);
              setMediaUploadOpen(false);
              onToast('success', isId ? 'Media diunggah' : 'Media uploaded');
            }}>{isId ? 'Unggah' : 'Upload'}</LiquidButton>
          </div>
        </div>
      </ModalShell>

      <ModalShell open={!!mediaView} onClose={() => setMediaView(null)} maxWidth="max-w-2xl" title={mediaView?.title ?? ''}>
        {mediaView && (
          <div className="p-4 space-y-2">
            <img src={mediaView.url} alt={mediaView.title} className="w-full max-h-[70vh] object-contain rounded-xl" />
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">{mediaKindLabel(mediaKindOf(mediaView))} · {mediaView.sizeKb} KB</p>
          </div>
        )}
      </ModalShell>

      <ModalShell open={!!mediaReplace} onClose={() => { if (!mediaReplace?.busy) setMediaReplace(null); }} maxWidth="max-w-md" title={isId ? 'Ganti Gambar' : 'Replace Image'}>
        {mediaReplace && (() => {
          const ext = mediaReplace.item.url.slice(mediaReplace.item.url.lastIndexOf('.') + 1).toLowerCase();
          const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
          return (
            <div className="p-6 space-y-3 text-sm">
              <p className="text-xs font-semibold">{isId ? 'Gambar Saat Ini' : 'Current Image'}</p>
              <div className="rounded-xl overflow-hidden max-h-40 bg-[#FAF8F2] dark:bg-[#111914]">
                <RecipeImage src={mediaReplace.item.url} alt={mediaReplace.item.title} className="w-full h-40 object-contain" />
              </div>
              <input ref={replaceInputRef} type="file" accept={mime} className="sr-only" onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.type !== mime) { setMediaReplace({ ...mediaReplace, file: null, error: isId ? `Format harus sama dengan gambar saat ini (${ext.toUpperCase()}).` : `The format must match the current image (${ext.toUpperCase()}).` }); return; }
                if (file.size > 2 * 1024 * 1024) { setMediaReplace({ ...mediaReplace, file: null, error: isId ? 'Ukuran maksimal 2 MB.' : 'Maximum size is 2 MB.' }); return; }
                const reader = new FileReader();
                reader.onload = () => typeof reader.result === 'string' && setMediaReplace((cur) => cur && { ...cur, error: '', file: { dataUrl: reader.result as string, sizeKb: Math.max(1, Math.ceil(file.size / 1024)), name: file.name } });
                reader.readAsDataURL(file);
              }} />
              <div className="flex items-center gap-3">
                <LiquidButton size="sm" variant="secondary" disabled={mediaReplace.busy} onClick={() => replaceInputRef.current?.click()}>{isId ? 'Pilih Gambar Baru' : 'Choose New Image'}</LiquidButton>
                <span className="text-xs text-[#586B5E] dark:text-[#A1B3A6] truncate">{mediaReplace.file ? `${mediaReplace.file.name} · ${mediaReplace.file.sizeKb} KB` : (isId ? 'Belum ada berkas' : 'No file chosen')}</span>
              </div>
              {mediaReplace.file && (
                <>
                  <p className="text-xs font-semibold">{isId ? 'Pratinjau' : 'Preview'}</p>
                  <img src={mediaReplace.file.dataUrl} alt="" className="w-full max-h-40 object-contain rounded-xl bg-[#FAF8F2] dark:bg-[#111914]" />
                </>
              )}
              <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Alamat gambar tetap sama, jadi resep yang memakainya tetap tersambung. Gambar lama tetap dipakai bila penggantian gagal.' : 'The image address stays the same, so recipes using it stay linked. The old image stays if the replacement fails.'}</p>
              {mediaReplace.error && <p className="text-xs text-[#C65243]" role="alert">{mediaReplace.error}</p>}
              <div className="flex justify-end gap-2">
                <LiquidButton variant="ghost" disabled={mediaReplace.busy} onClick={() => setMediaReplace(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
                <LiquidButton variant="primary" disabled={!mediaReplace.file || mediaReplace.busy} onClick={async () => {
                  if (!mediaReplace.file || !onReplaceMedia) return;
                  setMediaReplace({ ...mediaReplace, busy: true, error: '' });
                  const ok = await onReplaceMedia(mediaReplace.item, mediaReplace.file.dataUrl, mediaReplace.file.sizeKb);
                  if (ok) { setMediaReplace(null); onToast('success', isId ? 'Gambar diganti' : 'Image replaced'); }
                  else setMediaReplace((cur) => cur && { ...cur, busy: false, error: isId ? 'Gambar gagal diganti. Gambar lama tetap dipakai.' : 'The image was not replaced. The old image is still used.' });
                }}>{mediaReplace.busy ? (isId ? 'Mengganti…' : 'Replacing…') : (isId ? 'Ganti Gambar' : 'Replace Image')}</LiquidButton>
              </div>
            </div>
          );
        })()}
      </ModalShell>

      <ModalShell open={!!mediaRename} onClose={() => setMediaRename(null)} maxWidth="max-w-sm" title={isId ? 'Edit Nama Media' : 'Rename Media'}>
        {mediaRename && (
          <div className="p-6 space-y-3">
            <label className="block text-xs font-semibold">
              {isId ? 'Nama Media' : 'Media Name'}
              <input type="text" value={mediaRename.title} maxLength={120}
                onChange={(e) => setMediaRename({ ...mediaRename, title: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <LiquidButton variant="ghost" onClick={() => setMediaRename(null)}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
              <LiquidButton variant="primary" disabled={!mediaRename.title.trim()} onClick={() => {
                if (onRenameMedia) onRenameMedia(mediaRename.item, mediaRename.title.trim());
                else onSaveMediaLibrary(mediaLibrary.map((x) => (x.id === mediaRename.item.id ? { ...x, title: mediaRename.title.trim() } : x)));
                setMediaRename(null);
              }}>{isId ? 'Simpan' : 'Save'}</LiquidButton>
            </div>
          </div>
        )}
      </ModalShell>

      <ConfirmDialog
        open={!!mediaDeleteTarget}
        title={isId ? 'Hapus media?' : 'Delete media?'}
        description={isId ? `"${mediaDeleteTarget?.title}" akan dihapus permanen dari penyimpanan.` : `"${mediaDeleteTarget?.title}" will be permanently deleted from storage.`}
        confirmLabel={isId ? 'Hapus' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setMediaDeleteTarget(null)}
        onConfirm={() => {
          if (mediaDeleteTarget && !usedMediaUrls.has(mediaDeleteTarget.url)) {
            onSaveMediaLibrary(mediaLibrary.filter((x) => x.id !== mediaDeleteTarget.id));
            onToast('info', isId ? 'Media dihapus' : 'Media deleted');
          }
          setMediaDeleteTarget(null);
        }}
      />

      <ModalShell open={!!auditDetail} onClose={() => setAuditDetail(null)} maxWidth="max-w-md" title={isId ? 'Detail Aktivitas' : 'Activity Detail'}>
        {auditDetail && (() => {
          const [obj, reason] = auditDetail.target.split(' — ');
          const ids = auditDetail.target.match(UUID_RE) ?? [];
          return (
            <div className="p-6 space-y-3 text-sm">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Tindakan' : 'Action'}</dt><dd className="font-semibold">{auditActionLabel(auditDetail.action, isId)}</dd>
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Pelaku' : 'Actor'}</dt><dd>{auditDetail.actorName || '—'}</dd>
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Waktu' : 'Time'}</dt><dd className="tabular-nums">{fmt24(auditDetail.timestamp)}</dd>
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Objek terkait' : 'Related object'}</dt><dd className="break-words">{shortTarget(obj) || '—'}</dd>
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'ID objek' : 'Object ID'}</dt><dd className="font-mono break-all">{ids.length ? ids.join(', ') : '—'}</dd>
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Alasan' : 'Reason'}</dt><dd className="break-words">{reason || (isId ? 'Tidak tercatat' : 'Not recorded')}</dd>
                <dt className="text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Sebelum/sesudah' : 'Before/after'}</dt><dd>{isId ? 'Tidak tersedia' : 'Not available'}</dd>
              </dl>
              <div className="flex justify-end"><LiquidButton variant="ghost" onClick={() => setAuditDetail(null)}>{isId ? 'Tutup' : 'Close'}</LiquidButton></div>
            </div>
          );
        })()}
      </ModalShell>

      <ConfirmDialog
        open={autoApproveConfirm !== null}
        title={autoApproveConfirm ? (isId ? 'Nyalakan persetujuan otomatis?' : 'Turn on automatic approval?') : (isId ? 'Kembali ke persetujuan manual?' : 'Return to manual approval?')}
        description={autoApproveConfirm
          ? (isId ? 'Anggota baru yang memenuhi persyaratan pendaftaran langsung mendapat akses. Verifikasi email tetap wajib dan antrean lama tidak disetujui otomatis. Perubahan berlaku setelah Simpan Perubahan.' : 'New members who meet the requirements get access immediately. Email verification is still required and the existing queue is not approved automatically. Applies after Save Changes.')
          : (isId ? 'Pendaftaran baru akan menunggu persetujuan Pemilik. Berlaku setelah Simpan Perubahan.' : 'New registrations will wait for Owner approval. Applies after Save Changes.')}
        confirmLabel={isId ? 'Lanjutkan' : 'Continue'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        onCancel={() => setAutoApproveConfirm(null)}
        onConfirm={() => { if (autoApproveConfirm !== null) setSettingsDraft({ ...settingsDraft, autoApprove: autoApproveConfirm }); setAutoApproveConfirm(null); }}
      />

      <ConfirmDialog
        open={!!ingDeleteTarget}
        title={isId ? 'Arsipkan Bahan?' : 'Archive Ingredient?'}
        description={
          isId
            ? `"${ingDeleteTarget?.nameId}" disembunyikan dari Master Bahan. ID-nya tetap tersimpan dan tidak dihapus.`
            : `"${ingDeleteTarget?.nameEn}" is hidden from the Ingredient Master. Its ID is kept, not deleted.`
        }
        confirmLabel={isId ? 'Arsipkan' : 'Archive'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setIngDeleteTarget(null)}
        onConfirm={() => {
          if (ingDeleteTarget && (ingredientUsage.get(ingDeleteTarget.id) ?? 0) === 0) {
            onSaveIngredients(ingredients.filter((x) => x.id !== ingDeleteTarget.id));
            onToast('info', isId ? `${ingDeleteTarget.nameId} diarsipkan` : `Archived ${ingDeleteTarget.nameEn}`);
          }
          setIngDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={pendingPolicyConfirm !== null}
        title={isId ? 'Ubah Kebijakan Publikasi Komunitas?' : 'Switch Community Publication Policy?'}
        description={
          pendingPolicyConfirm === false
            ? isId
              ? 'Kiriman baru di masa mendatang akan langsung terbit. Resep dan Cooksnap yang saat ini masih menunggu review tetap di antrean hingga disetujui secara manual.'
              : 'Future submissions will publish directly. Any currently pending recipes and Cooksnaps will remain in queue until manually reviewed.'
            : isId
              ? 'Semua kiriman komunitas baru akan memerlukan persetujuan pemilik terlebih dahulu.'
              : 'All new community submissions will require manual owner approval before appearing publicly.'
        }
        confirmLabel={isId ? 'Ubah Kebijakan' : 'Confirm Policy'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        onCancel={() => setPendingPolicyConfirm(null)}
        onConfirm={() => {
          if (pendingPolicyConfirm !== null) {
            onSaveOwnerSettings({
              ...ownerSettings,
              communityPublishMode: pendingPolicyConfirm ? 'moderation' : 'direct',
            });
            onToast(
              'info',
              pendingPolicyConfirm
                ? isId
                  ? 'Moderasi Manual Aktif'
                  : 'Manual Moderation Active'
                : isId
                  ? 'Kebijakan Terbit Langsung Aktif'
                  : 'Direct Publication Policy Active',
              isId
                ? 'Antrean yang menunggu tinjauan tetap aman dan tidak terbit otomatis.'
                : 'Existing pending posts and recipes remain in queue until manually reviewed.'
            );
          }
          setPendingPolicyConfirm(null);
        }}
      />
    </div>
  );
};
