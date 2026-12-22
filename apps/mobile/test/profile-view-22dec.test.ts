import { describe, expect, it } from 'vitest';

import { buildBackupStatus } from '../src/backup/status';
import { emptyManifest, type BackupRecord } from '../src/backup/manifest';
import { profileBackupValue, profileCoachValue, profilePainValue, profileRestValue } from '../src/profile/profile-view';

/** (build-22dec S5) Profile's right-hand values. */
const NOW = { utc: '2026-12-22T19:30:00.000Z', tz: 'Europe/London' };
const status = (files: Partial<BackupRecord>[], finished = 1, over: Partial<ReturnType<typeof emptyManifest>['onPhone']> = {}) => {
  const m = emptyManifest();
  return buildBackupStatus({ ...m, onPhone: { ...m.onPhone, ...over, files: files.map((f) => ({ fileName: 'a', kind: 'automatic', reason: 'after_workout', createdAtUtc: '2026-12-22T18:52:00.000Z', finishedWorkouts: 1, integrityOk: true, integrityIssues: 0, textLength: 1, ...f }) as BackupRecord) } }, { finishedWorkouts: finished, backingUp: false, nowMs: Date.parse(NOW.utc), tz: NOW.tz });
};

describe('Profile values', () => {
  it('Backup: when it last saved, or in words what is wrong, with a warning', () => {
    expect(profileBackupValue(status([{}]), NOW, 'en-GB')).toEqual({ text: 'Today, 18:52', warning: false });
    expect(profileBackupValue(status([], 0), NOW)).toEqual({ text: 'None yet', warning: false });
    expect(profileBackupValue(status([{}], 2), NOW)).toEqual({ text: 'Not up to date', warning: true });
    expect(profileBackupValue(status([{ integrityOk: false }]), NOW)).toEqual({ text: 'Damaged', warning: true });
    expect(profileBackupValue(status([{}], 1, { lastAttempt: { atUtc: '2026-12-22T19:00:00.000Z', tz: NOW.tz, ok: false, error: 'full' } }), NOW)).toEqual({ text: 'Didn’t save', warning: true });
  });
  it('ChatGPT plan: only a working sign-in says Connected', () => {
    expect(profileCoachValue(null)).toBe('Couldn’t read');
    expect(profileCoachValue({ status: 'not_connected' } as never)).toBe('Not connected');
    expect(profileCoachValue({ status: 'ok', model: null } as never)).toBe('Connected');
    expect(profileCoachValue({ status: 'expired' } as never)).toBe('ChatGPT disconnected · sign in again');
  });
  it('Rest and Pain flags', () => {
    expect(profileRestValue(null)).toBe('3:00 main lifts');
    expect(profileRestValue({ restDefaultsS: { workingMain: 150 } })).toBe('2:30 main lifts');
    expect([profilePainValue(0), profilePainValue(2)]).toEqual(['None', '2 active']);
  });
});
