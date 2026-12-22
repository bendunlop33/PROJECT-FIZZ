import { afterEach, describe, expect, it } from 'vitest';

import type { CoachModelPort, ModelEvent, ModelRequest } from '@fizz/coach';
import { isRecordSet } from '@fizz/domain';
import type { WorkoutReviewArgs } from '@fizz/schemas';

import type { AppServices } from '../src/services/app-services';
import { benWithBlocks, DAY, logPlanDay } from './block-seed';
import { CONNECTED, toolCall } from './coach-model';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/** The after-workout review in the whole app on real SQLite (build-22dec S3): once by itself, stored, resumed, retried. */

/** Answers `workout_review` with `answer`; every other request is unavailable, as with no coach. */
class ReviewModel implements CoachModelPort {
  readonly asked: ModelRequest[] = [];
  answer: ((r: ModelRequest) => ModelEvent[]) | 'hang' = () => [{ type: 'error', error: 'network' }];
  async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
    await Promise.resolve();
    if (typeof request.toolChoice !== 'object' || request.toolChoice.name !== 'workout_review') {
      yield { type: 'error', error: 'unavailable' };
      return;
    }
    this.asked.push(request);
    if (this.answer === 'hang') await new Promise(() => undefined);
    else yield* this.answer(request);
  }
}
const review = (over: Partial<WorkoutReviewArgs> = {}) => () => toolCall('workout_review', { headline: 'A solid day.', lead: null, winExerciseId: null, compareExerciseId: null, suggestion: null, question: null, ...over });

