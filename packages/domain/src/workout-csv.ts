import type { LoadConvention, SetType, WorkoutSet } from '@fizz/schemas';
import { localDateTimeText } from './calendar';
import { normaliseExclusions, EXCLUSION_WORD } from './exclusions';
import type { HistoryLike } from './history-summary';
import { parseCsv } from './import/csv';
import { equipmentOfRow } from './session/equipment-snapshot';
import { dateOnlyOf, workoutDurationMs } from './session/view';
import { toMs } from './time';

/**
 * `Workouts (CSV)` (build-22dec S5): every logged set, one row each, for spreadsheets and other apps. Not a backup.
 *
 * - The first 12 columns are Strong's own (docs/research/ai-import.md §Strong, old), in its order, so an app that
 *   reads Strong files finds what it knows. Everything it has no column for follows: units, load convention, zone,
 *   RIR, gym, equipment and where an imported set came from.
 * - Numbers are written as numbers, as stored. Free text a spreadsheet would run as a formula gets a leading `'`
 *   (rule 8: text is data), as the import results file does.
 * - RFC 4180: CRLF lines, quotes doubled. The file starts with a byte order mark, or Excel misreads accents.
 *
 * Pure; the caller pages the history in, so a long one never has to be in memory twice.
 */
export const WORKOUT_CSV_COLUMNS = [
  'Date',
  'Workout Name',
  'Duration',
  'Exercise Name',
  'Set Order',
  'Weight',
  'Reps',
  'Distance',
  'Seconds',
  'Notes',
  'Workout Notes',
  'RPE',
  'Weight Unit',
  'Load Type',
  'Distance Unit',
  'RIR',
  'Set Type',
  'Side',
  'Superset',
  'Exercise Notes',
  'Gym',
  'Equipment',
  'Time Zone',
  'Start (UTC)',
  'Logged At',
  'Left Out Of Records',
  'Edited',
  'Source',
  'Source File',
  'Source Row',
  'Source Exercise',
  'Source Values',
  'Workout ID',
  'Set ID',
] as const;
export type WorkoutCsvColumn = (typeof WORKOUT_CSV_COLUMNS)[number];

/** The source row an imported set came from, as written in the file. */
export interface CsvSetSource {
  fileName: string;
  /** The file's first line, for the cells' names. */
  header: string;
  row: number;
  exerciseName: string;
  cells: readonly string[];
  /** `18:02` as written in the file (no zone), when it had one. */
  startLocal: string | null;
}

export interface WorkoutCsvContext {
  /** Gym names by ID, deleted gyms included where known. */
  gymNames: ReadonlyMap<string, string>;
  /** Imported sets' source rows, by set ID. */
  sources: ReadonlyMap<string, CsvSetSource>;
}

const LOAD_TYPE: Readonly<Record<LoadConvention, string>> = { total: 'total', per_hand: 'per hand', stack: 'stack', added: 'added', assistance: 'assistance', bodyweight: 'bodyweight' };
const SET_TYPE: Readonly<Record<SetType, string>> = { warmup: 'warm-up', working: 'working', top: 'top', backoff: 'back-off', drop: 'drop' };

