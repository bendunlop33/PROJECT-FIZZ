import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';

import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MIGRATIONS } from '@fizz/persistence';

import { CoachSheetScreen } from '../../src/screens/coach/CoachSheetScreen';
import { HistoryScreen } from '../../src/screens/history/HistoryScreen';
import { ProgressScreen } from '../../src/screens/progress/ProgressScreen';
import { TodayScreen } from '../../src/screens/TodayScreen';
import { SummaryScreen } from '../../src/screens/workout/SummaryScreen';
import { WorkoutScreen } from '../../src/screens/workout/WorkoutScreen';
import { threadRows } from '../../src/coach/sheet-view';
import { CONNECTED, StepModel } from '../coach-model';
import { createHarness, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Launched } from './render-screen';

/**
 * An update over build 741 (commit 9ad2a0a8), the build on Ben's phone, from a database that build's own code made
 * (`fixtures/build-741`, synthetic; its README says how): nothing lost, the open workout goes on, every screen opens, and
 * 741's backup still restores. New migrations run here too, so this keeps holding for the next update.
 */

const FIXTURE = join(__dirname, '..', 'fixtures', 'build-741');
const text = (n: string) => readFileSync(join(FIXTURE, n), 'utf8');
const unzipped = (n: string) => gunzipSync(readFileSync(join(FIXTURE, n)));
const meta = JSON.parse(text('meta.json')) as Record<'openSessionId' | 'loggedSetId' | 'pastSessionId' | 'squatId' | 'gymId' | 'garageId' | 'blockKey' | 'planCardId' | 'lowCheckInId' | 'lighterActionId' | 'backupName', string> & { clockMs: number };
const DB = 'training-741-1.db';
const prefs = { alertsAsk: 'answered' as const };

type Row = Record<string, unknown>;
type Tables = Map<string, Map<string, Row>>;

/** Every row of every table, by its primary key. */
function tablesOf(path: string): Tables {
  const db = new DatabaseSync(path, { readOnly: true });
  const out: Tables = new Map();
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]) {
    const pk = (db.prepare(`PRAGMA table_info(${name})`).all() as { name: string; pk: number }[]).filter((c) => c.pk > 0).map((c) => c.name);
    const rows = db.prepare(`SELECT rowid AS _rowid, * FROM ${name}`).all() as Row[];
    out.set(name, new Map(rows.map((r) => [pk.length === 0 ? String(r._rowid) : pk.map((k) => String(r[k])).join('|'), r])));
  }
  db.close();
  return out;
}

/** What of `was` is gone or different in `now`: `table: key column`. New rows, tables and columns are fine. */
function lostOrChanged(was: Tables, now: Tables, ignore: (table: string, column: string) => boolean = () => false): string[] {
  const out: string[] = [];
  for (const [table, rows] of was) {
    for (const [key, row] of rows) {
      const after = now.get(table)?.get(key);
      if (after === undefined) {
        out.push(`${table}: ${key} gone`);
        continue;
      }
      for (const [column, value] of Object.entries(row)) if (column !== '_rowid' && after[column] !== value && !ignore(table, column)) out.push(`${table}: ${key} ${column}`);
    }
  }
  return out;
}

let h: Harness;
let before: Tables;
let app: Launched;
beforeEach(async () => {
  h = createHarness(new Date(meta.clockMs).toISOString(), { idStart: 900_000, backupState: text('backup-state.json'), coach: { model: () => new StepModel([]), connection: () => Promise.resolve(CONNECTED) } });
  writeFileSync(join(h.dir, 'fizz-meta.db'), unzipped('fizz-meta.db.gz'));
  writeFileSync(join(h.dir, DB), unzipped('training.db.gz'));
  h.backupFiles.set(meta.backupName, unzipped('backup.json.gz').toString('utf8'));
  before = tablesOf(join(h.dir, DB));
  app = await h.launch();
});
afterEach(async () => {
  await h.cleanup();
});

