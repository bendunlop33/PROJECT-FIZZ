import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../../theme';
import { AppText } from '../../ui';

/**
 * (Ben, 22 Dec; coach-review-22dec §1) One review point: the statement, one short line, then its change. A tap opens the
 * coach's longer reasoning in place, one open at a time (`open` is the list's). The change never needs opening.
 */
export function ReviewPoint({ statement, line, more, picture = null, open, onToggle, first, children }: { statement: string; line: string | null; more: string | null; /** Shown once opened. */ picture?: ReactNode; open: boolean; onToggle: () => void; first: boolean; children?: ReactNode }) {
  const theme = useTheme();
  const opens = more !== null || picture !== null;
  return (
    <View style={{ paddingTop: first ? 0 : 16, paddingBottom: 16, gap: theme.space['2'], borderTopWidth: first ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
      <Pressable accessibilityRole={opens ? 'button' : 'text'} disabled={!opens} accessibilityState={opens ? { expanded: open } : {}} onPress={onToggle} style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.6 : 1 })}>
        <AppText variant="callout" style={{ fontWeight: '600' }}>
          {statement}
        </AppText>
        {line !== null ? (
          <AppText variant="callout" color="text.secondary" numeric>
            {line}
          </AppText>
        ) : null}
      </Pressable>
      {open ? picture : null}
      {open && more !== null ? (
        <AppText variant="callout" color="text.secondary" numeric>
          {more}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

/** Which point of a list is open. */
export function useOpenPoint(): { isOpen: (id: string) => boolean; toggle: (id: string) => () => void } {
  const [open, setOpen] = useState<string | null>(null);
  return { isOpen: (id) => open === id, toggle: (id) => () => { setOpen((o) => (o === id ? null : id)); } };
}
