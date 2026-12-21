import { prepareCommunityPhoto } from '../../services/photoPrep';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Flag,
  Loader2,
  Heart,
  MessageCircle,
  MoreVertical,
  RotateCcw,
  Search,
  ShieldAlert,
  Star,
  Upload,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { tDict } from '../../i18n/translations';
import {
  CommunityPost,
  Language,
  OwnerSystemSettings,
  Recipe,
  UserAccount,
} from '../../types/domain';
import { ConfirmDialog, LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { Pagination, pageSlice } from '../ui/Pagination';
import { scrollToListMenu } from '../ui/scrollToListMenu';
import { CulinaryEmptyState, RecipeImage, UserAvatarBadge } from '../ui/IngredientIllustration';
import { RecipeCard } from './RecipeCard';

interface CommunityPageProps {
  user: UserAccount;
  allUsers: UserAccount[];
  posts: CommunityPost[];
  publishedCommunityRecipes: Recipe[];
  allAvailableRecipes: Recipe[];
  ownerSettings: OwnerSystemSettings;
  lang: Language;
  favoriteIds: string[];
  onToggleFavorite: (id: string) => void;
  onOpenRecipe: (recipe: Recipe) => void;
  /** QA07-R03: resolves with the real result (server when connected) so the composer can show errors and retry. */
  onCreatePost: (post: Omit<CommunityPost, 'id' | 'createdAt' | 'likes' | 'comments' | 'reports' | 'status'>) => Promise<{ ok: boolean; message?: string }>;
  onToggleLike: (postId: string) => void;
  onAddComment: (postId: string, text: string) => void;
  onReportPost: (postId: string, reason: string) => void;
  onToggleFollow: (targetUserId: string) => void;
  /** QA07: delete one's own Cooksnap (server RLS decides). */
  onDeletePost?: (postId: string) => void;
  /** QA07-R02: "Bagikan Cooksnap" from Cooking Mode opens this composer for that recipe (nothing is posted). */
  cooksnapRequest?: { recipeId: string; nonce: number } | null;
}

export const CommunityPage: React.FC<CommunityPageProps> = ({
  user,
  allUsers,
  posts,
  publishedCommunityRecipes,
  allAvailableRecipes,
  ownerSettings,
  lang,
  favoriteIds,
  onToggleFavorite,
  onOpenRecipe,
  onCreatePost,
  onToggleLike,
  onAddComment,
  onReportPost,
  onToggleFollow,
  onDeletePost,
  cooksnapRequest,
}) => {
  const t = tDict(lang);
  const [subTab, setSubTab] = useState<'feed' | 'recipes'>('feed');
  const [cooksnapOpen, setCooksnapOpen] = useState(false);
  // QA07-R03: the composer starts empty: no recipe guessed, no built-in photo, no rating until the member picks one.
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [recipeQuery, setRecipeQuery] = useState('');
  const [recipeListOpen, setRecipeListOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [rating, setRating] = useState(0);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [creatorProfile, setCreatorProfile] = useState<UserAccount | null>(null);
  useEffect(() => {
    if (!cooksnapRequest) return;
    openComposer(allAvailableRecipes.some((r) => r.id === cooksnapRequest.recipeId) ? cooksnapRequest.recipeId : '');
    // Only a new request (nonce) opens the composer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cooksnapRequest?.nonce]);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Konten tidak relevan');

  // QA07: compact feed with search, sort, "Postingan Saya" and 16 per page; the full post opens in a dialog.
  const [feedQuery, setFeedQuery] = useState('');
  const [feedSort, setFeedSort] = useState<'newest' | 'popular' | 'rating'>('newest');
  const [mineOnly, setMineOnly] = useState(false);
  const [feedPageNo, setFeedPageNo] = useState(1);
  const [menuPostId, setMenuPostId] = useState<string | null>(null);
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [deletePostId, setDeletePostId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const visiblePosts = useMemo(
    () => posts.filter((p) => p.status === 'approved'),
    [posts]
  );
  const feedItems = useMemo(() => {
    const q = feedQuery.trim().toLowerCase();
    const list = visiblePosts.filter((p) => (!mineOnly || p.authorId === user.id) &&
      (!q || `${p.recipeTitle} ${p.caption} ${p.authorName}`.toLowerCase().includes(q)));
    return [...list].sort((a, b) => feedSort === 'popular' ? (b.likes.length + b.comments.length) - (a.likes.length + a.comments.length)
      : feedSort === 'rating' ? b.rating - a.rating : b.createdAt.localeCompare(a.createdAt));
  }, [visiblePosts, feedQuery, feedSort, mineOnly, user.id]);
  useEffect(() => { setFeedPageNo(1); }, [feedQuery, feedSort, mineOnly]);
  const feedPage = pageSlice(feedItems, feedPageNo, 16);
  const detailPost = detailPostId ? posts.find((p) => p.id === detailPostId) ?? null : null;

  const isIdLang = lang === 'id';
  const selectedRecipe = allAvailableRecipes.find((r) => r.id === selectedRecipeId) ?? null;
  const recipeMatches = useMemo(() => {
    const q = recipeQuery.trim().toLowerCase();
    const list = q
      ? allAvailableRecipes.filter((r) => `${r.titleId} ${r.titleEn}`.toLowerCase().includes(q))
      : allAvailableRecipes;
    return list.slice(0, 8);
  }, [allAvailableRecipes, recipeQuery]);
  const canSubmit = !!selectedRecipe && !!photoUrl && caption.trim().length > 0 && !submitting;

  function openComposer(recipeId: string) {
    setSelectedRecipeId(recipeId);
    setRecipeQuery('');
    setRecipeListOpen(false);
    setCaption('');
    setRating(0);
    setPhotoUrl(null);
    setPhotoError(null);
    setSubmitError(null);
    setCooksnapOpen(true);
  }
  const closeComposer = () => { if (!submittingRef.current) setCooksnapOpen(false); };

  // The photo is only read after the member picks it. It is checked, shrunk to WebP and stripped of EXIF/location
  // on this device before anything is sent; the server still enforces type, size, ownership and quota.
  const onPickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError(isIdLang ? 'Gunakan foto JPG, PNG atau WebP.' : 'Use a JPG, PNG or WebP photo.');
      return;
    }
    const res = await prepareCommunityPhoto(file);
    if (res.ok) { setPhotoUrl(res.dataUrl); return; }
    setPhotoError(res.error === 'too_large'
      ? (isIdLang ? 'Ukuran foto maksimal 10 MB.' : 'The photo can be 10 MB at most.')
      : res.error === 'unsupported'
        ? (isIdLang ? 'Gunakan foto JPG, PNG atau WebP.' : 'Use a JPG, PNG or WebP photo.')
        : (isIdLang ? 'Foto tidak bisa dibaca. Coba foto lain.' : 'The photo could not be read. Try another one.'));
  };

  const handleSubmitCooksnap = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submittingRef.current) return; // one submission at a time
    const rec = selectedRecipe;
    if (!rec || !photoUrl || !photoUrl.startsWith('data:') || !caption.trim()) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await onCreatePost({
        type: 'cooksnap',
        recipeId: rec.id,
        recipeTitle: isIdLang ? rec.titleId : rec.titleEn,
        authorId: user.id,
        authorName: user.name,
        authorAvatar: user.avatarId,
        caption: caption.trim(),
        photoUrl,
        rating,
      });
      if (res.ok) {
        setCooksnapOpen(false);
        setCaption('');
        setPhotoUrl(null);
        setRating(0);
      } else {
        setSubmitError(res.message ?? (isIdLang ? 'Cooksnap belum terkirim. Coba lagi.' : 'The Cooksnap was not sent. Try again.'));
      }
    } catch {
      setSubmitError(isIdLang ? 'Cooksnap belum terkirim. Periksa koneksi lalu coba lagi.' : 'The Cooksnap was not sent. Check the connection and try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {t.community.title}
          </h1>
          <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.community.subtitle}</p>
        </div>

        <LiquidButton variant="primary" onClick={() => openComposer('')}>
          <Camera className="w-4 h-4" />
          {t.community.postCooksnap}
        </LiquidButton>
      </div>

      {ownerSettings.communityPublishMode === 'moderation' && (
        <div className="p-3.5 rounded-2xl bg-[#E7B78A]/25 text-xs font-medium text-[#8E5331] dark:text-[#E7B78A] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{t.community.moderationNotice}</span>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('feed')}
          className={`px-4 py-2 rounded-2xl text-xs font-semibold ${
            subTab === 'feed'
              ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
              : 'bg-white dark:bg-[#18231C] text-[#586B5E] border border-[#304B3B]/10'
          }`}
        >
          Cooksnap ({visiblePosts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('recipes')}
          className={`px-4 py-2 rounded-2xl text-xs font-semibold ${
            subTab === 'recipes'
              ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
              : 'bg-white dark:bg-[#18231C] text-[#586B5E] border border-[#304B3B]/10'
          }`}
        >
          {lang === 'id' ? 'Resep Komunitas' : 'Community Recipes'} ({publishedCommunityRecipes.length})
        </button>
      </div>

      {subTab === 'feed' && visiblePosts.length > 0 && (
        <div ref={listRef} className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
            <input type="search" value={feedQuery} onChange={(e) => setFeedQuery(e.target.value)}
              placeholder={lang === 'id' ? 'Cari resep, caption atau anggota...' : 'Search recipe, caption or member...'}
              aria-label={lang === 'id' ? 'Cari Cooksnap' : 'Search Cooksnaps'}
              className="w-full min-h-[40px] pl-9 pr-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 text-sm" />
          </div>
          <select value={feedSort} onChange={(e) => setFeedSort(e.target.value as typeof feedSort)}
            aria-label={lang === 'id' ? 'Urutkan' : 'Sort'}
            className="min-h-[40px] px-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 text-sm">
            <option value="newest">{lang === 'id' ? 'Terbaru' : 'Newest'}</option>
            <option value="popular">{lang === 'id' ? 'Terpopuler' : 'Most popular'}</option>
            <option value="rating">{lang === 'id' ? 'Rating tertinggi' : 'Highest rated'}</option>
          </select>
          <button type="button" aria-pressed={mineOnly} onClick={() => setMineOnly((v) => !v)}
            className={`min-h-[40px] px-4 rounded-2xl text-sm font-semibold ${mineOnly ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]' : 'bg-white dark:bg-[#18231C] border border-[#304B3B]/12 text-[#586B5E] dark:text-[#A1B3A6]'}`}>
            {lang === 'id' ? 'Postingan Saya' : 'My Posts'}
          </button>
        </div>
      )}

      {subTab === 'feed' ? (
        visiblePosts.length === 0 ? (
          <CulinaryEmptyState
            title={lang === 'id' ? 'Belum ada Cooksnap komunitas' : 'No community Cooksnaps yet'}
            description={
              lang === 'id'
                ? 'Bagikan hasil masakanmu atau tunggu persetujuan unggahan baru dari Pemilik.'
                : 'Share a dish from your kitchen or wait for pending submissions to be approved.'
            }
            actionLabel={t.community.postCooksnap}
            onAction={() => openComposer('')}
          />
        ) : feedItems.length === 0 ? (
          <CulinaryEmptyState compact
            title={lang === 'id' ? 'Tidak ada postingan yang cocok' : 'No matching posts'}
            description={lang === 'id' ? 'Coba kata kunci atau filter lain.' : 'Try another keyword or filter.'} />
        ) : (
        <>
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-4">
          {feedPage.items.map((post) => {
            const author = allUsers.find((u) => u.id === post.authorId);
            const linkedRecipe = allAvailableRecipes.find((r) => r.id === post.recipeId);
            const mine = post.authorId === user.id;
            return (
              <article key={post.id}
                className="rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 overflow-hidden flex flex-col">
                <button type="button" onClick={() => setDetailPostId(post.id)} className="aspect-square w-full overflow-hidden"
                  aria-label={lang === 'id' ? `Lihat ${post.recipeTitle}` : `View ${post.recipeTitle}`}>
                  <RecipeImage src={post.photoUrl} alt={post.recipeTitle} category={linkedRecipe?.category} cuisine={linkedRecipe?.cuisine}
                    className="w-full h-full object-cover" />
                </button>
                <div className="p-3.5 space-y-1.5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" onClick={() => author && setCreatorProfile(author)} className="flex items-center gap-2 min-w-0 text-left">
                      <UserAvatarBadge avatarId={post.authorAvatar} avatarUrl={author?.avatarUrl} name={post.authorName} size="sm" />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">{post.authorName}</span>
                        <span className="block text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                          {new Date(post.createdAt).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                      </span>
                    </button>
                    <div className="relative shrink-0">
                      <button type="button" onClick={() => setMenuPostId(menuPostId === post.id ? null : post.id)}
                        aria-label={lang === 'id' ? 'Menu postingan' : 'Post menu'} aria-expanded={menuPostId === post.id}
                        className="p-1.5 rounded-xl text-[#586B5E] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {menuPostId === post.id && (
                        <div className="absolute right-0 top-8 z-20 w-44 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/12 shadow-lg p-1 text-xs font-semibold">
                          <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]"
                            onClick={() => { setMenuPostId(null); setDetailPostId(post.id); }}>{lang === 'id' ? 'Lihat' : 'View'}</button>
                          {mine && onDeletePost && (
                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl text-[#C65243] hover:bg-[#C65243]/10"
                              onClick={() => { setMenuPostId(null); setDeletePostId(post.id); }}>{lang === 'id' ? 'Hapus' : 'Delete'}</button>
                          )}
                          {!mine && (
                            <button type="button" className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF8F2] dark:hover:bg-[#24342B]"
                              onClick={() => { setMenuPostId(null); setReportTargetId(post.id); }}>{t.community.report}</button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="font-display text-sm font-semibold text-[#304B3B] dark:text-[#DDE7D5] truncate">{post.recipeTitle}</p>
                  <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] line-clamp-2 flex-1">{post.caption}</p>
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6] tabular-nums pt-1">
                    {post.rating > 0 && <span className="inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-[#E7B78A] text-[#E7B78A]" />{post.rating.toFixed(1)}</span>}
                    <span className="inline-flex items-center gap-1"><Heart className={`w-3.5 h-3.5 ${post.likes.includes(user.id) ? 'fill-[#C65243] text-[#C65243]' : ''}`} />{post.likes.length}</span>
                    <span className="inline-flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" />{post.comments.length}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <Pagination page={feedPage.page} totalPages={feedPage.totalPages} lang={lang}
          onPage={(p) => { setFeedPageNo(p); scrollToListMenu(listRef.current); }} />
        </>
        )
      ) : publishedCommunityRecipes.length === 0 ? (
        <CulinaryEmptyState
          title={lang === 'id' ? 'Belum ada resep komunitas' : 'No published community recipes yet'}
          description={
            lang === 'id'
              ? 'Terbitkan resep pribadimu dari Studio Resep untuk dibagikan kepada sesama anggota.'
              : 'Publish one of your personal recipes from Recipe Studio to share with members.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
          {publishedCommunityRecipes.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              lang={lang}
              isFavorite={favoriteIds.includes(r.id)}
              onToggleFavorite={onToggleFavorite}
              onOpen={onOpenRecipe}
            />
          ))}
        </div>
      )}

      {/* QA07-R03: Unggah Cooksnap — the member's own photo only; nothing is sent before "Unggah Cooksnap". */}
      <ModalShell open={cooksnapOpen} onClose={closeComposer} maxWidth="max-w-lg" title={isIdLang ? 'Unggah Cooksnap' : 'Upload Cooksnap'}>
        <form onSubmit={handleSubmitCooksnap} className="p-5 sm:p-6 space-y-5" aria-busy={submitting}>
          {/* A. Recipe */}
          <div className="space-y-1.5">
            <label htmlFor="cooksnap-recipe" className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isIdLang ? 'Resep yang Dimasak' : 'Recipe Cooked'}</label>
            {selectedRecipe && !recipeListOpen ? (
              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15">
                <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0">
                  <RecipeImage src={selectedRecipe.imageUrl} alt={isIdLang ? selectedRecipe.titleId : selectedRecipe.titleEn} category={selectedRecipe.category} cuisine={selectedRecipe.cuisine} className="w-full h-full object-cover" />
                </div>
                <p className="flex-1 min-w-0 text-sm font-semibold text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-2">{isIdLang ? selectedRecipe.titleId : selectedRecipe.titleEn}</p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => { setRecipeListOpen(true); setRecipeQuery(''); }}
                  className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]"
                >
                  {isIdLang ? 'Ganti' : 'Change'}
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E] dark:text-[#A1B3A6] pointer-events-none" />
                <input
                  id="cooksnap-recipe"
                  type="text"
                  role="combobox"
                  aria-expanded={true}
                  aria-controls="cooksnap-recipe-list"
                  aria-autocomplete="list"
                  autoComplete="off"
                  value={recipeQuery}
                  onChange={(e) => setRecipeQuery(e.target.value)}
                  onFocus={() => setRecipeListOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (recipeMatches[0]) { setSelectedRecipeId(recipeMatches[0].id); setRecipeListOpen(false); }
                    }
                  }}
                  placeholder={isIdLang ? 'Cari resep yang dimasak...' : 'Search the recipe you cooked...'}
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm text-[#1E2E24] dark:text-[#EDF2EC]"
                />
                <div id="cooksnap-recipe-list" role="listbox" aria-label={isIdLang ? 'Hasil pencarian resep' : 'Recipe results'} className="mt-1.5 max-h-48 overflow-y-auto rounded-2xl border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 divide-y divide-[#304B3B]/8 dark:divide-[#DDE7D5]/10" style={{ scrollbarWidth: 'thin' }}>
                  {recipeMatches.length === 0 ? (
                    <p className="p-3 text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isIdLang ? 'Resep tidak ditemukan.' : 'No recipe found.'}</p>
                  ) : recipeMatches.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      role="option"
                      aria-selected={r.id === selectedRecipeId}
                      onClick={() => { setSelectedRecipeId(r.id); setRecipeListOpen(false); }}
                      className="w-full min-h-[44px] px-3 py-2 text-left text-sm text-[#1E2E24] dark:text-[#EDF2EC] hover:bg-[#DDE7D5]/50 dark:hover:bg-[#24342B]"
                    >
                      {isIdLang ? r.titleId : r.titleEn}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* B. Photo: the member's own file only */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isIdLang ? 'Foto Masakan' : 'Dish Photo'}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              tabIndex={-1}
              onChange={(e) => { onPickPhoto(e.target.files?.[0]); e.target.value = ''; }}
            />
            {photoUrl ? (
              <div className="space-y-2">
                <div className="rounded-2xl overflow-hidden bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
                  <img src={photoUrl} alt={isIdLang ? 'Pratinjau foto masakan' : 'Dish photo preview'} className="w-full max-h-60 object-contain" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <LiquidButton variant="secondary" size="sm" disabled={submitting} onClick={() => fileInputRef.current?.click()}>
                    <Camera className="w-4 h-4" /> {isIdLang ? 'Ganti Foto' : 'Change Photo'}
                  </LiquidButton>
                  <LiquidButton variant="ghost" size="sm" disabled={submitting} onClick={() => { setPhotoUrl(null); setPhotoError(null); }}>
                    {isIdLang ? 'Hapus Foto' : 'Remove Photo'}
                  </LiquidButton>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-[#73967B]/70 bg-[#DDE7D5]/25 dark:bg-[#24342B]/40 p-5 flex flex-col items-center text-center gap-2">
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-[#18231C] inline-flex items-center justify-center text-[#304B3B] dark:text-[#DDE7D5]">
                  <Camera className="w-6 h-6" />
                </span>
                <p className="text-sm font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">{isIdLang ? 'Tambahkan foto masakanmu' : 'Add a photo of your dish'}</p>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{isIdLang ? 'Ambil foto atau pilih dari galeri perangkat.' : 'Take a photo or pick one from your device gallery.'}</p>
                <LiquidButton variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-4 h-4" /> {isIdLang ? 'Pilih Foto' : 'Choose Photo'}
                </LiquidButton>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isIdLang ? 'JPG, PNG atau WebP, maksimal 2 MB.' : 'JPG, PNG or WebP, up to 2 MB.'}</p>
              </div>
            )}
            {photoError && <p role="alert" className="text-xs font-semibold text-[#9B2C2C] dark:text-[#F2A7A7]">{photoError}</p>}
          </div>

          {/* C. Rating (optional in the existing contract; none selected by default) */}
          <fieldset className="space-y-1.5">
            <legend className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isIdLang ? 'Penilaian Resep' : 'Recipe Rating'}</legend>
            <div className="flex gap-1" role="radiogroup" aria-label={isIdLang ? 'Penilaian Resep' : 'Recipe Rating'}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={isIdLang ? `${n} bintang` : `${n} star${n > 1 ? 's' : ''}`}
                  disabled={submitting}
                  onClick={() => setRating(rating === n ? 0 : n)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7B78A]"
                >
                  <Star className={`w-7 h-7 ${n <= rating ? 'fill-[#E7B78A] text-[#C98A52]' : 'fill-transparent text-[#586B5E] dark:text-[#A1B3A6]'}`} strokeWidth={1.75} />
                </button>
              ))}
            </div>
          </fieldset>

          {/* D. Story */}
          <div className="space-y-1.5">
            <label htmlFor="cooksnap-story" className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isIdLang ? 'Cerita Memasak' : 'Cooking Story'}</label>
            <textarea
              id="cooksnap-story"
              rows={3}
              required
              maxLength={1000}
              disabled={submitting}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={isIdLang ? 'Bagaimana hasil masakanmu hari ini?' : 'How did your dish turn out today?'}
              className="w-full p-3 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm text-[#1E2E24] dark:text-[#EDF2EC]"
            />
            <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isIdLang ? 'Foto dan cerita akan dibagikan ke komunitas Descip.' : 'The photo and story will be shared with the Descip community.'}</p>
          </div>

          {submitError && (
            <div role="alert" className="p-3 rounded-2xl bg-[#F8E1DC] dark:bg-[#3A2422] text-sm text-[#7A2E22] dark:text-[#F2C1B8] flex flex-wrap items-center justify-between gap-2">
              <span>{submitError}</span>
              <LiquidButton variant="secondary" size="sm" disabled={!canSubmit} onClick={() => void handleSubmitCooksnap()}>
                <RotateCcw className="w-4 h-4" /> {isIdLang ? 'Coba Lagi' : 'Try Again'}
              </LiquidButton>
            </div>
          )}

          {/* E. Footer */}
          <div className="flex gap-2 sm:justify-end">
            <LiquidButton variant="ghost" size="md" className="flex-1 sm:flex-none" disabled={submitting} onClick={closeComposer}>
              {t.common.cancel}
            </LiquidButton>
            <LiquidButton type="submit" variant="primary" size="md" className="flex-1 sm:flex-none" disabled={!canSubmit}>
              {submitting ? (<><Loader2 className="w-4 h-4 animate-spin" /> {isIdLang ? 'Mengunggah...' : 'Uploading...'}</>) : (isIdLang ? 'Unggah Cooksnap' : 'Upload Cooksnap')}
            </LiquidButton>
          </div>
        </form>
      </ModalShell>

      {/* QA07: Cooksnap detail */}
      <ModalShell open={!!detailPost} onClose={() => setDetailPostId(null)} maxWidth="max-w-2xl" title={detailPost?.recipeTitle}>
        {detailPost && (
          <div className="p-5 space-y-4">
            <RecipeImage src={detailPost.photoUrl} alt={detailPost.recipeTitle} className="w-full max-h-[60vh] object-contain rounded-2xl bg-[#FAF8F2] dark:bg-[#111914]" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <UserAvatarBadge avatarId={detailPost.authorAvatar} name={detailPost.authorName} size="sm" />
                <span className="text-sm font-semibold truncate">{detailPost.authorName}</span>
                <span className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                  {new Date(detailPost.createdAt).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              </div>
              {detailPost.rating > 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold"><Star className="w-3.5 h-3.5 fill-[#E7B78A] text-[#E7B78A]" />{detailPost.rating.toFixed(1)}</span>}
            </div>
            {(() => { const r = allAvailableRecipes.find((x) => x.id === detailPost.recipeId); return r ? (
              <button type="button" onClick={() => { setDetailPostId(null); onOpenRecipe(r); }} className="font-display text-lg font-semibold text-[#304B3B] dark:text-[#DDE7D5] hover:underline text-left">
                {detailPost.recipeTitle}
              </button>) : <p className="font-display text-lg font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{detailPost.recipeTitle}</p>; })()}
            <p className="text-sm leading-relaxed">{detailPost.caption}</p>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <button type="button" onClick={() => onToggleLike(detailPost.id)}
                className={`inline-flex items-center gap-1.5 ${detailPost.likes.includes(user.id) ? 'text-[#C65243]' : 'text-[#586B5E] dark:text-[#A1B3A6]'}`}>
                <Heart className={`w-4 h-4 ${detailPost.likes.includes(user.id) ? 'fill-current' : ''}`} />
                <span className="tabular-nums">{detailPost.likes.length}</span>
              </button>
              <span className="inline-flex items-center gap-1.5 text-[#586B5E] dark:text-[#A1B3A6]"><MessageCircle className="w-4 h-4" /><span className="tabular-nums">{detailPost.comments.length}</span></span>
            </div>
            {detailPost.comments.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {detailPost.comments.map((c) => (
                  <div key={c.id} className="text-xs text-[#586B5E] dark:text-[#A1B3A6]"><strong className="text-[#1E2E24] dark:text-[#EDF2EC]">{c.authorName}:</strong> {c.text}</div>
                ))}
              </div>
            )}
            <form className="flex gap-2" onSubmit={(e) => {
              e.preventDefault();
              const text = commentDrafts[detailPost.id]?.trim();
              if (!text) return;
              onAddComment(detailPost.id, text);
              setCommentDrafts((d) => ({ ...d, [detailPost.id]: '' }));
            }}>
              <input type="text" value={commentDrafts[detailPost.id] || ''} onChange={(e) => setCommentDrafts((d) => ({ ...d, [detailPost.id]: e.target.value }))}
                placeholder={lang === 'id' ? 'Tulis komentar hangat...' : 'Write a warm comment...'}
                aria-label={lang === 'id' ? 'Komentar' : 'Comment'}
                className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#111914] border border-[#304B3B]/12 text-xs" />
              <LiquidButton type="submit" variant="secondary" size="sm">{lang === 'id' ? 'Kirim' : 'Post'}</LiquidButton>
            </form>
          </div>
        )}
      </ModalShell>

      <ConfirmDialog
        open={!!deletePostId}
        title={lang === 'id' ? 'Hapus postingan?' : 'Delete post?'}
        description={lang === 'id' ? 'Cooksnap ini akan dihapus dari komunitas beserta like dan komentarnya.' : 'This Cooksnap is removed from the community together with its likes and comments.'}
        confirmLabel={lang === 'id' ? 'Hapus' : 'Delete'}
        cancelLabel={lang === 'id' ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setDeletePostId(null)}
        onConfirm={() => { if (deletePostId && onDeletePost) onDeletePost(deletePostId); setDeletePostId(null); }}
      />

      {/* Creator Profile Modal */}
      <ModalShell
        open={!!creatorProfile}
        onClose={() => setCreatorProfile(null)}
        maxWidth="max-w-md"
        title={creatorProfile?.name}
      >
        {creatorProfile && (
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-4">
              <UserAvatarBadge avatarId={creatorProfile.avatarId} avatarUrl={creatorProfile.avatarUrl} name={creatorProfile.name} size="lg" />
              <div>
                <h4 className="font-display text-lg font-semibold">{creatorProfile.name}</h4>
                <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{creatorProfile.location}</p>
                <p className="text-xs font-medium text-[#73967B] mt-0.5 tabular-nums">
                  {creatorProfile.followersCount} followers
                </p>
              </div>
            </div>
            <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{creatorProfile.bio}</p>
            {creatorProfile.id !== user.id && (
              <LiquidButton variant="primary" onClick={() => onToggleFollow(creatorProfile.id)} className="w-full">
                {user.followingIds.includes(creatorProfile.id) ? t.community.following : t.community.follow}
              </LiquidButton>
            )}
          </div>
        )}
      </ModalShell>

      {/* Report Content Modal */}
      <ModalShell
        open={!!reportTargetId}
        onClose={() => setReportTargetId(null)}
        maxWidth="max-w-md"
        title={t.community.report}
      >
        <div className="p-6 space-y-4">
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full px-3 py-2.5 rounded-2xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-sm"
          >
            <option value="Konten tidak relevan">Konten tidak relevan / Off-topic</option>
            <option value="Foto tidak sesuai">Foto tidak sesuai / Misleading</option>
            <option value="Bahasa kurang sopan">Bahasa kurang sopan / Inappropriate</option>
          </select>
          <div className="flex justify-end gap-2">
            <LiquidButton variant="ghost" onClick={() => setReportTargetId(null)}>
              {t.common.cancel}
            </LiquidButton>
            <LiquidButton
              variant="danger"
              onClick={() => {
                if (reportTargetId) onReportPost(reportTargetId, reportReason);
                setReportTargetId(null);
              }}
            >
              {t.community.report}
            </LiquidButton>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
