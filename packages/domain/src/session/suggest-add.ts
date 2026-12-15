import type { MuscleGroup } from '@fizz/schemas';
import { doneSoFarIn, earlierSetsByMuscle, earlierSetsP, type ContextWorkout, type MusclesOf } from '../in-session-fatigue';
import { deloadSetCount } from '../plan-builder/weeks';
import { directMuscleGroup, directRange, PLAN_MUSCLE_GROUPS, type MuscleCreditInfo, type MuscleSetTotals, type VolumeGoal } from '../progress/muscle-sets';

/**
 * (Ben, 30 Nov: "it doesn't add recommended exercise atm") The add sheet's `Suggested` list. Pure and deterministic:
 * no AI, no network. Nothing is added unless Ben taps a row (rule 3); the tap is the ordinary add (versioned,
 * idempotent, with Undo), so this only chooses and ranks.
 *
 * Order, at most `SUGGEST_ADD.max`:
 *   1. **cut**: an exercise the day had that left today (left out before Start by Time's fit or Ben, or removed in the workout), newest first;
 *   2. **gap**: a muscle the plan day works that is below its weekly direct range (V4, `directRange`), furthest below first;
 *   3. **accessory**: another accessory for a muscle the workout is already about.
 *
 * Left out: anything already in the workout, not at this gym, held by a pain flag (rule 9: a pain-held movement is
 * never suggested, not even one Ben cut), not strength work, and anything whose muscle today's done sets already
 * cover (SF1: a set counts in full for a primary muscle, half for a secondary one; `wellCoveredP`). At most one
 * gap or accessory per muscle, so the three are varied.
 */

export const SUGGEST_ADD = {
  /** Rows shown. */
  max: 3,
  /** Today's earlier hard sets (SF1's P) from which a muscle counts as well covered: no suggestion works it. */
  wellCoveredP: 6,
  /** The sets an add starts with (the builder's accessory default). */
  sets: 3,
} as const;

export type SuggestKind = 'cut' | 'gap' | 'accessory';

/** One exercise Ben could add here, as the service read it from the catalogue and the gym. */
export interface SuggestPoolItem {
  exerciseId: string;
  name: string;
  info: MuscleCreditInfo;
  /** Not a heavy main lift: what a suggestion for volume or variety may be. */
  accessory: boolean;
  /** This gym has what it needs. */
  doable: boolean;
  /** Held by a pain flag (rule 9). */
  painFlagged: boolean;
}

/** A muscle group's weekly direct sets so far against the bottom of its range. */
export interface WeeklyNeed {
  group: MuscleGroup;
  done: number;
  min: number;
}

export interface SuggestInput {
  /** Exercises in the workout now (not removed), done or not. */
  inWorkout: ReadonlySet<string>;
  /** Exercises the day had that left today, newest first. */
  cut: readonly { exerciseId: string; by: 'left_out' | 'removed' }[];
  /** The muscle groups the workout is about, in order of its exercises. */
  focus: readonly MuscleGroup[];
  /** The groups the plan day works (its exercises, removed ones included). */
  dayGroups: readonly MuscleGroup[];
  weekly: readonly WeeklyNeed[];
  pool: readonly SuggestPoolItem[];
  /** Today's workout, for the sets already done (SF1). */
  workout: ContextWorkout;
  musclesOf: MusclesOf;
  /** The applied plan's deload week: the sets follow the deload rule. */
  deload: boolean;
  max?: number;
}

export interface AddSuggestion {
  exerciseId: string;
  name: string;
  kind: SuggestKind;
  group: MuscleGroup | null;
  /** The short `Why?`: `Left out today`, `Chest 2 of 6 sets this week`, `More Biceps`. */
  why: string;
  /** Working sets it would start with. */
  sets: number;
}

/** Sets a suggestion starts with: the builder's accessory default, one fewer in a deload week (`deloadSetCount`). */
export function suggestedSets(deload: boolean): number {
  return deload ? deloadSetCount(SUGGEST_ADD.sets) : SUGGEST_ADD.sets;
}

