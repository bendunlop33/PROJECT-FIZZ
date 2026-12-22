import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { FEEL_COPY, feelOptions } from '@fizz/domain';

import { haptic } from '../device/haptics';
import { newUuid } from '../device/runtime';
import { useDataChanged, useScreenData, useServices } from '../shell/context';
import { FEEL_ROW_COPY, sendFeel } from './feel';
import { useTheme } from '../theme';
import { AppText, Icon } from '../ui';

/** The row's height while it loads, so the Summary doesn't jump when it appears (review b3-wave3-ux S7). */
const ROW_HEIGHT = 104;

/**
 * Summary's one-tap `How did it feel?` (Ben, 21 Oct; workout-builder-v3 §6.2): Easy, Good or Hard, stored
 * with the workout through the versioned `set_feel` command (tap the chosen one again to clear it). A weekly
 * review fact; never inferred. Selected shows a checkmark as well as the fill (never colour alone).
 */
export function FeelRow({ sessionId }: { sessionId: string }) {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const [data, reload] = useScreenData((s) => s.reviews.feelOf(sessionId));
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  if (data.state === 'loading') return <View style={{ minHeight: ROW_HEIGHT }} />;
  if (data.state !== 'ready' || data.value === null) return null;
  const { feel, version } = data.value;
  return (
    <View style={{ gap: theme.space['3'], minHeight: ROW_HEIGHT, borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: 20 }}>
      <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
        {FEEL_COPY.question}
      </AppText>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2, padding: 3, borderRadius: 12, backgroundColor: theme.colors['bg.raised'] }}>
        {feelOptions(feel).map((o) => (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ checked: o.selected }}
            accessibilityLabel={o.accessibilityLabel}
            onPress={() => {
              if (busy.current) return;
              busy.current = true;
              haptic('step');
              void sendFeel(services, sessionId, o.next, version, newUuid)
                .then((ok) => {
                  setFailed(!ok);
                })
                .finally(() => {
                  busy.current = false;
                  changed();
                  reload();
                });
            }}
            style={({ pressed }) => ({
              flexGrow: 1,
              minHeight: 44,
              minWidth: 88,
              flexBasis: 0,
              paddingHorizontal: theme.space['2'],
              borderRadius: 9,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: theme.space['1'],
              backgroundColor: o.selected ? theme.colors['border.divider'] : 'transparent',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            {o.selected ? <Icon name="checkmark" size={14} color="text.primary" /> : null}
            <AppText variant="callout" color={o.selected ? 'text.primary' : 'text.secondary'}>
              {o.label}
            </AppText>
          </Pressable>
        ))}
      </View>
      {failed ? (
        <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
          {FEEL_ROW_COPY.failed}
        </AppText>
      ) : null}
    </View>
  );
}
