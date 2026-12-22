import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { TextButton } from './buttons';
import { Icon } from './Icon';
import { Stepper } from './table-parts';
import { AppText } from './Text';

/** One setting's plain heading with its control under it (settings look, build-22dec S5). `onInfo`: the ⓘ. */
export function Labelled({ title, note, onInfo, children }: { title: string; note?: string | null; onInfo?: () => void; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: onInfo ? 0 : theme.space['2'] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: theme.space['2'] }}>
        <View accessibilityRole="header" style={{ flexShrink: 1 }}>
          <AppText variant="headline">{title}</AppText>
        </View>
        {onInfo ? <InfoButton about={title} onPress={onInfo} /> : null}
        {note ? (
          <AppText variant="callout" color="text.secondary">
            {note}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** `ⓘ`, 44 pt, named for VoiceOver (`About Effort`). */
export function InfoButton({ about, onPress }: { about: string; onPress: () => void }) {
  return <TextButton label="ⓘ" accessibilityLabel={`About ${about}`} tone="secondary" onPress={onPress} />;
}

/** `Bar … − 20 kg +`: one VoiceOver adjustable; the control wraps under the name when text is large. */
export function StepRow({ title, subtitle, valueText, canMinus, canPlus, onStep, label = title }: { title: string; subtitle?: string | null; valueText: string; canMinus: boolean; canPlus: boolean; onStep: (delta: number) => void; label?: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'], minHeight: 60, paddingVertical: theme.space['2'] }}>
      <View style={{ flexShrink: 1 }}>
        <AppText variant="body" numeric accessible={false}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="callout" color="text.secondary" numeric>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <Stepper label={label} valueText={valueText} canMinus={canMinus} canPlus={canPlus} onStep={onStep} repeat />
    </View>
  );
}

/** One choice of a longer list: a radio row with a tick on the chosen one. */
export function ChoiceRow({ label, accessibilityLabel, selected, onPress }: { label: string; accessibilityLabel?: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], paddingVertical: theme.space['3'], opacity: pressed ? 0.7 : 1 })}
    >
      <AppText variant="body" style={{ flex: 1, fontWeight: selected ? '600' : '400' }}>
        {label}
      </AppText>
      {selected ? <Icon name="checkmark" size={16} color="text.primary" /> : null}
    </Pressable>
  );
}
