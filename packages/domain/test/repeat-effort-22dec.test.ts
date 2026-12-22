import { describe, expect, it } from 'vitest';
import type { AsPlannedSet, Exercise, SessionAggregate, SessionStartChoice } from '@fizz/schemas';

import { startWorkout, startWorkoutFromSession, type RepeatInput } from '../src/index';
import { at, barbell, dumbbells, exercise, GYM, idGen, kg, profile, routine, routineExercise, stack, template, values } from './fixtures';
import { apply, BENCH, exercises, FACE, HANG, logCmd, ROW, setsFor, startFixture } from './session-fixture';

/** (Review build-22dec, 1) The next workout after an Easier or Harder one that was cut short: the plan's sets once, never the changed ones. */

const set = (load: number, convention: 'total' | 'stack' | 'per_hand', min: number, max: number): AsPlannedSet => ({ setType: 'working', load: kg(load, convention), reps: { min, max }, rpe: 8 });
const planned = [
  { exerciseId: BENCH, sets: [set(100, 'total', 5, 8), set(100, 'total', 5, 8)] },
  { exerciseId: ROW, sets: [set(50, 'stack', 10, 12), set(50, 'stack', 10, 12)] },
  { exerciseId: FACE, sets: [set(20, 'stack', 12, 15), set(20, 'stack', 12, 15)] },
];
const choice = (effort: 'easier' | 'harder'): SessionStartChoice => ({ effort, minutes: null, restsS: {}, planned });

/** Push A (bench, a row and face pull superset, a timed hang) with its loads moved by the effort. */
function moved(effort: 'easier' | 'harder'): SessionAggregate {
  const s = startFixture().state;
  const by = effort === 'easier' ? -5 : 5;
  return {
    ...s,
    session: { ...s.session, startChoice: choice(effort) },
    sets: s.sets.map((x) => (x.setType === 'warmup' || x.planned.load === null ? x : { ...x, planned: { ...x.planned, load: { ...x.planned.load, value: x.planned.load.value + by } } })),
  };
}
const finish = (s: SessionAggregate) => apply(s, { type: 'finish', at: at(900), opId: 'fin', expectedVersion: s.session.version, endedAt: null });
const again = (source: SessionAggregate, extra: Partial<RepeatInput> = {}) =>
  startWorkoutFromSession({ opId: 'next', owner: profile(), gymId: GYM, source, exercises, gymEquipment: [barbell(), stack()], at: at(86_400), newId: idGen(40_000), includeNotDone: true, ...extra }).aggregate;
const work = (a: SessionAggregate, exerciseId: string) => setsFor(a, exerciseId).filter((x) => x.setType !== 'warmup').map((x) => x.planned.load?.value ?? null);

describe.each(['easier', 'harder'] as const)('after a cut-short %s workout', (effort) => {
  it('nothing reached past the first set: every exercise once, as planned, in order, the superset kept', () => {
    let s = moved(effort);
    s = apply(s, logCmd(setsFor(s, BENCH)[1]?.id ?? '', values(kg(effort === 'easier' ? 95 : 105), 8), 10));
    const out = again(finish(s));
    expect(out.exercises.map((e) => e.exerciseId)).toEqual([BENCH, ROW, FACE, HANG]);
    expect([BENCH, ROW, FACE].map((id) => work(out, id))).toEqual([[100, 100], [50, 50], [20, 20]]);
    const [row, face] = [ROW, FACE].map((id) => out.exercises.find((e) => e.exerciseId === id)?.supersetGroup);
    expect(row).not.toBeNull();
    expect(row).toBe(face);
    // A timed exercise isn't changed by Effort: its own set, once.
    expect(setsFor(out, HANG).map((x) => x.planned.durationS)).toEqual([45]);
  });

  it('the rule’s target wins for the sets it has; the rest are the as-planned ones', () => {
    let s = moved(effort);
    s = apply(s, logCmd(setsFor(s, BENCH)[1]?.id ?? '', values(kg(95), 8), 10));
    const source = finish(s);
    const base = setsFor(source, BENCH)[1]?.planned;
    if (base === undefined) throw new Error('no set');
    const target = (load: number) => ({ setType: 'working' as const, planned: { ...base, load: kg(load) } });
    expect(work(again(source, { targets: new Map([[BENCH, [target(102.5)]]]) }), BENCH)).toEqual([102.5, 100]);
    // A rule that already has every set: nothing is added to it.
    expect(work(again(source, { targets: new Map([[BENCH, [target(102.5), target(102.5)]]]) }), BENCH)).toEqual([102.5, 102.5]);
  });

  it('a skipped warm-up never takes a working set away; a skipped working set stays out of a normal repeat', () => {
    let s = moved(effort);
    for (const i of [1, 2]) s = apply(s, logCmd(setsFor(s, BENCH)[i]?.id ?? '', values(kg(95), 8), 10 * i));
    s = apply(s, logCmd(setsFor(s, ROW)[0]?.id ?? '', values(kg(45, 'stack'), 10), 100));
    s = apply(s, { type: 'skip_exercise', at: at(110), opId: 'skip-row', sessionExerciseId: s.exercises.find((e) => e.exerciseId === ROW)?.id ?? '' });
    const out = again(finish(s), { includeNotDone: false });
    expect(work(out, BENCH)).toEqual([100, 100]);
    expect(work(out, ROW)).toEqual([50]);
  });

  it('one-sided sets count once: left done, right skipped, the rest not reached', () => {
    const SPLIT: Exercise = exercise(230, 'Split squat', { compatibleEquipment: ['dumbbells'], defaultLoadConvention: 'per_hand', laterality: 'unilateral' });
    const own = new Map([[SPLIT.id, SPLIT]]);
    const rack = dumbbells();
    const r = routine([routineExercise(700, { exerciseId: SPLIT.id, equipmentId: rack.id, order: 0, setTemplates: [7001, 7002, 7003].map((n) => template(n, { targetLoad: kg(effort === 'easier' ? 12.5 : 17.5, 'per_hand'), targetReps: { min: 8, max: 10 } })) })]);
    let s = startWorkout({ opId: 's', owner: profile(), gymId: GYM, routine: r, exercises: own, gymEquipment: [rack], at: at(0), newId: idGen() }).aggregate;
    s = { ...s, session: { ...s.session, startChoice: { ...choice(effort), planned: [{ exerciseId: SPLIT.id, sets: [1, 2, 3].map(() => set(15, 'per_hand', 8, 10)) }] } } };
    s = apply(s, logCmd(setsFor(s, SPLIT.id)[0]?.id ?? '', values(kg(12.5, 'per_hand'), 8), 10, 'left', 'left'));
    const done = finish(s);
    for (const includeNotDone of [true, false]) {
      const out = again(done, { exercises: own, gymEquipment: [rack], includeNotDone });
      expect(work(out, SPLIT.id), String(includeNotDone)).toEqual(includeNotDone ? [15, 15, 15] : [15]);
    }
  });
});
