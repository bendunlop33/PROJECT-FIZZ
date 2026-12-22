import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import type { Harness } from '../harness';
import { tapStarting } from './plan-setup-actions';
import { expectHealthy, renderScreen } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * (Ben, 2 Nov, screenshot of Plan setup: "This page formatting is broken. I don't think we need ticks either.")
 * Rendered over real SQLite: selection is VoiceOver's `selected`, every label is one line, chips that need several rows
 * share even columns, and the table's value headers stay on one line. (Build-22dec) Focus and Effort are segmented
 * controls on the page; the chips left are in the Priorities and Exercise choices sheets.
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

describe('Plan setup chips (2 Nov)', () => {
  it('Check your lifts, the answers, Priorities and What to expect: no ticks on chips, one-line labels, ✦ on the suggestion, one-line table headers', async () => {
    const ben = await benWithHistory(h);
    const r = await renderScreen(h, ben.launched, PlanSetupScreen, { name: 'PlanSetup' }, (t) => t.includes('Plan') || t.includes('Check your lifts'));
    await r.layout();

    {
      // Ben has history: setup opens on Check your lifts first.
      expect(r.text()).toContain('Check your lifts');
      // `1RM est. (kg)`: the value header is one line.
      const head = r.all((n) => n.props.numberOfLines === 1 && typeof n.props.children === 'string' && /^1RM est\./.test(n.props.children));
      expect(head.length).toBeGreaterThan(0);
      await r.press('Continue');
      await r.waitFor((t) => t.includes('Focus') && t.includes('Days a week'), 'the answers');
      await r.layout();
    }

    // Focus and Effort: one control each, the chosen one read as selected, every label one line.
    const tabs = (group: string) => r.all((n) => n.props.accessibilityRole === 'tab' && String(n.props.accessibilityLabel).startsWith(`${group}, `));
    expect(tabs('Focus').map((n) => String(n.props.accessibilityLabel).split(', ')[1])).toEqual(['Strength', 'Muscle', 'Balanced', 'Fitness']);
    expect(tabs('Effort').map((n) => String(n.props.accessibilityLabel).split(', ')[1])).toEqual(['Maintain', 'Standard', 'Push']);
    for (const t of [...tabs('Focus'), ...tabs('Effort')]) expect(t.queryAll((x) => x.props.numberOfLines === 1).length).toBeGreaterThan(0);
    // The suggested answer is named only while another one is chosen.
    expect(r.text()).not.toContain('✦ Strength');
    await tapStarting(r, 'Focus, Strength');
    expect(tabs('Focus')[0]?.props.accessibilityState).toMatchObject({ selected: true });
    expect(r.text()).toContain('✦ Balanced');
    await tapStarting(r, 'Focus, Balanced');
    expect(r.text()).not.toContain('✦ Balanced');

    // The chips left (Priorities, Exercise choices): no ticks, one-line labels, even columns when they need rows.
    await tapStarting(r, 'Priorities');
    await r.waitFor((t) => t.includes('Specific'), 'the Priorities sheet');
    await r.layout();
    expect(r.all((n) => n.props.name === 'checkmark')).toHaveLength(0);
    const chips = () => r.all((n) => n.props.accessibilityRole === 'button' && typeof n.props.accessibilityState === 'object' && n.props.accessibilityState !== null && 'selected' in n.props.accessibilityState && typeof n.props.onPress === 'function');
    const labelled = (name: string) => chips().filter((c) => c.props.accessibilityLabel === name)[0];
    const rowOf = (name: string) => {
      let p = labelled(name)?.parent ?? null;
      while (p !== null && (p.props.style as { flexDirection?: string } | undefined)?.flexDirection !== 'row') p = p.parent;
      return p;
    };
    for (const g of ['Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core']) {
      const label = labelled(g)?.queryAll((x) => x.props.numberOfLines === 1 && typeof x.props.children === 'string');
      expect(label?.map((x) => x.props.children as string), g).toEqual([g]);
    }
    expect(rowOf('Chest')).toBe(rowOf('Back'));
    expect(rowOf('Legs')).not.toBe(rowOf('Chest'));
    await tapStarting(r, 'Back');
    expect(labelled('Back')?.props.accessibilityState).toMatchObject({ selected: true });
    await r.press('Done');
    await r.waitFor((t) => !t.includes('Specific'), 'back on the answers');
    expect(r.text()).toContain('Priorities|Back');

    // What to expect: `Week 6 (est.)` is one line.
    await tapStarting(r, 'What to expect');
    await r.waitFor((t) => t.includes('What to expect in 6 weeks'), 'What to expect');
    await r.layout();
    const head = r.all((n) => n.props.numberOfLines === 1 && typeof n.props.children === 'string' && /^Week \d+ \(est\.\)$/.test(n.props.children));
    expect(head.length).toBeGreaterThan(0);
    expectHealthy(r);
    await r.unmount();
  });
});
