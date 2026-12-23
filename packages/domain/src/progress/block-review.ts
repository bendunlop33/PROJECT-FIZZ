import type { BlockSummary, MuscleGroup } from '@fizz/schemas';

import { formatNumber } from '../display';
import {
  blockDates,
  blockSessionsByWeek,
  blockWeekSlots,
  liftInBlock,
  type BlockSession,
  type TrainingBlock,
} from './block-history';
import { BLOCK_LIFT_COPY, type BlockBestSet } from './block-lifts';
import { addMuscleSets, directMuscleGroup, directRange, muscleStatus, PLAN_MUSCLE_GROUPS, volumeGoalOfFocus, type MuscleCreditInfo, type MuscleSetTotals, type VolumeGoal } from './muscle-sets';
import type { InsightInput, InsightLift, InsightMuscle } from './review-insight';

/**
 * (Ben, 7 Dec; docs/design/training-blocks.md §2.5 and §3.3, stage 1: no AI) The end-of-block recap's facts. Pure.
 *
 * Everything here is derived from the stored workouts and plan documents through the block views Progress already
 * uses (`liftInBlock`, `blockWeekSlots`), so it reads the same on the day the block ends and months later, after
 * End, Replace, Undo of End or a restore (Your data, rule 10). Nothing is stored but Ben's feel tap and what he did
 * with the next-block proposal (`TrainingReview.blockReview`).
 *
 * Deload weeks (DL1–DL3, SF5, rule 9): their sessions count as sessions done and as the muscle sets of that week, but
 * they never steer: a deload week's best set is never a lift's `done` or its end estimate, a pain-held or
 * other-context workout is skipped as the block view skips it, and `Targets hit` leaves deload workouts out.
 * Estimates read `est.` (rule 6). With no planned path in hand (a coach plan) the plan column is simply left out.
 */

export const BLOCK_REVIEW_COPY = {
  title: 'Block review',
  /** `Block 1 · 6 weeks`; stopped early: `Block 1 · 4 of 6 weeks`. */
  head: (n: number, done: number, of: number | null) => (of === null || done >= of ? `Block ${String(n)} · ${String(done)} ${done === 1 ? 'week' : 'weeks'}` : `Block ${String(n)} · ${String(done)} of ${String(of)} weeks`),
  sessions: (done: number, aim: number | null) => (aim === null ? `Sessions ${String(done)}` : `Sessions ${String(done)} of ${String(aim)}`),
  targets: (hit: number, of: number) => `Targets hit ${String(hit)} of ${String(of)}`,
  plan: 'Plan',
  done: 'Done',
  est: BLOCK_LIFT_COPY.est,
  feelHead: 'How did it feel?',
  feelOptions: [
    { value: 'easy', label: 'Too easy' },
    { value: 'right', label: 'About right' },
    { value: 'hard', label: 'Too hard' },
  ] as const,
  workouts: 'Workouts',
  setsPerWeek: 'Sets per week',
  nextHead: 'Next block',
  apply: 'Apply',
  skip: 'Skip',
  undo: 'Undo',
  applied: 'Block started',
  skipped: 'Skipped',
  startNext: 'Start next block',
  recap: 'Recap',
  review: 'Review',
  why: 'Why?',
  whyText: 'Same days and accessories. Each main lift starts from where you finished. Deload weeks and pain-held lifts do not steer it.',
} as const;

export type BlockFeel = 'easy' | 'right' | 'hard';

/** A main lift's planned top set in the block's last build week (`pbAtWeek`); absent: no plan path to show. */
export interface PlannedTop {
  value: number;
  unit: 'kg' | 'lb';
  reps: number;
}

export interface BlockReviewInput {
  block: TrainingBlock;
  sessions: readonly BlockSession[];
  nameOf: (exerciseId: string) => string;
  tz: string;
  /** By main lift: its planned top set in the last build week. */
  planned?: ReadonlyMap<string, PlannedTop>;
  /** By main lift: sessions that hit the target of those judged (`exerciseTargetHistory`, deload workouts left out). */
  targets?: ReadonlyMap<string, { hit: number; of: number }>;
  /** Per-workout `How did it feel?` answers of the block's workouts, by session. */
  workoutFeels?: ReadonlyMap<string, 'easy' | 'good' | 'hard'>;
  infoOf?: (exerciseId: string) => MuscleCreditInfo | null;
  /** The training goal the weekly set ranges are read for; absent: no ranges (no map colours, no muscle findings). */
  goal?: VolumeGoal | null;
  /** Muscles Ben gives priority: their own range. */
  priorities?: ReadonlySet<MuscleGroup>;
}

