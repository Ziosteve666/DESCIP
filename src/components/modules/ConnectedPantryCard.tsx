import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { formatUnitLabel, INITIAL_INGREDIENTS } from '../../data/ingredients';
import { pantryUnits, type ConnectedPantry, type ConnectedPantryItem,
  type ConnectedPantryUnit, type PantryCursor, type PantryError, type PantryPage } from '../../services/auth/connectedPantry';
import type { AuthScope } from '../../services/auth/sessionController';
import { ConfirmDialog, LiquidButton } from '../ui/MotionPrimitives';

const copy = {
  id: {
    subtitle: 'Stok ini hanya untuk akunmu. Pilih satu bahan dari daftar yang tersedia.',
    loading: 'Memuat stok dapur…', empty: 'Belum ada bahan stok di halaman ini.', select: 'Pilih bahan',
    ingredient: 'Bahan', quantity: 'Jumlah', unit: 'Satuan', add: 'Tambah stok', edit: 'Edit', save: 'Simpan stok',
    remove: 'Hapus', cancel: 'Batal', previous: 'Sebelumnya', next: 'Berikutnya', page: 'Halaman',
    removed: 'Stok dihapus.', saved: 'Stok tersimpan.', retry: 'Muat stok lagi', unknown: 'ID bahan belum ada di daftar',
    confirm: 'Hapus bahan dari stok?', confirmation: 'Hanya stok bahan ini di akunmu yang akan dihapus.',
    failed: 'Stok belum bisa dimuat.', denied: 'Akses stok tertutup. Masuk kembali untuk melanjutkan.',
    invalid: 'Pilih bahan dan isi jumlah 0–100.000 dengan maksimal 6 desimal.',
    conflict: 'Stok ini sudah ada atau berubah di server. Muat ulang sebelum menyunting.',
    uncertain: 'Perubahan belum bisa dipastikan. Muat ulang versi server sebelum mencoba lagi.',
  },
  en: {
    subtitle: 'This stock belongs only to your account. Choose one ingredient from the available list.',
    loading: 'Loading your pantry…', empty: 'No stock items on this page yet.', select: 'Choose an ingredient',
    ingredient: 'Ingredient', quantity: 'Quantity', unit: 'Unit', add: 'Add stock', edit: 'Edit', save: 'Save stock',
    remove: 'Remove', cancel: 'Cancel', previous: 'Previous', next: 'Next', page: 'Page',
    removed: 'Stock removed.', saved: 'Stock saved.', retry: 'Reload pantry', unknown: 'Ingredient ID not in the list',
    confirm: 'Remove this pantry item?', confirmation: 'Only this ingredient’s stock in your account will be removed.',
    failed: 'Your pantry could not be loaded.', denied: 'Pantry access closed. Sign in again to continue.',
    invalid: 'Choose an ingredient and enter 0–100,000 with up to 6 decimal places.',
    conflict: 'This ingredient may already exist or have changed on the server. Reload before editing.',
    uncertain: 'The change could not be confirmed. Reload the server version before trying again.',
  },
} as const;
type Locale = keyof typeof copy;
type Screen = { kind: 'loading' | 'failed' | 'denied' } | { kind: 'ready'; page: PantryPage };
type Notice = 'saved' | 'removed' | 'invalid' | 'conflict' | 'uncertain' | null;
const denied = (code: PantryError) => code === 'session_changed' || code === 'session_required' || code === 'forbidden';
const field = 'w-full min-w-0 px-3 py-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm';
const seeds = new Map(INITIAL_INGREDIENTS.map(ingredient => [ingredient.id, ingredient]));
const isUnit = (value: string): value is ConnectedPantryUnit => (pantryUnits as readonly string[]).includes(value);

