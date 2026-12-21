/** QA07 CP12: aggregates from the owner_analytics RPC. Every field is optional; missing means "no data". */
export interface OwnerAnalytics {
  generatedAt: string | null;
  /** Active members per day for the last 7 days (WIB), oldest first. */
  weekly: number[];
  releasedCatalogRecipes: number | null;
  favorites: number | null;
  saved: number | null;
  pantryMembersPct: number | null;
  plannerWeeks: number | null;
  personalRecipes: number | null;
  communityPosts: number | null;
  comments: number | null;
  aiRequests30Days: number | null;
  topFavoriteRecipes: { recipeId: string; count: number }[];
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Math.max(0, Number(x)) : null);
const sumObj = (x: unknown): number | null => {
  if (x === null || x === undefined) return 0; // jsonb_object_agg over zero rows is null: nothing recorded
  if (typeof x !== 'object' || Array.isArray(x)) return null;
  return Object.values(x as Record<string, unknown>).reduce<number>((a, v) => a + (num(v) ?? 0), 0);
};

export function readOwnerAnalytics(v: unknown): OwnerAnalytics | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const weekly = Array.isArray(r.activeMembersLast7Days) ? r.activeMembersLast7Days.map((n) => num(n) ?? 0).slice(0, 7) : [];
  const top = Array.isArray(r.topFavoriteRecipes) ? r.topFavoriteRecipes : [];
  return {
    generatedAt: typeof r.generatedAt === 'string' ? r.generatedAt : null,
    weekly: weekly.length === 7 ? weekly : [],
    releasedCatalogRecipes: num(r.releasedCatalogRecipes),
    favorites: num(r.favorites),
    saved: num(r.saved),
    pantryMembersPct: num(r.pantryMembersPct),
    plannerWeeks: num(r.plannerWeeks),
    personalRecipes: num(r.personalRecipes),
    communityPosts: sumObj(r.communityPosts),
    comments: num(r.comments),
    aiRequests30Days: sumObj(r.aiRequests30Days),
    topFavoriteRecipes: top
      .map((t) => (t && typeof t === 'object' ? t as Record<string, unknown> : {}))
      .filter((t) => typeof t.recipeId === 'string' && (num(t.count) ?? 0) > 0)
      .slice(0, 5)
      .map((t) => ({ recipeId: t.recipeId as string, count: num(t.count) ?? 0 })),
  };
}

/** The 7 WIB dates that end on the generation day, oldest first (YYYY-MM-DD). */
export function last7Days(generatedAt: string | null, now = new Date()): string[] {
  const base = generatedAt && Number.isFinite(Date.parse(generatedAt)) ? new Date(generatedAt) : now;
  const wib = new Date(base.getTime() + 7 * 3600 * 1000);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() - (6 - i)));
    return d.toISOString().slice(0, 10);
  });
}
