import { PLAN_LIMITS } from '@fizz/schemas';
import type { Load, Measurement, PlanDayMove, PlanDraft, PlanWeekExerciseEdit, PlanWeekSkip, RoutineExercise, SetTemplate, ZonedTimestamp } from '@fizz/schemas';

import { deriveId } from '../stable';
import { replaceExercise } from '../session/routine-editor';
import { builderAnswersOf, pbWeekDaysOf, pbWeekdaysOf, type PbEditBlock, type PlanMoveChange } from './edit';

/**
 * The day sheet's this-week changes (Ben, 29 Oct: "I don't find it easy to see what the plan for each day is and then
 * change what I plan on doing"; docs/design/day-sheet.md). Pure.
 *
 * - `pbWeekChange`: one versioned, idempotent write on the plan in use (rule 5) for one of `Do today instead` (two
 *   Set days swap weekdays), `Move to…` (a free weekday, today or later), `Skip this week`, or one exercise change
 *   for this week only (`Swap`, `Remove`, `Add`). Done days never change (rule 2). Each change is for this block
 *   week only (week 0 in the lead-in, as `Move day`); the next week is the plan as it was, with no write.
 * - `pbUndoWeekChange`: the one Undo, only while nothing moved on since (`versionAfter`).
 * - `pbDayWithEdits`: a plan day's exercises with this week's changes on top, nothing else recalculated: a swap keeps
 *   the row's sets, reps, rest, place and superset; a remove leaves the row out; an add goes after its row.
 * - `oneExerciseChange`: the same one change on a template (`Every week`), for the routine write.
 */

/** The week a change made now belongs to: 0 in the lead-in, else the block week (`pbMoveWeek`'s rule). */
export function pbChangeWeek(block: Pick<PbEditBlock, 'week' | 'leadIn'>): number {
  return block.leadIn === true ? 0 : block.week;
}

export type PbWeekChangeRequest =
  /** `Do today instead` on a Set days plan: `dayIndex` takes `withDayIndex`'s weekday and the other way round. */
  | { kind: 'swap_days'; dayIndex: number; withDayIndex: number }
  /** `Move to…`: `dayIndex` on `weekday` (Mon = 0) this week. */
  | { kind: 'move'; dayIndex: number; weekday: number }
  /**
   * (Ben, 31 Oct) `Do today instead` / `Move to…` on this week as the tiles show it (what he did, Up next on today):
   * each day on the weekday it is to be on, this week only. Each day still to do, on today or later, no two on one
   * weekday.
   */
  | { kind: 'place'; moves: { dayIndex: number; weekday: number }[] }
  | { kind: 'skip'; dayIndex: number }
  | { kind: 'unskip'; dayIndex: number }
  /**
   * (Ben, 31 Oct) `Moved by you · Undo` on Up next: this week's move of the day taken back, so it is on its planned
   * weekday again; a day the move put on another weekday to make room (a swap) goes back too.
   */
  | { kind: 'unmove'; dayIndex: number }
  | { kind: 'exercise'; edit: Omit<PlanWeekExerciseEdit, 'week' | 'opId' | 'atUtc'> }
  /**
   * (Ben, 3 Dec: Edit on a plan day opens the standard editor) Every exercise change one Save made on a day, this week
   * only: one versioned write, one Undo for all of them (`pbWeekEditsFromRows` makes them).
   */
  | { kind: 'exercises'; dayIndex: number; edits: Omit<PlanWeekExerciseEdit, 'week' | 'opId' | 'atUtc' | 'dayIndex'>[] };

export interface PbWeekChangeInput {
  expectedVersion: number;
  opId: string;
  at: ZonedTimestamp;
  block: PbEditBlock;
  /** Today's weekday (Mon = 0): a day never moves to a weekday already gone. */
  todayWeekday: number;
  change: PbWeekChangeRequest;
}

const remember = (opIds: readonly string[], opId: string): string[] => [...opIds, opId].slice(-200);

/** This week's skipped plan days. */
export function pbSkipsOf(plan: Pick<PlanDraft, 'weekSkips'>, week: number): Set<number> {
  return new Set((plan.weekSkips ?? []).filter((s) => s.week === week).map((s) => s.dayIndex));
}

