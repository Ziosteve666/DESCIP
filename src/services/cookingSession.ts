/**
 * QA07-R02 CP01/CP02: pure Cooking Mode logic (no React, no browser globals) so it can be tested.
 * - Step progress keeps current, completed and remaining steps apart.
 * - Step timer plans come from structured data first, then a conservative text parser.
 * - Speech text and voice choice for the browser's own SpeechSynthesis (no paid service).
 */
import type { Language, Recipe, RecipeStep } from '../types/domain';

// ---------------------------------------------------------------- step progress
export interface CookingProgress {
  recipeId: string;
  servings: number;
  stepIndex: number;
  /** Indexes of steps the cook finished (by pressing Next or marking them). */
  completed: number[];
  /** Ingredient checklist (ingredient line indexes). */
  prep: number[];
  updatedAt: number;
}

export function newProgress(recipeId: string, servings: number, now = Date.now()): CookingProgress {
  return { recipeId, servings, stepIndex: 0, completed: [], prep: [], updatedAt: now };
}

const clampIndex = (i: number, total: number) => Math.max(0, Math.min(Math.max(0, total - 1), Math.trunc(i) || 0));
const sortedUnique = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);

/** Next: the active step is marked done, then the cook moves on. On the last step the position stays. */
export function goNext(p: CookingProgress, total: number, now = Date.now()): CookingProgress {
  const done = sortedUnique([...p.completed, p.stepIndex]).filter((i) => i < total);
  return { ...p, completed: done, stepIndex: clampIndex(p.stepIndex + 1, total), updatedAt: now };
}
/** Previous never removes progress. */
export function goPrev(p: CookingProgress, total: number, now = Date.now()): CookingProgress {
  return { ...p, stepIndex: clampIndex(p.stepIndex - 1, total), updatedAt: now };
}
/** Jumping never completes the steps in between. */
export function jumpTo(p: CookingProgress, index: number, total: number, now = Date.now()): CookingProgress {
  return { ...p, stepIndex: clampIndex(index, total), updatedAt: now };
}
/** "Selesai Memasak" on the last step marks only that step; earlier unmarked steps stay unmarked. */
export function finishLast(p: CookingProgress, total: number, now = Date.now()): CookingProgress {
  return { ...p, completed: sortedUnique([...p.completed, p.stepIndex]).filter((i) => i < total), updatedAt: now };
}
export function togglePrep(p: CookingProgress, idx: number, on: boolean, now = Date.now()): CookingProgress {
  return { ...p, prep: on ? sortedUnique([...p.prep, idx]) : p.prep.filter((x) => x !== idx), updatedAt: now };
}
export function completedCount(p: CookingProgress, total: number): number {
  return p.completed.filter((i) => i >= 0 && i < total).length;
}
export function progressPercent(p: CookingProgress, total: number): number {
  return total > 0 ? Math.round((completedCount(p, total) / total) * 100) : 0;
}
export function remainingSteps(p: CookingProgress, total: number): number[] {
  const done = new Set(p.completed);
  return Array.from({ length: total }, (_, i) => i).filter((i) => !done.has(i));
}

/** Validates a stored session (from this user's own storage) before it is trusted. */
export function sanitizeProgress(v: unknown): CookingProgress | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const ints = (x: unknown) => Array.isArray(x) && x.length <= 500 && x.every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 500);
  if (typeof o.recipeId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(o.recipeId)) return null;
  if (!Number.isFinite(o.servings) || (o.servings as number) < 1 || (o.servings as number) > 100) return null;
  if (!Number.isInteger(o.stepIndex) || (o.stepIndex as number) < 0 || (o.stepIndex as number) >= 500) return null;
  if (!ints(o.completed) || !ints(o.prep) || !Number.isFinite(o.updatedAt)) return null;
  return {
    recipeId: o.recipeId, servings: o.servings as number, stepIndex: o.stepIndex as number,
    completed: sortedUnique(o.completed as number[]), prep: sortedUnique(o.prep as number[]), updatedAt: o.updatedAt as number,
  };
}

// ---------------------------------------------------------------- step timer plan
export interface StepTimerPlan {
  /** Duration range in seconds when the recipe states one. */
  rangeSec?: [number, number];
  /** Recommended timer (upper bound of the range) when it is safe to recommend one. */
  recommendedSec?: number;
  source: 'timer' | 'text' | 'estimate' | 'none';
  /** The step names several different durations: nothing is recommended. */
  ambiguous?: boolean;
  /** Short steps get second presets, long steps minute presets. */
  presets: number[];
}