/** What a spreadsheet can read as the start of a formula, past any leading space, full-width signs included. */
const FORMULA_START = /^[\s\u200b\ufeff]*[=+\-@\uff1d\uff0b\uff0d\uff20]/;
/** Control characters no CSV reader wants; tabs and line breaks stay (quoted). */
// eslint-disable-next-line no-control-regex -- removing them is the point
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** Half of a broken emoji can't be written as UTF-8. */
const SURROGATES = /[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g;

function quoted(value: string): string {
  // `;` and tab too: a spreadsheet set to split on them would otherwise start a new cell inside the text.
  return /[",;\t\n\r]/.test(value) || value !== value.trim() ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Free text as one safe CSV cell. */
export function csvText(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const clean = value.replace(/\r\n?/g, '\n').replace(CONTROL, '').replace(SURROGATES, (m) => (m.length === 2 ? m : '\ufffd'));
  return quoted(FORMULA_START.test(clean) || /^[\t\n]/.test(clean) ? `'${clean}` : clean);
}

/** A number as stored, never as a formula or in exponent form. */
export function csvNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const s = String(value);
  return s.includes('e') ? value.toFixed(6).replace(/\.?0+$/, '') : s;
}

/** Strong's `1h 5m` / `52m`. */
function durationText(ms: number | null): string {
  if (ms === null) return '';
  const min = Math.floor(ms / 60_000);
  return min >= 60 ? `${String(Math.floor(min / 60))}h ${String(min % 60)}m` : `${String(min)}m`;
}

/** The source row's cells as written: named by the file's header when it has one name per cell, else in order. */
function sourceValues(s: CsvSetSource): string {
  for (const delimiter of [',', ';', '\t'] as const) {
    const names = parseCsv(s.header, delimiter)[0]?.cells.map((c) => c.trim()) ?? [];
    if (names.length > 1 && names.length === s.cells.length && new Set(names).size === names.length) return JSON.stringify(Object.fromEntries(names.map((n, i) => [n, s.cells[i] ?? ''])));
  }
  return JSON.stringify(s.cells);
}

/** Sets in order, the other side of a one-sided set straight after it (its row is stored last). */
function sidesTogether(sets: readonly WorkoutSet[]): WorkoutSet[] {
  const ordered = [...sets].sort((a, b) => a.index - b.index);
  const ids = new Set(ordered.map((s) => s.id));
  const follows = (s: WorkoutSet) => s.pairedWithSetId !== null && ids.has(s.pairedWithSetId);
  return ordered.filter((s) => !follows(s)).flatMap((s) => [s, ...ordered.filter((o) => o.pairedWithSetId === s.id)]);
}

export function workoutCsvHeader(): string {
  return `\ufeff${WORKOUT_CSV_COLUMNS.join(',')}\r\n`;
}

/** One workout's logged sets as CSV lines (each ending in CRLF), exercises and sets in workout order; '' for none. */
export function workoutCsvRows(w: HistoryLike, ctx: WorkoutCsvContext): { text: string; sets: number } {
  const { session } = w;
  const tz = session.startedAt.tz;
  const day = dateOnlyOf(session);
  const setsOf = new Map<string, WorkoutSet[]>();
  for (const s of w.sets) {
    if (s.status !== 'completed' || s.actual === null) continue;
    const list = setsOf.get(s.sessionExerciseId);
    if (list === undefined) setsOf.set(s.sessionExerciseId, [s]);
    else list.push(s);
  }
  const duration = durationText(workoutDurationMs(w, session.endedAt === null ? toMs(session.startedAt.utc) : toMs(session.endedAt.utc)));
  // Entered later, or read from a file: the sets' own times are placeholders, never shown as real (rule 6).
  const timed = session.source !== 'import' && session.pastLog === undefined;
  /** Working sets numbered from 1 across an exercise's parts (a gym switch splits its row). */
  const numbers = new Map<string, number>();
  const lines: string[] = [];
  for (const e of [...w.exercises].sort((a, b) => a.order - b.order)) {
    const sets = setsOf.get(e.id);
    if (sets === undefined || e.removed !== undefined) continue;
    const root = e.continuesFromId ?? e.id;
    const item = equipmentOfRow(session.equipmentSnapshot, e);
    const gymId = item?.gymId ?? session.gymId;
    let order = 'W';
    let last: string | null = null;
    for (const s of sidesTogether(sets)) {
      const a = s.actual;
      if (a === null) continue;
      // The other side of a set keeps its number: the pair is one prescribed set.
      const sameSet = s.pairedWithSetId !== null && s.pairedWithSetId === last;
      last = s.id;
      if (s.setType === 'warmup') order = 'W';
      else if (!sameSet) {
        const n = (numbers.get(root) ?? 0) + 1;
        numbers.set(root, n);
        order = s.setType === 'drop' ? 'D' : String(n);
      }
      const source = ctx.sources.get(s.id);
      const cells: Record<WorkoutCsvColumn, string> = {
        // A date-only workout has no time to give, and no zone (rule 6).
        Date: day === null ? localDateTimeText(toMs(session.startedAt.utc), tz) : source?.startLocal ? `${day} ${source.startLocal}:00` : day,
        'Workout Name': csvText(session.routineName),
        Duration: duration,
        'Exercise Name': csvText(e.exerciseName),
        'Set Order': order,
        Weight: csvNumber(a.load?.value),
        Reps: csvNumber(a.reps),
        Distance: csvNumber(a.distanceM),
        Seconds: csvNumber(a.durationS),
        Notes: csvText(s.note),
        'Workout Notes': '',
        RPE: csvNumber(a.rpe),
        'Weight Unit': a.load?.unit ?? '',
        'Load Type': a.load ? LOAD_TYPE[a.load.convention] : '',
        'Distance Unit': a.distanceM === null || a.distanceM === undefined ? '' : 'm',
        RIR: csvNumber(a.rir),
        'Set Type': SET_TYPE[s.setType],
        Side: s.side === 'both' ? 'each side' : (s.side ?? ''),
        Superset: csvText(e.supersetGroup),
        'Exercise Notes': csvText(e.note),
        Gym: csvText(gymId === null ? '' : ctx.gymNames.get(gymId)),
        Equipment: csvText(item?.name),
        'Time Zone': day === null ? tz : '',
        'Start (UTC)': day === null ? session.startedAt.utc : '',
        'Logged At': timed && s.completedAt !== null ? localDateTimeText(toMs(s.completedAt.utc), s.completedAt.tz) : '',
        'Left Out Of Records': csvText(normaliseExclusions(s.exclusions).map((x) => EXCLUSION_WORD[x]).join(', ')),
        Edited: s.edited ? 'yes' : '',
        Source: session.source === 'import' ? 'import' : 'GymSmarter',
        'Source File': csvText(source?.fileName),
        'Source Row': csvNumber(source?.row),
        'Source Exercise': csvText(source?.exerciseName),
        'Source Values': source === undefined ? '' : csvText(sourceValues(source)),
        'Workout ID': session.id,
        'Set ID': s.id,
      };
      lines.push(`${WORKOUT_CSV_COLUMNS.map((c) => cells[c]).join(',')}\r\n`);
    }
  }
  return { text: lines.join(''), sets: lines.length };
}
