/**
 * The Training review (Ben, 21–22 Dec; build-22dec S4). In-process; the only network call is the model port, on the
 * ChatGPT-plan route only (rule 7).
 *
 * - **What:** one review for the week, the end of a block and `Review now`. With a plan of a set length it covers that
 *   block; else the last 8 weeks, or since the first log. The figures are code's (`trainingReviewFacts`); the coach
 *   writes the verdict and up to 3 changes, each a saved proposal of a kind that exists (`review-changes`).
 * - **When:** on open, after the weekly review, once for the week that review is for (`weeklyReviewWeek`), and once when
 *   a block is over. A run that was cut off or offline is asked again on the next open; one that failed waits
 *   (`review-attempts`, shared with the after-workout review).
 *   `reviewNow` asks at once, and only when something changed since.
 * - **Stored** only once the coach has answered: until then the review before it, and its open changes, stay as they
 *   are (review build-22dec, second pass 1). A `training` review (migration 47): in backups, export and Delete my data. The weekly and block
 *   reviews, their facts and their proposals are untouched; stored ones stay readable through their own services.
 * - With no coach the same figures show with code's own verdict, marked as code's (`by: 'code'`), never as the coach's.
 *
 * Not proven on the device: the request has to run on Ben's iPhone, on his plan, before it counts as working.
 */
import { draftPlanReason, askForReview, builderModelFor, buildTrainingReviewRequest, checkTrainingReview, type CoachModelPort, type ReviewFailure, type TrainingReviewCoachInput, type TurnTimers } from '@fizz/coach';
import {
  addDays,
  defaultLiftPicks,
  deriveId,
  estimateOneRepMax,
  feedWorkoutTitle,
  leadMuscleGroup,
  liftTargetsInUse,
  localDateOf,
  localDateText,
  localHourUtcMs,
  localWeekBounds,
  pbAtWeek,
  pbExerciseOfSlot,
  pbIsDeload,
  recentReviewWeeks,
  reviewSessionOf,
  stableStringify,
  toIso,
  toMs,
  toProgressSession,
  trackedLiftPicks,
  trainingChartEnds,
  trainingLiftLine,
  trainingLiftLineByChart,
  trainingReviewFacts,
  trainingReviewMeta,
  TRAINING_REVIEW,
  reviewLiftSays,
  type ReviewLiftTone,
  weekdayIndexOfDate,
  weeklyReviewWeek,
  type HistoryWorkout,
  type ReviewSession,
  type TrainingBlock,
  type VolumeGoal,
  lineFalls,
  liftsPast,
  type LiftPast,
  formatNumber,
} from '@fizz/domain';
import { BUILDER_COACH_TOOL, reviewCoachSettled, type LiftTarget, type MuscleGroup, type ReviewAnswer, type ReviewCoach, type ReviewSubject, type TrainingReview, type TrainingProfile, type TrainingReviewContent, type UserProfile } from '@fizz/schemas';

import type { CoachAvailability } from '../coach/coach-service';
import type { BlockRecapRef, BlockReviewService } from '../services/block-review-service';
import type { BlockProgressService } from '../services/block-progress-service';
import { slotKits } from '../services/plan-edit-read';
import { harderOn, REVIEW_CHANGE_COPY, type NextWorkoutView, type ReviewChangeOutcome, type ReviewChanges } from './review-changes';
import { createReviewReader, errorState, failedReason, failedWhy, type ReviewFailedWhy, type ReviewReaderDeps } from './review-inputs';
import type { ReviewAttempts } from './review-attempts';
import type { ReviewFailures } from './review-failures';

export interface TrainingReviewServiceDeps extends ReviewReaderDeps {
  newId: () => string;
  availability: () => Promise<CoachAvailability>;
  model?: () => CoachModelPort;
  blocks: Pick<BlockProgressService, 'raw'>;
  /** A finished plan's next block and `How did it feel?`, as they are kept already. */
  blockReview: Pick<BlockReviewService, 'recap'>;
  /** The plan's main lifts; null: no plan. */
  planMainLifts: () => Promise<string[] | null>;
  muscleGoal: () => Promise<{ goal: VolumeGoal | null; priorities: ReadonlySet<MuscleGroup> } | null>;
  changes: ReviewChanges;
  /** The gym in use. */
  gymId?: () => Promise<string | null>;
  /** Automatic tries, remembered on this phone (`review-attempts`). */
  attempts: ReviewAttempts;
  /** Why one failed, for App status. */
  failures?: Pick<ReviewFailures, 'record'>;
  /** The app's timers: they stop while it is in the background. */
  timers?: TurnTimers;
  /** Called once the coach's review is stored. */
  saved?: () => void;
}

/** `none`: not reviewed yet (live figures). `offline`, `not_connected`, `failed`: code's verdict and an honest line. */
export type TrainingReviewState = 'none' | 'writing' | 'done' | 'offline' | 'not_connected' | 'failed';

export interface TrainingLiftView {
  exerciseId: string;
  name: string;
  /** `Goal 105, likely 103 to 107`, `Up 11 kg in 8 weeks`. */
  line: string;
  /** The same where the chart under it labels the goal: `Likely 103 to 107`; null: nothing more. */
  shown: string | null;
  status: { word: string; tone: ReviewLiftTone };
  now: number | null;
  unit: 'kg' | 'lb' | 'reps';
  /** The figures are est. 1RMs: say `est.` with them (rule 6). */
  estimate: boolean;
  chart: {
    /** Points along the whole axis: weeks reviewed, then the weeks ahead. */
    slots: number;
    /** One per slot reviewed; null: nothing that week (a gap, never zero). */
    series: (number | null)[];
    /** The line ends clearly worse than it began: never drawn in a gain's colour. */
    falls: boolean;
    /** The plan's own path, one per block week; null: none. */
    path: (number | null)[] | null;
    /** At the last slot. */
    likely: { low: number; high: number } | null;
    goal: number | null;
    /** Weeks with no new best, for a flat or stuck lift: the shaded end of the line. */
    flat: { weeks: number; word: 'Flat' | 'Stuck' } | null;
    start: string;
    end: string;
  };
}