/** This week's exercise changes for a plan day, oldest first. */
export function pbWeekEditsOf(plan: Pick<PlanDraft, 'weekEdits'>, week: number, dayIndex: number): PlanWeekExerciseEdit[] {
  return (plan.weekEdits ?? []).filter((e) => e.week === week && e.dayIndex === dayIndex);
}

/** Each plan day's weekday this week (Set days; moves applied, skipped days left out); null on Any days or a coach plan. */
export function pbWeekdaysThisWeek(plan: Pick<PlanDraft, 'versions' | 'currentVersion' | 'weekVersions' | 'applied' | 'moves' | 'weekSkips'>, block: Pick<PbEditBlock, 'week' | 'leadIn'>): Map<number, number> | null {
  const answers = plan.versions.find((v) => v.n === plan.currentVersion)?.builder?.answers ?? null;
  if (answers === null) return null;
  const week = pbChangeWeek(block);
  const map = pbWeekdaysOf(answers, plan.moves, week, pbWeekDaysOf(plan, block.week).map((d) => d.index));
  if (map === null) return null;
  for (const i of pbSkipsOf(plan, week)) map.delete(i);
  return map;
}

/** One edit folded into this week's edits for its day: a second change to the same row replaces the first. */
function foldEdit(edits: readonly PlanWeekExerciseEdit[], next: PlanWeekExerciseEdit): PlanWeekExerciseEdit[] | null {
  const same = (e: PlanWeekExerciseEdit) => e.week === next.week && e.dayIndex === next.dayIndex && e.rowId === next.rowId;
  const prior = edits.find(same);
  const rest = edits.filter((e) => !same(e));
  if (next.kind === 'add') return prior === undefined ? [...rest, next] : null;
  if (prior === undefined) return [...rest, next];
  // A row added this week: a swap keeps it an add (of the new exercise); a remove takes the add away.
  if (prior.kind === 'add') return next.kind === 'remove' ? rest : [...rest, { ...prior, toExerciseId: next.toExerciseId, load: next.load ?? null, opId: next.opId, atUtc: next.atUtc }];
  if (prior.kind === 'remove') return null;
  // A swapped row: its first exercise stays the one the plan has; swapping back to it is no change at all.
  const from = prior.fromExerciseId;
  if (next.kind === 'swap' && next.toExerciseId === from) return rest;
  return [...rest, { ...next, fromExerciseId: from }];
}

/**
 * One day-sheet change, this block week only. Refused (`invalid`, nothing written): a day done this week (rule 2), a
 * day not in this week's plan, a weekday already gone or held by another day still to do, swapping days on Any days.
 */