const SHORT_PRESETS = [15, 30, 60];
const LONG_PRESETS = [180, 300, 600, 900];
const UNIT_SEC: Record<string, number> = {
  detik: 1, dtk: 1, second: 1, seconds: 1, sec: 1, secs: 1,
  menit: 60, mnt: 60, minute: 60, minutes: 60, min: 60, mins: 60,
  jam: 3600, hour: 3600, hours: 3600, hr: 3600, hrs: 3600,
};
const DURATION_RE = /(\d+(?:[.,]\d+)?)(?:\s*(?:[–—-]|sampai|hingga|to)\s*(\d+(?:[.,]\d+)?))?\s*(detik|dtk|seconds?|secs?|menit|mnt|minutes?|mins?|jam|hours?|hrs?)\b/gi;

/** Every distinct duration named in an instruction, as [low, high] seconds. */
export function parseDurations(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of text.matchAll(DURATION_RE)) {
    const unit = UNIT_SEC[m[3].toLowerCase()];
    if (!unit) continue;
    const a = Number(m[1].replace(',', '.')) * unit;
    const b = m[2] ? Number(m[2].replace(',', '.')) * unit : a;
    if (!(a > 0) || !(b >= a) || b > 48 * 3600) continue;
    if (!out.some(([x, y]) => x === a && y === b)) out.push([Math.round(a), Math.round(b)]);
  }
  return out;
}

/**
 * Structured data first (the recipe's own timer), then exactly one duration in the instruction text, then
 * the Recipe V2 time estimate for cooking/resting steps that name no time at all. Several different
 * durations in one step are never guessed between.
 */
export function stepTimerPlan(step: RecipeStep, lang: Language): StepTimerPlan {
  const text = (lang === 'id' ? step.instructionId : step.instructionEn) || step.instructionId || step.instructionEn || '';
  const found = parseDurations(text);
  const presetsFor = (sec: number | undefined) => (sec !== undefined && sec < 120 ? SHORT_PRESETS : LONG_PRESETS);
  if (step.timerSeconds && step.timerSeconds > 0) {
    const single = found.length === 1 ? found[0] : undefined;
    const range: [number, number] = single && single[0] <= step.timerSeconds && step.timerSeconds <= single[1] ? single : [step.timerSeconds, step.timerSeconds];
    return { rangeSec: range, recommendedSec: step.timerSeconds, source: 'timer', presets: presetsFor(step.timerSeconds) };
  }
  if (found.length === 1) {
    const [lo, hi] = found[0];
    return { rangeSec: [lo, hi], recommendedSec: hi, source: 'text', presets: presetsFor(hi) };
  }
  if (found.length > 1) {
    const est = step.durationMinutes && step.durationMinutes[1] > 0 ? ([step.durationMinutes[0] * 60, step.durationMinutes[1] * 60] as [number, number]) : undefined;
    return { ...(est ? { rangeSec: est } : {}), source: est ? 'estimate' : 'none', ambiguous: true, presets: presetsFor(est?.[1]) };
  }
  if (step.durationMinutes && step.durationMinutes[1] > 0 && (step.kind === 'cook' || step.kind === 'rest')) {
    const lo = step.durationMinutes[0] * 60, hi = step.durationMinutes[1] * 60;
    return { rangeSec: [lo, hi], recommendedSec: hi, source: 'estimate', presets: presetsFor(hi) };
  }
  return { source: 'none', presets: LONG_PRESETS };
}

/** MM:SS, or HH:MM:SS from one hour. */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** Human label for a preset or range: "30 dtk", "5 mnt", "20–30 dtk". */
export function durationLabel(sec: number | [number, number], lang: Language): string {
  const one = (x: number) => {
    if (x < 60) return { n: `${x}`, u: lang === 'id' ? 'dtk' : 'sec' };
    if (x % 60 === 0 && x < 3600) return { n: `${x / 60}`, u: lang === 'id' ? 'mnt' : 'min' };
    if (x % 3600 === 0) return { n: `${x / 3600}`, u: lang === 'id' ? 'jam' : 'hr' };
    return { n: formatClock(x), u: '' };
  };
  if (Array.isArray(sec)) {
    const [a, b] = sec;
    if (a === b) return durationLabel(a, lang);
    const A = one(a), B = one(b);
    return A.u === B.u ? `${A.n}–${B.n} ${B.u}`.trim() : `${A.n} ${A.u}–${B.n} ${B.u}`.trim();
  }
  const x = one(sec);
  return `${x.n} ${x.u}`.trim();
}

/** Step ↔ ingredient lines only when the recipe itself says so (never guessed from words). */
export function stepIngredientIndexes(recipe: Recipe, stepIndex: number): number[] | null {
  const refs = recipe.steps[stepIndex]?.ingredientRefs;
  if (!Array.isArray(refs) || refs.length === 0) return null;
  const valid = refs.filter((i) => Number.isInteger(i) && i >= 0 && i < recipe.ingredients.length);
  return valid.length === refs.length ? [...new Set(valid)] : null;
}

