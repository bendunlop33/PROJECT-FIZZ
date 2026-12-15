import { describe, expect, it } from 'vitest';

import { buildPlanFromAnswers, pbAt6, pbWeekOneTop } from '../src/index';
import { BAR, HISTORY_OF, KIT_OF, NOW, answers } from './plan-builder-fixture';

/**
 * (9 Dec, Ben: "The review still gives this slightly unusual rule written change") Root cause of a next-block top set
 * reading *below* where a lift actually finished, with the lift not flagged stalled: the finishing top set's own reps
 * fell short of the next block's top-set reps (6, else 5 for Strength), so the 6-rep-equivalent estimate (Epley, D6)
 * reads lower than the kg lifted alone suggests. Not a display bug (`nextBlockRowText` renders a decrease exactly as
 * it renders an increase) and not a stall-hold bug (this lift isn't stalled): the formula itself, at the loads layer.
 */

describe('a rep-short finish reads a lower 6-rep estimate (D6), even though nothing is stale', () => {
  it('pbAt6: 107.5 kg for 5 reps (not 6) is a lower 6-rep-equivalent than 107.5 itself', () => {
    // Epley: e1RM(107.5, 5) = 107.5 * (1 + 5/30) = 125.42; /1.2 = 104.5; nearest 2.5 kg step down/near = 105.
    expect(pbAt6(BAR, 107.5, 5)).toBe(105);
    // At exactly 6 reps there is no such drop: the estimate is the weight itself.
    expect(pbAt6(BAR, 107.5, 6)).toBe(107.5);
  });

  it('pbWeekOneTop: the week-1 top set from that 6-rep estimate is 105, below the 107.5 he actually lifted', () => {
    const six = pbAt6(BAR, 107.5, 5);
    expect(six).not.toBeNull();
    expect(pbWeekOneTop(BAR, six as number, false)).toBe(105);
  });

  it('end to end: a main lift last recorded at 107.5 x 5 (a rep-short finish) starts its next block at 105, not 107.5', () => {
    const historyOf = (key: string) => (key === 'barbell-back-squat' ? { last: { value: 107.5, unit: 'kg' as const, reps: 5, atUtc: '2026-10-20T10:00:00Z' }, sessions: 6, skips: 0 } : HISTORY_OF(key));
    const a = answers();
    const plan = buildPlanFromAnswers({ answers: a, profileSplit: null, kitOf: KIT_OF, historyOf, nowMs: NOW });
    const all = plan.days.flatMap((d) => d.exercises);
    const squat = all.find((e) => e.key === 'barbell-back-squat');
    if (squat === undefined) throw new Error(`no squat; keys: ${all.map((e) => e.key).join(', ')}`);
    if (squat.main === null) throw new Error(`squat not main; role=${squat.role} ${JSON.stringify(squat)}`);
    expect(squat.main.top).toBe(105);
    expect(squat.main.reps).toBe(6);
    expect(squat.main.start?.from).toEqual({ kind: 'history', value: 107.5, unit: 'kg', reps: 5, atUtc: '2026-10-20T10:00:00Z' });
    // Confirms this is the rep-shortfall case, not a stale/estimated one (no "step lighter" applied on top of it).
    expect(squat.main.light).toBe(false);
  });
});
