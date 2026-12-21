import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, HeartHandshake, Lightbulb, Loader2, Map as MapIcon, Megaphone, Search, Users } from 'lucide-react';
import { ccText } from '../../i18n/communityCenter';
import { KNOWLEDGE_ARTICLES, type KnowledgeArticle } from '../../data/knowledgeArticles';
import {
  ARTICLE_CATEGORIES, CENTER_PAGE, CONTRIBUTOR_CATEGORIES, RELEASE_CATEGORIES, ROADMAP_STATUSES,
  type CenterApi, type CenterEntry, type ContributorItem, type EntryKind,
} from '../../services/connected/communityCenter';
import type { ConnectedResult } from '../../services/connected/verifiedBearer';
import type { Language } from '../../types/domain';
import { LiquidButton } from '../ui/MotionPrimitives';
import { CenterFeedback } from './CenterFeedback';
import { CenterSupport } from './CenterSupport';

export type CenterTab = 'roadmap' | 'contributors' | 'knowledge' | 'whatsnew' | 'feedback' | 'support';
const TABS: { id: CenterTab; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'roadmap', icon: MapIcon }, { id: 'contributors', icon: Users }, { id: 'knowledge', icon: BookOpen },
  { id: 'whatsnew', icon: Megaphone }, { id: 'feedback', icon: Lightbulb }, { id: 'support', icon: HeartHandshake },
];

export const card = 'rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 p-4';
export const input = 'w-full min-h-[40px] px-3 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/15 text-sm';
export const chip = (on: boolean) => `px-3 py-1.5 rounded-2xl text-xs font-semibold whitespace-nowrap ${on
  ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]' : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/10'}`;

export function fmtDate(v: string | null | undefined, lang: Language): string {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Paged list loader: one page at a time, "load more" appends, never fetches everything. */
export function usePaged<T>(load: (offset: number) => Promise<ConnectedResult<T[]>>, deps: unknown[], size = CENTER_PAGE) {
  const [items, setItems] = useState<T[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (offset: number, replace: boolean) => {
    setBusy(true);
    const res = await load(offset);
    setBusy(false);
    if (!res.ok) { if (replace) setState('error'); return; }
    setItems((prev) => (replace ? res.value : [...prev, ...res.value]));
    setHasMore(res.value.length >= size);
    setState('ready');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { setState('loading'); setItems([]); void run(0, true); }, [run]);
  return { items, state, hasMore, busy, more: () => run(items.length, false), reload: () => { setState('loading'); void run(0, true); } };
}

export const ListState: React.FC<{ lang: Language; state: 'loading' | 'ready' | 'error'; empty: boolean; emptyTitle: string; emptyHint?: string; onRetry: () => void }> = ({ lang, state, empty, emptyTitle, emptyHint, onRetry }) => {
  const t = ccText(lang);
  if (state === 'loading') return <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] flex items-center gap-2" role="status"><Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" />{t.loading}</p>;
  if (state === 'error') return <div className={card}><p className="text-sm mb-2">{t.error}</p><LiquidButton size="sm" variant="secondary" onClick={onRetry}>{t.retry}</LiquidButton></div>;
  if (empty) return <div className={`${card} text-center py-8`}><p className="font-display text-lg text-[#304B3B] dark:text-[#EDF2EC]">{emptyTitle}</p>{emptyHint && <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] mt-1">{emptyHint}</p>}</div>;
  return null;
};

const MoreButton: React.FC<{ lang: Language; hasMore: boolean; busy: boolean; onMore: () => void }> = ({ lang, hasMore, busy, onMore }) =>
  hasMore ? <div className="pt-1"><LiquidButton size="sm" variant="secondary" onClick={onMore} disabled={busy}>{busy ? ccText(lang).loading : ccText(lang).more}</LiquidButton></div> : null;

const Paragraphs: React.FC<{ text: string }> = ({ text }) => (
  <>{text.split(/\n{2,}/).filter(Boolean).map((p, i) => <p key={i} className="text-sm leading-relaxed whitespace-pre-line mb-3">{p}</p>)}</>
);

/** Entry list + detail for roadmap / release notes / owner-managed articles. */
const EntryTab: React.FC<{ api: CenterApi; lang: Language; kind: EntryKind; isOwner: boolean }> = ({ api, lang, kind, isOwner }) => {
  const t = ccText(lang);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = usePaged<CenterEntry>((offset) => api.entries(kind, { status: kind === 'roadmap' ? filter : undefined, category: kind === 'release' ? filter : undefined, offset }), [api, kind, filter]);
  const filters = kind === 'roadmap' ? ROADMAP_STATUSES : kind === 'release' ? RELEASE_CATEGORIES : [];
  const label = (v: string) => (kind === 'roadmap' ? t.roadmap.status[v as keyof typeof t.roadmap.status] : t.release.cat[v as keyof typeof t.release.cat]) ?? v;
  if (open) return <EntryDetail api={api} lang={lang} id={open} kind={kind} label={label} onBack={() => setOpen(null)} />;
  const emptyTitle = kind === 'roadmap' ? t.roadmap.empty : t.release.empty;
  const emptyHint = kind === 'roadmap' ? t.roadmap.emptyHint : t.release.emptyHint;
  return (
    <div className="space-y-3">
      {kind === 'roadmap' && <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{t.roadmap.disclaimer}</p>}
      {filters.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group">
          <button type="button" className={chip(filter === '')} onClick={() => setFilter('')}>{t.all}</button>
          {filters.map((f) => <button key={f} type="button" className={chip(filter === f)} onClick={() => setFilter(f)}>{label(f)}</button>)}
        </div>
      )}
      <ListState lang={lang} state={list.state} empty={list.items.length === 0} emptyTitle={emptyTitle} emptyHint={emptyHint} onRetry={list.reload} />
      <ul className="space-y-2">
        {list.items.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => setOpen(e.id)} className={`${card} w-full text-left flex items-start gap-3 hover:border-[#73967B]`}>
              <span className="flex-1 min-w-0">
                <span className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]">{label(kind === 'roadmap' ? e.status : e.category)}</span>
                  {e.version && <span className="font-mono text-[11px] text-[#586B5E]">v{e.version}</span>}
                  {!e.published && isOwner && <span className="text-[11px] font-semibold text-[#8E5331]">{lang === 'id' ? 'Draf' : 'Draft'}</span>}
                  <span className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{fmtDate(e.publishedAt ?? e.updatedAt, lang)}</span>
                </span>
                <span className="block font-display text-base text-[#304B3B] dark:text-[#EDF2EC]">{lang === 'id' ? e.titleId : e.titleEn}</span>
                <span className="block text-sm text-[#586B5E] dark:text-[#A1B3A6]">{lang === 'id' ? e.summaryId : e.summaryEn}</span>
              </span>
              <ChevronRight className="w-4 h-4 mt-1 text-[#586B5E] shrink-0" />
            </button>
          </li>
        ))}
      </ul>
      <MoreButton lang={lang} hasMore={list.hasMore} busy={list.busy} onMore={list.more} />
    </div>
  );
};

