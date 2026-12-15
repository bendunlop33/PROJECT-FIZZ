import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { pbWeekEditsFromRows } from '@fizz/domain';

import type { AppServices } from '../src/services/app-services';
import { createHarness, type Harness } from './harness';

/**
 * (Ben, 3 Dec: "When I click edit a plan it doesn't go to the standard workout editor?") The standard editor on a plan
 * day, both scopes, over real SQLite, offline: `weekDay` reads the day as this week has it; This week only saves what
 * a week change can carry as ONE versioned write with ONE Undo (the template never changes); a stale plan version is
 * refused; a retry of the same Save replays. Every week is the routine's own versioned save (`routines.update`).
 */

let h: Harness;
beforeEach(() => {
  h = createHarness('2026-10-26T07:00:00.000Z');
});
afterEach(async () => {
  await h.cleanup();
});

async function setUp(s: AppServices): Promise<void> {
  await s.setup.saveUnits('kg');
  const draft = s.coachingKnowledge.buildGymDraft('commercial', 'kg');
  await s.setup.saveGym({ gymId: h.ids(), name: 'Main Gym', draft: { ...draft, items: draft.items.map((i) => ({ ...i, ticked: true })) } });
  await s.setup.complete();
  const session = await s.planBuilder.open();
  if (session === null) throw new Error('no builder');
  const a = { ...session.answers, split: 'ppl' as const, sessions: 6, schedule: 'set' as const, days: [0, 1, 2, 3, 4, 5] };
  const built = await s.planBuilder.save(session, a, null, h.ids());
  if (!built.ok) throw new Error('not built');
  const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
  if (!applied.ok) throw new Error('not applied');
}

async function planId(s: AppServices): Promise<string> {
  const id = (await s.plans.overview())?.block?.planId;
  if (id === undefined) throw new Error('no plan');
  return id;
}

describe('plan day, standard editor', () => {
  it('weekDay reads the template and this week’s rows; a day that is not in the plan reads null', async () => {
    const { services: s } = await h.launch();
    await setUp(s);
    const id = await planId(s);
    const day = await s.plans.weekDay({ planId: id, dayIndex: 4 });
    expect(day?.rows.length).toBeGreaterThan(2);
    expect(await s.plans.weekDay({ planId: id, dayIndex: 40 })).toBeNull();
    expect(await s.plans.weekDay({ planId: 'missing', dayIndex: 4 })).toBeNull();
  });

  it('This week only: one Save is one write and one Undo; the template and other weeks never change; replay, stale and restart', async () => {
    const { services: s } = await h.launch();
    await setUp(s);
    const id = await planId(s);
    const day = await s.plans.weekDay({ planId: id, dayIndex: 4 });
    if (day === null) throw new Error('no day');
    const template = (await s.routines.editor({ routineId: day.routineId, gymId: null }))?.routine;
    const last = [...day.rows].sort((a, b) => a.order - b.order).at(-1);
    if (template == null || last === undefined) throw new Error('no rows');
    // The editor's list: the last row taken out.
    const edited = day.rows.filter((r) => r.id !== last.id);
    const made = pbWeekEditsFromRows(day.rows, edited);
    expect(made).toMatchObject({ supported: true, edits: [{ kind: 'remove', rowId: last.id }] });
    const opId = h.ids();
    const req = { planId: id, expectedVersion: day.planVersion, opId, change: { kind: 'exercises' as const, dayIndex: 4, edits: made.edits } };
    const w = await s.plans.weekChange(req);
    expect(w).toMatchObject({ ok: true, duplicate: false });
    expect(await s.plans.weekChange(req)).toMatchObject({ ok: true, duplicate: true });
    // A second Save on the version as it was read is stale.
    expect(await s.plans.weekChange({ ...req, opId: h.ids() })).toMatchObject({ ok: false, reason: 'stale' });

    const after = await s.plans.weekDay({ planId: id, dayIndex: 4 });
    expect(after?.rows.map((r) => r.id)).toEqual(edited.map((r) => r.id));
    // The template (Every week) is untouched.
    const tplAfter = (await s.routines.editor({ routineId: day.routineId, gymId: null }))?.routine;
    expect(tplAfter?.version).toBe(template.version);
    expect(tplAfter?.exercises).toEqual(template.exercises);

    await h.forceClose();
    const { services: s2 } = await h.launch();
    expect((await s2.plans.weekDay({ planId: id, dayIndex: 4 }))?.rows.map((r) => r.id)).toEqual(edited.map((r) => r.id));
    if (!w.ok) throw new Error('not ok');
    expect(await s2.plans.undoWeekChange({ planId: id, expectedVersion: w.plan.version, opId: h.ids() })).toMatchObject({ ok: true });
    expect((await s2.plans.weekDay({ planId: id, dayIndex: 4 }))?.rows.map((r) => r.id)).toEqual(day.rows.map((r) => r.id));
  });

  it('a whole Save is refused when one of its rows changed since it was read (nothing is written)', async () => {
    const { services: s } = await h.launch();
    await setUp(s);
    const id = await planId(s);
    const day = await s.plans.weekDay({ planId: id, dayIndex: 4 });
    const first = day?.rows[0];
    if (day === null || first === undefined) throw new Error('no day');
    const w = await s.plans.weekChange({ planId: id, expectedVersion: day.planVersion, opId: h.ids(), change: { kind: 'exercises', dayIndex: 4, edits: [{ kind: 'remove', rowId: first.id, fromExerciseId: 'not-this-exercise', toExerciseId: null }] } });
    expect(w).toMatchObject({ ok: false, reason: 'stale' });
    expect((await s.plans.weekDay({ planId: id, dayIndex: 4 }))?.planVersion).toBe(day.planVersion);
  });
});
