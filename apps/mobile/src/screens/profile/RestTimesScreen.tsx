import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { fitRestLevelOf, REST_LEVEL_NAMES, REST_TIMES_COPY, REST_WHEN_SHORT_COPY, restDefaultsOf, restTimesView } from '@fizz/domain';

import type { ProfileStackParams } from '../../navigation/types';
import { RestRows, useRestTimes } from '../../profile/RestRows';
import { Group, Row, Screen, StatusLine, TextButton } from '../../ui';

/**
 * Profile › Rest (Ben, 28 Oct): Ben's default rests, `Main lift`, `Top set`, `Back-off`, `Compound`, `Isolation`,
 * `Superset round`, `Warm-up`, each − / + in 15 s steps (0:30–6:00), and `Reset to defaults`. Each tap is one versioned
 * write on the training profile (Your data, op ID, rule 5); a stale write reloads. New drafts and future workouts use
 * them; an open workout and done sets keep theirs (rule 2). Values only (minimal copy); the domain gives every value.
 */
export function RestTimesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParams>>();
  const { profile, failed, load, save } = useRestTimes();
  // Back from `When short on time`, the row shows what was chosen there.
  useFocusEffect(load);

  if (profile === 'error') {
    return (
      <Screen quiet>
        <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t open your settings." action={<TextButton label="Try again" onPress={load} />} />
      </Screen>
    );
  }
  if (profile === null) return <Screen quiet>{null}</Screen>;

  const view = restTimesView(restDefaultsOf(profile));

  return (
    <Screen quiet>
      <RestRows profile={profile} onChange={(change) => void save(change)} />
      {/* (Build-22dec S5) One `Rest` row on Profile; how far Time may shorten rests is here. */}
      <Group>
        <Row
          title={REST_WHEN_SHORT_COPY.title}
          value={REST_LEVEL_NAMES[fitRestLevelOf(profile)]}
          onPress={() => {
            navigation.navigate('RestWhenShort');
          }}
        />
      </Group>
      <TextButton label={REST_TIMES_COPY.reset} disabled={!view.canReset} onPress={() => void save({ kind: 'reset_rest_defaults' })} />
      {failed ? <StatusLine icon="exclamationmark.triangle" tone="warning" text="Not saved. Try again." /> : null}
    </Screen>
  );
}