const EntryDetail: React.FC<{ api: CenterApi; lang: Language; id: string; kind: EntryKind; label: (v: string) => string; onBack: () => void }> = ({ api, lang, id, kind, label, onBack }) => {
  const t = ccText(lang);
  const [entry, setEntry] = useState<CenterEntry | null | 'error'>(null);
  useEffect(() => { let live = true; void api.entry(id).then((r) => { if (live) setEntry(r.ok ? r.value : 'error'); }); return () => { live = false; }; }, [api, id]);
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="text-xs font-semibold text-[#73967B] flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" />{t.backToList}</button>
      {entry === null && <p className="text-sm" role="status">{t.loading}</p>}
      {entry === 'error' && <p className="text-sm">{t.error}</p>}
      {entry && entry !== 'error' && (
        <article className={card}>
          <p className="text-[11px] font-semibold text-[#73967B] mb-1">{label(kind === 'roadmap' ? entry.status : entry.category)}{entry.version ? ` · v${entry.version}` : ''} · {fmtDate(entry.publishedAt ?? entry.updatedAt, lang)}</p>
          <h2 className="font-display text-xl text-[#304B3B] dark:text-[#EDF2EC] mb-2">{lang === 'id' ? entry.titleId : entry.titleEn}</h2>
          <Paragraphs text={(lang === 'id' ? entry.bodyId : entry.bodyEn) || (lang === 'id' ? entry.summaryId : entry.summaryEn)} />
          {kind === 'roadmap' && entry.history && entry.history.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#304B3B]/10">
              <p className="text-xs font-semibold mb-1">{t.roadmap.history}</p>
              <ul className="text-xs text-[#586B5E] dark:text-[#A1B3A6] space-y-0.5">
                {entry.history.map((h, i) => <li key={i}>{fmtDate(h.at, lang)} · {label(h.from)} → {label(h.to)}</li>)}
              </ul>
            </div>
          )}
        </article>
      )}
    </div>
  );
};

