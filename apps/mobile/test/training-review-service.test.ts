import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CoachModelPort, ModelEvent, ModelRequest } from '@fizz/coach';
import type { TrainingReviewArgs } from '@fizz/schemas';

import { benWithBlocks, DAY, logPlanDay } from './block-seed';
import { CONNECTED, toolCall } from './coach-model';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/** The Training review in the whole app on real SQLite (build-22dec S4). */
class TrainingModel implements CoachModelPort {
  readonly asked: ModelRequest[] = [];
  answer: ((r: ModelRequest) => ModelEvent[]) | 'hang' = () => [{ type: 'error', error: 'network' }];
  async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
    await Promise.resolve();
    if (typeof request.toolChoice !== 'object' || request.toolChoice.name !== 'training_review') {
      yield { type: 'error', error: 'unavailable' };
      return;
    }
    this.asked.push(request);
    if (this.answer === 'hang') await new Promise(() => undefined);
    else yield* this.answer(request);
  }
}
const review = (over: Partial<TrainingReviewArgs> = {}) => () => toolCall('training_review', { headline: 'You are getting stronger.', lead: null, changes: [], ...over });
const textOf = (r: ModelRequest | undefined) => (r?.input ?? []).map((i) => (i.type === 'message' ? i.content : '')).join('\n');

let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});
const coachOf = (model: CoachModelPort) => ({ coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });

/** No plan: bench once a week for `weeks` weeks, 2.5 kg up each week; the clock ends that week's Sunday 19:00. */
async function noPlan(model: CoachModelPort | null, weeks: number) {
  const h = createHarness('2026-09-07T07:00:00.000Z', model === null ? {} : coachOf(model));
  open.push(h);
  const { services: s } = await h.launch();
  const gymId = await setUpGym(h, s);
  for (let i = 0; i < weeks; i += 1) {
    h.clockMs = Date.parse('2026-09-08T10:00:00.000Z') + i * 7 * DAY;
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [1, 2, 3].map(() => ({ load: 80 + i * 2.5, reps: 5, rpe: 8 })) }]);
  }
  h.clockMs = Date.parse('2026-09-13T18:30:00.000Z') + (weeks - 1) * 7 * DAY;
  return { h, s, gymId };
}

