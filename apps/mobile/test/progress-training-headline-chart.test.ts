import { describe, expect, it } from 'vitest';

import { guessLabelWidth, measuredLabelBox, thinLabelsByWidth } from '../src/progress/chart-layout';
import { axisLabel, axisTicks, dateLabel, nearestPointIndex, trendLayout } from '../src/progress/trend-layout';

/**
 * `TrainingMiniChart` (device fix, 9 Dec: Ben's screenshot showed "19..." clipped x labels and no
 * way to see exact values). The chart's own geometry comes from the pure `trendLayout`/`axisTicks`
 * and `chart-layout`'s width-based thinning — the same functions `ActivityLine` and
 * `ExerciseLineChart` already use through `XLabels` — so these are geometry-level tests, not a
 * render test (no RTL/gesture harness exists in this codebase yet for Progress charts).
 */

describe('TrainingMiniChart x-axis labels never truncate at narrow widths (bug 1)', () => {
  it('a label is only ever shown in full: thinning drops whole labels, it never shortens one', () => {
    // Ben's screenshot: a ~month-wide range at a phone card width, alternating short/long day numbers.
    const plot = { x: 2, width: 300 };
    const ticks = axisTicks('2026-10-05', '2026-11-30', plot);
    expect(ticks.length).toBeGreaterThan(0);
    for (const t of ticks) {
      // Every real tick label is "D Mon" (e.g. "19 Oct"), never a truncated prefix like "19" or "19…".
      expect(t.label).toMatch(/^\d{1,2} [A-Za-z]{3}$/);
    }
    const widths = ticks.map((t) => guessLabelWidth(t.label));
    const shown = thinLabelsByWidth(
      ticks.map((t) => t.x),
      widths,
      300,
    );
    // Every kept label's box is its full measured width — thinning never shrinks a label, only omits one.
    const boxes = shown.map((i) => measuredLabelBox(ticks[i]?.x ?? 0, widths[i] ?? 0, 300));
    boxes.forEach((b, k) => {
      expect(b.right - b.left).toBe(widths[shown[k] ?? 0]);
    });
    // No two shown labels overlap.
    for (let k = 1; k < boxes.length; k += 1) expect(boxes[k]?.left ?? 0).toBeGreaterThanOrEqual((boxes[k - 1]?.right ?? 0) + 8);
  });

  it('a narrow card width keeps fewer ticks rather than cramming or truncating them', () => {
    const wide = axisTicks('2026-10-05', '2026-11-30', { x: 2, width: 600 });
    const narrow = axisTicks('2026-10-05', '2026-11-30', { x: 2, width: 160 });
    expect(narrow.length).toBeLessThanOrEqual(wide.length);
    expect(narrow.length).toBeGreaterThan(0);
  });
});

describe('TrainingMiniChart selected-point readout (bug 2: no way to see exact values)', () => {
  const points = [
    { date: '2026-10-05', value: 3 },
    { date: '2026-10-19', value: 5 },
    { date: '2026-11-02', value: 2 },
  ];
  const layout = trendLayout({
    points: points.map((p) => ({ date: p.date, value: p.value, breakBefore: false })),
    from: points[0]?.date ?? '',
    to: points[points.length - 1]?.date ?? '',
    width: 300,
    height: 72,
    bars: false,
    format: 'number',
    axisWidth: 2,
    inset: 40,
    target: null,
  });

  it('a tap picks the nearest point by x, whatever format the metric uses', () => {
    expect(nearestPointIndex(layout.xs, layout.xs[0] ?? 0)).toBe(0);
    expect(nearestPointIndex(layout.xs, layout.xs[1] ?? 0)).toBe(1);
    expect(nearestPointIndex(layout.xs, layout.xs[2] ?? 0)).toBe(2);
  });

  it('the readout shown for a selected point is its real date and value, not a visual-only hint', () => {
    const i = 1;
    const p = points[i];
    if (p === undefined) throw new Error('fixture');
    const readout = `${dateLabel(p.date)} · ${axisLabel(p.value, 'number')}`;
    expect(readout).toBe('19 Oct · 5');
  });

  it('duration metrics (Time) read out minutes:seconds, the same axis format the chart uses', () => {
    expect(axisLabel(200, 'duration')).toBe('3:20');
  });
});

describe('TrainingMiniChart with a single point (device fix, 9 Dec: Week scope with one session so far)', () => {
  const base = { from: '2026-12-07', to: '2026-12-07', width: 300, height: 72, bars: false, format: 'number' as const, axisWidth: 2, inset: 40 };

  it('centres the one point and its x tick in the plot instead of pinning them to the left edge against the y labels', () => {
    const layout = trendLayout({ ...base, points: [{ date: '2026-12-07', value: 1, breakBefore: false }], target: 6 });
    const centre = layout.plot.x + layout.plot.width / 2;
    expect(layout.xs[0]).toBeCloseTo(centre);
    expect(layout.xTicks).toHaveLength(1);
    expect(layout.xTicks[0]?.x).toBeCloseTo(centre);
    // The point and its date label share the same x, so the label sits under the point, not off at the axis edge.
    expect(layout.xTicks[0]?.x).toBeCloseTo(layout.xs[0] ?? -1);
  });

  it('a plan target that happens to equal a round axis tick still produces one clean tick value, not a duplicate', () => {
    const layout = trendLayout({ ...base, points: [{ date: '2026-12-07', value: 1, breakBefore: false }], target: 6 });
    const sixes = layout.yTicks.filter((t) => t.label === '6');
    expect(sixes.length).toBeLessThanOrEqual(1);
    expect(layout.targetY).toBeDefined();
  });
});