// ---------------------------------------------------------------- speech
export type VoiceGuideMode = 'manual' | 'on_demand' | 'auto';
export interface VoicePrefs {
  /** Sound on/off; off by default. */
  enabled: boolean;
  mode: VoiceGuideMode;
  /** 'auto' follows the app language. */
  lang: 'auto' | 'id' | 'en';
  voiceURI: string | null;
  rate: 0.75 | 1 | 1.25 | 1.5;
}
export const DEFAULT_VOICE_PREFS: VoicePrefs = { enabled: false, mode: 'on_demand', lang: 'auto', voiceURI: null, rate: 1 };
export const SPEECH_RATES: VoicePrefs['rate'][] = [0.75, 1, 1.25, 1.5];

export function sanitizeVoicePrefs(v: unknown): VoicePrefs {
  if (!v || typeof v !== 'object') return { ...DEFAULT_VOICE_PREFS };
  const o = v as Record<string, unknown>;
  return {
    enabled: o.enabled === true,
    mode: o.mode === 'manual' || o.mode === 'auto' ? o.mode : 'on_demand',
    lang: o.lang === 'id' || o.lang === 'en' ? o.lang : 'auto',
    voiceURI: typeof o.voiceURI === 'string' && o.voiceURI.length <= 300 ? o.voiceURI : null,
    rate: SPEECH_RATES.includes(o.rate as VoicePrefs['rate']) ? (o.rate as VoicePrefs['rate']) : 1,
  };
}

export interface VoiceLike { voiceURI: string; name: string; lang: string; default?: boolean }

export function voicesFor(voices: readonly VoiceLike[], lang: 'id' | 'en'): VoiceLike[] {
  const want = lang === 'id' ? /^(id|in)([-_]|$)/i : /^en([-_]|$)/i;
  return voices.filter((v) => want.test(v.lang));
}

/**
 * The saved voice when it still exists; else the first voice for the speech language. Never silently a
 * voice of another language: when none matches, null comes back and the UI says so.
 */
export function pickVoice(voices: readonly VoiceLike[], lang: 'id' | 'en', savedURI: string | null): VoiceLike | null {
  if (savedURI) {
    const saved = voices.find((v) => v.voiceURI === savedURI);
    if (saved) return saved; // the user chose it, also when it is another language
  }
  const matches = voicesFor(voices, lang);
  return matches.find((v) => v.default) ?? matches[0] ?? null;
}

const UNIT_WORDS: Record<'id' | 'en', Record<string, string>> = {
  id: { g: 'gram', gr: 'gram', kg: 'kilogram', ml: 'mililiter', l: 'liter', sdt: 'sendok teh', sdm: 'sendok makan', btr: 'butir', bh: 'buah', pcs: 'buah', cm: 'sentimeter', mm: 'milimeter', 'tsp': 'sendok teh', 'tbsp': 'sendok makan', dtk: 'detik', mnt: 'menit' },
  en: { g: 'grams', gr: 'grams', kg: 'kilograms', ml: 'millilitres', l: 'litres', tsp: 'teaspoons', tbsp: 'tablespoons', sdt: 'teaspoons', sdm: 'tablespoons', pcs: 'pieces', cm: 'centimetres', mm: 'millimetres', sec: 'seconds', min: 'minutes' },
};

/** "15 ml" → "15 mililiter"; "74°C" → "74 derajat Celsius"; "4–6" → "4 sampai 6". Numbers never change. */
export function speakableText(text: string, lang: 'id' | 'en'): string {
  const words = UNIT_WORDS[lang];
  return text
    .replace(/(\d+(?:[.,]\d+)?)\s*°\s*C\b/g, (_, n) => `${n} ${lang === 'id' ? 'derajat Celsius' : 'degrees Celsius'}`)
    .replace(/(\d)\s*[–—-]\s*(\d)/g, (_, a, b) => `${a} ${lang === 'id' ? 'sampai' : 'to'} ${b}`)
    .replace(/(\d+(?:[.,]\d+)?)\s*([A-Za-z]{1,4})\b/g, (all, n, u) => {
      const w = words[u.toLowerCase()];
      return w ? `${n} ${w}` : all;
    });
}

const HEAT_LABEL: Record<NonNullable<RecipeStep['heat']>, { id: string; en: string }> = {
  off: { id: 'tanpa api', en: 'no heat' },
  low: { id: 'api kecil', en: 'low heat' },
  medium_low: { id: 'api sedang kecil', en: 'medium-low heat' },
  medium: { id: 'api sedang', en: 'medium heat' },
  medium_high: { id: 'api sedang besar', en: 'medium-high heat' },
  high: { id: 'api besar', en: 'high heat' },
};
export function heatLabel(heat: RecipeStep['heat'], lang: Language): string | null {
  return heat ? HEAT_LABEL[heat][lang] : null;
}

