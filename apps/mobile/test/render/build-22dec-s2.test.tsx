import { act } from 'react';
import { ActionSheetIOS } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { supersetNextCommand } from '@fizz/domain';

import { CoachSheetScreen } from '../../src/screens/coach/CoachSheetScreen';
import { TodayScreen } from '../../src/screens/TodayScreen';
import type { DevicePrefs } from '../../src/device/prefs';
import { PlanChangeCard } from '../../src/screens/coach/PlanChangeCard';
import { SummaryScreen } from '../../src/screens/workout/SummaryScreen';
import { WorkoutScreen } from '../../src/screens/workout/WorkoutScreen';
import { openingPick, startSheetView } from '../../src/start/start-model';
import { finishWorkout } from '../finish-workout';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { benWithHistory, DAY, doPlanDay, harness, startPlanDay, todayData, withPlan, type Ben } from './seed';
import { dumpHtml } from './support/dump-html';

/** (Ben, 22 Dec; build-22dec S2) `Pain or illness`, `Rest` for the sets left, `Lighter week?`, on real SQLite. */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await h.cleanup();
});

async function tapLabel(r: Rendered, label: RegExp, last = false): Promise<void> {
  const found = r.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && label.test(n.props.accessibilityLabel));
  const t = last ? found.at(-1) : found[0];
  if (t === undefined) throw new Error(`nothing labelled ${String(label)}`);
  await act(async () => {
    await (t.props.onPress as (e: unknown) => unknown)({ nativeEvent: {} });
  });
}
/** The workout's `⋯`, then an item of it. */
async function menu(r: Rendered, item: string): Promise<void> {
  const spy = vi.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o, cb) => {
    cb(o.options.indexOf(item));
  });
  await tapLabel(r, /^Workout menu$/);
  expect(spy.mock.calls[0]?.[0].options).toContain(item);
  spy.mockRestore();
}
const prefs: Partial<DevicePrefs> = { alertsAsk: 'answered' as const };

async function onToday(patch: Parameters<typeof withPlan>[2] = {}): Promise<{ ben: Ben; r: Rendered }> {
  const ben = await benWithHistory(h);
  await withPlan(h, ben, patch);
  const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Plan week'), { prefs });
  return { ben, r };
}

describe('Pain or illness', () => {
  it('from today’s day sheet: Ill today, then Skip workout; kept, nothing started', async () => {
    const { ben, r } = await onToday({ sessions: 4, schedule: 'set', days: [0, 2, 4, 5] });
    dumpHtml(r, 'today');
    await tapLabel(r, /^Today, Monday 19/);
    await r.waitFor((t) => t.includes('Pain or illness'), 'the day sheet');
    dumpHtml(r, 'day-sheet');
    await r.press('Pain or illness');
    await r.waitFor((t) => t.includes('Not sure where'), 'the report sheet');
    expect(r.text()).toContain('stop and get medical help now');
    dumpHtml(r, 'report');
    await r.press('Ill today');
    await r.waitFor((t) => t.includes('Train anyway'), 'the ill step');
    dumpHtml(r, 'report-ill');
    await r.press('Skip workout');
    await r.waitFor((t) => t.includes('Workout skipped'), 'the toast');
    expect(await ben.s.checkIns.forStart()).toEqual({ kind: 'not_asked', reason: 'off' });
    expect(await ben.s.sessions.active()).toBeNull();
    expectHealthy(r);
    await r.unmount();
  });

  it('in the workout’s ⋯: Not sure where is saved on this workout, with Undo', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const id = await startPlanDay(h, ben);
    const r = await renderScreen(h, ben.launched, WorkoutScreen, { name: 'Workout' }, (t) => t.includes('|Finish|') && t.includes('|Log '), { prefs });
    dumpHtml(r, 'workout');
    await menu(r, 'Pain or illness');
    await r.waitFor((t) => t.includes('Not sure where'), 'the report sheet');
    await r.press('Not sure where');
    await r.waitFor((t) => t.includes('Pain · not sure where') && t.includes('Undo'), 'the toast');
    expect(await ben.s.checkIns.said(id)).toMatchObject({ pain: true, ill: false });
    await r.press('Undo');
    for (let i = 0; i < 100 && (await ben.s.checkIns.said(id)).pain; i += 1) await act(async () => { await new Promise((q) => setTimeout(q, 10)); });
    expect((await ben.s.checkIns.said(id)).pain).toBe(false);
    await r.unmount();
  });
});

describe('Rest for the sets left', () => {
  it('⋯ › Rest: a step changes every such set left, at once', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const id = await startPlanDay(h, ben);
    const before = (await ben.s.workout.load(id))?.aggregate.sets ?? [];
    const r = await renderScreen(h, ben.launched, WorkoutScreen, { name: 'Workout' }, (t) => t.includes('|Finish|') && t.includes('|Log '), { prefs });
    await menu(r, 'Rest');
    await r.waitFor((t) => t.includes('Sets left'), 'the rest sheet');
    dumpHtml(r, 'workout-rest');
    await tapLabel(r, /^(More|Increase|Isolation).*/);
    let n = 0;
    for (let i = 0; i < 100 && n === 0; i += 1) {
      await act(async () => { await new Promise((q) => setTimeout(q, 10)); });
      const now = (await ben.s.workout.load(id))?.aggregate.sets ?? [];
      n = now.filter((x) => x.rest.seconds !== before.find((b) => b.id === x.id)?.rest.seconds).length;
    }
    expect(n).toBeGreaterThan(0);
    await r.unmount();
  });
});

