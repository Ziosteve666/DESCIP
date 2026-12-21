import type { ReactNode } from 'react';
import { CulinaryEmptyState } from '../ui/IngredientIllustration';
import { LiquidButton, ModalShell, ShimmerSkeleton, SpotlightCard } from '../ui/MotionPrimitives';

type Locale = 'id' | 'en';
type Bilingual = Readonly<Partial<Record<Locale, string>>>;
export type CatalogReviewRef = Readonly<{ recipeId: string; revision?: string }>;
export type CatalogReviewRow = CatalogReviewRef & Readonly<{
  title?: Bilingual;
  cohortNo?: number;
  status?: 'draft';
}>;
export type CatalogReviewDetail = CatalogReviewRow & Readonly<{
  description?: Bilingual;
  servings?: number | null;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  ingredients?: readonly Readonly<{ name: Bilingual; quantityText: string; unit: string }>[];
  steps?: readonly Readonly<{ id: string; title: Bilingual; instructions: Bilingual; timerSeconds?: number | null }>[];
  allergenStatus?: 'preliminary_check_product_labels';
  knownAllergens?: readonly string[];
  tips?: Readonly<Partial<Record<Locale, readonly string[]>>>;
  /** QA04: checked https source links (approved members). */
  sources?: readonly string[];
  /** QA04: Owner only (the server adds it for role owner). */
  ownerNotes?: Readonly<{ visualDescription: string; editorialNotes: readonly string[]; kitchenTested: boolean; contentStatus: string }>;
  /** QA06: Recipe V2 editorial extras (draft, not kitchen-tested, allergens unverified). */
  v2?: RecipeV2Detail;
  /** QA06: Owner only; the recipe is blocked from Member access and publication. */
  publicationBlock?: Readonly<{ reason: string; review: string }>;
}>;
type Bi2 = Readonly<{ id: string; en: string }>;
export type RecipeV2Detail = Readonly<{
  steps: readonly Readonly<{ id: string; kind: string; heat: string; minutes: readonly [number, number]; doneness: Bi2 | null;
    internalTempC: number | null; mistakes: readonly Bi2[] }>[];
  troubleshooting: readonly Readonly<{ problem: Bi2; fix: Bi2 }>[];
  storage: Readonly<{ fridgeDays: number | null; freezerDays: number | null; roomTemp: Bi2 | null; reheat: Bi2 | null; notSuitable: Bi2 | null }>;
  commonMistakes: readonly Bi2[];
  restMinutes: number | null;
  marinateMinutes: number | null;
  review: Readonly<{ editorial: 'draft'; kitchenTest: 'not_tested'; allergenVerification: 'unverified'; publication: 'draft' }>;
}>;
export type CatalogReviewPage =
  | Readonly<{ kind: 'closed' | 'loading' | 'error' }>
  | Readonly<{ kind: 'ready'; rows: readonly CatalogReviewRow[]; pageNumber?: number; canPrevious: boolean; canNext: boolean }>;
export type CatalogReviewSelection = Readonly<{
  ref: CatalogReviewRef;
  detail: Readonly<{ kind: 'loading' | 'missing' | 'error' }> | Readonly<{ kind: 'ready'; item: CatalogReviewDetail }>;
}>;

export interface OwnerCatalogReviewShellProps {
  lang: Locale;
  state: CatalogReviewPage;
  selection: CatalogReviewSelection | null;
  onPage(direction: 'previous' | 'next'): void;
  onSelect(ref: CatalogReviewRef): void;
  onClose(): void;
  onRetry(): void;
  detailAccessory?: ReactNode;
  presentation?: 'review' | 'released';
}

