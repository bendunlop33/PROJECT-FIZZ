import { describe, expect, it } from 'vitest';

import { dumbbells, id } from './fixtures';
import { assist, bar, cable, context, INFO, lbRack, rack } from './builder-v3-fixture';
import {
  easierLoad,
  estimateBuilderSeconds,
  fitCarryOver,
  planStart,
  roundContextOf,
  settleWarmups,
  type BuilderSetRow,
  type BuilderSlot,
  type BuilderWorkout,
  type SlotLoadInput,
  type StartPlanInput,
} from '../src/index';

/** (Ben, 22 Dec) Effort, Time and Rest on today's draft: effort-today.md ET1–ET8, with its own worked examples (§2). */

const rack2 = dumbbells({ id: id(7750), loads: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34] });
type R = Partial<BuilderSetRow>;
const W = (load: number | null, reps: number, rpe: number | null = 8, over: R = {}): BuilderSetRow => ({ type: 'working', load, reps, rpe, ...over });
const slot = (exerciseId: string, rows: BuilderSetRow[], over: Partial<BuilderSlot> = {}): BuilderSlot => ({
  key: exerciseId, exerciseId, main: false, repRange: { min: 8, max: 12 }, rows, unit: 'kg', convention: 'total', source: 'rule', startLight: null, anchorE1rm: null, ...over,
});
const benchSlot = (over: Partial<BuilderSlot> = {}) =>
  slot('bench', [W(100, 6, 8, { type: 'top' }), ...[0, 1, 2].map(() => W(95, 8, 8, { type: 'backoff' }))], { main: true, anchorE1rm: 126.7, ...over });
const squatSlot = () => slot('squat', [W(140, 6, 8, { type: 'top' }), ...[0, 1, 2].map(() => W(132.5, 8, 8, { type: 'backoff' }))], { main: true, anchorE1rm: 177.3 });
const incline = () => slot('incline_db', [W(30, 8), W(30, 8), W(30, 8, 9)], { convention: 'per_hand' });
/** Lateral-raise-like: 10 kg each, next one down 8 (−20%). */
const raise = () => slot('hammer', [W(10, 12), W(10, 12), W(10, 12, 9)], { convention: 'per_hand' });
const fly = (rpe = 8) => slot('cable_fly', [W(20, 10), W(20, 10), W(20, 10, rpe)], { convention: 'stack' });
const pulldown = () => slot('lat_pulldown', [W(60, 10), W(60, 10), W(60, 10)], { convention: 'stack' });

const known = (value: number, reps: number, over: Partial<SlotLoadInput> = {}): Partial<SlotLoadInput> => ({
  lastTop: { value, reps, rpe: 8 }, ruleTarget: { value, reps, rpe: 8, yieldsToHistory: true }, ruleReps: { last: reps, goal: { min: 8, max: 12 }, range: { min: 8, max: 12 }, kind: 'goal', aim: reps, cap: 15 }, ...over,
});
const LOADS: Record<string, Partial<SlotLoadInput>> = {
  bench: known(100, 6),
  squat: known(140, 6, { equipment: { ...bar, maxLoad: 200 } as SlotLoadInput['equipment'] }),
  incline_db: known(30, 8, { equipment: rack2 }),
  hammer: known(10, 12, { equipment: rack2 }),
  cable_fly: known(20, 10),
  lat_pulldown: known(60, 10),
  pushdown: known(30, 10),
};
const workout = (...slots: BuilderSlot[]): BuilderWorkout => ({ blocks: slots.map((s) => ({ slots: [s], auto: false })), restLevel: 'normal' });
const input = (base: BuilderWorkout, over: Partial<StartPlanInput> = {}, loads: Record<string, Partial<SlotLoadInput>> = {}): StartPlanInput => ({
  base, effort: 'as_planned', minutes: null, planMinutes: 90, ctx: context({ ...LOADS, ...loads }), mainGroup: 'Chest', supersets: false, ...over,
});
const rowsOf = (w: BuilderWorkout, key: string): [number | null, number, number | null][] =>
  (w.blocks.flatMap((b) => b.slots).find((s) => s.key === key)?.rows ?? []).filter((r) => r.type !== 'warmup').map((r) => [r.load, r.reps, r.rpe]);
const run = (base: BuilderWorkout, over: Partial<StartPlanInput> = {}, loads: Record<string, Partial<SlotLoadInput>> = {}) => planStart(input(base, over, loads));

