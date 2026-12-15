import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { handOffPlanDayToast, planDayEditScope, planDayPrimary, takePlanDayToast } from '../src/workout/plan-day-edit';

/**
 * (Ben, 3 Dec: "When I click edit a plan it doesn't go to the standard workout editor?") Scope mapping, the Save
 * state per scope, the toast hand-off, and the wiring: the day sheet's Edit opens the one standard editor on the plan
 * day from Today and from Library, and the old small list stays as the fallback.
 */

const SRC = join(__dirname, '..', 'src');
const read = (...p: string[]) => readFileSync(join(SRC, ...p), 'utf8');

describe('scope mapping', () => {
  it('opens This week only from Today and Every week from Library', () => {
    expect(planDayEditScope('today')).toBe('week');
    expect(planDayEditScope('library')).toBe('every');
  });

  it('Save: the editor’s own state, except a change only Every week can keep (off, `Every week only`); Every week is never limited', () => {
    const save = { label: 'Save', disabled: false };
    expect(planDayPrimary({ scope: 'week', supported: true, primary: save })).toEqual(save);
    expect(planDayPrimary({ scope: 'week', supported: false, primary: save })).toEqual({ label: 'Every week only', disabled: true });
    expect(planDayPrimary({ scope: 'every', supported: false, primary: save })).toEqual(save);
    expect(planDayPrimary({ scope: null, supported: false, primary: save })).toEqual(save);
  });

  it('the toast is handed off once', () => {
    handOffPlanDayToast({ text: 'Push B saved for this week', undo: null });
    expect(takePlanDayToast()?.text).toBe('Push B saved for this week');
    expect(takePlanDayToast()).toBeNull();
  });
});

describe('wiring', () => {
  it('the day sheet’s Edit hands the plan day to the host, with the fallback list kept', () => {
    const sheet = read('screens', 'today', 'DaySheet.tsx');
    expect(sheet).toContain('onEditDay({ planId, dayIndex: day.dayIndex, routineId: rows.routineId, scope: planDayEditScope(from) })');
    expect(sheet).toContain("setMode('edit')");
    // The quick actions stay.
    for (const k of ['DAY_SHEET_COPY.doToday', 'DAY_SHEET_COPY.moveTo', 'DAY_SHEET_COPY.skip']) expect(sheet).toContain(k);
  });

  it('Today and Library open the standard editor on the plan day and take its toast back', () => {
    const today = read('screens', 'TodayScreen.tsx');
    expect(today).toContain("navigation.navigate('WorkoutEditor', { routineId: e.routineId, from: 'Today', planDay:");
    expect(today).toContain('takePlanDayToast()');
    const block = read('screens', 'library', 'YourPlanBlock.tsx');
    expect(block).toContain("navigation.navigate('WorkoutEditor', { routineId: e.routineId, from: 'PlanDay', planDay:");
    expect(read('screens', 'library', 'PlanTab.tsx')).toContain('takePlanDayToast()');
  });

  it('the editor shows the scope at the top, saves This week only as one plan week change, and Every week through the template save', () => {
    const editor = read('screens', 'builder', 'EditWorkoutScreen.tsx');
    expect(editor).toContain('PLAN_DAY_EDIT_COPY.thisWeek');
    expect(editor).toContain('PLAN_DAY_EDIT_COPY.everyWeek');
    expect(editor).toContain("kind: 'exercises'");
    expect(editor).toContain('services.plans.weekChange');
    expect(editor).toContain('services.plans.undoWeekChange');
    expect(editor).toContain('saveTemplate(services.routines');
    expect(editor).toContain('pbWeekEditsFromRows(');
  });
});
