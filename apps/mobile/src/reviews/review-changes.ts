/**
 * (22 Dec; build-22dec S3, S4) The changes a review suggests, as the proposals that already exist: a plan day edit, an
 * add or a plan-wide swap (`planSwap`), a lighter week or days a week (`planChange`), a goal Ben set (`liftTargets`).
 * Nothing is written to the plan until Ben's Apply (rule 3); each has Undo; a plan changed since refuses (rule 5).
 *
 * (22 Dec, coach-review §5) Where Apply lands is decided at the tap: a running plan's workouts; once the plan is over, the
 * next block (kept on the finished block's row, `carried-changes`), and the finished plan stays as it is; with no plan,
 * the next workout of that name, once (the coach's own next-workout change, landed on Your workout).
 */
import type { PlanChangePrepared, PlanChangeRequest, PlanSwapPrepared } from '@fizz/coach';
import { movedOrder, nextWorkoutOf, type ReviewPlanDayView } from '@fizz/coach';
import { deriveId, keepsGroupsTogether, structuralLine, type StructuralOp } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { CoachService } from '../coach/coach-service';
import type { BlockProgressService } from '../services/block-progress-service';
import type { BlockReviewService } from '../services/block-review-service';
import { carries, type CarriedChanges } from './carried-changes';
import type { ActionDetail, ActionRecord, LiftTarget, TrainingReviewChange, UserProfile, ZonedTimestamp } from '@fizz/schemas';

import type { LiftTargetService } from '../services/lift-target-service';
import type { PlanChangeService } from '../services/plan-change-service';
import { planSwapWriteId, type PlanSwapService } from '../services/plan-swap-service';

export interface ReviewChangesDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  exerciseName: (exerciseId: string) => Promise<string | null>;
  now: () => ZonedTimestamp;
  planSwap: Pick<PlanSwapService, 'prepare' | 'prepareAdd' | 'prepareDayEdit' | 'card' | 'apply' | 'undo'>;
  planChange: Pick<PlanChangeService, 'prepare' | 'card' | 'apply' | 'undo'>;
  liftTargets: Pick<LiftTargetService, 'view' | 'restore'>;
  carried: CarriedChanges;
  blocks: () => Pick<BlockProgressService, 'raw'>;
  blockReview: () => Pick<BlockReviewService, 'carry' | 'uncarry'>;
  /** The coach's next-workout change: its proposal, Apply, landing and Undo. */
  coach: Pick<CoachService, 'nextWorkoutBasis' | 'tapProposal' | 'proposalStates' | 'undo'>;
}

/** With no plan: the next workout of one type, and the finished one it starts from. */
export interface NextWorkoutView extends ReviewPlanDayView {
  sourceSessionId: string;
}

export type ReviewChangeOutcome = { ok: true } | { ok: false; reason: 'stale' | 'pain' | 'failed'; message: string };

/** `used`: the workout it was for has started, so there is no Undo. */
export type ReviewChangeState = 'open' | 'applied' | 'undone' | 'used' | 'gone';

