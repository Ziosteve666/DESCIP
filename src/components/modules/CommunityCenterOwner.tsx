import React, { useState } from 'react';
import { ccText } from '../../i18n/communityCenter';
import {
  ARTICLE_CATEGORIES, CONTRIBUTOR_CATEGORIES, FEEDBACK_STATUSES, RELEASE_CATEGORIES, ROADMAP_STATUSES, SUPPORT_USES,
  type CenterApi, type CenterEntry, type ContributorItem, type EntryKind, type FeedbackItem, type SupportInfo, type SupportLink,
} from '../../services/connected/communityCenter';
import type { Language } from '../../types/domain';
import { ConfirmDialog, LiquidButton } from '../ui/MotionPrimitives';
import { ListState, card, chip, input, usePaged } from './CommunityCenter';

type Toast = (k: 'success' | 'error' | 'info', m: string) => void;
type Section = 'roadmap' | 'release' | 'article' | 'feedback' | 'contributors' | 'support';
const SECTIONS: Section[] = ['roadmap', 'release', 'article', 'feedback', 'contributors', 'support'];
const lbl = 'block text-xs font-semibold mb-1';
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** Confirmation before any destructive Owner action (replaces the browser prompt; same dialog the rest of Owner HQ uses). */
function useConfirm(lang: Language) {
  const t = ccText(lang).owner;
  const [pending, setPending] = useState<(() => void) | null>(null);
  const ask = (run: () => void) => setPending(() => run);
  const dialog = (
    <ConfirmDialog open={pending !== null} title={t.confirmTitle} description={t.confirmDelete} danger
      confirmLabel={t.delete} cancelLabel={t.cancel}
      onConfirm={() => { const run = pending; setPending(null); run?.(); }} onCancel={() => setPending(null)} />
  );
  return { ask, dialog };
}

