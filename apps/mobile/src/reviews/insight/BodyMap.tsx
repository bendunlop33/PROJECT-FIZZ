import { Pressable, View } from 'react-native';

import type { BodyMapSide } from '@fizz/catalogue';
import { FILL_COLOURS, type FillStep, type MapMuscle } from '@fizz/domain';

import { useTheme } from '../../theme';
import { AppText } from '../../ui';
import { loadBodyMapCanvas } from './load-body-map';

/**
 * The body map (Skia, behind a guarded loader). If Skia can't load, a plain list of the same muscles with their sets and
 * words stands in: nothing is hidden and the screen stays up. The drawing is `BodyMapCanvas`.
 */
export function BodyMap({ muscles, side, gender, onSelect, size, interactive }: { muscles: readonly MapMuscle[]; side: BodyMapSide; gender: 'male' | 'female' | undefined; onSelect: (group: MapMuscle['group']) => void; size?: { width: number; height: number }; interactive?: boolean }) {
  const theme = useTheme();
  const canvas = loadBodyMapCanvas();
  if (canvas.ok) {
    const Canvas = canvas.value;
    return <Canvas muscles={muscles} side={side} gender={gender} onSelect={onSelect} {...(size === undefined ? {} : { size })} {...(interactive === undefined ? {} : { interactive })} />;
  }
  if (interactive === false) return null;
  return (
    <View style={{ gap: 2 }}>
      {muscles.map((m) => (
        <Pressable key={m.group} accessibilityRole="button" accessibilityLabel={m.accessibilityLabel} onPress={() => { onSelect(m.group); }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
          <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: FILL_COLOURS[m.step satisfies FillStep].base }} />
          <AppText variant="body" accessible={false} style={{ fontSize: 16, flex: 1 }}>
            {m.group}
          </AppText>
          <AppText variant="body" color="text.secondary" numeric accessible={false} style={{ fontSize: 16 }}>
            {m.sets === null ? '' : String(m.sets)}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const LEGEND: readonly { step: FillStep; label: string | null }[] = [
  { step: 'far_below', label: null },
  { step: 'below', label: 'Below' },
  { step: 'bottom', label: null },
  { step: 'mid', label: 'In range' },
  { step: 'top', label: null },
  { step: 'over', label: 'Over' },
];

/** The stepped bar (decorative to VoiceOver) with `Below`, `In range`, `Over`, and `Not trained` with its grey swatch. */
export function BodyMapLegend() {
  const theme = useTheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ alignItems: 'center', gap: theme.space['2'] }}>
      <View style={{ flexDirection: 'row', width: 300, maxWidth: '100%' }}>
        {LEGEND.map((l) => (
          <View key={l.step} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ alignSelf: 'stretch', height: 14, backgroundColor: FILL_COLOURS[l.step].base }} />
            <AppText variant="callout" color="text.secondary" style={{ fontSize: 16, lineHeight: 20 }} numberOfLines={1}>
              {l.label ?? ' '}
            </AppText>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: FILL_COLOURS.none.base }} />
        <AppText variant="callout" color="text.secondary" style={{ fontSize: 16, lineHeight: 20 }}>
          Not trained
        </AppText>
      </View>
    </View>
  );
}
