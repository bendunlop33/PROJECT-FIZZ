import { z } from 'zod';
import { IdSchema, LoadSchema, MassSchema, OperationIdSchema, RecordMetaSchema, RpeSchema, UtcTimestampSchema, ZonedTimestampSchema } from './common';
import { LocalDateSchema } from './import';
import { MUSCLE_GROUPS } from './muscle-groups';
import { SplitDayIdSchema } from './routine';
import { TrainingReviewChangeSchema, WorkoutReviewChangeSchema } from './builder-coach';

/**
 * Reviews (workout-builder v3 §2.9, §6, §6.1, §6.2; Ben, 20 Oct). Your data
 * (rule 10), stored as their own records. **Facts are separate from coach
 * text**: `facts` are written by code from stored records only (rule 6: no
 * invented signals; an est. max is always flagged `estimate`); `coach` holds
 * what the coach said after the claim check, or why there is none (rule 1:
 * `offline`, `not_connected`, never a canned reply). Proposals a review
 * makes live in `coach_actions` and are referenced by ID.
 *
 * A review re-runs only when its inputs change (`inputsHash`): the new one
 * supersedes the old in one write; one `current` review per subject.
 */

export const ReviewKindSchema = z.enum(['pre_session', 'session', 'post_session', 'weekly', 'block', 'training']);
export type ReviewKind = z.infer<typeof ReviewKindSchema>;

/** What a review is about. */
export const ReviewSubjectSchema = z.discriminatedUnion('kind', [
  /** Daily, opening Today (§6.1): readiness for the day's session. */
  z.object({ kind: z.literal('pre_session'), localDate: LocalDateSchema, splitDayId: SplitDayIdSchema.nullable(), draftId: IdSchema.nullable() }),
  /** `Coach review` on Your workout, before Start (§2.9): one builder draft version. */
  z.object({ kind: z.literal('session'), draftId: IdSchema, draftVersion: z.int().min(1) }),
  /** After Finish (Summary). */
  z.object({ kind: z.literal('post_session'), sessionId: IdSchema }),
  /** End of the plan week. */
  z.object({ kind: z.literal('weekly'), weekMonday: LocalDateSchema }),
  /** End of a training block (once blocks exist). */
  z.object({ kind: z.literal('block'), planId: IdSchema, blockId: z.string().min(1).max(64).nullable(), fromDate: LocalDateSchema, toDate: LocalDateSchema }),
  /**
   * (Ben, 21–22 Dec; build-22dec S4) The one Training review: the week it was made for, over the plan's block or, with
   * no plan, the last weeks. `end`: the review at the end of a block.
   */
  z.object({ kind: z.literal('training'), weekMonday: LocalDateSchema, scope: z.enum(['block', 'recent']), planId: IdSchema.nullable(), end: z.boolean() }),
]);
export type ReviewSubject = z.infer<typeof ReviewSubjectSchema>;

/** The subject's key (`reviews.subject_key`): one `current` review per (owner, kind, key). */
export function reviewSubjectKey(s: ReviewSubject): string {
  switch (s.kind) {
    case 'pre_session':
      return s.localDate;
    case 'session':
      return s.draftId;
    case 'post_session':
      return s.sessionId;
    case 'weekly':
      return s.weekMonday;
    case 'block':
      return `${s.planId}|${s.blockId ?? '-'}|${s.fromDate}`;
    case 'training':
      return `${s.weekMonday}|${s.scope}|${s.planId ?? '-'}${s.end ? '|end' : ''}`;
  }
}

const MuscleGroupSchema = z.enum(MUSCLE_GROUPS);
const RangeSchema = z.object({ min: z.int().min(0).max(200), max: z.int().min(0).max(200) }).refine((r) => r.min <= r.max, { message: 'min must be <= max' });

/** The Plan section's lines (§2.9). `actual` / `planned` are counts or minutes as the line says. */
export const ReviewPlanLineSchema = z.enum(['is_next', 'minutes', 'main_lift', 'planned_exercises', 'working_sets']);

/**
 * One fact, from code only, each pointing at stored records. Dated values are
 * actuals; `target` values are targets. No scores (rule 6).
 */
