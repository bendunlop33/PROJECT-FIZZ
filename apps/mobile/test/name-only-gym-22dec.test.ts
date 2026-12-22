import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildQuickGymDraft, equipmentOfRow, initQuickGymForm, quickGymFormInput, reduceQuickGymForm } from '@fizz/domain';

import type { AppServices } from '../src/services/app-services';
import { popupCellWrite } from '../src/workout/exercise-popup';
import { createHarness, setUpGym, type Harness } from './harness';

/** (build-22dec S5) A gym from its name: train there at once, a typed weight is learned there only, items can be removed. */

let h: Harness;
beforeEach(() => {
  h = createHarness('2026-12-22T17:00:00.000Z');
});
afterEach(async () => {
  await h.cleanup();
});

async function nameOnly(s: AppServices, name: string): Promise<string> {
  const form = reduceQuickGymForm(initQuickGymForm('kg', false), { kind: 'name', name });
  const gymId = h.ids();
  const r = await s.setup.saveGym({ gymId, name: form.name, draft: buildQuickGymDraft(quickGymFormInput(form)), setup: form.setup });
  if (!r.ok) throw new Error(r.message);
  return gymId;
}

describe('A gym with only a name', () => {
  it('trains there; a typed dumbbell is kept and learned at that gym only; existing gyms are unchanged; survives a relaunch', async () => {
    const { services: s } = await h.launch();
    const main = await setUpGym(h, s);
    const before = JSON.stringify((await s.gyms.detail(main))?.equipment);
    const gymId = await nameOnly(s, 'Work gym');
    const detail = await s.gyms.detail(gymId);
    expect(detail?.gym).toMatchObject({ name: 'Work gym', setup: 'full' });
    // Nothing is claimed as his: every item is still marked assumed.
    expect(detail?.equipment.every((e) => e.tag === 'Assumed')).toBe(true);
    // Adding a gym doesn't take over as the default.
    expect((await s.gyms.list()).find((g) => g.gym.isDefault)?.gym.id).toBe(main);

    const st = await s.workout.start({ gymId, opId: 'start-1', checkIn: { kind: 'skipped', atUtc: h.now().utc } });
    if (!st.ok) throw new Error(st.error.message);
    const sessionId = st.aggregate.session.id;
    const pick = (await s.workout.pickerExercises(sessionId, 'Incline dumbbell press')).find((p) => p.exercise.name === 'Incline dumbbell press');
    const added = await s.workout.addExercise({ sessionId, exerciseId: pick?.exercise.id ?? '', equipmentId: pick?.equipment[0]?.id ?? null, opId: 'add-1' });
    if (!added.ok) throw new Error(added.error.message);
    const a = added.aggregate;
    const row = a.exercises[0];
    const set = a.sets.find((x) => x.sessionExerciseId === row?.id && x.status === 'pending');
    const rack = row === undefined ? null : equipmentOfRow(a.session.equipmentSnapshot, row);
    if (row === undefined || set === undefined || rack === null) throw new Error('not set up');
    const w = popupCellWrite(a, set.id, 'kg', 33);
    if (w.kind !== 'planned' || w.learn == null) throw new Error(`expected a learn, got ${w.kind}`);
    const typed = await s.workout.dispatch(sessionId, { type: 'edit_planned_set', at: h.now(), opId: 'typed-1', setId: w.setId, expectedSetVersion: w.expectedSetVersion, patch: w.patch });
    expect(typed.ok && typed.aggregate.sets.find((x) => x.id === set.id)?.planned.load).toEqual({ value: 33, unit: 'kg', convention: 'per_hand' });
    expect(await s.gyms.learn(w.learn)).toMatchObject({ ok: true });

    await h.forceClose();
    const { services: s2 } = await h.launch();
    const learned = (await s2.gyms.item(rack.id))?.equipment;
    expect(learned?.kind === 'dumbbells' && learned.loads.includes(33)).toBe(true);
    expect(JSON.stringify((await s2.gyms.detail(main))?.equipment)).toBe(before);
  });

  it('saving the same new gym twice (a double tap) makes one gym', async () => {
    const { services: s } = await h.launch();
    await setUpGym(h, s);
    const draft = buildQuickGymDraft(quickGymFormInput(initQuickGymForm('kg', false)));
    const gymId = h.ids();
    await s.setup.saveGym({ gymId, name: 'Work gym', draft, setup: 'full' });
    await s.setup.saveGym({ gymId, name: 'Work gym', draft, setup: 'full' });
    expect((await s.gyms.list()).map((g) => [g.gym.name, g.items])).toEqual([['Main Gym', expect.any(Number)], ['Work gym', 13]]);
  });
});

describe('Remove from this gym', () => {
  it('gone from the gym and Make full gym, Undo brings it back, a stale or repeated remove is refused', async () => {
    const { services: s } = await h.launch();
    await setUpGym(h, s);
    const gymId = await nameOnly(s, 'Work gym');
    const find = async () => (await s.gyms.detail(gymId))?.equipment.find((e) => e.equipment.kind === 'trap_bar')?.equipment;
    const bar = await find();
    if (bar === undefined) throw new Error('no trap bar');
    expect(await s.gyms.removeItem({ gymId, equipmentId: bar.id, expectedVersion: bar.version + 1 })).toMatchObject({ ok: false, reason: 'stale' });
    const r = await s.gyms.removeItem({ gymId, equipmentId: bar.id, expectedVersion: bar.version });
    if (!r.ok) throw new Error(r.message);
    expect(await find()).toBeUndefined();
    expect((await s.gyms.detail(gymId))?.makeFull).toBeNull();
    expect(await s.gyms.removeItem({ gymId, equipmentId: bar.id, expectedVersion: bar.version })).toMatchObject({ ok: false, reason: 'nothing' });
    expect(await s.gyms.undoEdit(r.edit)).toEqual({ ok: true });
    expect(await find()).toMatchObject({ availability: 'available', detailsSource: 'preset', version: bar.version + 2 });
    expect((await s.gyms.detail(gymId))?.gym.missingKinds ?? []).toEqual([]);
  });
});
