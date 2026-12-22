import { describe, expect, it } from 'vitest';

import type { Gym } from '@fizz/schemas';
import {
  applyEquipmentForm,
  buildQuickGymDraft,
  equipmentFormChanged,
  equipmentHeadline,
  formFromEquipment,
  fullPlateSet,
  initQuickGymForm,
  isFullPlateSet,
  newEquipmentForm,
  planMakeFullGym,
  planRemoveItem,
  plateRows,
  quickGymFormInput,
  quickGymFormRows,
  smallestPlateChoices,
  stepBarMass,
  stepPlates,
  summariseLoads,
} from '../src';
import { barbell, dumbbells, GYM, idGen, OWNER, T0 } from './fixtures';

/** (build-22dec S5) Full set / Limited plates, a gym from a name alone, Remove from this gym. */

const meta = { id: '00000000-0000-4000-8000-000000000901', ownerId: OWNER, gymId: GYM, atUtc: T0 };
const gym = (over: Partial<Gym> = {}): Gym => ({ id: GYM, ownerId: OWNER, version: 3, createdAtUtc: T0, updatedAtUtc: T0, name: 'Main gym', isDefault: true, ...over });

describe('Full set and Limited', () => {
  it('an existing item with its own counts is Limited and keeps them until he taps', () => {
    const f = formFromEquipment(barbell());
    if (f.kind !== 'barbell') throw new Error('kind');
    expect(isFullPlateSet(f.plates, 'kg')).toBe(false);
    expect(equipmentHeadline(barbell())).toBe('Up to 187.5 kg');
    expect(equipmentFormChanged(f, { ...f, plates: plateRows(f.plates, 'kg') })).toBe(false);
  });

  it.each([
    ['kg', 1.25, [25, 20, 15, 10, 5, 2.5, 1.25], 2.5],
    ['kg', 0.5, [25, 20, 15, 10, 5, 2.5, 1.25, 0.5], null],
    ['kg', 2.5, [25, 20, 15, 10, 5, 2.5], 5],
    ['lb', 2.5, [45, 35, 25, 10, 5, 2.5], 5],
  ] as const)('Full set in %s down to %s', (unit, small, sizes, step) => {
    const plates = fullPlateSet([], unit, small);
    expect(plates).toEqual(sizes.map((mass) => ({ mass, count: 8 })));
    expect(isFullPlateSet(plates, unit)).toBe(true);
    const r = applyEquipmentForm({ ...newEquipmentForm('barbell', unit), plates } as never, null, meta);
    if (!r.ok) throw new Error(r.problems.join());
    if (step !== null) expect(equipmentHeadline(r.equipment)).toBe(`Goes up in ${String(step)} ${unit} steps`);
    // The headline is never a made-up step: it's the usual gap between loads the bar really makes.
    expect(equipmentHeadline(r.equipment)).toContain(String(summariseLoads(r.equipment).usualStep));
  });

  it('Full set keeps his odd sizes and larger counts, and drops smaller plates; a max still shows', () => {
    const own = [{ mass: 50, count: 2 }, { mass: 20, count: 12 }, { mass: 0.5, count: 2 }];
    const plates = fullPlateSet(own, 'kg', 1.25);
    expect(plates.slice(0, 3)).toEqual([{ mass: 50, count: 2 }, { mass: 25, count: 8 }, { mass: 20, count: 12 }]);
    expect(plates.some((p) => p.mass === 0.5)).toBe(false);
    expect(equipmentHeadline(barbell({ plates, maxLoad: 200 }))).toBe('Goes up in 2.5 kg steps, up to 200 kg');
    expect(smallestPlateChoices('kg', [{ mass: 0.25, count: 2 }])).toEqual([0.25, 0.5, 1.25, 2.5]);
    expect(isFullPlateSet([{ mass: 25, count: 8 }], 'kg')).toBe(false);
    expect(isFullPlateSet([], 'kg')).toBe(false);
  });

  it('pairs step by two plates, a horn by one; never below none', () => {
    const at = (p: ReturnType<typeof plateRows>, m: number) => p.find((x) => x.mass === m)?.count;
    expect(at(stepPlates([{ mass: 20, count: 4 }], 'kg', 20, 1, 2), 20)).toBe(6);
    expect(at(stepPlates([{ mass: 20, count: 3 }], 'kg', 20, 1, 2), 20)).toBe(4);
    expect(at(stepPlates([{ mass: 20, count: 3 }], 'kg', 20, -1, 2), 20)).toBe(2);
    expect(at(stepPlates([{ mass: 20, count: 3 }], 'kg', 20, 1, 1), 20)).toBe(4);
    expect(at(stepPlates([], 'kg', 20, -1, 2), 20)).toBe(0);
  });

  it('the bar steps by 2.5 kg / 5 lb, an unusual bar onto the grid', () => {
    expect([stepBarMass(20, 'kg', 1), stepBarMass(20, 'kg', -1), stepBarMass(21.3, 'kg', 1), stepBarMass(21.3, 'kg', -1), stepBarMass(0, 'kg', -1), stepBarMass(45, 'lb', 1), stepBarMass(null, 'kg', 1)]).toEqual([22.5, 17.5, 22.5, 20, null, 50, 2.5]);
  });

  it('Save compares content: a reordered plate list or a trimmed name is no change', () => {
    const f = newEquipmentForm('barbell', 'kg');
    if (f.kind !== 'barbell') throw new Error('kind');
    expect(equipmentFormChanged(f, { ...f, name: `${f.name} `, plates: [...f.plates].reverse() })).toBe(false);
    expect(equipmentFormChanged(f, { ...f, barMass: 15 })).toBe(true);
    const d = formFromEquipment(dumbbells());
    expect(equipmentFormChanged(d, { ...d, missing: [10] } as never)).toBe(true);
  });
});