export const ReviewFactSchema = z.discriminatedUnion('kind', [
  /** Working sets per group, vs the plan's and (weekly) the goal range. */
  z.object({ kind: z.literal('group_sets'), group: MuscleGroupSchema, sets: z.int().min(0).max(500), planned: z.int().min(0).max(500).nullable(), range: RangeSchema.nullable() }),
  z.object({ kind: z.literal('sessions_vs_plan'), done: z.int().min(0).max(50), planned: z.int().min(0).max(50) }),
  z.object({ kind: z.literal('plan_line'), line: ReviewPlanLineSchema, ok: z.boolean(), actual: z.number().min(0).max(1000).nullable(), planned: z.number().min(0).max(1000).nullable(), exerciseIds: z.array(IdSchema).max(10) }),
  /**
   * A lift's recent best sets (actuals), oldest first, with the target where one is set. (Weekly, §6.2)
   * `metric`: what the line plots: `e1rm` (each point's `estimate`, always labelled an estimate),
   * `best_set` (the load), or `reps` (bodyweight). `lowerIsBetter`: an assisted lift (less assistance is
   * stronger). `was`: what Ben had when he set the target. Absent on session reviews.
   */
  z.object({
    kind: z.literal('lift_trend'),
    exerciseId: IdSchema,
    points: z.array(z.object({ sessionId: IdSchema, localDate: LocalDateSchema, load: LoadSchema.nullable(), reps: z.int().min(0).max(1000), estimate: z.number().min(0).max(5000).optional() })).max(12),
    target: LoadSchema.nullable(),
    metric: z.enum(['e1rm', 'best_set', 'reps']).optional(),
    lowerIsBetter: z.boolean().optional(),
    targetReps: z.int().min(1).max(100).nullable().optional(),
    was: z.object({ value: z.number().min(0).max(5000), isEstimate: z.boolean() }).nullable().optional(),
  }),
  /** An estimated max: always labelled an estimate (rule 6). */
  z.object({ kind: z.literal('est_max'), exerciseId: IdSchema, value: MassSchema, estimate: z.literal(true) }),
  /** `targetRpe`: the sessions' own target; null when none was logged (never assumed, rule 6; review b3-coach S4). */
  z.object({ kind: z.literal('rpe_drift'), exerciseId: IdSchema.nullable(), sessions: z.int().min(1).max(20), meanRpe: z.number().min(1).max(10), targetRpe: RpeSchema.nullable() }),
  z.object({ kind: z.literal('rep_miss'), exerciseId: IdSchema, sessionId: IdSchema, targetReps: z.int().min(0).max(1000), reps: z.int().min(0).max(1000) }),
  z.object({ kind: z.literal('stalled_lift'), exerciseId: IdSchema, sessions: z.int().min(1).max(20) }),
  z.object({ kind: z.literal('check_in'), checkInId: IdSchema }),
  z.object({ kind: z.literal('activity'), activityId: IdSchema }),
  z.object({ kind: z.literal('pain_flag'), painFlagId: IdSchema, exerciseId: IdSchema.nullable() }),
  /**
   * (Weekly, §6.2 Goal, Ben 21 Oct) One plan week's consistency: plan days done vs planned (null: no plan
   * in use and no days-a-week aim that week), workouts and runs logged. Counts only, never a score.
   */
  z.object({ kind: z.literal('week_sessions'), weekMonday: LocalDateSchema, done: z.int().min(0).max(50), planned: z.int().min(0).max(50).nullable(), workouts: z.int().min(0).max(50), runs: z.int().min(0).max(50) }),
  /** (Weekly) This week's day dots: a plan day (or a workout with no plan) and whether it was done. Missed days are named, not scored. */
  z.object({ kind: z.literal('week_day'), name: z.string().trim().min(1).max(60), done: z.boolean(), localDate: LocalDateSchema.nullable() }),
  /** (Weekly) Runs Ben logged (only his own activities, rule 6); distance only when every run had one. */
  z.object({ kind: z.literal('runs'), count: z.int().min(0).max(50), distanceM: z.number().min(0).max(5_000_000).nullable() }),
  /**
   * (Weekly; Ben, 27 Oct) Other activity done in the week, one per group: Ben's own and what was read from Apple
   * Health (a linked watch workout is the workout, never one of these). Totals only when every one gave the value.
   */
  z.object({
    kind: z.literal('activity_group'),
    group: z.enum(['run', 'ride', 'swim', 'walk', 'cardio', 'sport', 'strength', 'other']),
    count: z.int().min(1).max(50),
    durationS: z.int().min(0).max(7 * 86_400).nullable(),
    distanceM: z.number().min(0).max(5_000_000).nullable(),
    fromHealth: z.boolean(),
  }),
  /**
   * (Weekly; Ben, 27 Oct) Sleep and resting heart rate from Apple Health, raw: the week's average minutes asleep over
   * the nights recorded, and its first and last resting heart rate. Source names are data (rule 8). No score (rule 6).
   */
  z.object({
    kind: z.literal('health_week'),
    sleep: z.object({ avgMin: z.int().min(0).max(1440), nights: z.int().min(1).max(7) }).nullable(),
    restingHr: z.object({ start: z.object({ localDate: LocalDateSchema, bpm: z.int().min(20).max(250) }), end: z.object({ localDate: LocalDateSchema, bpm: z.int().min(20).max(250) }) }).nullable(),
    sources: z.array(z.string().trim().min(1).max(40)).max(4),
  }),
  /** (Weekly) `How did it feel?` taps on this week's Summaries (Ben's own words, never inferred). */
  z.object({ kind: z.literal('feel'), easy: z.int().min(0).max(50), good: z.int().min(0).max(50), hard: z.int().min(0).max(50) }),
  /**
   * (Weekly, §6.1 feedback loop) The same edit repeated on a plan-day template: the last `sessions`
   * workouts from it all did `toSets` working sets of the exercise against the template's `fromSets`.
   */
  z.object({ kind: z.literal('template_edit'), routineId: IdSchema, exerciseId: IdSchema, sessions: z.int().min(2).max(20), fromSets: z.int().min(0).max(30), toSets: z.int().min(0).max(30) }),
  /**
   * (Weekly) The week's status as code worked it out, read back as stored (review b3-wave3-truth B4):
   * `complete` false for a review made before the week ended (Sunday evening), so nothing is missed yet;
   * `basis` what `planned` counts (plan days, the days-a-week aim, or nothing). `missed` is planned − done
   * once the week is over, never more; `missedNames` only when no day of the week was paused (plan days
   * aren't dated, pauses are, so with a pause which day was missed can't be said), at most `missed` of them.
   */
  z.object({ kind: z.literal('week_status'), complete: z.boolean(), basis: z.enum(['plan', 'aim', 'none']), missed: z.int().min(0).max(50), missedNames: z.array(z.string().trim().min(1).max(60)).max(7) }),
]);
export type ReviewFact = z.infer<typeof ReviewFactSchema>;

