import type { TrainingReviewArgs, TrainingReviewChange, WorkoutReviewArgs, WorkoutReviewChange } from '@fizz/schemas';

import type { CheckedTrainingReview, CheckedWorkoutReview } from '../../src/builder';

/** An answer said as a headline, its reasoning and its changes, put into points; and a checked one read back the same way. */
const words = { line: null, more: null, show: null, change: null };
export interface PlainTraining { headline: string; lead: string | null; changes: { change: TrainingReviewChange; why: string }[] }
export function trainingArgs(a: PlainTraining): TrainingReviewArgs {
  const points: TrainingReviewArgs['points'] = a.changes.map((c) => ({ ...words, statement: 'Worth changing', line: c.why, change: c.change }));
  const first = points[0];
  if (a.lead !== null && points.length === 3 && first !== undefined) points[0] = { ...first, more: a.lead };
  else if (a.lead !== null) points.unshift({ ...words, statement: 'What stands out', more: a.lead });
  return { headline: a.headline, week: null, points };
}
export const plainTraining = (r: CheckedTrainingReview) => ({ headline: r.headline, lead: r.points.find((p) => p.more !== null)?.more ?? null, changes: r.points.flatMap((p) => p.change ?? []), dropped: r.dropped });

export interface PlainWorkout { headline: string; lead: string | null; win: string | null; compare: string | null; suggestion: { change: WorkoutReviewChange; why: string } | null; question: WorkoutReviewArgs['question'] }
export function workoutArgs(a: PlainWorkout): WorkoutReviewArgs {
  const points: WorkoutReviewArgs['points'] = [];
  if (a.lead !== null || a.win !== null) points.push({ ...words, statement: 'What stands out', more: a.lead, show: a.win === null ? null : { kind: 'last_today', exerciseId: a.win } });
  if (a.suggestion !== null || a.compare !== null) points.push({ ...words, statement: 'Worth a look', line: a.suggestion?.why ?? null, show: a.compare === null ? null : { kind: 'sets', exerciseId: a.compare }, change: a.suggestion?.change ?? null });
  return { headline: a.headline, points, question: a.question };
}
export function plainWorkout(r: CheckedWorkoutReview) {
  const points = r.content.points ?? [];
  const pictures = points.flatMap((p) => p.picture ?? []);
  return { ...r, content: { ...r.content, lead: points.find((p) => p.more !== null)?.more ?? null, win: pictures.find((p) => p.kind === 'last_today') ?? null, compare: pictures.find((p) => p.kind === 'sets')?.compare ?? null } };
}
