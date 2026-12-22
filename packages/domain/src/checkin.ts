import type {
  CheckIn,
  CheckInHistoryEntry,
  CheckInOutcome,
  CheckInReason,
  CheckInScore,
  PainArea,
  PainFlag,
  ZonedTimestamp,
} from '@fizz/schemas';
import { CHECK_IN_NOTE_MAX } from '@fizz/schemas';
import type { PainStatus } from './progression';
import { toMs } from './time';

/**
 * What Ben says about how he is (Your data, as given). The pre-workout check-in and its lighter-session offer are
 * retired (Ben, 22 Dec: `Kill the check in`; Easier at Start replaces them). What is left: `Ill today` and `Not sure
 * where` from the workout's `Pain or illness`, reading past check-ins, and pain flags (rule 9). Pure: nothing here
 * turns any of it into a score, and the progression rules read only its pain mention.
 */

export const CHECK_IN_REASONS: readonly CheckInReason[] = ['tired', 'poor_sleep', 'sore_training', 'stressed', 'ill', 'pain', 'other'];

/** Chip labels (check-in.md §5.1). */
export const CHECK_IN_REASON_LABEL: Record<CheckInReason, string> = {
  tired: 'Tired',
  poor_sleep: 'Poor sleep',
  sore_training: 'Sore (from training)',
  stressed: 'Stressed',
  ill: 'Feeling ill',
  pain: 'Pain',
  other: 'Other',
};

export const PAIN_AREAS: readonly PainArea[] = ['shoulder', 'elbow', 'wrist', 'neck', 'back', 'hip', 'knee', 'ankle', 'other'];
export const PAIN_AREA_LABEL: Record<PainArea, string> = {
  shoulder: 'Shoulder',
  elbow: 'Elbow',
  wrist: 'Wrist',
  neck: 'Neck',
  back: 'Back',
  hip: 'Hip',
  knee: 'Knee',
  ankle: 'Ankle',
  other: 'Other',
};

export function scoreText(score: number): string {
  return `${score} of 5`;
}

/** Reasons as Ben picked them, in chip order (`Tired · Poor sleep`). */
export function reasonsText(reasons: readonly CheckInReason[], separator = ' · '): string {
  return CHECK_IN_REASONS.filter((r) => reasons.includes(r))
    .map((r) => CHECK_IN_REASON_LABEL[r])
    .join(separator);
}

/** Pain picked but no movement flagged (CI8): the summary asks Ben to choose movements. */
export function painMentionedNotFlagged(checkIn: Pick<CheckIn, 'reasons' | 'painFlagIds'>): boolean {
  return checkIn.reasons.includes('pain') && checkIn.painFlagIds.length === 0;
}

/** (Ben, 22 Dec) `Pain or illness`: the sheet's words. */
export const REPORT_COPY = {
  title: 'Pain or illness',
  ill: 'Ill today',
  notSure: 'Not sure where',
  skipWorkout: 'Skip workout',
  trainAnyway: 'Train anyway',
} as const;

/** What Ben said, for Summary's line: a past score as given, else his report in its own words. Null: nothing to show. */
export function checkInSaid(checkIn: Pick<CheckIn, 'score' | 'reasons' | 'note' | 'painFlagIds'>): string | null {
  if (checkIn.score !== null) return `How you said you felt: ${scoreText(checkIn.score)}`;
  const said = [checkIn.reasons.includes('ill') ? REPORT_COPY.ill : null, checkIn.reasons.includes('pain') ? 'Pain' : null].filter((x): x is string => x !== null);
  return said.length === 0 ? null : said.join(' · ');
}

export function normaliseNote(note: string | null | undefined): string | undefined {
  if (note === null || note === undefined) return undefined;
  const t = note.trim();
  return t === '' ? undefined : t.slice(0, CHECK_IN_NOTE_MAX);
}

export interface NewCheckInInput {
  id: string;
  ownerId: string;
  opId: string;
  /** Null: not asked (every report since 22 Dec). */
  score: CheckInScore | null;
  reasons?: readonly CheckInReason[];
  note?: string | null;
  at: ZonedTimestamp;
  localDate: string;
}

/** `recordCheckIn`: written at the tap. */
export function newCheckIn(input: NewCheckInInput): CheckIn {
  const note = normaliseNote(input.note);
  return {
    id: input.id,
    ownerId: input.ownerId,
    version: 1,
    createdAtUtc: input.at.utc,
    updatedAtUtc: input.at.utc,
    score: input.score,
    reasons: CHECK_IN_REASONS.filter((r) => input.reasons?.includes(r) ?? false),
    ...(note === undefined ? {} : { note }),
    scale: { version: 1, low: 'rough', high: 'great' },
    recordedAt: input.at,
    localDate: input.localDate,
    input: { kind: 'tap' },
    outcome: 'not_started',
    painFlagIds: [],
    createdByOpId: input.opId,
    appliedOps: [],
    history: [],
  };
}

export interface CheckInPatch {
  score?: CheckInScore;
  reasons?: readonly CheckInReason[];
  /** null clears the note. */
  note?: string | null;
  painFlagIds?: readonly string[];
  outcome?: CheckInOutcome;
}

export type CheckInPatchResult = { kind: 'duplicate' } | { kind: 'unchanged' } | { kind: 'updated'; checkIn: CheckIn };

const MAX_APPLIED_OPS = 50;

