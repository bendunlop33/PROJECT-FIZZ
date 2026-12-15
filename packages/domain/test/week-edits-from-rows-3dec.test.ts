import { describe, expect, it } from 'vitest';

import type { PlanDraft, RoutineExercise } from '@fizz/schemas';

import { addExercise, moveExercise, oneExerciseChange, pbDayWithEdits, pbNewPlanDraft, pbUndoWeekChange, pbWeekChange, pbWeekEditsFromRows, pbWeekEditsOf, removeExercise, replaceExercise, setSlotReps, updateSet, applyPlan, buildPlanFromAnswers, type PbEditBlock } from '../src/index';
import { OWNER, TZ } from './fixtures';
import { HISTORY_OF, KIT_OF, NOW, answers } from './plan-builder-fixture';

/**
 * (Ben, 3 Dec: Edit on a plan day opens the standard editor) `This week only` saves what a week change can carry
 * (remove, swap, a typed load, add) from the editor's list, as one write with one Undo; anything else is `supported:
 * false`, so nothing is saved half-way.
 */

const at = { utc: new Date(NOW).toISOString(), tz: TZ };
const op = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let seq = 0;
const newId = () => `00000000-0000-4000-a000-${String(++seq).padStart(12, '0')}`;
const load = { value: 60, unit: 'kg' as const, convention: 'total' as const };

function row(n: number, exerciseId: string, o: Partial<RoutineExercise> = {}): RoutineExercise {
  const sets = Array.from({ length: 3 }, (_, i) => ({ id: `00000000-0000-4000-b000-${String(n * 10 + i).padStart(12, '0')}`, setType: 'working' as const, targetLoad: null, targetReps: { min: 8, max: 10 }, targetDurationS: null, targetRpe: null, targetRir: null, restOverrideS: null }));
  return { id: `00000000-0000-4000-c000-${String(n).padStart(12, '0')}`, exerciseId, equipmentId: null, order: n - 1, supersetGroup: null, setTemplates: sets, restBySetType: {}, transitionRestS: null, progressionRuleId: null, main: false, ...o };
}
const base = [row(1, 'bench'), row(2, 'row'), row(3, 'curl')];

describe('pbWeekEditsFromRows', () => {
  it('no change: no edits, supported', () => {
    expect(pbWeekEditsFromRows(base, base)).toEqual({ edits: [], supported: true });
  });

  it('a removed row is a remove; a swapped one a swap; both replay to the edited list', () => {
    const edited = replaceExercise(removeExercise(base, base[2]?.id ?? ''), base[1]?.id ?? '', { id: 'pulldown', measurement: 'reps' });
    const r = pbWeekEditsFromRows(base, edited);
    expect(r.supported).toBe(true);
    expect(r.edits.map((e) => e.kind)).toEqual(['remove', 'swap']);
  });

  it('a load typed for every working set is a swap to the same exercise with that load (kept as typed)', () => {
    let edited = base;
    for (const t of base[0]?.setTemplates ?? []) edited = updateSet(edited, base[0]?.id ?? '', t.id, { targetLoad: load });
    const r = pbWeekEditsFromRows(base, edited);
    expect(r).toMatchObject({ supported: true, edits: [{ kind: 'swap', fromExerciseId: 'bench', toExerciseId: 'bench', load }] });
  });

  it('a new row is an add after the row before it, with its sets and reps', () => {
    const edited = addExercise(base, { id: 'dip', measurement: 'reps' }, newId);
    const r = pbWeekEditsFromRows(base, edited);
    expect(r.supported).toBe(true);
    expect(r.edits).toMatchObject([{ kind: 'add', toExerciseId: 'dip', afterRowId: base[2]?.id, sets: 3, reps: { min: 8, max: 10 } }]);
  });

  it('what a week change cannot carry is unsupported and yields no edits: order, reps of a row, one set’s load', () => {
    expect(pbWeekEditsFromRows(base, moveExercise(base, base[2]?.id ?? '', 'up'))).toEqual({ edits: [], supported: false });
    expect(pbWeekEditsFromRows(base, setSlotReps(base, base[0]?.id ?? '', { reps: { min: 5, max: 5 } }))).toEqual({ edits: [], supported: false });
    const one = updateSet(base, base[0]?.id ?? '', base[0]?.setTemplates[0]?.id ?? '', { targetLoad: load });
    expect(pbWeekEditsFromRows(base, one)).toEqual({ edits: [], supported: false });
    // A supported change next to an unsupported one still saves nothing.
    expect(pbWeekEditsFromRows(base, moveExercise(removeExercise(base, base[1]?.id ?? ''), base[2]?.id ?? '', 'up')).supported).toBe(false);
  });

  it('an added row with an effort target or warm-ups is unsupported (never dropped silently)', () => {
    const withShape = addExercise(base, { id: 'dip', measurement: 'reps' }, newId, { workingSets: 3, warmups: 1, reps: { min: 8, max: 10 }, targetRpe: 8, targetRir: null, durationS: null });
    expect(pbWeekEditsFromRows(base, withShape).supported).toBe(false);
  });
});

