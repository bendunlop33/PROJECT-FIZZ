import type { ReviewFact } from '@fizz/schemas';
import { describe, expect, it } from 'vitest';

import { reviewInsight, weeklyInsightInput } from '../src';

const range = { min: 6, max: 10 };
const week = (biceps: number, extra: ReviewFact[] = []): ReviewFact[] => [{ kind: 'sessions_vs_plan', done: 3, planned: 4 }, { kind: 'group_sets', group: 'Biceps', sets: biceps, planned: 6, range }, ...extra];
const nameOf = (id: string) => (id === 'sq' ? 'Back Squat' : id === 'pu' ? 'Pull-up' : id);

describe('weekly insight from stored facts', () => {
  it('muscle low only after 2 weeks running and at week end; stalled lift shown', () => {
    const facts = week(4, [{ kind: 'stalled_lift', exerciseId: 'sq', sessions: 3 }]);
    const prev = [week(5)];
    const ended = reviewInsight(weeklyInsightInput({ facts, previous: prev, nameOf, weekEnded: true }), { endedAtWeek: null });
    expect(ended.findings.map((f) => f.kind)).toEqual(['lift_stalled', 'muscle_low']);
    expect(ended.findings[0]?.fact).toBe('Stalled 3 sessions');
    expect(ended.verdict).toBe('3 of 4 sessions. Back Squat stalled, Biceps low.');
    const mid = reviewInsight(weeklyInsightInput({ facts, previous: prev, nameOf, weekEnded: false }), { endedAtWeek: null });
    expect(mid.findings.map((f) => f.kind)).toEqual(['lift_stalled']);
    expect(mid.sub).toBe('So far');
    const first = reviewInsight(weeklyInsightInput({ facts, previous: [week(8)], nameOf, weekEnded: true }), { endedAtWeek: null });
    expect(first.findings.map((f) => f.kind)).toEqual(['lift_stalled']);
  });
  it('a pull-up trend reads BW × reps in Previous and Now', () => {
    const pt = (d: string, reps: number) => ({ sessionId: d, localDate: d, load: null, reps });
    const facts = week(7, [{ kind: 'lift_trend', exerciseId: 'pu', points: [pt('2026-12-01', 8), pt('2026-12-05', 10)], target: null, metric: 'reps' }]);
    const v = reviewInsight(weeklyInsightInput({ facts, previous: [], nameOf, weekEnded: true }), { endedAtWeek: null });
    expect(v.numbers.lifts[0]).toMatchObject({ name: 'Pull-up', previous: 'BW × 8', now: 'BW × 10', change: '+25%' });
  });
  it('nothing stood out keeps the count only', () => {
    const v = reviewInsight(weeklyInsightInput({ facts: week(8), previous: [], nameOf, weekEnded: true }), { endedAtWeek: null });
    expect(v.nothingStood).toBe(true);
    expect(v.verdict).toBe('3 of 4 sessions.');
  });
});
