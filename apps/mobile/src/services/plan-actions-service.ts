import { LIBRARY_CHANGES_COPY, localDateText, planActionsView, type PlanActionRow, type ThisBlockView } from '@fizz/domain';

import type { LibraryChangesData } from '../library/library-changes-service';
import type { PlanMusclesService } from './plan-muscles-service';

/**
 * (Ben, 7 Dec; plan-home-actions.md §B) Today's plan rows: reads the sources the Plan page already uses (changes,
 * muscles, deload, stalled lifts) and hands them to the pure `planActionsView`. All local, never the coach; one failed
 * read leaves out its own row only (never invented). Writes nothing.
 */
export interface PlanActionsDeps {
  changes: () => Promise<LibraryChangesData | null>;
  muscles: () => ReturnType<PlanMusclesService['summary']>;
  block: () => Promise<ThisBlockView | null>;
}

export interface PlanActionsRead {
  rows: PlanActionRow[];
}

export function createPlanActionsService(deps: PlanActionsDeps) {
  return {
    /**
     * `running`: a builder plan in use and not paused, no workout open (Today's own state); `blockDone` from Today's block
     * line; `dismissed` from device prefs.
     */
    async read(input: { running: boolean; blockDone: boolean; dismissed: Readonly<Record<string, string>> }): Promise<PlanActionsRead> {
      if (!input.running) return { rows: [] };
      const [changes, muscles, block] = await Promise.all([deps.changes().catch(() => null), deps.muscles().catch(() => null), deps.block().catch(() => null)]);
      const stalledNames = block === null || !block.current ? [] : block.rows.filter((r) => r.stalled).map((r) => r.name);
      const rows = planActionsView({
        running: true,
        blockDone: input.blockDone,
        changes: changes === null || changes.view.count === 0 ? null : { count: changes.view.count, text: changes.view.rowText ?? LIBRARY_CHANGES_COPY.row(changes.view.count), key: `${changes.view.reviewId ?? 'none'}:${String(changes.view.count)}:${[...changes.view.tweaks, ...changes.view.offers].map((r) => JSON.stringify(r.ref)).join(',')}` },
        muscles: muscles === null ? null : { flags: muscles.flags, key: muscles.key, canRebalance: muscles.canRebalance },
        deload: muscles === null || muscles.deload === null ? null : { week: muscles.deload.week, date: localDateText(muscles.deload.mondayLocalDate), planId: muscles.planId },
        stalled: stalledNames.length === 0 ? null : { names: stalledNames },
        dismissed: input.dismissed,
      });
      return { rows };
    },
  };
}

export type PlanActionsService = ReturnType<typeof createPlanActionsService>;
