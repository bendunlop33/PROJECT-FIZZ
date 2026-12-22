import { earlierWorkOf, otherContextSessions, type WorkContext } from '../in-session-fatigue';
import type { HistoryLike } from '../history-summary';
import {
  BUILDER_GROUPS,
  builderGroupOfMuscleGroup,
  muscleGroupOf,
  type ActivityKind,
  type BuilderMuscleInfo,
  type EquipmentKind,
  type LiftTarget,
  type Load,
  type LoadConvention,
  type MuscleGroup,
  type ReviewFact,
  type SessionFeelValue,
  type SetType,
  type TrainingGoal,
  type WeightUnit,
} from '@fizz/schemas';
import { addDays, localDateOf, weekdayIndexOfDate, localHourUtcMs, localMidnightUtcMs, localWeekBounds } from '../calendar';
import { comparableItems, isMachineLoad, type LoggedItem } from '../comparable-item';
import { isSetCountable } from '../exclusions';
import { e1rmConventionAllowed, estimateOneRepMax, roundEstimate } from '../progress/e1rm';
import { planDaysDoneThisWeek, plannedRepsOf, planWeekOf, pausedInWeek, type PlanWeekDay } from '../progress/plan-tracker';
import { toProgressSession } from '../progress/projection';
import { addMuscleSets, directRange, leadMuscleGroup, MUSCLE_FLAG_CEILING, MUSCLE_SET_RANGES, type MuscleSetTotals } from '../progress/muscle-sets';
import { isInHistory } from '../session/deletion';
import { toMs } from '../time';
import type { HealthDailyValue } from '../health';
import { activityGroupTotals, weekHealthFacts, type ActivityGroupTotal, type WeekHealthFacts } from '../health-uses';
import { noProgressStall, stallOffer, STALL_RULES } from '../stall';
import { convertMass } from '../units';

/**
 * The weekly review's facts (workout-builder-v3 §6, §6.1, §6.2; Ben 20–21 Oct). Pure, from stored
 * records only (rule 6: no scores, no recovery numbers, no predictions; an est. 1RM is always flagged an
 * estimate). The coach adds judgement on top; it never supplies a number.
 *
 * - **Consistency first** (Ben, 21 Oct): plan days done vs planned for the week (the same count as
 *   Progress's consistency card and Library › Your plan: `planDaysDoneThisWeek`, `planWeekOf`, paused
 *   days left out), and the last 6 weeks the same way. With no plan, Profile's days-a-week aim is the
 *   plan; with neither, workouts only. Runs are counted separately. Missed plan days are named, never scored.
 *   (Ben, 8 Nov) Health strength workouts of their own count as workouts and days trained, as Training counts them.
 * - **Sets per muscle**, by the builder's one counting convention (workout-builder-v3 §3.7,
 *   `builderGroupOf`): each exercise's completed working sets count in full for the group of its first
 *   primary muscle that has a builder group; secondary muscles get nothing. Against the plan's planned
 *   sets and the goal range (playbook V4, Coaching knowledge).
 * - **Lifts Ben chose** (default: the plan's main lifts; up to 6): a trend of est. 1RM (labelled), best
 *   set, or reps for bodyweight work; an assisted lift is better with less assistance. The lift target,
 *   when one is set, is a level line with was → now → target (the stored facts; Progress v3's lift chart is `liftsView`).
 * - **Flags**: stalled lifts (ST2, Ben 2 Nov: no new best for ≥ 3 sessions and ≥ 3 weeks, deload workouts skipped;
 *   the shared `noProgressStall`), each with ST3's one offer (`stallOffer`: rep scheme first; 2+ stalled → deload;
 *   none on a pain-flagged lift), shown only in the review Ben opens; RPE against the sessions' own targets; Ben's
 *   `How did it feel?`; and (§6.1 feedback loop) the same edit repeated on a plan-day template.
 */

export const WEEKLY_REVIEW = {
  /** Weeks in the consistency bars (this one included). */
  weeks: 6,
  /** Points on a lift's trend line. */
  liftPoints: 12,
  /** How far back a lift's trend (and the stall check) reads. */
  trendWeeks: 16,
  /** No new best over this many sessions (and `STALL_RULES.noBestWeeks` weeks): a stalled lift (ST2). */
  stalledSessions: STALL_RULES.noBestSessions,
  /** The same edit in this many newest workouts from a template suggests updating it (§6.1). */
  repeatedEdit: 2,
  /** Lifts on Progress › Reviews (Ben, 21 Oct). */
  maxLifts: 6,
  /** Sunday from this local hour reviews the week now ending (§6.1 "Sunday evening"). */
  sundayEveningHour: 18,
  /** A template tweak keeps an exercise between these working sets, changing it by at most `maxStep`. */
  setsMin: 1,
  setsMax: 8,
  maxStep: 2,
} as const;
const W = WEEKLY_REVIEW;

/**
 * Weekly direct working sets per muscle group by goal (playbook-v1 rule 1 / volume-by-frequency V4; Coaching
 * knowledge). The low edge a group is judged against is `directRange` (Muscle 6, 4 when other lifts already cover ≥ 6
 * assisted sets, 10 for a priority group; Strength 4). The high edge stays where it was: Muscle 20 (the top of the
 * approved range; no approved rule calls 11–20 too much), Strength 10. `both` uses the muscle band.
 */
export const WEEKLY_SET_RANGE: Readonly<Record<TrainingGoal, { min: number; max: number }>> = {
  muscle: { min: MUSCLE_SET_RANGES.muscle.min, max: MUSCLE_FLAG_CEILING },
  strength: { ...MUSCLE_SET_RANGES.strength },
  both: { min: MUSCLE_SET_RANGES.muscle.min, max: MUSCLE_FLAG_CEILING },
};

// ---------------------------------------------------------------------------
// Inputs

const WORKING: ReadonlySet<SetType> = new Set(['working', 'top', 'backoff']);

export interface ReviewSet {
  setType: SetType;
  load: Load | null;
  reps: number | null;
  rpe: number | null;
  /** The set's own target RPE when it had one (never assumed). */
  targetRpe: number | null;
  /** False when Ben marked it (`Spotted`, `Pain`, `Form broke`, `Other equipment`): never a best. */
  counts: boolean;
}

