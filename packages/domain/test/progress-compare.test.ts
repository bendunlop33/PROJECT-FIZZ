import { describe, expect, it } from 'vitest';

import { compareChange, lineFalls, liftCompare, placeIn, trainingCompare, type CompareInput, type ProgressSession } from '../src/index';

/** Progress against the period before (build-22dec S4). */
let n = 0;
type Convention = 'total' | 'assistance' | 'added' | 'bodyweight';
function session(date: string, load: number, reps: number, convention: Convention = 'total'): ProgressSession {
  n += 1;
  const id = `s${String(n)}`;
  const set = (index: number) => ({ setId: `${id}-${String(index)}`, setType: 'working' as const, side: null, load: { value: load, unit: 'kg' as const, convention }, reps, durationS: null, rpe: 8, rir: null, completedAtUtc: `${date}T10:10:00.000Z`, index });
  const exercise = { sessionExerciseId: `${id}-e`, exerciseId: 'lift', exerciseName: 'Bench press', equipmentId: null, equipmentKind: null, gymId: null, convention, unit: 'kg' as const, measurement: 'reps' as const, laterality: 'bilateral' as const, sets: [set(1), set(2)] };
  return { sessionId: id, version: 1, source: 'manual', name: null, gymId: null, startedAtUtc: `${date}T10:00:00.000Z`, startedMs: Date.parse(`${date}T10:00:00Z`), tz: 'Europe/London', date, dateOnly: false, endedAtUtc: `${date}T11:00:00.000Z`, durationMs: 3_600_000, durationConfirmed: false, exercises: [exercise] };
}
const input = (sessions: ProgressSession[], over: Partial<CompareInput> = {}): CompareInput => ({ sessions, today: '2026-12-20', span: 'month', offset: 0, unit: 'kg', ...over });
const SESSIONS = [session('2026-10-06', 80, 5), session('2026-11-03', 82.5, 5), session('2026-11-24', 85, 5), session('2026-12-01', 85, 5), session('2026-12-15', 87.5, 5)];

