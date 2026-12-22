import { useEffect, useRef, useState } from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ActionSheetIOS, View } from 'react-native';

import { DUMBBELL_STEPS, EQUIPMENT_KIND_LABEL, formatNumber, type EditableKind, type GymEdit } from '@fizz/domain';

import { haptic } from '../../device/haptics';
import { newUuid } from '../../device/runtime';
import { openWorkoutToCheckGym } from '../../navigation/actions';
import type { ProfileStackParams } from '../../navigation/types';
import { useDataChanged, useScreenData, useServices } from '../../shell/context';
import { AppText, Group, Row, Screen, SectionHeader, StatusLine, TextButton, Toast } from '../../ui';

const KINDS: EditableKind[] = ['barbell', 'dumbbells', 'weight_stack', 'assisted_stack', 'plate_loaded_machine', 'bodyweight_station', 'bench', 'rack', 'kettlebell', 'ez_bar', 'trap_bar', 'smith_machine'];

const SETUP_WORD = { full: 'Full gym', small: 'Hotel / small', home: 'Home' } as const;

/**
 * Gym detail (gym-editor.md §2.2; ADR 0029): the gym's equipment with what
 * each can make, `Assumed` on items Ben hasn't confirmed, `Make full gym`
 * (keeps his items, adds the rest assumed; Undo), the exercises he marked
 * `Not at this gym` with `Put back`, and `Add equipment`.
 */
