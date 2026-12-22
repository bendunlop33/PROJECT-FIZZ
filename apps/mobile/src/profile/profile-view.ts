import { restDefaultsOf, restTimesView, toMs } from '@fizz/domain';
import type { TextCoachState } from '@fizz/providers';

import { profileCoachLine } from '../ai/coach-connection-view';
import type { BackupStatus } from '../backup/status';
import { formatWhenToday } from '../format/dates';

/** (Build-22dec S5) Profile's right-hand values: the setting now, in a word or two. Pure. */

export interface ProfileValue {
  text: string;
  /** Something needs Ben: the row also shows a warning icon (never colour alone). */
  warning: boolean;
}

/** `Backup … Today, 18:52`; anything but a good backup says so. */
export function profileBackupValue(s: BackupStatus, now: { utc: string; tz: string }, locale?: string): ProfileValue {
  switch (s.onPhone.state) {
    case 'backed_up':
      return { text: s.onPhone.lastSuccess === null ? 'None yet' : formatWhenToday(toMs(s.onPhone.lastSuccess.createdAtUtc), toMs(now.utc), now.tz, locale), warning: false };
    case 'nothing_yet':
      return { text: 'None yet', warning: false };
    case 'backing_up':
      return { text: 'Backing up…', warning: false };
    case 'pending':
      return { text: 'Not up to date', warning: true };
    case 'failed':
      return { text: 'Didn’t save', warning: true };
    case 'damaged':
      return { text: 'Damaged', warning: true };
  }
}

/** `ChatGPT plan … Connected`; any other state keeps its full words. */
export function profileCoachValue(state: TextCoachState | null): string {
  if (state === null) return 'Couldn’t read';
  if (state.status === 'ok' || state.status === 'offline') return 'Connected';
  return profileCoachLine(state);
}

/** `Rest … 2:30 main lifts`, from Ben's own rests or the defaults. */
export function profileRestValue(profile: Parameters<typeof restDefaultsOf>[0]): string {
  const main = restTimesView(restDefaultsOf(profile)).rows.find((r) => r.key === 'workingMain');
  return main === undefined ? '' : `${main.text} main lifts`;
}

/** `Pain flags … None / 2 active`. */
export function profilePainValue(active: number): string {
  return active === 0 ? 'None' : `${String(active)} active`;
}
