import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, describe, expect, it } from 'vitest';

import type { CoachModelPort, ModelEvent, ModelRequest } from '@fizz/coach';
import { catalogueExerciseId, slotsOf } from '@fizz/domain';
import type { TrainingReviewChange } from '@fizz/schemas';

import { pointChangeTitle } from '../src/reviews/review-changes';
import type { AppServices } from '../src/services/app-services';
import { benWithBlocks, DAY, logPlanDay, type BlockBen } from './block-seed';
import { CONNECTED, toolCall, trainingAnswer, workoutAnswer } from './coach-model';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

const CATALOGUE = join(import.meta.dirname, '../../../packages/catalogue/data/exercises');

/** Where a review's Apply lands (coach-review-22dec §5), in the whole app on real SQLite. */
class Coach implements CoachModelPort {
  changes: TrainingReviewChange[] = [];
  workoutChange: Extract<TrainingReviewChange, { type: 'move' | 'sets' | 'swap' | 'add' }> | null = null;
  readonly asked: string[] = [];
  async *stream(r: ModelRequest): AsyncIterable<ModelEvent> {
    await Promise.resolve();
    const tool = typeof r.toolChoice === 'object' ? r.toolChoice.name : '';
    this.asked.push(r.input.map((i) => (i.type === 'message' ? i.content : '')).join('\n'));
    if (tool === 'training_review') yield* toolCall(tool, trainingAnswer({ headline: 'A steady run.', changes: this.changes.map((change) => ({ change, why: 'It would help.' })) }));
    else if (tool === 'workout_review' && this.workoutChange !== null) yield* toolCall(tool, workoutAnswer({ suggestion: { change: this.workoutChange, why: 'It would help.' } }));
    else yield { type: 'error', error: 'unavailable' };
  }
}

let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});
const withCoach = (model: Coach) => ({ coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });

/** Every stored row of these tables, as written. */
function rows(h: Harness, table: 'routines' | 'plan_drafts' | 'sessions'): Map<string, string> {
  const db = new DatabaseSync(join(h.dir, readdirSync(h.dir).find((n) => /^training-\d+\.db$/.test(n)) ?? ''), { readOnly: true });
  const out = new Map((db.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[]).map((r) => [String(r['id']), JSON.stringify(r)]));
  db.close();
  return out;
}

type Day = NonNullable<Awaited<ReturnType<AppServices['planSwap']['context']>>>['days'][number];
const days = async (s: AppServices): Promise<Day[]> => (await s.planSwap.context())?.days ?? [];
const names = (d: Day | undefined): string[] => d?.exercises.map((e) => e.name) ?? [];
const KEYS: Record<string, string> = Object.fromEntries(
  readdirSync(CATALOGUE).filter((f) => f.endsWith('.json')).map((f) => {
    const e = JSON.parse(readFileSync(join(CATALOGUE, f), 'utf8')) as { name: string };
    return [e.name, f.replace('.json', '')];
  }),
);
/** The phone's ID of an exercise by name: his own row, else the catalogue's. */
const idOf = async (s: AppServices, name: string): Promise<string> => {
  const ctx = (await s.planSwap.context())?.days.flatMap((d) => d.exercises).find((e) => e.name === name)?.catalogueId ?? KEYS[name];
  if (ctx === undefined) throw new Error(`no ${name}`);
  return /^[0-9a-f-]{36}$/.test(ctx) ? ctx : catalogueExerciseId(ctx);
};

/** Block 3 with a day of at least four exercises, and a move, sets and an add for it. */
async function planned(model: Coach) {
  const b = await benWithBlocks(withCoach(model));
  open.push(b.h);
  const day = (await days(b.s)).find((d) => d.exercises.length >= 4 && !names(d).includes('Lat pulldown'));
  const [moved, more] = [day?.exercises.at(-1), day?.exercises.at(1)];
  if (day === undefined || moved === undefined || more === undefined) throw new Error('no day');
  const sets = (more.sets ?? 0) + 1;
  const change = {
    move: { type: 'move', day: day.name, exerciseId: await idOf(b.s, moved.name), position: 1 },
    sets: { type: 'sets', day: day.name, exerciseId: await idOf(b.s, more.name), sets },
    add: { type: 'add', day: day.name, exerciseId: await idOf(b.s, 'Lat pulldown'), sets: 2, reps: 15 },
  } satisfies Record<string, TrainingReviewChange>;
  return { ...b, day, moved, more, sets, change };
}

