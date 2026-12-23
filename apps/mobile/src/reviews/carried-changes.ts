/**
 * (22 Dec, coach-review §5) Which review changes the block after a plan keeps, and their Undo once that block runs.
 * Read from what is stored already: the plan's own carried changes, the reviews Ben applied changes from, and the ones
 * waiting on the finished block's row. A move, sets, swap or add only; a lighter week belongs to its own block.
 */
import { currentPlanVersion, deriveId, isDeleted, pbAppliedBuilder, toMs, type PbCarryChange } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { BlockReviewState, PlanCarriedChange, PlanDraft, Routine, TrainingReviewChange, UserProfile, WorkoutReviewChange } from '@fizz/schemas';

import type { BlockProgressService } from '../services/block-progress-service';
import type { PlanServices } from '../services/plan-services';
import { planSwapWriteId, type PlanSwapService } from '../services/plan-swap-service';

export interface CarriedChangesDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  blocks: () => Pick<BlockProgressService, 'raw'>;
  planSwap: Pick<PlanSwapService, 'card'>;
  plans: Pick<PlanServices, 'editDayEveryWeek' | 'editDayRowsEveryWeek'>;
}

type Queued = NonNullable<BlockReviewState['carried']>[number];
type RoutineRow = Routine['exercises'][number];

export const carries = (c: TrainingReviewChange): c is WorkoutReviewChange => c.type === 'move' || c.type === 'sets' || c.type === 'swap' || c.type === 'add';

const key = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');
const rowsOf = (r: Routine): RoutineRow[] => [...r.exercises].sort((a, b) => a.order - b.order);
const setsOf = (r: RoutineRow): number => r.setTemplates.filter((t) => t.setType !== 'warmup').length;
const undoOp = (actionId: string, planId: string, dayIndex: number): string => `review-undo:${actionId}:${planId}:${String(dayIndex)}`;
/** The record that undo's write leaves (`plans.editDayEveryWeek`). */
const undoWriteId = (actionId: string, planId: string, dayIndex: number): string => deriveId(`plan-day-every-week:${undoOp(actionId, planId, dayIndex)}`);

