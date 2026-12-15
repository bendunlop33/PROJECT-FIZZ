import type { MuscleGroup, SessionAggregate, WorkoutSet } from '@fizz/schemas';
import { plannedVsDone } from './plan-tracker';
import { muscleSetCredits, type MuscleCreditInfo, PLAN_MUSCLE_GROUPS } from './muscle-sets';
import type { FillStep } from './review-insight';

/**
 * (docs/design/progress-visuals-7dec.md §7 "Card types": Workout thumbnail) The feed's per-workout body-map colours,
 * pure. Reuses `plannedVsDone` (the Summary's `Plan vs done`) and `muscleSetCredits` (direct credit only, as the
 * weekly review reads it) so a workout's thumbnail agrees with its own Summary and the weekly/block review maps.
 *
 * **Planned workout** (`plannedVsDone` found a plan): each muscle's done direct sets against that day's planned
 * direct sets for it. **Fallback, unplanned** (no plan on the workout: an empty start or a FitNotes import):
 * worked (any direct sets) or not trained, no red.
 */

export type WorkoutMapStep = 'met' | 'short' | 'far_short' | 'worked' | 'none';

/** The muscle groups the figure's front draws (Ben, 8 Dec); the rest are back. */
export const FRONT_GROUPS: ReadonlySet<MuscleGroup> = new Set<MuscleGroup>(['Chest', 'Shoulders', 'Biceps', 'Forearms', 'Core', 'Quads']);

/** The thumbnail reuses the review map's colour steps and `FILL_COLOURS` (Ben, 8 Dec: "same colours as the review map; no lavender"). */
export const WORKOUT_STEP_TO_FILL: Readonly<Record<WorkoutMapStep, FillStep>> = {
  met: 'mid',
  worked: 'mid',
  short: 'below',
  far_short: 'far_below',
  none: 'none',
};

export interface WorkoutMapMuscle {
  group: MuscleGroup;
  step: WorkoutMapStep;
  fillStep: FillStep;
  planned: number | null;
  done: number;
  /** `Chest, 4 of 4 planned sets`; `Biceps, 2 sets, not planned`. */
  accessibilityLabel: string;
}

export interface WorkoutMapView {
  muscles: WorkoutMapMuscle[];
  /** The 25% rule (Ben, 8 Dec): which side(s) the thumbnail draws. */
  sides: 'front' | 'back' | 'both';
  /** Direct done sets, for the 25% rule and tests. */
  directTotal: number;
}

/** A completed working set (not a warm-up, not deleted, not an other-side companion): the same rule `plannedVsDone` uses. */
function isWorkingDone(s: WorkoutSet): boolean {
  return s.setType !== 'warmup' && s.status === 'completed' && s.pairedWithSetId === null;
}

function doneSetsByExercise(a: Pick<SessionAggregate, 'sets'>): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of a.sets) {
    if (!isWorkingDone(s)) continue;
    out.set(s.sessionExerciseId, (out.get(s.sessionExerciseId) ?? 0) + 1);
  }
  return out;
}

const label = (g: MuscleGroup, step: WorkoutMapStep, planned: number | null, done: number): string => {
  if (planned !== null) return `${g}, ${String(done)} of ${String(planned)} planned ${planned === 1 ? 'set' : 'sets'}`;
  if (step === 'worked') return `${g}, ${String(done)} ${done === 1 ? 'set' : 'sets'}, not planned`;
  return `${g}, not trained`;
};

/**
 * Per muscle group, the workout's done direct sets against its planned direct sets for that day (or, with no plan
 * on the workout, whether it was worked at all), plus which side(s) the thumbnail should draw.
 */
export function workoutMapMuscles(a: Pick<SessionAggregate, 'exercises' | 'sets'>, infoOf: (exerciseId: string) => MuscleCreditInfo | null): WorkoutMapView {
  const pvd = plannedVsDone(a);
  const liveExercises = new Map(a.exercises.filter((e) => e.removed === undefined).map((e) => [e.id, e.exerciseId]));
  const doneByExercise = doneSetsByExercise(a);

  const plannedDirect = new Map<MuscleGroup, number>();
  if (pvd !== null) {
    for (const row of pvd.rows) {
      const info = infoOf(row.exerciseId);
      const credits = muscleSetCredits(info);
      for (const [g, c] of credits) {
        if (c.direct === 1) plannedDirect.set(g, (plannedDirect.get(g) ?? 0) + row.plannedSets);
      }
    }
  }

  const doneDirect = new Map<MuscleGroup, number>();
  for (const [sessionExerciseId, exerciseId] of liveExercises) {
    const done = doneByExercise.get(sessionExerciseId) ?? 0;
    if (done === 0) continue;
    const credits = muscleSetCredits(infoOf(exerciseId));
    for (const [g, c] of credits) {
      if (c.direct === 1) doneDirect.set(g, (doneDirect.get(g) ?? 0) + done);
    }
  }

  const muscles: WorkoutMapMuscle[] = PLAN_MUSCLE_GROUPS.map((group): WorkoutMapMuscle => {
    const done = doneDirect.get(group) ?? 0;
    const planned = pvd === null ? null : (plannedDirect.get(group) ?? 0);
    let step: WorkoutMapStep;
    if (planned === null) {
      step = done > 0 ? 'worked' : 'none';
    } else if (planned === 0) {
      // Not on today's plan: worked by an exercise added outside it still counts green (Ben, 8 Dec).
      step = done > 0 ? 'worked' : 'none';
    } else if (done >= planned) {
      step = 'met';
    } else if (done >= planned / 2) {
      step = 'short';
    } else {
      step = 'far_short';
    }
    return { group, step, fillStep: WORKOUT_STEP_TO_FILL[step], planned, done, accessibilityLabel: label(group, step, planned, done) };
  });

  let front = 0;
  let back = 0;
  for (const m of muscles) {
    if (FRONT_GROUPS.has(m.group)) front += m.done;
    else back += m.done;
  }
  const directTotal = front + back;
  const sides: WorkoutMapView['sides'] = directTotal === 0 ? 'front' : front === 0 ? 'back' : back === 0 ? 'front' : Math.min(front, back) / directTotal >= 0.25 ? 'both' : front >= back ? 'front' : 'back';
  return { muscles, sides, directTotal };
}
