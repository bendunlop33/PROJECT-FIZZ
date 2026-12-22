import { describe, expect, it } from 'vitest';
import { buildPlanFromAnswers, PACE_DEFAULT, pbCapSets, pbSetMinutes, type RestDefaults } from '../src/index';
import { answers, HISTORY_OF, KIT_OF, NOW } from './plan-builder-fixture';

/** (Ben, 22 Dec) The plan builder's sets-that-fit limit reads his own rests and pace, as its day estimate does. */
const SHORT: RestDefaults = { workingMain: 90, top: 90, backoff: 90, workingCompound: 60, workingIsolation: 45, round: 45 };
const LONG: RestDefaults = { workingMain: 300, top: 240, backoff: 240, workingCompound: 180, workingIsolation: 150, round: 150 };
const plan = (restDefaultsS?: RestDefaults, supersets = false) => buildPlanFromAnswers({ answers: answers({ sessions: 4, minutes: 50, supersets }), profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: NOW, ...(restDefaultsS === undefined ? {} : { restDefaultsS }) });
const sets = (p: ReturnType<typeof plan>) => p.days.reduce((n, d) => n + d.exercises.reduce((m, e) => m + e.sets, 0), 0);

describe('sets that fit, by his own rests and pace', () => {
  it('the standard rests and pace are exactly 3 and 2.3 minutes, and the same plan', () => {
    expect(pbSetMinutes({ supersets: false }, PACE_DEFAULT, {})).toBe(3);
    expect(pbSetMinutes({ supersets: true }, PACE_DEFAULT, {})).toBe(2.3);
    expect(plan({})).toEqual(plan());
    expect(plan({}, true)).toEqual(plan(undefined, true));
  });
  it('short rests fit more sets, long rests fewer, every day still inside 50 minutes', () => {
    const at = (r?: RestDefaults) => pbCapSets({ minutes: 50, supersets: false }, 0, undefined, r);
    expect(at(SHORT)).toBeGreaterThan(at());
    expect(at(LONG)).toBeLessThan(at());
    expect(sets(plan(SHORT))).toBeGreaterThan(sets(plan()));
    expect(sets(plan(LONG))).toBeLessThan(sets(plan()));
    for (const r of [SHORT, undefined, LONG]) for (const d of plan(r).days) expect(d.minutes).toBeLessThanOrEqual(50);
  });
  it('a quicker pace counts too', () => {
    expect(pbSetMinutes({ supersets: false }, { ...PACE_DEFAULT, setS: 30, restScale: 0.8 })).toBeLessThan(3);
  });
});