/** On a point the line below says where it lands (`Push, every week`), so the change itself drops the day's name. */
export function pointChangeTitle(title: string, lands: string | null): string {
  const day = /^(?:(?<weekly>.+), every week|Next (?!block$|week)(?<next>.+))$/.exec(lands ?? '')?.groups;
  const name = day?.['weekly'] ?? day?.['next'];
  if (name === undefined) return title;
  const tail = [' to ', ' in ', ' on '].map((w) => `${w}${name}`).find((t) => title.endsWith(t));
  return tail === undefined ? title : title.slice(0, -tail.length);
}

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

  /** With no plan: the change as one edit of the next workout of its name; null: it can't be made there. */
  async function onceOf(c: TrainingReviewChange, next: readonly NextWorkoutView[], reason: string): Promise<ActionDetail | null> {
    const day = nextWorkoutOf(c, next);
    const from = next.find((d) => d === day);
    if (day === null || from === undefined || !carries(c)) return null;
    const b = await deps.coach.nextWorkoutBasis(from.sourceSessionId);
    if (b === null) return null;
    const known = async (id: string): Promise<string | null> => (await deps.exerciseName(id))?.slice(0, 120) ?? null;
    const slot = (id: string) => b.slots.find((s) => s.exerciseId === id);
    let op: StructuralOp | null = null;
    if (c.type === 'swap') {
      const out = slot(c.removeExerciseId);
      const add = await known(c.addExerciseId);
      if (out !== undefined && add !== null && slot(c.addExerciseId) === undefined) op = { change: 'swap', slotKey: out.slotKey, fromExerciseId: out.exerciseId, fromName: out.name.slice(0, 120), toExerciseId: c.addExerciseId, toName: add };
    } else if (c.type === 'add') {
      const name = await known(c.exerciseId);
      if (name !== null && slot(c.exerciseId) === undefined) op = { change: 'add', exerciseId: c.exerciseId, name, sets: c.sets, reps: c.reps };
    } else if (c.type === 'sets') {
      const row = slot(c.exerciseId);
      if (row !== undefined) op = { change: 'sets', exerciseId: c.exerciseId, name: row.name.slice(0, 120), sets: c.sets };
    } else {
      const order = movedOrder(day, c.exerciseId, c.position).flatMap((id) => slot(id) ?? []);
      const keys = order.map((s) => s.slotKey);
      if (order.length === b.slots.length && new Set(keys).size === keys.length && keepsGroupsTogether(keys, b.slots)) op = { change: 'reorder', slotKeys: keys, names: order.map((s) => s.name.slice(0, 120)), exerciseIds: order.map((s) => s.exerciseId) };
    }
    return op === null ? null : { kind: 'propose_next_workout_change', sourceSessionId: from.sourceSessionId, workoutLabel: from.name.slice(0, 120), changes: [structuralLine(op)], because: reason.slice(0, 200), basis: b.basis, ...(b.basisVersion === null ? {} : { basisVersion: b.basisVersion }), ops: [op], landsOn: 'your_workout' };
  }

  /** The block of the plan in use, once that plan is over. */
  async function waitingBlock(): Promise<{ key: string; planIds: readonly string[] } | null> {
    const b = (await deps.blocks().raw().catch(() => null))?.blocks.find((x) => x.current);
    return b?.week.done === true && b.answers !== null ? b : null;
  }

  async function record(actionId: string): Promise<ActionRecord | null> {
    const r = await repos().coach.getAction(actionId).catch(() => null);
    return r?.status === 'proposed' ? r : null;
  }

  const goalOp = (actionId: string): string => `review-goal:${actionId}`;

  return {
    /** The plan in use is over: a change is for the next block. */
    waiting: async (): Promise<boolean> => (await waitingBlock()) !== null,

    /** With no plan: the finished workout the change's next one starts from. Null: a plan's change. */
    async sourceOf(actionId: string): Promise<{ sessionId: string; name: string } | null> {
      const d = (await record(actionId))?.detail;
      return d?.kind === 'propose_next_workout_change' ? { sessionId: d.sourceSessionId, name: d.workoutLabel } : null;
    },

    /** Saves the change as a proposal, once for `opId`. Its action ID; null: refused by the service that owns it. */
    async propose(req: { change: TrainingReviewChange; plan: readonly ReviewPlanDayView[] | null; next?: readonly NextWorkoutView[]; reason: string; opId: string }): Promise<string | null> {
      const p = await deps.profile();
      if (p === null) return null;
      const actionId = deriveId(req.opId);
      if ((await record(actionId)) !== null) return actionId;
      const detail = req.plan === null && carries(req.change) ? await onceOf(req.change, req.next ?? [], req.reason) : await detailOf(req.change, req.plan);
      if (detail === null) return null;
      const action: ActionRecord = { actionId, turnId: null, opId: req.opId, status: 'proposed', author: 'coach', detail, failure: null, reason: req.reason.slice(0, 240), evidenceRefs: [], guardNotes: [], entityVersions: [], undoneBy: null, createdAt: deps.now() };
      const saved = await repos().coach.commit(p.id, { kind: 'record', action }).catch(() => null);
      return saved === null || saved.status === 'conflict' ? null : saved.action.actionId;
    },

    /** Where the proposal stands in the plan itself, so a force-close between Apply and its mark reads right. */
    async state(actionId: string): Promise<ReviewChangeState> {
      const r = await record(actionId);
      if (r === null) return 'gone';
      if (r.detail.kind === 'propose_next_workout_change') {
        const s = (await deps.coach.proposalStates([actionId])).get(actionId)?.state;
        return s === 'suggested' ? 'open' : s === 'applied' || s === 'undone' || s === 'used' ? s : 'gone';
      }
      if (r.detail.kind === 'propose_plan_swap') {
        const waits = await deps.carried.queued(actionId);
        if (waits?.status === 'undone' || (await deps.carried.inPlan(actionId)) === 'undone') return 'undone';
        return waits === null ? (await deps.planSwap.card(actionId)).kind : 'applied';
      }
      if (r.detail.kind === 'propose_plan_change') return (await deps.planChange.card(actionId)).kind;
      if (r.detail.kind !== 'set_lift_target') return 'gone';
      const p = await deps.profile();
      const t = p === null ? null : await repos().trainingProfiles.get(p.id).catch(() => null);
      return t === null ? 'gone' : t.recentOps.includes(`${goalOp(actionId)}:undo`) ? 'undone' : t.recentOps.includes(goalOp(actionId)) ? 'applied' : 'open';
    },

    /**
     * Two changes of one review to the same day: the first Apply moves the day on, so the second is worked out again on
     * it. Only when every write since it was suggested is one of `siblings` (rule 5: anything else leaves it out of date).
     * The proposal to apply; null: not possible.
     */
    async renewed(req: { actionId: string; siblings: readonly string[]; change: TrainingReviewChange; plan: readonly ReviewPlanDayView[] | null }): Promise<string | null> {
      const r = await record(req.actionId);
      if (r?.detail.kind !== 'propose_plan_swap' || (await this.state(req.actionId)) !== 'open') return req.actionId;
      const at: string[] = [];
      for (const d of r.detail.days) {
        let version = (await repos().routines.get(d.routineId).catch(() => null))?.version;
        if (version === undefined) return null;
        if (version !== d.versionBefore) at.push(`${d.routineId}@${String(version)}`);
        while (version > d.versionBefore) {
          let before: number | null = null;
          for (const id of req.siblings) {
            for (let i = 0; i < 4 && before === null; i += 1) {
              const w = await repos().coach.getAction(planSwapWriteId(id, d.routineId, i)).catch(() => null);
              if (w?.detail.kind === 'update_routine' && w.detail.versionAfter === version) before = w.detail.versionBefore;
            }
          }
          if (before === null) return null;
          version = before;
        }
      }
      return at.length === 0 ? req.actionId : this.propose({ change: req.change, plan: req.plan, reason: r.reason ?? 'Suggested by the coach.', opId: `${r.opId}:${deriveId(at.join('|'))}` });
    },

    /** Ben's Apply. `harder`: the change adds work to a movement, refused while it has a pain flag (rule 9). */
    async apply(actionId: string, change: TrainingReviewChange, harder: string | null): Promise<ReviewChangeOutcome> {
      const r = await record(actionId);
      const p = await deps.profile();
      if (r === null || p === null) return { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };
      if (harder !== null) {
        const flags = await repos().painFlags.listActive(p.id).catch(() => null);
        if (flags === null) return { ok: false, reason: 'failed', message: REVIEW_CHANGE_COPY.failed };
        if (flags.some((f) => f.exerciseId === harder)) return { ok: false, reason: 'pain', message: REVIEW_CHANGE_COPY.pain };
      }
      const outcome = (o: { ok: true } | { ok: false; line: string }): ReviewChangeOutcome => (o.ok ? { ok: true } : /save/i.test(o.line) ? { ok: false, reason: 'failed', message: REVIEW_CHANGE_COPY.failed } : { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale });
      const stale: ReviewChangeOutcome = { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };
      if (r.detail.kind === 'propose_next_workout_change') {
        // A plan set up since has its own workouts.
        if ((await repos().planDrafts.applied(p.id)) !== null) return stale;
        // Saved as a workout since: the next one is made from that, so this would land where Ben never sees it.
        const now = await deps.coach.nextWorkoutBasis(r.detail.sourceSessionId).catch(() => null);
        if ((await this.state(actionId)) === 'open' && now?.basis.kind !== r.detail.basis?.kind) return stale;
        return (await deps.coach.tapProposal(actionId, 'apply')).ok ? { ok: true } : stale;
      }
      if (r.detail.kind === 'propose_plan_swap') {
        if ((await deps.carried.queued(actionId))?.status === 'applied') return { ok: true };
        const { planId } = r.detail;
        // Another plan is in use now: a finished plan's workouts are never touched.
        if ((await repos().planDrafts.applied(p.id))?.id !== planId) return stale;
        const over = await waitingBlock();
        if (over?.planIds.includes(planId) !== true || (await deps.planSwap.card(actionId)).kind !== 'open' || !carries(change)) return outcome(await deps.planSwap.apply(actionId));
        const w = await deps.blockReview().carry({ blockKey: over.key }, { actionId, change }, `review-next:${actionId}`);
        return w.ok ? { ok: true } : w.reason === 'failed' ? { ok: false, reason: 'failed', message: REVIEW_CHANGE_COPY.failed } : stale;
      }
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
      if (r.detail.kind === 'propose_next_workout_change') {
        const s = (await deps.coach.proposalStates([actionId])).get(actionId);
        if (s?.state === 'undone') return true;
        if (s?.state !== 'applied' || s.apply === null) return false;
        const u = await deps.coach.undo(s.apply.actionId, `review-undo:${actionId}`);
        return u.result.status === 'written' || u.result.status === 'replayed';
      }
      if (r.detail.kind === 'propose_plan_swap') {
        const waits = await deps.carried.queued(actionId);
        const now = await deps.carried.inPlan(actionId);
        // The block it was carried into runs: taken out of that one. The plan it came from is over, and stays as it was.
        if (now === 'applied' && !(await deps.carried.undoInPlan(actionId))) return false;
        if (waits !== null) return waits.status === 'undone' || (await deps.blockReview().uncarry({ blockKey: waits.blockKey }, actionId, `review-next-undo:${actionId}`)).ok;
        if (now !== null) return true;
        const p = await deps.profile();
        if (p === null || (await repos().planDrafts.applied(p.id))?.id !== r.detail.planId) return false;
        return deps.planSwap.undo(actionId, `review-undo:${actionId}`);
      }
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