/** The open workout logged to the end of its first exercise, then finished. */
async function finishOpen(): Promise<void> {
  const s = app.services;
  for (;;) {
    const a = (await s.workout.load(meta.openSessionId))?.aggregate;
    const first = a?.exercises[0]?.id;
    const set = a?.sets.filter((x) => x.sessionExerciseId === first && x.status === 'pending').sort((x, y) => x.index - y.index)[0];
    if (a === undefined) throw new Error('no workout');
    h.clockMs += 90_000;
    if (set === undefined) {
      const r = await s.workout.dispatch(meta.openSessionId, { type: 'finish', at: h.now(), opId: h.ids(), expectedVersion: a.session.version, endedAt: null });
      if (!r.ok) throw new Error(r.error.message);
      await h.settle(s);
      return;
    }
    const r = await s.workout.dispatch(meta.openSessionId, { type: 'log_set', at: h.now(), opId: h.ids(), setId: set.id, values: { load: set.planned.load, reps: set.planned.reps?.min ?? 5, durationS: null, rpe: null, rir: null }, restTimerId: h.ids() });
    if (!r.ok) throw new Error(r.error.message);
  }
}

describe('update from build 741', () => {
  it('migrates in place with every record as it was, still so after the background work and a second launch', async () => {
    expect(app.migration).toMatchObject({ from: 45, to: MIGRATIONS.at(-1)?.version });
    await h.settle(app.services);
    const now = tablesOf(join(h.dir, DB));
    expect(lostOrChanged(before, now)).toEqual([]);
    await h.forceClose();
    app = await h.launch();
    await h.settle(app.services);
    expect(lostOrChanged(before, tablesOf(join(h.dir, DB)))).toEqual([]);
  });

  it('every stored record reads: check-ins, pain, reviews, gyms, imports, drafts and chats', async () => {
    const s = app.services;
    for (const id of before.get('check_ins')?.keys() ?? []) expect(await s.checkIns.get(id), `check-in ${id}`).not.toBeNull();
    expect(await s.checkIns.get(meta.lowCheckInId)).toMatchObject({ score: 1, reasons: ['poor_sleep'], note: 'Rough night' });
    expect(await s.pain.active()).toMatchObject([{ exerciseId: meta.squatId, area: 'knee', source: 'check_in' }]);
    expect(await s.reviews.storedWeeklyIds()).toHaveLength(6);
    for (const { reviewId } of await s.reviews.storedWeeklyIds()) expect(await s.reviews.review(reviewId), reviewId).not.toBeNull();
    expect((await s.blockReview.recap({ blockKey: meta.blockKey }))?.feel).toBe('right');
    const checked = await s.integrity.checkAll();
    expect(checked?.report).toMatchObject({ ok: true, issues: [] });
    const chats = await s.coach.listThreads();
    expect(chats).toHaveLength(before.get('coach_threads')?.size ?? 0);
    for (const t of chats) {
      const thread = await s.coach.loadThread(t.id);
      if (thread === null) throw new Error('no thread');
      expect(threadRows(thread).length).toBeGreaterThan(1);
    }
    // The proposal left open is still open, and applies.
    expect(await s.planChange.card(meta.planCardId)).toEqual({ kind: 'open' });
    expect(await s.planChange.apply(meta.planCardId)).toEqual({ ok: true });
  });

  it('the open workout resumes with its sets and rest, on its screen too, and finishes', async () => {
    const s = app.services;
    const was = before.get('sessions')?.get(meta.openSessionId);
    const a = (await s.sessions.active()) ?? null;
    expect(a?.session).toMatchObject({ id: meta.openSessionId, status: 'active', version: was?.version });
    expect(a?.sets.map((x) => x.id).sort()).toEqual([...(before.get('session_sets')?.values() ?? [])].filter((r) => a?.exercises.some((e) => e.id === r.session_exercise_id)).map((r) => String(r.id)).sort());
    expect(a?.sets.find((x) => x.id === meta.loggedSetId)?.status).toBe('completed');
    // Five seconds into the 60 s rest the set started.
    expect(a?.restTimer).toMatchObject({ status: 'running', setId: meta.loggedSetId, durationS: 60 });

    const r = await renderScreen(h, app, WorkoutScreen, { name: 'Workout', params: { sessionId: meta.openSessionId } }, (t) => t.includes('Barbell bench') || t.includes('press') || t.includes('row'), { prefs });
    expectHealthy(r);
    expect(r.text()).toMatch(/0:5\d/);
    await r.unmount();

    // The coach's lighter set from before the update still undoes.
    expect((await s.coach.undo(meta.lighterActionId, 'undo-lighter')).result.status).toBe('written');
    await finishOpen();
    expect((await s.workout.load(meta.openSessionId))?.aggregate.session.status).toBe('finished');
    const sum = await s.workout.summary(meta.openSessionId, 'connected');
    expect(sum?.checkIn).toMatchObject({ said: expect.stringContaining('1') as unknown, note: 'Rough night' });
    const done = await renderScreen(h, app, SummaryScreen, { name: 'Summary', params: { sessionId: meta.openSessionId } }, (t) => t.includes('Rough night'), { prefs });
    expectHealthy(done);
  });

  it.each([
    ['Today', TodayScreen as ComponentType, { name: 'Today' }, 'Resume'],
    ['History', HistoryScreen as ComponentType, { name: 'ProgressHistory' }, 'Oct'],
    ['Progress', ProgressScreen as ComponentType, { name: 'ProgressHome' }, 'Barbell row'],
    ['Summary', SummaryScreen as ComponentType, { name: 'Summary', params: { sessionId: meta.pastSessionId } }, 'Bench press'],
    ['Coach', CoachSheetScreen as ComponentType, { name: 'Coach', params: { entry: { kind: 'workout', sessionId: meta.openSessionId } } }, 'Lighter today.'],
  ])('%s opens', async (name, Screen, route, shows) => {
    const r = await renderScreen(h, app, Screen, route, (t) => t.includes(shows), { prefs });
    expectHealthy(r);
    if (name === 'History') for (const kept of ['Block 1 review', 'Week review', 'Push · Bench press']) expect(r.text()).toContain(kept);
  });

  it('a backup 741 made restores onto a new phone, and a new backup of the updated data round-trips', async () => {
    const old = unzipped('backup.json.gz').toString('utf8');
    const restoreFresh = async (text: string): Promise<Tables> => {
      const other = createHarness(new Date(h.clockMs).toISOString(), { idStart: 950_000 });
      try {
        const s = (await other.launch()).services;
        const p = await s.restore.prepare(text);
        if (!p.ok) throw new Error(p.error.message);
        expect(await s.restore.restore(text, p.preview.stamp)).toMatchObject({ ok: true, status: 'restored' });
        await other.settle(s);
        expect((await s.integrity.checkAll())?.report.issues).toEqual([]);
        expect((await s.sessions.active())?.session.id ?? null).toBe(meta.openSessionId);
        await other.forceClose();
        const slot = readdirSync(other.dir).filter((n) => /^training-\d+\.db$/.test(n)).map((n) => tablesOf(join(other.dir, n))).find((t) => (t.get('sessions')?.size ?? 0) > 0);
        if (slot === undefined) throw new Error('nothing restored');
        return slot;
      } finally {
        await other.cleanup();
      }
    };
    expect(lostOrChanged(before, await restoreFresh(old))).toEqual([]);

    const s = app.services;
    const made = await s.backups.backUpOnPhone('manual');
    if (!made.ok) throw new Error(made.error);
    const text = h.backupFiles.get(made.record.fileName);
    if (text === undefined) throw new Error('no backup');
    const now = tablesOf(join(h.dir, DB));
    expect(lostOrChanged(now, await restoreFresh(text))).toEqual([]);
  });
});
