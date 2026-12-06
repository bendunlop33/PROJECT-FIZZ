import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { E1RM_SHEET_LINES } from '../src/progress/copy';
import { axisLabel, dateX, markerX, axisTicks, monthTicks, nearestPointIndex, niceTicks, trendLayout } from '../src/progress/trend-layout';

/**
 * The exercise `TrendChart`'s pure geometry (progress.md §7.1, design-system
 * §9.23): y ticks fit the data (not forced to zero) except for volume bars,
 * month ticks, gap breaks, the nearest point to a tap and marker positions;
 * plus the slice B static checks (no chart library, no animation, copy).
 */

const pts = (xs: [string, number, boolean?][]) => xs.map(([date, value, breakBefore]) => ({ date, value, breakBefore: breakBefore ?? false }));
const base = { from: '2026-04-09', to: '2026-10-08', width: 350, height: 220, bars: false, format: 'number' as const, axisWidth: 44, inset: 10 };

describe('trendLayout', () => {
  it('fits the y range to the data with round ticks, and breaks the line at gaps (check 33)', () => {
    const l = trendLayout({ ...base, points: pts([['2026-04-10', 115], ['2026-05-01', 118], ['2026-06-01', 120, true], ['2026-07-01', 126.5]]) });
    expect(l.segments).toEqual([[0, 1], [2, 3]]);
    const labels = l.yTicks.map((t) => Number(t.label));
    expect(Math.min(...labels)).toBeGreaterThan(100); // not forced to 0
    expect(labels.length).toBeGreaterThanOrEqual(3);
    expect(labels.length).toBeLessThanOrEqual(5);
    // Higher values sit higher (smaller y), inside the plot.
    expect(l.ys[3]).toBeLessThan(l.ys[0] ?? 0);
    for (const y of l.ys) expect(y).toBeGreaterThanOrEqual(l.plot.y - 1e-6);
    for (const x of l.xs) expect(x).toBeLessThanOrEqual(l.plot.x + l.plot.width + 1e-6);
  });

  it('volume bars start at 0, one per session', () => {
    const l = trendLayout({ ...base, bars: true, points: pts([['2026-05-01', 4000], ['2026-06-01', 4500]]) });
    expect(l.yTicks[0]?.label).toBe('0');
    expect(l.bars).toHaveLength(2);
    expect((l.bars[0]?.y ?? 0) + (l.bars[0]?.height ?? 0)).toBeCloseTo(l.plot.y + l.plot.height);
    expect(l.yTicks.map((t) => t.label)).toContain('2,000');
  });

  it('a single value or a flat line still gets a usable range', () => {
    const l = trendLayout({ ...base, points: pts([['2026-05-01', 100]]) });
    expect(l.yTicks.length).toBeGreaterThan(0);
    expect(Number.isFinite(l.ys[0])).toBe(true);
  });

  it('holds format as m:ss', () => {
    expect(axisLabel(90, 'duration')).toBe('1:30');
    expect(axisLabel(12345, 'number')).toBe('12,345');
    expect(axisLabel(102.5, 'number')).toBe('102.5');
  });

  it('nice ticks use 1, 2, 2.5 or 5 steps', () => {
    expect(niceTicks(112, 128, 4)).toEqual([115, 120, 125]);
    expect(niceTicks(0, 10, 4)).toEqual([0, 5, 10]);
  });
});

