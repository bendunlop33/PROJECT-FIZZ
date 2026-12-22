import { describe, expect, it } from 'vitest';
import type { ActionRecord } from '@fizz/schemas';

import { changeTable, sharedUnit } from '../src/coach/change-table';

/** (build-22dec S1) A coach change as Now against Suggested / Changed to, from the saved record alone. */

const hand = (value: number) => ({ value, unit: 'kg' as const, convention: 'per_hand' as const });
const t = (load: ReturnType<typeof hand> | null, reps: number, max = reps) => ({ load, reps: { min: reps, max } });
const rec = (detail: unknown, over: Partial<ActionRecord> = {}): ActionRecord => ({ actionId: 'a', turnId: 't', opId: 'o', status: 'proposed', author: 'coach', failure: null, reason: null, evidenceRefs: [], entityVersions: [], guardNotes: [], undoneBy: null, createdAt: { utc: '2026-12-22T10:00:00.000Z', tz: 'Europe/London' }, detail, ...over }) as unknown as ActionRecord;
const edit = (over = {}) => ({ kind: 'edit_today', sessionId: 's', baseVersion: 1, names: [], command: null, lines: [], exercises: [{ sessionExerciseId: 'e', exerciseName: 'Shoulder press', changes: [{ setId: '1', setNumber: 1, before: t(hand(30), 6), after: t(hand(32.5), 6, 8) }, { setId: '2', setNumber: 2, before: t(hand(27.5), 10), after: null }] }], ...over });

describe('changeTable', () => {
  it('a suggestion: the unit once in the title, a row a set; VoiceOver reads each row whole', () => {
    expect(changeTable(rec(edit()))).toEqual({
      nextHeading: 'Suggested',
      notes: [],
      blocks: [{ key: 'e', title: 'Shoulder press, kg each', rows: [
        { key: '1', label: 'Set 1', now: '30 × 6', next: '32.5 × 6–8', accessibilityLabel: 'Set 1, now 30 × 6, suggested 32.5 × 6–8' },
        { key: '2', label: 'Set 2', now: '27.5 × 10', next: '—', accessibilityLabel: 'Set 2, now 27.5 × 10, suggested —' },
      ] }],
    });
  });
  it('applied: Changed to; undone, refused or out of date: no table (the line says so)', () => {
    expect(changeTable(rec(edit(), { status: 'committed' }))?.nextHeading).toBe('Changed to');
    expect(changeTable(rec(edit(), { status: 'committed', undoneBy: { actionId: 'u', atUtc: '2026-12-22T10:01:00.000Z' } }))).toBeNull();
    for (const status of ['stale', 'rejected', 'failed'] as const) expect(changeTable(rec(edit(), { status }))).toBeNull();
  });
  it('the rest of the change stays in words: what was added or swapped, and a limit it went past', () => {
    expect(changeTable(rec(edit({ tradeOff: ['Biceps 12 sets today'] })))?.notes).toEqual(['Biceps 12 sets today']);
    const swap = changeTable(rec(edit({ lines: [{ change: 'swap', text: 'Cable fly → Pec deck' }] }), { status: 'committed' }));
    expect(swap?.notes.join(' ')).toContain('Cable fly → Pec deck');
    expect(swap?.notes.join(' ')).not.toContain('32.5');
  });
  it('mixed units or kinds stay in each cell: kg against lb, assisted, bodyweight, a target RIR', () => {
    expect(sharedUnit([hand(30), { value: 70, unit: 'lb', convention: 'per_hand' }])).toBeNull();
    expect(sharedUnit([null, { value: 60, unit: 'lb', convention: 'total' }])).toBe('lb');
    const one = (before: unknown, after: unknown) => changeTable(rec(edit({ exercises: [{ sessionExerciseId: 'e', exerciseName: 'Pull-up', changes: [{ setId: '1', setNumber: 1, before, after }] }] })))?.blocks[0];
    const assist = (value: number) => ({ value, unit: 'kg', convention: 'assistance' });
    const a = one({ load: assist(20), reps: { min: 6, max: 6 } }, { load: assist(15), reps: { min: 6, max: 6 }, rpe: 8 });
    expect(a?.title).toBe('Pull-up');
    expect(a?.rows[0]?.now.replace(/\u00a0/g, ' ')).toBe('Assist 20 kg × 6');
    expect(a?.rows[0]?.next.replace(/\u00a0/g, ' ')).toBe('Assist 15 kg × 6 · RIR 2');
    expect(one({ load: null, reps: { min: 8, max: 8 } }, { load: null, reps: { min: 10, max: 10 } })?.rows[0]).toMatchObject({ now: '8 reps', next: '10 reps' });
  });
  it('next-session targets: a row an exercise, with the set count when it changes', () => {
    const r = changeTable(rec({ kind: 'set_next_session_targets', sourceSessionId: 's', workoutLabel: 'Push A', rows: [{ exerciseId: 'x', exerciseName: 'Shoulder press', before: t(hand(30), 6), after: t(hand(32.5), 6), setsBefore: 3, setsAfter: 4, size: 'small' }] }, { status: 'committed' }));
    expect(r?.blocks[0]).toMatchObject({ title: 'Next Push A, kg each', rows: [{ label: 'Shoulder press', now: '30 × 6', next: '32.5 × 6, 4 sets' }] });
  });
  it('anything else has no table', () => {
    expect(changeTable(rec({ kind: 'rename_workout', sessionId: 's', before: 'A', after: 'B' }))).toBeNull();
  });
});
