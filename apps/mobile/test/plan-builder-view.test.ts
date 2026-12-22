import { describe, expect, it } from 'vitest';

import { pbDefaultAnswers, pbWithSessions } from '@fizz/domain';

import type { PbPlan } from '@fizz/domain';

import { exerciseCountText, goalsRowValue, likeGroups, listSteps, minutesSteps, onePageDayRows, onePageDaysValue, otherTrainingValue, PB_ABS_OPTIONS, PB_WEEKS, prefQuestions, prefsRowValue, prioritiesValue, rotatesLine, splitBoxes, targetChoices, weekRowValue } from '../src/plan-builder/plan-builder-view';

/** The plan builder's screen values (minimal copy; numbers from the engine). */

const a = pbDefaultAnswers({ sessions: 4, minutes: 60 });

describe('plan builder view', () => {
  it('the ✦ split follows the sessions until Ben picks one; Profile’s split when it fits', () => {
    expect(splitBoxes(a, null).find((b) => b.selected)?.label).toBe('✦ Upper / Lower');
    expect(splitBoxes(pbWithSessions(a, 5), null).find((b) => b.selected)?.label).toBe('✦ Push / Pull / Legs');
    expect(splitBoxes(a, 'body').find((b) => b.selected)?.label).toBe('✦ Chest / Legs / Shoulders / Back');
    const picked = splitBoxes({ ...a, split: 'full' }, null);
    expect(picked.find((b) => b.selected)?.label).toBe('Full body');
    expect(picked.find((b) => b.label.startsWith('✦'))?.key).toBe('ul');
  });

  it('a split that doesn’t fill the week rotates', () => {
    expect(rotatesLine(pbWithSessions(a, 5), null)).toBe('Rotates · next week starts Legs');
    expect(rotatesLine(a, null)).toBeNull();
  });

  it('rows on Your plan show the answers it was built from', () => {
    expect(goalsRowValue({ ...a, priorities: ['Back', 'Arms'] })).toBe('6 weeks · Standard · Balanced · ★ Back, Arms');
    expect(weekRowValue({ ...a, supersets: true, minutes: 45 })).toBe('4 days · 45 min · supersets');
    expect(prefsRowValue({ ...a, prefs: { flat: 1, row: 'either' }, likes: ['cable-fly'] })).toBe('2 picked');
  });

  it('Hips is asked only with a legs priority or a hips target; targets need an exercise here', () => {
    expect(prefQuestions(a).flatMap((g) => g.questions).some((q) => q.id === 'hips')).toBe(false);
    expect(prefQuestions({ ...a, priorities: ['Legs'] }).flatMap((g) => g.questions).some((q) => q.id === 'hips')).toBe(true);
    expect(prefQuestions(a).map((g) => g.group)).toEqual(['Chest', 'Legs', 'Back', 'Shoulders']);
    const all = targetChoices(() => true);
    expect(all).toContain('Rear delts');
    // (D5) Forearms is offered once the gym can do a wrist or reverse curl (barbell); never without one.
    expect(all).toContain('Forearms');
    expect(targetChoices((k) => !k.startsWith('barbell-'))).not.toContain('Forearms');
    expect(targetChoices((k) => k !== 'cable-woodchop')).not.toContain('Obliques');
  });

  it('Others I like lists only what this gym has, by muscle', () => {
    const g = likeGroups((k) => !k.startsWith('barbell-'));
    expect(g.flatMap((x) => x.keys).some((k) => k.startsWith('barbell-'))).toBe(false);
    expect(g.find((x) => x.muscle === 'Forearms')).toBeUndefined();
  });

  it('(S2) one-page row values are separate from the old wizard rows: no weeks on Goal, no minutes on Days', () => {
    expect(onePageDaysValue(a, null)).toBe('4 days · Upper / Lower · any days');
    expect(onePageDaysValue({ ...a, schedule: 'set', days: [2, 0, 4] }, null)).toBe('4 days · Upper / Lower · Mon Wed Fri');
    expect(prioritiesValue(a)).toBe('None');
    expect(prioritiesValue({ ...a, priorities: ['Back', 'Arms'] })).toBe('Back, Arms');
    expect(otherTrainingValue(a)).toBe('None');
    expect(otherTrainingValue({ ...a, other: [{ sport: 'Running', days: [2, 6], star: true, longRunDay: 6 }, { sport: 'Yoga', days: [3], star: false }] })).toBe('★ Running, Yoga');
    // The steppers offer exactly what the chips did: 5 min steps from 15 to 180, the four lengths, the five abs counts.
    expect(minutesSteps(50)).toEqual({ down: 45, up: 55 });
    expect([minutesSteps(15).down, minutesSteps(180).up]).toEqual([null, null]);
    expect(listSteps(PB_WEEKS, 8)).toEqual({ down: 6, up: 12 });
    expect(listSteps(PB_WEEKS, 4).down).toBeNull();
    expect(listSteps(PB_ABS_OPTIONS, 18).up).toBeNull();
    expect(listSteps(PB_ABS_OPTIONS, 8)).toEqual({ down: 6, up: 10 });
    const daysOf = (...n: number[]) => ({ days: n.map((x) => ({ exercises: Array.from({ length: x }) })) }) as unknown as Parameters<typeof exerciseCountText>[0];
    expect([exerciseCountText(daysOf(6, 5)), exerciseCountText(daysOf(5, 5)), exerciseCountText(daysOf(0))]).toEqual(['5–6 exercises', '5 exercises', null]);
  });

  it('(S2) one-page day rows: session number, name, up to two main lifts, `~min`, no counts or bars', () => {
    const plan = {
      days: [
        { index: 0, weekday: null, focus: 'Upper', variant: 'A', moved: false, minutes: 55, warmupS: 0, cap: 10, exercises: [{ key: 'bench', role: 'main' }, { key: 'row', role: 'accessory' }, { key: 'curl', role: 'accessory' }] },
        { index: 1, weekday: null, focus: 'Lower', variant: 'A', moved: false, minutes: 60, warmupS: 0, cap: 10, exercises: [] },
      ],
    } as unknown as PbPlan;
    const name = (k: string) => ({ bench: 'Bench press', row: 'Row' })[k] ?? k;
    const rows = onePageDayRows(plan, name);
    expect(rows).toEqual([
      { index: 0, n: 1, name: 'Upper A', mainLifts: 'Bench press, Row', minutesText: '~55 min' },
      { index: 1, n: 2, name: 'Lower A', mainLifts: '', minutesText: '~60 min' },
    ]);
  });
});
