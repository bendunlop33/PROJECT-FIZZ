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

/** A `PrimaryButton`/`SecondaryButton` for `label` is told apart by its outline (Secondary has `borderWidth`). */
function isSecondaryButton(r: Awaited<ReturnType<typeof renderScreen>>, label: string): boolean {
  const target = r.all((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label)[0];
  if (target === undefined) throw new Error(`nothing labelled ${label}`);
  const style = target.props.style as { borderWidth?: number } | undefined;
  return style?.borderWidth !== undefined;
}

let h: Harness;
let model: StepModel;
afterEach(async () => {
  await h.cleanup();
});

describe('Plan setup: the conversational coach-draft sheet', () => {
  it('Draft plan stays in the sheet showing the headline, the rationale inline (no tap), and the two actions in the right roles — never jumps straight to Your plan', async () => {
    model = new StepModel([
      () =>
        toolCall(
          'plan_draft',
          draftArgs({
            sessions: 5,
            usedFactCodes: ['days'],
            reasons: [
              { section: 'split', line: 'Five sessions a week fits an upper/lower split without back-to-back heavy days.' },
              { section: 'mainLifts', line: 'Bench press and back squat stay as your main lifts.' },
            ],
          }),
        ),
    ]);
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
    // (Ben, 15 Dec) The rationale shows inline, under the headline, without needing to tap `Why?` (no such link here).
    expect(r.text()).not.toContain('Why?');
    expect(r.text()).toContain('Split');
    expect(r.text()).toContain('Five sessions a week fits an upper/lower split without back-to-back heavy days.');
    expect(r.text()).toContain('Main lifts');
    expect(r.text()).toContain('Bench press and back squat stay as your main lifts.');
    expect(r.text()).toContain('Use this plan');
    expect(r.text()).toContain('Ask for changes');
    // The change-list preview (planDraftChangeLines), tick/cross-free (no accept/reject per line, §5a point 1).
    expect(r.text()).toContain('Days: 4 → 5');
    // (button-role fix, 15 Dec) `Use this plan` is the committal action (filled Primary); `Ask for changes` is the
    // secondary, outline action.
    expect(isSecondaryButton(r, 'Use this plan')).toBe(false);
    expect(isSecondaryButton(r, 'Ask for changes')).toBe(true);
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
