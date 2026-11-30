import { describe, expect, it } from 'vitest';

import { pbWeeksCoachLine } from '@fizz/domain';
import { startFixture } from '@fizz/domain/testing';

import { buildCoachContext, DELOAD_WEEK_FACT, workoutView } from '../src/context';
import { COACH_INSTRUCTIONS } from '../src/turn';

/** Ben, 30 Nov: "why is this lighter?" in a deload week is answered from YOUR DATA; rule numbers stay out of replies. */
describe('a deload week is explained in YOUR DATA', () => {
  const base = { turnKind: 'workout' as const, session: null, gymName: null, painFlags: [], checkIn: null, memories: [], thread: [], catalogue: [] };

  it('the fact states the 90% share, a set fewer, the back-off and RPE 7', () => {
    expect(DELOAD_WEEK_FACT).toBe('deload week: loads at 90% of the last comparable top set, one fewer working set, a back-off set below the top, effort at RPE 7 or below');
  });

  it('a workout started in the deload week carries it; a normal one does not', () => {
    const s = startFixture().state;
    expect(workoutView(s, 'Main').deloadWeek).toBeUndefined();
    const d = { ...s, session: { ...s.session, deload: { planId: '00000000-0000-4000-8000-000000000001', week: 6, of: 6 } } };
    expect(workoutView(d, 'Main').deloadWeek).toBe(`Week 6 of 6: ${DELOAD_WEEK_FACT}`);
  });

  it('plan.inUse says it only when the weeks line says this week is a deload week', () => {
    const six = { effort: 'standard' as const, weeks: 6 as const };
    const inUse = (week: number) => ({ name: 'P', paused: null, weeks: pbWeeksCoachLine(six, { week, done: false, leadIn: false }) });
    const at = (week: number) => buildCoachContext({ ...base, plan: { today: '2026-11-30', inUse: inUse(week) } }).yourData.plan?.inUse;
    expect(at(6)?.weeks).toContain('this week is a deload week');
    expect(at(6)?.deloadWeek).toBe(DELOAD_WEEK_FACT);
    expect(at(3)?.deloadWeek).toBeUndefined();
    expect(at(3)?.weeks).not.toContain('this week is a deload week');
  });

  it('the instructions ban rule codes and rule numbers', () => {
    expect(COACH_INSTRUCTIONS).toMatch(/never quote rule codes or numbers \(SF2, “rule 10”\)/);
  });
});
