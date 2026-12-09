import { useState } from 'react';
import { View } from 'react-native';

import type { TrainingSeriesPoint } from '@fizz/domain';

import { useTheme } from '../theme';
import { AppText } from '../ui';
import { loadTrendCanvas } from './load-charts';
import { trendLayout } from './trend-layout';

/**
 * (7 Dec redesign, docs/design/progress-visuals-7dec.md §5) Training's small Sessions/Time charts: a green line,
 * y-axis labels on the right (unlike the exercise `TrendChart`'s left axis) with a faint tick rising from each
 * gridline (§2's polish item), and x-axis date ticks underneath (§2: "a label never floats without a tick"; every
 * chart shares this rule) — missing from the first cut, which is what read as "no axis" (Ben, 8 Dec). The width is
 * measured from the card (`onLayout`), not fixed, so the plot uses the real screen width instead of a cramped 260pt.
 */
const HEIGHT = 72;
const X_AXIS_HEIGHT = 16;
const TICK = 4;

export function TrainingMiniChart({ points, format, words, target = null }: { points: readonly TrainingSeriesPoint[]; format: 'number' | 'duration'; words: string; target?: number | null }) {
  const theme = useTheme();
  const canvas = loadTrendCanvas();
  const [width, setWidth] = useState(0);
  if (points.length === 0) return null;
  const from = points[0]?.date ?? '';
  const to = points[points.length - 1]?.date ?? from;
  // Axis room sits on the right; `axisWidth` (the geometry's left inset) stays 0, `inset` reserves the right edge.
  const layout = trendLayout({ points: points.map((p) => ({ date: p.date, value: p.value, breakBefore: false })), from, to, width, height: HEIGHT, bars: false, format, axisWidth: 2, inset: 40, target });
  return (
    <View
      accessible
      accessibilityLabel={words}
      accessibilityElementsHidden={false}
      onLayout={(e) => {
        setWidth(Math.floor(e.nativeEvent.layout.width));
      }}
    >
      <View style={{ height: HEIGHT }}>
        {width > 0 && canvas.ok ? (
          <canvas.value
            layout={layout}
            width={width}
            height={HEIGHT}
            bars={false}
            hollow={points.map(() => false)}
            selected={null}
            lineWidth={2.5}
            pointSize={5}
            pointSelectedSize={7}
            gridWidth={1}
            targetColor={target === null ? null : theme.colors['text.secondary']}
            colors={{ line: theme.colors['status.done'], point: theme.colors['status.done'], selected: theme.colors['status.done'], grid: theme.colors['chart.grid'], bar: theme.colors['status.done'], surface: theme.colors['bg.canvas'] }}
          />
        ) : null}
        {layout.yTicks.map((t) => (
          <View key={t.label} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: layout.plot.x + layout.plot.width, top: t.y - 7 }}>
            {/* The faint tick rising from the gridline, then the label (§2: "y-axis labels get a 4pt tick on the right side"). */}
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: TICK, height: 1, backgroundColor: theme.colors['border.divider'], opacity: 0.7 }} />
              <AppText variant="label" numeric color="text.tertiary" style={{ marginLeft: 3 }}>
                {t.label}
              </AppText>
            </View>
          </View>
        ))}
      </View>
      {/* The x-axis (§2): a label under a faint 6pt tick at each real week/month start, same rule as the exercise chart. */}
      <View style={{ height: X_AXIS_HEIGHT }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {layout.xTicks.map((t) => (
          <View key={`${t.label}${String(Math.round(t.x))}`} style={{ position: 'absolute', left: t.x - 24, width: 48, alignItems: 'center' }}>
            <View style={{ width: 1, height: 6, backgroundColor: theme.colors['border.divider'], opacity: 0.7 }} />
            <AppText variant="label" color="text.tertiary" numeric numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {t.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}
