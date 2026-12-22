import { Fragment } from 'react';
import { useWindowDimensions, View } from 'react-native';

import type { ChangeTable } from '../../coach/change-table';
import { useTheme } from '../../theme';
import { AppText } from '../../ui';
import { AX_FONT_SCALE } from '../../workout/screen-rules';

/**
 * (build-22dec S1) `Shoulder press, kg each` over `Set 1  30 × 6  32.5 × 6`: what is there now against what the coach
 * suggests, or changed it to. Each row reads as one VoiceOver sentence; at accessibility sizes the values go under it.
 */
export function ChangeTableView({ table }: { table: ChangeTable }) {
  const theme = useTheme();
  const ax = useWindowDimensions().fontScale >= AX_FONT_SCALE;
  const col = { flex: 1, minWidth: 0 } as const;
  return (
    <View style={{ gap: theme.space['3'] }}>
      {table.blocks.map((b, i) => (
        <View key={b.key}>
          <AppText variant="body" style={{ fontWeight: '600' }}>
            {b.title}
          </AppText>
          {ax ? null : (
            <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: theme.space['3'], minHeight: 28, alignItems: 'center' }}>
              <View style={col} />
              <AppText variant="callout" color="text.secondary" style={col}>
                {i === 0 ? 'Now' : ''}
              </AppText>
              <AppText variant="callout" color="text.secondary" style={col}>
                {i === 0 ? table.nextHeading : ''}
              </AppText>
            </View>
          )}
          {b.rows.map((r) => (
            <View key={r.key} accessible accessibilityLabel={r.accessibilityLabel} style={{ flexDirection: ax ? 'column' : 'row', gap: ax ? 0 : theme.space['3'], minHeight: 32, alignItems: ax ? 'stretch' : 'center' }}>
              <AppText variant="callout" color="text.secondary" numeric accessible={false} style={ax ? undefined : col}>
                {r.label}
              </AppText>
              {ax ? (
                <AppText variant="callout" numeric accessible={false}>
                  {`${r.now} → ${r.next}`}
                </AppText>
              ) : (
                <Fragment>
                  <AppText variant="callout" color="text.secondary" numeric accessible={false} style={col}>
                    {r.now}
                  </AppText>
                  <AppText variant="callout" numeric accessible={false} style={{ ...col, fontWeight: '600' }}>
                    {r.next}
                  </AppText>
                </Fragment>
              )}
            </View>
          ))}
        </View>
      ))}
      {table.notes.map((n) => (
        <AppText key={n} variant="callout">
          {n}
        </AppText>
      ))}
    </View>
  );
}
