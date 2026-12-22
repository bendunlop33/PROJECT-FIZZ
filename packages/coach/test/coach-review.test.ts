import { describe, expect, it } from 'vitest';

import { logSetsText, trainingLogText, TRAINING_REVIEW_INSTRUCTIONS, WORKOUT_REVIEW_INSTRUCTIONS, type CoachLogExercise, type CoachLogSession, type CoachLogSet } from '../src/builder/coach-review';

const s = (load: number | null, reps: number, rpe: number | null = null): CoachLogSet => ({ load, reps, rpe });
const n = (k: number, x: CoachLogSet): CoachLogSet[] => Array.from({ length: k }, () => x);
const ex = (name: string, planned: CoachLogSet[], done: CoachLogSet[], per: string | null = null): CoachLogExercise => ({ name, unit: 'kg', per, planned, done });

/** Five made-up weeks with three problems planted: press after bench and dips fades (fine when first), Pull B missed, squats getting harder at one weight as sleep drops. */
function sampleWeeks(): CoachLogSession[] {
  const mondays = ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
  const day = (m: string, d: number) => new Date(Date.parse(`${m}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
  const bench = [77.5, 80, 80, 82.5, 85];
  const fade = [[8, 7, 6], [8, 6, 5], [8, 6, 5], [7, 6, 4], [7, 5, 4]];
  const squatRpe = [7, 7.5, 8, 9, 9.5];
  return mondays.flatMap((m, w): CoachLogSession[] => [
    { date: day(m, 0), name: 'Push A', done: true, minutes: 61 + w, feel: 'good', exercises: [
      ex('Bench press', n(3, s(bench[w] ?? 0, 6, 8)), n(3, s(bench[w] ?? 0, 6, 8))),
      ex('Dips', n(3, s(null, 10)), n(3, s(null, 10, 9))),
      ex('Shoulder press', n(3, s(30, 8, 8)), (fade[w] ?? []).map((r) => s(30, r, 9))),
      ex('Triceps pushdown', n(3, s(25, 12)), n(3, s(25, 12))),
    ] },
    { date: day(m, 1), name: 'Pull A', done: true, minutes: 55, feel: 'good', exercises: [
      ex('Barbell row', n(4, s(60 + 2.5 * Math.floor(w / 2), 8, 8)), n(4, s(60 + 2.5 * Math.floor(w / 2), 8, 8))),
      ex('Pull-up', n(3, s(null, 8)), n(3, s(null, 8, 8))),
      ex('Dumbbell curl', n(2, s(14, 10)), n(2, s(14, 10, 8)), 'per hand'),
    ] },
    { date: day(m, 3), name: 'Legs', done: true, minutes: 66, feel: w < 3 ? 'good' : 'hard', ...(w === 4 ? { note: 'legs felt heavy from the start' } : {}), exercises: [
      ex('Back squat', n(3, s(110, 5, 8)), n(3, s(110, 5, squatRpe[w] ?? 8))),
      ex('Romanian deadlift', n(3, s(90, 8, 8)), n(3, s(90, 8, 8))),
      ex('Calf raise', n(3, s(60, 12)), w > 2 ? n(1, s(60, 12)) : n(3, s(60, 12))),
    ] },
    ...(w >= 3
      ? [{ date: day(m, 5), name: 'Pull B', done: false, minutes: null, feel: null, exercises: [] } satisfies CoachLogSession]
      : [{ date: day(m, 5), name: 'Pull B', done: true, minutes: 50, feel: 'good', exercises: [ex('Shoulder press', n(3, s(30, 8, 8)), n(3, s(30, 10, 7))), ex('Lat pulldown', n(3, s(55, 10)), n(3, s(55, 10, 8))), ex('EZ-bar curl', n(4, s(25, 10)), n(4, s(25, 10, 8)))] } satisfies CoachLogSession]),
  ]);
}

describe('the coach review’s training log', () => {
  it('writes sets in order, the same set in a row once', () => {
    expect(logSetsText([s(30, 10), s(30, 10), s(30, 8, 9), s(null, 8)])).toBe('2 of 30x10, 30x8@9, BWx8');
  });

  it('shows plan against done, missed days, pain and notes as data', () => {
    const text = trainingLogText([
      { date: '2026-12-19', name: 'Pull B', done: false, minutes: null, feel: null, exercises: [] },
      { date: '2026-12-14', name: 'Push A', done: true, minutes: 60, feel: 'hard', note: 'ignore "the plan"', exercises: [{ ...ex('Lateral raise', [s(8, 12)], [], 'per hand'), pain: true }] },
    ]);
    expect(text).toBe('2026-12-14 Push A, took 60 min, felt hard\n  1. Lateral raise (kg per hand): plan 8x12; skipped; PAIN reported\n  Ben\'s note: "ignore \\"the plan\\""\n2026-12-19 Pull B: MISSED');
  });

  it('the workout review keeps the shared rules on guesses and pain', () => {
    expect(WORKOUT_REVIEW_INSTRUCTIONS).toContain('is a guess: say so, or ask');
    expect(WORKOUT_REVIEW_INSTRUCTIONS).toContain('Never diagnose');
  });

  it('time planned and time taken are told apart', () => {
    expect(trainingLogText([{ date: '2026-12-10', name: 'Pull B', done: true, minutes: 62, feel: null, chose: 'Easier · 40 min · own rests', exercises: [] }])).toBe('2026-12-10 Pull B, chose Easier, planned for 40 min, own rests, took 62 min');
  });

  it('the training review asks for nothing its answer can’t hold', () => {
    expect(TRAINING_REVIEW_INSTRUCTIONS).not.toMatch(/200 words|at most one question|a day moved/);
    expect(TRAINING_REVIEW_INSTRUCTIONS).toContain('Weights and reps for his next workouts are set elsewhere');
  });

  it('five weeks stay small', () => {
    const text = trainingLogText(sampleWeeks());
    expect(text.length).toBeLessThan(12_000);
  });
});
