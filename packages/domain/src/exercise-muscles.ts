import type { Exercise } from '@fizz/schemas';

/**
 * (22 Dec: Plan › Muscles read `Triceps 0` with nothing from other lifts beside 10 chest and 10 shoulder sets) The
 * starter exercises (bench press, shoulder press, rows, pulldown and so on) were saved without the muscles they also
 * work, and a saved row is never rewritten. Read on its own, such a row gives other muscles nothing. Everything that
 * counts muscles reads its exercises through here, so a missing list comes from the bundled catalogue. Pure; the
 * stored rows are not changed, and a list that is there (even an empty one) is kept as it is.
 */
type Muscled = Pick<Exercise, 'primaryMuscles' | 'secondaryMuscles'>;

export function withCatalogueMuscles<T extends Muscled>(row: T, bundled: Muscled | null | undefined): T {
  if (bundled == null) return row;
  const primary = row.primaryMuscles.length === 0 && bundled.primaryMuscles.length > 0;
  const secondary = row.secondaryMuscles === undefined && bundled.secondaryMuscles !== undefined;
  if (!primary && !secondary) return row;
  return { ...row, ...(primary ? { primaryMuscles: bundled.primaryMuscles } : {}), ...(secondary ? { secondaryMuscles: bundled.secondaryMuscles } : {}) };
}

/** The saved exercises with their muscles filled in, then the catalogue's not saved yet. */
export function exercisePool(stored: readonly Exercise[], catalogue: readonly Exercise[]): Exercise[] {
  const byId = new Map(catalogue.map((e) => [e.id, e] as const));
  const byKey = new Map(catalogue.flatMap((e) => (e.catalogueKey == null ? [] : [[e.catalogueKey, e] as const])));
  const have = new Set(stored.map((e) => e.id));
  return [...stored.map((e) => withCatalogueMuscles(e, byId.get(e.id) ?? (e.catalogueKey == null ? undefined : byKey.get(e.catalogueKey)))), ...catalogue.filter((e) => !have.has(e.id))];
}
