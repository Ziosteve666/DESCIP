import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, Globe, HeartHandshake, LogOut, Moon, Shield, Sun, User as UserIcon } from 'lucide-react';
import { AuthGate } from './components/modules/AuthGate';
import { CommunityPage } from './components/modules/CommunityPage';
import { CompleteMyTableModal } from './components/modules/CompleteMyTableModal';
import { CookingModeOverlay } from './components/modules/CookingModeOverlay';
import { ExplorePage } from './components/modules/ExplorePage';
import { HomePage } from './components/modules/HomePage';
import { MyKitchenPage } from './components/modules/MyKitchenPage';
// QA04 / QA-039: the Owner panel (largest module) loads only when an Owner opens it.
const CommunityCenter = React.lazy(() =>
  import('./components/modules/CommunityCenter').then((m) => ({ default: m.CommunityCenter }))
);
const OwnerControlPanel = React.lazy(() =>
  import('./components/modules/OwnerControlPanel').then((m) => ({ default: m.OwnerControlPanel }))
);
import { PlannerAndShoppingPage } from './components/modules/PlannerAndShoppingPage';
import { ProfileAndTastePage } from './components/modules/ProfileAndTastePage';
import { RecipeDetailModal } from './components/modules/RecipeDetailModal';
import { RecipeStudioPage } from './components/modules/RecipeStudioPage';
import { playGentleTimerChime } from './components/ui/CulinaryAnimations';
import { computeRemainingSeconds, FloatingTimerDock } from './components/ui/FloatingTimerDock';
import { DescipLogo, UserAvatarBadge } from './components/ui/IngredientIllustration';
import { LiquidNavbar } from './components/ui/LiquidNavbar';
import { RebootEpoch, ToastContainer } from './components/ui/MotionPrimitives';
import { UserAllergensContext } from './context/UserAllergensContext';
import { CatalogStatusContext, type CatalogStatus } from './context/CatalogStatusContext';
import { normalizeAllergenList } from './data/allergens';
import { MEDIA_LIBRARY_ASSETS, mergeShoppingItems,
  regeneratePlanShopping, transferPurchasedToPantry } from './data/recipes';
import { tDict } from './i18n/translations';
import { AIRouter } from './services/aiRouter';
import { composeMenu } from './services/menuHarmony';
import { AIRouteDecision } from './services/contracts';
import { CategoriesCuisinesConfig, StorageAdapter, scrubLegacyPasswordHashes } from './services/storageAdapter';
import { fetchOfficialCatalogAndManifest, verifyManifestAssetsOnDisk } from './services/catalogService';
import { useAppSession } from './services/auth/useAppSession';
import { createCatalogLibrary, setCatalogImageResolver, setMediaImageResolver, type CatalogLibrary } from './services/connected/catalogLibrary';
import { createCatalogPhotoStore, makeThumbnail } from './services/connected/catalogPhotoStore';
import { setCatalogPhotoSync } from './services/connected/catalogPhotoSync';
import { applyCatalogEdits, createSharedSync, type CatalogEdit, type SharedSync } from './services/connected/sharedSync';
import type { ConnectedResult } from './services/connected/verifiedBearer';
import { loadOwnerMembers, setMemberStatus } from './services/connected/ownerMembers';
import { readOwnerAnalytics, type OwnerAnalytics } from './services/ownerAnalytics';
import { setTaxonomyLabels } from './data/catalogLabels';
import { downloadAuditV2 } from './services/connected/auditPackage';
import { createWorkspaceSync, type SyncDomain } from './services/connected/workspaceSync';
import type { AuthGateNotice } from './components/modules/AuthGate';
import type { AppStartup } from './services/runtimeMode';
import {
  ActiveTimer,
  AIFeatureKey,
  AIUsageLogEntry,
  AuditLogEntry,
  CatalogImageCheckpoint,
  CommunityPost,
  DiskImageProbeResult,
  ImageManifestData,
  IngredientMasterItem,
  Language,
  MainNavTab,
  MealPlanEntry,
  MediaAssetItem,
  MembershipStatus,
  OfficialCatalogData,
  OfficialCatalogReviewStatus,
  OwnerSystemSettings,
  PantryItem,
  Recipe,
  ShoppingListItem,
  SubView,
  TasteProfile,
  ThemeMode,
  ToastMessage,
  UnitSystem,
  UserAccount,
} from './types/domain';

const FAIL_CLOSED_STARTUP: AppStartup = { kind: 'unavailable' };

/** Server-verified account shell for connected builds; role/status always come from the session. */
function buildConnectedAccount(
  stored: UserAccount | undefined,
  uid: string,
  role: UserAccount['role'],
  email: string,
  language: Language,
  theme: ThemeMode
): UserAccount {
  const localPart = email.split('@')[0] || '';
  return {
    id: uid,
    name: stored?.name || localPart || (role === 'owner' ? 'Owner' : 'Anggota'),
    email: email || stored?.email || '',
    passwordHash: '',
    role,
    status: 'approved',
    avatarId: stored?.avatarId || 'av_herb',
    avatarUrl: stored?.avatarUrl,
    bio: stored?.bio ?? '',
    location: stored?.location ?? '',
    joinedAt: stored?.joinedAt || new Date().toISOString(),
    followersCount: stored?.followersCount ?? 0,
    followingIds: stored?.followingIds ?? [],
    privacy: stored?.privacy ?? { showProfileInCommunity: true, allowFollowers: true },
    notifications: stored?.notifications ?? { communityReplies: true, mealReminders: true, ownerAnnouncements: true },
    preferences: stored?.preferences ?? { language, theme, unitSystem: 'metric' },
  };
}

/**
 * Shared data backend (hosted migrations 20261219104006..20261219105258). Connected builds turn it
 * on with VITE_DESCIP_SHARED_BACKEND=true.
 */
const SHARED_BACKEND = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DESCIP_SHARED_BACKEND === 'true';



/** A main tab: hidden tabs stay mounted; the shown one replays the Page Reboot unfold. */
function TabPane({ active, epoch, children }: { active: boolean; epoch: number; children: React.ReactNode }) {
  return (
    <div className={active ? 'block dk-reboot' : 'hidden'}>
      <RebootEpoch.Provider value={epoch}>{children}</RebootEpoch.Provider>
    </div>
  );
}

