import { z } from 'zod';
import { WeightUnitSchema } from './common';
import { BUILDER_GROUPS } from './builder-groups';

/**
 * Workout builder v3 coach tools (workout-builder-v3.md §5, §6.1; Ben,
 * 20 Oct). Each is the one function of its own request, like `fit_today`:
 * the model must call it, code checks every field and works out every
 * number (minutes from the estimate, loads snapped down, counts recounted),
 * and nothing is written from the model's words alone.
 *
 * Strict for function calling: every object closed, every field present
 * (`null` when unused). The number bounds here are parse bounds only, wide
 * enough that the checks can clamp and say so; the builder's own limits
 * (`BUILD_LIMITS`) apply in the checks.
 */

export const BUILDER_COACH_TOOL = {
  fillSetup: 'fill_setup',
  proposeWorkoutEdit: 'propose_workout_edit',
  reviewWorkout: 'review_workout',
  mixPick: 'mix_pick',
  preSessionNudge: 'pre_session_nudge',
  weeklyReview: 'weekly_review',
  planDraft: 'plan_draft',
  workoutReview: 'workout_review',
  trainingReview: 'training_review',
} as const;
export type BuilderCoachToolName = (typeof BUILDER_COACH_TOOL)[keyof typeof BUILDER_COACH_TOOL];

/** A slot key or an exercise ID from the context (code resolves it; an unknown one is refused). */
const RefSchema = z.string().min(1).max(80);
const coachText = (max: number) => z.string().max(max);

/**
 * One edit to today's workout, by slot key (from the context). The model
 * names WHAT; code decides the numbers it doesn't name (loads from the
 * reps/RPE formula, rest, warm-ups) and checks the ones it does.
 */
export const BuilderEditOpSchema = z.discriminatedUnion('op', [
  /** Swap an exercise for another one this gym has; position, superset and set count stay. */
  z.strictObject({ op: z.literal('swap'), slotKey: RefSchema, toExerciseId: RefSchema }),
  /**
   * Add an exercise after a slot (null: at the end, before abs). (Ben, 27 Oct: "add 8 min bike warm up") `first`: at
   * the very start (a warm-up), before every slot; `workSeconds`: a cardio or timed exercise's work time per set
   * (null: code's default). Absent on calls made before them.
   */
  z.strictObject({
    op: z.literal('add'),
    exerciseId: RefSchema,
    afterSlotKey: RefSchema.nullable(),
    workingSets: z.int().min(0).max(30).nullable(),
    first: z.boolean().nullable().optional(),
    workSeconds: z.int().min(0).max(36_000).nullable().optional(),
  }),
  z.strictObject({ op: z.literal('remove'), slotKey: RefSchema }),
  /** Working sets (warm-ups follow the exercise). */
  z.strictObject({ op: z.literal('sets'), slotKey: RefSchema, workingSets: z.int().min(0).max(30) }),
  /** Reps for the working sets. */
  z.strictObject({ op: z.literal('reps'), slotKey: RefSchema, reps: z.int().min(0).max(200) }),
  /** Target RPE for the working sets. */
  z.strictObject({ op: z.literal('rpe'), slotKey: RefSchema, rpe: z.number().min(0).max(20) }),
  /**
   * The working load: a step `heavier` / `lighter`, or a `value` in `unit`.
   * Code checks it (`checkProposedLoad` ceilings, pain hold) and rounds down
   * to what this gym can load.
   */
  z.strictObject({ op: z.literal('load'), slotKey: RefSchema, direction: z.enum(['heavier', 'lighter']).nullable(), value: z.number().min(0).max(2000).nullable(), unit: WeightUnitSchema.nullable() }),
  /** Move a slot (its whole superset) before another; null: to the end. */
  z.strictObject({ op: z.literal('move'), slotKey: RefSchema, beforeSlotKey: RefSchema.nullable() }),
  /** Superset two slots (the second moves next to the first). Never the main lift. */
  z.strictObject({ op: z.literal('superset'), slotKey: RefSchema, withSlotKey: RefSchema }),
  z.strictObject({ op: z.literal('unlink'), slotKey: RefSchema }),
  /** The length; code fits the workout to it (§3.6) and works out the minutes. */
  z.strictObject({ op: z.literal('minutes'), minutes: z.int().min(0).max(600) }),
  /**
   * (Ben, 23 Oct; §2.9) Rest after each working set (top, back-offs, working sets), seconds. Code rounds it to the
   * builder's 15 s steps and clamps it to the builder's limits.
   */
  z.strictObject({ op: z.literal('rest'), slotKey: RefSchema, seconds: z.int().min(0).max(1200) }),
  /** (Ben, 8 Nov, coach parity) `Make main lift`: today's main lift is this slot (one per day; no set changes). */
  z.strictObject({ op: z.literal('main'), slotKey: RefSchema }),
  /**
   * (Ben, 8 Nov, coach parity) The slot's warm-ups, each load (the slot's unit and convention) and reps, in place of
   * the planner's (kept as set, like Ben's own). A load Ben named is kept as typed; others are rounded down here.
   */
  z.strictObject({ op: z.literal('warmups'), slotKey: RefSchema, sets: z.array(z.strictObject({ load: z.number().min(0).max(2000), reps: z.int().min(1).max(30) })).max(10) }),
  /** (Ben, 8 Nov, coach parity) A drop set after the slot's last working set (`＋ Drop set`). */
  z.strictObject({ op: z.literal('drop_set'), slotKey: RefSchema }),
]);
export type BuilderEditOp = z.infer<typeof BuilderEditOpSchema>;

