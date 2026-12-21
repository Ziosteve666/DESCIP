import React from 'react';
import type { Language } from '../../types/domain';
import { isAiGeneratedImage } from '../../services/imageProvenance';

/** Small corner label for images whose provenance confirms they are AI-generated. Renders nothing otherwise. */
export const AiImageLabel: React.FC<{ imageUrl: string | undefined; lang: Language }> = ({ imageUrl, lang }) =>
  isAiGeneratedImage(imageUrl) ? (
    <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
      {lang === 'id' ? 'Gambar buatan AI' : 'AI-generated image'}
    </span>
  ) : null;
