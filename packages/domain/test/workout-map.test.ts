import { describe, expect, it } from 'vitest';

import type { Load, SessionExercise, WorkoutSet } from '@fizz/schemas';

import { workoutMapMuscles, type MuscleCreditInfo } from '../src/index';
import { id, TZ } from './fixtures';

/**
 * (docs/design/progress-visuals-7dec.md §7) The feed's workout thumbnail colours: per muscle, done direct sets
 * against planned direct sets for the day, or (no plan) worked / not trained; plus the front/back side rule.
 */

function ex(n: number, name: string, over: Partial<SessionExercise> = {}): SessionExercise {
  return { id: id(n), sessionId: id(1), exerciseId: id(n + 1000), exerciseName: name, measurement: 'reps', laterality: 'bilateral', equipmentId: null, loadConvention: 'total', unit: 'kg', order: n, supersetGroup: null, transitionRestS: null, progressionRuleId: null, ...over };
}

let next = 9000;
function set(e: SessionExercise, index: number, planned: { load?: Load | null; reps?: [number, number] | null } | null, actual: { reps?: number | null } | null, over: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: id((next += 1)),
    sessionId: id(1),
    sessionExerciseId: e.id,
    index,
    setType: 'working',
    status: actual === null ? 'skipped' : 'completed',
    side: null,
    pairedWithSetId: null,
    planned: { load: planned?.load ?? null, reps: planned === null ? null : (planned.reps === undefined || planned.reps === null ? { min: 8, max: 8 } : { min: planned.reps[0], max: planned.reps[1] }), durationS: null, rpe: null, rir: null },
    rest: { seconds: 90, source: 'global_default', sourceLabel: 'Default' },
    actual: actual === null ? null : { load: null, reps: actual.reps ?? null, durationS: null, rpe: null, rir: null },
    draft: null,
    completedAt: actual === null ? null : { utc: '2026-10-08T06:00:00.000Z', tz: TZ },
    completedByOpId: null,
    undoCount: 0,
    flags: [],
    edited: false,
    version: 1,
    ...over,
  };
}

// A tiny stand-in catalogue: bench (Chest, front), row (Back, back), curl (Biceps, front).
const INFO: Readonly<Record<string, MuscleCreditInfo>> = {
  bench: { primaryMuscles: ['chest'], measurement: 'reps' },
  row: { primaryMuscles: ['lats'], measurement: 'reps' },
  curl: { primaryMuscles: ['biceps'], measurement: 'reps' },
};
const infoOf = (exerciseId: string): MuscleCreditInfo | null => INFO[exerciseId] ?? null;

describe('workoutMapMuscles (feed thumbnail, 8 Dec)', () => {
  it('a planned workout: met, short and far-short by done vs planned direct sets; muscles off the plan are none unless worked', () => {
    const bench = ex(1, 'Bench', { exerciseId: 'bench' });
    const row = ex(2, 'Row', { exerciseId: 'row' });
    const sets = [
      // Bench: 4 planned, 4 done -> met.
      ...[0, 1, 2, 3].map((i) => set(bench, i, {}, { reps: 8 })),
      // Row: 4 planned, 1 done -> far short (< half).
      ...[0, 1, 2].map((i) => set(row, i, {}, null)),
      set(row, 3, {}, { reps: 8 }),
    ];
    const view = workoutMapMuscles({ exercises: [bench, row], sets }, infoOf);
    const chest = view.muscles.find((m) => m.group === 'Chest');
    const back = view.muscles.find((m) => m.group === 'Back');
    expect(chest).toMatchObject({ step: 'met', planned: 4, done: 4 });
    expect(back).toMatchObject({ step: 'far_short', planned: 4, done: 1 });
    const biceps = view.muscles.find((m) => m.group === 'Biceps');
    expect(biceps).toMatchObject({ step: 'none', planned: 0, done: 0 });
  });

  it('a short but at least half muscle', () => {
    const bench = ex(1, 'Bench', { exerciseId: 'bench' });
    const sets = [set(bench, 0, {}, { reps: 8 }), set(bench, 1, {}, { reps: 8 }), set(bench, 2, {}, null), set(bench, 3, {}, null)];
    const view = workoutMapMuscles({ exercises: [bench], sets }, infoOf);
    expect(view.muscles.find((m) => m.group === 'Chest')).toMatchObject({ step: 'short', planned: 4, done: 2 });
  });

  it('an exercise added outside the plan still counts green, never red, for its muscle', () => {
    const bench = ex(1, 'Bench', { exerciseId: 'bench' });
    const curl = ex(2, 'Curl', { exerciseId: 'curl' });
    const sets = [set(bench, 0, {}, { reps: 8 }), set(curl, 0, null, { reps: 10 }, { planned: { load: null, reps: null, durationS: null, rpe: null, rir: null } })];
    const view = workoutMapMuscles({ exercises: [bench, curl], sets }, infoOf);
    expect(view.muscles.find((m) => m.group === 'Biceps')).toMatchObject({ step: 'worked', planned: 0, done: 1 });
  });

  it('fallback unplanned (empty start, FitNotes import): worked or not trained, never short/far-short', () => {
    const bench = ex(1, 'Bench', { exerciseId: 'bench' });
    const sets = [set(bench, 0, null, { reps: 8 }), set(bench, 1, null, null)];
    const view = workoutMapMuscles({ exercises: [bench], sets }, infoOf);
    expect(view.muscles.find((m) => m.group === 'Chest')).toMatchObject({ step: 'worked', planned: null, done: 1 });
    expect(view.muscles.find((m) => m.group === 'Back')).toMatchObject({ step: 'none', planned: null, done: 0 });
  });

  it('warm-ups never count; a skipped set never counts as done', () => {
    const bench = ex(1, 'Bench', { exerciseId: 'bench' });
    const sets = [set(bench, 0, null, { reps: 8 }, { setType: 'warmup' }), set(bench, 1, null, null)];
    const view = workoutMapMuscles({ exercises: [bench], sets }, infoOf);
    expect(view.muscles.find((m) => m.group === 'Chest')).toMatchObject({ step: 'none', done: 0 });
  });

  it('sides: front only, back only, both at the 25% threshold, and a no-muscle workout defaults front', () => {
    const bench = ex(1, 'Bench', { exerciseId: 'bench' });
    const row = ex(2, 'Row', { exerciseId: 'row' });
    const frontOnly = workoutMapMuscles({ exercises: [bench], sets: [0, 1, 2].map((i) => set(bench, i, null, { reps: 8 })) }, infoOf);
    expect(frontOnly.sides).toBe('front');
    const backOnly = workoutMapMuscles({ exercises: [row], sets: [0, 1, 2].map((i) => set(row, i, null, { reps: 8 })) }, infoOf);
    expect(backOnly.sides).toBe('back');
    // 1 front set of 4 total = 25%: both.
    const both = workoutMapMuscles({ exercises: [bench, row], sets: [set(bench, 0, null, { reps: 8 }), set(row, 0, null, { reps: 8 }), set(row, 1, null, { reps: 8 }), set(row, 2, null, { reps: 8 })] }, infoOf);
    expect(both.sides).toBe('both');
    const none = workoutMapMuscles({ exercises: [], sets: [] }, infoOf);
    expect(none.sides).toBe('front');
    expect(none.directTotal).toBe(0);
  });
});
