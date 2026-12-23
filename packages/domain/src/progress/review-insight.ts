import type { MuscleGroup } from '@fizz/schemas';

import { STALL_RULES } from '../stall';
import { muscleStatus, overTarget, PLAN_MUSCLE_GROUPS, MUSCLE_FLAG_CEILING } from './muscle-sets';

/**
 * (Ben, 7 Dec; docs/design/progress-visuals-7dec.md §3) Insight-first block and weekly reviews, pure. Findings are
 * ranked by fixed rules from counts the code already has (no AI, no invented data); the verdict is built from counts
 * only (no code-chosen adjective beyond the fixed lead rule); per-muscle state drives the body map. The UI lays out
 * what these return and computes nothing.
 */

export const INSIGHT_COPY = {
  nothing: 'Nothing stood out',
  emptyBlock: 'No workouts in this block.',
  emptyWeek: 'No workouts this week.',
  soFar: 'So far',
  stale: 'Out of date. Refresh.',
  low: 'low',
  high: 'high',
} as const;

export type FindingKind = 'deload' | 'lift_stalled' | 'session_frequency' | 'muscle_low' | 'muscle_high' | 'record' | 'best_gain' | 'attendance';
export type FindingTone = 'stalled' | 'low' | 'up' | 'record' | 'over';

export interface InsightLift {
  id: string;
  name: string;
  bodyweight: boolean;
  stalled: boolean;
  /** Trained weeks in a row with no new best (block) or comparable sessions (weekly). */
  stalledFor: number | null;
  /** What `stalledFor` counts: block weeks (default) or the weekly review's sessions. */
  stalledUnit?: 'week' | 'session';
  /** (22 Dec) No new best because it is going down: never called stuck. */
  down?: boolean;
  painHeld: boolean;
  /** Held at a machine max or rep cap: never stalled. */
  ceiling: boolean;
  /** Est. 1RM (kg or lb, same unit) at the start and end; null for bodyweight lifts and where not meaningful. */
  e1rm: { start: number; end: number } | null;
  /** Reps first and last (bodyweight lifts compare these). */
  reps: { start: number; end: number } | null;
  /** Counted sessions of the lift in the window. */
  sessions: number;
  /** Top set text for Previous / Now (already formatted, `BW × 8`, `100 × 5`). */
  previous: string | null;
  now: string | null;
  /** Percent change of est. 1RM (reps for bodyweight); null: not comparable. */
  changePct: number | null;
  /** A record found by the feed rule: `85 × 6`; null: none (not wired when the caller has no stored history). */
  record: string | null;
  /** Evidence: the lift's counted sessions, oldest first. */
  series: { label: string; text: string }[];
  unit: string;
}

export interface InsightMuscle {
  group: MuscleGroup;
  /** Direct working sets per counted week, oldest first; `deload` weeks never count as low. */
  weeks: { label: string; sets: number; deload: boolean }[];
  range: { min: number; max: number } | null;
  /** Average over the counted (non-deload) weeks; the weekly review: this week. */
  avg: number | null;
  /** Contributing lifts, most sets first: `Bench Press 6`. */
  contributors: { name: string; sets: number }[];
}

export interface InsightInput {
  mode: 'block' | 'week';
  /** Weekly review opened before the week ended: muscle-low waits. */
  inProgress: boolean;
  weeksCounted: number;
  /** Block ended early: `4 of 6 weeks`. */
  weeksLabel: string | null;
  lifts: readonly InsightLift[];
  muscles: readonly InsightMuscle[];
  sessions: { done: number; planned: number | null };
  /** Missed planned sessions in the window as weekday numbers (0 Mon .. 6 Sun), and the week's own misses (weekly). */
  missed: readonly number[];
  missedThisWeek: readonly number[];
  /** Planned sessions in the window per weekday, for `Fridays missed 3 of 4`. */
  plannedByWeekday: readonly number[];
  /** Offline-capable and local: nothing here needs the coach. */
  hasWorkouts: boolean;
}

export interface FindingChange {
  /** `muscle_sets`: the rebalance engine's own change; `deload_first` offers a deload; `move_day` opens the plan editor. */
  kind: 'muscle_sets' | 'deload_first' | 'move_day';
  /** The muscle names it concerns, in order. */
  groups: readonly MuscleGroup[];
  /** `+2 biceps sets`, as the rule computes it; the service replaces it with the engine's own text on Apply. */
  text: string;
  /** What it answers: `Biceps low`. */
  answers: string;
}

