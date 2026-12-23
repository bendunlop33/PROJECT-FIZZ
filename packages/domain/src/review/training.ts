import type { LiftTarget, MuscleGroup, SetType, TrainingLift, TrainingLiftStatus, TrainingReviewContent, WeightUnit } from '@fizz/schemas';
import type { BuilderMuscleInfo } from '@fizz/schemas';
import { addDays, daysBetween } from '../calendar';
import { formatNumber, localDateText } from '../display';
import { STALL_RULES } from '../stall';
import { otherContextSessions } from '../in-session-fatigue';
import { addMuscleSets, directRange, muscleStatus, PLAN_MUSCLE_GROUPS, type MuscleSetTotals, type VolumeGoal } from '../progress/muscle-sets';
import { LIFT_VERDICT_WORD, liftVerdict, weekOfDate, type LiftVerdict, type LiftVerdictResult } from '../progress/lift-verdict';
import { reviewLiftPoints, type ReviewSession } from './weekly';

/**
 * (Ben, 21–22 Dec; build-22dec S4) The Training review's figures, pure, from stored workouts only (rule 6). One review
 * for the week, the end of a block and Review now: with a plan over its block, else the last 8 weeks (or since the
 * first log).
 *
 * - **Lifts:** each week's best in the weekly review's own terms (`reviewLiftPoints`). Deload, Easier (cut short) and
 *   pain-held workouts and ones done in another context are left out of the line, as the stall check leaves them out
 *   (ST2, ET9, rule 9, SF5), so a lighter week never reads as a loss.
 * - **Likely range:** a straight line through the session points and the 80% range a next session would fall in at the
 *   end of the block (or 4 weeks on). Not drawn with fewer than 4 sessions over 3 weeks, for longer ahead than the
 *   points go back, or when it is too wide to say anything. It is labelled `likely`, never a promise.
 * - **Goals:** only ones Ben set. **Muscles:** direct sets a week against the approved range (`directRange`), full
 *   weeks only; Easier and deload sets are real sets and count.
 */
export const TRAINING_REVIEW = {
  recentWeeks: 8,
  aheadWeeks: 4,
  minSessions: 4,
  minWeeks: 3,
  /** The range's half-width over its middle: wider says nothing. */
  widest: 0.08,
  /** Never drawn narrower than this: a few tidy points aren't certainty. */
  narrowest: 0.01,
  /** On the plan's path while within this of it. */
  pathSlack: 0.015,
} as const;
const T = TRAINING_REVIEW;

/** Two-sided 80% Student t by degrees of freedom (n − 2). */
const T80 = [0, 3.078, 1.886, 1.638, 1.533, 1.476, 1.44, 1.415, 1.397, 1.383, 1.372, 1.363, 1.356, 1.35, 1.345, 1.341, 1.337, 1.333, 1.33, 1.328, 1.325] as const;
const t80 = (df: number): number => T80[df] ?? 1.31;

const mondayOf = weekOfDate;

export interface TrainingReviewInput {
  /** Each week's Monday, oldest first; the last is the week reviewed. */
  weeks: readonly string[];
  /** Weeks past the last one: to the end of the block, or 4; 0 at the end of a block. */
  ahead: number;
  block: { n: number; week: number; of: number } | null;
  /** Ben's local date. */
  today: string;
  sessions: readonly ReviewSession[];
  lifts: readonly { exerciseId: string; name: string }[];
  /** Goals in use; empty: none, so none is shown. */
  goals: readonly LiftTarget[];
  /** The plan's own est. 1RM (or load) per block week for a main lift, week 1 first; absent: no path. */
  paths?: ReadonlyMap<string, readonly (number | null)[]>;
  painHeld?: ReadonlyMap<string, ReadonlySet<string>>;
  info: (exerciseId: string) => BuilderMuscleInfo | null;
  goal: VolumeGoal | null;
  priorities: ReadonlySet<MuscleGroup>;
  unit: WeightUnit;
}

interface Fit {
  slopePerWeek: number;
  /** The fitted value and the 80% half-width at a day. */
  at: (date: string) => { middle: number; half: number };
  spanWeeks: number;
}

