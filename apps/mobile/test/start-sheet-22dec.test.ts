import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openingPick, setRest, startSheetView, stepTime, FULL_PLAN, type StartModel } from '../src/start/start-model';
import { finishWorkout } from './finish-workout';
import type { Harness } from './harness';
import { benWithHistory, doPlanDay, harness, todayData, withPlan, type Ben } from './render/seed';

/** (Ben, 22 Dec) The Start sheet's numbers and its one write, through the real services on real SQLite. */

let h: Harness;
let ben: Ben;
beforeEach(async () => {
  h = harness();
  ben = await benWithHistory(h);
  await withPlan(h, ben);
});
afterEach(async () => {
  await h.cleanup();
});

async function card() {
  const data = await todayData(ben.s);
  const key = data.nextKey ?? '';
  const controls = data.initial[key];
  if (controls === undefined) throw new Error('no card');
  const sel = { dayKey: key, controls };
  const model = ben.s.todaySession.startModel(data, sel);
  if (model === null) throw new Error('no model');
  return { data, sel, model };
}
const commit = async (c: Awaited<ReturnType<typeof card>>) => {
  const r = await ben.s.todaySession.commit(c.data, c.sel, h.ids());
  if (!r.ok) throw new Error(r.message);
  return r;
};
const easier = (m: StartModel) => startSheetView(m, { ...openingPick(m), effort: 'easier' }).chosen;

describe('the sheet', () => {
  it('opens as the card shows, and going back and forth never adds up', async () => {
    const { model } = await card();
    const first = startSheetView(model, openingPick(model));
    expect(first.canReset).toBe(false);
    expect(first.chosen).toMatchObject({ workout: null, choice: null });
    const once = startSheetView(model, { ...openingPick(model), effort: 'easier' });
    expect(startSheetView(model, { ...openingPick(model), effort: 'easier' }).list).toEqual(once.list);
    expect(startSheetView(model, FULL_PLAN).list).toEqual(first.list);
  });

  it('Time steps down and back to the plan; an own rest reads Your own', async () => {
    const { model } = await card();
    const down = stepTime(model, openingPick(model), -1);
    expect(startSheetView(model, down).minutes).toBeLessThan(startSheetView(model, openingPick(model)).minutes);
    const row = startSheetView(model, openingPick(model)).rest.rows[0];
    if (row?.up == null) throw new Error('no rest row');
    const own = startSheetView(model, setRest(openingPick(model), row.key, row.up));
    expect(own.rest.text).toBe('Your own');
    expect(own.canReset).toBe(true);
  });

  it('Harder picked where nothing can be harder is as planned, never an empty Harder', async () => {
    const { model } = await card();
    const v = startSheetView({ ...model, plan: { ...model.plan, painUnspecified: true } }, { ...openingPick(model), effort: 'harder' });
    expect(v.harder.available).toBe(false);
    expect(v.effort).toBe('as_planned');
    expect(v.chosen.choice).toBeNull();
  });
});

describe('Start with a choice', () => {
  it('one write: the workout is the lighter one, the choice and the as-planned sets are stored; a second tap is the same workout', async () => {
    const c = await card();
    const d = await commit(c);
    const chosen = easier(c.model);
    const opId = h.ids();
    const req = { opId, expectedVersion: d.version, gymId: ben.gymId, checkIn: null, chosen, ownDay: true };
    const [a, b] = await Promise.all([ben.s.builder.start(d.draftId, req), ben.s.builder.start(d.draftId, req)]);
    const again = await ben.s.builder.start(d.draftId, req);
    expect([a.ok, b.ok, again.ok]).toEqual([true, true, true]);
    if (!a.ok || !b.ok || !again.ok) return;
    expect(new Set([a.sessionId, b.sessionId, again.sessionId]).size).toBe(1);
    const s = await ben.s.sessions.active();
    expect(s?.session.startChoice?.effort).toBe('easier');
    const working = s?.sets.filter((x) => x.setType !== 'warmup').length ?? 0;
    const planned = s?.session.startChoice?.planned?.reduce((n, e) => n + e.sets.filter((x) => x.setType !== 'warmup').length, 0) ?? 0;
    expect(planned).toBeGreaterThan(0);
    expect(working).toBeLessThan(planned);
  });

  it('a draft that moved on is refused and creates nothing', async () => {
    const c = await card();
    const d = await commit(c);
    const r = await ben.s.builder.start(d.draftId, { opId: h.ids(), expectedVersion: d.version + 1, gymId: ben.gymId, checkIn: null, chosen: easier(c.model), ownDay: true });
    expect(r).toMatchObject({ ok: false, reason: 'stale' });
    expect(await ben.s.sessions.active()).toBeNull();
    // The same draft, at its real version, still starts.
    expect((await ben.s.builder.start(d.draftId, { opId: h.ids(), expectedVersion: d.version, gymId: ben.gymId, checkIn: null, chosen: easier(c.model), ownDay: true })).ok).toBe(true);
  });

  it('with a workout already open, nothing is written and the draft stays as it was', async () => {
    const c = await card();
    const d = await commit(c);
    await ben.s.workout.start({ gymId: ben.gymId, opId: h.ids(), checkIn: null });
    const r = await ben.s.builder.start(d.draftId, { opId: h.ids(), expectedVersion: d.version, gymId: ben.gymId, checkIn: null, chosen: easier(c.model), ownDay: true });
    expect(r).toMatchObject({ ok: false, reason: 'active' });
    expect((await ben.s.builder.read(d.draftId))?.version).toBe(d.version);
  });
});

describe('Repeat of an Easier workout', () => {
  it('starts from its as-planned loads, not the lightened ones', async () => {
    const id = await doPlanDay(h, ben);
    const model0 = await ben.s.builder.repeatModel(id, ben.gymId, 'Again');
    if (model0?.model == null) throw new Error('no repeat model');
    const chosen = easier(model0.model);
    const r = await ben.s.builder.startRepeat(model0, { opId: h.ids(), checkIn: null, chosen });
    if (!r.ok) throw new Error(r.message);
    const s = await ben.s.sessions.active();
    const planned = s?.session.startChoice?.planned ?? [];
    expect(planned.length).toBeGreaterThan(0);
    // Log what the lighter workout asks for, then repeat it.
    await finishWorkout(h, ben.s, r.sessionId);
    const again = await ben.s.builder.repeatModel(r.sessionId, ben.gymId, 'Again');
    if (again?.model == null) throw new Error('no second model');
    const loadsOf = (m: StartModel) => m.plan.base.blocks.flatMap((b) => b.slots).map((x) => ({ id: x.exerciseId, loads: x.rows.filter((q) => q.type !== 'warmup').map((q) => q.load) }));
    const now = loadsOf(again.model);
    let compared = 0;
    for (const e of planned) {
      const mine = now.find((x) => x.id === e.exerciseId);
      if (mine === undefined || e.sets[0]?.load == null) continue;
      compared += 1;
      expect(mine.loads[0]).toBe(e.sets.find((x) => x.setType !== 'warmup')?.load?.value);
    }
    expect(compared).toBeGreaterThan(0);
  });
});
