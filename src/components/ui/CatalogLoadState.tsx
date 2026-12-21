import React from 'react';
import { ShimmerSkeleton } from './MotionPrimitives';
import { CulinaryEmptyState } from './IngredientIllustration';
import type { CatalogStatus } from '../../context/CatalogStatusContext';

/**
 * QA07: shared loading / error view for lists fed by the released catalogue.
 * Loading uses the existing shimmer in the same grid as the cards; an error offers one user-started retry.
 */
export const CatalogLoadState: React.FC<{
  status: CatalogStatus;
  lang: 'id' | 'en';
  onRetry: () => void;
  count?: number;
  gridClassName?: string;
  cardClassName?: string;
}> = ({ status, lang, onRetry, count = 8, gridClassName = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6', cardClassName = 'h-80 w-full rounded-3xl' }) => {
  if (status === 'loading') {
    return (
      <div className={gridClassName} role="status" aria-live="polite">
        <span className="sr-only">{lang === 'id' ? 'Memuat resep…' : 'Loading recipes…'}</span>
        {Array.from({ length: count }).map((_, i) => <ShimmerSkeleton key={i} className={cardClassName} />)}
      </div>
    );
  }
  return (
    <CulinaryEmptyState
      title={lang === 'id' ? 'Resep belum dapat dimuat' : 'Recipes could not be loaded'}
      description={lang === 'id' ? 'Periksa koneksi internet Anda, lalu coba lagi.' : 'Check your internet connection, then try again.'}
      actionLabel={lang === 'id' ? 'Coba Lagi' : 'Try Again'}
      onAction={onRetry}
    />
  );
};
