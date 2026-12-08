import { Pressable, View } from 'react-native';

import type { TrainingHeadlinesView, TrainingMetricHeadline } from '@fizz/domain';

import { useTheme, type ColorToken } from '../theme';
import { AppText, Icon, TextButton } from '../ui';
import { BottomCard } from '../ui/sheet';
import { TrainingMiniChart } from './training-headline-chart';

/**
 * (7 Dec redesign, progress-visuals-7dec.md §5) The weekly-average headline for Sessions and Time, replacing the
 * flat Sessions/Time/A week tiles: a 28pt headline, a change line (arrow + number, never colour-only), then the
 * mini chart. Compare is a secondary action (a sheet, "Prior period" or "None"); Sets stays as a small total line
 * (its own chart is deferred). Decreases read in the same red as "low" elsewhere (`#E8857E`), not amber — a
 * deliberate deviation from the original "never red" draft noted to Ben.
 */
const LOW_RED = '#E8857E';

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

function MetricCard({ title, metric, format }: { title: string; metric: TrainingMetricHeadline; format: 'number' | 'duration' }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['1'] }}>
      <AppText variant="sectionLabel" color="text.tertiary" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="title1" numeric accessibilityLabel={metric.words}>
        {metric.headline}
      </AppText>
      <ChangeLine change={metric.change} />
      <TrainingMiniChart points={metric.series} format={format} words={metric.words} />
    </View>
  );
}

export function TrainingHeadlines({ headlines, compareLabel, onCompare }: { headlines: TrainingHeadlinesView; compareLabel: string | null; onCompare: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['4'] }}>
      <MetricCard title="SESSIONS" metric={headlines.sessions} format="number" />
      <MetricCard title="TIME" metric={headlines.time} format="duration" />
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