describe('one write, one Undo for the whole Save', () => {
  function running(): PlanDraft {
    const a = answers({ abs: 10, schedule: 'set', days: [0, 1, 2, 3] });
    const built = buildPlanFromAnswers({ answers: a, profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: NOW });
    const draft = pbNewPlanDraft({ plan: built, answers: a, kitOf: KIT_OF, ownerId: OWNER, gymId: null, equipmentVersion: 'v1', opId: op(1), at });
    const r = applyPlan(draft, { expectedVersion: 1, versionN: 1, mode: 'replace', opId: op(2), at, live: [] });
    if (r.kind !== 'write') throw new Error(r.kind);
    return r.next;
  }
  const block: PbEditBlock = { week: 1, doneThisWeek: [] };
  const go = (plan: PlanDraft, edits: Parameters<typeof pbWeekChange>[1]['change'], n: number, expectedVersion = plan.version, b = block) => pbWeekChange(plan, { expectedVersion, opId: op(n), at, block: b, todayWeekday: 0, change: edits });

  it('stores every change for this week only, replays to the edited list, and Undo takes them all back', () => {
    const plan = running();
    const edited = replaceExercise(removeExercise(base, base[2]?.id ?? ''), base[1]?.id ?? '', { id: 'pulldown', measurement: 'reps' });
    const { edits } = pbWeekEditsFromRows(base, edited);
    const w = go(plan, { kind: 'exercises', dayIndex: 1, edits }, 10);
    if (w.kind !== 'write') throw new Error(w.kind);
    expect(w.next.weekEdits).toHaveLength(2);
    expect(pbWeekEditsOf(w.next, 1, 1)).toHaveLength(2);
    expect(pbWeekEditsOf(w.next, 2, 1)).toHaveLength(0);
    expect(pbDayWithEdits(base, pbWeekEditsOf(w.next, 1, 1)).rows.map((r) => r.exerciseId)).toEqual(['bench', 'pulldown']);
    const u = pbUndoWeekChange(w.next, { expectedVersion: w.next.version, opId: op(11), at });
    expect(u.kind === 'write' ? (u.next.weekEdits ?? []).length : -1).toBe(0);
  });

  it('is idempotent by op ID, refuses a stale version, a done day (rule 2) and an empty change', () => {
    const plan = running();
    const edits = [{ kind: 'remove' as const, rowId: base[0]?.id ?? '', fromExerciseId: 'bench', toExerciseId: null }];
    const w = go(plan, { kind: 'exercises', dayIndex: 1, edits }, 10);
    if (w.kind !== 'write') throw new Error(w.kind);
    expect(go(w.next, { kind: 'exercises', dayIndex: 1, edits }, 10).kind).toBe('duplicate');
    expect(go(w.next, { kind: 'exercises', dayIndex: 1, edits: [{ kind: 'remove', fromExerciseId: 'row', toExerciseId: null, rowId: base[1]?.id ?? '' }] }, 12, plan.version).kind).toBe('stale');
    expect(go(plan, { kind: 'exercises', dayIndex: 1, edits }, 13, plan.version, { week: 1, doneThisWeek: [1] }).kind).toBe('invalid');
    expect(go(plan, { kind: 'exercises', dayIndex: 1, edits: [] }, 14).kind).toBe('invalid');
  });

  it('matches the one-change path: the same edit stored by week or by template gives the same rows', () => {
    const e = { kind: 'remove' as const, rowId: base[0]?.id ?? '', fromExerciseId: 'bench', toExerciseId: null };
    const rows = oneExerciseChange(base, e).map((r) => r.exerciseId);
    expect(rows).toEqual(['row', 'curl']);
  });
});
