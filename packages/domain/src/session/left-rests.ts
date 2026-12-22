import type { SessionAggregate, SessionCommand, WorkoutSet, ZonedTimestamp } from '@fizz/schemas';

import { REST_ROW_LABELS, type StartRestKey } from '../builder/effort';
import { sessionRounds } from './workout-edits';

/** One row of the workout's `Rest` sheet: the rest after its sets still to do. */
export interface LeftRestRow {
  key: StartRestKey;
  label: string;
  /** The next such set's rest. */
  seconds: number;
  setIds: string[];
}

/**
 * (Ben, 22 Dec) The Start sheet's rest rows for the sets left in a workout: same rows, same split (a main lift of
 * straight sets rests on `Top set`; a superset rests after its round). Warm-ups, drop sets, the rest before a drop and
 * done sets are never in one.
 */
export function leftRestRows(a: SessionAggregate, compound: (exerciseId: string) => boolean, main: ReadonlySet<string>): LeftRestRow[] {
  const rows = new Map<StartRestKey, WorkoutSet[]>();
  for (const r of sessionRounds(a)) {
    // A gym switch continues an exercise as a second row: not a superset.
    const superset = r.members.length > 1 && r.members.some((m) => m.supersetGroup !== null);
    for (const m of superset ? r.members.slice(-1) : r.members) {
      const sets = a.sets.filter((s) => s.sessionExerciseId === m.id && s.status !== 'deleted').sort((x, y) => x.index - y.index);
      sets.forEach((s, i) => {
        if (s.status !== 'pending' || s.setType === 'warmup' || s.setType === 'drop' || sets[i + 1]?.setType === 'drop') return;
        const key: StartRestKey = superset ? 'round' : s.setType === 'top' ? 'top' : s.setType === 'backoff' ? 'backoff' : main.has(m.exerciseId) ? 'top' : compound(m.exerciseId) ? 'workingCompound' : 'workingIsolation';
        rows.set(key, [...(rows.get(key) ?? []), s]);
      });
    }
  }
  return REST_ROW_LABELS.flatMap(({ key, label }) => {
    const sets = rows.get(key) ?? [];
    const first = sets[0];
    return first === undefined ? [] : [{ key, label, seconds: first.rest.seconds, setIds: sets.map((s) => s.id) }];
  });
}

/** A row's new rest as one versioned write for all its sets (rule 5). */
export function leftRestCommand(a: SessionAggregate, row: Pick<LeftRestRow, 'setIds'>, seconds: number, op: { opId: string; at: ZonedTimestamp }): Extract<SessionCommand, { type: 'set_rest_after' }> | null {
  const [setId, ...setIds] = row.setIds;
  return setId === undefined ? null : { type: 'set_rest_after', at: op.at, opId: op.opId, setId, setIds, seconds, scope: 'set', expectedVersion: a.session.version };
}
