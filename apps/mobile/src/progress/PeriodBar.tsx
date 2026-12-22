import { Pressable, View } from 'react-native';

import { offsetHolding, PERIOD_SPANS, type PeriodBarView, type PeriodSpan } from '@fizz/domain';

import { haptic } from '../device/haptics';
import type { PeriodChoice } from '../services/progress-service';
import { useTheme } from '../theme';
import { AppText, Icon } from '../ui';

/** A span keeps the place (Week after stepping back to September shows September's last week); an arrow steps one period. */
export function periodTaps(bar: PeriodBarView, today: string, set: (c: PeriodChoice) => void): { onSpan: (s: PeriodSpan) => void; onStep: (by: -1 | 1) => void } {
  return {
    onSpan: (span) => {
      set({ span, offset: offsetHolding(today, span, bar.window.to) });
    },
    onStep: (by) => {
      if ((by < 0 && !bar.canBack) || (by > 0 && !bar.canForward)) return;
      set({ span: bar.span, offset: Math.min(0, bar.offset + by) });
    },
  };
}

/**
 * (Redesign v3 C2; the look of 22 Dec) Progress's one period bar: `Week  Month  3M  6M  1Y` as plain text, then
 * `‹ December 2026 ›`. Lifts, Training and Body all follow it. `›` is dimmed at the present; `‹` stops at the first
 * logged period.
 */
export function PeriodBar({ bar, onSpan, onStep }: { bar: PeriodBarView; onSpan: (s: PeriodSpan) => void; onStep: (by: -1 | 1) => void }) {
  const theme = useTheme();
  const arrow = (by: -1 | 1, enabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={by < 0 ? 'Previous period' : 'Next period'}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => {
        onStep(by);
      }}
      style={{ minWidth: theme.target.min.width, minHeight: theme.target.min.height, alignItems: by < 0 ? 'flex-start' : 'flex-end', justifyContent: 'center', opacity: enabled ? 1 : 0.3 }}
    >
      <Icon name={by < 0 ? 'chevron.left' : 'chevron.right'} color="text.primary" size={18} />
    </Pressable>
  );
  return (
    <View>
      <View accessibilityRole="tablist" accessibilityLabel="Period" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.space['3'] }}>
        {PERIOD_SPANS.map((o, i) => {
          const on = o.key === bar.span;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Period, ${o.label}, ${String(i + 1)} of ${String(PERIOD_SPANS.length)}`}
              onPress={() => {
                if (on) return;
                haptic('step');
                onSpan(o.key);
              }}
              style={({ pressed }) => ({ minWidth: theme.target.min.width, minHeight: theme.target.min.height, justifyContent: 'center', alignItems: i === 0 ? 'flex-start' : i === PERIOD_SPANS.length - 1 ? 'flex-end' : 'center', opacity: pressed ? 0.6 : 1 })}
            >
              <AppText variant="callout" color={on ? 'text.primary' : 'text.secondary'} style={{ fontWeight: on ? '600' : '400' }}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow(-1, bar.canBack)}
        <View accessible accessibilityRole="header" accessibilityLabel={bar.words} style={{ flex: 1, alignItems: 'center' }}>
          <AppText variant="callout" numeric numberOfLines={1} style={{ fontWeight: '600' }}>
            {bar.title}
          </AppText>
          {bar.datesLine !== null ? (
            <AppText variant="callout" color="text.secondary" numeric numberOfLines={1}>
              {bar.datesLine}
            </AppText>
          ) : null}
        </View>
        {arrow(1, bar.canForward)}
      </View>
    </View>
  );
}
