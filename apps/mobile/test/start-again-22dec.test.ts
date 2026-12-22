import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { SessionAggregate } from '@fizz/schemas';

import type { AppServices } from '../src/services/app-services';
import { openingPick, startSheetView, type StartModel } from '../src/start/start-model';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/** (Review build-22dec) Starting the next workout after an Easier or Harder one, and the same one twice in a day, with no plan. */

const DAY = 86_400_000;
let h: Harness;
let s: AppServices;
let gymId: string;
let first: string;
beforeEach(async () => {
  h = createHarness('2026-10-19T07:00:00.000Z');
  s = (await h.launch()).services;
  gymId = await setUpGym(h, s);
  first = '';
  for (let i = 0; i < 3; i += 1) {
    first = await logWorkout(h, s, gymId, [
      { exercise: 'Bench press', sets: [{ load: 80, reps: 8, rpe: 7 }, { load: 80, reps: 8, rpe: 7 }] },
      { exercise: 'Lat pulldown', sets: [{ load: 59, reps: 10, rpe: 7 }, { load: 59, reps: 10, rpe: 7 }] },
      { exercise: 'Back squat', sets: [{ load: 100, reps: 5, rpe: 7 }, { load: 100, reps: 5, rpe: 7 }] },
    ]);
    h.clockMs += 3 * DAY;
  }
  await h.settle(s);
});
afterEach(async () => {
  await h.cleanup();
});

const shape = (a: SessionAggregate) =>
  a.exercises.map((e) => a.sets.filter((x) => x.sessionExerciseId === e.id && x.setType !== 'warmup' && x.status !== 'deleted').sort((x, y) => x.index - y.index).map((x) => `${String(x.planned.load?.value)}x${String(x.planned.reps?.min)}`));
const modelShape = (m: StartModel) => m.plan.base.blocks.flatMap((b) => b.slots).map((x) => x.rows.filter((r) => r.type !== 'warmup').map((r) => `${String(r.load)}x${String(r.reps)}`));

async function sheetOf(sourceSessionId: string) {
  const opened = await s.builder.openTarget({ kind: 'session', sourceSessionId }, h.ids());
  if (opened.snapshot === null) throw new Error('no draft');
  const model = await s.builder.startModel(opened.snapshot.draftId);
  if (model === null) throw new Error('no model');
  return { snap: opened.snapshot, model };
}
/** Up next from `sourceSessionId` with an Effort, one set logged, finished. */
async function cutShortWith(effort: 'as_planned' | 'easier' | 'harder'): Promise<{ id: string; planned: string[][] }> {
  const { snap, model } = await sheetOf(first);
  // Harder needs an effort target on the sets, as a plan day has.
  const eased = (w: typeof model.plan.base) => ({ ...w, blocks: w.blocks.map((b) => ({ ...b, slots: b.slots.map((x) => ({ ...x, rows: x.rows.map((r) => ({ ...r, rpe: 7 })) })) })) });
  const { opened } = model.plan;
  const from: StartModel = effort !== 'harder' ? model : { ...model, plan: { ...model.plan, base: eased(model.plan.base), ...(opened === undefined ? {} : { opened: { ...opened, workout: eased(opened.workout) } }) } };
  const { chosen } = startSheetView(from, { ...openingPick(from), effort });
  expect(chosen.choice?.effort ?? 'as_planned').toBe(effort);
  const r = await s.builder.start(snap.draftId, { opId: h.ids(), expectedVersion: snap.version, gymId, checkIn: null, ...(effort === 'as_planned' ? {} : { chosen }) });
  if (!r.ok) throw new Error(r.message);
  const id = r.sessionId;
  const planned = modelShape(model);
  const a = (await s.workout.load(id))?.aggregate;
  const set = a?.sets.filter((x) => x.sessionExerciseId === a.exercises[0]?.id && x.setType !== 'warmup').sort((x, y) => x.index - y.index)[0];
  if (a === undefined || set === undefined) throw new Error('no set');
  h.clockMs += 60_000;
  const l = await s.workout.dispatch(id, { type: 'log_set', at: h.now(), opId: h.ids(), setId: set.id, values: { load: set.planned.load, reps: set.planned.reps?.min ?? 5, durationS: null, rpe: 8, rir: null }, restTimerId: h.ids() });
  if (!l.ok) throw new Error(l.error.message);
  h.clockMs += 60_000;
  const f = await s.workout.dispatch(id, { type: 'finish', at: h.now(), opId: h.ids(), expectedVersion: l.aggregate.session.version, endedAt: null });
  if (!f.ok) throw new Error(f.error.message);
  await h.settle(s);
  h.clockMs += 3 * DAY;
  return { id, planned };
}