/**
 * The coach's part, kept apart from the facts. `reviewed`: the verdict and
 * lines shown after the claim check (`numbersChecked`: their numbers were
 * checked against the facts), and the proposals/notes it made (coach
 * actions). Otherwise why there's none: the code draft still stands.
 */
export const ReviewCoachSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('reviewed'),
    verdict: z.string().trim().min(1).max(200).nullable(),
    lines: z.array(z.string().trim().min(1).max(300)).max(10),
    actionIds: z.array(IdSchema).max(20),
    numbersChecked: z.boolean(),
  }),
  /** Silent by choice (pre-session with no clear signal, §6.1). */
  z.object({ status: z.literal('silent') }),
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('offline') }),
  z.object({ status: z.literal('not_connected') }),
  /** `atUtc`: when the call failed; the same inputs aren't asked again for a while (review b3-wave3-truth S4). */
  z.object({ status: z.literal('failed'), atUtc: UtcTimestampSchema.optional() }),
]);
export type ReviewCoach = z.infer<typeof ReviewCoachSchema>;

/**
 * Whether the coach's part is settled: `reviewed`, or `silent` by choice. Any other status (`pending`,
 * `offline`, `not_connected`, `failed`) is worth a retry when the coach is reachable (review b3-data S5).
 */
export function reviewCoachSettled(c: ReviewCoach): boolean {
  return c.status === 'reviewed' || c.status === 'silent';
}

export const REVIEW_LIMITS = { maxFacts: 60, maxOpIds: 20, inputsHashMax: 128, maxProposals: 4 } as const;

