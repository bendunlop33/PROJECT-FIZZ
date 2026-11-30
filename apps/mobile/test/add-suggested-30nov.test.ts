import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { catalogueExerciseId, type CommandOutcome } from '@fizz/domain';
import type { SessionAggregate } from '@fizz/schemas';

import { workoutMenu } from '../src/workout/table';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/**
 * (Ben, 30 Nov: "there's no in-workout option to add another exercise"; "it doesn't add recommended exercise atm")
 * `Add exercise` is in the workout's `⋯` (both views, any time), and the add sheet opens with a few deterministic
 * `Suggested` rows. Real SQLite, offline, no AI: nothing is added until Ben taps; a tap is the ordinary add.
 */

const DAY = 86_400_000;
let h: Harness;
beforeEach(() => {
  h = createHarness('2026-11-30T07:00:00.000Z');
});
afterEach(async () => {
  await h.cleanup();
});
const ok = (r: CommandOutcome): SessionAggregate => {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.aggregate;
};

async function started() {
  const { services: s } = await h.launch();
  const gymId = await setUpGym(h, s, 'commercial');
  await logWorkout(h, s, gymId, [{ exercise: 'Dumbbell Lateral Raise', sets: [{ load: 10, reps: 12, rpe: 8 }] }]).catch(async () => logWorkout(h, s, gymId, [{ exercise: 'Lateral raise', sets: [{ load: 10, reps: 12, rpe: 8 }] }]));
  h.clockMs += DAY;
  const st = await s.workout.start({ gymId, opId: 'start-today', checkIn: { kind: 'skipped', atUtc: h.now().utc } });
  if (!st.ok) throw new Error(st.error.message);
  return { s, sessionId: st.aggregate.session.id };
}

describe('the add sheet’s Suggested rows (domain pick, service loads)', () => {
  it('an exercise Ben removed today comes back first with its start, snapped to the gym’s kit; nothing is added until he taps', async () => {
    const { s, sessionId } = await started();
    const lateral = catalogueExerciseId('dumbbell-lateral-raise');
    const a = ok(await s.workoutEdit.add(sessionId, lateral, 'add-lateral'));
    const row = a.exercises.find((e) => e.exerciseId === lateral && e.removed === undefined);
    if (row === undefined) throw new Error('no row');
    const gone = ok(await s.workout.dispatch(sessionId, { type: 'remove_exercise', at: h.now(), opId: 'remove-lateral', sessionExerciseId: row.id, expectedVersion: a.session.version }));
    expect(gone.exercises.filter((e) => e.removed === undefined)).toHaveLength(0);

    const rows = await s.workoutEdit.suggest(sessionId);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(3);
    expect(rows[0]).toMatchObject({ exerciseId: lateral, kind: 'cut', why: 'Removed today', sets: 3 });
    // History 10 kg × 12 is a rack dumbbell (per hand, on the gym's kit); one old set is an estimate, so `est.`.
    expect(rows[0]?.line).toMatch(/^10\skg\seach × 12 est\. · 3 sets$/);
    // Reading suggestions changes nothing.
    expect((await s.workout.load(sessionId))?.aggregate.session.version).toBe(gone.session.version);

    // A tap is the ordinary add (versioned, idempotent): the same op twice adds once; Undo takes it out.
    const first = ok(await s.workoutEdit.add(sessionId, lateral, 'tap-1', { sets: rows[0]?.sets ?? 3 }));
    const again = ok(await s.workoutEdit.add(sessionId, lateral, 'tap-1', { sets: rows[0]?.sets ?? 3 }));
    expect(again.exercises.filter((e) => e.exerciseId === lateral && e.removed === undefined)).toHaveLength(1);
    expect(first.session.version).toBe(again.session.version);
    // Now in the workout: no longer suggested.
    expect((await s.workoutEdit.suggest(sessionId)).map((r) => r.exerciseId)).not.toContain(lateral);
  });

  it('a pain-flagged movement is never suggested (rule 9)', async () => {
    const { s, sessionId } = await started();
    const lateral = catalogueExerciseId('dumbbell-lateral-raise');
    const a = ok(await s.workoutEdit.add(sessionId, lateral, 'add-lateral'));
    const row = a.exercises.find((e) => e.exerciseId === lateral && e.removed === undefined);
    if (row === undefined) throw new Error('no row');
    ok(await s.workout.dispatch(sessionId, { type: 'remove_exercise', at: h.now(), opId: 'remove-lateral', sessionExerciseId: row.id, expectedVersion: a.session.version }));
    expect((await s.workoutEdit.suggest(sessionId)).map((r) => r.exerciseId)).toContain(lateral);
    expect((await s.pain.flagMovement({ exerciseId: lateral, exerciseName: 'Lateral raise', opId: 'pain-lateral' })).ok).toBe(true);
    expect((await s.workoutEdit.suggest(sessionId)).map((r) => r.exerciseId)).not.toContain(lateral);
  });
});

describe('Add exercise in the workout’s ⋯ (wiring)', () => {
  const SRC = join(__dirname, '..', 'src');
  const read = (...p: string[]) => readFileSync(join(SRC, ...p), 'utf8');
  const base = { paused: false, openEnded: false, ax: false, gymName: 'Main Gym' };

  it('is in the menu in Focus and Table view, at any time, and for a past log; Time left only when the sheet has something', () => {
    for (const view of ['focus', 'table'] as const) expect(workoutMenu({ ...base, view }).map((m) => m.label)).toContain('Add exercise');
    expect(workoutMenu({ ...base, view: 'table', pastLog: true }).map((m) => m.label)).toContain('Add exercise');
    expect(workoutMenu({ ...base, view: 'table' }).map((m) => m.label)).not.toContain('Time left');
    expect(workoutMenu({ ...base, view: 'table', timeLeft: true }).map((m) => m.label)).toContain('Time left');
    expect(workoutMenu({ ...base, view: 'table', timeLeft: true, pastLog: true }).map((m) => m.label)).not.toContain('Time left');
    const screen = read('screens', 'workout', 'WorkoutScreen.tsx');
    expect(screen).toMatch(/add_exercise: \(\) => \{\s*workoutEdits\.openAdd\(\);/);
    expect(screen).toMatch(/time_left: \(\) => \{\s*setTimeLeftOpen\(true\);/);
  });

  it('the add sheet shows Suggested at the top, ahead of the picker, and a tap adds that row with its sets', () => {
    const sheet = read('ui', 'swap-sheet.tsx');
    expect(sheet.indexOf('recommended.rows.map')).toBeGreaterThan(-1);
    expect(sheet.indexOf('recommended.rows.map')).toBeLessThan(sheet.indexOf('shown.map((sec)'));
    const edits = read('screens', 'workout', 'WorkoutEdits.tsx');
    expect(edits).toContain('workoutEdit.suggest(');
    expect(edits).toContain('pick(x.exerciseId, x.sets)');
    // No AI on this path.
    expect(read('workout', 'workout-edit-service.ts')).not.toMatch(/@fizz\/(providers|coach)|fetch\(|services\.coach/);
  });
});