export type LiftMark = 'on' | 'below' | null;

export interface BlockReviewLift {
  exerciseId: string;
  name: string;
  /** `110 × 6`; null: no plan path. */
  plan: string | null;
  /** The last non-deload week's best set, `107.5 × 6`; null: not trained outside a deload. */
  done: string | null;
  /** `✓` (met the plan) or `▼` (under it); null: nothing to compare. */
  mark: LiftMark;
  /** `5 of 6`; null: none judged. */
  targets: string | null;
  /** `120 → 126 est.`; null where an estimate isn't meaningful. */
  e1rm: string | null;
  /** The load as it ended, for the next-block line (value in the lift's own unit); null: none. */
  endLoad: { value: number; unit: 'kg' | 'lb' } | null;
  /** The numbers behind `plan`, `done` and `e1rm` (for the stored summary). */
  plannedSet: PlannedTop | null;
  doneSet: PlannedTop | null;
  e1rmValues: { start: number; end: number } | null;
  /** The lift hit a stall in this block (block-progress ST2). */
  stalled: boolean;
  line: string;
}

export interface BlockReviewMuscle {
  group: MuscleGroup;
  /** Average direct sets per counted (non-deload) week, one decimal at most. */
  perWeek: number;
  /** The same from other lifts: what the range is read with. */
  fromOthers?: number;
  priority?: boolean;
}

export interface BlockReviewFacts {
  blockKey: string;
  title: string;
  /** (7 Dec) `Block 3 review`, and `6 weeks · 12 Oct – 22 Nov` (or `4 of 6 weeks · …`). */
  heading: string;
  span: string;
  dates: string;
  weeksDone: number;
  weeksOf: number | null;
  /** The block stopped before its last week (End or Replace); the facts are those so far. */
  partial: boolean;
  sessionsDone: number;
  sessionsAim: number | null;
  sessionsLine: string;
  lifts: BlockReviewLift[];
  targetsHit: { hit: number; of: number } | null;
  targetsLine: string | null;
  /** `Easy 2 · Good 9 · Hard 3`; null: no workout answered. */
  workoutFeel: { easy: number; good: number; hard: number; text: string } | null;
  muscles: BlockReviewMuscle[];
  /** (7 Dec) What the insight-first review reads: lifts, per-week muscle sets, counts. Pure data for `reviewInsight`. */
  insight: InsightInput;
}

const oneDecimal = (n: number): number => Math.round(n * 10) / 10;

/** `100 × 6`; a bodyweight lift with no added load reads `BW × 8` (never `0 × 8`), with added load `BW +10 × 8`, assisted `Assist 30 × 8`. */
export function reviewSetText(value: number, reps: number, kind: 'load' | 'bodyweight_plus' | 'assisted' = 'load'): string {
  if (kind === 'assisted') return `Assist ${formatNumber(value)} × ${String(reps)}`;
  if (kind === 'bodyweight_plus' || value === 0) return value === 0 ? `BW × ${String(reps)}` : `BW +${formatNumber(value)} × ${String(reps)}`;
  return `${formatNumber(value)} × ${String(reps)}`;
}

const setText = reviewSetText;