describe('the Start sheet’s other states', () => {
  it('40 min, own rests; Harder off with pain', async () => {
    const { ben, r } = await onToday();
    const data = await todayData(ben.s);
    const day = data.days.find((d) => d.key === data.nextKey)?.name ?? '';
    await r.press(`Start ${day}`);
    await r.waitFor((t) => t.includes(`${day} today`), 'the Start sheet');
    for (let i = 0; i < 2; i += 1) await tapLabel(r, /^Time, less$/);
    dumpHtml(r, 'start-shorter');
    await tapLabel(r, /^Rest/);
    await tapLabel(r, / rest, more$/);
    expect(r.text()).toContain('New rests');
    dumpHtml(r, 'start-own-rests');
    await tapLabel(r, /^Rest, Your own$/);
    expect(r.text()).toContain('Your own');
    await r.unmount();

    await ben.s.checkIns.say({ what: 'pain', sessionId: null, opId: 'pain-1' });
    const r2 = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Plan week'), { prefs });
    await r2.press(`Start ${day}`);
    await r2.waitFor((t) => t.includes(`${day} today`), 'the Start sheet');
    expect(r2.text()).toContain('Harder: ');
    dumpHtml(r2, 'start-harder-off');
    await r2.unmount();
  });
});

describe('Summary', () => {
  it('the word Easier, and Lighter week? after the third; Skip is kept', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    let id = '';
    const saved: Partial<DevicePrefs>[] = [];
    for (let i = 0; i < 3; i += 1) {
      if (i > 0) h.clockMs += DAY;
      const d = await todayData(ben.s);
      const key = d.nextKey ?? '';
      const controls = d.initial[key];
      const model = controls === undefined ? null : ben.s.todaySession.startModel(d, { dayKey: key, controls });
      if (controls === undefined || model === null) throw new Error('no card');
      const c = await ben.s.todaySession.commit(d, { dayKey: key, controls }, h.ids());
      if (!c.ok) throw new Error(c.message);
      const s = await ben.s.builder.start(c.draftId, { opId: h.ids(), expectedVersion: c.version, gymId: ben.gymId, checkIn: null, chosen: startSheetView(model, { ...openingPick(model), effort: 'easier' }).chosen, ownDay: true });
      if (!s.ok) throw new Error(s.message);
      id = s.sessionId;
      await finishWorkout(h, ben.s, id);
    }
    const r = await renderScreen(h, ben.launched, SummaryScreen, { name: 'Summary', params: { sessionId: id } }, (t) => t.includes('Lighter week?') && t.includes('Apply'), { prefs, onPrefs: (c) => saved.push(c) });
    expect(r.text()).toMatch(/ sets?, Easier\|/);
    dumpHtml(r, 'summary-lighter-week');
    expectHealthy(r);
    await tapLabel(r, /^Skip$/);
    await r.unmount();
    // Kept on this phone: the same Summary (and the chat's own card of it) opens skipped.
    const [skip] = saved;
    expect(Object.values(skip?.reviewChanges ?? {})).toEqual([{ status: 'skipped' }]);
    const again = await renderScreen(h, ben.launched, SummaryScreen, { name: 'Summary', params: { sessionId: id } }, (t) => t.includes('How did it feel?'), { prefs: { ...prefs, ...skip } });
    expect(again.text()).not.toContain('Lighter week?');
    await again.unmount();
    const record = await ben.s.lighterWeek.offer(id);
    if (record === null) throw new Error('no record');
    const card = await renderScreen(h, ben.launched, () => <PlanChangeCard record={record} />, { name: 'Card' }, (t) => t.includes('Skipped'), { prefs: { ...prefs, ...skip } });
    expect(card.text()).not.toContain('Apply');
    await card.unmount();
  });
});

describe('Today’s week', () => {
  it('a trained day is filled with a ✓; VoiceOver says done and Planned', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    await doPlanDay(h, ben);
    h.clockMs += DAY;
    const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Plan week'), { prefs });
    dumpHtml(r, 'today-week');
    const tiles = r.all((n) => typeof n.props.accessibilityLabel === 'string' && /^(Today, )?(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d+/.test(n.props.accessibilityLabel) && typeof n.props.onPress === 'function');
    expect(tiles[0]?.props.accessibilityLabel).toMatch(/^Monday 19: .+, done$/);
    expect(tiles.some((t) => /, Planned$/.test(String(t.props.accessibilityLabel)))).toBe(true);
    expect(JSON.stringify(tiles[0]?.props.style)).toContain('#15301F');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('a superset', () => {
  it('one page with both, and its own round row in Rest', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const id = await startPlanDay(h, ben);
    const a = (await ben.s.workout.load(id))?.aggregate;
    const second = a?.exercises[1];
    const cmd = a === undefined || second === undefined ? null : supersetNextCommand(a, second.id, { opId: h.ids(), at: h.now() });
    if (cmd === null) throw new Error('no pair');
    expect(await ben.s.workout.dispatch(id, cmd)).toMatchObject({ ok: true });
    const r = await renderScreen(h, ben.launched, WorkoutScreen, { name: 'Workout' }, (t) => t.includes('|Finish|') && t.includes('|Log '), { prefs });
    await tapLabel(r, /^Exercise 2/);
    dumpHtml(r, 'superset');
    await menu(r, 'Rest');
    await r.waitFor((t) => t.includes('Superset round'), 'the round row');
    await r.unmount();
  });
});

describe('Coach', () => {
  it('opens', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const r = await renderScreen(h, ben.launched, CoachSheetScreen, { name: 'Coach', params: { entry: { kind: 'today' } } }, () => true, { prefs });
    dumpHtml(r, 'coach');
    await r.unmount();
  });
});
