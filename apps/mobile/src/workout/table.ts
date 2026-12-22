/**
 * The workout table's row logic (active-workout §2A.7, workout-table-v3 §2),
 * pure so it's unit-tested: what a row tap does, in-place cell editing, the
 * keypad bar, selecting a row, and the top bar's `⋯` menu. The round page's
 * layout (rounds, boxes, the strip) is in `rounds.ts`. Nothing here computes
 * a target, a load or a label: those come from `buildWorkoutTableView` and
 * `buildActiveSetView` (domain).
 */
import { REPORT_COPY, shownPlanned, type LoadField, type PlannedSetEditView, type PlannedSetEdits, type StepTarget, type TableColumns, type TableRow } from '@fizz/domain';
import type { DraftValues, SessionCommand, SessionExercise, SetValues, WorkoutSet, ZonedTimestamp } from '@fizz/schemas';

/** The open row's number cells (`OpenSetRow`); the keypad bar follows the one that has focus. */
export type TileId = 'load' | 'time' | 'distance' | 'reps';

// ---------------------------------------------------------------------------
// Rows

/** A value a table cell edits in place (18 Oct). */
export type CellField = 'load' | 'reps' | 'time' | 'distance';

export type RowTap =
  | { kind: 'edit'; setId: string }
  | { kind: 'select'; setId: string }
  /**
   * A pending row's cell (Ben, 7 Dec): its editor opens in the row and the edit is saved to that set
   * (`edit_planned_set`, versioned, with Undo). It never makes the set current: the up-next set stays where it was.
   */
  | { kind: 'plan_edit'; setId: string; field: CellField }
  /** A done row's cell: its editor opens under the row; saved as one versioned correction on close (rule 2). */
  | { kind: 'correct'; setId: string; field: CellField }
  /** A done row's ✓ (v3 §3): unticks it (`undo_log`; the domain allows only the latest log). */
  | { kind: 'untick'; setId: string }
  | { kind: 'none' };

/** Where on a row the tap landed: the row itself (set number, long-press), its ring / tick, or a value cell. */
export type RowPart = 'row' | 'marker' | 'load' | 'value';

/** The field a row's value cell edits. */
export function valueFieldOf(columns: Pick<TableColumns, 'valueLabel'>): CellField {
  // Cardio's one `TIME · DIST` cell opens its time and distance together (19 Oct).
  return columns.valueLabel === 'TIME' || columns.valueLabel === 'TIME · DIST' ? 'time' : columns.valueLabel === 'DIST' ? 'distance' : 'reps';
}

/**
 * A row tap (§2A.7; 18 Oct, Ben: "the table stays a table"): a KG or REPS
 * cell edits in place, never on a separate screen. A pending row's cell
 * opens that cell's editor in its row and saves to that set, leaving the
 * current set where it was (Ben, 7 Dec); a done row's cell opens a
 * correction in its row. The row's set number (or a long-press) opens Edit
 * set for type, side and notes. A pending row's ring is the one gesture that makes it current
 * (Ben's decision 3: never a log). The open and skipped rows do nothing here.
 */
export function rowTap(row: Pick<TableRow, 'state' | 'setId'> & { columns?: Pick<TableColumns, 'loadLabel' | 'valueLabel'> }, part: RowPart = 'row'): RowTap {
  const field: CellField | null = part === 'value' ? valueFieldOf(row.columns ?? { valueLabel: 'REPS' }) : part === 'load' && row.columns?.loadLabel != null ? 'load' : null;
  switch (row.state) {
    case 'done':
      if (part === 'marker') return { kind: 'untick', setId: row.setId };
      return field !== null ? { kind: 'correct', setId: row.setId, field } : { kind: 'edit', setId: row.setId };
    case 'pending':
      if (field !== null) return { kind: 'plan_edit', setId: row.setId, field };
      return part === 'marker' ? { kind: 'select', setId: row.setId } : { kind: 'edit', setId: row.setId };
    case 'open':
    case 'skipped':
      return { kind: 'none' };
  }
}

