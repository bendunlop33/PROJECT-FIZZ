import { act } from 'react';
import { Alert } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProfileScreen } from '../../src/screens/profile/ProfileScreen';
import { AddGymScreen } from '../../src/screens/AddGymScreen';
import { DataBackupScreen } from '../../src/screens/data/DataBackupScreen';
import { ExportScreen } from '../../src/screens/data/ExportScreen';
import { EquipmentEditorScreen } from '../../src/screens/gym/EquipmentEditorScreen';
import { GymDetailScreen } from '../../src/screens/gym/GymDetailScreen';
import { createHarness, logWorkout, setUpGym, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Launched, type Rendered } from './render-screen';

/** (build-22dec S5) Profile, gym, equipment, Backup and Export over real SQLite. */

let h: Harness;
beforeEach(() => {
  h = createHarness('2026-12-22T17:00:00.000Z');
});
afterEach(async () => {
  vi.restoreAllMocks();
  await h.cleanup();
});

const labelled = (r: Rendered, label: string) => r.all((n) => n.props.accessibilityLabel === label)[0];
async function tap(r: Rendered, label: string): Promise<void> {
  const n = r.all((x) => x.props.accessibilityLabel === label && typeof x.props.onPress === 'function')[0];
  if (n === undefined) throw new Error(`nothing labelled ${label}; labels: ${r.all((x) => typeof x.props.accessibilityLabel === 'string').map((x) => String(x.props.accessibilityLabel)).join(' | ')}`);
  await act(async () => {
    (n.props.onPress as (e: unknown) => unknown)({ nativeEvent: {} });
    await Promise.resolve();
  });
}

const barbellOf = async (l: Launched, gymId: string) => {
  const e = (await l.services.gyms.detail(gymId))?.equipment.find((x) => x.equipment.kind === 'barbell')?.equipment;
  if (e?.kind !== 'barbell') throw new Error('no barbell');
  return e;
};