/**
 * ADR 0039: a builder edit proposal as a main-coach record keeps it (`propose_workout_edit`), so its card survives a
 * restart: the ops, the lines Ben saw, the slot revisions it was made against, and what Apply's re-check needs.
 */
export const BuilderProposalSchema = z.object({
  /** The ask's op ID (a coach turn's is longer than a UUID). */
  id: z.string().min(1).max(300),
  draftId: z.string().min(1).max(64),
  baseVersion: z.int().min(0),
  ops: z.array(BuilderEditOpSchema).max(40),
  lines: z.array(z.string().max(300)).max(60),
  warnings: z.array(z.string().max(300)).max(20),
  notes: z.array(z.string().max(300)).max(20),
  preconditions: z.array(z.object({ slotKey: z.string().min(1).max(80), rev: z.int().min(0) })).max(80),
  estimate: z.number().min(0).max(1000),
  minutes: z.number().min(0).max(1000),
  reason: z.string().max(1000).nullable(),
  hidden: z.array(z.string().max(1000)).max(20),
  askedHeavier: z.boolean(),
  /** (Ben, 8 Nov) Made on Ben's own ask: the coach's judgement limits (the load ceilings) gave way. Absent: an older proposal or an unprompted one. */
  asked: z.boolean().optional(),
  /** (Ben, 8 Nov) The limit his ask went past, one line each. */
  tradeOff: z.array(z.string().max(200)).max(4).optional(),
  benLoads: z.array(z.object({ value: z.number().min(0).max(2000), unit: WeightUnitSchema.nullable() })).max(20).optional(),
  topLoadsAfter: z.record(z.string(), z.number()).optional(),
});
export type BuilderEditOpKind = BuilderEditOp['op'];

/** Most edits in one proposal or suggestion. */
export const BUILDER_COACH_LIMITS = {
  /** (Ben, 8 Nov: "give me the workout best for the situation") 16: a whole reshape of today's workout (swaps, adds, removes, sets, a length) fits one proposal. */
  maxOps: 16,
  maxSuggestionOps: 4,
  maxSuggestions: 4,
  maxNotes: 4,
  replyMax: 600,
  verdictMax: 120,
  reasonMax: 200,
  noteMax: 120,
  nudgeLineMax: 160,
  weeklyLines: 3,
  weeklyLineMax: 200,
  maxTweaks: 2,
  /** (Ben, 23 Oct) Coach review: comments on Ben's own edits, each with an optional offer. */
  maxEditComments: 6,
  editCommentMax: 160,
} as const;
const L = BUILDER_COACH_LIMITS;

/**
 * `fill_setup` (Set up, §2.6): applied at once with an Undo toast. Code
 * checks the day exists, minutes from Ben's own words win
 * (`buildMinutesFor`), the main lift is one of the day's options, counts
 * 1–4 (0 removes the group).
 */