/**
 * `updateCheckIn` / `setCheckInOutcome`: versioned and audited (CI13). A
 * retried opId is a duplicate. The version check is the caller's (it compares
 * the stored version with the one Ben saw). Changing a check-in never changes
 * sets, adjustments, pain flags or next-time targets.
 */
export function applyCheckInPatch(current: CheckIn, patch: CheckInPatch, opId: string, at: ZonedTimestamp): CheckInPatchResult {
  if (current.createdByOpId === opId || current.appliedOps.includes(opId)) return { kind: 'duplicate' };
  const history: CheckInHistoryEntry[] = [];
  const next: CheckIn = { ...current };
  if (patch.score !== undefined && patch.score !== current.score) {
    history.push({ atUtc: at.utc, opId, field: 'score', from: current.score, to: patch.score });
    next.score = patch.score;
  }
  if (patch.reasons !== undefined) {
    const reasons = CHECK_IN_REASONS.filter((r) => patch.reasons?.includes(r) ?? false);
    if (reasons.join() !== current.reasons.join()) {
      history.push({ atUtc: at.utc, opId, field: 'reasons', from: [...current.reasons], to: [...reasons] });
      next.reasons = reasons;
    }
  }
  if (patch.note !== undefined) {
    const note = normaliseNote(patch.note);
    if (note !== current.note) {
      history.push({ atUtc: at.utc, opId, field: 'note', from: current.note ?? null, to: note ?? null });
      if (note === undefined) delete next.note;
      else next.note = note;
    }
  }
  if (patch.painFlagIds !== undefined) {
    const ids = [...new Set([...current.painFlagIds, ...patch.painFlagIds])];
    if (ids.length !== current.painFlagIds.length) {
      history.push({ atUtc: at.utc, opId, field: 'painFlagIds', from: [...current.painFlagIds], to: ids });
      next.painFlagIds = ids;
    }
  }
  if (patch.outcome !== undefined && patch.outcome !== current.outcome) {
    history.push({ atUtc: at.utc, opId, field: 'outcome', from: current.outcome, to: patch.outcome });
    next.outcome = patch.outcome;
  }
  if (history.length === 0) return { kind: 'unchanged' };
  return {
    kind: 'updated',
    checkIn: {
      ...next,
      version: current.version + 1,
      updatedAtUtc: at.utc,
      appliedOps: [...current.appliedOps, opId].slice(-MAX_APPLIED_OPS),
      history: [...current.history, ...history].slice(-200),
    },
  };
}

// ---------------------------------------------------------------------------
// Pain flags (rule 9)

export interface NewPainFlagInput {
  id: string;
  ownerId: string;
  opId: string;
  exerciseId: string;
  exerciseName: string;
  area: PainArea | null;
  source: PainFlag['source'];
  checkInId: string | null;
  at: ZonedTimestamp;
}

export function newPainFlag(input: NewPainFlagInput): PainFlag {
  return {
    id: input.id,
    ownerId: input.ownerId,
    version: 1,
    createdAtUtc: input.at.utc,
    updatedAtUtc: input.at.utc,
    exerciseId: input.exerciseId,
    exerciseName: input.exerciseName,
    area: input.area,
    source: input.source,
    checkInId: input.checkInId,
    reportedAt: input.at,
    status: 'active',
    clearedAtUtc: null,
    createdByOpId: input.opId,
  };
}

/** Only Ben clears a flag (CM4); never cleared automatically. */
export function clearPainFlag(flag: PainFlag, at: ZonedTimestamp): PainFlag {
  if (flag.status !== 'active') return flag;
  return { ...flag, status: 'cleared', clearedAtUtc: at.utc, updatedAtUtc: at.utc, version: flag.version + 1 };
}

/**
 * Undo of a flag Ben just set (the `Pain noted` toast, the exclusion toast
 * after ticking `Pain`; review B2): a retraction, not a clear. The flag
 * reads as if it never existed: no 8-week `Before flag` reference, no
 * cleared-flag history, no return-to-load guard. Only an active flag can be
 * retracted; the result is a new version, kept for the audit.
 */
export function retractPainFlag(flag: PainFlag, at: ZonedTimestamp, opId: string): PainFlag {
  if (flag.status !== 'active') return flag;
  return { ...flag, status: 'retracted', clearedAtUtc: null, retracted: { atUtc: at.utc, opId }, updatedAtUtc: at.utc, version: flag.version + 1 };
}

/**
 * Undo of `clearPainFlag` (the Summary's `Pain flag cleared` toast, review
 * S4): the flag is active again, as a new version, never an edit in place.
 * A retracted flag stays retracted.
 */
export function restorePainFlag(flag: PainFlag, at: ZonedTimestamp): PainFlag {
  if (flag.status !== 'cleared') return flag;
  return { ...flag, status: 'active', clearedAtUtc: null, updatedAtUtc: at.utc, version: flag.version + 1 };
}

/** `PainStatus` for `calculateNextTargets`: active if any flag on this exercise is active. */
export function painStatusFor(flags: readonly PainFlag[], exerciseId: string): PainStatus {
  const active = flags
    .filter((f) => f.exerciseId === exerciseId && f.status === 'active')
    .sort((a, b) => toMs(a.reportedAt.utc) - toMs(b.reportedAt.utc));
  const first = active[0];
  return first ? { active: true, reportedAtUtc: first.reportedAt.utc } : { active: false, reportedAtUtc: null };
}
