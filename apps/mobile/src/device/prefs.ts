import { DEFAULT_MORNING_REMINDER, parseMorningReminder, type MorningReminderSettings, type TodayHealthShows } from '@fizz/domain';

import type { TextFile } from '../backup/backup-service';
import { DEFAULT_VOICE_PREFS, parseVoicePrefs, type VoicePrefs } from '../voice/settings';

/**
 * Preferences that belong to this phone, not to Ben's training data, so they
 * are not in backups: the look (Developer → Look) and whether exercise guides
 * animate (Developer → Exercise guide animations), and display choices
 * such as Profile › `Targets hit`. Pure parse.
 */
export interface DevicePrefs {
  themeDirection: 'A' | 'D' | null;
  /** False: How to shows the guide's still key positions only, no frame loop (a safe mode). */
  guideAnimations: boolean;
  /**
   * The in-app Rest alerts question (premium-feel §3.5), asked once on the
   * first Start: not yet, `Not now`, or answered (Allow → the iOS prompt).
   * Per phone, since notification permission is per phone.
   */
  alertsAsk: AlertsAsk;
  /** The workout screen's view (active-workout §4.5): Table by default; Ben's choice sticks on this phone. */
  workoutView: 'table' | 'focus';
  /** The Library tab's last segment (exercise-library EL10): a UI preference, not Your data, not backed up. Plan until Ben picks another (Ben, 23 Oct). */
  librarySegment: 'plan' | 'workouts' | 'exercises';
  /** Settings › Voice: spoken cues, reading coach replies, the voice and its speed (this phone's voices). */
  voice: VoicePrefs;
  /** Profile › `Targets hit` (Ben, 20 Oct): `Targets hit 5 of last 6` on main lifts; off by default. */
  targetsHit: boolean;
  /** Progress › Lifts: the lift Ben last picked on this phone (Ben, 26 Oct); absent: his first main lift. A UI choice, not backed up. */
  liftsExercise?: string;
  /** Profile › Morning reminder (Ben, 20 Oct): per phone, as notification permission is. Absent: never changed (`morningReminderOf`). */
  morningReminder?: MorningReminderSettings;
  /** (Redesign v3 §A5) Today's card `Show exercises` / `Hide exercises`, as Ben last left it on this phone. Absent: collapsed. */
  todayExercisesOpen?: boolean;
  /** (Redesign v3 §A2) Today's Health line: what shows (long-press → `Show on Today`). Absent: Sleep and RHR. */
  todayHealth?: TodayHealthShows;
  /** (Ben, 8 Nov, MS2) The local date Ben dismissed `N days behind · Adjust today?` (Skip or ✕): hidden that day. */
  behindDismissedOn?: string;
  /** (Ben, 7 Dec) Today's plan rows hidden by ✕: row kind -> the key it was hidden at; the row returns when its key changes. */
  planActionsDismissed?: Record<string, string>;
  /** (Ben, 7 Dec) A review's change row: Applied (with the plan version it left, for Undo) or Skipped, by `<review>:<change>`. */
  reviewChanges?: Record<string, { status: 'applied' | 'skipped'; planId?: string; version?: number }>;
}

/** The morning reminder's settings, the defaults until Ben changes one. */
export function morningReminderOf(prefs: Pick<DevicePrefs, 'morningReminder'>): MorningReminderSettings {
  return prefs.morningReminder ?? DEFAULT_MORNING_REMINDER;
}

export type AlertsAsk = 'undetermined' | 'later' | 'answered';

export const DEFAULT_PREFS: DevicePrefs = { themeDirection: null, guideAnimations: true, alertsAsk: 'undetermined', workoutView: 'table', librarySegment: 'plan', voice: DEFAULT_VOICE_PREFS, targetsHit: false };