/** The recap's facts for one block. */
export function blockReviewFacts(input: BlockReviewInput): BlockReviewFacts {
  const { block: b, sessions, nameOf } = input;
  const slots = blockWeekSlots(b);
  const reachedBuild = slots.filter((s) => s.week > 0 && s.reached);
  const weeksOf = b.answers?.weeks ?? null;
  const weeksDone = b.week.done ? (weeksOf ?? reachedBuild.length) : reachedBuild.length;
  const partial = !b.current && !b.week.done ? true : weeksOf !== null && weeksDone < weeksOf && !b.current;
  const aim = b.answers === null ? null : b.answers.sessions * b.answers.weeks;

  const insightLifts: InsightLift[] = [];
  const lifts = b.mainLiftIds.map((id): BlockReviewLift => {
    const l = liftInBlock(b, id, sessions, nameOf);
    const planned = input.planned?.get(id) ?? null;
    // The end of the lift: the last trained build week that isn't a deload or skipped (never steers).
    const steering = [...l.progress.weeks].reverse().find((w) => w.week > 0 && !w.deload && w.skip !== true && w.best !== null);
    const end: BlockBestSet | null = steering?.best ?? null;
    const first = l.progress.first;
    const plan = planned === null ? null : setText(planned.value, planned.reps, end?.kind ?? 'load');
    const done = end === null ? null : setText(end.value, end.reps, end.kind);
    const comparable = planned !== null && end !== null && end.kind === 'load' && end.unit === planned.unit;
    const mark: LiftMark = !comparable ? null : end.value >= planned.value ? 'on' : 'below';
    const t = input.targets?.get(id);
    const targets = t === undefined || t.of === 0 ? null : `${String(t.hit)} of ${String(t.of)}`;
    const e1rm = first !== null && end !== null && first.kind === 'load' && first.e1rm !== null && end.e1rm !== null ? `${formatNumber(Math.round(first.e1rm))} → ${formatNumber(Math.round(end.e1rm))} ${BLOCK_REVIEW_COPY.est}` : null;
    const tail = end === null ? '' : end.kind === 'load' ? ` ${end.unit}${end.convention === 'per_hand' ? ` ${BLOCK_LIFT_COPY.ea}` : ''}` : '';
    insightLifts.push(insightLiftOf(id, l.name, l.progress, end));
    const line = [l.name, plan === null ? null : `${BLOCK_REVIEW_COPY.plan} ${plan}`, done === null ? '—' : `done ${done}${tail}`].filter((x): x is string => x !== null).join(' · ');
    return { exerciseId: id, name: l.name, stalled: l.progress.noBest, plannedSet: planned, doneSet: end === null ? null : { value: end.value, unit: end.unit, reps: end.reps }, e1rmValues: first !== null && end !== null && first.kind === 'load' && first.e1rm !== null && end.e1rm !== null ? { start: Math.round(first.e1rm), end: Math.round(end.e1rm) } : null, plan, done, mark, targets, e1rm, endLoad: end !== null && end.kind === 'load' ? { value: end.value, unit: end.unit } : null, line };
  });

  const hit = lifts.reduce((n, l) => n + (input.targets?.get(l.exerciseId)?.hit ?? 0), 0);
  const of = lifts.reduce((n, l) => n + (input.targets?.get(l.exerciseId)?.of ?? 0), 0);

  // Feel counts: the block's own workouts (its window and weeks, deload included: how it felt is how it felt).
  const inBlock = [...blockSessionsByWeek(b, slots, sessions).values()].flat();
  const counts = { easy: 0, good: 0, hard: 0 };
  for (const s of inBlock) {
    const f = input.workoutFeels?.get(s.sessionId);
    if (f !== undefined) counts[f] += 1;
  }
  const answered = counts.easy + counts.good + counts.hard;

  const muscles = muscleWeekly(b, slots, sessions, input.infoOf).map((m) => (input.priorities?.has(m.group) === true ? { ...m, priority: true } : m));

  return {
    blockKey: b.key,
    title: BLOCK_REVIEW_COPY.head(b.n, weeksDone, weeksOf),
    heading: `Block ${String(b.n)} review`,
    span: `${weeksOf !== null && weeksDone < weeksOf ? `${String(weeksDone)} of ${String(weeksOf)}` : String(weeksDone)} ${weeksDone === 1 && weeksOf === null ? 'week' : 'weeks'} · ${blockDates(b, input.tz)}`,
    dates: blockDates(b, input.tz),
    weeksDone,
    weeksOf,
    partial,
    sessionsDone: b.sessionsDone,
    sessionsAim: aim,
    sessionsLine: BLOCK_REVIEW_COPY.sessions(b.sessionsDone, aim),
    lifts,
    targetsHit: of === 0 ? null : { hit, of },
    targetsLine: of === 0 ? null : BLOCK_REVIEW_COPY.targets(hit, of),
    workoutFeel: answered === 0 ? null : { ...counts, text: [`Easy ${String(counts.easy)}`, `Good ${String(counts.good)}`, `Hard ${String(counts.hard)}`].join(' · ') },
    muscles,
    insight: blockInsightInput({ b, slots, sessions, input, lifts: insightLifts, weeksDone, weeksOf, aim }),
  };
}

