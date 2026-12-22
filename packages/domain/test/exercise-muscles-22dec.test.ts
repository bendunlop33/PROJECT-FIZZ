import type { Exercise } from '@fizz/schemas';
import { describe, expect, it } from 'vitest';

import { exercisePool, muscleSetTotals, starterExercises, withCatalogueMuscles } from '../src';

/**
 * (22 Dec) Why Plan › Muscles read `Triceps 0` with nothing from other lifts beside 10 chest and 10 shoulder sets: the
 * starter rows are saved without the muscles they also work. `exercisePool` fills them from the catalogue.
 */
const stored = starterExercises('2026-12-22T00:00:00.000Z');
const of = (rows: readonly Exercise[], key: string): Exercise => {
  const e = rows.find((x) => x.catalogueKey === key);
  if (e === undefined) throw new Error(key);
  return e;
};
const ALSO: Record<string, string[]> = { 'dumbbell-bench-press': ['front_delts', 'triceps'], 'dumbbell-seated-shoulder-press': ['side_delts', 'triceps'], 'barbell-bent-over-row': ['biceps'] };
const catalogue = stored.map((e): Exercise => ({ ...e, secondaryMuscles: ALSO[e.catalogueKey ?? ''] ?? [] }));

describe('exercisePool: the muscles an exercise also works', () => {
  it('10 chest and 10 shoulder press sets: Triceps 0 direct and 10 from other lifts, not nothing', () => {
    const week = (rows: readonly Exercise[]) => muscleSetTotals([{ info: of(rows, 'dumbbell-bench-press'), sets: 10 }, { info: of(rows, 'dumbbell-seated-shoulder-press'), sets: 10 }]);
    expect(week(stored).get('Triceps')).toBeUndefined();
    expect(week(exercisePool(stored, catalogue)).get('Triceps')).toEqual({ direct: 0, assisted: 10 });
  });

  it('keeps a saved list, an empty one too, and Ben’s own exercises; adds the catalogue’s not saved yet', () => {
    const bench = of(stored, 'dumbbell-bench-press');
    expect(withCatalogueMuscles({ ...bench, secondaryMuscles: [] }, of(catalogue, 'dumbbell-bench-press')).secondaryMuscles).toEqual([]);
    const own: Exercise = { ...bench, id: 'own', ownerId: 'ben', source: 'custom', catalogueKey: null };
    const pool = exercisePool([own], catalogue);
    expect(pool[0]).toBe(own);
    expect(pool).toHaveLength(catalogue.length + 1);
  });
});
