import type { MuscleFlag } from './plan-muscles';
import { PLAN_MUSCLE_GROUPS } from './muscle-sets';

/**
 * (Ben, 7 Dec; docs/design/plan-home-actions.md §B) The plan's actions as Today lists them: one pure rule for which
 * rows show, their words and their shared sheet. No cap (Ben, 7 Dec): every row shows. A row is a pointer to a screen
 * that already carries Apply, Skip and Undo; nothing here writes. `Catch up` and `Review now` never reach Today.
 */

export type PlanActionKind = 'block_done' | 'changes' | 'muscles' | 'deload' | 'stalled';

/** Where a row's primary action goes; the screen maps these to its navigation (the domain knows no routes). */
export type PlanActionTarget = 'block_review' | 'changes' | 'muscles' | 'plan' | 'block_progress';

export interface PlanActionSheet {
  title: string;
  rows: readonly { label: string; value: string }[];
  primary: string;
  secondary: string;
}

export interface PlanActionRow {
  key: PlanActionKind;
  title: string;
  /** The verb shown at the right (text, never colour alone). */
  verb: string;
  target: PlanActionTarget;
  /** `✕` hides the row until this changes (B.5). */
  dismissKey: string;
  /** null: the row opens its target directly (Block done); else the one shared sheet. */
  sheet: PlanActionSheet | null;
  accessibilityLabel: string;
}

export const PLAN_ACTIONS_COPY = {
  head: 'Plan',
  blockDone: 'Block done',
  startNext: 'Start next block',
  open: 'Open',
  rebalance: 'Rebalance',
  view: 'View',
  close: 'Close',
  dismiss: 'Dismiss',
  low: 'low',
  high: 'high',
  stalled: (n: number) => (n === 1 ? '1 lift stalled' : `${String(n)} lifts stalled`),
  deload: (week: number) => `Week ${String(week)} is a deload`,
  lighter: 'Lighter, fewer sets',
  starts: 'Starts',
  showWeek: (week: number) => `Show week ${String(week)}`,
  openBlock: 'Open block',
  planned: (sets: number) => `${String(sets)} ${sets === 1 ? 'set' : 'sets'} a week planned`,
} as const;

export interface PlanActionsInput {
  /** Plan running (not paused, not none) and no workout open: else no rows at all. */
  running: boolean;
  blockDone: boolean;
  /** The Changes screen's count (`LibraryChangesView.count`), its row text and its content key. */
  changes: { count: number; text: string; key: string } | null;
  /** The typical week's flags (below, above) and the plan's own key. Null: no goal or plan. */
  muscles: { flags: readonly Pick<MuscleFlag, 'group' | 'direct' | 'range' | 'status'>[]; key: string; canRebalance: boolean } | null;
  /** The block's next week when it is a deload and this one is not; `date` is the display text (`Mon 14 Dec`). */
  deload: { week: number; date: string; planId: string } | null;
  /** Stalled main lifts in the current block, with the key of the set. */
  stalled: { names: readonly string[] } | null;
  /** Dismissals: kind -> the key it was dismissed at. */
  dismissed: Readonly<Record<string, string>>;
}

/** `Biceps low`, `Biceps, Calves low`, `Chest high`, `Biceps low · Chest high`. Null: nothing flagged. */
export function muscleActionTitle(flags: readonly Pick<MuscleFlag, 'group' | 'status'>[]): string | null {
  const low = PLAN_MUSCLE_GROUPS.filter((m) => flags.some((f) => f.group === m && f.status === 'below'));
  const high = PLAN_MUSCLE_GROUPS.filter((m) => flags.some((f) => f.group === m && f.status === 'above'));
  const parts = [low.length > 0 ? `${low.join(', ')} ${PLAN_ACTIONS_COPY.low}` : null, high.length > 0 ? `${high.join(', ')} ${PLAN_ACTIONS_COPY.high}` : null].filter((x): x is string => x !== null);
  return parts.length === 0 ? null : parts.join(' · ');
}

const sheetOf = (title: string, rows: PlanActionSheet['rows'], primary: string): PlanActionSheet => ({ title, rows, primary, secondary: PLAN_ACTIONS_COPY.close });

/** All of Today's plan rows in order (Block done first), with the dismissed ones left out. Pure. */
export function planActionsView(input: PlanActionsInput): PlanActionRow[] {
  if (!input.running) return [];
  const rows: PlanActionRow[] = [];

  if (input.blockDone) {
    rows.push({ key: 'block_done', title: PLAN_ACTIONS_COPY.blockDone, verb: PLAN_ACTIONS_COPY.startNext, target: 'block_review', dismissKey: 'block', sheet: null, accessibilityLabel: `${PLAN_ACTIONS_COPY.blockDone}. Opens the block review` });
  }

  if (input.changes !== null && input.changes.count > 0) {
    const t = input.changes.text;
    rows.push({ key: 'changes', title: t, verb: PLAN_ACTIONS_COPY.open, target: 'changes', dismissKey: input.changes.key, sheet: sheetOf(t, [{ label: t, value: String(input.changes.count) }], PLAN_ACTIONS_COPY.open), accessibilityLabel: `${t}. ${PLAN_ACTIONS_COPY.open}` });
  }

  const title = input.muscles === null ? null : muscleActionTitle(input.muscles.flags);
  if (input.muscles !== null && title !== null) {
    const m = input.muscles;
    const verb = m.canRebalance ? PLAN_ACTIONS_COPY.rebalance : PLAN_ACTIONS_COPY.view;
    const lines = m.flags.map((f) => ({ label: f.group, value: `${PLAN_ACTIONS_COPY.planned(f.direct)} · ${f.status === 'above' ? 'above' : 'aim'} ${f.status === 'above' ? String(f.range.max) : `${String(f.range.min)}–${String(f.range.max)}`}` }));
    rows.push({ key: 'muscles', title, verb, target: 'muscles', dismissKey: m.key, sheet: sheetOf(title, lines, verb), accessibilityLabel: `${title}. ${verb}` });
  }

  if (input.deload !== null) {
    const d = input.deload;
    const t = PLAN_ACTIONS_COPY.deload(d.week);
    rows.push({ key: 'deload', title: t, verb: PLAN_ACTIONS_COPY.view, target: 'plan', dismissKey: `${d.planId}:${String(d.week)}`, sheet: sheetOf(t, [{ label: PLAN_ACTIONS_COPY.lighter, value: '' }, { label: PLAN_ACTIONS_COPY.starts, value: d.date }], PLAN_ACTIONS_COPY.showWeek(d.week)), accessibilityLabel: `${t}. ${PLAN_ACTIONS_COPY.view}` });
  }

  if (input.stalled !== null && input.stalled.names.length > 0) {
    const names = [...input.stalled.names];
    const t = PLAN_ACTIONS_COPY.stalled(names.length);
    rows.push({ key: 'stalled', title: t, verb: PLAN_ACTIONS_COPY.view, target: 'block_progress', dismissKey: [...names].sort().join('|'), sheet: sheetOf(t, names.map((n) => ({ label: n, value: '' })), PLAN_ACTIONS_COPY.openBlock), accessibilityLabel: `${t}. ${PLAN_ACTIONS_COPY.view}` });
  }

  return rows.filter((r) => input.dismissed[r.key] !== r.dismissKey);
}