export interface RowTapHandlers {
  dismissKeyboard: () => void;
  edit: (setId: string) => void;
  select: (setId: string) => void;
  planEdit: (setId: string, field: CellField) => void;
  correct: (setId: string, field: CellField) => void;
  untick: (setId: string) => void;
}

/**
 * Runs a row tap (review S3, F5): a tap on another row's set number or ring
 * closes the number pad first (it leaves the cells). A tap on another KG or
 * REPS cell keeps the pad up and moves the typing there (Ben, 23 Oct:
 * "change other cells quickly without the keyboard disappearing"); the
 * Table keeps taps with `keyboardShouldPersistTaps: 'handled'`.
 */
export function runRowTap(row: Parameters<typeof rowTap>[0], h: RowTapHandlers, part: RowPart = 'row'): RowTap {
  const tap = rowTap(row, part);
  if (tap.kind === 'none') return tap;
  if (tap.kind !== 'plan_edit' && tap.kind !== 'correct') h.dismissKeyboard();
  if (tap.kind === 'edit') h.edit(tap.setId);
  else if (tap.kind === 'select') h.select(tap.setId);
  else if (tap.kind === 'plan_edit') h.planEdit(tap.setId, tap.field);
  else if (tap.kind === 'untick') h.untick(tap.setId);
  else h.correct(tap.setId, tap.field);
  return tap;
}

// ---------------------------------------------------------------------------
// In-place cell editing (18 Oct)

/**
 * The cell being edited in place: on the open row (the draft path), a done row (a correction) or a pending row that
 * isn't current (`later`: saved to that set's target, never selecting it; Ben, 7 Dec).
 */
export interface CellEdit {
  setId: string;
  field: CellField;
  row: 'open' | 'done' | 'later';
}

export type CellEditEvent =
  /** A cell tap: opens it, or closes it when it's the one already open. */
  | { kind: 'tap'; setId: string; field: CellField; row: 'open' | 'done' | 'later' }
  /** `Enter load` (rest) or the keypad's next field: opens the open row's cell, never toggles it shut. */
  | { kind: 'enter'; setId: string; field: CellField }
  /** Done, a tap elsewhere, a scroll, another row's tap. */
  | { kind: 'close' }
  /** A Log or a select: the editor never comes back by itself (an Undo makes the set current again; review S3). */
  | { kind: 'logged' }
  | { kind: 'selected' };

export function cellEditReducer(cur: CellEdit | null, e: CellEditEvent): CellEdit | null {
  switch (e.kind) {
    case 'tap':
      return cur !== null && cur.setId === e.setId && cur.field === e.field && cur.row === e.row ? null : { setId: e.setId, field: e.field, row: e.row };
    case 'enter':
      return { setId: e.setId, field: e.field, row: 'open' };
    case 'close':
    case 'logged':
    case 'selected':
      return null;
  }
}

/** The open row's cell being edited, when the edit is for the set that's open now. */
export function openRowEditing(cur: CellEdit | null, activeSetId: string | null): CellField | null {
  return cur !== null && cur.row === 'open' && cur.setId === activeSetId ? cur.field : null;
}

/** The pending, not-current row being edited in place (Ben, 7 Dec), if any. */
export function laterRowEditing(cur: CellEdit | null): CellEdit | null {
  return cur !== null && cur.row === 'later' ? cur : null;
}

/** The done row being corrected in place, if any. */
export function doneRowEditing(cur: CellEdit | null): CellEdit | null {
  return cur !== null && cur.row === 'done' ? cur : null;
}

const UNIT_WORD: Record<string, string> = { KG: 'kg', LB: 'lb' };

/**
 * VoiceOver for a load cell (review S7): `Load 100 kg`, `Assistance 20 kg`,
 * `Added load 10 kg`, `Load: bodyweight`, `Load: none`. A cell that already
 * carries its unit (`25 lb each`) is read as it is.
 */
export function loadCellA11y(loadLabel: string | null, cell: string | null): string {
  const label = loadLabel ?? 'KG';
  const word = label.startsWith('ASSIST') ? 'Assistance' : label.startsWith('+') ? 'Added load' : 'Load';
  const text = (cell ?? '').replace(/\u00a0/g, ' ').trim();
  if (text === 'BW') return `${word}: bodyweight`;
  if (text === '' || text === '—') return `${word}: none`;
  if (/[a-z]/i.test(text)) return `${word} ${text}`;
  const unit = UNIT_WORD[label.replace(/^(ASSIST |\+)/, '')] ?? '';
  return `${word} ${text}${unit === '' ? '' : ` ${unit}`}`;
}

