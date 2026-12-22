import type { AsPlannedSet, Load, SessionStartChoice, SetType } from '@fizz/schemas';
import { compareDifficulty, loadDirection } from './equipment';
import { isSetCountable } from './exclusions';
import type { HistorySession, HistorySet } from './progression';
import { convertMass } from './units';
import { toMs } from './time';

/**
 * (Ben, 22 Dec 2026; effort-today.md ET9, ET10) How a workout done with Easier or Harder reads afterwards. Pure.
 *
 * - **Easier**: the exposure is `easier` (skipped by next targets, estimates and both stall checks, like a deload
 *   week), unless every as-planned set was done at its load and reps or better: then it is a normal session.
 * - **Harder**: done with more effort than planned (or no RPE) it is `hold`: next time repeats it, with no step. A
 *   raised load he failed is no miss: next time reads the as-planned top set instead (`judged`), and holds. Any
 *   other outcome (at or below the planned RPE, only the as-planned target met, short of it) is an ordinary session.
 * What was logged is never changed: history, `Last`, records and volume read `sets`.
 */
export interface EffortRead {
  easier?: true;
  hold?: true;
  asPlannedSets?: number;
  /** Sets a next target doesn't judge (an added set), and the as-planned set read in place of a failed raise. */
  unjudged?: readonly HistorySet[];
  stand?: { for: HistorySet; as: HistorySet };
}

/** The read on one part's own sets (an exercise split over two gyms has two), as `HistorySession` fields. */
export function effortFor(read: EffortRead, sets: readonly HistorySet[]): Pick<HistorySession, 'easier' | 'hold' | 'judged' | 'asPlannedSets'> {
  const { unjudged, stand, ...flags } = read;
  const judged = sets.filter((s) => unjudged?.includes(s) !== true).map((s) => (stand?.for === s ? stand.as : s));
  return { ...flags, ...(judged.length === sets.length && judged.every((s, i) => s === sets[i]) ? {} : { judged }) };
}

const EPS = 1e-6;
const isBodyweight = (l: Load | null): boolean => l === null || l.convention === 'bodyweight';

/** `a` at least as hard as `b` (converted to its unit); two bodyweight sets are equal; unknown or another convention: null. */
function loadVsPlan(done: Load | null, plan: Load | null): number | null {
  if (isBodyweight(done) && isBodyweight(plan)) return 0;
  if (done === null || plan === null) {
    // Added weight of 0 is bodyweight, logged either way.
    const other = done ?? plan;
    return other?.convention === 'added' && Math.abs(other.value) < EPS ? 0 : null;
  }
  if (done.convention !== plan.convention) return null;
  const v = done.unit === plan.unit ? done.value : convertMass({ value: done.value, unit: done.unit }, plan.unit).value;
  // A converted value only has to be the same load to the hundredth.
  const d = done.unit === plan.unit ? v - plan.value : Math.round((v - plan.value) * 100) / 100;
  return Math.abs(d) < EPS ? 0 : compareDifficulty(v, plan.value, loadDirection(plan.convention));
}

const meets = (d: HistorySet, p: AsPlannedSet): boolean => {
  const c = loadVsPlan(d.load, p.load);
  return c !== null && c >= 0 && (d.reps ?? 0) >= p.reps.min;
};

/** Every as-planned set was done at its load and reps or better (each done set answers for one planned set). */
function didAsPlanned(done: readonly HistorySet[], planned: readonly AsPlannedSet[]): boolean {
  const left = done.filter((d) => isSetCountable(d, 'progression'));
  // The hardest planned set first, each taking the done set with the least to spare.
  const need = [...planned].sort((a, b) => (loadVsPlan(b.load, a.load) ?? 0) || b.reps.min - a.reps.min);
  for (const p of need) {
    const fits = left.filter((d) => meets(d, p)).sort((a, b) => (loadVsPlan(a.load, b.load) ?? 0) || (a.reps ?? 0) - (b.reps ?? 0));
    const pick = fits[0];
    if (pick === undefined) return false;
    left.splice(left.indexOf(pick), 1);
  }
  return true;
}

const WORK: ReadonlySet<SetType> = new Set(['working', 'top', 'backoff', 'drop']);
const working = (sets: readonly HistorySet[]): HistorySet[] => sets.filter((s) => WORK.has(s.setType));