export function parsePrefs(text: string | null): DevicePrefs {
  if (text === null) return DEFAULT_PREFS;
  try {
    const json = JSON.parse(text) as unknown;
    if (typeof json !== 'object' || json === null) return DEFAULT_PREFS;
    const { themeDirection: dir, guideAnimations, alertsAsk, workoutView, librarySegment, voice, targetsHit } = json as { themeDirection?: unknown; guideAnimations?: unknown; alertsAsk?: unknown; workoutView?: unknown; librarySegment?: unknown; voice?: unknown; targetsHit?: unknown };
    const { morningReminder, liftsExercise, todayExercisesOpen, todayHealth, behindDismissedOn, planActionsDismissed, reviewChanges } = json as { morningReminder?: unknown; liftsExercise?: unknown; todayExercisesOpen?: unknown; todayHealth?: unknown; behindDismissedOn?: unknown; planActionsDismissed?: unknown; reviewChanges?: unknown };
    const changesState = typeof reviewChanges === 'object' && reviewChanges !== null ? Object.fromEntries(Object.entries(reviewChanges as Record<string, unknown>).flatMap(([k, v]) => { const o = v as { status?: unknown; planId?: unknown; version?: unknown } | null; if (o === null || typeof o !== 'object' || (o.status !== 'applied' && o.status !== 'skipped')) return []; return [[k, { status: o.status, ...(typeof o.planId === 'string' ? { planId: o.planId } : {}), ...(typeof o.version === 'number' ? { version: o.version } : {}) }] as const]; })) : null;
    const dismissed = typeof planActionsDismissed === 'object' && planActionsDismissed !== null ? Object.fromEntries(Object.entries(planActionsDismissed as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length <= 2000)) : null;
    const th = typeof todayHealth === 'object' && todayHealth !== null ? (todayHealth as Record<string, unknown>) : null;
    return {
      themeDirection: dir === 'A' || dir === 'D' ? dir : null,
      guideAnimations: guideAnimations !== false,
      alertsAsk: alertsAsk === 'later' || alertsAsk === 'answered' ? alertsAsk : 'undetermined',
      workoutView: workoutView === 'focus' ? 'focus' : 'table',
      librarySegment: librarySegment === 'workouts' || librarySegment === 'exercises' ? librarySegment : 'plan',
      voice: parseVoicePrefs(voice),
      targetsHit: targetsHit === true,
      ...(typeof liftsExercise === 'string' && liftsExercise.length > 0 && liftsExercise.length <= 200 ? { liftsExercise } : {}),
      ...(morningReminder === undefined ? {} : { morningReminder: parseMorningReminder(morningReminder) }),
      ...(typeof todayExercisesOpen === 'boolean' ? { todayExercisesOpen } : {}),
      ...(typeof behindDismissedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(behindDismissedOn) ? { behindDismissedOn } : {}),
      ...(dismissed === null ? {} : { planActionsDismissed: dismissed }),
      ...(changesState === null ? {} : { reviewChanges: changesState }),
      ...(th === null ? {} : { todayHealth: { sleep: th.sleep !== false, rhr: th.rhr !== false, bodyweight: th.bodyweight === true } }),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** One change on top of the current preferences (before they load, on top of the defaults). */
export function updatePrefs(current: DevicePrefs | null, change: Partial<DevicePrefs>): DevicePrefs {
  return { ...(current ?? DEFAULT_PREFS), ...change };
}

/**
 * The file has loaded: changes Ben made before it did are kept on top of it
 * (review N1), and `save` says whether the merged result must be written.
 */
export function settleLoadedPrefs(loaded: DevicePrefs, early: Partial<DevicePrefs>): { prefs: DevicePrefs; save: boolean } {
  return Object.keys(early).length === 0 ? { prefs: loaded, save: false } : { prefs: updatePrefs(loaded, early), save: true };
}

export async function loadPrefs(file: TextFile): Promise<DevicePrefs> {
  try {
    return parsePrefs(await file.read());
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function savePrefs(file: TextFile, prefs: DevicePrefs): Promise<void> {
  await file.write(JSON.stringify(prefs));
}

/**
 * This phone's preferences for one app run, owned by `Root`. `onChange`
 * renders. Changes made before the file loads are shown at once, then kept
 * on top of the file and saved (review N1). `clear` (after Delete my data
 * removed the file) forgets what is in memory without writing it; a load
 * still in flight is ignored, so old values never come back (review S2).
 */
export function createPrefsHolder(file: TextFile, onChange: (prefs: DevicePrefs) => void) {
  let current: DevicePrefs | null = null;
  let early: Partial<DevicePrefs> | null = {};
  let cleared = false;
  return {
    async load(): Promise<void> {
      const loaded = await loadPrefs(file);
      if (cleared) return;
      const settled = settleLoadedPrefs(loaded, early ?? {});
      early = null;
      current = settled.prefs;
      onChange(current);
      if (settled.save) await savePrefs(file, current).catch(() => undefined);
    },
    async update(change: Partial<DevicePrefs>): Promise<void> {
      const next = updatePrefs(current, change);
      current = next;
      onChange(next);
      if (early !== null) {
        early = { ...early, ...change };
        return;
      }
      await savePrefs(file, next).catch(() => undefined);
    },
    clear(): void {
      early = null;
      cleared = true;
      current = DEFAULT_PREFS;
      onChange(DEFAULT_PREFS);
    },
  };
}
