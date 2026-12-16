import { Pressable } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from '../ui';

/**
 * One PR from a workout, its own pill attached directly under that workout's row (never collapsed into a count).
 * Shared by Today's Recent (`TodaySession.tsx`) and History's All workouts (`RecordRow.tsx`), so the trophy pill
 * looks and behaves identically everywhere a PR shows (Ben's "pill everywhere" decision).
 */
export interface PrPillData {
  key: string;
  /** `🏆 Bench press · 82.5 kg × 5`. */
  text: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/** A PR pill: trophy + exercise + result, no "new best"/"best so far" suffix (the trophy carries that). */
export function PrPill({ pr }: { pr: PrPillData }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pr.accessibilityLabel}
      onPress={pr.onPress}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        marginLeft: theme.space['4'] + 21,
        marginRight: theme.space['4'],
        marginBottom: theme.space['2'],
        minHeight: 32,
        paddingHorizontal: theme.space['2'],
        justifyContent: 'center',
        borderRadius: theme.radius.pill,
        backgroundColor: pressed ? theme.colors['bg.raised'] : theme.colors['bg.canvas'],
        borderWidth: theme.dividerWidth,
        borderColor: theme.colors['border.divider'],
      })}
    >
      <AppText variant="callout" numberOfLines={1}>
        {pr.text}
      </AppText>
    </Pressable>
  );
}
