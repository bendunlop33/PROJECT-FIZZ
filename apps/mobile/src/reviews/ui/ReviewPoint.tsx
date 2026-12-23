import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../../theme';
import { AppText } from '../../ui';
import { useAx } from '../../progress/components';

/**
 * (Ben, 22 Dec; coach-review-22dec §1) One review point: the statement, one short line and a small picture on the right,
 * then its change. A tap opens it in place, one at a time (`open` is the list's): the picture in full, then the coach's
 * longer reasoning. The change never needs opening.
 */
export function ReviewPoint({ statement, line, more, evidence = [], small = null, full = null, open, onToggle, first, children }: { statement: string; line: string | null; more: string | null; /** The figures behind its change, once opened. */ evidence?: readonly string[]; small?: ReactNode; full?: ReactNode; open: boolean; onToggle: () => void; first: boolean; children?: ReactNode }) {
  const theme = useTheme();
  const ax = useAx();
  const opens = more !== null || full !== null || evidence.length > 0;
  return (
    <View style={{ paddingTop: first ? 0 : 14, paddingBottom: 14, gap: theme.space['2'], borderTopWidth: first ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
      <Pressable accessibilityRole={opens ? 'button' : 'text'} disabled={!opens} accessibilityState={opens ? { expanded: open } : {}} onPress={onToggle} style={({ pressed }) => ({ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', gap: theme.space['3'], opacity: pressed ? 0.6 : 1 })}>
        <View style={{ gap: 2, ...(ax ? {} : { flex: 1 }) }}>
          <AppText variant="callout" style={{ fontWeight: '600' }}>
            {statement}
          </AppText>
          {line !== null ? (
            <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 15, lineHeight: 20 }}>
              {line}
            </AppText>
          ) : null}
        </View>
        {small === null || open ? null : <View style={{ width: 84, alignItems: 'center' }}>{small}</View>}
      </Pressable>
      {open ? full : null}
      {open && more !== null ? (
        <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 15, lineHeight: 20 }}>
          {more}
        </AppText>
      ) : null}
      {open
        ? evidence.map((l) => (
            <AppText key={l} variant="callout" color="text.secondary" numeric style={{ fontSize: 14, lineHeight: 19 }}>
              {l}
            </AppText>
          ))
        : null}
      {children}
    </View>
  );
}

/** Which point of a list is open. */
export function useOpenPoint(): { isOpen: (id: string) => boolean; toggle: (id: string) => () => void } {
  const [open, setOpen] = useState<string | null>(null);
  return { isOpen: (id) => open === id, toggle: (id) => () => { setOpen((o) => (o === id ? null : id)); } };
}
