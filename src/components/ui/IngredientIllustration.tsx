import React, { useEffect, useId, useState } from 'react';
import { isPrivateImageSrc, resolveCatalogImage } from '../../services/connected/catalogLibrary';
import { ingredientImage } from '../../services/ingredientImages';
import { Utensils } from 'lucide-react';
import { LiquidButton } from './MotionPrimitives';
const descipLogoUrl = new URL('../../assets/brand/descip-logo-192.webp', import.meta.url).href;

/**
 * Descip brand mark (dark green circle with pot, steam and leaf; transparent outside the circle).
 */
export const DescipLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 40,
  className = '',
}) => (
  <img
    src={descipLogoUrl}
    alt=""
    aria-hidden="true"
    width={size}
    height={size}
    draggable={false}
    style={{ width: size, height: size }}
    className={`rounded-full shrink-0 select-none shadow-sm shadow-[#304B3B]/20 dark:ring-1 dark:ring-[#DDE7D5]/25 ${className}`}
  />
);

/**
 * Resilient Recipe Photo component (Zero-Broken-Image & Zero-Misleading-Photo Policy)
 */
export const RecipeImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  category?: string;
  cuisine?: string;
  /** Grid cards ask for the small thumbnail; the detail view gets the full photo. */
  size?: 'thumb' | 'full';
}> = ({ src: rawSrc, alt, className = 'w-full h-full object-cover', category, cuisine, size = 'full' }) => {
  const [failed, setFailed] = useState(false);
  // Released catalogue photos are private: resolved per member session into a blob URL.
  const isCatalog = isPrivateImageSrc(rawSrc);
  const [resolved, setResolved] = useState<string>('');
  // Private photos load only when the card is near the viewport; a same-size shimmer holds the space.
  const holderRef = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(!isCatalog || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (!isCatalog || visible) return;
    const el = holderRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [isCatalog, visible]);
  useEffect(() => {
    if (!isCatalog || !visible) return;
    let live = true;
    setResolved('');
    void resolveCatalogImage(rawSrc, size).then((url) => {
      if (!live) return;
      if (url) setResolved(url);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [rawSrc, isCatalog, visible, size]);
  const src = isCatalog ? resolved : rawSrc;

  if (isCatalog && !failed && !src) {
    return <div ref={holderRef} aria-hidden="true" className={`dk-shimmer ${className}`} />;
  }

  if (failed || !src) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center bg-gradient-to-br from-[#EAEFE3] via-[#FAF8F2] to-[#E7B78A]/30 dark:from-[#213026] dark:via-[#18231C] dark:to-[#2B3D31] text-[#304B3B] dark:text-[#DDE7D5] p-5 text-center overflow-hidden ${className}`}
      >
        <svg
          viewBox="0 0 120 120"
          className="w-20 h-20 mb-2 opacity-90 drop-shadow-sm"
          aria-hidden="true"
        >
          <circle cx="60" cy="60" r="46" fill="#FAF8F2" fillOpacity="0.85" stroke="#73967B" strokeOpacity="0.28" strokeWidth="2" />
          <circle cx="60" cy="60" r="34" fill="none" stroke="#E7B78A" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="4 4" />
          <path d="M40 38 C46 28, 60 28, 64 38 C56 42, 46 42, 40 38 Z" fill="#73967B" opacity="0.65" />
          <path d="M68 42 C76 34, 86 40, 82 48 C75 49, 69 47, 68 42 Z" fill="#E7B78A" opacity="0.7" />
        </svg>
        <div className="relative z-10 max-w-[90%] space-y-1">
          {(cuisine || category) && (
            <p className="text-[10px] uppercase tracking-[0.14em] font-semibold text-[#73967B] dark:text-[#83A88B]">
              {[cuisine, category].filter(Boolean).join(' · ')}
            </p>
          )}
          <span className="text-xs font-display font-semibold line-clamp-2 text-[#304B3B] dark:text-[#EDF2EC]">
            {alt}
          </span>
        </div>
        <Utensils className="w-3.5 h-3.5 opacity-40 mt-1.5" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

/**
 * Warm Botanical Kitchen Empty State
 */
export const CulinaryEmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}> = ({ title, description, actionLabel, onAction, compact = false }) => (
  <div
    className={`rounded-3xl border border-dashed border-[#73967B]/35 bg-[#FAF8F2]/80 dark:bg-[#18231C]/80 text-center flex flex-col items-center justify-center ${
      compact ? 'p-6' : 'p-10'
    }`}
  >
    <svg
      width={compact ? 72 : 92}
      height={compact ? 72 : 92}
      viewBox="0 0 96 96"
      className="mb-3"
      aria-hidden="true"
    >
      <circle cx="48" cy="52" r="36" fill="#DDE7D5" fillOpacity="0.6" />
      <path d="M26 54 H70 C68 69, 59 76, 48 76 C37 76, 28 69, 26 54 Z" fill="#304B3B" />
      <rect x="23" y="50" width="50" height="5" rx="2.5" fill="#E7B78A" />
      <path d="M38 44 C37 32, 49 27, 52 37 C46 42, 41 44, 38 44 Z" fill="#73967B" />
      <path d="M54 42 C58 31, 68 33, 66 42 C61 45, 57 44, 54 42 Z" fill="#8FB289" />
    </svg>
    <h4 className="font-display text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">{title}</h4>
    <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6] mt-1.5 max-w-md">{description}</p>
    {actionLabel && onAction && (
      <LiquidButton variant="secondary" size="sm" onClick={onAction} className="mt-4">
        {actionLabel}
      </LiquidButton>
    )}
  </div>
);

/**
 * Distinct Soft 3D Clay / Sticker Food Illustrations for My Kitchen
 */
export const IngredientIllustration: React.FC<{
  illustrationKey: string;
  accentHex?: string;
  size?: number;
  /** Permanent Ingredient Master ID: shows its WebP image when one exists, else the SVG drawing. */
  ingredientId?: string;
}> = ({ illustrationKey, accentHex = '#73967B', size = 56, ingredientId }) => {
  const uid = useId().replace(/:/g, '');
  const image = ingredientImage(ingredientId);
  const imageUrl = image?.url ?? null;
  const [imageFailed, setImageFailed] = useState(false);

  const renderArt = () => {
    switch (illustrationKey) {
      case 'chicken':
        return (
          <g>
            <ellipse cx="22" cy="24" rx="12" ry="9" fill="#E5A267" />
            <ellipse cx="20" cy="21" rx="8.5" ry="6" fill="#F3BE8D" />
            <rect x="31" y="24" width="10" height="4.8" rx="2.4" transform="rotate(22 31 24)" fill="#FAF8F2" />
            <circle cx="40.5" cy="29" r="2.8" fill="#FAF8F2" />
            <circle cx="17.5" cy="19.5" r="1.6" fill="#FFF7EB" opacity="0.7" />
          </g>
        );
      case 'duck':
        return (
          <g>
            <path d="M12 28 C12 18, 22 14, 31 18 C36 20, 38 26, 34 31 C28 35, 14 34, 12 28 Z" fill="#C9744E" />
            <ellipse cx="22" cy="23" rx="8" ry="5" fill="#DF8E67" />
            <rect x="33" y="26" width="8" height="4" rx="2" transform="rotate(15 33 26)" fill="#F7F1E5" />
            <path d="M17 22 Q23 19 28 24" stroke="#F8D2B4" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          </g>
        );
      case 'beef':
        return (
          <g>
            <path d="M10 22 C10 15, 22 13, 32 16 C39 18, 39 30, 31 33 C22 35, 10 31, 10 22 Z" fill="#BC5445" />
            <path d="M13 21 C13 17, 23 16, 30 18 C35 20, 35 27, 29 29 C22 31, 13 27, 13 21 Z" fill="#D56C5C" />
            <path d="M15 24 Q23 20 31 25" stroke="#FAF8F2" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.85" />
            <circle cx="29" cy="20" r="1.8" fill="#FAF8F2" opacity="0.75" />
          </g>
        );
      case 'lamb':
        return (
          <g>
            <ellipse cx="21" cy="27" rx="10" ry="8.5" fill="#A94E41" />
            <ellipse cx="20" cy="25" rx="7" ry="5.5" fill="#C96A5B" />
            <rect x="27" y="13" width="4.5" height="12" rx="2.2" transform="rotate(28 27 13)" fill="#F7F2E7" />
            <circle cx="19" cy="25" r="2.2" fill="#FAF8F2" opacity="0.65" />
          </g>
        );
      case 'minced_meat':
        return (
          <g>
            <rect x="11" y="18" width="26" height="15" rx="7" fill="#C96251" />
            <path d="M14 23 C17 20, 20 26, 23 23 C26 20, 29 26, 33 23" stroke="#E48877" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M15 28 C19 25, 22 30, 26 27 C29 25, 31 29, 34 27" stroke="#EFA699" strokeWidth="2" fill="none" strokeLinecap="round" />
          </g>
        );
      case 'shrimp':
        return (
          <g>
            <path d="M15 31 C12 19, 27 10, 34 19 C38 24, 32 32, 24 31" fill="none" stroke="#E97E5B" strokeWidth="8.5" strokeLinecap="round" />
            <path d="M16 29 C14 20, 26 14, 31 20" fill="none" stroke="#F6AD91" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M33 17 L39 14 M33 19 L39 19" stroke="#D16443" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="31" cy="19" r="1.5" fill="#1E2E24" />
          </g>
        );
      case 'fish':
        return (
          <g>
            <path d="M11 24 C17 13, 30 13, 36 24 C30 35, 17 35, 11 24 Z" fill="#6397AE" />
            <path d="M14 23 C19 16, 28 16, 33 23" fill="none" stroke="#9AC6D9" strokeWidth="2.5" strokeLinecap="round" />
            <polygon points="35,24 43,17 43,31" fill="#4B7B91" />
            <circle cx="18" cy="22" r="2" fill="#FAF8F2" />
            <circle cx="18" cy="22" r="1" fill="#1E2E24" />
          </g>
        );
      case 'salmon':
        return (
          <g>
            <path d="M11 29 L17 16 L36 19 L34 31 Z" fill="#E88062" />
            <path d="M16 27 L20 18 M22 28 L25 19 M28 29 L31 20" stroke="#FAD4C5" strokeWidth="2" strokeLinecap="round" />
            <path d="M11 29 L34 31" stroke="#4D666E" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );
      case 'mackerel':
        return (
          <g>
            <path d="M10 24 C17 16, 29 16, 37 24 C29 32, 17 32, 10 24 Z" fill="#4B7287" />
            <path d="M12 24 C18 28, 29 28, 35 24" fill="#CFDDE3" />
            <path d="M19 19 L21 23 M24 18 L26 23 M29 19 L31 23" stroke="#2D4A59" strokeWidth="1.6" strokeLinecap="round" />
            <polygon points="36,24 43,18 41,24 43,30" fill="#3B5C6E" />
            <circle cx="15" cy="22.5" r="1.4" fill="#FAF8F2" />
          </g>
        );
      case 'squid':
        return (
          <g>
            <path d="M24 10 C18 16, 17 24, 19 29 H29 C31 24, 30 16, 24 10 Z" fill="#C88296" />
            <path d="M24 10 L17 16 L24 18 L31 16 Z" fill="#B26C80" />
            <path d="M20 29 C19 34, 16 36, 15 38 M23 29 C23 34, 22 37, 22 39 M26 29 C26 34, 27 37, 27 39 M29 29 C30 34, 33 36, 34 38" stroke="#C88296" strokeWidth="2.3" strokeLinecap="round" fill="none" />
            <circle cx="21.5" cy="25.5" r="1.3" fill="#FAF8F2" />
            <circle cx="26.5" cy="25.5" r="1.3" fill="#FAF8F2" />
          </g>
        );
      case 'tomato':
        return (
          <g>
            <circle cx="24" cy="26" r="12" fill="#DE5945" />
            <circle cx="19.5" cy="21.5" r="4" fill="#F49383" opacity="0.55" />
            <path d="M24 14 L20 10 M24 14 L24 9 M24 14 L28 10" stroke="#4D7E54" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case 'spinach':
      case 'leafy':
        return (
          <g>
            <ellipse cx="20" cy="26" rx="8.5" ry="11" transform="rotate(-18 20 26)" fill="#4E8758" />
            <ellipse cx="29" cy="25" rx="8" ry="10.5" transform="rotate(16 29 25)" fill="#66A06F" />
            <path d="M20 36 L20 20 M29 35 L29 20" stroke="#DDE7D5" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        );
      case 'kangkung':
        return (
          <g>
            <path d="M16 37 L21 17 M25 38 L25 14 M32 37 L28 18" stroke="#80B37C" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M21 17 C16 14, 15 10, 21 9 C24 11, 23 15, 21 17 Z" fill="#538D59" />
            <path d="M25 15 C22 10, 25 6, 29 8 C30 12, 28 14, 25 15 Z" fill="#639E68" />
            <path d="M28 18 C31 13, 36 14, 34 19 C32 21, 29 20, 28 18 Z" fill="#538D59" />
          </g>
        );
      case 'bokchoy':
        return (
          <g>
            <path d="M18 35 C15 27, 17 20, 24 20 C31 20, 33 27, 30 35 Z" fill="#DCE8D2" />
            <ellipse cx="20" cy="17" rx="5.5" ry="7" transform="rotate(-15 20 17)" fill="#59915F" />
            <ellipse cx="28" cy="17" rx="5.5" ry="7" transform="rotate(15 28 17)" fill="#6CA672" />
            <ellipse cx="24" cy="14" rx="5" ry="6.5" fill="#77B17D" />
          </g>
        );
      case 'carrot':
        return (
          <g>
            <path d="M15 35 L30 15 L36 21 Z" fill="#E9823F" />
            <circle cx="32" cy="18" r="5" fill="#E9823F" />
            <path d="M24 22 L28 24 M20 27 L23 29" stroke="#C56224" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M33 14 L38 9 M35 16 L41 14" stroke="#5A8F61" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case 'potato':
        return (
          <g>
            <ellipse cx="24" cy="25" rx="13" ry="9.5" transform="rotate(-12 24 25)" fill="#CFA26C" />
            <ellipse cx="21" cy="22" rx="7" ry="4" transform="rotate(-12 21 22)" fill="#E2B986" opacity="0.65" />
            <circle cx="29" cy="26" r="1.3" fill="#8C6539" />
            <circle cx="18" cy="27" r="1.1" fill="#8C6539" />
          </g>
        );
      case 'cabbage':
        return (
          <g>
            <circle cx="24" cy="25" r="12.5" fill="#85B17E" />
            <path d="M15 24 C17 17, 28 16, 33 22" fill="none" stroke="#DDEFD8" strokeWidth="2" strokeLinecap="round" />
            <path d="M16 30 C21 34, 30 33, 33 27" fill="none" stroke="#5E8B58" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'corn':
        return (
          <g>
            <ellipse cx="24" cy="23" rx="7.5" ry="12.5" transform="rotate(20 24 23)" fill="#EFC34C" />
            <path d="M15 31 Q24 38 33 27" fill="none" stroke="#689862" strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="23" cy="19" r="1.3" fill="#FFF7D6" />
            <circle cx="26" cy="23" r="1.3" fill="#FFF7D6" />
          </g>
        );
      case 'eggplant':
        return (
          <g>
            <ellipse cx="24" cy="27" rx="8.5" ry="12" transform="rotate(-14 24 27)" fill="#7A508B" />
            <ellipse cx="21" cy="25" rx="2.5" ry="6" transform="rotate(-14 21 25)" fill="#A075B2" opacity="0.55" />
            <path d="M18 17 Q24 12 28 17 L24 11 Z" fill="#5A8B60" />
          </g>
        );
      case 'zucchini':
        return (
          <g>
            <rect x="13" y="19" width="23" height="10" rx="5" transform="rotate(-24 24 24)" fill="#588B53" />
            <path d="M16 27 L31 20" stroke="#7EB378" strokeWidth="2.2" strokeLinecap="round" />
            <rect x="33" y="15" width="4" height="3.5" rx="1" transform="rotate(-24 35 17)" fill="#84AD68" />
          </g>
        );
      case 'chayote':
        return (
          <g>
            <path d="M24 12 C18 12, 13 20, 14 28 C15 34, 21 36, 24 35 C27 36, 33 34, 34 28 C35 20, 30 12, 24 12 Z" fill="#89B573" />
            <path d="M24 15 V33 M19 18 Q18 27 20 33 M29 18 Q30 27 28 33" fill="none" stroke="#669051" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
      case 'cucumber':
        return (
          <g>
            <rect x="12" y="19" width="25" height="9.5" rx="4.7" transform="rotate(-20 24 24)" fill="#73A76E" />
            <circle cx="20" cy="24" r="1.1" fill="#466E42" />
            <circle cx="25" cy="22" r="1.1" fill="#466E42" />
            <circle cx="29" cy="21" r="1.1" fill="#466E42" />
          </g>
        );
      case 'mushroom':
        return (
          <g>
            <rect x="20.5" y="25" width="7" height="11" rx="3" fill="#EAE2D3" />
            <path d="M12 26 C12 16, 36 16, 36 26 Z" fill="#9E8269" />
            <circle cx="20" cy="21" r="1.8" fill="#DFD1C0" opacity="0.65" />
            <circle cx="28" cy="22" r="1.3" fill="#DFD1C0" opacity="0.65" />
          </g>
        );
      case 'longbean':
        return (
          <g>
            <path d="M14 16 C12 28, 22 36, 35 31" fill="none" stroke="#53864F" strokeWidth="3.8" strokeLinecap="round" />
            <path d="M18 13 C16 25, 25 32, 37 26" fill="none" stroke="#6CA267" strokeWidth="3.4" strokeLinecap="round" />
          </g>
        );
      case 'greenbean':
      case 'beans':
        return (
          <g>
            <path d="M15 31 Q24 20 34 15" fill="none" stroke="#689B60" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M14 24 Q24 28 35 23" fill="none" stroke="#7FB576" strokeWidth="5" strokeLinecap="round" />
          </g>
        );
      case 'pepper':
        return (
          <g>
            <rect x="13" y="16" width="22" height="20" rx="8" fill="#DC5940" />
            <rect x="17" y="18" width="6" height="14" rx="3" fill="#F0836E" opacity="0.55" />
            <path d="M24 16 L24 11" stroke="#538559" strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      case 'lime':
      case 'lemon':
        return (
          <g>
            <circle cx="24" cy="25" r="11" fill={illustrationKey === 'lemon' ? '#F0CA4F' : '#85B357'} />
            <circle cx="20.5" cy="21" r="3.5" fill="#FAF8F2" opacity="0.38" />
            <ellipse cx="29" cy="14" rx="4.2" ry="2.2" transform="rotate(-25 29 14)" fill="#4D7E52" />
          </g>
        );
      case 'mango':
        return (
          <g>
            <path d="M25 13 C33 14, 36 22, 32 30 C28 36, 17 37, 15 30 C13 24, 18 13, 25 13 Z" fill="#EE9E3E" />
            <ellipse cx="22" cy="22" rx="4" ry="6" transform="rotate(18 22 22)" fill="#F9C878" opacity="0.55" />
            <path d="M25 13 L26 9" stroke="#5B8C5E" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case 'pineapple':
        return (
          <g>
            <ellipse cx="24" cy="28" rx="9" ry="10.5" fill="#E6B23F" />
            <path d="M18 23 L30 33 M30 23 L18 33" stroke="#BA8523" strokeWidth="1.4" opacity="0.6" />
            <path d="M24 18 L19 10 L23 15 L24 8 L26 15 L30 10 L24 18 Z" fill="#558C59" />
          </g>
        );
      case 'avocado':
        return (
          <g>
            <ellipse cx="24" cy="25" rx="10" ry="13" fill="#5D8247" />
            <ellipse cx="24" cy="25" rx="7.5" ry="10.5" fill="#B5D17B" />
            <circle cx="24" cy="28" r="4.5" fill="#7D5236" />
          </g>
        );
      case 'garlic':
        return (
          <g>
            <path d="M24 12 C18 18, 13 22, 13 29 C13 34, 18 37, 24 37 C30 37, 35 34, 35 29 C35 22, 30 18, 24 12 Z" fill="#F0EAE0" />
            <path d="M24 12 L24 37 M19 18 Q18 28 20 36 M29 18 Q30 28 28 36" stroke="#D2C7B4" strokeWidth="1.3" fill="none" />
          </g>
        );
      case 'shallot':
        return (
          <g>
            <path d="M24 12 C19 18, 14 23, 14 29 C14 34, 19 37, 24 37 C29 37, 34 34, 34 29 C34 23, 29 18, 24 12 Z" fill="#AF5E75" />
            <ellipse cx="21" cy="27" rx="3" ry="5.5" fill="#CE8599" opacity="0.5" />
          </g>
        );
      case 'onion':
        return (
          <g>
            <circle cx="24" cy="26" r="11.5" fill="#D59E5E" />
            <path d="M24 14 L22 10 M24 14 L26 10" stroke="#A6753E" strokeWidth="2" strokeLinecap="round" />
            <path d="M18 19 Q16 26 19 34 M29 19 Q31 26 28 34" stroke="#B68044" strokeWidth="1.4" fill="none" />
          </g>
        );
      case 'chili':
        return (
          <g>
            <path d="M15 33 C24 34, 33 27, 34 16 C29 16, 25 22, 15 33 Z" fill="#D84A38" />
            <path d="M33 16 Q36 12 38 14" stroke="#578A5B" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </g>
        );
      case 'ginger':
        return (
          <g>
            <rect x="13" y="21" width="22" height="10" rx="5" fill="#D7B174" />
            <rect x="17" y="14" width="8" height="12" rx="4" transform="rotate(-15 21 20)" fill="#E2C088" />
            <rect x="27" y="16" width="7" height="10" rx="3.5" transform="rotate(18 30 21)" fill="#D7B174" />
          </g>
        );
      case 'galangal':
        return (
          <g>
            <rect x="13" y="20" width="22" height="11" rx="5.5" fill="#C99B72" />
            <path d="M18 20 V31 M24 20 V31 M30 20 V31" stroke="#A2724C" strokeWidth="1.5" />
            <circle cx="15" cy="25.5" r="3" fill="#E6B99B" />
          </g>
        );
      case 'turmeric':
        return (
          <g>
            <rect x="14" y="22" width="20" height="8.5" rx="4" transform="rotate(-18 24 26)" fill="#DA8F24" />
            <circle cx="32" cy="21" r="4" fill="#F0AA36" />
            <circle cx="15" cy="29" r="3.5" fill="#B56D13" />
          </g>
        );
      case 'lemongrass':
        return (
          <g>
            <path d="M15 35 L33 13" stroke="#99B777" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M18 36 L36 16" stroke="#7E9E5D" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="16.5" cy="34.5" rx="3.5" ry="2.2" transform="rotate(-45 16.5 34.5)" fill="#E8E4CC" />
          </g>
        );
      case 'kaffir_leaf':
      case 'herb_leaf':
        return (
          <g>
            <ellipse cx="24" cy="18" rx="6.5" ry="7.5" fill="#4D8252" />
            <ellipse cx="24" cy="29" rx="7.5" ry="8" fill="#5D9661" />
            <path d="M24 12 V36" stroke="#CFE3C8" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
      case 'bay_leaf':
        return (
          <g>
            <ellipse cx="21" cy="25" rx="6" ry="12" transform="rotate(-24 21 25)" fill="#6B8E5C" />
            <ellipse cx="28" cy="25" rx="5.5" ry="11" transform="rotate(20 28 25)" fill="#7EA26E" />
            <path d="M16 15 L25 35" stroke="#DDE7D5" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        );
      case 'pandan':
        return (
          <g>
            <path d="M14 35 C18 24, 24 14, 34 11 C31 22, 24 31, 14 35 Z" fill="#478C4F" />
            <path d="M19 36 C25 27, 30 19, 37 16 C34 26, 28 33, 19 36 Z" fill="#5DA865" />
          </g>
        );
      case 'nut':
        return (
          <g>
            <circle cx="20" cy="26" r="7" fill="#E3CEAE" />
            <circle cx="29" cy="23" r="6.5" fill="#D6BE99" />
            <circle cx="18" cy="24" r="2" fill="#FAF5EA" opacity="0.7" />
          </g>
        );
      case 'coriander':
      case 'spice_jar':
        return (
          <g>
            <circle cx="24" cy="25" r="11" fill="#C49A64" fillOpacity="0.3" />
            <circle cx="19" cy="23" r="3" fill="#B68652" />
            <circle cx="27" cy="21" r="2.8" fill="#C99963" />
            <circle cx="24" cy="29" r="3.1" fill="#A57746" />
            <circle cx="29" cy="28" r="2.5" fill="#B68652" />
          </g>
        );
      case 'cumin':
        return (
          <g>
            <ellipse cx="18" cy="23" rx="4.5" ry="1.8" transform="rotate(-30 18 23)" fill="#8B5F32" />
            <ellipse cx="26" cy="20" rx="4.5" ry="1.8" transform="rotate(20 26 20)" fill="#9E703F" />
            <ellipse cx="23" cy="29" rx="4.5" ry="1.8" transform="rotate(-12 23 29)" fill="#7A5128" />
            <ellipse cx="30" cy="27" rx="4" ry="1.6" transform="rotate(35 30 27)" fill="#8B5F32" />
          </g>
        );
      case 'kecap':
      case 'soy_sauce':
      case 'fish_sauce':
      case 'tomato_paste':
      case 'bottle':
        return (
          <g>
            <rect x="18" y="17" width="12" height="19" rx="4" fill={accentHex} />
            <rect x="21" y="11" width="6" height="6.5" rx="1.5" fill="#E7B78A" />
            <rect x="19.8" y="22.5" width="8.4" height="7" rx="1.5" fill="#FAF8F2" opacity="0.9" />
          </g>
        );
      case 'tamarind':
      case 'terasi':
      case 'miso':
      case 'paste':
        return (
          <g>
            <path d="M13 24 C13 33, 35 33, 35 24 Z" fill="#FAF8F2" stroke="#D1C7B6" strokeWidth="1.2" />
            <ellipse cx="24" cy="24" rx="11" ry="4.5" fill={accentHex} />
            <ellipse cx="22" cy="23" rx="5" ry="2" fill="#FFFFFF" opacity="0.22" />
          </g>
        );
      case 'coconut':
        return (
          <g>
            <circle cx="24" cy="25" r="11" fill="#7D563B" />
            <circle cx="24" cy="25" r="8" fill="#FAF8F2" />
            <circle cx="24" cy="25" r="4.5" fill="#E4DFD3" />
          </g>
        );
      case 'egg':
        return (
          <g>
            <ellipse cx="24" cy="25" rx="10" ry="12.5" fill="#F4EFE4" stroke="#E2D8C5" strokeWidth="1" />
            <circle cx="25.5" cy="27" r="4.8" fill="#F2B844" />
          </g>
        );
      case 'butter':
        return (
          <g>
            <rect x="12" y="19" width="24" height="13" rx="3.5" fill="#F2D064" />
            <rect x="14" y="17" width="20" height="5" rx="2" fill="#F8DF8A" />
          </g>
        );
      case 'milk':
        return (
          <g>
            <path d="M17 17 H31 L33 35 H15 Z" fill="#F6F4EC" stroke="#B7C9D1" strokeWidth="1.4" />
            <polygon points="17,17 24,11 31,17" fill="#DCE9EE" />
            <rect x="18" y="23" width="12" height="6" rx="1.5" fill="#73967B" fillOpacity="0.3" />
          </g>
        );
      case 'cheese':
        return (
          <g>
            <polygon points="12,32 36,32 34,17 12,24" fill="#EAC14E" />
            <circle cx="20" cy="27" r="2.2" fill="#C99B29" />
            <circle cx="29" cy="24" r="1.8" fill="#C99B29" />
            <circle cx="26" cy="29" r="1.4" fill="#C99B29" />
          </g>
        );
      case 'rice':
        return (
          <g>
            <path d="M12 24 C12 34, 36 34, 36 24 Z" fill="#304B3B" />
            <ellipse cx="24" cy="23" rx="11" ry="5" fill="#FAF8F2" />
            <path d="M16 21 Q24 14 32 21" fill="#F5F2EA" />
          </g>
        );
      case 'noodle':
      case 'pasta':
        return (
          <g>
            <path d="M12 24 C12 34, 36 34, 36 24 Z" fill="#304B3B" />
            <path d="M15 22 Q20 15 24 21 Q29 15 33 22" stroke="#E8C266" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <line x1="25" y1="12" x2="36" y2="18" stroke="#D9A875" strokeWidth="2" strokeLinecap="round" />
            <line x1="28" y1="10" x2="38" y2="15" stroke="#D9A875" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'flour':
        return (
          <g>
            <path d="M15 16 H33 L35 35 H13 Z" fill="#EFE9D9" stroke="#CBBFA7" strokeWidth="1.3" />
            <path d="M18 28 Q24 22 30 28 Z" fill="#FAF8F2" />
          </g>
        );
      case 'bread':
        return (
          <g>
            <path d="M13 24 C13 16, 35 16, 35 24 V33 H13 Z" fill="#D8A767" />
            <path d="M16 24 C16 19, 32 19, 32 24 V30 H16 Z" fill="#EFCF9C" />
          </g>
        );
      case 'tempeh':
      case 'tofu':
        return (
          <g>
            <rect
              x="13"
              y="17"
              width="22"
              height="16"
              rx="4"
              fill={illustrationKey === 'tempeh' ? '#DFC295' : '#F4EFE4'}
              stroke="#BFA57D"
              strokeWidth="1.2"
            />
            {illustrationKey === 'tempeh' && (
              <>
                <circle cx="19" cy="23" r="1.4" fill="#9E7C4E" />
                <circle cx="25" cy="27" r="1.4" fill="#9E7C4E" />
                <circle cx="29" cy="22" r="1.4" fill="#9E7C4E" />
              </>
            )}
          </g>
        );
      case 'peanut':
        return (
          <g>
            <path d="M15 24 C13 19, 19 15, 24 19 C29 15, 35 19, 33 24 C34 29, 28 32, 24 29 C19 32, 14 29, 15 24 Z" fill="#C99C64" />
            <path d="M19 23 H29" stroke="#A67A46" strokeWidth="1.4" strokeDasharray="2 2" />
          </g>
        );
      case 'sugar':
        return (
          <g>
            <ellipse cx="20" cy="27" rx="7" ry="6" fill="#8C5130" />
            <ellipse cx="29" cy="24" rx="6.5" ry="5.5" fill="#A4653E" />
          </g>
        );
      default:
        return (
          <g>
            <circle cx="24" cy="24" r="11" fill={accentHex} opacity="0.88" />
            <circle cx="20.5" cy="20.5" r="3.5" fill="#FAF8F2" opacity="0.45" />
          </g>
        );
    }
  };

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="shrink-0 drop-shadow-sm" aria-hidden="true">
      <defs>
        <radialGradient id={`bg_${uid}`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="100%" stopColor={accentHex} stopOpacity="0.18" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill={`url(#bg_${uid})`} />
      {imageUrl && !imageFailed ? (
        image?.vector ? (
          <image href={imageUrl} x="0" y="0" width="48" height="48" preserveAspectRatio="xMidYMid meet" onError={() => setImageFailed(true)} />
        ) : (
          <image href={imageUrl} x="8" y="8" width="32" height="32" preserveAspectRatio="xMidYMid meet" onError={() => setImageFailed(true)} />
        )
      ) : (
        renderArt()
      )}
    </svg>
  );
};

export const UserAvatarBadge: React.FC<{
  avatarId: string;
  avatarUrl?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ avatarId, avatarUrl, name, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const dims = size === 'lg' ? 'w-14 h-14 text-lg' : size === 'sm' ? 'w-8 h-8 text-xs' : 'w-10 h-10 text-sm';
  const palette: Record<string, string> = {
    av_botanical: 'bg-[#304B3B] text-[#FAF8F2]',
    av_apron: 'bg-[#E7B78A] text-[#304B3B]',
    av_chefhat: 'bg-[#73967B] text-[#FAF8F2]',
    av_herb: 'bg-[#DDE7D5] text-[#304B3B]',
    av_mortar: 'bg-[#586B5E] text-[#FAF8F2]',
    av_teacup: 'bg-[#C98A68] text-[#FAF8F2]',
  };
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-2xl object-cover shrink-0 shadow-sm border border-[#304B3B]/15`}
      />
    );
  }

  return (
    <div
      className={`${dims} ${palette[avatarId] || palette.av_botanical} rounded-2xl flex items-center justify-center font-display font-semibold shrink-0 shadow-sm`}
    >
      {initials || 'DK'}
    </div>
  );
};
