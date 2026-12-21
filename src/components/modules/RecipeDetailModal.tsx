import React, { useEffect, useState } from 'react';
import { categoryLabel, countryLabel, cuisineLabel, equipmentLabel } from '../../data/catalogLabels';
import { allergenLabel, checkAllergens, recipeAllergens } from '../../data/allergens';
import { useUserAllergens } from '../../context/UserAllergensContext';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CalendarPlus,
  Check,
  ChefHat,
  Clock,
  CopyPlus,
  Minus,
  Play,
  Plus,
  ShoppingBag,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { formatUnitLabel } from '../../data/ingredients';
import { tDict } from '../../i18n/translations';
import { Language, Recipe, UnitSystem } from '../../types/domain';
import { LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { AiImageLabel } from '../ui/AiImageLabel';
import { RecipeImage } from '../ui/IngredientIllustration';

interface RecipeDetailModalProps {
  recipe: Recipe | null;
  lang: Language;
  unitSystem: UnitSystem;
  isSaved: boolean;
  onClose: () => void;
  onStartCooking: (recipe: Recipe, servings: number) => void;
  onMakeItMine: (recipe: Recipe) => void;
  onToggleSave: (recipeId: string) => void;
  onOpenCompleteTable: (recipe: Recipe) => void;
  onAddToPlanner: (recipe: Recipe, servings: number) => void;
  onAddToShopping: (recipe: Recipe, servings: number) => void;
  /** QA04 (Owner 3B): side dishes from the Complete My Table engine, already filtered for the user's allergies. */
  companions?: Recipe[];
  onOpenRecipe?: (recipe: Recipe) => void;
  /** Owner only: shows the visual description and editorial notes the server sent for the Owner. */
  showOwnerNotes?: boolean;
}

function formatScaledQuantity(
  baseQty: number,
  unit: string,
  factor: number,
  unitSystem: UnitSystem,
  lang: Language
): string {
  let qty = baseQty * factor;
  let displayUnit = formatUnitLabel(unit, lang);
  if (unitSystem === 'imperial') {
    const lower = unit.toLowerCase();
    if (lower === 'g' || lower === 'gram') {
      qty = qty * 0.035274;
      displayUnit = 'oz';
    } else if (lower === 'ml') {
      qty = qty * 0.033814;
      displayUnit = 'fl oz';
    }
  }
  const rounded = qty >= 10 ? Math.round(qty) : Math.round(qty * 10) / 10;
  return `${rounded} ${displayUnit}`;
}

export const RecipeDetailModal: React.FC<RecipeDetailModalProps> = ({
  recipe,
  lang,
  unitSystem,
  isSaved,
  onClose,
  onStartCooking,
  onMakeItMine,
  onToggleSave,
  onOpenCompleteTable,
  onAddToPlanner,
  onAddToShopping,
  companions = [],
  onOpenRecipe,
  showOwnerNotes = false,
}) => {
  const t = tDict(lang);
  const [servings, setServings] = useState(recipe?.servings ?? 4);
  const [checkedIng, setCheckedIng] = useState<Record<number, boolean>>({});
  const userAllergens = useUserAllergens();

  useEffect(() => {
    if (recipe) {
      setServings(recipe.servings);
      setCheckedIng({});
    }
  }, [recipe?.id]);

  if (!recipe) return null;

  const title = lang === 'id' ? recipe.titleId : recipe.titleEn;
  const subtitle = lang === 'id' ? recipe.subtitleId : recipe.subtitleEn;
  const tips = lang === 'id' ? recipe.tipsId : recipe.tipsEn;
  const alternatives = lang === 'id' ? recipe.alternativesId : recipe.alternativesEn;
  // QA06 Recipe V2 extras (editorial draft), shown inside the existing cards.
  const isId = lang === 'id';
  const mistakes = (isId ? recipe.commonMistakesId : recipe.commonMistakesEn) ?? [];
  const troubleshooting = recipe.troubleshooting ?? [];
  const storage = recipe.storage;
  const storageLines = storage ? [
    storage.fridgeDays !== null ? (isId ? `Kulkas: maksimal ${storage.fridgeDays} hari` : `Fridge: up to ${storage.fridgeDays} days`) : '',
    storage.freezerDays !== null ? (isId ? `Freezer: maksimal ${storage.freezerDays} hari` : `Freezer: up to ${storage.freezerDays} days`) : '',
    (isId ? storage.roomTempId : storage.roomTempEn) ?? '',
    (isId ? storage.reheatId : storage.reheatEn) ?? '',
    (isId ? storage.notSuitableId : storage.notSuitableEn) ?? '',
  ].filter(Boolean) : [];
  const extraTimes = [
    recipe.marinateMinutes ? (isId ? `Marinasi ${recipe.marinateMinutes} menit` : `Marinate ${recipe.marinateMinutes} min`) : '',
    recipe.restMinutes ? (isId ? `Istirahat ${recipe.restMinutes} menit` : `Rest ${recipe.restMinutes} min`) : '',
  ].filter(Boolean);
  const factor = servings / Math.max(1, recipe.servings);

  const difficultyLabel = {
    easy: lang === 'id' ? 'Mudah' : 'Easy',
    medium: lang === 'id' ? 'Sedang' : 'Medium',
    hard: lang === 'id' ? 'Mahir' : 'Chef',
  }[recipe.difficulty];

  const cookOnlyMinutes = Math.max(5, recipe.durationMinutes - recipe.prepMinutes);
  const checkedCount = Object.values(checkedIng).filter(Boolean).length;
  const allergenInfo = recipeAllergens(recipe);
  const allergenCheck = checkAllergens(recipe, userAllergens);

  return (
    <ModalShell open={!!recipe} onClose={onClose} maxWidth="max-w-4xl" title={title}>
      <div className="p-5 sm:p-8 space-y-7">
        {/* Hero Image + Primary Summary (no duplicate h2 title since sticky ModalShell shows title) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
          <div className="md:col-span-5 relative rounded-3xl overflow-hidden aspect-[4/3] md:aspect-auto md:min-h-[260px] border border-[#304B3B]/10">
            <RecipeImage
              src={recipe.imageUrl}
              alt={title}
              category={recipe.category}
              cuisine={recipe.cuisine}
              className="w-full h-full object-cover"
            />
            <AiImageLabel imageUrl={recipe.imageUrl} lang={lang} />
          </div>

          <div className="md:col-span-7 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#73967B] dark:text-[#83A88B]">
                  {[countryLabel(recipe.country, lang), recipe.originRegion || cuisineLabel(recipe.cuisine, lang), categoryLabel(recipe.category, lang)].filter(Boolean).join(' · ')}
                </p>
                {recipe.source === 'official' && (
                  <span className="text-[11px] font-medium text-[#586B5E] dark:text-[#A1B3A6]">
                    {t.common.demoCatalog}
                  </span>
                )}
              </div>
              <p className="text-base sm:text-lg leading-relaxed text-[#1E2E24] dark:text-[#EDF2EC]">
                {subtitle}
              </p>
              {recipe.forkedFromTitle && (
                <p className="text-xs font-medium text-[#8E5331] dark:text-[#E7B78A]">
                  {t.detail.forkedFrom}: {recipe.forkedFromTitle} ({recipe.forkedFromAuthor})
                </p>
              )}
            </div>

            {/* Honest Stats Strip (Prep/Cook Time, Servings, Difficulty) */}
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-2xl bg-[#EFEBE0]/70 dark:bg-[#1E2B23] text-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#73967B] shrink-0" />
                <div>
                  <p className="text-[#586B5E] dark:text-[#A1B3A6]">{lang === 'id' ? 'Total Waktu' : 'Total Time'}</p>
                  <p className="font-semibold tabular-nums text-[#1E2E24] dark:text-[#EDF2EC]">
                    {recipe.durationMinutes} {t.common.minutes}
                  </p>
                  <p className="text-[10px] text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">
                    {lang === 'id' ? `Siap ${recipe.prepMinutes}m · Masak ${cookOnlyMinutes}m` : `Prep ${recipe.prepMinutes}m · Cook ${cookOnlyMinutes}m`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#E7B78A] shrink-0" />
                <div>
                  <p className="text-[#586B5E] dark:text-[#A1B3A6]">{t.common.servings}</p>
                  <p className="font-semibold tabular-nums text-[#1E2E24] dark:text-[#EDF2EC]">
                    {servings} {lang === 'id' ? 'porsi' : 'servings'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-[#304B3B] dark:text-[#83A88B] shrink-0" />
                <div>
                  <p className="text-[#586B5E] dark:text-[#A1B3A6]">{lang === 'id' ? 'Tingkat' : 'Level'}</p>
                  <p className="font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">{difficultyLabel}</p>
                </div>
              </div>
            </div>

            {/* Grouped Module Actions */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <LiquidButton variant="primary" onClick={() => onStartCooking(recipe, servings)}>
                  <Play className="w-4 h-4" />
                  {t.detail.startCooking}
                </LiquidButton>
                <LiquidButton variant="peach" onClick={() => onOpenCompleteTable(recipe)}>
                  <UtensilsCrossed className="w-4 h-4" />
                  {t.detail.completeTable}
                </LiquidButton>
                <LiquidButton variant="secondary" onClick={() => onMakeItMine(recipe)}>
                  <CopyPlus className="w-4 h-4" />
                  {t.detail.makeItMine}
                </LiquidButton>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <LiquidButton variant="ghost" size="sm" onClick={() => onToggleSave(recipe.id)}>
                  {isSaved ? <BookmarkCheck className="w-4 h-4 text-[#304B3B] dark:text-[#83A88B]" /> : <Bookmark className="w-4 h-4" />}
                  {isSaved ? t.detail.saved : t.detail.saveRecipe}
                </LiquidButton>
                <LiquidButton variant="ghost" size="sm" onClick={() => onAddToPlanner(recipe, servings)}>
                  <CalendarPlus className="w-4 h-4" />
                  {t.detail.addToPlanner}
                </LiquidButton>
                <LiquidButton variant="ghost" size="sm" onClick={() => onAddToShopping(recipe, servings)}>
                  <ShoppingBag className="w-4 h-4" />
                  {t.detail.addToShopping}
                </LiquidButton>
              </div>
            </div>
          </div>
        </div>

        {/* Allergen Disclosure */}
        <div className="p-4 rounded-2xl bg-[#E7B78A]/20 dark:bg-[#2A221B] border border-[#E7B78A]/40 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-[#8E5331] dark:text-[#E7B78A] shrink-0 mt-0.5" />
          <div className="text-xs space-y-0.5">
            <p className="font-semibold text-[#304B3B] dark:text-[#E7B78A]">{t.detail.allergens}</p>
            {allergenCheck.conflicts.length > 0 && (
              <p className="font-semibold text-[#C65243]">
                {t.detail.yourAllergenConflict}: {allergenCheck.conflicts.map((k) => allergenLabel(k, lang)).join(' · ')}
              </p>
            )}
            {allergenCheck.possible.length > 0 && (
              <p className="font-semibold text-[#C65243]">
                {t.detail.yourAllergenPossible}: {allergenCheck.possible.map((k) => allergenLabel(k, lang)).join(' · ')}
              </p>
            )}
            <p className="text-[#586B5E] dark:text-[#D5C3B0]">
              {allergenInfo.contains.size > 0
                ? [...allergenInfo.contains].map((k) => allergenLabel(k, lang)).join(' · ')
                : t.detail.noAllergens}
            </p>
            {allergenInfo.mayContain.size > 0 && (
              <p className="text-[#586B5E] dark:text-[#D5C3B0]">
                {t.detail.mayContain}: {[...allergenInfo.mayContain].map((k) => allergenLabel(k, lang)).join(' · ')}
              </p>
            )}
            {!allergenInfo.verified && <p className="text-[#8E5331] dark:text-[#E7B78A]">{t.detail.allergenUnverified}</p>}
            {recipe.recipeV2Draft && (
              <p className="text-[#8E5331] dark:text-[#E7B78A]">
                {isId ? 'Resep ini draf editorial dan belum diuji di dapur.' : 'This recipe is an editorial draft and has not been kitchen-tested.'}
              </p>
            )}
          </div>
        </div>

        {/* Interactive Ingredient Prep Checklist + Equipment Split */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-7 p-5 rounded-3xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                  {t.detail.ingredients}
                </h3>
                <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                  {lang === 'id'
                    ? `Centang persiapan (${checkedCount}/${recipe.ingredients.length})`
                    : `Prep checklist (${checkedCount}/${recipe.ingredients.length})`}
                </p>
              </div>

              {/* Adjustable Servings Control */}
              <div className="inline-flex items-center gap-2 bg-[#FAF8F2] dark:bg-[#111914] px-2 py-1 rounded-2xl border border-[#304B3B]/12">
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.max(1, s - 1))}
                  aria-label={lang === 'id' ? 'Kurangi porsi' : 'Decrease servings'}
                  className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[#DDE7D5] dark:hover:bg-[#24342B]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-semibold tabular-nums px-1">
                  {servings} {t.common.servings}
                </span>
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.min(24, s + 1))}
                  aria-label={lang === 'id' ? 'Tambah porsi' : 'Increase servings'}
                  className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[#DDE7D5] dark:hover:bg-[#24342B]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <ul className="divide-y divide-[#304B3B]/8 dark:divide-[#DDE7D5]/10">
              {recipe.ingredients.map((ing, idx) => {
                const isChecked = !!checkedIng[idx];
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => setCheckedIng((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-sm text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-[#304B3B] border-[#304B3B] dark:bg-[#73967B] dark:border-[#73967B] text-white'
                              : 'border-[#73967B]/45 bg-[#FAF8F2] dark:bg-[#16201A] group-hover:border-[#304B3B]'
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3" />}
                        </span>
                        <span
                          className={`font-medium transition-colors truncate ${
                            isChecked
                              ? 'line-through text-[#586B5E] dark:text-[#A1B3A6]'
                              : 'text-[#1E2E24] dark:text-[#EDF2EC]'
                          }`}
                        >
                          {lang === 'id' ? ing.nameId : ing.nameEn}
                        </span>
                        {ing.optional && (
                          <span className="text-xs text-[#586B5E] dark:text-[#A1B3A6] shrink-0">
                            ({lang === 'id' ? 'opsional' : 'optional'})
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-[#304B3B] dark:text-[#E7B78A] shrink-0">
                        {formatScaledQuantity(ing.quantity, ing.unit, factor, unitSystem, lang)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="md:col-span-5 space-y-5">
            <div className="p-5 rounded-3xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                {t.detail.equipment}
              </h3>
              <ul className="space-y-2 text-sm text-[#586B5E] dark:text-[#A1B3A6]">
                {recipe.equipment.map((eq, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#73967B]" />
                    <span>{equipmentLabel(eq, lang)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-5 rounded-3xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
                {t.detail.tips}
              </h3>
              <ul className="space-y-2 text-xs leading-relaxed text-[#586B5E] dark:text-[#A1B3A6]">
                {tips.map((tip, i) => (
                  <li key={i}>• {tip}</li>
                ))}
              </ul>
              {companions.length > 0 && (
                <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                  <p className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1">
                    {lang === 'id' ? 'Cocok disajikan dengan' : 'Goes well with'}
                  </p>
                  <ul className="space-y-1 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {companions.map((c) => (
                      <li key={c.id}>
                        •{' '}
                        {onOpenRecipe ? (
                          <button type="button" onClick={() => onOpenRecipe(c)} className="underline underline-offset-2 hover:text-[#304B3B] dark:hover:text-[#EDF2EC]">
                            {lang === 'id' ? c.titleId : c.titleEn}
                          </button>
                        ) : lang === 'id' ? c.titleId : c.titleEn}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {alternatives.length > 0 && (
                <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                  <p className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1">
                    {t.detail.alternatives}
                  </p>
                  <ul className="space-y-1 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {alternatives.map((alt, i) => (
                      <li key={i}>• {alt}</li>
                    ))}
                  </ul>
                </div>
              )}
              {troubleshooting.length > 0 && (
                <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                  <p className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1">
                    {isId ? 'Jika ada masalah' : 'Troubleshooting'}
                  </p>
                  <ul className="space-y-1 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {troubleshooting.map((x, i) => (
                      <li key={i}>• <span className="font-semibold">{isId ? x.problemId : x.problemEn}:</span> {isId ? x.fixId : x.fixEn}</li>
                    ))}
                  </ul>
                </div>
              )}
              {mistakes.length > 0 && (
                <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                  <p className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1">
                    {isId ? 'Kesalahan umum' : 'Common mistakes'}
                  </p>
                  <ul className="space-y-1 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {mistakes.map((m, i) => (
                      <li key={i}>• {m}</li>
                    ))}
                  </ul>
                </div>
              )}
              {storageLines.length > 0 && (
                <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                  <p className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1">
                    {isId ? 'Penyimpanan' : 'Storage'}
                  </p>
                  <ul className="space-y-1 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {storageLines.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(recipe.sources?.length ?? 0) > 0 && (
                <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                  <p className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1">
                    {lang === 'id' ? 'Sumber referensi' : 'Reference sources'}
                  </p>
                  <ul className="space-y-1 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                    {recipe.sources!.map((u) => (
                      <li key={u}>
                        •{' '}
                        <a href={u} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 break-all hover:text-[#304B3B] dark:hover:text-[#EDF2EC]">
                          {new URL(u).hostname.replace(/^www\./, '')}
                        </a>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-[11px] text-[#8E5331] dark:text-[#E7B78A]">
                    {lang === 'id' ? 'Referensi dari draf editorial; tautan belum diverifikasi dan resep ini belum diuji di dapur.' : 'References from the editorial draft; links are not verified and this recipe is not kitchen-tested yet.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Cooking Steps */}
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#1E2B23] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">
            {t.detail.steps}
          </h3>
          {extraTimes.length > 0 && (
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">{extraTimes.join(' · ')}</p>
          )}
          {factor !== 1 && recipe.recipeV2Draft && (
            <p className="text-xs text-[#8E5331] dark:text-[#E7B78A]">
              {isId
                ? `Angka di langkah memakai takaran untuk ${recipe.servings} porsi; daftar bahan di atas sudah disesuaikan.`
                : `Amounts in the steps are for ${recipe.servings} servings; the ingredient list above is already scaled.`}
            </p>
          )}
          <div className="space-y-4">
            {recipe.steps.map((step, idx) => (
              <div
                key={step.id}
                className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#16201A] border border-[#304B3B]/8 dark:border-[#DDE7D5]/10 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#73967B]">
                    {String(idx + 1).padStart(2, '0')}. {lang === 'id' ? step.titleId : step.titleEn}
                  </p>
                  <p className="text-sm leading-relaxed text-[#1E2E24] dark:text-[#EDF2EC]">
                    {lang === 'id' ? step.instructionId : step.instructionEn}
                  </p>
                  {(step.donenessId || step.internalTempC) && (
                    <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                      {step.donenessId && <><span className="font-semibold">{isId ? 'Tanda matang' : 'Doneness'}:</span> {isId ? step.donenessId : step.donenessEn}</>}
                      {step.donenessId && step.internalTempC ? ' · ' : ''}
                      {step.internalTempC ? <><span className="font-semibold">{isId ? 'Suhu inti' : 'Core temperature'}:</span> {step.internalTempC}°C</> : null}
                    </p>
                  )}
                  {(isId ? step.mistakesId : step.mistakesEn)?.length ? (
                    <p className="text-xs text-[#8E5331] dark:text-[#E7B78A]">
                      {isId ? 'Hindari' : 'Avoid'}: {(isId ? step.mistakesId : step.mistakesEn)!.join(' · ')}
                    </p>
                  ) : null}
                </div>
                {step.timerSeconds && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono-tabular font-semibold text-[#304B3B] dark:text-[#E7B78A] shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    {Math.round(step.timerSeconds / 60)} {t.common.minutes}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {showOwnerNotes && recipe.publicationBlocked && (
          <div className="p-4 rounded-2xl bg-[#E7B78A]/20 dark:bg-[#2A221B] border border-[#E7B78A]/40 text-xs space-y-1.5">
            <p className="font-semibold text-[#8E5331] dark:text-[#E7B78A]">
              {isId ? 'Diblokir untuk Member dan publikasi (perlu review keamanan pangan)' : 'Blocked from Members and publication (food-safety review needed)'}
            </p>
            {recipe.publicationBlock && (
              <>
                <p className="text-[#586B5E] dark:text-[#D5C3B0]">{recipe.publicationBlock.reason}</p>
                <p className="text-[#586B5E] dark:text-[#D5C3B0]">{recipe.publicationBlock.review}</p>
              </>
            )}
          </div>
        )}

        {showOwnerNotes && recipe.ownerNotes && (
          <div className="p-4 rounded-2xl bg-[#DDE7D5]/40 dark:bg-[#24342B] border border-[#304B3B]/10 text-xs space-y-1.5">
            <p className="font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
              {lang === 'id' ? 'Catatan Owner (tidak terlihat Member)' : 'Owner notes (hidden from Members)'}
            </p>
            <p className="text-[#586B5E] dark:text-[#A1B3A6]">
              {lang === 'id' ? 'Status konten' : 'Content status'}: {recipe.ownerNotes.contentStatus || '-'} ·{' '}
              {recipe.ownerNotes.kitchenTested ? (lang === 'id' ? 'sudah diuji dapur' : 'kitchen-tested') : (lang === 'id' ? 'belum diuji dapur' : 'not kitchen-tested')}
            </p>
            {recipe.ownerNotes.visualDescription && (
              <p className="text-[#586B5E] dark:text-[#A1B3A6]">
                {lang === 'id' ? 'Deskripsi visual' : 'Visual description'}: {recipe.ownerNotes.visualDescription}
              </p>
            )}
            {recipe.ownerNotes.editorialNotes.length > 0 && (
              <ul className="space-y-0.5 text-[#586B5E] dark:text-[#A1B3A6]">
                {recipe.ownerNotes.editorialNotes.map((n, i) => <li key={i}>• {n}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
