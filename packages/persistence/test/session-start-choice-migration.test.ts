import { afterEach, describe, expect, it } from 'vitest';
import type { SessionStartChoice } from '@fizz/schemas';
import { createSessionService, toHistorySessions } from '@fizz/domain';
import { at, idGen, OWNER, profile, richFinishedSession, unilateralSession } from '@fizz/domain/testing';
import { checkIntegrity, createBackup, DatabaseManager, exportTables, latestVersion, migrate, MIGRATIONS, openStore, readUserVersion } from '../src/index';
import { nodeDatabaseHost } from '../src/node/index';
import { memoryDriver, tempDir } from './helpers';

/** Migration 46: `sessions.start_choice` (Ben, 22 Dec: Easier / As planned / Harder; effort-today.md ET9). */

const OLD = MIGRATIONS.filter((m) => m.version <= 45);
const APP = { name: 'PROJECT-FIZZ', version: '0.1.0', build: 'ci-46' };
const finished = richFinishedSession();
const exerciseId = finished.exercises[0]?.exerciseId ?? '';
const CHOICE: SessionStartChoice = {
  effort: 'easier',
  minutes: 40,
  restsS: { top: 180, workingIsolation: 60 },
  planned: [{ exerciseId, sets: [{ setType: 'working', load: { value: 500, unit: 'kg', convention: 'total' }, reps: { min: 8, max: 8 }, rpe: 8 }] }],
};
const chosen = { ...finished, session: { ...finished.session, startChoice: CHOICE } };

let dirs: { cleanup: () => void }[] = [];
afterEach(() => {
  for (const d of dirs) d.cleanup();
  dirs = [];
});
let n = 0;
function manager(migrations = MIGRATIONS) {
  const d = tempDir();
  dirs.push(d);
  return DatabaseManager.open({ host: nodeDatabaseHost(d.dir), newName: () => `start-choice-${String((n += 1))}.db`, migrations });
}

describe('migration 46 (the Start sheet’s choice)', () => {
  it('in place on a schema-45 database: every row kept, none marked; an open workout resumes and logs', async () => {
    const db = memoryDriver();
    const old = await openStore(db, { migrations: OLD });
    await old.repos.profiles.save(profile(), null);
    await old.repos.sessions.save(finished, null);
    const active = unilateralSession('start-active', idGen(97_000));
    await old.repos.sessions.save(active, null);
    const before = await old.db.read((q) => exportTables(q));
    expect(await migrate(db)).toEqual({ from: 45, to: 47, applied: [46, 47] });
    const now = await openStore(db);
    const after = await now.db.read((q) => exportTables(q));
    for (const [t, rows] of Object.entries(before)) {
      if (t === 'sessions') expect(after.sessions).toEqual(rows.map((r) => ({ ...r, start_choice: null })));
      else expect(after[t], t).toEqual(rows);
    }
    expect((await now.repos.sessions.get(finished.session.id))?.session.startChoice).toBeUndefined();
    expect(await now.repos.sessions.get(active.session.id)).toEqual(active);
    const svc = createSessionService(now.repos, idGen(98_000));
    const row = active.exercises.find((e) => active.sets.some((s) => s.sessionExerciseId === e.id && s.status === 'pending'));
    if (row === undefined) throw new Error('no pending set');
    const r = await svc.dispatch(active.session.id, { type: 'skip_exercise', at: at(500), opId: 'after-update', sessionExerciseId: row.id });
    expect(r.ok ? null : r).toBeNull();
    expect((await checkIntegrity(now.db)).ok).toBe(true);
    await now.close();
  });

  it('stored, read back after a reopen and in history; bad JSON refused; a later write keeps it', async () => {
    const db = memoryDriver();
    const store = await openStore(db);
    await store.repos.profiles.save(profile(), null);
    await store.repos.sessions.save(chosen, null);
    const again = await openStore(db);
    expect((await again.repos.sessions.get(finished.session.id))?.session.startChoice).toEqual(CHOICE);
    expect((await again.listExerciseHistory(OWNER, exerciseId))[0]?.easier).toBe(true);
    expect(toHistorySessions(chosen, exerciseId)[0]).toMatchObject({ easier: true, asPlannedSets: 1 });
    await expect(again.db.write((tx) => tx.run('UPDATE sessions SET start_choice = ? WHERE id = ?', ['{bad', finished.session.id]))).rejects.toThrow();
    const cur = await again.repos.sessions.get(finished.session.id);
    if (cur === null) throw new Error('missing');
    expect((await again.repos.sessions.save({ ...cur, session: { ...cur.session, feel: { value: 'easy', at: at(9000) } }, revision: cur.revision + 1 }, cur.revision)).ok).toBe(true);
    expect((await again.repos.sessions.get(finished.session.id))?.session.startChoice).toEqual(CHOICE);
    await again.close();
  });

  it('a backup taken before it restores and migrates; a new one carries the choice', async () => {
    const old = await manager(OLD);
    await old.store.repos.profiles.save(profile(), null);
    await old.store.repos.sessions.save(finished, null);
    const v45 = (await createBackup(old.store, { at: at(3600), app: APP })).text;
    await old.close();
    const target = await manager();
    expect(await target.restore(v45, at(4000))).toMatchObject({ ok: true, status: 'restored', preview: { needsMigration: true } });
    expect(await target.store.db.read((q) => readUserVersion(q))).toBe(latestVersion());
    expect(await target.store.repos.sessions.get(finished.session.id)).toEqual(finished);
    await target.close();

    const source = await manager();
    await source.store.repos.profiles.save(profile(), null);
    await source.store.repos.sessions.save(chosen, null);
    const v46 = (await createBackup(source.store, { at: at(5000), app: APP })).text;
    await source.close();
    const second = await manager();
    expect(await second.restore(v46, at(6000))).toMatchObject({ ok: true, status: 'restored' });
    expect((await second.store.repos.sessions.get(finished.session.id))?.session.startChoice).toEqual(CHOICE);
    await second.close();
  });
});
