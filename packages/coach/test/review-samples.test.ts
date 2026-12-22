import { writeFileSync } from 'node:fs';
import { addDays, trainingReviewFacts, type ReviewSession } from '@fizz/domain';
import type { BuilderMuscleInfo } from '@fizz/schemas';
import { describe, expect, it } from 'vitest';

import { buildTrainingReviewRequest, buildWorkoutReviewRequest, type ReviewLogExercise, type ReviewLogSession } from '../src/builder';
import type { ModelRequest } from '../src/model-port';

/**
 * The two review prompts over one made-up block: the log and the figures come from the same workouts, so a figure that
 * doesn't match the log is a counting fault. `REVIEW_SAMPLES=<file>` writes them out for reading.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const E = {
  bench: { id: id(1), name: 'Bench press', load: 80, up: 2, reps: 6, p: ['chest'], s: ['triceps', 'front_delts'] },
  dips: { id: id(2), name: 'Dips', load: null, up: 0, reps: 10, p: ['chest'], s: ['triceps'] },
  press: { id: id(3), name: 'Shoulder press', load: 30, up: 0, reps: 8, p: ['front_delts'], s: ['triceps'] },
  raise: { id: id(4), name: 'Lateral raise', load: 10, up: 0, reps: 12, p: ['side_delts'], s: [] },
  row: { id: id(7), name: 'Barbell row', load: 70, up: 1, reps: 8, p: ['upper_back'], s: ['biceps'] },
  curl: { id: id(6), name: 'Barbell curl', load: 30, up: 0, reps: 10, p: ['biceps'], s: [] },
} as const;
type K = keyof typeof E;
const WEEKS = ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
const DAYS: { name: string; day: number; keys: K[] }[] = [{ name: 'Push A', day: 0, keys: ['bench', 'dips', 'press', 'raise'] }, { name: 'Pull B', day: 3, keys: ['press', 'row', 'curl'] }];
const plan = DAYS.map((d) => ({ name: d.name, exercises: d.keys.map((k) => ({ exerciseId: E[k].id, name: E[k].name, sets: 3, reps: String(E[k].reps) })) }));
const LOG = WEEKS.flatMap((w, i) =>
  DAYS.map((d): ReviewLogSession => {
    const easier = d.name === 'Pull B' && i === 2;
    const exercises = d.keys.map((k, at): ReviewLogExercise => {
      const load = E[k].load === null ? null : E[k].load + E[k].up * i;
      // Shoulder press fades after bench and dips, and is fine when first.
      const reps = k === 'press' && d.name === 'Push A' ? [7, 6 - (i % 2), 4] : Array.from({ length: easier ? 2 : 3 }, () => E[k].reps);
      return { exerciseId: E[k].id, name: E[k].name, unit: 'kg', per: null, convention: load === null ? 'bodyweight' : 'total', item: { equipmentId: null, equipmentKind: null, convention: load === null ? 'bodyweight' : 'total' }, position: at + 1, planned: [1, 2, 3].map(() => ({ load, reps: E[k].reps, rpe: 8 })), done: reps.map((r) => ({ load, reps: r, rpe: 8, loadText: load === null ? null : `${String(load)} kg`, counts: true })), ...(k === 'press' && i === 3 && d.name === 'Push A' ? { note: 'shoulders were cooked' } : {}) };
    });
    return { sessionId: `${w}-${d.name}`, date: addDays(w, d.day), name: d.name, done: true, minutes: easier ? 44 : 61 + i, feel: 'good', ...(easier ? { chose: 'Easier · 40 min' } : {}), exercises };
  }),
);
const SESSIONS = LOG.map((s): ReviewSession => ({ sessionId: s.sessionId, name: s.name, date: s.date, startedMs: Date.parse(`${s.date}T18:00:00Z`), startedAtUtc: `${s.date}T18:00:00.000Z`, routineId: null, template: null, feel: 'good', plannedReps: null, doneReps: 0, ...(s.chose === undefined ? {} : { effort: 'easier' as const }), exercises: s.exercises.map((e) => ({ exerciseId: e.exerciseId, name: e.name, equipmentKind: 'barbell' as const, plannedWorking: 3, sets: e.done.map((d) => ({ setType: 'working' as const, load: { value: d.load ?? 0, unit: 'kg' as const, convention: e.convention }, reps: d.reps, rpe: d.rpe, targetRpe: 8, counts: true })) })) }));
const infoOf = (x: string): BuilderMuscleInfo | null => {
  const e = Object.values(E).find((v) => v.id === x);
  return e === undefined ? null : { primaryMuscles: [...e.p] as BuilderMuscleInfo['primaryMuscles'], secondaryMuscles: [...e.s] as BuilderMuscleInfo['primaryMuscles'] };
};
const facts = trainingReviewFacts({ weeks: WEEKS, ahead: 2, block: { n: 3, week: 4, of: 6 }, today: '2026-12-21', sessions: SESSIONS, lifts: (['bench', 'press', 'row'] as const).map((k) => ({ exerciseId: E[k].id, name: E[k].name })), goals: [{ id: 'g', exerciseId: E.bench.id, exerciseName: 'Bench press', kind: 'one_rm', load: { value: 105, unit: 'kg', convention: 'total' }, reps: 1, setAtUtc: '2026-11-01T00:00:00.000Z', setOnDate: '2026-11-01', was: null, setBy: 'ben' }], info: infoOf, goal: 'muscle', priorities: new Set(), unit: 'kg' });
const last = LOG.findIndex((s) => s.date === '2026-12-14');
const workout = () => buildWorkoutReviewRequest({ today: LOG[last] as ReviewLogSession, earlier: LOG.slice(last - 3, last), plan, painFlagged: new Set(), lastAnswer: { date: '2026-12-07', question: 'Slept badly, or something else?', answer: 'Just tired' } }, 'MODEL');
const training = () => buildTrainingReviewRequest({ facts, end: false, sessions: LOG, plan, attendance: WEEKS.map((monday) => ({ monday, done: 2, planned: 2 })), painFlagged: new Set(), muscleOf: () => null, already: [], answers: [{ date: '2026-12-07', question: 'Slept badly, or something else?', answer: 'Just tired' }] }, 'MODEL');

describe('the review prompts over one made-up block', () => {
  it('muscles match the log: rows are back, presses shoulders, and the Easier day’s 2 sets count', () => {
    const of = (g: string) => facts.muscles.find((m) => m.group === g)?.perWeek;
    expect(of('Back')).toBe(2.8);
    expect(of('Shoulders')).toBe(8.8);
    expect(of('Chest')).toBe(6);
    expect(of('Biceps')).toBe(2.8);
  });

  it('both build; samples are written when asked for', () => {
    const [w, t] = [workout(), training()];
    expect(t.instructions).not.toContain('Ask no');
    const show = (r: ModelRequest) => `### Instructions\n\n\`\`\`text\n${r.instructions}\n\`\`\`\n\n${r.input.map((i) => (i.type === 'message' ? `### Message (${i.role})\n\n\`\`\`text\n${i.content}\n\`\`\`\n` : '')).join('\n')}\n### Answer schema\n\n\`\`\`json\n${JSON.stringify(r.tools)}\n\`\`\`\n`;
    const out = process.env.REVIEW_SAMPLES;
    if (out !== undefined) writeFileSync(out, `# Review prompts, as sent\n\nMade by \`packages/coach/test/review-samples.test.ts\` (22 Dec 2026). Every workout, note and figure is made up; none of it is Ben's.\n\n## After a workout\n\n${show(w)}\n## Training review\n\n${show(t)}`);
  });
});