export const FillSetupArgsSchema = z.strictObject({
  /** One of the context's day IDs. */
  dayId: RefSchema.nullable(),
  minutes: z.int().min(0).max(600).nullable(),
  /** One of the day's main-lift options (catalogue or exercise ID), or `none`. */
  mainLiftCatalogueId: RefSchema.nullable(),
  supersets: z.boolean().nullable(),
  groups: z
    .array(z.strictObject({ group: z.enum(BUILDER_GROUPS), delta: z.int().min(-10).max(10).nullable(), count: z.int().min(0).max(10).nullable() }))
    .max(BUILDER_GROUPS.length)
    .nullable(),
  /** A short answer when Ben asked a question instead (shown after the number check). */
  reply: coachText(L.replyMax).nullable(),
});
export type FillSetupArgs = z.infer<typeof FillSetupArgsSchema>;

/**
 * `propose_workout_edit` (Your workout, §2.6): a proposal with code-made
 * before/after lines, Apply / Skip. `reply`: the coach's words (the reason,
 * or an answer when `ops` is empty), shown after the number check.
 */
export const ProposeWorkoutEditArgsSchema = z.strictObject({
  ops: z.array(BuilderEditOpSchema).max(L.maxOps),
  reply: coachText(L.replyMax),
});
export type ProposeWorkoutEditArgs = z.infer<typeof ProposeWorkoutEditArgsSchema>;

/** A `For next <day> day` note: words (`Include abs`) or a next-session target for one lift. */
export const ReviewNoteArgsSchema = z.strictObject({
  text: coachText(L.noteMax).nullable(),
  target: z.strictObject({ exerciseId: RefSchema, value: z.number().min(0).max(2000), unit: WeightUnitSchema, reps: z.int().min(0).max(100).nullable() }).nullable(),
});
export type ReviewNoteArgs = z.infer<typeof ReviewNoteArgsSchema>;

/**
 * (Ben, 23 Oct) One comment on one of Ben's own edits (by the code-given `editId`), with an optional offer (`ops`,
 * empty: no change, e.g. "looks fine"). The offer is only ever Apply / Skip, version-fenced, with Undo.
 */
export const ReviewEditCommentSchema = z.strictObject({
  editId: RefSchema,
  comment: coachText(L.editCommentMax),
  ops: z.array(BuilderEditOpSchema).max(L.maxSuggestionOps),
});
export type ReviewEditComment = z.infer<typeof ReviewEditCommentSchema>;

/**
 * `review_workout` (Coach review, §2.9): the coach writes the verdict,
 * comments on Ben's own edits, suggestions and notes; code supplies every
 * fact and checks the numbers in the text (a sentence with a number not in
 * the facts is hidden). (Ben, 23 Oct) The verdict covers the numbers too.
 */
export const ReviewWorkoutArgsSchema = z.strictObject({
  verdict: coachText(L.verdictMax),
  editComments: z.array(ReviewEditCommentSchema).max(L.maxEditComments),
  suggestions: z.array(z.strictObject({ ops: z.array(BuilderEditOpSchema).min(1).max(L.maxSuggestionOps), reason: coachText(L.reasonMax) })).max(L.maxSuggestions),
  nextNotes: z.array(ReviewNoteArgsSchema).max(L.maxNotes),
});
export type ReviewWorkoutArgs = z.infer<typeof ReviewWorkoutArgsSchema>;

/** `mix_pick` (`↻ Mix it up`, §2.0.2): one exercise from the code's shortlist, with a one-line reason. */
export const MixPickArgsSchema = z.strictObject({
  exerciseId: RefSchema,
  reason: coachText(L.reasonMax),
});
export type MixPickArgs = z.infer<typeof MixPickArgsSchema>;

/**
 * `pre_session_nudge` (§6.1): asked only when code found a clear signal.
 * The coach judges whether to say anything (`speak`) and writes one line;
 * the offer that goes with it is code's, applied only on Ben's Apply (rule 3).
 */
