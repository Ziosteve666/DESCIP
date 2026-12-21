/**
 * Community Center data client. Thin, typed wrappers over the `center_*` database functions
 * (supabase/migrations/20261221031643_descip_community_center.sql). Every list is paged (never "load all"),
 * author identity is never part of a response, and the server decides what a member may read or write.
 */
import type { ConnectedResult } from './verifiedBearer';

export type CenterRpc = (name: string, body: Record<string, unknown>) => Promise<ConnectedResult<unknown>>;

export type EntryKind = 'roadmap' | 'release' | 'article';
export type RoadmapStatus = 'planned' | 'considering' | 'in_progress' | 'completed';
export const ROADMAP_STATUSES: RoadmapStatus[] = ['planned', 'considering', 'in_progress', 'completed'];
export const RELEASE_CATEGORIES = ['new_feature', 'improvement', 'bug_fix', 'announcement', 'maintenance'] as const;
export const ARTICLE_CATEGORIES = ['getting_started', 'how_to', 'cooking_guides', 'kitchen_tips', 'recipe_contribution', 'cooksnap', 'community_guidelines', 'faq', 'developer'] as const;
export type FeedbackStatus = 'submitted' | 'under_review' | 'planned' | 'in_progress' | 'completed' | 'declined';
export const FEEDBACK_STATUSES: FeedbackStatus[] = ['submitted', 'under_review', 'planned', 'in_progress', 'completed', 'declined'];
export const FEEDBACK_KINDS = ['feedback', 'bug', 'idea'] as const;
export const FEEDBACK_CATEGORIES = ['cooking', 'pantry', 'community', 'recipes', 'design', 'performance', 'other'] as const;
export const CONTRIBUTOR_CATEGORIES = ['recipes', 'photography', 'development', 'translation', 'documentation', 'moderation', 'bug_reports'] as const;
export const SUPPORT_USES = ['hosting', 'database', 'photo_storage', 'domain', 'maintenance', 'open_source'] as const;

export interface CenterEntry {
  id: string; kind: EntryKind; slug: string; category: string; status: string; version: string;
  titleId: string; titleEn: string; summaryId: string; summaryEn: string;
  bodyId?: string; bodyEn?: string; published: boolean; publishedAt: string | null; updatedAt: string;
  history?: { from: string; to: string; at: string }[];
}
export interface FeedbackItem {
  id: string; kind: string; category: string; title: string; body: string; status: FeedbackStatus;
  votes: number; comments: number; createdAt: string; mine: boolean; voted: boolean; hidden: boolean; reports: number;
}
export interface FeedbackComment { id: string; body: string; createdAt: string; mine: boolean; hidden: boolean }
export interface ContributorItem {
  id: string; displayName: string; categories: string[]; contributions: { category: string; title: string; date?: string }[];
  published: boolean; consented: boolean; mine: boolean;
}
export interface SupportLink { provider: string; label: string; url: string; enabled: boolean }
export interface SupportReport {
  id: string; period: string; start: string; end: string; currency: string; received: number; spent: number;
  breakdown: { category: string; amount: number }[]; noteId: string; noteEn: string; published: boolean;
}
export interface SupportInfo {
  pageVisible: boolean; goalId: string; goalEn: string; uses: string[]; monthlyTarget: number | null; currency: string;
  links: SupportLink[]; reports: SupportReport[];
}

const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(rec) : []);
const s = (v: unknown, max = 12000) => (typeof v === 'string' ? v.slice(0, max) : '');
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : 0);

