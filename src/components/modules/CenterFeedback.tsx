import React, { useState } from 'react';
import { ChevronUp, Flag, Search, Trash2 } from 'lucide-react';
import { ccText } from '../../i18n/communityCenter';
import { FEEDBACK_CATEGORIES, FEEDBACK_KINDS, FEEDBACK_STATUSES, type CenterApi, type FeedbackComment, type FeedbackItem } from '../../services/connected/communityCenter';
import type { Language } from '../../types/domain';
import { LiquidButton } from '../ui/MotionPrimitives';
import { ListState, card, chip, fmtDate, input, usePaged } from './CommunityCenter';

type Toast = (k: 'success' | 'error' | 'info', m: string) => void;

const Comments: React.FC<{ api: CenterApi; lang: Language; item: FeedbackItem; isOwner: boolean; onToast: Toast; onCount: () => void }> = ({ api, lang, item, isOwner, onToast, onCount }) => {
  const t = ccText(lang);
  const list = usePaged<FeedbackComment>((offset) => api.comments(item.id, offset), [api, item.id]);
  const [text, setText] = useState('');
  const send = async () => {
    const r = await api.comment(item.id, text.trim());
    if (r.ok) { setText(''); list.reload(); onCount(); } else onToast('error', t.fb.limit);
  };
  return (
    <div className="mt-3 pt-3 border-t border-[#304B3B]/10 space-y-2">
      <ListState lang={lang} state={list.state} empty={list.items.length === 0} emptyTitle={t.fb.noComments} onRetry={list.reload} />
      <ul className="space-y-1.5">
        {list.items.map((c) => (
          <li key={c.id} className="text-sm">
            <span className={c.hidden ? 'italic text-[#586B5E]' : ''}>{c.hidden ? t.fb.hiddenNote : c.body}</span>
            <span className="text-[11px] text-[#586B5E] ml-2">{fmtDate(c.createdAt, lang)}{c.mine ? ` · ${t.fb.yours}` : ''}</span>
            {isOwner && <button type="button" className="text-[11px] ml-2 underline" onClick={async () => { await api.owner.hideComment(c.id, !c.hidden); list.reload(); }}>{c.hidden ? t.owner.unhide : t.owner.hide}</button>}
          </li>
        ))}
      </ul>
      {list.hasMore && <LiquidButton size="sm" variant="secondary" onClick={list.more}>{t.more}</LiquidButton>}
      <div className="flex gap-2">
        <input className={input} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder={t.fb.commentPlaceholder} aria-label={t.fb.commentPlaceholder} />
        <LiquidButton size="sm" onClick={send} disabled={text.trim().length < 2}>{t.fb.send}</LiquidButton>
      </div>
    </div>
  );
};

