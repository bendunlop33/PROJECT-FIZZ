import { Alert, Pressable } from 'react-native';

import { DELOAD_CHIP_COPY } from '@fizz/domain';

import { useTheme } from '../theme';
import { AppText } from './Text';

/**
 * (Ben, 30 Nov) `Deload`: a small chip on Today's card, the workout's top bar and the active set, shown only when the
 * day's loads come from the applied plan's deload week (the flag is read, never recomputed here). Tap: the short
 * `Why?` (the domain's copy). Minimal copy, no tick.
 */
export function DeloadChip({ onPress }: { onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Deload week. Why?"
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      onPress={onPress ?? (() => { Alert.alert(DELOAD_CHIP_COPY.chip, DELOAD_CHIP_COPY.why); })}
      style={({ pressed }) => ({ minHeight: 24, paddingHorizontal: theme.space['2'], justifyContent: 'center', borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors['border.control'], opacity: pressed ? 0.7 : 1 })}
    >
      <AppText variant="label" color="text.secondary">
        {DELOAD_CHIP_COPY.chip}
      </AppText>
    </Pressable>
  );
}