export function pbWeekChange(current: PlanDraft, input: PbWeekChangeInput): PlanMoveChange {
  if (current.opIds.includes(input.opId)) return { kind: 'duplicate', current };
  if (current.version !== input.expectedVersion || current.status !== 'applied' || current.applied === null) return { kind: 'stale', current };
  const week = pbChangeWeek(input.block);
  const days = new Set(pbWeekDaysOf(current, input.block.week).map((d) => d.index));
  const done = new Set(input.block.doneThisWeek);
  const skips = current.weekSkips ?? [];
  const skipped = pbSkipsOf(current, week);
  const moves = current.moves ?? [];
  const edits = current.weekEdits ?? [];
  const open = (i: number) => days.has(i) && !done.has(i);
  let next: { moves: PlanDayMove[]; skips: PlanWeekSkip[]; edits: PlanWeekExerciseEdit[] } | null = null;
  const c = input.change;
  const moved = (list: readonly PlanDayMove[], i: number, weekday: number): PlanDayMove[] => [...list.filter((m) => !(m.week === week && m.dayIndex === i)), { week, dayIndex: i, weekday }].slice(-84);
  switch (c.kind) {
    case 'swap_days': {
      const map = pbWeekdaysThisWeek(current, input.block);
      const a = map?.get(c.dayIndex);
      const b = map?.get(c.withDayIndex);
      if (map === null || a === undefined || b === undefined || c.dayIndex === c.withDayIndex || !open(c.dayIndex) || !open(c.withDayIndex)) return { kind: 'invalid', current };
      next = { moves: moved(moved(moves, c.dayIndex, b), c.withDayIndex, a), skips, edits };
      break;
    }
    case 'move': {
      const map = pbWeekdaysThisWeek(current, input.block);
      if (map === null || !map.has(c.dayIndex) || !open(c.dayIndex) || c.weekday < input.todayWeekday || c.weekday > 6) return { kind: 'invalid', current };
      // Another day still to do this week holds that weekday: Move to… never doubles a day up.
      if ([...map].some(([i, d]) => i !== c.dayIndex && d === c.weekday && open(i))) return { kind: 'invalid', current };
      next = { moves: moved(moves, c.dayIndex, c.weekday), skips, edits };
      break;
    }
    case 'place': {
      const ok =
        c.moves.length >= 1 &&
        c.moves.length <= PLAN_LIMITS.maxDays &&
        new Set(c.moves.map((m) => m.dayIndex)).size === c.moves.length &&
        new Set(c.moves.map((m) => m.weekday)).size === c.moves.length &&
        c.moves.every((m) => open(m.dayIndex) && !skipped.has(m.dayIndex) && Number.isInteger(m.weekday) && m.weekday >= input.todayWeekday && m.weekday <= 6);
      if (!ok || pbWeekdaysThisWeek(current, input.block) === null) return { kind: 'invalid', current };
      next = { moves: c.moves.reduce((list, m) => moved(list, m.dayIndex, m.weekday), moves), skips, edits };
      break;
    }
    case 'skip':
      if (!open(c.dayIndex) || skipped.has(c.dayIndex)) return { kind: 'invalid', current };
      next = { moves, skips: [...skips, { week, dayIndex: c.dayIndex }].slice(-84), edits };
      break;
    case 'unskip':
      if (!skipped.has(c.dayIndex)) return { kind: 'invalid', current };
      next = { moves, skips: skips.filter((s) => !(s.week === week && s.dayIndex === c.dayIndex)), edits };
      break;
    case 'unmove': {
      const answers = builderAnswersOf(current);
      const base = answers === null ? null : pbWeekdaysOf(answers, [], week, [...days]);
      const mine = moves.find((m) => m.week === week && m.dayIndex === c.dayIndex);
      const home = base?.get(c.dayIndex);
      if (base === null || mine === undefined || home === undefined || !open(c.dayIndex)) return { kind: 'invalid', current };
      // A day moved onto this day's own weekday from the weekday this day took (a swap) goes back with it.
      const displaced = new Set(moves.filter((m) => m.week === week && m.dayIndex !== c.dayIndex && m.weekday === home && open(m.dayIndex) && base.get(m.dayIndex) === mine.weekday).map((m) => m.dayIndex));
      next = { moves: moves.filter((m) => !(m.week === week && (m.dayIndex === c.dayIndex || displaced.has(m.dayIndex)))), skips, edits };
      break;
    }
    case 'exercise': {
      const e = c.edit;
      if (!open(e.dayIndex) || (e.kind !== 'remove' && e.toExerciseId === null) || (e.kind !== 'add' && e.fromExerciseId === null)) return { kind: 'invalid', current };
      const folded = foldEdit(edits, { ...e, week, opId: input.opId, atUtc: input.at.utc });
      if (folded === null) return { kind: 'invalid', current };
      next = { moves, skips, edits: folded.slice(-200) };
      break;
    }
    case 'exercises': {
      if (!open(c.dayIndex) || c.edits.length === 0 || c.edits.length > 40) return { kind: 'invalid', current };
      let folded: PlanWeekExerciseEdit[] | null = [...edits];
      for (const e of c.edits) {
        if ((e.kind !== 'remove' && e.toExerciseId === null) || (e.kind !== 'add' && e.fromExerciseId === null)) return { kind: 'invalid', current };
        folded = foldEdit(folded, { ...e, dayIndex: c.dayIndex, week, opId: input.opId, atUtc: input.at.utc });
        if (folded === null) return { kind: 'invalid', current };
      }
      next = { moves, skips, edits: folded.slice(-200) };
      break;
    }
  }
  const version = current.version + 1;
  return {
    kind: 'write',
    next: {
      ...current,
      moves: next.moves,
      weekSkips: next.skips,
      weekEdits: next.edits,
      lastWeekChange: { opId: input.opId, versionAfter: version, before: { moves: [...moves], skips: [...skips], edits: [...edits] } },
      opIds: remember(current.opIds, input.opId),
      version,
      updatedAtUtc: input.at.utc,
    },
    expectedVersion: current.version,
  };
}

