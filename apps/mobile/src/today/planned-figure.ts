import { FRONT_GROUPS, muscleSetCredits, PLAN_MUSCLE_GROUPS, WORKOUT_STEP_TO_FILL, type MuscleCreditInfo, type WorkoutMapView } from '@fizz/domain';

/**
 * (build-22dec S1) The body figure beside Today's next workout: the muscles its exercises train directly, in the same
 * `worked` green as a Recent figure. Null when an exercise's muscles aren't known (rule 6: never a partial picture).
 */
export function plannedFigure(exerciseIds: readonly string[], infoOf: (id: string) => MuscleCreditInfo | null): WorkoutMapView | null {
  const direct = new Map<string, number>();
  for (const id of exerciseIds) {
    const info = infoOf(id);
    if (info === null) return null;
    for (const [group, c] of muscleSetCredits(info)) if (c.direct === 1) direct.set(group, (direct.get(group) ?? 0) + 1);
  }
  if (direct.size === 0) return null;
  let front = 0;
  let back = 0;
  const muscles = PLAN_MUSCLE_GROUPS.map((group) => {
    const n = direct.get(group) ?? 0;
    if (FRONT_GROUPS.has(group)) front += n;
    else back += n;
    const step = n > 0 ? ('worked' as const) : ('none' as const);
    return { group, step, fillStep: WORKOUT_STEP_TO_FILL[step], planned: null, done: n, accessibilityLabel: '' };
  });
  return { muscles, sides: front >= back ? 'front' : 'back', directTotal: front + back };
}

/** One small figure shows one side: where most of the work was. */
export function figureSide(view: WorkoutMapView): 'front' | 'back' {
  if (view.sides !== 'both') return view.sides;
  let front = 0;
  let back = 0;
  for (const m of view.muscles) {
    if (FRONT_GROUPS.has(m.group)) front += m.done;
    else back += m.done;
  }
  return front >= back ? 'front' : 'back';
}
