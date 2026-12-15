import { addDays, daysBetween, weekdayIndexOfDate } from '../calendar';
import { NBSP } from '../display';
import type { ActivityKind } from '@fizz/schemas';

import type { ActivityRow } from '../activity';
import { countSessions, oneDecimal, sessionTimeKind, timeInGym } from './activity';
import { calendarSessionRow, type CalendarSessionRow } from './calendar-view';
import { countRowSets, type MuscleInfo } from './muscles';
import { mondayOf } from './exercise';
import type { PeriodBarView } from './period-bar';
import { planDayColour, planDayHues, planDayKey, type PlanDayColour } from './plan-day-colours';
import type { CountedSession, HealthStrengthSession } from './health-sessions';
import type { ProgressSession } from './projection';
import { countNoun, dayMonth, gymTimeText, gymTimeWords, monthName, weekdayDayMonthLong, WEEKDAY_LETTER } from './text';
import { inRange, type DateRange, type ProgressWindow } from './window';

/**
 * (Redesign v3 C3, C4; Ben 27 Oct) Progress › Training for the period bar's period: the Month calendar (shaded day
 * tiles, one dot per gym session coloured by its plan day, a ring per activity, legend), the Week's 7 days, or the
 * 3M/6M/1Y bar per week; and the totals against the previous period. Only what was logged (rule 6): no planned day is
 * drawn, nothing is estimated. Pure; the screen lays it out.
 */

/** The plan in use: its day names in plan order and the routines each day was made from (older workouts carry only those). */
export interface TrainingPlanDays {
  planId: string;
  days: readonly { dayIndex: number; name: string; routineIds: readonly string[] }[];
}

/** The plan in use's days for the calendar: its version's day names and each routine made for a day (`planDayOf`). */
export function trainingPlanDays(planId: string, dayNames: readonly string[], routines: readonly { id: string; dayIndex: number | null }[]): TrainingPlanDays {
  return {
    planId,
    days: dayNames.map((name, dayIndex) => ({ dayIndex, name, routineIds: routines.filter((r) => r.dayIndex === dayIndex).map((r) => r.id) })),
  };
}

export interface TrainingActivityInput {
  date: string;
  row: ActivityRow;
}

export interface TrainingPeriodInput {
  /** Every finished workout, any order. */
  sessions: readonly ProgressSession[];
  /**
   * (Ben, 3 Nov) Health strength workouts of their own (`healthStrengthSessions`), any order: counted in Sessions, Time,
   * A week, the bars and the month's count only (no sets); the tiles show them as their Health activity. Absent: none.
   */
  healthSessions?: readonly HealthStrengthSession[];
  exercises: ReadonlyMap<string, MuscleInfo>;
  gymNames?: Readonly<Record<string, string>>;
  today: string;
  bar: PeriodBarView;
  plan: TrainingPlanDays | null;
  /** Done activities in the bar's whole period (Month and Week only; ignored otherwise). */
  activities?: readonly TrainingActivityInput[];
  /** Ben's days-a-week aim (Profile); null: none, so no week is greyed. */
  aim: number | null;
  /** The first day with anything logged: no delta against a period wholly before it (nothing to compare). */
  earliest: string;
}

export type TileMark = ({ kind: 'dot'; colour: PlanDayColour } | { kind: 'ring' }) & { activityKind: MonthActivityKind };

/** The activity-kind icon a mark draws: `gym` for a strength session, else the logged activity's kind. */
export type MonthActivityKind = 'gym' | ActivityKind;

/** What a day tile opens: its one workout or activity, or (several) the day's list under the grid. */
export type TileOpen = { kind: 'session'; sessionId: string } | { kind: 'activity'; activityId: string } | { kind: 'day'; date: string };

export interface DayTile {
  date: string;
  day: number;
  /** `done`: any workout or activity (light green); `future`: after today (faded). */
  state: 'done' | 'empty' | 'future';
  isToday: boolean;
  /** At most `TILE_MARKS_MAX`; `more` counts the rest. */
  marks: TileMark[];
  more: number;
  /** `Tuesday 27 October, today, Push, Run`. */
  words: string;
  open: TileOpen | null;
  /** Month only: false for a leading or trailing day of an adjacent month (dimmed, no marks, not tappable). */
  inMonth: boolean;
}