/** Weekly direct sets per muscle: the average over the counted (reached, non-deload, trained) weeks. */
function muscleWeekly(b: TrainingBlock, slots: ReturnType<typeof blockWeekSlots>, sessions: readonly BlockSession[], infoOf: BlockReviewInput['infoOf']): BlockReviewMuscle[] {
  if (infoOf === undefined) return [];
  const byWeek = blockSessionsByWeek(b, slots, sessions);
  const weeks = slots.filter((s) => s.week > 0 && s.reached && !s.deload && (byWeek.get(s.week)?.length ?? 0) > 0);
  if (weeks.length === 0) return [];
  const total: MuscleSetTotals = new Map();
  for (const w of weeks) {
    for (const s of byWeek.get(w.week) ?? []) {
      for (const e of s.exercises) addMuscleSets(total, infoOf(e.exerciseId), e.sets.filter((x) => x.setType !== 'warmup' && x.reps !== null && x.reps > 0).length);
    }
  }
  return PLAN_MUSCLE_GROUPS.flatMap((g) => {
    const t = total.get(g);
    return t === undefined || t.direct <= 0 ? [] : [{ group: g, perWeek: oneDecimal(t.direct / weeks.length), ...(t.assisted > 0 ? { fromOthers: t.assisted / weeks.length } : {}) }];
  });
}

// ---------------------------------------------------------------------------
// The next block (built-in rule)

export interface NextBlockRow {
  exerciseId: string;
  name: string;
  /** Where he finished (the top set's load); null: nothing trained. */
  from: number | null;
  /** The next block's week-1 top set, from the builder's own rule. */
  to: number;
  unit: 'kg' | 'lb';
  /**
   * (9 Dec) Why `to` is below `from`, built only from facts the builder itself used (rule 1, 6): the finishing top
   * set's own reps when it was short of the next block's top-set reps (the 6-rep estimate reads lower than the kg
   * alone suggests), or a step lighter for a stale or estimated start. Null: `to` isn't below `from`, or no specific
   * reason is known (never a generic disclaimer).
   */
  reason?: string | null;
}

/** `Bench 107.5 → 115` (`Bench 107.5` when it holds; no `from`: just the start; a reason: `Bench 107.5 → 105 (5 reps, not 6)`). */
export function nextBlockRowText(r: Pick<NextBlockRow, 'name' | 'from' | 'to' | 'reason'>): string {
  if (r.from === null || r.from === r.to) return `${r.name} ${formatNumber(r.to)}`;
  const reason = r.reason == null ? '' : ` (${r.reason})`;
  return `${r.name} ${formatNumber(r.from)} → ${formatNumber(r.to)}${reason}`;
}

/**
 * (9 Dec) The reason a main lift's next-block top set (`to`) comes out below where he finished (`from`): the
 * finishing top set's own reps, when they fell short of the next block's top-set reps (the 6-rep-equivalent estimate,
 * D6, reads lower than the kg lifted alone suggests); else a step lighter for a stale or estimated start (D6's own
 * light step). Null when `to` isn't below `from`, or neither fact applies (never invented, rule 6).
 */
export function nextBlockRowReason(input: { from: number | null; to: number; fromReps: number | null; toReps: number; light: boolean; estimate: boolean }): string | null {
  if (input.from === null || input.to >= input.from) return null;
  if (input.fromReps !== null && input.fromReps < input.toReps) return `${String(input.fromReps)} reps, not ${String(input.toReps)}`;
  if (input.light) return input.estimate ? 'estimated, a step lighter' : 'no recent check, a step lighter';
  return null;
}

