import { afterEach, describe, expect, it } from 'vitest';

import { IN_PROGRESS, updated as open798, WORKOUT } from './build-798-seed';
import type { Harness } from './harness';

let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});
const updated = async () => {
  const u = await open798();
  open.push(u.h);
  return u;
};

describe('an update over build 798', () => {
  it('resumes the workout in progress: the logged set as it was, the next one can be logged and it finishes', async () => {
    const { h, s } = await updated();
    const live = await s.workout.load(IN_PROGRESS);
    if (live === null) throw new Error('not there');
    expect(live.aggregate.session.status).toBe('active');
    const done = live.aggregate.sets.filter((x) => x.status === 'completed');
    expect(done).toHaveLength(1);
    expect(done[0]?.actual).toMatchObject({ load: { value: 70 }, reps: 6 });
    const first = done[0];
    if (first === undefined) throw new Error('no logged set');
    const next = live.aggregate.sets.find((x) => x.sessionExerciseId === first.sessionExerciseId && x.setType !== 'warmup' && x.id !== first.id);
    const ex = live.aggregate.exercises.find((e) => e.id === next?.sessionExerciseId);
    if (next === undefined || ex === undefined) throw new Error('no next set');
    const logged = await s.workout.dispatch(IN_PROGRESS, { type: 'log_set', at: h.now(), opId: 'after-update', setId: next.id, values: { load: { value: 70, unit: ex.unit, convention: ex.loadConvention }, reps: 5, durationS: null, rpe: 9, rir: null }, restTimerId: h.ids() });
    expect(logged.ok).toBe(true);
    const version = (await s.workout.load(IN_PROGRESS))?.aggregate.session.version ?? 0;
    expect((await s.workout.dispatch(IN_PROGRESS, { type: 'finish', at: h.now(), opId: 'finish-after', expectedVersion: version, endedAt: null })).ok).toBe(true);
    expect((await s.workout.load(IN_PROGRESS))?.aggregate.sets.find((x) => x.id === first.id)).toEqual(first);
  });

  it('opens its reviews: the training one with its applied change, the workout one with its question, the weekly and block ones', async () => {
    const { s } = await updated();
    const v = await s.trainingReview.view();
    expect(v).toMatchObject({ headline: 'Your main lift is flat.', lead: 'It has not moved for three weeks.', by: 'coach', points: [] });
    expect(v?.changes).toHaveLength(1);
    expect(v?.changes[0]?.status).toBe('applied');
    expect(await s.workoutReview.view(WORKOUT)).toMatchObject({ headline: 'A solid day.', lead: 'Every set was done.', points: [], question: { text: 'Did you sleep badly?' } });
    expect((await s.trainingReview.past()).map((p) => p.headline)).toContain('Your main lift is flat.');
    expect((await s.reviews.pastWeeks()).length).toBeGreaterThan(0);
    const past = (await s.blockProgress.blocks(null))?.rows.filter((r) => !r.current) ?? [];
    expect(past.length).toBeGreaterThan(0);
    for (const b of past) expect(await s.trainingReview.view({ blockKey: b.key })).not.toBeNull();
    // What it applied is listed, and Undo still takes it back.
    const [made] = await s.trainingReview.made();
    expect(made?.change).toMatchObject({ status: 'applied', canUndo: true });
    expect(await s.trainingReview.undo(made?.reviewId ?? '', made?.change.id ?? '')).toBe(true);
    expect((await s.trainingReview.made())[0]?.change).toMatchObject({ status: 'undone', canUndo: false });
  });
});
