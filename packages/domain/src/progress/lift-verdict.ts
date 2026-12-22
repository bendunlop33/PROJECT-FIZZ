import { addDays, weekdayIndexOfDate } from '../calendar';
import { noProgressStall, type StallPoint } from '../stall';

/**
 * (Ben, 22 Dec; docs/design/coach-review-22dec.md §4) The app's one rule for whether a lift is **up**, **flat**,
 * **stuck** or **down**. Pure. Progress's rows, the block's lifts, the lift pages, the Coach review's points and the
 * coach's facts all read it from here, so none can say another thing about the same weeks.
 *
 * It reads each week's best, so one poor workout in a week never decides anything, and leaves out the weeks and
 * workouts marked `skip` (deload, Easier, pain-held, other context): a lighter week never counts against a lift.
 *
 * - **down**: the last two weeks are both at least 2% under the start, or it is stuck and they are at least 5% under
 *   the best. One poor week alone is never `down`.
 * - **stuck**: no new best for at least 3 workouts and 3 weeks (ST2, the approved stall rule, unchanged). A lift held
 *   at a machine's max isn't stuck.
 * - **up**: the best beats the start: more weight, or more reps at the same weight. An estimate has to beat it by 1%.
 * - **flat**: neither. **too_few**: done in fewer than 2 weeks.
 *
 * The change that goes with it is start to best, or for `down` start (or best) to now, so a number never argues with
 * the word beside it. Same weight, more reps is a change in **reps**, never `0 kg`.
 */
export type LiftVerdict = 'up' | 'flat' | 'stuck' | 'down' | 'too_few';

export const LIFT_VERDICT = {
  /** An estimate's change under this is noise. */
  estimateNoise: 0.01,
  /** Two weeks this far under the start: down. */
  downFromStart: 0.02,
  /** Stuck and this far under the best: down. */
  downFromBest: 0.05,
} as const;

export const LIFT_VERDICT_WORD: Readonly<Record<LiftVerdict, string>> = { up: 'Up', flat: 'Flat', stuck: 'Stuck', down: 'Down', too_few: 'Too few sessions' };

export interface VerdictPoint {
  /** A calendar week's Monday, or a block week's number. */
  week: string | number;
  value: number;
  /** Reps of that set: more at the same value is better. */
  reps?: number;
  sessions?: number;
  skip?: boolean;
  /** Held at a machine's max or a rep cap. */
  ceiling?: boolean;
}

export interface LiftVerdictOptions {
  /** Assisted lifts: less help is better. */
  lowerIsBetter?: boolean;
  /** The values are estimates (est. 1RM). */
  estimate?: boolean;
  /** A Maintain plan: only a drop counts towards stuck. */
  maintain?: boolean;
  /** Weeks before the ones asked about. They only decide whether it is stuck, never the start. */
  earlier?: readonly VerdictPoint[];
}

export interface LiftVerdictResult {
  verdict: LiftVerdict;
  /** What the change is measured between; null with nothing counted. */
  from: VerdictPoint | null;
  to: VerdictPoint | null;
  /** To less from: in the values' own terms, or in reps when only the reps moved. Null: fewer than 2 weeks. */
  change: { value: number; in: 'value' | 'reps' } | null;
  /** Weeks trained since the last best. */
  sinceBest: number;
  /** ST2 holds: no new best for 3 workouts and 3 weeks, whether the word is `stuck` or, fallen further, `down`. */
  noBest: boolean;
}

const EPS = 1e-6;
export const weekOfDate = (date: string): string => addDays(date, -weekdayIndexOfDate(date));

/** Each week's best, oldest first; `cmp` > 0 when `a` is better. */
function weekly(points: readonly VerdictPoint[], cmp: (a: VerdictPoint, b: VerdictPoint) => number): VerdictPoint[] {
  const by = new Map<string | number, VerdictPoint>();
  for (const p of points) {
    if (p.skip === true) continue;
    const was = by.get(p.week);
    if (was === undefined) {
      by.set(p.week, { ...p, sessions: Math.max(1, p.sessions ?? 1) });
      continue;
    }
    const best = cmp(p, was) > 0 ? p : was;
    by.set(p.week, { ...best, sessions: (was.sessions ?? 1) + Math.max(1, p.sessions ?? 1), ...(p.ceiling === true || was.ceiling === true ? { ceiling: true } : {}) });
  }
  return [...by.values()];
}

/** The rule. `points` oldest first. */
export function liftVerdict(points: readonly VerdictPoint[], opts: LiftVerdictOptions = {}): LiftVerdictResult {
  const sign = opts.lowerIsBetter === true ? -1 : 1;
  const cmp = (a: VerdictPoint, b: VerdictPoint): number => {
    const d = sign * (a.value - b.value);
    return Math.abs(d) > EPS ? d : (a.reps ?? 0) - (b.reps ?? 0);
  };
  /** How far `a` is above `b`, as a share of it (below: negative). */
  const share = (a: VerdictPoint, b: VerdictPoint): number => (Math.abs(b.value) < EPS ? sign * Math.sign(a.value - b.value) : (sign * (a.value - b.value)) / Math.abs(b.value));
  const weeks = weekly(points, cmp);
  const start = weeks[0] ?? null;
  const all = [...weekly(opts.earlier ?? [], cmp).filter((e) => !weeks.some((w) => w.week === e.week)), ...weeks];
  const stall = noProgressStall(all.map((p): StallPoint<VerdictPoint> => ({ value: p, week: p.week, ...(p.sessions === undefined ? {} : { sessions: p.sessions }), ...(p.ceiling === true ? { ceiling: true } : {}) })), cmp, opts.maintain === true ? { maintain: true } : {});
  const sinceBest = stall.weeksWithoutBest;
  const stuck = stall.state === 'stalled';
  if (start === null) return { verdict: 'too_few', from: null, to: null, change: null, sinceBest, noBest: stuck };
  const best = weeks.reduce((b, p) => (cmp(p, b) > 0 ? p : b), start);
  const last = weeks.at(-1) ?? start;
  if (weeks.length < 2) return { verdict: stuck ? 'stuck' : 'too_few', from: start, to: start, change: null, sinceBest, noBest: stuck };
  const lastTwo = weeks.slice(1).slice(-2);
  const under = (p: VerdictPoint, by: number): boolean => lastTwo.length === 2 && lastTwo.every((w) => share(w, p) <= -by + EPS);
  const result = (verdict: LiftVerdict, from: VerdictPoint, to: VerdictPoint): LiftVerdictResult => {
    const d = Math.round((to.value - from.value) * 100) / 100;
    const reps = d === 0 ? (to.reps ?? 0) - (from.reps ?? 0) : 0;
    return { verdict, from, to, change: reps !== 0 ? { value: reps, in: 'reps' } : { value: d, in: 'value' }, sinceBest, noBest: stuck };
  };
  if (under(start, LIFT_VERDICT.downFromStart)) return result('down', start, last);
  if (stuck && under(best, LIFT_VERDICT.downFromBest)) return result('down', best, last);
  if (stuck) return result('stuck', start, best);
  const up = cmp(best, start) > 0 && !(opts.estimate === true && share(best, start) < LIFT_VERDICT.estimateNoise);
  return result(up ? 'up' : 'flat', start, best);
}
