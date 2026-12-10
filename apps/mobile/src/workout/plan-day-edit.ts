import { DAY_SHEET_COPY } from '@fizz/domain';

/**
 * (Ben, 3 Dec: "When I click edit a plan it doesn't go to the standard workout editor?") A plan day's Edit opens the
 * standard workout editor with the scope at the top: `This week only | Every week`. Every week is the routine's own
 * versioned save (the day's template); This week only is one plan week change for what a week can carry (remove, swap,
 * a typed load, add; `pbWeekEditsFromRows`). Anything else the editor changed is Every week's only: Save says so and
 * stays off, nothing is half-saved. Pure; the screen only renders these.
 */

export type PlanDayScope = 'week' | 'every';

/** The editor's plan-day params: the plan day to edit and the scope it opens on (Today: this week; Library: every week). */
export interface PlanDayEditParam {
  planId: string;
  dayIndex: number;
  scope: PlanDayScope;
}

export const PLAN_DAY_EDIT_COPY = {
  thisWeek: DAY_SHEET_COPY.thisWeek,
  everyWeek: DAY_SHEET_COPY.everyWeek,
  /** Save's label when the page holds a change only Every week can keep. */
  everyOnly: 'Every week only',
  /** The one line under the scope: what This week only cannot hold. */
  limits: 'Sets, reps, rest, order and supersets: Every week',
  savedWeek: (name: string) => `${name} saved for this week`,
  stale: DAY_SHEET_COPY.stale,
  failed: 'Couldn’t save. Try again.',
} as const;

/** Save in the chosen scope: the editor's own label and state, or `Every week only` for a change a week cannot hold. */
export function planDayPrimary(input: { scope: PlanDayScope | null; supported: boolean; primary: { label: string; disabled: boolean } }): { label: string; disabled: boolean } {
  if (input.scope !== 'week' || input.supported) return input.primary;
  return { label: PLAN_DAY_EDIT_COPY.everyOnly, disabled: true };
}

/** The scope a plan day's Edit opens on: This week only from Today, Every week from Library. */
export function planDayEditScope(from: 'today' | 'library'): PlanDayScope {
  return from === 'today' ? 'week' : 'every';
}

/**
 * A Save's toast handed to the screen the editor returns to (in memory, once; as `library-toast.ts`): its text and the
 * one Undo (null: none), which the host runs against what the save wrote.
 */
export interface PlanDayToast {
  text: string;
  undo: (() => Promise<{ ok: true } | { ok: false; message: string }>) | null;
}

let pending: PlanDayToast | null = null;

export function handOffPlanDayToast(t: PlanDayToast): void {
  pending = t;
}

export function takePlanDayToast(): PlanDayToast | null {
  const t = pending;
  pending = null;
  return t;
}