export interface Finding {
  kind: FindingKind;
  rank: number;
  tone: FindingTone;
  /** The name line: `Back Squat`, `Biceps`, `2 lifts`, `Fridays`. */
  name: string;
  /** The fact line: `Stuck 3 weeks`, `Low 5 of 6 weeks`. */
  fact: string;
  /** One accessible sentence. */
  accessibilityLabel: string;
  /** Ids of lifts and groups it covers (evidence sheet). */
  liftIds: readonly string[];
  groups: readonly MuscleGroup[];
  /** Larger first within a rank. */
  magnitude: number;
  change: FindingChange | null;
  /** The rule in one sentence (Why?). */
  why: string;
}

/** Findings the reviews show now. */
export const SHIPPED_FINDINGS: ReadonlySet<FindingKind> = new Set<FindingKind>(['lift_stalled', 'session_frequency', 'muscle_low', 'record']);

/** Below four fifths of the block's planned sessions: a real count against the plan, not a proxy. */
export const SESSION_FREQUENCY_RULES = { attendedFraction: 0.8 } as const;

const WEEKDAY = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'] as const;
const names = (xs: readonly string[]): string => (xs.length <= 2 ? xs.join(', ') : `${xs.slice(0, 2).join(', ')} +${String(xs.length - 2)}`);

/** Counted weeks of a muscle: not deload. */
const counted = (m: InsightMuscle) => m.weeks.filter((w) => !w.deload);

/** Weeks below / above the muscle's range among the counted ones. */
export function muscleWeekCounts(m: InsightMuscle): { below: number; above: number; of: number } {
  const r = m.range;
  const c = counted(m);
  if (r === null) return { below: 0, above: 0, of: c.length };
  return { below: c.filter((w) => muscleStatus(w.sets, r) === 'below').length, above: c.filter((w) => muscleStatus(w.sets, r) === 'above').length, of: c.length };
}

/**
 * Block: below in at least two thirds of counted weeks (min 2). Weekly: below this week and the week before ("2 weeks
 * running"); a week in progress never qualifies.
 */
export function muscleIsLow(m: InsightMuscle, mode: 'block' | 'week', inProgress: boolean): boolean {
  if (m.range === null) return false;
  const c = muscleWeekCounts(m);
  if (mode === 'week') {
    if (inProgress) return false;
    const w = counted(m).slice(-2);
    return w.length === 2 && w.every((x) => muscleStatus(x.sets, m.range as { min: number; max: number }) === 'below');
  }
  return c.of >= 2 && c.below * 3 >= c.of * 2;
}

export function muscleIsHigh(m: InsightMuscle, mode: 'block' | 'week', inProgress: boolean): boolean {
  if (m.range === null) return false;
  const c = muscleWeekCounts(m);
  if (mode === 'week') {
    if (inProgress) return false;
    const w = counted(m).slice(-2);
    return w.length === 2 && w.every((x) => muscleStatus(x.sets, m.range as { min: number; max: number }) === 'above');
  }
  return c.of >= 2 && c.above * 3 >= c.of * 2;
}

/** `+2 biceps sets`: up to the range floor from the average, at least 1, at most 4. */
export function lowMuscleAdd(m: Pick<InsightMuscle, 'range' | 'avg'>): number {
  if (m.range === null) return 0;
  return Math.max(1, Math.min(4, Math.ceil(m.range.min - (m.avg ?? 0))));
}

