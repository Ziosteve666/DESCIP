import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastMessage } from '../../types/domain';

// Effect 1: Liquid / Jelly Button
interface LiquidButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'peach' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export const LiquidButton: React.FC<LiquidButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  disabled,
  ...rest
}) => {
  const variantClasses = {
    primary:
      'bg-[#304B3B] text-[#FAF8F2] hover:bg-[#24392C] dark:bg-[#73967B] dark:text-[#111914] dark:hover:bg-[#85AA8D] shadow-sm shadow-[#304B3B]/15',
    secondary:
      'bg-[#DDE7D5] text-[#304B3B] hover:bg-[#CEE0C2] dark:bg-[#24342B] dark:text-[#DDE7D5] dark:hover:bg-[#2F4338]',
    peach:
      'bg-[#E7B78A] text-[#304B3B] hover:bg-[#DDA876] shadow-sm shadow-[#E7B78A]/20',
    ghost:
      'bg-transparent text-[#304B3B] hover:bg-[#DDE7D5]/60 dark:text-[#DDE7D5] dark:hover:bg-[#24342B]/80',
    danger:
      'bg-[#C65243] text-white hover:bg-[#AE4335] shadow-sm',
  }[variant];

  const sizeClasses = {
    sm: 'px-3.5 py-2 text-xs min-h-[38px]',
    md: 'px-5 py-2.5 text-sm min-h-[44px]',
    lg: 'px-6 py-3 text-base min-h-[48px]',
  }[size];

  return (
    <button
      disabled={disabled}
      className={`liquid-btn inline-flex items-center justify-center gap-2 rounded-2xl font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#73967B] focus-visible:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

// Effect 2: Glassmorphism 2.0 Panel
export const GlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`glass-panel rounded-3xl ${className}`}>{children}</div>
);

// Effect 3: Micro-interactions & Cursor Spotlight Card
export const SpotlightCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}> = ({ children, className = '', onClick }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ x: number; y: number; active: boolean }>({ x: 50, y: 50, active: false });
  const reduceMotion = useReducedMotion();

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduceMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setSpot({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  return (
    <div
      ref={cardRef}
      onClick={onClick}
      onMouseMove={handleMove}
      onMouseLeave={() => setSpot((s) => ({ ...s, active: false }))}
      className={`relative overflow-hidden rounded-3xl border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 bg-white dark:bg-[#18231C] transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#304B3B]/8 ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {!reduceMotion && spot.active && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            background: `radial-gradient(280px circle at ${spot.x}px ${spot.y}px, rgba(231, 183, 138, 0.16), transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};

// Effect 4: Shared Element & Modal Transition Shell
export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, maxWidth = 'max-w-3xl', children }) => {
  const reduceMotion = useReducedMotion();

  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    // QA07: focus moves into the dialog, Tab stays inside it, and focus returns to the opener on close.
    const opener = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const focusables = () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? []);
    const t = window.setTimeout(() => { (focusables()[0] ?? panelRef.current)?.focus(); }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab') {
        const list = focusables();
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1A2820]/55 backdrop-blur-sm"
          />
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            className={`relative z-10 w-full ${maxWidth} max-h-[92vh] overflow-y-auto outline-none rounded-t-3xl sm:rounded-3xl bg-[#FAF8F2] dark:bg-[#16201A] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 shadow-2xl`}
          >
            {title && (
              <div className="sticky top-0 z-20 flex items-center justify-between gap-4 px-6 py-4 bg-[#FAF8F2]/92 dark:bg-[#16201A]/92 backdrop-blur-md border-b border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                <h3 className="text-lg font-semibold text-[#304B3B] dark:text-[#EDF2EC] truncate">{title}</h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'Close' : 'Tutup'}
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#586B5E] hover:bg-[#DDE7D5]/70 dark:text-[#A1B3A6] dark:hover:bg-[#24342B]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

/** Page Reboot epoch of the enclosing tab: it moves once per tab entry, never on data arrival. */
export const RebootEpoch = createContext(0);

// Effect 5 & 10: Staggered Cards Container (never resets state on sibling pages)
export const StaggerGrid: React.FC<{
  children: React.ReactNode[];
  className?: string;
  rebootKey?: string;
}> = ({ children, className = '', rebootKey }) => {
  const reduceMotion = useReducedMotion();
  const epoch = useContext(RebootEpoch);
  return (
    <div key={`${rebootKey ?? ''}_${epoch}`} className={className}>
      {children.map((child, idx) => (
        <motion.div
          key={idx}
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.48,
            delay: reduceMotion ? 0 : Math.min(idx * 0.065, 0.78),
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
};

// Effect 6: iOS-Style Toggle Switch
export const IOSToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => !disabled && onChange(!checked)}
    className={`inline-flex items-center gap-3 min-h-[44px] ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
  >
    <span
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
        checked ? 'bg-[#73967B] dark:bg-[#83A88B]' : 'bg-[#D3CEC0] dark:bg-[#2F4035]'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </span>
    {label && <span className="text-sm font-medium text-[#1E2E24] dark:text-[#EDF2EC]">{label}</span>}
  </button>
);

// Effect 6: iOS-Style Animated Checkbox
export const IOSCheckbox: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-2.5 min-h-[44px] text-left cursor-pointer group"
  >
    <span
      className={`w-6 h-6 rounded-full flex items-center justify-center border transition-all duration-150 ${
        checked
          ? 'bg-[#304B3B] border-[#304B3B] dark:bg-[#73967B] dark:border-[#73967B] text-white scale-100'
          : 'border-[#73967B]/50 bg-white dark:bg-[#1E2B23] group-hover:border-[#304B3B]'
      }`}
    >
      {checked && (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 stroke-current fill-none" strokeWidth={2.4}>
          <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
    {label && (
      <span
        className={`text-sm font-medium transition-colors ${
          checked ? 'line-through text-[#586B5E] dark:text-[#A1B3A6]' : 'text-[#1E2E24] dark:text-[#EDF2EC]'
        }`}
      >
        {label}
      </span>
    )}
  </button>
);

// Effect 7: Shimmer Skeleton Card
export const ShimmerSkeleton: React.FC<{ className?: string }> = ({ className = 'h-48 w-full' }) => (
  <div className={`dk-shimmer rounded-2xl ${className}`} aria-hidden="true" />
);

// Effect 10: Progressive Unfold Primitives (CountUp, BarUnfold, LineDrawSVG)
export const CountUp: React.FC<{
  target: number;
  suffix?: string;
  decimals?: number;
  className?: string;
}> = ({ target, suffix = '', decimals = 0, className = '' }) => {
  const reduceMotion = useReducedMotion();
  const epoch = useContext(RebootEpoch);
  const [val, setVal] = useState(reduceMotion ? target : 0);
  const shown = useRef(reduceMotion ? target : 0);
  const lastEpoch = useRef(epoch);

  useEffect(() => {
    if (lastEpoch.current !== epoch) { lastEpoch.current = epoch; shown.current = 0; }
    if (reduceMotion) {
      shown.current = target;
      setVal(target);
      return;
    }
    // Counts up from 0 on mount (tab entry); later data only continues from the shown value.
    let raf = 0;
    const duration = 650;
    const from = shown.current;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      shown.current = from + (target - from) * eased;
      setVal(shown.current);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduceMotion, epoch]);

  return (
    <span className={`tabular-nums ${className}`}>
      {val.toFixed(decimals)}
      {suffix}
    </span>
  );
};

export const BarUnfold: React.FC<{
  percent: number;
  colorClass?: string;
  heightClass?: string;
  label?: string;
}> = ({ percent, colorClass = 'bg-[#73967B]', heightClass = 'h-2.5', label }) => {
  const reduceMotion = useReducedMotion();
  const epoch = useContext(RebootEpoch);
  const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;

  return (
    <div className="w-full">
      {label && <div className="text-xs font-medium text-[#586B5E] dark:text-[#A1B3A6] mb-1">{label}</div>}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 10) / 10}
        className={`w-full overflow-hidden rounded-full bg-[#DDE7D5]/70 dark:bg-[#24342B] ${heightClass}`}
      >
        <motion.div
          key={epoch}
          initial={reduceMotion ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.65, delay: reduceMotion ? 0 : 0.14, ease: [0.22, 1, 0.36, 1] }}
          style={{ width: `${clamped}%`, minWidth: clamped > 0 ? '4px' : '0px', transformOrigin: 'left center', transition: 'width 0.45s cubic-bezier(0.22,1,0.36,1)' }}
          className={`h-full rounded-full ${colorClass}`}
        />
      </div>
    </div>
  );
};

export const LineDrawSVG: React.FC<{
  points: number[];
  width?: number;
  height?: number;
  strokeColor?: string;
}> = ({ points, width = 320, height = 88, strokeColor = '#304B3B' }) => {
  const reduceMotion = useReducedMotion();
  const epoch = useContext(RebootEpoch);
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = Math.max(1, max - min);

  const coords = points.map((p, idx) => {
    const x = points.length <= 1 ? width / 2 : (idx / (points.length - 1)) * (width - 16) + 8;
    const y = height - 10 - ((p - min) / range) * (height - 20);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const d = coords.length ? `M ${coords.join(' L ')}` : '';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
      <motion.path
        key={epoch}
        d={d}
        fill="none"
        stroke={strokeColor}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.85, delay: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
};

// Confirmation Modal
export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, description, confirmLabel, cancelLabel, danger, onConfirm, onCancel }) => (
  <ModalShell open={open} onClose={onCancel} maxWidth="max-w-md" title={title}>
    <div className="p-6 space-y-5">
      <p className="text-sm leading-relaxed text-[#586B5E] dark:text-[#A1B3A6]">{description}</p>
      <div className="flex items-center justify-end gap-3">
        <LiquidButton variant="ghost" onClick={onCancel}>
          {cancelLabel}
        </LiquidButton>
        <LiquidButton variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </LiquidButton>
      </div>
    </div>
  </ModalShell>
);

// Toast Notification Stack
export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => (
  <div className="fixed top-4 right-4 z-[90] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
    <AnimatePresence>
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#304B3B] dark:text-[#83A88B] shrink-0" />
          ) : t.type === 'error' || t.type === 'warning' ? (
            <AlertCircle className="w-4 h-4 text-[#C65243] dark:text-[#E7B78A] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#73967B] shrink-0" />
          );
        return (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            className="pointer-events-auto glass-panel rounded-2xl px-4 py-3 flex items-start gap-3 shadow-lg"
          >
            <div className="mt-0.5">{icon}</div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">{t.title}</p>
              {t.description && <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6] mt-0.5">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss toast"
              className="text-[#586B5E] hover:text-[#1E2E24] dark:text-[#A1B3A6]"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        );
      })}
    </AnimatePresence>
  </div>
);