export function createCarriedChanges(deps: CarriedChangesDeps) {
  const repos = () => deps.store().repos;

  async function planWorkouts(p: UserProfile, plan: PlanDraft): Promise<{ dayIndex: number; routine: Routine }[]> {
    const made = new Map((plan.applied?.made ?? []).map((m) => [m.routineId, m.dayIndex]));
    return (await repos().routines.listByOwner(p.id)).flatMap((r) => {
      const dayIndex = made.get(r.id);
      return dayIndex === undefined || isDeleted(r) ? [] : [{ dayIndex, routine: r }];
    });
  }

  const carriedIn = (plan: PlanDraft): readonly PlanCarriedChange[] => (pbAppliedBuilder(plan)?.builder ?? currentPlanVersion(plan).builder)?.carried ?? [];

  async function undoneIn(plan: PlanDraft, c: PlanCarriedChange): Promise<boolean> {
    for (const d of c.days) if ((await repos().coach.getAction(undoWriteId(c.actionId, plan.id, d.index)).catch(() => null)) !== null) return true;
    return false;
  }

  /** Still so in the plan's workouts: Ben may have changed it by hand since, and his last word is what carries. */
  function holds(c: WorkoutReviewChange, days: readonly { routine: Routine }[]): boolean {
    if (days.length === 0) return true;
    if (c.type === 'swap') return days.some((d) => d.routine.exercises.some((e) => e.exerciseId === c.addExerciseId));
    const day = days.find((d) => key(d.routine.name) === key(c.day));
    const row = day?.routine.exercises.find((e) => e.exerciseId === c.exerciseId);
    return row !== undefined && (c.type !== 'sets' || setsOf(row) === c.sets);
  }

  /** Every change a review holds with a proposal, and whether Ben's Apply on it stands. */
  async function fromReviews(p: UserProfile, planIds: ReadonlySet<string>): Promise<PbCarryChange[]> {
    const [training, workouts] = await Promise.all([repos().reviews.listCurrent(p.id, 'training', 200), repos().reviews.listCurrent(p.id, 'post_session', 500)]);
    const all = [...training.flatMap((r) => r.training?.changes ?? []), ...workouts.flatMap((r) => r.workout?.suggestion ?? [])];
    const out: PbCarryChange[] = [];
    for (const c of all) {
      if (c.actionId === null || !carries(c.change) || c.status === 'skipped' || c.status === 'undone') continue;
      const a = await repos().coach.getAction(c.actionId);
      if (a?.detail.kind !== 'propose_plan_swap' || !planIds.has(a.detail.planId)) continue;
      if ((await deps.planSwap.card(c.actionId)).kind !== 'applied') continue;
      const first = a.detail.days[0];
      const write = first === undefined ? null : await repos().coach.getAction(planSwapWriteId(c.actionId, first.routineId, 0));
      out.push({ actionId: c.actionId, change: c.change, atUtc: (write ?? a).createdAt.utc });
    }
    return out;
  }

  async function queueOf(ownerId: string, actionId: string): Promise<{ blockKey: string; entry: Queued } | null> {
    for (const r of await repos().reviews.listCurrent(ownerId, 'block', 200)) {
      const entry = r.blockReview?.carried?.find((c) => c.actionId === actionId);
      if (entry !== undefined && r.subject.kind === 'block' && r.subject.blockId !== null) return { blockKey: r.subject.blockId, entry };
    }
    return null;
  }

  /** The change as the plan in use holds it. */
  async function running(p: UserProfile, actionId: string): Promise<{ plan: PlanDraft; carried: PlanCarriedChange } | null> {
    const plan = await repos().planDrafts.applied(p.id);
    const carried = plan === null ? undefined : carriedIn(plan).find((c) => c.actionId === actionId);
    return plan === null || carried === undefined ? null : { plan, carried };
  }

  type Edit = { index: number; run: () => Promise<{ ok: boolean }> };

  /** What puts one day back as the builder had it. Null: changed since. */
  function undoDay(plan: PlanDraft, c: PlanCarriedChange, was: PlanCarriedChange['days'][number], r: Routine): Edit | 'same' | null {
    const { change } = c;
    const rows = rowsOf(r);
    const opId = undoOp(c.actionId, plan.id, was.index);
    const base = { routineId: r.id, expectedVersion: r.version, opId };
    const one = (edit: Parameters<PlanServices['editDayEveryWeek']>[0]['edit']): Edit => ({ index: was.index, run: () => deps.plans.editDayEveryWeek({ ...base, edit }) });
    const many = (edit: Parameters<PlanServices['editDayRowsEveryWeek']>[0]['edit'], line: string): Edit => ({ index: was.index, run: () => deps.plans.editDayRowsEveryWeek({ ...base, edit, lines: [line] }) });
    if (change.type === 'swap') {
      if (rows.some((e) => e.exerciseId === change.removeExerciseId)) return null;
      const row = rows.find((e) => e.exerciseId === change.addExerciseId);
      if (row === undefined) return null;
      if (was.merged !== true) return one({ kind: 'swap', rowId: row.id, fromExerciseId: change.addExerciseId, toExerciseId: change.removeExerciseId, afterRowId: null });
      const before = rows[(was.position ?? 1) - 2];
      return one({ kind: 'add', rowId: deriveId(opId), fromExerciseId: null, toExerciseId: change.removeExerciseId, afterRowId: before?.id ?? null, ...(was.position === 1 ? { first: true } : {}), sets: was.sets ?? 3, ...(was.reps === undefined ? {} : { reps: was.reps }) });
    }
    const i = rows.findIndex((e) => e.exerciseId === change.exerciseId);
    const row = rows[i];
    if (row === undefined) return null;
    if (change.type === 'move') {
      const to = Math.min(change.position, rows.length);
      if (i + 1 !== to) return null;
      if (was.position === undefined || was.position === to) return 'same';
      const rest = rows.filter((e) => e.id !== row.id).map((e) => e.id);
      return many({ order: [...rest.slice(0, was.position - 1), row.id, ...rest.slice(was.position - 1)], rows: [] }, 'Order');
    }
    if (setsOf(row) !== change.sets) return null;
    if (was.sets == null) return one({ kind: 'remove', rowId: row.id, fromExerciseId: change.exerciseId, toExerciseId: null, afterRowId: null });
    return was.sets === change.sets ? 'same' : many({ order: null, rows: [{ rowId: row.id, sets: was.sets }] }, `${String(change.sets)} → ${String(was.sets)} sets`);
  }

  return {
    /** The changes the block after `planId` keeps, in the order Ben applied them. */
    async forNext(planId: string): Promise<PbCarryChange[]> {
      const p = await deps.profile();
      const plan = p === null ? null : await repos().planDrafts.get(planId);
      if (p === null || plan === null || plan.ownerId !== p.id) return [];
      const block = (await deps.blocks().raw().catch(() => null))?.blocks.find((b) => b.planIds.includes(planId)) ?? null;
      const days = await planWorkouts(p, plan);
      const kept: PbCarryChange[] = [];
      for (const c of carriedIn(plan)) if (holds(c.change, days) && !(await undoneIn(plan, c))) kept.push({ actionId: c.actionId, change: c.change, atUtc: c.atUtc });
      const applied = (await fromReviews(p, new Set([planId, ...(block?.planIds ?? [])]))).filter((c) => holds(c.change, days));
      const queued = block === null ? [] : (await repos().reviews.listCurrent(p.id, 'block', 200)).flatMap((r) => (r.subject.kind === 'block' && r.subject.blockId === block.key ? (r.blockReview?.carried ?? []) : [])).filter((c) => c.status === 'applied');
      const seen = new Set<string>();
      const all = [...kept, ...applied, ...queued.map((c) => ({ actionId: c.actionId, change: c.change, atUtc: c.atUtc }))].filter((c) => !seen.has(c.actionId) && seen.add(c.actionId).size > 0).sort((a, b) => toMs(a.atUtc) - toMs(b.atUtc));
      // A workout's name is Ben's to change: the block's own name for that day is what the next one is matched on.
      const nameOf = new Map<string, string>(days.flatMap((d) => currentPlanVersion(plan).days.flatMap((x) => (x.index === d.dayIndex ? [[key(d.routine.name), x.name] as const] : []))));
      return all.slice(-40).map((c) => (c.change.type === 'swap' ? c : { ...c, change: { ...c.change, day: nameOf.get(key(c.change.day)) ?? c.change.day } }));
    },

    /** The finished block it is waiting on, when it was applied after that plan's end. */
    async queued(actionId: string): Promise<{ blockKey: string; status: 'applied' | 'undone' } | null> {
      const p = await deps.profile();
      const q = p === null ? null : await queueOf(p.id, actionId);
      return q === null ? null : { blockKey: q.blockKey, status: q.entry.status };
    },

    /** In the plan in use as a carried change; `undone`: taken back out of it. Null: not part of it. */
    async inPlan(actionId: string): Promise<'applied' | 'undone' | null> {
      const p = await deps.profile();
      const r = p === null ? null : await running(p, actionId);
      return r === null ? null : (await undoneIn(r.plan, r.carried)) ? 'undone' : 'applied';
    },

    /** Takes it back out of the plan in use, day by day, only where nothing it changed has moved since (rule 5). */
    async undoInPlan(actionId: string): Promise<boolean> {
      const p = await deps.profile();
      const r = p === null ? null : await running(p, actionId);
      if (p === null || r === null) return false;
      const days = await planWorkouts(p, r.plan);
      const edits: Edit[] = [];
      for (const was of r.carried.days) {
        // Written before a force-close.
        if ((await repos().coach.getAction(undoWriteId(actionId, r.plan.id, was.index))) !== null) continue;
        const routine = days.find((d) => d.dayIndex === was.index)?.routine;
        const e = routine === undefined ? null : undoDay(r.plan, r.carried, was, routine);
        if (e === null) return false;
        if (e !== 'same') edits.push(e);
      }
      for (const e of edits) if (!(await e.run()).ok) return false;
      return true;
    },
  };
}

export type CarriedChanges = ReturnType<typeof createCarriedChanges>;