/** Knowledge Center: built-in bilingual articles + Owner-added articles; searchable, categorised, with related articles. */
const KnowledgeTab: React.FC<{ api: CenterApi | null; lang: Language }> = ({ api, lang }) => {
  const t = ccText(lang);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const remote = usePaged<CenterEntry>((offset) => (api ? api.entries('article', { category: cat, search: query, offset }) : Promise.resolve({ ok: true as const, value: [] })), [api, cat, query]);
  const local = useMemo(() => {
    const q = query.trim().toLowerCase();
    return KNOWLEDGE_ARTICLES.filter((a) => (!cat || a.category === cat) && (!q || `${a.title[lang]} ${a.summary[lang]} ${a.body[lang].join(' ')}`.toLowerCase().includes(q)));
  }, [query, cat, lang]);
  const byId = (id: string) => KNOWLEDGE_ARTICLES.find((a) => a.id === id);
  const catLabel = (c: string) => t.kb.cat[c as keyof typeof t.kb.cat] ?? c;

  if (open) {
    const a: KnowledgeArticle | undefined = byId(open);
    if (a) return (
      <div className="space-y-3">
        <button type="button" onClick={() => setOpen(null)} className="text-xs font-semibold text-[#73967B] flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" />{t.backToList}</button>
        <article className={card}>
          <p className="text-[11px] font-semibold text-[#73967B] mb-1">{catLabel(a.category)} · {t.kb.updated} {fmtDate(a.updated, lang)}</p>
          <h2 className="font-display text-xl text-[#304B3B] dark:text-[#EDF2EC] mb-2">{a.title[lang]}</h2>
          {a.body[lang].map((p, i) => <p key={i} className="text-sm leading-relaxed mb-3">{p}</p>)}
          {a.related.length > 0 && (
            <div className="pt-3 border-t border-[#304B3B]/10">
              <p className="text-xs font-semibold mb-1">{t.kb.related}</p>
              <div className="flex flex-wrap gap-2">{a.related.map((r) => byId(r)).filter((x): x is KnowledgeArticle => !!x).map((r) => <button key={r.id} type="button" className={chip(false)} onClick={() => setOpen(r.id)}>{r.title[lang]}</button>)}</div>
            </div>
          )}
        </article>
      </div>
    );
    return <EntryDetail api={api!} lang={lang} id={open} kind="article" label={catLabel} onBack={() => setOpen(null)} />;
  }
  const none = local.length === 0 && remote.items.length === 0 && remote.state !== 'loading';
  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} className={`${input} pl-9`} />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group">
        <button type="button" className={chip(cat === '')} onClick={() => setCat('')}>{t.all}</button>
        {ARTICLE_CATEGORIES.map((c) => <button key={c} type="button" className={chip(cat === c)} onClick={() => setCat(c)}>{catLabel(c)}</button>)}
      </div>
      {none && <div className={`${card} text-center py-6 text-sm`}>{t.kb.empty}</div>}
      <ul className="space-y-2">
        {local.map((a) => (
          <li key={a.id}><button type="button" onClick={() => setOpen(a.id)} className={`${card} w-full text-left hover:border-[#73967B]`}>
            <span className="text-[11px] font-semibold text-[#73967B]">{catLabel(a.category)}</span>
            <span className="block font-display text-base text-[#304B3B] dark:text-[#EDF2EC]">{a.title[lang]}</span>
            <span className="block text-sm text-[#586B5E] dark:text-[#A1B3A6]">{a.summary[lang]}</span>
          </button></li>
        ))}
        {remote.items.map((e) => (
          <li key={e.id}><button type="button" onClick={() => setOpen(e.id)} className={`${card} w-full text-left hover:border-[#73967B]`}>
            <span className="text-[11px] font-semibold text-[#73967B]">{catLabel(e.category)} · {t.kb.updated} {fmtDate(e.updatedAt, lang)}</span>
            <span className="block font-display text-base text-[#304B3B] dark:text-[#EDF2EC]">{lang === 'id' ? e.titleId : e.titleEn}</span>
            <span className="block text-sm text-[#586B5E] dark:text-[#A1B3A6]">{lang === 'id' ? e.summaryId : e.summaryEn}</span>
          </button></li>
        ))}
      </ul>
      <MoreButton lang={lang} hasMore={remote.hasMore} busy={remote.busy} onMore={remote.more} />
    </div>
  );
};

