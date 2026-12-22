/**
 * (22 Dec; build-22dec S3, S4) The changes a review suggests, as the proposals that already exist: a plan day edit, an
 * add or a plan-wide swap (`planSwap`), a lighter week or days a week (`planChange`), a goal Ben set (`liftTargets`).
 * Nothing is written to the plan until Ben's Apply (rule 3); each has Undo; a plan changed since refuses (rule 5).
 */
import type { PlanChangePrepared, PlanChangeRequest, PlanSwapPrepared } from '@fizz/coach';
import { movedOrder, type ReviewPlanDayView } from '@fizz/coach';
import { deriveId } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { ActionDetail, ActionRecord, LiftTarget, TrainingReviewChange, UserProfile, ZonedTimestamp } from '@fizz/schemas';

import type { LiftTargetService } from '../services/lift-target-service';
import type { PlanChangeService } from '../services/plan-change-service';
import type { PlanSwapService } from '../services/plan-swap-service';

export interface ReviewChangesDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  now: () => ZonedTimestamp;
  planSwap: Pick<PlanSwapService, 'prepare' | 'prepareAdd' | 'prepareDayEdit' | 'card' | 'apply' | 'undo'>;
  planChange: Pick<PlanChangeService, 'prepare' | 'card' | 'apply' | 'undo'>;
  liftTargets: Pick<LiftTargetService, 'view' | 'restore'>;
}

export type ReviewChangeOutcome = { ok: true } | { ok: false; reason: 'stale' | 'pain' | 'failed'; message: string };

export const REVIEW_CHANGE_COPY = { stale: 'Out of date', pain: 'Held · pain', failed: 'Couldn’t save. Try again.' } as const;

/** Whether two goals ask for the same thing (when it was set, or hit, doesn't matter). */
const sameGoal = (a: LiftTarget | null, b: LiftTarget | null): boolean => (a === null || b === null ? a === b : a.kind === b.kind && a.load.value === b.load.value && a.load.unit === b.load.unit && a.reps === b.reps && a.byDate === b.byDate);