async function finishPlan(b: BlockBen): Promise<void> {
  const plan = b.plans[2];
  if (plan === undefined) throw new Error('no plan');
  for (const date of ['2026-11-03', '2026-11-10']) {
    b.h.clockMs = Date.parse(`${date}T10:00:00.000Z`);
    await logPlanDay(b.h, b.s, b.gymId, plan.routineId, plan.mainId, 72.5, (f) => f);
  }
  b.h.clockMs = Date.parse('2026-11-16T09:00:00.000Z');
}
async function reviewed(s: AppServices) {
  expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'reviewed' });
  const v = await s.trainingReview.view();
  if (v?.reviewId == null) throw new Error('no review');
  return { ...v, reviewId: v.reviewId };
}
const startNext = async (s: AppServices, op = 'start-next') => {
  const key = (await s.trainingReview.view({ current: true }))?.blockKey ?? (await s.blockReview.recap({ current: true }))?.blockKey ?? '';
  expect(await s.blockReview.applyNext({ blockKey: key }, op)).toMatchObject({ ok: true });
  return key;
};

it('a point’s change names the day once: where it lands says it', () => {
  expect(pointChangeTitle('Add 1 cable crunch set to Push', 'Push, every week')).toBe('Add 1 cable crunch set');
  expect(pointChangeTitle('Move cable crunch to 1st in Push A', 'Next Push A')).toBe('Move cable crunch to 1st');
  expect(pointChangeTitle('Add 1 cable crunch set to Push', 'Next block')).toBe('Add 1 cable crunch set to Push');
  expect(pointChangeTitle('Lighter week', 'Next week only')).toBe('Lighter week');
});