describe('ET2–ET4 Easier: the worked examples', () => {
  const p = run(workout(benchSlot(), incline(), raise()), { effort: 'easier' });
  it('bench: 95 × 6 @ 7, 2 back-offs at 90 × 8 @ 7', () => {
    expect(rowsOf(p.workout, 'bench')).toEqual([[95, 6, 7], [90, 8, 7], [90, 8, 7]]);
  });
  it('squat: 132.5 × 6 @ 7, 2 × 122.5 × 8 @ 7 (125 needs plates put on after 132.5)', () => {
    expect(rowsOf(run(workout(squatSlot()), { effort: 'easier' }).workout, 'squat')).toEqual([[132.5, 6, 7], [122.5, 8, 7], [122.5, 8, 7]]);
  });
  it('PC1: only plates off from the eased top; none within 10% of the plan: ET2’s number', () => {
    // 25s and one 1.25 a side: from 122.5 (2 × 25 + 1.25) the next one down by taking plates off is 120.
    const big = { ...bar, maxLoad: 300, plates: [{ mass: 25, count: 8 }, { mass: 5, count: 2 }, { mass: 1.25, count: 2 }] } as SlotLoadInput['equipment'];
    const s = (top: number, back: number) => slot('squat', [W(top, 6, 8, { type: 'top' }), W(back, 8, 8, { type: 'backoff' }), W(back, 8, 8, { type: 'backoff' })], { main: true });
    const at = (top: number, back: number) => rowsOf(run(workout(s(top, back)), { effort: 'easier' }, { squat: known(top, 6, { equipment: big }) }).workout, 'squat').map((r) => r[0]);
    const eased = at(132.5, 130);
    expect(eased[0]).toBeLessThan(132.5);
    expect(eased[1]).toBeLessThanOrEqual(eased[0] ?? 0);
    expect(eased[1]).toBeGreaterThanOrEqual(130 * 0.9);
    // Dumbbells and stacks have no plates: unchanged.
    expect(easierLoad(100, roundContextOf({ unit: 'kg', convention: 'stack', equipment: cable, coachTarget: null, planFirstLoad: null, ruleTarget: null, e1rm: null, startLightCeiling: null, painCap: null }))).toBe(95);
  });
  it('incline: 2 × 28 × 8 @ 7; a step over 10% keeps the load for a rep fewer', () => {
    expect(rowsOf(p.workout, 'incline_db')).toEqual([[28, 8, 7], [28, 8, 7]]);
    expect(rowsOf(p.workout, 'hammer')).toEqual([[10, 11, 7], [10, 11, 7]]);
  });
  it('says so, and stores the plan it was', () => {
    expect(p.line).toBe('Lighter, 3 fewer sets');
    expect(p.choice).toMatchObject({ effort: 'easier', minutes: null, restsS: {} });
    expect(p.choice.planned?.[0]).toEqual({
      exerciseId: 'bench',
      sets: [
        { setType: 'top', load: { value: 100, unit: 'kg', convention: 'total' }, reps: { min: 6, max: 6 }, rpe: 8 },
        ...[0, 1, 2].map(() => ({ setType: 'backoff', load: { value: 95, unit: 'kg', convention: 'total' }, reps: { min: 8, max: 8 }, rpe: 8 })),
      ],
    });
  });
});

