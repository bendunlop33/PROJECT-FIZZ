import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Icon } from './Icon';
import { AppText } from './Text';

/** (build-22dec) A personal best, everywhere: a thin-line gold trophy. Decorative: the words beside it (or the row's label) say it. */
export function Trophy({ size = 16 }: { size?: number }) {
  return <Icon name="trophy" color="status.best" size={size} weight="light" />;
}

/** `prPillText` (domain) still starts with an emoji trophy; the line draws its own, so only the lift and the set stay. */
export function bestText(text: string): string {
  return text.replace(/^🏆\s*/u, '');
}

/** One personal best: the trophy, the lift and the set in the same gold; no pill. Tappable when `onPress` is given. */
export function BestLine({ text, accessibilityLabel, onPress }: { text: string; accessibilityLabel: string; onPress?: () => void }) {
  const theme = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
      <Trophy />
      <AppText variant="callout" color="status.best" numeric style={{ flexShrink: 1 }}>
        {bestText(text)}
      </AppText>
    </View>
  );
  if (onPress === undefined) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => ({ minHeight: 32, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      {body}
    </Pressable>
  );
}
