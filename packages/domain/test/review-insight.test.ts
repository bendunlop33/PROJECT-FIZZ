import { describe, expect, it } from 'vitest';

import { bodyMapMuscles, fillStep, lowMuscleAdd, proposalIsCurrent, reviewFindings, reviewInsight, reviewVerdict, type InsightInput, type InsightLift, type InsightMuscle } from '../src';

const lift = (o: Partial<InsightLift> & { id: string; name: string }): InsightLift => ({ bodyweight: false, stalled: false, stalledFor: null, painHeld: false, ceiling: false, e1rm: null, reps: null, sessions: 4, previous: null, now: null, changePct: null, record: null, series: [], unit: 'kg', ...o });
const wk = (sets: number[], deload: number[] = []) => sets.map((s, i) => ({ label: `W${String(i + 1)}`, sets: s, deload: deload.includes(i) }));
const muscle = (group: InsightMuscle['group'], sets: number[], avg: number | null = null): InsightMuscle => ({ group, weeks: wk(sets), range: { min: 6, max: 10 }, avg: avg ?? sets.reduce((a, b) => a + b, 0) / sets.length, contributors: [] });
const input = (o: Partial<InsightInput>): InsightInput => ({ mode: 'block', inProgress: false, weeksCounted: 6, weeksLabel: null, lifts: [], muscles: [], sessions: { done: 20, planned: 24 }, missed: [], missedThisWeek: [], plannedByWeekday: [], hasWorkouts: true, ...o });

describe('review findings (7 Dec)', () => {
  it('ranks a stall above good news and caps at 3', () => {
    const f = reviewFindings(input({
      lifts: [lift({ id: 'sq', name: 'Back Squat', stalled: true, stalledFor: 3 }), lift({ id: 'bp', name: 'Bench Press', changePct: 6, e1rm: { start: 100, end: 106 } })],
      muscles: [muscle('Biceps', [4, 5, 5, 4, 5, 9]), muscle('Chest', [24, 25, 22, 23, 24, 21])],
    }));
    expect(f.map((x) => x.kind)).toEqual(['lift_stalled', 'muscle_low', 'muscle_high']);
    expect(f[1]?.fact).toBe('Low 5 of 6 weeks');
    expect(f[1]?.change?.text).toBe('+1 biceps sets');
  });
  it('two stalled lifts become one deload finding and no stall rows', () => {
    const f = reviewFindings(input({ lifts: [lift({ id: 'a', name: 'A', stalled: true, stalledFor: 3 }), lift({ id: 'b', name: 'B', stalled: true, stalledFor: 4 })] }));
    expect(f.map((x) => x.kind)).toEqual(['deload']);
    expect(f[0]?.change?.text).toBe('Deload week first');
  });
  it('pain-held and ceiling lifts never stall; deload weeks never count as low', () => {
    expect(reviewFindings(input({ lifts: [lift({ id: 'a', name: 'A', stalled: true, painHeld: true }), lift({ id: 'b', name: 'B', stalled: true, ceiling: true })] }))).toEqual([]);
    const m: InsightMuscle = { ...muscle('Biceps', [2, 2, 2]), weeks: wk([2, 2, 8], [0, 1]) };
    expect(reviewFindings(input({ muscles: [m] }))).toEqual([]);
  });
  it('best gain needs 2.5% and 3 sessions; bodyweight reads reps', () => {
    expect(reviewFindings(input({ lifts: [lift({ id: 'a', name: 'A', changePct: 2, sessions: 5 })] }))).toEqual([]);
    expect(reviewFindings(input({ lifts: [lift({ id: 'a', name: 'A', changePct: 10, sessions: 2 })] }))).toEqual([]);
    const f = reviewFindings(input({ lifts: [lift({ id: 'pu', name: 'Pull-up', bodyweight: true, changePct: 25, reps: { start: 8, end: 10 } })] }));
    expect(f[0]?.fact).toBe('Up 2 reps');
  });
  it('weekly muscle-low needs 2 weeks running and waits for week end', () => {
    const m = muscle('Biceps', [4, 5]);
    expect(reviewFindings(input({ mode: 'week', muscles: [m], inProgress: true }))).toEqual([]);
    expect(reviewFindings(input({ mode: 'week', muscles: [muscle('Biceps', [8, 5])] }))).toEqual([]);
    expect(reviewFindings(input({ mode: 'week', muscles: [m] }))[0]?.fact).toBe('Low 2 weeks running');
  });
  it('attendance: weekday pattern, weekly only when this week missed it', () => {
    const base = { missed: [4, 4, 4, 1], plannedByWeekday: [0, 4, 0, 0, 4, 0, 0] };
    expect(reviewFindings(input(base))[0]?.name).toBe('Fridays');
    expect(reviewFindings(input({ ...base, mode: 'week', missedThisWeek: [1] }))).toEqual([]);
    expect(reviewFindings(input({ ...base, mode: 'week', missedThisWeek: [4] }))[0]?.kind).toBe('attendance');
  });
  it('low add is to the floor, 1 to 4', () => {
    expect(lowMuscleAdd({ range: { min: 6, max: 10 }, avg: 4 })).toBe(2);
    expect(lowMuscleAdd({ range: { min: 10, max: 20 }, avg: 2 })).toBe(4);
    expect(lowMuscleAdd({ range: { min: 6, max: 10 }, avg: 5.9 })).toBe(1);
  });
});