/** Contributors: only people who consented and were verified by the Owner. No counts, ranks or points. */
const ContributorsTab: React.FC<{ api: CenterApi; lang: Language; onToast: (k: 'success' | 'error' | 'info', m: string) => void }> = ({ api, lang, onToast }) => {
  const t = ccText(lang);
  const list = usePaged<ContributorItem>((offset) => api.contributors({ offset }), [api]);
  const [name, setName] = useState('');
  const [cats, setCats] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = list.items.find((c) => c.mine);
  const shown = list.items.filter((c) => c.published);
  const send = async () => {
    setBusy(true);
    const r = await api.requestListing(name.trim(), cats, consent);
    setBusy(false);
    if (r.ok) { onToast('success', t.contrib.requested); list.reload(); } else onToast('error', t.error);
  };
  const withdraw = async () => { const r = await api.withdrawListing(); if (r.ok) list.reload(); else onToast('error', t.error); };
  return (
    <div className="space-y-4">
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.contrib.thanks}</p>
      <ListState lang={lang} state={list.state} empty={shown.length === 0} emptyTitle={t.contrib.empty} emptyHint={t.contrib.emptyHint} onRetry={list.reload} />
      <ul className="grid sm:grid-cols-2 gap-2">
        {shown.map((c) => (
          <li key={c.id} className={card}>
            <p className="font-display text-base text-[#304B3B] dark:text-[#EDF2EC]">{c.displayName}{c.mine ? ` (${t.contrib.mine})` : ''}</p>
            <div className="flex flex-wrap gap-1.5 mt-1.5">{c.categories.map((k) => <span key={k} className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]">{t.contrib.cat[k as keyof typeof t.contrib.cat] ?? k}</span>)}</div>
            {c.contributions.length > 0 && <ul className="mt-2 text-xs text-[#586B5E] dark:text-[#A1B3A6] space-y-0.5">{c.contributions.slice(0, 5).map((x, i) => <li key={i}>{t.contrib.cat[x.category as keyof typeof t.contrib.cat] ?? x.category}: {x.title}</li>)}</ul>}
          </li>
        ))}
      </ul>
      <MoreButton lang={lang} hasMore={list.hasMore} busy={list.busy} onMore={list.more} />
      <div className={card}>
        <p className="font-display text-base mb-1">{t.contrib.join}</p>
        {mine ? (
          <div className="space-y-2">
            <p className="text-sm">{mine.published ? mine.displayName : t.contrib.pending}</p>
            <LiquidButton size="sm" variant="secondary" onClick={withdraw}>{t.contrib.withdraw}</LiquidButton>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{t.contrib.joinHint}</p>
            <input className={input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t.contrib.name} aria-label={t.contrib.name} />
            <div className="flex flex-wrap gap-2">{CONTRIBUTOR_CATEGORIES.map((k) => <button key={k} type="button" aria-pressed={cats.includes(k)} className={chip(cats.includes(k))} onClick={() => setCats((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}>{t.contrib.cat[k]}</button>)}</div>
            <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />{t.contrib.consent}</label>
            <LiquidButton size="sm" onClick={send} disabled={busy || !consent || name.trim().length < 2 || cats.length === 0}>{t.contrib.send}</LiquidButton>
          </div>
        )}
      </div>
    </div>
  );
};

export const CommunityCenter: React.FC<{
  lang: Language; api: CenterApi | null; isOwner: boolean; initialTab?: CenterTab; onBack: () => void;
  onToast: (k: 'success' | 'error' | 'info', m: string) => void;
}> = ({ lang, api, isOwner, initialTab = 'knowledge', onBack, onToast }) => {
  const t = ccText(lang);
  const [tab, setTab] = useState<CenterTab>(initialTab);
  return (
    <section className="space-y-4" aria-label={t.title}>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label={t.back} className="p-2 rounded-2xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10"><ArrowLeft className="w-4 h-4" /></button>
        <div>
          <h1 className="font-display text-2xl text-[#304B3B] dark:text-[#EDF2EC]">{t.title}</h1>
          <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{t.intro}</p>
        </div>
      </div>
      <div role="tablist" aria-label={t.title} className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map(({ id, icon: Icon }) => (
          <button key={id} type="button" role="tab" id={`cc-tab-${id}`} aria-selected={tab === id} aria-controls="cc-panel" onClick={() => setTab(id)} className={`${chip(tab === id)} inline-flex items-center gap-1.5`}>
            <Icon className="w-3.5 h-3.5" />{t.tabs[id]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="cc-panel" aria-labelledby={`cc-tab-${tab}`}>
        {tab === 'knowledge' ? <KnowledgeTab api={api} lang={lang} />
          : !api ? <div className={card}><p className="text-sm">{t.demoNotice}</p></div>
          : tab === 'roadmap' ? <EntryTab api={api} lang={lang} kind="roadmap" isOwner={isOwner} />
          : tab === 'whatsnew' ? <EntryTab api={api} lang={lang} kind="release" isOwner={isOwner} />
          : tab === 'contributors' ? <ContributorsTab api={api} lang={lang} onToast={onToast} />
          : tab === 'feedback' ? <CenterFeedback api={api} lang={lang} isOwner={isOwner} onToast={onToast} />
          : <CenterSupport api={api} lang={lang} />}
      </div>
    </section>
  );
};
