import { describe, expect, it } from 'vitest';

import { builderLoad, repsAtLeastLast, setRowsFor, type SlotLoadInput } from '../src/index';
import { bar, coarseBar, loadInput } from './builder-v3-fixture';

/** Ben, 21 Dec: shoulder press 30 kg x 10 last time (two sets, so the rule holds at 30), a main lift with a top set of 6. */
const press = (over: Partial<SlotLoadInput> = {}): SlotLoadInput =>
  loadInput({ equipment: bar, ruleTarget: { value: 30, reps: 10, rpe: 8, yieldsToHistory: true }, e1rm: 40, lastE1rm: 40, lastTop: { value: 30, reps: 10 }, ...over });
const top = { reps: 6, rpe: 8 };

describe('never last time\u2019s load for fewer reps (Ben, 21 Dec)', () => {
  it('goes to the next load up, and the back-offs follow it', () => {
    expect(builderLoad(press(), top).working).toBe(32.5);
    const rows = setRowsFor({ main: true, role: 'compound', barbell: true, workingSets: 3, repRange: { min: 6, max: 8 }, load: press() }).rows;
    expect(rows.find((r) => r.type === 'top')).toMatchObject({ reps: 6, load: 32.5 });
    expect(rows.filter((r) => r.type === 'backoff').map((r) => [r.reps, r.load])).toEqual([[8, 30], [8, 30]]);
  });

  it('as many reps as last time keeps the rule\u2019s load', () => {
    expect(builderLoad(press(), { reps: 10, rpe: 8 }).working).toBe(30);
  });

  it('a jump too big for the gym keeps the load and last time\u2019s reps', () => {
    // 5 kg steps: 35 x 6 asks more than 30 x 8 did.
    const load = press({ equipment: coarseBar, lastTop: { value: 30, reps: 8 }, ruleTarget: { value: 30, reps: 8, rpe: 8, yieldsToHistory: true } });
    expect(builderLoad(load, top).working).toBe(30);
    expect(repsAtLeastLast({ min: 6, max: 8 }, load)).toEqual({ min: 8, max: 8 });
    expect(repsAtLeastLast({ min: 6, max: 8 }, press())).toEqual({ min: 6, max: 8 });
  });

  it.each([
    ['pain hold', { painCap: 30 }],
    ['a miss or reduction', { ruleTarget: { value: 30, reps: 10, rpe: 8 } }],
    ['a gap of 14 days', { e1rmGapDays: 14 }],
    ['no last session', { lastTop: null }],
  ] as [string, Partial<SlotLoadInput>][])('%s: unchanged', (_, over) => {
    const without = builderLoad(press({ ...over, lastTop: null }), top);
    expect(builderLoad(press(over), top)).toEqual(without);
    expect(repsAtLeastLast({ min: 6, max: 8 }, press(over))).toEqual({ min: 6, max: 8 });
  });

  it('a coach target stands', () => {
    expect(builderLoad(press({ coachTarget: { value: 27.5, reps: 6, rpe: 8 } }), top)).toMatchObject({ source: 'coach_target', working: 27.5 });
  });

  it('a deload week is still lighter than last time', () => {
    expect(builderLoad(press({ deload: true }), top).working).toBeLessThan(30);
    expect(repsAtLeastLast({ min: 6, max: 8 }, press({ deload: true }))).toEqual({ min: 6, max: 8 });
  });
});