export interface LegendItem {
  key: string;
  label: string;
  mark: TileMark;
}

/** Month only: an icon-and-word legend row for the activity kinds actually logged that month (gym, run, ride, swim, sport, other). */
export interface KindLegendItem {
  key: string;
  kind: MonthActivityKind;
  label: string;
}

export interface DayListRow {
  key: string;
  kind: 'session' | 'activity';
  id: string;
  title: string;
  detail: string;
  colour: PlanDayColour | null;
  words: string;
}

export interface TotalItem {
  key: 'sessions' | 'time' | 'sets' | 'per_week';
  value: string;
  label: string;
  /** `+2 vs Sep` (the first item names the period), `+1 h 10`, `−24`; null when there's nothing honest to compare. */
  delta: string | null;
  words: string;
}

export interface WeekBar {
  monday: string;
  count: number;
  /** A finished week under the aim (greyed); null with no aim or for the week in progress. */
  underAim: boolean | null;
  current: boolean;
  words: string;
}

/** Month only, the week column: strength workouts done that Monday–Sunday week against the plan or aim (`4/6`); the count alone with neither. */
export interface MonthWeekTotal {
  value: string;
  /** True once done meets plan/aim (shown in `status.done` text, never colour alone: the number itself is the status). */
  met: boolean;
  words: string;
}

/** One weekly (or monthly, for 1Y) point on a Training mini chart. */
export interface TrainingSeriesPoint {
  date: string;
  value: number;
}

/** (7 Dec redesign) The weekly-average headline for one metric, its change line and the mini chart's series. */
export interface TrainingMetricHeadline {
  /** `4.6 sessions a week`, `3 h 20 a week`, `5 sessions this week` (Week span: a total, not an average). */
  headline: string;
  /** Null: nothing honest to compare (not comparable, or the metric has no data in either period). */
  change: { text: string; tone: 'up' | 'down' | 'flat' } | null;
  series: readonly TrainingSeriesPoint[];
  words: string;
}

export interface TrainingHeadlinesView {
  sessions: TrainingMetricHeadline;
  time: TrainingMetricHeadline;
  /** Sets a week, same shape; its series uses working sets, not health-session data (none carries sets). */
  sets: TrainingMetricHeadline;
  /** Sessions only (§5 "Chart.": dashed target line, `plan N` while a plan runs, else `aim N`); null with neither. */
  sessionsTarget: { value: number; label: string } | null;
}

export interface TrainingPeriodView {
  /** Month: Monday-first rows of 7, every day in the grid (leading/trailing days of other months are `inMonth: false`, dimmed). */
  month: {
    weeks: DayTile[][];
    workouts: { label: string; count: number; month: string; words: string };
    /** Aligned to `weeks`: that row's done/plan. */
    weekTotals: MonthWeekTotal[];
    /** Column header over the week total, e.g. `Done/plan`. */
    weekColumnHeader: string;
    /** Icon-and-word legend of kinds actually logged this month; empty when nothing was logged. */
    kindLegend: KindLegendItem[];
  } | null;
  /** Week: the 7 days. */
  week: DayTile[] | null;
  /** 3M/6M/1Y: one bar per Monday–Sunday week starting in the period, up to this week. */
  bars: { weeks: WeekBar[]; max: number; aim: string | null; /** The aim's height, 0–1 of `max` (drawn as a line); null with none. */ aimLine: number | null; first: string; last: string; words: string } | null;
  /** Shown for Month and Week (the dots need it); every colour used plus neutral and the ring, never colour alone. */
  legend: LegendItem[];
  weekdayLetters: readonly string[];
  /** Days with more than one thing: the list a tap shows under the grid. */
  dayRows: Readonly<Record<string, DayListRow[]>>;
  /** (7 Dec redesign) The weekly-average headline, replacing the flat Sessions/Time/A week tiles. Null: nothing logged. */
  headlines: TrainingHeadlinesView | null;
  totals: TotalItem[];
  totalsWords: string;
}

