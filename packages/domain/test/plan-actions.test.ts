import { describe, expect, it } from 'vitest';

import { muscleActionTitle, planActionsView, type PlanActionsInput } from '../src';

const flag = (group: 'Biceps' | 'Calves' | 'Chest', status: 'below' | 'above', direct: number) => ({ group, status, direct, range: { min: 6, max: 10, why: 'goal' as const } });

const base: PlanActionsInput = { running: true, blockDone: false, changes: null, muscles: null, deload: null, stalled: null, dismissed: {} };

describe('planActionsView (Today plan rows, 7 Dec)', () => {
  it('shows every row with no cap, in order', () => {
    const rows = planActionsView({
      ...base,
      blockDone: true,
      changes: { count: 3, text: '3 changes · next week', key: 'c1' },
      muscles: { flags: [flag('Biceps', 'below', 4)], key: 'm1', canRebalance: true },
      deload: { week: 6, date: '14 Dec', planId: 'p' },
      stalled: { names: ['Bench Press', 'Back Squat'] },
    });
    expect(rows.map((r) => r.key)).toEqual(['block_done', 'changes', 'muscles', 'deload', 'stalled']);
    expect(rows[2]?.title).toBe('Biceps low');
    expect(rows[2]?.verb).toBe('Rebalance');
    expect(rows[4]?.title).toBe('2 lifts stalled');
    expect(rows[0]?.sheet).toBeNull();
    expect(rows[1]?.sheet?.secondary).toBe('Close');
  });
  it('shows nothing without a running plan, or when nothing applies', () => {
    expect(planActionsView({ ...base, running: false, blockDone: true, stalled: { names: ['Bench'] } })).toEqual([]);
    expect(planActionsView(base)).toEqual([]);
  });
  it('reads View when Rebalance cannot run, and names low and high muscles', () => {
    const r = planActionsView({ ...base, muscles: { flags: [flag('Biceps', 'below', 4), flag('Calves', 'below', 2), flag('Chest', 'above', 22)], key: 'm', canRebalance: false } });
    expect(r[0]?.verb).toBe('View');
    expect(r[0]?.title).toBe('Biceps, Calves low · Chest high');
    expect(muscleActionTitle([])).toBeNull();
  });
  it('a dismissed row stays hidden until its key changes', () => {
    const input: PlanActionsInput = { ...base, muscles: { flags: [flag('Biceps', 'below', 4)], key: 'm1', canRebalance: true } };
    expect(planActionsView({ ...input, dismissed: { muscles: 'm1' } })).toEqual([]);
    expect(planActionsView({ ...input, dismissed: { muscles: 'm0' } })).toHaveLength(1);
  });
  it('singular wording', () => {
    const r = planActionsView({ ...base, stalled: { names: ['Bench Press'] }, changes: { count: 1, text: '1 change · next week', key: 'k' } });
    expect(r.map((x) => x.title)).toEqual(['1 change · next week', '1 lift stalled']);
  });
});
