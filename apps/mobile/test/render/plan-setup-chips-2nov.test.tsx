import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * (Ben, 2 Nov, screenshot of Plan setup › Gym goals: "This page formatting is broken. I don't think we need ticks
 * either.") Rendered over real SQLite: no chip shows a tick, selection is VoiceOver's `selected`, every answer chip's
 * label is one line (`numberOfLines={1}`), the ✦ is its own small inline glyph (not in the label, never stacked),
 * the four-chip groups are a 2 × 2 grid at phone width, and the table's value headers stay on one line.
 *
 * (S2, 9 Dec) Gym goals and Your plan are gone for a new plan: Effort / Main focus moved into the one page's Goal
 * sheet, Plan length / What to expect into its Block sheet. The checks are the same, just reached through the sheets.
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

/** Tap the row (or sheet control) whose accessibility label starts with `label`. */
async function tap(r: Rendered, label: string): Promise<void> {
  const n = r.all((x) => typeof x.props.onPress === 'function' && typeof x.props.accessibilityLabel === 'string' && x.props.accessibilityLabel.startsWith(label))[0];
  if (n === undefined) throw new Error(`nothing to tap labelled ${label}`);
  const onPress = n.props.onPress as (e: unknown) => unknown;
  await act(async () => {
    await onPress({ nativeEvent: {} });
  });
}

describe('Plan setup chips (2 Nov)', () => {
  it('Check your lifts, the Goal sheet and the Block sheet: no ticks, one-line labels, inline ✦, 2 × 2 grids, one-line table headers', async () => {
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
      await r.waitFor((t) => t.includes('Goal') && t.includes('Days'), 'the one page');
      await r.layout();
    }

    // Goal and Block are sheets off the one page now, not their own pages.
    await tap(r, 'Goal');
    await r.waitFor((t) => t.includes('Effort') && t.includes('Main focus'), 'the Goal sheet');
    await r.layout();

    // No ticks anywhere on the page.
    expect(r.all((n) => n.props.name === 'checkmark')).toHaveLength(0);
    expect(r.text()).not.toContain('✓');

    // The answer chips: buttons with a selected state.
    const chips = () => r.all((n) => n.props.accessibilityRole === 'button' && typeof n.props.accessibilityState === 'object' && n.props.accessibilityState !== null && 'selected' in n.props.accessibilityState && typeof n.props.onPress === 'function');
    const labelled = (re: RegExp) => chips().filter((c) => re.test(String(c.props.accessibilityLabel)));
    for (const name of [/^Standard, suggested$/, /^Strength$/, /^Balanced, suggested$/, /^No$/]) expect(labelled(name), String(name)).toHaveLength(1);

    for (const re of [/^Strength$/, /^Balanced/, /^Standard/]) {
      const c = labelled(re)[0];
      if (c === undefined) throw new Error(String(re));
      // The label is one Text, one line; the ✦ is a separate glyph before it.
      const label = c.queryAll((x) => x.props.numberOfLines === 1 && typeof x.props.children === 'string' && x.props.children !== '✦');
      expect(label.map((x) => x.props.children as string), String(re)).toEqual([String(c.props.accessibilityLabel).replace(', suggested', '')]);
      expect(label[0]?.props.adjustsFontSizeToFit).toBe(true);
      const mark = c.queryAll((x) => x.props.children === '✦');
      expect(mark.length > 0, String(re)).toBe(/suggested/.test(String(c.props.accessibilityLabel)));
    }

    // (9 Dec, Ben: "I thought we made these buttons smaller and designed more in keeping with the app") Effort fits
    // on one line (Maintain/Standard/Push): content-sized, like Profile's plain chip rows, not stretched to fill
    // the row. Main focus needs two rows (2 × 2): those chips are stretched to even columns so no label wraps
    // mid-word, same as before.
    const growOf = (re: RegExp): boolean | null => {
      const c = labelled(re)[0];
      const wrap = c?.parent ?? null;
      const style = wrap?.props.style as unknown[] | undefined;
      if (style === undefined) return null;
      return style[0] !== null && style[0] !== undefined;
    };
    expect(growOf(/^Standard, suggested$/)).toBe(false);
    expect(growOf(/^Strength$/)).toBe(true);
    expect(growOf(/^Balanced, suggested$/)).toBe(true);

    // At phone width (393 pt) the three/four-chip groups wrap sensibly: Strength and Muscle share a row.
    const rowOf = (re: RegExp) => {
      const c = labelled(re)[0];
      let p = c?.parent ?? null;
      while (p !== null && (p.props.style as { flexDirection?: string } | undefined)?.flexDirection !== 'row') p = p.parent;
      return p;
    };
    expect(rowOf(/^Strength$/)).toBe(rowOf(/^Muscle$/));
    expect(rowOf(/^Balanced/)).not.toBe(rowOf(/^Strength$/));
    // Effort keeps three across.
    expect(rowOf(/^Maintain$/)).toBe(rowOf(/^Push$/));

    // Done closes the Goal sheet, back on the one page; Block holds Plan length and What to expect.
    await r.press('Done');
    await r.waitFor((t) => t.includes('Goal') && t.includes('Block'), 'back on the one page');
    await r.layout();
    await tap(r, 'Block');
    await r.waitFor((t) => t.includes('Plan length'), 'the Block sheet');
    await r.layout();

    for (const name of [/^4 weeks$/, /^6 weeks, suggested$/]) expect(labelled(name), String(name)).toHaveLength(1);
    expect(labelled(/^6 weeks/)[0]?.props.accessibilityState).toMatchObject({ selected: true });
    expect(labelled(/^4 weeks$/)[0]?.props.accessibilityState).toMatchObject({ selected: false });
    expect(rowOf(/^4 weeks$/)).toBe(rowOf(/^6 weeks/));
    expect(rowOf(/^8 weeks$/)).not.toBe(rowOf(/^4 weeks$/));

    // What to expect: `Week 6 (est.)` is one line.
    {
      expect(r.text()).toContain('What to expect');
      const head = r.all((n) => n.props.numberOfLines === 1 && typeof n.props.children === 'string' && /^Week \d+ \(est\.\)$/.test(n.props.children));
      expect(head.length).toBeGreaterThan(0);
    }
    expectHealthy(r);
    await r.unmount();
  });
});