describe('Apply with a plan', () => {
  it('a move, sets and an add made mid-plan are in the next block, over what the builder worked out; a lighter week is not', async () => {
    const model = new Coach();
    const b = await planned(model);
    const { s, day } = b;
    model.changes = [b.change.move, b.change.sets, { type: 'lighter_week' }];
    const first = await reviewed(s);
    expect(first.changes.map((c) => c.lands)).toEqual([`${day.name}, every week`, `${day.name}, every week`, 'Next week only']);
    // Two on one day, one after the other: the second is worked out on the day as the first left it.
    for (const c of first.changes) expect(await s.trainingReview.apply(first.reviewId, c.id)).toEqual({ ok: true });
    b.h.clockMs += 7 * DAY;
    model.changes = [b.change.add];
    const v = await reviewed(s);
    expect(await s.trainingReview.apply(v.reviewId, v.changes[0]?.id ?? '')).toEqual({ ok: true });

    await finishPlan(b);
    const { services: after } = await b.h.forceClose().then(() => b.h.launch());
    await startNext(after);
    const d = (await days(after)).find((x) => x.name === day.name);
    expect(names(d)[0]).toBe(b.moved.name);
    expect(d?.exercises.find((e) => e.name === b.more.name)?.sets).toBe(b.sets);
    expect(d?.exercises.find((e) => e.name === 'Lat pulldown')).toMatchObject({ sets: 2, reps: '15' });
    const answers = (await after.planBuilder.open({ editPlanId: (await after.plans.inUse())?.planId ?? '' }))?.answers;
    expect(answers?.lighterWeeks ?? []).toEqual([]);

    // Undone from the review it came from: taken back out of the block that runs, never the finished one.
    const old = rows(b.h, 'routines');
    const added = v.changes[0];
    expect(await after.trainingReview.undo(v.reviewId, added?.id ?? '')).toBe(true);
    expect(await after.trainingReview.undo(v.reviewId, added?.id ?? '')).toBe(true);
    expect(names((await days(after)).find((x) => x.name === day.name))).not.toContain('Lat pulldown');
    const now = rows(b.h, 'routines');
    expect([...now].filter(([id, r]) => old.get(id) !== r)).toHaveLength(1);
  });

  it('a swap goes everywhere in the next block too; one Ben changed back by hand does not', async () => {
    const model = new Coach();
    const b = await planned(model);
    const { s, day } = b;
    model.changes = [{ type: 'swap', removeExerciseId: b.change.move.exerciseId, addExerciseId: b.change.add.exerciseId }, b.change.sets];
    const v = await reviewed(s);
    for (const c of v.changes) expect(await s.trainingReview.apply(v.reviewId, c.id)).toEqual({ ok: true });
    // Ben puts the sets back himself.
    const own = await s.planSwap.prepareDayEdit({ day: day.name, order: null, changes: [{ exercise: b.change.sets.exerciseId, sets: b.sets - 1, reps: null, targetRpe: null, main: null, load: null }] });
    if (own.kind !== 'ok') throw new Error('refused');
    const [d0] = own.detail.days;
    if (d0 === undefined || own.detail.dayEdit === undefined) throw new Error('no day');
    expect(await s.plans.editDayRowsEveryWeek({ routineId: d0.routineId, expectedVersion: d0.versionBefore, opId: 'by-hand', edit: { order: null, rows: own.detail.dayEdit.rows }, lines: ['sets'] })).toMatchObject({ ok: true });
    await finishPlan(b);
    const fresh = await s.planBuilder.open({ fromPlanId: b.plans[2]?.planId ?? '' });
    expect(fresh?.carry(fresh.answers).made.map((c) => c.change.type)).toEqual(['swap']);
    await startNext(s);
    const all = await days(s);
    expect(all.flatMap(names)).not.toContain(b.moved.name);
    expect(names(all.find((x) => x.name === day.name))).toContain('Lat pulldown');
  });

  it('once the plan is over, Apply waits for the next block: in its list, in it after Start, the finished plan as it was, Undo on both sides', async () => {
    const model = new Coach();
    const b = await planned(model);
    const { h, s, day } = b;
    await finishPlan(b);
    model.changes = [b.change.move, b.change.sets, b.change.add];
    const v = await reviewed(s);
    expect(v.changes.map((c) => c.lands)).toEqual(['Next block', 'Next block', 'Next block']);
    const finished = { routines: rows(h, 'routines'), plans: rows(h, 'plan_drafts') };
    const plain = v.nextBlock?.rows.length ?? 0;
    const [move, sets, add] = v.changes;
    if (move === undefined || sets === undefined || add === undefined) throw new Error('no changes');
    // Two taps at once, and one after: one change.
    expect(await Promise.all([s.trainingReview.apply(v.reviewId, move.id), s.trainingReview.apply(v.reviewId, move.id)])).toContainEqual({ ok: true });
    for (const c of [move, sets, add]) expect(await s.trainingReview.apply(v.reviewId, c.id)).toEqual({ ok: true });
    const listed = (await s.trainingReview.view())?.nextBlock?.rows.slice(plain).map((r) => [r.name, r.text, r.reason]);
    expect(listed).toEqual([[b.moved.name, `1st, ${day.name}`, null], [b.more.name, `${String(b.sets)} sets, ${day.name}`, null], ['Lat pulldown', `Added to ${day.name}`, null]]);
    expect(rows(h, 'routines')).toEqual(finished.routines);
    expect(rows(h, 'plan_drafts')).toEqual(finished.plans);
    // Undo before Start.
    expect(await s.trainingReview.undo(v.reviewId, add.id)).toBe(true);
    expect((await s.trainingReview.view())?.nextBlock?.rows).toHaveLength(plain + 2);

    const { services: after } = await h.forceClose().then(() => h.launch());
    expect((await after.trainingReview.view())?.changes.map((c) => c.status)).toEqual(['applied', 'applied', 'undone']);
    await startNext(after);
    const started = async () => (await days(after)).find((x) => x.name === day.name);
    expect(names(await started())[0]).toBe(b.moved.name);
    expect((await started())?.exercises.find((e) => e.name === b.more.name)?.sets).toBe(b.sets);
    expect(names(await started())).not.toContain('Lat pulldown');
    // The finished plan's days as they were, and its workouts only out of the rotation.
    const old = b.plans[2]?.planId ?? '';
    const versions = (row: string | undefined) => (JSON.parse((JSON.parse(row ?? '{}') as { data: string }).data) as { versions: unknown }).versions;
    expect(versions(rows(h, 'plan_drafts').get(old))).toEqual(versions(finished.plans.get(old)));

    // Undo after Start: the builder's own order and sets back; twice is once.
    const own = (await after.planBuilder.open({ fromPlanId: old }))?.answers;
    expect(own).toBeDefined();
    expect(await after.trainingReview.undo(v.reviewId, move.id)).toBe(true);
    expect(await after.trainingReview.undo(v.reviewId, move.id)).toBe(true);
    expect(names(await started())[0]).not.toBe(b.moved.name);
    expect((await after.trainingReview.view(v.reviewId))?.changes.map((c) => c.status)).toEqual(['undone', 'applied', 'undone']);
    // Changed by hand since: no Undo (rule 5).
    const p = await after.planSwap.prepareDayEdit({ day: day.name, order: null, changes: [{ exercise: b.change.sets.exerciseId, sets: b.sets + 1, reps: null, targetRpe: null, main: null, load: null }] });
    if (p.kind !== 'ok' || p.detail.dayEdit === undefined) throw new Error('refused');
    await after.plans.editDayRowsEveryWeek({ routineId: p.detail.days[0]?.routineId ?? '', expectedVersion: p.detail.days[0]?.versionBefore ?? 0, opId: 'by-hand', edit: { order: null, rows: p.detail.dayEdit.rows }, lines: ['sets'] });
    expect(await after.trainingReview.undo(v.reviewId, sets.id)).toBe(false);
  });

  it('pain since the review blocks added work on Apply, and keeps a waiting change out of the block; a change from a plan that has been replaced is refused', async () => {
    const model = new Coach();
    const b = await planned(model);
    const { s } = b;
    await finishPlan(b);
    model.changes = [b.change.sets, b.change.add, b.change.move];
    const v = await reviewed(s);
    const [sets, add, move] = v.changes;
    expect(await s.trainingReview.apply(v.reviewId, add?.id ?? '')).toEqual({ ok: true });
    for (const [i, x] of [b.change.sets, b.change.add].entries()) expect((await s.pain.flagMovement({ exerciseId: x.exerciseId, exerciseName: 'x', opId: `pain-${String(i)}` })).ok).toBe(true);
    expect(await s.trainingReview.apply(v.reviewId, sets?.id ?? '')).toMatchObject({ ok: false, reason: 'pain' });
    expect((await s.trainingReview.view())?.nextBlock?.rows.at(-1)).toMatchObject({ name: 'Lat pulldown', reason: 'Held · pain' });
    const finished = rows(b.h, 'routines');
    await startNext(s);
    expect((await days(s)).flatMap(names)).not.toContain('Lat pulldown');
    const live = rows(b.h, 'routines');
    expect(await s.trainingReview.apply(v.reviewId, move?.id ?? '')).toMatchObject({ ok: false, reason: 'stale' });
    expect(rows(b.h, 'routines')).toEqual(live);
    expect(finished.size).toBeLessThan(live.size);
  });
});

