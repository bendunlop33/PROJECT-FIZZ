import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { feedWorkoutOf, workoutValueText } from '@fizz/domain';

import { openingPick, startSheetView } from '../src/start/start-model';
import { finishWorkout } from './finish-workout';
import type { Harness } from './harness';
import { benWithHistory, DAY, harness, todayData, withPlan, type Ben } from './render/seed';

/** (Ben, 22 Dec; ET11) Three Easier workouts in a row: one `Lighter week?` on the Summary, then quiet. Real SQLite. */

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

async function workout(effort: 'easier' | 'as_planned'): Promise<string> {
  const d = await todayData(ben.s);
  const key = d.nextKey ?? '';
  const controls = d.initial[key];
  if (controls === undefined) throw new Error('no card');
  const sel = { dayKey: key, controls };
  const model = ben.s.todaySession.startModel(d, sel);
  if (model === null) throw new Error('no model');
  const c = await ben.s.todaySession.commit(d, sel, h.ids());
  if (!c.ok) throw new Error(c.message);
  const chosen = startSheetView(model, { ...openingPick(model), effort }).chosen;
  const r = await ben.s.builder.start(c.draftId, { opId: h.ids(), expectedVersion: c.version, gymId: ben.gymId, checkIn: null, chosen, ownDay: true });
  if (!r.ok) throw new Error(r.message);
  await finishWorkout(h, ben.s, r.sessionId);
  return r.sessionId;
}

describe('Lighter week?', () => {
  it('after the third Easier in a row: once, a proposal only; Apply and Undo are the plan’s own; then nothing for 28 days', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const id = await workout('easier');
      ids.push(id);
      if (i < 2) expect(await ben.s.lighterWeek.offer(id)).toBeNull();
      if (i < 2) h.clockMs += DAY;
    }
    const third = ids[2] ?? '';
    const offer = await ben.s.lighterWeek.offer(third);
    expect(offer).toMatchObject({ status: 'proposed', author: 'checks', detail: { kind: 'propose_plan_change', change: 'lighter_week' } });
    if (offer === null) return;
    // The same Summary again, also after a force-close: the same one proposal.
    await h.forceClose();
    ben = { ...ben, s: (await h.launch()).services };
    expect((await ben.s.lighterWeek.offer(third))?.actionId).toBe(offer.actionId);
    expect(await ben.s.planChange.card(offer.actionId)).toEqual({ kind: 'open' });
    expect(await ben.s.planChange.apply(offer.actionId)).toEqual({ ok: true });
    expect(await ben.s.planChange.undo(offer.actionId)).toBe(true);
    // A fourth Easier: quiet, and the old Summary doesn't ask again.
    h.clockMs += DAY;
    expect(await ben.s.lighterWeek.offer(await workout('easier'))).toBeNull();
  });

  it('an As planned one in between: no offer', async () => {
    await workout('easier');
    h.clockMs += DAY;
    await workout('as_planned');
    h.clockMs += DAY;
    expect(await ben.s.lighterWeek.offer(await workout('easier'))).toBeNull();
  });
});

describe('a quiet word in history', () => {
  it('Easier shows on the row; as planned says nothing', async () => {
    const easy = await workout('easier');
    h.clockMs += DAY;
    const plain = await workout('as_planned');
    const line = async (id: string) => {
      const a = (await ben.s.workout.load(id))?.aggregate;
      if (a === undefined) throw new Error('no workout');
      return workoutValueText(feedWorkoutOf(a, { title: 'x', nowMs: h.clockMs }));
    };
    expect(await line(easy)).toMatch(/ sets? · Easier$/);
    expect(await line(plain)).toMatch(/ sets?$/);
    const recent = (await todayData(ben.s)).recent.map((x) => JSON.stringify(x)).join('\n');
    expect(recent).toContain('Easier');
  });
});
