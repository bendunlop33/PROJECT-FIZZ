import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AppServices } from '../src/services/app-services';
import type { TodaySessionData } from '../src/services/today-session';
import { finishWorkout } from './finish-workout';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/**
 * (Ben, 7 Dec; training-blocks.md §2.5, stage 1, no AI) The block recap, end to end on real SQLite, offline: facts from
 * the stored workouts, `How did it feel?` as a versioned idempotent write that survives a force-close, the next block
 * as the builder's own `Start next block` path (Apply / Undo, a stale Apply refused), and the recap staying readable
 * after the plan is replaced.
 */

let h: Harness;
beforeEach(() => {
  h = createHarness('2026-10-19T07:00:00.000Z');
});
afterEach(async () => {
  await h.cleanup();
});

async function loaded(s: AppServices): Promise<TodaySessionData> {
  const d = await s.todaySession.load();
  if (d === null) throw new Error('no Today');
  return d;
}

async function doPush(s: AppServices, gymId: string): Promise<void> {
  const data = await loaded(s);
  const day = data.days.find((d) => d.name === 'Push');
  const controls = day === undefined ? undefined : data.initial[day.key];
  if (day === undefined || controls === undefined) throw new Error('no Push day');
  const c = await s.todaySession.commit(data, { dayKey: day.key, controls }, h.ids());
  if (!c.ok) throw new Error(c.message);
  const r = await s.todaySession.start({ draftId: c.draftId, expectedVersion: c.version, gymId, opId: h.ids(), checkIn: null });
  if (!r.ok) throw new Error('not started');
  await finishWorkout(h, s, r.aggregate.session.id);
}

function nextMonday(): void {
  const now = new Date(h.clockMs);
  const back = (now.getUTCDay() + 6) % 7;
  h.clockMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back + 7, 7);
}

/** A 6-week PPL plan, one Push a week, to the Monday after week 6 (`Block done`). */
async function finishedBlock(): Promise<{ s: AppServices; planId: string }> {
  const { services: s } = await h.launch();
  const gymId = await setUpGym(h, s);
  await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 100, reps: 6, rpe: 8 }, { load: 100, reps: 6, rpe: 8 }] }]);
  h.clockMs += 3_600_000;
  const session = await s.planBuilder.open();
  if (session === null) throw new Error('no builder');
  const a = { ...session.answers, split: 'ppl' as const, sessions: 3, days: [0, 2, 4] };
  const built = await s.planBuilder.save(session, a, null, h.ids());
  if (!built.ok) throw new Error('not built');
  const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
  if (!applied.ok) throw new Error('not applied');
  for (let i = 0; i < 6; i += 1) {
    await doPush(s, gymId);
    nextMonday();
  }
  expect((await loaded(s)).block).toMatchObject({ text: 'Block done', done: true });
  return { s, planId: built.planId };
}

