import { describe, expect, it } from 'vitest';
import type { WorkoutReviewChange } from '@fizz/schemas';

import { buildPlanFromAnswers, catalogueExerciseId, pbCarry, pbDayName, pbExerciseId, PB_EX, type PbCarryInput, type PbDay, type PbPlan } from '../src';
import { answers, HISTORY_OF, KIT_OF, NOW } from './plan-builder-fixture';

/** (22 Dec, coach-review §5) Applied review changes on a new block: they win, within the gym's equipment and pain. */
const KEYS = new Map(Object.values(PB_EX).flatMap((l) => l.map((x) => [catalogueExerciseId(x.key), x.key] as const)));
const input = (over: Partial<PbCarryInput> = {}): PbCarryInput => ({ answers: answers(), profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: NOW, keyOf: (id) => KEYS.get(id) ?? null, muscleOf: () => null, ...over });
const PLAN: PbPlan = buildPlanFromAnswers(input());
const ex = (key: string) => catalogueExerciseId(key);
const day = PLAN.days[0] as PbDay;
const NAME = pbDayName(day);
const keys = (p: PbPlan, i = 0) => p.days[i]?.exercises.map((e) => e.key) ?? [];
const last = day.exercises.at(-1);
if (last === undefined) throw new Error('empty day');
const FREE = ['cable-face-pull', 'cable-fly', 'cable-crunch', 'barbell-curl'].find((k) => !PLAN.days.some((d) => d.exercises.some((e) => e.key === k))) ?? '';
const carry = (changes: WorkoutReviewChange[], over: Partial<PbCarryInput> = {}) => pbCarry(PLAN, changes.map((change, i) => ({ actionId: `a${String(i)}`, change, atUtc: `2026-10-0${String(i + 1)}T10:00:00.000Z` })), input(over));

describe('pbCarry', () => {
  it('nothing applied: the very same plan', () => {
    expect(carry([]).plan).toBe(PLAN);
  });

  it('sets, a move and an add, each over what was built; the week’s sets and the day’s minutes follow; the plan given is untouched', () => {
    const was = JSON.stringify(PLAN);
    const r = carry([{ type: 'sets', day: NAME, exerciseId: ex(last.key), sets: last.sets + 2 }, { type: 'move', day: NAME, exerciseId: ex(last.key), position: 1 }, { type: 'add', day: NAME, exerciseId: ex(FREE), sets: 3, reps: 15 }]);
    expect(r.left).toEqual([]);
    expect(keys(r.plan)).toEqual([last.key, ...keys(PLAN).slice(0, -1), FREE]);
    expect(r.plan.days[0]?.exercises[0]?.sets).toBe(last.sets + 2);
    expect(r.plan.days[0]?.exercises.at(-1)).toMatchObject({ sets: 3, reps: 15, role: 'i' });
    expect(r.plan.days[0]?.minutes).toBeGreaterThan(day.minutes);
    expect(r.made.map((m) => m.days)).toEqual([[{ index: day.index, sets: last.sets }], [{ index: day.index, position: day.exercises.length }], [{ index: day.index, sets: null }]]);
    expect(JSON.stringify(PLAN)).toBe(was);
    // The other days are the ones built.
    expect(r.plan.days.slice(1)).toEqual(PLAN.days.slice(1));
  });

  it('later ones win over earlier ones, whatever order they come in', () => {
    const at = (sets: number, atUtc: string) => ({ actionId: atUtc, change: { type: 'sets' as const, day: NAME, exerciseId: ex(last.key), sets }, atUtc });
    expect(pbCarry(PLAN, [at(5, '2026-10-09T10:00:00.000Z'), at(2, '2026-10-01T10:00:00.000Z')], input()).plan.days[0]?.exercises.at(-1)?.sets).toBe(5);
  });

  it('a swap goes everywhere, the main lift’s with a weight this gym makes', () => {
    const main = day.exercises.find((e) => e.role === 'main');
    const to = ['machine-leg-press', 'dumbbell-seated-shoulder-press', 'dumbbell-incline-bench-press'].find((k) => !keys(PLAN).includes(k)) ?? '';
    const r = carry([{ type: 'swap', removeExerciseId: ex(main?.key ?? ''), addExerciseId: ex(to) }]);
    expect(r.plan.days.flatMap((d) => d.exercises.map((e) => e.key))).not.toContain(main?.key);
    const now = r.plan.days[0]?.exercises.find((e) => e.key === to);
    expect(now).toMatchObject({ role: 'main', sets: main?.sets });
    const kit = KIT_OF(to);
    if (now?.load.kind !== 'kg' || kit === null || kit === 'bodyweight') throw new Error('no weight');
    expect(kit.loads).toContain(now.load.value);
  });

  it('a swap to an exercise the day already has leaves it once', () => {
    const [a, b] = [keys(PLAN).at(-1) ?? '', keys(PLAN).at(-2) ?? ''];
    const r = carry([{ type: 'swap', removeExerciseId: ex(a), addExerciseId: ex(b) }]);
    expect(keys(r.plan)).toEqual(keys(PLAN).slice(0, -1));
    expect(r.made[0]?.days[0]).toMatchObject({ index: day.index, merged: true });
  });

  it('pain, the gym and not preferred keep it out, and say which; less work on a painful lift still goes in', () => {
    const add: WorkoutReviewChange = { type: 'add', day: NAME, exerciseId: ex(FREE), sets: 3, reps: 12 };
    const sets = (n: number): WorkoutReviewChange => ({ type: 'sets', day: NAME, exerciseId: ex(last.key), sets: n });
    const why = (r: ReturnType<typeof carry>) => r.left.map((l) => l.why);
    expect(why(carry([add], { painHeld: new Set([FREE]) }))).toEqual(['pain']);
    expect(why(carry([sets(last.sets + 1)], { painHeld: new Set([last.key]) }))).toEqual(['pain']);
    const fewer = carry([sets(1)], { painHeld: new Set([last.key]) });
    expect([why(fewer), fewer.plan.days[0]?.exercises.at(-1)?.sets]).toEqual([[], 1]);
    expect(why(carry([add], { kitOf: (k) => (k === FREE ? null : KIT_OF(k)) }))).toEqual(['gym']);
    expect(carry([add], { kitOf: (k) => (k === FREE ? null : KIT_OF(k)) }).plan).toBe(PLAN);
  });

  it('a day or exercise the new block has not got is left, not guessed', () => {
    expect(carry([{ type: 'sets', day: 'Yoga', exerciseId: ex(last.key), sets: 5 }, { type: 'sets', day: NAME, exerciseId: ex(FREE), sets: 5 }]).left.map((l) => l.why)).toEqual(['gone', 'gone']);
  });

  it('an exercise of Ben’s own keeps its own ID', () => {
    const own = '00000000-0000-4000-8000-00000000abcd';
    const r = carry([{ type: 'add', day: NAME, exerciseId: own, sets: 2, reps: 10 }], { keyOf: (id) => (id === own ? own : null), kitOf: (k) => (k === own ? 'bodyweight' : KIT_OF(k)), muscleOf: () => 'Chest' });
    const e = r.plan.days[0]?.exercises.at(-1);
    expect(e === undefined ? null : pbExerciseId(e)).toBe(own);
    expect(e?.muscle).toBe('Chest');
  });
});