/** VoiceOver for a value cell: `Reps 6 to 8`, `Time 0:45`, `Distance 20 m`, `Reps: none`. */
export function valueCellA11y(valueLabel: TableColumns['valueLabel'], cell: string): string {
  const word = valueLabel === 'TIME · DIST' ? 'Time and distance' : valueLabel === 'TIME' ? 'Time' : valueLabel === 'DIST' ? 'Distance' : 'Reps';
  const text = cell.replace(/\u00a0/g, ' ').trim();
  if (text === '' || text === '—') return `${word}: none`;
  return `${word} ${text.replace(/(\d)\s*–\s*(\d)/g, '$1 to $2')}`;
}

type CorrectableValues = Pick<SetValues, 'load' | 'reps' | 'durationS' | 'distanceM'>;

/**
 * A done row's in-place correction (rule 2): only the values that differ
 * from what was logged, or null when nothing changed (no write, no toast).
 * Sent once on close as `correctSet` with the set's version, never per step.
 */
export function correctionPatch(actual: CorrectableValues, edited: CorrectableValues): Partial<CorrectableValues> | null {
  const patch: Partial<CorrectableValues> = {};
  for (const k of ['load', 'reps', 'durationS', 'distanceM'] as const) {
    if (JSON.stringify(edited[k]) !== JSON.stringify(actual[k])) Object.assign(patch, { [k]: edited[k] });
  }
  return Object.keys(patch).length === 0 ? null : patch;
}

/** The one command a select sends: `set_active_set`, versioned. Never `log_set`. */
export function selectCommand(setId: string, expectedVersion: number, at: ZonedTimestamp, opId: string): Extract<SessionCommand, { type: 'set_active_set' }> {
  return { type: 'set_active_set', at, opId, setId, expectedVersion };
}

/** The part of a command outcome a select needs. */
export type SelectOutcome = { ok: true; aggregate: { session: { version: number } } } | { ok: false; error: { code: string; message: string } };

export interface SelectRowInput {
  setId: string;
  /** The session version the screen holds. */
  version: number;
  /** The open row's unsaved edit as a `save_draft`, or null when there is none. */
  draft: Extract<SessionCommand, { type: 'save_draft' }> | null;
  at: ZonedTimestamp;
  opId: string;
  /** Saves the draft (a plain dispatch). */
  save: (cmd: SessionCommand) => Promise<SelectOutcome>;
  /** Sends the select (the screen's `run`, which updates the screen and reloads after a refusal). */
  select: (cmd: Extract<SessionCommand, { type: 'set_active_set' }>) => Promise<SelectOutcome>;
  /**
   * After the draft save is refused as stale (S2): re-reads the workout and
   * returns the session version and the edits re-based on it (`reconcileDraftEdits`)
   * as a `save_draft`, or null as the draft when nothing of Ben's is left to
   * save; null when the read failed.
   */
  rebase?: () => Promise<{ version: number; draft: Extract<SessionCommand, { type: 'save_draft' }> | null } | null>;
}

/**
 * Selecting a pending row (§2A.7, Ben decision 4): the open row's unsaved
 * edit is saved first (the 300 ms debounce would otherwise be cancelled by
 * the select), then `set_active_set` goes with the version that save
 * returned, so it isn't refused as stale. A save refused as stale re-reads
 * and saves the re-based edits first (`rebase`); if that fails the row stays
 * (Ben's value is never dropped quietly). Any other failed save still
 * selects on the screen's version. Never logs. Returns what to tell Ben: nothing, or
 * the refusal (a stale version is quiet: the screen reloads and a double
 * tap needs no message).
 */