export const PreSessionNudgeArgsSchema = z.strictObject({
  speak: z.boolean(),
  line: coachText(L.nudgeLineMax).nullable(),
});
export type PreSessionNudgeArgs = z.infer<typeof PreSessionNudgeArgsSchema>;

/**
 * `weekly_review` (§6.1 weekly, §6.2; Ben 20–21 Oct): code supplies every fact; the coach writes a short
 * verdict, at most 3 lines, and at most 2 plan tweaks (an exercise's working sets on a plan-day template,
 * by the IDs in the context). Code checks each tweak and every number in the words (hidden when wrong);
 * a tweak is only ever an offer with Apply / Skip.
 */
export const WeeklyReviewArgsSchema = z.strictObject({
  verdict: coachText(L.verdictMax),
  lines: z.array(coachText(L.weeklyLineMax)).max(L.weeklyLines),
  tweaks: z.array(z.strictObject({ routineId: RefSchema, exerciseId: RefSchema, workingSets: z.int().min(0).max(30), reason: coachText(L.reasonMax) })).max(L.maxTweaks),
});
export type WeeklyReviewArgs = z.infer<typeof WeeklyReviewArgsSchema>;

/**
 * `plan_draft` (AI-drafted plan, ai-plan-builder-7dec §4, §6a): the model chooses ANSWERS to the existing plan
 * questions (split, days, session length, main lifts by slot, pairing, likes/never) — never sets, reps or loads
 * directly. `sanitisePlanDraftCandidate` (`@fizz/domain`) checks every field against the gym and pain flags before
 * it ever reaches `s.build(answers)`. `usedFactCodes`/`reasons` are claim-checked (`planDraftFactLine`,
 * `planDraftCheckedReasons`) before display — a fact code or reason number not independently verified is dropped.
 */
export const PlanDraftMainLiftSchema = z.strictObject({ slot: z.int().min(0).max(20), key: RefSchema });

export const PlanDraftReasonSchema = z.strictObject({ section: z.enum(['split', 'mainLifts', 'setScheme']), line: coachText(200) });

export const PlanDraftArgsSchema = z.strictObject({
  split: RefSchema.nullable(),
  sessions: z.int().min(0).max(14).nullable(),
  minutes: z.int().min(0).max(600).nullable(),
  supersets: z.boolean().nullable(),
  mainLifts: z.array(PlanDraftMainLiftSchema).max(14),
  // `prefs` was dropped (strict-mode fix, Dec): an open-ended `z.record()` has no fixed property set, so its JSON
  // Schema needs `propertyNames` — not in the Responses API's strict-mode subset (packages/coach/test/strict-tool-
  // schemas.test.ts's documented keyword list), so the whole tool registration was rejected, surfacing as
  // "Couldn't reach the coach" even though ChatGPT-plan was connected. Nothing used this field yet: `prefQuestions`
  // is always sent empty until real preference-question support is built. Re-add as a closed, fixed-key object
  // (one optional field per known preference question ID) when that lands, never a `z.record()`.
  /** Catalogue keys Ben explicitly stated in this conversation (never inferred); code still requires the trace. */
  likes: z.array(RefSchema).max(20),
  never: z.array(RefSchema).max(20),
  usedFactCodes: z.array(RefSchema).max(20),
  reasons: z.array(PlanDraftReasonSchema).max(12),
});
export type PlanDraftArgs = z.infer<typeof PlanDraftArgsSchema>;

/**
 * (Ben, 21–22 Dec; build-22dec S3) The one change a workout review may suggest, by the IDs and day names in the
 * context. Each maps to an existing plan proposal (`propose_plan_swap`: a day edit, an add or a plan-wide swap); any
 * other type is refused here, before code looks at it.
 */
const ReviewMoveSchema = z.strictObject({ type: z.literal('move'), day: RefSchema, exerciseId: RefSchema, position: z.int().min(1).max(30) });
const ReviewSetsSchema = z.strictObject({ type: z.literal('sets'), day: RefSchema, exerciseId: RefSchema, sets: z.int().min(1).max(12) });
const ReviewSwapSchema = z.strictObject({ type: z.literal('swap'), removeExerciseId: RefSchema, addExerciseId: RefSchema });
const ReviewAddSchema = z.strictObject({ type: z.literal('add'), day: RefSchema, exerciseId: RefSchema, sets: z.int().min(1).max(8), reps: z.int().min(1).max(30) });
export const WorkoutReviewChangeSchema = z.discriminatedUnion('type', [ReviewMoveSchema, ReviewSetsSchema, ReviewSwapSchema, ReviewAddSchema]);
export type WorkoutReviewChange = z.infer<typeof WorkoutReviewChangeSchema>;

