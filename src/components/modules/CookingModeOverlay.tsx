import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  ListChecks,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Settings2,
  Sun,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatUnitLabel } from '../../data/ingredients';
import { tDict } from '../../i18n/translations';
import { ActiveTimer, Language, Recipe } from '../../types/domain';
import {
  buildStepSpeech,
  completedCount,
  conditionalExtraSec,
  CookingProgress,
  DEFAULT_VOICE_PREFS,
  donenessDisplay,
  durationLabel,
  finishLast,
  formatClock,
  goNext,
  goPrev,
  heatLabel,
  jumpTo,
  newProgress,
  pickVoice,
  progressPercent,
  sanitizeProgress,
  sanitizeVoicePrefs,
  SPEECH_RATES,
  splitInstruction,
  stepIngredientIndexes,
  stepTimerPlan,
  togglePrep,
  VoiceLike,
  VoicePrefs,
  voicesFor,
} from '../../services/cookingSession';
import { StorageAdapter } from '../../services/storageAdapter';
import { ChoppingAnimation, FryingPanAnimation, SteamingPotAnimation } from '../ui/CulinaryAnimations';
import { computeRemainingSeconds } from '../ui/FloatingTimerDock';
import { RecipeImage } from '../ui/IngredientIllustration';
import { IOSCheckbox, LiquidButton, ModalShell } from '../ui/MotionPrimitives';

interface CookingModeOverlayProps {
  recipe: Recipe | null;
  servings: number;
  lang: Language;
  timers: ActiveTimer[];
  /** QA07-R02: per-user persistence of the session and the voice preferences. */
  userId?: string;
  onClose: () => void;
  onStartStepTimer: (recipe: Recipe, stepIndex: number, label: string, durationSec: number) => void;
  onPauseTimer: (id: string) => void;
  onResumeTimer: (id: string) => void;
  onResetTimer: (id: string) => void;
  onCancelTimer: (id: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string) => void;
  /** Opens the existing Cooksnap composer for this recipe (nothing is uploaded automatically). */
  onShareCooksnap?: (recipe: Recipe) => void;
}

const synth = (): SpeechSynthesis | null =>
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

const readViewport = () => ({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? window.innerHeight : 800,
});

/** The smallest a display part may get before the step body falls back to its own internal scroll. */
const MIN_PART_CHARS = 80;

