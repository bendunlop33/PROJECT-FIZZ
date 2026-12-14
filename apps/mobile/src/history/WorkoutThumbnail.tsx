import { View } from 'react-native';

import type { WorkoutMapView } from '@fizz/domain';

import { BodyMap } from '../reviews/insight/BodyMap';

/**
 * (docs/design/progress-visuals-7dec.md §7 "Workout" card type) The feed's per-workout body-map thumbnail: a 40 x 56
 * pt front figure (48 x 56 with both sides, two 23 x 50 pt figures), decorative to VoiceOver — the card's own label
 * carries the muscles worked. Colours reuse the review map's `FILL_COLOURS` through `fillStep` (no new palette).
 */
export const THUMBNAIL_SIZE = { width: 40, height: 56 } as const;
const BOTH_SIZE = { width: 23, height: 50 } as const;

export function WorkoutThumbnail({ view, gender }: { view: WorkoutMapView; gender: 'male' | 'female' | undefined }) {
  const muscles = view.muscles.map((m) => ({ group: m.group, step: m.fillStep, sets: null, range: null, accessibilityLabel: '', word: null }));
  if (view.sides === 'both') {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', width: 48, height: THUMBNAIL_SIZE.height, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <BodyMap muscles={muscles} side="front" gender={gender} onSelect={() => undefined} size={BOTH_SIZE} interactive={false} />
        <BodyMap muscles={muscles} side="back" gender={gender} onSelect={() => undefined} size={BOTH_SIZE} interactive={false} />
      </View>
    );
  }
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: THUMBNAIL_SIZE.width, height: THUMBNAIL_SIZE.height, alignItems: 'center', justifyContent: 'center' }}>
      <BodyMap muscles={muscles} side={view.sides} gender={gender} onSelect={() => undefined} size={THUMBNAIL_SIZE} interactive={false} />
    </View>
  );
}