export default function App({ startup = FAIL_CLOSED_STARTUP }: { startup?: AppStartup }) {
  // Real auth session (connected builds) or the original local prototype (demo mode)
  const session = useAppSession(startup);
  // QA07-R01 CP04-E: blank password values left in this browser by the old prototype or the QA06 profile bug (once per load).
  useEffect(() => { scrubLegacyPasswordHashes(); }, []);
  const connected = session.view.kind !== 'demo';
  const connectedScope = session.view.kind === 'approved' ? session.view.scope : null;

  // Global Shared Stores
  const [users, setUsers] = useState<UserAccount[]>(() => StorageAdapter.getUsers());
  const [sessionUserId, setSessionUserId] = useState<string | null>(() => StorageAdapter.getSessionUserId());
  const [blockedUser, setBlockedUser] = useState<UserAccount | null>(null);

  const [officialRecipes, setOfficialRecipes] = useState<Recipe[]>(() => StorageAdapter.getOfficialRecipes());
  const [publishedCommunityRecipes, setPublishedCommunityRecipes] = useState<Recipe[]>(() =>
    StorageAdapter.getPublishedCommunityRecipes()
  );
  const [ingredientsMaster, setIngredientsMaster] = useState<IngredientMasterItem[]>(() =>
    StorageAdapter.getIngredientsMaster()
  );
  const [categoriesConfig, setCategoriesConfig] = useState<CategoriesCuisinesConfig>(() =>
    StorageAdapter.getCategoriesConfig()
  );
  const [mediaLibrary, setMediaLibrary] = useState<MediaAssetItem[]>(() => StorageAdapter.getMediaLibrary());
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>(() => StorageAdapter.getCommunityPosts());
  const [ownerSettings, setOwnerSettings] = useState<OwnerSystemSettings>(() => StorageAdapter.getOwnerSettings());
  const [aiUsageLogs, setAiUsageLogs] = useState<AIUsageLogEntry[]>(() => StorageAdapter.getAIUsageLogs());
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => StorageAdapter.getAuditLogs());
  const [officialCatalog, setOfficialCatalog] = useState<OfficialCatalogData | null>(null);
  const [imageManifest, setImageManifest] = useState<ImageManifestData | null>(null);
  const [catalogDiskProbes, setCatalogDiskProbes] = useState<Record<string, DiskImageProbeResult>>({});
  const [catalogCheckpoints, setCatalogCheckpoints] = useState<Record<string, CatalogImageCheckpoint>>(() =>
    StorageAdapter.getCatalogCheckpoints()
  );

  // Load 1,000-recipe Official Catalog V1 & verify actual image files on disk (strictly kept as draft in Owner panel)
  useEffect(() => {
    // The 1,000-entry draft catalog only exists for the local demo build; production never serves it.
    if (!StorageAdapter.isDemoWorkspace()) return;
    let active = true;
    fetchOfficialCatalogAndManifest()
      .then(({ catalog, manifest, diskProbes }) => {
        if (!active) return;
        setOfficialCatalog(catalog);
        setImageManifest(manifest);
        setCatalogDiskProbes(diskProbes);
      })
      .catch(() => {
        // Ignore if catalog files unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  // Guest UI state before login
  const [guestLang, setGuestLang] = useState<Language>('id');
  const [guestTheme, setGuestTheme] = useState<ThemeMode>('light');

  const currentUser = useMemo(() => {
    if (connected) {
      if (!connectedScope) return null;
      const found = users.find((u) => u.id === connectedScope.uid);
      // Role and membership are decided by the server session, never by local data.
      return found ? { ...found, role: connectedScope.role, status: 'approved' as const } : null;
    }
    return users.find((u) => u.id === sessionUserId && u.status === 'approved') || null;
  }, [users, sessionUserId, connected, connectedScope]);

  // Connected builds: bind the local workspace store to the verified account and reload it
  const connectedScopeKey = connectedScope ? `${connectedScope.uid}:${connectedScope.role}:${connectedScope.epoch}` : null;
  useEffect(() => {
    if (!connected) return;
    StorageAdapter.setConnectedScope(connectedScope ? connectedScope.uid : null);
    if (connectedScope) {
      const stored = StorageAdapter.getUsers().find((u) => u.id === connectedScope.uid);
      const self = buildConnectedAccount(stored, connectedScope.uid, connectedScope.role, session.email, guestLang, guestTheme);
      StorageAdapter.saveUsers([self]);
      setUsers([self]);
    } else {
      setUsers([]);
    }
    setOfficialRecipes(StorageAdapter.getOfficialRecipes());
    setPublishedCommunityRecipes(StorageAdapter.getPublishedCommunityRecipes());
    setIngredientsMaster(StorageAdapter.getIngredientsMaster());
    setCategoriesConfig(StorageAdapter.getCategoriesConfig());
    setMediaLibrary(StorageAdapter.getMediaLibrary());
    setCommunityPosts(StorageAdapter.getCommunityPosts());
    setOwnerSettings(StorageAdapter.getOwnerSettings());
    setAiUsageLogs(StorageAdapter.getAIUsageLogs());
    setAuditLogs(StorageAdapter.getAuditLogs());
    setCatalogCheckpoints(StorageAdapter.getCatalogCheckpoints());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, connectedScopeKey]);

  const lang: Language = currentUser?.preferences.language ?? guestLang;
  const langRef = useRef(lang);
  langRef.current = lang;
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const theme: ThemeMode = currentUser?.preferences.theme ?? guestTheme;
  const t = tDict(lang);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  // Per-User Isolated Workspace State
  const [personalRecipes, setPersonalRecipes] = useState<Recipe[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [mealPlan, setMealPlan] = useState<MealPlanEntry[]>([]);
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>([]);
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() =>
    StorageAdapter.getUserTasteProfile('default')
  );
  const [timers, setTimers] = useState<ActiveTimer[]>([]);

  // Load isolated per-user data on login/switch; clear it from memory on sign-out
  useEffect(() => {
    if (!currentUser) {
      setPersonalRecipes([]);
      setSavedIds([]);
      setFavoriteIds([]);
      setPantry([]);
      setMealPlan([]);
      setShoppingList([]);
      setTimers([]);
      return;
    }
    setPersonalRecipes(StorageAdapter.getUserPersonalRecipes(currentUser.id));
    setSavedIds(StorageAdapter.getUserSavedRecipeIds(currentUser.id));
    setFavoriteIds(StorageAdapter.getUserFavoriteRecipeIds(currentUser.id));
    setPantry(StorageAdapter.getUserPantry(currentUser.id));
    setMealPlan(StorageAdapter.getUserMealPlan(currentUser.id));
    setShoppingList(StorageAdapter.getUserShoppingList(currentUser.id));
    setTasteProfile(StorageAdapter.getUserTasteProfile(currentUser.id));
    setTimers(StorageAdapter.getUserTimers(currentUser.id));
  }, [currentUser?.id]);

  // Connected builds: hydrate the verified account's private stores from Supabase, then mirror changes back
  const syncIssueAt = useRef<Record<string, number>>({});
  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    const runtime = session.runtime;
    if (!connected || !connectedScope || !runtime || currentUserId !== connectedScope.uid) return;
    const scope = connectedScope;
    const uid = scope.uid;
    let live = true;
    const domainLabel = (d: SyncDomain) =>
      (langRef.current === 'id'
        ? { pantry: 'Dapur Saya', planner: 'Rencana Makan', shopping: 'Daftar Belanja', favorites: 'Favorit', personalRecipes: 'Studio Resep', profile: 'Profil', saved: 'Tersimpan', taste: 'Profil Rasa' }
        : { pantry: 'My Kitchen', planner: 'Meal Plan', shopping: 'Shopping List', favorites: 'Favorites', personalRecipes: 'Recipe Studio', profile: 'Profile', saved: 'Saved', taste: 'Taste Profile' })[d];
    const sync = createWorkspaceSync({
      runtime,
      scope,
      fetch: (url, init) => fetch(url, init),
      savedAndTaste: true,
      socialProfile: SHARED_BACKEND,
      onIssue: (domain, code) => {
        if (!live || code === 'aborted' || code === 'session_changed') return;
        if (code === 'limit_reached') {
          pushToastRef.current('warning', langRef.current === 'id' ? 'Batas resep pribadi Anda telah tercapai.' : 'You have reached your personal recipe limit.');
          return;
        }
        const now = Date.now();
        if ((syncIssueAt.current[domain] ?? 0) > now - 10000) return;
        syncIssueAt.current[domain] = now;
        pushToastRef.current(
          'warning',
          langRef.current === 'id'
            ? `${domainLabel(domain)}: ${code === 'conflict' ? 'data berubah di perangkat lain' : 'belum tersimpan ke server'}`
            : `${domainLabel(domain)}: ${code === 'conflict' ? 'changed on another device' : 'not saved to the server yet'}`,
          langRef.current === 'id' ? 'Perubahan tetap tersimpan di perangkat ini.' : 'Your changes are still kept on this device.'
        );
      },
      onRecipeId: (localId, serverId) => {
        if (!live) return;
        setPersonalRecipes((prev) => {
          const next = prev.map((r) => (r.id === localId ? { ...r, id: serverId } : r));
          StorageAdapter.withoutMirror(() => StorageAdapter.saveUserPersonalRecipes(uid, next));
          return next;
        });
      },
    });
    void sync
      .hydrate({ personalRecipes: StorageAdapter.getUserPersonalRecipes(uid), mealPlan: StorageAdapter.getUserMealPlan(uid) })
      .then(({ data, failed }) => {
        if (!live) return;
        StorageAdapter.withoutMirror(() => {
          if (data.pantry) { setPantry(data.pantry); StorageAdapter.saveUserPantry(uid, data.pantry); }
          if (data.mealPlan) { setMealPlan(data.mealPlan); StorageAdapter.saveUserMealPlan(uid, data.mealPlan); }
          if (data.shoppingList) { setShoppingList(data.shoppingList); StorageAdapter.saveUserShoppingList(uid, data.shoppingList); }
          if (data.favoriteIds) { setFavoriteIds(data.favoriteIds); StorageAdapter.saveUserFavoriteRecipeIds(uid, data.favoriteIds); }
          if (data.savedIds) { setSavedIds(data.savedIds); StorageAdapter.saveUserSavedRecipeIds(uid, data.savedIds); }
          if (data.tasteProfile) { setTasteProfile(data.tasteProfile); StorageAdapter.saveUserTasteProfile(uid, data.tasteProfile); }
          if (data.personalRecipes) { setPersonalRecipes(data.personalRecipes); StorageAdapter.saveUserPersonalRecipes(uid, data.personalRecipes); }
          if (data.profile) {
            const profile = data.profile;
            setUsers((prev) => {
              const next = prev.map((u) =>
                u.id === uid
                  ? {
                      ...u, name: profile.name || u.name, bio: profile.bio, location: profile.location, avatarId: profile.avatarId, preferences: profile.preferences,
                      ...(profile.privacy ? { privacy: profile.privacy } : {}),
                      ...(profile.notifications ? { notifications: profile.notifications } : {}),
                    }
                  : u
              );
              StorageAdapter.saveUsers(next);
              return next;
            });
          }
        });
        StorageAdapter.setRemoteMirror(uid, {
          pantry: sync.pushPantry,
          mealPlan: sync.pushMealPlan,
          shopping: sync.pushShopping,
          favorites: sync.pushFavorites,
          saved: sync.pushSaved,
          taste: sync.pushTaste,
          personalRecipes: sync.pushPersonalRecipes,
          profile: sync.pushProfile,
        });
        if (data.personalRecipes?.some((r) => !/^[0-9a-f-]{36}$/.test(r.id))) sync.pushPersonalRecipes(data.personalRecipes);
        if (failed.length) {
          pushToastRef.current('warning', 'Sebagian data belum bisa dimuat', failed.map(domainLabel).join(', '));
        }
      });
    return () => {
      live = false;
      StorageAdapter.setRemoteMirror(null, null);
      sync.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, connectedScopeKey, session.runtime, currentUserId]);

  // Connected builds: the 540 released recipes for approved members (memory only, private photos)
  const catalogRef = useRef<CatalogLibrary | null>(null);
  const catalogBaseRef = useRef<Recipe[]>([]);
  const catalogEditsRef = useRef<CatalogEdit[]>([]);
  const ingredientMapRef = useRef<Map<string, string[]> | null>(null);
  const ingredientsMasterRef = useRef(ingredientsMaster);
  ingredientsMasterRef.current = ingredientsMaster;
  const withIngredientIds = (r: Recipe): Recipe => {
    const ids = ingredientMapRef.current?.get(r.id);
    const byId = new Map(ingredientsMasterRef.current.map((m) => [m.id, m]));
    // Light-index lines carry only the Ingredient ID: show the Ingredient Master name until the detail loads.
    const named = (ing: Recipe['ingredients'][number]) => {
      if (!ing.ingredientId || ing.nameId !== ing.ingredientId) return ing;
      const m = byId.get(ing.ingredientId);
      return m ? { ...ing, nameId: m.nameId, nameEn: m.nameEn } : ing;
    };
    if (r.ingredients.length === 0) return r;
    return { ...r, ingredients: r.ingredients.map((ing, i) => named(!ids?.[i] ? ing : { ...ing, ingredientId: ids[i] })) };
  };
  const publishCatalog = () =>
    setOfficialRecipes(applyCatalogEdits(catalogBaseRef.current.map(withIngredientIds), catalogEditsRef.current));
  // QA07: catalogue load state (loading / ready / error) with a bounded, user-started retry.
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>('ready');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const catalogStatusValue = useMemo(() => ({ status: catalogStatus, retry: () => setCatalogAttempt((n) => n + 1) }), [catalogStatus]);
  useEffect(() => {
    if (catalogBaseRef.current.length) publishCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ingredientsMaster]);
  useEffect(() => {
    const transport = session.runtime?.releasedCatalogTransport;
    if (!connected || !connectedScope || !transport) { setCatalogStatus('ready'); return; }
    setCatalogStatus('loading');
    const runtime = session.runtime!;
    const storeLife = new AbortController();
    const scope = connectedScope;
    const store = SHARED_BACKEND
      ? createCatalogPhotoStore({
          runtime, scope, signal: storeLife.signal, fetch: (url, init) => fetch(url, init),
          cache: typeof window !== 'undefined' ? window.sessionStorage : null,
        })
      : null;
    const lib = createCatalogLibrary(transport, connectedScope, {
      create: (blob) => URL.createObjectURL(blob),
      revoke: (url) => URL.revokeObjectURL(url),
    }, store);
    // Owner only: copy the released photos (+ in-browser thumbnails) into the private bucket.
    if (store && scope.role === 'owner') {
      const ids = () => catalogBaseRef.current.map((r) => r.id);
      const present = async (list: string[], size: 'thumb' | 'full') => {
        const have = new Set<string>();
        for (let i = 0; i < list.length; i += 100) {
          const got = await store.sign(list.slice(i, i + 100), size);
          got?.forEach((_, id) => have.add(id));
        }
        return have;
      };
      setCatalogPhotoSync({
        // QA07: count files that really exist (Storage list), limited to the loaded catalogue ids.
        count: async () => {
          const listed = store.listStored ? await store.listStored('full') : null;
          if (listed === null) return (await present(ids(), 'full')).size;
          return ids().filter((id) => listed.has(id)).length;
        },
        run: async (onProgress) => {
          const all = ids();
          const full = await present(all, 'full'), thumb = await present(all, 'thumb');
          const todo = all.filter((id) => !full.has(id) || !thumb.has(id));
          const p = { done: all.length - todo.length, total: all.length, failed: 0 };
          onProgress({ ...p });
          let next = 0;
          const worker = async () => {
            while (next < todo.length && !storeLife.signal.aborted) {
              const id = todo[next++];
              let ok = false;
              const img = await transport.readImage(scope, id, storeLife.signal);
              if (img.ok) {
                const a = full.has(id) ? { ok: true } : await store.upload(id, 'full', img.value);
                const t = thumb.has(id) ? null : await makeThumbnail(img.value);
                const b = thumb.has(id) ? { ok: true } : t ? await store.upload(id, 'thumb', t) : { ok: false };
                ok = a.ok && b.ok;
              }
              if (ok) p.done++; else p.failed++;
              onProgress({ ...p });
            }
          };
          await Promise.all([worker(), worker(), worker()]);
          return { ...p };
        },
      });
    }
    catalogRef.current = lib;
    setCatalogImageResolver(lib.resolveImage);
    catalogBaseRef.current = [];
    let catalogLive = true;
    void lib.loadAll((rows) => {
      catalogBaseRef.current = [...catalogBaseRef.current, ...rows];
      publishCatalog();
    }).then((result) => {
      if (catalogLive) setCatalogStatus(result === 'ok' ? 'ready' : 'error');
    });
    return () => {
      catalogLive = false;
      setCatalogImageResolver(null);
      setCatalogPhotoSync(null);
      storeLife.abort();
      catalogRef.current = null;
      catalogBaseRef.current = [];
      lib.dispose();
      setOfficialRecipes([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, connectedScopeKey, session.runtime, catalogAttempt]);

  // Connected builds: Owner membership queue from the server (ids + status only)
  const isConnectedOwner = connected && connectedScope?.role === 'owner';
  const [ownerMembers, setOwnerMembers] = useState<UserAccount[]>([]);
  const reloadOwnerMembers = () => {
    const runtime = session.runtime;
    if (!isConnectedOwner || !runtime || !connectedScope) return;
    void loadOwnerMembers(runtime, connectedScope, new AbortController().signal).then((rows) => {
      if (rows) setOwnerMembers(rows);
    });
  };
  useEffect(() => {
    setOwnerMembers([]);
    reloadOwnerMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnectedOwner, connectedScopeKey, session.runtime]);
  const ownerVisibleUsers = isConnectedOwner ? [...users, ...ownerMembers.filter((m) => !users.some((u) => u.id === m.id))] : users;

  // Connected builds: shared data (settings, catalog edits, Ingredient Master, Community, Media, Owner logs) on Supabase
  const sharedRef = useRef<SharedSync | null>(null);
  const [ownerAnalytics, setOwnerAnalytics] = useState<OwnerAnalytics | null>(null);
  const refreshPosts = async (sh: SharedSync) => {
    const posts = await sh.loadPosts();
    if (posts && sharedRef.current === sh) { setCommunityPosts(posts); StorageAdapter.saveCommunityPosts(posts); }
  };
  const refreshCommunityRecipes = async (sh: SharedSync) => {
    const list = await sh.loadCommunityRecipes();
    if (list && sharedRef.current === sh) { setPublishedCommunityRecipes(list); StorageAdapter.savePublishedCommunityRecipes(list); }
  };
  const refreshAudit = async (sh: SharedSync) => {
    if (connectedScope?.role !== 'owner') return;
    const [audit, ai, analytics] = await Promise.all([sh.loadAudit(), sh.loadAi(), sh.analytics()]);
    if (sharedRef.current !== sh) return;
    if (audit) setAuditLogs(audit);
    if (ai) setAiUsageLogs(ai);
    if (analytics.ok) setOwnerAnalytics(readOwnerAnalytics(analytics.value));
  };
  const refreshIngredients = async (sh: SharedSync) => {
    const items = await sh.loadIngredients();
    if (items && items.length && sharedRef.current === sh) { setIngredientsMaster(items); StorageAdapter.saveIngredientsMaster(items); }
    await refreshAudit(sh);
  };
  const refreshMedia = async (sh: SharedSync) => {
    const items = await sh.loadMediaLibrary();
    if (items && sharedRef.current === sh) { setMediaLibrary(items); StorageAdapter.saveMediaLibrary(items); }
    await refreshAudit(sh);
  };
  const refreshCatalogEdits = async (sh: SharedSync) => {
    if (sharedRef.current !== sh) return;
    catalogEditsRef.current = sh.edits();
    publishCatalog();
    await refreshAudit(sh);
  };
  /** Server write for a change the original handler already applied locally; the server copy then replaces it. */
  const sharedCall = (label: string, run: (sh: SharedSync) => Promise<ConnectedResult<unknown> | { ok: true }>, after?: (sh: SharedSync) => Promise<void>) => {
    const sh = sharedRef.current;
    if (!sh) return;
    void run(sh).then(async (res) => {
      if (!res.ok) {
        const code = (res as { code: string }).code;
        if (code !== 'aborted' && code !== 'session_changed') {
          pushToastRef.current(
            'warning',
            langRef.current === 'id'
              ? `${label}: ${code === 'conflict' ? 'data berubah di perangkat lain' : code === 'forbidden' ? 'tidak diizinkan' : code === 'invalid_input' ? 'data tidak valid atau melebihi batas' : 'belum tersimpan ke server'}`
              : `${label}: ${code === 'conflict' ? 'changed on another device' : code === 'forbidden' ? 'not allowed' : code === 'invalid_input' ? 'invalid data or over the limit' : 'not saved to the server yet'}`
          );
        }
      }
      if (after) await after(sh);
    });
  };
  useEffect(() => {
    const runtime = session.runtime;
    if (!SHARED_BACKEND || !connected || !connectedScope || !runtime || currentUserId !== connectedScope.uid) return;
    const sh = createSharedSync({
      runtime,
      scope: connectedScope,
      isOwner: connectedScope.role === 'owner',
      fetch: (url, init) => fetch(url, init),
      builtInPhotos: MEDIA_LIBRARY_ASSETS,
    });
    sharedRef.current = sh;
    setMediaImageResolver(sh.resolveMedia);
    StorageAdapter.setAiLogMirror((entry) => void sh.logAi(entry));
    void sh.hydrate().then((data) => {
      if (sharedRef.current !== sh) return;
      // No settings row means the Owner never saved: original defaults, AI OFF.
      // QA07-R01: the server now supports automatic approval (default OFF), so the stored value is shown as is.
      const settings = { ...StorageAdapter.getOwnerSettings(), ...(data.ownerSettings?.body ?? {}) };
      if (!data.ownerSettings) settings.aiEnabled = false;
      setOwnerSettings(settings);
      StorageAdapter.saveOwnerSettings(settings);
      if (data.categories) { setCategoriesConfig(data.categories.body); StorageAdapter.saveCategoriesConfig(data.categories.body); }
      if (data.checkpoints) { setCatalogCheckpoints(data.checkpoints.body); StorageAdapter.saveCatalogCheckpoints(data.checkpoints.body); }
      if (data.ingredients && data.ingredients.length) { setIngredientsMaster(data.ingredients); StorageAdapter.saveIngredientsMaster(data.ingredients); }
      ingredientMapRef.current = data.ingredientMap;
      catalogEditsRef.current = data.catalogEdits;
      publishCatalog();
      if (data.posts) { setCommunityPosts(data.posts); StorageAdapter.saveCommunityPosts(data.posts); }
      if (data.communityRecipes) { setPublishedCommunityRecipes(data.communityRecipes); StorageAdapter.savePublishedCommunityRecipes(data.communityRecipes); }
      if (data.mediaLibrary) { setMediaLibrary(data.mediaLibrary); StorageAdapter.saveMediaLibrary(data.mediaLibrary); }
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      if (data.aiLogs) setAiUsageLogs(data.aiLogs);
      if (connectedScope.role === 'owner') void refreshAudit(sh);
    });
    void Promise.all([sh.loadFollowing(), sh.followerCount()]).then(([following, followers]) => {
      if (sharedRef.current !== sh || !following) return;
      setUsers((prev) => {
        const next = prev.map((u) => (u.id === connectedScope.uid ? { ...u, followingIds: following, followersCount: followers ?? u.followersCount } : u));
        StorageAdapter.saveUsers(next);
        return next;
      });
    });
    return () => {
      sharedRef.current = null;
      setMediaImageResolver(null);
      StorageAdapter.setAiLogMirror(null);
      ingredientMapRef.current = null;
      catalogEditsRef.current = [];
      setOwnerAnalytics(null);
      sh.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, connectedScopeKey, session.runtime, currentUserId]);

  // Navigation & Active Overlays
  const [activeTab, setActiveTab] = useState<MainNavTab>('home');
  const [subView, setSubView] = useState<SubView>('none');
  // Page Reboot: each tab replays its unfold once per entry. Tabs stay mounted (forms, pantry
  // selections and timers never reset); only the entered tab's epoch moves.
  const tabEpochs = useRef<Partial<Record<MainNavTab, number>>>({});
  useMemo(() => {
    tabEpochs.current[activeTab] = (tabEpochs.current[activeTab] ?? 0) + 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, subView]);
  const [plannerTab, setPlannerTab] = useState<'planner' | 'shopping'>('planner');
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const avatarMenuRef = useRef<HTMLDivElement>(null);

  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null);
  const [tableModalRecipe, setTableModalRecipe] = useState<Recipe | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [cookingSession, setCookingSession] = useState<{ recipe: Recipe; servings: number } | null>(null);
  const [cooksnapRequest, setCooksnapRequest] = useState<{ recipeId: string; nonce: number } | null>(null);

  // Connected builds: released recipe bodies load on demand when a catalogue card is opened
  useEffect(() => {
    const lib = catalogRef.current;
    if (!connected || !lib || !detailRecipe || detailRecipe.source !== 'official' || detailRecipe.steps.length > 0) return;
    let live = true;
    const base = catalogBaseRef.current.find((r) => r.id === detailRecipe.id) ?? detailRecipe;
    void lib.loadDetail(base).then((loadedFull) => {
      if (!live || !loadedFull) return;
      catalogBaseRef.current = catalogBaseRef.current.map((r) => (r.id === loadedFull.id ? loadedFull : r));
      const full = applyCatalogEdits([withIngredientIds(loadedFull)], catalogEditsRef.current.filter((e) => e.recipeId === loadedFull.id))[0] ?? loadedFull;
      setOfficialRecipes((prev) => prev.map((r) => (r.id === full.id ? full : r)));
      setDetailRecipe((cur) => (cur && cur.id === full.id ? full : cur));
    });
    return () => {
      live = false;
    };
  }, [connected, detailRecipe]);

  // Toast Notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = (type: ToastMessage['type'], title: string, description?: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3800);
  };
  const pushToastRef = useRef(pushToast);
  pushToastRef.current = pushToast;

  // Close avatar popover on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target as Node)) {
        setAvatarMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Poll timers to mark completed & alert user once
  useEffect(() => {
    if (!currentUser || timers.length === 0) return;
    const id = window.setInterval(() => {
      let changed = false;
      const next = timers.map((tm) => {
        if (tm.status === 'running' && computeRemainingSeconds(tm) === 0) {
          changed = true;
          playGentleTimerChime();
          pushToast('success', lang === 'id' ? `Timer selesai: ${tm.label}` : `Timer finished: ${tm.label}`);
          return { ...tm, status: 'completed' as const, startedAt: null, pausedRemainingSec: 0 };
        }
        return tm;
      });
      if (changed) {
        setTimers(next);
        StorageAdapter.saveUserTimers(currentUser.id, next);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timers, currentUser?.id, lang]);

  // Combined public + approved community recipes (strictly excludes draft/archived & other users' private recipes)
  const publicApprovedRecipes = useMemo(() => {
    const publishedOfficial = officialRecipes.filter((r) => r.status === 'published');
    const approvedCommunity = publishedCommunityRecipes.filter((r) => r.status === 'published');
    return [...publishedOfficial, ...approvedCommunity];
  }, [officialRecipes, publishedCommunityRecipes]);

  // All recipes visible to the active user (official + approved community + own personal)
  const userAllergens = useMemo(() => normalizeAllergenList(tasteProfile.knownAllergens), [tasteProfile.knownAllergens]);

  // QA04 (Owner 3B): side dishes for the open recipe, from the Complete My Table engine (allergy + diet gate included).
  const detailCompanions = useMemo(() => {
    if (!detailRecipe) return [];
    // QA07-R02: same deterministic engine as Lengkapi Hidangan (same country first, blockers excluded).
    const p = composeMenu(detailRecipe, publicApprovedRecipes, {
      style: 'daily', mode: 'same', userAllergens, dietPrefs: tasteProfile.dietaryPreferences,
      likedFlavors: tasteProfile.preferredFlavors, excludedIngredients: tasteProfile.dislikedIngredients,
    });
    return p.dishes.filter((d) => d.role !== 'main').map((d) => d.recipe).slice(0, 4);
  }, [detailRecipe, publicApprovedRecipes, userAllergens, tasteProfile.dietaryPreferences, tasteProfile.preferredFlavors, tasteProfile.dislikedIngredients]);

  // QA07-R01: one label source for Explore, Taste Profile, Import and the Owner panel. Registered during
  // render so every label read in this render already uses the saved labels.
  useMemo(() => setTaxonomyLabels(categoriesConfig.labels), [categoriesConfig.labels]);

  // QA03: Jelajah shows the categories and countries that the recipes really have (config order first).
  const exploreFacets = useMemo(() => {
    const present = (key: 'category' | 'country', base: string[]) => {
      const seen = new Set(publicApprovedRecipes.map((r) => r[key]).filter(Boolean));
      return [...base.filter((x) => seen.has(x)), ...[...seen].filter((x) => !base.includes(x))];
    };
    const cuisineSet = new Set(publicApprovedRecipes.map((r) => r.cuisine).filter(Boolean));
    return {
      categories: present('category', categoriesConfig.categories),
      countries: present('country', categoriesConfig.countries),
      // Taste Profile keeps every configured cuisine and adds the ones the catalog brings (Chinese, Malaysian…).
      cuisines: [...categoriesConfig.cuisines, ...[...cuisineSet].filter((c) => !categoriesConfig.cuisines.includes(c))],
    };
  }, [publicApprovedRecipes, categoriesConfig]);

  const userAccessibleRecipes = useMemo(() => {
    const map = new Map<string, Recipe>();
    publicApprovedRecipes.forEach((r) => map.set(r.id, r));
    personalRecipes.forEach((r) => map.set(r.id, r));
    return Array.from(map.values());
  }, [publicApprovedRecipes, personalRecipes]);

  // Auth Handlers
  const handleLogin = (email: string, password: string) => {
    if (connected) {
      void session.signIn(email, password).then((result) => {
        if (result === 'invalid') {
          pushToast('error', lang === 'id' ? 'Email atau kata sandi salah' : 'Invalid email or password');
          return;
        }
        if (result === 'ok') {
          setActiveTab('home');
          setSubView('none');
        }
      });
      return;
    }
    const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (!found || found.passwordHash !== password) {
      pushToast('error', lang === 'id' ? 'Email atau kata sandi salah' : 'Invalid email or password');
      return;
    }
    if (found.status !== 'approved') {
      setBlockedUser(found);
      return;
    }
    setBlockedUser(null);
    setSessionUserId(found.id);
    StorageAdapter.setSessionUserId(found.id);
    setActiveTab('home');
    setSubView('none');
    pushToast('success', `${t.home.greeting}, ${found.name.split(' ')[0]}`);
  };

  const handleRegister = (name: string, email: string, password: string, location: string) => {
    if (connected) {
      // The server provisions every application as a pending member; the Owner approves it.
      void session.register(email, password).then((result) => {
        const id = lang === 'id';
        if (result === 'submitted') {
          pushToast('info', t.auth.pendingTitle, t.auth.pendingDesc);
        } else if (result === 'closed') {
          pushToast('info', id ? 'Pendaftaran mandiri belum dibuka' : 'Self sign-up is not open yet',
            id ? 'Hubungi Pemilik Descip untuk dibuatkan akun anggota.' : 'Ask the Descip Owner to create your member account.');
        } else if (result === 'invalid') {
          pushToast('error', id ? 'Email atau kata sandi tidak memenuhi syarat' : 'Email or password does not meet the requirements');
        } else if (result === 'unavailable') {
          pushToast('error', id ? 'Pendaftaran belum bisa diproses. Coba lagi nanti.' : 'Sign-up could not be processed. Try again later.');
        }
      });
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      pushToast('error', lang === 'id' ? 'Email sudah terdaftar' : 'Email already registered');
      return;
    }
    const status: MembershipStatus = ownerSettings.registrationAutoApprove ? 'approved' : 'pending';
    const newUser: UserAccount = {
      id: `usr_${Date.now()}`,
      name,
      email,
      passwordHash: password,
      role: 'member',
      status,
      avatarId: 'av_herb',
      bio: 'Anggota baru Descip.',
      location,
      joinedAt: new Date().toISOString(),
      followersCount: 0,
      followingIds: [],
      privacy: { showProfileInCommunity: true, allowFollowers: true },
      notifications: { communityReplies: true, mealReminders: true, ownerAnnouncements: true },
      preferences: { language: guestLang, theme: guestTheme, unitSystem: 'metric' },
    };
    const nextUsers = [...users, newUser];
    setUsers(nextUsers);
    StorageAdapter.saveUsers(nextUsers);

    if (status === 'approved') {
      setSessionUserId(newUser.id);
      StorageAdapter.setSessionUserId(newUser.id);
      pushToast('success', lang === 'id' ? 'Akun aktif! Selamat datang.' : 'Account approved! Welcome.');
    } else {
      setBlockedUser(newUser);
      pushToast('info', t.auth.pendingTitle, t.auth.pendingDesc);
    }
  };

  const handleQuickDemoLogin = (u: UserAccount) => {
    if (u.status !== 'approved') {
      setBlockedUser(u);
      return;
    }
    setBlockedUser(null);
    setSessionUserId(u.id);
    StorageAdapter.setSessionUserId(u.id);
    setActiveTab('home');
    setSubView('none');
  };

  const handleLogout = () => {
    if (connected) {
      void session.signOut();
      setAvatarMenuOpen(false);
      setSubView('none');
      setActiveTab('home');
      return;
    }
    setSessionUserId(null);
    StorageAdapter.setSessionUserId(null);
    setAvatarMenuOpen(false);
    setSubView('none');
    setActiveTab('home');
  };

  // User Update Helpers
  const updateCurrentUser = (patch: Partial<UserAccount>) => {
    if (!currentUser) return;
    const nextUsers = users.map((u) => (u.id === currentUser.id ? { ...u, ...patch } : u));
    setUsers(nextUsers);
    StorageAdapter.saveUsers(nextUsers);
  };

  const setLanguage = (nextLang: Language) => {
    if (currentUser) {
      updateCurrentUser({ preferences: { ...currentUser.preferences, language: nextLang } });
    } else {
      setGuestLang(nextLang);
    }
  };

  const setTheme = (nextTheme: ThemeMode) => {
    if (currentUser) {
      updateCurrentUser({ preferences: { ...currentUser.preferences, theme: nextTheme } });
    } else {
      setGuestTheme(nextTheme);
    }
  };

  const setUnits = (unitSystem: UnitSystem) => {
    if (currentUser) {
      updateCurrentUser({ preferences: { ...currentUser.preferences, unitSystem } });
      pushToast('success', lang === 'id' ? 'Satuan takaran diperbarui' : 'Measurement units updated');
    }
  };

  // Personal Recipe & Saved / Favorite Handlers
  const toggleFavorite = (recipeId: string) => {
    if (!currentUser) return;
    const next = favoriteIds.includes(recipeId)
      ? favoriteIds.filter((id) => id !== recipeId)
      : [...favoriteIds, recipeId];
    setFavoriteIds(next);
    StorageAdapter.saveUserFavoriteRecipeIds(currentUser.id, next);
  };

  const toggleSaveRecipe = (recipeId: string) => {
    if (!currentUser) return;
    const exists = savedIds.includes(recipeId);
    const next = exists ? savedIds.filter((id) => id !== recipeId) : [...savedIds, recipeId];
    setSavedIds(next);
    StorageAdapter.saveUserSavedRecipeIds(currentUser.id, next);
    pushToast('success', exists ? (lang === 'id' ? 'Dihapus dari Tersimpan' : 'Removed from Saved') : t.detail.saved);
  };

  // Module 08: Make It Mine
  const handleMakeItMine = (sourceRecipe: Recipe) => {
    if (!currentUser) return;
    // QA06: a recipe blocked for food-safety review cannot be copied (a copy could be shared to the Community).
    if (sourceRecipe.publicationBlocked) {
      pushToast('info', lang === 'id' ? 'Resep ini sedang direview keamanan pangan' : 'This recipe is under food-safety review',
        lang === 'id' ? 'Belum bisa disalin sampai review selesai.' : 'It cannot be copied until the review is done.');
      return;
    }
    if (personalRecipes.length >= ownerSettings.maxPersonalRecipesPerMember) {
      pushToast('warning', lang === 'id' ? 'Batas resep pribadi Anda telah tercapai.' : 'You have reached your personal recipe limit.');
      return;
    }
    const now = new Date().toISOString();
    // QA06: Owner-only notes never travel into a personal copy (it can be shared to the Community).
    const { ownerNotes: _ownerNotes, publicationBlock: _block, publicationBlocked: _blocked, ...shareable } = sourceRecipe;
    const copy: Recipe = {
      ...shareable,
      id: `rec_personal_${Date.now()}`,
      slug: `${sourceRecipe.slug}-mine`,
      titleId: `${sourceRecipe.titleId} (Versi Saya)`,
      titleEn: `${sourceRecipe.titleEn} (My Edition)`,
      source: 'personal',
      status: 'private',
      authorId: currentUser.id,
      authorName: currentUser.name,
      forkedFromRecipeId: sourceRecipe.id,
      forkedFromTitle: lang === 'id' ? sourceRecipe.titleId : sourceRecipe.titleEn,
      forkedFromAuthor: sourceRecipe.authorName,
      createdAt: now,
      updatedAt: now,
    };
    const next = [copy, ...personalRecipes];
    setPersonalRecipes(next);
    StorageAdapter.saveUserPersonalRecipes(currentUser.id, next);
    setDetailRecipe(null);
    setSubView('none');
    setActiveTab('studio');
    pushToast(
      'success',
      lang === 'id' ? 'Disalin ke Studio Resep Anda' : 'Copied to Your Recipe Studio',
      lang === 'id' ? 'Salinan bersifat privat secara default.' : 'Personal copy is private by default.'
    );
  };

  const handleSavePersonalRecipe = (recipe: Recipe) => {
    if (!currentUser) return;
    const exists = personalRecipes.some((r) => r.id === recipe.id);
    // QA07-R01: new recipes respect the Owner limit (the server enforces it too); edits are always allowed.
    if (!exists && personalRecipes.length >= ownerSettings.maxPersonalRecipesPerMember) {
      pushToast('warning', lang === 'id' ? 'Batas resep pribadi Anda telah tercapai.' : 'You have reached your personal recipe limit.');
      return;
    }
    const next = exists
      ? personalRecipes.map((r) => (r.id === recipe.id ? recipe : r))
      : [recipe, ...personalRecipes];
    setPersonalRecipes(next);
    StorageAdapter.saveUserPersonalRecipes(currentUser.id, next);
  };

  const handleDeletePersonalRecipe = (recipeId: string) => {
    if (!currentUser) return;
    const next = personalRecipes.filter((r) => r.id !== recipeId);
    setPersonalRecipes(next);
    StorageAdapter.saveUserPersonalRecipes(currentUser.id, next);
    pushToast('info', lang === 'id' ? 'Resep pribadi dihapus' : 'Personal recipe deleted');
  };

  const handlePublishPersonalRecipe = (recipe: Recipe) => {
    if (!currentUser) return;
    const targetStatus = ownerSettings.communityPublishMode === 'direct' ? 'published' : 'pending_review';
    const updatedPersonal: Recipe = { ...recipe, status: targetStatus, updatedAt: new Date().toISOString() };
    handleSavePersonalRecipe(updatedPersonal);

    const communityCopy: Recipe = {
      ...updatedPersonal,
      source: 'community',
      status: targetStatus,
    };
    const nextPub = [
      communityCopy,
      ...publishedCommunityRecipes.filter((r) => r.id !== communityCopy.id),
    ];
    setPublishedCommunityRecipes(nextPub);
    StorageAdapter.savePublishedCommunityRecipes(nextPub);
    if (connected) sharedCall(langRef.current === 'id' ? 'Resep Komunitas' : 'Community recipes', (sh) => sh.shareRecipe(communityCopy), refreshCommunityRecipes);

    pushToast(
      'success',
      targetStatus === 'published'
        ? lang === 'id'
          ? 'Resep diterbitkan ke Komunitas!'
          : 'Published to Community!'
        : lang === 'id'
        ? 'Dikirim untuk moderasi Pemilik'
        : 'Submitted for Owner moderation'
    );
  };

  const handleUnpublishPersonalRecipe = (recipe: Recipe) => {
    if (!currentUser) return;
    const reverted: Recipe = { ...recipe, status: 'private', updatedAt: new Date().toISOString() };
    handleSavePersonalRecipe(reverted);

    const nextPub = publishedCommunityRecipes.filter((r) => r.id !== recipe.id);
    setPublishedCommunityRecipes(nextPub);
    StorageAdapter.savePublishedCommunityRecipes(nextPub);
    if (connected) sharedCall(langRef.current === 'id' ? 'Resep Komunitas' : 'Community recipes', (sh) => sh.unshareRecipe(recipe.id), refreshCommunityRecipes);

    pushToast(
      'info',
      lang === 'id' ? 'Publikasi resep dibatalkan' : 'Recipe unpublished',
      lang === 'id' ? 'Resep kini kembali menjadi privat di Studio Anda.' : 'Recipe is now private again in your Studio.'
    );
  };

  // Pantry, Meal Planner & Shopping List Handlers
  const handleSavePantry = (items: PantryItem[]) => {
    if (!currentUser) return;
    setPantry(items);
    StorageAdapter.saveUserPantry(currentUser.id, items);
    pushToast('success', lang === 'id' ? 'Stok Dapur tersimpan' : 'Pantry saved');
  };

  // QA04 / QA-047: purchased items → Dapur Saya. Ids already moved are remembered on this device, and the
  // action cannot run twice at once, so a retry after a failed list save never adds the same item again.
  const moveBusy = useRef(false);
  const handleMovePurchasedToPantry = () => {
    if (!currentUser || moveBusy.current) return;
    moveBusy.current = true;
    try {
      const key = `descip_moved_shopping_${currentUser.id}`;
      let done: string[] = [];
      try { done = JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { done = []; }
      const res = transferPurchasedToPantry(shoppingList, pantry, new Set(Array.isArray(done) ? done : []));
      if (res.movedIds.length === 0) {
        pushToast('info', lang === 'id' ? 'Tidak ada item yang bisa dipindah' : 'Nothing to move', res.skipped.length
          ? lang === 'id' ? `${res.skipped.length} item tanpa bahan Dapur Saya atau satuan beda tetap di daftar.` : `${res.skipped.length} items without a pantry ingredient or with another unit stay on the list.`
          : undefined);
        return;
      }
      try { localStorage.setItem(key, JSON.stringify([...new Set([...done, ...res.movedIds])].slice(-500))); } catch { /* storage full: in-memory guard still holds */ }
      setPantry(res.pantry);
      StorageAdapter.saveUserPantry(currentUser.id, res.pantry);
      setShoppingList(res.shopping);
      StorageAdapter.saveUserShoppingList(currentUser.id, res.shopping);
      pushToast('success', lang === 'id' ? `${res.movedIds.length} item masuk Dapur Saya` : `${res.movedIds.length} items moved to My Kitchen`,
        res.skipped.length ? (lang === 'id' ? `${res.skipped.length} item tetap di daftar (tanpa bahan Dapur Saya atau satuan beda).` : `${res.skipped.length} items stay on the list (no pantry ingredient or another unit).`) : undefined);
    } finally {
      moveBusy.current = false;
    }
  };

  const handleAddDishesToPlanner = (
    dishes: { recipe: Recipe; servings: number }[],
    target?: { dateISO: string; slot: MealPlanEntry['slot'] },
  ) => {
    if (!currentUser) return;
    const today = new Date().toISOString().slice(0, 10);
    const slots: MealPlanEntry['slot'][] = ['lunch', 'dinner', 'snack', 'breakfast'];
    const stamp = Date.now();
    // QA07-R02: a whole menu goes to one chosen date and meal time; existing entries are kept as they are.
    const additions: MealPlanEntry[] = dishes.map((d, idx) => ({
      id: `mp_${stamp}_${idx}`,
      dateISO: target?.dateISO ?? today,
      slot: target?.slot ?? slots[idx % slots.length],
      recipeId: d.recipe.id,
      servings: d.servings,
    }));
    const next = [...mealPlan, ...additions];
    setMealPlan(next);
    StorageAdapter.saveUserMealPlan(currentUser.id, next);
    pushToast('success', lang === 'id'
      ? `${additions.length} hidangan ditambahkan ke Rencana Makan`
      : `${additions.length} dish(es) added to the Meal Planner`);
  };

  const handleAddDishesToShopping = (dishes: { recipe: Recipe; servings: number }[]) => {
    if (!currentUser) return;
    const incoming = dishes.flatMap(({ recipe, servings }) => {
      const factor = servings / Math.max(1, recipe.servings);
      const label = lang === 'id' ? recipe.titleId : recipe.titleEn;
      return recipe.ingredients.map((ing) => ({
        nameId: ing.nameId,
        nameEn: ing.nameEn,
        ingredientId: ing.ingredientId,
        quantity: Math.round(ing.quantity * factor * 10) / 10,
        unit: ing.unit,
        sourceLabel: label,
      }));
    });
    const merged = mergeShoppingItems(shoppingList, incoming);
    const added = merged.length - shoppingList.length;
    setShoppingList(merged);
    StorageAdapter.saveUserShoppingList(currentUser.id, merged);
    pushToast('success', lang === 'id'
      ? `${added} bahan baru, ${incoming.length - added} digabung ke Daftar Belanja`
      : `${added} new item(s), ${incoming.length - added} merged into the Shopping List`);
  };

  // Persistent Timer Handlers
  const saveTimers = (next: ActiveTimer[]) => {
    if (!currentUser) return;
    setTimers(next);
    StorageAdapter.saveUserTimers(currentUser.id, next);
  };

  const handleStartStepTimer = (recipe: Recipe, stepIndex: number, label: string, durationSec: number) => {
    const newTimer: ActiveTimer = {
      id: `tm_${Date.now()}_${stepIndex}`,
      recipeId: recipe.id,
      recipeTitle: lang === 'id' ? recipe.titleId : recipe.titleEn,
      stepIndex,
      label,
      durationSec,
      startedAt: Date.now(),
      pausedRemainingSec: durationSec,
      status: 'running',
    };
    const filtered = timers.filter((t) => !(t.recipeId === recipe.id && t.stepIndex === stepIndex));
    saveTimers([newTimer, ...filtered]);
    pushToast('info', lang === 'id' ? `Timer dimulai: ${label}` : `Timer started: ${label}`);
  };

  const handlePauseTimer = (id: string) => {
    saveTimers(
      timers.map((tm) => {
        if (tm.id !== id || tm.status !== 'running') return tm;
        return {
          ...tm,
          pausedRemainingSec: computeRemainingSeconds(tm),
          startedAt: null,
          status: 'paused',
        };
      })
    );
  };

  const handleResumeTimer = (id: string) => {
    saveTimers(
      timers.map((tm) => {
        if (tm.id !== id || tm.status !== 'paused') return tm;
        return {
          ...tm,
          startedAt: Date.now(),
          status: 'running',
        };
      })
    );
  };

  const handleResetTimer = (id: string) => {
    saveTimers(
      timers.map((tm) => {
        if (tm.id !== id) return tm;
        return {
          ...tm,
          startedAt: null,
          pausedRemainingSec: tm.durationSec,
          status: 'paused',
        };
      })
    );
  };

  const handleCancelTimer = (id: string) => {
    saveTimers(timers.filter((tm) => tm.id !== id));
  };

  // AI Routing Decisions (strictly controlled by Owner AI Control Center, defaults to OFF)
  const aiCaptureDecision = useMemo(
    () => AIRouter.evaluateFeatureAccess(ownerSettings, 'recipeCapture'),
    [ownerSettings]
  );
  const aiGenerateDecision = useMemo(
    () => AIRouter.evaluateFeatureAccess(ownerSettings, 'recipeGeneration'),
    [ownerSettings]
  );
  const aiKitchenDecision = useMemo(
    () => AIRouter.evaluateFeatureAccess(ownerSettings, 'myKitchen'),
    [ownerSettings]
  );
  const aiTableDecision = useMemo(
    () => AIRouter.evaluateFeatureAccess(ownerSettings, 'completeMyTable'),
    [ownerSettings]
  );

  const handleRecordAIInvocation = (feature: AIFeatureKey, decision: AIRouteDecision, note: string) => {
    const { updatedSettings, logs } = AIRouter.recordFeatureInvocation(ownerSettings, feature, decision, note);
    setOwnerSettings(updatedSettings);
    setAiUsageLogs(logs);
  };

  // Render AuthGate if not signed in with an approved account
  if (!currentUser) {
    const id = lang === 'id';
    let authNotice: AuthGateNotice | null = null;
    let authBlockedUser: UserAccount | null = blockedUser;
    if (connected) {
      const v = session.view;
      authBlockedUser = null;
      if (v.kind === 'checking' || v.kind === 'approved') {
        authNotice = { title: id ? 'Memeriksa sesi…' : 'Checking session…', desc: id ? 'Mohon tunggu sebentar.' : 'Please wait a moment.' };
      } else if (v.kind === 'recovery') {
        authNotice = {
          title: id ? 'Pemulihan akun belum aktif' : 'Account recovery is not active',
          desc: id ? 'Tautan ini tidak membuka ruang kerja. Tutup halaman lalu masuk dengan akun yang sudah ada.' : 'This link cannot open the workspace. Close it and sign in with an existing account.',
        };
      } else if (v.kind === 'unavailable') {
        authNotice = {
          title: id ? 'Login belum tersedia' : 'Sign-in unavailable',
          desc: id ? 'Akses tetap tertutup. Coba lagi nanti.' : 'Access stays closed. Try again later.',
          ...(v.retryable ? { actionLabel: id ? 'Coba lagi' : 'Try again', onAction: session.retry } : {}),
        };
      } else if (v.kind === 'blocked') {
        authBlockedUser = { ...buildConnectedAccount(undefined, 'blocked', 'member', session.email, guestLang, guestTheme), status: v.status };
      }
    }
    return (
      <>
        <AuthGate
          users={connected ? [] : users}
          blockedUser={authBlockedUser}
          notice={authNotice}
          busy={session.busy}
          onForgot={
            connected
              ? (address) => {
                  const rt = session.runtime;
                  if (!rt) return false;
                  void rt.requestPasswordReset(address).then((outcome) => {
                    if (outcome === 'sent') return;
                    pushToast(
                      'error',
                      outcome === 'rate_limited'
                        ? id ? 'Terlalu banyak permintaan' : 'Too many requests'
                        : id ? 'Layanan pemulihan tidak tersedia' : 'Recovery service unavailable',
                      id ? 'Coba lagi beberapa saat lagi.' : 'Please try again in a moment.'
                    );
                  });
                  pushToast('info', id ? 'Kode pemulihan dikirim jika email terdaftar' : 'If the email is registered, a recovery code was sent');
                  return true;
                }
              : undefined
          }
          onResetPassword={
            connected
              ? async (address, code, nextPassword) => {
                  const rt = session.runtime;
                  if (!rt) return false;
                  const outcome = await rt.completePasswordReset(address, code, nextPassword);
                  if (outcome === 'done') {
                    pushToast('success', id ? 'Kata sandi diperbarui' : 'Password updated', id ? 'Silakan masuk dengan kata sandi baru.' : 'Sign in with your new password.');
                    return true;
                  }
                  pushToast(
                    'error',
                    outcome === 'invalid_code'
                      ? id ? 'Kode salah atau kedaluwarsa' : 'Code is wrong or expired'
                      : outcome === 'weak_password'
                      ? id ? 'Kata sandi terlalu lemah' : 'Password is too weak'
                      : id ? 'Layanan pemulihan tidak tersedia' : 'Recovery service unavailable'
                  );
                  return false;
                }
              : undefined
          }
          lang={lang}
          theme={theme}
          onToggleLang={() => setLanguage(lang === 'id' ? 'en' : 'id')}
          onToggleTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          onLogin={handleLogin}
          onRegister={handleRegister}
          onQuickDemoLogin={handleQuickDemoLogin}
          onClearBlocked={() => (connected ? void session.signOut() : setBlockedUser(null))}
          onToast={pushToast}
        />
        <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
      </>
    );
  }

  const savedRecipesList = userAccessibleRecipes.filter((r) => savedIds.includes(r.id));

  return (
    <UserAllergensContext.Provider value={userAllergens}>
    <CatalogStatusContext.Provider value={catalogStatusValue}>
    <div className="min-h-screen flex flex-col bg-[#FAF8F2] dark:bg-[#111914] text-[#1E2E24] dark:text-[#EDF2EC]">
      {/* Slim Optional Owner Announcement Banner */}
      {ownerSettings.maintenanceBanner.trim() && (
        <div className="px-4 py-2 text-center text-xs font-medium bg-[#304B3B] text-[#FAF8F2]">
          {ownerSettings.maintenanceBanner}
        </div>
      )}

      {/* Top Bar Contract: Exactly 3 Zones [Brand] — [LiquidNavbar] — [Account Avatar Trigger] */}
      <header className="sticky top-0 z-30 border-b border-[#304B3B]/10 dark:border-[#DDE7D5]/10 bg-[#FAF8F2]/88 dark:bg-[#111914]/88 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setSubView('none');
              setActiveTab('home');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
          >
            <DescipLogo size={36} />
            <span className="font-display text-xl font-semibold tracking-tight text-[#304B3B] dark:text-[#EDF2EC]">
              Descip
            </span>
          </button>

          {/* Zone 2: Desktop Delayed-Follow Liquid Squircle Navbar (5 main menus) */}
          <nav className="hidden lg:block">
            <LiquidNavbar
              variant="desktop"
              activeTab={activeTab}
              isSubViewActive={subView !== 'none'}
              labels={{
                home: t.nav.home,
                explore: t.nav.explore,
                kitchen: t.nav.kitchen,
                studio: t.nav.studio,
                community: t.nav.community,
              }}
              onSelectTab={(tab) => {
                setSubView('none');
                setActiveTab(tab);
              }}
            />
          </nav>

          {/* Zone 3: Single Account Avatar Trigger */}
          <div className="relative shrink-0" ref={avatarMenuRef}>
            <button
              type="button"
              onClick={() => setAvatarMenuOpen((o) => !o)}
              className="flex items-center gap-2 p-1 pr-2.5 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 hover:border-[#73967B] transition-colors whitespace-nowrap shrink-0"
            >
              <UserAvatarBadge avatarId={currentUser.avatarId} avatarUrl={currentUser.avatarUrl} name={currentUser.name} size="sm" />
              <span className="hidden sm:inline text-xs font-semibold max-w-[110px] truncate">
                {currentUser.name.split(' ')[0]}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#586B5E]" />
            </button>

            {avatarMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/15 shadow-2xl p-2 space-y-1 z-50">
                <div className="px-3 py-2 border-b border-[#304B3B]/10">
                  <p className="text-xs font-semibold truncate">{currentUser.name}</p>
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate">{currentUser.email}</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSubView('profile');
                    setAvatarMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-2xl text-xs font-medium flex items-center gap-2.5 hover:bg-[#FAF8F2] dark:hover:bg-[#111914] text-left"
                >
                  <UserIcon className="w-4 h-4 text-[#73967B]" />
                  {t.nav.profile}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPlannerTab('planner');
                    setSubView('planner');
                    setAvatarMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-2xl text-xs font-medium flex items-center gap-2.5 hover:bg-[#FAF8F2] dark:hover:bg-[#111914] text-left"
                >
                  <CalendarDays className="w-4 h-4 text-[#73967B]" />
                  {t.nav.planner}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubView('center');
                    setAvatarMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-2xl text-xs font-medium flex items-center gap-2.5 hover:bg-[#FAF8F2] dark:hover:bg-[#111914] text-left"
                >
                  <HeartHandshake className="w-4 h-4 text-[#73967B]" />
                  {lang === 'id' ? 'Pusat Komunitas' : 'Community Center'}
                </button>

                {currentUser.role === 'owner' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubView('owner');
                      setAvatarMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-2xl text-xs font-semibold flex items-center gap-2.5 bg-[#DDE7D5]/60 dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5] text-left"
                  >
                    <Shield className="w-4 h-4" />
                    {t.nav.owner}
                  </button>
                )}

                <div className="pt-1 border-t border-[#304B3B]/10 flex items-center gap-1 px-1">
                  <button
                    type="button"
                    onClick={() => setLanguage(lang === 'id' ? 'en' : 'id')}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold hover:bg-[#FAF8F2] dark:hover:bg-[#111914] flex items-center justify-center gap-1"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {lang.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold hover:bg-[#FAF8F2] dark:hover:bg-[#111914] flex items-center justify-center gap-1"
                  >
                    {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                    {theme === 'light' ? 'Dark' : 'Light'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full px-3 py-2 rounded-2xl text-xs font-semibold text-[#C65243] hover:bg-[#C65243]/10 flex items-center gap-2.5 text-left"
                >
                  <LogOut className="w-4 h-4" />
                  {t.common.logout}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container (keeps primary views mounted via hidden class so forms, pantry selections, and timers NEVER reset) */}
      <main className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 lg:pb-10${subView !== 'none' ? ' dk-reboot-sub' : ''}`}>
        {subView === 'planner' ? (
          <PlannerAndShoppingPage
            key={`planner_${currentUser.id}`}
            initialTab={plannerTab}
            recipes={userAccessibleRecipes}
            pantry={pantry}
            mealPlan={mealPlan}
            shoppingList={shoppingList}
            lang={lang}
            onSaveMealPlan={(entries) => {
              setMealPlan(entries);
              StorageAdapter.saveUserMealPlan(currentUser.id, entries);
            }}
            onSaveShoppingList={(items) => {
              setShoppingList(items);
              StorageAdapter.saveUserShoppingList(currentUser.id, items);
            }}
            onMovePurchasedToPantry={handleMovePurchasedToPantry}
            onGenerateShoppingFromPlan={(entries) => {
              const dishes = entries
                .map((e) => ({
                  recipe: userAccessibleRecipes.find((r) => r.id === e.recipeId),
                  servings: e.servings,
                }))
                .filter((x): x is { recipe: Recipe; servings: number } => !!x.recipe);
              // QA07: regenerating from the plan replaces the earlier plan lines (never doubles them).
              if (!currentUser) return;
              const incoming = dishes.flatMap(({ recipe, servings }) => {
                const factor = servings / Math.max(1, recipe.servings);
                const label = lang === 'id' ? recipe.titleId : recipe.titleEn;
                return recipe.ingredients.map((ing) => ({ nameId: ing.nameId, nameEn: ing.nameEn, ingredientId: ing.ingredientId,
                  quantity: Math.round(ing.quantity * factor * 10) / 10, unit: ing.unit, sourceLabel: label }));
              });
              const next = regeneratePlanShopping(shoppingList, incoming);
              setShoppingList(next);
              StorageAdapter.saveUserShoppingList(currentUser.id, next);
              pushToast('success', lang === 'id' ? 'Daftar belanja dibuat dari rencana makan' : 'Shopping list built from the meal plan');
            }}
            onOpenRecipe={(r) => setDetailRecipe(r)}
          />
        ) : subView === 'profile' ? (
          <ProfileAndTastePage
            key={`profile_${currentUser.id}`}
            user={currentUser}
            tasteProfile={tasteProfile}
            recipes={userAccessibleRecipes}
            ingredients={ingredientsMaster}
            cuisines={exploreFacets.cuisines}
            lang={lang}
            theme={theme}
            onUpdateUser={updateCurrentUser}
            onUpdateTasteProfile={(p) => {
              setTasteProfile(p);
              StorageAdapter.saveUserTasteProfile(currentUser.id, p);
              pushToast('success', lang === 'id' ? 'Profil Selera diperbarui' : 'Taste Profile updated');
            }}
            onChangeLanguage={setLanguage}
            onChangeTheme={setTheme}
            onChangeUnits={setUnits}
            onExportPersonalData={() => {
              // QA04: export what the app holds now (synced from the server in connected builds), not an old local cache.
              const bundle = {
                ...StorageAdapter.exportUserPersonalBundle(currentUser),
                app: 'Descip',
                source: connected ? 'shared-backend' : 'this-device',
                personalRecipes,
                savedRecipeIds: savedIds,
                favoriteRecipeIds: favoriteIds,
                pantry,
                mealPlan,
                shoppingList,
                tasteProfile,
                communityPosts: communityPosts.filter((p) => p.authorId === currentUser.id),
              };
              const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `descip-data-saya-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              pushToast('success', lang === 'id' ? 'Ekspor JSON selesai' : 'Personal data exported');
            }}
            connectedAccount={connected}
            onChangePassword={connected && session.runtime?.changePassword && currentUser.email
              ? (current, next) => session.runtime!.changePassword!(currentUser.email, current, next)
              : undefined}
            onSimulateDeleteAccount={() => {
              if (connected) {
                // QA04 / QA-028: real deletion on the server; nothing local is cleared unless it succeeded.
                const sh = sharedRef.current;
                const isId = langRef.current === 'id';
                if (!sh) { pushToast('warning', isId ? 'Server belum siap. Akun tidak dihapus.' : 'Server not ready. Account not deleted.'); return; }
                void sh.deleteOwnAccount().then((res) => {
                  if (res.ok) {
                    StorageAdapter.deleteUserPersonalData(currentUser.id);
                    handleLogout();
                    pushToastRef.current('success', isId ? 'Akun Anda sudah dihapus' : 'Your account has been deleted');
                    return;
                  }
                  pushToastRef.current('warning', res.code === 'invalid_input'
                    ? currentUser.role === 'owner'
                      ? isId ? 'Owner terakhir tidak bisa menghapus akun. Akun tidak dihapus.' : 'The last Owner cannot delete the account. Nothing was deleted.'
                      : isId ? 'Sebagian foto belum terhapus. Akun tidak dihapus, coba lagi.' : 'Some photos were not removed. Account not deleted, try again.'
                    : isId ? 'Hapus akun belum aktif di server. Akun tidak dihapus.' : 'Account deletion is not active on the server yet. Nothing was deleted.');
                });
                return;
              }
              StorageAdapter.deleteUserPersonalData(currentUser.id);
              setUsers(StorageAdapter.getUsers());
              handleLogout();
              pushToast('info', lang === 'id' ? 'Akun simulasi dihapus' : 'Simulated account deleted');
            }}
            onLogout={handleLogout}
            onToast={pushToast}
          />
        ) : subView === 'center' ? (
          <React.Suspense fallback={<div className="py-16 text-center text-sm text-[#586B5E] dark:text-[#A1B3A6]">{lang === 'id' ? 'Memuat…' : 'Loading…'}</div>}>
            <CommunityCenter
              lang={lang}
              api={connected ? sharedRef.current?.center ?? null : null}
              isOwner={currentUser.role === 'owner'}
              onBack={() => setSubView('none')}
              onToast={(k, m) => pushToast(k, m)}
            />
          </React.Suspense>
        ) : subView === 'owner' && currentUser.role === 'owner' ? (
          <React.Suspense fallback={<div className="py-16 text-center text-sm text-[#586B5E] dark:text-[#A1B3A6]">{lang === 'id' ? 'Memuat Panel Owner…' : 'Loading Owner Panel…'}</div>}>
          <OwnerControlPanel
            lang={lang}
            centerApi={connected ? sharedRef.current?.center ?? null : null}
            users={ownerVisibleUsers}
            officialRecipes={officialRecipes}
            officialCatalog={officialCatalog}
            imageManifest={imageManifest}
            catalogDiskProbes={catalogDiskProbes}
            catalogCheckpoints={catalogCheckpoints}
            ingredients={ingredientsMaster}
            categoriesConfig={categoriesConfig}
            mediaLibrary={mediaLibrary}
            communityPosts={communityPosts}
            publishedCommunityRecipes={publishedCommunityRecipes}
            ownerSettings={ownerSettings}
            aiUsageLogs={aiUsageLogs}
            analytics={connected ? ownerAnalytics : null}
            connected={connected}
            auditLogs={auditLogs}
            onUpdateCatalogCheckpoint={(
              recipeId: string,
              reviewStatus: OfficialCatalogReviewStatus,
              notes?: string,
              manualFailed?: boolean,
              regenerationQueued?: boolean
            ) => {
              const next: Record<string, CatalogImageCheckpoint> = {
                ...catalogCheckpoints,
                [recipeId]: {
                  recipe_id: recipeId,
                  review_status: reviewStatus,
                  review_notes: notes,
                  manual_failed: manualFailed,
                  regeneration_queued: regenerationQueued,
                  updated_at: new Date().toISOString(),
                },
              };
              setCatalogCheckpoints(next);
              StorageAdapter.saveCatalogCheckpoints(next);
              if (connected) sharedCall(langRef.current === 'id' ? 'Review gambar' : 'Image review', (sh) => sh.saveCheckpoints(next), refreshAudit);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: regenerationQueued
                    ? 'CATALOG_IMAGE_REGEN_QUEUED'
                    : `CATALOG_IMAGE_${reviewStatus.toUpperCase()}`,
                  target: recipeId,
                })
              );
            }}
            onBulkUpdateCatalogCheckpoints={(updates: CatalogImageCheckpoint[]) => {
              if (updates.length === 0) return;
              const next: Record<string, CatalogImageCheckpoint> = { ...catalogCheckpoints };
              updates.forEach((cp) => {
                next[cp.recipe_id] = cp;
              });
              setCatalogCheckpoints(next);
              StorageAdapter.saveCatalogCheckpoints(next);
              if (connected) sharedCall(langRef.current === 'id' ? 'Review gambar' : 'Image review', (sh) => sh.saveCheckpoints(next), refreshAudit);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: 'CATALOG_IMAGE_BULK_REVIEW',
                  target: `${updates.length} entries`,
                })
              );
            }}
            onOpenPreview={(r) => setDetailRecipe(r)}
            onRefreshCatalogProbes={async (extraIds?: string[]) => {
              if (!imageManifest) return;
              const fresh = await verifyManifestAssetsOnDisk(imageManifest, extraIds);
              setCatalogDiskProbes((prev) => ({ ...prev, ...fresh }));
            }}
            onUpdateMemberStatus={(userId, status, reason) => {
              if (connected) {
                const runtime = session.runtime;
                const target = ownerVisibleUsers.find((u) => u.id === userId);
                if (!runtime || !connectedScope || !target) return;
                void setMemberStatus(runtime, connectedScope, userId, target.status, status).then((result) => {
                  if (result === 'ok') {
                    pushToast('success', lang === 'id' ? `Status anggota diperbarui: ${status}` : `Member status updated: ${status}`);
                    reloadOwnerMembers();
                  } else {
                    pushToast(
                      'error',
                      result === 'not-allowed'
                        ? lang === 'id' ? 'Perubahan status ini tidak diizinkan server' : 'The server does not allow this status change'
                        : result === 'conflict'
                          ? lang === 'id' ? 'Status sudah berubah; muat ulang antrean' : 'Status changed; refresh the queue'
                          : lang === 'id' ? 'Status anggota belum tersimpan' : 'Member status was not saved'
                    );
                    reloadOwnerMembers();
                  }
                });
                return;
              }
              const nextUsers = users.map((u) => (u.id === userId ? { ...u, status } : u));
              setUsers(nextUsers);
              StorageAdapter.saveUsers(nextUsers);
              const targetEmail = nextUsers.find((u) => u.id === userId)?.email || userId;
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: `MEMBER_${status.toUpperCase()}`,
                  target: reason?.trim() ? `${targetEmail} — ${reason.trim()}` : targetEmail,
                })
              );
              pushToast(
                'success',
                lang === 'id' ? `Status anggota diperbarui: ${status}` : `Member status updated: ${status}`
              );
            }}
            onSaveOfficialRecipes={(next) => {
              if (connected) sharedCall(langRef.current === 'id' ? 'Katalog' : 'Catalog', (sh) => sh.saveOfficialRecipes(catalogBaseRef.current, next), refreshCatalogEdits);
              setOfficialRecipes(next);
              StorageAdapter.saveOfficialRecipes(next);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: 'UPDATED_OFFICIAL_RECIPES',
                  target: `${next.length} recipes`,
                })
              );
            }}
            onSaveIngredients={(next) => {
              if (connected) {
                const prev = ingredientsMaster;
                sharedCall(langRef.current === 'id' ? 'Master Bahan' : 'Ingredient Master', (sh) => sh.saveIngredients(prev, next), refreshIngredients);
              }
              setIngredientsMaster(next);
              StorageAdapter.saveIngredientsMaster(next);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: 'UPDATED_INGREDIENT_MASTER',
                  target: `${next.length} ingredients`,
                })
              );
            }}
            onSaveCategoriesConfig={(cfg) => {
              if (connected) sharedCall(langRef.current === 'id' ? 'Kategori' : 'Categories', (sh) => sh.saveCategories(cfg), refreshAudit);
              setCategoriesConfig(cfg);
              StorageAdapter.saveCategoriesConfig(cfg);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: 'UPDATED_TAXONOMY',
                  target: `${cfg.categories.length} cat / ${cfg.cuisines.length} cuisines / ${cfg.countries.length} countries`,
                })
              );
              pushToast('success', lang === 'id' ? 'Kategori & negara diperbarui' : 'Taxonomy updated');
            }}
            onSaveMediaLibrary={(items) => {
              if (connected) {
                const prev = mediaLibrary;
                sharedCall(langRef.current === 'id' ? 'Media' : 'Media', async (sh) => {
                  for (const it of items) if (!prev.some((p) => p.id === it.id)) {
                    const r = await sh.addLibraryAsset(it, it.url.startsWith('data:image/') ? it.url : undefined);
                    if (!r.ok) return r;
                  }
                  for (const it of prev) if (!items.some((n) => n.id === it.id)) {
                    const r = await sh.removeMedia(it.id);
                    if (!r.ok) return r;
                  }
                  return { ok: true as const };
                }, refreshMedia);
              }
              setMediaLibrary(items);
              if (!connected) StorageAdapter.saveMediaLibrary(items);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: 'UPDATED_MEDIA_LIBRARY',
                  target: `${items.length} media assets`,
                })
              );
            }}
            onModeratePost={(postId, status, clearReports) => {
              if (connected) sharedCall(langRef.current === 'id' ? 'Moderasi' : 'Moderation', (sh) => sh.moderatePost(postId, status), async (sh) => { await refreshPosts(sh); await refreshAudit(sh); });
              const next = communityPosts.map((p) =>
                p.id === postId ? { ...p, status, reports: clearReports ? [] : p.reports } : p
              );
              setCommunityPosts(next);
              StorageAdapter.saveCommunityPosts(next);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: `MODERATED_POST_${status.toUpperCase()}`,
                  target: postId,
                })
              );
              pushToast('success', lang === 'id' ? `Postingan ditandai: ${({ approved: 'disetujui', pending: 'menunggu', flagged: 'ditandai' } as Record<string, string>)[status] ?? status}` : `Post marked ${status}`);
            }}
            onApproveCommunityRecipe={(recipeId, approve) => {
              if (connected) sharedCall(langRef.current === 'id' ? 'Resep Komunitas' : 'Community recipes', (sh) => sh.moderateRecipe(recipeId, approve), async (sh) => { await refreshCommunityRecipes(sh); await refreshAudit(sh); });
              const next = publishedCommunityRecipes.map((r) =>
                r.id === recipeId ? { ...r, status: approve ? ('published' as const) : ('archived' as const) } : r
              );
              setPublishedCommunityRecipes(next);
              StorageAdapter.savePublishedCommunityRecipes(next);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: approve ? 'APPROVED_COMMUNITY_RECIPE' : 'ARCHIVED_COMMUNITY_RECIPE',
                  target: recipeId,
                })
              );
              pushToast('success', approve ? 'Community recipe approved' : 'Community recipe archived');
            }}
            onModerationAction={(a) => {
              const label = langRef.current === 'id' ? 'Moderasi' : 'Moderation';
              if (connected) {
                sharedCall(label, (sh) => {
                  switch (a.type) {
                    case 'rejectPost': case 'hidePost': return sh.rejectPost(a.postId, a.reason, a.type === 'hidePost' ? 'hidden' : 'rejected');
                    case 'editPost': return sh.editPost(a.postId, a.recipeTitle, a.caption);
                    case 'deletePost': return sh.ownerDeletePost(a.postId, a.reason);
                    case 'deleteComment': return sh.deleteComment(a.commentId, a.reason);
                    case 'rejectRecipe': return sh.rejectCommunityRecipe(a.recipeId, a.reason);
                    case 'deleteRecipe': return sh.deleteCommunityRecipe(a.recipeId, a.reason);
                  }
                }, async (sh) => { await refreshPosts(sh); await refreshCommunityRecipes(sh); await refreshAudit(sh); });
              }
              let posts = communityPosts;
              let recipes = publishedCommunityRecipes;
              if (a.type === 'rejectPost' || a.type === 'hidePost') posts = posts.map((p) => (p.id === a.postId ? { ...p, status: 'flagged' as const } : p));
              if (a.type === 'editPost') posts = posts.map((p) => (p.id === a.postId ? { ...p, recipeTitle: a.recipeTitle, caption: a.caption } : p));
              if (a.type === 'deletePost') posts = posts.filter((p) => p.id !== a.postId);
              if (a.type === 'deleteComment') posts = posts.map((p) => (p.id === a.postId ? { ...p, comments: p.comments.filter((c) => c.id !== a.commentId) } : p));
              if (a.type === 'rejectRecipe') recipes = recipes.map((r) => (r.id === a.recipeId ? { ...r, status: 'archived' as const } : r));
              if (a.type === 'deleteRecipe') recipes = recipes.filter((r) => r.id !== a.recipeId);
              if (posts !== communityPosts) { setCommunityPosts(posts); StorageAdapter.saveCommunityPosts(posts); }
              if (recipes !== publishedCommunityRecipes) { setPublishedCommunityRecipes(recipes); StorageAdapter.savePublishedCommunityRecipes(recipes); }
              if (!connected) {
                const target = 'postId' in a ? a.postId : a.recipeId;
                const reason = 'reason' in a ? a.reason : '';
                setAuditLogs(StorageAdapter.appendAuditLog({
                  actorId: currentUser.id, actorName: currentUser.name,
                  action: `MODERATION_${a.type.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()}`,
                  target: reason ? `${target} — ${reason}` : target,
                }));
              }
              pushToast('success', lang === 'id' ? 'Tindakan moderasi dikirim' : 'Moderation action sent');
            }}
            onDeleteMember={(userId, confirmEmail, reason) => {
              if (connected) {
                sharedCall(langRef.current === 'id' ? 'Hapus anggota' : 'Delete member', (sh) => sh.deleteMember(userId, confirmEmail, reason),
                  async (sh) => { reloadOwnerMembers(); await refreshPosts(sh); await refreshAudit(sh); });
                pushToast('info', lang === 'id' ? 'Menghapus akun anggota' : 'Deleting the member account', lang === 'id' ? 'Peringatan muncul bila server menolak.' : 'A warning appears if the server refuses.');
                return;
              }
              const target = users.find((u) => u.id === userId);
              if (!target || target.role === 'owner' || target.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) return;
              const nextUsers = users.filter((u) => u.id !== userId);
              setUsers(nextUsers);
              StorageAdapter.saveUsers(nextUsers);
              setAuditLogs(StorageAdapter.appendAuditLog({ actorId: currentUser.id, actorName: currentUser.name, action: 'MEMBER_DELETED', target: `${userId} — ${reason}` }));
              pushToast('success', lang === 'id' ? 'Akun anggota dihapus' : 'Member account deleted');
            }}
            onSaveOwnerSettings={(settings) => {
              if (connected) {
                sharedCall(langRef.current === 'id' ? 'Pengaturan' : 'Settings', (sh) => sh.saveOwnerSettings(settings), refreshAudit);
              }
              setOwnerSettings(settings);
              StorageAdapter.saveOwnerSettings(settings);
              setAuditLogs(
                StorageAdapter.appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  action: 'UPDATED_SYSTEM_SETTINGS',
                  target: `AI=${settings.aiEnabled}, DefaultProvider=${settings.defaultAiProviderId}, Moderation=${settings.communityPublishMode}`,
                })
              );
            }}
            onDownloadAuditV2={connected && session.runtime && connectedScope ? async () => {
              const runtime = session.runtime; const sc = connectedScope;
              if (!runtime || !sc) return false;
              const res = await downloadAuditV2(runtime, sc, new AbortController().signal);
              if (!res.ok) return false;
              const url = URL.createObjectURL(res.value.blob);
              const a = document.createElement('a');
              a.href = url; a.download = res.value.filename; a.click();
              setTimeout(() => URL.revokeObjectURL(url), 4000);
              return true;
            } : undefined}
            onRenameMedia={(item, title) => {
              if (connected) sharedCall(langRef.current === 'id' ? 'Media' : 'Media', (sh) => sh.renameMedia(item.id, title), refreshMedia);
              const items = mediaLibrary.map((x) => (x.id === item.id ? { ...x, title } : x));
              setMediaLibrary(items);
              if (!connected) StorageAdapter.saveMediaLibrary(items);
            }}
            onReplaceMedia={async (item, dataUrl, sizeKb) => {
              if (connected) {
                const sh = sharedRef.current;
                if (!sh) return false;
                const res = await sh.replaceMedia(item.id, dataUrl);
                await refreshMedia(sh);
                return res.ok;
              }
              const items = mediaLibrary.map((x) => (x.id === item.id ? { ...x, url: dataUrl, sizeKb } : x));
              setMediaLibrary(items);
              StorageAdapter.saveMediaLibrary(items);
              return true;
            }}
            onExportBackup={() => {
              if (connected) {
                sharedCall(langRef.current === 'id' ? 'Cadangan' : 'Backup', async (sh) => {
                  const res = await sh.exportBackup();
                  if (res.ok) {
                    const blob = new Blob([JSON.stringify(res.value, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `descip-system-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                    pushToastRef.current('success', lang === 'id' ? 'Cadangan sistem diunduh' : 'System backup downloaded');
                  }
                  return res;
                }, refreshAudit);
                return;
              }
              const backup = {
                exportedAt: new Date().toISOString(),
                officialRecipes,
                ingredientsMaster,
                categoriesConfig,
                mediaLibrary,
                ownerSettings,
                aiUsageLogs,
              };
              const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `descip-system-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              pushToast('success', lang === 'id' ? 'Cadangan sistem diunduh' : 'System backup downloaded');
            }}
            onToast={pushToast}
          />
          </React.Suspense>
        ) : (
          <>
            <TabPane active={activeTab === 'home'} epoch={tabEpochs.current.home ?? 0}>
              <HomePage
                user={currentUser}
                lang={lang}
                recipes={userAccessibleRecipes}
                pantry={pantry}
                mealPlan={mealPlan}
                shoppingList={shoppingList}
                tasteProfile={tasteProfile}
                communityPosts={communityPosts}
                favoriteIds={favoriteIds}
                onToggleFavorite={toggleFavorite}
                onOpenRecipe={(r) => setDetailRecipe(r)}
                onNavigate={(tab) => {
                  setSubView('none');
                  setActiveTab(tab);
                }}
                onOpenPlanner={(tTab) => {
                  setPlannerTab(tTab);
                  setSubView('planner');
                }}
                onOpenProfile={() => setSubView('profile')}
              />
            </TabPane>

            <TabPane active={activeTab === 'explore'} epoch={tabEpochs.current.explore ?? 0}>
              <ExplorePage
                recipes={publicApprovedRecipes}
                countries={exploreFacets.countries}
                categories={exploreFacets.categories}
                lang={lang}
                favoriteIds={favoriteIds}
                onToggleFavorite={toggleFavorite}
                onOpenRecipe={(r) => setDetailRecipe(r)}
              />
            </TabPane>

            <TabPane active={activeTab === 'kitchen'} epoch={tabEpochs.current.kitchen ?? 0}>
              <MyKitchenPage
                key={`kitchen_${currentUser.id}`}
                ingredients={ingredientsMaster}
                recipes={userAccessibleRecipes}
                dietPrefs={tasteProfile.dietaryPreferences}
                pantry={pantry}
                lang={lang}
                aiDecision={aiKitchenDecision}
                onRecordAIInvocation={(decision, _usedAI, note) =>
                  handleRecordAIInvocation('myKitchen', decision, note)
                }
                onSavePantry={handleSavePantry}
                onOpenRecipe={(r) => setDetailRecipe(r)}
                onAddMissingToShopping={(recipe, shortage) => {
                  // QA07-R02: quantities are already net of the stock, so the shopping toggle never subtracts them again.
                  const incoming = shortage.map(({ ingredient: m, quantity }) => ({
                    nameId: m.nameId,
                    nameEn: m.nameEn,
                    ingredientId: m.ingredientId,
                    quantity,
                    unit: m.unit,
                    sourceLabel: lang === 'id' ? recipe.titleId : recipe.titleEn,
                    quantityBasis: 'pantry-shortage' as const,
                  }));
                  const merged = mergeShoppingItems(shoppingList, incoming);
                  setShoppingList(merged);
                  StorageAdapter.saveUserShoppingList(currentUser.id, merged);
                  pushToast('success', lang === 'id'
                    ? `${incoming.length} kekurangan bahan ditambahkan ke Daftar Belanja`
                    : `${incoming.length} missing item(s) added to the Shopping List`);
                }}
                likedFlavors={tasteProfile.preferredFlavors}
                excludedIngredients={tasteProfile.dislikedIngredients}
              />
            </TabPane>

            <TabPane active={activeTab === 'studio'} epoch={tabEpochs.current.studio ?? 0}>
              <RecipeStudioPage
                key={`studio_${currentUser.id}`}
                user={currentUser}
                personalRecipes={personalRecipes}
                savedRecipes={savedRecipesList}
                categories={categoriesConfig.categories}
                countries={categoriesConfig.countries}
                ingredients={ingredientsMaster}
                lang={lang}
                aiCaptureDecision={aiCaptureDecision}
                aiGenerateDecision={aiGenerateDecision}
                onLogAICapture={(decision, note) => handleRecordAIInvocation('recipeCapture', decision, note)}
                onGenerateAIDraft={(prompt) => {
                  const res = AIRouter.generateSimulatedRecipeDraft(prompt, currentUser, lang, ownerSettings);
                  setOwnerSettings(res.updatedSettings);
                  setAiUsageLogs(StorageAdapter.getAIUsageLogs());
                  return { recipe: res.recipe, decision: res.decision };
                }}
                onSavePersonalRecipe={handleSavePersonalRecipe}
                onDeletePersonalRecipe={handleDeletePersonalRecipe}
                onPublishPersonalRecipe={handlePublishPersonalRecipe}
                onUnpublishPersonalRecipe={handleUnpublishPersonalRecipe}
                onOpenPreview={(r) => setDetailRecipe(r)}
                onMakeItMine={handleMakeItMine}
                onUnsaveRecipe={(id) => toggleSaveRecipe(id)}
                onExplore={() => { setSubView('none'); setActiveTab('explore'); }}
                onToast={pushToast}
              />
            </TabPane>

            <TabPane active={activeTab === 'community'} epoch={tabEpochs.current.community ?? 0}>
              <CommunityPage
                user={currentUser}
                allUsers={users}
                posts={communityPosts}
                publishedCommunityRecipes={publishedCommunityRecipes.filter((r) => r.status === 'published')}
                cooksnapRequest={cooksnapRequest}
                allAvailableRecipes={userAccessibleRecipes}
                ownerSettings={ownerSettings}
                lang={lang}
                favoriteIds={favoriteIds}
                onToggleFavorite={toggleFavorite}
                onOpenRecipe={(r) => setDetailRecipe(r)}
                onCreatePost={async (draft) => {
                  const idNow = langRef.current === 'id';
                  // QA07-R03: with the shared backend the result (and the moderation status) comes from the server only.
                  if (connected) {
                    const sh = sharedRef.current;
                    if (!sh) return { ok: false, message: idNow ? 'Koneksi ke server belum siap. Coba lagi sebentar.' : 'The server connection is not ready. Try again shortly.' };
                    const res = await sh.createPost(draft);
                    if (!res.ok) {
                      const code = (res as { code: string }).code;
                      const message = code === 'invalid_input'
                        ? (idNow ? 'Foto atau cerita tidak valid. Gunakan foto JPG, PNG atau WebP maksimal 2 MB.' : 'The photo or story is not valid. Use a JPG, PNG or WebP photo up to 2 MB.')
                        : code === 'forbidden'
                        ? (idNow ? 'Akunmu belum diizinkan mengunggah Cooksnap.' : 'Your account is not allowed to post a Cooksnap yet.')
                        : (idNow ? 'Cooksnap belum terkirim. Periksa koneksi lalu coba lagi.' : 'The Cooksnap was not sent. Check the connection and try again.');
                      return { ok: false, message };
                    }
                    await refreshPosts(sh);
                    const st = res.value.status;
                    pushToast('success', st === 'approved'
                      ? (idNow ? 'Cooksnap dibagikan ke komunitas.' : 'Cooksnap shared with the community.')
                      : st === 'pending'
                      ? (idNow ? 'Cooksnap terkirim dan menunggu persetujuan Pemilik.' : 'Cooksnap sent and awaiting Owner approval.')
                      : (idNow ? 'Cooksnap terkirim.' : 'Cooksnap sent.'));
                    return { ok: true };
                  }
                  const status = ownerSettings.communityPublishMode === 'direct' ? 'approved' : 'pending';
                  const newPost: CommunityPost = {
                    ...draft,
                    id: `post_${Date.now()}`,
                    likes: [],
                    comments: [],
                    reports: [],
                    status,
                    createdAt: new Date().toISOString(),
                  };
                  const next = [newPost, ...communityPosts];
                  setCommunityPosts(next);
                  StorageAdapter.saveCommunityPosts(next);
                  pushToast(
                    'success',
                    status === 'approved'
                      ? lang === 'id'
                        ? 'Cooksnap dibagikan!'
                        : 'Cooksnap posted!'
                      : lang === 'id'
                      ? 'Cooksnap menunggu persetujuan Pemilik'
                      : 'Cooksnap awaiting Owner moderation'
                  );
                  return { ok: true };
                }}
                onToggleLike={(postId) => {
                  if (connected) {
                    const wasLiked = communityPosts.find((p) => p.id === postId)?.likes.includes(currentUser.id) ?? false;
                    sharedCall(langRef.current === 'id' ? 'Suka' : 'Like', (sh) => sh.setLike(postId, !wasLiked), refreshPosts);
                  }
                  const next = communityPosts.map((p) => {
                    if (p.id !== postId) return p;
                    const likes = p.likes.includes(currentUser.id)
                      ? p.likes.filter((id) => id !== currentUser.id)
                      : [...p.likes, currentUser.id];
                    return { ...p, likes };
                  });
                  setCommunityPosts(next);
                  StorageAdapter.saveCommunityPosts(next);
                }}
                onAddComment={(postId, text) => {
                  if (connected) sharedCall(langRef.current === 'id' ? 'Komentar' : 'Comment', (sh) => sh.addComment(postId, text), refreshPosts);
                  const next = communityPosts.map((p) => {
                    if (p.id !== postId) return p;
                    return {
                      ...p,
                      comments: [
                        ...p.comments,
                        {
                          id: `cmt_${Date.now()}`,
                          authorId: currentUser.id,
                          authorName: currentUser.name,
                          authorAvatar: currentUser.avatarId,
                          text,
                          createdAt: new Date().toISOString(),
                        },
                      ],
                    };
                  });
                  setCommunityPosts(next);
                  StorageAdapter.saveCommunityPosts(next);
                }}
                onDeletePost={(postId) => {
                  // QA07: own Cooksnap delete; the server (RLS) decides, the list refreshes from the server.
                  if (connected) sharedCall(langRef.current === 'id' ? 'Hapus postingan' : 'Delete post', (sh) => sh.deletePost(postId), refreshPosts);
                  const next = communityPosts.filter((p) => p.id !== postId || p.authorId !== currentUser.id);
                  setCommunityPosts(next);
                  StorageAdapter.saveCommunityPosts(next);
                }}
                onReportPost={(postId, reason) => {
                  if (connected) sharedCall(langRef.current === 'id' ? 'Laporan' : 'Report', (sh) => sh.report(postId, reason), refreshPosts);
                  const next = communityPosts.map((p) =>
                    p.id === postId
                      ? {
                          ...p,
                          reports: [
                            ...p.reports,
                            { userId: currentUser.id, reason, createdAt: new Date().toISOString() },
                          ],
                        }
                      : p
                  );
                  setCommunityPosts(next);
                  StorageAdapter.saveCommunityPosts(next);
                  pushToast('info', lang === 'id' ? 'Laporan dikirim ke Pemilik' : 'Report sent to Owner');
                }}
                onToggleFollow={(targetId) => {
                  const following = currentUser.followingIds.includes(targetId);
                  if (connected) sharedCall(langRef.current === 'id' ? 'Ikuti' : 'Follow', (sh) => sh.setFollow(targetId, !following));
                  const nextFollowing = following
                    ? currentUser.followingIds.filter((id) => id !== targetId)
                    : [...currentUser.followingIds, targetId];
                  const nextUsers = users.map((u) => {
                    if (u.id === currentUser.id) return { ...u, followingIds: nextFollowing };
                    if (u.id === targetId) {
                      return { ...u, followersCount: Math.max(0, u.followersCount + (following ? -1 : 1)) };
                    }
                    return u;
                  });
                  setUsers(nextUsers);
                  StorageAdapter.saveUsers(nextUsers);
                }}
              />
            </TabPane>
          </>
        )}
      </main>

      {/* Mobile Floating Liquid Squircle Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-3 left-3 right-3 z-40">
        <LiquidNavbar
          variant="mobile"
          activeTab={activeTab}
          isSubViewActive={subView !== 'none'}
          labels={{
            home: t.nav.home,
            explore: t.nav.explore,
            kitchen: t.nav.kitchen,
            studio: t.nav.studio,
            community: t.nav.community,
          }}
          onSelectTab={(tab) => {
            setSubView('none');
            setActiveTab(tab);
          }}
        />
      </nav>

      {/* Global Smart Recipe Detail Modal */}
      <RecipeDetailModal
        recipe={detailRecipe}
        lang={lang}
        unitSystem={currentUser.preferences.unitSystem}
        isSaved={detailRecipe ? savedIds.includes(detailRecipe.id) : false}
        onClose={() => setDetailRecipe(null)}
        onStartCooking={(recipe, srv) => {
          setDetailRecipe(null);
          setCookingSession({ recipe, servings: srv });
        }}
        onMakeItMine={handleMakeItMine}
        onToggleSave={toggleSaveRecipe}
        onOpenCompleteTable={(recipe) => {
          setDetailRecipe(null);
          setTableModalRecipe(recipe);
          setTableModalOpen(true);
        }}
        onAddToPlanner={(recipe, srv) => handleAddDishesToPlanner([{ recipe, servings: srv }])}
        onAddToShopping={(recipe, srv) => handleAddDishesToShopping([{ recipe, servings: srv }])}
        companions={detailCompanions}
        onOpenRecipe={(r) => setDetailRecipe(r)}
        showOwnerNotes={currentUser.role === 'owner'}
      />

      {/* Module 12: Complete My Table Modal */}
      <CompleteMyTableModal
        open={tableModalOpen}
        initialMainRecipe={tableModalRecipe}
        allRecipes={userAccessibleRecipes}
        dietPrefs={tasteProfile.dietaryPreferences}
        lang={lang}
        aiDecision={aiTableDecision}
        onRecordAIInvocation={(decision, _usedAI, note) =>
          handleRecordAIInvocation('completeMyTable', decision, note)
        }
        onClose={() => setTableModalOpen(false)}
        onPushToPlanner={(dishes, target) => {
          handleAddDishesToPlanner(dishes, target);
          setTableModalOpen(false);
        }}
        onOpenRecipe={(r) => { setTableModalOpen(false); setDetailRecipe(r); }}
        mealPlan={mealPlan}
        likedFlavors={tasteProfile.preferredFlavors}
        excludedIngredients={tasteProfile.dislikedIngredients}
        onPushToShopping={(dishes) => {
          handleAddDishesToShopping(dishes);
          setTableModalOpen(false);
        }}
      />

      {/* Module 09: Full-Screen Immersive Cooking Mode */}
      <CookingModeOverlay
        recipe={cookingSession?.recipe ?? null}
        servings={cookingSession?.servings ?? 4}
        lang={lang}
        timers={timers}
        userId={currentUser.id}
        onClose={() => setCookingSession(null)}
        onShareCooksnap={(r) => {
          setSubView('none');
          setActiveTab('community');
          setCooksnapRequest({ recipeId: r.id, nonce: Date.now() });
        }}
        onStartStepTimer={handleStartStepTimer}
        onPauseTimer={handlePauseTimer}
        onResumeTimer={handleResumeTimer}
        onResetTimer={handleResetTimer}
        onCancelTimer={handleCancelTimer}
        onToast={pushToast}
      />

      {/* Persistent Multi-Timer Floating Dock across all pages */}
      {!cookingSession && (
        <FloatingTimerDock
          timers={timers}
          lang={lang}
          onPause={handlePauseTimer}
          onResume={handleResumeTimer}
          onReset={handleResetTimer}
          onCancel={handleCancelTimer}
          onOpenRecipe={(recipeId) => {
            const found = userAccessibleRecipes.find((r) => r.id === recipeId);
            // QA07-R02: a catalogue summary has no steps yet; the detail loads them, then Cooking Mode offers to resume.
            if (found && found.steps.length === 0) setDetailRecipe(found);
            else if (found) setCookingSession({ recipe: found, servings: found.servings });
          }}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((x) => x.id !== id))}
      />
    </div>
    </CatalogStatusContext.Provider>
    </UserAllergensContext.Provider>
  );
}
