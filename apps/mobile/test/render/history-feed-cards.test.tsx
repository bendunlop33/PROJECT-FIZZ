import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { feedReviewOf, feedRecordsOf, type FeedItem } from '@fizz/domain';

import { HistoryScreen } from '../../src/screens/history/HistoryScreen';
import type { HistoryFeed } from '../../src/services/history-services';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen, type Rendered } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * (docs/design/progress-visuals-7dec.md §7) The feed's `record` and `review` cards, and the visible day sub-headers
 * above each day's cards. `services.history.feed` is wrapped so the test controls exactly which record and review
 * cards appear, alongside the real workout history `benWithHistory` seeds (real SQLite, offline) — the same shape
 * `reviewFeedInput` (app-services.ts) builds from the existing tracked-lift PR detector and the stored reviews.
 */
let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

/** Sorts a merged list of `FeedItem`s the same way `mergeFeed` does (newest first; same day by time, then key). */
function sortFeed(items: FeedItem[]): FeedItem[] {
  return [...items].sort((x, y) => (x.localDate !== y.localDate ? (x.localDate < y.localDate ? 1 : -1) : x.sortMs !== y.sortMs ? y.sortMs - x.sortMs : x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
}

async function seedFeedWithCards(h2: Harness, extra: { records?: FeedItem[]; reviews?: FeedItem[] }) {
  const ben = await benWithHistory(h2);
  const original = ben.s.history.feed.bind(ben.s.history);
  (ben.s.history as { feed: typeof ben.s.history.feed }).feed = async (req: { from?: string }): Promise<HistoryFeed> => {
    const base = await original(req);
    return { ...base, items: sortFeed([...base.items, ...(extra.records ?? []), ...(extra.reviews ?? [])]) };
  };
  return ben;
}

/** The gold trophies on screen (`BestLine`). */
const trophies = (r: Rendered): number => r.all((n) => n.props.name === 'trophy' && n.type.includes('Symbol')).length;

describe('History feed: record cards (pill-everywhere unify: trophy pill, no collapsing)', () => {
  it('one `New best` from the existing tracked-lift detector shows as a trophy pill, no "best so far" text; an untracked lift never appears', async () => {
    const [record] = feedRecordsOf([
      { sessionId: 'sx', exerciseId: 'bench-press', localDate: '2026-10-17', sortMs: Date.parse('2026-10-17T08:00:00.000Z') - 1, name: 'Bench press', set: '82.5 kg × 8', accessibilityLabel: 'New best: Bench press, 82.5 kg for 8 reps' },
    ]);
    if (record === undefined) throw new Error('no record item');
    const ben = await seedFeedWithCards(h, { records: [record] });
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Bench press') && t.includes('82.5'), 'the record pill');
    // Pill everywhere (Ben's decision): trophy + exercise + result, never "best so far" text (the trophy carries it).
    // (build-22dec) The thin gold trophy, never the emoji.
    expect(trophies(r)).toBe(1);
    expect(r.text()).not.toContain('🏆');
    expect(r.text()).not.toContain('best so far');
    // The scope decision (Ben, 7 Dec): only the tracked-lift detector's own claims ever reach the feed. No
    // second, broader detector is wired in, so an exercise it didn't claim (here, Incline dumbbell press, logged
    // in the same history) never gets its own trophy pill (it may still appear in a workout's exercise list).
    expect(r.text()).not.toContain('Incline dumbbell press · ');
    expectHealthy(r);
    await r.unmount();
  });

  it('several records in the same workout show as separate stacked pills, never collapsed into "N records"', async () => {
    const records = feedRecordsOf([
      { sessionId: 'sx', exerciseId: 'bench-press', localDate: '2026-10-17', sortMs: 1, name: 'Bench press', set: '82.5 kg × 8', accessibilityLabel: 'a' },
      { sessionId: 'sx', exerciseId: 'back-squat', localDate: '2026-10-17', sortMs: 1, name: 'Back squat', set: '105 kg × 5', accessibilityLabel: 'b' },
    ]);
    const ben = await seedFeedWithCards(h, { records });
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('82.5') && t.includes('105'), 'both pills, already visible (never collapsed)');
    expect(r.text()).not.toContain('2 records');
    expect(r.text()).not.toContain('best so far');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('History feed: record pills attach to their workout (pill-everywhere unify)', () => {
  it('a PR pill sits directly under its own workout row, and several PRs in one workout stack as separate pills', async () => {
    const ben = await benWithHistory(h);
    const real = await ben.s.history.feed({});
    const workout = real.items.find((i) => i.kind === 'workout');
    if (workout === undefined) throw new Error('no real workout to attach a record to');
    const records = feedRecordsOf([
      { sessionId: workout.sessionId, exerciseId: 'bench-press', localDate: workout.localDate, sortMs: workout.sortMs, name: 'Bench press', set: '82.5 kg × 8', accessibilityLabel: 'a' },
      { sessionId: workout.sessionId, exerciseId: 'back-squat', localDate: workout.localDate, sortMs: workout.sortMs, name: 'Back squat', set: '105 kg × 5', accessibilityLabel: 'b' },
    ]);
    const original = ben.s.history.feed.bind(ben.s.history);
    (ben.s.history as { feed: typeof ben.s.history.feed }).feed = async (req: { from?: string }) => {
      const base = await original(req);
      return { ...base, items: sortFeed([...base.items, ...records]) };
    };
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('82.5') && t.includes('105'), 'both pills attached');
    const text = r.text();
    // Attached directly under the workout's own row (Today's Recent pattern): both pills follow the workout's
    // title text, never collapsed into one card.
    const titleAt = text.indexOf(workout.title);
    const pill1At = text.indexOf('Bench press · 82.5');
    const pill2At = text.indexOf('Back squat · 105');
    expect(titleAt).toBeGreaterThanOrEqual(0);
    expect(pill1At).toBeGreaterThan(titleAt);
    expect(pill2At).toBeGreaterThan(titleAt);
    expect(trophies(r)).toBe(2);
    expect(text).not.toContain('2 records');
    expectHealthy(r);
    await r.unmount();
  });
});

describe('History feed: review cards', () => {
  it('a weekly review card shows the real stored coach text when present', async () => {
    const review = feedReviewOf({ reviewId: 'weekly-1', reviewKind: 'weekly', localDate: '2026-10-18', sortMs: Date.parse('2026-10-18T18:00:00.000Z'), title: 'Week review', detail: 'Solid week: bench up, back missed a day.' });
    const ben = await seedFeedWithCards(h, { reviews: [review] });
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Week review'), 'the weekly review card');
    expect(r.text()).toContain('Solid week: bench up, back missed a day.');
    expectHealthy(r);
    await r.unmount();
  });

  it('a block review card shows the honest factual fallback (stage 1 has no coach text for blocks)', async () => {
    const review = feedReviewOf({ reviewId: 'block-1', reviewKind: 'block', localDate: '2026-10-16', sortMs: Date.parse('2026-10-16T18:00:00.000Z'), title: 'Block 2 review', detail: '6 weeks, 22 sessions.' });
    const ben = await seedFeedWithCards(h, { reviews: [review] });
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Block 2 review'), 'the block review card');
    expect(r.text()).toContain('6 weeks, 22 sessions.');
    expectHealthy(r);
    await r.unmount();
  });

  it('review cards are their own feed entry, never nested inside a workout row', async () => {
    const review = feedReviewOf({ reviewId: 'weekly-2', reviewKind: 'weekly', localDate: '2026-10-18', sortMs: Date.parse('2026-10-18T18:00:00.000Z'), title: 'Week review', detail: '4 of 6 sessions, 2 muscles below range.' });
    const ben = await seedFeedWithCards(h, { reviews: [review] });
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Week review'), 'the review card');
    // A separate `Row`, not folded into any workout's title or detail line (the title text alone, standing on its
    // own, is proof: a workout title never reads "Week review").
    const titles = r.all((n) => n.type === 'Text');
    const standalone = titles.some((n) => n.children.filter((c): c is string => typeof c === 'string').join('') === 'Week review');
    expect(standalone).toBe(true);
    expectHealthy(r);
    await r.unmount();
  });

  it('a long review detail wraps in full: no numberOfLines cap on the new cards', async () => {
    const long = 'Solid week overall: bench and squat both moved up, back missed a day, biceps stayed a little below range for the second week running, and the deload after this one is still on track as planned.';
    const review = feedReviewOf({ reviewId: 'weekly-3', reviewKind: 'weekly', localDate: '2026-10-18', sortMs: Date.parse('2026-10-18T18:00:00.000Z'), title: 'Week review', detail: long });
    const ben = await seedFeedWithCards(h, { reviews: [review] });
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Week review'), 'the review card');
    expect(r.text()).toContain(long);
    const rows = r.all((n) => n.type === 'Text' && n.children.filter((c): c is string => typeof c === 'string').join('') === long);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.props.numberOfLines).toBeUndefined();
    expectHealthy(r);
    await r.unmount();
  });
});

describe('History feed: date headers', () => {
  it('a visible day sub-header sits above each day\'s cards, under the week header', async () => {
    const ben = await benWithHistory(h);
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Bench press, Incline dumbbell press'), 'history rows');
    const text = r.text();
    // A week header (`Last week`, or a date range) with a day sub-label (`Sat 17 Oct`-style) beneath it,
    // distinct from both the week header and the workout row's own title.
    expect(/Last week|\u2013/u.test(text)).toBe(true);
    expect(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}\u00a0?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/u.test(text)).toBe(true);
    expectHealthy(r);
    await r.unmount();
  });
});
