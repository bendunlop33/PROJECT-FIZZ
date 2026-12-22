import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SummaryScreen } from '../../src/screens/workout/SummaryScreen';
import { createHarness, logWorkout, setUpGym, type Harness } from '../harness';
import { expectHealthy, renderScreen } from './render-screen';

/**
 * (15 Dec fix) Highlights rows open the exercise's history, the same pattern as Vs last time: a tap navigates to
 * `ExerciseProgress` with the matching `sessionExerciseId`.
 */

let h: Harness;
beforeEach(() => {
  h = createHarness('2026-11-09T17:00:00.000Z');
});
afterEach(async () => {
  await h.cleanup();
});

describe('Summary Highlights tap (15 Dec)', () => {
  it('a Highlights row opens the exercise history, like Vs last time', async () => {
    const launched = await h.launch();
    const s = launched.services;
    const gymId = await setUpGym(h, s);

    await logWorkout(h, s, gymId, [{ exercise: 'Barbell row', sets: [{ load: 90, reps: 10, rpe: 8 }, { load: 90, reps: 10, rpe: 8 }, { load: 90, reps: 10, rpe: 8 }] }]);
    h.clockMs = Date.parse('2026-11-16T17:00:00.000Z');
    const sessionId = await logWorkout(h, s, gymId, [{ exercise: 'Barbell row', sets: [{ load: 95, reps: 10, rpe: 8 }, { load: 95, reps: 10, rpe: 8 }, { load: 95, reps: 10, rpe: 8 }] }]);
    const aggregate = (await s.workout.load(sessionId))?.aggregate;
    const ex = aggregate?.exercises.find((e) => e.exerciseName === 'Barbell row');
    // Shorthand: `ex.id` is the session-exercise id, `ex.exerciseId` the catalogue id.
    if (ex === undefined) throw new Error('no exercise');

    const r = await renderScreen(h, launched, SummaryScreen, { name: 'Summary', params: { sessionId } }, (t) => t.includes('Highlights'));
    expectHealthy(r);

    const row = r.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Barbell row') && n.props.accessibilityHint !== 'Why?')[0];
    expect(row).toBeDefined();
    (row?.props.onPress as () => void)();

    expect(r.nav).toContainEqual({ method: 'navigate', args: ['ExerciseProgress', { exerciseId: ex.exerciseId, sessionId, sessionExerciseId: ex.id, name: 'Barbell row' }] });
    expect(r.errors).toEqual([]);
    await r.unmount();
  });
});
