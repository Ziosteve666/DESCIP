import { useEffect, useState } from 'react';
import type { AuthScope } from '../../services/auth/sessionController';
import { OwnerCatalogPilotError, type CatalogPilotDetail, type CatalogPilotRef,
  type CatalogPilotSummary, type OwnerCatalogPilotReader } from '../../services/auth/ownerCatalogPilotReader';
import type { OwnerCatalogTextEditor } from '../../services/auth/ownerCatalogTextEditor';
import { OwnerCatalogTextCard } from './OwnerCatalogTextCard';
import { LiquidButton, ModalShell } from '../ui/MotionPrimitives';

const t = {
  id: {
    panel: 'Pilot Katalog', helper: 'Owner bisa memeriksa teks draf dan mengajukan revisi untuk ditinjau. Tidak ada penerbitan di sini.',
    empty: '20 draf belum diimpor', emptyPage: 'Tidak ada revisi di halaman ini.', loading: 'Memuat draf pilot…',
    denied: 'Akses pilot tertutup. Masuk kembali sebagai Owner yang disetujui.',
    unavailable: 'Draf pilot belum bisa dibaca.', retry: 'Coba lagi', previous: 'Sebelumnya', next: 'Berikutnya', page: 'Halaman',
    open: 'Lihat draf', draft: 'Draf', reference: 'Referensi gambar', notLoaded: 'Gambar tidak dimuat atau diverifikasi di panel ini.',
    detailTitle: 'Detail baseline draf pilot', missing: 'Revisi tidak ditemukan atau aksesnya sudah berubah.',
    ingredients: 'Bahan', steps: 'Langkah', allergens: 'Alergen sementara. Cek label bahan.', emptyAllergens: 'Belum ada yang tercatat.',
    servings: 'Porsi', prep: 'Persiapan (mnt)', cook: 'Masak (mnt)',
  },
  en: {
    panel: 'Catalog Pilot', helper: 'Owners can check draft text and submit a revision for review. Nothing is published here.',
    empty: '20 drafts have not been imported', emptyPage: 'No revisions on this page.', loading: 'Loading pilot drafts…',
    denied: 'Pilot access is closed. Sign in again as an approved Owner.',
    unavailable: 'Pilot drafts could not be read.', retry: 'Retry', previous: 'Previous', next: 'Next', page: 'Page',
    open: 'View draft', draft: 'Draft', reference: 'Image reference', notLoaded: 'The image is not loaded or verified in this view.',
    detailTitle: 'Pilot baseline draft detail', missing: 'The revision could not be found or access has changed.',
    ingredients: 'Ingredients', steps: 'Steps', allergens: 'Preliminary allergens. Check ingredient labels.', emptyAllergens: 'None recorded yet.',
    servings: 'Servings', prep: 'Prep (min)', cook: 'Cooking (min)',
  },
} as const;

type PageRequest = Readonly<{ cursors: readonly (CatalogPilotRef | null)[] }>;
type PageResult = { request: PageRequest; kind: 'unavailable' } |
  { request: PageRequest; kind: 'ready'; rows: readonly CatalogPilotSummary[]; next: CatalogPilotRef | null };
type DetailResult = { selected: CatalogPilotRef; kind: 'ready'; item: CatalogPilotDetail } |
  { selected: CatalogPilotRef; kind: 'unavailable' | 'missing' };

