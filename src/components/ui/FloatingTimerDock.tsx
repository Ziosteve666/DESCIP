import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BellRing, ChevronDown, ChevronUp, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { ActiveTimer, Language } from '../../types/domain';

interface FloatingTimerDockProps {
  timers: ActiveTimer[];
  lang: Language;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onReset: (id: string) => void;
  onCancel: (id: string) => void;
  onOpenRecipe?: (recipeId: string) => void;
}

export function computeRemainingSeconds(timer: ActiveTimer, nowMs = Date.now()): number {
  if (timer.status === 'completed') return 0;
  if (timer.status === 'paused' || timer.startedAt === null) {
    return Math.max(0, Math.round(timer.pausedRemainingSec));
  }
  const elapsed = (nowMs - timer.startedAt) / 1000;
  return Math.max(0, Math.ceil(timer.pausedRemainingSec - elapsed));
}

export const FloatingTimerDock: React.FC<FloatingTimerDockProps> = ({
  timers,
  lang,
  onPause,
  onResume,
  onReset,
  onCancel,
  onOpenRecipe,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (timers.length === 0) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, [timers.length]);

  if (timers.length === 0) return null;

  const runningCount = timers.filter((t) => t.status === 'running').length;
  const completedCount = timers.filter((t) => computeRemainingSeconds(t) === 0 || t.status === 'completed').length;

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-40 w-[calc(100vw-2rem)] max-w-xs">
      <div className="glass-panel rounded-3xl overflow-hidden shadow-xl border border-[#304B3B]/15 dark:border-[#DDE7D5]/15">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-[#304B3B] text-[#FAF8F2] dark:bg-[#24342B]"
        >
          <div className="flex items-center gap-2 min-w-0">
            {completedCount > 0 ? (
              <BellRing className="w-4 h-4 text-[#E7B78A] shrink-0" />
            ) : (
              <Timer className="w-4 h-4 text-[#DDE7D5] shrink-0" />
            )}
            <span className="text-xs font-semibold truncate">
              {lang === 'id' ? 'Timer Dapur' : 'Kitchen Timers'} ({timers.length})
              {runningCount > 0 ? ` · ${runningCount} ${lang === 'id' ? 'berjalan' : 'active'}` : ''}
            </span>
          </div>
          {expanded ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronUp className="w-4 h-4 shrink-0" />}
        </button>

        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="max-h-64 overflow-y-auto divide-y divide-[#304B3B]/10 dark:divide-[#DDE7D5]/10"
            >
              {timers.map((timer) => {
                const rem = computeRemainingSeconds(timer);
                const isDone = rem === 0 || timer.status === 'completed';
                const mins = Math.floor(rem / 60);
                const secs = rem % 60;
                const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                return (
                  <div key={timer.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div
                      onClick={() => onOpenRecipe && onOpenRecipe(timer.recipeId)}
                      className={`min-w-0 flex-1 ${onOpenRecipe ? 'cursor-pointer' : ''}`}
                    >
                      <p className="text-xs font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">{timer.label}</p>
                      <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate">{timer.recipeTitle}</p>
                    </div>
                    <span
                      className={`font-mono-tabular text-sm font-semibold px-2 py-0.5 rounded-lg ${
                        isDone
                          ? 'bg-[#E7B78A] text-[#304B3B]'
                          : 'bg-[#DDE7D5]/70 dark:bg-[#24342B] text-[#304B3B] dark:text-[#EDF2EC]'
                      }`}
                    >
                      {isDone ? (lang === 'id' ? 'Selesai' : 'Done') : formatted}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {!isDone &&
                        (timer.status === 'running' ? (
                          <button
                            type="button"
                            onClick={() => onPause(timer.id)}
                            aria-label="Pause timer"
                            className="p-1.5 rounded-lg hover:bg-[#DDE7D5] dark:hover:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]"
                          >
                            <Pause className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onResume(timer.id)}
                            aria-label="Resume timer"
                            className="p-1.5 rounded-lg hover:bg-[#DDE7D5] dark:hover:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => onReset(timer.id)}
                        aria-label="Reset timer"
                        className="p-1.5 rounded-lg hover:bg-[#DDE7D5] dark:hover:bg-[#24342B] text-[#586B5E] dark:text-[#A1B3A6]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancel(timer.id)}
                        aria-label="Cancel timer"
                        className="p-1.5 rounded-lg hover:bg-[#C65243]/15 text-[#C65243]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
