import { renderActionResult } from '@fizz/coach';
import { formatNumber, loadText, rirOfRpe } from '@fizz/domain';
import type { ActionRecord, CoachTarget, Load } from '@fizz/schemas';

/**
 * (build-22dec S1) A coach change as a table, from the saved record: one block per exercise (`Shoulder press, kg each`),
 * a row per set, `Now` against `Suggested` while it waits and `Changed to` once it applied. Pure; values are the
 * record's own, never the model's words and never worked out here.
 */
export interface ChangeTableRow {
  key: string;
  label: string;
  now: string;
  next: string;
  accessibilityLabel: string;
}
export interface ChangeTableBlock {
  key: string;
  title: string;
  rows: ChangeTableRow[];
}
export interface ChangeTable {
  nextHeading: 'Suggested' | 'Changed to';
  blocks: ChangeTableBlock[];
  /** What the change does besides set targets (an exercise added, a limit it went past); empty: nothing. */
  notes: string[];
}

interface Side {
  load: Load | null;
  reps: { min: number; max: number } | null;
  rpe?: number | null | undefined;
}

const SHARED: Partial<Record<Load['convention'], (unit: string) => string>> = { total: (u) => u, per_hand: (u) => `${u} each`, stack: (u) => `${u} stack` };

/** `kg each` when every load in the block says the same, so it goes in the title; null: each cell keeps its own words. */
export function sharedUnit(loads: readonly (Load | null)[]): string | null {
  const all = loads.filter((l): l is Load => l !== null);
  const first = all[0];
  if (first === undefined || all.some((l) => l.unit !== first.unit || l.convention !== first.convention)) return null;
  return SHARED[first.convention]?.(first.unit) ?? null;
}

function repsText(r: { min: number; max: number }): string {
  return r.min === r.max ? String(r.min) : `${String(r.min)}–${String(r.max)}`;
}

function cell(t: Side | null, unit: string | null): string {
  if (t === null) return '—';
  const load = t.load === null ? null : unit === null ? loadText(t.load, t.load.convention) : formatNumber(t.load.value);
  const reps = t.reps === null ? null : repsText(t.reps);
  const main = load !== null && reps !== null ? `${load} × ${reps}` : (load ?? (reps === null ? '—' : `${reps} reps`));
  return t.rpe == null ? main : `${main} · RIR ${formatNumber(rirOfRpe(t.rpe))}`;
}

function block(key: string, name: string, rows: readonly { key: string; label: string; before: Side | null; after: Side | null; /** The set count, when it changes too. */ setsAfter?: number }[], heading: ChangeTable['nextHeading']): ChangeTableBlock {
  const unit = sharedUnit(rows.flatMap((r) => [r.before?.load ?? null, r.after?.load ?? null]));
  return {
    key,
    title: unit === null ? name : `${name}, ${unit}`,
    rows: rows.map((r) => {
      const now = cell(r.before, unit);
      const next = r.setsAfter === undefined ? cell(r.after, unit) : `${cell(r.after, unit)}, ${String(r.setsAfter)} sets`;
      return { key: r.key, label: r.label, now, next, accessibilityLabel: `${r.label}, now ${now}, ${heading.toLowerCase()} ${next}` };
    }),
  };
}

/** The record's table, or null when it isn't a change to set targets, or didn't stand (refused, stale, undone): its line says that. */
export function changeTable(r: ActionRecord): ChangeTable | null {
  if ((r.status !== 'committed' && r.status !== 'proposed') || r.undoneBy !== null) return null;
  const heading = r.status === 'proposed' ? 'Suggested' : 'Changed to';
  const d = r.detail;
  if (d.kind === 'adjust_pending_sets' || d.kind === 'edit_today') {
    const blocks = d.exercises.filter((e) => e.changes.length > 0).map((e) => block(e.sessionExerciseId, e.exerciseName, e.changes.map((c) => ({ key: c.setId, label: `Set ${String(c.setNumber)}`, before: c.before, after: c.after })), heading));
    if (blocks.length === 0) return null;
    if (d.kind === 'adjust_pending_sets') return { nextHeading: heading, blocks, notes: [] };
    // The rest of the change (an exercise added, swapped or moved) keeps the record's own line.
    const rest = d.lines.length === 0 ? (d.tradeOff ?? []) : [renderActionResult({ ...r, detail: { ...d, exercises: [] } }, 'sheet').text];
    return { nextHeading: heading, blocks, notes: rest };
  }
  if (d.kind === 'set_next_session_targets') {
    if (d.rows.length === 0) return null;
    const rows = d.rows.map((x) => ({ key: x.exerciseId, label: x.exerciseName, before: x.before, after: x.after, ...(x.setsAfter !== null && x.setsAfter !== x.setsBefore ? { setsAfter: x.setsAfter } : {}) }));
    return { nextHeading: heading, blocks: [block('next', `Next ${d.workoutLabel}`, rows, heading)], notes: [] };
  }
  if (d.kind === 'correct_set') {
    const side = (v: { load: Load | null; reps: number | null; rpe: number | null }): CoachTarget => ({ load: v.load, reps: v.reps === null ? null : { min: v.reps, max: v.reps }, rpe: v.rpe });
    return { nextHeading: heading, blocks: [block(d.setId, d.exerciseName, [{ key: d.setId, label: `Set ${String(d.setNumber)}`, before: side(d.before), after: side(d.after) }], heading)], notes: [] };
  }
  return null;
}
