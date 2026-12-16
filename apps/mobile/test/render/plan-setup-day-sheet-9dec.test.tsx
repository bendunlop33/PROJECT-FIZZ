import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import { finishWorkout } from '../finish-workout';
import { createHarness, setUpGym, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';

/**
 * (fix, 9 Dec: Ben, "I can't see what the plan has built"; plan-builder-onepage.md §4 interaction 2) The flat day
 * list's day row tap, lost in S5's cleanup, is restored: it opens a sheet with that day's exercises (sets × reps,
 * loads labelled `target` or `est.`, main lift bold). `Open in builder` opens the standard editor on a running
 * plan's not-done day; a done day is read-only, with no edit action.
 */

let h: Harness;
afterEach(async () => {
  await h.cleanup();
});

async function openOnePage(h: Harness, launched: Awaited<ReturnType<Harness['launch']>>): Promise<Rendered> {
  const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup' }, (t) => t.includes('Check your lifts') || t.includes('YOUR WEEK'));
  await r.layout();
  if (r.text().includes('Check your lifts')) {
    await r.press('Continue');
    await r.waitFor((t) => t.includes('YOUR WEEK'), 'the one page');
    await r.layout();
  }
  return r;
}

/** Session 1's day row (first in the flat list): a Pressable labelled `Session 1, …`. */
async function tapSessionOne(r: Rendered): Promise<void> {
  const row = r.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Session 1,'))[0];
  if (row === undefined) throw new Error('no Session 1 day row');
  await act(async () => {
    await (row.props.onPress as (e: unknown) => unknown)({ nativeEvent: {} });
  });
}

describe('Plan setup: day sheet (fix, 9 Dec)', () => {
  it('new plan: tapping a day row opens its exercises, target/est labelled, main lift bold, no Open in builder', async () => {
    h = createHarness('2026-12-09T08:00:00.000Z');
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await openOnePage(h, launched);

    await tapSessionOne(r);
    await r.waitFor((t) => t.includes('Done'), 'the day sheet');
    await r.layout();

    // A load is labelled target or est. somewhere on the sheet (rule 6).
    expect(r.text()).toMatch(/target|est\./);
    // A new (unapplied) plan has no real routine day to open: no `Open in builder` action.
    expect(r.text()).not.toContain('Open in builder');
    // Main lift bold: at least one exercise row's name text carries the bold weight style.
    const bold = r.all((n) => {
      const st = n.props.style as { fontWeight?: string } | { fontWeight?: string }[] | undefined;
      const list = Array.isArray(st) ? st : [st];
      return list.some((s) => s?.fontWeight === '700');
    });
    expect(bold.length).toBeGreaterThan(0);

    await r.press('Done');
    await r.waitFor((t) => t.includes('YOUR WEEK'), 'back on the one page');
    expectHealthy(r);
    await r.unmount();
  });

  it('running plan: a not-done day opens with Open in builder, which reads the day and navigates to WorkoutEditor', async () => {
    h = createHarness('2026-12-09T08:00:00.000Z');
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const session = await s.planBuilder.open();
    if (session === null) throw new Error('no builder');
    const a = { ...session.answers, sessions: 3 as const, schedule: 'any' as const };
    const built = await s.planBuilder.save(session, a, null, h.ids());
    if (!built.ok) throw new Error(`not built: ${built.reason}`);
    const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('not applied');

    const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup', params: { editPlanId: built.planId } }, (t) => t.includes('Edit plan') && t.includes('YOUR WEEK'));
    await r.layout();

    await tapSessionOne(r);
    await r.waitFor((t) => t.includes('Open in builder'), 'the day sheet, Open in builder');
    await r.layout();

    await r.press('Open in builder');
    // The press itself only flushes the handler's synchronous part; `Open in builder` reads the day
    // (`services.plans.weekDay`, a real SQLite read) before navigating. Wrap the wait for that read in
    // `act` too, so the resulting `navigation.navigate` (and any state update it triggers) lands inside
    // React's tracked zone instead of racing the test's assertions (the 16 Dec CI flake).
    await act(async () => {
      await h.settle(s);
    });

    const nav = r.nav.find((c) => c.method === 'navigate' && c.args[0] === 'WorkoutEditor');
    expect(nav).toBeDefined();
    expect(nav?.args[1]).toMatchObject({ from: 'PlanDay', planDay: { planId: built.planId, dayIndex: 0, scope: 'week' } });

    expectHealthy(r);
    await r.unmount();
  });

  it('running plan: a done day is read-only, no Open in builder', async () => {
    h = createHarness('2026-12-09T08:00:00.000Z');
    const launched = await h.launch();
    const s = launched.services;
    const gymId = await setUpGym(h, s);
    const session = await s.planBuilder.open();
    if (session === null) throw new Error('no builder');
    const a = { ...session.answers, sessions: 3 as const, schedule: 'any' as const };
    const built = await s.planBuilder.save(session, a, null, h.ids());
    if (!built.ok) throw new Error(`not built: ${built.reason}`);
    const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('not applied');

    // Complete today's (next) day so it reads `done` this week.
    const d = await s.todaySession.load();
    if (d === null) throw new Error('no Today');
    const day = d.days.find((x) => x.key === d.nextKey);
    const controls = day === undefined ? undefined : d.initial[day.key];
    if (day === undefined || controls === undefined) throw new Error('no Up next');
    const c = await s.todaySession.commit(d, { dayKey: day.key, controls }, h.ids());
    if (!c.ok) throw new Error(c.message);
    const started = await s.todaySession.start({ draftId: c.draftId, expectedVersion: c.version, gymId, opId: h.ids(), checkIn: null });
    if (!started.ok) throw new Error('not started');
    h.clockMs += 60_000;
    await finishWorkout(h, s, started.aggregate.session.id);

    const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup', params: { editPlanId: built.planId } }, (t) => t.includes('Edit plan') && t.includes('YOUR WEEK'));
    await r.layout();

    await tapSessionOne(r);
    await r.waitFor((t) => t.includes('Done'), 'the done day sheet');
    await r.layout();

    expect(r.text()).not.toContain('Open in builder');

    await r.press('Done');
    expectHealthy(r);
    await r.unmount();
  });
});