export function entryFromRow(r: Record<string, unknown>): CenterEntry | null {
  if (typeof r.id !== 'string' || (r.kind !== 'roadmap' && r.kind !== 'release' && r.kind !== 'article')) return null;
  const e: CenterEntry = {
    id: r.id, kind: r.kind, slug: s(r.slug, 80), category: s(r.category, 40), status: s(r.status, 20), version: s(r.version, 24),
    titleId: s(r.title_id, 160), titleEn: s(r.title_en, 160), summaryId: s(r.summary_id, 400), summaryEn: s(r.summary_en, 400),
    published: r.published === true, publishedAt: typeof r.published_at === 'string' ? r.published_at : null, updatedAt: s(r.updated_at, 40),
  };
  if ('body_id' in r) { e.bodyId = s(r.body_id); e.bodyEn = s(r.body_en); }
  if (Array.isArray(r.history)) e.history = r.history.filter(rec).map((h) => ({ from: s(h.from, 20), to: s(h.to, 20), at: s(h.at, 40) }));
  return e;
}
export function feedbackFromRow(r: Record<string, unknown>): FeedbackItem | null {
  if (typeof r.id !== 'string') return null;
  const st = s(r.status, 20) as FeedbackStatus;
  return {
    id: r.id, kind: s(r.kind, 12), category: s(r.category, 20), title: s(r.title, 120), body: s(r.body, 2000),
    status: FEEDBACK_STATUSES.includes(st) ? st : 'submitted', votes: n(r.vote_count), comments: n(r.comment_count),
    createdAt: s(r.created_at, 40), mine: r.mine === true, voted: r.voted === true, hidden: r.hidden === true, reports: n(r.reports),
  };
}
export function contributorFromRow(r: Record<string, unknown>): ContributorItem | null {
  if (typeof r.id !== 'string') return null;
  const contributions = Array.isArray(r.contributions) ? r.contributions.filter(rec).slice(0, 20).map((c) => ({ category: s(c.category, 30), title: s(c.title, 120), date: s(c.date, 20) || undefined })) : [];
  return {
    id: r.id, displayName: s(r.display_name, 60), categories: Array.isArray(r.categories) ? r.categories.filter((x): x is string => typeof x === 'string') : [],
    contributions, published: r.published === true, consented: r.consented === true, mine: r.mine === true,
  };
}
export function supportFromRow(r: Record<string, unknown>): SupportInfo {
  const links = (Array.isArray(r.links) ? r.links : []).filter(rec).map((l) => ({ provider: s(l.provider, 30), label: s(l.label, 40), url: s(l.url, 300), enabled: l.enabled === true }));
  const reports = (Array.isArray(r.reports) ? r.reports : []).filter(rec).map((p) => ({
    id: s(p.id, 40), period: s(p.period, 40), start: s(p.start, 12), end: s(p.end, 12), currency: s(p.currency, 3), received: n(p.received), spent: n(p.spent),
    breakdown: (Array.isArray(p.breakdown) ? p.breakdown : []).filter(rec).map((b) => ({ category: s(b.category, 30), amount: n(b.amount) })),
    noteId: s(p.note_id, 600), noteEn: s(p.note_en, 600), published: p.published === true,
  }));
  return {
    pageVisible: r.page_visible === true, goalId: s(r.goal_id, 600), goalEn: s(r.goal_en, 600), uses: Array.isArray(r.uses) ? r.uses.filter((x): x is string => typeof x === 'string') : [],
    monthlyTarget: r.monthly_target === null || r.monthly_target === undefined ? null : n(r.monthly_target), currency: s(r.currency, 3) || 'USD', links, reports,
  };
}

export const CENTER_PAGE = 10;