/** A training review's changes: the same, plus a lighter week, days a week, a goal Ben set, and drafting a plan. */
export const TrainingReviewChangeSchema = z.discriminatedUnion('type', [
  ReviewMoveSchema,
  ReviewSetsSchema,
  ReviewSwapSchema,
  ReviewAddSchema,
  z.strictObject({ type: z.literal('lighter_week') }),
  z.strictObject({ type: z.literal('days_per_week'), days: z.int().min(1).max(7) }),
  z.strictObject({ type: z.literal('lift_goal'), exerciseId: RefSchema, value: z.number().min(1).max(1000) }),
  z.strictObject({ type: z.literal('draft_plan') }),
]);
export type TrainingReviewChange = z.infer<typeof TrainingReviewChangeSchema>;

/**
 * Safety only: the lengths wanted are in the prompts, and the check shortens what runs over (build 789: one long line lost
 * the whole review).
 */
const REVIEW_ANSWER_MAX = 4000;

/** (22 Dec, coach-review §1) A point's words. `line`: one short line under the statement; `more`: the reasoning once opened. */
const pointText = { statement: coachText(REVIEW_ANSWER_MAX), line: coachText(REVIEW_ANSWER_MAX).nullable(), more: coachText(REVIEW_ANSWER_MAX).nullable() };

/** `workout_review` (after a workout): code draws the picture asked for from the log; every number is checked. */
export const WorkoutReviewArgsSchema = z.strictObject({
  headline: coachText(REVIEW_ANSWER_MAX),
  points: z
    .array(
      z.strictObject({
        ...pointText,
        show: z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('last_today'), exerciseId: RefSchema }), z.strictObject({ kind: z.literal('sets'), exerciseId: RefSchema })]).nullable(),
        change: WorkoutReviewChangeSchema.nullable(),
      }),
    )
    .max(2),
  question: z.strictObject({ text: coachText(REVIEW_ANSWER_MAX), replies: z.array(coachText(REVIEW_ANSWER_MAX)).max(2) }).nullable(),
});
export type WorkoutReviewArgs = z.infer<typeof WorkoutReviewArgsSchema>;

/** `training_review` (the Coach review: weekly and when a plan ends): the points, each with at most one change. */
export const TrainingReviewArgsSchema = z.strictObject({
  headline: coachText(REVIEW_ANSWER_MAX),
  week: coachText(REVIEW_ANSWER_MAX).nullable(),
  points: z
    .array(
      z.strictObject({
        ...pointText,
        show: z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('lift'), exerciseId: RefSchema }), z.strictObject({ kind: z.literal('muscles') }), z.strictObject({ kind: z.literal('sessions') })]).nullable(),
        change: TrainingReviewChangeSchema.nullable(),
      }),
    )
    .max(3),
});
export type TrainingReviewArgs = z.infer<typeof TrainingReviewArgsSchema>;

export const BUILDER_COACH_TOOL_ARGS = {
  fill_setup: FillSetupArgsSchema,
  propose_workout_edit: ProposeWorkoutEditArgsSchema,
  review_workout: ReviewWorkoutArgsSchema,
  mix_pick: MixPickArgsSchema,
  pre_session_nudge: PreSessionNudgeArgsSchema,
  weekly_review: WeeklyReviewArgsSchema,
  plan_draft: PlanDraftArgsSchema,
  workout_review: WorkoutReviewArgsSchema,
  training_review: TrainingReviewArgsSchema,
} as const satisfies Record<BuilderCoachToolName, z.ZodType>;

export type BuilderCoachToolArgs = { [K in BuilderCoachToolName]: z.infer<(typeof BUILDER_COACH_TOOL_ARGS)[K]> };
