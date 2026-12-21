import React, { useEffect, useState } from 'react';
import { getCatalogPhotoSync } from '../../services/connected/catalogPhotoSync';

/** Owner only (connected builds): copy the 540 released photos and their thumbnails into private Storage. */
/** QA07: total is the number of catalogue recipes this Owner session loaded (not a fixed 540). */
export const CatalogPhotoSyncCard: React.FC<{ lang: 'id' | 'en'; total: number }> = ({ lang, total }) => {
  const sync = getCatalogPhotoSync();
  const isId = lang === 'id';
  const [stored, setStored] = useState<number | null>(null);
  const [run, setRun] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Count only once the catalogue is loaded; before that the answer would be a false 0.
    if (!sync || total === 0) { setStored(null); return; }
    let live = true;
    void sync.count().then((n) => { if (live) setStored(n); }, () => { if (live) setStored(null); });
    return () => { live = false; };
  }, [sync, total]);
  if (!sync) return null;
  const start = async () => {
    setBusy(true);
    const result = await sync.run((p) => setRun(p));
    setRun(result);
    setStored(await sync.count());
    setBusy(false);
  };
  return (
    <div className="rounded-2xl border border-[#304B3B]/12 bg-[#FAF8F2] dark:bg-[#111914] p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
      <div>
        <p className="text-sm font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
          {isId ? 'Foto Katalog di Storage Privat' : 'Catalogue Photos in Private Storage'}
        </p>
        <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
          {stored === null ? (isId ? 'Memeriksa…' : 'Checking…') : `${stored}/${total} ${isId ? 'tersimpan' : 'stored'}`}
          {stored !== null && (stored >= total ? (isId ? ' · tersinkron' : ' · in sync') : (isId ? ' · belum lengkap' : ' · incomplete'))}
          {run ? ` · ${isId ? 'proses' : 'progress'} ${run.done}/${run.total}${run.failed ? ` · ${run.failed} ${isId ? 'gagal' : 'failed'}` : ''}` : ''}
        </p>
      </div>
      <button
        type="button"
        disabled={busy || total === 0 || (stored !== null && stored >= total)}
        title={total === 0 ? (isId ? 'Menunggu katalog dimuat' : 'Waiting for the catalogue to load') : stored !== null && stored >= total ? (isId ? 'Semua foto sudah tersimpan' : 'All photos are already stored') : undefined}
        onClick={() => void start()}
        className="min-h-[40px] px-4 rounded-xl bg-[#304B3B] text-[#FAF8F2] text-sm font-semibold disabled:opacity-60"
      >
        {busy ? (isId ? 'Menyalin…' : 'Copying…') : isId ? 'Salin foto ke Storage' : 'Copy photos to Storage'}
      </button>
    </div>
  );
};
