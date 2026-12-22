import type { EffortChoice } from '@fizz/schemas';
import { daysBetween } from './calendar';

/**
 * (Ben, 22 Dec 2026; effort-today.md ET11) Repeated Easier: one `Lighter week?` offer on the Summary, from Ben's own
 * picks. Pure: it only says whether to show it. The offer is the existing lighter-week proposal (`pbPlanChange`
 * `lighter_week`, Apply and Undo, LW1–LW3); nothing here applies anything. Repeated Harder: no offer.
 */
export const LIGHTER_WEEK_OFFER = {
  /** Easier workouts in a row, the last one the workout just finished. */
  inARow: 3,
  /** From the first of them to the last, at most. */
  withinDays: 14,
  /** Never in a deload week or this close to one, either side. */
  deloadDays: 7,
  /** A gap this long before them is a return to training (R1–R2). */
  returnGapDays: 14,
  /** After an offer Ben ignored or said no to. */
  quietDays: 28,
} as const;

export interface LighterWeekOfferInput {
  /** Finished workouts, any order: local date, start (to order a day's), the choice at Start, and a deload week's. */
  workouts: readonly { date: string; startedAtUtc: string; effort: EffortChoice; deload: boolean }[];
  /** The plan's next deload (or lighter) week, its Monday; null: none ahead, or no plan. */
  nextDeloadDate: string | null;
  /** Local date the offer was last shown; null: never. */
  lastOfferedDate: string | null;
}

export function lighterWeekOffer(i: LighterWeekOfferInput): boolean {
  const L = LIGHTER_WEEK_OFFER;
  const newest = [...i.workouts].sort((a, b) => b.startedAtUtc.localeCompare(a.startedAtUtc));
  const run = newest.slice(0, L.inARow);
  const last = run[0];
  const first = run.at(-1);
  if (last === undefined || first === undefined || run.length < L.inARow || run.some((w) => w.effort !== 'easier' || w.deload)) return false;
  if (daysBetween(first.date, last.date) > L.withinDays) return false;
  const before = newest[L.inARow];
  if (before !== undefined && daysBetween(before.date, first.date) >= L.returnGapDays) return false;
  if (newest.some((w) => w.deload && daysBetween(w.date, last.date) <= L.deloadDays)) return false;
  if (i.nextDeloadDate !== null && daysBetween(last.date, i.nextDeloadDate) <= L.deloadDays) return false;
  return i.lastOfferedDate === null || daysBetween(i.lastOfferedDate, last.date) >= L.quietDays;
}
