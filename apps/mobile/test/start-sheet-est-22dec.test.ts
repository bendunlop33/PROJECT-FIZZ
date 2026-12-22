import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { BuilderWorkout } from '@fizz/domain';

import { openingPick, startSheetView, type StartModel } from '../src/start/start-model';
import type { Harness } from './harness';
import { benWithHistory, harness, todayData, withPlan, type Ben } from './render/seed';

/** ET7 on every way to the Start sheet: Today's card, a draft (Your workout, Up next, a coach's), and Repeat. */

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

/** The same model with every exercise done last time, and its load read as `source` (`calc`: worked out from an estimated max). */
const from = (m: StartModel, source: 'calc' | 'rule'): StartModel => {
  const as = (w: BuilderWorkout): BuilderWorkout => ({ ...w, blocks: w.blocks.map((b) => ({ ...b, slots: b.slots.map((s) => ({ ...s, source, rows: s.rows.map((r) => ({ ...r, rpe: 8 })) })) })) });
  const { ctx } = m.plan;
  const loads: typeof ctx.loads = (id) => {
    const l = { ...ctx.loads(id) };
    delete l.secondary;
    return { ...l, lastTop: { value: 100, reps: 8, rpe: 8 }, ruleTarget: { value: 100, reps: 8, rpe: 8, yieldsToHistory: true }, ruleReps: null };
  };
  return { ...m, plan: { ...m.plan, ctx: { ...ctx, loads }, base: as(m.plan.base), ...(m.plan.opened === undefined ? {} : { opened: { ...m.plan.opened, workout: as(m.plan.opened.workout) } }) } };
};

async function models(): Promise<Record<'today' | 'draft' | 'repeat', StartModel>> {
  const data = await todayData(ben.s);
  const key = data.nextKey ?? '';
  const controls = data.initial[key];
  if (controls === undefined) throw new Error('no card');
  const sel = { dayKey: key, controls };
  const today = ben.s.todaySession.startModel(data, sel);
  const c = await ben.s.todaySession.commit(data, sel, h.ids());
  if (!c.ok) throw new Error(c.message);
  const draft = await ben.s.builder.startModel(c.draftId);
  const [last] = await ben.s.history.feed().then((f) => f.items.flatMap((i) => (i.kind === 'workout' ? [i.sessionId] : [])));
  const repeat = last === undefined ? null : await ben.s.builder.repeatModel(last, ben.gymId, 'Repeat');
  if (today === null || draft === null || repeat?.model == null) throw new Error('no model');
  return { today, draft, repeat: repeat.model };
}

describe('Harder and est. targets (ET7)', () => {
  it('never offered on est. targets, on any start', async () => {
    for (const [path, m] of Object.entries(await models())) {
      const v = startSheetView(from(m, 'calc'), { ...openingPick(m), effort: 'harder' });
      expect([path, v.harder.available, v.effort]).toEqual([path, false, 'as_planned']);
      // The same workout with loads he has done: `est.` is what stopped it.
      const known = startSheetView(from(m, 'rule'), { ...openingPick(m), effort: 'harder' });
      expect([path, known.harder.why ?? 'on', v.harder.why]).toEqual([path, 'on', 'targets are estimates']); //X
      expect(v.chosen.choice).toBeNull();
    }
  });
});
