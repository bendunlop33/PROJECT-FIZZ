import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import { CONNECTED, StepModel } from '../coach-model';
import { createHarness, type Harness } from '../harness';
import { renderScreen } from './render-screen';
import { benWithHistory } from './seed';

/**
 * (Ben, build 689; moved 9 Dec, S2) `Start next block ›` (Block review's `fromPlanId` entry into Plan setup) didn't
 * show "Let the coach draft this ›" with ChatGPT-plan connected, though a plain `Set up a plan` did. (9 Dec) The row
 * no longer sits at the top of the flow (Ben: he expects it only after the Set-up questions): it is now a row at the
 * end of the one-page new-plan screen. Reproduces the exact `fromPlanId` route param path with a connected coach
 * model and a real finished/applied plan, checking the row shows there and nowhere at the top.
 */

let h: Harness;
let model: StepModel;
beforeEach(() => {
  model = new StepModel([]);
});
afterEach(async () => {
  await h.cleanup();
});

describe('Plan setup: Let the coach draft this (Start next block)', () => {
  it('shows the coach-draft row on first render of the `fromPlanId` (Start next block) entry, coach connected', async () => {
    h = createHarness('2026-10-19T07:00:00.000Z', { coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });
    const ben = await benWithHistory(h);

    // A built, applied plan to finish a block on (mirrors Block review's `Start next block ›`).
    const session = await ben.s.planBuilder.open();
    if (session === null) throw new Error('no plan builder');
    const answers = { ...session.answers, sessions: 3 as const, split: 'ppl' as const, days: [0, 2, 4] };
    const built = await ben.s.planBuilder.save(session, answers, null, h.ids());
    if (!built.ok) throw new Error(built.reason);
    const applied = await ben.s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('plan not applied');

    const r = await renderScreen(h, ben.launched, PlanSetupScreen, { name: 'PlanSetup', params: { fromPlanId: built.planId } }, (t) => t.includes('Plan') || t.includes('Check your lifts'));
    await r.layout();
    if (r.text().includes('Check your lifts')) {
      await r.press('Continue');
      await r.waitFor((t) => t.includes('Plan'), 'the one page');
      await r.layout();
    }

    expect(r.text()).toContain('Let the coach draft this ›');
    // (9 Dec) Not at the top any more: it sits after the five answer rows, not before them.
    const textOrder = r.text();
    expect(textOrder.indexOf('Preferences')).toBeLessThan(textOrder.indexOf('Let the coach draft this ›'));
  });
});
