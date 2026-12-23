import type { LiftTarget, TrainingLift } from '@fizz/schemas';
import { describe, expect, it } from 'vitest';

import { addDays, likelyRange, recentReviewWeeks, trainingChartEnds, trainingLiftLine, trainingLiftLineByChart, trainingReviewFacts, trainingReviewMeta, type ReviewSession, type TrainingReviewInput } from '../src/index';

/** The Training review's figures (build-22dec S4). */
const M = (i: number) => addDays('2026-10-26', 7 * i);
const INFO = { bench: { primaryMuscles: ['chest' as const], secondaryMuscles: [] }, curl: { primaryMuscles: ['biceps' as const], secondaryMuscles: [] } };
let n = 0;
function session(date: string, ex: string, load: number, reps: number, more: Partial<ReviewSession> = {}, sets = 3): ReviewSession {
  n += 1;
  return { sessionId: `s${String(n)}`, name: 'Push', date, startedMs: Date.parse(`${date}T18:00:00Z`), startedAtUtc: `${date}T18:00:00.000Z`, routineId: null, template: null, feel: null, plannedReps: null, doneReps: 0, exercises: [{ exerciseId: ex, name: ex, equipmentKind: 'barbell', plannedWorking: null, sets: Array.from({ length: sets }, () => ({ setType: 'working' as const, load: { value: load, unit: 'kg' as const, convention: 'total' as const }, reps, rpe: 8, targetRpe: null, counts: true })) }], ...more };
}
const goal = (value: number, byDate?: string): LiftTarget => ({ id: 'g', exerciseId: 'bench', exerciseName: 'Bench press', kind: 'one_rm', load: { value, unit: 'kg', convention: 'total' }, reps: 1, ...(byDate === undefined ? {} : { byDate }), setAtUtc: '2026-10-01T00:00:00.000Z', setOnDate: '2026-10-01', was: null, setBy: 'ben' });
const input = (over: Partial<TrainingReviewInput>): TrainingReviewInput => ({ weeks: Array.from({ length: 8 }, (_, i) => M(i)), ahead: 4, block: null, today: addDays(M(7), 6), sessions: [], lifts: [{ exerciseId: 'bench', name: 'Bench press' }], goals: [], info: (id) => (id in INFO ? (INFO[id as keyof typeof INFO]) : null), goal: 'muscle', priorities: new Set(), unit: 'kg', ...over });
const lift = (over: Partial<TrainingReviewInput>): TrainingLift => {
  const l = trainingReviewFacts(input(over)).lifts[0];
  if (l === undefined) throw new Error('no lift');
  return l;
};
const weekly = (loads: (number | null)[], reps = 5) => loads.flatMap((l, i) => (l === null ? [] : [session(addDays(M(i), 1), 'bench', l, reps)]));
const RISING = weekly([80, 81, 83, 84, 86, 87, 89, 90]);