const copy = {
  id: {
    heading: 'Tinjauan katalog', loading: 'Memuat draf katalog…', empty: 'Tidak ada draf di halaman ini.',
    emptyHint: 'Hanya draf yang tersedia untuk tinjauan Owner yang akan muncul.',
    closed: 'Akses katalog tertutup.', error: 'Draf katalog belum bisa dibaca.', retry: 'Coba lagi',
    prev: 'Sebelumnya', next: 'Berikutnya', page: 'Halaman', draft: 'Draf', cohort: 'Kelompok', open: 'Lihat draf',
    detail: 'Detail draf katalog', detailLoading: 'Memuat detail draf…', detailMissing: 'Draf tidak ditemukan.',
    detailError: 'Detail draf belum bisa dibaca.', servings: 'Porsi', prep: 'Persiapan (mnt)', cook: 'Masak (mnt)',
    ingredients: 'Bahan', steps: 'Langkah', seconds: 'dtk', allergens: 'Alergen sementara. Cek label bahan.',
  },
  en: {
    heading: 'Catalog review', loading: 'Loading catalog drafts…', empty: 'No drafts on this page.',
    emptyHint: 'Only drafts available for Owner review appear here.',
    closed: 'Catalog access is closed.', error: 'Catalog drafts could not be read.', retry: 'Try again',
    prev: 'Previous', next: 'Next', page: 'Page', draft: 'Draft', cohort: 'Group', open: 'View draft',
    detail: 'Catalog draft details', detailLoading: 'Loading draft details…', detailMissing: 'Draft not found.',
    detailError: 'Draft details could not be read.', servings: 'Servings', prep: 'Prep (min)', cook: 'Cooking (min)',
    ingredients: 'Ingredients', steps: 'Steps', seconds: 'sec', allergens: 'Preliminary allergens. Check ingredient labels.',
  },
} as const;

const released = {
  id: {
    heading:'Katalog Resep', loading:'Memuat katalog resep…', empty:'Tidak ada resep di halaman ini.',
    emptyHint:'Resep akan muncul setelah tersedia untuk akunmu.', error:'Katalog resep belum bisa dibaca.', open:'Lihat resep',
    detail:'Detail resep', detailLoading:'Memuat detail resep…', detailMissing:'Resep tidak ditemukan.',
    detailError:'Detail resep belum bisa dibaca.',
  },
  en: {
    heading:'Recipe Catalog', loading:'Loading recipe catalog…', empty:'No recipes on this page.',
    emptyHint:'Recipes will appear when available to your account.', error:'Recipe catalog could not be read.', open:'View recipe',
    detail:'Recipe details', detailLoading:'Loading recipe details…', detailMissing:'Recipe not found.',
    detailError:'Recipe details could not be read.',
  },
} as const;

function localized(value: Bilingual | undefined, lang: Locale): string | undefined {
  return value?.[lang]?.trim() || value?.[lang === 'id' ? 'en' : 'id']?.trim() || undefined;
}

function validRef(ref: CatalogReviewRef): boolean {
  return ref.recipeId.length === 8 && /^[A-Z]{3}-[0-9]{4}$/.test(ref.recipeId) &&
    (ref.revision === undefined || ref.revision.length === 64 && /^[0-9a-f]{64}$/.test(ref.revision));
}
const keyOf = (ref: CatalogReviewRef) => ref.recipeId + ':' + (ref.revision ?? '');
const sameRef = (a: CatalogReviewRef, b: CatalogReviewRef) => a.recipeId === b.recipeId && a.revision === b.revision;
const refOf = (r: CatalogReviewRef): CatalogReviewRef =>
  r.revision === undefined ? { recipeId: r.recipeId } : { recipeId: r.recipeId, revision: r.revision };
const positive = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const minutes = (value: number | null | undefined): value is number => value === 0 || positive(value);