export const TILE_MARKS_MAX = 3;

const ACTIVITY_LEGEND = 'Run / other';

/** Working sets: hard and easy, not warm-ups (as the calendar's day rows count them). */
function workingSets(s: ProgressSession): number {
  return s.exercises.reduce((n, ex) => {
    const c = countRowSets(ex);
    return n + c.hard + c.easy;
  }, 0);
}

/** The plan day a workout was, by name; null for a workout that wasn't a plan day. */
export function sessionPlanDayName(s: Pick<ProgressSession, 'planDay' | 'routineId' | 'name'>, plan: TrainingPlanDays | null): string | null {
  if (plan !== null) {
    if (s.planDay !== undefined && s.planDay.planId === plan.planId) {
      const day = plan.days.find((d) => d.dayIndex === s.planDay?.dayIndex);
      if (day !== undefined) return day.name;
    }
    if (s.routineId !== undefined) {
      const day = plan.days.find((d) => d.routineIds.includes(s.routineId ?? ''));
      if (day !== undefined) return day.name;
    }
  }
  // A day of another (older) plan: its own name, so it still gets its day's colour.
  if (s.planDay !== undefined) return s.name !== null && s.name.trim() !== '' ? s.name : null;
  return null;
}

function signedCount(n: number): string {
  return n > 0 ? `+${String(n)}` : n < 0 ? `−${String(-n)}` : '±0';
}

/** `signedCount`, but for a per-week rate (a float, not a whole count): `+1.3`, `−0.5`, `±0`. */
function signedRate(n: number): string {
  const r = oneDecimal(n);
  return r > 0 ? `+${oneDecimal(r).toFixed(1)}` : r < 0 ? `−${oneDecimal(-r).toFixed(1)}` : '±0';
}