/** Least squares through the points; null with too few to say anything. */
export function liftFit(points: readonly { date: string; value: number }[]): Fit | null {
  const first = points[0];
  if (first === undefined || points.length < T.minSessions || new Set(points.map((p) => mondayOf(p.date))).size < T.minWeeks) return null;
  const xs = points.map((p) => daysBetween(first.date, p.date) / 7);
  const n = points.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = points.reduce((a, p) => a + p.value, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const slope = points.reduce((a, p, i) => a + ((xs[i] ?? 0) - mx) * (p.value - my), 0) / sxx;
  const sse = points.reduce((a, p, i) => a + (p.value - (my + slope * ((xs[i] ?? 0) - mx))) ** 2, 0);
  const s = Math.sqrt(sse / (n - 2));
  return {
    slopePerWeek: slope,
    spanWeeks: (xs.at(-1) ?? 0) - (xs[0] ?? 0),
    at: (date) => {
      const x = daysBetween(first.date, date) / 7;
      return { middle: my + slope * (x - mx), half: t80(n - 2) * s * Math.sqrt(1 + 1 / n + (x - mx) ** 2 / sxx) };
    },
  };
}

const half = (n: number): number => Math.round(n * 2) / 2;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** The likely range on `date`; null when it can't honestly be given. */
export function likelyRange(points: readonly { date: string; value: number }[], date: string): { low: number; high: number } | null {
  const fit = liftFit(points);
  const last = points.at(-1);
  if (fit === null || last === undefined || date <= last.date) return null;
  if (daysBetween(last.date, date) / 7 > fit.spanWeeks) return null;
  const { middle, half: w } = fit.at(date);
  if (middle <= 0 || w / middle > T.widest) return null;
  const width = Math.max(w, middle * T.narrowest);
  return { low: half(Math.max(0, middle - width)), high: half(middle + width) };
}

/** With no goal and no plan path, the status is the app's one rule (`liftVerdict`). */
const STATUS_OF: Readonly<Record<LiftVerdict, TrainingLiftStatus>> = { up: 'rising', flat: 'flat', stuck: 'stuck', down: 'down', too_few: 'too_few' };

function statusOf(p: { verdict: LiftVerdict; points: readonly { date: string; value: number; reps: number }[]; lowerIsBetter: boolean; goal: number | null; deadline: string | null; end: string; likely: { low: number; high: number } | null; path: number | null }): TrainingLiftStatus {
  const fit = liftFit(p.points);
  const last = p.points.at(-1);
  if (last === undefined) return 'too_few';
  // Falling is falling, whatever the goal or the plan's path: every other place says `Down` of these weeks.
  if (p.verdict === 'down') return 'down';
  // A goal or the plan's path needs a line to judge by; without one only the plain rule speaks.
  if (fit === null) return p.goal !== null || p.path !== null ? 'too_few' : STATUS_OF[p.verdict];
  const sign = p.lowerIsBetter ? -1 : 1;
  const atLeast = (a: number, b: number): boolean => sign * (a - b) >= -1e-9;
  const best = p.points.reduce((b, x) => (sign * (x.value - b) > 0 ? x.value : b), last.value);
  if (p.goal !== null && (atLeast(best, p.goal) || p.deadline !== null)) {
    if (atLeast(best, p.goal)) return 'on_course';
    // A goal dated past the range's end: what it needs by then, on a straight line to the date.
    const total = daysBetween(last.date, p.deadline ?? p.end);
    const share = total <= 0 ? 1 : Math.min(1, Math.max(0, daysBetween(last.date, p.end)) / total);
    const needed = last.value + (p.goal - last.value) * share;
    const reach = p.likely === null ? fit.at(p.end).middle : p.lowerIsBetter ? p.likely.low : p.likely.high;
    return atLeast(reach, needed) ? 'on_course' : 'behind';
  }
  if (p.path !== null && p.verdict !== 'stuck') return sign * (last.value - p.path) >= -p.path * T.pathSlack ? 'on_course' : 'behind';
  return STATUS_OF[p.verdict];
}

/** The workouts that count for a lift: not deload, Easier, pain-held or done in another context. */
function countedSessions(input: Pick<TrainingReviewInput, 'painHeld' | 'info'>, id: string, sessions: readonly ReviewSession[]): ReviewSession[] {
  const own = sessions.filter((s) => s.exercises.some((e) => e.exerciseId === id));
  const other = otherContextSessions(own.map((s) => ({ sessionId: s.sessionId, context: s.exercises.find((e) => e.exerciseId === id)?.context })), id, input.info);
  const held = input.painHeld?.get(id);
  return own.filter((s) => s.deload !== true && s.effort !== 'easier' && !s.exercises.some((e) => e.exerciseId === id && e.easier === true) && held?.has(s.sessionId) !== true && !other.has(s.sessionId));
}

function liftOf(input: TrainingReviewInput, lift: { exerciseId: string; name: string }, sessions: readonly ReviewSession[]): TrainingLift {
  const id = lift.exerciseId;
  const counted = countedSessions(input, id, sessions);
  const target = input.goals.find((g) => g.exerciseId === id) ?? null;
  const r = reviewLiftPoints(counted, id, target, input.unit);
  const goal = r?.goal ?? (r === null ? target : null);
  const goalView = goal === null ? null : { value: goal.load.value, byDate: goal.byDate ?? null };
  if (r === null) return { exerciseId: id, name: lift.name, metric: target === null || target.kind === 'one_rm' ? 'e1rm' : 'load', unit: target?.load.unit ?? input.unit, lowerIsBetter: false, series: input.weeks.map(() => null), now: null, sessions: 0, goal: goalView, path: null, likely: null, status: 'too_few' };
  const sign = r.lowerIsBetter ? -1 : 1;
  const series = input.weeks.map((w) => r.points.filter((p) => mondayOf(p.date) === w).reduce<number | null>((b, p) => (b === null || sign * (p.value - b) > 0 ? p.value : b), null));
  const metric = r.metric === 'best_set' ? 'load' : r.metric;
  const lastWeek = input.weeks.at(-1) ?? mondayOf(input.today);
  const end = addDays(lastWeek, 7 * input.ahead + 6);
  const path = metric === 'reps' ? null : (input.paths?.get(id) ?? null);
  const likely = metric === 'reps' || input.ahead === 0 ? null : likelyRange(r.points, end);
  const deadline = goal?.byDate ?? (input.block === null ? null : end);
  // The path at the newest week he did it in, so a week still ahead of him never counts as behind.
  const at = series.reduce<number>((k, v, i) => (v === null ? k : i), -1);
  const v: LiftVerdictResult = liftVerdict(r.points.map((p) => ({ week: mondayOf(p.date), value: p.value, reps: p.reps })), { lowerIsBetter: r.lowerIsBetter, estimate: metric === 'e1rm' });
  const status = statusOf({ verdict: v.verdict, points: r.points, lowerIsBetter: r.lowerIsBetter, goal: goal?.load.value ?? null, deadline, end: input.ahead === 0 ? (r.points.at(-1)?.date ?? end) : end, likely, path: at < 0 ? null : (path?.[at] ?? null) });
  return { exerciseId: id, name: lift.name, metric, unit: r.unit, lowerIsBetter: r.lowerIsBetter, series, now: [...series].reverse().find((v) => v !== null) ?? null, sessions: r.points.length, goal: goalView, path: path === null ? null : [...path], likely, status, trend: v.verdict, change: v.change, sinceBest: v.sinceBest };
}

export interface MuscleWeeksInput extends Pick<TrainingReviewInput, 'weeks' | 'today' | 'info' | 'goal' | 'priorities'> {
  sessions: readonly { date: string; exercises: readonly { exerciseId: string; sets: readonly { setType: SetType }[] }[] }[];
}

/** Direct sets a week by muscle against the range, lowest first: the review's and Progress's one count. */
export function musclesAWeek(input: MuscleWeeksInput): TrainingReviewContent['muscles'] {
  const { sessions } = input;
  const weekOf = new Map(input.weeks.map((w) => [w, sessions.filter((s) => mondayOf(s.date) === w)]));
  // Easier and deload sets are real sets: every finished week counts, only the one still running is left out.
  const full = input.weeks.filter((w) => addDays(w, 6) < input.today);
  const weeks = full.length > 0 ? full : [...input.weeks];
  const totals: MuscleSetTotals = new Map();
  const trained = new Map<MuscleGroup, number>();
  for (const w of weeks) {
    const own: MuscleSetTotals = new Map();
    for (const s of weekOf.get(w) ?? []) for (const e of s.exercises) addMuscleSets(own, input.info(e.exerciseId), e.sets.filter((x) => x.setType !== 'warmup').length);
    for (const [g, c] of own) {
      const t = totals.get(g) ?? { direct: 0, assisted: 0 };
      totals.set(g, { direct: t.direct + c.direct, assisted: t.assisted + c.assisted });
      if (c.direct > 0) trained.set(g, (trained.get(g) ?? 0) + 1);
    }
  }
  const rows = PLAN_MUSCLE_GROUPS.map((group) => {
    const perWeek = round1((totals.get(group)?.direct ?? 0) / weeks.length);
    const range = directRange(input.goal, { priority: input.priorities.has(group), assisted: (totals.get(group)?.assisted ?? 0) / weeks.length });
    return { group, perWeek, range: range === null ? null : { min: range.min, max: range.max }, status: range === null ? null : muscleStatus(perWeek, range), weeksTrained: trained.get(group) ?? 0, fromOthers: round1((totals.get(group)?.assisted ?? 0) / weeks.length) };
  });
  const rank = (r: (typeof rows)[number]): number => (r.status === 'below' ? 0 : r.status === 'above' ? 2 : 1);
  return rows.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.perWeek / (a.range?.min ?? 1) - b.perWeek / (b.range?.min ?? 1) : 0));
}