function CatalogDetail({ item, lang, isReleased, detailAccessory }: {
  item: CatalogReviewDetail; lang: Locale; isReleased: boolean; detailAccessory?: ReactNode;
}) {
  const l = copy[lang];
  const heading = localized(item.title, lang);
  const description = localized(item.description, lang);
  const tips = isReleased ? item.tips?.[lang] : undefined;
  const facts = [
    [l.servings, positive(item.servings) ? item.servings : null],
    [l.prep, minutes(item.prepMinutes) ? item.prepMinutes : null],
    [l.cook, minutes(item.cookMinutes) ? item.cookMinutes : null],
  ] as const;
  const summary = <>
    <p className="text-xs font-medium">{item.recipeId}{!isReleased && item.status === 'draft' ? ' · ' + l.draft : ''}</p>
    {!isReleased && heading && <h3 className="font-display text-xl font-semibold break-words">{heading}</h3>}
    {description && <p className="whitespace-pre-wrap break-words text-sm">{description}</p>}
    {facts.some(([, value]) => value !== null) && <dl className="flex flex-wrap gap-4 text-sm">
      {facts.map(([label, value]) => value === null ? null : <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
  </>;
  return (
    <article className={isReleased ? 'p-5 sm:p-8 space-y-7' : 'space-y-4 p-5'}>
      {isReleased && detailAccessory ? <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        <div className="md:col-span-5 rounded-3xl overflow-hidden aspect-[4/3] md:aspect-auto md:min-h-[260px] border border-[#304B3B]/10">
          {detailAccessory}
        </div>
        <div className="md:col-span-7 flex flex-col justify-between gap-4">{summary}</div>
      </div> : summary}
      {!!item.ingredients?.length && <section className="space-y-2">
        <h4 className="font-semibold">{l.ingredients}</h4>
        <ul className="list-disc pl-5 text-sm">{item.ingredients.map((ingredient, index) =>
          <li key={index} className="break-words">
            {[ingredient.quantityText, ingredient.unit, localized(ingredient.name, lang)].filter(Boolean).join(' ')}
          </li>)}</ul>
      </section>}
      {!!item.steps?.length && <section className="space-y-2">
        <h4 className="font-semibold">{l.steps}</h4>
        <ol className="list-decimal space-y-2 pl-5 text-sm">{item.steps.map(step => {
          const title = localized(step.title, lang);
          const instructions = localized(step.instructions, lang);
          return <li key={step.id} className="break-words">
            {title && <strong>{title}{instructions ? ': ' : ''}</strong>}{instructions}
            {positive(step.timerSeconds) && <span className="text-xs tabular-nums"> · {step.timerSeconds} {l.seconds}</span>}
          </li>;
        })}</ol>
      </section>}
      {!!tips?.length && <section className="space-y-2">
        <h4 className="font-semibold">Tips</h4>
        <ul className="list-disc pl-5 text-sm">{tips.map((tip,index)=>
          <li key={index} className="break-words">{tip}</li>)}</ul>
      </section>}
      {(item.allergenStatus === 'preliminary_check_product_labels' || !!item.knownAllergens?.length) &&
        <p className="break-words rounded-2xl bg-[#E7B78A]/20 p-3 text-sm">{l.allergens}
          {!!item.knownAllergens?.length && ' ' + item.knownAllergens.join(', ')}</p>}
    </article>
  );
}

/**
 * Unmounted presentation only. An authorized caller owns data, paging,
 * request cancellation, and clearing the selected record on scope change.
 * This shell never constructs a service, auth session, URL, or fallback recipe.
 */
export function OwnerCatalogReviewShell({ lang, state, selection, onPage, onSelect, onClose, onRetry, detailAccessory, presentation='review' }: OwnerCatalogReviewShellProps) {
  const isReleased = presentation === 'released';
  const l = isReleased ? { ...copy[lang], ...released[lang] } : copy[lang];
  const ready = state.kind === 'ready' && state.rows.length <= 12 && state.rows.every(row=>validRef(row) && (!isReleased ||
      row.status === undefined && row.cohortNo === undefined && row.revision === undefined)) &&
    new Set(state.rows.map(keyOf)).size === state.rows.length ? state : null;
  const active = ready && selection && ready.rows.some(row => sameRef(row, selection.ref)) ? selection : null;
  const opened = active?.detail.kind === 'ready' && sameRef(active.ref, active.detail.item) &&
    (!isReleased || active.detail.item.status === undefined && active.detail.item.cohortNo === undefined) ? active.detail.item : null;
  const detailMessage = active?.detail.kind === 'loading' ? l.detailLoading
    : active?.detail.kind === 'error' ? l.detailError : l.detailMissing;

  return (
    <section className="space-y-4" aria-label={l.heading}>
      <h2 className="font-display text-xl font-semibold">{l.heading}</h2>
      {state.kind === 'closed' && <p role="status" className="text-sm">{l.closed}</p>}
      {state.kind === 'loading' && <div role="status" className="space-y-2">
        <p className="text-sm">{l.loading}</p>
        <div aria-hidden="true"><ShimmerSkeleton className="h-48 w-full rounded-3xl" /></div>
      </div>}
      {(state.kind === 'error' || state.kind === 'ready' && ready === null) &&
        <div className="space-y-2"><p role="alert" className="text-sm">{l.error}</p>
          <LiquidButton type="button" size="sm" variant="secondary" onClick={onRetry}>{l.retry}</LiquidButton>
        </div>}
      {ready && (ready.rows.length === 0
        ? <CulinaryEmptyState title={l.empty} description={l.emptyHint} compact />
        : <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {ready.rows.map(row => {
            const title = localized(row.title, lang);
            return <li key={keyOf(row)}>
              <SpotlightCard className="flex flex-col h-full">
                <article className={isReleased ? 'p-4 sm:p-5 flex-1 flex flex-col gap-3' : 'space-y-2 p-4'}>
                  <h3 className={isReleased ? 'font-display text-lg font-semibold leading-snug line-clamp-2 break-words' :
                    'font-display text-lg font-semibold break-words'}>{title ?? row.recipeId}</h3>
                  {title && <p className="break-all text-xs">{row.recipeId}</p>}
                  {!isReleased && (positive(row.cohortNo) || row.status === 'draft') &&
                    <p className="text-xs font-medium text-[#73967B] dark:text-[#83A88B]">
                      {[positive(row.cohortNo) ? l.cohort + ' ' + row.cohortNo : null, row.status === 'draft' ? l.draft : null]
                        .filter(Boolean).join(' · ')}
                    </p>}
                  <LiquidButton type="button" size="sm" variant="secondary" onClick={() => onSelect(refOf(row))}>{l.open}</LiquidButton>
                </article>
              </SpotlightCard>
            </li>;
          })}
        </ul>)}
      {ready && (ready.canPrevious || ready.canNext) && <nav aria-label={l.page} className="flex flex-wrap items-center gap-2">
        <LiquidButton type="button" size="sm" variant="secondary" disabled={!ready.canPrevious}
          onClick={() => { if (ready.canPrevious) onPage('previous'); }}>{l.prev}</LiquidButton>
        {positive(ready.pageNumber) && <span className="text-xs tabular-nums">{l.page} {ready.pageNumber}</span>}
        <LiquidButton type="button" size="sm" variant="secondary" disabled={!ready.canNext}
          onClick={() => { if (ready.canNext) onPage('next'); }}>{l.next}</LiquidButton>
      </nav>}
      <ModalShell open={active !== null} title={isReleased && opened ? localized(opened.title,lang) ?? l.detail : l.detail}
        onClose={onClose} maxWidth={isReleased ? 'max-w-4xl' : 'max-w-2xl'}>
        {opened ? <><CatalogDetail item={opened} lang={lang} isReleased={isReleased}
          detailAccessory={isReleased ? detailAccessory : undefined} />{!isReleased && detailAccessory}</> :
          <p role={active?.detail.kind === 'loading' ? 'status' : 'alert'} className="p-5 text-sm">{detailMessage}</p>}
      </ModalShell>
    </section>
  );
}