describe('the Training review', () => {
  it('no plan: weeks since the first log, no goal, rising with a likely range; once for the week by itself', async () => {
    const model = new TrainingModel();
    model.answer = review({ headline: 'Bench press is rising.' });
    const { s } = await noPlan(model, 6);
    // Live figures before any review.
    expect(await s.trainingReview.view()).toMatchObject({ reviewId: null, state: 'none', by: 'code', meta: 'Last 6 weeks', headline: 'Getting stronger.' });
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'reviewed', newChanges: 0 });
    const v = await s.trainingReview.view();
    expect(v).toMatchObject({ state: 'done', by: 'coach', headline: 'Bench press is rising.', end: false, blockKey: null });
    const bench = v?.lifts.find((l) => l.name === 'Bench press');
    expect(bench).toMatchObject({ status: { word: 'Up', tone: 'good' }, estimate: true, unit: 'kg', chart: { slots: 10, goal: null, path: null, end: '4 weeks on' } });
    expect(bench?.chart.series).toHaveLength(6);
    expect(bench?.chart.likely).not.toBeNull();
    expect(bench?.line).toMatch(/^Up .* kg in 6 weeks$/);
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'nothing_new' });
    expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'nothing_new' });
    expect(model.asked).toHaveLength(1);
    expect(await s.trainingReview.past()).toEqual([expect.objectContaining({ headline: 'Bench press is rising.', meta: 'Last 6 weeks' })]);
  });

  it('two sessions: no verdict and no range; nothing logged: no data', async () => {
    const { s } = await noPlan(null, 2);
    const v = await s.trainingReview.view();
    expect(v).toMatchObject({ headline: 'Too few sessions to judge yet.', meta: 'Last 2 weeks' });
    expect(v?.lifts[0]).toMatchObject({ line: 'Up 3 kg in 2 weeks', status: { word: 'Up' }, chart: { likely: null } });
    const empty = createHarness('2026-09-07T07:00:00.000Z');
    open.push(empty);
    const { services: bare } = await empty.launch();
    expect(await bare.trainingReview.reviewNow()).toEqual({ kind: 'no_data' });
    expect(await bare.trainingReview.view()).toBeNull();
  });

  it('offline: code’s verdict marked as code’s; Review now asks again; a failure waits on open but not when Ben asks', async () => {
    const model = new TrainingModel();
    const { h, s } = await noPlan(model, 5);
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'not_reviewed', status: 'offline' });
    expect(await s.trainingReview.view()).toMatchObject({ state: 'offline', by: 'code', headline: 'Getting stronger.', statusText: 'Not reviewed. You’re offline.', changes: [] });
    model.answer = () => toolCall('training_review', { headline: 5 });
    expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'not_reviewed', status: 'failed' });
    const n = model.asked.length;
    model.answer = review();
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'not_reviewed', status: 'failed' });
    expect(model.asked).toHaveLength(n);
    // Words that all fail the check are no review.
    model.answer = review({ headline: 'Up 40% already!' });
    expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'not_reviewed', status: 'failed' });
    model.answer = review();
    h.clockMs += 7 * 3_600_000;
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'reviewed', newChanges: 0 });
  });

  it('build 789: a long answer is a review; one repair is the same try; a timeout says so, never offline; why is kept for App status', async () => {
    const model = new TrainingModel();
    const { h, s } = await noPlan(model, 5);
    const long = `Bench press is moving, and it has kept moving every week, which is what this stretch was meant to do and ${'the way to keep it going '.repeat(3)}is to change nothing.`;
    // Wrong twice: two calls, one try, and no words kept.
    model.answer = review({ headline: 'Up 40% already!' });
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'not_reviewed', status: 'failed' });
    expect(model.asked).toHaveLength(2);
    const kept = async () => (await s.reviewFailures.list()).filter((f) => f.review === 'training');
    expect(await kept()).toMatchObject([{ kind: 'guard', detail: 'headline: number', tries: 2 }]);
    model.answer = () => [{ type: 'error', error: 'timeout' }];
    expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'not_reviewed', status: 'failed', why: 'Took too long' });
    expect(await s.trainingReview.view()).toMatchObject({ state: 'failed', statusText: 'Not reviewed. Took too long.' });
    expect((await kept()).map((f) => f.kind)).toEqual(['timeout', 'guard']);
    expect(JSON.stringify(await s.reviewFailures.list())).not.toMatch(/40|already/);
    // Put right the second time, and long: stored and shown.
    let n = 0;
    model.answer = () => ((n += 1) === 1 ? review({ headline: 'Up 40% already!' })() : review({ headline: 'Bench press is moving.', lead: long })());
    expect(long.length).toBeLessThanOrEqual(300);
    expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'reviewed', newChanges: 0 });
    expect(await s.trainingReview.view()).toMatchObject({ state: 'done', by: 'coach', headline: 'Bench press is moving.', lead: long });
    await h.settle(s);
    expect([...h.backupFiles.values()].some((t) => t.includes('headline: number'))).toBe(false);
  });

  it('a force-close while writing is picked up on the next open; two asks at once make one call; backup keeps it', async () => {
    const model = new TrainingModel();
    model.answer = 'hang';
    const { h, s } = await noPlan(model, 5);
    void s.trainingReview.runOnOpen();
    for (let i = 0; i < 200 && model.asked.length === 0; i += 1) await new Promise((r) => setTimeout(r, 5));
    expect((await s.trainingReview.view())?.state).toBe('writing');
    await h.forceClose();
    model.answer = review({ headline: 'Bench press is rising.' });
    let { services: next } = await h.launch();
    expect(await Promise.all([next.trainingReview.runOnOpen(), next.trainingReview.runOnOpen()])).toEqual([{ kind: 'reviewed', newChanges: 0 }, { kind: 'reviewed', newChanges: 0 }]);
    expect(model.asked).toHaveLength(2);
    const backup = await next.backups.backUpOnPhone('manual');
    if (!backup.ok) throw new Error('no backup');
    const text = await next.restore.readOnPhone(backup.record.fileName);
    if (text === null) throw new Error('no text');
    const prepared = await next.restore.prepare(text);
    if (!prepared.ok) throw new Error('not prepared');
    expect(await next.restore.restore(text, prepared.preview.stamp)).toMatchObject({ ok: true });
    await h.forceClose();
    ({ services: next } = await h.launch());
    expect(await next.trainingReview.view()).toMatchObject({ state: 'done', headline: 'Bench press is rising.' });
  });

  it('with a plan: the block, its path, and changes as proposals with Apply, Undo and Skip', async () => {
    const model = new TrainingModel();
    const b = await benWithBlocks(coachOf(model));
    open.push(b.h);
    const { h, s } = b;
    const day = (await s.planSwap.context())?.days.find((d) => d.exercises.length > 2);
    if (day === undefined) throw new Error('no day');
    const last = day.exercises.at(-1);
    const setsNow = async () => (await s.planSwap.context())?.days.find((d) => d.name === day.name)?.exercises.at(-1)?.sets;
    const before = (await setsNow()) ?? 0;
    model.answer = (r) => {
      const ids = JSON.parse(/Exercise IDs: (.*)/.exec(textOf(r))?.[1] ?? '{}') as Record<string, string>;
      const exerciseId = Object.entries(ids).find(([, n]) => n === last?.name)?.[0] ?? '';
      return review({ headline: 'Your main lift is flat.', changes: [{ change: { type: 'sets', day: day.name, exerciseId, sets: before + 1 }, why: 'It gets little work.' }, { change: { type: 'lighter_week' }, why: 'You need a rest.' }, { change: { type: 'draft_plan' }, why: 'Start again.' }] })();
    };
    // Wed of block week 4: the review is of the week just ended.
    expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'reviewed' });
    // (22 Dec) What came before the block is given as context, and the rule's own trend with each lift.
    const asked = textOf(model.asked[0]);
    expect(asked).toMatch(/Older figures, context only[^\n]*\n {2}[^\n]+: best ever [\d.]+ (?:kg|lb|reps)? ?on \d{4}-\d\d-\d\d; about 3 months ago/);
    expect(asked).toMatch(/; trend (?:Up|Flat|Stuck|Down)/);
    expect(asked).toMatch(/Triceps [\d.]+ direct \+ [\d.]+ from other lifts/);
    const v = await s.trainingReview.view();
    if (v?.reviewId == null) throw new Error('no review');
    expect(v).toMatchObject({ meta: 'Block 3 · Week 3 of 6', end: false, headline: 'Your main lift is flat.' });
    expect(v.lifts[0]?.chart).toMatchObject({ slots: 6, start: 'Week 1', end: 'Week 6' });
    expect(v.lifts[0]?.chart.path).toHaveLength(6);
    expect(v.muscles.length).toBeGreaterThan(5);
    const add = v.changes[0];
    if (add === undefined) throw new Error('no change');
    expect(add).toMatchObject({ status: 'open', canApply: true, opens: null });
    expect(v.changes.map((c) => c.title)).toContain('Lighter week next week');
    expect(v.changes.some((c) => c.opens === 'plan_builder')).toBe(false);
    expect(await setsNow()).toBe(before);
    expect(await s.trainingReview.apply(v.reviewId, add.id)).toEqual({ ok: true });
    expect(await s.trainingReview.apply(v.reviewId, add.id)).toEqual({ ok: true });
    expect(await setsNow()).toBe(before + 1);
    expect(await s.trainingReview.undo(v.reviewId, add.id)).toBe(true);
    expect(await setsNow()).toBe(before);
    const lighter = v.changes.find((c) => c.title.startsWith('Lighter'));
    if (lighter === undefined) throw new Error('no lighter week');
    expect(await s.trainingReview.skip(v.reviewId, lighter.id)).toBe(true);
    expect((await s.trainingReview.apply(v.reviewId, lighter.id)).ok).toBe(false);
    // What Ben answered stays when a later review replaces it.
    await logWorkout(h, s, b.gymId, [{ exercise: 'Lat pulldown', sets: [{ load: 59, reps: 10, rpe: 8 }] }]);
    expect((await s.trainingReview.view())?.changes.map((c) => c.status)).toEqual(['undone', 'skipped']);
  });

  it('the end of a block: one review of the whole block, with the next block to draft', async () => {
    const model = new TrainingModel();
    model.answer = review({ headline: 'That is the block done.', changes: [{ change: { type: 'draft_plan' }, why: 'The block is over.' }] });
    const b = await benWithBlocks(coachOf(model));
    open.push(b.h);
    const { h, s } = b;
    const plan = b.plans[2];
    if (plan === undefined) throw new Error('no plan');
    for (const date of ['2026-11-03', '2026-11-10']) {
      h.clockMs = Date.parse(`${date}T10:00:00.000Z`);
      await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 72.5, (f) => f);
    }
    h.clockMs = Date.parse('2026-11-16T09:00:00.000Z');
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'reviewed', newChanges: 1 });
    const v = await s.trainingReview.view();
    expect(v).toMatchObject({ end: true, meta: 'Block 3 · 6 weeks', headline: 'That is the block done.' });
    expect(v?.blockKey).not.toBeNull();
    expect(v?.changes).toEqual([expect.objectContaining({ title: 'Draft the next block', opens: 'plan_builder', canApply: false })]);
    expect(v?.lifts[0]?.chart.likely).toBeNull();
    expect(await s.trainingReview.runOnOpen()).toEqual({ kind: 'nothing_new' });
    expect(model.asked).toHaveLength(1);
  });

  for (const [name, answer, status] of [
    ['offline', () => [{ type: 'error', error: 'network' }], 'offline'],
    ['failed', () => [{ type: 'error', error: 'usage_limit' }], 'failed'],
    ['not connected', () => [{ type: 'error', error: 'auth_expired' }], 'not_connected'],
  ] satisfies [string, () => ModelEvent[], string][]) {
    it(`a review and its open changes stay until there is a new answer: ${name} (second pass 1)`, async () => {
      const model = new TrainingModel();
      const b = await benWithBlocks(coachOf(model));
      open.push(b.h);
      const { h, s } = b;
      model.answer = review({ headline: 'Your main lift is flat.', changes: [{ change: { type: 'lighter_week' }, why: 'You need a rest.' }] });
      expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'reviewed', newChanges: 1 });
      const before = await s.trainingReview.view();
      const past = await s.trainingReview.past();
      expect(before?.changes).toMatchObject([{ status: 'open', canApply: true }]);
      // Something new in the week it covers.
      const now = h.clockMs;
      h.clockMs = Date.parse(`${before?.toDate ?? ''}T10:00:00.000Z`);
      await logWorkout(h, s, b.gymId, [{ exercise: 'Lat pulldown', sets: [{ load: 59, reps: 10, rpe: 8 }] }]);
      h.clockMs = now;
      model.answer = answer;
      expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'not_reviewed', status });
      expect(await s.trainingReview.view()).toEqual(before);
      expect(await s.trainingReview.past()).toEqual(past);
      // The new answer replaces it.
      model.answer = review({ headline: 'Your main lift is moving.' });
      expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'reviewed', newChanges: 0 });
      expect(await s.trainingReview.view()).toMatchObject({ state: 'done', headline: 'Your main lift is moving.', changes: [] });
    });
  }

  it('code’s headline is never the coach’s: marked in the review, Past reviews and the feed (second pass 3)', async () => {
    const model = new TrainingModel();
    const b = await benWithBlocks(coachOf(model));
    open.push(b.h);
    model.answer = review({ headline: 'Up 40% already!', changes: [{ change: { type: 'lighter_week' }, why: 'You need a rest.' }] });
    expect(await b.s.trainingReview.reviewNow()).toEqual({ kind: 'reviewed', newChanges: 1 });
    expect(await b.s.trainingReview.view()).toMatchObject({ state: 'done', by: 'code' });
    expect(await b.s.trainingReview.past()).toMatchObject([{ by: 'code' }]);
    const row = (await b.s.history.feed()).items.find((x) => x.kind === 'review' && x.reviewKind === 'training');
    expect(row?.value).toMatch(/, built-in$/);
  });

  it('a force-close while writing is never called offline (second pass 7)', async () => {
    const model = new TrainingModel();
    model.answer = 'hang';
    const { h, s } = await noPlan(model, 5);
    void s.trainingReview.runOnOpen();
    for (let i = 0; i < 200 && model.asked.length === 0; i += 1) await new Promise((r) => setTimeout(r, 5));
    await h.forceClose();
    const { services: next } = await h.launch();
    expect(await next.trainingReview.view()).toMatchObject({ state: 'none', statusText: null });
  });

  it('See draft starts from the finished block’s answers; applying that draft answers the change, its Undo reopens it (second pass 6)', async () => {
    const model = new TrainingModel();
    model.answer = review({ headline: 'That is the block done.', changes: [{ change: { type: 'draft_plan' }, why: 'The block is over.' }] });
    const b = await benWithBlocks(coachOf(model));
    open.push(b.h);
    const { h, s } = b;
    const plan = b.plans[2];
    if (plan === undefined) throw new Error('no plan');
    for (const date of ['2026-11-03', '2026-11-10']) {
      h.clockMs = Date.parse(`${date}T10:00:00.000Z`);
      await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 72.5, (f) => f);
    }
    h.clockMs = Date.parse('2026-11-16T09:00:00.000Z');
    expect(await s.trainingReview.reviewNow()).toEqual({ kind: 'reviewed', newChanges: 1 });
    const change = async () => (await s.trainingReview.view())?.changes[0];
    const c = await change();
    const finished = (await s.blockProgress.raw())?.blocks.find((x) => x.current);
    expect(c).toMatchObject({ status: 'open', opens: 'plan_builder', fromPlanId: finished?.planIds.at(-1) });
    if (c?.fromPlanId == null) throw new Error('no plan to start from');
    const session = await s.planBuilder.open({ fromPlanId: c.fromPlanId });
    if (session === null) throw new Error('no builder');
    expect(session.answers).toMatchObject({ weeks: finished?.answers?.weeks, sessions: finished?.answers?.sessions });
    h.clockMs += 60_000;
    const saved = await s.planBuilder.save(session, session.answers, null, 'draft-1');
    if (!saved.ok) throw new Error(saved.reason);
    expect((await change())?.status).toBe('open');
    const applied = await s.planBuilder.apply({ planId: saved.planId, versionN: saved.versionN, expectedVersion: saved.version, opId: 'draft-2' });
    if (!applied.ok) throw new Error(applied.reason);
    expect(await change()).toMatchObject({ status: 'applied', opens: null });
    await s.planBuilder.undo({ planId: applied.plan.id, expectedVersion: applied.plan.version, opId: 'draft-3' });
    expect(await change()).toMatchObject({ status: 'open', opens: 'plan_builder' });
  });

  it('one coach review a week: opening the app asks for the Training review and never the old weekly one', async () => {
    const asked: string[] = [];
    const model: CoachModelPort = {
      async *stream(r: ModelRequest): AsyncIterable<ModelEvent> {
        await Promise.resolve();
        const tool = typeof r.toolChoice === 'object' ? r.toolChoice.name : 'none';
        asked.push(tool);
        if (tool === 'training_review') yield* review()();
        else yield { type: 'error', error: 'unavailable' };
      },
    };
    const { h, s } = await noPlan(model, 4);
    asked.length = 0;
    await s.reviews.runOnOpen();
    await s.reviews.runOnOpen();
    // It is written in the background, never holding the app up.
    await vi.waitFor(async () => { expect((await s.trainingReview.view())?.state).toBe('done'); }, { timeout: 5000 });
    expect(asked.filter((t) => t !== 'workout_review')).toEqual(['training_review']);
    // The week's facts are still kept, with no coach's words; the feed has one review for the week.
    expect((await s.reviews.pastWeeks()).length + ((await s.reviews.changesNow()) === null ? 0 : 1)).toBeGreaterThan(0);
    const reviews = (await s.history.feed()).items.filter((x) => x.kind === 'review');
    expect(reviews.map((x) => [x.reviewKind, x.value])).toEqual([['training', 'You are getting stronger.']]);
    expect(h.backupFiles.size).toBeGreaterThan(0);
  });
});
