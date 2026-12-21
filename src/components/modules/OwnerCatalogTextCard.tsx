import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AuthScope } from '../../services/auth/sessionController';
import type { CatalogPilotRef } from '../../services/auth/ownerCatalogPilotReader';
import { OwnerCatalogTextError, type CatalogTextFields, type CatalogTextOpen, type CatalogTextReadback, type CatalogTextReceipt,
  type OwnerCatalogTextEditor } from '../../services/auth/ownerCatalogTextEditor';
import { LiquidButton } from '../ui/MotionPrimitives';

const c = {
  id: {
    heading: 'Teks draf Owner', prepare: 'Periksa revisi terkini', loading: 'Memeriksa revisi…',
    note: 'Hanya judul dan deskripsi draf yang bisa disunting. Baseline, foto, dan resep publik tidak berubah.',
    editCurrent: 'Sunting teks revisi ini', priorInput: 'Teks yang tadi kamu ajukan (belum terverifikasi)',
    compare: 'Bandingkan dengan revisi server', checking: 'Memeriksa versi server…',
    comparisonCopy: 'Tidak ada pengiriman ulang otomatis. Periksa versi server sebelum ajukan perubahan baru.',
    patchUnavailable: 'Penyuntingan revisi lanjutan belum tersedia.',
    limit: 'Batas revisi tercapai. Draf terkini tetap bisa dibaca.',
    current: 'Teks revisi draf terkini', readSaved: 'Baca revisi tersimpan',
    bodyUnavailable: 'Isi revisi belum bisa dibaca. Baseline tidak akan dipakai sebagai pengganti.',
    bodyStale: 'Revisi ini bukan yang terkini. Tutup detail dan periksa lagi untuk membuka revisi terbaru.',
    baseline: 'Baseline sudah berubah. Tutup detail dan cek kembali versi terbaru dari daftar.',
    required: 'Baseline tepercaya belum tersedia. Suntingan tidak dapat disiapkan.',
    invalid: 'Isi semua judul dan deskripsi sesuai batas panjang.', unchanged: 'Tidak ada perubahan untuk disimpan.',
    stale: 'Revisi berubah atau penyimpanan ini sudah dicoba. Tutup detail dan periksa versi server; tidak ada penimpaan otomatis.',
    uncertain: 'Penyimpanan belum bisa dipastikan. Tutup detail dan periksa revisi server sebelum membuat pengajuan lain.',
    error: 'Suntingan belum bisa diproses.', saving: 'Menyimpan draf…',
    titleId: 'Judul (Indonesia)', titleEn: 'Judul (Inggris)', descriptionId: 'Deskripsi (Indonesia)', descriptionEn: 'Deskripsi (Inggris)',
    review: 'Tinjau penyimpanan', confirmation: 'Simpan revisi pribadi untuk ditinjau?',
    confirmationCopy: 'Tindakan ini menambahkan satu revisi draf. Tidak ada perubahan ke foto, baseline, atau resep publik.',
    confirm: 'Simpan draf untuk ditinjau', cancel: 'Kembali menyunting',
    saved: 'Draf revisi tersimpan untuk ditinjau.',
    receipt: 'Tanda terima revisi',
  },
  en: {
    heading: 'Owner draft text', prepare: 'Check current revision', loading: 'Checking the revision…',
    note: 'Only draft titles and descriptions can be edited. The baseline, image, and public recipe stay unchanged.',
    editCurrent: 'Edit this revision’s text', priorInput: 'Your submitted text (not yet verified)',
    compare: 'Compare with the server revision', checking: 'Checking the server revision…',
    comparisonCopy: 'Nothing is retried automatically. Check the server version before submitting another change.',
    patchUnavailable: 'Follow-on draft editing is not available yet.',
    limit: 'The revision limit has been reached. The current draft can still be read.',
    current: 'Current draft revision text', readSaved: 'Read saved revision',
    bodyUnavailable: 'This revision could not be read. The baseline will not be shown in its place.',
    bodyStale: 'This is no longer the current revision. Close and reopen the detail to check the latest revision.',
    baseline: 'The baseline changed. Close the detail and check the latest baseline in the list.',
    required: 'A trusted baseline is not available. Editing cannot start.',
    invalid: 'Enter all titles and descriptions within their length limits.', unchanged: 'There are no changes to save.',
    stale: 'The revision changed or this save was already attempted. Close this detail and check the server version; no overwrite is attempted.',
    uncertain: 'Saving could not be confirmed. Close this detail and check the server revision before submitting again.',
    error: 'The edit could not be processed.', saving: 'Saving draft…',
    titleId: 'Title (Indonesian)', titleEn: 'Title (English)', descriptionId: 'Description (Indonesian)', descriptionEn: 'Description (English)',
    review: 'Review save', confirmation: 'Save a private revision for review?',
    confirmationCopy: 'This appends one draft revision. It does not change the image, baseline or public recipe.',
    confirm: 'Save draft for review', cancel: 'Back to editing',
    saved: 'Draft revision saved for review.',
    receipt: 'Revision receipt',
  },
} as const;
type Editable = Extract<CatalogTextOpen, { kind: 'editable' }> | CatalogTextReadback;
type Feedback = 'invalid' | 'unchanged' | 'stale' | 'uncertain' | 'required' | 'error' | 'bodyUnavailable' | 'bodyStale' | 'patchUnavailable' | 'limit';
type Mode = { kind: 'idle' | 'loading' | 'baseline' } | { kind: 'current'; readback: CatalogTextReadback } |
  { kind: 'editing'; handle: Editable } | { kind: 'error'; message: Feedback } |
  { kind: 'saved'; receipt: CatalogTextReceipt; readback?: CatalogTextReadback; readError?: Feedback } |
  { kind: 'patch-blocked'; message: Feedback; proposed: CatalogTextFields; readback?: CatalogTextReadback; readError?: Feedback };

