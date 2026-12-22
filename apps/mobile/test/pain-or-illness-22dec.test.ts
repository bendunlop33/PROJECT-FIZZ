import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AppServices } from '../src/services/app-services';
import { behindRowView } from '../src/today/today-view';
import { finishWorkout } from './finish-workout';
import { createHarness, setUpGym, type Harness } from './harness';
import { benWithHistory, DAY, MONDAY, startPlanDay, todayData, withPlan } from './render/seed';

/**
 * (Ben, 22 Dec) `Pain or illness` replaces the check-in: `Ill today` and `Not sure where`, in the workout or before
 * starting, kept in the same records (rule 5: idempotent, versioned; Undo), never a score that Ben didn't give (rule 6).
 */

let h: Harness;
beforeEach(() => {
  h = createHarness(MONDAY);
});
afterEach(async () => {
  await h.cleanup();
});

async function open(s: AppServices): Promise<{ gymId: string; sessionId: string }> {
  const gymId = (await s.yourData.currentGym())?.id ?? (await setUpGym(h, s));
  const r = await s.workout.start({ gymId, opId: h.ids(), checkIn: await s.checkIns.forStart() });
  if (!r.ok) throw new Error(r.error.message);
  return { gymId, sessionId: r.aggregate.session.id };
}

describe('saying it', () => {
  it('in the workout: one record, linked, no score; a double tap is one write; Undo takes it off again', async () => {
    const { services: s } = await h.launch();
    const { sessionId } = await open(s);
    const [a, b] = await Promise.all([s.checkIns.say({ what: 'pain', sessionId, opId: 'op-1' }), s.checkIns.say({ what: 'pain', sessionId, opId: 'op-1' })]);
    if (!a.ok || !b.ok) throw new Error('not saved');
    expect(b.checkIn.id).toBe(a.checkIn.id);
    expect(a.checkIn).toMatchObject({ score: null, reasons: ['pain'] });
    expect((await s.workout.load(sessionId))?.aggregate.session.checkIn).toEqual({ kind: 'answered', checkInId: a.checkIn.id });
    expect(await s.checkIns.said(sessionId)).toMatchObject({ ill: false, pain: true });
    // The other word joins the same record.
    const ill = await s.checkIns.say({ what: 'ill', sessionId, opId: 'op-2' });
    if (!ill.ok || ill.before === null) throw new Error('not saved');
    expect(ill.checkIn).toMatchObject({ id: a.checkIn.id, version: 2 });
    expect([...ill.checkIn.reasons].sort()).toEqual(['ill', 'pain']);
    expect(await s.checkIns.takeBack(ill.before, 'op-3')).toBe(true);
    // An Undo from before a later change is refused.
    expect(await s.checkIns.takeBack({ ...ill.before, what: 'pain' }, 'op-4')).toBe(false);
    expect(await s.checkIns.said(sessionId)).toMatchObject({ ill: false, pain: true });
  });

  it('works with sets already logged, and touches none of them', async () => {
    const { services: s } = await h.launch();
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const id = await startPlanDay(h, ben);
    const set = (await s.workout.load(id))?.aggregate.sets.find((x) => x.status === 'pending');
    if (!set) throw new Error('no set');
    const logged = await s.workout.dispatch(id, { type: 'log_set', at: h.now(), opId: 'log-1', setId: set.id, values: { load: set.planned.load, reps: 8, durationS: null, rpe: null, rir: null }, restTimerId: h.ids() });
    if (!logged.ok) throw new Error(logged.error.message);
    expect(await s.checkIns.say({ what: 'pain', sessionId: id, opId: 'op-1' })).toMatchObject({ ok: true });
    const after = (await s.workout.load(id))?.aggregate;
    expect(after?.sets.find((x) => x.id === set.id)).toEqual(logged.aggregate.sets.find((x) => x.id === set.id));
    // Skip workout is only for a workout with nothing in it.
    expect(await s.checkIns.canSkipWorkout(id)).toBe(false);
    expect(await s.checkIns.skipWorkoutFrom({ sessionId: id, opId: 'skip-1' })).toMatchObject({ ok: false });
  });

  it('before starting: kept over a force-close, carried by the next Start once; a finished workout can’t take one', async () => {
    let { services: s } = await h.launch();
    await setUpGym(h, s);
    const said = await s.checkIns.say({ what: 'ill', sessionId: null, opId: 'op-1' });
    if (!said.ok) throw new Error(said.message);
    await h.forceClose();
    s = (await h.launch()).services;
    const { sessionId } = await open(s);
    expect((await s.workout.load(sessionId))?.aggregate.session.checkIn).toEqual({ kind: 'answered', checkInId: said.checkIn.id });
    expect(await s.checkIns.forStart()).toEqual({ kind: 'not_asked', reason: 'off' });
    expect(await s.checkIns.skipWorkoutFrom({ sessionId, opId: 'skip-1' })).toEqual({ ok: true });
    expect((await s.workout.load(sessionId))?.aggregate.session.status).toBe('discarded');
    expect(await s.checkIns.say({ what: 'ill', sessionId, opId: 'op-2' })).toMatchObject({ ok: false });
  });
});

