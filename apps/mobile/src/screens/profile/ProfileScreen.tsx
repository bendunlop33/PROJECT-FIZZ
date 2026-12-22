import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect } from 'react';

import { REST_TIMES_COPY } from '@fizz/domain';
import { readTextCoachState } from '@fizz/providers';

import { coachConnectionPorts } from '../../ai/coach-connection-ports';

import { useScreenData, useServices } from '../../shell/context';
import { loadBanners } from '../../shell/system-banners';
import { useInstallStatus } from '../../shell/useInstallStatus';
import type { ProfileStackParams } from '../../navigation/types';
import { profileBackupValue, profileCoachValue, profilePainValue, profileRestValue } from '../../profile/profile-view';
import { AppSwitch, Group, Row, Screen, SectionHeader } from '../../ui';
import { BannerList } from '../BannerList';
import { profileSplitRow, TRAINING_COPY, trainingDetailsView } from '../../training/training-view';
import { openYourPlan } from '../../navigation/actions';
import { newUuid } from '../../device/runtime';
import { useDevicePrefs } from '../../device/DevicePrefsContext';
import { voiceCapability } from '../../voice/speaker';
import { voiceRowLine } from '../../voice/settings';
import { MorningReminderRow } from './MorningReminderRow';
import { WARMUP_PREFS_COPY } from '../../services/warmup-prefs-service';
import { EXERCISE_PREF_COPY } from '../../services/exercise-prefs-service';

/** (Rule 10) Profile's two data groups, with Data & backup's names. */
export const PROFILE_SECTIONS = { yourData: 'Your data', knowledge: 'Coaching knowledge' } as const;

/**
 * Profile hub (profile-and-settings.md §2.1; the look: build-22dec S5): a title and the value now on each row. No primary button;
 * attention banners come from `buildSystemStatus`. Only the rows whose
 * screens exist in this build are shown.
 */