/** Three push exercises once a week for `weeks` weeks, with no plan. */
async function noPlan(model: Coach, weeks: number, saved: boolean, loadOf: (i: number) => number = () => 80, perWeek: (i: number) => number = () => 1) {
  const h = createHarness('2026-09-07T07:00:00.000Z', withCoach(model));
  open.push(h);
  const { services: s } = await h.launch();
  const gymId = await setUpGym(h, s);
  let last = '';
  for (let i = 0; i < weeks; i += 1) {
    for (let k = 0; k < perWeek(i); k += 1) {
      h.clockMs = Date.parse('2026-09-07T10:00:00.000Z') + (i * 7 + k) * DAY;
      last = await logWorkout(h, s, gymId, ['Bench press', 'Lateral raise', 'Triceps pushdown'].map((exercise, n) => ({ exercise, sets: [1, 2].map(() => ({ load: n === 0 ? loadOf(i) : 10, reps: 8, rpe: 8 })) })));
    }
  }
  if (saved) expect(await s.routines.saveFrom({ from: { kind: 'session', sessionId: last }, name: 'Push', addToRotation: true, opId: 'save-push' })).toMatchObject({ ok: true });
  h.clockMs = Date.parse('2026-09-13T18:30:00.000Z') + (weeks - 1) * 7 * DAY;
  return { h, s, gymId, last };
}
const opened = async (s: AppServices, op: string) => {
  await s.todaySession.load();
  const r = await s.builder.openTarget({ kind: 'next' }, op);
  if (r.snapshot === null) throw new Error(`not open: ${r.status}`);
  const snap = r.snapshot;
  return { snap, list: slotsOf(snap.workout.blocks).map((x) => [snap.facts[x.exerciseId]?.name, x.rows.filter((q) => q.type !== 'warmup').length] as const) };
};

