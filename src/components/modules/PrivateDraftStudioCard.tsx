import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { AuthScope } from '../../services/auth/sessionController';
import type { DraftEditorFields, PrivateDraftStudio } from '../../services/auth/privateDraftStudio';
import type { DraftErrorCode, PersonalRecipeDraft } from '../../services/personalRecipeDraftRepository';
import { ConfirmDialog, LiquidButton } from '../ui/MotionPrimitives';

type Locale = 'id' | 'en';
const words = {
  id: {
    title: 'Draf pribadi', loading: 'Memuat draf pribadi…', latest: 'Mengedit draf terbarumu.',
    empty: 'Belum ada draf. Isi salah satu judul untuk membuatnya.',
    titleId: 'Judul (Indonesia)', titleEn: 'Judul (Inggris)', subtitleId: 'Deskripsi (Indonesia)', subtitleEn: 'Deskripsi (Inggris)',
    save: 'Simpan draf', saving: 'Menyimpan…', saved: 'Draf tersimpan.',
    invalid: 'Isi minimal satu judul. Judul maksimal 160 karakter dan deskripsi maksimal 1.000 karakter.',
    conflict: 'Versi server sudah berubah. Periksa kembali sebelum menyimpan.',
    uncertain: 'Penyimpanan belum bisa dipastikan. Muat versi server sebelum mencoba lagi.',
    unavailable: 'Draf belum bisa dimuat.', denied: 'Akses draf sudah tertutup. Keluar lalu masuk kembali.',
    retry: 'Muat lagi', check: 'Muat versi server', confirm: 'Muat versi server?', cancel: 'Batal',
    discard: 'Perubahan yang belum tersimpan di layar ini akan diganti dengan versi server.',
  },
  en: {
    title: 'Private draft', loading: 'Loading your private draft…', latest: 'Editing your most recent draft.',
    empty: 'No draft yet. Enter at least one title to create it.',
    titleId: 'Title (Indonesian)', titleEn: 'Title (English)', subtitleId: 'Description (Indonesian)', subtitleEn: 'Description (English)',
    save: 'Save draft', saving: 'Saving…', saved: 'Draft saved.',
    invalid: 'Enter at least one title. Titles are limited to 160 characters and descriptions to 1,000.',
    conflict: 'The server version changed. Review it before saving again.',
    uncertain: 'Saving could not be confirmed. Load the server version before trying again.',
    unavailable: 'Your draft could not be loaded.', denied: 'Draft access is closed. Sign out and back in.',
    retry: 'Try again', check: 'Load server version', confirm: 'Load the server version?', cancel: 'Cancel',
    discard: 'Unsaved changes on this screen will be replaced with the server version.',
  },
} as const;

const blank = Object.freeze({ titleId: '', titleEn: '', subtitleId: '', subtitleEn: '' });
const fieldsOf = (draft: PersonalRecipeDraft | null): DraftEditorFields => ({
  titleId: draft?.body.titleId ?? '', titleEn: draft?.body.titleEn ?? '',
  subtitleId: draft?.body.subtitleId ?? '', subtitleEn: draft?.body.subtitleEn ?? '',
});
const accessLost = (code: DraftErrorCode) =>
  code === 'session_required' || code === 'session_changed' || code === 'forbidden';

type EditorState =
  | { kind: 'loading' | 'unavailable' | 'denied' }
  | { kind: 'ready'; draft: PersonalRecipeDraft | null };
type Feedback = 'saved' | 'invalid' | 'conflict' | 'uncertain' | null;