export const PB_MOVED_COPY = {
  movedByYou: 'Moved by you',
  undo: 'Undo',
  undone: 'Move undone',
} as const;

/**
 * (Ben, 31 Oct) Whether Ben moved plan day `dayIndex` onto today this week (`Move to…`, `Do today instead`): its
 * planned weekday is another and this week's move puts it on `todayWeekday` (Mon = 0). Up next shows `Moved by you ·
 * Undo` then. False on Any days and coach plans (no weekdays to move).
 */
export function pbMovedOntoToday(plan: Pick<PlanDraft, 'versions' | 'currentVersion' | 'moves'> & Partial<Pick<PlanDraft, 'applied'>>, block: Pick<PbEditBlock, 'week' | 'leadIn'>, dayIndex: number, todayWeekday: number): boolean {
  const answers = plan.versions.find((v) => v.n === plan.currentVersion)?.builder?.answers ?? null;
  if (answers === null) return false;
  const week = pbChangeWeek(block);
  const move = (plan.moves ?? []).find((m) => m.week === week && m.dayIndex === dayIndex);
  if (move?.weekday !== todayWeekday) return false;
  const planned = pbWeekdaysOf(answers, [], week, [dayIndex])?.get(dayIndex);
  return planned !== undefined && planned !== todayWeekday;
}

/** The day-sheet change's Undo: the week exactly as before, only while the plan is still as that change left it. */
export function pbUndoWeekChange(current: PlanDraft, input: { expectedVersion: number; opId: string; at: ZonedTimestamp }): PlanMoveChange {
  if (current.opIds.includes(input.opId)) return { kind: 'duplicate', current };
  const u = current.lastWeekChange ?? null;
  if (current.version !== input.expectedVersion || u === null || u.versionAfter !== current.version) return { kind: 'stale', current };
  const version = current.version + 1;
  return { kind: 'write', next: { ...current, moves: u.before.moves, weekSkips: u.before.skips, weekEdits: u.before.edits, lastWeekChange: null, opIds: remember(current.opIds, input.opId), version, updatedAtUtc: input.at.utc }, expectedVersion: current.version };
}

// ---------------------------------------------------------------------------
// A plan day with this week's changes

const working = (t: Pick<SetTemplate, 'setType'>) => t.setType !== 'warmup';

/** A swapped-in exercise's sets: the row's own, its load Ben's typed one (else none: his history decides). */
function withLoad(templates: readonly SetTemplate[], load: Load | null | undefined): SetTemplate[] {
  return templates.map((t) => ({ ...t, targetLoad: load != null && working(t) ? { value: load.value, unit: load.unit, convention: load.convention } : null }));
}

/** A row the day sheet's `Add` makes: `sets` working sets of `reps`, nothing else (no superset, not a main lift). */
export function pbAddedRow(e: Pick<PlanWeekExerciseEdit, 'rowId' | 'toExerciseId' | 'sets' | 'reps' | 'load' | 'durationS' | 'distanceM' | 'warmup'>, order: number, measurement: Measurement = 'reps'): RoutineExercise | null {
  if (e.toExerciseId === null) return null;
  const n = e.sets ?? 3;
  const timed = measurement === 'duration' || measurement === 'cardio';
  const reps = e.reps ?? { min: 8, max: 12 };
  // (Ben, 2 Nov: "bike for 8 minutes first") A timed or cardio add's own work time and a cardio distance, as asked.
  const workS = timed ? (e.durationS ?? (e.distanceM !== undefined && measurement === 'cardio' ? null : 45)) : null;
  const distance = measurement === 'cardio' && e.distanceM !== undefined ? { targetDistanceM: e.distanceM } : {};
  const setTemplates: SetTemplate[] = Array.from({ length: n }, (_, i) => ({
    id: deriveId(`week-add-set:${e.rowId}:${String(i)}`),
    setType: 'working',
    targetLoad: e.load == null ? null : { value: e.load.value, unit: e.load.unit, convention: e.load.convention },
    targetReps: timed ? null : { min: Math.min(reps.min, reps.max), max: Math.max(reps.min, reps.max) },
    targetDurationS: workS,
    ...distance,
    targetRpe: null,
    targetRir: null,
    restOverrideS: null,
  }));
  // (Ben, 2 Nov) A warm-up mark only on cardio or timed work (a lift is never marked this way).
  return { id: e.rowId, exerciseId: e.toExerciseId, equipmentId: null, order, supersetGroup: null, setTemplates, restBySetType: {}, transitionRestS: null, progressionRuleId: null, main: false, ...(e.warmup === true && timed ? { warmup: true as const } : {}) };
}

