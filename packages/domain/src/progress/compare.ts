import type { ImplementCount, WeightUnit } from '@fizz/schemas';
import { addDays, daysBetween } from '../calendar';
import { comparableItems, type LoggedItem } from '../comparable-item';
import { formatNumber } from '../display';
import { collectExerciseSeries, sessionTopSet, type ExerciseSeries } from './exercise';
import { exerciseTabSeries, measuresFor, measureValue, workingWeight, type ExerciseMeasure } from './exercise-tab';
import { periodBar, periodRange, type PeriodBarView, type PeriodSpan } from './period-bar';
import type { ProgressSession } from './projection';
import { buildTrainingHeadlines, type TrainingSeriesPoint } from './training-period';
import type { CountedSession } from './health-sessions';
import { liftVerdict, weekOfDate, type LiftVerdict, type VerdictPoint } from './lift-verdict';
import { monthName } from './text';
import type { DateRange } from './window';

/**
 * (Ben, 22 Dec: "Do we still have the comparing versus prior time periods"; build-22dec S4) Progress against the period
 * before, pure and from logged workouts only (rule 6).
 *
 * - **A lift's change** in a period is its best there against its best in the whole period before, in the lift's own
 *   measure (est. 1RM where it has one). `previousChange` is the same for the period before. Null: one side has nothing.
 *   The two bests must be on comparable items (`comparableItems`): one machine's stack is never a gain on another's, so
 *   the best before is that of the machine this period's best was done on. The line still shows every gym (Ben, 20 Oct).
 *   On a lift done with and without added weight (pull-ups), the two are never set against each other, and with no
 *   added weight in either period it is read in reps, not `0 kg`.
 *   An Easier, deload or pain-held workout (`skip`) never counts, so a lighter week isn't a fall. The same weight for
 *   more reps is a change in reps (`+2 reps`), never `Flat` or `0 kg`.
 * - **Up, flat, stuck or down** is the app's one rule (`liftVerdict`) over this period's own workouts, with the 8 weeks
 *   before it read only for whether the lift is stuck.
 * - **Lines one over the other:** each point's `x` is its place in its own whole period, 0 to 1, so the first day of
 *   November sits under the first day of December whatever their lengths. A period with nothing is null, never zeros.
 */
export interface ComparePoint {
  /** Place in its own period: 0 the first day, 1 the last. */
  x: number;
  date: string;
  value: number;
}