let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});
const coachOf = (model: CoachModelPort) => ({ model: () => model, connection: () => Promise.resolve(CONNECTED) });
const settled = async (s: AppServices, id: string) => {
  for (let i = 0; i < 200; i += 1) {
    const v = await s.workoutReview.view(id);
    if (v !== null && v.state !== 'writing' && v.state !== 'none') return v;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('still writing');
};
async function app(model: CoachModelPort | null) {
  const h = createHarness('2026-10-13T07:00:00.000Z', model === null ? {} : { coach: coachOf(model) });
  open.push(h);
  const { services: s } = await h.launch();
  return { h, s, gymId: await setUpGym(h, s) };
}
const BENCH = [{ exercise: 'Bench press', sets: [{ load: 80, reps: 5, rpe: 8 }, { load: 80, reps: 5, rpe: 8 }] }];

describe('the after-workout review', () => {
  it('runs once by itself after Finish; a second ask of the same workout runs nothing; its headline is for Recent', async () => {
    const model = new ReviewModel();
    model.answer = review({ headline: 'These are your starting numbers.' });
    const { h, s, gymId } = await app(model);
    const id = await logWorkout(h, s, gymId, BENCH);
    const v = await settled(s, id);
    expect(v).toMatchObject({ state: 'done', statusText: null, canRetry: false, headline: 'These are your starting numbers.', win: null, suggestion: null, question: null });
    expect(v.meta).toMatch(/ · 2 sets$/);
    expect(v.map.muscles.find((m) => m.group === 'Chest')?.done).toBe(2);
    expect(model.asked).toHaveLength(1);
    await s.workoutReview.retry(id);
    await s.workoutReview.ensure(id);
    await s.workoutReview.resume();
    expect(model.asked).toHaveLength(1);
    expect((await s.workoutReview.headlines()).get(id)?.headline).toBe('These are your starting numbers');
    // Feel isn't what it was made from; a corrected set is.
    const feel = await s.reviews.feelOf(id);
    await s.workout.dispatch(id, { type: 'set_feel', at: h.now(), opId: 'f1', feel: 'hard', expectedVersion: feel?.version ?? 0 });
    expect((await s.workoutReview.view(id))?.state).toBe('done');
    const set = (await s.workout.load(id))?.aggregate.sets.find((x) => x.status === 'completed');
    if (set === undefined) throw new Error('no set');
    const fixed = await s.workout.dispatch(id, { type: 'correct_set', at: h.now(), opId: 'c1', setId: set.id, expectedSetVersion: set.version, patch: { reps: 6 } });
    expect(fixed.ok ? null : fixed.error).toBeNull();
    expect(await s.workoutReview.view(id)).toMatchObject({ state: 'out_of_date', canRetry: true, headline: 'These are your starting numbers.' });
    expect(model.asked).toHaveLength(1);
    model.answer = review({ headline: 'Six reps on bench.' });
    await s.workoutReview.retry(id);
    expect(await s.workoutReview.view(id)).toMatchObject({ state: 'done', headline: 'Six reps on bench.' });
    expect(model.asked).toHaveLength(2);
  });

  it('a stack at another gym is never the time to beat: the older one on this machine is, and the coach is told (finding 2)', async () => {
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    const other = h.ids();
    await s.setup.saveGym({ gymId: other, name: 'Other gym', draft: s.coachingKnowledge.buildGymDraft('commercial', 'kg') });
    const pull = (load: number) => [{ exercise: 'Lat pulldown', sets: [{ load, reps: 8, rpe: 8 }] }];
    model.answer = (r) => review({ winExerciseId: /Exercise IDs: \{"([^"]+)"/.exec(JSON.stringify(r.input).replaceAll('\\"', '"'))?.[1] ?? null })();
    const ids: string[] = [];
    for (const [gym, load] of [[gymId, 40], [other, 60], [other, 65], [gymId, 45]] as const) {
      ids.push(await logWorkout(h, s, gym, pull(load)));
      await settled(s, ids.at(-1) ?? '');
      h.clockMs += 2 * DAY;
    }
    const views = await Promise.all(ids.map((id) => s.workoutReview.view(id)));
    expect(views.map((v) => v?.win?.now.replaceAll('\u00a0', ' ') ?? null)).toEqual([null, null, '65 kg stack × 8', '45 kg stack × 8']);
    expect(views[3]?.win?.before).toContain('40');
    expect(JSON.stringify(model.asked[1]?.input)).toContain('on other equipment, so not compared');
  });

  it('only a real record is a personal best; beating last time isn’t (second pass 2)', async () => {
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    model.answer = (r) => review({ winExerciseId: /Exercise IDs: \{"([^"]+)"/.exec(JSON.stringify(r.input).replaceAll('\\"', '"'))?.[1] ?? null })();
    const out: (boolean | null)[] = [];
    for (const load of [100, 80, 82.5, 102.5]) {
      const id = await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load, reps: 5, rpe: 8 }] }]);
      const win = (await settled(s, id)).win;
      const sum = await s.workout.summary(id, 'connected');
      out.push(win === null ? null : isRecordSet(win, await s.reviews.sessionBests(id), sum?.recordItems ?? []));
      h.clockMs += 2 * DAY;
    }
    expect(out).toEqual([null, null, false, true]);
  });

  it('a headline of the coach’s that can’t be used: code’s is marked, and Recent never shows it (second pass 3)', async () => {
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    model.answer = review({ headline: 'Up 40% already!', lead: 'Bench felt steady.' });
    const id = await logWorkout(h, s, gymId, BENCH);
    expect(await settled(s, id)).toMatchObject({ state: 'done', by: 'code', lead: 'Bench felt steady.' });
    expect((await s.workoutReview.headlines()).get(id)).toEqual({ headline: 'Bench felt steady', lead: null });
    h.clockMs += DAY;
    model.answer = review({ headline: 'Up 40% already!' });
    const bare = await logWorkout(h, s, gymId, BENCH);
    expect(await settled(s, bare)).toMatchObject({ by: 'code' });
    expect((await s.workoutReview.headlines()).has(bare)).toBe(false);
  });

  it('two taps at once make one call and one review', async () => {
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    const id = await logWorkout(h, s, gymId, BENCH);
    expect((await settled(s, id)).state).toBe('offline');
    const n = model.asked.length;
    model.answer = review();
    await Promise.all([s.workoutReview.retry(id), s.workoutReview.retry(id)]);
    expect(model.asked).toHaveLength(n + 1);
    expect((await s.workoutReview.view(id))?.state).toBe('done');
  });

  it('offline, not connected, failed and unusable answers: code’s facts and an honest line, never coach text', async () => {
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    const id = await logWorkout(h, s, gymId, BENCH);
    expect(await settled(s, id)).toMatchObject({ state: 'offline', statusText: 'Not reviewed. You’re offline.', canRetry: true, lead: null, question: null, suggestion: null });
    expect((await s.workoutReview.view(id))?.headline).toMatch(/ done\.$/);
    expect((await s.workoutReview.headlines()).size).toBe(0);
    for (const [answer, state] of [
      [() => [{ type: 'error', error: 'auth_expired' }], 'not_connected'],
      [() => [{ type: 'error', error: 'usage_limit' }], 'failed'],
      [() => [{ type: 'error', error: 'timeout' }], 'failed'],
      [() => toolCall('workout_review', { headline: 5 }), 'failed'],
      [() => toolCall('workout_review', { headline: 'Up 40% already!', lead: null, winExerciseId: null, compareExerciseId: null, question: null, suggestion: null }), 'failed'],
    ] satisfies [() => ModelEvent[], string][]) {
      model.answer = answer;
      await s.workoutReview.retry(id);
      expect(await s.workoutReview.view(id)).toMatchObject({ state, canRetry: true });
    }
    expect((await s.reviewFailures.list()).map((f) => [f.review, f.kind, f.detail])).toEqual([['workout', 'guard', 'headline: number'], ['workout', 'invalid_args', 'headline invalid_type'], ['workout', 'timeout', null], ['workout', 'usage_limit', null], ['workout', 'auth_expired', null]]);
    // A change of a kind that doesn't exist costs only itself.
    model.answer = () => toolCall('workout_review', { headline: 'A solid day.', lead: null, winExerciseId: null, compareExerciseId: null, question: null, suggestion: { change: { type: 'delete_history' }, why: 'x' } });
    await s.workoutReview.retry(id);
    expect(await s.workoutReview.view(id)).toMatchObject({ state: 'done', by: 'coach', headline: 'A solid day.', suggestion: null });
    // With no coach in the build at all.
    const bare = await app(null);
    const other = await logWorkout(bare.h, bare.s, bare.gymId, BENCH);
    expect(await settled(bare.s, other)).toMatchObject({ state: 'not_connected', statusText: 'Not reviewed. Coach not connected.' });
  });

  it('backups: nothing is stored without a review; once written, a backup right after holds it', async () => {
    const same = async (s: AppServices) => {
      const newest = (await s.backups.getStatus()).onPhone.lastSuccess;
      const text = newest === null ? null : await s.restore.readOnPhone(newest.fileName);
      if (newest === null || text === null) throw new Error('no backup');
      const p = await s.restore.prepare(text);
      if (!p.ok) throw new Error('not prepared');
      return { reason: newest.reason, identical: p.preview.identical, only: p.preview.onlyOnPhone.otherRecords, changed: p.preview.changedOnPhone.otherRecords };
    };
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    const id = await logWorkout(h, s, gymId, BENCH);
    expect((await settled(s, id)).state).toBe('offline');
    await h.settle(s);
    expect(await same(s)).toEqual({ reason: 'workout_finished', identical: true, only: 0, changed: 0 });
    model.answer = review({ headline: 'A solid day.', question: { text: 'Slept badly?', replies: ['Yes'] } });
    h.clockMs += 60_000;
    await s.workoutReview.retry(id);
    await h.settle(s);
    expect(await same(s)).toEqual({ reason: 'review_saved', identical: true, only: 0, changed: 0 });
    // Ben's answer changes it after that backup: the comparison says so, and the next automatic backup has it.
    expect(await s.workoutReview.answer({ sessionId: id, text: 'Yes', opId: 'late' })).toBe(true);
    expect(await same(s)).toEqual({ reason: 'review_saved', identical: false, only: 0, changed: 1 });
    model.answer = () => [{ type: 'error', error: 'network' }];
    h.clockMs += DAY;
    const next = await logWorkout(h, s, gymId, BENCH);
    await settled(s, next);
    await h.settle(s);
    expect(await same(s)).toEqual({ reason: 'workout_finished', identical: true, only: 0, changed: 0 });
  });

  it('a force-close while writing: picked up on the next open; the answer is stored once and goes in the backup', async () => {
    const model = new ReviewModel();
    model.answer = 'hang';
    const { h, s, gymId } = await app(model);
    const id = await logWorkout(h, s, gymId, BENCH);
    expect((await s.workoutReview.view(id))?.state).toBe('writing');
    await h.forceClose();
    model.answer = review({ headline: 'A solid day.', question: { text: 'Slept badly?', replies: ['Yes', 'Just tired'] } });
    let { services: next } = await h.launch();
    await next.workoutReview.resume();
    expect(await next.workoutReview.view(id)).toMatchObject({ state: 'done', headline: 'A solid day.', question: { text: 'Slept badly?', replies: ['Yes', 'Just tired'], answer: null } });
    expect(model.asked).toHaveLength(2);
    expect(await next.workoutReview.answer({ sessionId: id, text: 'Just tired', opId: 'a1' })).toBe(true);
    expect(await next.workoutReview.answer({ sessionId: id, text: 'Just tired', opId: 'a1' })).toBe(true);

    const backup = await next.backups.backUpOnPhone('manual');
    if (!backup.ok) throw new Error('no backup');
    const text = await next.restore.readOnPhone(backup.record.fileName);
    if (text === null) throw new Error('no text');
    const prepared = await next.restore.prepare(text);
    if (!prepared.ok) throw new Error('not prepared');
    expect(await next.restore.restore(text, prepared.preview.stamp)).toMatchObject({ ok: true });
    await h.forceClose();
    ({ services: next } = await h.launch());
    expect(await next.workoutReview.view(id)).toMatchObject({ state: 'done', question: { answer: 'Just tired' } });
    expect(model.asked).toHaveLength(2);
  });

  it('a change is a saved proposal on the plan: Apply, Undo, Skip and stale; next-time rows stay the Summary’s', async () => {
    const model = new ReviewModel();
    model.answer = review();
    const b = await benWithBlocks({ coach: coachOf(model) });
    open.push(b.h);
    const { h, s } = b;
    const plan = b.plans[2];
    if (plan === undefined) throw new Error('no plan');
    const days = await s.planSwap.context();
    const day = days?.days.find((d) => d.exercises.length > 2);
    if (day === undefined) throw new Error('no day');
    const order = async () => (await s.planSwap.context())?.days.find((d) => d.name === day.name)?.exercises.map((e) => e.name);
    const before = await order();
    const log = async (suggest: boolean) => {
      model.answer = (r) => {
        const text = r.input.map((i) => (i.type === 'message' ? i.content : '')).join('\n');
        const ids = JSON.parse(/Exercise IDs: (.*)/.exec(text)?.[1] ?? '{}') as Record<string, string>;
        const last = Object.entries(ids).find(([, name]) => name === day.exercises.at(-1)?.name)?.[0] ?? '';
        return review(suggest ? { suggestion: { change: { type: 'move', day: day.name, exerciseId: last, position: 1 }, why: 'It gets your freshest sets.' } } : {})();
      };
      h.clockMs += DAY;
      const id = await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 70, (f) => f);
      return { id, v: await settled(s, id) };
    };
    const first = await log(true);
    expect(first.v).toMatchObject({ state: 'done', suggestion: { why: 'It gets your freshest sets.', status: 'open', canApply: true, canUndo: false } });
    expect(first.v.suggestion?.title).toMatch(/^Move .+ to 1st in /);
    expect(first.v.facts?.planned).toBeGreaterThan(0);
    expect(first.v.nextTime?.builtIn).toBe(true);
    expect(await order()).toEqual(before);
    expect(await s.workoutReview.apply(first.id)).toEqual({ ok: true });
    expect(await s.workoutReview.apply(first.id)).toEqual({ ok: true });
    expect((await order())?.[0]).toBe(day.exercises.at(-1)?.name);
    expect((await s.workoutReview.view(first.id))?.suggestion).toMatchObject({ status: 'applied', canUndo: true });
    expect(await s.workoutReview.undo(first.id)).toBe(true);
    expect(await order()).toEqual(before);
    expect((await s.workoutReview.view(first.id))?.suggestion).toMatchObject({ status: 'undone', canUndo: false, canApply: false });

    const second = await log(true);
    expect(await s.workoutReview.skip(second.id)).toBe(true);
    expect((await s.workoutReview.apply(second.id)).ok).toBe(false);
    expect(await order()).toEqual(before);

    // Two reviews suggest a change; the second applied makes the first out of date (rule 5).
    const third = await log(true);
    const fourth = await log(true);
    expect((await s.workoutReview.apply(fourth.id)).ok).toBe(true);
    expect(await s.workoutReview.apply(third.id)).toMatchObject({ ok: false, reason: 'stale' });
    expect((await s.workoutReview.view(third.id))?.suggestion?.status).toBe('stale');
  });

  it('a failing review is tried 3 times by itself, spaced out, remembered across launches and never in a backup; Try again always works', async () => {
    const model = new ReviewModel();
    model.answer = () => [{ type: 'error', error: 'usage_limit' }];
    const h = createHarness('2026-10-13T07:00:00.000Z', { coach: coachOf(model) });
    open.push(h);
    let text: string | null = null;
    const file = {
      read: () => Promise.resolve(text),
      write: (t: string) => {
        text = t;
        return Promise.resolve();
      },
    };
    const launch = async () => (await h.launch({ reviewAttempts: file })).services;
    let s = await launch();
    const id = await logWorkout(h, s, await setUpGym(h, s), BENCH);
    expect((await settled(s, id)).state).toBe('failed');
    expect(model.asked).toHaveLength(1);
    const reopen = async (minutes: number) => {
      await h.settle(s);
      await h.forceClose();
      h.clockMs += minutes * 60_000;
      s = await launch();
      await s.workoutReview.resume();
      return model.asked.length;
    };
    expect(await reopen(5)).toBe(1);
    expect(await s.workoutReview.view(id)).toMatchObject({ state: 'failed', canRetry: true });
    expect(await reopen(15)).toBe(2);
    expect(await reopen(60)).toBe(2);
    expect(await reopen(130)).toBe(3);
    expect(await reopen(600)).toBe(3);
    expect([...h.backupFiles.values()].some((t) => t.includes('usage_limit') || t.includes('attempt'))).toBe(false);
    model.answer = review();
    await s.workoutReview.retry(id);
    expect(model.asked).toHaveLength(4);
    expect((await s.workoutReview.view(id))?.state).toBe('done');
  });

  it('being offline uses up no tries', async () => {
    const model = new ReviewModel();
    const { h, s, gymId } = await app(model);
    const id = await logWorkout(h, s, gymId, BENCH);
    expect((await settled(s, id)).state).toBe('offline');
    for (let i = 0; i < 5; i += 1) await s.workoutReview.resume();
    model.answer = review();
    await s.workoutReview.resume();
    expect((await s.workoutReview.view(id))?.state).toBe('done');
  });
});
