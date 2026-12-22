import { act } from 'react';
import type { TestInstance } from 'test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionAggregate } from '@fizz/schemas';

import { WorkoutScreen } from '../../src/screens/workout/WorkoutScreen';
import type { AppServices } from '../../src/services/app-services';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { benWithHistory, harness, startPlanDay, withPlan } from './seed';

/**
 * (build-22dec S1) Looking at another exercise never makes it next (the `next` bug), rendered on a real plan day over
 * real SQLite: what's in progress is read back from the stored workout, never from the screen.
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await h.cleanup();
});

const load = async (s: AppServices, id: string): Promise<SessionAggregate> => {
  const d = await s.workout.load(id);
  if (d === null) throw new Error('no workout');
  return d.aggregate;
};
const button = (r: Rendered, label: string | RegExp): TestInstance | undefined => r.all((x) => typeof x.props.onPress === 'function' && typeof x.props.accessibilityLabel === 'string' && (typeof label === 'string' ? x.props.accessibilityLabel === label : label.test(x.props.accessibilityLabel)))[0];
async function tap(n: TestInstance | undefined): Promise<void> {
  if (n === undefined) throw new Error('nothing to tap');
  await act(async () => {
    await (n.props.onPress as (e: unknown) => unknown)({ nativeEvent: {} });
  });
}
/** Lets any write a tap might have started land. */
const settle = async () => {
  for (let i = 0; i < 15; i += 1) await act(async () => { await new Promise((q) => setTimeout(q, 10)); });
};

async function open() {
  const ben = await benWithHistory(h);
  await withPlan(h, ben);
  const id = await startPlanDay(h, ben);
  const names = (await load(ben.s, id)).exercises.filter((e) => e.removed === undefined).map((e) => e.exerciseName);
  const r = await renderScreen(h, ben.launched, WorkoutScreen, { name: 'Workout' }, (t) => t.includes('|Last|'));
  return { ben, id, names, r };
}

describe('looking at another exercise', () => {
  it('writes nothing; the button returns to the one in progress, a dot marks it; a relaunch opens on it', async () => {
    const { ben, id, names, r } = await open();
    const before = await load(ben.s, id);
    expect(button(r, /^Exercise 1, .*in progress/)).toBeUndefined();

    await tap(button(r, /^Exercise 2, /));
    await settle();
    expect(r.text()).toContain(`|Return to ${names[0] ?? ''}`);
    expect(button(r, /^Exercise 1, .*in progress/)).toBeDefined();
    expect(button(r, /^Exercise 2, .*showing/)).toBeDefined();
    const looking = await load(ben.s, id);
    expect(looking.session.activeSetId).toBe(before.session.activeSetId);
    expect(looking.session.version).toBe(before.session.version);
    // The button never says Log here, so a tap on it can't log the wrong set.
    expect(button(r, /^Log /)).toBeUndefined();

    await tap(button(r, `Return to ${names[0] ?? ''}`));
    await settle();
    expect(button(r, /^Exercise 1, .*showing/)).toBeDefined();
    expect(r.text()).toMatch(/\|Log [\d.]+/);
    expect((await load(ben.s, id)).session.version).toBe(before.session.version);
    await tap(button(r, /^Exercise 2, /));
    await settle();
    expectHealthy(r);
    await r.unmount();

    // Force-closed while looking at exercise 2: it opens on exercise 1, still in progress.
    const again = await h.launch();
    const r2 = await renderScreen(h, again, WorkoutScreen, { name: 'Workout' }, (t) => t.includes('|Last|'));
    expect(button(r2, /^Exercise 1, .*showing/)).toBeDefined();
    expect((await load(again.services, id)).session.activeSetId).toBe(before.session.activeSetId);
    await r2.unmount();
  });

  it('tapping one of its sets makes it the one in progress, without logging it', async () => {
    const { ben, id, names, r } = await open();
    await tap(button(r, /^Exercise 2, /));
    await settle();
    const row = r.all((x) => typeof x.props.onPress === 'function' && Array.isArray(x.props.accessibilityActions) && /^(Set 1|Warm-up), /.test(String(x.props.accessibilityLabel)))[0];
    await tap(row);
    await settle();
    const after = await load(ben.s, id);
    const active = after.sets.find((x) => x.id === after.session.activeSetId);
    expect(after.exercises.find((e) => e.id === active?.sessionExerciseId)?.exerciseName).toBe(names[1]);
    expect(after.sets.every((x) => x.status !== 'completed')).toBe(true);
    expect(r.text()).not.toContain('Return to');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('delete a set (the left swipe is gone; the hold menu’s own gesture needs a phone)', () => {
  it('VoiceOver’s Delete removes it with Undo; Undo puts it back', async () => {
    const { ben, id, r } = await open();
    const row = r.all((x) => typeof x.props.onAccessibilityAction === 'function' && /^Set 1, /.test(String(x.props.accessibilityLabel)) && (x.props.accessibilityActions as { name: string }[]).some((a) => a.name === 'delete'))[0];
    if (row === undefined) throw new Error('no Delete on Set 1');
    const live = async () => (await load(ben.s, id)).sets.filter((x) => x.status !== 'deleted').length;
    const n = await live();
    await act(async () => {
      (row.props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: 'delete' } });
      await Promise.resolve();
    });
    await r.waitFor((t) => t.includes('deleted') && t.includes('Undo'), 'the delete toast');
    expect(await live()).toBe(n - 1);
    await r.press('Undo');
    for (let i = 0; i < 100 && (await live()) !== n; i += 1) await act(async () => { await new Promise((q) => setTimeout(q, 10)); });
    expect(await live()).toBe(n);
    expect(r.errors).toEqual([]);
    await r.unmount();
  });
});
