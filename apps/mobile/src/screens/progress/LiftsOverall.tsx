import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CompareRow, LiftCompareRow } from '../../progress/compare-ui';
import { useReloadOn } from '../../progress/use-reload-on';
import type { PeriodChoice } from '../../services/progress-service';
import { useScreenData } from '../../shell/context';
import { useTheme } from '../../theme';
import { AppText, Icon, StatusLine, TextButton } from '../../ui';
import { ExercisePicker } from './ExercisesTab';

/**
 * (Ben, 22 Dec; build-22dec S4) Progress › Lifts › Overall: his main lifts, each against the period before, then
 * `Compare` and every other exercise. A lift opens its own page (chart, measures, best reps, sessions, records) on the
 * same period. Local data only.
 */
export function LiftsOverall({ active, choice, compare, previousName }: { active: boolean; choice: PeriodChoice; compare: { on: boolean; toggle: () => void }; previousName: string }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const [data, reload] = useScreenData((s) => s.progressCompare.lifts(choice), { enabled: active });
  useReloadOn(`${choice.span}:${String(choice.offset)}`, reload);
  const [picking, setPicking] = useState(false);
  const lifts = data.state === 'ready' ? (data.value?.lifts ?? []) : [];
  const open = (exerciseId: string, name?: string) => {
    navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressExercise', params: { exerciseId, ...(name === undefined ? {} : { name }), period: choice, compare: compare.on } } });
  };
  if (data.state === 'error') return <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t open your training data." info={data.message} infoLabel="Error details" action={<TextButton label="Try again" onPress={reload} />} />;
  if (data.state !== 'ready') return null;
  return (
    <View>
      {lifts.map((l) => (
        <LiftCompareRow
          key={l.exerciseId}
          lift={l}
          compare={compare.on}
          onOpen={() => {
            open(l.exerciseId, l.name);
          }}
        />
      ))}
      <CompareRow on={compare.on} name={lifts.some((l) => l.previous !== null) ? previousName : null} onToggle={compare.toggle} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: picking }}
        onPress={() => {
          setPicking((p) => !p);
        }}
        style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], opacity: pressed ? 0.6 : 1 })}
      >
        <AppText variant="callout">All exercises</AppText>
        <Icon name={picking ? 'chevron.up' : 'chevron.down'} size={14} color="text.secondary" />
      </Pressable>
      {picking ? (
        <ExercisePicker
          mainIds={lifts.map((l) => l.exerciseId)}
          selectedId=""
          onPick={(id) => {
            setPicking(false);
            open(id);
          }}
        />
      ) : null}
    </View>
  );
}
