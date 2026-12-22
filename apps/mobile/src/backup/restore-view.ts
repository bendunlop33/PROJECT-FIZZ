import { toMs } from '@fizz/domain';
import type { BackupError, LastSwitch, RestorePreview } from '@fizz/persistence';

import { formatShortDate, formatTime, formatWhen } from '../format/dates';
import { formatCount, plural } from '../format/numbers';
import type { BackupRecord } from './manifest';

/**
 * Wording for Restore and Check a backup (data-import-export.md §2.3, §2.4,
 * §3.3, §5). Pure: the screens only render what these return.
 *
 * This build restores the whole file (one section). The two-section format
 * (DX11) is deferred, as the critic recommended (critic-pass-1 §3.1); the
 * preview therefore shows one count table.
 */

export interface CountRow {
  label: string;
  backup: string;
  phone: string;
}

export interface RestorePreviewView {
  /** `Made Thu 8 Oct 2026, 19:05` */
  made: string;
  /** `GymSmarter 0.1.0 (build 12)` */
  app: string;
  rows: CountRow[];
  /** Status-warning lines (what would be replaced). */
  warnings: string[];
  /** Info lines (migration, credentials, undo). */
  notes: string[];
  /** The confirm alert before a restore that replaces something; null = the primary is the confirmation. */
  confirm: { title: string; message: string } | null;
  identical: boolean;
  /** The state this preview describes; Restore passes it back so a stale preview is never applied (review S5). */
  stamp: string;
}

export interface WhenContext {
  nowMs: number;
  tz: string;
  locale?: string;
}

function madeLine(utc: string, ctx: WhenContext): string {
  const ms = toMs(utc);
  const year = new Intl.DateTimeFormat(ctx.locale, { year: 'numeric', timeZone: ctx.tz }).format(ms);
  return `Made ${formatShortDate(ms, ctx.tz, ctx.locale)} ${year}, ${formatTime(ms, ctx.tz, ctx.locale)}`;
}

export function appLine(app: { name: string; version: string; build: string | null }): string {
  return `${app.name} ${app.version}${app.build ? ` (build ${app.build})` : ''}`;
}

export function buildRestorePreviewView(p: RestorePreview, ctx: WhenContext): RestorePreviewView {
  const b = p.backup.counts;
  const c = p.current.counts;
  const n = (v: number) => formatCount(v, ctx.locale);
  const rows: CountRow[] = [
    { label: 'Workouts', backup: n(b.finishedWorkouts), phone: n(c.finishedWorkouts) },
    { label: 'Sets', backup: n(b.loggedSets), phone: n(c.loggedSets) },
    { label: 'Gyms', backup: n(b.gyms), phone: n(c.gyms) },
    { label: 'Equipment', backup: n(b.equipment), phone: n(c.equipment) },
    { label: 'Exercises', backup: n(b.exercises), phone: n(c.exercises) },
  ];
  if (b.unfinishedWorkouts + c.unfinishedWorkouts > 0) rows.push({ label: 'Unfinished workouts', backup: n(b.unfinishedWorkouts), phone: n(c.unfinishedWorkouts) });
  // Deleted workouts on their own line, never in Workouts (delete-workouts §5, §6.5).
  if (b.deletedWorkouts + c.deletedWorkouts > 0) rows.push({ label: 'Recently deleted', backup: n(b.deletedWorkouts), phone: n(c.deletedWorkouts) });

  const made = formatWhen(toMs(p.backup.createdAt.utc), ctx.nowMs, ctx.tz, ctx.locale);
  const lines = replaceLines(p, ctx);
  const notes: string[] = [];
  if (p.needsMigration) notes.push('This backup is from an older GymSmarter. It’s updated as it’s restored.');
  notes.push('Coach sign-in not included');
  notes.push('You can undo this from Backup.');

  const confirm =
    lines.length === 0
      ? null
      : {
          title: 'Replace your data on this phone?',
          message: `Compared with the backup from ${made}: ${lines.map((l) => l.short).join(' ')} You can undo this from Backup.`,
        };
  return {
    made: madeLine(p.backup.createdAt.utc, ctx),
    app: appLine(p.backup.app),
    rows,
    warnings: lines.map((l) => l.long),
    notes,
    confirm,
    identical: p.identical,
    stamp: p.stamp,
  };
}

/**
 * What a restore replaces (PM decision on review SP3): records on this phone
 * that the backup doesn't have, records whose content differs from the
 * backup's, and anything only in the data kept for Undo (review S2), which a
 * restore deletes. `long` is the preview's warning; `short` goes in the alert.
 */