export interface ReviewExercise {
  exerciseId: string;
  name: string;
  equipmentKind: EquipmentKind | null;
  /** The equipment item it was done on (Progress v3's same-machine rule for stacks and plate-loaded machines); absent or null: none recorded. */
  equipmentId?: string | null;
  /** Completed sets with a result, in order. */
  sets: readonly ReviewSet[];
  /**
   * Working sets the workout was set up with (Ben's edits before Start included): the template comparison. Null when
   * Ben didn't set them himself (`SessionPlanDay.notEdited`: Today's card, a Time fit): never read as his edit (D1;
   * review v5offers B1).
   */
  plannedWorking: number | null;
  /** (SF1, Ben 8 Nov) What was done before it in that workout (`earlierWorkOf`); absent: order unknown (imported). */
  context?: WorkContext;
  /** (Ben, 22 Dec, ET9) Done on an Easier day, not all of the plan done: skipped by the stall check. */
  easier?: true;
}

export interface ReviewSession {
  sessionId: string;
  name: string | null;
  /** Local date (Ben's zone, or an import's own date). */
  date: string;
  startedMs: number;
  startedAtUtc: string;
  routineId: string | null;
  /** The plan-day template it was started from (§4.2), if any. */
  template: { routineId: string } | null;
  feel: SessionFeelValue | null;
  exercises: readonly ReviewExercise[];
  /**
   * (Progress v3, Ben 21 Oct) Reps the workout planned: each planned working set's target reps (a single
   * target, or the low end of a range), warm-ups, sets added in the workout and sets taken out before Start
   * left out. Null: nothing planned in reps (an empty start, an import).
   */
  plannedReps: number | null;
  /** Reps done in working sets, sets Ben added included (so the % can go over 100). */
  doneReps: number;
  /**
   * (Ben, 26 Oct; ADR 0016) Imported (FitNotes): its sets are earlier history a new best must beat, but it never
   * claims a `New best` itself (no ring, Summary line or record). Absent: logged in the app.
   */
  imported?: true;
  /** (ST2, Ben 2 Nov) Done in the plan's deload week: never counts towards (or breaks) a stall. */
  deload?: true;
  /** (Ben, 22 Dec) What he chose at Start; absent: as planned. */
  effort?: 'easier' | 'harder';
}

/** A finished workout as the review reads it (corrections applied; null when it isn't in history). */
export function reviewSessionOf(a: HistoryLike, ownerTz: string, nowMs: number): ReviewSession | null {
  if (!isInHistory(a.session)) return null;
  const p = toProgressSession(a, ownerTz, nowMs);
  if (p === null) return null;
  const targetRpe = new Map<string, number>();
  for (const s of a.sets) if (s.planned.rpe != null) targetRpe.set(s.id, s.planned.rpe);
  const planned = new Map<string, number>();
  for (const s of a.sets) {
    if (s.setType === 'warmup' || s.status === 'deleted' || s.pairedWithSetId !== null || s.skippedBy === 'before_start') continue;
    planned.set(s.sessionExerciseId, (planned.get(s.sessionExerciseId) ?? 0) + 1);
  }
  const removed = new Set(a.exercises.filter((e) => e.removed !== undefined).map((e) => e.id));
  const notEdited = new Set(a.session.planDay?.notEdited ?? []);
  // The same count as the Summary's `156 of 170 planned reps` (`plannedRepsOf`).
  const reps = plannedRepsOf(a);
  return {
    sessionId: p.sessionId,
    name: p.name,
    date: p.date,
    startedMs: p.startedMs,
    startedAtUtc: p.startedAtUtc,
    routineId: a.session.routineId ?? null,
    template: a.session.planDay?.templateRoutineId != null ? { routineId: a.session.planDay.templateRoutineId } : null,
    feel: a.session.feel?.value ?? null,
    plannedReps: reps.planned,
    doneReps: reps.done,
    ...(p.source === 'import' ? { imported: true as const } : {}),
    ...(a.session.deload !== undefined ? { deload: true as const } : {}),
    ...(a.session.startChoice === undefined || a.session.startChoice.effort === 'as_planned' ? {} : { effort: a.session.startChoice.effort }),
    exercises: p.exercises
      .filter((e) => !removed.has(e.sessionExerciseId))
      .map((e) => ({
        exerciseId: e.exerciseId,
        name: e.exerciseName,
        equipmentKind: e.equipmentKind,
        equipmentId: e.equipmentId,
        plannedWorking: notEdited.has(e.exerciseId) ? null : (planned.get(e.sessionExerciseId) ?? 0),
        ...(e.easier === true ? { easier: true as const } : {}),
        ...((): { context?: WorkContext } => {
          const context = earlierWorkOf(a, e.exerciseId);
          return context === null ? {} : { context };
        })(),
        sets: e.sets.map((s) => ({ setType: s.setType, load: s.load, reps: s.reps, rpe: s.rpe, targetRpe: targetRpe.get(s.setId) ?? null, counts: isSetCountable(s, 'record') })),
      })),
  };
}

export interface ReviewPlanDay extends PlanWeekDay {
  name: string;
}

/** A plan Ben had in use (now or before): its days, when it was applied, until when, its paused dates. */
export interface ReviewPlan {
  planId: string;
  appliedAtUtc: string;
  /** Ended or superseded at; null while in use. */
  untilUtc: string | null;
  days: readonly ReviewPlanDay[];
  pausedDates: ReadonlySet<string>;
}

/** A plan-day template of the plan in use now. */
export interface ReviewTemplate {
  planId: string;
  routineId: string;
  name: string;
  version: number;
  /** `topReps`: the reps of its top set (the first `top` working set, else the first working set): a single target, or the low end. */
  exercises: readonly { exerciseId: string; name: string; workingSets: number; topReps?: number | null }[];
}

export interface ReviewActivity {
  id: string;
  date: string;
  kind: ActivityKind;
  status: 'done' | 'planned';
  distanceM: number | null;
  /** (Ben, 27 Oct) Its duration, for the grouped activity facts; absent: not known. */
  durationS?: number | null;
  /** Health's workout type when read from Apple Health (a walk, a rowing session, watch strength not linked). */
  healthType?: number | null;
  /** Read from Apple Health (a linked watch workout is never listed: it is the workout). */
  fromHealth?: boolean;
}

