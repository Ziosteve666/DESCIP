import React, { useEffect, useState } from 'react';
import { ExternalLink, HeartHandshake } from 'lucide-react';
import { ccText } from '../../i18n/communityCenter';
import type { CenterApi, SupportInfo } from '../../services/connected/communityCenter';
import type { Language } from '../../types/domain';
import { card, fmtDate } from './CommunityCenter';

const money = (n: number, cur: string, lang: Language) => {
  try { return new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 0 }).format(n); }
  catch { return `${cur} ${n}`; }
};

/** Voluntary support page. Shows only what the Owner has entered and published; invents no figures. */
export const CenterSupport: React.FC<{ api: CenterApi; lang: Language }> = ({ api, lang }) => {
  const t = ccText(lang);
  const [info, setInfo] = useState<SupportInfo | null | 'loading' | 'error'>('loading');
  useEffect(() => { let live = true; void api.support().then((r) => { if (live) setInfo(r.ok ? r.value : 'error'); }); return () => { live = false; }; }, [api]);
  if (info === 'loading') return <p className="text-sm" role="status">{t.loading}</p>;
  if (info === 'error') return <div className={card}><p className="text-sm">{t.error}</p></div>;
  if (!info || !info.pageVisible) return (
    <div className={`${card} text-center py-8`}>
      <HeartHandshake className="w-6 h-6 mx-auto mb-2 text-[#73967B]" />
      <p className="font-display text-lg text-[#304B3B] dark:text-[#EDF2EC]">{t.sup.hidden}</p>
      <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] mt-1">{t.sup.hiddenHint}</p>
    </div>
  );
  const goal = lang === 'id' ? info.goalId : info.goalEn;
  const links = info.links.filter((l) => l.enabled && /^https:\/\//.test(l.url));
  const reports = info.reports.filter((r) => r.published);
  return (
    <div className="space-y-4">
      <p className={`${card} text-sm`}>{t.sup.promise}</p>
      {goal && <div className={card}><p className="font-display text-base mb-1">{t.sup.goal}</p><p className="text-sm whitespace-pre-line">{goal}</p></div>}
      {info.uses.length > 0 && (
        <div className={card}>
          <p className="font-display text-base mb-1">{t.sup.uses}</p>
          <ul className="text-sm list-disc pl-5">{info.uses.map((u) => <li key={u}>{t.sup.use[u as 'hosting'] ?? u}</li>)}</ul>
          {info.monthlyTarget !== null && info.monthlyTarget > 0 && <p className="text-sm mt-2">{t.sup.target}: <span className="font-mono">{money(info.monthlyTarget, info.currency, lang)}</span></p>}
        </div>
      )}
      <div className={card}>
        <p className="font-display text-base mb-1">{t.sup.links}</p>
        {links.length === 0 ? <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.sup.noLinks}</p> : (
          <>
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mb-2">{t.sup.external}</p>
            <ul className="space-y-2">{links.map((l, i) => (
              <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-2xl bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914] text-sm font-semibold">{l.label}<ExternalLink className="w-3.5 h-3.5" /></a></li>
            ))}</ul>
          </>
        )}
      </div>
      <div className={card}>
        <p className="font-display text-base mb-1">{t.sup.transparency}</p>
        {reports.length === 0 ? <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{t.sup.noReports}</p> : (
          <ul className="space-y-3">{reports.map((r) => (
            <li key={r.id} className="text-sm">
              <p className="font-semibold">{t.sup.period}: {r.period || `${fmtDate(r.start, lang)} – ${fmtDate(r.end, lang)}`}</p>
              <p>{t.sup.received}: <span className="font-mono">{money(r.received, r.currency, lang)}</span> · {t.sup.spent}: <span className="font-mono">{money(r.spent, r.currency, lang)}</span></p>
              {r.breakdown.length > 0 && <ul className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{r.breakdown.map((b, i) => <li key={i}>{t.sup.use[b.category as 'hosting'] ?? b.category}: <span className="font-mono">{money(b.amount, r.currency, lang)}</span></li>)}</ul>}
              {(lang === 'id' ? r.noteId : r.noteEn) && <p className="text-xs mt-1">{t.sup.note}: {lang === 'id' ? r.noteId : r.noteEn}</p>}
            </li>
          ))}</ul>
        )}
      </div>
    </div>
  );
};