describe('lifts', () => {
  it('rising with no goal: a weekly series, a likely range, no goal line', () => {
    const l = lift({ sessions: RISING });
    expect(l).toMatchObject({ metric: 'e1rm', status: 'rising', goal: null, sessions: 8, unit: 'kg' });
    expect(l.series).toHaveLength(8);
    expect(l.likely).not.toBeNull();
    expect(l.likely?.low).toBeGreaterThan(l.now ?? 999);
    expect(trainingLiftLine(l, 8)).toMatch(/^Up \d+(\.\d)? kg in 8 weeks$/);
  });

  it('flat, down and too few', () => {
    const flat = lift({ sessions: weekly([80, 80, 80, 80, 80, 80, 80, 80]) });
    expect(flat.status).toBe('stuck');
    expect(trainingLiftLine(flat, 8)).toBe('No new best for 7 weeks');
    const level = lift({ sessions: weekly([80, 80, 80]) });
    expect(level.status).toBe('flat');
    expect(trainingLiftLine(level, 8)).toBe('No change in 3 weeks');
    // A review stored before the one rule reads as it did.
    const old: TrainingLift = { ...level };
    delete old.trend;
    delete old.change;
    delete old.sinceBest;
    expect(trainingLiftLine(old, 8)).toBe('No change in 3 weeks');
    expect(lift({ sessions: weekly([90, 88, 87, 85, 84, 82, 81, 80]) }).status).toBe('down');
    const few = lift({ sessions: weekly([80, null, null, null, null, null, null, null]) });
    expect(few).toMatchObject({ status: 'too_few', likely: null, sessions: 1 });
    expect(trainingLiftLine(few, 8)).toBe('1 session in 8 weeks');
    expect(trainingLiftLineByChart(few, 8)).toBe('1 session in 8 weeks');
    // The chart labels the goal, so the line beside it doesn't (build 789).
    const goal = { ...flat, goal: { value: 115, byDate: null } };
    expect(trainingLiftLineByChart({ ...goal, likely: { low: 110, high: 114 } }, 8)).toBe('Likely 110 to 114');
    expect(trainingLiftLineByChart({ ...goal, likely: null, status: 'on_course' }, 8)).toBeNull();
    expect(trainingLiftLineByChart({ ...goal, likely: null, status: 'on_course', now: null }, 8)).toBe('Goal 115');
    expect(trainingLiftLine(lift({ sessions: [] }), 8)).toBe('Not done in 8 weeks');
    // Four sessions in one week are not a direction.
    expect(lift({ sessions: [0, 1, 2, 3].map((d) => session(addDays(M(7), d), 'bench', 80 + d, 5)) }).status).toBe('too_few');
  });

  it('a goal is judged by the end of the block, only when Ben set one', () => {
    const weeks = [0, 1, 2, 3].map(M);
    const block = { n: 3, week: 4, of: 6 };
    const s = weekly([84, 85.5, 87.5, 89]);
    const base = { weeks, block, ahead: 2, sessions: s, today: addDays(M(3), 6) };
    const near = lift({ ...base, goals: [goal(107)] });
    expect(near).toMatchObject({ status: 'on_course', goal: { value: 107, byDate: null } });
    expect(trainingLiftLine(near, 4)).toMatch(/^Goal 107, likely \d+(\.5)? to \d+(\.5)?$/);
    expect(lift({ ...base, goals: [goal(130)] }).status).toBe('behind');
    // The same goal dated next summer needs little of it by the end of this block.
    expect(lift({ ...base, goals: [goal(130, '2027-09-01')] }).status).toBe('on_course');
    // Already reached.
    expect(lift({ ...base, goals: [goal(95)] }).status).toBe('on_course');
    // No goal: the plan's own path.
    expect(lift({ ...base, paths: new Map([['bench', [98, 100, 102, 103]]]) }).status).toBe('on_course');
    expect(lift({ ...base, paths: new Map([['bench', [98, 105, 110, 115]]]) }).status).toBe('behind');
    // Falling or stuck is said as that, not as behind the plan.
    const path = new Map([['bench', [100, 105, 110, 115]]]);
    expect(lift({ ...base, sessions: weekly([95, 90, 88, 86]), paths: path }).status).toBe('down');
    expect(lift({ ...base, sessions: weekly([90, 90, 90, 90]), paths: path }).status).toBe('stuck');
    // A goal with no date and no block has nothing to be on course for.
    expect(lift({ sessions: RISING, goals: [goal(130)] }).status).toBe('rising');
  });

  it('Easier, deload and pain-held workouts never pull the line down', () => {
    const light = [session(addDays(M(7), 3), 'bench', 50, 5, { deload: true }), session(addDays(M(7), 4), 'bench', 50, 5, { effort: 'easier' }), session(addDays(M(7), 5), 'bench', 40, 5)];
    const held = new Map([['bench', new Set([light[2]?.sessionId ?? ''])]]);
    const plain = lift({ sessions: RISING });
    expect(lift({ sessions: [...RISING, ...light], painHeld: held })).toEqual(plain);
    const lastOnly = lift({ sessions: [...RISING.slice(0, 7), ...light], painHeld: held });
    expect(lastOnly.series.at(-1)).toBeNull();
    expect(lastOnly.status).toBe('rising');
  });

  it('the likely range: none for scattered points, for longer ahead than the points go back, or in the past', () => {
    const pts = (vs: number[]) => vs.map((value, i) => ({ date: M(i), value }));
    expect(likelyRange(pts([80, 120, 70, 130, 90]), M(6))).toBeNull();
    expect(likelyRange(pts([80, 81, 82, 83]), M(8))).toBeNull();
    expect(likelyRange(pts([80, 81, 82, 83]), M(3))).toBeNull();
    const r = likelyRange(pts([80, 81, 82, 83]), M(5));
    // Tidy points are never drawn as certainty.
    expect((r?.high ?? 0) - (r?.low ?? 0)).toBeGreaterThanOrEqual(1);
  });
});

