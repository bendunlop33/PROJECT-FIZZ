import type { MuscleGroup, ReviewFact } from '@fizz/schemas';

import { weekdayIndexOfDate } from '../calendar';
import { reviewSetText } from './block-review';
import { PLAN_MUSCLE_GROUPS } from './muscle-sets';
import type { InsightInput, InsightLift, InsightMuscle } from './review-insight';

/**
 * (Ben, 7 Dec) The weekly review's facts as the insight-first review reads them. Pure: it reads the stored facts
 * (`weeklyReviewFacts`) of this week and the weeks before it; nothing is recomputed from raw sets and nothing is invented.
 */

type Fact<K extends ReviewFact['kind']> = Extract<ReviewFact, { kind: K }>;
const pick = <K extends ReviewFact['kind']>(facts: readonly ReviewFact[], kind: K): Fact<K>[] => facts.filter((f): f is Fact<K> => f.kind === kind);

function liftOf(f: Fact<'lift_trend'>, name: string, stalled: Fact<'stalled_lift'> | undefined): InsightLift {
  const pts = f.points;
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const bodyweight = f.metric === 'reps';
  const text = (p: (typeof pts)[number] | undefined): string | null => (p === undefined ? null : p.load === null || bodyweight ? reviewSetText(0, p.reps, 'bodyweight_plus') : reviewSetText(p.load.value, p.reps));
  const est = f.metric === 'e1rm' ? { a: prev?.estimate, b: last?.estimate } : null;
  const changePct = est !== null && est.a !== undefined && est.b !== undefined && est.a > 0 ? ((est.b - est.a) / est.a) * 100 : bodyweight && prev !== undefined && last !== undefined && prev.reps > 0 ? ((last.reps - prev.reps) / prev.reps) * 100 : null;
  return {
    id: f.exerciseId,
    name,
    bodyweight,
    stalled: stalled !== undefined,
    stalledFor: stalled?.sessions ?? null,
    stalledUnit: 'session',
    painHeld: false,
    ceiling: false,
    e1rm: est !== null && est.a !== undefined && est.b !== undefined ? { start: est.a, end: est.b } : null,
    reps: bodyweight && prev !== undefined && last !== undefined ? { start: prev.reps, end: last.reps } : null,
    sessions: pts.length,
    previous: text(prev),
    now: text(last),
    changePct,
    record: null,
    series: pts.map((p) => ({ label: p.localDate.slice(5), text: text(p) ?? '' })),
    unit: last?.load?.unit ?? 'kg',
  };
}

export interface WeeklyInsightArgs {
  /** This week's stored facts, and those of the weeks before it, newest first (up to 3). */
  facts: readonly ReviewFact[];
  previous: readonly (readonly ReviewFact[])[];
  nameOf: (exerciseId: string) => string;
  /** The week ended (its Sunday has passed): muscle-low waits until then. */
  weekEnded: boolean;
}

/** One facts list to the insight input; `sessions` from `sessions_vs_plan` or `week_sessions`. */
export function weeklyInsightInput(a: WeeklyInsightArgs): InsightInput {
  const stalledOf = new Map(pick(a.facts, 'stalled_lift').map((s) => [s.exerciseId, s] as const));
  const lifts = pick(a.facts, 'lift_trend').map((f) => liftOf(f, a.nameOf(f.exerciseId), stalledOf.get(f.exerciseId)));
  // Stalled lifts without a trend still count.
  for (const s of stalledOf.values()) if (!lifts.some((l) => l.id === s.exerciseId)) lifts.push({ id: s.exerciseId, name: a.nameOf(s.exerciseId), bodyweight: false, stalled: true, stalledFor: s.sessions, stalledUnit: 'session', painHeld: false, ceiling: false, e1rm: null, reps: null, sessions: s.sessions, previous: null, now: null, changePct: null, record: null, series: [], unit: 'kg' });

  const thisSets = new Map(pick(a.facts, 'group_sets').map((g) => [g.group, g] as const));
  const prevSets = new Map(pick(a.previous[0] ?? [], 'group_sets').map((g) => [g.group, g] as const));
  const muscles: InsightMuscle[] = [];
  for (const g of PLAN_MUSCLE_GROUPS) {
    const cur = thisSets.get(g);
    if (cur === undefined) continue;
    const prev = prevSets.get(g);
    const range = cur.range === null ? null : { min: cur.range.min, max: cur.range.max };
    muscles.push({ group: g as MuscleGroup, weeks: [...(prev === undefined ? [] : [{ label: 'Last week', sets: prev.sets, deload: false }]), { label: 'This week', sets: cur.sets, deload: false }], range, avg: cur.sets, contributors: [] });
  }

  const vs = pick(a.facts, 'sessions_vs_plan')[0];
  const ws = pick(a.facts, 'week_sessions').find((w) => w.weekMonday !== undefined);
  const days = pick(a.facts, 'week_day');
  const doneDays = days.filter((d) => d.done).length;
  const sessions = vs !== undefined ? { done: vs.done, planned: vs.planned } : ws !== undefined ? { done: ws.done, planned: ws.planned } : { done: doneDays, planned: null };

  const missedOf = (facts: readonly ReviewFact[]): number[] => pick(facts, 'week_day').filter((d) => !d.done && d.localDate !== null).map((d) => weekdayIndexOfDate(d.localDate as string));
  const missedThisWeek = missedOf(a.facts);
  const missed = [...missedThisWeek, ...a.previous.slice(0, 3).flatMap(missedOf)];
  const plannedByWeekday = new Array<number>(7).fill(0);
  for (const facts of [a.facts, ...a.previous.slice(0, 3)]) for (const d of pick(facts, 'week_day')) if (d.localDate !== null) plannedByWeekday[weekdayIndexOfDate(d.localDate)] = (plannedByWeekday[weekdayIndexOfDate(d.localDate)] ?? 0) + 1;

  return {
    mode: 'week',
    inProgress: !a.weekEnded,
    weeksCounted: 1,
    weeksLabel: null,
    lifts,
    muscles,
    sessions,
    missed,
    missedThisWeek,
    plannedByWeekday,
    hasWorkouts: sessions.done > 0 || lifts.length > 0 || [...thisSets.values()].some((g) => g.sets > 0),
  };
}