describe('a lift against the period before', () => {
  it('its best against the last period’s best, and that period’s the same way', () => {
    const l = liftCompare(input(SESSIONS), { exerciseId: 'lift' });
    expect(l).toMatchObject({ measure: 'e1rm', estimate: true, unit: 'kg', change: { value: 3, tone: 'up' }, previousChange: { tone: 'up' } });
    expect(l?.change?.text).toBe('+3\u00a0kg');
    expect(l?.points?.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-15']);
    expect(l?.previous?.map((p) => p.date)).toEqual(['2026-11-03', '2026-11-24']);
    // By place in its own period: 1 December over 1 November.
    expect(l?.points?.[0]?.x).toBe(0);
    expect(l?.previous?.[1]?.x).toBeCloseTo(23 / 29);
  });

  it('null with nothing to compare, never a zero', () => {
    const first = liftCompare(input([session('2026-12-01', 80, 5)]), { exerciseId: 'lift' });
    expect(first).toMatchObject({ change: null, previousChange: null, previous: null });
    const gone = liftCompare(input(SESSIONS.slice(0, 3)), { exerciseId: 'lift' });
    expect(gone).toMatchObject({ best: null, change: null, points: null });
    expect(gone?.previousChange).not.toBeNull();
    expect(liftCompare(input(SESSIONS), { exerciseId: 'other' })).toBeNull();
  });

  it('flat; less help on an assisted lift is better; an Easier or deload workout never makes a fall', () => {
    expect(liftCompare(input([session('2026-11-03', 80, 5), session('2026-12-01', 80, 5)]), { exerciseId: 'lift' })?.change).toEqual({ value: 0, text: 'Flat', tone: 'flat' });
    const helped = liftCompare(input([session('2026-11-03', 30, 8, 'assistance'), session('2026-12-01', 25, 8, 'assistance')]), { exerciseId: 'lift' });
    expect(helped).toMatchObject({ measure: 'weight', change: { value: -5, tone: 'up' } });
    const light = session('2026-12-10', 50, 5);
    const only = [...SESSIONS.slice(0, 3), light];
    expect(liftCompare(input(only), { exerciseId: 'lift' })?.change?.tone).toBe('down');
    const skipped = liftCompare(input(only, { skip: (id) => id === light.sessionId }), { exerciseId: 'lift' });
    expect(skipped?.change).toBeNull();
    expect(skipped?.points).toHaveLength(1);
  });

  it('pull-ups with and without added weight are never set against each other (build 789: a flat red `Best −10 kg`)', () => {
    const added = (date: string, load: number, reps = 6) => session(date, load, reps, 'added');
    const bare = (date: string, reps: number) => session(date, 0, reps, 'bodyweight');
    const mixed = liftCompare(input([added('2026-11-03', 10), bare('2026-12-01', 12), bare('2026-12-08', 12)]), { exerciseId: 'lift' });
    expect(mixed).toMatchObject({ measure: 'reps', unit: 'reps', best: 12, change: null });
    // Two bodyweight periods compare in reps; two weighted ones in kg.
    expect(liftCompare(input([added('2026-10-06', 10), bare('2026-11-03', 10), bare('2026-12-01', 12)]), { exerciseId: 'lift' })?.change).toMatchObject({ value: 2, tone: 'up' });
    expect(liftCompare(input([added('2026-11-03', 10), added('2026-12-01', 5)]), { exerciseId: 'lift' })?.change).toMatchObject({ value: -5, tone: 'down' });
    // Asked for in kg (the lift page): still no comparison.
    expect(liftCompare(input([added('2026-11-03', 10), bare('2026-12-01', 12)]), { exerciseId: 'lift', measure: 'weight' })?.change).toBeNull();
  });

  it('one gym’s stack is never a gain on another’s: the change is on the same machine, the line keeps every gym', () => {
    const on = (date: string, load: number, equipmentId: string): ProgressSession => {
      const s = session(date, load, 8);
      const e = s.exercises[0];
      if (e === undefined) throw new Error('no row');
      return { ...s, exercises: [{ ...e, equipmentId, equipmentKind: 'weight_stack', convention: 'stack', sets: e.sets.map((x) => ({ ...x, load: { value: load, unit: 'kg', convention: 'stack' } })) }] };
    };
    const req = { exerciseId: 'lift', measure: 'weight' as const };
    const other = liftCompare(input([on('2026-11-03', 50, 'a'), on('2026-12-01', 60, 'b')]), req);
    expect(other).toMatchObject({ best: 60, change: null });
    expect(other?.previous).toHaveLength(1);
    expect(liftCompare(input([on('2026-11-03', 70, 'a'), on('2026-11-10', 55, 'b'), on('2026-12-01', 60, 'b')]), req)?.change).toMatchObject({ value: 5, tone: 'up' });
  });

  it('a best early in a period that then fades: a gain on the last best, and a falling line', () => {
    const fading = [session('2026-11-03', 80, 5), session('2026-12-01', 85, 5), session('2026-12-08', 75, 5), session('2026-12-15', 74, 5)];
    expect(liftCompare(input(fading), { exerciseId: 'lift' })).toMatchObject({ change: { tone: 'up' }, verdict: 'down' });
    expect(liftCompare(input(SESSIONS), { exerciseId: 'lift' })?.verdict).not.toBe('down');
    expect([lineFalls([100, 98.5]), lineFalls([100, 97]), lineFalls([30, 35], true), lineFalls([30, 25], true), lineFalls([5])]).toEqual([false, true, true, false, false]);
  });

  it('every span and an older period', () => {
    expect(liftCompare(input(SESSIONS, { span: 'week' }), { exerciseId: 'lift' })?.points).toHaveLength(1);
    expect(liftCompare(input(SESSIONS, { offset: -1 }), { exerciseId: 'lift' })?.points?.map((p) => p.date)).toEqual(['2026-11-03', '2026-11-24']);
    expect(liftCompare(input(SESSIONS, { span: '3m' }), { exerciseId: 'lift' })).toMatchObject({ change: null, previous: null });
    expect(compareChange(1, 3, 'kg')?.text).toBe('−2\u00a0kg');
    expect(placeIn('2026-12-31', { from: '2026-12-01', to: '2026-12-31' })).toBe(1);
  });
});

describe('Training against the period before', () => {
  it('the same buckets for both periods, placed 0 to 1; null for a period with nothing', () => {
    const t = trainingCompare({ sessions: SESSIONS, today: '2026-12-20', span: 'month', offset: 0 });
    expect(t.sessions.now?.reduce((a, p) => a + p.value, 0)).toBe(2);
    expect(t.sessions.previous?.reduce((a, p) => a + p.value, 0)).toBe(2);
    expect(t.sets.previous?.reduce((a, p) => a + p.value, 0)).toBe(4);
    expect(t.sessions.previous?.every((p) => p.x >= 0 && p.x <= 1)).toBe(true);
    expect(trainingCompare({ sessions: SESSIONS, today: '2026-12-20', span: 'month', offset: -2 }).sessions.previous).toBeNull();
  });
});
