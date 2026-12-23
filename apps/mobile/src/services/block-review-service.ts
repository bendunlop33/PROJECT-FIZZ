import { inSentence, ordinal } from '@fizz/coach';
import {
  blockReviewFacts,
  blockSummaryOf,
  pbDeloadWeeks,
  recentBlockSummaries,
  pbExerciseId,
  deriveId,
  exerciseTargetHistory,
  localDateOf,
  nextBlockOpen,
  nextBlockRowReason,
  nextBlockText,
  pbAtWeek,
  pbExerciseOfSlot,
  pbIsDeload,
  toIso,
  toMs,
  BLOCK_REVIEW_COPY,
  type BlockFeel,
  type BlockReviewFacts,
  type NextBlockRow,
  type PlannedTop,
  type TrainingBlock,
  reviewInsight,
  volumeGoalOfFocus,
  priorityGroupsOf,
  type ReviewInsightView,
  type VolumeGoal,
} from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { WorkoutReviewChange, BlockReviewState, BlockSummary, Exercise, TrainingReview, UserProfile, ZonedTimestamp } from '@fizz/schemas';

import type { BlockProgressService } from './block-progress-service';
import type { PlanBuilderService } from './plan-builder-service';
import { slotKits } from './plan-edit-read';

/**
 * (Ben, 7 Dec: "We still don't have the end of plan recap do we?"; docs/design/training-blocks.md §2.5 and §3.3, stage 1,
 * no AI) The block recap: facts (code, offline, rule 1), Ben's one-tap `How did it feel?`, and the next block as a
 * proposal from the built-in rule with Apply / Skip and Undo.
 *
 * - **Facts are derived, never stored:** from the stored workouts and plan documents through the block views Progress
 *   already uses, so a finished block's recap opens the same after End, Replace, Undo of End, a restore or an export
 *   (Your data, rule 10). A plan ended before its last week shows the facts so far, labelled with the weeks done.
 * - **Stored:** only the feel tap and the proposal's state, on the block's own `reviews` row (kind `block`, migration
 *   30; no new table). One row per block, its ID derived from the block, so every write is versioned (rule 5) and a
 *   retried tap with the same op ID replays.
 * - **Next block:** `Apply` is the builder's own `Start next block` path (`open({ fromPlanId })` → `save` → `apply`),
 *   not a second one: same days, same accessories, each main lift's week-1 load from where he finished (deload weeks
 *   never steer, pain-held lifts hold, loads snapped to the gym). Stale when the plan in use is no longer the finished
 *   block's (rule 5). `Undo` is the plan's own Undo.
 * - **Seam for stage 2:** the row's `coach` stays `not_connected`; a coach verdict and accessory swaps would fill it
 *   and add proposals beside this one. Nothing here calls a model.
 */

export interface BlockReviewDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  now: () => ZonedTimestamp;
  blocks: Pick<BlockProgressService, 'raw'>;
  planBuilder: Pick<PlanBuilderService, 'open' | 'save' | 'apply' | 'undo'>;
  catalogueExercises: () => readonly Exercise[];
}

/** Which block: its key, any plan ID of it (Library › Previous), or the current block. */
export type BlockRecapRef = { blockKey: string } | { planId: string } | { current: true };

export interface BlockRecapNext {
  /** `6 weeks · Bench 107.5 → 115 · Squat 125 → 135`. */
  text: string;
  rows: NextBlockRow[];
  /** (22 Dec) The reviews' changes it will start with. */
  changes?: NextBlockChange[];
  status: 'open' | 'applied' | 'skipped';
  /** The plan Apply made (its Undo's target, with the version it was left at). */
  made: { planId: string; version: number } | null;
}

export interface BlockRecap {
  blockKey: string;
  /** The block is the plan in use and over: `Start next block` and the proposal belong here. */
  waiting: boolean;
  facts: BlockReviewFacts;
  /** (7 Dec) The insight-first view, from the facts. */
  insight: ReviewInsightView;
  /** Profile gender for the body-map figure; absent: male (no prompt). */
  gender?: 'male' | 'female';
  feel: BlockFeel | null;
  /** The finished block's last plan: what `Start next block` opens the builder from. */
  planId: string;
  next: BlockRecapNext | null;
}

export type BlockRecapOutcome = { ok: true; recap: BlockRecap } | { ok: false; reason: 'missing' | 'stale' | 'failed'; message: string };