/** The ranked findings, at most 3, a lift in one finding at most (higher rank wins). */
export function reviewFindings(input: InsightInput): Finding[] {
  const all: Finding[] = [];
  const used = new Set<string>();
  const stalled = input.lifts.filter((l) => l.stalled && !l.painHeld && !l.ceiling);

  // 1. Deload signal (ST3): two or more lifts stalled replaces their stall findings.
  if (stalled.length >= STALL_RULES.deloadAfterStalls && SHIPPED_FINDINGS.has('deload')) {
    for (const l of stalled) used.add(l.id);
    all.push({
      kind: 'deload', rank: 1, tone: 'stalled', name: `${String(stalled.length)} lifts`, fact: 'Stuck', accessibilityLabel: `${String(stalled.length)} lifts stuck. Show evidence.`, liftIds: stalled.map((l) => l.id), groups: [], magnitude: stalled.length,
      change: { kind: 'deload_first', groups: [], text: 'Deload week first', answers: `${String(stalled.length)} lifts stuck` },
      why: `Two or more lifts stuck within ${String(STALL_RULES.deloadWindowDays)} days: a deload comes before more changes.`,
    });
  }

  // 2. Lift stalled (ST1/ST2).
  for (const l of [...stalled].sort((a, b) => (b.stalledFor ?? 0) - (a.stalledFor ?? 0))) {
    if (used.has(l.id)) continue;
    used.add(l.id);
    const unit = l.stalledUnit ?? 'week';
    const fact = l.down === true ? 'Down' : l.stalledFor === null ? 'Stuck' : `Stuck ${String(l.stalledFor)} ${unit}${l.stalledFor === 1 ? '' : 's'}`;
    all.push({ kind: 'lift_stalled', rank: 2, tone: 'stalled', name: l.name, fact, accessibilityLabel: `${l.name} ${fact.toLowerCase()}. Show evidence.`, liftIds: [l.id], groups: [], magnitude: l.stalledFor ?? 0, change: null, why: l.down === true ? 'The last two weeks are under where it started.' : 'No new best for three trained weeks and three sessions.' });
  }

  // 2.5. Session frequency (block only; real counts against the plan, not a proxy): fewer than four in five sessions
  // done. Below the stall findings (a lift's own trend outranks attendance), above the muscle findings (showing up is
  // more fundamental than any one muscle's volume).
  if (input.mode === 'block' && input.sessions.planned !== null && input.sessions.planned > 0) {
    const { done, planned } = input.sessions;
    if (done < SESSION_FREQUENCY_RULES.attendedFraction * planned) {
      const missed = planned - done;
      all.push({
        kind: 'session_frequency', rank: 2.5, tone: 'stalled', name: 'Sessions', fact: `${String(done)} of ${String(planned)}`,
        accessibilityLabel: `${String(done)} of ${String(planned)} planned sessions done. Show evidence.`, liftIds: [], groups: [], magnitude: missed,
        change: null, why: `Fewer than ${String(Math.round(SESSION_FREQUENCY_RULES.attendedFraction * 5))} in 5 planned sessions done across the block.`,
      });
    }
  }

  // 3. Muscle low, 4. Muscle high.
  const low = input.muscles.filter((m) => muscleIsLow(m, input.mode, input.inProgress));
  if (low.length > 0) {
    const sorted = [...low].sort((a, b) => muscleWeekCounts(b).below - muscleWeekCounts(a).below);
    const c = muscleWeekCounts(sorted[0] as InsightMuscle);
    const gs = sorted.map((m) => m.group);
    const fact = input.mode === 'block' ? `Low ${String(c.below)} of ${String(c.of)} weeks` : 'Low 2 weeks running';
    const adds = sorted.slice(0, 2).map((m) => ({ g: m.group, n: lowMuscleAdd(m) }));
    all.push({
      kind: 'muscle_low', rank: 3, tone: 'low', name: names(gs), fact, accessibilityLabel: `${names(gs)} ${fact.toLowerCase()}. Show evidence.`, liftIds: [], groups: gs, magnitude: c.below,
      change: { kind: 'muscle_sets', groups: gs, text: adds.map((a) => `+${String(a.n)} ${a.g.toLowerCase()} sets`).join(', '), answers: `${names(gs)} ${INSIGHT_COPY.low}` },
      why: input.mode === 'block' ? 'Below the weekly range in at least two thirds of the block’s counted weeks.' : 'Below the weekly range this week and last week.',
    });
  }
  const high = input.muscles.filter((m) => muscleIsHigh(m, input.mode, input.inProgress));
  if (high.length > 0) {
    const sorted = [...high].sort((a, b) => muscleWeekCounts(b).above - muscleWeekCounts(a).above);
    const c = muscleWeekCounts(sorted[0] as InsightMuscle);
    const gs = sorted.map((m) => m.group);
    const fact = input.mode === 'block' ? `High ${String(c.above)} of ${String(c.of)} weeks` : 'High 2 weeks running';
    all.push({
      kind: 'muscle_high', rank: 4, tone: 'over', name: names(gs), fact, accessibilityLabel: `${names(gs)} ${fact.toLowerCase()}. Show evidence.`, liftIds: [], groups: gs, magnitude: c.above,
      change: { kind: 'muscle_sets', groups: gs, text: `-2 ${(gs[0] ?? '').toLowerCase()} sets`, answers: `${names(gs)} ${INSIGHT_COPY.high}` },
      why: `More than ${String(MUSCLE_FLAG_CEILING)} direct sets a week.`,
    });
  }

  // 5. New record (only with a record the caller found from stored history).
  for (const l of input.lifts) {
    if (l.record === null || used.has(l.id)) continue;
    used.add(l.id);
    all.push({ kind: 'record', rank: 5, tone: 'record', name: l.name, fact: `Record ${l.record}`, accessibilityLabel: `${l.name} record ${l.record}. Show evidence.`, liftIds: [l.id], groups: [], magnitude: l.changePct ?? 0, change: null, why: 'Beats every earlier stored working set, same unit and load convention.' });
  }

  // 6. Best gain (block only): largest est. 1RM gain, at least 2.5% and 3 counted sessions; bodyweight lifts by reps.
  if (input.mode === 'block') {
    const gains = input.lifts.filter((l) => !used.has(l.id) && !l.stalled && l.sessions >= 3 && l.changePct !== null && l.changePct >= 2.5).sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0));
    const g = gains[0];
    if (g !== undefined) {
      const fact = g.bodyweight && g.reps !== null ? `Up ${String(g.reps.end - g.reps.start)} reps` : g.e1rm !== null ? `Up ${String(Math.round((g.e1rm.end - g.e1rm.start) * 10) / 10)} ${g.unit} est. 1RM` : `Up ${String(Math.round(g.changePct ?? 0))}%`;
      all.push({ kind: 'best_gain', rank: 6, tone: 'up', name: g.name, fact, accessibilityLabel: `${g.name} ${fact}. Show evidence.`, liftIds: [g.id], groups: [], magnitude: g.changePct ?? 0, change: null, why: 'Largest est. 1RM gain among main lifts, from three or more counted sessions.' });
    }
  }

  // 7. Attendance: at least 3 missed in the window, two thirds on one weekday; weekly only when this week's miss is on it.
  if (input.missed.length >= 3) {
    const per = new Array<number>(7).fill(0);
    for (const d of input.missed) per[d] = (per[d] ?? 0) + 1;
    const top = per.indexOf(Math.max(...per));
    if ((per[top] ?? 0) * 3 >= input.missed.length * 2 && (input.mode === 'block' || input.missedThisWeek.includes(top))) {
      const of = input.plannedByWeekday[top] ?? per[top] ?? 0;
      const fact = `Missed ${String(per[top])} of ${String(Math.max(of, per[top] ?? 0))}`;
      all.push({ kind: 'attendance', rank: 7, tone: 'stalled', name: WEEKDAY[top] ?? '', fact, accessibilityLabel: `${WEEKDAY[top] ?? ''} ${fact.toLowerCase()}. Show evidence.`, liftIds: [], groups: [], magnitude: per[top] ?? 0, change: { kind: 'move_day', groups: [], text: `Move ${(WEEKDAY[top] ?? '').slice(0, -1)}’s day?`, answers: `${WEEKDAY[top] ?? ''} missed` }, why: 'Three or more missed sessions, most on the same weekday.' });
    }
  }

  // (Ben, 7 Dec, 8 Dec) Only the stalled, session-frequency, low-muscle and record findings ship at first; the other
  // rules stay written and tested behind this list until Ben turns them on.
  return all
    .filter((f) => SHIPPED_FINDINGS.has(f.kind))
    .sort((a, b) => a.rank - b.rank || b.magnitude - a.magnitude)
    .slice(0, 3);
}