describe('Up next after a cut-short workout', () => {
  it.each(['as_planned', 'easier', 'harder'] as const)('%s: every exercise once, at what was planned; the sheet and Start agree', async (effort) => {
    const { id, planned } = await cutShortWith(effort);
    const { model } = await sheetOf(id);
    const r = await s.workout.start({ gymId, opId: 'next', checkIn: null, nextOf: id });
    if (!r.ok) throw new Error(r.error.message);
    const now = shape(r.aggregate);
    // Pulldown and squat weren't reached: as planned. Bench: its rule decides the load, the sets are the plan's.
    expect(now.slice(1)).toEqual(planned.slice(1));
    expect(now[0]).toHaveLength(planned[0]?.length ?? 0);
    expect(modelShape(model)).toEqual(now);
  });
});

describe('a saved workout twice in a day', () => {
  const openRoutine = async (routineId: string) => {
    const r = await s.builder.openTarget({ kind: 'routine', routineId }, h.ids());
    if (r.snapshot === null) throw new Error('no draft');
    const model = await s.builder.startModel(r.snapshot.draftId);
    if (model === null) throw new Error('no model');
    return { snap: r.snapshot, model };
  };
  const saved = async () => {
    const r = await s.routines.saveFromSession({ sessionId: first, name: 'Full A', opId: 'save-a', addToRotation: true });
    if (!r.ok) throw new Error('not saved');
    return r.routine.id;
  };
  /** Started unchanged by the other path, every set logged easily, finished: the targets move. */
  const doRoutine = async (routineId: string, opId: string) => {
    const r = await s.workout.start({ gymId, opId, checkIn: null, routineOf: routineId });
    if (!r.ok) throw new Error(r.error.message);
    for (const x of r.aggregate.sets) {
      h.clockMs += 60_000;
      const l = await s.workout.dispatch(r.aggregate.session.id, { type: 'log_set', at: h.now(), opId: h.ids(), setId: x.id, values: { load: x.planned.load, reps: x.planned.reps?.max ?? 8, durationS: null, rpe: x.setType === 'warmup' ? null : 6, rir: null }, restTimerId: h.ids() });
      if (!l.ok) throw new Error(l.error.message);
    }
    const v = (await s.workout.load(r.aggregate.session.id))?.aggregate.session.version ?? 0;
    const f = await s.workout.dispatch(r.aggregate.session.id, { type: 'finish', at: h.now(), opId: h.ids(), expectedVersion: v, endedAt: null });
    if (!f.ok) throw new Error(f.error.message);
    await h.settle(s);
  };

  it('an untouched draft left open shows the new loads next time, as Start gives them; the same draft while nothing moved', async () => {
    const routineId = await saved();
    const one = await openRoutine(routineId);
    const same = await openRoutine(routineId);
    expect(same.snap).toMatchObject({ draftId: one.snap.draftId, version: one.snap.version });
    await doRoutine(routineId, 'once');
    // The app was closed before the used draft could be: it is still open.
    await h.forceClose();
    s = (await h.launch()).services;
    h.clockMs += 3 * 3_600_000;
    const two = await openRoutine(routineId);
    expect(modelShape(two.model)).not.toEqual(modelShape(one.model));
    const r = await s.workout.start({ gymId, opId: 'twice', checkIn: null, routineOf: routineId });
    if (!r.ok) throw new Error(r.error.message);
    expect(modelShape(two.model)).toEqual(shape(r.aggregate));
  });

  it('Ben’s own edit stays through a force-close and another workout, and is never closed as untouched', async () => {
    const routineId = await saved();
    const { snap } = await openRoutine(routineId);
    const slot = snap.workout.blocks[0]?.slots[0];
    if (slot === undefined) throw new Error('no slot');
    const e = await s.builder.edit(snap.draftId, { kind: 'delete_exercise', slotKey: slot.key }, { opId: h.ids(), basis: { version: snap.version } });
    if (e.status !== 'written') throw new Error(e.status);
    await s.builder.closeUntouched(snap.draftId, h.ids());
    await doRoutine(routineId, 'once');
    await h.forceClose();
    s = (await h.launch()).services;
    const back = await openRoutine(routineId);
    expect(back.snap.draftId).toBe(snap.draftId);
    expect(back.snap.version).toBe(e.snapshot.version);
    expect(back.snap.workout.blocks.flatMap((b) => b.slots).map((x) => x.exerciseId)).not.toContain(slot.exerciseId);
  });

  it('an untouched draft closes once; the next opening is a new one', async () => {
    const routineId = await saved();
    const { snap } = await openRoutine(routineId);
    await s.builder.closeUntouched(snap.draftId, 'close');
    await s.builder.closeUntouched(snap.draftId, 'close');
    expect(await s.builder.todayDraft()).toBeNull();
    expect((await openRoutine(routineId)).snap.draftId).not.toBe(snap.draftId);
  });
});