export const BLOCK_REVIEW_SERVICE_COPY = {
  missing: 'Couldn’t find that block.',
  stale: 'Changed since. Check it again.',
  failed: 'Couldn’t save. Try again.',
} as const;

/** (22 Dec, coach-review §5) A review's change in the Next block list. */
export interface NextBlockChange {
  actionId: string;
  exerciseId: string;
  name: string;
  /** `4 sets, Push A`, `2nd, Push A`, `Added to Push A`, `For cable fly`. */
  text: string;
  /** Why it isn't in the block after all; null: it is. */
  reason: string | null;
}

const NEXT_BLOCK_LEFT = { pain: 'Held · pain', gym: 'Not at this gym', not_preferred: 'Not preferred' } as const;

function nextBlockChange(c: { actionId: string; change: WorkoutReviewChange }, reason: string | null, named: (id: string) => string): NextBlockChange {
  const x = c.change;
  const exerciseId = x.type === 'swap' ? x.addExerciseId : x.exerciseId;
  const text = x.type === 'swap' ? `For ${inSentence(named(x.removeExerciseId))}` : x.type === 'add' ? `Added to ${x.day}` : x.type === 'sets' ? `${String(x.sets)} ${x.sets === 1 ? 'set' : 'sets'}, ${x.day}` : `${ordinal(x.position)}, ${x.day}`;
  return { actionId: c.actionId, exerciseId, name: named(exerciseId), text, reason };
}