/** How this exercise's sets in a workout started with `choice` read (nothing extra: a normal session). */
export function effortReadOf(choice: SessionStartChoice | undefined, exerciseId: string, sets: readonly HistorySet[]): EffortRead {
  if (choice === undefined || choice.effort === 'as_planned') return {};
  const done = working(sets);
  // Timed sets and cardio are never changed by Effort (ET1).
  if (done.length > 0 && done.every((s) => s.reps === null)) return {};
  const entry = choice.planned?.find((p) => p.exerciseId === exerciseId);
  if (choice.effort === 'easier') {
    // No record of the plan (an exercise added on the day): read as Easier, never against him.
    if (entry === undefined) return { easier: true };
    if (done.length > 0 && didAsPlanned(done, entry.sets)) return {};
    return { easier: true, asPlannedSets: entry.sets.length };
  }
  if (entry?.change === undefined) return {};
  return harderRead(entry.change, entry.sets, sets);
}

function harderRead(change: 'rep' | 'load' | 'sets', planned: readonly AsPlannedSet[], sets: readonly HistorySet[]): EffortRead {
  const done = working(sets);
  if (change === 'sets') {
    // The added set is extra work: never judged, never carried forward.
    const extra = done.slice(planned.length);
    return extra.length === 0 ? {} : { asPlannedSets: planned.length, unjudged: extra };
  }
  const topIndex = planned.findIndex((p) => p.setType === 'top');
  const target = topIndex >= 0 ? planned[topIndex] : planned.at(-1);
  if (target === undefined) return {};
  const same = done.filter((d) => d.setType === target.setType && isSetCountable(d, 'progression'));
  const set = topIndex >= 0 ? same[0] : same[planned.length - 1];
  if (set?.reps == null) return {};
  const vs = loadVsPlan(set.load, target.load);
  if (vs === null) return {};
  // Logged at or below the planned RPE: he had it in him, so the normal rule runs from what he did.
  const asEasyAsPlanned = set.rpe !== null && target.rpe !== null && set.rpe <= target.rpe;
  if (change === 'load') {
    if (vs <= 0) return {};
    if (set.reps >= target.reps.min) return asEasyAsPlanned ? {} : { hold: true };
    // The raised load failed: the as-planned set stands in for it, for the next target only.
    return { hold: true, stand: { for: set, as: { setType: target.setType, side: set.side, load: target.load, reps: target.reps.min, rpe: target.rpe, rir: null } } };
  }
  if (vs < 0 || set.reps <= target.reps.min) return {};
  return asEasyAsPlanned ? {} : { hold: true };
}

/** ET9: a last normal session this much older than the newest Easier one gives way to the lower of the two loads. */
export const EASIER_STALE_DAYS = 28;

const DAY_MS = 86_400_000;

/**
 * ET9 over one exercise's comparable sessions: without the Easier ones while a normal one compares. When the newest
 * normal one is more than 28 days older than the newest Easier one and that one's load is lighter, the Easier one is
 * read as the last session, held (no step up from it). Only Easier (and deload) sessions: all of them.
 */
export function withoutEasier<T extends { easier?: true | undefined; hold?: true | undefined; deload?: true | undefined; performedAtUtc: string }>(sessions: readonly T[], lighter: (easier: T, normal: T) => boolean): T[] {
  if (!sessions.some((s) => s.easier === true)) return [...sessions];
  const newest = (xs: readonly T[]): T | undefined => [...xs].sort((a, b) => toMs(b.performedAtUtc) - toMs(a.performedAtUtc))[0];
  const normal = newest(sessions.filter((s) => s.easier !== true && s.deload !== true));
  const easier = newest(sessions.filter((s) => s.easier === true));
  if (normal === undefined || easier === undefined) return [...sessions];
  const stale = toMs(easier.performedAtUtc) - toMs(normal.performedAtUtc) > EASIER_STALE_DAYS * DAY_MS && lighter(easier, normal);
  return sessions.flatMap((s): T[] => {
    if (s.easier !== true) return [s];
    if (!stale || s !== easier) return [];
    const read = { ...s, hold: true as const };
    delete read.easier;
    return [read];
  });
}
