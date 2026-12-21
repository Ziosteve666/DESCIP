import React from 'react';
import { AlertTriangle, Clock, Heart } from 'lucide-react';
import { Language, Recipe } from '../../types/domain';
import { SpotlightCard } from '../ui/MotionPrimitives';
import { RecipeImage } from '../ui/IngredientIllustration';
import { AiImageLabel } from '../ui/AiImageLabel';
import { allergenLabel, checkAllergens } from '../../data/allergens';
import { categoryLabel, countryLabel, cuisineLabel } from '../../data/catalogLabels';
import { useUserAllergens } from '../../context/UserAllergensContext';

interface RecipeCardProps {
  recipe: Recipe;
  lang: Language;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onOpen: (recipe: Recipe) => void;
  extraFooter?: React.ReactNode;
}

export const RecipeCard: React.FC<RecipeCardProps> = ({
  recipe,
  lang,
  isFavorite,
  onToggleFavorite,
  onOpen,
  extraFooter,
}) => {
  const title = lang === 'id' ? recipe.titleId : recipe.titleEn;
  const subtitle = lang === 'id' ? recipe.subtitleId : recipe.subtitleEn;
  const allergyHit = checkAllergens(recipe, useUserAllergens());
  const allergyKeys = [...allergyHit.conflicts, ...allergyHit.possible];

  const difficultyLabel = {
    easy: lang === 'id' ? 'Mudah' : 'Easy',
    medium: lang === 'id' ? 'Sedang' : 'Medium',
    hard: lang === 'id' ? 'Mahir' : 'Chef',
  }[recipe.difficulty];

  const sourceLabel =
    recipe.source === 'personal'
      ? lang === 'id'
        ? 'Versi Saya'
        : 'Personal'
      : recipe.source === 'community'
      ? lang === 'id'
        ? 'Komunitas'
        : 'Community'
      : recipe.source === 'official'
      ? 'Descip'
      : 'Demo';

  return (
    <SpotlightCard onClick={() => onOpen(recipe)} className="flex flex-col h-full group">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFEBE0] dark:bg-[#213026]">
        <RecipeImage
          src={recipe.imageUrl}
          size="thumb"
          alt={title}
          category={recipe.category}
          cuisine={recipe.cuisine}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
        <AiImageLabel imageUrl={recipe.imageUrl} lang={lang} />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(recipe.id);
          }}
          aria-label={isFavorite ? (lang === 'id' ? 'Hapus dari favorit' : 'Remove favorite') : (lang === 'id' ? 'Tambah ke favorit' : 'Favorite recipe')}
          className={`absolute top-3 right-3 min-w-[40px] min-h-[40px] rounded-2xl flex items-center justify-center backdrop-blur-md transition-transform active:scale-90 ${
            isFavorite
              ? 'bg-[#E7B78A] text-[#304B3B]'
              : 'bg-black/35 text-white hover:bg-black/55'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
        </button>
        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between gap-2 text-xs font-medium text-white">
          <span className="truncate drop-shadow-sm">{countryLabel(recipe.country, lang)} · {recipe.originRegion || cuisineLabel(recipe.cuisine, lang)}</span>
          <span className="text-[10px] tracking-wide uppercase text-white/85 shrink-0 drop-shadow-sm">
            {sourceLabel}
          </span>
        </div>
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          {/* Unboxed typographic metadata (zero-pill discipline) */}
          <p className="text-xs font-medium text-[#73967B] dark:text-[#83A88B] truncate">
            {categoryLabel(recipe.category, lang)} · {difficultyLabel}
          </p>
          <h3 className="font-display text-lg font-semibold leading-snug text-[#1E2E24] dark:text-[#EDF2EC] line-clamp-2">
            {title}
          </h3>
          <p className="text-xs leading-relaxed text-[#586B5E] dark:text-[#A1B3A6] line-clamp-2">
            {subtitle}
          </p>
          {allergyKeys.length > 0 && (
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C65243]">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {allergyHit.conflicts.length > 0
                ? lang === 'id' ? 'Mengandung' : 'Contains'
                : lang === 'id' ? 'Mungkin mengandung' : 'May contain'}{' '}
              {allergyKeys.map((k) => allergenLabel(k, lang)).join(', ')}
            </p>
          )}
        </div>

        <div className="pt-2.5 border-t border-[#304B3B]/8 dark:border-[#DDE7D5]/10 flex items-center justify-between text-xs text-[#586B5E] dark:text-[#A1B3A6]">
          <span className="inline-flex items-center gap-1.5 tabular-nums font-medium">
            <Clock className="w-3.5 h-3.5 text-[#73967B]" />
            {recipe.durationMinutes} {lang === 'id' ? 'mnt' : 'min'}
          </span>
          <span className="tabular-nums">
            {recipe.servings} {lang === 'id' ? 'porsi' : 'servings'}
          </span>
        </div>

        {extraFooter}
      </div>
    </SpotlightCard>
  );
};
