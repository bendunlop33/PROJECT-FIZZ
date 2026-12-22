import type { LiftTarget } from '@fizz/schemas';
import { describe, expect, it } from 'vitest';

import { addDays, liftBlockProgress, liftCandidates, liftCompare, liftsPast, liftVerdict, trainingLiftLine, trainingReviewFacts, type BlockBestSet, type ProgressSession, type ReviewSession, type TrainingReviewInput, type VerdictPoint } from '../src';

/** (Ben, 22 Dec; coach-review-22dec §3–4) One rule for up, flat, stuck and down, and the lifts the coach may picture. */
const pts = (...v: number[]): VerdictPoint[] => v.map((value, i) => ({ week: i + 1, value, reps: 5 }));
const said = (p: VerdictPoint[], o = {}) => liftVerdict(p, o).verdict;

describe('liftVerdict', () => {
  it('up, flat, stuck, down, too few', () => {
    expect(said(pts(100, 102.5, 105))).toBe('up');
    expect(said(pts(100, 100))).toBe('flat');
    expect(said(pts(100, 105, 105, 105, 105))).toBe('stuck');
    expect(said(pts(100, 97.5, 95))).toBe('down');
    expect(said(pts(100))).toBe('too_few');
    expect(said([])).toBe('too_few');
  });

  it('the change goes with the word: start to best, or for down to now', () => {
    expect(liftVerdict(pts(100, 105, 105, 105, 102.5))).toMatchObject({ verdict: 'stuck', change: { value: 5, in: 'value' }, sinceBest: 3 });
    expect(liftVerdict(pts(100, 97.5, 95))).toMatchObject({ verdict: 'down', change: { value: -5, in: 'value' } });
    // Gained, then lost most of it: down from the best.
    expect(liftVerdict(pts(100, 112, 104, 103, 102))).toMatchObject({ verdict: 'down', change: { value: -10 } });
  });

  it('one poor week isn’t down; a skipped one never counts', () => {
    expect(said(pts(100, 102.5, 90))).toBe('up');
    expect(said(pts(100, 90))).toBe('flat');
    expect(said([...pts(100, 102.5), { week: 3, value: 60, skip: true }, { week: 4, value: 60, skip: true }])).toBe('up');
  });

  it('a week is its best workout, so one or two a week read the same', () => {
    const twice = pts(100, 102.5, 105).flatMap((p) => [p, { ...p, value: p.value - 20 }]);
    expect(liftVerdict(twice)).toMatchObject({ verdict: 'up', change: { value: 5 } });
  });

  it('same weight, more reps is up in reps; an estimate needs 1%', () => {
    expect(liftVerdict([{ week: 1, value: 80, reps: 6 }, { week: 2, value: 80, reps: 8 }])).toMatchObject({ verdict: 'up', change: { value: 2, in: 'reps' } });
    expect(said(pts(100, 100.5), { estimate: true })).toBe('flat');
    expect(said(pts(100, 100.5))).toBe('up');
  });

  it('assisted: less help is better; a machine’s max isn’t stuck; earlier weeks only decide stuck', () => {
    expect(said(pts(30, 25), { lowerIsBetter: true })).toBe('up');
    expect(said(pts(25, 30, 30), { lowerIsBetter: true })).toBe('down');
    expect(said(pts(100, 100, 100, 100).map((p) => ({ ...p, ceiling: true })))).toBe('flat');
    const earlier = [-3, -2, -1, 0].map((week) => ({ week, value: 105, reps: 5 }));
    expect(said(pts(100), { earlier })).toBe('stuck');
    expect(liftVerdict(pts(100, 102.5), { earlier })).toMatchObject({ verdict: 'stuck', change: { value: 2.5 } });
  });
});

// ---- the same weeks everywhere

