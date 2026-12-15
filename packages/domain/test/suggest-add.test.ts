import { describe, expect, it } from 'vitest';
import { muscleSetTotals, suggestAddExercises, suggestedSets, suggestionLine, weeklyNeeds, type ContextWorkout, type SuggestInput, type SuggestPoolItem } from '../src/index';

/**
 * (Ben, 30 Nov) The add sheet's `Suggested` list: cut first, then weekly gaps, then more of the workout's muscles;
 * never in the workout, not at the gym, pain-held, or already covered by today's done sets.
 */

const item = (id: string, primary: string[], over: Partial<SuggestPoolItem> = {}): SuggestPoolItem => ({ exerciseId: id, name: id, info: { primaryMuscles: primary }, accessory: true, doable: true, painFlagged: false, ...over });

const POOL: SuggestPoolItem[] = [
  item('curl', ['biceps']),
  item('pushdown', ['triceps']),
  item('lateral', ['lateral_delts']),
  item('fly', ['chest']),
  item('squat', ['quads'], { accessory: false }),
];

const empty: ContextWorkout = { session: {}, exercises: [], sets: [] };
const base: SuggestInput = { inWorkout: new Set(), cut: [], focus: [], dayGroups: [], weekly: [], pool: POOL, workout: empty, musclesOf: () => undefined, deload: false };
const ids = (r: { exerciseId: string }[]) => r.map((x) => x.exerciseId);

function done(rows: { exerciseId: string; sets: number }[]): { workout: ContextWorkout; musclesOf: SuggestInput['musclesOf'] } {
  const exercises = rows.map((r, i) => ({ id: `se${String(i)}`, exerciseId: r.exerciseId, order: i, supersetGroup: null, removed: undefined, measurement: 'reps' as const }));
  const sets = rows.flatMap((r, i) =>
    Array.from({ length: r.sets }, (_, k) => ({ sessionExerciseId: `se${String(i)}`, setType: 'working' as const, status: 'completed', side: null, completedAt: { utc: `2026-11-30T10:${String(i)}${String(k)}:00Z`, tz: 'UTC' }, actual: { rpe: 8, rir: null } })),
  );
  return { workout: { session: {}, exercises, sets } as unknown as ContextWorkout, musclesOf: (id) => POOL.find((p) => p.exerciseId === id)?.info };
}