/** The coach asks for one more set of the second exercise, on the next workout of that name. */
async function setsOnRaise(model: Coach, s: AppServices) {
  const raise = await idOf(s, 'Lateral raise');
  const stream = model.stream.bind(model);
  model.stream = (r) => {
    const text = r.input.map((i) => (i.type === 'message' ? i.content : '')).join('\n');
    const day = /made once, to the next workout of that name only:\n {2}([^:\n]+):/.exec(text)?.[1] ?? '';
    model.changes = [{ type: 'sets', day, exerciseId: raise, sets: 3 }];
    return stream(r);
  };
  const v = await reviewed(s);
  expect(v.changes).toHaveLength(1);
  return v;
}

describe('Apply with no plan', () => {
  for (const saved of [true, false]) {
    it(`${saved ? 'a saved workout' : 'an unsaved one'}: the next one only, once; what is saved stays as it was; Undo until it starts`, async () => {
      const model = new Coach();
      const { h, s, gymId, last } = await noPlan(model, 5, saved);
      const before = (await opened(s, 'before')).list;
      expect(before.map((x) => x[0])).toEqual(['Bench press', 'Lateral raise', 'Triceps pushdown']);
      const raise = await idOf(s, 'Lateral raise');
      const push = await idOf(s, 'Triceps pushdown');
      const day = /made once, to the next workout of that name only:\n {2}([^:\n]+):/;
      model.changes = [{ type: 'lighter_week' }];
      await reviewed(s);
      const name = day.exec(model.asked.at(-1) ?? '')?.[1] ?? '';
      expect(name).not.toBe('');
      expect((await s.trainingReview.view())?.changes).toEqual([]);
      h.clockMs += 60_000;
      model.changes = [{ type: 'sets', day: name, exerciseId: raise, sets: (before[1]?.[1] ?? 0) + 1 }, { type: 'move', day: name, exerciseId: push, position: 1 }, { type: 'days_per_week', days: 4 }];
      // Same data, nothing new to review: another workout.
      await logWorkout(h, s, gymId, [{ exercise: 'Lat pulldown', sets: [{ load: 40, reps: 10 }] }]);
      const v = await reviewed(s);
      expect(v.changes.map((c) => c.lands)).toEqual([`Next ${name}`, `Next ${name}`]);
      const [sets, move] = v.changes;
      const kept = { routines: rows(h, 'routines'), workout: rows(h, 'sessions').get(last) };
      expect(await Promise.all([s.trainingReview.apply(v.reviewId, sets?.id ?? ''), s.trainingReview.apply(v.reviewId, sets?.id ?? '')])).toContainEqual({ ok: true });
      expect(await s.trainingReview.apply(v.reviewId, move?.id ?? '')).toEqual({ ok: true });
      const target = saved ? { kind: 'routine' as const, routineId: [...kept.routines.keys()][0] ?? '' } : { kind: 'session' as const, sourceSessionId: last };
      const read = async (op: string) => {
        const r = await s.builder.openTarget(target, op);
        const snap = r.snapshot;
        if (snap === null) throw new Error(r.status);
        return { snap, list: slotsOf(snap.workout.blocks).map((x) => [snap.facts[x.exerciseId]?.name, x.rows.filter((q) => q.type !== 'warmup').length]) };
      };
      const landed = await read('landed');
      expect(landed.list).toEqual([['Triceps pushdown', 2], ['Bench press', 2], ['Lateral raise', 3]]);
      // They landed as one edit, so Undo takes both back, and both say so.
      expect(await s.trainingReview.undo(v.reviewId, sets?.id ?? '')).toBe(true);
      expect((await read('undone')).list.map((x) => x[1])).toEqual([2, 2, 2]);
      expect((await s.trainingReview.view(v.reviewId))?.changes.map((c) => c.status)).toEqual(['undone', 'undone']);
      expect(rows(h, 'routines')).toEqual(kept.routines);
      expect(rows(h, 'sessions').get(last)).toBe(kept.workout);
    });
  }

  it('saved between the review and Apply: out of date, and nothing is written', async () => {
    const model = new Coach();
    const { h, s, last } = await noPlan(model, 5, false);
    const v = await setsOnRaise(model, s);
    const save = await s.routines.saveFrom({ from: { kind: 'session', sessionId: last }, name: 'Push', addToRotation: true, opId: 'save-between' });
    expect(save).toMatchObject({ ok: true });
    const before = [rows(h, 'routines'), rows(h, 'sessions')];
    expect(await s.trainingReview.apply(v.reviewId, v.changes[0]?.id ?? '')).toMatchObject({ ok: false, reason: 'stale' });
    expect([rows(h, 'routines'), rows(h, 'sessions')]).toEqual(before);
    expect((await s.trainingReview.view(v.reviewId))?.changes[0]).toMatchObject({ canApply: false, canUndo: false });
  });

  it('saved after Apply: the change stays with the workout it was made on; the saved one is as it was done', async () => {
    const model = new Coach();
    const { s, last } = await noPlan(model, 5, false);
    const v = await setsOnRaise(model, s);
    expect(await s.trainingReview.apply(v.reviewId, v.changes[0]?.id ?? '')).toEqual({ ok: true });
    expect(await s.routines.saveFrom({ from: { kind: 'session', sessionId: last }, name: 'Push', addToRotation: true, opId: 'save-after' })).toMatchObject({ ok: true });
    const routineId = (await s.routines.list())[0]?.id ?? '';
    const setsOf = async (target: Parameters<AppServices['builder']['openTarget']>[0], op: string) => {
      const r = await s.builder.openTarget(target, op);
      if (r.snapshot === null) throw new Error(r.status);
      return slotsOf(r.snapshot.workout.blocks).map((x) => x.rows.filter((q) => q.type !== 'warmup').length);
    };
    expect(await setsOf({ kind: 'session', sourceSessionId: last }, 'old')).toEqual([2, 3, 2]);
    expect(await setsOf({ kind: 'routine', routineId }, 'saved')).toEqual([2, 2, 2]);
  });

  it('after a workout: an add lands on the next one of that name, is used once, then has no Undo', async () => {
    const model = new Coach();
    const { h, s, gymId } = await noPlan(model, 2, false);
    model.workoutChange = { type: 'add', day: '', exerciseId: '', sets: 3, reps: 12 };
    const done = async (at: number) => {
      h.clockMs = at;
      const id = await logWorkout(h, s, gymId, ['Bench press', 'Lateral raise'].map((exercise) => ({ exercise, sets: [{ load: 20, reps: 8, rpe: 8 }] })));
      return id;
    };
    // The coach names the day it was given.
    const stream = model.stream.bind(model);
    const curl = await idOf(s, 'Triceps pushdown');
    model.stream = (r) => {
      const text = r.input.map((i) => (i.type === 'message' ? i.content : '')).join('\n');
      const day = /next workout of that name only:\n {2}([^:\n]+):/.exec(text)?.[1] ?? '';
      model.workoutChange = { type: 'add', day, exerciseId: curl, sets: 3, reps: 12 };
      return stream(r);
    };
    const id = await done(h.clockMs + DAY);
    let v = await s.workoutReview.view(id);
    for (let i = 0; i < 200 && v?.state !== 'done'; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
      v = await s.workoutReview.view(id);
    }
    expect(v?.suggestion).toMatchObject({ canApply: true });
    expect(v?.suggestion?.lands).toMatch(/^Next /);
    expect(await s.workoutReview.apply(id)).toEqual({ ok: true });
    expect(await s.workoutReview.apply(id)).toEqual({ ok: true });
    const r = await s.builder.openTarget({ kind: 'session', sourceSessionId: id }, 'next');
    if (r.snapshot === null) throw new Error(r.status);
    const added = slotsOf(r.snapshot.workout.blocks).at(-1);
    expect(added?.rows.filter((x) => x.type !== 'warmup').map((x) => x.reps)).toEqual([12, 12, 12]);
    const started = await s.builder.start(r.snapshot.draftId, { opId: 'go', expectedVersion: r.snapshot.version, gymId, checkIn: null });
    if (!started.ok) throw new Error(started.message);
    expect((await s.workoutReview.view(id))?.suggestion).toMatchObject({ status: 'applied', canUndo: false });
    expect(await s.workoutReview.undo(id)).toBe(false);
  });
});

