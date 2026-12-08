import { View } from 'react-native';

import type { TrainingSeriesPoint } from '@fizz/domain';

import { useTheme } from '../theme';
import { AppText } from '../ui';
import { loadTrendCanvas } from './load-charts';
import { trendLayout } from './trend-layout';

/**
 * (7 Dec redesign, docs/design/progress-visuals-7dec.md §5) Training's small Sessions/Time charts: a green line,
 * y-axis labels on the right (unlike the exercise `TrendChart`'s left axis) with a faint tick rising from each
 * gridline (§2's polish item). Read only: no scrubber here (a parallel slice adds press-and-drag, §2).
 */
const HEIGHT = 72;
const TICK = 4;

export function TrainingMiniChart({ points, format, words }: { points: readonly TrainingSeriesPoint[]; format: 'number' | 'duration'; words: string }) {
  const theme = useTheme();
  const canvas = loadTrendCanvas();
  if (points.length === 0) return null;
  const from = points[0]?.date ?? '';
  const to = points[points.length - 1]?.date ?? from;
  // Axis room sits on the right; `axisWidth` (the geometry's left inset) stays 0, `inset` reserves the right edge.
  const layout = trendLayout({ points: points.map((p) => ({ date: p.date, value: p.value, breakBefore: false })), from, to, width: 260, height: HEIGHT, bars: false, format, axisWidth: 2, inset: 40 });
  return (
    <View accessible accessibilityLabel={words} accessibilityElementsHidden={false} style={{ height: HEIGHT }}>
      {canvas.ok ? (
        <canvas.value
          layout={layout}
          width={260}
          height={HEIGHT}
          bars={false}
          hollow={points.map(() => false)}
          selected={null}
          lineWidth={2.5}
          pointSize={5}
          pointSelectedSize={7}
          gridWidth={1}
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
  );
}