/**
 * (Weekly, §6.1, §6.2) A plan tweak: code's own (a repeated edit, `source: 'code'`) or the coach's, checked
 * by code. Only a working-set count on one exercise of a plan-day template (no loads, so nothing to snap;
 * rule 4 is untouched). Progress v3 (rule 3), narrowed by Ben's D2 (23 Oct): applied by the review itself only
 * when it is the coach's and CA8-small (one set fewer, with its reason, on a lift the week doesn't flag as
 * stalled; `autoApplicable` in `@fizz/domain`), else an offer (Apply / Skip). Code's own is always an offer: a
 * repeated edit is Ben's own structure, kept only by his Apply (D1; review v5offers B1). Written through the routine's versioned
 * write with an `update_routine` record
 * (`actionId`: Undo reverses that exercise's count); refused once that exercise's working sets are no
 * longer `fromSets` (rule 5). `expectedVersion`: the template's version the review saw (provenance).
 */
export const ReviewProposalSchema = z.object({
  id: z.string().min(1).max(128),
  source: z.enum(['code', 'coach']),
  change: z.object({
    kind: z.literal('template_sets'),
    routineId: IdSchema,
    routineName: z.string().min(1).max(120),
    expectedVersion: z.int().min(1),
    exerciseId: IdSchema,
    exerciseName: z.string().min(1).max(120),
    fromSets: z.int().min(0).max(30),
    toSets: z.int().min(1).max(30),
  }),
  /** Why, in words already checked by the claim check (null: none shown). */
  reason: z.string().trim().min(1).max(300).nullable(),
  status: z.enum(['open', 'applied', 'skipped', 'undone', 'stale']),
  /** The `update_routine` record Apply wrote (Undo's target). */
  actionId: IdSchema.nullable(),
  /** (Review build-b-21oct S3) Refused because the movement has an active pain flag (rule 9), not because the plan moved. */
  held: z.literal('pain').optional(),
  /**
   * (D2; review v5offers 4) An offer: it waited for Ben's Apply under the facts it was made with. Set when a review
   * stores it and kept on every re-run, so a change Ben was shown with Apply / Skip never applies itself later
   * because a newer week's facts would call it small. Absent: classified from its own review's facts.
   */
  offer: z.literal(true).optional(),
});
export type ReviewProposal = z.infer<typeof ReviewProposalSchema>;

/**
 * (Ben, 7 Dec; training-blocks.md §2.5, stage 1) A block review's own state, Your data. The facts are never stored:
 * they are worked out from the stored workouts and plan documents each time, so the recap stays readable after End,
 * Replace, Undo or a restore. Only Ben's `How did it feel?` tap and what he did with the next-block proposal are kept.
 */
const SummarySetSchema = z.object({ value: z.number().min(0).max(2000), unit: z.enum(['kg', 'lb']), reps: z.int().min(0).max(200) });

/**
 * (Ben, 7 Dec: previous plans should help design the next) A compact, structured snapshot of a finished or ended block,
 * taken once when its recap is first read and kept as Your data. Numbers and ids only, no prose, so the built-in
 * builder or a later coach read can use it deterministically. `v`: its shape's version.
 */
export const BlockSummarySchema = z.object({
  v: z.literal(1),
  /** Block number (1 = the oldest) at the time. */
  n: z.int().min(1).max(999),
  takenAtUtc: UtcTimestampSchema,
  goal: z.string().max(60),
  effort: z.enum(['maintain', 'standard', 'push']).nullable(),
  weeks: z.object({ planned: z.int().min(1).max(60).nullable(), done: z.int().min(0).max(60) }),
  /** The block stopped before its last week (End or Replace). */
  endedEarly: z.boolean(),
  deloadWeeks: z.array(z.int().min(1).max(60)).max(20),
  sessions: z.object({ done: z.int().min(0).max(2000), aim: z.int().min(0).max(2000).nullable() }),
  /** What the plan contained: each day's exercise ids, in order. */
  days: z.array(z.object({ name: z.string().max(60), exerciseIds: z.array(z.string().max(128)).max(30) })).max(14),
  lifts: z
    .array(
      z.object({
        exerciseId: z.string().max(128),
        planned: SummarySetSchema.nullable(),
        done: SummarySetSchema.nullable(),
        /** Est. 1RM (always an estimate, rule 6) at the block's start and end, in the lift's unit. */
        e1rm: z.object({ start: z.number().min(0).max(5000), end: z.number().min(0).max(5000) }).nullable(),
        targets: z.object({ hit: z.int().min(0).max(1000), of: z.int().min(0).max(1000) }).nullable(),
        stalled: z.boolean(),
      }),
    )
    .max(14),
  /** Direct sets a week against the goal's range: `low` under it, `high` over the flag ceiling, else `in`; null: no goal range. */
  muscles: z.array(z.object({ group: z.string().max(30), perWeek: z.number().min(0).max(200), status: z.enum(['low', 'in', 'high']).nullable() })).max(12),
  /** Ben's feel tap at the time of the snapshot; the live tap is `BlockReviewState.feel`. */
  feel: z.enum(['easy', 'right', 'hard']).optional(),
});
export type BlockSummary = z.infer<typeof BlockSummarySchema>;

