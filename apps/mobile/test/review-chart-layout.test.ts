import { describe, expect, it } from 'vitest';

import { trendLayout } from '../src/progress/trend-layout';
import { reviewChartLayout, sparkLayout } from '../src/reviews/ui/review-chart-layout';

const lift = { slots: 6, series: [95, 98, 100, null, null, null], path: null, likely: null, goal: null };

describe('the Training review’s lift chart', () => {
  it('the goal and likely range share the lift’s own scale; now is its newest week', () => {
    const c = reviewChartLayout({ ...lift, goal: 105, likely: { low: 103, high: 107 } }, 300);
    expect(c.wedge).toHaveLength(3);
    const [now, high, low] = c.wedge ?? [];
    expect(now?.x).toBe(c.nowX);
    expect(high?.x).toBe(296);
    // Higher on the chart is a smaller y: 107 over the goal's 105 over 103 over today's 100.
    expect(high?.y).toBeLessThan(c.goalY ?? 0);
    expect(c.goalY).toBeLessThan(low?.y ?? 0);
    expect(low?.y).toBeLessThan(now?.y ?? 0);
    expect(c.lines.filter((l) => l.dotted)).toHaveLength(1);
  });

  it('no goal, no range: only what was lifted; one week is a dot, none is empty', () => {
    const c = reviewChartLayout(lift, 300);
    expect(c.goalY).toBeNull();
    expect(c.planY).toBeNull();
    expect(c.wedge).toBeNull();
    expect(c.lines).toHaveLength(1);
    const one = reviewChartLayout({ ...lift, series: [null, 90, null, null, null, null] }, 300);
    expect(one.lines).toHaveLength(0);
    expect(one.dots).toHaveLength(1);
    const none = reviewChartLayout({ ...lift, series: [null, null] }, 300);
    expect([none.lines, none.dots, none.nowX]).toEqual([[], [], null]);
  });

  it('a row’s small line stays in its box; one workout is a dot, a flat line is centred', () => {
    const s = sparkLayout([{ x: 2, value: 80 }, { x: 9, value: 85 }]);
    for (const p of s.lines[0]?.pts ?? []) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(s.width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(s.height);
    }
    expect(sparkLayout([{ x: 1, value: 80 }]).dots).toHaveLength(1);
    expect(sparkLayout([{ x: 1, value: 80 }, { x: 2, value: 80 }]).lines[0]?.pts.map((p) => p.y)).toEqual([13, 13]);
  });
});

describe('the period before on the same axes', () => {
  const base = { points: [{ date: '2026-12-01', value: 100, breakBefore: false }, { date: '2026-12-15', value: 102, breakBefore: false }], from: '2026-12-01', to: '2026-12-31', width: 300, height: 200, bars: false, format: 'number' as const, axisWidth: 30, inset: 10 };

  it('widens the scale to hold both, and equal values sit at equal heights', () => {
    const alone = trendLayout(base);
    const both = trendLayout({ ...base, previous: [{ x: 0, value: 90 }, { x: 14 / 30, value: 100 }] });
    expect(alone.previousPts ?? []).toEqual([]);
    expect(both.previousPts).toHaveLength(2);
    expect(both.previousPts?.[1]?.y).toBeCloseTo(both.ys[0] ?? -1);
    expect(both.previousPts?.[1]?.x).toBeCloseTo(both.xs[1] ?? -1);
    const bottom = both.plot.y + both.plot.height;
    expect(both.previousPts?.[0]?.y).toBeLessThanOrEqual(bottom);
  });
});