export async function selectRowFlow(i: SelectRowInput): Promise<{ ok: true } | { ok: false; quiet: boolean; code: string; message: string }> {
  let version = i.version;
  if (i.draft !== null) {
    const saved = await i.save(i.draft);
    if (saved.ok) version = saved.aggregate.session.version;
    else if (saved.error.code === 'stale_version' && i.rebase !== undefined) {
      // The screen was behind the stored set: never select over Ben's typed value; re-read, re-base, save again (S2).
      const fresh = await i.rebase();
      if (fresh === null) return { ok: false, quiet: false, code: saved.error.code, message: saved.error.message };
      version = fresh.version;
      if (fresh.draft !== null) {
        const again = await i.save(fresh.draft);
        if (!again.ok) return { ok: false, quiet: false, code: again.error.code, message: again.error.message };
        version = again.aggregate.session.version;
      }
    }
  }
  const r = await i.select(selectCommand(i.setId, version, i.at, i.opId));
  if (r.ok) return { ok: true };
  // Only a stale version is a double tap; `write_conflict` and the rest are real failures Ben must see (review r2 S4).
  return { ok: false, quiet: r.error.code === 'stale_version', code: r.error.code, message: r.error.message };
}

// ---------------------------------------------------------------------------
// A pending row that isn't current, edited in place (Ben, 7 Dec)

/** The one-field step view the row editor draws (`CorrectionEditor`). */
export interface StepFieldView {
  value: number | null;
  down: StepTarget;
  up: StepTarget;
}

/** What a later row's editor and the keypad bar draw, from the planned-set view (the domain's own steps). */
export interface LaterEditorFields {
  loadField: LoadField | null;
  reps: StepFieldView | null;
  duration: StepFieldView | null;
  distance: StepFieldView | null;
}

/**
 * A later set's editor fields. Reps are one number here (a typed rep count makes the target exact); a range target
 * shows its low end.
 */
export function laterEditorFields(view: Pick<PlannedSetEditView, 'loadField' | 'reps' | 'duration' | 'distance'>): LaterEditorFields {
  return { loadField: view.loadField, reps: view.reps === null ? null : { value: view.reps.min.value, down: view.reps.min.down, up: view.reps.min.up }, duration: view.duration, distance: view.distance };
}

/** One typed or stepped value, as the planned-set edit the sheet uses (`PlannedSetEdits`). */
export type LaterValue = { field: 'load'; value: number | null } | { field: 'reps'; value: number | null } | { field: 'time'; value: number | null } | { field: 'distance'; value: number | null };

/** A later row's edits after one more value: earlier fields of the same row are kept (`Next ›` keeps the typed weight). */
export function laterEditsAfter(edits: PlannedSetEdits, v: LaterValue): PlannedSetEdits {
  switch (v.field) {
    case 'load':
      return { ...edits, load: v.value };
    case 'reps':
      return { ...edits, reps: v.value === null ? null : { min: Math.max(1, Math.round(v.value)), max: Math.max(1, Math.round(v.value)) } };
    case 'time':
      return { ...edits, durationS: v.value === null ? null : Math.max(0, Math.round(v.value)) };
    case 'distance':
      return { ...edits, distanceM: v.value === null ? null : Math.max(0, v.value) };
  }
}

/**
 * Closing a later row's editor: the one `edit_planned_set` to send, or null when nothing differs from the stored set
 * (no write, no toast). Only value fields: the row editor never touches type, rest or target effort.
 */
export function laterSavePatch(view: Pick<PlannedSetEditView, 'patch'> | null): NonNullable<PlannedSetEditView['patch']> | null {
  return view?.patch ?? null;
}

/**
 * (Ben, 7 Dec) A value saved to a pending set that isn't current without selecting it: its own draft (`save_draft`
 * accepts any pending set, version-guarded), from the draft it has or the values its row shows now, with `patch` laid
 * over. Used for the reps-in-reserve pick and `Copy previous` on a later row.
 */