export function PrivateDraftStudioCard({ scope, studio, lang }: {
  scope: AuthScope;
  studio: PrivateDraftStudio;
  lang: Locale;
}) {
  const t = words[lang];
  const [state, setState] = useState<EditorState>({ kind: 'loading' });
  const [fields, setFields] = useState<DraftEditorFields>(blank);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [saving, setSaving] = useState(false);
  const [reloadOpen, setReloadOpen] = useState(false);
  const active = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setState({ kind: 'loading' });
    setFields(blank);
    setFeedback(null);
    try {
      const answer = await studio.readLatest(scope, request.signal);
      if (active.current !== request || request.signal.aborted) return;
      if (answer.ok) {
        setFields(fieldsOf(answer.value));
        setState({ kind: 'ready', draft: answer.value });
      } else {
        setState({ kind: accessLost(answer.code) ? 'denied' : 'unavailable' });
      }
    } finally {
      if (active.current === request) active.current = null;
    }
  }, [scope, studio]);

  useEffect(() => {
    void load();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || state.kind !== 'ready' || feedback === 'conflict' || feedback === 'uncertain') return;
    const request = new AbortController();
    active.current = request;
    setSaving(true);
    setFeedback(null);
    try {
      const answer = await studio.save(scope, state.draft, fields, request.signal);
      if (active.current !== request || request.signal.aborted) return;
      if (answer.ok) {
        setFields(fieldsOf(answer.value));
        setState({ kind: 'ready', draft: answer.value });
        setFeedback('saved');
      } else if (accessLost(answer.code)) {
        setFields(blank);
        setState({ kind: 'denied' });
      } else if (answer.code === 'invalid_input') {
        setFeedback('invalid');
      } else {
        // Never retry an uncertain POST/PATCH or overwrite a concurrent edit.
        setFeedback(answer.code === 'conflict' || answer.code === 'not_found' ? 'conflict' : 'uncertain');
      }
    } finally {
      if (active.current === request) {
        active.current = null;
        setSaving(false);
      }
    }
  }

  if (state.kind === 'loading') return <p role="status" className="text-sm">{t.loading}</p>;
  if (state.kind === 'denied') return <p role="alert" className="text-sm text-[#C65243]">{t.denied}</p>;
  if (state.kind !== 'ready') {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-sm">{t.unavailable}</p>
        <LiquidButton type="button" variant="secondary" size="sm" onClick={() => void load()}>{t.retry}</LiquidButton>
      </div>
    );
  }

  const label = 'block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]';
  const input = 'w-full px-3.5 py-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 text-sm';
  const reloadRequired = feedback === 'conflict' || feedback === 'uncertain';
  const change = (key: keyof DraftEditorFields, value: string) => {
    setFields(previous => ({ ...previous, [key]: value }));
    if (feedback === 'saved' || feedback === 'invalid') setFeedback(null);
  };

  return (
    <section aria-label={t.title} className="space-y-4">
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{state.draft ? t.latest : t.empty}</p>
      <form autoComplete="off" onSubmit={event => void save(event)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {(['titleId', 'titleEn'] as const).map(key => (
            <label key={key} className="block space-y-2"><span className={label}>{t[key]}</span>
              <input className={input} value={fields[key]} maxLength={160} disabled={saving} onChange={event => change(key, event.target.value)} />
            </label>
          ))}
        </div>
        {(['subtitleId', 'subtitleEn'] as const).map(key => (
          <label key={key} className="block space-y-2"><span className={label}>{t[key]}</span>
            <textarea className={input} value={fields[key]} rows={2} maxLength={1000} disabled={saving} onChange={event => change(key, event.target.value)} />
          </label>
        ))}
        {feedback && <p role={feedback === 'saved' ? 'status' : 'alert'} className="text-sm">{t[feedback]}</p>}
        <LiquidButton type="submit" variant="primary" size="sm" disabled={saving || reloadRequired}>
          {saving ? t.saving : t.save}
        </LiquidButton>
        {reloadRequired && <LiquidButton type="button" variant="secondary" size="sm" className="ml-2"
          onClick={() => setReloadOpen(true)}>{t.check}</LiquidButton>}
      </form>
      <ConfirmDialog open={reloadOpen} title={t.confirm} description={t.discard} confirmLabel={t.check}
        cancelLabel={t.cancel} onCancel={() => setReloadOpen(false)}
        onConfirm={() => { setReloadOpen(false); void load(); }} />
    </section>
  );
}