/** One change on a list of rows (the template for `Every week`, or this week's copy). Unknown rows change nothing. */
export function oneExerciseChange(rows: readonly RoutineExercise[], e: Pick<PlanWeekExerciseEdit, 'kind' | 'rowId' | 'fromExerciseId' | 'toExerciseId' | 'afterRowId' | 'sets' | 'reps' | 'load' | 'first' | 'beforeRowId' | 'durationS' | 'distanceM' | 'warmup'>, measurementOf: (exerciseId: string) => Measurement = () => 'reps'): RoutineExercise[] {
  const sorted = [...rows].sort((a, b) => a.order - b.order);
  const at = (id: string) => sorted.findIndex((r) => r.id === id);
  switch (e.kind) {
    case 'swap': {
      const i = at(e.rowId);
      const row = sorted[i];
      if (row === undefined || e.toExerciseId === null) return sorted;
      const to = e.toExerciseId;
      const toMeasurement = measurementOf(to);
      const replaced = replaceExercise([row], row.id, { id: to, measurement: toMeasurement })[0] ?? row;
      // (Ben, 2 Nov) A warm-up mark stays only on cardio or timed work: a lift swapped in is a normal row.
      const swapped: RoutineExercise = { ...replaced };
      if (toMeasurement !== 'cardio' && toMeasurement !== 'duration') delete swapped.warmup;
      // Only the exercise changes: the row's place, superset, main mark, rests and set shapes stay as they were.
      return sorted.map((r, k) => (k === i ? { ...swapped, setTemplates: withLoad(swapped.setTemplates, e.load) } : r));
    }
    case 'remove': {
      const out = sorted.filter((r) => r.id !== e.rowId);
      return out.length === 0 ? sorted : out.map((r, k) => ({ ...r, order: k }));
    }
    case 'add': {
      const made = pbAddedRow(e, 0, e.toExerciseId === null ? 'reps' : measurementOf(e.toExerciseId));
      if (made === null || at(e.rowId) >= 0) return sorted;
      // (Ben, 2 Nov) First, else straight before `beforeRowId`, else after `afterRowId` (none: at the end).
      const before = e.beforeRowId === undefined ? -1 : at(e.beforeRowId);
      const after = e.afterRowId == null ? -1 : at(e.afterRowId);
      const k = e.first === true ? 0 : before >= 0 ? before : after < 0 ? sorted.length : after + 1;
      return [...sorted.slice(0, k), made, ...sorted.slice(k)].map((r, n) => ({ ...r, order: n }));
    }
  }
}

/**
 * A plan day's rows this week: the template with this week's changes on top, in the order they were made. `changed`:
 * the rows a change touched (the small changed mark). Nothing else moves (no refit, no reorder, no re-pairing).
 */
export function pbDayWithEdits(rows: readonly RoutineExercise[], edits: readonly PlanWeekExerciseEdit[], measurementOf?: (exerciseId: string) => Measurement): { rows: RoutineExercise[]; changed: Set<string>; removed: string[] } {
  let out = [...rows].sort((a, b) => a.order - b.order);
  const changed = new Set<string>();
  const removed: string[] = [];
  for (const e of edits) {
    const before = out;
    out = oneExerciseChange(out, e, measurementOf);
    if (out === before || JSON.stringify(out) === JSON.stringify(before)) continue;
    if (e.kind === 'remove') {
      if (e.fromExerciseId !== null) removed.push(e.fromExerciseId);
    } else changed.add(e.rowId);
  }
  return { rows: out, changed, removed };
}

// ---------------------------------------------------------------------------
// The standard editor on a plan day, this week only

const workingSets = (r: RoutineExercise) => r.setTemplates.filter((t) => t.setType !== 'warmup');

/** A row with what the editor shows and a week change can carry: no IDs of its own, keys in a fixed order. */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(o)
        .filter((k) => k !== 'structureChangedAtUtc' && k !== 'id' && o[k] !== undefined && !(k === 'main' && o[k] === false))
        .sort()
        .map((k) => [k, canon(o[k])]),
    );
  }
  return v;
}

