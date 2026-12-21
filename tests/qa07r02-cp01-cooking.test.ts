import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildStepSpeech, completedCount, durationLabel, finishLast, formatClock, goNext, goPrev, jumpTo, newProgress,
  parseDurations, pickVoice, progressPercent, remainingSteps, sanitizeProgress, sanitizeVoicePrefs, speakableText,
  stepIngredientIndexes, stepTimerPlan,
} from '../src/services/cookingSession';
import type { Recipe, RecipeStep } from '../src/types/domain';

const step = (o: Partial<RecipeStep>): RecipeStep => ({ id: 's', titleId: 'T', titleEn: 'T', instructionId: '', instructionEn: '', ...o });

test('Scenario A: Next marks only the step being left; Prev and jumps keep progress', () => {
  let p = newProgress('CHN-0002', 2, 0);
  for (let i = 0; i < 5; i++) p = goNext(p, 11, 0);
  assert.equal(p.stepIndex, 5); // step 6
  assert.deepEqual(p.completed, [0, 1, 2, 3, 4]); // steps 1-5 done
  assert.ok(!p.completed.includes(5)); // active step 6 not auto-done
  p = jumpTo(p, 1, 11, 0); // back to step 2
  assert.deepEqual(p.completed, [0, 1, 2, 3, 4]);
  p = jumpTo(p, 9, 11, 0); // skipping ahead completes nothing
  assert.deepEqual(p.completed, [0, 1, 2, 3, 4]);
  p = goPrev(p, 11, 0);
  assert.equal(p.stepIndex, 8);
  assert.equal(completedCount(p, 11), 5);
  assert.equal(progressPercent(p, 11), 45); // 5/11 done, not position based
  assert.deepEqual(remainingSteps(p, 11), [5, 6, 7, 8, 9, 10]);
  p = jumpTo(p, 10, 11, 0);
  p = finishLast(p, 11, 0); // last step finish marks only that step
  assert.equal(completedCount(p, 11), 6);
});

test('resume: a stored session survives a round trip; junk is refused', () => {
  const p = goNext(newProgress('CHN-0002', 4, 1), 11, 2);
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(p))), p);
  assert.equal(sanitizeProgress({ ...p, recipeId: '../x' }), null);
  assert.equal(sanitizeProgress({ ...p, completed: [-1] }), null);
  assert.equal(sanitizeProgress(null), null);
});

test('Scenario B: 20–30 seconds recommends 30 seconds with second presets, not 5 minutes', () => {
  const s = step({ instructionId: 'Masukkan cabai kering dan lada Sichuan, aduk 20–30 detik sampai harum.', instructionEn: 'stir 20–30 seconds', durationMinutes: [1, 1], kind: 'cook' });
  const plan = stepTimerPlan(s, 'id');
  assert.deepEqual(plan.rangeSec, [20, 30]);
  assert.equal(plan.recommendedSec, 30);
  assert.equal(plan.source, 'text');
  assert.deepEqual(plan.presets, [15, 30, 60]);
  assert.equal(durationLabel(plan.rangeSec!, 'id'), '20–30 dtk');
});

test('timer plan: structured timer first, minute ranges, ambiguity and no data', () => {
  assert.equal(stepTimerPlan(step({ timerSeconds: 1080, instructionId: 'simpan 15–20 menit' }), 'id').recommendedSec, 1080);
  const m = stepTimerPlan(step({ instructionId: 'Sangrai kacang 4–6 menit.' }), 'id');
  assert.deepEqual(m.rangeSec, [240, 360]);
  assert.equal(m.recommendedSec, 360);
  assert.deepEqual(m.presets, [180, 300, 600, 900]);
  const amb = stepTimerPlan(step({ instructionId: 'Biarkan 1 menit tanpa diaduk. Tumis 3–4 menit lagi.', durationMinutes: [4, 5], kind: 'cook' }), 'id');
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.recommendedSec, undefined); // never guessed
  const none = stepTimerPlan(step({ instructionId: 'Iris bawang.', kind: 'prep', durationMinutes: [5, 5] }), 'id');
  assert.equal(none.source, 'none');
  assert.equal(none.recommendedSec, undefined); // prep time is not a timer
  const est = stepTimerPlan(step({ instructionId: 'Kukus hingga matang.', kind: 'cook', durationMinutes: [10, 12] }), 'id');
  assert.equal(est.source, 'estimate');
  assert.equal(est.recommendedSec, 720);
  assert.deepEqual(parseDurations('1 jam lalu 30 menit'), [[3600, 3600], [1800, 1800]]);
  assert.equal(formatClock(30), '00:30');
  assert.equal(formatClock(3725), '01:02:05');
});