function replaceLines(p: RestorePreview, ctx: WhenContext): { long: string; short: string }[] {
  if (p.identical) return [];
  const out: { long: string; short: string }[] = [];
  const workouts = (n: number) => plural(n, 'workout', 'workouts', ctx.locale);
  const records = (n: number) => plural(n, 'other record', 'other records', ctx.locale);
  const isnt = (n: number) => (n === 1 ? 'isn’t' : 'aren’t');
  const newest = (utc: string | null) => (utc ? ` (newest: ${formatShortDate(toMs(utc), ctx.tz, ctx.locale)})` : '');
  const only = p.onlyOnPhone;
  if (only.workouts > 0) {
    const text = `${workouts(only.workouts)} on this phone ${isnt(only.workouts)} in this backup${newest(only.newestWorkoutUtc)}.`;
    out.push({ long: `${text} ${only.workouts === 1 ? 'It’ll' : 'They’ll'} be replaced.`, short: text });
  }
  if (only.otherRecords > 0) {
    const text = `${records(only.otherRecords)} on this phone (gyms, equipment, check-ins and similar) ${isnt(only.otherRecords)} in this backup.`;
    out.push({ long: `${text} ${only.otherRecords === 1 ? 'It’ll' : 'They’ll'} be replaced.`, short: text });
  }
  const changed = p.changedOnPhone;
  if (changed.workouts > 0) {
    const text = `${workouts(changed.workouts)} on this phone ${changed.workouts === 1 ? 'differs' : 'differ'} from the backup’s copy, changed since it was made${newest(changed.newestWorkoutUtc)}.`;
    out.push({ long: `${text} The backup’s version replaces ${changed.workouts === 1 ? 'it' : 'them'}.`, short: text });
  }
  if (changed.otherRecords > 0) {
    const text = `${records(changed.otherRecords)} on this phone ${changed.otherRecords === 1 ? 'differs' : 'differ'} from the backup’s copy (a gym, an exercise or similar was changed since).`;
    out.push({ long: `${text} The backup’s version replaces ${changed.otherRecords === 1 ? 'it' : 'them'}.`, short: text });
  }
  if (p.deletedSinceBackup > 0) {
    // DW28's `Keep deleted` / `Bring back` choice isn't built (DW-Q4, ADR 0024): say what happens.
    const text = `${workouts(p.deletedSinceBackup)} you deleted since this backup ${p.deletedSinceBackup === 1 ? 'comes' : 'come'} back.`;
    out.push({ long: text, short: text });
  }
  const kept = p.keptForUndo;
  if (kept !== null) {
    const since = kept.keptSinceUtc ? ` (what you switched away from on ${formatShortDate(toMs(kept.keptSinceUtc), ctx.tz, ctx.locale)}, ${formatTime(toMs(kept.keptSinceUtc), ctx.tz, ctx.locale)})` : '';
    if (kept.unreadable) {
      const text = `The data kept for Undo${since} couldn’t be read, so GymSmarter can’t say what’s in it. This restore deletes it.`;
      out.push({ long: text, short: text });
    } else if (kept.workouts + kept.otherRecords > 0) {
      const parts = [kept.workouts > 0 ? `${workouts(kept.workouts)}${newest(kept.newestWorkoutUtc)}` : null, kept.otherRecords > 0 ? records(kept.otherRecords) : null].filter((x): x is string => x !== null);
      const text = `The data kept for Undo${since} holds ${parts.join(' and ')} that ${kept.workouts + kept.otherRecords === 1 ? 'isn’t' : 'aren’t'} on this phone or in this backup. This restore deletes that copy, so ${kept.workouts + kept.otherRecords === 1 ? 'it’s' : 'they’re'} lost unless saved in another backup.`;
      out.push({ long: text, short: text });
    }
  }
  return out;
}

/** One line per failure (data-import-export §3.3, §5). Every one ends `Data unchanged.` (minimal-copy O14). */
export function describeBackupError(e: BackupError): string {
  switch (e.code) {
    case 'not_a_backup':
      return 'This isn’t a GymSmarter backup file. Data unchanged.';
    case 'checksum_mismatch':
    case 'counts_mismatch':
      return 'This backup file is damaged (its checksum doesn’t match). Data unchanged.';
    case 'malformed':
      return 'This backup file is damaged or incomplete. Data unchanged.';
    case 'backup_too_new':
    case 'schema_too_new':
      return 'This backup was made by a newer GymSmarter. Install that build or newer first. Data unchanged.';
    case 'unexpected_tables':
    case 'unexpected_columns':
      return 'This backup doesn’t match any GymSmarter database layout, so it wasn’t read. Data unchanged.';
    case 'integrity_failed':
      return `This backup has ${plural(e.issues?.length ?? 1, 'damaged record', 'damaged records')}, so it can’t be restored. Data unchanged.`;
    case 'preview_stale':
      return 'Your data changed since this preview, so nothing was restored. Check the updated preview and confirm again.';
    case 'nothing_to_roll_back':
      return 'There’s no earlier data to go back to.';
    case 'kept_copy_at_risk':
      return 'The copy kept for Undo holds data that isn’t on this phone. Nothing was reset.';
    case 'restore_failed':
      return `Restore didn’t finish: ${e.message.replace(/^Restore failed[;:]?\s*/i, '')} Your data is as it was.`;
  }
}

export interface CheckResultView {
  ok: boolean;
  title: string;
  lines: string[];
}

