import { describe, expect, it } from 'vitest';
import { PB_SESSION_GROUP_CAP, pbDayEstimateS, pbFillShortVolume, type PbExercise, type PbFillDay } from '../src/plan-builder/engine';
import type { PbMuscle } from '../src/plan-builder/tables';

/** A minimal accessory exercise for the fill step (no real catalogue/kit needed: `pbDayEstimateS` only reads role/sets/reps). */
function acc(key: string, muscle: PbMuscle, sets: number): PbExercise {
  return { key, muscle, role: 'i', tags: [], sets, reps: 10, load: { kind: 'bodyweight' }, bodyweightMain: false, main: null, estimate: false, pair: null, why: '' };
}

const day = (...exercises: PbExercise[]): PbFillDay => ({ exercises });

/** ~135 s a working set at this role (45 s + rest), from `pbDayEstimateS`'s own estimate — one set's worth of room. */
const ONE_SET_S = 135;

describe('volume fill (Ben, 15 Dec: YOUR WEEK sits well under the session length)', () => {
  it('(a) a day well under budget with a short muscle gets extra sets on an existing exercise, bounded by limitS', () => {
    const days = [day(acc('chest-ex', 'Chest', 2), acc('back-ex', 'Back', 2))];
    const r = pbFillShortVolume(days, [undefined], { chart: ['Chest', 'Back'], ranges: { Chest: [4, 8] }, caps: [20], limitS: 2000, fillMinS: ONE_SET_S });
    expect(r.changed).toBe(true);
    expect(r.days[0]?.exercises[0]).toMatchObject({ key: 'chest-ex', sets: 4 });
    expect(r.days[0]?.exercises[1]).toMatchObject({ key: 'back-ex', sets: 2 }); // untouched: not short
    expect(r.weekly.Chest).toBe(4);
    expect(r.short).not.toContain('Chest');
    // Never a new exercise.
    expect(r.days[0]?.exercises).toHaveLength(2);
    // Never past the budget.
    expect(pbDayEstimateS(r.days[0] as PbFillDay, undefined)).toBeLessThanOrEqual(2000);
  });

  it('(b) a day under budget with no short muscle is left unchanged', () => {
    const days = [day(acc('chest-ex', 'Chest', 2), acc('back-ex', 'Back', 2))];
    const r = pbFillShortVolume(days, [undefined], { chart: ['Chest', 'Back'], ranges: { Chest: [1, 8], Back: [1, 8] }, caps: [20], limitS: 2000, fillMinS: ONE_SET_S });
    expect(r.changed).toBe(false);
    expect(r.days).toEqual(days);
  });

  it('(c) a day already at/over budget is unaffected, even with a short muscle', () => {
    const days = [day(acc('chest-ex', 'Chest', 2), acc('back-ex', 'Back', 2))];
    const est = pbDayEstimateS(days[0] as PbFillDay, undefined);
    const r = pbFillShortVolume(days, [undefined], { chart: ['Chest', 'Back'], ranges: { Chest: [4, 8] }, caps: [20], limitS: est - 1, fillMinS: ONE_SET_S });
    expect(r.changed).toBe(false);
    expect(r.days).toEqual(days);
  });

  it('(d) deterministic: the same input gives the same output, repeatedly', () => {
    const days = [day(acc('chest-ex', 'Chest', 2), acc('back-ex', 'Back', 2)), day(acc('quad-ex', 'Quads', 2))];
    const opts = { chart: ['Chest', 'Back', 'Quads'] as PbMuscle[], ranges: { Chest: [4, 8], Quads: [6, 10] } as Partial<Record<PbMuscle, readonly [number, number]>>, caps: [20, 20], limitS: 2000, fillMinS: ONE_SET_S };
    const r1 = pbFillShortVolume(days, [undefined, undefined], opts);
    const r2 = pbFillShortVolume(days, [undefined, undefined], opts);
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
  });

  it('never exceeds the day’s own set cap (`caps[i]`), even with plenty of time left', () => {
    const days = [day(acc('chest-ex', 'Chest', 2), acc('back-ex', 'Back', 2))];
    const r = pbFillShortVolume(days, [undefined], { chart: ['Chest', 'Back'], ranges: { Chest: [8, 12] }, caps: [5], limitS: 5000, fillMinS: ONE_SET_S });
    const total = r.days[0]?.exercises.reduce((s, e) => s + e.sets, 0) ?? 0;
    expect(total).toBeLessThanOrEqual(5);
  });

  it('never exceeds the per-exercise cap (10 sets) or the per-session muscle cap (8 sets, `PB_SESSION_GROUP_CAP`)', () => {
    const days = [day(acc('chest-ex', 'Chest', PB_SESSION_GROUP_CAP - 1), acc('back-ex', 'Back', 2))];
    const r = pbFillShortVolume(days, [undefined], { chart: ['Chest', 'Back'], ranges: { Chest: [20, 24] }, caps: [40], limitS: 50_000, fillMinS: ONE_SET_S });
    const chest = r.days[0]?.exercises.find((e) => e.key === 'chest-ex');
    expect(chest?.sets).toBeLessThanOrEqual(PB_SESSION_GROUP_CAP);
    expect(chest?.sets).toBeLessThanOrEqual(10);
  });

  it('with no eligible exercise for the short muscle on that day, the day is left unchanged', () => {
    // Quads is short, but this day has no Quads exercise to add a set to (never a new exercise).
    const days = [day(acc('chest-ex', 'Chest', 2))];
    const r = pbFillShortVolume(days, [undefined], { chart: ['Chest', 'Quads'], ranges: { Chest: [1, 8], Quads: [6, 10] }, caps: [20], limitS: 2000, fillMinS: ONE_SET_S });
    expect(r.changed).toBe(false);
    expect(r.days).toEqual(days);
    expect(r.short).toContain('Quads');
  });
});
