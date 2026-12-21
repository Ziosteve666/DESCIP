import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { ChefHat, Compass, Home, Sparkles, Users } from 'lucide-react';
import { MainNavTab } from '../../types/domain';

interface NavItem {
  id: MainNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface LiquidNavbarProps {
  activeTab: MainNavTab;
  isSubViewActive: boolean;
  labels: Record<MainNavTab, string>;
  onSelectTab: (tab: MainNavTab) => void;
  variant: 'desktop' | 'mobile';
  disabledTabs?: Partial<Record<MainNavTab,string>>;
}

/**
 * Delayed-Follow Liquid Squircle Navbar (revision spec, Effect 1)
 * - One SVG layer behind the labels carries the gooey filter (blur 6 + alpha matrix 22 -9);
 *   the labels are never filtered, so text stays sharp.
 * - Head and tail edges run on separate springs in a requestAnimationFrame loop and are joined
 *   by a bezier bridge, so the capsule stretches and never splits; mid-flight it compresses ~20%.
 * - The target label activates (scale 1.045) first; the capsule starts ~75ms later.
 * - Dual-layer text: a contrast copy of the labels is clipped to the capsule every frame.
 * - Colours come from CSS custom properties (--liquid-bg, --liquid-text, --tab-muted).
 * - No overflow clipping on the navbar wrapper.
 */
interface Edge { x: number; v: number }
const FRONT = { k: 520, c: 36 };
const BACK = { k: 170, c: 22 };

export const LiquidNavbar: React.FC<LiquidNavbarProps> = ({
  activeTab,
  isSubViewActive,
  labels,
  onSelectTab,
  variant,
  disabledTabs,
}) => {
  const filterId = useId().replace(/:/g, '');
  const reduceMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const headRef = useRef<SVGRectElement>(null);
  const tailRef = useRef<SVGRectElement>(null);
  const bridgeRef = useRef<SVGPathElement>(null);
  const contrastRef = useRef<HTMLDivElement>(null);
  const sim = useRef({
    left: { x: 0, v: 0 } as Edge,
    right: { x: 0, v: 0 } as Edge,
    target: { l: 0, r: 0, y: 0, h: 0 },
    dir: 1,
    ready: false,
    raf: 0,
    last: 0,
  });

  const items: NavItem[] = [
    { id: 'home', label: labels.home, icon: Home },
    { id: 'explore', label: labels.explore, icon: Compass },
    { id: 'kitchen', label: labels.kitchen, icon: ChefHat },
    { id: 'studio', label: labels.studio, icon: Sparkles },
    { id: 'community', label: labels.community, icon: Users },
  ];

  const labelsKey = items.map((i) => i.label).join('\u0000');
  const radius = variant === 'desktop' ? 16 : 18;

  const draw = () => {
    const s = sim.current;
    const head = headRef.current, tail = tailRef.current, bridge = bridgeRef.current;
    if (!head || !tail || !bridge) return;
    const l = Math.min(s.left.x, s.right.x - 1);
    const r = s.right.x;
    const width = s.target.r - s.target.l;
    const speed = Math.max(Math.abs(s.left.v), Math.abs(s.right.v));
    const squeeze = reduceMotion ? 1 : 1 - 0.2 * Math.min(1, speed / 1400);
    const h = s.target.h * squeeze;
    const y = s.target.y + (s.target.h - h) / 2;
    const w = Math.max(8, Math.min(width, r - l));
    // Head sits at the leading edge, tail at the trailing edge.
    const headX = s.dir > 0 ? r - w : l;
    const tailX = s.dir > 0 ? l : r - w;
    const rr = Math.min(radius, h / 2);
    for (const [el, x] of [[head, headX], [tail, tailX]] as const) {
      el.setAttribute('x', x.toFixed(2)); el.setAttribute('y', y.toFixed(2));
      el.setAttribute('width', w.toFixed(2)); el.setAttribute('height', h.toFixed(2));
      el.setAttribute('rx', rr.toFixed(2)); el.setAttribute('ry', rr.toFixed(2));
    }
    // Bezier bridge between the two centres, pinched in the middle (gooey neck).
    const a = Math.min(headX, tailX) + w / 2, b = Math.max(headX, tailX) + w / 2;
    const cy = y + h / 2, half = h / 2, pinch = half * (1 - 0.45 * Math.min(1, speed / 1400));
    const m = (a + b) / 2;
    bridge.setAttribute('d', b - a < 1 ? '' :
      `M${a.toFixed(2)} ${(cy - half).toFixed(2)} Q${m.toFixed(2)} ${(cy - pinch).toFixed(2)} ${b.toFixed(2)} ${(cy - half).toFixed(2)} ` +
      `L${b.toFixed(2)} ${(cy + half).toFixed(2)} Q${m.toFixed(2)} ${(cy + pinch).toFixed(2)} ${a.toFixed(2)} ${(cy + half).toFixed(2)} Z`);
    const c = containerRef.current, ov = contrastRef.current;
    if (c && ov) {
      const cw = Math.max(1, c.clientWidth);
      ov.style.clipPath = `inset(${y.toFixed(1)}px ${(cw - r).toFixed(1)}px ${(c.clientHeight - y - h).toFixed(1)}px ${l.toFixed(1)}px round ${rr.toFixed(1)}px)`;
    }
  };

  const step = (now: number) => {
    const s = sim.current;
    const dt = Math.min(0.032, (now - (s.last || now)) / 1000 || 0.016);
    s.last = now;
    const front = s.dir > 0 ? s.right : s.left;
    const back = s.dir > 0 ? s.left : s.right;
    const frontTarget = s.dir > 0 ? s.target.r : s.target.l;
    const backTarget = s.dir > 0 ? s.target.l : s.target.r;
    for (const [edge, t, p] of [[front, frontTarget, FRONT], [back, backTarget, BACK]] as const) {
      edge.v += (p.k * (t - edge.x) - p.c * edge.v) * dt;
      edge.x += edge.v * dt;
    }
    draw();
    const settled = Math.abs(s.left.x - s.target.l) < 0.3 && Math.abs(s.right.x - s.target.r) < 0.3 &&
      Math.abs(s.left.v) < 4 && Math.abs(s.right.v) < 4;
    if (settled) {
      s.left = { x: s.target.l, v: 0 }; s.right = { x: s.target.r, v: 0 };
      draw(); s.raf = 0; s.last = 0;
    } else {
      s.raf = requestAnimationFrame(step);
    }
  };

  const measure = (animate: boolean) => {
    const container = containerRef.current;
    const activeEl = itemRefs.current[activeTab];
    if (!container || !activeEl) return;
    const cRect = container.getBoundingClientRect();
    const iRect = activeEl.getBoundingClientRect();
    const s = sim.current;
    const ox = cRect.left + container.clientLeft, oy = cRect.top + container.clientTop;
    const next = { l: iRect.left - ox, r: iRect.right - ox, y: iRect.top - oy, h: iRect.height };
    const moved = Math.abs(next.l - s.target.l) > 0.5 || Math.abs(next.r - s.target.r) > 0.5;
    s.dir = next.l >= s.target.l ? 1 : -1;
    s.target = next;
    if (!s.ready || !animate || reduceMotion) {
      s.ready = true;
      s.left = { x: next.l, v: 0 }; s.right = { x: next.r, v: 0 };
      if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
      draw();
      return;
    }
    if (moved && !s.raf) { s.last = 0; s.raf = requestAnimationFrame(step); }
  };

  // Label activates first; the capsule follows ~75ms later.
  useLayoutEffect(() => {
    if (!sim.current.ready) { measure(false); return; }
    const t = window.setTimeout(() => measure(true), reduceMotion ? 0 : 75);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isSubViewActive]);

  useEffect(() => {
    const snap = () => measure(false);
    snap();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(snap) : null;
    if (ro && containerRef.current) ro.observe(containerRef.current);
    // QA07-R02: a page that grows (e.g. Dapur Saya results) can shift the header without resizing the
    // navbar itself (a scrollbar appears); watching the page body keeps the active capsule on its tab.
    const bodyRo = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (!sim.current.raf) measure(false); }) : null;
    if (bodyRo && typeof document !== 'undefined' && document.body) bodyRo.observe(document.body);
    window.addEventListener('resize', snap);
    return () => {
      ro?.disconnect();
      bodyRo?.disconnect();
      window.removeEventListener('resize', snap);
      if (sim.current.raf) cancelAnimationFrame(sim.current.raf);
      sim.current.raf = 0;
    };
    // Labels arrive as a new object on every parent render: key on their text, or every
    // re-render would snap the capsule and cancel the liquid flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelsKey, variant, reduceMotion]);

  const renderButtons = (isOverlay: boolean) =>
    items.map((item) => {
      const Icon = item.icon;
      const disabled = disabledTabs?.[item.id];
      const active = !isSubViewActive && activeTab === item.id && !disabled;
      return (
        <button
          key={`${isOverlay ? 'ov' : 'base'}_${item.id}`}
          ref={
            !isOverlay
              ? (el) => {
                  itemRefs.current[item.id] = el;
                }
              : undefined
          }
          type="button"
          onClick={() => { if (!isOverlay && !disabled) onSelectTab(item.id); }}
          aria-disabled={!isOverlay && !!disabled || undefined}
          title={isOverlay ? undefined : disabled}
          tabIndex={isOverlay ? -1 : 0}
          aria-hidden={isOverlay || undefined}
          style={{
            transform: active ? 'scale(1.045)' : 'scale(1)',
            transition: 'transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), color 0.15s',
          }}
          className={`relative flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 select-none ${
            variant === 'desktop'
              ? 'px-4 py-2 min-h-[40px] rounded-2xl text-sm font-semibold'
              : 'flex-1 flex-col py-1.5 px-1 min-h-[46px] rounded-2xl text-[10px] font-semibold'
          } ${
            isOverlay
              ? 'text-[var(--liquid-text)]'
              : active
              ? 'text-[var(--liquid-bg)]'
              : 'text-[var(--tab-muted)] hover:text-[#304B3B] dark:hover:text-[#EDF2EC]'
          }`}
        >
          <Icon className={variant === 'desktop' ? 'w-4 h-4 shrink-0' : 'w-[18px] h-[18px] shrink-0'} />
          <span className="truncate max-w-[84px] sm:max-w-none">{item.label}</span>
        </button>
      );
    });

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center overflow-visible [--liquid-bg:#304B3B] dark:[--liquid-bg:#83A88B] [--liquid-text:#FAF8F2] dark:[--liquid-text:#111914] [--tab-muted:#586B5E] dark:[--tab-muted:#A1B3A6] ${
        variant === 'desktop'
          ? 'p-1.5 rounded-[22px] bg-[#EFEBE0]/85 dark:bg-[#1E2B23]/90 border border-[#304B3B]/10 dark:border-[#DDE7D5]/12'
          : 'w-full p-1 rounded-[24px] glass-panel shadow-xl shadow-[#1E2E24]/15'
      }`}
    >
      {/* Liquid layer: the only filtered element, behind the labels */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
        style={{ visibility: isSubViewActive ? 'hidden' : 'visible' }}
      >
        <defs>
          <filter id={`liquid-goo-${filterId}`} x="-20%" y="-40%" width="140%" height="180%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo" />
          </filter>
        </defs>
        <g filter={reduceMotion ? undefined : `url(#liquid-goo-${filterId})`}>
          <rect ref={tailRef} fill="var(--liquid-bg)" />
          <rect ref={headRef} fill="var(--liquid-bg)" />
          <path ref={bridgeRef} fill="var(--liquid-bg)" />
        </g>
      </svg>

      {/* Layer 1: interactive labels (muted colour) */}
      <div className="relative z-10 flex items-center w-full gap-0.5">{renderButtons(false)}</div>

      {/* Layer 2: contrast copy clipped to the capsule every frame */}
      <div
        ref={contrastRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 flex items-center w-full gap-0.5"
        style={{
          padding: variant === 'desktop' ? '6px' : '4px',
          visibility: isSubViewActive ? 'hidden' : 'visible',
          clipPath: 'inset(0 100% 0 0)',
        }}
      >
        {renderButtons(true)}
      </div>
    </div>
  );
};