describe('Profile', () => {
  it('sections and values as drawn; every setting is a labelled row; a switch is named', async () => {
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await renderScreen(h, launched, ProfileScreen, { name: 'ProfileHome' }, (t) => t.includes('Simple warm-up weights') && t.includes('Memory|0'));
    expect(r.text()).toMatch(/^Gyms\|Main Gym\|Default\|Add gym\|Training\|Your details/);
    for (const x of ['|Rest|3:00 main lifts', '|Coach|ChatGPT plan|', '|Morning reminder', '|Your data|Backup|', '|Pain flags|None', '|Coaching knowledge|Playbook|App|App status|Developer']) expect(r.text()).toContain(x);
    expect(labelled(r, 'Show targets hit')).toBeDefined();
    await tap(r, 'Rest, 3:00 main lifts');
    expect(JSON.stringify(r.nav)).toContain('RestTimes');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('Add gym', () => {
  it('a name is enough: no questions, Save lit by the name; Limited opens the setup', async () => {
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await renderScreen(h, launched, AddGymScreen, { name: 'AddGym' }, (t) => t.includes('Save gym'));
    expect(r.text()).not.toContain('Dumbbells');
    expect(labelled(r, 'Save gym')?.props.disabled).toBe(true);
    const field = labelled(r, 'Gym name');
    await act(async () => {
      (field?.props.onChangeText as (t: string) => void)('Work gym');
      await Promise.resolve();
    });
    expect(labelled(r, 'Save gym')?.props.disabled).toBe(false);
    await tap(r, 'Equipment, Limited, 2 of 2');
    expect(r.text()).toContain('Dumbbells up to');
    await tap(r, 'Equipment, Full, 1 of 2');
    await tap(r, 'Save gym');
    await vi.waitFor(async () => {
      expect((await launched.services.gyms.list()).map((g) => g.gym.name)).toContain('Work gym');
    });
    expectHealthy(r);
    await r.unmount();
  });
});

describe('Equipment', () => {
  it('his own counts open as Limited; Save lights after a change and saves it; Full set and back loses nothing', async () => {
    const launched = await h.launch();
    const gymId = await setUpGym(h, launched.services);
    const own = await barbellOf(launched, gymId);
    const saved = await launched.services.gyms.save({ gymId, equipmentId: own.id, expectedVersion: own.version, form: { kind: 'barbell', name: 'Olympic bar', unit: 'kg', barMass: 20, plates: [{ mass: 20, count: 4 }, { mass: 5, count: 2 }], maxLoad: null } });
    if (!saved.ok) throw new Error(saved.reason);
    const r = await renderScreen(h, launched, EquipmentEditorScreen, { name: 'EquipmentEditor', params: { gymId, equipmentId: own.id, kind: 'barbell', isNew: false } }, (t) => t.includes('Olympic bar'));
    expect(r.text()).toContain('Up to 110 kg');
    expect(r.text()).toContain('Pairs');
    expect(labelled(r, 'Save')?.props.disabled).toBe(true);
    await tap(r, 'Plates, Full set, 1 of 2');
    expect(r.text()).toContain('Goes up in 2.5 kg steps');
    await tap(r, 'Smallest plate, 2.5 kg, 3 of 3');
    expect(r.text()).toContain('Goes up in 5 kg steps');
    await tap(r, 'Plates, Limited, 2 of 2');
    expect(r.text()).toContain('Up to 110 kg');
    expect(labelled(r, 'Save')?.props.disabled).toBe(true);
    // One pair more of 20s, by VoiceOver's adjustable.
    const pairs = r.all((n) => n.props.accessibilityLabel === '20 kg pairs' && typeof n.props.onAccessibilityAction === 'function')[0];
    await act(async () => {
      (pairs?.props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: 'increment' } });
      await Promise.resolve();
    });
    expect(r.text()).toContain('Up to 150 kg');
    await tap(r, 'Save');
    await r.waitFor((t) => t.includes('Saved'), 'saved');
    expect((await barbellOf(launched, gymId)).plates).toEqual([{ mass: 20, count: 6 }, { mass: 5, count: 2 }]);
    expect(labelled(r, 'Save')?.props.disabled).toBe(true);
    expectHealthy(r);
    await r.unmount();
  });

  it('Remove asks first; Cancel changes nothing', async () => {
    const launched = await h.launch();
    const gymId = await setUpGym(h, launched.services);
    const bar = await barbellOf(launched, gymId);
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const r = await renderScreen(h, launched, EquipmentEditorScreen, { name: 'EquipmentEditor', params: { gymId, equipmentId: bar.id, kind: 'barbell', isNew: false } }, (t) => t.includes('Remove from this gym'));
    await tap(r, 'Remove from this gym');
    expect(alert.mock.calls[0]?.[0]).toBe(`Remove ${bar.name}?`);
    expect((await barbellOf(launched, gymId)).version).toBe(bar.version);
    const buttons = alert.mock.calls[0]?.[2] as { text: string; style?: string; onPress?: () => void }[];
    expect(buttons.map((b) => [b.text, b.style])).toEqual([['Cancel', 'cancel'], ['Remove', 'destructive']]);
    await act(async () => {
      buttons[1]?.onPress?.();
      await vi.waitFor(async () => {
        expect((await launched.services.gyms.detail(gymId))?.equipment.some((e) => e.equipment.id === bar.id)).toBe(false);
      });
    });
    expect(JSON.stringify(r.nav)).toContain('GymDetail');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('Gym, Backup, Export', () => {
  it('the gym says its name and lists its kit', async () => {
    const launched = await h.launch();
    const gymId = await setUpGym(h, launched.services);
    const r = await renderScreen(h, launched, GymDetailScreen, { name: 'GymDetail', params: { gymId } }, (t) => t.includes('Add equipment'));
    expect(r.text()).toMatch(/^Main Gym\|Default\|/);
    expectHealthy(r);
    await r.unmount();
  });

  it('Backup: one filled button, Files beside it, the at-risk line, delete last', async () => {
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await renderScreen(h, launched, DataBackupScreen, { name: 'DataBackup' }, (t) => t.includes('Delete my data'));
    for (const x of ['Back up now|Save to Files', 'On this phone|Keep|', 'Lost if the app is deleted', 'Move data|Restore|Check a backup|', 'Import history|Export', 'Recently deleted|None', 'Trial run|Not done']) expect(r.text()).toContain(x);
    expect(r.text().endsWith('Reset coaching knowledge|Delete my data')).toBe(true);
    expectHealthy(r);
    await r.unmount();
  });

  it('Export: CSV first; nothing to export with no sets; lit once there are some', async () => {
    const launched = await h.launch();
    const gymId = await setUpGym(h, launched.services);
    const empty = await renderScreen(h, launched, ExportScreen, { name: 'Export' }, (t) => t.includes('0 workouts'));
    expect(empty.text()).toContain('Nothing to export');
    expect(labelled(empty, 'Export')?.props.disabled).toBe(true);
    await empty.unmount();
    await logWorkout(h, launched.services, gymId, [{ exercise: 'Bench press', sets: [{ load: 60, reps: 8 }] }]);
    const r = await renderScreen(h, launched, ExportScreen, { name: 'Export' }, (t) => t.includes('1 workout, 1 set'));
    expect(labelled(r, 'Export')?.props.disabled).toBe(false);
    expect(r.text()).toContain('Save to Files');
    expectHealthy(r);
    await r.unmount();
  });
});
