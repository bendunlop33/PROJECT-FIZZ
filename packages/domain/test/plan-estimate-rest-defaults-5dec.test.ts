import { describe, expect, it } from 'vitest';
import { estimateBuilderSeconds, pbDayEstimateS, type BuilderBlock, type BuilderInfoLookup, type BuilderSetRow, type BuilderSlot, type RestDefaults } from '../src/index';

/**
 * (Fix, Dec: "~43 min in the plan builder, ~52 min starting it") Root cause: `pbDayEstimateS` (the multi-week plan
 * builder's per-day estimate) never read Ben's own rest defaults (Profile › Rest times, `restDefaultsOf`), so a day
 * sized with his standard-length rests assumed came out short once Today applied his actual, longer ones — the same
 * `estimateBuilderSeconds` formula, fed a different rest table. This proves `pbDayEstimateS` now forwards
 * `restDefaultsS` into the same `estimateBuilderSeconds`/`restAfterRows` path Today and the single-session builder use.
 */

const ex = (key: string, role: 'main' | 'c' | 'i', sets: number, reps: number) =>
  ({ key, muscle: 'Back' as const, role, tags: [], sets, reps, load: { kind: 'none' as const }, bodyweightMain: false, main: null, estimate: false, pair: null, why: '' });

describe('(Fix, Dec) the plan builder day estimate reads Ben\'s own rest defaults, like Today does', () => {
  const day = { exercises: [ex('pull-up', 'main', 1, 6), ex('barbell-row', 'c', 3, 8), ex('barbell-curl', 'i', 3, 10)] };
  const noWarmups = { stepsOf: () => [] };

  it('is unchanged (the standard rests) when Ben has not set his own — the pre-fix behaviour, kept exactly', () => {
    const withoutArg = pbDayEstimateS(day, noWarmups);
    const withUndefined = pbDayEstimateS(day, noWarmups, undefined, undefined);
    expect(withUndefined).toBe(withoutArg);
  });

  it('is longer when Ben set longer rests, by exactly what the shared rest table adds — no residual gap', () => {
    const standard = pbDayEstimateS(day, noWarmups);
    // Ben's own: main lift 4:00 (vs 3:00 standard) and compound accessory 2:30 (vs 2:00 standard); 1 top set + 2
    // back-offs on the main lift role aren't used here (role 'main' here has no `main` plan, so it rests as
    // `workingMain` on every one of its 1 set), and barbell-row (role 'c') rests 'workingCompound' on its 3 sets.
    const own: RestDefaults = { workingMain: 240, workingCompound: 150 };
    const withOwn = pbDayEstimateS(day, noWarmups, undefined, own);
    // Main lift: 1 set → 1 extra rest of 60s. Compound accessory (3 sets): 3 rests, each +30s = 90s. Isolation
    // (barbell-curl) is untouched (no override), so its contribution to the gap is 0.
    expect(withOwn - standard).toBe(1 * 60 + 3 * 30);
  });

  it('equals estimateBuilderSeconds on the equivalent BuilderWorkout directly (the one estimate, not a second formula)', () => {
    const own: RestDefaults = { workingMain: 210, workingIsolation: 75, round: 70 };
    const info: BuilderInfoLookup = (id) => ({ exerciseId: id, name: id, group: 'Back', role: id === 'barbell-curl' ? 'isolation' : 'compound', heavy: false, part: id, muscles: [], angle: '', barbell: false });
    const rowsFor = (n: number, reps: number): BuilderSetRow[] => Array.from({ length: n }, () => ({ type: 'working', reps, load: null, rpe: null }));
    const slotFor = (key: string, main: boolean, n: number, reps: number): BuilderSlot => ({ key, exerciseId: key, main, repRange: { min: reps, max: reps }, rows: rowsFor(n, reps), unit: 'kg', convention: 'total', source: 'none', startLight: null, anchorE1rm: null });
    const blocks: BuilderBlock[] = [
      { slots: [slotFor('pull-up', true, 1, 6)], auto: false },
      { slots: [slotFor('barbell-row', false, 3, 8)], auto: false },
      { slots: [slotFor('barbell-curl', false, 3, 10)], auto: false },
    ];
    const direct = estimateBuilderSeconds({ blocks, restLevel: 'normal' }, { info, restDefaultsS: own });
    const viaPlanBuilder = pbDayEstimateS(day, { stepsOf: () => [] }, undefined, own);
    expect(viaPlanBuilder).toBe(direct);
  });
});
