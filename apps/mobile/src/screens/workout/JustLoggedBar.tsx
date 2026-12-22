import { Pressable, View } from 'react-native';

import { haptic } from '../../device/haptics';
import { useTheme } from '../../theme';
import { AppText } from '../../ui';
import type { JustLoggedStep, JustLoggedView } from '../../workout/round-view';

/**
 * `Just logged · Back squat, set 1` over the rest timer (build-22dec S1): − / + for the weight and the reps of the
 * newest logged set only, each tap one versioned correction with Undo. Older sets are corrected in their row.
 * `stacked`: large text, one stepper per line.
 */
export function JustLoggedBar({ view, stacked, onLoad, onReps }: { view: JustLoggedView; stacked: boolean; onLoad: (delta: 1 | -1) => void; onReps: (delta: 1 | -1) => void }) {
  const theme = useTheme();
  const button = (glyph: '−' | '+', enabled: boolean, label: string, fire: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => {
        haptic('step');
        fire();
      }}
      style={({ pressed }) => ({ width: theme.target.min.width, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: !enabled ? 0.35 : pressed ? 0.6 : 1 })}
    >
      <AppText variant="headline" accessible={false} maxFontSizeMultiplier={1.4}>
        {glyph}
      </AppText>
    </Pressable>
  );
  const stepper = (s: JustLoggedStep, onStep: (delta: 1 | -1) => void, grow: number) => (
    <View style={{ ...(stacked ? {} : { flexGrow: grow, flexShrink: 1, flexBasis: 0 }), flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: theme.radius.lg, backgroundColor: theme.colors['bg.surface'] }}>
      {button('−', s.down, `${s.spoken === 'reps' ? 'One fewer rep' : `Lower ${s.spoken}`}, now ${s.text}`, () => { onStep(-1); })}
      <AppText variant="callout" numeric align="center" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, fontWeight: '500' }}>
        {s.text}
      </AppText>
      {button('+', s.up, `${s.spoken === 'reps' ? 'One more rep' : `Raise ${s.spoken}`}, now ${s.text}`, () => { onStep(1); })}
    </View>
  );
  return (
    <View style={{ marginHorizontal: theme.components.screenMargin, paddingTop: theme.space['2'], paddingBottom: theme.space['3'], gap: theme.space['2'], borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
      <AppText variant="callout" color="text.secondary" numberOfLines={stacked ? 3 : 1} style={{ fontSize: 14, lineHeight: 20 }}>
        {view.title}
      </AppText>
      <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.space['2'] }}>
        {view.load !== null ? stepper(view.load, onLoad, 1.2) : null}
        {view.reps !== null ? stepper(view.reps, onReps, 1) : null}
      </View>
    </View>
  );
}
