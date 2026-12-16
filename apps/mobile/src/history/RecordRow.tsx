import { View } from 'react-native';

import { prPillText, type FeedItem } from '@fizz/domain';

import { PrPill } from './PrPill';

/**
 * (progress-visuals-7dec §7, pill-everywhere unify) A feed `record` card: a workout's `New best`s, from the
 * existing tracked-lift PR detector (`newBestClaims`) only. Each claim is its own pill (trophy + exercise + result,
 * no "best so far" text), never collapsed into "N records" — matching Today's Recent pill exactly (Ben's "pill
 * everywhere" decision). One pill opens that lift's Progress directly.
 */
export function RecordRow({ item, onOpen }: { item: Extract<FeedItem, { kind: 'record' }>; onOpen: (exerciseId: string) => void }) {
  return (
    <View>
      {item.records.map((r) => (
        <PrPill
          key={r.exerciseId}
          pr={{
            key: r.exerciseId,
            text: prPillText(r),
            accessibilityLabel: r.accessibilityLabel,
            onPress: () => {
              onOpen(r.exerciseId);
            },
          }}
        />
      ))}
    </View>
  );
}
