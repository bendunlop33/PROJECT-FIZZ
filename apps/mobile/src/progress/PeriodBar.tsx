import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { offsetHolding, PERIOD_SPANS, type DateRange, type PeriodBarView, type PeriodSpan } from '@fizz/domain';

import { haptic } from '../device/haptics';
import type { PeriodChoice } from '../services/progress-service';
import { useTheme } from '../theme';
import { AppText, Icon } from '../ui';
import { DropdownPanel } from './components';

/** A span keeps the place (Week after stepping back to September shows September's last week); an arrow steps one period. */
export function periodTaps(bar: PeriodBarView, today: string, set: (c: PeriodChoice) => void, block?: DateRange): { onSpan: (s: PeriodSpan) => void; onStep: (by: -1 | 1) => void } {
  const kept = block === undefined ? {} : { block };
  return {
    onSpan: (span) => {
      // From the block (it may end in the future): the period holding today.
      set({ span, offset: bar.span === 'block' ? 0 : offsetHolding(today, span, bar.window.to), ...kept });
    },
    onStep: (by) => {
      if ((by < 0 && !bar.canBack) || (by > 0 && !bar.canForward)) return;
      set({ span: bar.span, offset: Math.min(0, bar.offset + by), ...kept });
    },
  };
}

type Pick = PeriodSpan | 'earlier';

/**
 * (Ben, 22 Dec; coach-review-22dec §4) Progress's one period control, the same on Lifts, Training and Body: `This block ⌄`
 * opens This block, Week, Month, 3 months, 6 months, 1 year, Earlier blocks. A calendar period has `‹ December 2026 ›`
 * beside it; the block says what its change is since. It changes the numbers, never the review.
 */
export function PeriodBar({ bar, hasBlock = false, aside = null, onSpan, onStep, onEarlier = null }: { bar: PeriodBarView; hasBlock?: boolean; /** On the block: `Since week 1`. */ aside?: string | null; onSpan: (s: PeriodSpan) => void; onStep: (by: -1 | 1) => void; /** Null: no earlier block. */ onEarlier?: (() => void) | null }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const options: { key: Pick; label: string }[] = [...(hasBlock ? [{ key: 'block' as const, label: 'This block' }] : []), ...PERIOD_SPANS, ...(onEarlier === null ? [] : [{ key: 'earlier' as const, label: 'Earlier blocks' }])];
  const label = options.find((o) => o.key === bar.span)?.label ?? '';
  const arrow = (by: -1 | 1, enabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={by < 0 ? 'Previous period' : 'Next period'}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => {
        onStep(by);
      }}
      style={{ minWidth: 36, minHeight: theme.target.min.height, alignItems: by < 0 ? 'flex-start' : 'flex-end', justifyContent: 'center', opacity: enabled ? 1 : 0.3 }}
      hitSlop={{ left: 4, right: 4 }}
    >
      <Icon name={by < 0 ? 'chevron.left' : 'chevron.right'} color="text.primary" size={15} />
    </Pressable>
  );
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Period, ${label}`}
          accessibilityState={{ expanded: open }}
          onPress={() => {
            setOpen((o) => !o);
          }}
          style={({ pressed }) => ({ minHeight: theme.target.min.height, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}
        >
          <AppText variant="callout" style={{ fontWeight: '600' }}>
            {label}
          </AppText>
          <Icon name={open ? 'chevron.up' : 'chevron.down'} color="text.primary" size={12} />
        </Pressable>
        {bar.span === 'block' ? (
          aside === null ? null : (
            <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 14, lineHeight: 19 }}>
              {aside}
            </AppText>
          )
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {arrow(-1, bar.canBack)}
            <AppText variant="callout" numeric color="text.secondary" accessibilityRole="header" accessibilityLabel={bar.words} style={{ fontSize: 15, lineHeight: 20 }}>
              {bar.title}
            </AppText>
            {arrow(1, bar.canForward)}
          </View>
        )}
      </View>
      {open ? (
        <DropdownPanel<Pick>
          options={options}
          selected={bar.span}
          onSelect={(k) => {
            setOpen(false);
            if (k === 'earlier') onEarlier?.();
            else if (k !== bar.span) {
              haptic('step');
              onSpan(k);
            }
          }}
        />
      ) : null}
    </View>
  );
}