export interface WeeklyReviewInput {
  /** The plan week reviewed (local Monday). */
  monday: string;
  nowMs: number;
  tz: string;
  /** Finished workouts (any order), reaching back at least `trendWeeks`. */
  sessions: readonly ReviewSession[];
  plans: readonly ReviewPlan[];
  /** Profile's days a week; null: not set. */
  aim: number | null;
  goal: TrainingGoal | null;
  /** (Ben, 1 Nov) Priority muscle groups (a builder plan's picks); absent: none. Their range is 10–20. */
  priorities?: readonly MuscleGroup[];
  /** Muscles and kind per exercise (catalogue or Ben's own). */
  info: (exerciseId: string) => BuilderMuscleInfo | null;
  /** The lifts Ben chose (or the plan's main lifts), in order; capped at 6. */
  lifts: readonly string[];
  /** Lift targets in use (the setting on); empty otherwise. */
  liftTargets: readonly LiftTarget[];
  activities: readonly ReviewActivity[];
  templates: readonly ReviewTemplate[];
  /** Exercises with an active pain flag: never a tweak (rule 9). */
  painFlagged: ReadonlySet<string>;
  /**
   * (Rule 9, 8 Nov) Per exercise, the workouts a pain flag held (the report workout and the next one,
   * `painHeldSessions`): skipped by the stall check like deload workouts. Absent: none.
   */
  painHeld?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Ben's unit: a lift's trend is in it unless its target says otherwise. */
  unit: WeightUnit;
  /** (Ben, 27 Oct) Sleep and resting heart rate from Apple Health, a value a day; absent or empty: none (switches off). */
  health?: { sleep: readonly HealthDailyValue[]; restingHeartRate: readonly HealthDailyValue[] };
  /**
   * (Ben, 8 Nov) Health strength workouts of their own (`healthStrengthSessions`: none linked to or overlapping an app
   * or imported workout, none Ben unlinked or marked `Not it`), counted in the week's workouts and days trained as
   * Progress › Training and Consistency count them. Never a plan day, never in sets, lifts or muscles. Absent: none.
   */
  healthSessions?: readonly ReviewHealthSession[];
}

/** A Health strength workout counted as a session (counts only). */
export interface ReviewHealthSession {
  /** Local date. */
  date: string;
  startedMs: number;
  /** Health's label: `Strength`. */
  name: string;
}

// ---------------------------------------------------------------------------
// Facts

export interface ReviewWeekCount {
  monday: string;
  /** Plan days done (with a plan), days trained (with an aim only), else workouts. */
  done: number;
  /** Null with no plan in use and no aim. */
  planned: number | null;
  workouts: number;
  runs: number;
}

export interface LiftPoint {
  sessionId: string;
  date: string;
  /** What the line plots: the est. 1RM, the set's load, or reps. */
  value: number;
  /** The set behind it (load in the trend's unit). */
  load: Load | null;
  reps: number;
}

export type LiftMetric = 'e1rm' | 'best_set' | 'reps';

export interface LiftTrend {
  exerciseId: string;
  name: string;
  metric: LiftMetric;
  /** Null for reps. */
  unit: WeightUnit | null;
  convention: LoadConvention | null;
  /** Assisted: less assistance is stronger. */
  lowerIsBetter: boolean;
  /** Oldest first, at most 12. */
  points: LiftPoint[];
  target: { value: number; reps: number; kind: LiftTarget['kind'] } | null;
  was: { value: number; isEstimate: boolean } | null;
  /** The newest point's value; null with none. */
  now: number | null;
}

export interface GroupSets {
  group: MuscleGroup;
  sets: number;
  /** The plan's working sets for the week; null with no plan, or a part-paused week. */
  planned: number | null;
  range: { min: number; max: number } | null;
}

export interface TemplateEdit {
  routineId: string;
  routineName: string;
  expectedVersion: number;
  exerciseId: string;
  exerciseName: string;
  sessions: number;
  fromSets: number;
  toSets: number;
}

