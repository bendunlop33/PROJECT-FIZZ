import { View } from 'react-native';

import type { FindingTone } from '@fizz/domain';

import { TONE, SymbolGlyph } from '../reviews/insight/tone';
import { useTheme } from '../theme';
import { AppText } from './Text';

/**
 * (Dec, item 2/3 restyle) The small coloured/iconed pill reused by Library's `YourPlanBlock` highlight rows and
 * Today's compact highlight line: the same `{ bg, fg, icon }` tone table the block-review findings use
 * (`InsightReview`'s `TONE`), so "lifts up", "stalled" and "muscle low" read the same wherever they show. Never
 * invents a tone: the caller only renders one of these for a part that is actually true.
 */
export function HighlightChip({ tone, label }: { tone: FindingTone; label: string }) {
  const theme = useTheme();
  const t = TONE[tone];
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24, paddingHorizontal: theme.space['2'], paddingVertical: 2, borderRadius: theme.radius.pill, backgroundColor: t.bg }}
    >
      <SymbolGlyph name={t.icon} colour={t.fg} size={13} />
      <AppText variant="label" style={{ color: t.fg, fontWeight: '600' }}>
        {label}
      </AppText>
    </View>
  );
}