describe('block recap, stage 1', () => {
  it('facts from stored workouts; the feel tap is idempotent, versioned and survives a force-close', async () => {
    const { s } = await finishedBlock();
    const r = await s.blockReview.recap({ current: true });
    expect(r?.waiting).toBe(true);
    expect(r?.facts.title).toBe('Block 1 · 6 weeks');
    expect(r?.facts.sessionsLine).toBe('Sessions 6 of 18');
    expect(r?.facts.lifts.length).toBeGreaterThan(0);
    expect(r?.feel).toBeNull();
    const key = r?.blockKey ?? '';

    const hard = await s.blockReview.setFeel({ blockKey: key }, 'hard', 'op-feel-1');
    expect(hard.ok && hard.recap.feel).toBe('hard');
    // The same op replays: nothing changes; a new op changes it.
    const again = await s.blockReview.setFeel({ blockKey: key }, 'easy', 'op-feel-1');
    expect(again.ok && again.recap.feel).toBe('hard');
    const right = await s.blockReview.setFeel({ blockKey: key }, 'right', 'op-feel-2');
    expect(right.ok && right.recap.feel).toBe('right');
    const cleared = await s.blockReview.setFeel({ blockKey: key }, null, 'op-feel-3');
    expect(cleared.ok && cleared.recap.feel).toBeNull();
    await s.blockReview.setFeel({ blockKey: key }, 'right', 'op-feel-4');

    await h.forceClose();
    const { services: s2 } = await h.launch();
    expect((await s2.blockReview.recap({ blockKey: key }))?.feel).toBe('right');
  });

  it('Apply starts the next block through the builder; Undo reopens it; the recap stays after the plan is replaced', async () => {
    const { s, planId } = await finishedBlock();
    const r = await s.blockReview.recap({ current: true });
    expect(r?.next?.status).toBe('open');
    expect(r?.next?.text.startsWith('6 weeks')).toBe(true);
    const key = r?.blockKey ?? '';

    const done = await s.blockReview.applyNext({ blockKey: key }, 'op-apply-1');
    expect(done.ok).toBe(true);
    expect((await s.plans.inUse())?.planId).not.toBe(planId);
    expect((await loaded(s)).block?.text).toBe('Week 1 of 6');
    // A retried tap with the same op is the same result, never a second plan.
    const replay = await s.blockReview.applyNext({ blockKey: key }, 'op-apply-1');
    expect(replay.ok).toBe(true);
    // The old block's recap still opens from its plan (Library › Previous), with what was applied.
    const past = await s.blockReview.recap({ planId });
    expect(past?.waiting).toBe(false);
    expect(past?.next).toMatchObject({ status: 'applied', text: 'Block started' });
    expect(past?.facts.sessionsLine).toBe('Sessions 6 of 18');
    // A second Apply under a new op is stale (already answered).
    const second = await s.blockReview.applyNext({ blockKey: key }, 'op-apply-2');
    expect(second).toMatchObject({ ok: false, reason: 'stale' });

    const undone = await s.blockReview.undoNext({ blockKey: key }, 'op-undo-1');
    expect(undone.ok).toBe(true);
    expect((await s.plans.inUse())?.planId).toBe(planId);
    expect((await s.blockReview.recap({ blockKey: key }))?.next?.status).toBe('open');
  });

  it('(22 Dec) Not yet is recorded, keeps its rows, and Start next block still starts it', async () => {
    const { s, planId } = await finishedBlock();
    const key = (await s.blockReview.recap({ current: true }))?.blockKey ?? '';
    const skipped = await s.blockReview.skipNext({ blockKey: key }, 'op-skip-1');
    expect(skipped.ok && skipped.recap.next?.status).toBe('skipped');
    expect(skipped.ok && skipped.recap.next?.rows.length).toBeGreaterThan(0);
    expect(await s.blockReview.applyNext({ blockKey: key }, 'op-apply-x')).toMatchObject({ ok: true, recap: { next: { status: 'applied' } } });
    expect((await s.planBuilder.open({ fromPlanId: planId }))?.answers.weeks).toBe(6);
  });

  it('(8 Dec) Undo after Skip reopens the proposal (no plan was ever applied, so nothing to reverse there)', async () => {
    const { s } = await finishedBlock();
    const key = (await s.blockReview.recap({ current: true }))?.blockKey ?? '';
    const skipped = await s.blockReview.skipNext({ blockKey: key }, 'op-skip-undo-1');
    expect(skipped.ok && skipped.recap.next?.status).toBe('skipped');
    const undone = await s.blockReview.undoNext({ blockKey: key }, 'op-skip-undo-2');
    expect(undone.ok).toBe(true);
    expect((await s.blockReview.recap({ blockKey: key }))?.next?.status).toBe('open');
    // A retried Undo with the same op is the same result.
    const replay = await s.blockReview.undoNext({ blockKey: key }, 'op-skip-undo-2');
    expect(replay.ok).toBe(true);
  });

  it('Apply is refused as stale when the plan in use is no longer the finished block’s', async () => {
    const { s } = await finishedBlock();
    const key = (await s.blockReview.recap({ current: true }))?.blockKey ?? '';
    const session = await s.planBuilder.open();
    if (session === null) throw new Error('no builder');
    const built = await s.planBuilder.save(session, session.answers, null, h.ids());
    if (!built.ok) throw new Error('not built');
    const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('not applied');
    expect(await s.blockReview.applyNext({ blockKey: key }, 'op-late')).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('a plan ended before its last week keeps a recap with the facts so far, labelled with the weeks done', async () => {
    const { services: s } = await h.launch();
    const gymId = await setUpGym(h, s);
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 100, reps: 6, rpe: 8 }, { load: 100, reps: 6, rpe: 8 }] }]);
    h.clockMs += 3_600_000;
    const session = await s.planBuilder.open();
    if (session === null) throw new Error('no builder');
    const a = { ...session.answers, split: 'ppl' as const, sessions: 3, days: [0, 2, 4] };
    const built = await s.planBuilder.save(session, a, null, h.ids());
    if (!built.ok) throw new Error('not built');
    const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('not applied');
    for (let i = 0; i < 3; i += 1) {
      await doPush(s, gymId);
      nextMonday();
    }
    const inUse = await s.plans.inUse();
    const ov = await s.plans.overview();
    if (inUse === null || ov === null) throw new Error('no plan');
    const ended = await s.plans.end({ planId: inUse.planId, expectedVersion: ov.planVersion, opId: h.ids() });
    expect(ended.ok).toBe(true);
    const r = await s.blockReview.recap({ planId: built.planId });
    expect(r?.waiting).toBe(false);
    expect(r?.next).toBeNull();
    expect(r?.facts.partial).toBe(true);
    expect(r?.facts.title).toBe('Block 1 · 3 of 6 weeks');
    expect(r?.facts.sessionsLine).toBe('Sessions 3 of 18');
    // Survives a force-close (derived from the stored workouts and plan documents).
    await h.forceClose();
    const { services: s2 } = await h.launch();
    expect((await s2.blockReview.recap({ planId: built.planId }))?.facts.title).toBe('Block 1 · 3 of 6 weeks');
  });

  it('keeps a compact structured summary with the review row (Your data), once, readable after the plan is replaced', async () => {
    const { s, planId } = await finishedBlock();
    const first = await s.blockReview.recap({ current: true });
    const key = first?.blockKey ?? '';
    await s.blockReview.setFeel({ blockKey: key }, 'hard', 'op-sum-feel');
    // Opening again writes nothing new (the same op), and the replaced plan keeps its summary.
    await s.blockReview.recap({ current: true });
    expect((await s.blockReview.applyNext({ blockKey: key }, 'op-sum-apply')).ok).toBe(true);
    const [sum] = await s.blockReview.summaries(3);
    expect(sum).toMatchObject({ v: 1, n: 1, weeks: { planned: 6, done: 6 }, endedEarly: false, sessions: { done: 6, aim: 18 }, feel: 'hard' });
    expect(sum?.days.length).toBe(3);
    expect(sum?.lifts.length).toBeGreaterThan(0);
    expect(sum?.deloadWeeks).toEqual([6]);
    expect(JSON.stringify(sum)).not.toMatch(/undefined/);
    expect((await s.blockReview.recap({ planId }))?.feel).toBe('hard');
  });
});