export interface WeeklyFacts {
  monday: string;
  /** The week is over (false: reviewed on Sunday evening, or a live view of this week). */
  complete: boolean;
  basis: 'plan' | 'aim' | 'none';
  /** This week: same shape as `weeks`' last entry. */
  week: ReviewWeekCount;
  /** Day dots: each plan day (done or not), else each workout done. */
  days: { name: string; done: boolean; date: string | null }[];
  /**
   * Plan days not done, named: only once the week is over, at most `missedCount`, and only when no day of
   * the week was paused (plan days aren't dated, pauses are; review b3-wave3-truth B4, SP1).
   */
  missed: string[];
  /** Plan days missed (planned − done) once the week is over; 0 before then or with no plan. */
  missedCount: number;
  /** The last 6 weeks, oldest first, this one last. */
  weeks: ReviewWeekCount[];
  groups: GroupSets[];
  lifts: LiftTrend[];
  runs: { count: number; distanceM: number | null };
  /** (Ben, 27 Oct) Every other activity done this week (Ben's and Apple Health's), grouped by type. Never lifting. */
  activities: ActivityGroupTotal[];
  /** (Ben, 27 Oct) The week's sleep average and resting heart rate start → end from Apple Health; null with none. */
  health: WeekHealthFacts | null;
  rpe: { sessions: number; mean: number; target: number | null } | null;
  /**
   * ST2's stalled lifts; `sessions`: sessions with no new best. `offer` (ST3): what Ben is offered if he asks from the
   * review (rep scheme first; `deload` when 2+ lifts stalled); null on a pain-flagged lift; absent when read back from
   * stored facts. Never applied here.
   */
  stalled: { exerciseId: string; name: string; sessions: number; offer?: 'rep_scheme' | 'deload' | null }[];
  feel: { easy: number; good: number; hard: number };
  edits: TemplateEdit[];
  /** Any finished workout up to the week's end. */
  hasHistory: boolean;
  /** Workouts in the week. */
  workoutIds: string[];
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** The week a review is due for on this open (§6.1): from Sunday evening, this week; otherwise the week just ended. */
export function weeklyReviewWeek(nowMs: number, tz: string): string {
  const { mondayLocalDate } = localWeekBounds(nowMs, tz);
  const sunday = addDays(mondayLocalDate, 6);
  return nowMs >= localHourUtcMs(sunday, W.sundayEveningHour, tz) ? mondayLocalDate : addDays(mondayLocalDate, -7);
}

/** First-primary-muscle groups of a workout (as Up next and the plan count, `workoutGroupsOf`). */
function workoutGroups(s: ReviewSession, info: WeeklyReviewInput['info']): Map<MuscleGroup, number> {
  const out = new Map<MuscleGroup, number>();
  for (const e of s.exercises) {
    const first = info(e.exerciseId)?.primaryMuscles[0];
    const g = first === undefined ? null : muscleGroupOf(first);
    const n = e.sets.filter((x) => x.setType !== 'warmup').length;
    if (g !== null && n > 0) out.set(g, (out.get(g) ?? 0) + n);
  }
  return out;
}

function weekBounds(monday: string, tz: string): { startMs: number; endMs: number } {
  return { startMs: localMidnightUtcMs(monday, tz), endMs: localMidnightUtcMs(addDays(monday, 7), tz) };
}

const inWeek = (s: ReviewSession, monday: string): boolean => s.date >= monday && s.date <= addDays(monday, 6);

function planFor(plans: readonly ReviewPlan[], startMs: number, endMs: number): ReviewPlan | null {
  let best: ReviewPlan | null = null;
  for (const p of plans) {
    const from = toMs(p.appliedAtUtc);
    const until = p.untilUtc === null ? Infinity : toMs(p.untilUtc);
    if (from >= endMs || until <= startMs || p.days.length === 0) continue;
    if (best === null || from > toMs(best.appliedAtUtc)) best = p;
  }
  return best;
}

/**
 * One week's count (the consistency card's): the plan in use that week, its days done (routine ID → the
 * start of the workout that did it), and the plan days that count after pauses. Pure.
 */
export function reviewWeekCount(input: WeeklyReviewInput, monday: string): { count: ReviewWeekCount; plan: ReviewPlan | null; done: Map<string, string> } {
  return weekCount(input, monday);
}

function weekCount(input: WeeklyReviewInput, monday: string): { count: ReviewWeekCount; plan: ReviewPlan | null; done: Map<string, string> } {
  const { startMs, endMs } = weekBounds(monday, input.tz);
  const sessions = input.sessions.filter((s) => inWeek(s, monday));
  // (Ben, 8 Nov) Health strength workouts of their own count as workouts and days trained, never as plan days.
  const health = healthInWeek(input, monday);
  const workoutCount = sessions.length + health.length;
  const runs = input.activities.filter((a) => a.status === 'done' && a.kind === 'run' && a.date >= monday && a.date <= addDays(monday, 6)).length;
  const plan = planFor(input.plans, startMs, endMs);
  if (plan !== null) {
    const workouts = sessions.map((s) => ({ sessionId: s.sessionId, routineId: s.routineId, startedAtUtc: s.startedAtUtc, groups: workoutGroups(s, input.info) }));
    const done = planDaysDoneThisWeek({ days: plan.days, appliedAtUtc: plan.appliedAtUtc, workouts, nowMs: Math.min(input.nowMs, endMs - 1), tz: input.tz });
    const paused = pausedInWeek(monday, plan.pausedDates);
    const planned = paused >= 7 ? null : planWeekOf(plan.days.length, done.size, paused);
    return { count: { monday, done: done.size, planned, workouts: workoutCount, runs }, plan, done };
  }
  const days = new Set([...sessions.map((s) => s.date), ...health.map((h) => h.date)]).size;
  // An aim stays the aim: 4 days against 3 reads `4 of 3`, as the consistency card's `4/3` (review b3-wave3-truth S2).
  if (input.aim !== null && input.aim > 0) return { count: { monday, done: days, planned: input.aim, workouts: workoutCount, runs }, plan: null, done: new Map() };
  return { count: { monday, done: workoutCount, planned: null, workouts: workoutCount, runs }, plan: null, done: new Map() };
}

/** The week's Health strength sessions, oldest first; none started after now (as Consistency). */
function healthInWeek(input: Pick<WeeklyReviewInput, 'healthSessions' | 'nowMs'>, monday: string): ReviewHealthSession[] {
  const sunday = addDays(monday, 6);
  return (input.healthSessions ?? []).filter((h) => h.date >= monday && h.date <= sunday && h.startedMs <= input.nowMs).sort((a, b) => a.startedMs - b.startedMs);
}

// ---- lifts

interface Candidate {
  sessionId: string;
  date: string;
  value: number;
  load: Load | null;
  reps: number;
}

/** The trend's terms for a lift: its newest load convention and the unit it is shown in. */
function liftTerms(sessions: readonly ReviewSession[], exerciseId: string, target: LiftTarget | null, unit: WeightUnit): { convention: LoadConvention | null; unit: WeightUnit; kind: EquipmentKind | null } {
  for (let i = sessions.length - 1; i >= 0; i -= 1) {
    const ex = sessions[i]?.exercises.find((e) => e.exerciseId === exerciseId);
    const set = ex?.sets.find((s) => WORKING.has(s.setType) && s.load !== null);
    if (ex !== undefined && set?.load != null) return { convention: set.load.convention, unit: target?.load.unit ?? unit, kind: ex.equipmentKind };
  }
  return { convention: null, unit: target?.load.unit ?? unit, kind: null };
}

function metricFor(convention: LoadConvention | null, kind: EquipmentKind | null, target: LiftTarget | null): { metric: LiftMetric; lowerIsBetter: boolean; minReps: number } {
  if (convention === null || convention === 'bodyweight') return { metric: 'reps', lowerIsBetter: false, minReps: 1 };
  if (convention === 'assistance') return { metric: 'best_set', lowerIsBetter: true, minReps: 1 };
  if (target?.kind === 'weight_reps') return { metric: 'best_set', lowerIsBetter: false, minReps: target.reps };
  if (e1rmConventionAllowed(convention, kind)) return { metric: 'e1rm', lowerIsBetter: false, minReps: 1 };
  return { metric: 'best_set', lowerIsBetter: false, minReps: 1 };
}

/** One session's point for a lift, or null when it had no set that counts in these terms. */
function sessionPoint(s: ReviewSession, exerciseId: string, terms: { convention: LoadConvention | null; unit: WeightUnit }, m: { metric: LiftMetric; lowerIsBetter: boolean; minReps: number }): Candidate | null {
  let best: Candidate | null = null;
  for (const ex of s.exercises) {
    if (ex.exerciseId !== exerciseId) continue;
    for (const set of ex.sets) {
      if (!WORKING.has(set.setType) || !set.counts || set.reps === null || set.reps < 1) continue;
      let c: Candidate;
      if (m.metric === 'reps') {
        if (set.load !== null && set.load.convention !== 'bodyweight') continue;
        c = { sessionId: s.sessionId, date: s.date, value: set.reps, load: set.load, reps: set.reps };
      } else {
        if (set.load === null || set.load.convention !== terms.convention || set.reps < m.minReps) continue;
        const v = convertMass({ value: set.load.value, unit: set.load.unit }, terms.unit).value;
        const load: Load = { value: roundEstimate(v, terms.unit), unit: terms.unit, convention: set.load.convention };
        if (m.metric === 'e1rm') {
          const e = estimateOneRepMax({ value: v, unit: terms.unit, convention: set.load.convention }, set.reps, ex.equipmentKind);
          if (!e.eligible) continue;
          c = { sessionId: s.sessionId, date: s.date, value: e.value, load, reps: set.reps };
        } else c = { sessionId: s.sessionId, date: s.date, value: load.value, load, reps: set.reps };
      }
      if (best === null) best = c;
      else {
        const better = m.lowerIsBetter ? c.value < best.value || (c.value === best.value && c.reps > best.reps) : c.value > best.value || (c.value === best.value && c.reps > best.reps);
        if (better) best = c;
      }
    }
  }
  return best;
}

/** A lift's workouts, oldest first, with only its rows on the item last used (an imported row has none recorded). */
function onOneItem(sessions: readonly ReviewSession[], exerciseId: string): ReviewSession[] {
  const itemOf = (s: ReviewSession, e: ReviewExercise): LoggedItem | null => {
    const load = e.sets.find((x) => WORKING.has(x.setType) && x.load !== null)?.load;
    return load == null ? null : { equipmentId: e.equipmentId ?? null, equipmentKind: e.equipmentKind, convention: load.convention, imported: s.imported === true };
  };
  const items = sessions.flatMap((s) => (s.imported === true ? [] : s.exercises.flatMap((e) => (e.exerciseId === exerciseId ? (itemOf(s, e) ?? []) : []))));
  const last = items.at(-1);
  if (last === undefined || !isMachineLoad(last.convention, last.equipmentKind)) return [...sessions];
  return sessions.map((s) => ({ ...s, exercises: s.exercises.filter((e) => {
    const item = e.exerciseId === exerciseId ? itemOf(s, e) : null;
    return item === null || comparableItems(item, last);
  }) }));
}

/**
 * (22 Dec, Training review) One lift's session points in the weekly review's own terms, oldest first: est. 1RM, best
 * set or reps, in the goal's unit when the goal is in the lift's convention (`goal` null: it isn't, or none is set).
 * On a machine, only the sets on the item he last used for it count (`comparableItems`). Null: nothing that counts.
 */
export function reviewLiftPoints(sessions: readonly ReviewSession[], exerciseId: string, target: LiftTarget | null, unit: WeightUnit): { metric: LiftMetric; lowerIsBetter: boolean; unit: WeightUnit | null; goal: LiftTarget | null; points: { sessionId: string; date: string; value: number; reps: number }[] } | null {
  const own = onOneItem(sessions.filter((s) => s.exercises.some((e) => e.exerciseId === exerciseId)).sort((a, b) => a.startedMs - b.startedMs), exerciseId);
  const terms = liftTerms(own, exerciseId, target, unit);
  const goal = target !== null && terms.convention === target.load.convention ? target : null;
  const m = metricFor(terms.convention, terms.kind, goal);
  const points = own.map((s) => sessionPoint(s, exerciseId, terms, m)).filter((c): c is Candidate => c !== null);
  if (points.length === 0) return null;
  return { metric: m.metric, lowerIsBetter: m.lowerIsBetter, unit: m.metric === 'reps' ? null : terms.unit, goal, points: points.map(({ sessionId, date, value, reps }) => ({ sessionId, date, value, reps })) };
}

const EPS = 1e-6;

const mondayOf = (date: string): string => addDays(date, -weekdayIndexOfDate(date));

/**
 * ST2 (Ben, 2 Nov; the shared `noProgressStall`): no new best over the last ≥ 3 points and ≥ 3 weeks. `points`
 * oldest first; a point with `skip` (deload) never counts or breaks the run. Better = a higher value (lower when
 * `lowerIsBetter`), then more reps at the same value.
 */
export function liftStall(points: readonly { value: number; reps?: number; date: string; skip?: boolean }[], lowerIsBetter: boolean): ReturnType<typeof noProgressStall> {
  const cmp = (a: { value: number; reps?: number }, b: { value: number; reps?: number }): number => {
    const d = lowerIsBetter ? b.value - a.value : a.value - b.value;
    if (Math.abs(d) > EPS) return d;
    return (a.reps ?? 0) - (b.reps ?? 0);
  };
  return noProgressStall(points.map((p) => ({ value: p, week: mondayOf(p.date), ...(p.skip === true ? { skip: true } : {}) })), cmp);
}

export function isStalled(points: readonly { value: number; reps?: number; date: string; skip?: boolean }[], lowerIsBetter: boolean): boolean {
  return liftStall(points, lowerIsBetter).state === 'stalled';
}

function liftSeries(input: WeeklyReviewInput, exerciseId: string, endDate: string, target: LiftTarget | null): { trend: Omit<LiftTrend, 'name'>; all: Candidate[] } | null {
  const from = addDays(endDate, -7 * W.trendWeeks + 1);
  const sessions = input.sessions.filter((s) => s.date >= from && s.date <= endDate && s.exercises.some((e) => e.exerciseId === exerciseId)).sort((a, b) => a.startedMs - b.startedMs);
  if (sessions.length === 0) return null;
  const terms = liftTerms(sessions, exerciseId, target, input.unit);
  // A target in other terms (another convention) isn't drawn against this line.
  const t = target !== null && terms.convention === target.load.convention ? target : null;
  const m = metricFor(terms.convention, terms.kind, t);
  const all = sessions.map((s) => sessionPoint(s, exerciseId, terms, m)).filter((c): c is Candidate => c !== null);
  if (all.length === 0) return null;
  const points = all.slice(-W.liftPoints);
  const last = points.at(-1);
  return {
    all,
    trend: {
      exerciseId,
      metric: m.metric,
      unit: m.metric === 'reps' ? null : terms.unit,
      convention: m.metric === 'reps' ? null : terms.convention,
      lowerIsBetter: m.lowerIsBetter,
      points,
      target: t === null ? null : { value: t.load.value, reps: t.reps, kind: t.kind },
      was: t?.was == null ? null : { value: t.was.value, isEstimate: t.was.isEstimate },
      now: last?.value ?? null,
    },
  };
}

/** A chosen lift with no sets in the trend window: no points, its target (if any) still named. */
function emptyTrend(exerciseId: string, name: string, target: LiftTarget | null, unit: WeightUnit): LiftTrend {
  return {
    exerciseId,
    name,
    metric: target === null || target.kind === 'weight_reps' ? 'best_set' : 'e1rm',
    unit: target?.load.unit ?? unit,
    convention: target?.load.convention ?? null,
    lowerIsBetter: false,
    points: [],
    target: target === null ? null : { value: target.load.value, reps: target.reps, kind: target.kind },
    was: target?.was == null ? null : { value: target.was.value, isEstimate: target.was.isEstimate },
    now: null,
  };
}

const nameIn = (sessions: readonly ReviewSession[], exerciseId: string): string => {
  for (let i = sessions.length - 1; i >= 0; i -= 1) {
    const e = sessions[i]?.exercises.find((x) => x.exerciseId === exerciseId);
    if (e !== undefined) return e.name;
  }
  return 'Exercise';
};

// ---- the facts

export function weeklyFacts(input: WeeklyReviewInput): WeeklyFacts {
  const monday = input.monday;
  const sunday = addDays(monday, 6);
  const { endMs } = weekBounds(monday, input.tz);
  const complete = input.nowMs >= endMs;
  const sessions = [...input.sessions].filter((s) => s.date <= sunday).sort((a, b) => a.startedMs - b.startedMs);
  const scoped: WeeklyReviewInput = { ...input, sessions };
  const thisWeek = sessions.filter((s) => inWeek(s, monday));

  // Consistency.
  const mondays = Array.from({ length: W.weeks }, (_, i) => addDays(monday, -7 * (W.weeks - 1 - i)));
  const counted = mondays.map((m) => weekCount(scoped, m));
  const current = counted.at(-1) ?? weekCount(scoped, monday);
  const basis: WeeklyFacts['basis'] = current.plan !== null ? 'plan' : current.count.planned !== null ? 'aim' : 'none';
  const days =
    current.plan !== null
      ? current.plan.days.map((d) => {
          const at = current.done.get(d.routineId);
          return { name: d.name, done: at !== undefined, date: at === undefined ? null : localDateOf(toMs(at), input.tz) };
        })
      : [...thisWeek.map((s) => ({ name: s.name ?? 'Workout', done: true, date: s.date, ms: s.startedMs })), ...healthInWeek(input, monday).map((h) => ({ name: h.name, done: true, date: h.date, ms: h.startedMs }))]
          .sort((a, b) => a.ms - b.ms)
          .slice(0, 7)
          .map(({ name, done, date }) => ({ name, done, date }));
  const missedCount = complete && current.plan !== null && current.count.planned !== null ? Math.max(0, current.count.planned - current.count.done) : 0;
  const pausedNow = current.plan === null ? 0 : pausedInWeek(monday, current.plan.pausedDates);
  const missed = missedCount > 0 && pausedNow === 0 ? days.filter((d) => !d.done).map((d) => d.name).slice(0, missedCount) : [];

  // Sets per muscle: the builder's convention.
  const sets = new Map<MuscleGroup, number>();
  // (Ben, 1 Nov: option C) The same count's assisted sets, shown behind Why? and deciding the direct range.
  const doneTotals: MuscleSetTotals = new Map();
  const plannedTotals: MuscleSetTotals = new Map();
  for (const s of thisWeek) {
    for (const e of s.exercises) {
      const g = leadMuscleGroup(input.info(e.exerciseId));
      const n = e.sets.filter((x) => WORKING.has(x.setType)).length;
      if (g !== null && n > 0) sets.set(g, (sets.get(g) ?? 0) + n);
      addMuscleSets(doneTotals, input.info(e.exerciseId), n);
    }
  }
  const planned = new Map<MuscleGroup, number>();
  const plan = current.plan;
  const pausedDays = plan === null ? 0 : pausedInWeek(monday, plan.pausedDates);
  // The plan's sets only from that plan's own templates: a week under an older plan has no plan line, never `plan 0` (review b3-wave3-truth S5).
  const dayIds = new Set(plan?.days.map((d) => d.routineId) ?? []);
  const planTemplates = plan === null ? [] : input.templates.filter((t) => t.planId === plan.planId && dayIds.has(t.routineId));
  if (planTemplates.length > 0 && pausedDays === 0) {
    for (const t of planTemplates) {
      for (const e of t.exercises) {
        const g = leadMuscleGroup(input.info(e.exerciseId));
        if (g !== null && e.workingSets > 0) planned.set(g, (planned.get(g) ?? 0) + e.workingSets);
        addMuscleSets(plannedTotals, input.info(e.exerciseId), e.workingSets);
      }
    }
  }
  const priorities = new Set(input.priorities ?? []);
  const hasPlan = planTemplates.length > 0 && pausedDays === 0;
  // The range that applies (V4 as amended, Ben 1 Nov): the plan's assisted sets when there is a plan line, else the week's.
  const rangeOf = (g: MuscleGroup): { min: number; max: number } | null => {
    const r = directRange(input.goal, { priority: priorities.has(g), assisted: (hasPlan ? plannedTotals : doneTotals).get(g)?.assisted ?? 0 });
    return r === null || input.goal === null ? null : { min: r.min, max: Math.max(r.min, WEEKLY_SET_RANGE[input.goal].max) };
  };
  const order = (g: MuscleGroup): number => {
    const b = builderGroupOfMuscleGroup(g);
    return (b === null ? 99 : BUILDER_GROUPS.indexOf(b)) * 20 + ['Quads', 'Hamstrings', 'Glutes', 'Calves'].indexOf(g);
  };
  const groups: GroupSets[] = [...new Set([...sets.keys(), ...planned.keys()])]
    .sort((a, b) => order(a) - order(b))
    .map((g) => ({ group: g, sets: sets.get(g) ?? 0, planned: planTemplates.length === 0 || pausedDays > 0 ? null : (planned.get(g) ?? 0), range: rangeOf(g) }));

  // Lifts Ben chose.
  const targets = new Map(input.liftTargets.map((t) => [t.exerciseId, t]));
  const lifts: LiftTrend[] = [];
  for (const id of [...new Set(input.lifts)].slice(0, W.maxLifts)) {
    const target = targets.get(id) ?? null;
    const r = liftSeries(scoped, id, sunday, target);
    // A chosen lift with no sets in the window stays, empty (review b3-wave3-ux S3): never dropped without a word.
    lifts.push(r !== null ? { ...r.trend, name: nameIn(sessions, id) } : emptyTrend(id, nameIn(sessions, id), target, input.unit));
  }

  // Stalled (ST2): any lift done this week (and the chosen ones) with no new best for ≥ 3 sessions and ≥ 3 weeks, the
  // last one this week; deload workouts skipped.
  const deloads = new Set(sessions.filter((s) => s.deload === true).map((s) => s.sessionId));
  const found: { exerciseId: string; name: string; sessions: number }[] = [];
  const doneIds = [...new Set([...thisWeek.flatMap((s) => s.exercises.map((e) => e.exerciseId)), ...input.lifts])];
  for (const id of doneIds) {
    const r = liftSeries(scoped, id, sunday, null);
    if (r === null) continue;
    const lastDate = r.all.at(-1)?.date ?? '';
    if (lastDate < monday) continue;
    // Rule 9 (8 Nov): only the workouts a pain flag held are skipped; SF5: so are workouts done in another context.
    const held = input.painHeld?.get(id);
    const points = sessions.filter((s) => r.all.some((c) => c.sessionId === s.sessionId)).sort((a, b) => a.startedMs - b.startedMs);
    const other = otherContextSessions(points.map((s) => ({ sessionId: s.sessionId, context: s.exercises.find((e) => e.exerciseId === id)?.context })), id, input.info);
    const easier = new Set(sessions.filter((s) => s.exercises.some((e) => e.exerciseId === id && e.easier === true)).map((s) => s.sessionId));
    const skip = (sid: string): boolean => deloads.has(sid) || easier.has(sid) || held?.has(sid) === true || other.has(sid);
    const st = liftStall(r.all.map((c) => ({ ...c, ...(skip(c.sessionId) ? { skip: true } : {}) })), r.trend.lowerIsBetter);
    if (st.state === 'stalled') found.push({ exerciseId: id, name: nameIn(sessions, id), sessions: st.sessionsWithoutBest });
  }
  // ST3: one offer each, never applied here. All found this week fall in the same fortnight.
  // A pain-flagged lift gets no offer (rule 9) and doesn't count towards the deload offer.
  const painHeld = input.painFlagged;
  const stalled: WeeklyFacts['stalled'] = found.map((f) => {
    const o = stallOffer({ pain: painHeld.has(f.exerciseId), repSchemeTried: false, otherStallsInFortnight: found.filter((x) => x.exerciseId !== f.exerciseId && !painHeld.has(x.exerciseId)).length, current: null, achievable: null, direction: 'resistance' });
    return { ...f, offer: o === null ? null : o.kind === 'deload' ? 'deload' : 'rep_scheme' };
  });

  // RPE against the sets' own targets: with any target, only the sets that had one are compared, so a set
  // with no target never reads as drift (review b3-wave3-truth B3); with none, the plain mean, no target.
  const rated: { rpe: number; target: number | null; sessionId: string }[] = [];
  for (const s of thisWeek)
    for (const e of s.exercises)
      for (const x of e.sets) if (WORKING.has(x.setType) && x.rpe !== null) rated.push({ rpe: x.rpe, target: x.targetRpe, sessionId: s.sessionId });
  const targeted = rated.filter((x) => x.target !== null);
  const compared = targeted.length > 0 ? targeted : rated;
  const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const rpe =
    compared.length === 0
      ? null
      : {
          sessions: new Set(compared.map((x) => x.sessionId)).size,
          mean: round1(mean(compared.map((x) => x.rpe))),
          target: targeted.length === 0 ? null : Math.round(mean(targeted.map((x) => x.target ?? 0)) * 2) / 2,
        };

  // Runs Ben logged.
  const weekRuns = input.activities.filter((a) => a.status === 'done' && a.kind === 'run' && a.date >= monday && a.date <= sunday);
  const runs = { count: weekRuns.length, distanceM: weekRuns.length > 0 && weekRuns.every((a) => a.distanceM !== null) ? weekRuns.reduce((m, a) => m + (a.distanceM ?? 0), 0) : null };

  // (Ben, 27 Oct) Every other activity this week, grouped; sleep and resting heart rate from Health.
  const activities = activityGroupTotals(
    input.activities
      .filter((a) => a.status === 'done' && a.date >= monday && a.date <= sunday)
      .map((a) => ({ kind: a.kind, durationS: a.durationS ?? null, distanceM: a.distanceM, healthType: a.healthType ?? null, fromHealth: a.fromHealth === true })),
  );
  const health = input.health === undefined ? null : weekHealthFacts(input.health, monday);

  const feel = { easy: 0, good: 0, hard: 0 };
  for (const s of thisWeek) if (s.feel !== null) feel[s.feel] += 1;

  return {
    monday,
    complete,
    basis,
    week: current.count,
    days,
    missed,
    missedCount,
    weeks: counted.map((c) => c.count),
    groups,
    lifts,
    runs,
    activities,
    health,
    rpe,
    stalled,
    feel,
    edits: repeatedEdits(input, thisWeek, sessions),
    hasHistory: sessions.length > 0,
    workoutIds: thisWeek.map((s) => s.sessionId),
  };
}

/**
 * (§6.1 feedback loop) The same edit repeated: the newest `repeatedEdit` workouts from a template (the
 * newest this week) all set an exercise up with the same working sets, other than the template's. Never
 * for a pain-flagged exercise (rule 9), never outside 1–8 sets, and never from a workout whose sets for it
 * Ben didn't set himself (`plannedWorking` null: Today's card, a Time fit; a short day isn't an edit; D1, review
 * v5offers B1). It is only ever offered (Apply / Skip), never applied by the review.
 */
function repeatedEdits(input: WeeklyReviewInput, thisWeek: readonly ReviewSession[], sessions: readonly ReviewSession[]): TemplateEdit[] {
  const out: TemplateEdit[] = [];
  const weekIds = new Set(thisWeek.map((s) => s.sessionId));
  for (const t of input.templates) {
    const from = sessions.filter((s) => s.template?.routineId === t.routineId).sort((a, b) => b.startedMs - a.startedMs).slice(0, W.repeatedEdit);
    if (from.length < W.repeatedEdit || !weekIds.has(from[0]?.sessionId ?? '')) continue;
    const seen = new Set<string>();
    for (const e of t.exercises) {
      if (seen.has(e.exerciseId) || input.painFlagged.has(e.exerciseId)) continue;
      seen.add(e.exerciseId);
      const counts = from.map((s) => s.exercises.find((x) => x.exerciseId === e.exerciseId)?.plannedWorking ?? null);
      const k = counts[0];
      if (k == null || counts.some((c) => c !== k) || k === e.workingSets || k < W.setsMin || k > W.setsMax) continue;
      out.push({ routineId: t.routineId, routineName: t.name, expectedVersion: t.version, exerciseId: e.exerciseId, exerciseName: e.name, sessions: from.length, fromSets: e.workingSets, toSets: k });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stored facts (`ReviewFact[]`, code only)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clampInt = (n: number, max: number): number => Math.max(0, Math.min(max, Math.round(n)));

/** The facts as stored on the review (rule 6; the schema's limits). IDs that aren't stored IDs are left out. */
export function weeklyReviewFacts(f: WeeklyFacts): ReviewFact[] {
  const out: ReviewFact[] = [];
  if (f.week.planned !== null) out.push({ kind: 'sessions_vs_plan', done: clampInt(f.week.done, 50), planned: clampInt(f.week.planned, 50) });
  for (const w of f.weeks) out.push({ kind: 'week_sessions', weekMonday: w.monday, done: clampInt(w.done, 50), planned: w.planned === null ? null : clampInt(w.planned, 50), workouts: clampInt(w.workouts, 50), runs: clampInt(w.runs, 50) });
  for (const d of f.days.slice(0, 7)) out.push({ kind: 'week_day', name: d.name.slice(0, 60), done: d.done, localDate: d.date });
  const missedCount = clampInt(f.missedCount, 50);
  out.push({ kind: 'week_status', complete: f.complete, basis: f.basis, missed: missedCount, missedNames: f.missed.slice(0, Math.min(7, missedCount)).map((n) => n.slice(0, 60)) });
  for (const g of f.groups) out.push({ kind: 'group_sets', group: g.group, sets: clampInt(g.sets, 500), planned: g.planned === null ? null : clampInt(g.planned, 500), range: g.range });
  for (const l of f.lifts) {
    if (!UUID.test(l.exerciseId)) continue;
    const points = l.points.filter((p) => UUID.test(p.sessionId)).map((p) => ({ sessionId: p.sessionId, localDate: p.date, load: p.load, reps: clampInt(p.reps, 1000), ...(l.metric === 'e1rm' ? { estimate: p.value } : {}) }));
    out.push({
      kind: 'lift_trend',
      exerciseId: l.exerciseId,
      points,
      target: l.target === null || l.unit === null || l.convention === null ? null : { value: l.target.value, unit: l.unit, convention: l.convention },
      metric: l.metric,
      lowerIsBetter: l.lowerIsBetter,
      targetReps: l.target?.reps ?? null,
      was: l.was,
    });
  }
  for (const s of f.stalled) if (UUID.test(s.exerciseId)) out.push({ kind: 'stalled_lift', exerciseId: s.exerciseId, sessions: s.sessions });
  if (f.rpe !== null) out.push({ kind: 'rpe_drift', exerciseId: null, sessions: Math.max(1, Math.min(20, f.rpe.sessions)), meanRpe: Math.min(10, Math.max(1, f.rpe.mean)), targetRpe: f.rpe.target });
  if (f.runs.count > 0) out.push({ kind: 'runs', count: clampInt(f.runs.count, 50), distanceM: f.runs.distanceM });
  for (const a of f.activities)
    out.push({ kind: 'activity_group', group: a.group, count: clampInt(a.count, 50), durationS: a.durationS === null ? null : clampInt(a.durationS, 7 * 86_400), distanceM: a.distanceM === null ? null : Math.min(5_000_000, Math.round(a.distanceM)), fromHealth: a.fromHealth });
  if (f.health !== null)
    out.push({
      kind: 'health_week',
      sleep: f.health.sleep === null ? null : { avgMin: clampInt(f.health.sleep.avgMin, 1440), nights: Math.max(1, clampInt(f.health.sleep.nights, 7)) },
      restingHr: f.health.restingHr === null ? null : { start: { localDate: f.health.restingHr.start.date, bpm: Math.max(20, clampInt(f.health.restingHr.start.bpm, 250)) }, end: { localDate: f.health.restingHr.end.date, bpm: Math.max(20, clampInt(f.health.restingHr.end.bpm, 250)) } },
      sources: f.health.sources.map((x) => x.slice(0, 40)).slice(0, 4),
    });
  if (f.feel.easy + f.feel.good + f.feel.hard > 0) out.push({ kind: 'feel', easy: f.feel.easy, good: f.feel.good, hard: f.feel.hard });
  for (const e of f.edits) if (UUID.test(e.routineId) && UUID.test(e.exerciseId)) out.push({ kind: 'template_edit', routineId: e.routineId, exerciseId: e.exerciseId, sessions: Math.min(20, Math.max(2, e.sessions)), fromSets: clampInt(e.fromSets, 30), toSets: clampInt(e.toSets, 30) });
  return out.slice(0, 60);
}

/** Whether there is anything to review for the week: a workout, a run, or a plan or aim to count against. */
export function weeklyReviewWorthwhile(f: WeeklyFacts): boolean {
  return f.hasHistory && (f.week.workouts > 0 || f.runs.count > 0 || f.activities.length > 0 || f.week.planned !== null);
}