describe('Easier: edges', () => {
  const easier = (s: BuilderSlot, loads: Partial<SlotLoadInput> = {}) => rowsOf(run(workout(s), { effort: 'easier' }, { [s.exerciseId]: { ...LOADS[s.exerciseId], ...loads } }).workout, s.key);
  it('keeps 2 sets, 2 back-offs and 3 straight main sets; 4 straight main sets lose one', () => {
    expect(easier(slot('cable_fly', [W(20, 10), W(20, 10)], { convention: 'stack' }))).toHaveLength(2);
    expect(easier(slot('bench', [W(100, 6, 8, { type: 'top' }), W(95, 8, 8, { type: 'backoff' }), W(95, 8, 8, { type: 'backoff' })], { main: true }))).toHaveLength(3);
    expect(easier(slot('bench', [W(100, 5), W(100, 5), W(100, 5)], { main: true }))).toEqual([[95, 5, 7], [95, 5, 7], [95, 5, 7]]);
    expect(easier(slot('bench', [W(100, 5), W(100, 5), W(100, 5), W(100, 5)], { main: true }))).toHaveLength(3);
  });
  it('RPE never goes below 6, and none stays none', () => {
    expect(easier(slot('cable_fly', [W(100, 10, 6.5), W(100, 10, null)], { convention: 'stack' }))).toEqual([[95, 10, 6], [95, 10, null]]);
    expect(easier(slot('cable_fly', [W(100, 10, 5), W(100, 10, 6)], { convention: 'stack' })).map((r) => r[2])).toEqual([5, 6]);
  });
  it('lb: the lb rack’s own steps', () => {
    expect(easier(slot('incline_db', [W(60, 8), W(60, 8)], { unit: 'lb', convention: 'per_hand' }), { unit: 'lb', equipment: lbRack })).toEqual([[55, 8, 7], [55, 8, 7]]);
  });
  it('assisted: one step more help; at the most help, a rep fewer', () => {
    const a = (kg: number) => easier(slot('assisted_pullup', [W(kg, 8), W(kg, 8)], { convention: 'assistance' }), { equipment: assist, convention: 'assistance' });
    const loads = [...a(20)];
    expect(loads[0]?.[0]).toBeGreaterThan(20);
    expect(loads[0]?.[1]).toBe(8);
    expect(a(40)).toEqual([[40, 7, 7], [40, 7, 7]]);
  });
  it('bodyweight, and bodyweight plus nothing: a rep fewer, never below 1', () => {
    expect(easier(slot('knee_raise', [W(null, 12), W(null, 1)], { convention: 'bodyweight' }), { equipment: null, convention: 'bodyweight' })).toEqual([[null, 11, 7], [null, 1, 7]]);
    expect(easier(slot('knee_raise', [W(0, 8), W(0, 8)], { convention: 'added' }), { equipment: null, convention: 'added', bodyweightExercise: true })[0]).toEqual([0, 7, 7]);
  });
  it('added weight steps on the gym’s dumbbells, else a rep fewer', () => {
    const r = easier(slot('knee_raise', [W(20, 8), W(20, 8)], { convention: 'added' }), { equipment: null, convention: 'added', bodyweightExercise: true, gymEquipment: [rack, bar] });
    expect(r[0]?.[0]).toBeLessThanOrEqual(20);
    expect((r[0]?.[0] ?? 0) < 20 || r[0]?.[1] === 7).toBe(true);
  });
  it('at the lightest load there is nothing lighter: a rep fewer', () => {
    expect(easier(slot('cable_fly', [W(5, 12), W(5, 12)], { convention: 'stack' }))).toEqual([[5, 11, 7], [5, 11, 7]]);
    expect(easierLoad(5, roundContextOf({ unit: 'kg', convention: 'stack', equipment: cable, coachTarget: null, planFirstLoad: null, ruleTarget: null, e1rm: null, startLightCeiling: null, painCap: null }))).toBeNull();
  });
  it('kg Ben typed, timed sets and cardio stay; a slot he edited keeps its sets and reps', () => {
    expect(easier(slot('cable_fly', [W(20, 10, 8, { typed: true }), W(100, 10)], { convention: 'stack' }))).toEqual([[20, 10, 8], [95, 10, 7]]);
    const plank = slot('crunch', [W(null, 1, null, { durationS: 60 }), W(null, 1, null, { durationS: 60 }), W(null, 1, null, { durationS: 60 })], { convention: 'bodyweight' });
    expect(run(workout(plank), { effort: 'easier' }).changes).toEqual([]);
    expect(easier(slot('cable_fly', [W(100, 10), W(100, 10), W(100, 10)], { convention: 'stack', touched: true }))).toEqual([[95, 10, 7], [95, 10, 7], [95, 10, 7]]);
  });
  it('an unknown load eases sets and effort only', () => {
    expect(easier(slot('cable_fly', [W(null, 10), W(null, 10), W(null, 10)], { convention: 'stack' }))).toEqual([[null, 10, 7], [null, 10, 7]]);
  });
  it('pain hold: still eases, never above the hold', () => {
    expect(easier(benchSlot(), { painCap: 100 })[0]).toEqual([95, 6, 7]);
  });
  it('deload week: loads and RPE stay, one set fewer, never below 2', () => {
    const d = slot('bench', [W(90, 6, 7, { type: 'top' }), W(85, 8, 7, { type: 'backoff' }), W(85, 8, 7, { type: 'backoff' })], { main: true });
    expect(easier(d, { deload: true })).toEqual([[90, 6, 7], [85, 8, 7]]);
    expect(easier(slot('cable_fly', [W(20, 10, 7), W(20, 10, 7)], { convention: 'stack' }), { deload: true })).toHaveLength(2);
  });
  it('a return: the lower of the two loads, never both cuts', () => {
    // 20 days off: the plan is already 10% down from what 126.7 est. gives, so Easier leaves it.
    expect(easier(slot('bench', [W(90, 6, 8, { type: 'top' })], { main: true }), { e1rmGapDays: 20, lastE1rm: 126.7 })).toEqual([[90, 6, 7]]);
    expect(easier(slot('bench', [W(100, 6, 8, { type: 'top' })], { main: true }), { e1rmGapDays: 20, lastE1rm: 126.7 })).toEqual([[95, 6, 7]]);
  });
  it('its cuts are today’s, and never a carry-over', () => {
    const p = run(workout(benchSlot(), incline(), fly()), { effort: 'easier' });
    const s = p.workout.blocks[1]?.slots[0];
    expect(s?.todayCut).toBe(1);
    expect(fitCarryOver(p.beforeFit, p.workout, p.workout.blocks.length > 0 ? context().info : () => null, 'Chest')).toBeNull();
    expect(p.timeFit).toBeNull();
  });
});

