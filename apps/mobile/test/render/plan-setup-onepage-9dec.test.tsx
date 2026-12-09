import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import { setUpGym, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { harness } from './seed';

/**
 * (S2, plan-builder-onepage.md) The one-page new-plan screen replaces Gym goals / Your week / Your plan: five answer
 * rows, the built week, and `Apply plan`. (Ben, 9 Dec) "Let the coach draft this ›" moved from the top of the flow
 * to a row at the end, beside `✦ Ask coach`, and is never shown at the top any more.
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

async function tap(r: Rendered, label: string): Promise<void> {
  const n = r.all((x) => typeof x.props.onPress === 'function' && typeof x.props.accessibilityLabel === 'string' && x.props.accessibilityLabel.startsWith(label))[0];
  if (n === undefined) throw new Error(`nothing to tap labelled ${label}`);
  const onPress = n.props.onPress as (e: unknown) => unknown;
  await act(async () => {
    await onPress({ nativeEvent: {} });
  });
}

describe('Plan setup: the one page (new plan, S2)', () => {
  it('no step counter, no top draft row; five rows, the week, Apply plan disabled until something is built, AI off disables the coach rows only', async () => {
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup' }, (t) => t.includes('Check your lifts') || t.includes('YOUR WEEK'));
    await r.layout();
    if (r.text().includes('Check your lifts')) {
      await r.press('Continue');
      await r.waitFor((t) => t.includes('YOUR WEEK'), 'the one page');
      await r.layout();
    }

    // Five rows (no Lifts: fresh profile, nothing to check yet) plus the week; no `Build plan`, no step counter text.
    for (const row of ['Goal', 'Days', 'Length', 'Block', 'Preferences']) expect(r.text()).toContain(row);
    expect(r.text()).toContain('YOUR WEEK');
    expect(r.text()).not.toContain('Build plan');
    expect(r.text()).not.toContain('Gym goals');

    // AI off by default (no coach configured): both rows show their reason; nothing else is disabled.
    expect(r.text()).toContain('Ask coach · AI off');
    expect(r.text()).toContain('Let the coach draft this');
    // The draft row sits after the answer rows (end of the page), never before them (Ben, 9 Dec).
    const order = r.text();
    expect(order.indexOf('Preferences')).toBeLessThan(order.indexOf('Let the coach draft this'));

    // Apply plan is disabled until a sheet's Done has built a draft (rule 1: still works fully with AI off).
    const applyBtn = () => r.all((n) => typeof n.props.children === 'string' && n.props.children === 'Apply plan')[0];
    expect(applyBtn()?.parent?.props.accessibilityState).toMatchObject({ disabled: true });

    await tap(r, 'Days');
    await r.waitFor((t) => t.includes('Sessions a week'), 'the Days sheet');
    await r.layout();
    act(() => {
      const five = r.all((n) => n.props.accessibilityLabel === '5')[0];
      (five?.props.onPress as (() => void) | undefined)?.();
    });
    await r.press('Done');
    await r.waitFor((t) => t.includes('YOUR WEEK'), 'back on the one page, rebuilt');
    await r.layout();

    expect(r.text()).toContain('5 days');
    expectHealthy(r);
    await r.unmount();
  });
});
