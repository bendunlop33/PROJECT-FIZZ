import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TodayScreen } from '../../src/screens/TodayScreen';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { dumpHtml } from './support/dump-html';
import { benWithHistory, harness, todayData, withPlan } from './seed';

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