describe('ticks, hit testing and markers', () => {
  const plot = { x: 44, width: 296 };

  it('month ticks fall on the first of each month; long ranges thin to quarters or years, January carries the year', () => {
    expect(monthTicks('2026-04-09', '2026-10-08', plot).map((t) => t.label)).toEqual(['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
    const long = monthTicks('2019-02-03', '2026-10-08', plot).map((t) => t.label);
    expect(long.every((l) => /^\d{4}$/.test(l))).toBe(true);
    const twoYears = monthTicks('2024-10-09', '2026-10-08', plot).map((t) => t.label);
    expect(twoYears).toContain('2025');
  });

  it('the nearest point by date wins; nothing with no points', () => {
    expect(nearestPointIndex([50, 100, 200], 140)).toBe(1);
    expect(nearestPointIndex([50, 100, 200], 160)).toBe(2);
    expect(nearestPointIndex([], 10)).toBe(-1);
  });

  it('a gap marker sits midway between its two sessions; others on their date', () => {
    const mid = markerX({ date: '2026-07-29', from: '2026-07-05' }, '2026-04-09', '2026-10-08', plot);
    expect(mid).toBeCloseTo(dateX('2026-07-17', '2026-04-09', '2026-10-08', plot));
    expect(markerX({ date: '2026-07-29', from: null }, '2026-04-09', '2026-10-08', plot)).toBeCloseTo(dateX('2026-07-29', '2026-04-09', '2026-10-08', plot));
  });
});

describe('slice B static checks', () => {
  const SRC = join(import.meta.dirname, '../src');
  const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

  it('check 40: no chart library; the charts draw with Skia and nothing animates', () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as { dependencies?: Record<string, string> };
    const deps = Object.keys(pkg.dependencies ?? {});
    expect(deps.filter((d) => /chart|victory|svg-charts|gifted|recharts|d3/i.test(d))).toEqual([]);
    for (const f of ['progress/TrendCanvas.tsx', 'progress/trend-chart.tsx', 'screens/progress/ExerciseDetailScreen.tsx', 'screens/progress/ExercisesTab.tsx', 'progress/exercise-line-chart.tsx']) {
      const src = read(f);
      expect(src).not.toMatch(/react-native-reanimated|Animated\.|useSharedValue|withTiming|LayoutAnimation/);
    }
  });

  it('check 23: no score, ring, percentage, streak, recovery, readiness or fatigue words on the new screens and sheet', () => {
    const text = [E1RM_SHEET_LINES.join(' '), read('screens/progress/ExerciseDetailScreen.tsx'), read('screens/progress/ExercisesTab.tsx')].join(' ');
    expect(text).not.toMatch(/recovery|readiness|fatigue|streak|\bscore\b/i);
    expect(E1RM_SHEET_LINES.join(' ')).toMatch(/estimate/);
  });
});

describe('axisTicks by range (Ben, 7 Dec: a fuller x axis)', () => {
  const plot = { x: 44, width: 296 };
  const labels = (from: string, to: string) => axisTicks(from, to, plot).map((t) => t.label);

  it('a week of sessions labels days', () => {
    const l = labels('2026-10-05', '2026-10-11');
    expect(l.length).toBeGreaterThanOrEqual(4);
    expect(l[0]).toBe('5 Oct');
  });
  it('4 weeks and 3 months label Mondays, at least 4, never crowded', () => {
    for (const [from, to] of [['2026-09-14', '2026-10-11'], ['2026-07-13', '2026-10-11']] as const) {
      const t = axisTicks(from, to, plot);
      expect(t.length).toBeGreaterThanOrEqual(4);
      expect(t.length).toBeLessThanOrEqual(6);
      expect(t.every((x) => /^\d{1,2} [A-Z][a-z]{2}$/.test(x.label))).toBe(true);
    }
    expect(labels('2026-09-14', '2026-10-11')).toEqual(['14 Sep', '21 Sep', '28 Sep', '5 Oct']);
  });
  it('a year labels months, several years labels years or half-years', () => {
    const year = labels('2025-10-09', '2026-10-08');
    expect(year.length).toBeGreaterThanOrEqual(4);
    expect(year.every((l) => /^[A-Z][a-z]{2}$|^\d{4}$/.test(l))).toBe(true);
    expect(labels('2019-02-03', '2026-10-08').length).toBeGreaterThanOrEqual(4);
  });
  it('ticks stay inside the plot and are the same for any grouping of the same range', () => {
    const t = axisTicks('2026-07-13', '2026-10-11', plot);
    expect(t.every((x) => x.x >= plot.x && x.x <= plot.x + plot.width)).toBe(true);
    expect(trendLayout({ points: [], from: '2026-07-13', to: '2026-10-11', width: 340, height: 200, bars: false, format: 'number', axisWidth: 44, inset: 10 }).xTicks.length).toBeGreaterThanOrEqual(4);
  });
});
