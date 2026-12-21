import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  LayoutList,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipForward,
  XCircle,
} from 'lucide-react';
import {
  buildExportCatalog,
  buildExportManifest,
  computeCatalogTrackerStats,
  downloadAuditZipPackage,
  mapCategoryIdToAppCategory,
  resolveEffectiveEntryState,
} from '../../services/catalogService';
import {
  CatalogImageCheckpoint,
  DiskImageProbeResult,
  ImageManifestData,
  Language,
  OfficialCatalogData,
  OfficialCatalogImageStatus,
  OfficialCatalogRecipeEntry,
  OfficialCatalogReviewStatus,
  Recipe,
} from '../../types/domain';
import { BarUnfold, CountUp, LiquidButton, ModalShell } from '../ui/MotionPrimitives';

interface CatalogImageTrackerPanelProps {
  lang: Language;
  catalog: OfficialCatalogData | null;
  manifest: ImageManifestData | null;
  diskProbes: Record<string, DiskImageProbeResult>;
  checkpoints: Record<string, CatalogImageCheckpoint>;
  uploadedWebpUrls?: Record<string, string>;
  officialRecipesMap?: Map<string, Recipe>;
  onUpdateCheckpoint: (
    recipeId: string,
    reviewStatus: OfficialCatalogReviewStatus,
    notes?: string,
    manualFailed?: boolean,
    regenerationQueued?: boolean
  ) => void;
  onBulkUpdateCheckpoints: (updates: CatalogImageCheckpoint[]) => void;
  onEditCatalogRecipe?: (entry: OfficialCatalogRecipeEntry) => void;
  onRefreshProbes: (extraIds?: string[]) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

type TrackerViewMode = 'gallery' | 'list';
type TrackerScopeFilter = 'v1_active' | 'pilot20' | 'reserve' | 'all';
type TrackerStatusFilter =
  | 'all'
  | 'pending'
  | 'failed'
  | 'generated'
  | 'approved'
  | 'needs_review'
  | 'regeneration_required';

export const CatalogImageTrackerPanel: React.FC<CatalogImageTrackerPanelProps> = ({
  lang,
  catalog,
  manifest,
  diskProbes,
  checkpoints,
  uploadedWebpUrls = {},
  officialRecipesMap,
  onUpdateCheckpoint,
  onBulkUpdateCheckpoints,
  onEditCatalogRecipe,
  onRefreshProbes,
  onToast,
}) => {
  const isId = lang === 'id';
  const [scopeFilter, setScopeFilter] = useState<TrackerScopeFilter>('v1_active');
  const [statusFilter, setStatusFilter] = useState<TrackerStatusFilter>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<TrackerViewMode>('gallery');
  const [pageSize, setPageSize] = useState<12 | 24 | 48>(12);
  const [page, setPage] = useState(1);
  const [verifying, setVerifying] = useState(false);
  const [downloadingAuditZip, setDownloadingAuditZip] = useState(false);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Image Review Modal state
  const [previewRecipeId, setPreviewRecipeId] = useState<string | null>(null);
  const [reviewNoteDraft, setReviewNoteDraft] = useState('');
  const [visualCueOpen, setVisualCueOpen] = useState(false);

  const stats = useMemo(() => {
    if (!catalog || !manifest) return null;
    return computeCatalogTrackerStats(catalog, manifest, checkpoints, diskProbes, uploadedWebpUrls);
  }, [catalog, manifest, checkpoints, diskProbes, uploadedWebpUrls]);

  const manifestMap = useMemo(() => {
    const map = new Map<string, ImageManifestData['items'][number]>();
    manifest?.items.forEach((it) => map.set(it.recipe_id, it));
    return map;
  }, [manifest]);

  const pilotSet = useMemo(() => new Set(catalog?.pilot_recipe_ids || []), [catalog]);

  const v1ScopeIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    const scopeIds = catalog?.v1_scope_ids || manifest?.v1_scope_ids || [];
    scopeIds.forEach((id, idx) => map.set(id, idx));
    return map;
  }, [catalog, manifest]);

  const reserveSet = useMemo(() => {
    const ids = catalog?.expansion_reserve_ids || manifest?.expansion_reserve_ids || [];
    return new Set(ids);
  }, [catalog, manifest]);

  const allResolvedEntries = useMemo(() => {
    if (!catalog) return [];
    return catalog.recipes.map((entry) => ({
      entry,
      resolved: resolveEffectiveEntryState(
        entry,
        manifestMap.get(entry.recipe_id),
        checkpoints[entry.recipe_id],
        diskProbes[entry.recipe_id],
        uploadedWebpUrls[entry.recipe_id]
      ),
    }));
  }, [catalog, manifestMap, checkpoints, diskProbes, uploadedWebpUrls]);

  const enrichedEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allResolvedEntries.filter(({ entry, resolved }) => {
      if (scopeFilter === 'v1_active' && v1ScopeIndexMap.size > 0 && !v1ScopeIndexMap.has(entry.recipe_id)) {
        return false;
      }
      if (scopeFilter === 'pilot20' && !pilotSet.has(entry.recipe_id)) return false;
      if (scopeFilter === 'reserve' && !reserveSet.has(entry.recipe_id)) return false;
      if (countryFilter !== 'all' && entry.cuisine_country_code !== countryFilter) return false;
      if (
        q &&
        !`${entry.recipe_id} ${entry.title} ${entry.cuisine_country} ${entry.category_label_id} ${mapCategoryIdToAppCategory(entry.category_id)}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      if (statusFilter !== 'all' && resolved.effectiveImageStatus !== statusFilter) {
        return false;
      }
      return true;
    });

    if (scopeFilter === 'v1_active' && v1ScopeIndexMap.size > 0) {
      filtered.sort(
        (a, b) =>
          (v1ScopeIndexMap.get(a.entry.recipe_id) ?? 99999) -
          (v1ScopeIndexMap.get(b.entry.recipe_id) ?? 99999)
      );
    }

    return filtered;
  }, [allResolvedEntries, scopeFilter, countryFilter, search, statusFilter, pilotSet, v1ScopeIndexMap, reserveSet]);

  const totalPages = Math.max(1, Math.ceil(enrichedEntries.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = enrichedEntries.slice((safePage - 1) * pageSize, safePage * pageSize);

  const previewIndex = useMemo(() => {
    if (!previewRecipeId) return -1;
    return enrichedEntries.findIndex((item) => item.entry.recipe_id === previewRecipeId);
  }, [enrichedEntries, previewRecipeId]);

  const activePreviewItem = useMemo(() => {
    if (!previewRecipeId) return null;
    if (previewIndex >= 0) return enrichedEntries[previewIndex];
    return allResolvedEntries.find((item) => item.entry.recipe_id === previewRecipeId) || null;
  }, [previewRecipeId, previewIndex, enrichedEntries, allResolvedEntries]);

  const openReviewModal = useCallback(
    (entry: OfficialCatalogRecipeEntry, notes: string) => {
      setReviewNoteDraft(notes);
      setPreviewRecipeId(entry.recipe_id);
    },
    []
  );

  // Navigate to Prev / Next or Next Unreviewed in review modal
  const findNextItem = useCallback(
    (fromId: string, onlyUnreviewedGenerated: boolean, direction: 1 | -1 = 1) => {
      const list = enrichedEntries.length > 0 ? enrichedEntries : allResolvedEntries;
      if (list.length === 0) return null;
      const curIdx = list.findIndex((item) => item.entry.recipe_id === fromId);
      const start = curIdx >= 0 ? curIdx : 0;

      if (onlyUnreviewedGenerated) {
        for (let offset = 1; offset < list.length; offset += 1) {
          const candidate = list[(start + offset) % list.length];
          if (
            candidate.resolved.fileExists &&
            candidate.resolved.effectiveImageStatus === 'generated' &&
            candidate.entry.recipe_id !== fromId
          ) {
            return candidate;
          }
        }
        // Fallback across full catalog if current filter has no remaining unreviewed generated images
        const fullIdx = allResolvedEntries.findIndex((item) => item.entry.recipe_id === fromId);
        const fullStart = fullIdx >= 0 ? fullIdx : 0;
        for (let offset = 1; offset < allResolvedEntries.length; offset += 1) {
          const candidate = allResolvedEntries[(fullStart + offset) % allResolvedEntries.length];
          if (
            candidate.resolved.fileExists &&
            candidate.resolved.effectiveImageStatus === 'generated' &&
            candidate.entry.recipe_id !== fromId
          ) {
            return candidate;
          }
        }
        return null;
      }

      const nextIdx = (start + direction + list.length) % list.length;
      if (list[nextIdx]?.entry.recipe_id === fromId && list.length === 1) return null;
      return list[nextIdx] || null;
    },
    [enrichedEntries, allResolvedEntries]
  );

  const handleStepPreview = useCallback(
    (direction: 1 | -1) => {
      if (!activePreviewItem) return;
      const list = enrichedEntries.length > 0 ? enrichedEntries : allResolvedEntries;
      const curIdx = list.findIndex((item) => item.entry.recipe_id === activePreviewItem.entry.recipe_id);
      if (curIdx === -1) return;
      const nextIdx = curIdx + direction;
      if (nextIdx < 0 || nextIdx >= list.length) return;
      const nextItem = list[nextIdx];
      openReviewModal(nextItem.entry, nextItem.resolved.reviewNotes);
    },
    [activePreviewItem, enrichedEntries, allResolvedEntries, openReviewModal]
  );

  const handleApproveAndContinue = useCallback(() => {
    if (!activePreviewItem) return;
    const { entry, resolved } = activePreviewItem;
    if (!resolved.fileExists) {
      onToast(
        'warning',
        isId ? 'Berkas gambar belum tersedia' : 'Image file missing on disk',
        isId
          ? `Tidak dapat menyetujui ${entry.recipe_id} sebelum berkas ${entry.image_expected_path} diverifikasi.`
          : `Cannot approve ${entry.recipe_id} until ${entry.image_expected_path} is verified on disk.`
      );
      return;
    }

    onUpdateCheckpoint(entry.recipe_id, 'approved', reviewNoteDraft, false, false);
    const nextUnreviewed = findNextItem(entry.recipe_id, true, 1);

    if (nextUnreviewed) {
      openReviewModal(nextUnreviewed.entry, nextUnreviewed.resolved.reviewNotes);
      onToast(
        'success',
        `${entry.recipe_id} ${isId ? 'disetujui' : 'approved'}`,
        isId
          ? `Membuka gambar berikutnya: ${nextUnreviewed.entry.recipe_id}`
          : `Opened next unreviewed: ${nextUnreviewed.entry.recipe_id}`
      );
    } else {
      setPreviewRecipeId(null);
      onToast(
        'success',
        `${entry.recipe_id} ${isId ? 'disetujui' : 'approved'}`,
        isId
          ? 'Semua gambar siap tinjau dalam daftar saat ini telah ditinjau.'
          : 'All generated images in the current queue have been reviewed.'
      );
    }
  }, [activePreviewItem, reviewNoteDraft, onUpdateCheckpoint, findNextItem, openReviewModal, onToast, isId]);

  const handleSkipAndContinue = useCallback(() => {
    if (!activePreviewItem) return;
    const list = enrichedEntries.length > 0 ? enrichedEntries : allResolvedEntries;
    const curIdx = list.findIndex((item) => item.entry.recipe_id === activePreviewItem.entry.recipe_id);
    if (curIdx >= 0 && curIdx + 1 < list.length) {
      const nextItem = list[curIdx + 1];
      openReviewModal(nextItem.entry, nextItem.resolved.reviewNotes);
    } else {
      setPreviewRecipeId(null);
      onToast('info', isId ? 'Tinjauan dilewati (akhir daftar)' : 'Skipped (reached end of list)');
    }
  }, [activePreviewItem, enrichedEntries, allResolvedEntries, openReviewModal, onToast, isId]);

  const handleQueueRegenAndContinue = useCallback(() => {
    if (!activePreviewItem) return;
    const { entry } = activePreviewItem;
    // Only marks for future replacement in checkpoint — NEVER triggers API call and NEVER deletes existing .webp!
    onUpdateCheckpoint(entry.recipe_id, 'needs_review', reviewNoteDraft, false, true);
    const list = enrichedEntries.length > 0 ? enrichedEntries : allResolvedEntries;
    const curIdx = list.findIndex((item) => item.entry.recipe_id === entry.recipe_id);
    const nextItem = curIdx >= 0 && curIdx + 1 < list.length ? list[curIdx + 1] : null;

    if (nextItem) {
      openReviewModal(nextItem.entry, nextItem.resolved.reviewNotes);
    } else {
      setPreviewRecipeId(null);
    }
    onToast(
      'info',
      `${entry.recipe_id}: ${isId ? 'Ditandai untuk regenerasi' : 'Queued for regeneration'}`,
      isId
        ? 'Gambar yang ada tetap dipertahankan sampai penggantinya terverifikasi.'
        : 'Existing image file preserved until replacement is verified.'
    );
  }, [activePreviewItem, reviewNoteDraft, onUpdateCheckpoint, enrichedEntries, allResolvedEntries, openReviewModal, onToast, isId]);

  // Keyboard shortcuts for Review Modal that safely ignore text input focus
  useEffect(() => {
    if (!activePreviewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        handleStepPreview(-1);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSkipAndContinue();
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleApproveAndContinue();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleQueueRegenAndContinue();
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setVisualCueOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePreviewItem,
    handleStepPreview,
    handleSkipAndContinue,
    handleApproveAndContinue,
    handleQueueRegenAndContinue,
  ]);

  if (!catalog || !manifest || !stats) {
    return (
      <div className="p-6 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 text-sm text-[#586B5E]">
        {isId
          ? 'Memuat katalog resmi 1.000 resep & manifest gambar...'
          : 'Loading 1,000-recipe catalog & image manifest...'}
      </div>
    );
  }

  const downloadJson = (data: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportManifest = () => {
    const out = buildExportManifest(catalog, manifest, checkpoints, diskProbes);
    downloadJson(out, 'image-manifest-v1.json');
    onToast(
      'success',
      isId ? 'Manifest produksi gambar diekspor' : 'Image production manifest exported',
      `${stats.completedImages} / ${stats.activeV1Target} (${stats.approvedImages} ${isId ? 'disetujui' : 'approved'})`
    );
  };

  const handleExportCatalog = () => {
    const out = buildExportCatalog(catalog, manifest, checkpoints, diskProbes);
    downloadJson(out, 'official-catalog-v1.json');
    onToast('success', isId ? 'Katalog resmi (1.000 draf) diekspor' : 'Official catalog (1,000 drafts) exported');
  };

  const handleExportCompletedAssetsBundle = () => {
    const outManifest = buildExportManifest(catalog, manifest, checkpoints, diskProbes);
    const completedAssets = outManifest.items.filter(
      (it) =>
        it.status === 'generated' ||
        it.status === 'approved' ||
        it.status === 'regeneration_required'
    );
    downloadJson(
      {
        catalog_id: catalog.catalog_id,
        exported_at: new Date().toISOString(),
        verified_image_count: completedAssets.length,
        approved_count: completedAssets.filter((it) => it.status === 'approved').length,
        regeneration_queued_count: completedAssets.filter((it) => it.regeneration_queued).length,
        asset_directory: 'public/images/',
        assets: completedAssets.map((it) => ({
          recipe_id: it.recipe_id,
          expected_path: it.expected_path,
          public_url: `/${it.expected_path}`,
          status: it.status,
          regeneration_queued: !!it.regeneration_queued,
          review_notes: it.review_notes || null,
          reviewed_at: it.reviewed_at || null,
          bytes: it.bytes,
          width: it.width,
          height: it.height,
          sha256: it.sha256,
        })),
      },
      'descip-verified-images-bundle.json'
    );
    onToast(
      'success',
      isId ? 'Daftar aset gambar terverifikasi diekspor' : 'Verified image asset manifest exported',
      `${completedAssets.length} ${isId ? 'berkas WebP terverifikasi' : 'verified WebP files'}`
    );
  };

  const handleDownloadAuditZip = async () => {
    if (downloadingAuditZip) return;
    setDownloadingAuditZip(true);
    try {
      const { bytes } = await downloadAuditZipPackage();
      const mb = (bytes / (1024 * 1024)).toFixed(1);
      onToast(
        'success',
        isId ? 'Paket Audit ZIP diunduh' : 'Audit ZIP package downloaded',
        `Dapur_Kami_Recipe_Audit_V1.zip (${mb} MB)`
      );
    } catch (err) {
      onToast(
        'error',
        isId ? 'Gagal mengunduh Paket Audit ZIP' : 'Failed to download Audit ZIP package',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setDownloadingAuditZip(false);
    }
  };

  const handleVerifyDisk = async () => {
    setVerifying(true);
    try {
      const visibleIds = pageItems.map((x) => x.entry.recipe_id);
      await onRefreshProbes(visibleIds);
      onToast(
        'info',
        isId ? 'Pemeriksaan berkas fisik selesai' : 'Disk image verification complete',
        isId
          ? `${stats.completedImages} berkas WebP terverifikasi di public/images/`
          : `${stats.completedImages} WebP files verified in public/images/`
      );
    } finally {
      setVerifying(false);
    }
  };

  const toggleSelect = (recipeId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(recipeId)) next.delete(recipeId);
      else next.add(recipeId);
      return next;
    });
  };

  const handleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelectedOnPage = pageItems.length > 0 && pageItems.every((p) => next.has(p.entry.recipe_id));
      if (allSelectedOnPage) {
        pageItems.forEach((p) => next.delete(p.entry.recipe_id));
      } else {
        pageItems.forEach((p) => next.add(p.entry.recipe_id));
      }
      return next;
    });
  };

  const handleSelectAllGeneratedReviewable = () => {
    const ids = enrichedEntries
      .filter((x) => x.resolved.fileExists && x.resolved.effectiveImageStatus !== 'failed')
      .map((x) => x.entry.recipe_id);
    setSelectedIds(new Set(ids));
    onToast(
      'info',
      isId ? `${ids.length} gambar terverifikasi dipilih` : `${ids.length} verified images selected`
    );
  };

  const handleBulkApproveSelected = () => {
    if (selectedIds.size === 0) return;
    const now = new Date().toISOString();
    const updates: CatalogImageCheckpoint[] = [];
    let skippedMissing = 0;

    allResolvedEntries.forEach(({ entry, resolved }) => {
      if (!selectedIds.has(entry.recipe_id)) return;
      if (!resolved.fileExists || resolved.effectiveImageStatus === 'failed') {
        skippedMissing += 1;
        return;
      }
      updates.push({
        recipe_id: entry.recipe_id,
        review_status: 'approved',
        review_notes: resolved.reviewNotes || undefined,
        manual_failed: false,
        regeneration_queued: false,
        updated_at: now,
      });
    });

    if (updates.length === 0) {
      onToast(
        'warning',
        isId ? 'Tidak ada gambar valid untuk disetujui' : 'No valid images to approve',
        isId
          ? 'Gambar yang dipilih belum memiliki berkas .webp terverifikasi.'
          : 'Selected entries do not have verified .webp files on disk yet.'
      );
      return;
    }

    onBulkUpdateCheckpoints(updates);
    setSelectedIds(new Set());
    onToast(
      'success',
      isId ? `${updates.length} gambar disetujui massal` : `${updates.length} images bulk-approved`,
      skippedMissing > 0
        ? isId
          ? `${skippedMissing} entri dilewati karena berkas belum tersedia.`
          : `${skippedMissing} entries skipped because files are missing.`
        : undefined
    );
  };

  const handleBulkQueueRegenSelected = () => {
    if (selectedIds.size === 0) return;
    const now = new Date().toISOString();
    const updates: CatalogImageCheckpoint[] = [];

    allResolvedEntries.forEach(({ entry, resolved }) => {
      if (!selectedIds.has(entry.recipe_id)) return;
      updates.push({
        recipe_id: entry.recipe_id,
        review_status: 'needs_review',
        review_notes: resolved.reviewNotes || undefined,
        manual_failed: false,
        regeneration_queued: true,
        updated_at: now,
      });
    });

    if (updates.length > 0) {
      onBulkUpdateCheckpoints(updates);
      setSelectedIds(new Set());
      onToast(
        'info',
        isId
          ? `${updates.length} gambar ditandai untuk regenerasi`
          : `${updates.length} images queued for regeneration`,
        isId
          ? 'Gambar yang sudah ada tetap dipertahankan di disk.'
          : 'Existing verified image files remain preserved on disk.'
      );
    }
  };

  const statusBadgeMeta = (status: OfficialCatalogImageStatus) => {
    switch (status) {
      case 'approved':
        return {
          label: isId ? 'Disetujui' : 'Approved',
          cls: 'bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]',
        };
      case 'generated':
        return {
          label: isId ? 'Dihasilkan · Siap Tinjau' : 'Generated · Awaiting Review',
          cls: 'bg-[#73967B]/20 text-[#304B3B] dark:bg-[#73967B]/25 dark:text-[#B8D1BD]',
        };
      case 'needs_review':
        return {
          label: isId ? 'Perlu Tinjauan' : 'Needs Review',
          cls: 'bg-[#E7B78A]/35 text-[#7A4A21] dark:bg-[#E7B78A]/20 dark:text-[#F4CEA8]',
        };
      case 'regeneration_required':
        return {
          label: isId ? 'Perlu Regenerasi' : 'Regeneration Required',
          cls: 'bg-[#E7B78A]/50 text-[#7A4A21] dark:bg-[#E7B78A]/25 dark:text-[#F4CEA8]',
        };
      case 'failed':
        return {
          label: isId ? 'Gagal Produksi' : 'Generation Failed',
          cls: 'bg-[#C65243]/15 text-[#C65243] dark:text-[#F29C91]',
        };
      default:
        return {
          label: isId ? 'Belum Ada' : 'Missing',
          cls: 'bg-[#304B3B]/8 text-[#586B5E] dark:bg-[#FAF8F2]/10 dark:text-[#A1B3A6]',
        };
    }
  };

  // Accurate floating-point progress percentages using Active V1 denominator (540)
  const productionPct = stats.v1CompletionPercent;
  const pilotPct = (stats.pilotCompleted / Math.max(1, stats.pilotTotal)) * 100;
  const approvalOfV1Pct = (stats.approvedImages / Math.max(1, stats.activeV1Target)) * 100;

  const formatPct = (val: number) => (val >= 10 || val === 0 ? `${val.toFixed(1).replace(/\.0$/, '')}%` : `${val.toFixed(1)}%`);

  const allCurrentPageSelected =
    pageItems.length > 0 && pageItems.every((item) => selectedIds.has(item.entry.recipe_id));

  const reviewQueueCurrent = activePreviewItem
    ? enrichedEntries.findIndex((i) => i.entry.recipe_id === activePreviewItem.entry.recipe_id)
    : -1;
  const reviewQueueTotal = enrichedEntries.length;

  return (
    <div className="space-y-5">
      {/* Draft Isolation & Export Controls Header */}
      <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#304B3B] text-[#FAF8F2]">
              {catalog.catalog_id}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]">
              {isId
                ? `Target Rilis V1: ${stats.activeV1Target} · Cadangan: ${stats.expansionReserveTotal}`
                : `V1 Release Target: ${stats.activeV1Target} · Reserve: ${stats.expansionReserveTotal}`}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#E7B78A]/35 text-[#7A4A21] dark:text-[#F4CEA8]">
              {isId ? 'Draf Terisolasi · Tersembunyi dari Pengguna' : 'Isolated Drafts · Hidden from Users'}
            </span>
          </div>
          <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
            {isId
              ? `Katalog induk mempertahankan ${stats.masterCatalogTotal.toLocaleString('id-ID')} ID permanen (${stats.activeV1Target} Target V1 aktif + ${stats.expansionReserveTotal} Cadangan Ekspansi). Progres dihitung dari berkas .webp lokal terverifikasi.`
              : `Master catalog retains ${stats.masterCatalogTotal.toLocaleString()} permanent IDs (${stats.activeV1Target} Active V1 Target + ${stats.expansionReserveTotal} Expansion Reserve). Progress counts physically verified local .webp files.`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <LiquidButton size="sm" variant="secondary" onClick={handleVerifyDisk} disabled={verifying}>
            <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
            {isId ? 'Verifikasi Berkas' : 'Verify Files'}
          </LiquidButton>
          <LiquidButton size="sm" variant="ghost" onClick={handleExportCatalog}>
            <Download className="w-3.5 h-3.5" />
            {isId ? 'Ekspor Katalog' : 'Export Catalog'}
          </LiquidButton>
          <LiquidButton size="sm" variant="ghost" onClick={handleExportManifest}>
            <FileCheck2 className="w-3.5 h-3.5" />
            {isId ? 'Ekspor Manifest' : 'Export Manifest'}
          </LiquidButton>
          <LiquidButton size="sm" variant="ghost" onClick={handleExportCompletedAssetsBundle}>
            <Download className="w-3.5 h-3.5" />
            {isId ? 'Bundel Aset WebP' : 'WebP Asset List'}
          </LiquidButton>
          <LiquidButton
            size="sm"
            variant="primary"
            onClick={handleDownloadAuditZip}
            disabled={downloadingAuditZip}
          >
            <Download className={`w-3.5 h-3.5 ${downloadingAuditZip ? 'animate-bounce' : ''}`} />
            {downloadingAuditZip
              ? isId
                ? 'Mengunduh ZIP...'
                : 'Downloading ZIP...'
              : isId
                ? 'Unduh Audit ZIP'
                : 'Download Audit ZIP'}
          </LiquidButton>
        </div>
      </div>

      {/* V1 540 Scope & Production Status KPI Grid (9 Cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5">
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
            {isId ? 'Katalog Induk' : 'Master Catalog'}
          </p>
          <p className="font-display text-xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC] tabular-nums">
            <CountUp target={stats.masterCatalogTotal} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#304B3B] text-[#FAF8F2] border border-[#304B3B]">
          <p className="text-[11px] text-[#DDE7D5]">{isId ? 'Target V1 Aktif' : 'Active V1 Target'}</p>
          <p className="font-display text-xl font-semibold tabular-nums">
            <CountUp target={stats.activeV1Target} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
            {isId ? 'Cadangan Ekspansi' : 'Expansion Reserve'}
          </p>
          <p className="font-display text-xl font-semibold text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
            <CountUp target={stats.expansionReserveTotal} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#DDE7D5]/55 dark:bg-[#1F2D24] border border-[#73967B]/25">
          <p className="text-[11px] text-[#304B3B] dark:text-[#B8D1BD]">
            {isId ? 'Gambar Tersedia' : 'Existing Images'}
          </p>
          <p className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC] tabular-nums">
            <CountUp target={stats.completedImages} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Disetujui' : 'Approved'}</p>
          <p className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#DDE7D5] tabular-nums">
            <CountUp target={stats.approvedImages} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#73967B]/20">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
            {isId ? 'Menunggu Tinjauan' : 'Awaiting Review'}
          </p>
          <p className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#B8D1BD] tabular-nums">
            <CountUp target={stats.generatedAwaitingReview} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Belum Ada' : 'Missing Images'}</p>
          <p className="font-display text-xl font-semibold text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
            <CountUp target={stats.missingImages} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Perlu Tinjauan' : 'Needs Review'}</p>
          <p className="font-display text-xl font-semibold text-[#8A4E16] dark:text-[#F4CEA8] tabular-nums">
            <CountUp target={stats.needsReviewImages} />
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
            {isId ? 'Wajib Regenerasi' : 'Regen Required'}
          </p>
          <p className="font-display text-xl font-semibold text-[#C65243] dark:text-[#F29C91] tabular-nums">
            <CountUp target={stats.regenerationRequiredImages} />
          </p>
        </div>
      </div>

      {/* V1 540 Completion Progress Bars + Country Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-3.5">
          {/* 1. Overall V1 Image Completion (Denominator: 540) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{isId ? 'Kelengkapan Gambar V1 (Target 540)' : 'Overall V1 Image Completion (Target 540)'}</span>
              <span className="font-mono tabular-nums text-[#304B3B] dark:text-[#DDE7D5]">
                {stats.completedImages} / {stats.activeV1Target} ({formatPct(productionPct)})
              </span>
            </div>
            <BarUnfold percent={productionPct} colorClass="bg-[#73967B]" heightClass="h-2.5" />
          </div>

          {/* 2. Pilot 20 Progress */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{isId ? 'Progres Batch Pilot (20 Resep)' : 'Pilot Progress (20 Recipes)'}</span>
              <span className="font-mono tabular-nums text-[#304B3B] dark:text-[#DDE7D5]">
                {stats.pilotCompleted} / {stats.pilotTotal} ({formatPct(pilotPct)})
              </span>
            </div>
            <BarUnfold percent={pilotPct} colorClass="bg-[#304B3B] dark:bg-[#83A88B]" heightClass="h-2.5" />
          </div>

          {/* 3. Owner Approval Progress (vs 540 V1 Target) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{isId ? 'Persetujuan Pemilik (Target V1)' : 'Owner Approval (V1 Target)'}</span>
              <span className="font-mono tabular-nums text-[#8A4E16] dark:text-[#F4CEA8]">
                {stats.approvedImages} / {stats.activeV1Target} ({formatPct(approvalOfV1Pct)})
              </span>
            </div>
            <BarUnfold percent={approvalOfV1Pct} colorClass="bg-[#D68B49]" heightClass="h-2.5" />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="p-2.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10">
              <p className="text-[10px] uppercase tracking-wider text-[#73967B]">
                {isId ? 'Terakhir Selesai' : 'Last Completed ID'}
              </p>
              <p className="font-mono font-semibold text-sm mt-0.5">{stats.lastCompletedId || '—'}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10">
              <p className="text-[10px] uppercase tracking-wider text-[#73967B]">
                {isId ? 'Prioritas Berikutnya' : 'Next Pending ID'}
              </p>
              <p className="font-mono font-semibold text-sm mt-0.5">{stats.nextPendingId || '—'}</p>
            </div>
          </div>

          {stats.nextBatchIds.length > 0 && (
            <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 text-[11px]">
              <span className="font-semibold text-[#586B5E] dark:text-[#A1B3A6] mr-1.5">
                {isId ? 'Batch Produksi Berikutnya:' : 'Next Production Batch:'}
              </span>
              <span className="font-mono text-[#304B3B] dark:text-[#DDE7D5]">
                {stats.nextBatchIds.join(', ')}
              </span>
            </div>
          )}
        </div>

        {/* Country Breakdown (Strictly Active V1 540 Target) */}
        <div className="lg:col-span-6 p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold">
              {isId ? 'Kemajuan per Negara (Target V1: 540 Resep)' : 'Progress by Country (V1 Target: 540 Recipes)'}
            </p>
            {countryFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setCountryFilter('all');
                  setPage(1);
                }}
                className="text-[11px] font-semibold text-[#73967B] hover:underline"
              >
                {isId ? 'Reset Negara' : 'Reset Country'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {stats.countryBreakdown.map((c) => {
              const pct = c.total > 0 ? Math.round((c.completed / c.total) * 100) : 0;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => {
                    setScopeFilter('v1_active');
                    setCountryFilter((prev) => (prev === c.code ? 'all' : c.code));
                    setPage(1);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    countryFilter === c.code
                      ? 'bg-[#DDE7D5]/75 dark:bg-[#24342B] border-[#304B3B]'
                      : 'bg-white dark:bg-[#18231C] border-[#304B3B]/10 hover:border-[#73967B]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{c.code}</span>
                    <span className="font-mono tabular-nums text-[11px] text-[#73967B]">
                      {c.completed}/{c.total} ({pct}%)
                    </span>
                  </div>
                  <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate">{c.country}</p>
                  <p className="text-[10px] text-[#73967B] mt-0.5 tabular-nums">
                    {c.approved} {isId ? 'disetujui' : 'approved'} · {c.remaining} {isId ? 'kurang' : 'missing'}
                    {c.regenerationRequired > 0 ? ` · ${c.regenerationRequired} regen` : ''}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filters + View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#FAF8F2] dark:bg-[#111914] p-1 border border-[#304B3B]/12 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setScopeFilter('v1_active');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                scopeFilter === 'v1_active' ? 'bg-[#304B3B] text-[#FAF8F2]' : 'text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              {isId ? `Target V1 (${stats.activeV1Target})` : `Active V1 (${stats.activeV1Target})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setScopeFilter('pilot20');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                scopeFilter === 'pilot20' ? 'bg-[#304B3B] text-[#FAF8F2]' : 'text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              Pilot 20
            </button>
            <button
              type="button"
              onClick={() => {
                setScopeFilter('reserve');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                scopeFilter === 'reserve' ? 'bg-[#304B3B] text-[#FAF8F2]' : 'text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              {isId ? `Cadangan (${stats.expansionReserveTotal})` : `Reserve (${stats.expansionReserveTotal})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setScopeFilter('all');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                scopeFilter === 'all' ? 'bg-[#304B3B] text-[#FAF8F2]' : 'text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              {isId ? `Semua (${stats.masterCatalogTotal})` : `Master (${stats.masterCatalogTotal})`}
            </button>
          </div>

          <select
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setPage(1);
            }}
            aria-label={isId ? 'Filter negara' : 'Country filter'}
            className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
          >
            <option value="all">{isId ? 'Semua Negara' : 'All Countries'}</option>
            {stats.countryBreakdown.map((c) => (
              <option key={c.code} value={c.code}>
                {c.country} ({c.code})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as TrackerStatusFilter);
              setPage(1);
            }}
            aria-label={isId ? 'Filter status gambar' : 'Image status filter'}
            className="px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
          >
            <option value="all">{isId ? 'Semua Status (6)' : 'All Statuses (6)'}</option>
            <option value="generated">{isId ? 'Menunggu Tinjauan (Generated)' : 'Generated (Awaiting Review)'}</option>
            <option value="approved">{isId ? 'Disetujui' : 'Approved'}</option>
            <option value="needs_review">{isId ? 'Perlu Tinjauan' : 'Needs Review'}</option>
            <option value="regeneration_required">{isId ? 'Perlu Regenerasi' : 'Regeneration Required'}</option>
            <option value="pending">{isId ? 'Belum Ada (Missing)' : 'Missing'}</option>
            <option value="failed">{isId ? 'Gagal Produksi' : 'Generation Failed'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#586B5E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={isId ? 'Cari ID atau nama resep...' : 'Search ID or title...'}
              className="pl-8 pr-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs w-52"
            />
          </div>

          <div className="inline-flex rounded-xl bg-[#FAF8F2] dark:bg-[#111914] p-1 border border-[#304B3B]/12">
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              title={isId ? 'Tampilan Galeri' : 'Gallery View'}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                viewMode === 'gallery' ? 'bg-[#304B3B] text-[#FAF8F2]' : 'text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {isId ? 'Galeri' : 'Gallery'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title={isId ? 'Tampilan Daftar' : 'List View'}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                viewMode === 'list' ? 'bg-[#304B3B] text-[#FAF8F2]' : 'text-[#586B5E] dark:text-[#A1B3A6]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              {isId ? 'Daftar' : 'List'}
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Selection & Actions Bar */}
      <div className="px-3.5 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSelectPage}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 font-semibold inline-flex items-center gap-1.5 hover:border-[#73967B]"
          >
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border ${
                allCurrentPageSelected
                  ? 'bg-[#304B3B] border-[#304B3B] text-white'
                  : 'border-[#73967B]/60'
              }`}
            >
              {allCurrentPageSelected && <Check className="w-3 h-3" />}
            </span>
            {allCurrentPageSelected
              ? isId
                ? 'Batal Pilih Halaman'
                : 'Deselect Page'
              : isId
                ? 'Pilih Halaman Ini'
                : 'Select Page'}
          </button>

          <button
            type="button"
            onClick={handleSelectAllGeneratedReviewable}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 font-semibold hover:border-[#73967B]"
          >
            {isId ? 'Pilih Semua Gambar Terverifikasi' : 'Select All Verified Images'}
          </button>

          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2.5 py-1.5 rounded-xl text-[#C65243] font-semibold hover:bg-[#C65243]/10"
            >
              {isId ? `Bersihkan (${selectedIds.size})` : `Clear (${selectedIds.size})`}
            </button>
          )}
        </div>

        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#304B3B] dark:text-[#DDE7D5] tabular-nums">
              {selectedIds.size} {isId ? 'dipilih' : 'selected'}
            </span>
            <LiquidButton size="sm" variant="primary" onClick={handleBulkApproveSelected}>
              <ShieldCheck className="w-3.5 h-3.5" />
              {isId ? 'Setujui Massal' : 'Bulk Approve'}
            </LiquidButton>
            <LiquidButton size="sm" variant="secondary" onClick={handleBulkQueueRegenSelected}>
              <RotateCcw className="w-3.5 h-3.5" />
              {isId ? 'Antrekan Regenerasi' : 'Queue Regeneration'}
            </LiquidButton>
          </div>
        )}
      </div>

      {/* Gallery View or List View */}
      {pageItems.length === 0 ? (
        <div className="p-8 rounded-2xl border border-[#304B3B]/10 bg-[#FAF8F2]/60 dark:bg-[#111914]/60 text-center text-xs text-[#586B5E] dark:text-[#A1B3A6]">
          {isId ? 'Tidak ada entri katalog yang cocok dengan filter.' : 'No catalog entries match the active filter.'}
        </div>
      ) : viewMode === 'gallery' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pageItems.map(({ entry, resolved }) => {
            const pill = statusBadgeMeta(resolved.effectiveImageStatus);
            const isPilot = pilotSet.has(entry.recipe_id);
            const isReserve = reserveSet.has(entry.recipe_id);
            const isSelected = selectedIds.has(entry.recipe_id);
            const authoredRecipe = officialRecipesMap?.get(entry.recipe_id);

            return (
              <div
                key={entry.recipe_id}
                className={`rounded-2xl overflow-hidden border transition-all flex flex-col justify-between bg-[#FAF8F2] dark:bg-[#111914] ${
                  isSelected
                    ? 'border-[#304B3B] ring-2 ring-[#304B3B]/25 dark:border-[#83A88B]'
                    : 'border-[#304B3B]/12 hover:border-[#73967B]/50'
                }`}
              >
                <div>
                  <div className="relative aspect-[4/3] w-full bg-[#EAEFE3] dark:bg-[#18231C] overflow-hidden group">
                    {resolved.fileExists && resolved.imageSrc ? (
                      <button
                        type="button"
                        onClick={() => openReviewModal(entry, resolved.reviewNotes)}
                        className="w-full h-full block"
                      >
                        <img
                          src={resolved.imageSrc}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openReviewModal(entry, resolved.reviewNotes)}
                        className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-[#73967B] gap-1.5"
                      >
                        <ImageIcon className="w-7 h-7 opacity-45" />
                        <span className="text-[11px] font-semibold">
                          {resolved.effectiveImageStatus === 'failed'
                            ? isId
                              ? 'Produksi Gagal'
                              : 'Generation Failed'
                            : isId
                              ? 'Gambar Belum Ada'
                              : 'Image Missing'}
                        </span>
                        <span className="text-[10px] font-mono opacity-75">{entry.image_expected_path}</span>
                      </button>
                    )}

                    {/* Top-left selection checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(entry.recipe_id);
                      }}
                      aria-label={isId ? `Pilih ${entry.recipe_id}` : `Select ${entry.recipe_id}`}
                      className={`absolute top-2.5 left-2.5 w-7 h-7 rounded-xl flex items-center justify-center border shadow-sm transition-colors ${
                        isSelected
                          ? 'bg-[#304B3B] border-[#304B3B] text-white'
                          : 'bg-white/90 dark:bg-[#18231C]/90 border-[#304B3B]/25 text-transparent hover:border-[#304B3B]'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>

                    {/* Top-right status pill */}
                    <span className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-lg text-[10px] font-semibold shadow-sm ${pill.cls}`}>
                      {pill.label}
                    </span>

                    {/* Bottom metadata strip on actual image */}
                    {resolved.fileExists && (
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                        <span className="px-2 py-0.5 rounded-md bg-black/60 text-white font-mono text-[10px] backdrop-blur-xs">
                          {resolved.width || 1024}×{resolved.height || 768}
                        </span>
                        {resolved.bytes && (
                          <span className="px-2 py-0.5 rounded-md bg-black/60 text-white font-mono text-[10px] backdrop-blur-xs">
                            {Math.round(resolved.bytes / 1024)} KB
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                        {entry.recipe_id}
                      </span>
                      {isPilot && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#304B3B]/10 text-[#304B3B] dark:bg-[#DDE7D5]/15 dark:text-[#DDE7D5]">
                          Pilot
                        </span>
                      )}
                      {isReserve && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E7B78A]/35 text-[#7A4A21] dark:text-[#F4CEA8]">
                          {isId ? 'Cadangan' : 'Reserve'}
                        </span>
                      )}
                      {authoredRecipe && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#DDE7D5] text-[#304B3B]">
                          {authoredRecipe.status === 'published'
                            ? isId
                              ? 'Terbit'
                              : 'Published'
                            : isId
                              ? 'Konten Draf'
                              : 'Draft Content'}
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-base font-semibold leading-snug text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-1">
                      {entry.title}
                    </h4>
                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate">
                      {entry.cuisine_country} · {isId ? entry.category_label_id : mapCategoryIdToAppCategory(entry.category_id)}
                    </p>
                  </div>
                </div>

                <div className="px-3.5 pb-3.5 pt-2 border-t border-[#304B3B]/8 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openReviewModal(entry, resolved.reviewNotes)}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-semibold hover:border-[#73967B] inline-flex items-center justify-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {isId ? 'Tinjau' : 'Review'}
                  </button>
                  {onEditCatalogRecipe && (
                    <button
                      type="button"
                      onClick={() => onEditCatalogRecipe(entry)}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-semibold hover:border-[#73967B] inline-flex items-center gap-1"
                      title={isId ? 'Sunting Resep di Editor Lengkap' : 'Edit Recipe in Full Editor'}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isId ? 'Resep' : 'Recipe'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-[#304B3B]/10 rounded-2xl border border-[#304B3B]/10 bg-[#FAF8F2]/60 dark:bg-[#111914]/60 overflow-hidden">
          {pageItems.map(({ entry, resolved }) => {
            const pill = statusBadgeMeta(resolved.effectiveImageStatus);
            const isPilot = pilotSet.has(entry.recipe_id);
            const isReserve = reserveSet.has(entry.recipe_id);
            const isSelected = selectedIds.has(entry.recipe_id);
            return (
              <div
                key={entry.recipe_id}
                className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-[#DDE7D5]/30 dark:bg-[#1F2D24]/60'
                    : 'hover:bg-white/70 dark:hover:bg-[#18231C]/70'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleSelect(entry.recipe_id)}
                    aria-label={isId ? `Pilih ${entry.recipe_id}` : `Select ${entry.recipe_id}`}
                    className={`w-5 h-5 rounded-md shrink-0 flex items-center justify-center border transition-colors ${
                      isSelected
                        ? 'bg-[#304B3B] border-[#304B3B] text-white'
                        : 'bg-white dark:bg-[#18231C] border-[#73967B]/50 text-transparent hover:border-[#304B3B]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => openReviewModal(entry, resolved.reviewNotes)}
                    className="w-20 h-15 rounded-xl overflow-hidden shrink-0 border border-[#304B3B]/15 bg-[#EAEFE3] dark:bg-[#1E2B23] flex items-center justify-center relative group"
                  >
                    {resolved.fileExists && resolved.imageSrc ? (
                      <img
                        src={resolved.imageSrc}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-[#73967B] p-1">
                        <ImageIcon className="w-4 h-4 opacity-50" />
                        <span className="text-[9px] font-mono mt-0.5">{isId ? 'Kosong' : 'Missing'}</span>
                      </div>
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
                        {entry.recipe_id}
                      </span>
                      <p className="text-sm font-semibold truncate">{entry.title}</p>
                      {isPilot && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#304B3B]/10 text-[#304B3B] dark:bg-[#DDE7D5]/15 dark:text-[#DDE7D5]">
                          Pilot
                        </span>
                      )}
                      {isReserve && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#E7B78A]/35 text-[#7A4A21] dark:text-[#F4CEA8]">
                          {isId ? 'Cadangan' : 'Reserve'}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${pill.cls}`}>
                        {pill.label}
                      </span>
                    </div>
                    <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] truncate">
                      {entry.cuisine_country} · {isId ? entry.category_label_id : mapCategoryIdToAppCategory(entry.category_id)} ·{' '}
                      <span className="font-mono">{entry.image_expected_path}</span>
                      {resolved.bytes ? ` · ${resolved.width || 1024}×${resolved.height || 768} · ${Math.round(resolved.bytes / 1024)} KB` : ''}
                    </p>
                    {resolved.reviewNotes && (
                      <p className="text-[11px] text-[#73967B] truncate">
                        {isId ? 'Catatan:' : 'Note:'} {resolved.reviewNotes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {resolved.fileExists && resolved.imageSrc && (
                    <a
                      href={resolved.imageSrc}
                      download={`${entry.recipe_id}.webp`}
                      className="p-2 rounded-xl text-xs bg-white dark:bg-[#18231C] border border-[#304B3B]/12 hover:border-[#73967B] text-[#304B3B] dark:text-[#DDE7D5]"
                      title={isId ? 'Unduh WebP' : 'Download WebP'}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {onEditCatalogRecipe && (
                    <button
                      type="button"
                      onClick={() => onEditCatalogRecipe(entry)}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-semibold hover:border-[#73967B] inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isId ? 'Sunting' : 'Edit'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openReviewModal(entry, resolved.reviewNotes)}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 text-xs font-semibold hover:border-[#73967B]"
                  >
                    {isId ? 'Tinjau' : 'Inspect'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Single-Row Pagination with 12 / 24 / 48 Page Size */}
      <div className="flex items-center justify-between gap-2 pt-1 text-xs flex-nowrap overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <span className="text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
            {enrichedEntries.length === 0
              ? '0'
              : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, enrichedEntries.length)} / ${enrichedEntries.length}`}
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value) as 12 | 24 | 48);
              setPage(1);
            }}
            aria-label={isId ? 'Jumlah per halaman' : 'Items per page'}
            className="px-2 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-medium"
          >
            <option value={12}>12 / {isId ? 'hal' : 'page'}</option>
            <option value={24}>24 / {isId ? 'hal' : 'page'}</option>
            <option value={48}>48 / {isId ? 'hal' : 'page'}</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-xl border border-[#304B3B]/15 disabled:opacity-40 hover:bg-[#FAF8F2] dark:hover:bg-[#111914]"
            aria-label={isId ? 'Halaman sebelumnya' : 'Previous page'}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 font-mono tabular-nums">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-xl border border-[#304B3B]/15 disabled:opacity-40 hover:bg-[#FAF8F2] dark:hover:bg-[#111914]"
            aria-label={isId ? 'Halaman berikutnya' : 'Next page'}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Enhanced Image Review Modal */}
      <ModalShell
        open={!!activePreviewItem}
        onClose={() => setPreviewRecipeId(null)}
        maxWidth="max-w-4xl"
        title={
          activePreviewItem
            ? `${activePreviewItem.entry.recipe_id} — ${activePreviewItem.entry.title}`
            : ''
        }
      >
        {activePreviewItem &&
          (() => {
            const { entry, resolved } = activePreviewItem;
            const statusMeta = statusBadgeMeta(resolved.effectiveImageStatus);

            return (
              <div className="p-5 sm:p-6 space-y-5">
                {/* Top Navigation & Technical Metadata Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#304B3B]/10">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`px-2.5 py-0.5 rounded-lg font-semibold ${statusMeta.cls}`}>
                      {statusMeta.label}
                    </span>
                    <span className="font-mono px-2.5 py-0.5 rounded-lg bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
                      {resolved.fileExists
                        ? `${resolved.width || 1024}×${resolved.height || 768} px`
                        : isId
                          ? 'Resolusi —'
                          : 'Resolution —'}
                    </span>
                    <span className="font-mono px-2.5 py-0.5 rounded-lg bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10">
                      {resolved.bytes ? `${Math.round(resolved.bytes / 1024)} KB` : '— KB'}
                    </span>
                    <span className="text-[#586B5E] dark:text-[#A1B3A6]">
                      {entry.cuisine_country} · {isId ? entry.category_label_id : mapCategoryIdToAppCategory(entry.category_id)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {reviewQueueCurrent >= 0 && (
                      <span className="text-xs font-mono text-[#586B5E] dark:text-[#A1B3A6] mr-1 tabular-nums">
                        {reviewQueueCurrent + 1} / {reviewQueueTotal}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={reviewQueueCurrent <= 0}
                      onClick={() => handleStepPreview(-1)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 hover:border-[#73967B]"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      {isId ? 'Sebelumnya' : 'Previous'}
                    </button>
                    <button
                      type="button"
                      disabled={reviewQueueCurrent < 0 || reviewQueueCurrent >= reviewQueueTotal - 1}
                      onClick={() => handleStepPreview(1)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 hover:border-[#73967B]"
                    >
                      {isId ? 'Berikutnya' : 'Next'}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Large Preview Frame */}
                <div className="aspect-[4/3] max-h-[480px] w-full mx-auto rounded-2xl overflow-hidden bg-[#EAEFE3] dark:bg-[#18231C] border border-[#304B3B]/12 flex items-center justify-center">
                  {resolved.fileExists && resolved.imageSrc ? (
                    <img
                      src={resolved.imageSrc}
                      alt={entry.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-[#FAF8F2] dark:bg-[#111914]"
                    />
                  ) : (
                    <div className="text-center p-8 space-y-2 text-[#586B5E] dark:text-[#A1B3A6]">
                      <ImageIcon className="w-10 h-10 mx-auto opacity-45" />
                      <p className="text-sm font-semibold">
                        {resolved.effectiveImageStatus === 'failed'
                          ? isId
                            ? 'Produksi gambar ditandai gagal'
                            : 'Image generation marked failed'
                          : isId
                            ? 'Berkas gambar belum tersedia di disk'
                            : 'Image asset not generated yet'}
                      </p>
                      <p className="text-xs font-mono">{entry.image_expected_path}</p>
                    </div>
                  )}
                </div>

                {/* Collapsible Visual Cue + V1 Visual Description */}
                <div className="rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setVisualCueOpen((prev) => !prev)}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]"
                  >
                    <span>{isId ? 'Panduan Visual & Deskripsi V1' : 'Visual Cue & V1 Description'}</span>
                    {visualCueOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {visualCueOpen && (
                    <div className="px-4 pb-3 pt-1 text-xs text-[#586B5E] dark:text-[#A1B3A6] border-t border-[#304B3B]/8 leading-relaxed space-y-1.5">
                      {catalog.v1_visual_descriptions?.[entry.recipe_id] && (
                        <p className="text-[#1E2E24] dark:text-[#EDF2EC] font-medium">
                          {catalog.v1_visual_descriptions[entry.recipe_id]}
                        </p>
                      )}
                      <p>{entry.visual_cue}</p>
                    </div>
                  )}
                </div>

                {/* Optional Review Notes */}
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {isId ? 'Catatan Tinjauan (Opsional)' : 'Review Notes (Optional)'}
                  </label>
                  <textarea
                    rows={2}
                    value={reviewNoteDraft}
                    onChange={(e) => setReviewNoteDraft(e.target.value)}
                    placeholder={
                      isId
                        ? 'Contoh: Pencahayaan hangat dan komposisi akurat, atau catat bagian yang perlu diperbaiki...'
                        : 'e.g., Warm lighting & accurate plating, or note any framing issues for regeneration...'
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/15 text-xs"
                  />
                </div>

                {/* Primary Review Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#304B3B]/10">
                  <div className="flex flex-wrap items-center gap-2">
                    <LiquidButton
                      size="sm"
                      variant="secondary"
                      onClick={handleQueueRegenAndContinue}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {isId ? 'Tandai Regenerasi & Lanjut' : 'Mark for Regeneration & Continue'}
                    </LiquidButton>

                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCheckpoint(entry.recipe_id, 'needs_review', reviewNoteDraft, false, false);
                        onToast(
                          'info',
                          `${entry.recipe_id}: ${isId ? 'Ditandai perlu tinjauan' : 'Marked Needs Review'}`
                        );
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-[#8A4E16] dark:text-[#F4CEA8] hover:bg-[#E7B78A]/20 inline-flex items-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {isId ? 'Perlu Tinjauan' : 'Needs Review'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCheckpoint(entry.recipe_id, 'rejected', reviewNoteDraft, true, false);
                        onToast(
                          'warning',
                          `${entry.recipe_id}: ${isId ? 'Ditandai gagal' : 'Marked generation failed'}`
                        );
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-[#C65243] hover:bg-[#C65243]/10 inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {isId ? 'Tandai Gagal' : 'Mark Failed'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <LiquidButton size="sm" variant="ghost" onClick={handleSkipAndContinue}>
                      <SkipForward className="w-3.5 h-3.5" />
                      {isId ? 'Lewati' : 'Skip'}
                    </LiquidButton>
                    <LiquidButton
                      size="sm"
                      variant="primary"
                      disabled={!resolved.fileExists}
                      onClick={handleApproveAndContinue}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isId ? 'Setujui & Lanjutkan' : 'Approve & Continue'}
                    </LiquidButton>
                  </div>
                </div>

                {/* Safe Keyboard Shortcut Legend */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#73967B] pt-1">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Keyboard className="w-3.5 h-3.5" />
                    {isId ? 'Pintasan:' : 'Shortcuts:'}
                  </span>
                  <span>← / J : {isId ? 'Sebelumnya' : 'Previous'}</span>
                  <span>→ / S : {isId ? 'Lewati' : 'Skip'}</span>
                  <span>A : {isId ? 'Setujui & Lanjut' : 'Approve & Continue'}</span>
                  <span>R : {isId ? 'Regenerasi & Lanjut' : 'Queue Regen & Continue'}</span>
                  <span>V : {isId ? 'Panduan Visual' : 'Visual Cue'}</span>
                </div>
              </div>
            );
          })()}
      </ModalShell>
    </div>
  );
};
