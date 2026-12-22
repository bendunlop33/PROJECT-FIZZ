import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseCsv } from '@fizz/domain';

import type { CopyDestination } from '../src/backup/backup-service';
import type { AppServices } from '../src/services/app-services';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';
import { bigDataset } from './perf-dataset';

/** (build-22dec S5) Export › Workouts (CSV) over real SQLite: logged and imported sets, Save to Files, Share, offline. */

let h: Harness;
let realFetch: typeof globalThis.fetch;
beforeEach(() => {
  h = createHarness('2026-10-08T17:00:00.000Z');
  realFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('no network'));
});
afterEach(async () => {
  globalThis.fetch = realFetch;
  await h.cleanup();
});

const read = (text: string) => {
  const [head, ...rows] = parseCsv(text, ',');
  return rows.map((r) => Object.fromEntries((head?.cells ?? []).map((c, i) => [c, r.cells[i] ?? ''])));
};

function folder(over: Partial<CopyDestination> = {}): CopyDestination & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    label: 'iCloud Drive › GymSmarter',
    insideApp: false,
    write: (n, t) => {
      files.set(n, t);
      return Promise.resolve();
    },
    read: (n) => Promise.resolve(files.get(n) ?? null),
    ...over,
  };
}

async function importOne(s: AppServices): Promise<void> {
  const text = ['Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time', '2026-09-01,Lat Pulldown,Back,45.0,10,,,', '2026-09-01,Lat Pulldown,Back,47.5,8,,,'].join('\n');
  const r = await s.imports.open({ name: 'FitNotes, "old".csv', text });
  if (r.kind !== 'preview') throw new Error(r.kind);
  const c = await s.imports.commit(r.draft.draftId, r.draft.mappingVersion, 'op-1');
  if (!c.ok) throw new Error(c.reason);
}

describe('Export workouts as CSV', () => {
  it('logged and imported sets, oldest first, with gym, equipment, zone and where they came from; deleted ones left out', async () => {
    const { services: s } = await h.launch();
    const gymId = await setUpGym(h, s);
    await importOne(s);
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 60, reps: 8, rpe: 8 }, { load: 62.5, reps: 6 }] }]);
    h.clockMs += 3_600_000;
    const gone = await logWorkout(h, s, gymId, [{ exercise: 'Lat pulldown', sets: [{ load: 45, reps: 10 }] }]);
    const row = (await s.repeat.candidates()).rows.find((r) => r.sessionId === gone);
    expect(await s.history.deleteWorkouts([{ sessionId: gone, expectedVersion: row?.version ?? 0 }], 'del-1')).toMatchObject({ ok: true });

    const f = await s.data.buildExport('workouts_csv');
    expect(f).toMatchObject({ fileName: expect.stringMatching(/^gymsmarter-workouts-.*\.csv$/) as string, records: 4, unreadable: 0 });
    const rows = read(f.text);
    expect(rows.map((r) => [r.Source, r.Date?.slice(0, 10), r['Exercise Name'], r.Weight, r['Weight Unit'], r['Load Type'], r.Reps, r.RPE])).toEqual([
      ['import', '2026-09-01', 'Lat pulldown', '45', 'kg', 'stack', '10', ''],
      ['import', '2026-09-01', 'Lat pulldown', '47.5', 'kg', 'stack', '8', ''],
      ['GymSmarter', '2026-10-08', 'Bench press', '60', 'kg', 'total', '8', '8'],
      ['GymSmarter', '2026-10-08', 'Bench press', '62.5', 'kg', 'total', '6', ''],
    ]);
    expect(rows[0]).toMatchObject({ 'Source File': 'FitNotes, "old".csv', 'Source Row': '2', 'Source Exercise': 'Lat Pulldown', 'Time Zone': '', Gym: '' });
    expect(JSON.parse(rows[1]?.['Source Values'] ?? '')).toMatchObject({ 'Weight (kgs)': '47.5', Category: 'Back' });
    // 17:00 UTC is 18:00 in London in October.
    expect(rows[2]).toMatchObject({ Date: '2026-10-08 18:00:00', 'Time Zone': 'Europe/London', Gym: 'Main Gym' });
    expect(rows[2]?.Equipment).not.toBe('');
  });

  it('Save to Files reads it back; Share hands over the same file; backups are untouched', async () => {
    const { services: s } = await h.launch();
    const gymId = await setUpGym(h, s);
    expect(await s.data.saveExportTo(folder(), 'workouts_csv')).toMatchObject({ ok: false, reason: 'empty' });
    expect(await s.data.shareExport(() => Promise.resolve(true), 'workouts_csv')).toEqual({ ok: false, message: 'Nothing to export' });
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 60, reps: 8 }] }]);
    const before = (await s.backups.getStatus()).copiesOnPhone.length;
    const to = folder();
    expect(await s.data.saveExportTo(to, 'workouts_csv')).toMatchObject({ ok: true, destinationLabel: 'iCloud Drive › GymSmarter', unreadable: 0 });
    expect([...to.files.keys()]).toHaveLength(1);
    const shared: [string, string][] = [];
    expect(await s.data.shareExport((n, t) => (shared.push([n, t]), Promise.resolve(false)), 'workouts_csv')).toEqual({ ok: true, shared: false, unreadable: 0 });
    expect(shared[0]?.[1]).toBe([...to.files.values()][0]);
    expect(await s.data.shareExport(() => Promise.reject(new Error('no space')), 'workouts_csv')).toMatchObject({ ok: false });
    expect(await s.data.saveExportTo(folder({ read: () => Promise.resolve('short') }), 'workouts_csv')).toMatchObject({ ok: false, reason: 'failed' });
    expect(await s.data.saveExportTo(folder({ insideApp: true }), 'workouts_csv')).toMatchObject({ ok: false, reason: 'inside_app' });
    expect((await s.backups.getStatus()).copiesOnPhone).toHaveLength(before);
  });

  it('400 workouts of ~26 sets: every set once', async () => {
    const big = await bigDataset({ sessions: 400, plan: false });
    try {
      const t = performance.now();
      const f = await big.s.data.buildExport('workouts_csv');
      const ms = performance.now() - t;
      const rows = read(f.text);
      expect([f.records, f.unreadable]).toEqual([big.sets, 0]);
      expect(rows).toHaveLength(big.sets);
      expect(new Set(rows.map((r) => r['Set ID'])).size).toBe(big.sets);
      process.stdout.write(`CSV of ${String(big.sets)} sets, ${String(Math.round(f.text.length / 1024))} KB, ${String(Math.round(ms))} ms in Node\n`);
    } finally {
      await big.h.cleanup();
    }
  }, 300_000);
});