/** `6 weeks · Bench 107.5 → 115 · Squat 125 → 135`. */
export function nextBlockText(weeks: number, rows: readonly NextBlockRow[]): string {
  return [`${String(weeks)} weeks`, ...rows.map(nextBlockRowText)].join(' · ');
}

/** Whether a stored recap's next-block proposal can still be answered (open, or undone and open again). */
export function nextBlockOpen(status: 'applied' | 'skipped' | 'undone' | undefined): boolean {
  return status === undefined || status === 'undone';
}

// ---------------------------------------------------------------------------
// The stored summary (Your data) and the seam for what comes next

/** What the summary adds to the facts: the plan's own answers and days (not in the facts). */
export interface BlockSummaryContext {
  takenAtUtc: string;
  goal: string;
  focus: 'strength' | 'muscle' | 'balanced' | 'fitness' | null;
  effort: 'maintain' | 'standard' | 'push' | null;
  deloadWeeks: readonly number[];
  days: readonly { name: string; exerciseIds: readonly string[] }[];
  n: number;
  feel?: BlockFeel | undefined;
}

/** The compact structured snapshot of a block: numbers and ids only. Pure; the service stores it once. */
export function blockSummaryOf(facts: BlockReviewFacts, c: BlockSummaryContext): BlockSummary {
  const goal = c.focus === null ? null : volumeGoalOfFocus(c.focus);
  return {
    v: 1,
    n: c.n,
    takenAtUtc: c.takenAtUtc,
    goal: c.goal,
    effort: c.effort,
    weeks: { planned: facts.weeksOf, done: facts.weeksDone },
    endedEarly: facts.partial,
    deloadWeeks: [...c.deloadWeeks],
    sessions: { done: facts.sessionsDone, aim: facts.sessionsAim },
    days: c.days.map((d) => ({ name: d.name, exerciseIds: [...d.exerciseIds] })),
    lifts: facts.lifts.map((l) => ({
      exerciseId: l.exerciseId,
      planned: l.plannedSet,
      done: l.doneSet,
      e1rm: l.e1rmValues,
      targets: l.targets === null ? null : (() => { const [h, o] = l.targets.split(' of ').map(Number); return { hit: h ?? 0, of: o ?? 0 }; })(),
      stalled: l.stalled,
    })),
    muscles: facts.muscles.map((m) => {
      const range = goal === null ? null : directRange(goal, { priority: m.priority === true, assisted: m.fromOthers ?? 0 });
      const st = range === null ? null : muscleStatus(m.perWeek, range);
      return { group: m.group, perWeek: m.perWeek, status: st === null ? null : st === 'below' ? 'low' : st === 'above' ? 'high' : 'in' };
    }),
    ...(c.feel === undefined ? {} : { feel: c.feel }),
  };
}

/**
 * Seam for stage 2 and the builder (not wired into the coach context: its request size cap has no headroom): the last
 * `n` summaries, newest block first. Blocks are ordered by their number, then when the snapshot was taken.
 */
export function recentBlockSummaries(all: readonly BlockSummary[], n = 3): BlockSummary[] {
  return [...all].sort((a, b) => b.n - a.n || (a.takenAtUtc < b.takenAtUtc ? 1 : -1)).slice(0, Math.max(0, n));
}

// ---------------------------------------------------------------------------
// The insight-first review's input (7 Dec)

function insightLiftOf(id: string, name: string, p: ReturnType<typeof liftInBlock>['progress'], end: BlockBestSet | null): InsightLift {
  const first = p.first;
  const bodyweight = (end ?? first)?.kind === 'bodyweight_plus';
  const e1rm = first !== null && end !== null && first.kind === 'load' && first.e1rm !== null && end.e1rm !== null ? { start: Math.round(first.e1rm), end: Math.round(end.e1rm) } : null;
  const reps = bodyweight && first !== null && end !== null ? { start: first.reps, end: end.reps } : null;
  const changePct = e1rm !== null && e1rm.start > 0 ? ((e1rm.end - e1rm.start) / e1rm.start) * 100 : reps !== null && reps.start > 0 ? ((reps.end - reps.start) / reps.start) * 100 : null;
  const trained = p.weeks.filter((w) => w.week > 0 && !w.deload && w.best !== null);
  return {
    id,
    name,
    bodyweight,
    stalled: p.noBest,
    stalledFor: p.noBest ? p.noGainRun : null,
    ...(p.status === 'down' ? { down: true } : {}),
    painHeld: p.weeks.some((w) => w.skip === true && w.state === 'stalled'),
    ceiling: p.weeks.some((w) => w.ceiling === true && w.state === 'stalled'),
    e1rm,
    reps,
    sessions: trained.reduce((n, w) => n + (w.sessions ?? 1), 0),
    previous: first === null ? null : reviewSetText(first.value, first.reps, first.kind),
    now: end === null ? null : reviewSetText(end.value, end.reps, end.kind),
    changePct,
    record: null,
    series: trained.map((w) => ({ label: `W${String(w.week)}`, text: w.best === null ? '' : reviewSetText(w.best.value, w.best.reps, w.best.kind) })),
    unit: end?.unit ?? first?.unit ?? 'kg',
  };
}

