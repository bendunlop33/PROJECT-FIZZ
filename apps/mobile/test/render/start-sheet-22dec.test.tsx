import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TodayScreen } from '../../src/screens/TodayScreen';
import { logWorkout, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { dumpHtml } from './support/dump-html';
import { benWithHistory, DAY, harness, todayData, withPlan } from './seed';

/** (Ben, 22 Dec) The Start sheet over Today, on real SQLite. */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

async function openOnToday() {
  const ben = await benWithHistory(h);
  await withPlan(h, ben);
  const data = await todayData(ben.s);
  const day = data.days.find((d) => d.key === data.nextKey)?.name ?? 'no day';
  const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Plan week') && t.includes(day), { prefs: { alertsAsk: 'answered' } });
  await r.press(`Start ${day}`);
  await r.waitFor((t) => t.includes(`${day} today`), 'the Start sheet');
  return { ben, day, r };
}
const started = (r: Rendered) => r.nav.filter((c) => JSON.stringify(c).includes('"Workout"'));

describe('the Start sheet on Today', () => {
  it('opens on the plan with nothing written; closing it starts nothing', async () => {
    const { ben, r } = await openOnToday();
    for (const word of ['Easier', 'As planned', 'Harder', 'Time', 'Rest', 'Usual']) expect(r.text()).toContain(word);
    expect(r.text()).not.toContain('Reset');
    dumpHtml(r, 'start-as-planned');
    expect(await ben.s.sessions.active()).toBeNull();
    expectHealthy(r);
    await r.unmount();
  });

  it('Easier then Start: the workout starts once, lighter, with the choice stored', async () => {
    const { ben, r } = await openOnToday();
    await r.press('Easier');
    expect(r.text()).toContain('Reset');
    dumpHtml(r, 'start-easier');
    await r.press('Start');
    await r.waitFor(() => started(r).length > 0, 'the workout to open');
    const a = await ben.s.sessions.active();
    expect(a?.session.startChoice?.effort).toBe('easier');
    expect(a?.session.startChoice?.planned?.length).toBeGreaterThan(0);
    expect(started(r)).toHaveLength(1);
    expectHealthy(r);
    await r.unmount();
  });

  it('Start as planned: the workout as the card shows it, nothing stored about effort', async () => {
    const { ben, r } = await openOnToday();
    await r.press('Start');
    await r.waitFor(() => started(r).length > 0, 'the workout to open');
    const a = await ben.s.sessions.active();
    expect(a).not.toBeNull();
    expect(a?.session.startChoice).toBeUndefined();
    expect(a?.session.checkIn).toEqual({ kind: 'not_asked', reason: 'off' });
    await r.unmount();
  });
});

/** (Review build-22dec, 3) No plan, one saved workout in the rotation. */
describe('Up next with no plan', () => {
  async function upNext() {
    const ben = await benWithHistory(h);
    const id = await logWorkout(h, ben.s, ben.gymId, [
      { exercise: 'Bench press', sets: [{ load: 80, reps: 8, rpe: 8 }] },
      { exercise: 'Lat pulldown', sets: [{ load: 59, reps: 10, rpe: 8 }] },
    ]);
    h.clockMs += 2 * DAY;
    const saved = await ben.s.routines.saveFromSession({ sessionId: id, name: 'Full A', opId: 'save-a', addToRotation: true });
    if (!saved.ok) throw new Error('not saved');
    return { ben, routineId: saved.routine.id };
  }
  const page = (ben: Awaited<ReturnType<typeof benWithHistory>>) => renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Up next') && t.includes('Full A'), { prefs: { alertsAsk: 'answered' } });

  it('Start as planned leaves no draft open behind it', async () => {
    const { ben } = await upNext();
    const r = await page(ben);
    await r.press('Up nextFull AStart');
    await r.waitFor((t) => t.includes('As planned'), 'the Start sheet');
    expect(await ben.s.builder.todayDraft()).not.toBeNull();
    await r.press('Start');
    await r.waitFor(() => started(r).length > 0, 'the workout to open');
    expect(await ben.s.sessions.active()).not.toBeNull();
    expect(await ben.s.builder.todayDraft()).toBeNull();
    expectHealthy(r);
    await r.unmount();
  });

  it('an exercise Ben removed on Your workout stays removed: the sheet starts his draft', async () => {
    const { ben, routineId } = await upNext();
    const opened = await ben.s.builder.openTarget({ kind: 'routine', routineId }, h.ids());
    const slot = opened.snapshot?.workout.blocks[0]?.slots[0];
    if (opened.snapshot === null || slot === undefined) throw new Error('no draft');
    const e = await ben.s.builder.edit(opened.snapshot.draftId, { kind: 'delete_exercise', slotKey: slot.key }, { opId: h.ids(), basis: { version: opened.snapshot.version } });
    expect(e.status).toBe('written');
    const r = await page(ben);
    await r.press('Up nextFull A · editedStart');
    await r.waitFor((t) => t.includes('As planned'), 'the Start sheet');
    await r.press('Start');
    await r.waitFor(() => started(r).length > 0, 'the workout to open');
    const a = await ben.s.sessions.active();
    expect(a?.exercises.length).toBeGreaterThan(0);
    expect(a?.exercises.map((x) => x.exerciseId)).not.toContain(slot.exerciseId);
    await r.unmount();
  });
});