export const BlockReviewStateSchema = z.object({
  /** (7 Dec) The structured snapshot of the block (see `BlockSummarySchema`). Absent: not taken yet. */
  summary: BlockSummarySchema.optional(),
  /** `Too easy` / `About right` / `Too hard`; absent: not answered. */
  feel: z.enum(['easy', 'right', 'hard']).optional(),
  /** The next-block proposal (built-in rule): what Ben did. Absent: still open. `planId`: the plan Apply made. */
  next: z.object({ status: z.enum(['applied', 'skipped', 'undone']), planId: IdSchema.optional(), opId: OperationIdSchema, atUtc: UtcTimestampSchema }).optional(),
  /** (22 Dec, coach-review §5) Changes Ben applied once this block was over: they wait here for the next one. This plan is never changed. */
  carried: z.array(z.object({ actionId: IdSchema, change: WorkoutReviewChangeSchema, status: z.enum(['applied', 'undone']), atUtc: UtcTimestampSchema })).max(40).optional(),
});
export type BlockReviewState = z.infer<typeof BlockReviewStateSchema>;

/** What Ben did with a change a review suggested. `stale`: refused because the plan moved since (rule 5). */
const ReviewAnswerSchema = z.enum(['open', 'applied', 'skipped', 'undone', 'stale']);
export type ReviewAnswer = z.infer<typeof ReviewAnswerSchema>;
const shortLine = (max: number) => z.string().trim().min(1).max(max);
/** The longest coach text a review keeps (`ReviewCoachSchema` holds the same: verdict 200, lines 300). */
export const REVIEW_TEXT_MAX = { headline: 140, lead: 300, why: 280, question: 160, reply: 32, statement: 100, line: 180, more: 800 } as const;

/** One suggested change: code's title, the coach's checked reason, the log lines behind it, and its saved proposal. */
const suggested = <T extends z.ZodType>(change: T) =>
  z.object({
    id: z.string().min(1).max(128),
    change,
    title: shortLine(120),
    why: shortLine(300),
    /** Behind `Why?`: code's lines from the log. */
    evidence: z.array(shortLine(240)).max(6),
    /** (22 Dec) Where it lands: `Push A, every week`, `Next block`. Absent: made before this. */
    lands: shortLine(80).optional(),
    /** The proposal's `coach_actions` record; null for `draft_plan`, which opens the plan builder. */
    actionId: IdSchema.nullable(),
    status: ReviewAnswerSchema,
    /** (22 Dec) When Ben answered it. Absent: still open, or answered before this. */
    answeredAtUtc: UtcTimestampSchema.optional(),
    /** `draft_plan` only: his goal, days a week, gym and last plan when it was offered. A skipped one stays quiet while they hold. */
    about: z.string().min(1).max(400).optional(),
  });

/** (S3) Two or more single sessions of one lift, set by set, at the same load. */
export const ReviewCompareSchema = z.object({
  exerciseId: IdSchema,
  name: shortLine(120),
  /** `reps` or `seconds`. */
  unit: z.enum(['reps', 's']),
  /** `30 kg each`; null: no load. */
  loadText: z.string().max(40).nullable(),
  rows: z.array(z.object({ date: LocalDateSchema, today: z.boolean(), position: z.int().min(1).max(200), values: z.array(z.int().min(0).max(100_000)).min(1).max(30) })).min(2).max(3),
  tone: z.enum(['up', 'down', 'even']),
});
export type ReviewCompare = z.infer<typeof ReviewCompareSchema>;

/** (22 Dec, coach-review §1) What every point of a review has: the coach's checked words; `changeId`: its change, if any. */
const pointWords = {
  id: z.string().min(1).max(128),
  statement: shortLine(REVIEW_TEXT_MAX.statement),
  line: shortLine(REVIEW_TEXT_MAX.line).nullable(),
  /** The longer reasoning, once opened. */
  more: shortLine(REVIEW_TEXT_MAX.more).nullable(),
  changeId: z.string().min(1).max(128).nullable(),
};