export function ProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParams>>();
  const rootNavigation = useNavigation();
  const services = useServices();
  const install = useInstallStatus();
  const { prefs, update } = useDevicePrefs();
  const [data, reload] = useScreenData(async (s) => {
    const [backup, banners, pain, gyms, coach, training, planInUse, health, warmups, likes, memories] = await Promise.all([
      s.backups.getStatus(),
      loadBanners(s, install),
      s.pain.active(),
      s.gyms.list(),
      // Keychain + settings file only; no network. A read failure shows as unknown, never as connected.
      readTextCoachState(coachConnectionPorts().ports).catch(() => null),
      Promise.all([s.training.snapshot(), s.yourData.profile()]).catch(() => [null, null] as const),
      // (D7) A plan in use owns the split; a failed read is unknown (no line), never taken for no plan.
      s.plans.inUse().then((x) => x !== null, () => null),
      // (ADR 0035) Apple Health's line: `On · last read 07:42`, `Off`, `Not available on this install`.
      s.health.screen().then((v) => v.line, () => null),
      // (Ben, 1 Nov) `Simple warm-up weights`; a failed read shows no switch.
      s.warmupPrefs.view().catch(() => null),
      // (Ben, 2 Nov) Likes & dislikes: the plan in use's Any preferences; a failed read shows no value.
      s.exercisePrefs.view().catch(() => null),
      // The count only; a failed read shows none, never 0.
      s.coach.memories().then((m) => m.saved.length, () => null),
    ]);
    const [snap, owner] = training;
    const split = snap === null || planInUse === null ? null : profileSplitRow(snap.profile, snap.mainLifts, planInUse);
    const lines = snap === null ? null : { details: trainingDetailsView(snap.profile, { nowYear: snap.nowYear, unit: owner?.preferredUnit ?? 'kg', healthWeights: snap.healthWeights }).summary, split, rest: profileRestValue(snap.profile) };
    return { backup, banners, pain, gyms, coach, training: lines, health, warmups, likes, memories };
  });
  useEffect(() => {
    reload();
  }, [install, reload]);

  const backup = data.state === 'ready' ? profileBackupValue(data.value.backup, services.now()) : null;

  return (
    <Screen quiet>
      {data.state === 'ready' ? <BannerList banners={data.value.banners} /> : null}

      <SectionHeader title="Gyms" />
      <Group>
        {(data.state === 'ready' ? data.value.gyms : []).map((g) => (
          <Row
            key={g.gym.id}
            title={g.gym.name}
            value={g.gym.isDefault ? 'Default' : null}
            onPress={() => {
              navigation.navigate('GymDetail', { gymId: g.gym.id });
            }}
          />
        ))}
        <Row
          title="Add gym"
          chevron={false}
          onPress={() => {
            rootNavigation.navigate('AddGym');
          }}
        />
      </Group>

      <SectionHeader title="Training" />
      <Group>
        <Row
          title={TRAINING_COPY.details}
          value={data.state === 'ready' ? (data.value.training?.details ?? null) : null}
          onPress={() => {
            navigation.navigate('TrainingDetails');
          }}
        />
        <Row
          title="Split"
          value={data.state === 'ready' ? (data.value.training?.split?.subtitle ?? null) : null}
          onPress={() => {
            // (D7) With a plan in use the split is the plan's: Library › Your plan.
            if (data.state === 'ready' && data.value.training?.split?.opens === 'your_plan') rootNavigation.dispatch(openYourPlan(newUuid()));
            else navigation.navigate('Split');
          }}
        />
        {/* (Ben, 28 Oct) Ben's default rests; `When short on time` is on that screen (build-22dec S5). */}
        <Row
          title={REST_TIMES_COPY.title}
          value={data.state === 'ready' ? (data.value.training?.rest ?? null) : null}
          onPress={() => {
            navigation.navigate('RestTimes');
          }}
        />
        {/* (Ben, 2 Nov) Exercise likes and dislikes: the plan in use's Any preferences (Plan setup and the coach edit the same). No builder plan in use: the row says so and doesn't open. */}
        <Row
          title={EXERCISE_PREF_COPY.title}
          value={data.state !== 'ready' || data.value.likes === null ? null : data.value.likes.kind === 'ready' ? EXERCISE_PREF_COPY.counts(data.value.likes.liked.length, data.value.likes.notPreferred.length) : data.value.likes.why === 'no_plan' ? EXERCISE_PREF_COPY.noPlan : EXERCISE_PREF_COPY.notThisPlan}
          disabled={data.state === 'ready' && data.value.likes?.kind !== 'ready'}
          onPress={() => {
            if (data.state === 'ready' && data.value.likes?.kind === 'ready') navigation.navigate('ExercisePrefs');
          }}
        />
        {/* (Ben, 1 Nov) Warm-ups round to easy-to-load weights (default on); today's warm-ups not yet done follow. */}
        {data.state === 'ready' && data.value.warmups !== null ? (
          <Row
            title={WARMUP_PREFS_COPY.simpleLoads}
            trailing={
              <AppSwitch
                accessibilityLabel={WARMUP_PREFS_COPY.simpleLoads}
                value={data.value.warmups.simpleLoads}
                onValueChange={(on) => {
                  const version = data.value.warmups?.version ?? 1;
                  void services.warmupPrefs.setSimpleLoads(on, version, newUuid()).finally(reload);
                }}
              />
            }
          />
        ) : null}
        {/* Ben, 20 Oct: `Targets hit 5 of last 6` on main lifts only, when on (this phone; default off). */}
        <Row
          title="Show targets hit"
          trailing={
            <AppSwitch
              accessibilityLabel="Show targets hit"
              value={prefs.targetsHit}
              onValueChange={(on) => {
                update({ targetsHit: on });
              }}
            />
          }
        />
      </Group>

      <SectionHeader title="Coach" />
      <Group>
        <Row
          title="ChatGPT plan"
          value={data.state === 'ready' ? profileCoachValue(data.value.coach) : null}
          onPress={() => {
            navigation.navigate('CoachConnection');
          }}
        />
        <Row
          title="Voice"
          value={voiceRowLine(prefs.voice, voiceCapability().speech)}
          onPress={() => {
            navigation.navigate('Voice');
          }}
        />
        <MorningReminderRow
          onPress={() => {
            navigation.navigate('MorningReminder');
          }}
        />
      </Group>

      {/* (Rule 10; Ben, 26 Oct; app review finding 13) Your data (personal) and Coaching knowledge (general) are separate groups, named as on Backup. */}
      <SectionHeader title={PROFILE_SECTIONS.yourData} />
      <Group>
        <Row
          title="Backup"
          value={backup?.text ?? null}
          {...(backup?.warning === true ? { icon: 'exclamationmark.triangle' as const, iconColor: 'status.warning' as const } : {})}
          onPress={() => {
            navigation.navigate('DataBackup');
          }}
        />
        {/* (Ben, 27 Oct; apple-health.md §2.1) Health data is Ben's own. */}
        <Row
          title="Apple Health"
          value={data.state === 'ready' ? data.value.health : null}
          onPress={() => {
            navigation.navigate('AppleHealth');
          }}
        />
        <Row
          title="Memory"
          value={data.state === 'ready' && data.value.memories !== null ? String(data.value.memories) : null}
          onPress={() => {
            navigation.navigate('Memory');
          }}
        />
        <Row
          title="Pain flags"
          value={data.state === 'ready' ? profilePainValue(data.value.pain.length) : null}
          onPress={() => {
            navigation.navigate('PainFlags');
          }}
        />
      </Group>

      <SectionHeader title={PROFILE_SECTIONS.knowledge} />
      <Group>
        <Row
          title="Playbook"
          onPress={() => {
            navigation.navigate('Playbook');
          }}
        />
      </Group>

      <SectionHeader title="App" />
      <Group>
        <Row
          title="App status"
          onPress={() => {
            navigation.navigate('AppStatus');
          }}
        />
        <Row
          title="Developer"
          onPress={() => {
            navigation.navigate('Developer');
          }}
        />
      </Group>
    </Screen>
  );
}
