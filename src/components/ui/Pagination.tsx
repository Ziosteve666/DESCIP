import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * QA07: the Explore pagination as one reusable control (one row, no overflow: first, last and neighbours only).
 * Callers scroll to the start of their own list after a page change.
 */
export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  lang: 'id' | 'en';
  onPage: (page: number) => void;
}> = ({ page, totalPages, lang, onPage }) => {
  if (totalPages <= 1) return null;
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1)
    .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1);
  const base = 'min-w-[42px] min-h-[42px] shrink-0 rounded-2xl';
  return (
    <nav aria-label={lang === 'id' ? 'Halaman' : 'Pages'} className="flex items-center justify-center gap-1.5 sm:gap-2 pt-2 overflow-x-auto no-scrollbar">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}
        aria-label={lang === 'id' ? 'Halaman sebelumnya' : 'Previous page'}
        className={`${base} bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 flex items-center justify-center disabled:opacity-40`}>
        <ChevronLeft className="w-4 h-4" />
      </button>
      {pages.map((p, idx) => {
        const prev = pages[idx - 1];
        return (
          <React.Fragment key={p}>
            {prev && p - prev > 1 && <span className="px-1 text-xs text-[#586B5E]">…</span>}
            <button type="button" onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined}
              className={`${base} px-3 text-xs font-semibold tabular-nums transition-colors ${
                p === page
                  ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                  : 'bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-[#586B5E] dark:text-[#A1B3A6] hover:text-[#304B3B]'
              }`}>
              {p}
            </button>
          </React.Fragment>
        );
      })}
      <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}
        aria-label={lang === 'id' ? 'Halaman berikutnya' : 'Next page'}
        className={`${base} bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 flex items-center justify-center disabled:opacity-40`}>
        <ChevronRight className="w-4 h-4" />
      </button>
    </nav>
  );
};

/** Slice helper for client-side lists. */
export function pageSlice<T>(items: readonly T[], page: number, size: number): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, page), totalPages);
  return { items: items.slice((p - 1) * size, p * size), page: p, totalPages };
}
