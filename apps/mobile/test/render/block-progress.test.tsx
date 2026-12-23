import { afterEach, describe, expect, it } from 'vitest';

import { BlockScreen, BlocksScreen, LiftBlockScreen } from '../../src/screens/progress/BlockScreens';
import { BlockReviewScreen } from '../../src/screens/progress/TrainingReviewScreen';
import { ProgressScreen } from '../../src/screens/progress/ProgressScreen';
import { LibraryScreen } from '../../src/screens/library/LibraryScreen';
import { benWithBlocks, type BlockBen } from '../block-seed';
import type { Harness } from '../harness';
import { benWithHistory, harness, withPlan } from './seed';
import { expectHealthy, renderScreen } from './render-screen';

/**
 * (Ben, 31 Oct; docs/design/block-progress.md) Block progress rendered over real SQLite (ADR 0037): Progress › Lifts'
 * `This block` list, a lift's block detail and the Blocks screen; a row tap navigates; no React warning on the way
 * (no hook after an early return).
 */

let ben: BlockBen | null = null;

type Rendered = Awaited<ReturnType<typeof renderScreen>>;
/** The `Block | Overall` strip's tab, selected or not. */
/** The shared period bar is on screen (its `‹` step). */
const periodBar = (r: Rendered) => r.all((n) => n.props.accessibilityLabel === 'Previous period').length > 0;
let solo: Harness | null = null;
afterEach(async () => {
  await ben?.h.cleanup();
  ben = null;
  await solo?.cleanup();
  solo = null;
});

