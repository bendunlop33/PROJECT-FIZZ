import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { repsDraftWith, repsSteps, type RepsDraft } from '../src/workout/reps-draft';
import { statStripStacked } from '../src/workout/screen-rules';

/**
 * Screen rules that outlived the Workout overview (retired 22 Oct, Ben): the
 * stat strip's stacking (Progress, Summary) and the reps sheet's steppers (the set-shape controls).
 */
const SRC = join(__dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

describe('the stat strip (Progress, Summary)', () => {
  it('stacks at AX, or once a value wrapped at this width and text size (sticky until either changes)', () => {
    expect(statStripStacked({ ax: true, width: 390, fontScale: 1.65, wrappedAt: null })).toBe(true);
    expect(statStripStacked({ ax: false, width: 390, fontScale: 1.235, wrappedAt: null })).toBe(false);
    const wrap = { width: 390, fontScale: 1.235 };
    expect(statStripStacked({ ax: false, width: 390, fontScale: 1.235, wrappedAt: wrap })).toBe(true);
    expect(statStripStacked({ ax: false, width: 390, fontScale: 1, wrappedAt: wrap })).toBe(false);
    expect(statStripStacked({ ax: false, width: 430, fontScale: 1.235, wrappedAt: wrap })).toBe(false);
    expect(read('ui/overview.tsx')).toContain('statStripStacked({ ax, width, fontScale, wrappedAt })');
  });
});

describe('the reps sheet’s steppers (set-shape controls)', () => {
  it('Range ↔ Exact; steps stay within 1–50 and To ≥ From', () => {
    const d: RepsDraft = { kind: 'reps', exact: false, min: 8, max: 10 };
    expect(repsSteps({ kind: 'reps', exact: false, min: 1, max: 1 }).from?.down).toMatchObject({ enabled: false });
    expect(repsSteps({ kind: 'reps', exact: false, min: 8, max: 8 }).to?.down).toMatchObject({ enabled: false });
    expect(repsSteps({ kind: 'reps', exact: true, min: 50, max: 50 }).from?.up).toMatchObject({ enabled: false, reason: 'Max 50' });
    expect(repsDraftWith(repsDraftWith(d, 'from', 6), 'to', 8)).toEqual({ kind: 'reps', exact: false, min: 6, max: 8 });
    const exact = repsDraftWith(d, 'exact');
    expect(exact).toEqual({ kind: 'reps', exact: true, min: 8, max: 8 });
    expect(repsDraftWith(exact, 'range')).toEqual({ kind: 'reps', exact: false, min: 8, max: 10 });
    expect(repsDraftWith(d, 'from', 99)).toMatchObject({ min: 50, max: 50 });
    expect(repsDraftWith(d, 'to', 2)).toMatchObject({ min: 8, max: 8 });
  });
  it('work time: ±5 s within 0:05–10:00', () => {
    expect(repsSteps({ kind: 'time', seconds: 5 }).time?.down).toMatchObject({ enabled: false });
    expect(repsSteps({ kind: 'time', seconds: 600 }).time?.up).toMatchObject({ enabled: false });
    expect(repsDraftWith({ kind: 'time', seconds: 45 }, 'time', 2)).toEqual({ kind: 'time', seconds: 5 });
  });
});