const M = (i: number) => addDays('2026-10-26', 7 * i);
let n = 0;
function session(date: string, load: number, reps: number, more: Partial<ReviewSession> = {}, convention: 'total' | 'bodyweight' = 'total'): ReviewSession {
  n += 1;
  return { sessionId: `s${String(n)}`, name: 'Push', date, startedMs: Date.parse(`${date}T18:00:00Z`), startedAtUtc: `${date}T18:00:00.000Z`, routineId: null, template: null, feel: null, plannedReps: null, doneReps: 0, exercises: [{ exerciseId: 'bench', name: 'Bench', equipmentKind: 'barbell', plannedWorking: null, sets: Array.from({ length: 3 }, () => ({ setType: 'working' as const, load: convention === 'bodyweight' ? null : { value: load, unit: 'kg' as const, convention }, reps, rpe: 8, targetRpe: null, counts: true })) }], ...more };
}
const input = (over: Partial<TrainingReviewInput>): TrainingReviewInput => ({ weeks: Array.from({ length: 8 }, (_, i) => M(i)), ahead: 4, block: null, today: addDays(M(7), 6), sessions: [], lifts: [{ exerciseId: 'bench', name: 'Bench' }], goals: [], info: () => null, goal: 'muscle', priorities: new Set(), unit: 'kg', ...over });
const lifts = (over: Partial<TrainingReviewInput>) => trainingReviewFacts(input(over)).lifts;
const weekly = (sets: readonly (readonly [number, number])[], id = 'bench') => sets.map(([l, r], i) => { const s = session(addDays(M(i), 1), l, r); return { ...s, exercises: s.exercises.map((e) => ({ ...e, exerciseId: id, name: id })) }; });
const est = (l: number, r: number) => trainingReviewFacts(input({ sessions: [session(addDays(M(0), 1), l, r)] })).lifts[0]?.now ?? null;

describe('the review, the block and Progress say the same of the same weeks', () => {
  it.each([
    ['up', [[80, 5], [82.5, 5], [85, 5], [87.5, 5]]],
    ['stuck', [[80, 5], [80, 5], [80, 5], [80, 4]]],
    ['down', [[90, 5], [85, 5], [82.5, 5], [80, 5]]],
    ['flat', [[80, 5], [80, 5], [80, 5]]],
    // More weight for fewer reps, a lower estimate: not a gain anywhere.
    ['down', [[80, 8], [82.5, 5], [82.5, 5], [82.5, 5]]],
  ] as const)('%s', (want, sets) => {
    expect(lifts({ sessions: weekly(sets) })[0]?.trend).toBe(want);
    const best = ([value, reps]: readonly [number, number]): BlockBestSet => ({ kind: 'load', value, unit: 'kg', convention: 'total', reps, e1rm: est(value, reps) });
    const status = liftBlockProgress(sets.map((s, i) => ({ week: i + 1, deload: false, reached: true, best: best(s), sets: 3 }))).status;
    expect(status).toBe({ up: 'up', stuck: 'stalled', down: 'down', flat: 'held' }[want]);
    const sessions = weekly(sets).map((s): ProgressSession => ({ id: s.sessionId, name: 'Push', startedAtUtc: s.startedAtUtc, endedAtUtc: s.startedAtUtc, startedMs: s.startedMs, date: s.date, tz: 'UTC', gymId: null, gymName: null, source: 'native', status: 'completed', unknownExercises: 0, exercises: [{ exerciseId: 'bench', exerciseName: 'Bench', order: 0, measurement: 'reps', convention: 'total', unit: 'kg', equipmentId: null, equipmentKind: 'barbell', laterality: 'bilateral', sets: s.exercises[0]?.sets.map((x, k) => ({ id: `${s.sessionId}-${String(k)}`, order: k, setType: 'working', load: x.load, reps: x.reps, rpe: 8, durationS: null, distanceM: null, side: 'both', exclusions: [] })) ?? [] }] }) as unknown as ProgressSession);
    expect(liftCompare({ sessions, today: addDays(M(3), 6), span: '3m', offset: 0, unit: 'kg' }, { exerciseId: 'bench' })?.verdict).toBe(want);
  });
});

describe('reps-only changes', () => {
  it('a bodyweight lift reads in reps, never 0 kg', () => {
    const l = lifts({ sessions: [6, 7, 8, 9].map((r, i) => session(addDays(M(i), 1), 0, r, {}, 'bodyweight')) })[0];
    if (l === undefined) throw new Error('no lift');
    expect(l).toMatchObject({ metric: 'reps', trend: 'up', change: { value: 3 } });
    expect(trainingLiftLine(l, 8)).toBe('Up 3 reps in 4 weeks');
    const one = { ...l, change: { value: 1, in: 'value' as const } };
    expect(trainingLiftLine(one, 8)).toBe('Up 1 rep in 4 weeks');
  });

  it('a weight goal held at one weight for more reps is up in reps', () => {
    const goal: LiftTarget = { id: 'g', exerciseId: 'bench', exerciseName: 'Bench', kind: 'weight_reps', load: { value: 100, unit: 'kg', convention: 'total' }, reps: 5, setAtUtc: '2026-10-01T00:00:00.000Z', setOnDate: '2026-10-01', was: null, setBy: 'ben' };
    expect(lifts({ sessions: weekly([[80, 5], [80, 6], [80, 8]]), goals: [goal] })[0]).toMatchObject({ metric: 'load', trend: 'up', change: { value: 3, in: 'reps' } });
  });
});