describe('ET5 Harder: main lift', () => {
  const harder = (s: BuilderSlot, loads: Partial<SlotLoadInput> = {}, over: Partial<StartPlanInput> = {}) => run(workout(s), { effort: 'harder', ...over }, { [s.exerciseId]: { ...LOADS[s.exerciseId], ...loads } });
  it('bench: one more rep @ 9, back-offs unchanged', () => {
    const p = harder(benchSlot());
    expect(rowsOf(p.workout, 'bench')).toEqual([[100, 7, 9], [95, 8, 8], [95, 8, 8], [95, 8, 8]]);
    expect(p.line).toBe('1 more rep');
    expect(p.choice.planned?.[0]?.change).toBe('rep');
  });
  it('squat: the next load (+1.8%) at the same reps', () => {
    const p = harder(squatSlot());
    expect(rowsOf(p.workout, 'squat')[0]).toEqual([142.5, 6, 9]);
    expect(rowsOf(p.workout, 'squat')[1]).toEqual([132.5, 8, 8]);
    expect(p.line).toBe('Heavier back squat');
    expect(p.choice.planned?.[0]?.change).toBe('load');
  });
  it('a load step needs last time’s RPE, a small jump, and today not already above last time', () => {
    const at = (l: Partial<SlotLoadInput>) => rowsOf(harder(squatSlot(), l).workout, 'squat')[0];
    expect(at({ lastTop: { value: 140, reps: 6 } })).toEqual([140, 7, 9]);
    expect(at({ lastTop: { value: 137.5, reps: 10, rpe: 6 } })).toEqual([140, 7, 9]);
    expect(at({ lastTop: { value: 140, reps: 6, rpe: 9 } })).toEqual([140, 7, 9]);
    expect(at({ lastTop: { value: 140, reps: 6, rpe: 8, hold: true } })).toEqual([140, 7, 9]);
    // 30 → 32.5 is 8.3%: never a step, however easy last time was.
    const light = slot('bench', [W(30, 6, 8, { type: 'top' })], { main: true });
    expect(rowsOf(harder(light, { lastTop: { value: 30, reps: 12, rpe: 6 } }).workout, 'bench')).toEqual([[30, 7, 9]]);
  });
  it('at the machine’s max: a rep, never past the max; at the rep cap: nothing', () => {
    const s = slot('leg_press', [W(100, 8, 8, { type: 'top' })], { main: true, convention: 'stack' });
    expect(rowsOf(harder(s, { ...known(100, 12), equipment: cable, convention: 'stack' }).workout, 'leg_press')).toEqual([[100, 9, 9]]);
    const capped = harder(s, { ...known(100, 8, { ruleReps: { last: 8, goal: { min: 3, max: 6 }, range: { min: 3, max: 6 }, kind: 'fixed', aim: 6, cap: 8 } }), equipment: cable, convention: 'stack' });
    expect(capped.harder).toMatchObject({ available: false, reason: 'rep_cap' });
  });
  it('straight-set main: the last set only; @ 9 already: nothing', () => {
    expect(rowsOf(harder(slot('bench', [W(100, 5), W(100, 5), W(100, 5)], { main: true })).workout, 'bench')).toEqual([[100, 5, 8], [100, 5, 8], [100, 6, 9]]);
    expect(harder(slot('bench', [W(100, 5), W(100, 5), W(100, 5, 9)], { main: true })).harder).toMatchObject({ available: false, reason: 'effort' });
  });
  it.each([
    ['pain', { painCap: 100 }],
    ['deload', { deload: true as const }],
    ['return', { e1rmGapDays: 14 }],
    ['no_history', { lastTop: null, ruleReps: null }],
    ['stalled', { lastTop: { value: 100, reps: 6, rpe: 8, stalled: true as const } }],
    ['missed', { ruleReps: { last: 5, goal: { min: 3, max: 6 }, range: { min: 3, max: 6 }, kind: 'fixed' as const, aim: 3, noHarder: 'missed' as const } }],
    ['est', { ruleReps: { last: 5, goal: { min: 3, max: 6 }, range: { min: 3, max: 6 }, kind: 'fixed' as const, aim: 3, noHarder: 'est' as const } }],
  ] as [string, Partial<SlotLoadInput>][])('ET7 %s: Harder is unavailable and nothing changes', (reason, l) => {
    const p = harder(benchSlot(), l);
    expect(p.harder).toMatchObject({ available: false, reason });
    expect(p.changes).toEqual([]);
    expect(p.line).toBeNull();
  });
  it('a load from an estimated max (`est.`) is never made harder; the others still are', () => {
    expect(run(workout(benchSlot({ source: 'calc' })), { effort: 'harder' }).harder).toMatchObject({ available: false, reason: 'est' });
    const p = run(workout(benchSlot({ source: 'calc' }), pulldown()), { effort: 'harder' });
    expect(rowsOf(p.workout, 'bench')).toEqual(rowsOf(workout(benchSlot()), 'bench'));
    expect(p.harder).toMatchObject({ available: true, blocked: [{ slotKey: 'bench', reason: 'est' }] });
  });
  it('pain with no movement chosen holds every exercise', () => {
    expect(run(workout(benchSlot(), fly()), { painUnspecified: true }).harder).toMatchObject({ available: false, reason: 'pain' });
  });
  it('a pain hold on one lift leaves the others to change', () => {
    const p = run(workout(benchSlot(), pulldown()), { effort: 'harder' }, { bench: { ...LOADS.bench, painCap: 100 } });
    expect(rowsOf(p.workout, 'bench')[0]).toEqual([100, 6, 8]);
    expect(p.harder.available).toBe(true);
  });
});

