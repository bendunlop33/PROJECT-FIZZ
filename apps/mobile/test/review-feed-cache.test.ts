import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONNECTED, StepModel, toolCall } from './coach-model';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/**
 * (perf fix, Today cold-launch regression) `reviewFeedInput` (behind `history.feed()` and Today's Recent) reads
 * every stored weekly review's detail and every ended block's recap to build the feed's review cards. A finished
 * review never changes once stored, so repeated reads shouldn't recompute it: `reviews.review()` and
 * `blockReview.recap()` are each called at most once per ID across repeated feed reads.
 */
describe('review feed: cached review and recap reads', () => {
  let h: Harness;
  let model: StepModel;
  beforeEach(() => {
    model = new StepModel([], { weekly: true });
    h = createHarness('2026-10-13T07:00:00.000Z', { coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });
  });
  afterEach(async () => {
    await h.cleanup();
  });

  it('a stored weekly review is read once across repeated history.feed() calls', async () => {
    const { services: s } = await h.launch({ weeklyCoach: true });
    const gymId = await setUpGym(h, s);
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 80, reps: 5, rpe: 8 }] }]);
    model = new StepModel([() => toolCall('weekly_review', { verdict: 'Felt good.', lines: ['1 session logged.'], tweaks: [] })], { weekly: true });
    h.clockMs = Date.parse('2026-10-19T08:00:00.000Z');
    const run = await s.reviews.runOnOpen();
    expect(run.kind).toBe('reviewed');

    const spy = vi.spyOn(s.reviews, 'review');
    const first = await s.history.feed();
    const reviewRows = first.items.filter((i) => i.kind === 'review');
    expect(reviewRows.length).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledTimes(1);

    await s.history.feed();
    await s.history.feed();
    // Three feed reads in total; the stored review's own detail is read only the first time.
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
