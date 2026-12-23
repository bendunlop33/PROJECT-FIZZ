import { act } from 'react';
import { ActionSheetIOS } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionAggregate } from '@fizz/schemas';

import { SummaryScreen } from '../../src/screens/workout/SummaryScreen';
import type { AppServices } from '../../src/services/app-services';
import { logWorkout, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * backlog #154 (Ben, 10 Dec): "Edit a finished workout: values, set types, a forgotten set". The Summary's
 * `Exercises · done` rows get an `Edit` action: its logged sets (each opening `EditSet`, the live workout's own
 * correction sheet) and `Add a set` for one done but never logged, straight to `completed` so `EditSet` can correct
 * it at once (rule 2: an explicit, versioned, audited write with Undo, never a silent one).
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await h.cleanup();
});

const aggregateOf = async (s: AppServices, sessionId: string) => (await s.workout.load(sessionId))?.aggregate as SessionAggregate;

/** Pick an exercise's `Edit` button on a rendered, expanded Summary. */
function editButtonFor(r: Rendered, label: string) {
  return r.all((x) => x.props.accessibilityLabel === label && typeof x.props.onPress === 'function')[0];
}

describe('Summary › Exercises · done › Edit: a finished workout’s sets', () => {
  it('lists the exercise’s logged sets; tapping one opens EditSet on it', async () => {
    const ben = await benWithHistory(h);
    const sessionId = await logWorkout(h, ben.s, ben.gymId, [{ exercise: 'Bench press', sets: [{ load: 80, reps: 8, rpe: 8 }] }]);
    const before = await aggregateOf(ben.s, sessionId);
    const setId = before.sets.find((x) => x.status === 'completed')?.id;
    if (!setId) throw new Error('no logged set');

    const r = await renderScreen(h, ben.launched, SummaryScreen, { name: 'Summary', params: { sessionId } }, (t) => t.includes('Next time'));
    expectHealthy(r);
    await act(async () => {
      (r.all((x) => x.props.testID === 'summary-title')[0]?.props.onPress as (() => void) | undefined)?.();
      await Promise.resolve();
    });
    await r.waitFor((t) => t.includes('Edit'), 'the Edit action on the done row');

    let shown: string[] = [];
    vi.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o: { options: string[] }, cb: (i: number) => void) => {
      shown = o.options;
      cb(0);
    });
    const edit = editButtonFor(r, 'Edit Bench press’s sets');
    if (!edit) throw new Error('no Edit button for Bench press');
    await act(async () => {
      (edit.props.onPress as () => void)();
      await Promise.resolve();
    });
    expect(shown[0]).toContain('80');
    expect(shown).toContain('Add a set');
    expect(shown.at(-1)).toBe('Cancel');
    const nav = r.nav.filter((c) => c.method === 'navigate').at(-1);
    expect(nav?.args[0]).toBe('EditSet');
    expect(nav?.args[1]).toMatchObject({ sessionId, setId });
    expect(r.errors).toEqual([]);
    await r.unmount();
  });

  it('“Add a set” adds a completed set (rule 2: a real, versioned, audited write, never invented) then opens EditSet on it', async () => {
    const ben = await benWithHistory(h);
    const sessionId = await logWorkout(h, ben.s, ben.gymId, [{ exercise: 'Bench press', sets: [{ load: 80, reps: 8, rpe: 8 }] }]);
    const before = await aggregateOf(ben.s, sessionId);
    const existing = new Set(before.sets.map((x) => x.id));

    const r = await renderScreen(h, ben.launched, SummaryScreen, { name: 'Summary', params: { sessionId } }, (t) => t.includes('Next time'));
    await act(async () => {
      (r.all((x) => x.props.testID === 'summary-title')[0]?.props.onPress as (() => void) | undefined)?.();
      await Promise.resolve();
    });
    await r.waitFor((t) => t.includes('Edit'), 'the Edit action on the done row');

    vi.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o: { options: string[] }, cb: (i: number) => void) => {
      cb(o.options.indexOf('Add a set'));
    });
    const edit = editButtonFor(r, 'Edit Bench press’s sets');
    if (!edit) throw new Error('no Edit button for Bench press');
    await act(async () => {
      (edit.props.onPress as () => void)();
      await Promise.resolve();
      await Promise.resolve();
    });

    const after = await aggregateOf(ben.s, sessionId);
    const added = after.sets.find((x) => !existing.has(x.id));
    if (!added) throw new Error('no set added');
    expect(added.status).toBe('completed');
    expect(added.actual).toMatchObject({ reps: 8 });
    expect(added.version).toBe(1);
    // Nothing else on the workout moved (rule 2).
    for (const b of before.sets) expect(after.sets.find((x) => x.id === b.id)).toEqual(b);

    const nav = r.nav.filter((c) => c.method === 'navigate').at(-1);
    expect(nav?.args[0]).toBe('EditSet');
    expect(nav?.args[1]).toMatchObject({ sessionId, setId: added.id });
    expect(r.errors).toEqual([]);
    await r.unmount();
  });
});
