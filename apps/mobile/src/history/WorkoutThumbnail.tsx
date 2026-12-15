import { View } from 'react-native';

import type { WorkoutMapView } from '@fizz/domain';

import { BodyMap } from '../reviews/insight/BodyMap';

/**
 * (docs/design/progress-visuals-7dec.md §7 "Workout" card type; Today's Recent redesign, Ben's Option B sign-off) The
 * feed's per-workout body-map thumbnail: a 58 x 80 pt front figure (two 33 x 71 pt figures side by side with both
 * sides), decorative to VoiceOver — the card's own label carries the muscles worked. Colours reuse the review map's
 * `FILL_COLOURS` through `fillStep` (no new palette). Shared between History and Today's Recent.
 *
 * `BOTH_SIZE` is derived the same way the original 23 x 50 (at a 40 x 56 single figure) was: each axis keeps the
 * same ratio to the single figure's size as before (width 23/40 = 0.575, height 50/56 ≈ 0.8929), applied to the new
 * 58 x 80 and rounded: width 58 × 0.575 ≈ 33.35 → 33; height 80 × 0.8929 ≈ 71.43 → 71.
 */
export const THUMBNAIL_SIZE = { width: 58, height: 80 } as const;
const BOTH_SIZE = { width: 33, height: 71 } as const;

export function WorkoutThumbnail({ view, gender }: { view: WorkoutMapView; gender: 'male' | 'female' | undefined }) {
  const muscles = view.muscles.map((m) => ({ group: m.group, step: m.fillStep, sets: null, range: null, accessibilityLabel: '', word: null }));
  if (view.sides === 'both') {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', width: BOTH_SIZE.width * 2 + 2, height: THUMBNAIL_SIZE.height, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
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