export function createBlockReviewService(deps: BlockReviewDeps) {
  const repos = () => deps.store().repos;

  const blockOfRef = (blocks: readonly TrainingBlock[], ref: BlockRecapRef): TrainingBlock | null => {
    if ('blockKey' in ref) return blocks.find((b) => b.key === ref.blockKey) ?? null;
    if ('planId' in ref) return blocks.find((b) => b.planIds.includes(ref.planId)) ?? null;
    return blocks.find((b) => b.current) ?? null;
  };

  const reviewId = (ownerId: string, block: TrainingBlock): string => deriveId(`block-review:${ownerId}:${block.key}`);

  const subjectOf = (block: TrainingBlock, tz: string) => ({ kind: 'block' as const, planId: block.key, blockId: block.key, fromDate: localDateOf(toMs(block.startedAtUtc), tz), toDate: localDateOf(toMs(block.endedAtUtc ?? deps.now().utc), tz) });

  /** Planned top set of each main lift in the block's last build week (the plan's own path, `pbAtWeek`). */
  async function plannedTops(ownerId: string, block: TrainingBlock): Promise<Map<string, PlannedTop>> {
    const out = new Map<string, PlannedTop>();
    const plans = await Promise.all(block.planIds.map((id) => repos().planDrafts.get(id).catch(() => null)));
    const plan = [...plans].reverse().find((p) => p !== null) ?? null;
    if (plan === null || block.answers === null) return out;
    const version = plan.versions.find((v) => v.n === plan.currentVersion) ?? plan.versions.find((v) => v.n === plan.applied?.versionN);
    const builder = version?.builder;
    if (version === undefined || builder === undefined) return out;
    const a = builder.answers;
    let w = a.weeks;
    while (w > 1 && pbIsDeload(a, w)) w -= 1;
    const kitOf = await slotKits(deps.store(), ownerId);
    for (const d of version.days) {
      const slot = d.plan.slots.find((s) => s.main);
      if (slot === undefined || out.has(slot.exerciseId)) continue;
      const kit = kitOf(slot);
      const e = pbExerciseOfSlot(slot, kit, builder.startReps?.[slot.slotKey]);
      const t = pbAtWeek(a, e, kit, w);
      if (t.load !== null && kit !== null) out.set(slot.exerciseId, { value: t.load, unit: kit.unit, reps: t.reps });
    }
    return out;
  }

  /** The block's compact summary (Your data): its facts and what the plan contained. */
  async function summaryOf(block: TrainingBlock, facts: BlockReviewFacts, feel: BlockFeel | null): Promise<BlockSummary> {
    const plans = await Promise.all(block.planIds.map((id) => repos().planDrafts.get(id).catch(() => null)));
    const plan = [...plans].reverse().find((p) => p !== null) ?? null;
    const version = plan === null ? undefined : (plan.versions.find((v) => v.n === plan.currentVersion) ?? plan.versions.find((v) => v.n === plan.applied?.versionN));
    const a = version?.builder?.answers ?? null;
    const days = [...(version?.days ?? [])].sort((x, y) => x.index - y.index).map((d) => ({ name: d.name, exerciseIds: [...d.plan.slots].sort((x, y) => x.order - y.order).map((x) => x.exerciseId) }));
    return blockSummaryOf(facts, { takenAtUtc: deps.now().utc, goal: block.goal, focus: a?.focus ?? null, effort: a?.effort ?? null, deloadWeeks: a === null ? [] : pbDeloadWeeks(a), days, n: block.n, ...(feel === null ? {} : { feel }) });
  }

  async function stateOf(ownerId: string, block: TrainingBlock, tz: string): Promise<TrainingReview | null> {
    return repos()
      .reviews.current(ownerId, subjectOf(block, tz))
      .catch(() => null);
  }

  /**
   * The next block under the built-in rule: the builder's own build from the finished block's answers, each main lift's
   * week-1 top set against where he finished. Null: no builder answers (a coach plan) or the build is empty.
   */
  async function nextRows(block: TrainingBlock, facts: BlockReviewFacts): Promise<{ weeks: number; rows: NextBlockRow[]; changes: NextBlockChange[] } | null> {
    const last = block.planIds[block.planIds.length - 1];
    if (last === undefined || block.answers === null) return null;
    const s = await deps.planBuilder.open({ fromPlanId: last }).catch(() => null);
    if (s === null) return null;
    const { plan: built, made, left } = s.carry(s.answers);
    const catalogue = new Map(deps.catalogueExercises().map((e) => [e.id, e.name] as const));
    for (const e of await repos().exercises.list().catch(() => [] as Exercise[])) catalogue.set(e.id, e.name);
    const named = (id: string): string => catalogue.get(id) ?? 'Exercise';
    const changes = [...made.map((c) => nextBlockChange(c, null, named)), ...left.flatMap((c) => (c.why === 'gone' ? [] : [nextBlockChange(c, NEXT_BLOCK_LEFT[c.why], named)]))];
    const rows: NextBlockRow[] = [];
    for (const day of built.days) {
      const main = day.exercises.find((e) => e.role === 'main' && e.main !== null && e.main.top !== null);
      if (main?.main?.top == null) continue;
      const id = pbExerciseId(main);
      if (rows.some((r) => r.exerciseId === id)) continue;
      const from = facts.lifts.find((l) => l.exerciseId === id)?.endLoad ?? null;
      const unit = main.load.kind === 'kg' ? main.load.unit : s.unit;
      const fromValue = from !== null && from.unit === unit ? from.value : null;
      // (9 Dec) The reason `to` can read below `fromValue`: the finishing top set's own reps (the builder's own
      // basis, `main.main.start.from`), or a stale/estimated start's step lighter (D6) — never a generic disclaimer.
      const fromReps = main.main.start?.from?.reps ?? null;
      const reason = nextBlockRowReason({ from: fromValue, to: main.main.top, fromReps, toReps: main.main.reps, light: main.main.light, estimate: main.main.estimate });
      rows.push({ exerciseId: id, name: s.nameOf(main.key), from: fromValue, to: main.main.top, unit, ...(reason === null ? {} : { reason }) });
    }
    return rows.length === 0 ? null : { weeks: s.answers.weeks, rows, changes };
  }

  async function build(ref: BlockRecapRef): Promise<{ ok: true; recap: BlockRecap; block: TrainingBlock; p: UserProfile; review: TrainingReview | null } | { ok: false; reason: 'missing'; message: string }> {
    const r = await deps.blocks.raw();
    if (r === null) return { ok: false, reason: 'missing', message: BLOCK_REVIEW_SERVICE_COPY.missing };
    const block = blockOfRef(r.blocks, ref);
    if (block === null) return { ok: false, reason: 'missing', message: BLOCK_REVIEW_SERVICE_COPY.missing };
    const { p } = r;
    const from = toIso(Math.min(toMs(block.startedAtUtc), toMs(block.week.mondays[0] ?? block.startedAtUtc)) - 7 * 86_400_000);
    const to = block.endedAtUtc ?? toIso(toMs(deps.now().utc) + 86_400_000);
    const workouts = await repos()
      .sessions.listFinishedBetween(p.id, from, to)
      .catch(() => []);
    const normal = workouts.filter((w) => w.session.deload === undefined);
    const targets = new Map<string, { hit: number; of: number }>();
    for (const id of block.mainLiftIds) {
      const h = exerciseTargetHistory(normal, id, 200);
      const judged = h.rows.filter((x) => x.verdict !== null);
      targets.set(id, { hit: judged.filter((x) => x.verdict !== 'short').length, of: judged.length });
    }
    const feels = new Map(workouts.flatMap((w) => (w.session.feel?.value == null ? [] : [[w.session.id, w.session.feel.value] as const])));
    // The goal the set ranges read: the training profile's, else the block's own focus; none: no ranges (never invented).
    const training = await repos().trainingProfiles.get(p.id).catch(() => null);
    const lastPlan = [...(await Promise.all(block.planIds.map((id) => repos().planDrafts.get(id).catch(() => null))))].reverse().find((x) => x !== null) ?? null;
    const focus = lastPlan === null ? null : (lastPlan.versions.find((v) => v.n === lastPlan.currentVersion) ?? lastPlan.versions.find((v) => v.n === lastPlan.applied?.versionN))?.builder?.answers.focus ?? null;
    const goal: VolumeGoal | null = training?.goal ?? (focus === null ? null : volumeGoalOfFocus(focus));
    const lastAnswers = lastPlan === null ? null : ((lastPlan.versions.find((v) => v.n === lastPlan.currentVersion) ?? lastPlan.versions.find((v) => v.n === lastPlan.applied?.versionN))?.builder?.answers ?? null);
    const catalogue = new Map(deps.catalogueExercises().map((e) => [e.id, e] as const));
    const facts = blockReviewFacts({ block, sessions: r.sessions, nameOf: r.nameOf, tz: p.timezone, planned: await plannedTops(p.id, block), targets, workoutFeels: feels, infoOf: (id) => catalogue.get(id) ?? null, goal, priorities: priorityGroupsOf(lastAnswers?.priorities ?? []) });
    const review = await stateOf(p.id, block, p.timezone);
    const state: BlockReviewState = review?.blockReview ?? {};
    const waiting = block.current && block.week.done;
    let next: BlockRecapNext | null = null;
    const made = state.next?.planId === undefined ? null : await repos().planDrafts.get(state.next.planId).catch(() => null);
    if (state.next !== undefined && state.next.status !== 'undone') {
      next = { text: '', rows: [], status: state.next.status, made: made === null || state.next.status !== 'applied' ? null : { planId: made.id, version: made.version } };
    }
    // (22 Dec, coach-review §3) `Not yet` keeps the list and its `Start next block`.
    if (waiting && state.next?.status !== 'applied') {
      const n = await nextRows(block, facts);
      const skipped = state.next?.status === 'skipped';
      next = n === null ? null : { text: skipped ? BLOCK_REVIEW_COPY.skipped : nextBlockText(n.weeks, n.rows), rows: n.rows, changes: n.changes, status: skipped ? 'skipped' : 'open', made: null };
    } else if (next !== null && state.next?.status === 'applied') {
      next = { ...next, text: BLOCK_REVIEW_COPY.applied };
    } else if (next !== null) {
      next = { ...next, text: BLOCK_REVIEW_COPY.skipped };
    }
    const planId = block.planIds[block.planIds.length - 1] ?? block.key;
    return { ok: true, block, p, review, recap: { blockKey: block.key, waiting, facts, insight: reviewInsight(facts.insight, { endedAtWeek: facts.partial ? facts.weeksDone : null }), ...(training?.about.gender === undefined ? {} : { gender: training.about.gender }), feel: state.feel ?? null, planId, next } };
  }

  /** One versioned write of the block's review row: create it (version 1) or update it at the version read (rule 5). */
  async function write(ref: BlockRecapRef, opId: string, change: (s: BlockReviewState, at: ZonedTimestamp, waiting: boolean) => BlockReviewState | null): Promise<BlockRecapOutcome> {
    const first = await build(ref).catch(() => null);
    if (first === null) return { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed };
    if (!first.ok) return first;
    const { block, p } = first;
    const at = deps.now();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const current = await stateOf(p.id, block, p.timezone);
      if (current?.opIds.includes(opId) === true) return build(ref);
      const next = change(current?.blockReview ?? {}, at, first.recap.waiting);
      if (next === null) return { ok: false, reason: 'stale', message: BLOCK_REVIEW_SERVICE_COPY.stale };
      const subject = subjectOf(block, p.timezone);
      const w =
        current === null
          ? await repos()
              .reviews.record(p.id, { id: reviewId(p.id, block), ownerId: p.id, version: 1, createdAtUtc: at.utc, updatedAtUtc: at.utc, subject, inputsHash: 'block-review-v1', facts: [], coach: { status: 'not_connected' }, status: 'current', supersededById: null, opIds: [opId], createdAt: at, blockReview: next })
              .catch(() => null)
          : await repos()
              .reviews.update(p.id, { ...current, version: current.version + 1, updatedAtUtc: at.utc, opIds: [...current.opIds, opId].slice(-20), blockReview: next }, current.version, opId)
              .catch(() => null);
      if (w === null) return { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed };
      // `unchanged`: another write made the row first; read it again and write at its version.
      if (w.status === 'written' || w.status === 'replayed') {
        const done = await build(ref).catch(() => null);
        return done === null ? { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed } : done;
      }
      if (w.status === 'invalid') return { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed };
    }
    return { ok: false, reason: 'stale', message: BLOCK_REVIEW_SERVICE_COPY.stale };
  }

  return {
    /** The recap of a block (facts always; the proposal while the block is the plan in use and over). Local reads only. */
    async recap(ref: BlockRecapRef): Promise<BlockRecap | null> {
      const r = await build(ref);
      if (!r.ok) return null;
      // Once the block is over (done, ended or replaced) its summary is kept with the review row: the same op every time,
      // so a retry or a second open writes nothing new. A running block has none yet.
      if ((r.block.week.done || !r.block.current) && r.review?.blockReview?.summary === undefined) {
        const summary = await summaryOf(r.block, r.recap.facts, r.recap.feel).catch(() => null);
        if (summary !== null) {
          const w = await write({ blockKey: r.block.key }, `block-summary:${r.block.key}`, (st) => (st.summary === undefined ? { ...st, summary } : st)).catch(() => null);
          if (w?.ok === true) return w.recap;
        }
      }
      return r.recap;
    },

    /** The stored summaries of every block (Your data), for the builder and a later coach read; newest first. */
    async summaries(limit = 3): Promise<BlockSummary[]> {
      const p = await deps.profile();
      if (p === null) return [];
      const all = (await repos().reviews.listCurrent(p.id, 'block', 200).catch(() => [])).flatMap((x) => (x.blockReview?.summary === undefined ? [] : [x.blockReview.summary]));
      return recentBlockSummaries(all, limit);
    },

    /** `How did it feel?`: one tap, optional; null clears it. Versioned, idempotent on `opId`. */
    setFeel(ref: BlockRecapRef, feel: BlockFeel | null, opId: string): Promise<BlockRecapOutcome> {
      return write(ref, opId, (s) => {
        const rest = { ...s };
        delete rest.feel;
        const sum = rest.summary === undefined ? {} : { summary: { ...rest.summary, ...(feel === null ? {} : { feel }) } };
        if (feel === null && rest.summary !== undefined) delete (sum as { summary: { feel?: unknown } }).summary.feel;
        return feel === null ? { ...rest, ...sum } : { ...rest, ...sum, feel };
      });
    },

    /**
     * (22 Dec, coach-review §5) A review's change Ben applied once the plan was over: it waits here for the next block,
     * and the finished plan stays as it is. Refused once that block has started (rule 5).
     */
    carry(ref: BlockRecapRef, req: { actionId: string; change: WorkoutReviewChange }, opId: string): Promise<BlockRecapOutcome> {
      return write(ref, opId, (s, at, waiting) =>
        !waiting || s.next?.status === 'applied' || s.carried?.some((c) => c.actionId === req.actionId) === true ? null : { ...s, carried: [...(s.carried ?? []), { ...req, status: 'applied' as const, atUtc: at.utc }].slice(-40) },
      );
    },

    /** Its Undo's mark (after the next block started, that block is put right first). */
    uncarry(ref: BlockRecapRef, actionId: string, opId: string): Promise<BlockRecapOutcome> {
      return write(ref, opId, (s) => (s.carried?.some((c) => c.actionId === actionId && c.status === 'applied') === true ? { ...s, carried: s.carried.map((c) => (c.actionId === actionId ? { ...c, status: 'undone' as const } : c)) } : null));
    },

    /** `Skip` on the next-block proposal (`Start next block` still opens the builder). */
    skipNext(ref: BlockRecapRef, opId: string): Promise<BlockRecapOutcome> {
      return write(ref, opId, (s, at) => (nextBlockOpen(s.next?.status) ? { ...s, next: { status: 'skipped', opId, atUtc: at.utc } } : null));
    },

    /**
     * `Start next block` (and the old `Apply`), also after `Not yet`: the builder's own `Start next block` path with the same answers. Refused as
     * stale when the plan in use isn't the finished block's any more, or the proposal was already answered (rule 5).
     */
    async applyNext(ref: BlockRecapRef, opId: string): Promise<BlockRecapOutcome> {
      const first = await build(ref).catch(() => null);
      if (first === null) return { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed };
      if (!first.ok) return first;
      const { block, p, review } = first;
      // A retried tap (force-close after Apply, before the mark): the same op, the same result.
      if (review?.blockReview?.next?.opId === opId) return { ok: true, recap: first.recap };
      if (!first.recap.waiting || review?.blockReview?.next?.status === 'applied') return { ok: false, reason: 'stale', message: BLOCK_REVIEW_SERVICE_COPY.stale };
      const inUse = await repos().planDrafts.applied(p.id).catch(() => null);
      if (inUse === null || !block.planIds.includes(inUse.id)) return { ok: false, reason: 'stale', message: BLOCK_REVIEW_SERVICE_COPY.stale };
      const s = await deps.planBuilder.open({ fromPlanId: first.recap.planId }).catch(() => null);
      if (s === null) return { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed };
      const saved = await deps.planBuilder.save(s, s.answers, null, `${opId}:save`);
      if (!saved.ok) return { ok: false, reason: saved.reason === 'stale' ? 'stale' : 'failed', message: saved.reason === 'stale' ? BLOCK_REVIEW_SERVICE_COPY.stale : BLOCK_REVIEW_SERVICE_COPY.failed };
      const applied = await deps.planBuilder.apply({ planId: saved.planId, versionN: saved.versionN, expectedVersion: saved.version, opId: `${opId}:apply` });
      if (!applied.ok) return { ok: false, reason: applied.reason === 'stale' || applied.reason === 'changed_since' ? 'stale' : 'failed', message: applied.reason === 'stale' || applied.reason === 'changed_since' ? BLOCK_REVIEW_SERVICE_COPY.stale : BLOCK_REVIEW_SERVICE_COPY.failed };
      // The block just ended with the Apply: mark on its own row by key.
      return write({ blockKey: block.key }, opId, (st, at) => ({ ...st, next: { status: 'applied', planId: applied.plan.id, opId, atUtc: at.utc } }));
    },

    /**
     * `Undo`: after Apply, the plan's own Undo (the setup before it back); after Skip (nothing was ever applied), just
     * reopens the proposal. Either way the block's review is left open again (8 Dec: so a Skip is never a dead end —
     * findable and reversible from the block's own review, reached from Today, Library › Plan or Progress › All blocks).
     */
    async undoNext(ref: BlockRecapRef, opId: string): Promise<BlockRecapOutcome> {
      const first = await build(ref).catch(() => null);
      if (first === null) return { ok: false, reason: 'failed', message: BLOCK_REVIEW_SERVICE_COPY.failed };
      if (!first.ok) return first;
      // A retried tap (force-close, or this Undo already ran): the same op, the same result, read fresh.
      if (first.review?.blockReview?.next?.opId === opId) return build(ref);
      const next = first.recap.next;
      if (next === null) return { ok: false, reason: 'stale', message: BLOCK_REVIEW_SERVICE_COPY.stale };
      if (next.status === 'skipped') {
        return write({ blockKey: first.block.key }, opId, (st) => (st.next?.status === 'skipped' ? { ...st, next: { status: 'undone', opId, atUtc: deps.now().utc } } : null));
      }
      const made = next.made ?? null;
      if (made === null) return { ok: false, reason: 'stale', message: BLOCK_REVIEW_SERVICE_COPY.stale };
      const u = await deps.planBuilder.undo({ planId: made.planId, expectedVersion: made.version, opId: `${opId}:undo` });
      if (!u.ok) return { ok: false, reason: u.reason === 'stale' || u.reason === 'changed_since' || u.reason === 'closed' ? 'stale' : 'failed', message: u.reason === 'failed' ? BLOCK_REVIEW_SERVICE_COPY.failed : BLOCK_REVIEW_SERVICE_COPY.stale };
      return write({ blockKey: first.block.key }, opId, (st, at) => ({ ...st, next: { status: 'undone', opId, atUtc: at.utc } }));
    },
  };
}

export type BlockReviewService = ReturnType<typeof createBlockReviewService>;
export type { BlockReviewFacts };
