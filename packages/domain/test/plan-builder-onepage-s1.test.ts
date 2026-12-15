import { describe, expect, it } from 'vitest';

import type { PlanDayDraft } from '@fizz/schemas';

import { directRange, muscleFlags, planMusclesLine, plannedMuscleSets, slotRows, type MuscleCreditInfo, type PlanMuscleDay } from '../src';

/**
 * S1 (plan-builder-onepage.md §8): `slotRows` moved out of `plan-muscles-service.ts` into `@fizz/domain` so both the
 * muscles service and the builder's `builderWeekView` (apps/mobile) read the same rows from a plan day's slots.
 */

const INFO: Record<string, MuscleCreditInfo> = {
  curl: { primaryMuscles: ['biceps'], secondaryMuscles: [] },
  row: { primaryMuscles: ['lats'], secondaryMuscles: ['biceps'] },
};
const infoOf = (id: string): MuscleCreditInfo | null => INFO[id] ?? null;

function day(slots: readonly { slotKey: string; exerciseId: string; order: number; main: boolean; supersetGroup: string | null; sets: number }[]): PlanDayDraft {
  return {
    index: 0,
    name: 'Day',
    splitDayId: null,
    focus: 'push',
    minutes: 30,
    checks: [],
    plan: {
      slots: slots.map((s) => ({ slotKey: s.slotKey, exerciseId: s.exerciseId, catalogueId: s.exerciseId, order: s.order, main: s.main, supersetGroup: s.supersetGroup, rev: 1, setTemplates: Array.from({ length: s.sets }, () => ({ setType: 'working' as const, reps: { min: 8, max: 8 }, durationS: null, targetRpe: 8, restS: 90 })) })),
    },
  };
}

describe('slotRows (moved to @fizz/domain)', () => {
  it('reads a day draft’s slots in order, with their working-set counts, main flag and superset label', () => {
    const d = day([
      { slotKey: 's2', exerciseId: 'row', order: 1, main: false, supersetGroup: 'A', sets: 3 },
      { slotKey: 's1', exerciseId: 'curl', order: 0, main: true, supersetGroup: null, sets: 4 },
    ]);
    expect(slotRows(d)).toEqual([
      { key: 's1', exerciseId: 'curl', sets: 4, main: true, order: 0, superset: null },
      { key: 's2', exerciseId: 'row', sets: 3, main: false, order: 1, superset: 'A' },
    ]);
  });

  it('never counts a warm-up set, only working sets', () => {
    const d: PlanDayDraft = {
      index: 0,
      name: 'Day',
      splitDayId: null,
      focus: 'push',
      minutes: 30,
      checks: [],
      plan: {
        slots: [{ slotKey: 's1', exerciseId: 'curl', catalogueId: 'curl', order: 0, main: false, supersetGroup: null, rev: 1, setTemplates: [{ setType: 'warmup', reps: { min: 10, max: 10 }, durationS: null, targetRpe: null, restS: 60 }, { setType: 'working', reps: { min: 8, max: 8 }, durationS: null, targetRpe: 8, restS: 90 }] }],
      },
    };
    expect(slotRows(d)[0]?.sets).toBe(1);
  });

  it('feeds the same muscle count as Plan › Muscles: the rows slotRows gives match what plannedMuscleSets/muscleFlags/planMusclesLine count', () => {
    const d = day([{ slotKey: 's1', exerciseId: 'curl', order: 0, main: true, supersetGroup: null, sets: 2 }]);
    const days: PlanMuscleDay[] = [{ dayIndex: 0, name: 'Day', minutes: 30, rows: slotRows(d) }];
    const totals = plannedMuscleSets(days, infoOf);
    expect(totals.get('Biceps')?.direct).toBe(2);
    const goal = { goal: 'muscle' as const, priorities: new Set<never>() };
    const flags = muscleFlags(totals, goal);
    expect(flags.find((f) => f.group === 'Biceps')).toMatchObject({ direct: 2, status: 'below' });
    expect(planMusclesLine(flags, goal.goal)).toContain('Biceps');
    expect(directRange(goal.goal, { priority: false, assisted: 0 })).toEqual({ min: 6, max: 10, why: 'goal' });
  });
});
