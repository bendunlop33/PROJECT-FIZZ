import { afterEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import { CONNECTED, StepModel, toolCall } from '../coach-model';
import { createHarness, type Harness } from '../harness';
import { renderScreen } from './render-screen';
import { benWithHistory } from './seed';

/**
 * (ai-plan-builder-7dec.md §5a, 9 Dec) The conversational Coach-draft sheet: `Draft plan` keeps the result in the
 * sheet (headline + `Why?` + change list + prompt), `Ask for changes` sends a follow-up call carrying the previous
 * candidate forward, and `Use this plan` is the only exit to Your plan.
 */

const draftArgs = (overrides: Record<string, unknown> = {}) => ({
  split: null,
  sessions: null,
  minutes: null,
  supersets: null,
  mainLifts: [],
  likes: [],
  never: [],
  usedFactCodes: [],
  reasons: [],
  ...overrides,
});

let h: Harness;
let model: StepModel;
afterEach(async () => {
  await h.cleanup();
});

describe('Plan setup: the conversational coach-draft sheet', () => {
  it('Draft plan stays in the sheet showing the headline, Why?, and the two actions — never jumps straight to Your plan', async () => {
    model = new StepModel([() => toolCall('plan_draft', draftArgs({ sessions: 5, usedFactCodes: ['days'] }))]);
    h = createHarness('2026-10-19T07:00:00.000Z', { coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });
    const ben = await benWithHistory(h);

    const r = await renderScreen(h, ben.launched, PlanSetupScreen, { name: 'PlanSetup', params: {} }, (t) => t.includes('Plan') || t.includes('Check your lifts'));
    await r.layout();
    if (r.text().includes('Check your lifts')) {
      await r.press('Continue');
      await r.waitFor((t) => t.includes('Plan'), 'the one page');
      await r.layout();
    }

    await r.press('Let the coach draft this ›');
    await r.waitFor((t) => t.includes('Coach draft'), 'the sheet');
    await r.layout();
    await r.press('Draft plan');
    await r.waitFor((t) => t.includes('Use this plan'), 'the drafted state');
    await r.layout();

    expect(r.text()).toContain('Drafted by coach');
    expect(r.text()).toContain('Why?');
    expect(r.text()).toContain('Use this plan');
    expect(r.text()).toContain('Ask for changes');
    // The change-list preview (planDraftChangeLines), tick/cross-free (no accept/reject per line, §5a point 1).
    expect(r.text()).toContain('Days: 4 → 5');
  });

  it('Use this plan applies the candidate and closes to the one-page screen', async () => {
    model = new StepModel([() => toolCall('plan_draft', draftArgs({ sessions: 5, usedFactCodes: ['days'] }))]);
    h = createHarness('2026-10-19T07:00:00.000Z', { coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });
    const ben = await benWithHistory(h);

    const r = await renderScreen(h, ben.launched, PlanSetupScreen, { name: 'PlanSetup', params: {} }, (t) => t.includes('Plan') || t.includes('Check your lifts'));
    await r.layout();
    if (r.text().includes('Check your lifts')) {
      await r.press('Continue');
      await r.waitFor((t) => t.includes('Plan'), 'the one page');
      await r.layout();
    }

    await r.press('Let the coach draft this ›');
    await r.waitFor((t) => t.includes('Coach draft'), 'the sheet');
    await r.layout();
    await r.press('Draft plan');
    await r.waitFor((t) => t.includes('Use this plan'), 'the drafted state');
    await r.layout();
    await r.press('Use this plan');
    await r.waitFor((t) => !t.includes('Use this plan'), 'closed back to Your plan');
    await r.layout();

    expect(r.text()).toContain('Drafted by coach');
    expect(r.text()).not.toContain('Ask for changes');
  });
});