const listText = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1) ?? ''}`);
const low = (s: string): string => (/^(?:[A-Z]{2}|Romanian|Bulgarian|Arnold|Smith|Pendlay|Nordic)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** Code's own verdict, for when no coach has looked (never written as the coach). */
export function trainingVerdict(lifts: readonly TrainingLift[], muscles: TrainingReviewContent['muscles']): { headline: string; lead: string | null } {
  const of = (...st: TrainingLiftStatus[]): string[] => lifts.filter((l) => l.sessions >= T.minSessions && st.includes(l.status)).map((l) => low(l.name));
  const good = of('on_course', 'rising');
  const off = of('behind', 'down');
  const flat = of('flat', 'stuck');
  const judged = good.length + off.length + flat.length;
  const slow = [...off, ...flat];
  const short = (xs: readonly string[]): string => (xs.length <= 2 ? listText(xs) : `${String(xs.length)} lifts`);
  const onCourse = lifts.some((l) => l.status === 'on_course');
  let headline: string;
  if (judged === 0) headline = 'Too few sessions to judge yet.';
  else if (slow.length === 0) headline = onCourse ? 'On course.' : 'Getting stronger.';
  else if (good.length > 0) headline = `${onCourse ? 'On course' : 'Getting stronger'}, apart from ${short(slow)}.`;
  else if (off.length > 0) headline = `Behind on ${short(off)}.`;
  else headline = 'Holding steady.';
  const below = muscles.filter((m) => m.status === 'below').map((m) => low(m.group));
  return { headline: headline.slice(0, 80), lead: below.length === 0 ? null : `Below the weekly range: ${below.length > 4 ? `${below.slice(0, 3).join(', ')} and ${String(below.length - 3)} more` : listText(below)}.` };
}

/** Everything of the review code works out. The coach's words and changes are added by the service. */
export function trainingReviewFacts(input: TrainingReviewInput): TrainingReviewContent {
  const from = input.weeks[0] ?? mondayOf(input.today);
  const to = addDays(input.weeks.at(-1) ?? mondayOf(input.today), 6);
  const sessions = input.sessions.filter((s) => s.date >= from && s.date <= to).sort((a, b) => a.startedMs - b.startedMs);
  const lifts = input.lifts.slice(0, 12).map((l) => liftOf(input, l, sessions));
  const muscles = musclesAWeek({ ...input, sessions: sessions });
  const v = trainingVerdict(lifts, muscles);
  return { v: 1, block: input.block, weeks: [...input.weeks], ahead: input.ahead, sessions: sessions.length, lifts, muscles, codeHeadline: v.headline, codeLead: v.lead, headline: null, lead: null, changes: [] };
}

// ---------------------------------------------------------------------------
// What the coach may show (coach-review-22dec §3)

/** Why code offers a lift for a picture, most pressing first. */
export type LiftCandidateWhy = 'falling' | 'behind_goal' | 'stuck' | 'standout';
export interface LiftCandidate {
  exerciseId: string;
  why: LiftCandidateWhy;
}

/** At most this many are offered; the coach shows two of them at most. */
const CANDIDATES_MAX = 4;

/**
 * The lifts the coach may put a picture on: done at least 4 times over 3 weeks, and falling, behind a goal Ben set, or
 * with no new best for about 3 weeks. Only when none is, the one that gained most. Pure; the verdicts are the one rule's.
 */
export function liftCandidates(lifts: readonly TrainingLift[]): LiftCandidate[] {
  const enough = lifts.filter((l) => l.sessions >= T.minSessions && l.series.filter((v) => v !== null).length >= T.minWeeks);
  const whyOf = (l: TrainingLift): LiftCandidateWhy | null =>
    l.trend === 'down' ? 'falling' : l.goal !== null && l.status === 'behind' ? 'behind_goal' : l.trend === 'stuck' || (l.trend === 'flat' && (l.sinceBest ?? 0) >= STALL_RULES.noBestWeeks) ? 'stuck' : null;
  const ORDER: readonly LiftCandidateWhy[] = ['falling', 'behind_goal', 'stuck'];
  const wrong = enough.flatMap((l): LiftCandidate[] => {
    const why = whyOf(l);
    return why === null ? [] : [{ exerciseId: l.exerciseId, why }];
  });
  if (wrong.length > 0) return ORDER.flatMap((w) => wrong.filter((c) => c.why === w)).slice(0, CANDIDATES_MAX);
  /** The gain as a share of where it began; reps at the same weight count as a small one. */
  const gain = (l: TrainingLift): number => {
    if (l.trend !== 'up' || l.change == null) return 0;
    const from = l.series.find((v) => v !== null) ?? 0;
    return l.change.in === 'reps' ? 0.001 * l.change.value : from <= 0 ? 0.001 : Math.abs(l.change.value) / from;
  };
  const best = enough.reduce<TrainingLift | null>((b, l) => (gain(l) > (b === null ? 0 : gain(b)) ? l : b), null);
  return best === null ? [] : [{ exerciseId: best.exerciseId, why: 'standout' }];
}

/** A main lift's figures from before the period: context for the coach, never a reason for a change on its own. */
export interface LiftPast {
  exerciseId: string;
  /** Its best ever, the period included. */
  best: { value: number; date: string };
  /** The best within 3 weeks of about 3, 6 and 12 months ago; a time with nothing logged is left out. */
  ago: { months: 3 | 6 | 12; value: number; date: string }[];
}

const AGO: readonly { months: 3 | 6 | 12; days: number }[] = [{ months: 3, days: 91 }, { months: 6, days: 182 }, { months: 12, days: 365 }];
const AGO_WITHIN_DAYS = 21;

/**
 * Each lift's best ever and roughly 3, 6 and 12 months ago, in the terms its line is drawn in (`metric`, one machine
 * only). A lift whose past is in other terms, and a time inside the period itself, is left out. `sessions`: all of them.
 */
export function liftsPast(input: Pick<TrainingReviewInput, 'today' | 'sessions' | 'goals' | 'painHeld' | 'info' | 'unit'> & { from: string; lifts: readonly TrainingLift[] }): LiftPast[] {
  const all = [...input.sessions].sort((a, b) => a.startedMs - b.startedMs);
  return input.lifts.flatMap((l): LiftPast[] => {
    const r = reviewLiftPoints(countedSessions(input, l.exerciseId, all), l.exerciseId, input.goals.find((g) => g.exerciseId === l.exerciseId) ?? null, input.unit);
    if (r === null || (r.metric === 'best_set' ? 'load' : r.metric) !== l.metric || r.unit !== l.unit) return [];
    const bestOf = (ps: typeof r.points) => ps.reduce<(typeof r.points)[number] | null>((b, p) => (b === null || (r.lowerIsBetter ? p.value < b.value : p.value > b.value) ? p : b), null);
    const best = bestOf(r.points);
    if (best === null) return [];
    const ago = AGO.flatMap(({ months, days }) => {
      const at = addDays(input.today, -days);
      const p = bestOf(r.points.filter((x) => x.date < input.from && Math.abs(daysBetween(at, x.date)) <= AGO_WITHIN_DAYS));
      return p === null ? [] : [{ months, value: p.value, date: p.date }];
    });
    return [{ exerciseId: l.exerciseId, best: { value: best.value, date: best.date }, ago }];
  });
}

/** The weeks of a review with no plan: the last 8, or since the first log if that is later. */
export function recentReviewWeeks(lastMonday: string, firstDate: string | null): string[] {
  const all = Array.from({ length: T.recentWeeks }, (_, i) => addDays(lastMonday, -7 * (T.recentWeeks - 1 - i)));
  const first = firstDate === null ? lastMonday : mondayOf(firstDate);
  const kept = all.filter((w) => w >= first);
  return kept.length === 0 ? [lastMonday] : kept;
}

// ---------------------------------------------------------------------------
// View

export const TRAINING_STATUS_WORD: Readonly<Record<TrainingLiftStatus, string>> = { on_course: 'On course', behind: 'Behind', rising: LIFT_VERDICT_WORD.up, flat: LIFT_VERDICT_WORD.flat, stuck: LIFT_VERDICT_WORD.stuck, down: LIFT_VERDICT_WORD.down, too_few: LIFT_VERDICT_WORD.too_few };
export type ReviewLiftTone = 'good' | 'warn' | 'bad' | 'neutral';
export const TRAINING_STATUS_TONE: Readonly<Record<TrainingLiftStatus, ReviewLiftTone>> = { on_course: 'good', rising: 'good', behind: 'warn', flat: 'warn', stuck: 'warn', down: 'bad', too_few: 'neutral' };

/** A lift's word and colour in the review: the one rule's, the same as the list above it. A review kept from before the rule has only its status. */
export function reviewLiftSays(l: Pick<TrainingLift, 'status' | 'trend'>): { word: string; tone: ReviewLiftTone } {
  const status = l.trend === undefined ? l.status : STATUS_OF[l.trend];
  return { word: TRAINING_STATUS_WORD[status], tone: TRAINING_STATUS_TONE[status] };
}

const weeksText = (n: number): string => `${String(n)} ${n === 1 ? 'week' : 'weeks'}`;

/** The line under a lift's name: `Goal 105, likely 103 to 107`, `Up 11 kg in 8 weeks`, `3 sessions in 8 weeks`. */
export function trainingLiftLine(l: TrainingLift, weeks: number): string {
  const known = l.series.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
  const first = known[0];
  const last = known.at(-1);
  const sign = l.lowerIsBetter ? -1 : 1;
  const best = known.reduce<{ v: number; i: number } | null>((b, x) => (b === null || sign * (x.v - b.v) > 0 ? x : b), null);
  const sinceBest = best === null || last === undefined ? 0 : last.i - best.i;
  if (l.goal !== null) {
    const head = `Goal ${formatNumber(l.goal.value)}`;
    if (l.likely !== null) return `${head}, likely ${formatNumber(l.likely.low)} to ${formatNumber(l.likely.high)}`;
    if (l.status !== 'on_course' && l.status !== 'too_few' && sinceBest >= 1) return `${head}, no gain for ${weeksText(sinceBest)}`;
    return l.status === 'too_few' ? `${head}, ${String(l.sessions)} in ${weeksText(weeks)} so far` : head;
  }
  if (l.status === 'too_few' || first === undefined || last === undefined) return l.sessions === 0 ? `Not done in ${weeksText(weeks)}` : `${String(l.sessions)} ${l.sessions === 1 ? 'session' : 'sessions'} in ${weeksText(weeks)}`;
  if (l.status === 'stuck') return `No new best for ${weeksText(Math.max(1, l.sinceBest ?? sinceBest))}`;
  // Older reviews were made without `change`: first to last, as they read then.
  const d = l.change == null ? Math.round((last.v - first.v) * 10) / 10 : Math.round(l.change.value * 10) / 10;
  const span = weeksText(last.i - first.i + 1);
  if (l.status === 'flat' || d === 0) return `No change in ${span}`;
  return `${d > 0 ? 'Up' : 'Down'} ${formatNumber(Math.abs(d))} ${l.unit === null || l.change?.in === 'reps' ? (Math.abs(d) === 1 ? 'rep' : 'reps') : l.unit} in ${span}`;
}

/** The same without the goal, for beside a chart that labels it: `Likely 103 to 107`; null: only the goal to say. */
export function trainingLiftLineByChart(l: TrainingLift, weeks: number): string | null {
  const line = trainingLiftLine(l, weeks);
  if (l.goal === null || l.now === null) return line;
  const rest = line.slice(`Goal ${formatNumber(l.goal.value)}`.length).replace(/^, /, '');
  return rest === '' ? null : rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** What stands over a review: `Block 3 · Week 4 of 6`, `Last 8 weeks`. */
export function trainingReviewMeta(c: Pick<TrainingReviewContent, 'block' | 'weeks'>, end: boolean): string {
  if (c.block === null) return c.weeks.length === 1 ? 'This week' : `Last ${weeksText(c.weeks.length)}`;
  return end ? `Block ${String(c.block.n)} · ${weeksText(c.block.of)}` : `Block ${String(c.block.n)} · Week ${String(c.block.week)} of ${String(c.block.of)}`;
}

/** The chart's ends: `Week 1` and `Week 6` in a block, else the first date and `4 weeks on`. */
export function trainingChartEnds(c: Pick<TrainingReviewContent, 'block' | 'weeks' | 'ahead'>): { start: string; end: string } {
  const first = c.weeks[0] ?? '';
  return c.block !== null ? { start: 'Week 1', end: `Week ${String(c.block.of)}` } : { start: localDateText(first), end: `${weeksText(c.ahead)} on` };
}