/** `+1 h 10`, `−25 min`, `±0`. */
function signedTime(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes === 0) return '±0';
  const sign = minutes > 0 ? '+' : '−';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${String(m)}${NBSP}min`;
  return m === 0 ? `${sign}${String(h)}${NBSP}h` : `${sign}${String(h)}${NBSP}h ${String(m)}`;
}

/** The weekly/monthly buckets' total timed minutes (ms), lined up with `SessionCounts.weeks`/`months`. */
function minutesByBucket(sessions: readonly CountedSession[], buckets: readonly { from: string; to: string }[]): number[] {
  return buckets.map((b) => {
    let ms = 0;
    for (const s of sessions) {
      if (!inRange(s.date, { from: b.from, to: b.to })) continue;
      const kind = sessionTimeKind(s);
      if (kind.kind === 'timed') ms += kind.ms;
    }
    return ms;
  });
}

/**
 * (7 Dec redesign) The weekly average for Sessions, Time and Sets, replacing the old flat tiles: a mean per full
 * week in `window` (the window's own span is the divisor, same basis as `SessionCounts.perWeek` — a close
 * approximation of "full weeks only", not an exact exclusion of the current partial week); Week span shows that
 * week's total instead (PG: "a daily average is meaningless"). The change line compares against the previous
 * period at the same per-week rate; null when not comparable, the metric has no timed data in either period, or
 * (8 Dec bug) the current window is too early into a still-running period for the rate to mean anything.
 *
 * **Early-period gate.** `window.days` is already clamped to today for the period in progress (`periodBar`), so a
 * Month 8 days in reports `window.days = 8` against a 30-ish-day `fullDays`. Dividing a handful of sessions by
 * that short, volatile span inflates the rate (6 sessions ÷ 1.14 elapsed weeks reads as "5.3 a week", nothing like
 * the settled full-period number it's compared against). The rule: a comparison needs the current window to have
 * covered at least half of a full period's days — any less and the rate is dominated by noise (a single session
 * shifts it by 50%+) rather than signal, so showing a delta the same way as a settled period would overstate it.
 * At exactly half, both sides are about equally "a week or so" of data; that's the line, not an arbitrary day
 * count. Finished (non-current) periods always have `window.days === fullDays`, so they're unaffected.
 */
export function buildTrainingHeadlines(input: {
  counted: readonly CountedSession[];
  window: ProgressWindow;
  spanIsWeek: boolean;
  comparable: boolean;
  previousLabel: string;
  /** The period's full day count, undamped by today; defaults to `window.days` (no early-period gating). */
  fullDays?: number;
  /** Sessions with their exercises, for the Sets series/total (health sessions carry no sets). */
  setsSessions?: readonly ProgressSession[];
  /** Sessions chart only (§5): the dashed target line, `plan N` while a plan runs, else `aim N`. */
  target?: { value: number; label: string } | null;
}): TrainingHeadlinesView {
  const { window, spanIsWeek, comparable, previousLabel } = input;
  const fullDays = input.fullDays ?? window.days;
  // Early-period gate (see doc comment above): below half a full period's days elapsed, the rate is too noisy.
  const earlyPeriod = window.days < fullDays / 2;
  const counts = countSessions(input.counted, window);
  const time = timeInGym(input.counted, window);
  const buckets: readonly { from: string; to: string; count: number }[] = counts.weeks ?? counts.months ?? [];
  const minutes = minutesByBucket(input.counted, buckets);
  const sessionsSeries: TrainingSeriesPoint[] = buckets.map((b) => ({ date: b.from, value: b.count }));
  const timeSeries: TrainingSeriesPoint[] = buckets.map((b, i) => ({ date: b.from, value: Math.round((minutes[i] ?? 0) / 60_000) }));

  const weeksSpan = Math.max(1 / 7, window.days / 7);
  const change = (curr: number, prev: number, fmt: (n: number) => string, pctBase: number, allowed: boolean): TrainingMetricHeadline['change'] => {
    if (!allowed) return null;
    const d = curr - prev;
    const tone: 'up' | 'down' | 'flat' = d > 1e-9 ? 'up' : d < -1e-9 ? 'down' : 'flat';
    const pct = pctBase > 0 ? Math.round((d / pctBase) * 100) : null;
    return { text: `${fmt(d)}${pct === null || pct === 0 ? '' : ` (${pct > 0 ? '+' : ''}${String(pct)}%)`} vs ${previousLabel}`, tone };
  };

  const sessionsComparable = comparable && !earlyPeriod;
  const sessionsHeadline = spanIsWeek ? `${countNoun(counts.count, 'session', 'sessions')} this week` : `${oneDecimal(counts.count / weeksSpan).toFixed(1)} sessions a week`;
  const sessionsChange = spanIsWeek
    ? change(counts.count, counts.previousCount, signedCount, counts.previousCount, sessionsComparable)
    : change(counts.count / weeksSpan, counts.previousCount / weeksSpan, signedRate, counts.previousCount / weeksSpan, sessionsComparable);
  const sessions: TrainingMetricHeadline = {
    headline: sessionsHeadline,
    change: sessionsChange,
    series: sessionsSeries,
    words: `${sessionsHeadline}${sessionsChange === null ? '' : `, ${sessionsChange.text.replace('−', 'minus ').replace('±0', 'same')}`}`,
  };

  const timeComparable = comparable && !earlyPeriod && time.timedCount > 0 && time.previousTimedCount > 0;
  const minutesAWeek = time.totalMs / weeksSpan;
  const timeHeadline = time.timedCount === 0 ? '—' : spanIsWeek ? gymTimeText(time.totalMs) : `${gymTimeText(minutesAWeek)} a week`;
  const timeChangeRaw = change(spanIsWeek ? time.totalMs : minutesAWeek, spanIsWeek ? time.previousTotalMs : time.previousTotalMs / weeksSpan, signedTime, time.previousTotalMs, timeComparable);
  const time_: TrainingMetricHeadline = {
    headline: timeHeadline,
    change: timeChangeRaw,
    series: timeSeries,
    words: `Time ${timeHeadline === '—' ? 'not available' : timeHeadline}${timeChangeRaw === null ? '' : `, ${timeChangeRaw.text.replace('−', 'minus ').replace('±0', 'same')}`}`,
  };

  const setsSessions = input.setsSessions ?? [];
  const setsOf = (range: DateRange) => {
    let n = 0;
    for (const s of setsSessions) if (inRange(s.date, range)) n += workingSets(s);
    return n;
  };
  const setsCurrent = setsOf(window);
  const setsPrevious = setsOf(window.previous);
  const setsSeries: TrainingSeriesPoint[] = buckets.map((b) => ({ date: b.from, value: setsOf({ from: b.from, to: b.to }) }));
  const setsComparable = comparable && !earlyPeriod;
  const setsHeadline = spanIsWeek ? `${countNoun(setsCurrent, 'set', 'sets')} this week` : `${oneDecimal(setsCurrent / weeksSpan).toFixed(1)} sets a week`;
  const setsChange = spanIsWeek
    ? change(setsCurrent, setsPrevious, signedCount, setsPrevious, setsComparable)
    : change(setsCurrent / weeksSpan, setsPrevious / weeksSpan, signedRate, setsPrevious / weeksSpan, setsComparable);
  const sets: TrainingMetricHeadline = {
    headline: setsHeadline,
    change: setsChange,
    series: setsSeries,
    words: `${setsHeadline}${setsChange === null ? '' : `, ${setsChange.text.replace('−', 'minus ').replace('±0', 'same')}`}`,
  };

  return { sessions, time: time_, sets, sessionsTarget: input.target ?? null };
}

export function buildTrainingPeriodView(input: TrainingPeriodInput): TrainingPeriodView {
  const { bar, today } = input;
  const window = bar.window;
  const gymNames = input.gymNames ?? {};
  const planNames = input.plan?.days.map((d) => d.name) ?? [];
  const inWindow = input.sessions.filter((s) => inRange(s.date, window)).sort((a, b) => a.startedMs - b.startedMs);

  // Totals against the whole previous period. Nothing to compare when it lies wholly before the first log.
  const counted: readonly CountedSession[] = input.healthSessions === undefined || input.healthSessions.length === 0 ? input.sessions : [...input.sessions, ...input.healthSessions];
  const counts = countSessions(counted, window);
  const time = timeInGym(counted, window);
  const comparable = window.previous.to >= input.earliest;
  const fullDays = daysBetween(bar.full.from, bar.full.to) + 1;
  // (Design, 7 Dec) The plan's own sessions-a-week wins over Profile's aim while it runs; computed early, the
  // headline chart's Sessions chip needs it for the dashed target line too.
  const planSessionsAWeek = input.plan === null ? null : input.plan.days.filter((d) => d.routineIds.length > 0).length;
  const planOrAim = planSessionsAWeek !== null && planSessionsAWeek > 0 ? planSessionsAWeek : (input.aim ?? null);
  const sessionsTarget = planOrAim !== null && planOrAim > 0 ? { value: planOrAim, label: `${planSessionsAWeek !== null && planSessionsAWeek > 0 ? 'plan' : 'aim'} ${String(planOrAim)}` } : null;
  const headlines = buildTrainingHeadlines({ counted, window, spanIsWeek: bar.span === 'week', comparable, previousLabel: bar.previousLabel, fullDays, setsSessions: input.sessions, target: sessionsTarget });
  let sets = 0;
  for (const s of inWindow) sets += workingSets(s);
  let prevSets = 0;
  for (const s of input.sessions) if (inRange(s.date, window.previous)) prevSets += workingSets(s);
  // A time delta only when every workout in both periods has a time (imports have none): never a part-total as a change.
  const timedFully = time.timedCount === time.sessionCount && time.previousTimedCount === counts.previousCount;
  const vs = `vs ${bar.previousLabel}`;
  const sessionsDelta = comparable ? `${signedCount(counts.count - counts.previousCount)} ${vs}` : null;
  const totals: TotalItem[] = [
    { key: 'sessions', value: String(counts.count), label: 'Sessions', delta: sessionsDelta, words: `${countNoun(counts.count, 'session', 'sessions')}${sessionsDelta === null ? '' : `, ${sessionsDelta.replace('−', 'minus ').replace('±0', 'same')}`}` },
    {
      key: 'time',
      value: time.timedCount === 0 ? '—' : gymTimeText(time.totalMs),
      label: 'Time',
      delta: comparable && timedFully && time.sessionCount + counts.previousCount > 0 ? signedTime(time.totalMs - time.previousTotalMs) : null,
      words: time.timedCount === 0 ? 'Time not available' : `Time ${gymTimeWords(time.totalMs)}`,
    },
  ];
  if (bar.span === 'week' || bar.span === 'month') {
    const d = comparable ? signedCount(sets - prevSets) : null;
    totals.push({ key: 'sets', value: String(sets), label: 'Sets', delta: d, words: `${countNoun(sets, 'set', 'sets')}${d === null ? '' : `, ${d.replace('−', 'minus ').replace('±0', 'same')}`}` });
  } else {
    const perWeek = oneDecimal(counts.count / (window.days / 7));
    totals.push({ key: 'per_week', value: perWeek.toFixed(1), label: 'A week', delta: null, words: `${perWeek.toFixed(1)} a week` });
  }
  const totalsWords = totals.map((t) => t.words).join('. ');

  // Day tiles (Month and Week): every session a dot by its plan day, every done activity a ring.
  const hues = planDayHues(planNames);
  const byDate = new Map<string, ProgressSession[]>();
  for (const s of inWindow) {
    const list = byDate.get(s.date);
    if (list === undefined) byDate.set(s.date, [s]);
    else list.push(s);
  }
  const actsByDate = new Map<string, ActivityRow[]>();
  const tiled = bar.span === 'week' || bar.span === 'month';
  for (const a of tiled ? (input.activities ?? []) : []) {
    if (!inRange(a.date, bar.full) || a.row.planned) continue;
    const list = actsByDate.get(a.date);
    if (list === undefined) actsByDate.set(a.date, [a.row]);
    else list.push(a.row);
  }
  const legendNames = new Map<string, string>();
  for (const n of planNames) legendNames.set(planDayKey(n), n);
  const dayRows: Record<string, DayListRow[]> = {};
  const tile = (date: string): DayTile => {
    const ss = byDate.get(date) ?? [];
    const acts = actsByDate.get(date) ?? [];
    const named = ss.map((s) => ({ s, name: sessionPlanDayName(s, input.plan) }));
    const marks: TileMark[] = [];
    for (const { name } of named) {
      const colour = name === null ? 'neutral' : planDayColour(name, planNames);
      if (colour !== 'neutral' && name !== null && !legendNames.has(planDayKey(name))) legendNames.set(planDayKey(name), name);
      marks.push({ kind: 'dot', colour, activityKind: 'gym' });
    }
    for (const a of acts) marks.push({ kind: 'ring', activityKind: a.kind });
    const future = date > today;
    const any = ss.length + acts.length;
    const parts = [...named.map(({ s, name }) => name ?? sessionTitle(s, input.exercises, gymNames)), ...acts.map((a) => a.title)];
    const words = `${weekdayDayMonthLong(date)}${date === today ? ', today' : ''}${parts.length === 0 ? '' : `, ${parts.join(', ')}`}`;
    let open: TileOpen | null = null;
    if (any === 1) {
      const s = ss[0];
      const a = acts[0];
      open = s !== undefined ? { kind: 'session', sessionId: s.sessionId } : a !== undefined ? { kind: 'activity', activityId: a.activityId } : null;
    } else if (any > 1) {
      open = { kind: 'day', date };
      dayRows[date] = [
        ...named.map(({ s, name }): DayListRow => {
          const row: CalendarSessionRow = calendarSessionRow(s, input.exercises, gymNames);
          return { key: `s:${s.sessionId}`, kind: 'session', id: s.sessionId, title: row.title, detail: row.detail, colour: name === null ? 'neutral' : planDayColour(name, planNames), words: row.words };
        }),
        ...acts.map((a): DayListRow => ({ key: `a:${a.activityId}`, kind: 'activity', id: a.activityId, title: a.title, detail: a.detail, colour: null, words: a.accessibilityLabel })),
      ];
    }
    return {
      date,
      day: Number(date.slice(8, 10)),
      state: future ? 'future' : any > 0 ? 'done' : 'empty',
      isToday: date === today,
      marks: marks.slice(0, TILE_MARKS_MAX),
      more: Math.max(0, marks.length - TILE_MARKS_MAX),
      words,
      open,
      inMonth: true,
    };
  };

  /** A dimmed day outside the shown month: no data read for it, not tappable. */
  const outsideTile = (date: string): DayTile => ({
    date,
    day: Number(date.slice(8, 10)),
    state: 'empty',
    isToday: false,
    marks: [],
    more: 0,
    words: weekdayDayMonthLong(date),
    open: null,
    inMonth: false,
  });

  let month: TrainingPeriodView['month'] = null;
  let week: TrainingPeriodView['week'] = null;
  let bars: TrainingPeriodView['bars'] = null;
  if (bar.span === 'month') {
    const first = bar.full.from;
    const length = daysBetween(first, bar.full.to) + 1;
    const leading = weekdayIndexOfDate(first);
    const weeks: DayTile[][] = [];
    let row: DayTile[] = Array.from({ length: leading }, (_, i) => outsideTile(addDays(first, i - leading)));
    for (let i = 0; i < length; i += 1) {
      row.push(tile(addDays(first, i)));
      if (row.length === 7) {
        weeks.push(row);
        row = [];
      }
    }
    if (row.length > 0) {
      const have = row.length;
      for (let i = 0; i < 7 - have; i += 1) row.push(outsideTile(addDays(bar.full.to, i + 1)));
      weeks.push(row);
    }
    const name = monthName(first.slice(0, 7));
    // The month's list shows the Health ones too (as their Health rows), so its count does.
    const listed = inWindow.length + (input.healthSessions ?? []).filter((s) => inRange(s.date, window)).length;
    const weekTotals = weeks.map((w) => monthWeekTotal(input.sessions, w, planOrAim));
    const kindLegend = monthKindLegend(weeks);
    month = { weeks, workouts: { label: `${name} workouts`, count: listed, month: first.slice(0, 7), words: `${name} workouts, ${String(listed)}` }, weekTotals, weekColumnHeader: 'Done/plan', kindLegend };
  } else if (bar.span === 'week') {
    week = Array.from({ length: 7 }, (_, i) => tile(addDays(bar.full.from, i)));
  } else {
    bars = weekBars(counted, bar.full, today, planOrAim, planSessionsAWeek !== null && planSessionsAWeek > 0 ? 'plan' : 'aim');
  }

  const legend: LegendItem[] = [];
  if (tiled) {
    for (const [key, label] of legendNames) legend.push({ key: `d:${key}`, label, mark: { kind: 'dot', colour: hues.get(key) ?? planDayColour(label, planNames), activityKind: 'gym' } });
    // Always shown, so the legend is never empty and never colour alone.
    legend.push({ key: 'neutral', label: planNames.length === 0 ? 'Workout' : 'Other', mark: { kind: 'dot', colour: 'neutral', activityKind: 'gym' } });
    legend.push({ key: 'activity', label: ACTIVITY_LEGEND, mark: { kind: 'ring', activityKind: 'other' } });
  }

  return { month, week, bars, legend, weekdayLetters: WEEKDAY_LETTER, dayRows, headlines, totals, totalsWords };
}

function sessionTitle(s: ProgressSession, exercises: ReadonlyMap<string, MuscleInfo>, gymNames: Readonly<Record<string, string>>): string {
  return calendarSessionRow(s, exercises, gymNames).title;
}

/** Word for each month-calendar icon kind, used by the legend. */
export const MONTH_KIND_WORD: Readonly<Record<MonthActivityKind, string>> = { gym: 'Gym', run: 'Run', ride: 'Ride', swim: 'Swim', sport: 'Sport', other: 'Other' };

const MONTH_KIND_ORDER: readonly MonthActivityKind[] = ['gym', 'run', 'ride', 'swim', 'sport', 'other'];

/** Icon-and-word legend of the activity kinds actually drawn on the grid this month, in a fixed order; empty if none. */
function monthKindLegend(weeks: readonly (readonly DayTile[])[]): KindLegendItem[] {
  const present = new Set<MonthActivityKind>();
  for (const week of weeks) for (const t of week) for (const m of t.marks) present.add(m.activityKind);
  return MONTH_KIND_ORDER.filter((k) => present.has(k)).map((k) => ({ key: k, kind: k, label: MONTH_KIND_WORD[k] }));
}

/** The week column (`4/6`): strength workouts finished that Monday–Sunday week against the plan's or Profile's days a week; the count alone with neither. */
function monthWeekTotal(sessions: readonly ProgressSession[], week: readonly DayTile[], planOrAim: number | null): MonthWeekTotal {
  const monday = week[0]?.date ?? '';
  const sunday = week[6]?.date ?? monday;
  let done = 0;
  for (const s of sessions) if (s.date >= monday && s.date <= sunday) done += 1;
  const met = planOrAim !== null && planOrAim > 0 && done >= planOrAim;
  const value = planOrAim !== null && planOrAim > 0 ? `${String(done)}/${String(planOrAim)}` : String(done);
  const words = `Week of ${dayMonth(monday)}, ${countNoun(done, 'session', 'sessions')}${planOrAim !== null && planOrAim > 0 ? ` of ${String(planOrAim)} planned` : ''}`;
  return { value, met, words };
}

/**
 * One bar per Monday–Sunday week whose Monday is in `full`, up to this week; weeks under the target greyed once
 * over. `source`: `plan` reads `plan N` on the target line (Ben/design, 7 Dec: the plan's own sessions-a-week wins
 * over Profile's aim while a plan runs); `aim` (default) reads `aim N` (Profile, no plan running).
 */
export function weekBars(sessions: readonly CountedSession[], full: DateRange, today: string, aim: number | null, source: 'plan' | 'aim' = 'aim'): NonNullable<TrainingPeriodView['bars']> {
  const firstMonday = weekdayIndexOfDate(full.from) === 0 ? full.from : addDays(mondayOf(full.from), 7);
  const lastDay = full.to < today ? full.to : today;
  const thisMonday = mondayOf(today);
  const mondays: string[] = [];
  // Bounded (hang fix, 27 Oct): far more weeks than any period holds.
  for (let m = firstMonday; m <= lastDay && mondays.length < 600; m = addDays(m, 7)) mondays.push(m);
  const counts = new Map<string, number>(mondays.map((m) => [m, 0]));
  const end = mondays.length === 0 ? firstMonday : addDays(mondays[mondays.length - 1] ?? firstMonday, 6);
  for (const s of sessions) {
    if (s.date < firstMonday || s.date > end) continue;
    const m = mondayOf(s.date);
    const n = counts.get(m);
    if (n !== undefined) counts.set(m, n + 1);
  }
  const weeks: WeekBar[] = mondays.map((monday) => {
    const count = counts.get(monday) ?? 0;
    const current = monday === thisMonday;
    const underAim = aim === null || aim <= 0 || current ? null : count < aim;
    return { monday, count, underAim, current, words: `Week of ${dayMonth(monday)}: ${countNoun(count, 'session', 'sessions')}${underAim === true ? ', under your aim' : ''}${current ? ', this week' : ''}` };
  });
  const last = weeks[weeks.length - 1];
  const max = Math.max(aim ?? 0, 1, ...weeks.map((w) => w.count));
  return {
    weeks,
    max,
    aim: aim === null || aim <= 0 ? null : `${source} ${String(aim)}`,
    aimLine: aim === null || aim <= 0 ? null : aim / max,
    first: weeks[0] === undefined ? '' : dayMonth(weeks[0].monday),
    last: last === undefined ? '' : last.current ? 'this week' : dayMonth(last.monday),
    words: `Sessions per week, ${countNoun(weeks.length, 'week', 'weeks')}${aim === null || aim <= 0 ? '' : `, ${source} ${String(aim)}`}. ${weeks.map((w) => w.words).join('. ')}`,
  };
}
