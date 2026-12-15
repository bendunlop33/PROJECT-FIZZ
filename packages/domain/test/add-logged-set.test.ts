import { describe, expect, it } from 'vitest';
import type { SessionCommand, SetValues } from '@fizz/schemas';

import { reduceSession, summaryEditableSets } from '../src/index';
import { at, kg } from './fixtures';
import { apply, BENCH, expectError, expectOk, FACE, logCmd, setsFor, startFixture } from './session-fixture';

/** backlog #154: "Edit a finished workout: values, set types, a forgotten set". */

function finish(state: ReturnType<typeof startFixture>['state'], seconds = 900, opId = 'fin') {
  return apply(state, { type: 'finish', at: at(seconds), opId, expectedVersion: state.session.version, endedAt: null });
}

function addLogged(sessionExerciseId: string, opId = 'add-logged-1', seconds = 1000, values: SetValues = { load: kg(80), reps: 8, durationS: null, rpe: null, rir: null }): Extract<SessionCommand, { type: 'add_logged_set' }> {
  return {
    type: 'add_logged_set',
    at: at(seconds),
    opId,
    sessionExerciseId,
    newSetId: `new-${opId}`,
    setType: 'working',
    values,
  };
}

describe('add_logged_set: a forgotten set on a finished workout', () => {
  it('is refused on an active session (the live "+ Set" path logs a pending set instead)', () => {
    const s = startFixture().state;
    const bench = s.exercises.find((e) => e.exerciseId === BENCH);
    if (!bench) throw new Error('no bench row');
    expectError(reduceSession(s, addLogged(bench.id)), 'session_finished');
  });

  it('adds a completed set straight away, audited and versioned, without touching any other set', () => {
    let s = startFixture().state;
    const w = setsFor(s, BENCH)[1];
    if (!w) throw new Error('no bench set');
    s = apply(s, logCmd(w.id, { load: kg(100), reps: 5, durationS: null, rpe: 8, rir: null }, 20));
    s = finish(s);
    const bench = s.exercises.find((e) => e.exerciseId === BENCH);
    if (!bench) throw new Error('no bench row');
    const before = setsFor(s, BENCH);
    const r = expectOk(reduceSession(s, addLogged(bench.id)));
    const added = r.state.sets.find((x) => x.id === 'new-add-logged-1');
    expect(added).toMatchObject({ status: 'completed', setType: 'working', actual: { reps: 8 }, version: 1 });
    expect(added?.completedByOpId).toBe('add-logged-1');
    // Nothing else moved.
    for (const b of before) expect(r.state.sets.find((x) => x.id === b.id)).toEqual(b);
    expect(r.state.session.version).toBe(s.session.version + 1);
  });

  it('is kept as typed (rule 4): a load past the equipment’s max is kept, flagged rather than refused', () => {
    let s = startFixture().state;
    s = finish(s);
    const bench = s.exercises.find((e) => e.exerciseId === BENCH);
    if (!bench) throw new Error('no bench row');
    const r = expectOk(reduceSession(s, addLogged(bench.id, 'add-logged-1', 1000, { load: kg(400), reps: 8, durationS: null, rpe: null, rir: null })));
    const added = r.state.sets.find((x) => x.id === 'new-add-logged-1');
    expect(added?.actual?.load).toEqual(kg(400));
    expect(added?.flags).toContain('off_profile_load');
  });

  it('still refuses a plain mismatch: the wrong unit or load convention for the exercise', () => {
    let s = startFixture().state;
    s = finish(s);
    const bench = s.exercises.find((e) => e.exerciseId === BENCH);
    if (!bench) throw new Error('no bench row');
    expectError(reduceSession(s, addLogged(bench.id, 'add-logged-1', 1000, { load: kg(100, 'per_hand'), reps: 8, durationS: null, rpe: null, rir: null })), 'convention_mismatch');
  });

  it('Undo ("Set added") deletes it as a tombstone; a later change to it refuses the undo (rule 5)', () => {
    let s = startFixture().state;
    s = finish(s);
    const bench = s.exercises.find((e) => e.exerciseId === BENCH);
    if (!bench) throw new Error('no bench row');
    s = apply(s, addLogged(bench.id));
    const added = s.sets.find((x) => x.id === 'new-add-logged-1');
    if (!added) throw new Error('not added');
    const undone = expectOk(reduceSession(s, { type: 'undo_op', at: at(1001), opId: 'undo-1', targetOpId: 'add-logged-1' }));
    expect(undone.state.sets.find((x) => x.id === added.id)?.status).toBe('deleted');

    // A second time (the set already changed): refused.
    let s2 = finish(startFixture().state);
    s2 = apply(s2, addLogged(bench.id, 'add-logged-2', 1100));
    s2 = apply(s2, { type: 'correct_set', at: at(1101), opId: 'corr-1', setId: 'new-add-logged-2', expectedSetVersion: 1, patch: { reps: 9 } });
    expectError(reduceSession(s2, { type: 'undo_op', at: at(1102), opId: 'undo-2', targetOpId: 'add-logged-2' }), 'stale_version');
  });

  it('idempotent: the same op ID replays once; reusing it for a different add is refused', () => {
    let s = startFixture().state;
    s = finish(s);
    const bench = s.exercises.find((e) => e.exerciseId === BENCH);
    if (!bench) throw new Error('no bench row');
    const cmd = addLogged(bench.id);
    const first = expectOk(reduceSession(s, cmd));
    const again = expectOk(reduceSession(first.state, cmd));
    expect(again.duplicate).toBe(true);
    expect(again.state).toBe(first.state);
    expectError(reduceSession(first.state, { ...cmd, values: { ...cmd.values, reps: 99 } }), 'operation_id_reused');
  });
});

describe('summaryEditableSets: the Summary screen’s per-set edit list', () => {
  it('lists a finished exercise’s completed sets in order, by step name and value text; skips nothing deleted', () => {
    let s = startFixture().state;
    const w0 = setsFor(s, FACE)[0];
    if (!w0) throw new Error('no face set');
    s = apply(s, logCmd(w0.id, { load: kg(20, 'stack'), reps: 12, durationS: null, rpe: null, rir: null }, 20));
    const ex = s.exercises.find((e) => e.exerciseId === FACE);
    if (!ex) throw new Error('no face row');
    const rows = summaryEditableSets(s, ex.id);
    expect(rows.length).toBe(1);
    expect(rows[0]?.setId).toBe(w0.id);
    expect(rows[0]?.text).toContain('12');
  });

  it('is empty for a row with nothing logged yet', () => {
    const s = startFixture().state;
    const ex = s.exercises.find((e) => e.exerciseId === FACE);
    if (!ex) throw new Error('no face row');
    expect(summaryEditableSets(s, ex.id)).toEqual([]);
  });
});