export interface TrainingChangeView {
  id: string;
  title: string;
  why: string;
  evidence: string[];
  status: ReviewAnswer;
  canApply: boolean;
  canUndo: boolean;
  /** `plan_builder`: no Apply; its button opens the plan builder (`See draft`). */
  opens: 'plan_builder' | null;
  /** `Push A, every week`, `Next block`; null: its title says it. */
  lands: string | null;
  /** The plan whose answers that draft starts from: the current or just-finished block's. Null: no block. */
  fromPlanId: string | null;
}

/** (22 Dec, coach-review §1) One point, ready to draw. */
export interface TrainingPointView {
  id: string;
  statement: string;
  line: string | null;
  more: string | null;
  picture: { kind: 'lift'; lift: TrainingLiftView } | { kind: 'muscles'; groups: MuscleGroup[] } | { kind: 'sessions' } | null;
  change: TrainingChangeView | null;
}

/** (coach-review §3) `Next block`: one lift a row. Its taps are `blockReview`'s (`applyNext`, `skipNext`, `undoNext`). */
export interface NextBlockView {
  blockKey: string;
  planId: string;
  /** `skipped`: `Not yet`; it can still be started. */
  status: 'open' | 'applied' | 'skipped';
  canStart: boolean;
  canUndo: boolean;
  rows: { exerciseId: string; name: string; /** `100 → 105 kg`; `105 kg` when it holds; an applied change's `4 sets, Push A`. */ text: string; /** Only under a drop, or a change that can't be in it. */ reason: string | null }[];
}

export interface TrainingReviewView {
  /** Null: not stored yet (live figures). */
  reviewId: string | null;
  /** `Block 3 · Week 4 of 6`, `Last 8 weeks`. */
  meta: string;
  /** Local Monday and Sunday of the last week in it. */
  weekMonday: string;
  toDate: string;
  end: boolean;
  /** What the muscle figures cover: `this block`, `last 8 weeks`. */
  scope: string;
  /** At the end of a block: its key, for `blockReview.recap`. */
  blockKey: string | null;
  state: TrainingReviewState;
  statusText: string | null;
  /** Why it couldn't, when Ben can do something with it: never on the line itself. */
  why: ReviewFailedWhy | null;
  /** Behind `Why?` beside `Couldn’t review`; null: it didn't fail. */
  reason: string | null;
  headline: string;
  lead: string | null;
  /** Who wrote the headline and lead. */
  by: 'coach' | 'code';
  lifts: TrainingLiftView[];
  /** Lowest against its range first. */
  muscles: { group: MuscleGroup; perWeek: number; range: { min: number; max: number } | null; status: 'below' | 'in' | 'above' | null; text: string }[];
  changes: TrainingChangeView[];
  /** `Coach review, 20 Dec`. */
  title: string;
  /** Empty: a review made before points (its `lead` and `changes` are what it has), or no coach. */
  points: TrainingPointView[];
  /** Changes no point holds: a kept answer from the review this one replaced, or an older review's. */
  otherChanges: TrainingChangeView[];
  /** This week: the coach's line, else `2 of 3 sessions`; at a plan's end its sessions done of planned. */
  week: { text: string; done: number; planned: number | null } | null;
  /** One a week, oldest first, for the dots. */
  attendance: { monday: string; done: number; planned: number | null }[];
  /** `Couldn’t review` over a review that stays as it was: this week's couldn't be made. */
  notice: string | null;
  /** `Try again` can ask for it. */
  canAsk: boolean;
  nextBlock: NextBlockView | null;
  /** At a plan's end, Ben's `How did it feel?` for it. */
  feel: { blockKey: string; value: 'easy' | 'right' | 'hard' | null } | null;
}

export type TrainingReviewNow = { kind: 'reviewed'; newChanges: number } | { kind: 'nothing_new' } | { kind: 'no_data' } | { kind: 'not_reviewed'; status: 'offline' | 'not_connected' | 'failed'; why?: ReviewFailedWhy };

export const TRAINING_REVIEW_COPY = { writing: 'Reviewing…', offline: 'Couldn’t review', not_connected: 'Couldn’t review', failed: 'Couldn’t review' } as const;

type Asked = { coach: ReviewCoach; content?: TrainingReviewContent; failure?: ReviewFailure };
type TrainingSubject = Extract<ReviewSubject, { kind: 'training' }>;

interface Period {
  subject: TrainingSubject;
  weeks: string[];
  ahead: number;
  block: TrainingBlock | null;
}

interface Gathered {
  owner: UserProfile;
  subject: TrainingSubject;
  facts: TrainingReviewContent;
  coach: TrainingReviewCoachInput;
  hash: string;
  /** Workouts in the week the review is for. */
  inWeek: number;
  /** With no plan: what a change may touch. */
  next: NextWorkoutView[];
  /** His goal, days a week, gym and last plan now (`aboutNow`). */
  about: string;
}

const DAY_MS = 86_400_000;
const DRAFT_QUIET_MS = 56 * DAY_MS;
/** Older history is read half a year at a time. */
const PAST_STEP_MS = 182 * DAY_MS;
/** A plan stopped with fewer workouts than this has nothing to look back on. */
const ENDED_MIN_SESSIONS = 4;
const mondayOf = (date: string): string => addDays(date, -weekdayIndexOfDate(date));
const answered = (s: ReviewAnswer): boolean => s === 'applied' || s === 'undone' || s === 'skipped';