function blockInsightInput(a: { b: TrainingBlock; slots: ReturnType<typeof blockWeekSlots>; sessions: readonly BlockSession[]; input: BlockReviewInput; lifts: InsightLift[]; weeksDone: number; weeksOf: number | null; aim: number | null }): InsightInput {
  const { b, slots, sessions, input } = a;
  const byWeek = blockSessionsByWeek(b, slots, sessions);
  const reached = slots.filter((s) => s.week > 0 && s.reached && (byWeek.get(s.week)?.length ?? 0) > 0);
  const goal = input.goal ?? null;
  const muscles: InsightMuscle[] = [];
  if (input.infoOf !== undefined && goal !== null) {
    const infoOf = input.infoOf;
    const totals: MuscleSetTotals = new Map();
    const full = reached.filter((x) => !x.deload);
    for (const w of full) for (const s of byWeek.get(w.week) ?? []) for (const e of s.exercises) addMuscleSets(totals, infoOf(e.exerciseId), e.sets.filter((x) => x.setType !== 'warmup' && x.reps !== null && x.reps > 0).length);
    for (const g of PLAN_MUSCLE_GROUPS) {
      const weeks = reached.map((w) => {
        let sets = 0;
        for (const s of byWeek.get(w.week) ?? []) for (const e of s.exercises) if (directMuscleGroup(infoOf(e.exerciseId)) === g) sets += e.sets.filter((x) => x.setType !== 'warmup' && x.reps !== null && x.reps > 0).length;
        return { label: `W${String(w.week)}`, sets, deload: w.deload };
      });
      const contrib = new Map<string, number>();
      for (const w of reached.filter((x) => !x.deload)) for (const s of byWeek.get(w.week) ?? []) for (const e of s.exercises) if (directMuscleGroup(infoOf(e.exerciseId)) === g) contrib.set(e.exerciseName, (contrib.get(e.exerciseName) ?? 0) + e.sets.filter((x) => x.setType !== 'warmup' && x.reps !== null && x.reps > 0).length);
      const counted = weeks.filter((w) => !w.deload);
      const avg = counted.length === 0 ? null : oneDecimal(counted.reduce((n, w) => n + w.sets, 0) / counted.length);
      const range = directRange(goal, { priority: input.priorities?.has(g) === true, assisted: (totals.get(g)?.assisted ?? 0) / Math.max(1, full.length) });
      const n = Math.max(1, counted.length);
      muscles.push({ group: g, weeks, range: range === null ? null : { min: range.min, max: range.max }, avg, contributors: [...contrib].map(([name, sets]) => ({ name, sets: oneDecimal(sets / n) })).sort((x, y) => y.sets - x.sets) });
    }
  }
  return {
    mode: 'block',
    inProgress: false,
    weeksCounted: reached.filter((w) => !w.deload).length,
    weeksLabel: a.weeksOf !== null && a.weeksDone < a.weeksOf ? `${String(a.weeksDone)} of ${String(a.weeksOf)} weeks` : null,
    lifts: a.lifts,
    muscles,
    sessions: { done: b.sessionsDone, planned: a.aim },
    missed: [],
    missedThisWeek: [],
    plannedByWeekday: [],
    hasWorkouts: b.sessionsDone > 0,
  };
}