export function createCenterApi(rpc: CenterRpc) {
  const list = async <T,>(name: string, body: Record<string, unknown>, map: (r: Record<string, unknown>) => T | null): Promise<ConnectedResult<T[]>> => {
    const res = await rpc(name, body);
    if (!res.ok) return res as ConnectedResult<never>;
    return { ok: true, value: rows(res.value).map(map).filter((x): x is T => x !== null) };
  };
  const done = async (name: string, body: Record<string, unknown>): Promise<ConnectedResult<unknown>> => rpc(name, body);
  const q = (v?: string) => (v && v.trim() ? v.trim().slice(0, 80) : null);
  return {
    entries: (kind: EntryKind, o: { status?: string; category?: string; search?: string; offset?: number; size?: number } = {}) =>
      list('center_entries_page', { p_kind: kind, p_status: o.status || null, p_category: o.category || null, p_search: q(o.search), p_offset: o.offset ?? 0, p_page_size: o.size ?? CENTER_PAGE }, entryFromRow),
    async entry(id: string): Promise<ConnectedResult<CenterEntry | null>> {
      const res = await rpc('center_entry_get', { p_id: id });
      if (!res.ok) return res as ConnectedResult<never>;
      return { ok: true, value: rows(res.value).map(entryFromRow).find((x) => x !== null) ?? null };
    },
    feedback: (o: { kind?: string; status?: string; category?: string; search?: string; sort?: 'new' | 'top'; mine?: boolean; offset?: number; size?: number } = {}) =>
      list('center_feedback_page', { p_kind: o.kind || null, p_status: o.status || null, p_category: o.category || null, p_search: q(o.search), p_sort: o.sort ?? 'new', p_mine: o.mine === true, p_offset: o.offset ?? 0, p_page_size: o.size ?? CENTER_PAGE }, feedbackFromRow),
    comments: (feedbackId: string, offset = 0) => list('center_feedback_comments_page', { p_feedback_id: feedbackId, p_offset: offset, p_page_size: CENTER_PAGE },
      (r): FeedbackComment | null => (typeof r.id === 'string' ? { id: r.id, body: s(r.body, 500), createdAt: s(r.created_at, 40), mine: r.mine === true, hidden: r.hidden === true } : null)),
    contributors: (o: { offset?: number; all?: boolean } = {}) => list('center_contributors_page', { p_offset: o.offset ?? 0, p_page_size: 30, p_all: o.all === true }, contributorFromRow),
    async support(): Promise<ConnectedResult<SupportInfo | null>> {
      const res = await rpc('center_support_get', {});
      if (!res.ok) return res as ConnectedResult<never>;
      const r = rows(res.value)[0];
      return { ok: true, value: r ? supportFromRow(r) : null };
    },
    submitFeedback: (kind: string, category: string, title: string, body: string) => done('center_feedback_submit', { p_kind: kind, p_category: category, p_title: title, p_body: body }),
    vote: (id: string, on: boolean) => done('center_feedback_vote', { p_id: id, p_on: on }),
    comment: (id: string, body: string) => done('center_feedback_comment', { p_id: id, p_body: body }),
    report: (id: string, reason: string) => done('center_feedback_report', { p_id: id, p_reason: reason }),
    deleteOwnFeedback: (id: string) => done('center_feedback_delete_own', { p_id: id }),
    requestListing: (displayName: string, categories: string[], consent: boolean) => done('center_contributor_request', { p_display_name: displayName, p_categories: categories, p_consent: consent }),
    withdrawListing: () => done('center_contributor_withdraw', {}),
    owner: {
      saveEntry: (entry: Record<string, unknown>) => done('center_owner_entry_save', { p_entry: entry }),
      deleteEntry: (id: string) => done('center_owner_entry_delete', { p_id: id }),
      setFeedback: (id: string, status: FeedbackStatus, hidden: boolean) => done('center_owner_feedback_set', { p_id: id, p_status: status, p_hidden: hidden }),
      hideComment: (id: string, hidden: boolean) => done('center_owner_comment_hide', { p_id: id, p_hidden: hidden }),
      saveContributor: (c: Record<string, unknown>) => done('center_owner_contributor_save', { p_contributor: c }),
      deleteContributor: (id: string) => done('center_owner_contributor_delete', { p_id: id }),
      saveSupport: (settings: Record<string, unknown>) => done('center_owner_support_save', { p_settings: settings }),
      saveReport: (report: Record<string, unknown>) => done('center_owner_report_save', { p_report: report }),
      deleteReport: (id: string) => done('center_owner_report_delete', { p_id: id }),
    },
  };
}
export type CenterApi = ReturnType<typeof createCenterApi>;