function DraftDetail({ draft, lang }: { draft: CatalogPilotDetail; lang: keyof typeof t }) {
  const l = t[lang];
  const basics = [
    [l.servings, draft.servings], [l.prep, draft.prepMinutes], [l.cook, draft.cookMinutes],
  ] as const;
  return (
    <article className="space-y-4 p-5">
      <p className="text-xs font-medium">{draft.recipeId} · {draft.revision.slice(0, 8)} · {l.draft}</p>
      <h3 className="font-display text-xl font-semibold break-words">{draft.title[lang]}</h3>
      <p className="whitespace-pre-wrap break-words text-sm">{draft.description[lang]}</p>
      <p className="text-xs">{l.reference}: <code className="break-all">{draft.imageReference}</code>. {l.notLoaded}</p>
      <dl className="flex flex-wrap gap-4 text-sm">
        {basics.map(([label, value]) => value === null ? null : <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <section className="space-y-2">
        <h4 className="font-semibold">{l.ingredients}</h4>
        <ul className="list-disc pl-5 text-sm">
          {draft.ingredients.map((item, index) => <li key={index} className="break-words">{item.quantity} {item.unit} {item.name[lang]}</li>)}
        </ul>
      </section>
      <section className="space-y-2">
        <h4 className="font-semibold">{l.steps}</h4>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {draft.steps.map(step => <li key={step.id} className="break-words">
            {step.title[lang] && <strong>{step.title[lang]}: </strong>}{step.instructions[lang]}
          </li>)}
        </ol>
      </section>
      <p className="break-words rounded-2xl bg-[#E7B78A]/20 p-3 text-sm">
        {l.allergens} {draft.knownAllergens.length ? draft.knownAllergens.join(', ') : l.emptyAllergens}
      </p>
    </article>
  );
}

export function OwnerCatalogPilotCard({ scope, reader, editor, lang }: {
  scope: AuthScope;
  reader: OwnerCatalogPilotReader;
  editor: OwnerCatalogTextEditor;
  lang: keyof typeof t;
}) {
  const l = t[lang];
  const [request, setRequest] = useState<PageRequest>({ cursors: [null] });
  const [page, setPage] = useState<PageResult | null>(null);
  const [selected, setSelected] = useState<CatalogPilotRef | null>(null);
  const [detail, setDetail] = useState<DetailResult | null>(null);
  const [denied, setDenied] = useState(false);
  const visible = page?.request === request ? page : null;
  const selectedDetail = selected && detail?.selected === selected ? detail : null;

  useEffect(() => {
    if (denied) return;
    const cancel = new AbortController();
    void reader.readPage(scope, request.cursors.at(-1) ?? null, cancel.signal).then(result => {
      if (!cancel.signal.aborted) setPage({ request, kind: 'ready', rows: result.rows, next: result.nextCursor });
    }, error => {
      if (cancel.signal.aborted) return;
      if (error instanceof OwnerCatalogPilotError && error.code === 'not-allowed') {
        setPage(null); setSelected(null); setDetail(null); setDenied(true);
      } else setPage({ request, kind: 'unavailable' });
    });
    return () => cancel.abort();
  }, [reader, request, scope, denied]);

  useEffect(() => {
    if (!selected || denied) return;
    const cancel = new AbortController();
    void reader.readDetail(scope, selected, cancel.signal).then(item => {
      if (!cancel.signal.aborted) setDetail(item ? { selected, kind: 'ready', item } : { selected, kind: 'missing' });
    }, error => {
      if (cancel.signal.aborted) return;
      if (error instanceof OwnerCatalogPilotError && error.code === 'not-allowed') {
        setPage(null); setSelected(null); setDetail(null); setDenied(true);
      } else setDetail({ selected, kind: 'unavailable' });
    });
    return () => cancel.abort();
  }, [reader, scope, selected, denied]);

  if (denied) return <p role="alert" className="text-sm text-[#C65243]">{l.denied}</p>;
  return (
    <section aria-label={l.panel} className="space-y-4">
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{l.helper}</p>
      {!visible && <p role="status" className="text-sm">{l.loading}</p>}
      {visible?.kind === 'unavailable' && <div className="space-y-2">
        <p role="alert" className="text-sm">{l.unavailable}</p>
        <LiquidButton type="button" size="sm" variant="secondary"
          onClick={() => setRequest(current => ({ ...current }))}>{l.retry}</LiquidButton>
      </div>}
      {visible?.kind === 'ready' && <>
        {visible.rows.length === 0
          ? <p role="status" className="text-sm">{request.cursors.length === 1 ? l.empty : l.emptyPage}</p>
          : <ul className="divide-y divide-[#304B3B]/10 rounded-2xl border border-[#304B3B]/10 dark:divide-[#DDE7D5]/10 dark:border-[#DDE7D5]/10">
            {visible.rows.map(row => <li key={row.recipeId + ':' + row.revision} className="space-y-2 px-3 py-2">
              <p className="break-words text-sm font-semibold">{row.title[lang]}</p>
              <p className="break-all text-xs">{row.recipeId} · {row.revision.slice(0, 8)} · {l.draft}</p>
              <p className="break-all text-xs">{l.reference}: <code>{row.imageReference}</code></p>
              <LiquidButton type="button" size="sm" variant="secondary"
                onClick={() => { setDetail(null); setSelected({ recipeId: row.recipeId, revision: row.revision }); }}>
                {l.open}
              </LiquidButton>
            </li>)}
          </ul>}
        {(request.cursors.length > 1 || visible.next) && <div className="flex flex-wrap items-center gap-2">
          <LiquidButton type="button" size="sm" variant="secondary" disabled={request.cursors.length === 1}
            onClick={() => setRequest(current => current !== request || current.cursors.length < 2
              ? current : { cursors: current.cursors.slice(0, -1) })}>{l.previous}</LiquidButton>
          <span className="text-xs">{l.page} {request.cursors.length}</span>
          <LiquidButton type="button" size="sm" variant="secondary" disabled={visible.next === null} onClick={() => {
            const next = visible.next;
            if (next) setRequest(current => current !== request ? current : { cursors: [...current.cursors, next] });
          }}>{l.next}</LiquidButton>
        </div>}
      </>}
      <ModalShell open={selected !== null} title={l.detailTitle} maxWidth="max-w-2xl"
        onClose={() => { setSelected(null); setDetail(null); }}>
        {selectedDetail?.kind === 'ready' ? <>
          <DraftDetail draft={selectedDetail.item} lang={lang} />
          <OwnerCatalogTextCard key={selectedDetail.item.recipeId + ':' + selectedDetail.item.revision}
            scope={scope} selected={selectedDetail.item} editor={editor} lang={lang}
            onDenied={() => { setPage(null); setSelected(null); setDetail(null); setDenied(true); }} />
        </>
          : <p role={selectedDetail ? 'alert' : 'status'} className="p-5 text-sm">
            {selectedDetail?.kind === 'missing' ? l.missing : selectedDetail ? l.unavailable : l.loading}
          </p>}
      </ModalShell>
    </section>
  );
}
