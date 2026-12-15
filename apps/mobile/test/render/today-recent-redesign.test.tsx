import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { feedReviewOf, feedRecordsOf, type FeedItem } from '@fizz/domain';

import { TodayScreen } from '../../src/screens/TodayScreen';
import type { TodaySessionData } from '../../src/services/today-session';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * (progress-visuals-7dec §8, Today's Recent redesign) Date grouping (reusing History's `groupFeedByDay`), no hard
 * cap (scrollable), a PR pill under its workout (never a separate "N records" cluster), and a review as its own
 * softer row between date groups.
 */
let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

function sortFeed(items: FeedItem[]): FeedItem[] {
  return [...items].sort((x, y) => (x.localDate !== y.localDate ? (x.localDate < y.localDate ? 1 : -1) : x.sortMs !== y.sortMs ? y.sortMs - x.sortMs : x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
}

/** `benWithHistory` seeds workouts logged on earlier days; splice in a PR and a review the same way the
 * History feed-cards render test splices into `history.feed`, so Today's Recent is exercised end to end. */
async function seedTodayWithCards(h2: Harness, extra: { records?: FeedItem[]; reviews?: FeedItem[] }) {
  const ben = await benWithHistory(h2);
  const original = ben.s.todaySession.load.bind(ben.s.todaySession);
  (ben.s.todaySession as { load: typeof ben.s.todaySession.load }).load = async (): Promise<TodaySessionData | null> => {
    const base = await original();
    if (base === null) return base;
    return { ...base, recent: sortFeed([...base.recent, ...(extra.records ?? []), ...(extra.reviews ?? [])]) };
  };
  return ben;
}

describe("Today's Recent redesign: date headers, no cap", () => {
  it('shows a distinct date header for each day with something logged, not capped to a handful of rows', async () => {
    const ben = await benWithHistory(h);
    const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Recent'));
    await r.waitFor((t) => t.includes('Full body'), 'recent rows');
    const text = r.text();
    // `benWithHistory` logs four workouts on four distinct days 12, 9, 5 and 2 days back: every one of their date
    // headers should be visible (the old cap stopped at three rows total, well short of this).
    const dateHeaders = text.match(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}\u00a0?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/gu) ?? [];
    expect(new Set(dateHeaders).size).toBeGreaterThanOrEqual(4);
    expectHealthy(r);
    await r.unmount();
  });
});

describe("Today's Recent redesign: PR pill", () => {
  it('a PR for a workout shown that day is a pill under its row, with the trophy and no "best so far" suffix text', async () => {
    const ben = await benWithHistory(h);
    const before = await ben.s.todaySession.load();
    const w = before?.recent.find((it): it is Extract<FeedItem, { kind: 'workout' }> => it.kind === 'workout');
    if (w === undefined) throw new Error('no seeded workout in Recent');
    const [record] = feedRecordsOf([{ sessionId: w.sessionId, exerciseId: 'bench-press', localDate: w.localDate, sortMs: w.sortMs - 1, name: 'Bench press', set: '82.5 kg × 8', accessibilityLabel: 'New best: Bench press, 82.5 kg for 8 reps' }]);
    if (record === undefined) throw new Error('no record item');
    const original = ben.s.todaySession.load.bind(ben.s.todaySession);
    (ben.s.todaySession as { load: typeof ben.s.todaySession.load }).load = async (): Promise<TodaySessionData | null> => {
      const base = await original();
      if (base === null) return base;
      return { ...base, recent: sortFeed([...base.recent, record]) };
    };
    const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Recent'));
    await r.waitFor((t) => t.includes('🏆') && t.includes('Bench press'), 'the PR pill');
    expect(r.text()).toContain('82.5');
    // The pill text itself never carries a "best so far" suffix: the trophy alone says it (rule: UI copy is minimal).
    const pillTexts = r.all((n) => n.type === 'Text').map((n) => n.children.filter((c): c is string => typeof c === 'string').join(''));
    const pill = pillTexts.find((t) => t.includes('🏆'));
    expect(pill).toBeDefined();
    expect(pill).not.toContain('best so far');
    expect(pill).not.toContain('N records');
    expectHealthy(r);
    await r.unmount();
  });
});

describe("Today's Recent redesign: review row", () => {
  it('a review sits between date groups, its own row, never folded into a workout title', async () => {
    const review = feedReviewOf({ reviewId: 'weekly-1', reviewKind: 'weekly', localDate: '2026-10-18', sortMs: Date.parse('2026-10-18T18:00:00.000Z'), title: 'Week review', detail: 'Solid week: bench up.' });
    const ben = await seedTodayWithCards(h, { reviews: [review] });
    const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Recent'));
    await r.waitFor((t) => t.includes('Week review'), 'the review row');
    expect(r.text()).toContain('Solid week: bench up.');
    const titles = r.all((n) => n.type === 'Text');
    const standalone = titles.some((n) => n.children.filter((c): c is string => typeof c === 'string').join('') === 'Week review');
    expect(standalone).toBe(true);
    expectHealthy(r);
    await r.unmount();
  });
});