describe('the lifts the coach may picture', () => {
  const three = { lifts: ['bench', 'squat', 'row'].map((exerciseId) => ({ exerciseId, name: exerciseId })) };
  const UP = [[80, 5], [82.5, 5], [85, 5], [87.5, 5]] as const;
  const MORE = [[80, 5], [85, 5], [90, 5], [95, 5]] as const;
  it('falling before stuck; one that’s going well isn’t offered beside them', () => {
    const f = lifts({ ...three, sessions: [...weekly([[80, 5], [80, 5], [80, 5], [80, 5]], 'bench'), ...weekly([[90, 5], [85, 5], [84, 5], [82.5, 5]], 'squat'), ...weekly(UP, 'row')] });
    expect(liftCandidates(f)).toEqual([{ exerciseId: 'squat', why: 'falling' }, { exerciseId: 'bench', why: 'stuck' }]);
  });
  it('nothing wrong: only the standout; too few sessions: none', () => {
    expect(liftCandidates(lifts({ ...three, sessions: [...weekly(UP, 'bench'), ...weekly(MORE, 'squat')] }))).toEqual([{ exerciseId: 'squat', why: 'standout' }]);
    expect(liftCandidates(lifts({ ...three, sessions: weekly([[90, 5], [80, 5], [80, 5]]) }))).toEqual([]);
  });
  it('Easier and deload workouts never make a lift a candidate', () => {
    const light = [4, 5].flatMap((i) => [session(addDays(M(i), 1), 50, 5, { deload: true }), session(addDays(M(i), 3), 50, 5, { effort: 'easier' })]);
    expect(liftCandidates(lifts({ sessions: [...weekly(UP), ...light] }))).toEqual([{ exerciseId: 'bench', why: 'standout' }]);
  });
  it('behind a goal Ben set; a plan’s own path alone doesn’t offer one', () => {
    const goal: LiftTarget = { id: 'g', exerciseId: 'bench', exerciseName: 'Bench', kind: 'one_rm', load: { value: 200, unit: 'kg', convention: 'total' }, reps: 1, byDate: '2027-01-10', setAtUtc: '2026-10-01T00:00:00.000Z', setOnDate: '2026-10-01', was: null, setBy: 'ben' };
    expect(liftCandidates(lifts({ sessions: weekly(UP), goals: [goal] }))).toEqual([{ exerciseId: 'bench', why: 'behind_goal' }]);
    expect(liftCandidates(lifts({ sessions: weekly(UP), paths: new Map([['bench', Array.from({ length: 8 }, () => 200)]]) }))).toEqual([{ exerciseId: 'bench', why: 'standout' }]);
  });
});

describe('older history', () => {
  const now = weekly([[80, 5], [82.5, 5], [85, 5], [87.5, 5]]);
  const today = addDays(M(7), 6);
  const past = (older: ReviewSession[]) => liftsPast({ today, from: M(0), sessions: [...older, ...now], lifts: lifts({ sessions: now }), goals: [], info: () => null, unit: 'kg' });
  it('best ever and the times that were logged; the rest is left out', () => {
    const p = past([session(addDays(today, -370), 100, 5), session(addDays(today, -365), 60, 5, { deload: true }), session(addDays(today, -180), 70, 5)])[0];
    expect(p?.best.date).toBe(addDays(today, -370));
    expect(p?.ago.map((a) => [a.months, a.date])).toEqual([[6, addDays(today, -180)], [12, addDays(today, -370)]]);
  });
  it('nothing older: the best is this period’s and no times are given', () => {
    expect(past([])).toEqual([{ exerciseId: 'bench', best: { value: est(87.5, 5), date: addDays(M(3), 1) }, ago: [] }]);
  });
});