export const CookingModeOverlay: React.FC<CookingModeOverlayProps> = ({
  recipe,
  servings,
  lang,
  timers,
  userId,
  onClose,
  onStartStepTimer,
  onPauseTimer,
  onResumeTimer,
  onResetTimer,
  onCancelTimer,
  onToast,
  onShareCooksnap,
}) => {
  const t = tDict(lang);
  const isId = lang === 'id';
  const reduceMotion = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const stepRowRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [progress, setProgress] = useState<CookingProgress | null>(null);
  const [resumeOffer, setResumeOffer] = useState<CookingProgress | null>(null);
  const [customMinutes, setCustomMinutes] = useState(0);
  const [customSeconds, setCustomSeconds] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [focus, setFocus] = useState(false);
  const [showAllIngredients, setShowAllIngredients] = useState(false);
  const [ingredientsOpen, setIngredientsOpen] = useState(false);
  const [finishedOpen, setFinishedOpen] = useState(false);
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);
  // QA07-R03: voice is a Focus Mode session switch. It always starts off and is never restored from storage.
  const [soundOn, setSoundOn] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftPrefs, setDraftPrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);
  const [voices, setVoices] = useState<VoiceLike[]>([]);
  const [viewport, setViewport] = useState(readViewport);
  const [stepsOverflow, setStepsOverflow] = useState(false);
  const [listMore, setListMore] = useState(false);
  const [partIndex, setPartIndex] = useState(0);
  const [fit, setFit] = useState<{ key: string; max: number }>({ key: '', max: Infinity });
  const [, setTick] = useState(0);

  const total = recipe?.steps.length ?? 0;

  // ------------------------------------------------------------ session start / resume
  useEffect(() => {
    if (!recipe) { setProgress(null); setResumeOffer(null); return; }
    const saved = userId ? sanitizeProgress(StorageAdapter.getUserCookingSession(userId)) : null;
    const fresh = newProgress(recipe.id, servings);
    if (saved && saved.recipeId === recipe.id && (saved.completed.length > 0 || saved.stepIndex > 0 || saved.prep.length > 0)) {
      setResumeOffer(saved);
      setProgress(fresh);
    } else {
      setResumeOffer(null);
      setProgress(fresh);
    }
    setFinishedOpen(false);
    setShowAllIngredients(false);
    setIngredientsOpen(false);
    setFocus(false);
    setSoundOn(false);
    // Only a recipe change restarts the session; servings changes are carried into the saved state below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe?.id, userId]);

  useEffect(() => {
    if (!userId) return;
    setVoicePrefs(sanitizeVoicePrefs(StorageAdapter.getUserVoicePrefs(userId)));
  }, [userId]);

  // Persist the session (this user only) whenever it changes; the resume offer is never overwritten.
  useEffect(() => {
    if (!userId || !progress || resumeOffer) return;
    StorageAdapter.saveUserCookingSession(userId, progress);
  }, [userId, progress, resumeOffer]);

  // ------------------------------------------------------------ voices (loaded asynchronously)
  useEffect(() => {
    const s = synth();
    if (!s || !recipe) return;
    const load = () => setVoices(s.getVoices().map((v) => ({ voiceURI: v.voiceURI, name: v.name, lang: v.lang, default: v.default })));
    load();
    s.addEventListener?.('voiceschanged', load);
    return () => s.removeEventListener?.('voiceschanged', load);
  }, [recipe]);

  // Leaving Cooking Mode stops every utterance; timers are untouched.
  useEffect(() => {
    if (!recipe) return;
    return () => { synth()?.cancel(); };
  }, [recipe]);

  // Clock tick for the timer display (the remaining time is computed from wall-clock time).
  useEffect(() => {
    if (!recipe) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [recipe]);

  // QA07-R03: the layout follows the viewport (portrait, landscape, keyboard, browser bars).
  useEffect(() => {
    if (!recipe) return;
    const onResize = () => setViewport(readViewport());
    onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); };
  }, [recipe]);

  // Wake Lock API integration (unchanged behaviour)
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    if (wakeLockActive && 'wakeLock' in navigator) {
      (navigator as unknown as { wakeLock: { request: (type: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock
        .request('screen')
        .then((s) => { sentinel = s; })
        .catch(() => { setWakeLockActive(false); });
    }
    return () => { if (sentinel) sentinel.release().catch(() => undefined); };
  }, [wakeLockActive]);

  const stepIndex = progress?.stepIndex ?? 0;
  const currentStep = recipe?.steps[stepIndex];
  const plan = useMemo(() => (currentStep ? stepTimerPlan(currentStep, lang) : null), [currentStep, lang]);
  const isDesktop = viewport.w >= 1024;
  const compact = viewport.h < 700;

  // The manual timer input starts from the step's own duration; with none it stays empty (never 5 minutes).
  useEffect(() => {
    const sec = plan?.recommendedSec ?? 0;
    setCustomMinutes(Math.floor(sec / 60));
    setCustomSeconds(sec % 60);
  }, [plan?.recommendedSec, stepIndex, recipe?.id]);

  // Keep the active step indicator in view.
  useEffect(() => {
    const row = stepRowRef.current;
    const el = row?.querySelector<HTMLElement>(`[data-step="${stepIndex}"]`);
    el?.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
  }, [stepIndex, focus, reduceMotion]);

  // "Geser untuk melihat semua langkah" only when the indicator row really overflows.
  useEffect(() => {
    const row = stepRowRef.current;
    if (!row) return;
    const check = () => setStepsOverflow(row.scrollWidth > row.clientWidth + 1);
    check();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(row);
    return () => ro?.disconnect();
  }, [recipe?.id, focus, viewport.w, total, progress === null]);

  // Long instructions: first the responsive type and spacing, then whole-sentence parts only if the step still does not fit.
  const instructionText = currentStep ? (isId ? currentStep.instructionId : currentStep.instructionEn) : '';
  const fitKey = `${recipe?.id ?? ''}|${stepIndex}|${focus ? 'f' : 's'}|${viewport.w}x${viewport.h}|${lang}|${resumeOffer ? 'r' : ''}`;
  const maxChars = fit.key === fitKey ? fit.max : Infinity;
  const parts = useMemo(() => splitInstruction(instructionText, maxChars), [instructionText, maxChars]);
  const partCount = Math.max(1, parts.length);
  const safePart = Math.min(partIndex, partCount - 1);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || !instructionText) return;
    if (el.scrollHeight <= el.clientHeight + 2) return;
    const longest = Math.max(...parts.map((p) => p.length));
    const next = Math.floor(longest * 0.65);
    if (next >= MIN_PART_CHARS && next < longest && next < maxChars) setFit({ key: fitKey, max: next });
  });

  // A new step (or a new split) always starts at its first part.
  useEffect(() => { setPartIndex(0); }, [stepIndex, recipe?.id, partCount]);

  // ------------------------------------------------------------ speech (Focus Mode only)
  const speechLang: 'id' | 'en' = voicePrefs.lang === 'auto' ? lang : voicePrefs.lang;
  const noIndonesianVoice = 'Suara bahasa Indonesia belum tersedia di perangkat ini. Gunakan panduan teks atau pilih suara lain.';
  const noEnglishVoice = 'No English voice is available on this device. Use the text guide or pick another voice.';

  const stopSpeech = useCallback(() => { synth()?.cancel(); }, []);

  const speak = useCallback((text: string, prefs: VoicePrefs = voicePrefs) => {
    const s = synth();
    if (!s || !text) return false;
    const sl: 'id' | 'en' = prefs.lang === 'auto' ? lang : prefs.lang;
    const voice = pickVoice(voices, sl, prefs.voiceURI);
    s.cancel(); // never stack voices
    if (!voice && voices.length > 0) {
      // Never fall back silently to a voice of another language.
      onToast('info', sl === 'id' ? noIndonesianVoice : noEnglishVoice);
      return false;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = voice?.lang ?? (sl === 'id' ? 'id-ID' : 'en-US');
    const native = s.getVoices().find((v) => v.voiceURI === voice?.voiceURI);
    if (native) utter.voice = native;
    utter.rate = prefs.rate;
    s.speak(utter);
    return true;
  }, [voicePrefs, voices, lang, onToast]);

  const readStep = useCallback((idx: number, prefs: VoicePrefs = voicePrefs) => {
    if (!recipe) return false;
    const sl: 'id' | 'en' = prefs.lang === 'auto' ? lang : prefs.lang;
    return speak(buildStepSpeech(recipe, idx, servings, sl, (u) => formatUnitLabel(u, sl)), prefs);
  }, [recipe, servings, lang, speak, voicePrefs]);

  /** Moving to a step: the old reading always stops; the target step is read only in Focus Mode with voice on. */
  const guideOnEnter = (idx: number) => {
    stopSpeech();
    if (focus && soundOn) readStep(idx);
  };

  /** Saved voice preferences keep language, voice and rate only; they never switch the voice on. */
  const saveVoicePrefs = (next: VoicePrefs) => {
    const stored = { ...next, enabled: false };
    setVoicePrefs(stored);
    if (userId) StorageAdapter.saveUserVoicePrefs(userId, stored);
  };

  const toggleSound = () => {
    if (soundOn) {
      stopSpeech(); // stops at once and empties the queue
      setSoundOn(false);
      return;
    }
    if (!synth()) {
      onToast('info', isId ? 'Browser ini tidak mendukung pembacaan suara.' : 'This browser cannot read text aloud.');
      return;
    }
    if (!pickVoice(voices, speechLang, voicePrefs.voiceURI) && voices.length > 0) {
      onToast('info', speechLang === 'id' ? noIndonesianVoice : noEnglishVoice);
      return;
    }
    setSoundOn(true);
    readStep(stepIndex);
  };

  // Spoken notice when a timer of this recipe finishes (Focus Mode with voice on only; the chime is unchanged).
  const prevStatus = useRef<Record<string, ActiveTimer['status']>>({});
  useEffect(() => {
    if (!recipe) return;
    for (const tm of timers) {
      if (tm.recipeId !== recipe.id) continue;
      const before = prevStatus.current[tm.id];
      if (before && before !== 'completed' && tm.status === 'completed' && focus && soundOn) {
        const st = recipe.steps[tm.stepIndex];
        const done = st ? (speechLang === 'id' ? st.donenessId : st.donenessEn) : undefined;
        speak(speechLang === 'id'
          ? `Timer langkah ${tm.stepIndex + 1} selesai.${done ? ` Tanda matang: ${done}.` : ''}`
          : `Step ${tm.stepIndex + 1} timer finished.${done ? ` Doneness: ${done}.` : ''}`);
      }
      prevStatus.current[tm.id] = tm.status;
    }
  }, [timers, recipe, focus, soundOn, speechLang, speak]);

  // ------------------------------------------------------------ focus mode (fullscreen when allowed)
  const enterFocus = () => {
    stopSpeech();
    setSoundOn(false); // entering Focus Mode never starts reading
    setIngredientsOpen(false);
    setFocus(true);
    // The whole page goes fullscreen when the browser allows it; otherwise the overlay fills the viewport.
    const el = typeof document !== 'undefined' ? document.documentElement : null;
    if (el?.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => undefined);
  };
  const exitFocus = () => {
    stopSpeech();
    setSoundOn(false); // re-entering Focus Mode starts silent again
    setSettingsOpen(false);
    setIngredientsOpen(false);
    setFocus(false);
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  };
  // Leaving Cooking Mode also leaves fullscreen.
  useEffect(() => () => {
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }, []);

  // "More ingredients below" hint for the internally scrolling list.
  const updateListMore = useCallback(() => {
    const el = listRef.current;
    setListMore(!!el && el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, []);
  useEffect(() => {
    updateListMore();
    const el = listRef.current;
    const ro = el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateListMore) : null;
    if (el) ro?.observe(el);
    return () => ro?.disconnect();
  }, [updateListMore, ingredientsOpen, focus, isDesktop, stepIndex, showAllIngredients, viewport.h, recipe?.id, progress === null]);

  if (!recipe || !currentStep || !progress) return null;

  // ------------------------------------------------------------ navigation
  const lastPart = safePart >= partCount - 1;
  const handleNext = () => {
    if (!lastPart) { setPartIndex(safePart + 1); return; } // a step is never marked done before all its parts were shown
    const next = goNext(progress, total);
    setProgress(next);
    guideOnEnter(next.stepIndex);
  };
  const handlePrev = () => {
    if (safePart > 0) { setPartIndex(safePart - 1); return; }
    const next = goPrev(progress, total);
    setProgress(next);
    guideOnEnter(next.stepIndex);
  };
  const handleJump = (idx: number) => {
    const next = jumpTo(progress, idx, total);
    setProgress(next);
    guideOnEnter(next.stepIndex);
  };
  const handleFinish = () => {
    setProgress(finishLast(progress, total));
    stopSpeech();
    setFinishedOpen(true);
  };
  const handleExit = () => {
    stopSpeech();
    setSoundOn(false);
    if (focus) exitFocus();
    onClose();
  };
  const closeCompleted = (share: boolean) => {
    setFinishedOpen(false);
    stopSpeech();
    setSoundOn(false);
    if (focus) exitFocus();
    if (userId) StorageAdapter.clearUserCookingSession(userId);
    if (share && onShareCooksnap) onShareCooksnap(recipe);
    onClose();
  };

  const title = isId ? recipe.titleId : recipe.titleEn;
  const factor = servings / Math.max(1, recipe.servings);
  const stepTimer = timers.find((tm) => tm.recipeId === recipe.id && tm.stepIndex === stepIndex);
  const otherTimers = timers.filter((tm) => tm.recipeId === recipe.id && tm.stepIndex !== stepIndex && tm.status !== 'completed');
  const doneCount = completedCount(progress, total);
  const pct = progressPercent(progress, total);
  const isLast = stepIndex >= total - 1;
  const doneSet = new Set(progress.completed);
  const refs = stepIngredientIndexes(recipe, stepIndex);
  const heat = currentStep.heat && currentStep.heat !== 'off' ? heatLabel(currentStep.heat, lang) : null;
  const rangeText = plan?.rangeSec ? durationLabel(plan.rangeSec, lang) : null;
  const stepTitle = isId ? currentStep.titleId : currentStep.titleEn;
  const instructionPart = parts[safePart] ?? instructionText;
  const done = donenessDisplay(isId ? currentStep.donenessId : currentStep.donenessEn, currentStep.internalTempC);
  const doneness = done.doneness;
  const extraSec = conditionalExtraSec(instructionText, isId ? 'id' : 'en');
  const remaining = stepTimer ? computeRemainingSeconds(stepTimer) : 0;
  const timerDone = !!stepTimer && (stepTimer.status === 'completed' || remaining === 0);
  const customTotal = customMinutes * 60 + customSeconds;
  const ingredientCount = recipe.ingredients.length;

  const startTimer = (sec: number) => {
    if (!(sec > 0)) return;
    onStartStepTimer(recipe, stepIndex, `${t.cooking.step} ${stepIndex + 1}: ${stepTitle}`, Math.round(sec));
  };

  const qtyText = (idx: number) => {
    const ing = recipe.ingredients[idx];
    const q = Math.round(ing.quantity * factor * 10) / 10;
    return `${q} ${formatUnitLabel(ing.unit, lang)}`;
  };

  // ------------------------------------------------------------ shared pieces (theme tokens; light and dark follow the app)
  const chipBtn = 'min-h-[44px] px-3 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7B78A]';
  const neutralBtn = `${chipBtn} bg-white dark:bg-[#1E2B23] text-[#304B3B] dark:text-[#DDE7D5] border-[#304B3B]/15 dark:border-[#DDE7D5]/15`;

  const ingredientRow = (idx: number) => {
    const ing = recipe.ingredients[idx];
    return (
      <div key={idx} className="py-1 flex items-center justify-between gap-2 px-2 rounded-xl">
        <IOSCheckbox
          checked={progress.prep.includes(idx)}
          onChange={(val) => setProgress((p) => (p ? togglePrep(p, idx, val) : p))}
          label={isId ? ing.nameId : ing.nameEn}
        />
        <span className="font-mono-tabular text-xs font-semibold shrink-0 text-[#304B3B] dark:text-[#E7B78A]">{qtyText(idx)}</span>
      </div>
    );
  };

  const wakeButton = (
    <button
      type="button"
      onClick={() => {
        setWakeLockActive((w) => !w);
        onToast('info', !wakeLockActive ? (isId ? 'Layar dijaga tetap menyala' : 'Screen wake lock enabled') : (isId ? 'Wake lock dimatikan' : 'Wake lock off'));
      }}
      aria-pressed={wakeLockActive}
      aria-label={t.cooking.wakeLock}
      className={`${chipBtn} ${wakeLockActive ? 'bg-[#304B3B] text-[#FAF8F2] border-[#304B3B] dark:bg-[#83A88B] dark:text-[#111914] dark:border-[#83A88B]' : 'bg-white dark:bg-[#1E2B23] text-[#304B3B] dark:text-[#DDE7D5] border-[#304B3B]/15 dark:border-[#DDE7D5]/15'}`}
    >
      <Sun className="w-4 h-4" />
      <span className="hidden xl:inline">{t.cooking.wakeLock}</span>
    </button>
  );

  const soundButton = (
    <button type="button" onClick={toggleSound} aria-pressed={soundOn} className={neutralBtn}>
      {soundOn ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      <span className="hidden sm:inline">{soundOn ? (isId ? 'Matikan Suara' : 'Mute Voice') : (isId ? 'Aktifkan Suara' : 'Turn On Voice')}</span>
    </button>
  );

  const repeatButton = soundOn ? (
    <button type="button" onClick={() => readStep(stepIndex)} className={neutralBtn}>
      <Repeat className="w-4 h-4" />
      <span>{isId ? 'Ulangi Langkah' : 'Repeat Step'}</span>
    </button>
  ) : null;

  const ingredientsButton = (
    <button
      type="button"
      onClick={() => setIngredientsOpen((v) => !v)}
      aria-expanded={ingredientsOpen}
      className={neutralBtn}
    >
      <ListChecks className="w-4 h-4" />
      {isId ? `Lihat Bahan Resep (${ingredientCount})` : `View Recipe Ingredients (${ingredientCount})`}
    </button>
  );

  const stepIndicators = (
    <div className="shrink-0 w-full">
      <div
        ref={stepRowRef}
        role="tablist"
        aria-label={isId ? 'Daftar langkah' : 'Steps'}
        className="flex items-center gap-2 overflow-x-auto pb-1 scroll-px-4 snap-x"
        style={{ scrollbarWidth: 'thin' }}
      >
        {recipe.steps.map((s, idx) => {
          const active = idx === stepIndex;
          const isDone = doneSet.has(idx);
          const cls = active
            ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#83A88B] dark:text-[#111914]'
            : isDone
            ? 'bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]'
            : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15';
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              data-step={idx}
              aria-selected={active}
              aria-current={active ? 'step' : undefined}
              aria-label={`${t.cooking.step} ${idx + 1}${isDone ? (isId ? ', selesai' : ', done') : ''}`}
              onClick={() => handleJump(idx)}
              className={`snap-center shrink-0 ${focus ? 'w-12 h-12 text-base' : 'w-11 h-11 text-sm'} rounded-full font-semibold font-mono-tabular inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7B78A] ${cls}`}
            >
              {isDone && !active ? <Check className="w-4 h-4" /> : idx + 1}
            </button>
          );
        })}
      </div>
      {stepsOverflow && (
        <p className="mt-0.5 text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
          {isId ? `Geser untuk melihat semua ${total} langkah` : `Scroll to see all ${total} steps`}
        </p>
      )}
    </div>
  );

  const metaChips = (heat || rangeText) ? (
    <div className="flex flex-wrap items-center gap-2">
      {heat && (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl font-semibold bg-[#E7B78A]/30 text-[#304B3B] dark:bg-[#E7B78A]/15 dark:text-[#F3D9BF] ${focus ? 'text-sm' : 'text-xs'}`}>
          <Flame className="w-3.5 h-3.5" /> {heat.charAt(0).toUpperCase() + heat.slice(1)}
        </span>
      )}
      {rangeText && (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl font-semibold font-mono-tabular bg-[#DDE7D5] text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5] ${focus ? 'text-sm' : 'text-xs'}`}>
          <Clock className="w-3.5 h-3.5" /> {plan?.source === 'estimate' ? (isId ? 'Perkiraan ' : 'About ') : ''}{rangeText}
        </span>
      )}
    </div>
  ) : null;

  // Doneness and core temperature, shown once each (the temperature only when the doneness text does not already give it).
  const donenessLine = (doneness || done.showTemp) ? (
    <p className={`leading-relaxed text-[#586B5E] dark:text-[#A1B3A6] ${focus ? 'text-base sm:text-lg' : 'text-sm'}`}>
      {doneness && (<><span className="font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isId ? 'Tanda matang' : 'Doneness'}:</span> {doneness}</>)}
      {doneness && done.showTemp ? ' · ' : ''}
      {done.showTemp ? (<><span className="font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isId ? 'Suhu inti' : 'Core temperature'}:</span> {currentStep.internalTempC}°C</>) : null}
    </p>
  ) : null;

  const clockSize = focus ? 'clamp(44px, 5vh + 3vw, 104px)' : 'clamp(32px, 3vh + 1.5vw, 48px)';
  const timerPanel = (
    <div className={`shrink-0 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 ${focus ? 'p-4 sm:p-5 space-y-3' : 'p-3 sm:p-4 space-y-2.5'}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Timer className="w-4 h-4 text-[#304B3B] dark:text-[#E7B78A]" />
        <span className="text-[#304B3B] dark:text-[#DDE7D5]">{isId ? 'Timer Langkah Ini' : 'Step Timer'}</span>
        {plan?.recommendedSec ? (
          <span className="ml-auto text-xs font-medium text-[#586B5E] dark:text-[#A1B3A6]">
            {isId ? 'Rekomendasi' : 'Suggested'} {durationLabel(plan.recommendedSec, lang)}
          </span>
        ) : null}
      </div>

      {stepTimer ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div aria-live="polite">
            <p className="font-mono-tabular font-semibold tracking-tight leading-none text-[#1E2E24] dark:text-[#EDF2EC]" style={{ fontSize: clockSize }}>
              {formatClock(remaining)}
            </p>
            {timerDone && (
              <p className="mt-1 text-sm font-semibold text-[#304B3B] dark:text-[#E7B78A]">
                {isId ? 'Timer selesai.' : 'Timer finished.'} {doneness ? `${isId ? 'Periksa tanda matang' : 'Check doneness'}: ${doneness}` : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!timerDone && stepTimer.status === 'running' && (
              <LiquidButton variant="secondary" size={focus ? 'lg' : 'md'} onClick={() => onPauseTimer(stepTimer.id)}>
                <Pause className="w-4 h-4" /> {isId ? 'Jeda' : 'Pause'}
              </LiquidButton>
            )}
            {!timerDone && stepTimer.status === 'paused' && (
              <LiquidButton variant="primary" size={focus ? 'lg' : 'md'} onClick={() => onResumeTimer(stepTimer.id)}>
                <Play className="w-4 h-4" /> {isId ? 'Lanjutkan' : 'Resume'}
              </LiquidButton>
            )}
            <LiquidButton variant="ghost" size={focus ? 'lg' : 'md'} onClick={() => onResetTimer(stepTimer.id)}>
              <RotateCcw className="w-4 h-4" /> {t.common.reset}
            </LiquidButton>
            <button
              type="button"
              onClick={() => onCancelTimer(stepTimer.id)}
              aria-label={isId ? 'Hapus timer' : 'Remove timer'}
              className="min-w-[44px] min-h-[44px] rounded-2xl inline-flex items-center justify-center text-[#586B5E] dark:text-[#A1B3A6] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            {focus && (
              <p className="font-mono-tabular font-semibold tracking-tight leading-none text-[#1E2E24] dark:text-[#EDF2EC] mr-2" style={{ fontSize: clockSize }} aria-hidden="true">
                {formatClock(customTotal)}
              </p>
            )}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Menit' : 'Minutes'}</span>
              <input
                type="number" min={0} max={600} value={customMinutes}
                onChange={(e) => setCustomMinutes(Math.max(0, Math.min(600, Math.trunc(Number(e.target.value)) || 0)))}
                className="w-20 min-h-[44px] px-2.5 rounded-xl text-base font-mono-tabular text-center border bg-white dark:bg-[#18231C] border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-[#1E2E24] dark:text-[#EDF2EC]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Detik' : 'Seconds'}</span>
              <input
                type="number" min={0} max={59} value={customSeconds}
                onChange={(e) => setCustomSeconds(Math.max(0, Math.min(59, Math.trunc(Number(e.target.value)) || 0)))}
                className="w-20 min-h-[44px] px-2.5 rounded-xl text-base font-mono-tabular text-center border bg-white dark:bg-[#18231C] border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-[#1E2E24] dark:text-[#EDF2EC]"
              />
            </label>
            <LiquidButton variant="peach" size={focus ? 'lg' : 'md'} disabled={customTotal <= 0} onClick={() => startTimer(customTotal)}>
              <Play className="w-4 h-4" /> {isId ? 'Mulai Timer' : 'Start Timer'}
            </LiquidButton>
          </div>
          {!plan?.recommendedSec && !extraSec && (
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
              {plan?.ambiguous
                ? (isId ? 'Langkah ini menyebut beberapa durasi. Atur timer sesuai bagian yang sedang dikerjakan.' : 'This step names several times. Set the timer for the part you are doing.')
                : (isId ? 'Durasi langkah ini tidak tercantum. Atur timer secara manual bila perlu.' : 'No time is given for this step. Set a timer manually if needed.')}
            </p>
          )}
          {(extraSec || (!compact && (plan?.presets ?? []).length > 0)) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {extraSec ? (
                <button
                  type="button"
                  onClick={() => { setCustomMinutes(Math.floor(extraSec / 60)); setCustomSeconds(extraSec % 60); }}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-[#E7B78A]/30 text-[#304B3B] dark:bg-[#E7B78A]/15 dark:text-[#F3D9BF]"
                >
                  {isId ? 'Timer tambahan jika belum matang' : 'Extra timer if not done yet'} · <span className="font-mono-tabular">{durationLabel(extraSec, lang)}</span>
                </button>
              ) : null}
              {!compact && (plan?.presets ?? []).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => { setCustomMinutes(Math.floor(sec / 60)); setCustomSeconds(sec % 60); }}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold font-mono-tabular bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/15 text-[#586B5E] dark:text-[#A1B3A6] hover:border-[#73967B]"
                >
                  {durationLabel(sec, lang)}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {otherTimers.length > 0 && (
        <div className="pt-2 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/12 flex flex-wrap gap-2">
          {otherTimers.map((tm) => (
            <button
              key={tm.id}
              type="button"
              onClick={() => handleJump(tm.stepIndex)}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 bg-[#DDE7D5]/70 text-[#304B3B] dark:bg-[#24342B] dark:text-[#DDE7D5]"
            >
              <Timer className="w-3.5 h-3.5" /> {t.cooking.step} {tm.stepIndex + 1} · <span className="font-mono-tabular">{formatClock(computeRemainingSeconds(tm))}</span>
              {tm.status === 'paused' ? ` (${isId ? 'dijeda' : 'paused'})` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  /** One checklist for every place it is shown; only the list itself scrolls, the heading and count stay. */
  const ingredientPanel = (opts: { scroll: boolean }) => {
    const all = recipe.ingredients.map((_, i) => i);
    const list = (idxs: number[]) => <div className="divide-y divide-[#304B3B]/8 dark:divide-[#DDE7D5]/10">{idxs.map((i) => ingredientRow(i))}</div>;
    return (
      <div className={`flex flex-col gap-2 ${opts.scroll ? 'h-full min-h-0' : ''}`}>
        <div className="shrink-0 flex items-center justify-between gap-2">
          <h4 className="font-display text-lg font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
            {refs ? (isId ? 'Bahan Langkah Ini' : 'Ingredients for This Step') : (isId ? 'Bahan Resep' : 'Recipe Ingredients')}
          </h4>
          <span className="text-[11px] font-mono-tabular font-semibold text-[#304B3B] dark:text-[#DDE7D5]" aria-label={isId ? 'Bahan disiapkan' : 'Ingredients ready'}>
            {progress.prep.length}/{ingredientCount}
          </span>
        </div>
        {!refs && (
          <p className="shrink-0 text-xs text-[#586B5E] dark:text-[#A1B3A6]">
            {isId ? 'Semua bahan yang diperlukan untuk resep ini.' : 'Every ingredient this recipe needs.'}
          </p>
        )}
        <div
          ref={listRef}
          onScroll={updateListMore}
          className={opts.scroll ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 pb-3' : 'max-h-[60dvh] overflow-y-auto overscroll-contain pr-1 pb-3'}
          style={{ scrollbarWidth: 'thin' }}
          tabIndex={0}
          aria-label={isId ? 'Daftar bahan' : 'Ingredient list'}
        >
          {refs ? (
            <>
              {list(refs)}
              <button
                type="button"
                onClick={() => setShowAllIngredients((v) => !v)}
                aria-expanded={showAllIngredients}
                className="mt-2 min-h-[40px] w-full px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-between bg-[#FAF8F2] dark:bg-[#111914] text-[#304B3B] dark:text-[#DDE7D5]"
              >
                {isId ? `Lihat Semua Bahan (${ingredientCount})` : `View All Ingredients (${ingredientCount})`}
                <ChevronDown className={`w-4 h-4 transition-transform ${showAllIngredients ? 'rotate-180' : ''}`} />
              </button>
              {showAllIngredients && list(all)}
            </>
          ) : list(all)}
        </div>
        {listMore && (
          <p className="shrink-0 text-[11px] font-semibold text-[#586B5E] dark:text-[#A1B3A6] inline-flex items-center gap-1" aria-hidden="true">
            <ChevronDown className="w-3.5 h-3.5" /> {isId ? 'Gulir untuk melihat bahan lainnya' : 'Scroll for more ingredients'}
          </p>
        )}
      </div>
    );
  };

  const ingredientsModal = (
    <ModalShell open={ingredientsOpen && !(focus && isDesktop)} onClose={() => setIngredientsOpen(false)} maxWidth="max-w-lg" title={isId ? 'Bahan Resep' : 'Recipe Ingredients'}>
      <div className="p-5">{ingredientPanel({ scroll: false })}</div>
    </ModalShell>
  );

  const nextLabel = !lastPart ? (isId ? 'Bagian Berikutnya' : 'Next Part') : t.cooking.next;
  const footer = (
    <footer className="shrink-0 px-4 sm:px-8 py-2.5 sm:py-3 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/12 bg-white/90 dark:bg-[#18231C]/90 backdrop-blur-md">
      <div className={`${focus ? '' : 'max-w-7xl'} mx-auto flex items-center justify-between gap-3`}>
        <LiquidButton variant="secondary" size="lg" disabled={stepIndex === 0 && safePart === 0} onClick={handlePrev}>
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">{t.cooking.prev}</span>
        </LiquidButton>
        <span className="text-xs sm:text-sm font-semibold font-mono-tabular text-center text-[#304B3B] dark:text-[#DDE7D5]">
          {doneCount}/{total} {isId ? 'selesai' : 'done'}
        </span>
        {!isLast || !lastPart ? (
          <LiquidButton variant="primary" size="lg" onClick={handleNext}>
            {nextLabel}
            <ChevronRight className="w-4 h-4" />
          </LiquidButton>
        ) : (
          <LiquidButton variant="peach" size="lg" onClick={handleFinish}>
            <Check className="w-4 h-4" />
            {t.cooking.finish}
          </LiquidButton>
        )}
      </div>
    </footer>
  );

  const progressBar = (
    <div className="shrink-0 h-1.5 w-full bg-[#DDE7D5]/60 dark:bg-[#24342B]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={isId ? 'Langkah selesai' : 'Steps done'}>
      <div className="h-full transition-all duration-300 bg-[#304B3B] dark:bg-[#83A88B]" style={{ width: `${pct}%` }} />
    </div>
  );

  // ------------------------------------------------------------ voice settings (Focus Mode)
  const draftLang: 'id' | 'en' = draftPrefs.lang === 'auto' ? lang : draftPrefs.lang;
  const draftVoices = voicesFor(voices, draftLang);
  const draftVoice = pickVoice(voices, draftLang, draftPrefs.voiceURI);
  const otherVoices = voices.filter((v) => !draftVoices.includes(v));
  const selectCls = 'min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm text-[#1E2E24] dark:text-[#EDF2EC]';
  const settingsModal = (
    <ModalShell open={settingsOpen} onClose={() => { stopSpeech(); setSettingsOpen(false); }} maxWidth="max-w-lg" title={isId ? 'Pengaturan Suara' : 'Voice Settings'}>
      <div className="p-6 space-y-4">
        {!synth() ? (
          <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Browser ini tidak mendukung pembacaan suara. Gunakan panduan teks.' : 'This browser cannot read text aloud. Use the text guide.'}</p>
        ) : null}
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isId ? 'Bahasa Suara' : 'Voice Language'}</span>
          <select
            value={draftPrefs.lang}
            onChange={(e) => setDraftPrefs((p) => ({ ...p, lang: e.target.value as VoicePrefs['lang'], voiceURI: null }))}
            className={selectCls}
          >
            <option value="auto">{isId ? 'Ikuti bahasa aplikasi' : 'Follow app language'}</option>
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isId ? 'Pilihan Suara' : 'Voice'}</span>
          <select
            value={draftPrefs.voiceURI ?? ''}
            onChange={(e) => setDraftPrefs((p) => ({ ...p, voiceURI: e.target.value || null }))}
            className={selectCls}
          >
            <option value="">{draftVoices.length ? (isId ? 'Otomatis (suara pertama yang sesuai)' : 'Automatic (first matching voice)') : (isId ? 'Belum ada suara yang sesuai' : 'No matching voice')}</option>
            {draftVoices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
            {otherVoices.length > 0 && (
              <optgroup label={isId ? 'Suara bahasa lain' : 'Other languages'}>
                {otherVoices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
              </optgroup>
            )}
          </select>
          {draftLang === 'id' && draftVoices.length === 0 && (
            <span className="text-xs text-[#8A4F1C] dark:text-[#E7B78A]">{noIndonesianVoice}</span>
          )}
          {draftLang === 'en' && draftVoices.length === 0 && (
            <span className="text-xs text-[#8A4F1C] dark:text-[#E7B78A]">{noEnglishVoice}</span>
          )}
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">{isId ? 'Kecepatan Bicara' : 'Speaking Rate'}</span>
          <div className="flex flex-wrap gap-2">
            {SPEECH_RATES.map((r) => (
              <button
                key={r} type="button" aria-pressed={draftPrefs.rate === r}
                onClick={() => setDraftPrefs((p) => ({ ...p, rate: r }))}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold font-mono-tabular ${draftPrefs.rate === r ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#83A88B] dark:text-[#111914]' : 'bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-[#586B5E] dark:text-[#A1B3A6]'}`}
              >
                {isId ? String(r).replace('.', ',') : r}×
              </button>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">{isId ? 'Suara dibuat oleh browser di perangkat ini. Tidak ada audio yang direkam atau dikirim.' : 'Speech is made by this device\'s browser. No audio is recorded or sent.'}</p>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <LiquidButton
            variant="ghost"
            disabled={!synth() || (!draftVoice && voices.length > 0)}
            onClick={() => speak(isId ? 'Ini contoh suara panduan memasak Descip.' : 'This is a sample of the Descip cooking voice.', draftPrefs)}
          >
            <Volume2 className="w-4 h-4" /> {isId ? 'Uji Suara' : 'Test Voice'}
          </LiquidButton>
          <LiquidButton variant="secondary" onClick={() => { stopSpeech(); setSettingsOpen(false); }}>{isId ? 'Batal' : 'Cancel'}</LiquidButton>
          <LiquidButton variant="primary" onClick={() => { stopSpeech(); saveVoicePrefs(draftPrefs); setSettingsOpen(false); }}>
            {isId ? 'Simpan' : 'Save'}
          </LiquidButton>
        </div>
      </div>
    </ModalShell>
  );

  const finishedModal = (
    <ModalShell open={finishedOpen} onClose={() => setFinishedOpen(false)} maxWidth="max-w-md" title={isId ? 'Selesai Memasak' : 'Cooking Finished'}>
      <div className="p-6 space-y-4">
        <p className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">{title}</p>
        <p className="text-sm text-[#586B5E] dark:text-[#A1B3A6]">
          {isId ? `${completedCount(progress, total)} dari ${total} langkah ditandai selesai.` : `${completedCount(progress, total)} of ${total} steps marked done.`}
          {completedCount(progress, total) < total
            ? (isId ? ` Masih ada ${total - completedCount(progress, total)} langkah yang belum ditandai.` : ` ${total - completedCount(progress, total)} step(s) were not marked.`)
            : ''}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <LiquidButton variant="ghost" onClick={() => setFinishedOpen(false)}>{t.common.back}</LiquidButton>
          {onShareCooksnap && (
            <LiquidButton variant="peach" onClick={() => closeCompleted(true)}>{isId ? 'Bagikan Cooksnap' : 'Share Cooksnap'}</LiquidButton>
          )}
          <LiquidButton variant="primary" onClick={() => closeCompleted(false)}>{t.common.close}</LiquidButton>
        </div>
      </div>
    </ModalShell>
  );

  const resumeBanner = resumeOffer ? (
    <div className="shrink-0 w-full p-3 rounded-2xl bg-[#DDE7D5]/70 dark:bg-[#24342B] border border-[#304B3B]/10 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-[#304B3B] dark:text-[#DDE7D5]">
        {isId
          ? `Sesi sebelumnya tersimpan: langkah ${resumeOffer.stepIndex + 1}, ${completedCount(resumeOffer, total)} dari ${total} selesai.`
          : `A previous session is saved: step ${resumeOffer.stepIndex + 1}, ${completedCount(resumeOffer, total)} of ${total} done.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <LiquidButton variant="ghost" size="sm" onClick={() => setResumeOffer(null)}>{isId ? 'Mulai dari Awal' : 'Start Over'}</LiquidButton>
        <LiquidButton variant="primary" size="sm" onClick={() => { setProgress({ ...resumeOffer, stepIndex: Math.min(resumeOffer.stepIndex, Math.max(0, total - 1)), servings }); setResumeOffer(null); }}>
          {isId ? 'Lanjutkan Memasak' : 'Continue Cooking'}
        </LiquidButton>
      </div>
    </div>
  ) : null;

  /** The step itself: fixed top and timer, the instruction body in between takes the remaining height. */
  const stepCard = (
    <AnimatePresence mode="wait">
      <motion.section
        key={`${stepIndex}-${safePart}`}
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? {} : { opacity: 0, y: -6 }}
        transition={{ duration: reduceMotion ? 0 : 0.2 }}
        aria-label={`${t.cooking.step} ${stepIndex + 1}`}
        className={`h-full min-h-0 flex flex-col rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12 shadow-sm ${focus ? 'p-5 sm:p-8 gap-4' : 'p-4 sm:p-6 gap-3'}`}
      >
        <div className="shrink-0 flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <p className={`font-semibold text-[#304B3B] dark:text-[#E7B78A] ${focus ? 'text-sm sm:text-base' : 'text-xs'}`}>
              {currentStep.isPrep ? t.cooking.prepPhase : `${t.cooking.step} ${stepIndex + 1}`}
              {doneSet.has(stepIndex) ? (isId ? ' · sudah selesai' : ' · done') : ''}
            </p>
            <h3
              className="font-display font-semibold leading-tight text-[#1E2E24] dark:text-[#EDF2EC]"
              style={{ fontSize: focus ? 'clamp(26px, 2vw + 1.6vh, 48px)' : 'clamp(20px, 1.2vw + 1vh, 30px)' }}
            >
              {stepTitle}
            </h3>
            {metaChips}
          </div>
          <div className="shrink-0 flex flex-col items-end gap-2">
            {!focus && !compact && (
              <div className="hidden sm:block">
                {currentStep.animationType === 'prep' ? <ChoppingAnimation size={64} /> : currentStep.animationType === 'sizzle' ? <FryingPanAnimation size={64} /> : <SteamingPotAnimation size={64} />}
              </div>
            )}
          </div>
        </div>
        {(focus || !isDesktop) && (
          <div className="shrink-0 flex flex-wrap items-center gap-2">
            {ingredientsButton}
            {focus && repeatButton}
          </div>
        )}
        {/* Only this body adapts to the height left; a long instruction becomes whole-sentence parts before it would overflow. */}
        <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto space-y-3" style={{ scrollbarWidth: 'thin' }}>
          {partCount > 1 && (
            <p className="text-xs font-semibold text-[#304B3B] dark:text-[#E7B78A] font-mono-tabular">
              {isId ? `Bagian ${safePart + 1} dari ${partCount}` : `Part ${safePart + 1} of ${partCount}`}
            </p>
          )}
          <p
            className="leading-relaxed text-[#1E2E24] dark:text-[#EDF2EC]"
            style={{ fontSize: focus ? 'clamp(19px, 1.1vw + 1.1vh, 28px)' : 'clamp(16px, 0.6vw + 0.8vh, 21px)' }}
          >
            {instructionPart}
          </p>
          {/* QA06 Recipe V2: doneness cue and core temperature (editorial draft, not kitchen-tested), on every part. */}
          {donenessLine}
        </div>
        {timerPanel}
      </motion.section>
    </AnimatePresence>
  );

  // Viewport shell: header, progress, main, footer; never a page scroll. Safe areas for notches and home bars.
  const shellStyle: React.CSSProperties = {
    paddingTop: 'env(safe-area-inset-top)',
    paddingBottom: 'env(safe-area-inset-bottom)',
    paddingLeft: 'env(safe-area-inset-left)',
    paddingRight: 'env(safe-area-inset-right)',
  };
  const shellCls = 'fixed top-0 left-0 right-0 z-50 h-[100dvh] max-h-[100dvh] bg-[#FAF8F2] dark:bg-[#111914] text-[#1E2E24] dark:text-[#EDF2EC] flex flex-col overscroll-none';

  // ------------------------------------------------------------ focus mode view (follows the app's light or dark theme)
  if (focus) {
    return (
      <div ref={rootRef} className={shellCls} style={shellStyle} role="dialog" aria-modal="true" aria-label={isId ? 'Mode Fokus memasak' : 'Cooking Focus Mode'}>
        <header className="shrink-0 px-4 sm:px-8 py-2.5 border-b border-[#304B3B]/10 dark:border-[#DDE7D5]/12 flex items-center justify-between gap-3 bg-white/85 dark:bg-[#18231C]/85 backdrop-blur-md">
          <div className="min-w-0">
            <p className="font-display text-base sm:text-lg font-semibold truncate text-[#1E2E24] dark:text-[#EDF2EC]">{title}</p>
            <p className="text-xs font-semibold font-mono-tabular text-[#586B5E] dark:text-[#A1B3A6]">
              {isId ? `Langkah ${stepIndex + 1} dari ${total}` : `Step ${stepIndex + 1} of ${total}`} · {servings} {t.common.servings}
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {wakeButton}
            {soundButton}
            <button
              type="button"
              onClick={() => { setDraftPrefs(voicePrefs); setSettingsOpen(true); }}
              aria-label={isId ? 'Pengaturan Suara' : 'Voice Settings'}
              className={`${neutralBtn} min-w-[44px] justify-center`}
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <button type="button" onClick={exitFocus} className={`${chipBtn} bg-[#E7B78A] text-[#304B3B] border-[#E7B78A]`}>
              <Minimize2 className="w-4 h-4" /> <span className="hidden sm:inline">{isId ? 'Keluar Mode Fokus' : 'Exit Focus Mode'}</span>
            </button>
          </div>
        </header>
        {progressBar}
        <main className="flex-1 min-h-0 px-4 sm:px-8 lg:px-12 py-3 sm:py-4 flex gap-6">
          <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-3">
            {stepIndicators}
            <div className="flex-1 min-h-0">{stepCard}</div>
          </div>
          {ingredientsOpen && isDesktop && (
            <aside
              aria-label={isId ? 'Bahan Resep' : 'Recipe Ingredients'}
              className="w-[360px] xl:w-[400px] shrink-0 min-h-0 flex flex-col gap-2 p-5 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12"
            >
              <div className="shrink-0 flex justify-end">
                <button
                  type="button"
                  onClick={() => setIngredientsOpen(false)}
                  aria-label={isId ? 'Tutup daftar bahan' : 'Close ingredient list'}
                  className="min-w-[44px] min-h-[44px] rounded-2xl inline-flex items-center justify-center text-[#304B3B] dark:text-[#DDE7D5] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{ingredientPanel({ scroll: true })}</div>
            </aside>
          )}
        </main>
        {footer}
        {ingredientsModal}
        {settingsModal}
        {finishedModal}
      </div>
    );
  }

  // ------------------------------------------------------------ standard view (no voice controls)
  return (
    <div ref={rootRef} className={shellCls} style={shellStyle} role="dialog" aria-modal="true" aria-label={isId ? 'Mode memasak' : 'Cooking mode'}>
      <header className="shrink-0 px-4 sm:px-8 py-2.5 border-b border-[#304B3B]/10 dark:border-[#DDE7D5]/12 flex items-center justify-between gap-3 bg-white/85 dark:bg-[#18231C]/85 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl overflow-hidden shrink-0 border border-[#304B3B]/12">
            <RecipeImage src={recipe.imageUrl} alt={title} category={recipe.category} cuisine={recipe.cuisine} className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#586B5E] dark:text-[#A1B3A6] truncate">
              {isId ? `Langkah ${stepIndex + 1} dari ${total}` : `Step ${stepIndex + 1} of ${total}`} · {servings} {t.common.servings}
            </p>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">{title}</h2>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {wakeButton}
          <button type="button" onClick={enterFocus} className={`${chipBtn} bg-[#E7B78A] text-[#304B3B] border-[#E7B78A]`}>
            <Maximize2 className="w-4 h-4" />
            <span className="hidden md:inline">{isId ? 'Buka Mode Fokus' : 'Open Focus Mode'}</span>
          </button>
          <button
            type="button"
            onClick={handleExit}
            aria-label={isId ? 'Keluar dari mode memasak' : 'Exit cooking mode'}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-[#EFEBE0] dark:bg-[#24342B] flex items-center justify-center text-[#1E2E24] dark:text-[#EDF2EC]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {progressBar}

      <main className="flex-1 min-h-0 px-4 sm:px-6 lg:px-8 py-3 sm:py-4">
        <div className="max-w-7xl h-full mx-auto flex flex-col gap-3 min-h-0">
          {resumeBanner}
          {stepIndicators}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-4 lg:gap-6">
            <div className="min-h-0 min-w-0">{stepCard}</div>
            {isDesktop && (
              <aside
                aria-label={isId ? 'Bahan Resep' : 'Recipe Ingredients'}
                className="min-h-0 flex flex-col p-5 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 dark:border-[#DDE7D5]/12"
              >
                {ingredientPanel({ scroll: true })}
              </aside>
            )}
          </div>
        </div>
      </main>

      {footer}
      {ingredientsModal}
      {finishedModal}
    </div>
  );
};
