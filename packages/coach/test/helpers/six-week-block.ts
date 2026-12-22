import { addDays, trainingReviewFacts, type ReviewSession } from '@fizz/domain';
import type { BuilderMuscleInfo, LoadConvention } from '@fizz/schemas';

import type { ReviewLogExercise, ReviewLogSession, TrainingReviewCoachInput, WorkoutReviewInput } from '../../src/builder';

/** A made-up six-week block, four days a week, for replaying answers as a model writes them. Week 5 of 6. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const lift = (n: number, name: string, convention: LoadConvention, per: string | null, p: string[], s: string[], loads: (number | null)[], reps: number[][]) => ({ id: id(n), name, convention, per, p, s, loads, reps });
const same = <T>(x: T): T[] => Array.from({ length: 5 }, () => x);
export const L = {
  bench: lift(1, 'Bench press', 'total', null, ['chest'], ['triceps', 'front_delts'], [80, 82.5, 82.5, 85, 87.5], [[6, 6, 6], [6, 6, 5], [6, 6, 6], [6, 6, 6], [6, 5, 5]]),
  squat: lift(2, 'Back squat', 'total', null, ['quads'], ['glutes'], [110, 112.5, 115, 115, 115], [[5, 5, 5], [5, 5, 5], [5, 5, 4], [5, 4, 4], [4, 4, 3]]),
  dead: lift(3, 'Deadlift', 'total', null, ['hamstrings'], ['glutes', 'upper_back'], [140, 145, 150, 150, 155], [[5, 5], [5, 5], [5, 4], [5, 5], [5, 4]]),
  row: lift(4, 'Barbell row', 'total', null, ['upper_back'], ['biceps'], [70, 70, 72.5, 72.5, 75], same([8, 8, 8])),
  pull: lift(5, 'Pull-up', 'added', 'added', ['lats'], ['biceps'], [5, 5, 7.5, 7.5, 7.5], [[8, 7, 6], [8, 8, 7], [7, 6, 5], [7, 7, 6], [8, 7, 6]]),
  press: lift(6, 'Dumbbell shoulder press', 'per_hand', 'per hand', ['front_delts'], ['triceps'], same(24), [[10, 9, 8], [10, 9, 8], [9, 8, 7], [9, 8, 6], [8, 7, 6]]),
  legcurl: lift(7, 'Leg curl', 'stack', null, ['hamstrings'], [], [45, 45, 50, 50, 50], same([12, 11, 10])),
  raise: lift(8, 'Lateral raise', 'per_hand', 'per hand', ['side_delts'], [], same(10), same([15, 14, 12])),
  curl: lift(9, 'Barbell curl', 'total', null, ['biceps'], [], same(35), same([10, 9, 8])),
};
type K = keyof typeof L;
export const WEEKS = ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
const DAYS: { name: string; day: number; keys: K[] }[] = [
  { name: 'Upper 1', day: 0, keys: ['bench', 'row', 'press', 'raise'] },
  { name: 'Lower 1', day: 1, keys: ['squat', 'legcurl'] },
  { name: 'Upper 2', day: 3, keys: ['pull', 'press', 'curl', 'raise'] },
  { name: 'Lower 2', day: 4, keys: ['dead', 'legcurl'] },
];
const plan = DAYS.map((d) => ({ name: d.name, exercises: d.keys.map((k) => ({ exerciseId: L[k].id, name: L[k].name, sets: L[k].reps[0]?.length ?? 3, reps: String(L[k].reps[0]?.[0] ?? 8) })) }));
/** Lower 2 was missed in week 3. */
export const LOG: ReviewLogSession[] = WEEKS.flatMap((w, i) =>
  DAYS.flatMap((d): ReviewLogSession[] => {
    if (d.name === 'Lower 2' && i === 2) return [];
    const exercises = d.keys.map((k, at): ReviewLogExercise => {
      const x = L[k];
      const load = x.loads[i] ?? null;
      const reps = (x.reps[i] ?? []).map((r) => (k === 'press' && d.name === 'Upper 2' ? r + 1 : r));
      const text = `${String(load)} kg${x.per === null ? '' : ` ${x.per}`}`;
      return { exerciseId: x.id, name: x.name, unit: 'kg', per: x.per, convention: x.convention, item: { equipmentId: null, equipmentKind: null, convention: x.convention }, position: at + 1, planned: reps.map(() => ({ load, reps: x.reps[0]?.[0] ?? 8, rpe: 8 })), done: reps.map((r, n) => ({ load, reps: r, rpe: Math.min(10, 8 + n * 0.5 + (k === 'squat' && i > 2 ? 1 : 0)), loadText: text, counts: true })) };
    });
    return [{ sessionId: `${w}-${d.name}`, date: addDays(w, d.day), name: d.name, done: true, minutes: 58 + i, feel: 'good', exercises }];
  }),
);
const SESSIONS = LOG.map((s): ReviewSession => ({ sessionId: s.sessionId, name: s.name, date: s.date, startedMs: Date.parse(`${s.date}T18:00:00Z`), startedAtUtc: `${s.date}T18:00:00.000Z`, routineId: null, template: null, feel: 'good', plannedReps: null, doneReps: 0, exercises: s.exercises.map((e) => ({ exerciseId: e.exerciseId, name: e.name, equipmentKind: 'barbell' as const, plannedWorking: 3, sets: e.done.map((d) => ({ setType: 'working' as const, load: { value: d.load ?? 0, unit: 'kg' as const, convention: e.convention }, reps: d.reps, rpe: d.rpe, targetRpe: 8, counts: true })) })) }));
const infoOf = (x: string): BuilderMuscleInfo | null => {
  const e = Object.values(L).find((v) => v.id === x);
  return e === undefined ? null : { primaryMuscles: [...e.p] as BuilderMuscleInfo['primaryMuscles'], secondaryMuscles: [...e.s] as BuilderMuscleInfo['primaryMuscles'] };
};
const facts = trainingReviewFacts({ weeks: WEEKS, ahead: 1, block: { n: 3, week: 5, of: 6 }, today: '2026-12-21', sessions: SESSIONS, lifts: (['bench', 'squat', 'dead', 'pull', 'press'] as const).map((k) => ({ exerciseId: L[k].id, name: L[k].name })), goals: [{ id: 'g', exerciseId: L.bench.id, exerciseName: 'Bench press', kind: 'one_rm', load: { value: 105, unit: 'kg', convention: 'total' }, reps: 1, setAtUtc: '2026-11-01T00:00:00.000Z', setOnDate: '2026-11-01', was: null, setBy: 'ben' }], info: infoOf, goal: 'muscle', priorities: new Set(), unit: 'kg' });

export const trainingInput = (): TrainingReviewCoachInput => ({ facts, end: false, sessions: LOG, plan, attendance: WEEKS.map((monday, i) => ({ monday, done: i === 2 ? 3 : 4, planned: 4 })), painFlagged: new Set(), muscleOf: () => null, already: [], answers: [] });
/** After Upper 1 of week 5. */
export const workoutInput = (): WorkoutReviewInput => {
  const at = LOG.findIndex((s) => s.date === '2026-12-14');
  return { today: LOG[at] as ReviewLogSession, earlier: LOG.slice(0, at).filter((s) => s.name === 'Upper 1' || s.name === 'Upper 2').slice(-4), plan, painFlagged: new Set(), lastAnswer: null };
};