describe('A gym from its name alone', () => {
  it.each(['kg', 'lb'] as const)('%s: nothing to answer; every bar has a full set, all marked assumed', (unit) => {
    const f = initQuickGymForm(unit, false);
    expect(quickGymFormRows(f)).toMatchObject({ max: false, step: false, extras: false });
    const items = buildQuickGymDraft(quickGymFormInput(f)).items.map((i) => i.equipment);
    const barred = items.flatMap((e) => ('plates' in e ? [isFullPlateSet(e.plates, unit)] : []));
    expect(barred.length).toBeGreaterThan(3);
    expect(barred.every(Boolean)).toBe(true);
    expect(items.every((e) => e.detailsSource === 'preset')).toBe(true);
  });
});

describe('Remove from this gym', () => {
  it('retires the item; the last of its kind is remembered, so Make full gym leaves it out', () => {
    const bar = barbell();
    const edit = planRemoveItem({ gym: gym(), item: bar, equipment: [bar, dumbbells()], atUtc: T0 });
    expect(edit).toMatchObject({ gym: { after: { missingKinds: ['barbell'], version: 4 } }, equipment: [{ before: { version: bar.version }, after: { availability: 'retired', version: bar.version + 1 } }] });
    if (!edit?.gym) throw new Error('edit');
    const full = planMakeFullGym({ gym: edit.gym.after, equipment: edit.equipment.map((e) => e.after), unit: 'kg', dumbbellStep: 2.5, atUtc: T0, newId: idGen(700) });
    expect(full.kind === 'edit' && full.edit.equipment.some((e) => e.after.kind === 'barbell')).toBe(false);
  });
  it('one of two leaves the gym as it was; a removed item isn’t removed twice', () => {
    const bar = barbell();
    const second = barbell({ id: '00000000-0000-4000-8000-000000000555' });
    expect(planRemoveItem({ gym: gym(), item: bar, equipment: [bar, second], atUtc: T0 })).toMatchObject({ gym: null });
    expect(planRemoveItem({ gym: gym(), item: { ...bar, availability: 'retired' }, equipment: [bar], atUtc: T0 })).toBeNull();
  });
});