describe('the offer to draft a plan', () => {
  it('only with a reason; quiet for 8 weeks after Skip; again sooner when the goal changes', async () => {
    const steady = new Coach();
    steady.changes = [{ type: 'draft_plan' }];
    const a = await noPlan(steady, 6, false, (i) => 60 + i * 2.5);
    expect((await reviewed(a.s)).changes).toEqual([]);
    expect(steady.asked.at(-1)).toContain('Do not offer to draft a plan.');

    const model = new Coach();
    model.changes = [{ type: 'draft_plan' }];
    const { h, s, gymId } = await noPlan(model, 6, false, (i) => 60 + i * 2.5, (i) => (i % 2 === 0 ? 4 : 1));
    const v = await reviewed(s);
    expect(v.changes[0]).toMatchObject({ title: 'Draft a plan', opens: 'plan_builder' });
    expect(await s.trainingReview.skip(v.reviewId, v.changes[0]?.id ?? '')).toBe(true);
    const week = async (perWeek: number) => {
      for (let k = 0; k < perWeek; k += 1) {
        h.clockMs += 60_000;
        await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 75, reps: 8, rpe: 8 }] }]);
      }
      h.clockMs += 7 * DAY;
    };
    await week(4);
    await week(1);
    expect((await reviewed(s)).changes).toEqual([]);
    const snap = await s.training.snapshot();
    if (snap === null) throw new Error('no profile');
    await s.training.change({ kind: 'goal', goal: 'strength' }, snap.profile.version, 'new-goal');
    await week(4);
    const again = await reviewed(s);
    expect(again.changes[0]?.title).toBe('Draft a plan');
    expect(await s.trainingReview.skip(again.reviewId, again.changes[0]?.id ?? '')).toBe(true);
    for (let i = 0; i < 9; i += 1) await week(i % 2 === 0 ? 4 : 1);
    expect((await reviewed(s)).changes[0]?.title).toBe('Draft a plan');
  });
});