describe('what it does', () => {
  it('Ill today takes the behind offer away; Undo brings it back; a skipped workout keeps it away', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben, { sessions: 5, split: 'ppl', schedule: 'set', days: [0, 1, 2, 3, 5] });
    h.clockMs = Date.parse(MONDAY) + 3 * DAY;
    const offer = async () => {
      const d = await todayData(ben.s);
      return behindRowView(d.behind, { today: d.localDate, dismissedOn: null, picked: false, coach: false });
    };
    expect(await offer()).not.toBeNull();
    const said = await ben.s.checkIns.say({ what: 'ill', sessionId: null, opId: 'op-1' });
    if (!said.ok || said.before === null) throw new Error('not saved');
    expect(await offer()).toBeNull();
    expect(await ben.s.checkIns.takeBack(said.before, 'op-2')).toBe(true);
    expect(await offer()).not.toBeNull();
    const again = await ben.s.checkIns.say({ what: 'ill', sessionId: null, opId: 'op-3' });
    if (!again.ok) throw new Error(again.message);
    expect(await ben.s.checkIns.update(again.checkIn.id, { outcome: 'skipped_workout' }, again.checkIn.version, 'op-4')).toMatchObject({ ok: true });
    expect(await offer()).toBeNull();
    expect(await ben.s.checkIns.forStart()).toEqual({ kind: 'not_asked', reason: 'off' });
  });

  it('Not sure where holds every exercise in that workout’s next session too, then clears (rule 9)', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const model = async () => {
      const d = await todayData(ben.s);
      const key = d.nextKey ?? '';
      const controls = d.initial[key];
      if (controls === undefined) throw new Error('no card');
      return ben.s.todaySession.startModel(d, { dayKey: key, controls });
    };
    expect((await model())?.plan.painUnspecified).toBe(false);
    expect(await ben.s.checkIns.say({ what: 'pain', sessionId: null, opId: 'op-1' })).toMatchObject({ ok: true });
    expect((await model())?.plan.painUnspecified).toBe(true);
    for (const held of [true, false]) {
      const d = await todayData(ben.s);
      const key = d.nextKey ?? '';
      const controls = d.initial[key];
      if (controls === undefined) throw new Error('no card');
      const c = await ben.s.todaySession.commit(d, { dayKey: key, controls }, h.ids());
      if (!c.ok) throw new Error(c.message);
      const r = await ben.s.todaySession.start({ draftId: c.draftId, expectedVersion: c.version, gymId: ben.gymId, opId: h.ids(), checkIn: await ben.s.checkIns.forStart() });
      if (!r.ok) throw new Error('not started');
      const id = r.aggregate.session.id;
      await finishWorkout(h, ben.s, id);
      h.clockMs += DAY;
      expect((await model())?.plan.painUnspecified).toBe(held);
    }
  });
});
