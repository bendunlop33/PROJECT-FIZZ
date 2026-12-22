import { View } from 'react-native';

import { useTheme } from '../theme';
import { BestLine } from '../ui/trophy';

/**
 * One PR from a workout, on its own line directly under that workout's row (never collapsed into a count). Shared by
 * Today's Recent (`TodaySession.tsx`) and History's All workouts (`RecordRow.tsx`), so a best looks and behaves the
 * same everywhere. (build-22dec) The thin gold trophy and gold text (`BestLine`): no pill, no emoji.
 */
export interface PrPillData {
  key: string;
  /** `Bench press · 82.5 kg × 5` (the domain's emoji is dropped by `BestLine`). */
  text: string;
  accessibilityLabel: string;
  onPress: () => void;
}

export function PrPill({ pr }: { pr: PrPillData }) {
  const theme = useTheme();
  return (
    <View style={{ alignSelf: 'flex-start', marginLeft: theme.space['4'] + 21, marginRight: theme.space['4'], marginBottom: theme.space['2'] }}>
      <BestLine text={pr.text} accessibilityLabel={pr.accessibilityLabel} onPress={pr.onPress} />
    </View>
  );
}