export const CenterFeedback: React.FC<{ api: CenterApi; lang: Language; isOwner: boolean; onToast: Toast }> = ({ api, lang, isOwner, onToast }) => {
  const t = ccText(lang);
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'new' | 'top'>('top');
  const [mine, setMine] = useState(false);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState({ kind: 'idea', category: 'other', title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const list = usePaged<FeedbackItem>((offset) => api.feedback({ kind, status, category, search: query, sort, mine, offset }), [api, kind, status, category, sort, mine, query]);
  const [local, setLocal] = useState<Record<string, { voted: boolean; votes: number }>>({});

  const submit = async () => {
    setBusy(true);
    const r = await api.submitFeedback(form.kind, form.category, form.title.trim(), form.body.trim());
    setBusy(false);
    if (r.ok) { onToast('success', t.fb.sent); setForm({ ...form, title: '', body: '' }); list.reload(); } else onToast('error', t.fb.limit);
  };
  const vote = async (it: FeedbackItem) => {
    const cur = local[it.id] ?? { voted: it.voted, votes: it.votes };
    const next = !cur.voted;
    const r = await api.vote(it.id, next);
    if (r.ok) setLocal((p) => ({ ...p, [it.id]: { voted: next, votes: Math.max(0, cur.votes + (next ? 1 : -1)) } }));
    else onToast('error', t.fb.limit);
  };
  const report = async (id: string) => { const r = await api.report(id, 'inappropriate'); onToast(r.ok ? 'success' : 'error', r.ok ? t.fb.reported : t.fb.limit); };
  const remove = async (id: string) => { const r = await api.deleteOwnFeedback(id); if (r.ok) list.reload(); };
  const setStatusOwner = async (it: FeedbackItem, st: typeof FEEDBACK_STATUSES[number]) => { await api.owner.setFeedback(it.id, st, it.hidden); list.reload(); };

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{t.fb.hint}</p>
      <div className={`${card} space-y-2`}>
        <p className="font-display text-base">{t.fb.new}</p>
        <div className="flex flex-wrap gap-2">
          {FEEDBACK_KINDS.map((k) => <button key={k} type="button" aria-pressed={form.kind === k} className={chip(form.kind === k)} onClick={() => setForm({ ...form, kind: k })}>{t.fb.kind[k]}</button>)}
        </div>
        <select className={input} value={form.category} aria-label={t.owner.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{t.fb.cat[c]}</option>)}
        </select>
        <input className={input} value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t.fb.titleLabel} aria-label={t.fb.titleLabel} />
        <textarea className={`${input} py-2 min-h-[80px]`} value={form.body} maxLength={2000} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder={t.fb.bodyLabel} aria-label={t.fb.bodyLabel} />
        <LiquidButton size="sm" onClick={submit} disabled={busy || form.title.trim().length < 4}>{t.fb.submit}</LiquidButton>
      </div>

      <div className="space-y-2">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#586B5E]" />
          <input type="search" className={`${input} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group">
          <button type="button" className={chip(status === '')} onClick={() => setStatus('')}>{t.all}</button>
          {FEEDBACK_STATUSES.map((s) => <button key={s} type="button" className={chip(status === s)} onClick={() => setStatus(s)}>{t.fb.status[s]}</button>)}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group">
          <select className={`${input} !w-auto`} value={kind} aria-label={t.fb.new} onChange={(e) => setKind(e.target.value)}><option value="">{t.all}</option>{FEEDBACK_KINDS.map((k) => <option key={k} value={k}>{t.fb.kind[k]}</option>)}</select>
          <select className={`${input} !w-auto`} value={category} aria-label={t.owner.category} onChange={(e) => setCategory(e.target.value)}><option value="">{t.all}</option>{FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{t.fb.cat[c]}</option>)}</select>
          <button type="button" className={chip(sort === 'top')} onClick={() => setSort('top')}>{t.fb.sortTop}</button>
          <button type="button" className={chip(sort === 'new')} onClick={() => setSort('new')}>{t.fb.sortNew}</button>
          <button type="button" className={chip(mine)} aria-pressed={mine} onClick={() => setMine(!mine)}>{t.fb.mine}</button>
        </div>
      </div>

      <ListState lang={lang} state={list.state} empty={list.items.length === 0} emptyTitle={t.fb.empty} emptyHint={t.fb.emptyHint} onRetry={list.reload} />
      <ul className="space-y-2">
        {list.items.map((it) => {
          const l = local[it.id] ?? { voted: it.voted, votes: it.votes };
          return (
            <li key={it.id} className={card}>
              <div className="flex items-start gap-3">
                <button type="button" onClick={() => vote(it)} aria-pressed={l.voted} aria-label={l.voted ? t.fb.voted : t.fb.vote}
                  className={`flex flex-col items-center min-w-[44px] min-h-[44px] rounded-2xl border px-2 py-1 ${l.voted ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914] border-transparent' : 'border-[#304B3B]/15'}`}>
                  <ChevronUp className="w-4 h-4" /><span className="font-mono text-xs">{l.votes}</span>
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]">{t.fb.status[it.status]}</span>
                    <span className="text-[11px] text-[#586B5E]">{t.fb.kind[it.kind as 'feedback'] ?? it.kind} · {t.fb.cat[it.category as 'other'] ?? it.category} · {fmtDate(it.createdAt, lang)}</span>
                    {it.mine && <span className="text-[11px] font-semibold text-[#73967B]">{t.fb.yours}</span>}
                    {it.hidden && <span className="text-[11px] text-[#8E5331]">{t.fb.hiddenNote}</span>}
                  </div>
                  <p className="font-display text-base text-[#304B3B] dark:text-[#EDF2EC]">{it.title}</p>
                  {it.body && <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] whitespace-pre-line">{it.body}</p>}
                  <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
                    <button type="button" className="underline" onClick={() => setOpenId(openId === it.id ? null : it.id)}>{t.fb.comments} ({it.comments})</button>
                    {!it.mine && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => report(it.id)}><Flag className="w-3 h-3" />{t.fb.report}</button>}
                    {it.mine && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => remove(it.id)}><Trash2 className="w-3 h-3" />{t.fb.delete}</button>}
                    {isOwner && (
                      <select className="rounded-xl border border-[#304B3B]/15 bg-transparent text-xs min-h-[32px]" value={it.status} aria-label={t.owner.status} onChange={(e) => setStatusOwner(it, e.target.value as typeof FEEDBACK_STATUSES[number])}>
                        {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{t.fb.status[s]}</option>)}
                      </select>
                    )}
                  </div>
                  {openId === it.id && <Comments api={api} lang={lang} item={it} isOwner={isOwner} onToast={onToast} onCount={() => undefined} />}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {list.hasMore && <LiquidButton size="sm" variant="secondary" onClick={list.more} disabled={list.busy}>{t.more}</LiquidButton>}
    </div>
  );
};
