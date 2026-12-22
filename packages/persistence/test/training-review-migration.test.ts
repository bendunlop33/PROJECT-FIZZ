import { afterEach, describe, expect, it } from 'vitest';
import type { TrainingReview } from '@fizz/schemas';
import { createSessionService } from '@fizz/domain';
import { at, idGen, OWNER, profile, richFinishedSession, unilateralSession } from '@fizz/domain/testing';
import { checkIntegrity, createBackup, DatabaseManager, exportTables, latestVersion, migrate, MIGRATIONS, openStore, readUserVersion } from '../src/index';
import { nodeDatabaseHost } from '../src/node/index';
import { memoryDriver, tempDir } from './helpers';

/** Migration 47: reviews of kind `training` (build-22dec S4), and a purged workout's review going with it (S3). */
const OLD = MIGRATIONS.filter((m) => m.version <= 46);
const APP = { name: 'PROJECT-FIZZ', version: '0.1.0', build: 'ci-47' };
const finished = richFinishedSession();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = at(5000);
const base = (n: number): Omit<TrainingReview, 'subject'> => ({ id: id(n), ownerId: OWNER, version: 1, createdAtUtc: now.utc, updatedAtUtc: now.utc, inputsHash: `h${String(n)}`, facts: [], coach: { status: 'reviewed', verdict: 'A solid week.', lines: [], actionIds: [], numbersChecked: true }, status: 'current', supersededById: null, opIds: [`op-${String(n)}`], createdAt: now });
const weekly: TrainingReview = { ...base(1), subject: { kind: 'weekly', weekMonday: '2026-09-07' } };
const workout: TrainingReview = { ...base(2), subject: { kind: 'post_session', sessionId: finished.session.id }, workout: { v: 1, headline: 'A solid day.', lead: null, win: null, compare: null, suggestion: null, question: null } };
const training: TrainingReview = {
  ...base(3),
  subject: { kind: 'training', weekMonday: '2026-09-07', scope: 'recent', planId: null, end: false },
  training: { v: 1, block: null, weeks: ['2026-09-07'], ahead: 4, sessions: 1, lifts: [], muscles: [], codeHeadline: 'Too few sessions to judge yet.', codeLead: null, headline: null, lead: null, changes: [] },
};

let dirs: { cleanup: () => void }[] = [];
afterEach(() => {
  for (const d of dirs) d.cleanup();
  dirs = [];
});
let n = 0;
function manager(migrations = MIGRATIONS) {
  const d = tempDir();
  dirs.push(d);
  return DatabaseManager.open({ host: nodeDatabaseHost(d.dir), newName: () => `training-review-${String((n += 1))}.db`, migrations });
}

describe('migration 47 (the Training review)', () => {
  it('in place on a schema-46 database: every row kept, stored weekly reviews readable, an open workout resumes', async () => {
    const db = memoryDriver();
    const old = await openStore(db, { migrations: OLD });
    await old.repos.profiles.save(profile(), null);
    await old.repos.sessions.save(finished, null);
    const active = unilateralSession('review-active', idGen(97_000));
    await old.repos.sessions.save(active, null);
    expect(await old.repos.reviews.record(OWNER, weekly)).toMatchObject({ status: 'written' });
    const before = await old.db.read((q) => exportTables(q));
    expect(await migrate(db)).toEqual({ from: 46, to: 47, applied: [47] });
    const store = await openStore(db);
    expect(await store.db.read((q) => exportTables(q))).toEqual(before);
    expect(await store.repos.reviews.current(OWNER, weekly.subject)).toEqual(weekly);
    const row = active.exercises.find((e) => active.sets.some((s) => s.sessionExerciseId === e.id && s.status === 'pending'));
    if (row === undefined) throw new Error('no pending set');
    expect((await createSessionService(store.repos, idGen(98_000)).dispatch(active.session.id, { type: 'skip_exercise', at: at(500), opId: 'after-update', sessionExerciseId: row.id })).ok).toBe(true);
    expect(await store.repos.reviews.record(OWNER, training)).toMatchObject({ status: 'written' });
    expect(await store.repos.reviews.record(OWNER, training)).toMatchObject({ status: 'replayed' });
    expect(await store.repos.reviews.current(OWNER, training.subject)).toEqual(training);
    await expect(store.db.write((tx) => tx.run('UPDATE reviews SET kind = ? WHERE id = ?', ['other', training.id]))).rejects.toThrow();
    expect((await checkIntegrity(store.db)).ok).toBe(true);
    await store.close();
  });

  it('a backup taken before it restores and migrates; a new one carries both reviews', async () => {
    const old = await manager(OLD);
    await old.store.repos.profiles.save(profile(), null);
    await old.store.repos.sessions.save(finished, null);
    await old.store.repos.reviews.record(OWNER, weekly);
    const v46 = (await createBackup(old.store, { at: at(3600), app: APP })).text;
    await old.close();
    const target = await manager();
    expect(await target.restore(v46, at(4000))).toMatchObject({ ok: true, status: 'restored', preview: { needsMigration: true } });
    expect(await target.store.db.read((q) => readUserVersion(q))).toBe(latestVersion());
    expect(await target.store.repos.reviews.current(OWNER, weekly.subject)).toEqual(weekly);
    await target.store.repos.reviews.record(OWNER, workout);
    await target.store.repos.reviews.record(OWNER, training);
    const v47 = (await createBackup(target.store, { at: at(5000), app: APP })).text;
    await target.close();
    const fresh = await manager();
    expect(await fresh.restore(v47, at(6000))).toMatchObject({ ok: true, status: 'restored' });
    expect(await fresh.store.repos.reviews.current(OWNER, workout.subject)).toEqual(workout);
    expect(await fresh.store.repos.reviews.current(OWNER, training.subject)).toEqual(training);
    await fresh.close();
  });

  it('a purged workout takes its review with it, and no other', async () => {
    const store = await openStore(memoryDriver());
    await store.repos.profiles.save(profile(), null);
    await store.repos.sessions.save(finished, null);
    for (const r of [weekly, workout, training]) await store.repos.reviews.record(OWNER, r);
    const saved = await store.repos.sessions.get(finished.session.id);
    if (saved === null) throw new Error('missing');
    const item = { sessionId: saved.session.id, expectedVersion: saved.session.version };
    expect(await store.repos.sessions.deleteWorkouts({ ownerId: OWNER, items: [item], opId: 'del', at: at(6000) })).toMatchObject({ ok: true });
    // Deleted can still be undone: its review waits with it.
    expect(await store.repos.reviews.current(OWNER, workout.subject)).not.toBeNull();
    expect(await store.repos.sessions.purgeDeleted({ ownerId: OWNER, opId: 'purge', at: at(7000), sessionIds: [saved.session.id] })).toMatchObject({ ok: true });
    expect(await store.repos.reviews.current(OWNER, workout.subject)).toBeNull();
    expect(await store.repos.reviews.current(OWNER, weekly.subject)).not.toBeNull();
    expect(await store.repos.reviews.current(OWNER, training.subject)).not.toBeNull();
    await store.close();
  });
});