export function laterDraftCommand(
  set: Pick<WorkoutSet, 'id' | 'status' | 'draft' | 'planned' | 'version'>,
  ex: Pick<SessionExercise, 'unit' | 'loadConvention' | 'measurement'>,
  patch: Partial<SetValues>,
  at: ZonedTimestamp,
): Extract<SessionCommand, { type: 'save_draft' }> | null {
  if (set.status !== 'pending') return null;
  const shown = shownPlanned(set, ex, null);
  const base: DraftValues = set.draft ?? { load: shown.load, reps: shown.reps?.max ?? null, durationS: shown.durationS, rpe: null, rir: null, ...(shown.distanceM === undefined ? {} : { distanceM: shown.distanceM }) };
  return { type: 'save_draft', at, setId: set.id, values: { ...base, ...patch }, expectedSetVersion: set.version };
}

// ---------------------------------------------------------------------------
// Top bar menu

export type WorkoutView = 'table' | 'focus';

export type WorkoutMenuId = 'view' | 'add_exercise' | 'time_left' | 'rest' | 'pause' | 'rename' | 'gym' | 'cues' | 'coach' | 'report' | 'undo_fit' | 'edit_times' | 'discard';

/**
 * The top bar's `⋯` (§4.6), in order. (Ben, 27 Oct; redesign §E1) `Finish` is always in the top bar itself (and in
 * the Log slot once all planned sets are done), so not in here; the gym is in here at every text size.
 */
export function workoutMenu(o: {
  view: WorkoutView;
  paused: boolean;
  openEnded: boolean;
  ax: boolean;
  gymName: string | null;
  /** Spoken cues on or off (the quick toggle mirrors Settings › Voice); absent when this build can't speak. */
  cuesOn?: boolean | undefined;
  /** The `+N min` fit can still be undone (`undoableTimeFit`; review build-a S1): `Undo fit to time`. */
  undoFit?: boolean | undefined;
  /** (Ben, 25 Oct) A past log: no clock, so no Pause and no spoken cues. */
  pastLog?: boolean | undefined;
  /** (Ben, 30 Nov) The Time left sheet has something to show (the elapsed time is tappable): `Time left` opens it too. */
  timeLeft?: boolean | undefined;
  /** (Ben, 22 Dec) Sets are left whose rest can change: `Rest`. */
  rest?: boolean | undefined;
}): { id: WorkoutMenuId; label: string }[] {
  const past = o.pastLog === true;
  return [
    { id: 'view' as const, label: o.view === 'table' ? 'Focus view' : 'Table view' },
    // (Ben, 30 Nov: "there's no in-workout option to add another exercise") Always here, in either view, not only on the last exercise.
    { id: 'add_exercise' as const, label: 'Add exercise' },
    ...(o.timeLeft === true && !past ? [{ id: 'time_left' as const, label: 'Time left' }] : []),
    // (Ben, 22 Dec) The Start sheet's rests, for the sets left.
    ...(o.rest === true && !past ? [{ id: 'rest' as const, label: 'Rest' }] : []),
    ...(past ? [] : [{ id: 'pause' as const, label: o.paused ? 'Resume workout' : 'Pause workout' }]),
    ...(o.openEnded ? [] : [{ id: 'rename' as const, label: 'Rename workout' }]),
    // (Ben, 27 Oct; redesign §E1) The top bar keeps the name, the time, ⋯ and Finish: the gym is in ⋯ at every text size.
    ...(o.gymName !== null ? [{ id: 'gym' as const, label: `Gym: ${o.gymName} ›` }] : []),
    ...(o.cuesOn === undefined || past ? [] : [{ id: 'cues' as const, label: o.cuesOn ? 'Turn off spoken cues' : 'Turn on spoken cues' }]),
    ...(o.undoFit === true ? [{ id: 'undo_fit' as const, label: 'Undo fit to time' }] : []),
    // (Ben, 22 Dec) Always reachable, not only under Adjust: an exercise that hurts, `Not sure where`, `Ill today`.
    { id: 'report' as const, label: REPORT_COPY.title },
    { id: 'coach' as const, label: 'Ask the coach' },
    // (Ben, 27 Oct; redesign §E1) Finish is always in the top bar, so not here too.
    { id: 'edit_times' as const, label: 'Edit workout times' },
    { id: 'discard' as const, label: 'Discard workout' },
  ];
}

/** Stored device setting (`workoutView`): Table unless Ben chose Focus. */
export function workoutViewOf(pref: unknown): WorkoutView {
  return pref === 'focus' ? 'focus' : 'table';
}