const empty: CatalogTextFields = { titleId: '', titleEn: '', descriptionId: '', descriptionEn: '' };
const messages = { 'invalid-input': 'invalid', unchanged: 'unchanged', stale: 'stale', uncertain: 'uncertain',
  'baseline-required': 'required', duplicate: 'stale', unavailable: 'error', aborted: 'error', 'not-allowed': 'error',
  'body-unavailable': 'bodyUnavailable', 'body-stale': 'bodyStale', 'patch-unavailable': 'patchUnavailable', 'patch-invalid': 'invalid', limit: 'limit' } as const;

export function OwnerCatalogTextCard({ scope, selected, editor, lang, onDenied }: {
  scope: AuthScope;
  selected: CatalogPilotRef;
  editor: OwnerCatalogTextEditor;
  lang: keyof typeof c;
  onDenied: () => void;
}) {
  const l = c[lang];
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [fields, setFields] = useState<CatalogTextFields>(empty);
  const [confirmedFields, setConfirmedFields] = useState<CatalogTextFields | null>(null);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => { inFlight.current?.abort(); inFlight.current = null; }, [scope, selected, editor]);

  function errorCode(error: unknown): Feedback {
    if (error instanceof OwnerCatalogTextError && error.code === 'not-allowed') onDenied();
    return error instanceof OwnerCatalogTextError ? messages[error.code] : 'error';
  }

  async function prepare() {
    if (inFlight.current || mode.kind !== 'idle') return;
    const request = new AbortController();
    inFlight.current = request;
    setMode({ kind: 'loading' });
    try {
      const opened = await editor.open(scope, selected, request.signal);
      if (inFlight.current !== request || request.signal.aborted) return;
      if (opened.kind === 'editable') {
        setFields(opened.fields);
        setMode({ kind: 'editing', handle: opened });
      } else if (opened.kind === 'current') {
        setMode({ kind: 'current', readback: opened });
      } else setMode({ kind: 'baseline' });
    } catch (error) {
      if (inFlight.current === request && !request.signal.aborted) setMode({ kind: 'error', message: errorCode(error) });
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || mode.kind !== 'editing' || confirmedFields) return;
    if (Object.values(fields).some(value => !value.trim())) { setFeedback('invalid'); return; }
    if (Object.keys(fields).every(key => fields[key as keyof CatalogTextFields] === mode.handle.fields[key as keyof CatalogTextFields])) {
      setFeedback('unchanged'); return;
    }
    setFeedback(null);
    setConfirmedFields({ ...fields });
  }

  async function submit() {
    if (inFlight.current || mode.kind !== 'editing' || !confirmedFields) return;
    const request = new AbortController();
    inFlight.current = request;
    setSaving(true);
    try {
      const receipt = mode.handle.kind === 'current'
        ? await editor.patch(scope, mode.handle, confirmedFields, request.signal)
        : await editor.save(scope, mode.handle, confirmedFields, request.signal);
      if (inFlight.current !== request || request.signal.aborted) return;
      setFields(empty); setConfirmedFields(null); setMode({ kind: 'saved', receipt });
    } catch (error) {
      if (inFlight.current !== request || request.signal.aborted) return;
      const message = errorCode(error);
      setConfirmedFields(null);
      if (message === 'unchanged' || (mode.handle.kind === 'current' && error instanceof OwnerCatalogTextError && error.code === 'invalid-input')) {
        setFeedback(message);
      } else if (mode.handle.kind === 'current' && !(error instanceof OwnerCatalogTextError && error.code === 'not-allowed')) {
        setFields(empty);
        setMode({ kind: 'patch-blocked', message, proposed: confirmedFields });
      } else { setFields(empty); setMode({ kind: 'error', message }); }
    } finally {
      if (inFlight.current === request) { inFlight.current = null; setSaving(false); }
    }
  }

  async function readSaved() {
    if (inFlight.current || mode.kind !== 'saved' || mode.readback || mode.readError) return;
    const request = new AbortController();
    const receipt = mode.receipt;
    inFlight.current = request;
    setReading(true);
    try {
      const readback = await editor.readSaved(scope, receipt, request.signal);
      if (inFlight.current === request && !request.signal.aborted) setMode({ kind: 'saved', receipt, readback });
    } catch (error) {
      if (inFlight.current === request && !request.signal.aborted) {
        setMode({ kind: 'saved', receipt, readError: errorCode(error) });
      }
    } finally {
      if (inFlight.current === request) { inFlight.current = null; setReading(false); }
    }
  }

  async function compareCurrent() {
    if (inFlight.current || mode.kind !== 'patch-blocked' || mode.readback || mode.readError) return;
    const request = new AbortController();
    inFlight.current = request;
    setReading(true);
    try {
      const readback = await editor.open(scope, selected, request.signal);
      if (inFlight.current !== request || request.signal.aborted) return;
      if (readback.kind === 'current') setMode({ ...mode, readback });
      else setMode({ ...mode, readError: 'bodyStale' });
    } catch (error) {
      if (inFlight.current === request && !request.signal.aborted) {
        const message = errorCode(error);
        if (!(error instanceof OwnerCatalogTextError && error.code === 'not-allowed')) {
          setMode({ ...mode, readError: message });
        }
      }
    } finally {
      if (inFlight.current === request) { inFlight.current = null; setReading(false); }
    }
  }

  function beginEdit(current: CatalogTextReadback) {
    if (inFlight.current || current.revisionNo >= 50) return;
    setFields(current.fields);
    setFeedback(null);
    setMode({ kind: 'editing', handle: current });
  }

  const readback = mode.kind === 'current' || mode.kind === 'saved' || mode.kind === 'patch-blocked' ? mode.readback : null;
  const inputStyle = 'w-full rounded-xl border border-[#304B3B]/15 bg-[#FAF8F2] p-2 text-sm dark:border-[#DDE7D5]/15 dark:bg-[#111914]';
  const keys = ['titleId', 'titleEn', 'descriptionId', 'descriptionEn'] as const;

  return (
    <section className="space-y-3 border-t border-[#304B3B]/10 p-5 dark:border-[#DDE7D5]/10" aria-label={l.heading}>
      <h3 className="font-display text-lg font-semibold">{l.heading}</h3>
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{l.note}</p>
      {mode.kind === 'idle' && <LiquidButton type="button" size="sm" variant="secondary" onClick={() => void prepare()}>{l.prepare}</LiquidButton>}
      {mode.kind === 'loading' && <p role="status" className="text-sm">{l.loading}</p>}
      {mode.kind === 'baseline' && <p role="status" className="text-sm">{l.baseline}</p>}
      {mode.kind === 'error' && <p role="alert" className="text-sm">{l[mode.message]}</p>}
      {mode.kind === 'saved' && <div className="space-y-2 rounded-2xl bg-[#DDE7D5]/50 p-3 text-sm dark:bg-[#304B3B]">
        <p role="status">{l.saved} {l.receipt} {mode.receipt.revisionNo}: <code>{mode.receipt.revision.slice(0, 10)}</code></p>
        {!mode.readback && !mode.readError && <LiquidButton type="button" size="sm" variant="secondary"
          disabled={reading} onClick={() => void readSaved()}>{reading ? l.loading : l.readSaved}</LiquidButton>}
        {mode.readError && <p role="alert">{l[mode.readError]}</p>}
      </div>}
      {mode.kind === 'patch-blocked' && <section className="space-y-2 rounded-2xl border border-[#E7B78A] p-3 text-sm">
        <p role="alert">{l[mode.message]}</p>
        <p>{l.comparisonCopy}</p>
        <h4 className="font-semibold">{l.priorInput}</h4>
        <dl className="space-y-2">{keys.map(key => <div key={key} className="space-y-1">
          <dt className="text-xs font-semibold">{l[key]}</dt>
          <dd className="whitespace-pre-wrap break-words">{mode.proposed[key]}</dd>
        </div>)}</dl>
        {!mode.readback && !mode.readError && <LiquidButton type="button" size="sm" variant="secondary" disabled={reading}
          onClick={() => void compareCurrent()}>{reading ? l.checking : l.compare}</LiquidButton>}
        {mode.readError && <p role="alert">{l[mode.readError]}</p>}
      </section>}
      {readback && <article className="space-y-2 rounded-2xl bg-[#DDE7D5]/35 p-3 text-sm dark:bg-[#304B3B]">
        <h4 className="font-semibold">{l.current} #{readback.revisionNo}</h4>
        <dl className="space-y-2">{keys.map(key => <div key={key} className="space-y-1">
          <dt className="text-xs font-semibold">{l[key]}</dt>
          <dd className="whitespace-pre-wrap break-words">{readback.fields[key]}</dd>
        </div>)}</dl>
        {readback.revisionNo >= 50 ? <p>{l.limit}</p>
          : !(mode.kind === 'patch-blocked' && mode.message === 'patchUnavailable') &&
            <LiquidButton type="button" size="sm" variant="secondary" onClick={() => beginEdit(readback)}>{l.editCurrent}</LiquidButton>}
      </article>}
      {mode.kind === 'editing' && !confirmedFields && <form autoComplete="off" onSubmit={review} className="space-y-3">
        {keys.map(key => <label key={key} className="block space-y-1 text-xs font-semibold">{l[key]}
          {key.startsWith('title') ? <input maxLength={250} required className={inputStyle} value={fields[key]}
            onChange={e => { setFields({ ...fields, [key]: e.target.value }); setFeedback(null); }} />
            : <textarea rows={3} maxLength={3000} required className={inputStyle} value={fields[key]}
              onChange={e => { setFields({ ...fields, [key]: e.target.value }); setFeedback(null); }} />}
        </label>)}
        {feedback && <p role="alert" className="text-sm">{l[feedback]}</p>}
        <LiquidButton type="submit" size="sm" variant="primary">{l.review}</LiquidButton>
      </form>}
      {mode.kind === 'editing' && confirmedFields && <div className="space-y-3 rounded-2xl border border-[#E7B78A] p-3">
        <h4 className="font-semibold">{l.confirmation}</h4>
        <p className="text-sm">{l.confirmationCopy}</p>
        <div className="flex flex-wrap gap-2">
          <LiquidButton type="button" size="sm" variant="primary" disabled={saving} onClick={() => void submit()}>{saving ? l.saving : l.confirm}</LiquidButton>
          <LiquidButton type="button" size="sm" variant="secondary" disabled={saving} onClick={() => setConfirmedFields(null)}>{l.cancel}</LiquidButton>
        </div>
      </div>}
    </section>
  );
}
