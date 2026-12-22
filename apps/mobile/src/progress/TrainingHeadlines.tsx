import { useState } from 'react';
import { View } from 'react-native';

import { LOW_CORAL, lineFalls, type DateRange, type TrainingCompare, type TrainingHeadlinesView, type TrainingMetricHeadline } from '@fizz/domain';

import { useTheme, type ColorToken } from '../theme';
import { AppText, Icon } from '../ui';
import { CompareRow, PeriodLegend } from './compare-ui';
import { Segmented } from './components';
import { TrainingMiniChart } from './training-headline-chart';

/**
 * (7 Dec redesign, progress-visuals-7dec.md §5, "average headline, ONE chart, compare") Metric chips (Sessions |
 * Time | Sets, default Sessions) switching a single shared chart, per spec — not three permanent charts: Ben found
 * two side-by-side mini charts "messy, not distinguishable" (8 Dec), which was this component showing Sessions and
 * Time as parallel cards instead of the spec'd single-chart switcher. One card now: chips, the selected metric's
 * 28pt headline, its change line (arrow + number, never colour-only), then the one mini chart; the dashed
 * plan/aim target line draws only under the Sessions chip (§5's "Chart." paragraph: "Sessions chart only"). Compare
 * is a secondary action (a sheet, "Prior period" or "None"). Decreases read in the same red as "low" elsewhere
 * (`#E8857E`), not amber — a deliberate deviation from the original "never red" draft noted to Ben.
 */

const METRIC_CHIPS = [
  { key: 'sessions' as const, label: 'Sessions' },
  { key: 'time' as const, label: 'Time' },
  { key: 'sets' as const, label: 'Sets' },
];
type MetricKey = (typeof METRIC_CHIPS)[number]['key'];

function ChangeLine({ change, falls }: { change: TrainingMetricHeadline['change']; /** The line under it falls: never drawn as a gain. */ falls: boolean }) {
  const theme = useTheme();
  if (change === null) return null;
  const color: ColorToken | typeof LOW_CORAL = change.tone === 'up' ? (falls ? 'text.primary' : 'status.done') : change.tone === 'down' ? LOW_CORAL : 'text.secondary';
  const arrow = change.tone === 'up' && !falls ? 'arrow.up' : change.tone === 'down' ? 'arrow.down' : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {arrow !== null ? <Icon name={arrow} size={13} color={color as ColorToken} /> : null}
      <AppText variant="callout" numeric style={{ color: typeof color === 'string' && color.startsWith('#') ? color : theme.colors[color as ColorToken] }}>
        {change.text}
      </AppText>
    </View>
  );
}

const METRIC_FORMAT: Record<MetricKey, 'number' | 'duration'> = { sessions: 'number', time: 'duration', sets: 'number' };

export interface TrainingComparison {
  on: boolean;
  toggle: () => void;
  names: { now: string; previous: string };
}

/** One metric at a time: its figure, its change, this period's line and (22 Dec) the one before's, dotted on the same axes. */
export function TrainingHeadlines({ headlines, lines, full, compare }: { headlines: TrainingHeadlinesView; lines: TrainingCompare | null; full: DateRange; compare: TrainingComparison }) {
  const theme = useTheme();
  const [metric, setMetric] = useState<MetricKey>('sessions');
  const current: TrainingMetricHeadline = headlines[metric];
  const falls = lineFalls(current.series.map((p) => p.value));
  const before = lines?.[metric].previous ?? null;
  const previous = compare.on ? before : null;
  const [value, unit] = splitHeadline(current.headline);
  const words = `${current.words}${previous === null ? '' : ` Dotted, ${compare.names.previous}.`}`;
  return (
    <View style={{ gap: theme.space['3'] }}>
      <Segmented options={METRIC_CHIPS} selected={metric} onSelect={setMetric} label="Metric" />
      <View style={{ gap: theme.space['1'] }}>
        <AppText variant="callout" color="text.secondary" numeric accessibilityLabel={current.words}>
          <AppText variant="title2" numeric style={{ fontWeight: '500' }}>
            {value}
          </AppText>
          {unit === '' ? '' : ` ${unit}`}
        </AppText>
        {compare.on ? <ChangeLine change={current.change} falls={falls} /> : null}
        <TrainingMiniChart points={current.series} format={METRIC_FORMAT[metric]} words={words} target={metric === 'sessions' ? (headlines.sessionsTarget?.value ?? null) : null} previous={previous} full={full} falls={falls} />
        {metric === 'sessions' && headlines.sessionsTarget !== null ? (
          <AppText variant="callout" color="text.secondary" numeric>
            {headlines.sessionsTarget.label}
          </AppText>
        ) : null}
        <PeriodLegend now={compare.names.now} previous={previous === null ? null : compare.names.previous} />
      </View>
      <CompareRow on={compare.on} name={lines !== null && before === null ? null : compare.names.previous} onToggle={compare.toggle} />
    </View>
  );
}

/** `4.6 sessions a week` → the figure, then its words; `3 h 20 a week` keeps the whole time together. */
function splitHeadline(text: string): [string, string] {
  const m = /^([\d.,]+(?:\s?h(?:\s\d+)?|\s?min)?)\s+(.*)$/.exec(text.replace(/\u00a0/g, ' '));
  return m === null ? [text, ''] : [m[1] ?? text, m[2] ?? ''];
}