// ---------------------------------------------------------------------------
// The keypad's next field (design pass 1.4, Ben approved 20 Oct)

/**
 * The field `Next ›` moves to from the focused one: weight, then reps (a
 * cardio set's time, then its distance). Null: the accessory shows `Done`,
 * which closes the keypad and the editor together.
 */
export function keypadNext(p: { field: CellField | null; has: { reps: boolean; distance: boolean }; cardio: boolean }): CellField | null {
  if (p.field === 'load' && p.has.reps) return 'reps';
  if (p.field === 'time' && p.cardio && p.has.distance) return 'distance';
  return null;
}

/**
 * A value cell tapped in the open row (1.4): close it when it's the open
 * one, else open it with its field focused (`focus`), so typing starts at
 * once and, with the keypad already up, it stays up.
 */
export function openCellTap(editing: CellField | null, tapped: CellField): { kind: 'close' } | { kind: 'focus'; field: CellField } {
  return editing === tapped ? { kind: 'close' } : { kind: 'focus', field: tapped };
}

/** What `Next ›` does (review S3): focus the open row's next field, a done row's distance, or its next cell. */
export type KeypadNextAction = { kind: 'focus_open'; field: CellField } | { kind: 'focus_done_distance' } | { kind: 'done_cell'; setId: string; field: CellField };

/** The fields a row's editor has, for `keypadNext`. */
export interface KeypadFields {
  reps: boolean;
  distance: boolean;
  cardio: boolean;
}

/**
 * `Next ›` on the number keypad (design pass 1.4, review S3): from the focused
 * field to the next one, on the open row or a done row's correction. Null: the
 * accessory shows `Done`. A done row moves within the same correction, so its
 * draft and opId carry over and one `correctSet` is sent on close.
 */
export function keypadNextAction(p: { keypad: { row: 'open' | 'done' | 'later'; field: CellField } | null; open: KeypadFields | null; done: (KeypadFields & { setId: string }) | null }): KeypadNextAction | null {
  if (p.keypad === null) return null;
  const fields = p.keypad.row === 'open' ? p.open : p.done;
  if (fields === null) return null;
  const next = keypadNext({ field: p.keypad.field, has: { reps: fields.reps, distance: fields.distance }, cardio: fields.cardio });
  if (next === null) return null;
  if (p.keypad.row === 'open') return { kind: 'focus_open', field: next };
  if (next === 'distance') return { kind: 'focus_done_distance' };
  return p.done === null ? null : { kind: 'done_cell', setId: p.done.setId, field: next };
}

/**
 * A done row's correction draft after one field changes (review S3): the
 * values shown plus the change, same set and opId, so `Next ›` from the
 * weight to the reps keeps the typed weight.
 */
export function mergeCorrection<V extends object>(c: { setId: string; values: V | null; opId: string } | null, shown: V, patch: Partial<V>): { setId: string; values: V; opId: string } | null {
  return c === null ? null : { ...c, values: { ...shown, ...patch } };
}

// ---------------------------------------------------------------------------
// In-place cell entry (Ben, 20 Oct)

/**
 * Whether a cell edits in place (Ben, 20 Oct: "it should just use the original
 * input and change there"): the tapped KG, REPS, TIME or DIST cell becomes the
 * field itself, with no second editor line. Cardio's one `TIME · DIST` cell
 * holds two values, so it keeps its time-and-distance pair under the row.
 */
export function editsInPlace(p: { field: CellField; cardio: boolean }): boolean {
  return !(p.cardio && (p.field === 'time' || p.field === 'distance'));
}

/** A field's value and its achievable steps (from `buildActiveSetView` / `buildSetEditView`). */
export interface CellStepField {
  value: number | null;
  down: StepTarget;
  up: StepTarget;
}

/** The fields a row's in-place entry can edit. */
export interface CellFields {
  load: (CellStepField & { assisted: boolean }) | null;
  reps: CellStepField | null;
  duration: CellStepField | null;
  distance: CellStepField | null;
}