const barValue = z.object({ value: z.number().min(0).max(100_000), text: shortLine(60) });
/** Drawn by code from the log: the best set beside last time's, or the sets one by one. */
export const WorkoutPictureSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('last_today'), exerciseId: IdSchema, name: shortLine(120), date: LocalDateSchema, before: barValue, now: barValue }),
  z.object({ kind: z.literal('sets'), compare: ReviewCompareSchema }),
]);
export type WorkoutPicture = z.infer<typeof WorkoutPictureSchema>;

/** Drawn from the review's own figures: a lift's line, the muscles that are short, the sessions done. */
export const TrainingPictureSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('lift'), exerciseId: IdSchema }),
  z.object({ kind: z.literal('muscles'), groups: z.array(MuscleGroupSchema).min(1).max(12) }),
  z.object({ kind: z.literal('sessions') }),
]);
export type TrainingPicture = z.infer<typeof TrainingPictureSchema>;

/** (S3) The after-workout review as shown, on its `post_session` review. */
export const WorkoutReviewContentSchema = z.object({
  v: z.literal(1),
  headline: shortLine(REVIEW_TEXT_MAX.headline),
  lead: shortLine(REVIEW_TEXT_MAX.lead).nullable(),
  win: z.object({ exerciseId: IdSchema, name: shortLine(120), before: shortLine(60), now: shortLine(60) }).nullable(),
  compare: ReviewCompareSchema.nullable(),
  suggestion: suggested(WorkoutReviewChangeSchema).nullable(),
  /** (22 Dec) Absent: a review made before points; its `lead`, `win` and `compare` are what it has. */
  points: z.array(z.object({ ...pointWords, picture: WorkoutPictureSchema.nullable() })).max(2).optional(),
  /** `answer`: Ben's reply, his own words (data, rule 8). */
  question: z.object({ text: shortLine(REVIEW_TEXT_MAX.question), replies: z.array(shortLine(REVIEW_TEXT_MAX.reply)).max(2), answer: z.string().trim().min(1).max(500).nullable() }).nullable(),
});
export type WorkoutReviewContent = z.infer<typeof WorkoutReviewContentSchema>;

export const TrainingLiftStatusSchema = z.enum(['on_course', 'behind', 'rising', 'flat', 'stuck', 'down', 'too_few']);
/** (22 Dec) The app's one rule for a lift (`liftVerdict`). */
export const LiftTrendSchema = z.enum(['up', 'flat', 'stuck', 'down', 'too_few']);
export type TrainingLiftStatus = z.infer<typeof TrainingLiftStatusSchema>;
const chartValue = z.number().min(0).max(5000);

/** (S4) One lift: its week-by-week series aligned to `TrainingReviewContent.weeks`, null with nothing that week. */
export const TrainingLiftSchema = z.object({
  exerciseId: IdSchema,
  name: shortLine(120),
  metric: z.enum(['e1rm', 'load', 'reps']),
  unit: z.enum(['kg', 'lb']).nullable(),
  lowerIsBetter: z.boolean(),
  series: z.array(chartValue.nullable()).max(60),
  now: chartValue.nullable(),
  sessions: z.int().min(0).max(500),
  /** Only a goal Ben set. */
  goal: z.object({ value: chartValue, byDate: LocalDateSchema.nullable() }).nullable(),
  /** The plan's own path, one per week from the first (a block's to its last week), when it has one. */
  path: z.array(chartValue.nullable()).max(60).nullable(),
  /** Labelled `likely`; null with too few sessions or too wide to be useful. */
  likely: z.object({ low: chartValue, high: chartValue }).nullable(),
  status: TrainingLiftStatusSchema,
  /** (22 Dec) The one rule's word, whatever the goal says. Absent: a review made before it. */
  trend: LiftTrendSchema.optional(),
  /** What it moved by over the period, in `unit` or, at the same weight, in reps; null: nothing to compare. */
  change: z.object({ value: z.number().min(-5000).max(5000), in: z.enum(['value', 'reps']) }).nullable().optional(),
  /** Weeks trained since its last best. */
  sinceBest: z.int().min(0).max(60).optional(),
});
export type TrainingLift = z.infer<typeof TrainingLiftSchema>;