describe('block progress screens', () => {
  it('(22 Dec) Progress opens on This block: one line a lift, no charts, the Coach review under them; Ask in the header', async () => {
    ben = await benWithBlocks();
    const r = await renderScreen(ben.h, ben.launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('This block') && t.includes('Coach review'));
    const text = r.text();
    for (const w of ['All workouts', 'Ask', 'Bench press', '−11%', 'All exercises', 'Est. max since week 1', 'Earlier']) expect(text).toContain(w);
    // No strip, week bars, stalled marker or arrows on the block's list.
    for (const w of ['Overall', 'Wk 2', 'Stalled', 'All blocks ›']) expect(text).not.toContain(w);
    expect(periodBar(r)).toBe(false);
    const row = r.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Bench press'))[0];
    (row?.props.onPress as () => void)();
    expect(JSON.stringify(r.nav)).toContain('ProgressLiftBlock');
    await r.press('Ask');
    expect(JSON.stringify(r.nav)).toContain('"kind":"progress"');
    // Earlier blocks: the last choice of the period control.
    await r.press('This block');
    for (const w of ['Week', 'Month', '3 months', '6 months', '1 year', 'Earlier blocks']) expect(r.text()).toContain(w);
    await r.press('Earlier blocks');
    expect(JSON.stringify(r.nav)).toContain('ProgressBlocks');
    expectHealthy(r);
    await r.unmount();
  });

  it('Month: the same list over the month with Compare, the same on every tab; the review does not change', async () => {
    ben = await benWithBlocks();
    const r = await renderScreen(ben.h, ben.launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('This block') && t.includes('Coach review'));
    const review = (t: string) => t.slice(t.indexOf('Coach review'));
    const before = review(r.text());
    await r.press('This block');
    await r.press('Month');
    await r.waitFor((t) => t.includes('Compare') && t.includes('October 2026'), 'the month');
    expect(periodBar(r)).toBe(true);
    expect(review(r.text())).toBe(before);
    await r.press('Training');
    await r.waitFor((t) => t.includes('October workouts'), 'Training');
    expect(periodBar(r)).toBe(true);
    await r.press('Month');
    await r.press('This block');
    await r.waitFor((t) => t.includes('Week 4 of 6'), 'Training over the block');
    expect(periodBar(r)).toBe(false);
    expect(r.errors).toEqual([]);
    await r.unmount();
  });

  it('a past block opens the same view; a row tap opens the lift’s block detail', async () => {
    ben = await benWithBlocks();
    const key = (await ben.s.blockProgress.blocks())?.rows[1]?.key ?? '';
    const r = await renderScreen(ben.h, ben.launched, BlockScreen, { name: 'ProgressBlock', params: { blockKey: key } }, (t) => t.includes('Block 2 · Muscle'));
    expect(r.text()).toContain('7 Sep – 4 Oct');
    expect(r.text()).toContain('65 × 8');
    expect(r.text()).not.toContain('All blocks ›');
    const row = r.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.includes('60×8 to 65×8 kg'))[0];
    if (row === undefined) throw new Error('no row');
    const onPress = row.props.onPress as () => void;
    onPress();
    expect(JSON.stringify(r.nav)).toContain('ProgressLiftBlock');
    expectHealthy(r);
    await r.unmount();
  });

  it('a lift’s block detail: its change, its line, the weekly chart, Week · Top set · Sets · Est. 1RM with est.', async () => {
    ben = await benWithBlocks();
    const mainId = ben.plans[2]?.mainId ?? '';
    const r = await renderScreen(ben.h, ben.launched, LiftBlockScreen, { name: 'ProgressLiftBlock', params: { blockKey: null, exerciseId: mainId, name: 'Bench press' } }, (t) => t.includes('−11%'));
    const text = r.text();
    for (const w of ['−11%', '70×6 → 70×2 kg', 'W1', 'W3', 'Week', 'Top set', 'Sets', 'Est. 1RM', '70×2 kg', ' est.']) expect(text).toContain(w);
    // (Decision 1) The main lift's Next week: the rule's reset as one line, Why? / Skip / Apply; Apply then Undo.
    for (const w of ['Next week', 'Top 70×6 → 65×3–6 kg · back-off 65', 'Why?', 'Skip', 'Apply']) expect(text).toContain(w);
    await r.press('Apply');
    await r.waitFor((t) => t.includes('Undo') && !t.includes('Apply'), 'Undo after Apply');
    await r.press('Undo');
    await r.waitFor((t) => t.includes('Apply'), 'Apply back after Undo');
    expectHealthy(r);
    await r.unmount();
  });

  it('Blocks: every block with Now on the current, Earlier blocks’ sessions, and the comparison table', async () => {
    ben = await benWithBlocks();
    const key = (await ben.s.blockProgress.blocks())?.rows[1]?.key ?? '';
    const r = await renderScreen(ben.h, ben.launched, BlocksScreen, { name: 'ProgressBlocks' }, (t) => t.includes('Block 1 · Strength'));
    const text = r.text();
    for (const w of ['Block 3 · Muscle', 'Now', 'Block 2 · Muscle', '4 of 12 sessions', 'Block 1 · Strength', 'by block', 'Block', 'Start', 'End', 'Change']) expect(text).toContain(w);
    const row = r.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Block 2 · Muscle'))[0];
    if (row === undefined) throw new Error('no Block 2 row');
    // (8 Dec) A past block's row opens its own review directly: the way back to a skipped change once it's finished.
    (row.props.onPress as () => void)();
    expect(JSON.stringify(r.nav)).toContain('BlockReview');
    expect(JSON.stringify(r.nav)).toContain(key);
    // The comparison shows best sets, or Est. 1RM labelled est. when rep ranges differ.
    expect(text).toMatch(/×\d+ kg|est\./);
    expectHealthy(r);
    await r.unmount();
  });

  it('(22 Dec) an earlier block opens its Coach review from All blocks, with nothing left to start', async () => {
    ben = await benWithBlocks();
    const key = (await ben.s.blockProgress.blocks())?.rows[1]?.key ?? '';
    // Ben skips the finished block's next-block proposal, then starts the next block by some other route (the
    // builder directly), so this block is no longer `waiting` when he comes back to it.
    const skipped = await ben.s.blockReview.skipNext({ blockKey: key }, 'op-skip-8dec');
    expect(skipped.ok && skipped.recap.next?.status).toBe('skipped');

    // Away: the Blocks list, reached from Progress › All blocks.
    const list = await renderScreen(ben.h, ben.launched, BlocksScreen, { name: 'ProgressBlocks' }, (t) => t.includes('Block 2 · Muscle'));
    const row = list.all((n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Block 2 · Muscle'))[0];
    if (row === undefined) throw new Error('no Block 2 row');
    (row.props.onPress as () => void)();
    const open = list.nav.find((c) => JSON.stringify(c).includes('BlockReview'));
    expect(open).toBeDefined();
    await list.unmount();

    // Back: the block's own review, opened the same way the row would (`openBlockReview({ blockKey })`).
    const r = await renderScreen(ben.h, ben.launched, BlockReviewScreen, { name: 'BlockReview', params: { blockKey: key } }, (t) => t.includes('Coach review,'));
    // Long over, with no review of its own: its figures and how it felt; nothing to start.
    expect(r.text()).toContain('How did it feel?');
    expect(r.text()).not.toContain('Start next block');
    expectHealthy(r);
    await r.unmount();
  });

  it('no plan: opens on the month, with no This block; a first plan: This block, no Earlier blocks', async () => {
    solo = harness();
    const b = await benWithHistory(solo);
    let r = await renderScreen(solo, b.launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Bench press') && t.includes('Compare'));
    expect(periodBar(r)).toBe(true);
    await r.press('Month');
    expect(r.text()).toContain('3 months');
    expect(r.text()).not.toContain('This block');
    expect(r.text()).not.toContain('Earlier blocks');
    expectHealthy(r);
    await r.unmount();

    await withPlan(solo, b);
    r = await renderScreen(solo, b.launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('This block'));
    expect(periodBar(r)).toBe(false);
    await r.press('This block');
    expect(r.text()).not.toContain('Earlier blocks');
    await r.unmount();
  });

  it('Library › Plan: All blocks › by Previous once a block has finished', async () => {
    ben = await benWithBlocks();
    const r = await renderScreen(ben.h, ben.launched, LibraryScreen, { name: 'LibraryHome' }, (t) => t.includes('All blocks ›'));
    expect(r.text()).not.toContain('|Blocks ›');
    await r.press('All blocks ›');
    expect(JSON.stringify(r.nav)).toContain('ProgressBlocks');
    expectHealthy(r);
    await r.unmount();
  });
});
