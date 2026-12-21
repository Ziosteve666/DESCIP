import React, { useEffect, useRef, useState } from 'react';

/**
 * Chip row (R3-2): from sm up the chips wrap onto more lines, so every chip is visible with no
 * sideways scroll. On phones the row stays one line that scrolls sideways, snaps per chip, fades
 * at the edge while more chips are hidden, and brings the pressed chip (aria-pressed) to the centre.
 */
export const ChipRow: React.FC<{ children: React.ReactNode; gapClass?: string; className?: string }> = ({
  children,
  gapClass = 'gap-2',
  className = '',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });

  const update = () => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setFade({ left: el.scrollLeft > 4, right: max > 4 && el.scrollLeft < max - 4 });
  };
  const center = (chip: HTMLElement | null, smooth: boolean) => {
    const el = ref.current;
    if (!el || !chip || el.scrollWidth <= el.clientWidth) return;
    const left = chip.offsetLeft - el.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
    el.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : ('instant' as ScrollBehavior) });
  };

  useEffect(() => {
    update();
    center(ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? null, false);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro && ref.current) ro.observe(ref.current);
    return () => ro?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mask = fade.left && fade.right
    ? 'linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 40px), transparent)'
    : fade.right
    ? 'linear-gradient(to right, #000 calc(100% - 40px), transparent)'
    : fade.left
    ? 'linear-gradient(to right, transparent, #000 28px)'
    : undefined;

  return (
    <div
      ref={ref}
      onScroll={update}
      onClick={(e) => center((e.target as HTMLElement).closest('button'), true)}
      style={mask ? { WebkitMaskImage: mask, maskImage: mask } : undefined}
      className={`dk-chip-row flex items-center ${gapClass} overflow-x-auto no-scrollbar pb-1 snap-x snap-mandatory sm:flex-wrap sm:overflow-visible sm:snap-none ${className}`}
    >
      {children}
    </div>
  );
};
