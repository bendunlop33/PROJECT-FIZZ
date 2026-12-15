import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import { StepModel } from '../coach-model';
import { createHarness, setUpGym, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';

/**
 * (S4, plan-builder-onepage.md §8) Status line and coach-row disabled reasons, verified end to end: Offline and AI
 * off each show the exact copy (§5 copy table / §2 item 2) with the right icon, the coach row and the draft row both
 * carry the SAME reason as the status line, and every other control (rows, sheets, week redraw, Apply, Undo's nav
 * dispatch) keeps working with no network and no AI (rule 1). Stale is checked separately: the banner, `Refresh`,
 * and that it never doubles up with Offline / AI off (§2 item 2: "stale can sit above either").
 */

let h: Harness;
afterEach(async () => {
  await h.cleanup();
});

async function openOnePage(h: Harness, launched: Awaited<ReturnType<Harness['launch']>>): Promise<Rendered> {
  const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup' }, (t) => t.includes('Check your lifts') || t.includes('YOUR WEEK'));
  await r.layout();
  if (r.text().includes('Check your lifts')) {
    await r.press('Continue');
    await r.waitFor((t) => t.includes('YOUR WEEK'), 'the one page');
    await r.layout();
  }
  return r;
}

async function tapLabel(r: Rendered, label: string): Promise<void> {
  const n = r.all((x) => typeof x.props.onPress === 'function' && typeof x.props.accessibilityLabel === 'string' && x.props.accessibilityLabel.startsWith(label))[0];
  if (n === undefined) throw new Error(`nothing to tap labelled ${label}`);
  await act(async () => {
    await (n.props.onPress as (e: unknown) => unknown)({ nativeEvent: {} });
  });
}

describe('Plan builder S4: Offline', () => {
  it('exact copy and icon, both coach rows carry the same reason, every other control still works', async () => {
    const model = new StepModel([]);
    h = createHarness('2026-12-09T08:00:00.000Z', { coach: { model: () => model, connection: () => Promise.resolve({ status: 'offline', route: null, email: null, model: null }) } });
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await openOnePage(h, launched);

    // Exact status-line copy and icon (§2 item 2 / §5 copy table).
    expect(r.text()).toContain('Offline · Not reviewed');
    expect(r.text()).not.toContain('AI off');
    const statusIcon = r.all((n) => n.props.name === 'wifi.slash');
    expect(statusIcon.length).toBeGreaterThan(0);
    expect(r.all((n) => n.props.name === 'nosign')).toHaveLength(0);

    // Both the ask-coach row and the coach-draft row read the same reason as the status line.
    expect(r.text()).toContain('Ask coach · Offline');
    expect(r.text()).toContain('Let the coach draft this · Offline');
    const coachRow = r.all((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Ask coach · Offline'))[0];
    expect(coachRow?.props.accessibilityState).toMatchObject({ disabled: true });
    const draftRow = r.all((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Let the coach draft this · Offline'))[0];
    expect(draftRow?.props.accessibilityState).toMatchObject({ disabled: true });

    // No canned coach text anywhere (rule 1 / 6).
    expect(r.text()).not.toMatch(/Nothing changes unless you say so/i);

    // Rows, sheets, the week redraw and Apply plan all still work with the network off.
    await tapLabel(r, 'Days');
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

    const applyBtn = () => r.all((n) => n.props.accessibilityLabel === 'Apply plan')[0];
    expect(applyBtn()?.props.accessibilityState).toMatchObject({ disabled: false });
    await r.press('Apply plan');
    expect(r.nav.some((c) => c.method === 'dispatch')).toBe(true);

    expectHealthy(r);
    await r.unmount();
  });
});

describe('Plan builder S4: AI off', () => {
  it('exact copy and icon, both coach rows carry the same reason, every other control still works', async () => {
    h = createHarness('2026-12-09T08:00:00.000Z');
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await openOnePage(h, launched);

    expect(r.text()).toContain('AI off · Not reviewed');
    expect(r.text()).not.toContain('Offline · Not reviewed');
    const statusIcon = r.all((n) => n.props.name === 'nosign');
    expect(statusIcon.length).toBeGreaterThan(0);
    expect(r.all((n) => n.props.name === 'wifi.slash')).toHaveLength(0);

    expect(r.text()).toContain('Ask coach · AI off');
    expect(r.text()).toContain('Let the coach draft this · AI off');
    const coachRow = r.all((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Ask coach · AI off'))[0];
    expect(coachRow?.props.accessibilityState).toMatchObject({ disabled: true });
    const draftRow = r.all((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Let the coach draft this · AI off'))[0];
    expect(draftRow?.props.accessibilityState).toMatchObject({ disabled: true });

    expect(r.text()).not.toMatch(/Nothing changes unless you say so/i);

    await tapLabel(r, 'Days');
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

    const applyBtn = () => r.all((n) => n.props.accessibilityLabel === 'Apply plan')[0];
    expect(applyBtn()?.props.accessibilityState).toMatchObject({ disabled: false });
    await r.press('Apply plan');
    expect(r.nav.some((c) => c.method === 'dispatch')).toBe(true);

    expectHealthy(r);
    await r.unmount();
  });
});

describe('Plan builder S4: stale', () => {
  it('banner + Refresh, writes nothing, Refresh re-reads; never doubles with Offline', async () => {
    h = createHarness('2026-12-09T08:00:00.000Z', { coach: { model: () => new StepModel([]), connection: () => Promise.resolve({ status: 'offline', route: null, email: null, model: null }) } });
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const session = await s.planBuilder.open();
    if (session === null) throw new Error('no builder');
    const a = { ...session.answers, sessions: 4 as const, split: 'ul' as const, abs: 10 as const };
    const built = await s.planBuilder.save(session, a, null, h.ids());
    if (!built.ok) throw new Error(`not built: ${built.reason}`);
    const applied = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('not applied');

    const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup', params: { editPlanId: built.planId } }, (t) => t.includes('Edit plan') && t.includes('YOUR WEEK'));
    await r.layout();

    // Offline shows (coach offline above), no stale banner yet.
    expect(r.text()).toContain('Offline · Not reviewed');
    expect(r.text()).not.toContain('Out of date. Nothing changed.');

    // Create a pending change (abs 10 → 14) via the Goal sheet, without applying yet.
    await tapLabel(r, 'Goal');
    await r.waitFor((t) => t.includes('sets a week'), 'the Goal sheet');
    await r.layout();
    act(() => {
      const fourteen = r.all((n) => n.props.accessibilityLabel === '14')[0];
      (fourteen?.props.onPress as (() => void) | undefined)?.();
    });
    await r.press('Done');
    await r.waitFor((t) => t.includes('YOUR WEEK'), 'back on the one page with change lines');
    await r.layout();

    // Someone else (another device/session) writes the plan first, so this screen's session is now behind.
    const e2 = await s.planBuilder.open({ editPlanId: built.planId });
    if (e2?.running == null) throw new Error('not editing a running plan');
    const elsewhere = await s.planBuilder.applyEdit(e2, { ...e2.answers, abs: 6 as const }, new Set(), { kind: 'from', week: 1 }, h.ids());
    if (!elsewhere.ok) throw new Error(elsewhere.message);

    await r.press('Apply changes');
    await r.waitFor((t) => t.includes('Out of date. Nothing changed.'), 'the stale banner');
    await r.layout();

    // Exactly one stale banner, and it sits with (not duplicating) the Offline line; both shown once.
    expect(r.text().split('Out of date. Nothing changed.').length - 1).toBe(1);
    expect(r.text().split('Offline · Not reviewed').length - 1).toBe(1);
    const warningIcons = r.all((n) => n.props.name === 'exclamationmark.triangle');
    expect(warningIcons.length).toBeGreaterThan(0);

    // Nothing was written by the refused Apply.
    const afterFailed = await s.plans.overview();
    expect(afterFailed?.block?.planVersion).toBe(elsewhere.version);

    // Refresh re-reads; the stale banner clears.
    await r.press('Refresh');
    await r.waitFor((t) => !t.includes('Out of date. Nothing changed.'), 'refreshed');
    await r.layout();
    expect(r.text()).not.toContain('Out of date. Nothing changed.');

    expectHealthy(r);
    await r.unmount();
  });
});