/** `Check a backup` result (§2.4). */
export function buildCheckResultView(
  r: { restorable: boolean; preview: RestorePreview; issues: readonly { path: string; message: string }[] },
  ctx: WhenContext,
  newestGoodUtc: string | null,
): CheckResultView {
  const b = r.preview.backup.counts;
  const made = `Made ${formatWhen(toMs(r.preview.backup.createdAt.utc), ctx.nowMs, ctx.tz, ctx.locale)}`;
  const counts = `${plural(b.finishedWorkouts, 'workout', 'workouts', ctx.locale)} · ${plural(b.loggedSets, 'set', 'sets', ctx.locale)} · ${plural(b.gyms, 'gym', 'gyms', ctx.locale)}`;
  // Deleted workouts on their own line, not in the workout total (delete-workouts §6.5).
  const deleted = b.deletedWorkouts > 0 ? plural(b.deletedWorkouts, 'deleted workout', 'deleted workouts', ctx.locale) : null;
  if (r.restorable) {
    return { ok: true, title: 'This backup restores', lines: [made, counts, deleted, r.preview.needsMigration ? 'It’s from an older GymSmarter and is updated when restored.' : null, 'Nothing on this phone was changed.'].filter((l): l is string => l !== null) };
  }
  return {
    ok: false,
    title: 'This backup won’t restore',
    lines: [
      made,
      `${formatCount(r.issues.length, ctx.locale)} ${r.issues.length === 1 ? 'record is' : 'records are'} damaged.`,
      newestGoodUtc ? `Your newest good backup: ${formatShortDate(toMs(newestGoodUtc), ctx.tz, ctx.locale)}.` : null,
      'Nothing on this phone was changed.',
    ].filter((l): l is string => l !== null),
  };
}

/** `Undo last restore` / `Undo last reset` row (§3.3, §3.6). */
export function rollbackRowView(target: { available: boolean; last: { atUtc: string; reason: LastSwitch['reason'] } | null }, ctx: WhenContext): { title: string; subtitle: string } | null {
  if (!target.available || target.last === null) return null;
  const when = formatWhen(toMs(target.last.atUtc), ctx.nowMs, ctx.tz, ctx.locale);
  switch (target.last.reason) {
    case 'restore':
      return { title: 'Undo last restore', subtitle: `Brings back your data from before ${when}` };
    case 'rollback':
      return { title: 'Switch back to the restored backup', subtitle: `You undid a restore at ${when}` };
    case 'reset':
      return { title: 'Undo last reset', subtitle: `Brings back coaching knowledge from before ${when}` };
    case 'undo_reset':
      return { title: 'Switch back to the reset coaching knowledge', subtitle: `You undid a reset at ${when}` };
  }
}

/**
 * The `Undo last restore` / `Undo last reset` confirmation's message. Undo
 * (or redo) of a reset changes coaching knowledge only (review r5 S1);
 * undoing a restore swaps all data, so it says where anything since stays.
 */
export function rollbackConfirmMessage(row: { subtitle: string }, reason: LastSwitch['reason']): string {
  if (reason === 'reset' || reason === 'undo_reset') return `${row.subtitle}. Your data isn’t changed.`;
  return `${row.subtitle}. Anything logged since then stays only in the data you switch away from, which is kept so you can switch again.`;
}

/** The restore screen's steps, as far as leaving the screen is concerned. */
export type RestoreStepKind = 'choose' | 'checking' | 'error' | 'checked' | 'preview' | 'restoring' | 'done' | 'undoing';

/**
 * Whether the header Back button and the swipe-back gesture are offered
 * (onboarding §4.5, PM decision RS2 on the re-review, 2026-10-09).
 *
 * - While the database switches (`restoring`, `undoing`) there is no way out:
 *   the cover is up and the services are being replaced.
 * - After a restore from Welcome the only exits are `Done` (relaunch, so
 *   cold-start recovery runs and the restored profile opens Today) and
 *   `Undo restore`. Back would return to first-run setup over the restored
 *   data (review R2).
 */
export function restoreBackAllowed(step: RestoreStepKind, fromWelcome: boolean): boolean {
  if (step === 'restoring' || step === 'undoing') return false;
  if (step === 'done') return !fromWelcome;
  return true;
}

/** Why an on-phone backup was made, for the choose list (§2.3 step 1). */
export function backupReasonLabel(reason: BackupRecord['reason']): string {
  switch (reason) {
    case 'manual':
      return 'Saved by you';
    case 'before_import':
      return 'Before a FitNotes import';
    case 'after_import':
      return 'After a FitNotes import';
    // Copy unconfirmed by the designer (fix-backup review N3).
    case 'after_undo_import':
      return 'After undoing an import';
    case 'after_delete':
      return 'Coaching knowledge only';
    case 'before_reset':
      return 'Before Reset coaching knowledge';
    case 'kept_for_undo':
      return 'Copy kept for Undo, saved before Reset';
    case 'review_saved':
      return 'After a review';
    case 'workout_finished':
    case 'catch_up':
      return 'After a workout';
  }
}
