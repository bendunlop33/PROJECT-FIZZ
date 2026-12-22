import { describe, expect, it } from 'vitest';

import { comparableItems, type LoggedItem } from '../src/index';

/** Which logged loads can be set against each other (review build-22dec, finding 2). */
const item = (equipmentId: string | null, equipmentKind: LoggedItem['equipmentKind'], convention: LoggedItem['convention'], imported = false): LoggedItem => ({ equipmentId, equipmentKind, convention, imported });

describe('comparable items', () => {
  it('stacks, assisted stacks and plate-loaded machines: the same item only', () => {
    for (const [kind, c] of [['weight_stack', 'stack'], ['assisted_stack', 'assistance'], ['plate_loaded_machine', 'added']] as const) {
      expect(comparableItems(item('a', kind, c), item('a', kind, c))).toBe(true);
      expect(comparableItems(item('a', kind, c), item('b', kind, c))).toBe(false);
      expect(comparableItems(item('a', kind, c), item(null, null, c, true))).toBe(true);
    }
  });
  it('bars, dumbbells and bodyweight: any gym, the same kind and convention', () => {
    expect(comparableItems(item('a', 'barbell', 'total'), item('b', 'barbell', 'total'))).toBe(true);
    expect(comparableItems(item('a', 'dumbbells', 'per_hand'), item('b', 'dumbbells', 'per_hand'))).toBe(true);
    expect(comparableItems(item('a', 'dumbbells', 'per_hand'), item('b', 'kettlebell', 'per_hand'))).toBe(false);
    expect(comparableItems(item(null, null, 'bodyweight'), item('b', 'bodyweight_station', 'bodyweight'))).toBe(true);
    expect(comparableItems(item('a', 'barbell', 'total'), item('a', 'barbell', 'per_hand'))).toBe(false);
  });
});