/** The bar on the keypad while a cell is edited in place: − + (one achievable step), `Next ›` when there is a next field, `Done`. */
export interface CellKeypadBar {
  field: CellField;
  down: StepTarget;
  up: StepTarget;
  /** VoiceOver for − and +: `Decrease weight to 5 kg`, `More assistance (easier) to 25 kg`; the disabled reason as a hint. */
  decreaseLabel: string;
  increaseLabel: string;
  /** Why + is off at the equipment's max (`Max 40 kg`), shown on the bar as the stepper showed it; null otherwise. */
  limit: string | null;
  next: KeypadNextAction | null;
}

function stepFieldOf(fields: CellFields, field: CellField): CellStepField | null {
  return field === 'load' ? fields.load : field === 'reps' ? fields.reps : field === 'time' ? fields.duration : fields.distance;
}

/**
 * The keypad bar for the cell being edited, or null (no cell, or cardio's
 * pair, which keeps its own − / + tiles). The steps are the domain's own
 * (achievable loads on this gym's equipment, ±1 rep), never worked out here.
 */
export function cellKeypadBar(p: { field: CellField | null; fields: CellFields | null; cardio: boolean; next: KeypadNextAction | null }): CellKeypadBar | null {
  if (p.field === null || p.fields === null || !editsInPlace({ field: p.field, cardio: p.cardio })) return null;
  const f = stepFieldOf(p.fields, p.field);
  if (f === null) return null;
  const assisted = p.field === 'load' && p.fields.load?.assisted === true;
  const noun = p.field === 'load' ? 'weight' : p.field;
  const decrease = assisted ? 'Less assistance (harder)' : `Decrease ${noun}`;
  const increase = assisted ? 'More assistance (easier)' : `Increase ${noun}`;
  const label = (describe: string, t: StepTarget) => (t.enabled ? `${describe} to ${t.label}` : describe);
  const limit = !f.up.enabled && f.value !== null ? f.up.reason : null;
  return { field: p.field, down: f.down, up: f.up, decreaseLabel: label(decrease, f.down), increaseLabel: label(increase, f.up), limit, next: p.next };
}

/**
 * The keypad bar's last key, open row or done row's correction alike: `Done` closes the keypad and keeps what was
 * typed (saved to the set's target, or the correction saved); nothing is logged and it is never disabled. Logging is
 * one tap away once the keypad is closed (Log in the action bar).
 * Ben asked 6 Dec; reverses the 27 Oct `Log ✓` key on the open row (redesign §E1).
 */
export type KeypadCommitKey = { kind: 'close'; label: 'Done'; accessibilityLabel: 'Done'; enabled: true; hint: null };

export function keypadCommitKey(): KeypadCommitKey {
  return { kind: 'close', label: 'Done', accessibilityLabel: 'Done', enabled: true, hint: null };
}

/**
 * The Focus view's primary button while a number field is being edited (Ben, 6 Dec): `Done` closes the keyboard and
 * keeps the typed value; once it is closed the normal primary (`Log ...`) is back. Table view has no action bar
 * under the keypad (its own Done key is `keypadCommitKey`), so it is left alone.
 */
export function focusKeypadPrimary(p: { tableMode: boolean; keypadOpen: boolean }): { label: 'Done' } | null {
  return !p.tableMode && p.keypadOpen ? { label: 'Done' } : null;
}

/**
 * VoiceOver for a cell while it is the field (Ben, 20 Oct): `Set 3 weight,
 * 7.5 kg each`, `Set 3 reps, 12`, `Set 2 assistance, 20 kg`, `Set 1 time,
 * 45 seconds`, `Set 4 weight, none`.
 */
export function cellInputA11y(p: { stepName: string; field: CellField; value: number | null; unitText?: string | null; assisted?: boolean }): string {
  const noun = p.field === 'load' ? (p.assisted === true ? 'assistance' : 'weight') : p.field;
  if (p.value === null) return `${p.stepName} ${noun}, none`;
  const unit = p.field === 'load' ? (p.unitText ?? '') : p.field === 'time' ? 'seconds' : p.field === 'distance' ? 'metres' : '';
  return `${p.stepName} ${noun}, ${String(p.value)}${unit === '' ? '' : ` ${unit}`}`;
}