export function createReviewChanges(deps: ReviewChangesDeps) {
  const repos = () => deps.store().repos;

  async function goalNow(exerciseId: string): Promise<{ target: LiftTarget | null; version: number } | null> {
    const v = await deps.liftTargets.view().catch(() => null);
    return v === null || !v.on || v.historyUnreadable ? null : { target: v.targets.find((t) => t.exerciseId === exerciseId) ?? null, version: v.version };
  }

  /** The proposal's detail, from the existing services' own checks; null: refused. */
  async function detailOf(c: TrainingReviewChange, plan: readonly ReviewPlanDayView[] | null): Promise<ActionDetail | null> {
    const swap = async (p: Promise<PlanSwapPrepared>): Promise<ActionDetail | null> => p.then((r) => (r.kind === 'ok' ? r.detail : null)).catch(() => null);
    const change = async (req: PlanChangeRequest): Promise<ActionDetail | null> => deps.planChange.prepare(req).then((r: PlanChangePrepared) => (r.kind === 'ok' ? r.detail : null)).catch(() => null);
    switch (c.type) {
      case 'move': {
        const day = plan?.find((d) => d.name.trim().toLowerCase() === c.day.trim().toLowerCase());
        return day === undefined ? null : swap(deps.planSwap.prepareDayEdit({ day: day.name, order: movedOrder(day, c.exerciseId, c.position), changes: [] }));
      }
      case 'sets':
        return swap(deps.planSwap.prepareDayEdit({ day: c.day, order: null, changes: [{ exercise: c.exerciseId, sets: c.sets, reps: null, targetRpe: null, main: null, load: null }] }));
      case 'swap':
        return swap(deps.planSwap.prepare({ remove: c.removeExerciseId, add: c.addExerciseId }));
      case 'add':
        return swap(deps.planSwap.prepareAdd({ add: c.exerciseId, days: [c.day], after: null, sets: c.sets, reps: { min: c.reps, max: c.reps }, load: null }));
      case 'lighter_week':
        return change({ kind: 'lighter_week', week: 'next' });
      case 'days_per_week':
        return change({ kind: 'days_per_week', days: c.days, weekdays: null });
      case 'lift_goal': {
        // Only a goal Ben already set: a review never sets a first one.
        const now = await goalNow(c.exerciseId);
        const before = now?.target ?? null;
        if (before === null || before.load.value === c.value) return null;
        const after: LiftTarget = { ...before, load: { ...before.load, value: c.value } };
        return { kind: 'set_lift_target', exerciseId: before.exerciseId, exerciseName: before.exerciseName, before, after };
      }
      case 'draft_plan':
        return null;
    }
  }

  async function record(actionId: string): Promise<ActionRecord | null> {
    const r = await repos().coach.getAction(actionId).catch(() => null);
    return r?.status === 'proposed' ? r : null;
  }

  const goalOp = (actionId: string): string => `review-goal:${actionId}`;

  return {
    /** Saves the change as a proposal, once for `opId`. Its action ID; null: refused by the service that owns it. */
    async propose(req: { change: TrainingReviewChange; plan: readonly ReviewPlanDayView[] | null; reason: string; opId: string }): Promise<string | null> {
      const p = await deps.profile();
      if (p === null) return null;
      const actionId = deriveId(req.opId);
      if ((await record(actionId)) !== null) return actionId;
      const detail = await detailOf(req.change, req.plan);
      if (detail === null) return null;
      const action: ActionRecord = { actionId, turnId: null, opId: req.opId, status: 'proposed', author: 'coach', detail, failure: null, reason: req.reason.slice(0, 240), evidenceRefs: [], guardNotes: [], entityVersions: [], undoneBy: null, createdAt: deps.now() };
      const saved = await repos().coach.commit(p.id, { kind: 'record', action }).catch(() => null);
      return saved === null || saved.status === 'conflict' ? null : saved.action.actionId;
    },

    /** Where the proposal stands in the plan itself, so a force-close between Apply and its mark reads right. */
    async state(actionId: string): Promise<'open' | 'applied' | 'undone' | 'gone'> {
      const r = await record(actionId);
      if (r === null) return 'gone';
      if (r.detail.kind === 'propose_plan_swap') return (await deps.planSwap.card(actionId)).kind;
      if (r.detail.kind === 'propose_plan_change') return (await deps.planChange.card(actionId)).kind;
      if (r.detail.kind !== 'set_lift_target') return 'gone';
      const p = await deps.profile();
      const t = p === null ? null : await repos().trainingProfiles.get(p.id).catch(() => null);
      return t === null ? 'gone' : t.recentOps.includes(`${goalOp(actionId)}:undo`) ? 'undone' : t.recentOps.includes(goalOp(actionId)) ? 'applied' : 'open';
    },

    /** Ben's Apply. `harder`: the change adds work to a movement, refused while it has a pain flag (rule 9). */
    async apply(actionId: string, harder: string | null): Promise<ReviewChangeOutcome> {
      const r = await record(actionId);
      const p = await deps.profile();
      if (r === null || p === null) return { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };
      if (harder !== null) {
        const flags = await repos().painFlags.listActive(p.id).catch(() => null);
        if (flags === null) return { ok: false, reason: 'failed', message: REVIEW_CHANGE_COPY.failed };
        if (flags.some((f) => f.exerciseId === harder)) return { ok: false, reason: 'pain', message: REVIEW_CHANGE_COPY.pain };
      }
      const outcome = (o: { ok: true } | { ok: false; line: string }): ReviewChangeOutcome => (o.ok ? { ok: true } : /save/i.test(o.line) ? { ok: false, reason: 'failed', message: REVIEW_CHANGE_COPY.failed } : { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale });
      if (r.detail.kind === 'propose_plan_swap') return outcome(await deps.planSwap.apply(actionId));
      if (r.detail.kind === 'propose_plan_change') return outcome(await deps.planChange.apply(actionId));
      if (r.detail.kind !== 'set_lift_target') return { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };
      const now = await goalNow(r.detail.exerciseId);
      if (now !== null && sameGoal(now.target, r.detail.after)) return { ok: true };
      if (now === null || !sameGoal(now.target, r.detail.before)) return { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };
      const w = await deps.liftTargets.restore(r.detail.exerciseId, r.detail.after, now.version, goalOp(actionId));
      return w.ok ? { ok: true } : { ok: false, reason: w.reason === 'failed' ? 'failed' : 'stale', message: w.reason === 'failed' ? REVIEW_CHANGE_COPY.failed : REVIEW_CHANGE_COPY.stale };
    },

    /** Undo of that Apply, only while nothing has changed since (rule 5). */
    async undo(actionId: string): Promise<boolean> {
      const r = await record(actionId);
      if (r === null) return false;
      if (r.detail.kind === 'propose_plan_swap') return deps.planSwap.undo(actionId, `review-undo:${actionId}`);
      if (r.detail.kind === 'propose_plan_change') return deps.planChange.undo(actionId);
      if (r.detail.kind !== 'set_lift_target') return false;
      const now = await goalNow(r.detail.exerciseId);
      if (now === null || !sameGoal(now.target, r.detail.after)) return false;
      return (await deps.liftTargets.restore(r.detail.exerciseId, r.detail.before, now.version, `${goalOp(actionId)}:undo`)).ok;
    },
  };
}

export type ReviewChanges = ReturnType<typeof createReviewChanges>;

/** The exercise a change adds work to (or puts earlier): the pain check on Apply. Null: none. */
export function harderOn(c: TrainingReviewChange, plan: readonly ReviewPlanDayView[] | null): string | null {
  switch (c.type) {
    case 'move':
    case 'add':
      return c.exerciseId;
    case 'swap':
      return c.addExerciseId;
    case 'sets': {
      const row = plan?.find((d) => d.name.trim().toLowerCase() === c.day.trim().toLowerCase())?.exercises.find((e) => e.exerciseId === c.exerciseId);
      return row !== undefined && c.sets < row.sets ? null : c.exerciseId;
    }
    case 'lift_goal':
    case 'lighter_week':
    case 'days_per_week':
    case 'draft_plan':
      return null;
  }
}
