import { describe, expect, it } from 'vitest';

import { reviewSetText, topLoadText } from '../src';

describe('bodyweight lifts in the block review and Lifts list (7 Dec)', () => {
  it('pull-up with no added load reads BW × 8, never 0 × 8', () => {
    expect(reviewSetText(0, 8, 'bodyweight_plus')).toBe('BW × 8');
    expect(reviewSetText(0, 8)).toBe('BW × 8');
  });
  it('added load, assisted and loaded lifts', () => {
    expect(reviewSetText(10, 6, 'bodyweight_plus')).toBe('BW +10 × 6');
    expect(reviewSetText(30, 8, 'assisted')).toBe('Assist 30 × 8');
    expect(reviewSetText(102.5, 5)).toBe('102.5 × 5');
  });
  it('top-set column never reads 0 kg', () => {
    expect(topLoadText({ kind: 'bodyweight_plus', value: 0 })).toBe('BW');
    expect(topLoadText({ kind: 'bodyweight_plus', value: 10 })).toBe('BW +10');
    expect(topLoadText({ kind: 'assisted', value: 20 })).toBe('BW -20');
    expect(topLoadText({ kind: 'load', value: 100 })).toBe('100');
  });
});