describe('ET6 Harder: accessories', () => {
  it('an extra set before the last, main group first, up to 8 direct sets for the muscle', () => {
    const p = run(workout(benchSlot(), incline(), raise()), { effort: 'harder' });
    // Chest: 4 + 3 = 7, so one more is allowed; the raise takes the second.
    expect(rowsOf(p.workout, 'incline_db')).toEqual([[30, 8, 8], [30, 8, 8], [30, 8, 8], [30, 8, 9]]);
    expect(rowsOf(p.workout, 'hammer')).toHaveLength(4);
    const full = run(workout(benchSlot(), incline(), fly()), { effort: 'harder' });
    expect(rowsOf(full.workout, 'incline_db').length + rowsOf(full.workout, 'cable_fly').length).toBe(6);
  });
  it('two at most; the rest get a rep on a last set at RPE 8 or easier; never a load', () => {
    const p = run(workout(pulldown(), raise(), slot('pushdown', [W(30, 10), W(30, 10), W(30, 10)], { convention: 'stack' }), slot('leg_ext', [W(50, 10), W(50, 10), W(50, 10, 9)], { convention: 'stack' })), { effort: 'harder', mainGroup: 'Back' }, { leg_ext: known(50, 10) });
    expect(rowsOf(p.workout, 'lat_pulldown')).toEqual([[60, 10, 8], [60, 10, 8], [60, 10, 8], [60, 10, 8]]);
    expect(rowsOf(p.workout, 'hammer')).toHaveLength(4);
    expect(rowsOf(p.workout, 'pushdown')).toEqual([[30, 10, 8], [30, 10, 8], [30, 11, 9]]);
    expect(rowsOf(p.workout, 'leg_ext')).toEqual([[50, 10, 8], [50, 10, 8], [50, 10, 9]]);
    expect(p.line).toBe('1 more rep, 2 more sets');
  });
  it('only in time left over: none in a tight time, and never on one Time trimmed', () => {
    const base = workout(benchSlot(), incline(), pulldown(), raise());
    const p = run(base, { effort: 'harder', minutes: 40 });
    const same = run(base, { minutes: 40 });
    const count = (w: BuilderWorkout) => w.blocks.flatMap((b) => b.slots).reduce((n, s) => n + s.rows.filter((r) => r.type !== 'warmup').length, 0);
    expect(count(p.workout)).toBe(count(same.workout));
    expect(rowsOf(p.workout, 'bench')[0]).toEqual([100, 7, 9]);
    expect(estimateBuilderSeconds(p.workout, context(LOADS))).toBeLessThanOrEqual(40 * 60 + 29);
  });
  it('4 sets on an exercise is the most; no leg set near a key run', () => {
    const four = slot('lat_pulldown', [W(60, 10), W(60, 10), W(60, 10), W(60, 10, 9)], { convention: 'stack' });
    expect(run(workout(four), { effort: 'harder' }).harder.available).toBe(false);
    const legs = workout(slot('leg_ext', [W(50, 10), W(50, 10), W(50, 10, 9)], { convention: 'stack' }));
    const l = { leg_ext: known(50, 10) };
    expect(run(legs, { effort: 'harder' }, l).harder.available).toBe(true);
    expect(run(legs, { effort: 'harder', holdLegs: true }, l).harder.available).toBe(false);
  });
});

