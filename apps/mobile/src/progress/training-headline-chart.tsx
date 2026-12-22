import { useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';

import type { DateRange, TrainingSeriesPoint } from '@fizz/domain';

import { haptic } from '../device/haptics';
import { useTheme } from '../theme';
import { AppText } from '../ui';
import { XLabels } from './components';
import { loadTrendCanvas } from './load-charts';
import { axisLabel, dateLabel, nearestPointIndex, trendLayout } from './trend-layout';

/**
 * (7 Dec redesign, docs/design/progress-visuals-7dec.md §5) Training's small Sessions/Time charts: a green line,
 * y-axis labels on the right (unlike the exercise `TrendChart`'s left axis) with a faint tick rising from each
 * gridline (§2's polish item), and x-axis date ticks underneath (§2: "a label never floats without a tick"; every
 * chart shares this rule) — missing from the first cut, which is what read as "no axis" (Ben, 8 Dec). The width is
 * measured from the card (`onLayout`), not fixed, so the plot uses the real screen width instead of a cramped 260pt.
 *
 * (Device fix, 9 Dec: Ben's screenshot showed clipped x labels, "19...", and no way to see exact values.) X labels
 * now go through the shared `XLabels` (used by `ActivityLine` and `ExerciseLineChart`): thinned by their measured
 * widths instead of a fixed 48pt box, so none truncate. Tapping the chart selects the nearest point and shows its
 * date and value, the same tap-to-select pattern as `TrendChart`/`ExerciseLineChart` (design pass 6.3) rather than
 * the fuller press-and-drag scrubber in progress-visuals-7dec.md §2, which no chart in this codebase implements yet.
 * A single point (Week scope with one session so far) now centres in the plot instead of pinning to the left
 * edge, which is what read as jumbled text crowded against the axis.
 */
const HEIGHT = 112;
const TICK = 4;

export function TrainingMiniChart({ points, format, words, target = null, previous = null, full = null, falls = false }: { points: readonly TrainingSeriesPoint[]; format: 'number' | 'duration'; words: string; target?: number | null; /** (22 Dec) The period before, dotted, over this one's whole dates (`full`). */ previous?: readonly { x: number; value: number }[] | null; full?: DateRange | null; /** Drawn neutral, not green. */ falls?: boolean }) {
  const theme = useTheme();
  const line = theme.colors[falls ? 'text.primary' : 'status.done'];
  const canvas = loadTrendCanvas();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  if (points.length === 0) return null;
  const own = previous === null ? null : full;
  const from = own?.from ?? points[0]?.date ?? '';
  const to = own?.to ?? points[points.length - 1]?.date ?? from;
  // Axis room sits on the right; `axisWidth` (the geometry's left inset) stays 0, `inset` reserves the right edge.
  const layout = trendLayout({ points: points.map((p) => ({ date: p.date, value: p.value, breakBefore: false })), from, to, width, height: HEIGHT, bars: false, format, axisWidth: 2, inset: 40, target, previous });
  const selectedIndex = selected !== null && selected < points.length ? selected : null;
  const selectedPoint = selectedIndex === null ? null : points[selectedIndex];
  const readout = selectedPoint === undefined || selectedPoint === null ? null : `${dateLabel(selectedPoint.date)} · ${axisLabel(selectedPoint.value, format)}`;
  const pick = (e: GestureResponderEvent): number => nearestPointIndex(layout.xs, e.nativeEvent.locationX);
  return (
    <View
      accessible
      accessibilityLabel={readout === null ? words : `${words} ${readout}`}
      accessibilityElementsHidden={false}
      onLayout={(e) => {
        setWidth(Math.floor(e.nativeEvent.layout.width));
      }}
    >
      {/* The selected point's exact date and value (device fix, 9 Dec: there was no way to read an exact value). */}
      <View style={{ height: 18 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {readout !== null ? (
          <AppText variant="label" numeric color="text.primary" numberOfLines={1}>
            {readout}
          </AppText>
        ) : null}
      </View>
      <View style={{ height: HEIGHT }}>
        {width > 0 && canvas.ok ? (
          <canvas.value
            layout={layout}
            width={width}
            height={HEIGHT}
            bars={false}
            hollow={points.map(() => false)}
            selected={selectedIndex}
            lineWidth={2.5}
            pointSize={5}
            pointSelectedSize={7}
            gridWidth={1}
            previousColor={previous === null ? null : theme.colors['text.secondary']}
            targetColor={target === null ? null : theme.colors['text.secondary']}
            colors={{ line, point: line, selected: line, grid: theme.colors['chart.grid'], bar: line, surface: theme.colors['bg.canvas'] }}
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
        {/* Tap to select the nearest point (same gesture as `TrendChart`/`ExerciseLineChart`): a scroll never selects. */}
        <Pressable
          accessible={false}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
          onPress={(e) => {
            const i = pick(e);
            if (i < 0) return;
            haptic('step');
            setSelected((cur) => (cur === i ? null : i));
          }}
        />
      </View>
      {/* The x-axis (§2): a faint tick at each real week/month start, every tick kept even where its label is thinned out (§2: "ticks sit at real date boundaries"). */}
      <View style={{ height: 6 }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {layout.xTicks.map((t) => (
          <View key={`${t.label}${String(Math.round(t.x))}`} style={{ position: 'absolute', left: t.x - 0.5, width: 1, height: 6, backgroundColor: theme.colors['border.divider'], opacity: 0.7 }} />
        ))}
      </View>
      {/* The x-axis labels (§2: "a label never floats without a tick"), thinned by measured width so none truncate (device fix, 9 Dec). */}
      <XLabels labels={layout.xTicks.map((t) => ({ key: `${t.label}${String(Math.round(t.x))}`, x: t.x, text: t.label }))} width={width} />
    </View>
  );
}