export function createTrainingReviewService(deps: TrainingReviewServiceDeps) {
  const repos = () => deps.store().repos;
  const { infoOf, logOf, planDays, nextWorkouts, change } = createReviewReader(deps);
  let running: Promise<TrainingReviewNow> | null = null;
  /** The coach is being asked now. */
  let asking = false;
  /** Why the last try gave no review, this run of the app only: nothing is stored until there is one. */
  let missed: { status: 'offline' | 'not_connected' | 'failed'; why?: ReviewFailedWhy } | null = null;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const l of listeners) {
      try {
        l();
      } catch {
        // A listener's failure never stops the run.
      }
    }
  };

  /** A block's weeks up to `monday`, or all of them at its end: the review of its last week, or of the week it was stopped in. */
  function periodOfBlock(block: TrainingBlock, end: boolean, monday: string, tz: string): Period | null {
    const weeks = block.week.mondays.filter((m) => end || m <= monday);
    const ran = weeks.at(-1);
    const last = ran !== undefined && block.endedAtUtc !== null && !block.week.done ? mondayOf(localDateOf(toMs(block.endedAtUtc), tz)) : ran;
    return last === undefined ? null : { block, weeks, ahead: end ? 0 : Math.max(0, (block.answers?.weeks ?? weeks.length) - weeks.length), subject: { kind: 'training', weekMonday: last, scope: 'block', planId: block.key, end } };
  }

  /** The weeks a review on this open covers: the block's, up to the week reviewed; else the last 8 or since the first log. */
  async function periodOf(owner: UserProfile, now: boolean): Promise<Period | null> {
    const nowMs = toMs(deps.now().utc);
    const first = await repos().sessions.earliestFinishedStartUtc(owner.id).catch(() => null);
    if (first === null) return null;
    const firstDate = localDateOf(toMs(first), owner.timezone);
    let monday = weeklyReviewWeek(nowMs, owner.timezone);
    // Asked for in Ben's very first week: that week, as far as it goes.
    if (firstDate > addDays(monday, 6)) {
      if (!now) return null;
      monday = localWeekBounds(nowMs, owner.timezone).mondayLocalDate;
    }
    const raw = await deps.blocks.raw().catch(() => null);
    // A plan that stopped in the week reviewed (End, or another plan over it): that week's review is the whole plan's.
    const stopped = [...(raw?.blocks ?? [])].reverse().find((b) => !b.current && b.answers !== null && b.endedAtUtc !== null && b.sessionsDone >= ENDED_MIN_SESSIONS);
    if (stopped?.endedAtUtc != null) {
      const p = periodOfBlock(stopped, true, monday, owner.timezone);
      if (p !== null && (p.subject.weekMonday === monday || (now && p.subject.weekMonday > monday))) return p;
    }
    const block = raw?.blocks.find((b) => b.current && b.answers !== null) ?? null;
    const p = block === null ? null : periodOfBlock(block, block.week.done, monday, owner.timezone);
    if (p !== null) return p;
    return { block: null, weeks: recentReviewWeeks(monday, firstDate), ahead: TRAINING_REVIEW.aheadWeeks, subject: { kind: 'training', weekMonday: monday, scope: 'recent', planId: null, end: false } };
  }

  /** Each main lift's planned top set a week, in the terms its line is drawn in (est. 1RM where allowed); deload weeks none. */
  async function plannedPaths(owner: UserProfile, block: TrainingBlock, goals: readonly LiftTarget[]): Promise<Map<string, (number | null)[]>> {
    const out = new Map<string, (number | null)[]>();
    const plans = await Promise.all(block.planIds.map((id) => repos().planDrafts.get(id).catch(() => null)));
    const plan = [...plans].reverse().find((p) => p !== null) ?? null;
    const version = plan?.versions.find((v) => v.n === plan.currentVersion) ?? plan?.versions.find((v) => v.n === plan.applied?.versionN);
    if (version?.builder === undefined) return out;
    const a = version.builder.answers;
    const kitOf = await slotKits(deps.store(), owner.id);
    for (const d of version.days) {
      const slot = d.plan.slots.find((s) => s.main);
      const kit = slot === undefined ? null : kitOf(slot);
      if (slot === undefined || kit === null || out.has(slot.exerciseId) || kit.unit !== owner.preferredUnit) continue;
      // A weight × reps goal is drawn as best sets, not est. 1RMs: the path would be another measure.
      if (goals.some((g) => g.exerciseId === slot.exerciseId && (g.kind !== 'one_rm' || g.load.unit !== kit.unit))) continue;
      const e = pbExerciseOfSlot(slot, kit, version.builder.startReps?.[slot.slotKey]);
      const convention = slot.setTemplates.find((t) => t.load?.load != null)?.load?.load?.convention;
      if (convention === undefined) continue;
      const path = Array.from({ length: a.weeks }, (_, i): number | null => {
        if (pbIsDeload(a, i + 1)) return null;
        const t = pbAtWeek(a, e, kit, i + 1);
        if (t.load === null) return null;
        const r = estimateOneRepMax({ value: t.load, unit: kit.unit, convention }, t.reps);
        return r.eligible ? r.value : t.load;
      });
      if (path.some((v) => v !== null)) out.set(slot.exerciseId, path);
    }
    return out;
  }

  /** What makes a skipped plan offer worth making again: his goal, days a week or gym, or a plan ended since. */
  async function aboutNow(owner: UserProfile, training: TrainingProfile | null): Promise<string> {
    const plan = (await repos().planDrafts.listByOwner(owner.id).catch(() => [])).filter((p) => p.applied !== null).sort((a, b) => toMs(b.applied?.atUtc ?? b.createdAt.utc) - toMs(a.applied?.atUtc ?? a.createdAt.utc))[0];
    return stableStringify({ goal: training?.goal ?? null, days: training?.daysPerWeek ?? null, gym: (await deps.gymId?.().catch(() => null)) ?? null, plan: plan?.id ?? null }).slice(0, 400);
  }

  /** (coach-review §5) Skipped in the last 8 weeks, and nothing big has changed since. */
  async function draftSkipped(ownerId: string, about: string): Promise<boolean> {
    const since = toMs(deps.now().utc) - DRAFT_QUIET_MS;
    return (await repos().reviews.listCurrent(ownerId, 'training', 60)).some((r) => r.training?.changes.some((c) => c.change.type === 'draft_plan' && c.status === 'skipped' && toMs(c.answeredAtUtc ?? r.updatedAtUtc) > since && (c.about === undefined || c.about === about)) === true);
  }

  /** Everything the review is made from. Local reads only. */
  async function gather(now: boolean, of?: TrainingBlock): Promise<Gathered | null> {
    const owner = await deps.profile();
    if (owner === null) return null;
    const period = of === undefined ? await periodOf(owner, now) : periodOfBlock(of, true, '', owner.timezone);
    if (period === null) return null;
    const { subject, weeks, ahead, block } = period;
    const from = weeks[0] ?? subject.weekMonday;
    const to = addDays(subject.weekMonday, 6);
    const nowMs = toMs(deps.now().utc);
    const today = localDateOf(nowMs, owner.timezone);
    const read = await repos().sessions.listFinishedBetweenReadable(owner.id, toIso(localHourUtcMs(from, 0, owner.timezone) - DAY_MS), toIso(Math.min(nowMs + 1, localHourUtcMs(to, 0, owner.timezone) + 2 * DAY_MS)));
    const rows = read.sessions.flatMap((a): { a: HistoryWorkout; s: ReviewSession }[] => {
      const s = reviewSessionOf(a, owner.timezone, nowMs);
      return s === null || s.date < from || s.date > to ? [] : [{ a, s }];
    });
    const [info, training, muscleGoal, painHeld, flags] = await Promise.all([
      infoOf(),
      repos().trainingProfiles.get(owner.id).catch(() => null),
      deps.muscleGoal().catch(() => null),
      repos().painFlags.heldSessions(owner.id).catch(() => new Map<string, Set<string>>()),
      repos().painFlags.listActive(owner.id).catch(() => []),
    ]);
    const goals = liftTargetsInUse(training);
    const names = new Map<string, string>();
    for (const { s } of rows) for (const e of s.exercises) names.set(e.exerciseId, e.name);
    for (const g of goals) if (!names.has(g.exerciseId)) names.set(g.exerciseId, g.exerciseName);
    const picks = trackedLiftPicks({
      picked: training?.progressLifts ?? [],
      defaults: defaultLiftPicks({ planMains: await deps.planMainLifts().catch(() => null), sessions: rows.flatMap(({ a }) => toProgressSession(a, owner.timezone, nowMs) ?? []), info: (id) => info(id), today }),
      logged: (id) => names.has(id),
    }).ids;
    const lifts = [...new Set([...(block?.mainLiftIds ?? []), ...goals.map((g) => g.exerciseId), ...picks])].slice(0, 6).map((exerciseId) => ({ exerciseId, name: info(exerciseId)?.name ?? names.get(exerciseId) ?? 'Exercise' }));
    const attendance = weeks.map((monday, i) => ({ monday, done: block === null ? rows.filter((r) => mondayOf(r.s.date) === monday).length : (block.week.daysDone[i]?.length ?? 0), planned: block?.answers?.sessions ?? null }));
    const figures = trainingReviewFacts({
      weeks,
      ahead,
      block: block === null ? null : { n: block.n, week: Math.min(weeks.length, block.answers?.weeks ?? weeks.length), of: block.answers?.weeks ?? weeks.length },
      today,
      sessions: rows.map((r) => r.s),
      lifts,
      goals,
      ...(block === null ? {} : { paths: await plannedPaths(owner, block, goals).catch(() => new Map<string, (number | null)[]>()) }),
      painHeld,
      info: (id) => info(id),
      goal: muscleGoal?.goal ?? null,
      priorities: muscleGoal?.priorities ?? new Set(),
      unit: owner.preferredUnit,
    });
    const facts: TrainingReviewContent = { ...figures, attendance };
    const painFlagged = new Set(flags.map((f) => f.exerciseId));
    const sessions = rows.flatMap(({ a }) => logOf(a, feedWorkoutTitle(a, info)) ?? []);
    const plan = await planDays(info);
    const next = plan === null ? await nextWorkouts([...rows].sort((x, y) => toMs(y.a.session.startedAt.utc) - toMs(x.a.session.startedAt.utc)).map(({ a }) => ({ sessionId: a.session.id, name: feedWorkoutTitle(a, info) })), info) : [];
    const about = await aboutNow(owner, training);
    const draftPlan = plan !== null || (await draftSkipped(owner.id, about)) ? null : draftPlanReason(facts, attendance);
    const weekly = await repos().reviews.current(owner.id, { kind: 'weekly', weekMonday: subject.weekMonday }).catch(() => null);
    const dates = new Map(sessions.map((s) => [s.sessionId, s.date]));
    const answers = (await repos().reviews.listCurrent(owner.id, 'post_session', 60).catch(() => [] as TrainingReview[])).flatMap((r) => {
      const q = r.workout?.question;
      const date = r.subject.kind === 'post_session' ? dates.get(r.subject.sessionId) : undefined;
      return q?.answer == null || date === undefined ? [] : [{ date, question: q.text, answer: q.answer }];
    });
    return {
      owner,
      subject,
      facts,
      coach: { facts, end: subject.end, waiting: subject.end && block?.current === true, sessions, plan, ...(plan === null ? { next, draftPlan } : {}), attendance, painFlagged, muscleOf: (id) => leadMuscleGroup(info(id)), already: (weekly?.proposals ?? []).filter((p) => p.status !== 'stale').map((p) => ({ exerciseId: p.change.exerciseId, name: p.change.exerciseName })), answers: answers.slice(0, 6) },
      hash: deriveId(`training-review:${stableStringify({ facts, sessions, plan, ...(next.length === 0 ? {} : { next }), pain: [...painFlagged].sort() })}`),
      next,
      about,
      inWeek: rows.filter((r) => mondayOf(r.s.date) === subject.weekMonday).length,
    };
  }

  /**
   * (coach-review §3) Each main lift's best ever and about 3, 6 and 12 months ago. Every workout is read for it, so only
   * when the coach is asked, a few months at a time; an unreadable workout is left out.
   */
  async function pastOf(g: Gathered): Promise<LiftPast[]> {
    const tz = g.owner.timezone;
    const nowMs = toMs(deps.now().utc);
    const first = await repos().sessions.earliestFinishedStartUtc(g.owner.id);
    if (first === null) return [];
    const ids = new Set(g.facts.lifts.map((l) => l.exerciseId));
    const sessions: ReviewSession[] = [];
    const seen = new Set<string>();
    for (let from = toMs(first) - DAY_MS; from <= nowMs; from += PAST_STEP_MS) {
      const read = await repos().sessions.listFinishedBetweenReadable(g.owner.id, toIso(from), toIso(Math.min(nowMs, from + PAST_STEP_MS) + 1));
      for (const a of read.sessions) {
        const s = seen.has(a.session.id) ? null : reviewSessionOf(a, tz, nowMs);
        seen.add(a.session.id);
        if (s !== null && s.exercises.some((e) => ids.has(e.exerciseId))) sessions.push(s);
      }
    }
    const [info, training, painHeld] = await Promise.all([infoOf(), repos().trainingProfiles.get(g.owner.id).catch(() => null), repos().painFlags.heldSessions(g.owner.id).catch(() => new Map<string, Set<string>>())]);
    return liftsPast({ today: localDateOf(nowMs, tz), from: g.facts.weeks[0] ?? g.subject.weekMonday, sessions, lifts: g.facts.lifts, goals: liftTargetsInUse(training), painHeld, info, unit: g.owner.preferredUnit });
  }

  async function ask(g: Gathered, reviewId: string): Promise<Asked> {
    if (deps.model === undefined) return { coach: { status: 'not_connected' } };
    const a = await deps.availability().catch((): CoachAvailability => ({ status: 'not_connected', model: null }));
    if (a.status !== 'ok' || a.model === null) return { coach: { status: a.status === 'offline' ? 'offline' : 'not_connected' } };
    const input: TrainingReviewCoachInput = { ...g.coach, past: await pastOf(g).catch(() => []) };
    const model = builderModelFor('review', { main: a.model, light: a.workoutModelGone === true ? null : (a.workoutModel ?? null) });
    const answer = await askForReview({
      port: deps.model(),
      request: buildTrainingReviewRequest(input, model),
      tool: BUILDER_COACH_TOOL.trainingReview,
      ...(deps.timers === undefined ? {} : { timers: deps.timers }),
      now: () => toMs(deps.now().utc),
      check: (args) => {
        const c = checkTrainingReview(args, input);
        return { value: c, good: c.headline !== null && c.points.length > 0, some: c.points.length > 0 || c.headline !== null, dropped: c.dropped };
      },
    });
    if (!answer.ok) {
      await deps.failures?.record('training', answer.failure);
      return { coach: { status: errorState(answer.failure.kind) }, failure: answer.failure };
    }
    const checked = answer.value;
    const changes: TrainingReviewContent['changes'] = [];
    const points: NonNullable<TrainingReviewContent['points']> = [];
    for (const [i, { change: c, ...p }] of checked.points.entries()) {
      const at = points.push({ id: `p${String(i + 1)}`, ...p, changeId: null }) - 1;
      if (c === null) continue;
      const id = deriveId(`training-review-change:${reviewId}:${deps.newId()}`);
      const actionId = c.change.type === 'draft_plan' ? null : await deps.changes.propose({ change: c.change, plan: g.coach.plan, next: g.next, reason: c.why, opId: `training-review-change:${id}` });
      if (actionId === null && c.change.type !== 'draft_plan') continue;
      changes.push({ id, change: c.change, title: c.title, why: c.why, evidence: c.evidence, ...(c.lands === null ? {} : { lands: c.lands }), actionId, status: 'open', ...(c.change.type === 'draft_plan' ? { about: g.about } : {}) });
      points[at] = { ...p, id: `p${String(i + 1)}`, changeId: id };
    }
    // Nothing it wrote could be used: that is no review.
    if (checked.headline === null && points.length === 0) {
      await deps.failures?.record('training', { kind: 'guard', detail: 'nothing to show', sizes: null, ms: 0, tries: 1 });
      return { coach: { status: 'failed' } };
    }
    return {
      coach: { status: 'reviewed', verdict: checked.headline, lines: points.flatMap((p) => p.line ?? []), actionIds: changes.flatMap((c) => c.actionId ?? []), numbersChecked: true },
      content: { ...g.facts, headline: checked.headline, lead: null, weekLine: checked.week, points, changes },
    };
  }

  /**
   * The coach's reviews, newest first, one a week: a later one of the same week over other weeks (a plan stopped since)
   * stands for it. One it never answered (kept by earlier builds) isn't a review; earlier builds' own are all kept.
   */
  const stored = async (ownerId: string, limit = 60): Promise<TrainingReview[]> => {
    const all = (await repos().reviews.listCurrent(ownerId, 'training', limit).catch(() => [] as TrainingReview[])).filter((r) => r.training !== undefined && reviewCoachSettled(r.coach)).sort((a, b) => toMs(b.createdAtUtc) - toMs(a.createdAtUtc));
    const weeks = new Set<string>();
    return all.filter((r) => {
      const week = r.subject.kind === 'training' ? r.subject.weekMonday : r.id;
      if (r.training?.points !== undefined && weeks.has(week)) return false;
      weeks.add(week);
      return true;
    });
  };

  async function run(now: boolean): Promise<TrainingReviewNow> {
    const g = await gather(now);
    if (g === null || g.facts.sessions === 0) return { kind: 'no_data' };
    const current = () => repos().reviews.current(g.owner.id, g.subject).catch(() => null);
    const previous = await current();
    const tryId = `training:${g.subject.weekMonday}:${g.subject.end ? 'end' : 'week'}`;
    if (!now) {
      // By itself: once for the week (or the block's end), and only when he trained in it.
      if (!g.subject.end && g.inWeek === 0) return { kind: 'no_data' };
      const week = (await stored(g.owner.id, 6)).filter((r) => r.subject.kind === 'training' && r.subject.weekMonday === g.subject.weekMonday && (!g.subject.end || r.subject.end));
      if (week.length > 0) return { kind: 'nothing_new' };
      if (!(await deps.attempts.due(tryId))) return { kind: 'not_reviewed', ...(missed ?? { status: 'failed' as const }) };
    }
    if (previous !== null && previous.inputsHash === g.hash && reviewCoachSettled(previous.coach)) return { kind: 'nothing_new' };
    const opId = `training-review:${deps.newId()}`;
    const id = deriveId(opId);
    asking = true;
    emit();
    await deps.attempts.started(tryId);
    const askedAtMs = toMs(deps.now().utc);
    const broken = async (kind: 'app_error' | 'not_saved', detail: string | null): Promise<void> => {
      await deps.failures?.record('training', { kind, detail, sizes: null, ms: toMs(deps.now().utc) - askedAtMs, tries: 1 });
    };
    const asked = await ask(g, id).catch(async (e: unknown): Promise<Asked> => {
      await broken('app_error', e instanceof Error ? e.name : null);
      return { coach: { status: 'failed' } };
    });
    const s = asked.coach.status;
    await deps.attempts.ended(tryId, s === 'reviewed' ? 'done' : s === 'offline' || s === 'not_connected' ? 'free' : 'failed');
    if (asked.content === undefined) {
      const why = asked.failure === undefined ? null : failedWhy(asked.failure.kind);
      return { kind: 'not_reviewed', status: s === 'offline' || s === 'not_connected' ? s : 'failed', ...(why === null ? {} : { why }) };
    }
    // Changes Ben answered in the review this replaces stay, with their Undo: read now, he may have tapped while it was written.
    const kept = ((await current())?.training?.changes ?? []).filter((c) => answered(c.status)).slice(0, 3);
    const training: TrainingReviewContent = { ...asked.content, changes: [...kept, ...asked.content.changes].slice(0, 6) };
    const at = deps.now();
    const review: TrainingReview = { id, ownerId: g.owner.id, version: 1, createdAtUtc: at.utc, updatedAtUtc: at.utc, subject: g.subject, inputsHash: g.hash, facts: [], coach: asked.coach, status: 'current', supersededById: null, opIds: [opId], createdAt: at, training };
    const w = await repos().reviews.record(g.owner.id, review).catch(() => null);
    // One left unanswered by an earlier build, from the same data: filled in.
    const filled = w?.status === 'retry_coach' ? await change(w.review.id, `${opId}:coach`, (r) => ({ ...r, coach: asked.coach, training })) : null;
    if (w?.status !== 'written' && filled === null) {
      await broken('not_saved', w?.status ?? null);
      return { kind: 'not_reviewed', status: 'failed' };
    }
    deps.saved?.();
    return { kind: 'reviewed', newChanges: asked.content.changes.length };
  }

  function start(now: boolean): Promise<TrainingReviewNow> {
    running ??= run(now)
      .catch((): TrainingReviewNow => ({ kind: 'not_reviewed', status: 'failed' }))
      .then((r) => {
        missed = r.kind === 'not_reviewed' ? { status: r.status, ...(r.why === undefined ? {} : { why: r.why }) } : null;
        return r;
      })
      .finally(() => {
        running = null;
        asking = false;
        emit();
      });
    return running;
  }

  /**
   * `Draft the next block`: the plan its draft starts from, and whether a plan made since the review was applied (read
   * from the plans, so a force-close, a draft finished later and that Apply's Undo all read true).
   */
  async function draftOf(review: TrainingReview, subject: TrainingSubject): Promise<{ fromPlanId: string | null; applied: boolean }> {
    const [raw, plans] = await Promise.all([subject.planId === null ? null : deps.blocks.raw().catch(() => null), repos().planDrafts.listByOwner(review.ownerId).catch(() => [])]);
    return { fromPlanId: raw?.blocks.find((b) => b.key === subject.planId)?.planIds.at(-1) ?? null, applied: plans.some((p) => p.applied !== null && toMs(p.createdAt.utc) >= toMs(review.createdAtUtc)) };
  }

  async function changeView(c: TrainingReviewContent['changes'][number], newest: boolean, draft: { fromPlanId: string | null; applied: boolean } | null): Promise<TrainingChangeView> {
    let status = c.status;
    let used = false;
    // A force-close between the plan's write and its mark: the plan says what happened.
    if (c.actionId !== null && (status === 'open' || status === 'applied')) {
      const s = await deps.changes.state(c.actionId).catch(() => 'gone' as const);
      used = s === 'used';
      if (used) status = 'applied';
      else if (s === 'applied' || s === 'undone') status = s;
      else if (s === 'gone') status = 'stale';
    }
    if (draft?.applied === true && c.change.type === 'draft_plan' && status === 'open') status = 'applied';
    return { id: c.id, title: c.title, lands: c.lands ?? null, why: c.why, evidence: c.evidence, status, fromPlanId: c.change.type === 'draft_plan' ? (draft?.fromPlanId ?? null) : null, canApply: status === 'open' && newest && c.actionId !== null, canUndo: status === 'applied' && c.actionId !== null && !used, opens: c.change.type === 'draft_plan' && status === 'open' && newest ? 'plan_builder' : null };
  }

  /** The plan's next block and feel, live: neither is part of the review as written. */
  async function endOf(blockKey: string): Promise<Pick<TrainingReviewView, 'nextBlock' | 'feel'>> {
    const r = await deps.blockReview.recap({ blockKey }).catch(() => null);
    if (r === null) return { nextBlock: null, feel: null };
    const n = r.next;
    const rows = (n?.rows ?? []).map((x) => ({ exerciseId: x.exerciseId, name: x.name, text: `${x.from === null || x.from === x.to ? '' : `${formatNumber(x.from)} → `}${formatNumber(x.to)} ${x.unit}`, reason: x.reason ?? null }));
    rows.push(...(n?.changes ?? []).map((x) => ({ exerciseId: x.exerciseId, name: x.name, text: x.text, reason: x.reason })));
    const canStart = r.waiting && n?.status !== 'applied';
    // A block that is long over, never started from here: nothing to show.
    const nextBlock = n === null || (!canStart && n.status !== 'applied') ? null : { blockKey: r.blockKey, planId: r.planId, status: n.status, canStart, canUndo: n.status === 'applied' && n.made !== null, rows };
    return { nextBlock, feel: { blockKey: r.blockKey, value: r.feel } };
  }

  function weekOf(c: TrainingReviewContent, end: boolean): TrainingReviewView['week'] {
    const weeks = c.attendance ?? [];
    const of = end ? weeks : weeks.slice(-1);
    if (of.length === 0) return null;
    const done = of.reduce((n, w) => n + w.done, 0);
    const planned = of.every((w) => w.planned !== null) ? of.reduce((n, w) => n + (w.planned ?? 0), 0) : null;
    const count = `${String(done)}${planned === null ? '' : ` of ${String(planned)}`} ${(planned ?? done) === 1 ? 'session' : 'sessions'}`;
    return { text: end ? count : (c.weekLine ?? count), done, planned };
  }

  async function viewOf(c: TrainingReviewContent, subject: TrainingSubject, review: TrainingReview | null, newest: boolean): Promise<TrainingReviewView> {
    const coach = review?.coach.status;
    // Nothing stored: this run's own reason. A stored one with no answer was cut off or failed: never called offline.
    const unanswered: TrainingReviewState = review === null ? (missed?.status ?? 'none') : coach === 'offline' || coach === 'not_connected' ? coach : 'failed';
    const state: TrainingReviewState = asking && newest ? 'writing' : review !== null && reviewCoachSettled(review.coach) ? 'done' : unanswered;
    const draft = review !== null && c.changes.some((x) => x.change.type === 'draft_plan') ? await draftOf(review, subject) : null;
    const ends = trainingChartEnds(c);
    const byCoach = c.headline !== null || c.lead !== null;
    const lifts: TrainingLiftView[] = c.lifts.map((l) => ({
        exerciseId: l.exerciseId,
        name: l.name,
        line: trainingLiftLine(l, c.weeks.length),
        shown: trainingLiftLineByChart(l, c.weeks.length),
        status: reviewLiftSays(l),
        now: l.now,
        unit: l.unit ?? 'reps',
        estimate: l.metric === 'e1rm',
        chart: { slots: c.weeks.length + c.ahead, series: l.series, falls: l.trend === undefined ? lineFalls(l.series.filter((v): v is number => v !== null), l.lowerIsBetter) : l.trend === 'down', path: l.status === 'too_few' ? null : l.path, likely: l.likely, goal: l.goal?.value ?? null, flat: (l.trend === 'flat' || l.trend === 'stuck') && (l.sinceBest ?? 0) >= 2 ? { weeks: l.sinceBest ?? 0, word: l.trend === 'stuck' ? 'Stuck' : 'Flat' } : null, ...ends },
      }));
    const changes = await Promise.all(c.changes.map((x) => changeView(x, newest, draft)));
    const points = (c.points ?? []).map((p): TrainingPointView => {
      const lift = p.picture?.kind === 'lift' ? lifts.find((l) => p.picture?.kind === 'lift' && l.exerciseId === p.picture.exerciseId) : undefined;
      return { id: p.id, statement: p.statement, line: p.line, more: p.more, picture: p.picture?.kind === 'lift' ? (lift === undefined ? null : { kind: 'lift', lift }) : p.picture, change: changes.find((x) => x.id === p.changeId) ?? null };
    });
    const held = new Set(points.flatMap((p) => p.change?.id ?? []));
    const end = subject.end && subject.planId !== null ? await endOf(subject.planId) : { nextBlock: null, feel: null };
    return {
      title: `Coach review, ${localDateText(addDays(subject.weekMonday, 6))}`,
      points,
      otherChanges: changes.filter((x) => !held.has(x.id)),
      week: weekOf(c, subject.end),
      attendance: c.attendance ?? [],
      // Said only over the newest review, when the one due after it didn't come.
      notice: review !== null && newest && !asking && missed !== null ? TRAINING_REVIEW_COPY.failed : null,
      canAsk: newest && !asking,
      ...end,
      reviewId: review?.id ?? null,
      meta: trainingReviewMeta(c, subject.end),
      weekMonday: subject.weekMonday,
      toDate: addDays(subject.weekMonday, 6),
      end: subject.end,
      scope: c.block === null ? `last ${String(c.weeks.length)} ${c.weeks.length === 1 ? 'week' : 'weeks'}` : 'this block',
      blockKey: subject.end ? subject.planId : null,
      state,
      statusText: state === 'none' || state === 'done' ? null : TRAINING_REVIEW_COPY[state],
      why: missed?.why ?? null,
      reason: asking || !newest ? null : missed !== null ? failedReason(missed.status, missed.why ?? null) : failedReason(state, null),
      headline: c.headline ?? c.codeHeadline,
      // Never the coach's words under code's headline, or the other way round.
      lead: byCoach ? (c.headline === null ? null : c.lead) : c.codeLead,
      by: c.headline === null ? 'code' : 'coach',
      lifts,
      muscles: c.muscles.map((m) => ({ group: m.group, perWeek: m.perWeek, range: m.range, status: m.status, text: m.range === null ? `${m.group} ${String(m.perWeek)}` : `${m.group} ${String(m.perWeek)} of ${String(m.range.min)}` })),
      changes,
    };
  }

  /** A change in a stored review of Ben's, and whether that review is his newest. */
  async function find(reviewId: string, changeId: string) {
    const owner = await deps.profile();
    const r = owner === null ? null : await repos().reviews.get(reviewId).catch(() => null);
    const c = r?.training?.changes.find((x) => x.id === changeId);
    if (owner === null || r === null || r.ownerId !== owner.id || c === undefined) return null;
    return { review: r, change: c, newest: (await stored(owner.id, 6))[0]?.id === r.id };
  }

  const mark = (reviewId: string, changeId: string, status: ReviewAnswer): Promise<TrainingReview | null> =>
    change(reviewId, `training-review-mark:${deriveId(`${reviewId}|${changeId}|${status}`)}`, (r) => (r.training === undefined ? null : { ...r, training: { ...r.training, changes: r.training.changes.map((c) => (c.id === changeId ? { ...c, status, answeredAtUtc: deps.now().utc } : c)) } }));

  const stale: ReviewChangeOutcome = { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };

  return {
    /** Called whenever a review moves (stored, answered, a tap). */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** On app open, after the weekly review. Never throws. */
    runOnOpen(): Promise<TrainingReviewNow> {
      return start(false);
    },

    /** `Review now` and `Try again`: joins a run already out; the same data settled before asks nothing. */
    async reviewNow(): Promise<TrainingReviewNow> {
      // A run on open may have had nothing due; what Ben asked for still runs.
      if (running !== null) {
        const r = await running;
        if (r.kind === 'reviewed' || r.kind === 'not_reviewed') return r;
      }
      return start(true);
    },

    /** The review to show: the one asked for, else the newest, else live figures with code's verdict. Null: nothing logged. Local only. */
    async view(which?: string | BlockRecapRef): Promise<TrainingReviewView | null> {
      const owner = await deps.profile();
      if (owner === null) return null;
      const all = await stored(owner.id);
      if (typeof which === 'object') {
        const blocks = (await deps.blocks.raw().catch(() => null))?.blocks ?? [];
        const block = 'current' in which ? blocks.find((b) => b.current) : blocks.find((b) => ('blockKey' in which ? b.key === which.blockKey : b.planIds.includes(which.planId)));
        if (block === undefined) return null;
        // A plan still running has the weekly review; one that is over has its own, else its figures.
        if (!block.current || block.week.done) {
          const own = all.find((r) => r.subject.kind === 'training' && r.subject.end && r.subject.planId === block.key);
          if (own?.training !== undefined && own.subject.kind === 'training') return viewOf(own.training, own.subject, own, own.id === all[0]?.id);
          const g = await gather(true, block).catch(() => null);
          return g === null ? null : viewOf(g.facts, g.subject, null, block.current);
        }
      }
      const reviewId = typeof which === 'string' ? which : undefined;
      const r = reviewId === undefined ? all[0] : (all.find((x) => x.id === reviewId) ?? (await repos().reviews.get(reviewId).catch(() => null)));
      if (r?.training !== undefined && r.ownerId === owner.id && r.subject.kind === 'training') return viewOf(r.training, r.subject, r, r.id === all[0]?.id);
      if (reviewId !== undefined) return null;
      const g = await gather(true).catch(() => null);
      return g === null || g.facts.sessions === 0 ? null : viewOf(g.facts, g.subject, null, true);
    },

    /** For the muscle figure; undefined: not said. */
    async gender(): Promise<'male' | 'female' | undefined> {
      const owner = await deps.profile();
      return owner === null ? undefined : (await repos().trainingProfiles.get(owner.id).catch(() => null))?.about.gender;
    },

    /** Earlier reviews, newest first (`Past reviews`); weekly and block ones made before are still in their own lists. */
    async past(): Promise<{ reviewId: string; meta: string; headline: string; dateText: string; /** The last day it covers. */ toDate: string; /** Who wrote the headline. */ by: 'coach' | 'code'; /** The plan it closes. */ endOf: string | null }[]> {
      const owner = await deps.profile();
      if (owner === null) return [];
      return (await stored(owner.id)).flatMap((r) => (r.training === undefined || r.subject.kind !== 'training' ? [] : [{ reviewId: r.id, endOf: r.subject.end ? r.subject.planId : null, toDate: addDays(r.subject.weekMonday, 6), meta: trainingReviewMeta(r.training, r.subject.end), headline: r.training.headline ?? r.training.codeHeadline, by: r.training.headline === null ? ('code' as const) : ('coach' as const), dateText: localDateText(addDays(r.subject.weekMonday, 6)) }]));
    },

    /** Library › Changes: what Ben applied from these reviews, newest first, with Undo while it still works. */
    async made(limit = 12): Promise<{ reviewId: string; dateText: string; change: TrainingChangeView }[]> {
      const owner = await deps.profile();
      if (owner === null) return [];
      const out: { reviewId: string; dateText: string; change: TrainingChangeView }[] = [];
      for (const r of await stored(owner.id, limit)) {
        if (r.subject.kind !== 'training') continue;
        for (const c of r.training?.changes ?? []) {
          if (c.actionId === null || c.status === 'skipped') continue;
          const v = await changeView(c, false, null);
          if (v.status === 'applied' || v.status === 'undone') out.push({ reviewId: r.id, dateText: localDateText(addDays(r.subject.weekMonday, 6)), change: v });
        }
      }
      return out;
    },

    /** Ben's Apply. A second tap, or one after a restart, changes nothing more. */
    async apply(reviewId: string, changeId: string): Promise<ReviewChangeOutcome> {
      const f = await find(reviewId, changeId);
      if (f === null || f.change.actionId === null) return stale;
      if (f.change.status === 'applied') return { ok: true };
      if (f.change.status !== 'open' || !f.newest) return stale;
      const info = await infoOf();
      const from = await deps.changes.sourceOf(f.change.actionId);
      const plan = from === null ? await planDays(info) : await nextWorkouts([from], info);
      const siblings = (f.review.training?.changes ?? []).flatMap((c) => (c.id === changeId ? [] : (c.actionId ?? [])));
      const actionId = (await deps.changes.renewed({ actionId: f.change.actionId, siblings, change: f.change.change, plan: from === null ? plan : null })) ?? f.change.actionId;
      // Kept with the change first: a force-close after the plan's write still finds it.
      if (actionId !== f.change.actionId && (await change(reviewId, `training-review-renew:${actionId}`, (r) => (r.training === undefined ? null : { ...r, training: { ...r.training, changes: r.training.changes.map((c) => (c.id === changeId ? { ...c, actionId } : c)) } }))) === null) return { ok: false, reason: 'failed', message: REVIEW_CHANGE_COPY.failed };
      const o = await deps.changes.apply(actionId, f.change.change, harderOn(f.change.change, plan));
      if (o.ok) await mark(reviewId, changeId, 'applied');
      else if (o.reason === 'stale') await mark(reviewId, changeId, 'stale');
      emit();
      return o;
    },

    async skip(reviewId: string, changeId: string): Promise<boolean> {
      const f = await find(reviewId, changeId);
      if (f?.change.status !== 'open') return f?.change.status === 'skipped';
      const r = await mark(reviewId, changeId, 'skipped');
      emit();
      return r !== null;
    },

    async undo(reviewId: string, changeId: string): Promise<boolean> {
      const f = await find(reviewId, changeId);
      if (f === null || f.change.actionId === null) return false;
      if (f.change.status === 'undone') return true;
      const ok = await deps.changes.undo(f.change.actionId);
      if (ok) await mark(reviewId, changeId, 'undone');
      emit();
      return ok;
    },
  };
}

export type TrainingReviewService = ReturnType<typeof createTrainingReviewService>;
