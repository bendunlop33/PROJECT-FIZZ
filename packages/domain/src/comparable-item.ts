import type { EquipmentKind, LoadConvention } from '@fizz/schemas';
import { isPlatesAddedKind } from './plates-added';

/**
 * (Review build-22dec, finding 2) Whether loads logged on two items can be set against each other: the one test behind a
 * review's win, comparison and counted lines, the Training review's lift lines and Progress's change figures.
 *
 * - Stacks, assisted stacks and plate-loaded machines differ machine to machine: only the same item compares, as the
 *   next-target rule's `matchesEquipment` and Progress's lift lines have it.
 * - Bars, dumbbells and bodyweight weigh the same at every gym: the same kind and load convention compares.
 * - An imported (FitNotes) row has no item recorded and matches any, as `matchesEquipment` has it (B7).
 */
export interface LoggedItem {
  equipmentId: string | null;
  equipmentKind: EquipmentKind | null;
  convention: LoadConvention;
  imported?: boolean;
}

/** A load that only means something on the machine it was logged on. */
export function isMachineLoad(convention: LoadConvention, kind: EquipmentKind | null): boolean {
  return convention === 'stack' || convention === 'assistance' || isPlatesAddedKind(kind);
}

export function comparableItems(a: LoggedItem, b: LoggedItem): boolean {
  if (a.convention !== b.convention) return false;
  if (a.imported === true || b.imported === true) return true;
  if (isMachineLoad(a.convention, a.equipmentKind) || isMachineLoad(b.convention, b.equipmentKind)) return a.equipmentId === b.equipmentId;
  return a.equipmentKind === null || b.equipmentKind === null || a.equipmentKind === b.equipmentKind;
}
