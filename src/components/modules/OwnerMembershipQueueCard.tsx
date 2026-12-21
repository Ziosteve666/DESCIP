import { useEffect, useState } from 'react';
import type { AuthScope } from '../../services/auth/sessionController';
import { OwnerMembershipQueueError, type OwnerMembershipQueue, type OwnerQueuePage, type OwnerQueueStatus } from '../../services/auth/ownerMembershipQueue';
import { LiquidButton } from '../ui/MotionPrimitives';

const words = {
  id: {
    pending: 'Menunggu', approved: 'Disetujui', explain: 'Hanya baca. Antrean ini menampilkan ID akun, bukan identitas pemohon. Perubahan status belum tersedia di sini.',
    accountId: 'ID akun', status: 'Status', loading: 'Memuat antrean anggota…', empty: 'Tidak ada akun di halaman ini.',
    unavailable: 'Antrean belum bisa dimuat.', denied: 'Akses antrean ditolak. Keluar dan masuk lagi sebagai Pemilik yang disetujui.',
    retry: 'Coba lagi', previous: 'Sebelumnya', next: 'Berikutnya', page: 'Halaman', label: 'Antrean anggota',
  },
  en: {
    pending: 'Pending', approved: 'Approved', explain: 'Read only. This queue shows account IDs, not applicant identities. Membership changes are not available here.',
    accountId: 'Account ID', status: 'Status', loading: 'Loading the membership queue…', empty: 'No accounts on this page.',
    unavailable: 'The queue could not be loaded.', denied: 'Queue access was denied. Sign out and sign in again as an approved Owner.',
    retry: 'Retry', previous: 'Previous', next: 'Next', page: 'Page', label: 'Membership queue',
  },
} as const;

interface PageRequest {
  status: OwnerQueueStatus;
  history: readonly (string | null)[];
}
type Outcome =
  | { request: PageRequest; kind: 'ready'; page: OwnerQueuePage }
  | { request: PageRequest; kind: 'denied' | 'unavailable' };

export function OwnerMembershipQueueCard({ scope, queue, lang }: {
  scope: AuthScope;
  queue: OwnerMembershipQueue;
  lang: keyof typeof words;
}) {
  const t = words[lang];
  const [request, setRequest] = useState<PageRequest>({ status: 'pending', history: [null] });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const shown = outcome?.request === request ? outcome : null;

  useEffect(() => {
    const abort = new AbortController();
    void queue.readPage(scope, request.status, request.history.at(-1) ?? null, abort.signal).then(
      page => { if (!abort.signal.aborted) setOutcome({ request, kind: 'ready', page }); },
      error => {
        if (!abort.signal.aborted) {
          setOutcome({ request, kind: error instanceof OwnerMembershipQueueError && error.code === 'not-allowed'
            ? 'denied' : 'unavailable' });
        }
      },
    );
    return () => abort.abort();
  }, [queue, request, scope]);

  return (
    <section aria-label={t.label} className="space-y-4">
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.explain}</p>
      <div className="flex flex-wrap gap-2">
        {(['pending', 'approved'] as const).map(status => (
          <LiquidButton key={status} type="button" size="sm"
            variant={request.status === status ? 'primary' : 'secondary'} aria-pressed={request.status === status}
            disabled={shown?.kind === 'denied'} onClick={() => { if (request.status !== status) setRequest({ status, history: [null] }); }}>
            {t[status]}
          </LiquidButton>
        ))}
      </div>
      {!shown && <p role="status" className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.loading}</p>}
      {shown?.kind === 'denied' && <p role="alert" className="text-sm text-[#C65243]">{t.denied}</p>}
      {shown?.kind === 'unavailable' && (
        <div role="alert" className="space-y-2 text-sm">
          <p>{t.unavailable}</p>
          <LiquidButton type="button" size="sm" variant="secondary" onClick={() => setRequest(current => ({ ...current }))}>{t.retry}</LiquidButton>
        </div>
      )}
      {shown?.kind === 'ready' && (
        <>
          {shown.page.rows.length ? (
            <ul className="divide-y divide-[#304B3B]/10 dark:divide-[#DDE7D5]/10 rounded-2xl border border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
              {shown.page.rows.map(row => (
                <li key={row.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span aria-label={t.accountId + ': ' + row.userId} className="font-mono break-all">{row.userId}</span>
                  <span aria-label={t.status + ': ' + t[row.status]} className="rounded-xl bg-[#DDE7D5] dark:bg-[#304B3B] px-2 py-1 text-xs">{t[row.status]}</span>
                </li>
              ))}
            </ul>
          ) : <p role="status" className="text-sm">{t.empty}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <LiquidButton type="button" size="sm" variant="secondary" disabled={request.history.length < 2}
              onClick={() => setRequest(current => current !== request || current.history.length < 2
                ? current : { ...current, history: current.history.slice(0, -1) })}>{t.previous}</LiquidButton>
            <span className="text-xs">{t.page} {request.history.length}</span>
            <LiquidButton type="button" size="sm" variant="secondary" disabled={shown.page.nextCursor === null}
              onClick={() => {
                const next = shown.page.nextCursor;
                if (next !== null) setRequest(current => current !== request
                  ? current : { ...current, history: [...current.history, next] });
              }}>{t.next}</LiquidButton>
          </div>
        </>
      )}
    </section>
  );
}