export interface CompareChange {
  /** Signed: the newer less the older; for an assisted lift less help is a minus. */
  value: number;
  /** `+3 kg`, `−2 kg`, `+2 reps`, `Flat`. */
  text: string;
  /** Better or worse for this lift. */
  tone: 'up' | 'down' | 'flat';
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
const inRange = (d: string, r: DateRange): boolean => d >= r.from && d <= r.to;

/** Where a date sits in a period. */
export function placeIn(date: string, r: DateRange): number {
  const days = daysBetween(r.from, r.to);
  return days <= 0 ? 0 : Math.min(1, Math.max(0, daysBetween(r.from, date) / days));
}

/** Points in a period with their place in it; null with none. */
export function alignPoints(points: readonly { date: string; value: number }[], r: DateRange): ComparePoint[] | null {
  const own = points.filter((p) => inRange(p.date, r)).map((p) => ({ x: placeIn(p.date, r), date: p.date, value: p.value }));
  return own.length === 0 ? null : own;
}

/** `reps`: of the two bests, for the same weight done for more or fewer. */
export function compareChange(now: number | null, before: number | null, unit: string, lowerIsBetter = false, reps: { now: number | null; before: number | null } | null = null): CompareChange | null {
  if (now === null || before === null) return null;
  const value = round1(now - before);
  if (value === 0 && reps !== null && reps.now !== null && reps.before !== null && reps.now !== reps.before) return compareChange(reps.now, reps.before, 'reps');
  if (value === 0) return { value: 0, text: 'Flat', tone: 'flat' };
  return { value, text: `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))}\u00a0${unit === 'reps' && Math.abs(value) === 1 ? 'rep' : unit}`, tone: value > 0 !== lowerIsBetter ? 'up' : 'down' };
}

/** What each side is called: `December` and `November`, `this week` and `last week`, `Oct – Dec 2026` and `Jul – Sep 2026`. */
export function comparePeriodNames(today: string, span: PeriodSpan, offset: number, block?: DateRange): { now: string; previous: string; previousFull: DateRange } {
  const of = (o: number): PeriodBarView => periodBar({ today, span, offset: o, block });
  const name = (o: number): string => (span === 'month' ? monthName(of(o).full.from.slice(0, 7)) : span === 'week' && o === 0 ? 'this week' : span === 'week' && o === -1 ? 'last week' : of(o).title);
  const at = Math.min(0, offset);
  return { now: name(at), previous: name(at - 1), previousFull: of(at - 1).full };
}

const MEASURE_UNIT = (m: ExerciseMeasure, unit: WeightUnit): string => (m === 'reps' ? 'reps' : m === 'hold' ? 's' : m === 'distance' ? 'm' : unit);

/** How far before a period a lift is read for whether it is stuck. */
const STUCK_WEEKS_BACK = 8;

/** (PM, 22 Dec) The least a line must end under where it began to read as falling. */
const FALLS = 0.02;

/** A line that clearly ends worse than it began: nothing beside it is drawn as a gain, whatever its best. */
export function lineFalls(values: readonly number[], lowerIsBetter = false): boolean {
  const [a, b] = [values[0], values.at(-1)];
  if (a === undefined || b === undefined || values.length < 2) return false;
  return (lowerIsBetter ? b - a : a - b) > Math.abs(a) * FALLS;
}

export interface LiftCompare {
  exerciseId: string;
  name: string;
  seriesId: string;
  measure: ExerciseMeasure;
  /** `kg`, `lb`, `reps`, `s`, `m`. */
  unit: string;
  /** An est. 1RM: labelled so (rule 6). */
  estimate: boolean;
  /** Best in the period; null: not done in it. */
  best: number | null;
  change: CompareChange | null;
  previousChange: CompareChange | null;
  /** The app's one rule over this period's own workouts (`liftVerdict`). */
  verdict: LiftVerdict;
  /** The period holding today only: no new best for 3 workouts and 3 weeks, earlier weeks counted. It reads `Stuck` whatever the change. */
  stuck: boolean;
  /** This period's and the one before's sessions; null: none. */
  points: ComparePoint[] | null;
  previous: ComparePoint[] | null;
}

export interface CompareInput {
  sessions: readonly ProgressSession[];
  today: string;
  span: PeriodSpan;
  /** 0 = the period holding today. */
  offset: number;
  /** The running block's dates, for the `block` span. */
  block?: DateRange | undefined;
  unit: WeightUnit;
  /** Workouts that don't count for a lift's change (Easier, deload, pain-held). */
  skip?: (sessionId: string, exerciseId: string) => boolean;
  /** Left out of up, flat, stuck or down only, as the review leaves them out (deload weeks, another context); they still count for the best. */
  light?: (sessionId: string, exerciseId: string) => boolean;
  implementsOf?: (exerciseId: string) => ImplementCount | null;
}

export interface CompareLiftRequest {
  exerciseId: string;
  name?: string;
  seriesId?: string | null;
  measure?: ExerciseMeasure | null;
}

interface MeasuredPoint {
  date: string;
  value: number;
  /** Reps of the set the weight was done for; null for a measure that isn't a weight. */
  reps: number | null;
  items: readonly LoggedItem[];
  /** Bodyweight only on a lift that also takes added weight. */
  bare: boolean;
}

function bestOf(points: readonly MeasuredPoint[], lower: boolean): MeasuredPoint | null {
  return points.reduce<MeasuredPoint | null>((b, p) => (b === null || (lower ? p.value < b.value : p.value > b.value) || (p.value === b.value && (p.reps ?? 0) > (b.reps ?? 0)) ? p : b), null);
}

/** Every item of one workout's figure compares with every item of the other's. */
const comparable = (a: MeasuredPoint, b: MeasuredPoint): boolean => a.bare === b.bare && a.items.every((x) => b.items.every((y) => comparableItems(x, y)));

/** One lift this period and the one before; null when it has never been logged. */
export function liftCompare(input: CompareInput, req: CompareLiftRequest): LiftCompare | null {
  const [now, prev, older] = [0, -1, -2].map((i) => periodRange(input.today, input.span, Math.min(0, input.offset) + i, input.block)) as [DateRange, DateRange, DateRange];
  const all = collectExerciseSeries(input.sessions, req.exerciseId, { unit: input.unit });
  const series: ExerciseSeries | null = all.find((s) => s.id === req.seriesId) ?? exerciseTabSeries(all, { from: prev.from, to: now.to });
  if (series === null) return null;
  const impl = input.implementsOf?.(req.exerciseId) ?? null;
  const offered = measuresFor(series.kind);
  const bareIn = (ss: ExerciseSeries['sessions'][number]): boolean => series.kind === 'added_bodyweight' && (workingWeight(ss, series)?.value ?? 0) === 0;
  const repsAt = (ss: ExerciseSeries['sessions'][number], m: ExerciseMeasure): number | null => (m === 'weight' ? (workingWeight(ss, series)?.set.reps ?? null) : m === 'top_set' ? (sessionTopSet(ss, series)?.fromSet?.reps ?? null) : null);
  const valuesOf = (m: ExerciseMeasure, r: DateRange) => series.sessions.flatMap((ss) => {
    const v = inRange(ss.date, r) ? measureValue(ss, series, m, impl) : null;
    return v === null ? [] : [{ sessionId: ss.sessionId, date: ss.date, value: v.value, reps: repsAt(ss, m), estimate: v.estimate, bare: bareIn(ss), items: ss.rows.map((x): LoggedItem => ({ equipmentId: x.equipmentId, equipmentKind: x.equipmentKind, convention: x.convention, imported: ss.source === 'import' })) }];
  });
  const has = (m: ExerciseMeasure): boolean => valuesOf(m, { from: older.from, to: now.to }).length > 0;
  const lately = series.sessions.filter((ss) => inRange(ss.date, now));
  const allBare = lately.length > 0 && lately.every(bareIn) && offered.includes('reps');
  const measure = req.measure != null && offered.includes(req.measure) ? req.measure : allBare ? 'reps' : (offered.find(has) ?? offered[0] ?? 'reps');
  const lower = series.kind === 'assisted' && (measure === 'weight' || measure === 'top_set');
  const counted = (r: DateRange) => valuesOf(measure, r).filter((p) => input.skip?.(p.sessionId, req.exerciseId) !== true);
  const change = (r: DateRange, before: DateRange): CompareChange | null => {
    const best = bestOf(counted(r), lower);
    if (best === null) return null;
    const was = bestOf(counted(before).filter((p) => comparable(best, p)), lower);
    return compareChange(best.value, was?.value ?? null, unit, lower, { now: best.reps, before: was?.reps ?? null });
  };
  const best = bestOf(counted(now), lower);
  const unit = MEASURE_UNIT(measure, series.key.unit);
  const here = valuesOf(measure, now);
  const pointsIn = (r: DateRange): VerdictPoint[] => (best === null ? [] : counted(r).filter((p) => comparable(best, p) && input.light?.(p.sessionId, req.exerciseId) !== true).map((p) => ({ week: weekOfDate(p.date), value: p.value, ...(p.reps === null ? {} : { reps: p.reps }) })));
  const { verdict } = liftVerdict(pointsIn(now), { lowerIsBetter: lower, estimate: measure === 'e1rm', earlier: pointsIn({ from: addDays(now.from, -7 * STUCK_WEEKS_BACK), to: addDays(now.from, -1) }) });
  return {
    exerciseId: req.exerciseId,
    name: req.name ?? series.exerciseName,
    seriesId: series.id,
    measure,
    unit,
    estimate: measure === 'e1rm' || here.some((p) => p.estimate),
    best: best === null ? null : round1(best.value),
    change: change(now, prev),
    previousChange: change(prev, older),
    verdict,
    stuck: input.offset >= 0 && verdict === 'stuck',
    points: alignPoints(here, now),
    previous: alignPoints(valuesOf(measure, prev), prev),
  };
}

export interface TrainingCompare {
  sessions: { now: ComparePoint[] | null; previous: ComparePoint[] | null };
  time: { now: ComparePoint[] | null; previous: ComparePoint[] | null };
  sets: { now: ComparePoint[] | null; previous: ComparePoint[] | null };
}

/**
 * The Training chart's lines (its own buckets, `buildTrainingHeadlines`) for the period and the whole one before.
 * A bucket with nothing inside a period he trained in is a real 0; a period with nothing at all is null.
 */
export function trainingCompare(input: { sessions: readonly ProgressSession[]; healthSessions?: readonly CountedSession[]; today: string; span: PeriodSpan; offset: number; block?: DateRange | undefined }): TrainingCompare {
  const counted: readonly CountedSession[] = [...input.sessions, ...(input.healthSessions ?? [])];
  const offset = Math.min(0, input.offset);
  const linesOf = (bar: PeriodBarView) => {
    const h = buildTrainingHeadlines({ counted, window: bar.window, spanIsWeek: bar.span === 'week', comparable: false, previousLabel: '', setsSessions: input.sessions });
    // A bucket may start before the period (the week a month begins in): it sits at the start.
    const line = (s: readonly TrainingSeriesPoint[]): ComparePoint[] | null => (s.every((p) => p.value === 0) ? null : s.map((p) => ({ x: placeIn(p.date, bar.full), date: p.date, value: p.value })));
    return { sessions: line(h.sessions.series), time: line(h.time.series), sets: line(h.sets.series) };
  };
  const now = linesOf(periodBar({ today: input.today, span: input.span, offset, block: input.block }));
  const previous = linesOf(periodBar({ today: input.today, span: input.span, offset: offset - 1, block: input.block }));
  return { sessions: { now: now.sessions, previous: previous.sessions }, time: { now: now.time, previous: previous.time }, sets: { now: now.sets, previous: previous.sets } };
}