const EntryManager: React.FC<{ api: CenterApi; lang: Language; kind: EntryKind; onToast: Toast }> = ({ api, lang, kind, onToast }) => {
  const t = ccText(lang); const o = t.owner;
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState('');
  const [preview, setPreview] = useState(false);
  const { ask, dialog } = useConfirm(lang);
  const list = usePaged<CenterEntry>((offset) => api.entries(kind, { offset, search: q, status: kind === 'roadmap' ? flt : undefined, category: kind !== 'roadmap' ? flt : undefined }), [api, kind, q, flt]);
  const blank = { id: '', slug: '', category: kind === 'roadmap' ? '' : kind === 'release' ? 'new_feature' : 'getting_started', status: kind === 'roadmap' ? 'planned' : '', version: '', title_id: '', title_en: '', summary_id: '', summary_en: '', body_id: '', body_en: '', published: false };
  const [f, setF] = useState<typeof blank | null>(null);
  const edit = async (e: CenterEntry) => {
    const r = await api.entry(e.id);
    const x = r.ok && r.value ? r.value : e;
    setF({ id: x.id, slug: x.slug, category: x.category, status: x.status, version: x.version, title_id: x.titleId, title_en: x.titleEn, summary_id: x.summaryId, summary_en: x.summaryEn, body_id: x.bodyId ?? '', body_en: x.bodyEn ?? '', published: x.published });
  };
  const save = async () => {
    if (!f) return;
    const both = (a: string, b: string) => a.trim().length > 0 && b.trim().length > 0;
    const bodyOk = (f.body_id.trim() === '') === (f.body_en.trim() === '');
    if (!SLUG.test(f.slug)) { onToast('error', o.needSlug); return; }
    if (!both(f.title_id, f.title_en) || !both(f.summary_id, f.summary_en) || !bodyOk) { onToast('error', o.needBoth); return; }
    const r = await api.owner.saveEntry({ ...f, id: f.id || null, kind });
    if (r.ok) { onToast('success', o.saved); setF(null); list.reload(); } else onToast('error', o.failed);
  };
  const del = (id: string) => ask(async () => { const r = await api.owner.deleteEntry(id); if (r.ok) list.reload(); else onToast('error', o.failed); });
  const set = (k: keyof typeof blank, v: string | boolean) => setF((p) => (p ? { ...p, [k]: v } : p));
  const cats: readonly string[] = kind === 'release' ? RELEASE_CATEGORIES : kind === 'article' ? ARTICLE_CATEGORIES : [];
  const catLabel = (c: string) => (kind === 'release' ? t.release.cat[c as 'bug_fix'] : t.kb.cat[c as 'faq']) ?? c;
  if (f) return (
    <div className="space-y-2">
      <label className={lbl}>{o.slug}<input className={input} value={f.slug} onChange={(e) => set('slug', e.target.value)} /></label>
      {kind === 'roadmap' && <label className={lbl}>{o.status}<select className={input} value={f.status} onChange={(e) => set('status', e.target.value)}>{ROADMAP_STATUSES.map((s) => <option key={s} value={s}>{t.roadmap.status[s]}</option>)}</select></label>}
      {cats.length > 0 && <label className={lbl}>{o.category}<select className={input} value={f.category} onChange={(e) => set('category', e.target.value)}>{cats.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}</select></label>}
      {kind === 'release' && <label className={lbl}>{o.version}<input className={input} value={f.version} maxLength={24} onChange={(e) => set('version', e.target.value)} /></label>}
      <label className={lbl}>{o.titleId}<input className={input} value={f.title_id} onChange={(e) => set('title_id', e.target.value)} /></label>
      <label className={lbl}>{o.titleEn}<input className={input} value={f.title_en} onChange={(e) => set('title_en', e.target.value)} /></label>
      <label className={lbl}>{o.summaryId}<textarea className={`${input} py-2`} value={f.summary_id} onChange={(e) => set('summary_id', e.target.value)} /></label>
      <label className={lbl}>{o.summaryEn}<textarea className={`${input} py-2`} value={f.summary_en} onChange={(e) => set('summary_en', e.target.value)} /></label>
      <label className={lbl}>{o.bodyId}<textarea className={`${input} py-2 min-h-[100px]`} value={f.body_id} onChange={(e) => set('body_id', e.target.value)} /></label>
      <label className={lbl}>{o.bodyEn}<textarea className={`${input} py-2 min-h-[100px]`} value={f.body_en} onChange={(e) => set('body_en', e.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.published} onChange={(e) => set('published', e.target.checked)} />{o.published}</label>
      {preview && (
        <article className={card} aria-live="polite">
          <p className="text-xs text-[#586B5E] mb-1">{o.previewHint}</p>
          {(['id', 'en'] as const).map((l) => (
            <div key={l} className="mb-2"><p className="text-[11px] font-semibold text-[#73967B]">{l.toUpperCase()}{f.version ? ` · v${f.version}` : ''}</p>
              <p className="font-display text-base">{l === 'id' ? f.title_id : f.title_en}</p>
              <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{l === 'id' ? f.summary_id : f.summary_en}</p>
              <p className="text-sm whitespace-pre-line">{l === 'id' ? f.body_id : f.body_en}</p></div>
          ))}
        </article>
      )}
      <div className="flex flex-wrap gap-2"><LiquidButton size="sm" onClick={save}>{o.save}</LiquidButton><LiquidButton size="sm" variant="secondary" onClick={() => setPreview(!preview)}>{preview ? o.closePreview : o.preview}</LiquidButton><LiquidButton size="sm" variant="secondary" onClick={() => { setF(null); setPreview(false); }}>{o.cancel}</LiquidButton></div>
      {dialog}
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 items-center">
        <LiquidButton size="sm" onClick={() => setF(blank)}>{o.new}</LiquidButton>
        <input type="search" className={`${input} !w-auto flex-1 min-w-[140px]`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={o.search} aria-label={o.search} />
        {(kind === 'roadmap' || cats.length > 0) && (
          <select className={`${input} !w-auto`} value={flt} aria-label={kind === 'roadmap' ? o.status : o.category} onChange={(e) => setFlt(e.target.value)}>
            <option value="">{t.all}</option>
            {kind === 'roadmap' ? ROADMAP_STATUSES.map((x) => <option key={x} value={x}>{t.roadmap.status[x]}</option>) : cats.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
          </select>
        )}
      </div>
      <ListState lang={lang} state={list.state} empty={list.items.length === 0} emptyTitle={t.roadmap.empty} onRetry={list.reload} />
      <ul className="space-y-2">{list.items.map((e) => (
        <li key={e.id} className={`${card} flex items-center gap-2`}>
          <span className="flex-1 min-w-0 text-sm"><b>{lang === 'id' ? e.titleId : e.titleEn}</b><span className="block text-xs text-[#586B5E]">{e.published ? o.published : o.draft}{e.version ? ` · v${e.version}` : ''}</span></span>
          <LiquidButton size="sm" variant="secondary" onClick={() => edit(e)}>{o.edit}</LiquidButton>
          <LiquidButton size="sm" variant="secondary" onClick={() => del(e.id)}>{o.delete}</LiquidButton>
        </li>))}</ul>
      {dialog}
      {list.hasMore && <LiquidButton size="sm" variant="secondary" onClick={list.more}>{t.more}</LiquidButton>}
    </div>
  );
};

const FeedbackModeration: React.FC<{ api: CenterApi; lang: Language }> = ({ api, lang }) => {
  const t = ccText(lang); const o = t.owner;
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const list = usePaged<FeedbackItem>((offset) => api.feedback({ status, search: q, sort: 'new', offset }), [api, status, q]);
  const set = async (it: FeedbackItem, st: FeedbackItem['status'], hidden: boolean) => { await api.owner.setFeedback(it.id, st, hidden); list.reload(); };
  return (
    <div className="space-y-2">
      <div className="flex gap-2 overflow-x-auto"><button type="button" className={chip(status === '')} onClick={() => setStatus('')}>{t.all}</button>{FEEDBACK_STATUSES.map((s) => <button key={s} type="button" className={chip(status === s)} onClick={() => setStatus(s)}>{t.fb.status[s]}</button>)}</div>
      <input type="search" className={`${input} max-w-sm`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={o.search} aria-label={o.search} />
      <ListState lang={lang} state={list.state} empty={list.items.length === 0} emptyTitle={t.fb.empty} onRetry={list.reload} />
      <ul className="space-y-2">{list.items.map((it) => (
        <li key={it.id} className={card}>
          <p className="text-sm font-semibold">{it.title}</p>
          <p className="text-xs text-[#586B5E]">{it.votes} · {it.reports} {o.reports}{it.hidden ? ` · ${t.fb.hiddenNote}` : ''}</p>
          <div className="flex gap-2 mt-2">
            <select className="rounded-xl border border-[#304B3B]/15 bg-transparent text-xs min-h-[36px]" value={it.status} aria-label={o.status} onChange={(e) => set(it, e.target.value as FeedbackItem['status'], it.hidden)}>{FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{t.fb.status[s]}</option>)}</select>
            <LiquidButton size="sm" variant="secondary" onClick={() => set(it, it.status, !it.hidden)}>{it.hidden ? o.unhide : o.hide}</LiquidButton>
          </div>
        </li>))}</ul>
      {list.hasMore && <LiquidButton size="sm" variant="secondary" onClick={list.more}>{t.more}</LiquidButton>}
    </div>
  );
};

const ContributorManager: React.FC<{ api: CenterApi; lang: Language; onToast: Toast }> = ({ api, lang, onToast }) => {
  const t = ccText(lang); const o = t.owner;
  const { ask, dialog } = useConfirm(lang);
  const list = usePaged<ContributorItem>((offset) => api.contributors({ offset, all: true }), [api]);
  const [note, setNote] = useState<Record<string, string>>({});
  const [name, setName] = useState(''); const [cats, setCats] = useState<string[]>([]); const [cn, setCn] = useState('');
  const save = async (c: Record<string, unknown>) => { const r = await api.owner.saveContributor(c); if (r.ok) { onToast('success', o.saved); list.reload(); } else onToast('error', o.failed); };
  return (
    <div className="space-y-3">
      <ListState lang={lang} state={list.state} empty={list.items.length === 0} emptyTitle={t.contrib.empty} onRetry={list.reload} />
      <ul className="space-y-2">{list.items.map((c) => (
        <li key={c.id} className={`${card} space-y-2`}>
          <p className="text-sm font-semibold">{c.displayName} <span className="text-xs font-normal text-[#586B5E]">{c.published ? o.published : o.draft}</span></p>
          <p className="text-xs text-[#586B5E]">{c.categories.join(', ')}</p>
          {!c.published && <input className={input} placeholder={o.consentNote} value={note[c.id] ?? ''} onChange={(e) => setNote({ ...note, [c.id]: e.target.value })} />}
          <div className="flex gap-2">
            {!c.published && <LiquidButton size="sm" onClick={() => save({ id: c.id, display_name: c.displayName, categories: c.categories, contributions: c.contributions, consent_note: note[c.id] ?? '', published: true })}>{o.verify}</LiquidButton>}
            {c.published && <LiquidButton size="sm" variant="secondary" onClick={() => save({ id: c.id, display_name: c.displayName, categories: c.categories, contributions: c.contributions, consent_note: 'kept', published: false })}>{o.hide}</LiquidButton>}
            <LiquidButton size="sm" variant="secondary" onClick={() => ask(async () => { await api.owner.deleteContributor(c.id); list.reload(); })}>{o.delete}</LiquidButton>
          </div>
        </li>))}</ul>
      <div className={`${card} space-y-2`}>
        <p className="font-display text-base">{o.new}</p>
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.contrib.name} />
        <div className="flex flex-wrap gap-2">{CONTRIBUTOR_CATEGORIES.map((k) => <button key={k} type="button" className={chip(cats.includes(k))} aria-pressed={cats.includes(k)} onClick={() => setCats((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}>{t.contrib.cat[k]}</button>)}</div>
        <input className={input} value={cn} onChange={(e) => setCn(e.target.value)} placeholder={o.consentNote} />
        {dialog}
        <LiquidButton size="sm" disabled={name.trim().length < 2 || cats.length === 0 || cn.trim().length < 3} onClick={async () => { await save({ display_name: name.trim(), categories: cats, contributions: [], consent_note: cn.trim(), published: true }); setName(''); setCn(''); setCats([]); }}>{o.save}</LiquidButton>
      </div>
    </div>
  );
};

const SupportManager: React.FC<{ api: CenterApi; lang: Language; onToast: Toast }> = ({ api, lang, onToast }) => {
  const t = ccText(lang); const o = t.owner;
  const { ask, dialog } = useConfirm(lang);
  const [s, setS] = useState<SupportInfo | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rep, setRep] = useState({ period_label: '', period_start: '', period_end: '', currency: 'IDR', received: '', spent: '', note_id: '', note_en: '', published: false });
  React.useEffect(() => { let live = true; void api.support().then((r) => { if (!live) return; if (r.ok) { setS(r.value); setState('ready'); } else setState('error'); }); return () => { live = false; }; }, [api]);
  if (state === 'loading') return <p className="text-sm">{t.loading}</p>;
  if (state === 'error' || !s) return <p className="text-sm">{t.error}</p>;
  const upd = (p: Partial<SupportInfo>) => setS({ ...s, ...p });
  const setLink = (i: number, p: Partial<SupportLink>) => upd({ links: s.links.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const save = async () => {
    const r = await api.owner.saveSupport({ page_visible: s.pageVisible, goal_id: s.goalId, goal_en: s.goalEn, uses: s.uses, monthly_target: s.monthlyTarget ?? '', currency: s.currency, links: s.links });
    onToast(r.ok ? 'success' : 'error', r.ok ? o.saved : o.failed);
  };
  const saveReport = async () => {
    const r = await api.owner.saveReport({ ...rep, received: Number(rep.received), spent: Number(rep.spent), breakdown: [] });
    if (r.ok) { onToast('success', o.saved); const x = await api.support(); if (x.ok) setS(x.value); } else onToast('error', o.failed);
  };
  return (
    <div className="space-y-4">
      {dialog}
      <div className={`${card} space-y-2`}>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.pageVisible} onChange={(e) => upd({ pageVisible: e.target.checked })} />{o.pageVisible}</label>
        <label className={lbl}>{o.goalId}<textarea className={`${input} py-2`} value={s.goalId} onChange={(e) => upd({ goalId: e.target.value })} /></label>
        <label className={lbl}>{o.goalEn}<textarea className={`${input} py-2`} value={s.goalEn} onChange={(e) => upd({ goalEn: e.target.value })} /></label>
        <p className={lbl}>{o.usesLabel}</p>
        <div className="flex flex-wrap gap-2">{SUPPORT_USES.map((u) => <button key={u} type="button" aria-pressed={s.uses.includes(u)} className={chip(s.uses.includes(u))} onClick={() => upd({ uses: s.uses.includes(u) ? s.uses.filter((x) => x !== u) : [...s.uses, u] })}>{t.sup.use[u]}</button>)}</div>
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl}>{o.monthlyTarget}<input className={input} inputMode="decimal" value={s.monthlyTarget ?? ''} onChange={(e) => upd({ monthlyTarget: e.target.value === '' ? null : Number(e.target.value) || 0 })} /></label>
          <label className={lbl}>{o.currency}<input className={input} maxLength={3} value={s.currency} onChange={(e) => upd({ currency: e.target.value.toUpperCase() })} /></label>
        </div>
        <p className={lbl}>{o.linksLabel}</p><p className="text-xs text-[#586B5E]">{o.linkHint}</p>
        {s.links.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-4">
            <input className={input} placeholder={o.provider} value={l.provider} onChange={(e) => setLink(i, { provider: e.target.value.toLowerCase() })} />
            <input className={input} placeholder={o.label} value={l.label} onChange={(e) => setLink(i, { label: e.target.value })} />
            <input className={input} placeholder="https://…" value={l.url} onChange={(e) => setLink(i, { url: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={l.enabled} onChange={(e) => setLink(i, { enabled: e.target.checked })} />{o.enabled}</label>
          </div>))}
        {s.links.length < 5 && <LiquidButton size="sm" variant="secondary" onClick={() => upd({ links: [...s.links, { provider: '', label: '', url: '', enabled: false }] })}>{o.addLink}</LiquidButton>}
        <div><LiquidButton size="sm" onClick={save}>{o.save}</LiquidButton></div>
      </div>
      <div className={`${card} space-y-2`}>
        <p className="font-display text-base">{o.reportsLabel}</p>
        <ul className="text-sm space-y-1">{s.reports.map((r) => (
          <li key={r.id} className="flex items-center gap-2"><span className="flex-1">{r.period} · {r.received}/{r.spent} {r.currency} · {r.published ? o.published : o.draft}</span>
            <LiquidButton size="sm" variant="secondary" onClick={() => ask(async () => { await api.owner.deleteReport(r.id); const x = await api.support(); if (x.ok) setS(x.value); })}>{o.delete}</LiquidButton></li>))}</ul>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={input} placeholder={o.periodLabel} value={rep.period_label} onChange={(e) => setRep({ ...rep, period_label: e.target.value })} />
          <input className={input} maxLength={3} placeholder={o.currency} value={rep.currency} onChange={(e) => setRep({ ...rep, currency: e.target.value.toUpperCase() })} />
          <label className={lbl}>{o.start}<input type="date" className={input} value={rep.period_start} onChange={(e) => setRep({ ...rep, period_start: e.target.value })} /></label>
          <label className={lbl}>{o.end}<input type="date" className={input} value={rep.period_end} onChange={(e) => setRep({ ...rep, period_end: e.target.value })} /></label>
          <input className={input} inputMode="decimal" placeholder={o.received} value={rep.received} onChange={(e) => setRep({ ...rep, received: e.target.value })} />
          <input className={input} inputMode="decimal" placeholder={o.spent} value={rep.spent} onChange={(e) => setRep({ ...rep, spent: e.target.value })} />
          <input className={input} placeholder={o.noteId} value={rep.note_id} onChange={(e) => setRep({ ...rep, note_id: e.target.value })} />
          <input className={input} placeholder={o.noteEn} value={rep.note_en} onChange={(e) => setRep({ ...rep, note_en: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rep.published} onChange={(e) => setRep({ ...rep, published: e.target.checked })} />{o.published}</label>
        <LiquidButton size="sm" onClick={saveReport} disabled={!rep.period_label || !rep.period_start || !rep.period_end || rep.received === '' || rep.spent === ''}>{o.save}</LiquidButton>
      </div>
    </div>
  );
};

/** Owner-only management inside Owner HQ. All server writes re-check the Owner role and are audited. */
export const CommunityCenterOwner: React.FC<{ api: CenterApi | null; lang: Language; onToast: Toast }> = ({ api, lang, onToast }) => {
  const t = ccText(lang); const o = t.owner;
  const [sec, setSec] = useState<Section>('roadmap');
  if (!api) return <div className={card}><p className="text-sm">{t.demoNotice}</p></div>;
  return (
    <div className="space-y-3">
      <div><h2 className="font-display text-xl text-[#304B3B] dark:text-[#EDF2EC]">{o.title}</h2><p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{o.hint}</p></div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">{SECTIONS.map((x) => <button key={x} type="button" role="tab" aria-selected={sec === x} className={chip(sec === x)} onClick={() => setSec(x)}>{o.sections[x]}</button>)}</div>
      {sec === 'feedback' ? <FeedbackModeration api={api} lang={lang} />
        : sec === 'contributors' ? <ContributorManager api={api} lang={lang} onToast={onToast} />
        : sec === 'support' ? <SupportManager api={api} lang={lang} onToast={onToast} />
        : <EntryManager key={sec} api={api} lang={lang} kind={sec} onToast={onToast} />}
    </div>
  );
};
