import { describe, expect, it } from 'vitest';
import type { SessionAggregate, SetType } from '@fizz/schemas';

import { leftRestCommand, leftRestRows, reduceSession } from '../src/index';
import { at, id, kg, OWNER } from './fixtures';

/** (Ben, 22 Dec) `⋯ › Rest` in the workout: the Start sheet's rows for the sets left; done sets never change (rule 2). */
const SESSION = id(9300);
interface Ex { types: SetType[]; done?: number; group?: string }

function workout(exs: Ex[]): SessionAggregate {
  const exercises = exs.map((e, n) => ({ id: id(100 + n), sessionId: SESSION, exerciseId: id(1000 + n), exerciseName: `E${String(n)}`, measurement: 'reps' as const, laterality: 'bilateral' as const, equipmentId: null, loadConvention: 'total' as const, unit: 'kg' as const, order: n, supersetGroup: e.group ?? null, transitionRestS: null, progressionRuleId: null }));
  const sets = exs.flatMap((e, n) =>
    e.types.map((setType, i) => {
      const done = i < (e.done ?? 0);
      return { id: id(200 + n * 20 + i), sessionId: SESSION, sessionExerciseId: id(100 + n), index: i, setType, status: done ? ('completed' as const) : ('pending' as const), side: null, pairedWithSetId: null, planned: { load: kg(60), reps: { min: 8, max: 8 }, durationS: null, rpe: null, rir: null, source: 'built_in_rule' as const }, rest: { seconds: 90 + n * 15, source: 'global_default' as const, sourceLabel: 'Default' }, actual: done ? { load: kg(60), reps: 8, durationS: null, rpe: null, rir: null } : null, completedAt: done ? at(i) : null, note: null, undoCount: 0, version: 1 };
    }),
  );
  return { session: { id: SESSION, ownerId: OWNER, gymId: null, routineId: null, routineName: 'Push', status: 'active', startedAt: at(0), endedAt: null, activeSetId: null, checkIn: null, pause: null, pauses: [], version: 3 }, exercises, sets, restTimer: null, workInterval: null, processedOps: {} } as unknown as SessionAggregate;
}
const rowsOf = (a: SessionAggregate) => leftRestRows(a, (e) => e === id(1000) || e === id(1001), new Set([id(1000)]));

describe('rests for the sets left', () => {
  it('splits as the Start sheet does; warm-ups, drops, the set before a drop and done sets are left out', () => {
    const a = workout([{ types: ['warmup', 'working', 'working'], done: 2 }, { types: ['working', 'working'] }, { types: ['working', 'working', 'drop'] }, { types: ['working'], group: 'g' }, { types: ['working', 'working'], group: 'g' }]);
    expect(rowsOf(a).map((r) => [r.label, r.seconds, r.setIds.length])).toEqual([
      ['Top set', 90, 1],
      ['Compound', 105, 2],
      ['Isolation', 120, 1],
      ['Superset round', 150, 2],
    ]);
  });

  it('one write for all of a row’s sets: done ones untouched, a retry is a duplicate, a stale one refused', () => {
    const a = workout([{ types: ['working', 'working', 'working'], done: 1 }, { types: ['working'] }]);
    const row = rowsOf(a)[0];
    const cmd = row === undefined ? null : leftRestCommand(a, row, 180, { opId: 'rest-1', at: at(60) });
    if (cmd === null) throw new Error('no row');
    const r = reduceSession(a, cmd);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.state.sets.map((s) => s.rest.seconds)).toEqual([90, 180, 180, 105]);
    expect(r.state.sets[0]).toEqual(a.sets[0]);
    expect(r.state.session.version).toBe(4);
    const again = reduceSession(r.state, cmd);
    expect(again.ok && again.duplicate).toBe(true);
    expect(reduceSession(r.state, { ...cmd, opId: 'rest-2' })).toMatchObject({ ok: false, error: { code: 'stale_version' } });
  });

  it('nothing left: no rows', () => {
    expect(rowsOf(workout([{ types: ['working'], done: 1 }]))).toEqual([]);
  });
});