export default function ConnectedPantryCard({ scope, pantry, lang }: {
  scope: AuthScope;
  pantry: ConnectedPantry;
  lang: Locale;
}) {
  const t = copy[lang];
  const [screen, setScreen] = useState<Screen>({ kind: 'loading' });
  const [cursors, setCursors] = useState<(PantryCursor | null)[]>([null]);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState<ConnectedPantryUnit>('g');
  const [editing, setEditing] = useState<ConnectedPantryItem | null>(null);
  const [remove, setRemove] = useState<ConnectedPantryItem | null>(null);
  const active = useRef<AbortController | null>(null);

  const name = (id: string) => {
    const seed = seeds.get(id);
    return seed ? (lang === 'id' ? seed.nameId : seed.nameEn) : t.unknown + ': ' + id;
  };
  const unitLabel = (raw: ConnectedPantryUnit) => {
    const label = formatUnitLabel(raw, lang);
    return label === raw ? label : label + ' (' + raw + ')';
  };
  const reset = () => { setSelected(''); setQty('1'); setUnit('g'); setEditing(null); setRemove(null); };

  const load = useCallback(async (target: (PantryCursor | null)[], note: Notice = null) => {
    if (active.current) return;
    const task = new AbortController();
    active.current = task;
    setScreen({ kind: 'loading' });
    setNotice(note);
    try {
      const result = await pantry.readPage(scope, target.at(-1) ?? null, task.signal);
      if (active.current !== task || task.signal.aborted) return;
      if (result.ok) {
        setScreen({ kind: 'ready', page: result.value });
        setCursors(target);
      } else {
        setScreen({ kind: denied(result.code) ? 'denied' : 'failed' });
      }
    } finally {
      if (active.current === task) active.current = null;
    }
  }, [pantry, scope]);

  useEffect(() => {
    void load([null]);
    return () => { active.current?.abort(); active.current = null; };
  }, [load]);

  async function mutate(target: ConnectedPantryItem | null, values: { quantity: number; unit: ConnectedPantryUnit } | null) {
    if (active.current || screen.kind !== 'ready' || notice === 'conflict' || notice === 'uncertain') return;
    const task = new AbortController();
    active.current = task;
    setBusy(true);
    setNotice(null);
    try {
      const result = values === null && target ? await pantry.remove(scope, target, task.signal) :
        values !== null && target ? await pantry.update(scope, target, values, task.signal) :
        values !== null ? await pantry.add(scope, { ingredientId: selected, order: 0, ...values }, task.signal) : null;
      if (active.current !== task || task.signal.aborted) return;
      if (!result) return;
      if (result.ok) {
        reset();
        active.current = null;
        setBusy(false);
        await load([null], values === null ? 'removed' : 'saved');
      } else if (denied(result.code)) {
        reset();
        setNotice(null);
        setScreen({ kind: 'denied' });
      } else {
        setNotice(result.code === 'invalid_input' ? 'invalid' : result.code === 'conflict' ? 'conflict' : 'uncertain');
      }
    } finally {
      if (active.current === task) { active.current = null; setBusy(false); }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!qty.trim() || (!editing && !seeds.has(selected))) { setNotice('invalid'); return; }
    void mutate(editing, { quantity: Number(qty), unit });
  }

  const locked = busy || notice === 'conflict' || notice === 'uncertain';
  return (
    <section className="space-y-4 min-w-0" aria-busy={busy || screen.kind === 'loading'}>
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.subtitle}</p>
      {notice && <p role={notice === 'saved' || notice === 'removed' ? 'status' : 'alert'} className="text-sm">{t[notice]}</p>}
      {screen.kind === 'loading' && <p role="status" className="text-sm">{t.loading}</p>}
      {screen.kind === 'denied' && <p role="alert" className="text-sm">{t.denied}</p>}
      {screen.kind === 'failed' && <p role="alert" className="text-sm">{t.failed}</p>}
      {(screen.kind === 'failed' || notice === 'conflict' || notice === 'uncertain') && (
        <LiquidButton type="button" size="sm" variant="secondary" onClick={() => { reset(); void load([null]); }}>{t.retry}</LiquidButton>
      )}
      {screen.kind === 'ready' && <>
        <form onSubmit={submit} className="rounded-2xl border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 p-3">
          <fieldset disabled={locked} className="space-y-3 min-w-0">
            {editing ? <p className="text-sm font-semibold break-all">{t.edit}: {name(editing.ingredientId)}</p> :
              <label className="block text-xs font-semibold space-y-1">
                <span>{t.ingredient}</span>
                <select className={field} required value={selected} onChange={e => {
                  const id = e.target.value;
                  const seedUnit = seeds.get(id)?.defaultUnit;
                  setSelected(id);
                  if (seedUnit && isUnit(seedUnit)) setUnit(seedUnit);
                }}>
                  <option value="">{t.select}</option>
                  {INITIAL_INGREDIENTS.map(seed => <option key={seed.id} value={seed.id}>{name(seed.id)}</option>)}
                </select>
              </label>}
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold space-y-1">
                <span>{t.quantity}</span>
                <input className={field} value={qty} required type="number" min="0" max="100000"
                  step="0.000001" onChange={e => setQty(e.target.value)} />
              </label>
              <label className="block text-xs font-semibold space-y-1">
                <span>{t.unit}</span>
                <select className={field} value={unit} onChange={e => { if (isUnit(e.target.value)) setUnit(e.target.value); }}>
                  {pantryUnits.map(value => <option key={value} value={value}>{unitLabel(value)}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <LiquidButton type="submit" size="sm" variant="primary" disabled={locked}>{editing ? t.save : t.add}</LiquidButton>
              {editing && <LiquidButton type="button" size="sm" variant="ghost" onClick={reset}>{t.cancel}</LiquidButton>}
            </div>
          </fieldset>
        </form>
        {screen.page.rows.length === 0 ? <p className="text-sm">{t.empty}</p> :
          <ul className="divide-y divide-[#304B3B]/15 dark:divide-[#DDE7D5]/15">
            {screen.page.rows.map(row => <li key={row.ingredientId} className="py-2 flex flex-wrap items-center gap-2 justify-between">
              <div className="min-w-0 break-all">
                <div className="text-sm font-semibold">{name(row.ingredientId)}</div>
                <div className="text-xs tabular-nums">{row.quantity} {unitLabel(row.unit)}</div>
              </div>
              <div className="flex gap-1">
                <LiquidButton type="button" size="sm" variant="ghost" disabled={locked} aria-label={t.edit + ' ' + name(row.ingredientId)}
                  onClick={() => { setEditing(row); setQty(String(row.quantity)); setUnit(row.unit); }}>{t.edit}</LiquidButton>
                <LiquidButton type="button" size="sm" variant="ghost" disabled={locked} aria-label={t.remove + ' ' + name(row.ingredientId)}
                  onClick={() => setRemove(row)}>{t.remove}</LiquidButton>
              </div>
            </li>)}
          </ul>}
        {(cursors.length > 1 || screen.page.next) && <div className="flex flex-wrap items-center gap-2 text-xs">
          <LiquidButton type="button" size="sm" variant="secondary" disabled={locked || cursors.length <= 1}
            onClick={() => { reset(); void load(cursors.slice(0, -1)); }}>{t.previous}</LiquidButton>
          <span>{t.page} {cursors.length}</span>
          <LiquidButton type="button" size="sm" variant="secondary" disabled={locked || !screen.page.next}
            onClick={() => { if (screen.page.next) { reset(); void load([...cursors, screen.page.next]); } }}>{t.next}</LiquidButton>
        </div>}
      </>}
      <ConfirmDialog open={remove !== null} title={t.confirm} description={t.confirmation} confirmLabel={t.remove}
        cancelLabel={t.cancel} danger onCancel={() => setRemove(null)} onConfirm={() => {
          if (remove) { setRemove(null); void mutate(remove, null); }
        }} />
    </section>
  );
}