describe('muscles, verdict and labels', () => {
  it('sets a week over full weeks, lowest first; the week still running doesn’t lower it; Easier and deload sets count', () => {
    const s = [...[0, 1, 2].flatMap((i) => [session(addDays(M(i), 1), 'bench', 80, 5, {}, 8), session(addDays(M(i), 2), 'curl', 10, 10, {}, 3)]), session(addDays(M(3), 0), 'bench', 60, 5, { deload: true }, 2), session(addDays(M(4), 0), 'bench', 80, 5, {}, 1)];
    const f = trainingReviewFacts(input({ weeks: [0, 1, 2, 3, 4].map(M), sessions: s, today: addDays(M(4), 1) }));
    expect(f.muscles.find((m) => m.group === 'Chest')).toMatchObject({ perWeek: 6.5, status: 'in', weeksTrained: 4 });
    expect(f.muscles.find((m) => m.group === 'Biceps')).toMatchObject({ perWeek: 2.3, status: 'below' });
    expect(f.muscles[0]?.perWeek).toBe(0);
    expect(f.codeLead).toContain('Below the weekly range:');
    const none = trainingReviewFacts(input({ goal: null, sessions: s }));
    expect(none.muscles.every((m) => m.range === null && m.status === null)).toBe(true);
    expect(none.codeLead).toBeNull();
  });

  it('code’s verdict and the labels', () => {
    expect(trainingReviewFacts(input({ sessions: RISING, goal: null })).codeHeadline).toBe('Getting stronger.');
    expect(trainingReviewFacts(input({ sessions: [] })).codeHeadline).toBe('Too few sessions to judge yet.');
    const both = [...RISING, ...[0, 1, 2, 3, 4].map((i) => session(addDays(M(i), 2), 'curl', 20, 8))];
    expect(trainingReviewFacts(input({ sessions: both, lifts: [{ exerciseId: 'bench', name: 'Bench press' }, { exerciseId: 'curl', name: 'Barbell curl' }] })).codeHeadline).toBe('Getting stronger, apart from barbell curl.');
    expect(trainingReviewMeta({ block: { n: 3, week: 4, of: 6 }, weeks: [M(0)] }, false)).toBe('Block 3 · Week 4 of 6');
    expect(trainingReviewMeta({ block: null, weeks: [0, 1, 2, 3, 4, 5, 6, 7].map(M) }, false)).toBe('Last 8 weeks');
    expect(trainingChartEnds({ block: { n: 3, week: 4, of: 6 }, weeks: [M(0)], ahead: 2 })).toEqual({ start: 'Week 1', end: 'Week 6' });
    expect(trainingChartEnds({ block: null, weeks: [M(0)], ahead: 4 }).end).toBe('4 weeks on');
    expect(recentReviewWeeks(M(7), null)).toEqual([M(7)]);
    expect(recentReviewWeeks(M(7), addDays(M(5), 3))).toEqual([M(5), M(6), M(7)]);
    expect(recentReviewWeeks(M(7), '2020-01-01')).toHaveLength(8);
  });
});

describe('a lift on two machines (review build-22dec, finding 2)', () => {
  const machine = (i: number, load: number, equipmentId: string, kind: 'weight_stack' | 'barbell' = 'weight_stack'): ReviewSession => {
    const s = session(addDays(M(i), 1), 'bench', load, 8);
    return { ...s, exercises: s.exercises.map((e) => ({ ...e, equipmentKind: kind, equipmentId, sets: e.sets.map((x) => ({ ...x, load: { value: load, unit: 'kg' as const, convention: kind === 'barbell' ? ('total' as const) : ('stack' as const) } })) })) };
  };
  it('its line and status are the machine last used; a barbell’s are every gym’s', () => {
    const l = lift({ sessions: [0, 1, 2, 3, 4, 5].map((i) => machine(i, 40 + i, 'a')).concat([machine(6, 70, 'b'), machine(7, 70, 'b')]) });
    expect(l).toMatchObject({ sessions: 2, status: 'flat' });
    expect(l.series.slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(lift({ sessions: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => machine(i, 80 + i, i > 5 ? 'b' : 'a', 'barbell')) }).sessions).toBe(8);
  });
});
