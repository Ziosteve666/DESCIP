import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export const SteamingPotAnimation: React.FC<{ size?: number }> = ({ size = 96 }) => (
  <svg width={size} height={size} viewBox="0 0 96 96" className="overflow-visible" aria-hidden="true">
    <path
      d="M32 32 C28 24, 36 18, 32 10"
      fill="none"
      stroke="#73967B"
      strokeWidth="2.5"
      strokeLinecap="round"
      className="animate-steam-1 opacity-70"
    />
    <path
      d="M48 30 C44 20, 52 14, 48 6"
      fill="none"
      stroke="#E7B78A"
      strokeWidth="2.8"
      strokeLinecap="round"
      className="animate-steam-2 opacity-80"
    />
    <path
      d="M64 32 C60 24, 68 18, 64 10"
      fill="none"
      stroke="#73967B"
      strokeWidth="2.5"
      strokeLinecap="round"
      className="animate-steam-3 opacity-70"
    />
    <circle cx="38" cy="44" r="3" fill="#E7B78A" className="animate-bubble" />
    <circle cx="54" cy="42" r="2.5" fill="#FAF8F2" className="animate-bubble" />
    <path d="M14 48 C10 48, 10 58, 16 58" fill="none" stroke="#304B3B" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M82 48 C86 48, 86 58, 80 58" fill="none" stroke="#304B3B" strokeWidth="3.5" strokeLinecap="round" />
    <rect x="18" y="42" width="60" height="36" rx="14" fill="#304B3B" />
    <rect x="22" y="46" width="52" height="8" rx="4" fill="#73967B" />
    <path d="M24 60 Q48 66 72 60" fill="none" stroke="#DDE7D5" strokeWidth="2" strokeOpacity="0.35" strokeLinecap="round" />
    <line x1="60" y1="22" x2="50" y2="48" stroke="#E7B78A" strokeWidth="4.5" strokeLinecap="round" />
  </svg>
);

export const FryingPanAnimation: React.FC<{ size?: number }> = ({ size = 96 }) => (
  <svg width={size} height={size} viewBox="0 0 96 96" className="overflow-visible" aria-hidden="true">
    <g className="animate-sizzle">
      <rect x="64" y="54" width="24" height="7" rx="3.5" fill="#8E5331" />
      <ellipse cx="42" cy="58" rx="28" ry="12" fill="#304B3B" />
      <ellipse cx="42" cy="54" rx="25" ry="9" fill="#586B5E" />
      <circle cx="34" cy="53" r="6" fill="#E7B78A" />
      <circle cx="48" cy="54" r="5" fill="#D87A65" />
      <circle cx="42" cy="50" r="3" fill="#73967B" />
    </g>
    <circle cx="30" cy="36" r="2.2" fill="#E7B78A" className="animate-steam-1" />
    <circle cx="46" cy="32" r="2" fill="#D87A65" className="animate-steam-2" />
    <circle cx="56" cy="38" r="2" fill="#E7B78A" className="animate-steam-3" />
  </svg>
);

export const ChoppingAnimation: React.FC<{ size?: number }> = ({ size = 96 }) => {
  const reduceMotion = useReducedMotion();
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" className="overflow-visible" aria-hidden="true">
      {/* Wooden Cutting Board */}
      <rect x="14" y="56" width="68" height="22" rx="7" fill="#D9B282" />
      <rect x="18" y="60" width="60" height="14" rx="4" fill="#E7C69C" />
      {/* Chopped Herb & Carrot Pieces */}
      <circle cx="32" cy="66" r="4" fill="#EB8744" />
      <circle cx="42" cy="68" r="3.5" fill="#73967B" />
      <circle cx="52" cy="65" r="3.5" fill="#DF644F" />
      {/* Animated Chef Knife */}
      <motion.g
        animate={reduceMotion ? {} : { rotate: [-6, 4, -6], y: [0, 4, 0] }}
        transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '64px 44px' }}
      >
        <path d="M28 42 C34 32, 54 30, 62 34 L62 46 L28 46 Z" fill="#E5ECE7" stroke="#586B5E" strokeWidth="1.5" />
        <rect x="62" y="34" width="18" height="7" rx="3" fill="#304B3B" />
      </motion.g>
    </svg>
  );
};

export const RadialCookingTimer: React.FC<{
  remainingSec: number;
  totalSec: number;
  status: 'running' | 'paused' | 'completed';
  size?: number;
}> = ({ remainingSec, totalSec, status, size = 104 }) => {
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const offset = circumference * (1 - progress);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const display = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-[#DDE7D5] dark:text-[#24342B]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={status === 'completed' ? '#E7B78A' : '#304B3B'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300 dark:stroke-[#83A88B]"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono-tabular text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
          {display}
        </span>
        <span className="text-[10px] font-medium text-[#586B5E] dark:text-[#A1B3A6]">
          {status === 'completed' ? 'Done' : status === 'paused' ? 'Paused' : 'Active'}
        </span>
      </div>
    </div>
  );
};

export const CompletionCelebrationBurst: React.FC = () => {
  const reduceMotion = useReducedMotion();
  const petals = [
    { x: -60, y: -48, color: '#73967B', r: 12 },
    { x: 64, y: -52, color: '#E7B78A', r: 10 },
    { x: -78, y: 12, color: '#DDE7D5', r: 9 },
    { x: 76, y: 18, color: '#73967B', r: 11 },
    { x: -34, y: -74, color: '#E7B78A', r: 8 },
    { x: 38, y: -72, color: '#304B3B', r: 9 },
  ];

  return (
    <div className="relative flex items-center justify-center w-36 h-36 mx-auto">
      {!reduceMotion &&
        petals.map((p, idx) => (
          <motion.span
            key={idx}
            initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
            animate={{ opacity: [0, 1, 0], x: p.x, y: p.y, scale: [0.5, 1.15, 0.8] }}
            transition={{ duration: 1.5, repeat: Infinity, repeatDelay: 1.1, delay: idx * 0.08 }}
            className="absolute rounded-full"
            style={{ width: p.r, height: p.r, backgroundColor: p.color }}
          />
        ))}
      <motion.div
        initial={reduceMotion ? false : { scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 280, damping: 18 }}
        className="w-24 h-24 rounded-full bg-[#DDE7D5] dark:bg-[#24342B] flex items-center justify-center shadow-lg border-2 border-[#73967B]"
      >
        <svg viewBox="0 0 48 48" className="w-12 h-12 text-[#304B3B] dark:text-[#DDE7D5]">
          <path
            d="M12 24L20 32L36 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </motion.div>
    </div>
  );
};

/**
 * Gentle Web Audio kitchen timer bell chime (fails silently if audio context blocked).
 */
export function playGentleTimerChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 warm kitchen bell triad
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.14;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.7);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Graceful silent fallback when audio isn't permitted
  }
}