/**
 * Spoken step, in the order the brief sets: number, title, mapped ingredients (only with a real mapping),
 * instruction, heat and duration (only when stated), doneness cue.
 */
export function buildStepSpeech(recipe: Recipe, stepIndex: number, servings: number, lang: 'id' | 'en', formatUnit: (u: string) => string): string {
  const step = recipe.steps[stepIndex];
  if (!step) return '';
  const parts: string[] = [];
  parts.push(`${lang === 'id' ? 'Langkah' : 'Step'} ${stepIndex + 1}.`);
  const title = lang === 'id' ? step.titleId : step.titleEn;
  if (title) parts.push(`${title}.`);
  const refs = stepIngredientIndexes(recipe, stepIndex);
  if (refs) {
    const factor = servings / Math.max(1, recipe.servings);
    const items = refs.map((i) => {
      const ing = recipe.ingredients[i];
      const q = Math.round(ing.quantity * factor * 10) / 10;
      return `${lang === 'id' ? ing.nameId : ing.nameEn} ${q} ${formatUnit(ing.unit)}`;
    });
    parts.push(`${lang === 'id' ? 'Bahan' : 'Ingredients'}: ${items.join(', ')}.`);
  }
  const instr = lang === 'id' ? step.instructionId : step.instructionEn;
  if (instr) parts.push(instr.endsWith('.') ? instr : `${instr}.`);
  const heat = step.heat && step.heat !== 'off' ? heatLabel(step.heat, lang) : null;
  if (heat) parts.push(`${lang === 'id' ? 'Gunakan' : 'Use'} ${heat}.`);
  const done = lang === 'id' ? step.donenessId : step.donenessEn;
  if (done) parts.push(`${lang === 'id' ? 'Tanda matang' : 'Doneness'}: ${done}.`);
  return speakableText(parts.join(' '), lang);
}

// ------------------------------------------------------------ QA07-R03: presentation helpers (no engine change)

/** Sentences of an instruction; a decimal point or "°C." never splits a number. */
function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.!?;])\s+(?=\S)/).map((s) => s.trim()).filter(Boolean);
}

/**
 * Splits a long instruction into display parts only when it is longer than `maxChars`.
 * Whole sentences only; a single long sentence stays whole. The text itself is never changed.
 */
export function splitInstruction(text: string, maxChars: number): string[] {
  const clean = (text || '').trim();
  if (!clean || clean.length <= maxChars) return clean ? [clean] : [];
  const parts: string[] = [];
  let cur = '';
  for (const s of sentencesOf(clean)) {
    if (cur && (cur.length + 1 + s.length) > maxChars) { parts.push(cur); cur = s; }
    else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) parts.push(cur);
  // A short tail reads better with the part before it.
  if (parts.length > 1 && parts[parts.length - 1].length < maxChars * 0.25) {
    const tail = parts.pop() as string;
    parts[parts.length - 1] = `${parts[parts.length - 1]} ${tail}`;
  }
  return parts;
}

const CONDITIONAL_ID = /^(?:bila|jika|kalau|apabila)\s+belum\b/i;
const CONDITIONAL_EN = /^if\s+(?:not|it\s+is\s+not|it\s+isn['’]t|they\s+are\s+not|they\s+aren['’]t|still\s+not)\b/i;

/**
 * The extra cooking time of a "Bila belum …, masak lagi 5 menit" sentence, in seconds (upper end of a range).
 * Only a sentence that starts with such a condition and names exactly one duration counts; otherwise null.
 */
export function conditionalExtraSec(text: string, lang: 'id' | 'en'): number | null {
  const re = lang === 'id' ? CONDITIONAL_ID : CONDITIONAL_EN;
  for (const s of sentencesOf(text || '')) {
    if (!re.test(s)) continue;
    const found = parseDurations(s.replace(/(\d+)\s+more\s+(min|sec)/gi, '$1 $2'));
    if (found.length === 1) return found[0][1];
  }
  return null;
}

/** Doneness text plus whether the core temperature still needs its own label (no "74°C · Suhu inti: 74°C"). */
export function donenessDisplay(doneness: string | undefined, tempC: number | undefined): { doneness?: string; showTemp: boolean } {
  const d = doneness?.trim() || undefined;
  if (!tempC) return { doneness: d, showTemp: false };
  const named = !!d && new RegExp(`(^|[^\\d])${tempC}\\s*°\\s*C`, 'i').test(d);
  return { doneness: d, showTemp: !named };
}