describe('verdict (counts only)', () => {
  const c = { mode: 'block' as const, compared: 5, up: 4, stalled: 1, sessionsDone: 21, sessionsPlanned: 24, endedAtWeek: null, findings: [], hasWorkouts: true };
  it('block lead words', () => {
    expect(reviewVerdict(c)).toBe('Strong block: 4 lifts up, 1 stalled.');
    expect(reviewVerdict({ ...c, up: 2 })).toBe('Steady block: 2 lifts up, 1 stalled.');
    expect(reviewVerdict({ ...c, up: 0, stalled: 0 })).toBe('Flat block: no lifts up.');
    expect(reviewVerdict({ ...c, sessionsDone: 10 })).toBe('Steady block: 4 lifts up, 1 stalled.');
    expect(reviewVerdict({ ...c, endedAtWeek: 4 })).toBe('Block ended at week 4: 4 lifts up, 1 stalled.');
  });
  it('weekly and empty', () => {
    expect(reviewVerdict({ ...c, mode: 'week', sessionsDone: 3, sessionsPlanned: 4, findings: [] })).toBe('3 of 4 sessions.');
    expect(reviewVerdict({ ...c, mode: 'week', hasWorkouts: false })).toBe('No workouts this week.');
    expect(reviewVerdict({ ...c, hasWorkouts: false })).toBe('No workouts in this block.');
  });
});

describe('body map state', () => {
  const r = { min: 6, max: 10 };
  it('steps', () => {
    expect(fillStep(2, r)).toBe('far_below');
    expect(fillStep(4, r)).toBe('below');
    expect(fillStep(6, r)).toBe('bottom');
    expect(fillStep(8, r)).toBe('mid');
    expect(fillStep(10, r)).toBe('top');
    expect(fillStep(12, r)).toBe('over');
    expect(fillStep(25, r)).toBe('over');
    expect(fillStep(5, null)).toBe('none');
  });
  it('words and accessible labels', () => {
    const m = bodyMapMuscles([muscle('Biceps', [5], 5)], 'block').find((x) => x.group === 'Biceps');
    expect(m?.accessibilityLabel).toBe('Biceps, 5 sets a week, below 6 to 10');
    expect(m?.word).toBe('low');
  });
  it('stale proposals are rejected', () => {
    expect(proposalIsCurrent(3, 3)).toBe(true);
    expect(proposalIsCurrent(3, 4)).toBe(false);
  });
  it('empty review shows no findings, map or numbers', () => {
    const v = reviewInsight(input({ hasWorkouts: false, mode: 'week' }), { endedAtWeek: null });
    expect(v.empty).toBe(true);
    expect(v.findings).toEqual([]);
    expect(v.map).toEqual([]);
    expect(v.verdict).toBe('No workouts this week.');
  });
});