/** (S4) The Training review as made: code's figures, and the coach's words and changes when it answered. */
export const TrainingReviewContentSchema = z.object({
  v: z.literal(1),
  /** Block number, the week in it and its length; null without a plan. */
  block: z.object({ n: z.int().min(1).max(999), week: z.int().min(1).max(60), of: z.int().min(1).max(60) }).nullable(),
  /** Each week's Monday, oldest first, up to this one. */
  weeks: z.array(LocalDateSchema).min(1).max(60),
  /** Weeks past the last one the likely range is for (to the end of the block, or 4). */
  ahead: z.int().min(0).max(60),
  sessions: z.int().min(0).max(1000),
  lifts: z.array(TrainingLiftSchema).max(12),
  /** Average direct sets a week, lowest against its range first; `range` null: no goal set. */
  muscles: z.array(z.object({ group: MuscleGroupSchema, perWeek: z.number().min(0).max(500), range: RangeSchema.nullable(), status: z.enum(['below', 'in', 'above']).nullable(), weeksTrained: z.int().min(0).max(60), /** (22 Dec) Sets a week from other lifts. */ fromOthers: z.number().min(0).max(500).optional() })).max(12),
  /** Code's own verdict: shown when the coach hasn't reviewed it. */
  codeHeadline: shortLine(80),
  codeLead: shortLine(260).nullable(),
  headline: shortLine(REVIEW_TEXT_MAX.headline).nullable(),
  lead: shortLine(REVIEW_TEXT_MAX.lead).nullable(),
  changes: z.array(suggested(TrainingReviewChangeSchema)).max(6),
  /** (22 Dec) Absent: a review made before points; it has `lead` and `changes`. */
  points: z.array(z.object({ ...pointWords, picture: TrainingPictureSchema.nullable() })).max(3).optional(),
  /** The coach's line about the week itself. */
  weekLine: shortLine(REVIEW_TEXT_MAX.line).nullable().optional(),
  /** Workouts done each week, as `weeks`; `planned` null: no plan. */
  attendance: z.array(z.object({ monday: LocalDateSchema, done: z.int().min(0).max(100), planned: z.int().min(0).max(100).nullable() })).max(60).optional(),
});
export type TrainingReviewContent = z.infer<typeof TrainingReviewContentSchema>;

/** A training review (named apart from `@fizz/catalogue`'s entry `ReviewSchema`; review b3-data N2). */
export const TrainingReviewSchema = RecordMetaSchema.extend({
  subject: ReviewSubjectSchema,
  /** Hash of the inputs it was made from (§6.1: re-run only when they changed). */
  inputsHash: z.string().min(1).max(REVIEW_LIMITS.inputsHashMax),
  facts: z.array(ReviewFactSchema).max(REVIEW_LIMITS.maxFacts),
  coach: ReviewCoachSchema,
  status: z.enum(['current', 'superseded']),
  /** The review that replaced it (status `superseded`). */
  supersededById: IdSchema.nullable(),
  opIds: z.array(OperationIdSchema).min(1).max(REVIEW_LIMITS.maxOpIds),
  createdAt: ZonedTimestampSchema,
  /** (Weekly) Plan tweaks offered with Apply / Skip. Absent: none (every review before them). */
  proposals: z.array(ReviewProposalSchema).max(REVIEW_LIMITS.maxProposals).optional(),
  /**
   * (Weekly, Progress v3) When Ben tapped `Got it` on Coach's changes: the section shows one line after it,
   * and `NEW` until it. Absent: not seen.
   */
  seenAtUtc: UtcTimestampSchema.optional(),
  /** (Block review, stage 1) Ben's feel tap and the next-block proposal's state. Absent: none (every other review). */
  blockReview: BlockReviewStateSchema.optional(),
  /** (`post_session`, 22 Dec) The after-workout review. Absent: not written yet (or an older review). */
  workout: WorkoutReviewContentSchema.optional(),
  /** (`training`, 22 Dec) The Training review. Absent on every other kind. */
  training: TrainingReviewContentSchema.optional(),
}).refine((r) => (r.status === 'superseded') === (r.supersededById !== null), { message: 'Only a superseded review names its successor', path: ['supersededById'] });
export type TrainingReview = z.infer<typeof TrainingReviewSchema>;