/** The one load all of a row's working sets share (kept as typed); null: none, or they differ. */
function uniformLoad(r: RoutineExercise): Load | null {
  const [first, ...rest] = workingSets(r);
  const l = first?.targetLoad ?? null;
  if (l === null || rest.some((t) => t.targetLoad === null || t.targetLoad.value !== l.value || t.targetLoad.unit !== l.unit || t.targetLoad.convention !== l.convention)) return null;
  return { value: l.value, unit: l.unit, convention: l.convention };
}

export interface PbWeekEditsFromRows {
  /** The changes this week's edits can store, in the order to apply them (removes, swaps, then adds). */
  edits: Omit<PlanWeekExerciseEdit, 'week' | 'opId' | 'atUtc' | 'dayIndex'>[];
  /** False: the edited day differs in something a week change can't carry (sets, reps or loads of a row already there, rest, order, warm-ups, supersets, main lift); nothing should be saved for this week. */
  supported: boolean;
}

/**
 * (Ben, 3 Dec) What `This week only` can save from the standard editor: the day's rows as this week has them (`base`)
 * against the edited list. A row taken out is a `remove`; a row with another exercise (or a load typed for it) a `swap`;
 * a new row an `add` (sets x reps, a load, a time). The result is checked by replaying it on `base`: unless it gives
 * exactly the edited list the change is `supported: false`, so nothing is saved half-way (never silently dropped).
 */
export function pbWeekEditsFromRows(base: readonly RoutineExercise[], edited: readonly RoutineExercise[], measurementOf: (exerciseId: string) => Measurement = () => 'reps'): PbWeekEditsFromRows {
  const was = [...base].sort((a, b) => a.order - b.order);
  const now = [...edited].sort((a, b) => a.order - b.order);
  const edits: PbWeekEditsFromRows['edits'] = [];
  for (const r of was) if (!now.some((x) => x.id === r.id)) edits.push({ kind: 'remove', rowId: r.id, fromExerciseId: r.exerciseId, toExerciseId: null });
  for (const r of now) {
    const old = was.find((x) => x.id === r.id);
    if (old === undefined) continue;
    const load = uniformLoad(r);
    if (r.exerciseId !== old.exerciseId) edits.push({ kind: 'swap', rowId: r.id, fromExerciseId: old.exerciseId, toExerciseId: r.exerciseId, ...(load === null ? {} : { load }) });
    else if (load !== null && JSON.stringify(canon(uniformLoad(old))) !== JSON.stringify(canon(load))) edits.push({ kind: 'swap', rowId: r.id, fromExerciseId: old.exerciseId, toExerciseId: r.exerciseId, load });
  }
  now.forEach((r, i) => {
    if (was.some((x) => x.id === r.id)) return;
    const first = workingSets(r)[0];
    const timed = measurementOf(r.exerciseId) === 'duration' || measurementOf(r.exerciseId) === 'cardio';
    const load = uniformLoad(r);
    const prev = now[i - 1];
    edits.push({
      kind: 'add',
      rowId: r.id,
      fromExerciseId: null,
      toExerciseId: r.exerciseId,
      ...(prev === undefined ? { first: true } : { afterRowId: prev.id }),
      sets: Math.max(1, Math.min(10, workingSets(r).length)),
      ...(!timed && first?.targetReps != null ? { reps: { min: first.targetReps.min, max: first.targetReps.max } } : {}),
      ...(load === null ? {} : { load }),
      ...(timed && first?.targetDurationS != null ? { durationS: first.targetDurationS } : {}),
      ...(timed && first?.targetDistanceM != null ? { distanceM: first.targetDistanceM } : {}),
      ...(r.warmup === true ? { warmup: true as const } : {}),
    });
  });
  if (edits.length > 40) return { edits: [], supported: false };
  const replay = edits.reduce<RoutineExercise[]>((rows, e) => oneExerciseChange(rows, e, measurementOf), was);
  const same = JSON.stringify(canon(replay.map((r) => ({ ...r, order: 0 })))) === JSON.stringify(canon(now.map((r) => ({ ...r, order: 0 }))));
  const ids = replay.map((r) => r.id).join(',') === now.map((r) => r.id).join(',');
  return same && ids ? { edits, supported: true } : { edits: [], supported: false };
}