export function GymDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParams>>();
  const { gymId, removed } = useRoute<RouteProp<ProfileStackParams, 'GymDetail'>>().params;
  const services = useServices();
  const changed = useDataChanged();
  const [data, reload] = useScreenData((s) => s.gyms.detail(gymId));
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  // `Remove from this gym` in the editor comes back here with its Undo, once per removal.
  const shown = useRef<GymEdit | null>(null);
  useEffect(() => {
    if (removed === undefined || shown.current === removed) return;
    shown.current = removed;
    setToast({ text: 'Removed', undo: undoOf(removed) });
  });
  if (data.state === 'loading') return <Screen quiet>{null}</Screen>;
  if (data.state === 'error' || data.value === null) {
    return (
      <Screen quiet>
        <StatusLine icon="exclamationmark.triangle" tone="warning" text={data.state === 'error' ? `Couldn’t open this gym. ${data.message}` : 'This gym wasn’t found.'} action={<TextButton label="Try again" onPress={reload} />} />
      </Screen>
    );
  }
  const { gym, equipment, inUseByWorkout, unit, makeFull, notHere } = data.value;

  function addEquipment() {
    const options = [...KINDS.map((k) => EQUIPMENT_KIND_LABEL[k]), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Add equipment', options, cancelButtonIndex: KINDS.length }, (i) => {
      const kind = KINDS[i];
      if (kind) navigation.navigate('EquipmentEditor', { gymId, equipmentId: newUuid(), kind, isNew: true });
    });
  }

  /** Versioned: refused once anything changed since. */
  function undoOf(edit: GymEdit) {
    return () => {
      void services.gyms.undoEdit(edit).then((r) => {
        setToast({ text: r.ok ? 'Undone' : r.message });
        changed();
        reload();
      });
    };
  }

  /** A gym edit's toast with Undo. */
  function done(text: string, edit: GymEdit) {
    haptic('commit');
    changed();
    reload();
    setToast({ text, undo: undoOf(edit) });
  }

  function run(work: () => Promise<{ ok: true; edit: GymEdit } | { ok: false; message: string }>, text: string) {
    if (busy) return;
    setBusy(true);
    void work()
      .then((r) => {
        if (r.ok) done(text, r.edit);
        else setToast({ text: r.message });
      })
      .finally(() => {
        setBusy(false);
      });
  }

  /** (Ben, 7 Nov; ADR 0041) `Use current location` / `Clear`: one fix saved on the gym, so Today can pick it. */
  function setLocation(clear: boolean) {
    if (busy) return;
    setBusy(true);
    void (clear ? services.gymLocation.clear(gymId) : services.gymLocation.setFromCurrentLocation(gymId))
      .then((r) => {
        if (!r.ok) {
          setToast({ text: r.message });
          return;
        }
        haptic('commit');
        changed();
        reload();
        setToast({ text: clear ? 'Location cleared' : 'Location set' });
      })
      .catch(() => {
        setToast({ text: 'Couldn’t save. Try again.' });
      })
      .finally(() => {
        setBusy(false);
      });
  }

  function makeFullGym() {
    if (makeFull === null) return;
    if (!makeFull.needsDumbbellStep) {
      run(() => services.gyms.makeFull({ gymId, dumbbellStep: unit === 'kg' ? 2.5 : 5 }), 'Full gym');
      return;
    }
    const steps = DUMBBELL_STEPS[unit];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Dumbbells go up in', options: [...steps.map((s) => `${formatNumber(s)} ${unit}`), 'Cancel'], cancelButtonIndex: steps.length }, (i) => {
      const step = steps[i];
      if (step !== undefined) run(() => services.gyms.makeFull({ gymId, dumbbellStep: step }), 'Full gym');
    });
  }

  const about = [gym.isDefault ? 'Default' : null, gym.setup === undefined ? null : SETUP_WORD[gym.setup]].filter((x): x is NonNullable<typeof x> => x !== null).join(', ');
  return (
    <Screen quiet toast={toast ? <Toast text={toast.text} {...(toast.undo ? { action: 'Undo', onAction: toast.undo } : {})} /> : null}>
      <View style={{ gap: 4 }}>
        <AppText variant="title1" accessibilityRole="header">
          {gym.name}
        </AppText>
        {about === '' ? null : (
          <AppText variant="callout" color="text.secondary">
            {about}
          </AppText>
        )}
      </View>
      {inUseByWorkout ? (
        <StatusLine
          icon="info.circle"
          tone="info"
          // Design pass 6.10 (minimal-copy O18): the state in a word; the action says the rest.
          text="In use today"
          action={
            <TextButton
              label="Use changes today"
              onPress={() => {
                // Opens `Use updated …` on the workout; nothing changes until Apply (gym-switch §2.3).
                navigation.dispatch(openWorkoutToCheckGym(gymId, newUuid()));
              }}
            />
          }
        />
      ) : null}
      {/* (Ben, 21 Nov) Location first on each gym, so it's found. */}
      {services.gymLocation.available() ? (
        <Group>
          {gym.location === undefined ? (
            <Row title="Use current location" chevron={false} disabled={busy} onPress={() => { setLocation(false); }} />
          ) : (
            <Row
              title="Location set"
              trailing={<TextButton label="Clear" disabled={busy} onPress={() => { setLocation(true); }} />}
            />
          )}
        </Group>
      ) : null}
      <SectionHeader title="Equipment" />
      {equipment.length === 0 ? (
        <AppText variant="callout" color="text.secondary">
          No equipment yet
        </AppText>
      ) : (
        <Group>
          {equipment.map((e) => (
            <Row
              key={e.equipment.id}
              title={e.equipment.name}
              subtitle={e.line}
              value={e.tag}
              onPress={() => {
                navigation.navigate('EquipmentEditor', { gymId, equipmentId: e.equipment.id, kind: e.equipment.kind, isNew: false });
              }}
            />
          ))}
        </Group>
      )}
      <Group>
        {makeFull !== null ? <Row title="Make full gym" chevron={false} disabled={busy} onPress={makeFullGym} /> : null}
        <Row title="Add equipment" chevron={false} onPress={addEquipment} />
      </Group>
      {notHere.length > 0 ? (
        <>
          <SectionHeader title="Not at this gym" />
          <Group>
            {notHere.map((x) => (
              <Row
                key={x.exerciseId}
                title={x.name}
                trailing={
                  <TextButton
                    label="Put back"
                    disabled={busy}
                    onPress={() => {
                      run(() => services.gyms.putBack({ gymId, exerciseId: x.exerciseId }), `${x.name}: back`);
                    }}
                  />
                }
              />
            ))}
          </Group>
        </>
      ) : null}
    </Screen>
  );
}