test('ingredients per step only from real mapping', () => {
  const r = { ingredients: [{ nameId: 'a', nameEn: 'a', quantity: 1, unit: 'g' }], steps: [step({}), step({ ingredientRefs: [0] }), step({ ingredientRefs: [3] })] } as unknown as Recipe;
  assert.equal(stepIngredientIndexes(r, 0), null);
  assert.deepEqual(stepIngredientIndexes(r, 1), [0]);
  assert.equal(stepIngredientIndexes(r, 2), null); // a broken mapping is not shown as a mapping
});

test('Scenario C (logic): voice choice never silently switches language; speech text reads naturally', () => {
  const voices = [{ voiceURI: 'en1', name: 'Samantha', lang: 'en-US' }, { voiceURI: 'id1', name: 'Damayanti', lang: 'id-ID' }];
  assert.equal(pickVoice(voices, 'id', null)?.voiceURI, 'id1');
  assert.equal(pickVoice(voices.slice(0, 1), 'id', null), null); // no Indonesian voice: none, not English
  assert.equal(pickVoice(voices, 'id', 'en1')?.voiceURI, 'en1'); // only when the user chose it
  assert.equal(speakableText('Tambahkan 15 ml kecap dan 2 sdm gula, masak 4–6 menit sampai 74°C.', 'id'),
    'Tambahkan 15 mililiter kecap dan 2 sendok makan gula, masak 4 sampai 6 menit sampai 74 derajat Celsius.');
  assert.equal(speakableText('Add 6 g starch', 'en'), 'Add 6 grams starch');
  const prefs = sanitizeVoicePrefs({ enabled: 'yes', rate: 3, mode: 'x' });
  assert.deepEqual(prefs, { enabled: false, mode: 'on_demand', lang: 'auto', voiceURI: null, rate: 1 }); // sound off by default
  const r = { servings: 2, ingredients: [], steps: [step({ titleId: 'Tumis', instructionId: 'Aduk 30 detik.', heat: 'medium', donenessId: 'Harum' })] } as unknown as Recipe;
  assert.equal(buildStepSpeech(r, 0, 2, 'id', (u) => u), 'Langkah 1. Tumis. Aduk 30 detik. Gunakan api sedang. Tanda matang: Harum.');
});

test('overlay wiring: shared state for both modes, speech cancelled on mute/step/exit, timers not reset, no auto-advance', () => {
  const src = readFileSync(new URL('../src/components/modules/CookingModeOverlay.tsx', import.meta.url), 'utf8');
  for (const s of ['Timer Langkah Ini', 'Mulai Timer', 'Lanjutkan', 'Bahan Langkah Ini', 'Lihat Semua Bahan', 'Buka Mode Fokus', 'Pengaturan Suara', 'Uji Suara', 'Aktifkan Suara', 'Matikan Suara', 'Ulangi Langkah', 'Lanjutkan Memasak', 'Selesai Memasak', 'Bagikan Cooksnap', 'Kecepatan Bicara', 'Bahasa Suara', 'Pilihan Suara'])
    assert.ok(src.includes(s), s);
  // QA07-R03: the voice settings modal has three fields; the guide-mode select was removed.
  assert.ok(!src.includes('Mode Panduan'));
  assert.ok(src.includes('Suara bahasa Indonesia belum tersedia di perangkat ini. Gunakan panduan teks atau pilih suara lain.'));
  assert.doesNotMatch(src, /setCustomMinutes\(5\)/); // no invented 5-minute default
  assert.doesNotMatch(src, /new Array\(recipe\.steps\.length\)\.fill\(true\)/); // finishing never marks every step
  assert.doesNotMatch(src, /SpeechRecognition/); // voice commands deferred: microphone never used
  assert.match(src, /return \(\) => \{ synth\(\)\?\.cancel\(\); \}/); // exit stops speech
  assert.ok(!/onResetTimer\([^)]*\)\s*;\s*\n\s*setProgress/.test(src));
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /userId=\{currentUser\.id\}/);
});
