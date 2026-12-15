import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { TrainingHeadlinesView, TrainingMetricHeadline } from '@fizz/domain';

import { useTheme, type ColorToken } from '../theme';
import { AppText, Icon, TextButton } from '../ui';
import { BottomCard } from '../ui/sheet';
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
const LOW_RED = '#E8857E';

const METRIC_CHIPS = [
  { key: 'sessions' as const, label: 'Sessions' },
  { key: 'time' as const, label: 'Time' },
  { key: 'sets' as const, label: 'Sets' },
];
type MetricKey = (typeof METRIC_CHIPS)[number]['key'];

function ChangeLine({ change }: { change: TrainingMetricHeadline['change'] }) {
  const theme = useTheme();
  if (change === null) return null;
  const color: ColorToken | typeof LOW_RED = change.tone === 'up' ? 'status.done' : change.tone === 'down' ? LOW_RED : 'text.secondary';
  const arrow = change.tone === 'up' ? 'arrow.up' : change.tone === 'down' ? 'arrow.down' : null;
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

export function TrainingHeadlines({ headlines, compareLabel, onCompare }: { headlines: TrainingHeadlinesView; compareLabel: string | null; onCompare: () => void }) {
  const theme = useTheme();
  const [metric, setMetric] = useState<MetricKey>('sessions');
  const current: TrainingMetricHeadline = headlines[metric];
  return (
    <View style={{ gap: theme.space['3'] }}>
      <Segmented options={METRIC_CHIPS} selected={metric} onSelect={setMetric} label="Metric" />
      <View style={{ gap: theme.space['1'] }}>
        <AppText variant="title1" numeric accessibilityLabel={current.words}>
          {current.headline}
        </AppText>
        <ChangeLine change={current.change} />
        <TrainingMiniChart points={current.series} format={METRIC_FORMAT[metric]} words={current.words} target={metric === 'sessions' ? (headlines.sessionsTarget?.value ?? null) : null} />
        {metric === 'sessions' && headlines.sessionsTarget !== null ? (
          <AppText variant="label" color="text.tertiary" numeric>
            {headlines.sessionsTarget.label}
          </AppText>
        ) : null}
      </View>
      {compareLabel !== null ? (
        <Pressable
          accessibilityRole="button"
          onPress={onCompare}
          style={({ pressed }) => ({ minHeight: theme.target.min.height, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', opacity: pressed ? 0.7 : 1 })}
        >
          <AppText variant="body">Compare</AppText>
          <AppText variant="body" color="text.secondary">
            {compareLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface CompareOption {
  key: 'prior' | 'none';
  label: string;
  sublabel: string | null;
}

/** Compare sheet (shared shape, §5): radio rows, "Prior period" or "None"; selecting applies and dismisses. */
export function CompareSheet({ visible, options, selected, onSelect, onClose }: { visible: boolean; options: readonly CompareOption[]; selected: CompareOption['key']; onSelect: (key: CompareOption['key']) => void; onClose: () => void }) {
  const theme = useTheme();
  return (
    <BottomCard visible={visible} onClose={onClose} header={<AppText variant="headline">Compare with</AppText>}>
      <View>
        {options.map((o) => (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ checked: o.key === selected }}
            onPress={() => {
              onSelect(o.key);
              onClose();
            }}
            style={({ pressed }) => ({ minHeight: 48, paddingVertical: theme.space['2'], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], backgroundColor: pressed ? theme.colors['bg.raised'] : 'transparent' })}
          >
            <View>
              <AppText variant="body">{o.label}</AppText>
              {o.sublabel !== null ? (
                <AppText variant="callout" color="text.secondary" numeric>
                  {o.sublabel}
                </AppText>
              ) : null}
            </View>
            {o.key === selected ? <Icon name="checkmark" color="accent" size={18} /> : null}
          </Pressable>
        ))}
      </View>
      <TextButton label="Close" onPress={onClose} />
    </BottomCard>
  );
}