describe('suggestAddExercises', () => {
  it('lists what Time cut or Ben removed first, then weekly gaps, then more of the same muscles', () => {
    const r = suggestAddExercises({
      ...base,
      cut: [{ exerciseId: 'fly', by: 'left_out' }],
      focus: ['Biceps'],
      dayGroups: ['Triceps', 'Biceps'],
      weekly: [{ group: 'Triceps', done: 2, min: 6 }],
    });
    expect(ids(r)).toEqual(['fly', 'pushdown', 'curl']);
    expect(r.map((x) => x.kind)).toEqual(['cut', 'gap', 'accessory']);
    expect(r[0]?.why).toBe('Left out today');
    expect(r[1]?.why).toBe('Triceps 2 of 6 sets this week');
  });

  it('says Removed today for one Ben took out, and never suggests more than three', () => {
    const r = suggestAddExercises({ ...base, cut: [{ exerciseId: 'fly', by: 'removed' }, { exerciseId: 'curl', by: 'left_out' }, { exerciseId: 'pushdown', by: 'left_out' }, { exerciseId: 'lateral', by: 'left_out' }] });
    expect(r).toHaveLength(3);
    expect(r[0]?.why).toBe('Removed today');
  });

  it('leaves out exercises this gym cannot do', () => {
    const pool = POOL.map((p) => (p.exerciseId === 'fly' ? { ...p, doable: false } : p));
    expect(ids(suggestAddExercises({ ...base, pool, cut: [{ exerciseId: 'fly', by: 'left_out' }] }))).toEqual([]);
  });

  it('never suggests a pain-held movement, even one Ben cut (rule 9)', () => {
    const pool = POOL.map((p) => (p.exerciseId === 'curl' ? { ...p, painFlagged: true } : p));
    const r = suggestAddExercises({ ...base, pool, cut: [{ exerciseId: 'curl', by: 'left_out' }], focus: ['Biceps'], dayGroups: ['Biceps'], weekly: [{ group: 'Biceps', done: 0, min: 6 }] });
    expect(ids(r)).toEqual([]);
  });

  it('leaves out what is already in the workout', () => {
    const r = suggestAddExercises({ ...base, inWorkout: new Set(['curl']), focus: ['Biceps'], cut: [{ exerciseId: 'curl', by: 'removed' }] });
    expect(ids(r)).toEqual([]);
  });

  it('leaves out a muscle today already covers, counting a secondary muscle half', () => {
    const w = done([{ exerciseId: 'curl', sets: 6 }]);
    expect(ids(suggestAddExercises({ ...base, ...w, focus: ['Biceps'], cut: [{ exerciseId: 'curl', by: 'left_out' }] }))).toEqual([]);
    // 8 secondary-credit sets of a press count 4 for triceps (< 6): still offered.
    const press = { ...item('press', ['chest']), info: { primaryMuscles: ['chest'], secondaryMuscles: ['triceps'] } };
    const rows = done([{ exerciseId: 'press', sets: 8 }]);
    const musclesOf: SuggestInput['musclesOf'] = (id) => (id === 'press' ? press.info : POOL.find((p) => p.exerciseId === id)?.info);
    expect(ids(suggestAddExercises({ ...base, workout: rows.workout, musclesOf, focus: ['Triceps'] }))).toEqual(['pushdown']);
    // The chest is covered (8 direct): no fly.
    expect(ids(suggestAddExercises({ ...base, workout: rows.workout, musclesOf, cut: [{ exerciseId: 'fly', by: 'left_out' }] }))).toEqual([]);
  });

  it('suggests only accessories for a gap or a focus, one per muscle', () => {
    const pool = [...POOL, item('curl2', ['biceps'])];
    const r = suggestAddExercises({ ...base, pool, focus: ['Quads', 'Biceps'], dayGroups: ['Quads', 'Biceps'], weekly: [{ group: 'Quads', done: 0, min: 6 }, { group: 'Biceps', done: 1, min: 6 }] });
    expect(ids(r)).toEqual(['curl']);
  });

  it('puts the furthest-below muscle first and ignores gaps outside the plan day', () => {
    const r = suggestAddExercises({
      ...base,
      dayGroups: ['Biceps', 'Triceps'],
      weekly: [{ group: 'Biceps', done: 4, min: 6 }, { group: 'Triceps', done: 0, min: 6 }, { group: 'Chest', done: 0, min: 6 }],
    });
    expect(ids(r)).toEqual(['pushdown', 'curl']);
  });

  it('is the same every time', () => {
    const input = { ...base, focus: ['Biceps', 'Triceps'] as const, cut: [{ exerciseId: 'fly', by: 'left_out' as const }] };
    expect(suggestAddExercises({ ...input, focus: [...input.focus] })).toEqual(suggestAddExercises({ ...input, focus: [...input.focus] }));
  });

  it('starts a deload week with the deload rule sets', () => {
    expect(suggestedSets(false)).toBe(3);
    expect(suggestedSets(true)).toBe(2);
    expect(suggestAddExercises({ ...base, deload: true, cut: [{ exerciseId: 'fly', by: 'left_out' }] })[0]?.sets).toBe(2);
  });
});

describe('weeklyNeeds', () => {
  it('lists groups below the bottom of the direct range, none with no goal', () => {
    const totals = muscleSetTotals([{ info: { primaryMuscles: ['biceps'] }, sets: 7 }, { info: { primaryMuscles: ['triceps'] }, sets: 2 }]);
    const needs = weeklyNeeds(totals, 'muscle');
    expect(needs.find((n) => n.group === 'Biceps')).toBeUndefined();
    expect(needs.find((n) => n.group === 'Triceps')).toEqual({ group: 'Triceps', done: 2, min: 6 });
    expect(weeklyNeeds(totals, null)).toEqual([]);
  });
});

describe('suggestionLine', () => {
  it('shows load, reps and sets, est. when worked out', () => {
    expect(suggestionLine({ load: '40 kg', reps: { min: 8, max: 10 }, sets: 3, estimated: false })).toBe('40 kg × 8–10 · 3 sets');
    expect(suggestionLine({ load: '40 kg', reps: { min: 10, max: 10 }, sets: 3, estimated: true })).toBe('40 kg × 10 est. · 3 sets');
    expect(suggestionLine({ load: null, reps: null, sets: 1, estimated: false })).toBe('1 set');
  });
});
