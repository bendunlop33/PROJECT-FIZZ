import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LibraryScreen } from '../../src/screens/library/LibraryScreen';
import { ProfileScreen } from '../../src/screens/profile/ProfileScreen';
import { StyleSheet } from 'react-native';
import { INSETS } from './stubs/native';
import { ProgressScreen } from '../../src/screens/progress/ProgressScreen';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen } from './render-screen';
import { benWithHistory, harness, withPlan } from './seed';

/**
 * Progress (Lifts, Training month, Body), Library › Plan and Profile rendered over real SQLite with two weeks of
 * history and a plan in use (ADR 0037). Each tab of Progress reads only while it shows, so each switch is a
 * loading → loaded transition of its own.
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

describe('Progress', () => {
  it('Lifts, then Training (this month), then Body', async () => {
    const ben = await benWithHistory(h);
    const r = await renderScreen(h, ben.launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Bench press') && t.includes('est. max'));
    expectHealthy(r);
    // (Ben, 30 Nov) No navigation header here: the root pads the status bar / Dynamic Island, the scroll content isn't padded again.
    const root = r.all((n) => n.props.testID === 'progress-root')[0];
    const scroll = r.all((n) => n.props.testID === 'progress-scroll')[0];
    expect((StyleSheet.flatten(root?.props.style as never) as { paddingTop?: number }).paddingTop).toBe(INSETS.top);
    expect(scroll?.props.contentInsetAdjustmentBehavior).toBe('never');
    await r.press('Training');
    await r.waitFor((t) => t.includes('October workouts') && t.includes('Muscles · sets'), 'Training this month');
    await r.layout();
    // The chart drew through its (Skia) canvas once laid out, not the no-Skia fallback.
    expect(r.all((n) => n.type === 'Canvas').length).toBeGreaterThan(0);
    await r.press('Body');
    await r.waitFor((t) => t.toLowerCase().includes('bodyweight'), 'Body');
    await r.layout();
    expect(r.errors).toEqual([]);
    await r.unmount();
  });
});

describe('Library › Plan', () => {
  it('the plan in use: this week’s days with the next one', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    // (Ben, 2 Nov: one plan screen) A builder plan's title is its focus and length.
    const r = await renderScreen(h, ben.launched, LibraryScreen, { name: 'LibraryHome' }, (t) => t.includes(' · 6 weeks') && t.includes('Next'));
    expect(r.text()).toContain('Edit plan');
    expect(r.text()).toContain('days / week');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('Profile', () => {
  it('the gym, the plan’s split and the honest unavailable states', async () => {
    const ben = await benWithHistory(h);
    await withPlan(h, ben);
    const r = await renderScreen(h, ben.launched, ProfileScreen, { name: 'ProfileHome' }, (t) => t.includes('Main Gym') && t.includes('Set by your plan'));
    expect(r.text()).toContain('Not connected');
    expectHealthy(r);
    await r.unmount();
  });
});