export interface VerdictCounts {
  mode: 'block' | 'week';
  /** Lifts compared, up, stalled. */
  compared: number;
  up: number;
  stalled: number;
  /** Of those, going down. */
  down?: number;
  sessionsDone: number;
  sessionsPlanned: number | null;
  /** Block stopped early: the weeks done. */
  endedAtWeek: number | null;
  findings: readonly Finding[];
  hasWorkouts: boolean;
}

/** The verdict sentence, from counts only. Block lead word: Strong / Steady / Flat by fixed rule. */
export function reviewVerdict(c: VerdictCounts): string {
  if (!c.hasWorkouts) return c.mode === 'block' ? INSIGHT_COPY.emptyBlock : INSIGHT_COPY.emptyWeek;
  if (c.mode === 'block') {
    const planned = c.sessionsPlanned;
    const attended = planned === null || planned === 0 || c.sessionsDone >= 0.8 * planned;
    const lead = c.compared > 0 && c.up * 3 >= c.compared * 2 && attended ? 'Strong' : c.up > 0 ? 'Steady' : 'Flat';
    const up = c.up === 0 ? 'no lifts up' : `${String(c.up)} ${c.up === 1 ? 'lift' : 'lifts'} up`;
    const parts = [up, ...(c.stalled - (c.down ?? 0) > 0 ? [`${String(c.stalled - (c.down ?? 0))} stuck`] : []), ...((c.down ?? 0) > 0 ? [`${String(c.down)} down`] : [])];
    const head = c.endedAtWeek === null ? `${lead} block` : `Block ended at week ${String(c.endedAtWeek)}`;
    return `${head}: ${parts.join(', ')}.`;
  }
  const count = c.sessionsPlanned === null ? `${String(c.sessionsDone)} ${c.sessionsDone === 1 ? 'session' : 'sessions'}.` : `${String(c.sessionsDone)} of ${String(c.sessionsPlanned)} sessions.`;
  const words = c.findings
    .filter((f) => f.kind !== 'attendance')
    .slice(0, 2)
    .map((f) => (f.kind === 'lift_stalled' || f.kind === 'deload' ? `${f.name} ${f.fact === 'Down' ? 'down' : 'stuck'}` : f.kind === 'best_gain' || f.kind === 'record' ? `${f.name} up` : `${f.name} ${f.kind === 'muscle_low' ? INSIGHT_COPY.low : INSIGHT_COPY.high}`));
  if (words.length === 0) return count;
  const joined = words.join(', ');
  return `${count} ${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}

// ---------------------------------------------------------------------------
// Body map: per-muscle state

export type FillStep = 'far_below' | 'below' | 'bottom' | 'mid' | 'top' | 'over' | 'none';

/** The one colour of low: figures, bars and falls (Ben, 7 and 22 Dec). Always with its words, never colour alone. */
export const LOW_CORAL = '#E8857E';
const LOW_FILL = { centre: '#F4ACA6', base: LOW_CORAL, edge: '#B25A54' };

/** The base colour of each step (Ben approved 7 Dec); radial centre / base / edge in the Skia map. */
export const FILL_COLOURS: Readonly<Record<FillStep, { centre: string; base: string; edge: string }>> = {
  far_below: LOW_FILL,
  below: LOW_FILL,
  bottom: { centre: '#EEF9F1', base: '#D4F0DC', edge: '#9CC3A8' },
  mid: { centre: '#A3E2BC', base: '#6FCB93', edge: '#43965F' },
  top: { centre: '#5CBF84', base: '#2E9A5C', edge: '#1B6339' },
  over: { centre: '#C9BEE0', base: '#A99BC9', edge: '#776A98' },
  none: { centre: '#8C847D', base: '#6A635D', edge: '#45403C' },
};

/** Position `p` of the weekly direct sets in the range; the fill step (stepped scale, real data only). */
export function fillStep(sets: number | null, range: { min: number; max: number } | null): FillStep {
  if (sets === null || range === null) return 'none';
  const st = muscleStatus(sets, range);
  if (st === 'above' || overTarget(sets, range)) return 'over';
  if (st === 'below') return range.min > 0 && sets < range.min / 2 ? 'far_below' : 'below';
  const p = range.max === range.min ? 1 : (sets - range.min) / (range.max - range.min);
  return p < 1 / 3 ? 'bottom' : p < 2 / 3 ? 'mid' : 'top';
}

export interface MapMuscle {
  group: MuscleGroup;
  step: FillStep;
  sets: number | null;
  range: { min: number; max: number } | null;
  /** `Biceps, 5 sets a week, below 6 to 10`. */
  accessibilityLabel: string;
  word: 'low' | 'high' | 'over' | null;
}

const setsWord = (n: number): string => `${String(n)} ${n === 1 ? 'set' : 'sets'} a week`;

/** One entry per muscle with data or a range; the map colours its regions by `step`. */
export function bodyMapMuscles(muscles: readonly InsightMuscle[], mode: 'block' | 'week'): MapMuscle[] {
  return PLAN_MUSCLE_GROUPS.map((g): MapMuscle => {
    const m = muscles.find((x) => x.group === g);
    const sets = m === undefined ? null : mode === 'week' ? (m.weeks[m.weeks.length - 1]?.sets ?? null) : m.avg;
    const range = m?.range ?? null;
    // A ranged muscle with no sets is below (0 is real data) when anything was trained.
    const eff = range !== null && sets === null ? 0 : sets;
    const step = fillStep(eff, range);
    const word = step === 'far_below' || step === 'below' ? 'low' : step === 'over' ? (eff !== null && range !== null && muscleStatus(eff, range) === 'above' ? 'high' : 'over') : null;
    const rounded = eff === null ? null : Math.round(eff * 10) / 10;
    const label = rounded === null || range === null ? `${g}, no target` : `${g}, ${setsWord(rounded)}${word === null ? `, in range ${String(range.min)} to ${String(range.max)}` : `, ${word === 'low' ? 'below' : 'above'} ${String(range.min)} to ${String(range.max)}`}`;
    return { group: g, step, sets: rounded, range, accessibilityLabel: label, word };
  });
}

// ---------------------------------------------------------------------------
// All the numbers

export interface NumbersView {
  lifts: { name: string; previous: string; now: string; change: string; gain: boolean; down: boolean }[];
  groups: { heading: string; rows: { group: MuscleGroup; sets: string; target: string; word: 'low' | 'high' | 'over' | null; accessibilityLabel: string }[] }[];
}

const GROUPS: readonly { heading: string; groups: readonly MuscleGroup[] }[] = [
  { heading: 'Upper body', groups: ['Chest', 'Back', 'Shoulders'] },
  { heading: 'Arms', groups: ['Biceps', 'Triceps'] },
  { heading: 'Legs & core', groups: ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core'] },
];

const pctText = (p: number | null): string => (p === null ? '' : p > 0 ? `+${String(Math.round(p))}%` : p < 0 ? `−${String(Math.round(-p))}%` : '0%');

export function numbersView(input: InsightInput, map: readonly MapMuscle[]): NumbersView {
  const lifts = input.lifts.map((l) => ({ name: l.name, previous: l.previous ?? '', now: l.now ?? '', change: l.stalled && l.changePct === null ? '0%' : pctText(l.changePct), gain: (l.changePct ?? 0) > 0, down: (l.changePct ?? 0) < 0 }));
  const groups = GROUPS.map((g) => ({
    heading: g.heading,
    rows: g.groups.flatMap((group) => {
      const m = map.find((x) => x.group === group);
      if (m === undefined || (m.sets === null && m.range === null)) return [];
      const target = m.range === null ? '' : `${String(m.range.min)}–${String(m.range.max)}`;
      return [{ group, sets: m.sets === null ? '0' : String(m.sets), target, word: m.word, accessibilityLabel: m.accessibilityLabel }];
    }),
  })).filter((g) => g.rows.length > 0);
  return { lifts, groups };
}

// ---------------------------------------------------------------------------
// The whole view

export interface ReviewInsightView {
  mode: 'block' | 'week';
  empty: boolean;
  verdict: string;
  /** `So far`, `4 of 6 weeks`; null: nothing. */
  sub: string | null;
  findings: Finding[];
  nothingStood: boolean;
  map: MapMuscle[];
  numbers: NumbersView;
  /** What the evidence sheets show: per-muscle weeks and each lift's counted sessions. */
  evidence: { muscles: InsightMuscle[]; lifts: { id: string; name: string; rows: { label: string; text: string }[] }[] };
}

export function reviewInsight(input: InsightInput, extra: { endedAtWeek: number | null }): ReviewInsightView {
  const findings = input.hasWorkouts ? reviewFindings(input) : [];
  const compared = input.lifts.filter((l) => l.changePct !== null || l.stalled);
  const up = compared.filter((l) => (l.changePct ?? 0) > 0 && !l.stalled).length;
  const held = input.lifts.filter((l) => l.stalled && !l.painHeld && !l.ceiling);
  const stalled = held.length;
  const verdict = reviewVerdict({ mode: input.mode, compared: compared.length, up, stalled, down: held.filter((l) => l.down === true).length, sessionsDone: input.sessions.done, sessionsPlanned: input.sessions.planned, endedAtWeek: extra.endedAtWeek, findings, hasWorkouts: input.hasWorkouts });
  const map = bodyMapMuscles(input.muscles, input.mode);
  const sub = input.mode === 'week' ? (input.inProgress ? INSIGHT_COPY.soFar : null) : input.weeksLabel;
  return { mode: input.mode, empty: !input.hasWorkouts, verdict, sub, findings, nothingStood: input.hasWorkouts && findings.length === 0, map: input.hasWorkouts ? map : [], numbers: input.hasWorkouts ? numbersView(input, map) : { lifts: [], groups: [] }, evidence: { muscles: [...input.muscles], lifts: input.lifts.map((l) => ({ id: l.id, name: l.name, rows: l.series })) } };
}

/** Whether an Apply made against `expected` is still current (rule 5: a stale proposal is rejected). */
export function proposalIsCurrent(expectedVersion: number, currentVersion: number): boolean {
  return expectedVersion === currentVersion;
}
