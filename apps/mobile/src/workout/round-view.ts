/**
 * The round page's small decisions (docs/design/build-22dec.md S1), pure so
 * they're tested: the headings over the set rows, the column header words, the
 * page swipe (when it claims a drag, how far the page follows the finger,
 * when it lands on the next exercise) and what the `Just logged` bar shows.
 */
import type { LoadField, SetEditView, StepTarget } from '@fizz/domain';

import type { RoundRow } from './rounds';

// ---------------------------------------------------------------------------
// Headings over the rows

const HEADING: Record<string, string> = { Top: 'Top set', 'Back-off': 'Back-off', Drop: 'Drop set' };

/**
 * The quiet heading above each row that starts a new kind of set (`Top set`, `Back-off`, `Drop set`), by set ID.
 * Warm-ups keep their `W` and straight sets have none; straight sets that follow a headed one say `Working sets`, so
 * they never read as part of it.
 */
export function setHeadings(rows: readonly Pick<RoundRow, 'setId' | 'typeLabel' | 'warmup'>[]): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  let last: string | null = null;
  for (const r of rows) {
    if (r.warmup) {
      last = null;
      continue;
    }
    if (r.typeLabel !== null && r.typeLabel !== last) out.set(r.setId, HEADING[r.typeLabel] ?? r.typeLabel);
    else if (r.typeLabel === null && last !== null) out.set(r.setId, 'Working sets');
    last = r.typeLabel;
  }
  return out;
}

/** The column header words: `KG EACH` → `kg each`, `ASSIST KG` → `Assist kg`, `TIME · DIST` → `Time · dist`. */
export function headerWord(label: string): string {
  const low = label.toLowerCase();
  return /^(\+?kg|\+?lb)\b/.test(low) ? low : low.charAt(0).toUpperCase() + low.slice(1);
}

// ---------------------------------------------------------------------------
// The page swipe

export const PAGE_SWIPE = {
  /** A sideways drag is a swipe after this many points… */
  claimDx: 12,
  /** …and only when it's this much more sideways than up or down (vertical scrolling keeps the rest). */
  sideways: 1.5,
  /** Past this share of the page's width it lands on the next exercise; shorter, it springs back. */
  landShare: 0.28,
  /** Drags that start this close to the left edge belong to iOS's back gesture. */
  edge: 24,
  /** At the first and last exercise the page only gives a little. */
  resist: 0.25,
  slideMs: 180,
} as const;

/** Whether the page takes this drag (`startX`: where the finger went down, from the window's left edge). */
export function claimsPageSwipe(p: { startX: number; dx: number; dy: number }): boolean {
  if (p.startX <= PAGE_SWIPE.edge) return false;
  return Math.abs(p.dx) > PAGE_SWIPE.claimDx && Math.abs(p.dx) > PAGE_SWIPE.sideways * Math.abs(p.dy);
}

/** How far the page has moved for a finger that moved `dx`: with it, or a quarter of it when there's no page that way. */
export function pageOffset(p: { dx: number; canPrev: boolean; canNext: boolean }): number {
  const open = p.dx < 0 ? p.canNext : p.canPrev;
  return open ? p.dx : p.dx * PAGE_SWIPE.resist;
}

/** Where a released swipe lands: the next or previous exercise, or null (it springs back). */
export function settlePageSwipe(p: { dx: number; width: number; canPrev: boolean; canNext: boolean }): 'prev' | 'next' | null {
  if (p.width <= 0 || Math.abs(p.dx) <= p.width * PAGE_SWIPE.landShare) return null;
  if (p.dx < 0) return p.canNext ? 'next' : null;
  return p.canPrev ? 'prev' : null;
}

// ---------------------------------------------------------------------------
// `Just logged`

export interface JustLoggedStep {
  text: string;
  spoken: string;
  down: boolean;
  up: boolean;
}

export interface JustLoggedView {
  setId: string;
  /** `Just logged · Back squat, set 1`. */
  title: string;
  load: JustLoggedStep | null;
  reps: JustLoggedStep | null;
}

const num = (v: number): string => String(Math.round(v * 100) / 100);

function loadStep(f: LoadField, each: boolean): JustLoggedStep | null {
  if (f.value === null) return null;
  const text = `${num(f.value)} ${f.unitText}`;
  return { text: `${text}${each && !/each/i.test(f.unitText) ? ' each' : ''}`, spoken: f.assisted ? 'assistance' : 'weight', down: canStep(f.down), up: canStep(f.up) };
}

const canStep = (t: StepTarget): boolean => t.enabled;

/**
 * The bar over the rest timer: − / + for the newest logged set only, from the same edit view a correction uses, so
 * its weight steps are the gym's achievable loads. Null when there's no logged set, or nothing on it to step (a
 * bodyweight hold, cardio).
 */
export function justLoggedView(v: Pick<SetEditView, 'setId' | 'exerciseName' | 'stepName' | 'loadField' | 'reps' | 'convention'> | null): JustLoggedView | null {
  if (v === null) return null;
  const load = v.loadField === null ? null : loadStep(v.loadField, v.convention === 'per_hand');
  const reps = v.reps === null || v.reps.value === null ? null : { text: `${String(v.reps.value)} ${v.reps.value === 1 ? 'rep' : 'reps'}`, spoken: 'reps', down: canStep(v.reps.down), up: canStep(v.reps.up) };
  if (load === null && reps === null) return null;
  return { setId: v.setId, title: `Just logged · ${v.exerciseName}, ${v.stepName.charAt(0).toLowerCase()}${v.stepName.slice(1)}`, load, reps };
}