/** The groups below the bottom of this week's direct range (V4 as amended 1 Nov): only with a goal; assisted sets pick the range. */
export function weeklyNeeds(totals: MuscleSetTotals, goal: VolumeGoal | null, priorities: ReadonlySet<MuscleGroup> = new Set()): WeeklyNeed[] {
  const out: WeeklyNeed[] = [];
  for (const group of PLAN_MUSCLE_GROUPS) {
    const t = totals.get(group) ?? { direct: 0, assisted: 0 };
    const range = directRange(goal, { priority: priorities.has(group), assisted: t.assisted });
    if (range !== null && t.direct < range.min) out.push({ group, done: t.direct, min: range.min });
  }
  return out;
}

const trim = (n: number): string => String(Math.round(n * 10) / 10);

export function suggestAddExercises(input: SuggestInput): AddSuggestion[] {
  const max = input.max ?? SUGGEST_ADD.max;
  const sets = suggestedSets(input.deload);
  const byMuscle = earlierSetsByMuscle(doneSoFarIn(input.workout), input.musclesOf);
  const byId = new Map(input.pool.map((p) => [p.exerciseId, p]));
  const out: AddSuggestion[] = [];
  const taken = new Set<string>();
  const groupsTaken = new Set<MuscleGroup>();

  const eligible = (p: SuggestPoolItem | undefined): p is SuggestPoolItem => {
    if (p === undefined || !p.doable || p.painFlagged || input.inWorkout.has(p.exerciseId) || taken.has(p.exerciseId)) return false;
    return (earlierSetsP(p.info, byMuscle)?.p ?? 0) < SUGGEST_ADD.wellCoveredP;
  };
  const push = (p: SuggestPoolItem, kind: SuggestKind, why: string): void => {
    if (out.length >= max) return;
    taken.add(p.exerciseId);
    const group = directMuscleGroup(p.info);
    if (kind !== 'cut' && group !== null) groupsTaken.add(group);
    out.push({ exerciseId: p.exerciseId, name: p.name, kind, group, why, sets });
  };
  /** The first accessory in pool order that works `group` directly. */
  const forGroup = (group: MuscleGroup): SuggestPoolItem | undefined => input.pool.find((p) => p.accessory && directMuscleGroup(p.info) === group && eligible(p));

  for (const c of input.cut) {
    const p = byId.get(c.exerciseId);
    if (eligible(p)) push(p, 'cut', c.by === 'left_out' ? 'Left out today' : 'Removed today');
  }

  const dayGroups = new Set(input.dayGroups);
  const gaps = input.weekly.filter((w) => dayGroups.has(w.group) && w.done < w.min).sort((a, b) => b.min - b.done - (a.min - a.done) || (a.group < b.group ? -1 : 1));
  for (const g of gaps) {
    if (groupsTaken.has(g.group)) continue;
    const p = forGroup(g.group);
    if (p !== undefined) push(p, 'gap', `${g.group} ${trim(g.done)} of ${trim(g.min)} sets this week`);
  }

  for (const g of input.focus) {
    if (groupsTaken.has(g)) continue;
    const p = forGroup(g);
    if (p !== undefined) push(p, 'accessory', `More ${g}`);
  }
  return out;
}

/** A suggestion's second line: `60 kg × 8–10 · 3 sets`, `est.` after a load the app worked out rather than Ben did. */
export function suggestionLine(p: { load: string | null; reps: { min: number; max: number } | null; sets: number; estimated: boolean }): string {
  const reps = p.reps === null ? null : p.reps.min === p.reps.max ? String(p.reps.min) : `${String(p.reps.min)}–${String(p.reps.max)}`;
  const work = p.load === null ? (reps === null ? null : `${reps} reps`) : reps === null ? p.load : `${p.load} × ${reps}`;
  const sets = `${String(p.sets)} ${p.sets === 1 ? 'set' : 'sets'}`;
  return [work === null ? null : p.estimated ? `${work} est.` : work, sets].filter((x) => x !== null).join(' · ');
}