describe('ET1, ET8: from the plan every time, with Time and rests', () => {
  const base = settleWarmups(workout(benchSlot(), incline(), pulldown(), raise(), fly()), context(LOADS));
  it('toggling back and forth never compounds, and the plan is never touched', () => {
    const before = JSON.stringify(base);
    const once = run(base, { effort: 'easier', minutes: 45 });
    run(base, { effort: 'harder' });
    expect(run(base, { effort: 'easier', minutes: 45 })).toEqual(once);
    const back = run(base);
    expect(back.changes).toEqual([]);
    expect(back.line).toBeNull();
    expect(back.workout).toEqual(base);
    expect(back.choice).toEqual({ effort: 'as_planned', minutes: null, restsS: {} });
    expect(JSON.stringify(base)).toBe(before);
  });
  it('Easier never raises a value and Harder never lowers one, at any time', () => {
    for (const minutes of [null, 30, 40, 50, 60, 120]) {
      const plan = run(base, { minutes }).workout;
      for (const effort of ['easier', 'harder'] as const) {
        const now = run(base, { minutes, effort }).workout;
        for (const s of now.blocks.flatMap((b) => b.slots)) {
          const was = rowsOf(plan, s.key);
          if (was.length === 0) continue;
          const mine = rowsOf(now, s.key);
          if (effort === 'harder') expect(mine.length).toBeGreaterThanOrEqual(was.length);
          for (const i of [0, mine.length - 1]) {
            const [a, b] = [mine[i], effort === 'harder' && i > 0 ? was.at(-1) : was[Math.min(i, was.length - 1)]];
            if (a === undefined || b === undefined) continue;
            const d = effort === 'easier' ? 1 : -1;
            expect((a[0] ?? 0) * d).toBeLessThanOrEqual((b[0] ?? 0) * d);
            expect(a[1] * d).toBeLessThanOrEqual(b[1] * d);
            expect((a[2] ?? 0) * d).toBeLessThanOrEqual((b[2] ?? 0) * d);
          }
        }
      }
    }
  });
  it('Easier’s cuts come first; the time it frees isn’t refilled unless Ben raises Time', () => {
    const n = (w: BuilderWorkout) => w.blocks.flatMap((b) => b.slots).reduce((m, s) => m + rowsOf(w, s.key).length, 0);
    const easy = run(base, { effort: 'easier' });
    expect(easy.minutes).toBeLessThan(run(base).minutes);
    expect(easy.workout.restLevel).toBe('normal');
    const more = run(base, { effort: 'easier', minutes: 120 });
    expect(n(more.workout)).toBeGreaterThan(n(easy.workout));
    // Time's own sets on an Easier day are Easier ones.
    for (const s of more.workout.blocks.flatMap((b) => b.slots)) for (const r of rowsOf(more.workout, s.key)) expect(r[2]).toBeLessThanOrEqual(7);
    expect(rowsOf(more.workout, 'bench').slice(1).every((r) => r[0] === 90)).toBe(true);
  });
  it('shorter Time: `Shorter rests, …`, with Time’s record for Undo', () => {
    const p = run(base, { minutes: 40 });
    expect(p.line).toMatch(/^Shorter rests/);
    expect(p.over).toBe(false);
    expect(p.timeFit?.base).toEqual(base);
    expect(p.choice.minutes).toBe(40);
  });
  it('his own rests are kept: sets give way, and the time still fits', () => {
    const long = run(base, { minutes: 50, restsS: { workingCompound: 240, workingIsolation: 240, top: null } });
    const slots = long.workout.blocks.flatMap((b) => b.slots);
    for (const s of slots.filter((x) => !x.main)) expect(s.restS?.working).toBe(240);
    expect(long.over).toBe(false);
    expect(long.changes).toContainEqual({ kind: 'rests', direction: 'longer' });
    expect(long.line).toMatch(/^Longer rests, .*(fewer set|no )/);
    expect(long.choice.restsS).toEqual({ workingCompound: 240, workingIsolation: 240 });
    const short = run(base, { restsS: { top: 90, backoff: 90, workingCompound: 60, workingIsolation: 45 } });
    expect(short.line).toBe('Shorter rests');
    expect(short.minutes).toBeLessThan(run(base).minutes);
  });
  it('a rest he set on one exercise stays', () => {
    const own = workout({ ...pulldown(), restS: { working: 75 } });
    expect(run(own, { restsS: { workingCompound: 180 } }).workout.blocks[0]?.slots[0]?.restS?.working).toBe(75);
  });
  it('supersets: a round’s rest, and Harder stays within the time', () => {
    const pair: BuilderWorkout = { restLevel: 'normal', blocks: [{ slots: [benchSlot()], auto: false }, { slots: [fly(), slot('pushdown', [W(30, 10), W(30, 10), W(30, 10)], { convention: 'stack' })], auto: false }] };
    const p = run(pair, { effort: 'harder', restsS: { round: 120 }, planMinutes: 60 });
    expect(p.workout.blocks[1]?.roundRestS).toBe(120);
    expect(p.workout.blocks[1]?.slots).toHaveLength(2);
    expect(p.over).toBe(false);
    expect(rowsOf(run(pair, { effort: 'easier' }).workout, 'pushdown')).toHaveLength(2);
  });
  it('names what goes', () => {
    const p = run(base, { minutes: 25 });
    expect(p.changes.some((c) => c.kind === 'dropped')).toBe(true);
    expect(p.line).toContain('no ');
    expect(Object.values(INFO).some((i) => p.line?.toLowerCase().includes(`no ${i.name.toLowerCase()}`))).toBe(true);
  });
  it('opens on the workout the page showed, and is measured from it', () => {
    const page = settleWarmups(workout(benchSlot(), incline(), pulldown(), raise(), fly(), slot('pushdown', [W(30, 10), W(30, 10), W(30, 10)], { convention: 'stack', touched: true })), context(LOADS));
    // Ben's additions run past the set-up's length: never cut to hold it, and nothing reads as changed.
    const p = run(page, { planMinutes: 30, opened: { minutes: null, workout: page, timeFit: null } });
    expect(p.workout).toBe(page);
    expect(p.line).toBeNull();
    expect(p.timeFit).toBeNull();
    // The page's own shorter workout at its Time stands, with its Time record; Harder pushes that one.
    const cut = run(base, { minutes: 40 });
    const opened = { minutes: 40, workout: cut.workout, timeFit: cut.timeFit };
    expect(run(base, { minutes: 40, opened }).workout).toBe(cut.workout);
    expect(run(base, { minutes: 40, opened }).line).toBe(cut.line);
    expect(rowsOf(run(base, { minutes: 40, opened, effort: 'harder' }).workout, 'bench')[0]).toEqual([100, 7, 9]);
    // Any other Time is worked out from the plan as always.
    expect(run(base, { minutes: 50, opened })).toEqual(run(base, { minutes: 50 }));
  });
});
