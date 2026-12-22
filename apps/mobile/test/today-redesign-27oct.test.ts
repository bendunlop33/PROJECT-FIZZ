import { describe, expect, it } from 'vitest';

import { buildWeekTiles, NBSP, workoutListTargetLines, type FeedItem, type WorkoutListRow } from '@fizz/domain';

import { contrastRatio } from '@fizz/catalogue/figure';
import { PREMIUM_DIRECTION, resolveTheme } from '../src/theme/tokens';
import { ACTIVITY_COLOUR, activityRingStyle, markStyle, PLAN_DAY_COLOURS, TILE_LAYOUT, tileMarks, tileStyle } from '../src/today/tile-style';
import { daySheetRows, daySheetTitle, doneCardRows, plannedDayDetail, todayCardLabel, todayCardMeta, todayDateLine, todayRecentDays, todayRecentRows } from '../src/today/today-view';

/**
 * Redesign v3 (Ben, 27 Oct; docs/design/redesign-27oct.md §A, options B and C): Today's pure view rules. The screen only
 * lays these out.
 */

const plain = (t: string) => t.replaceAll(NBSP, ' ');
const row = (over: Partial<WorkoutListRow>): WorkoutListRow => ({ key: 'k', exerciseId: 'e', name: 'Bench press', fullName: 'Bench press', main: false, sets: '3 × 8', target: '80', coach: null, superset: null, held: false, accessibilityLabel: '', ...over });

describe('the card (option C)', () => {
  const view = { list: [row({ main: true, fullName: 'Barbell bench press' }), row({})], exerciseCount: 5, minutes: 47, time: { minutes: 45 } };
  it('`Up next` on the plan’s next day; `Today` when Ben picked another', () => {
    expect(todayCardLabel('push', 'push')).toBe('Up next');
    expect(todayCardLabel('pull', 'push')).toBe('Today');
    expect(todayCardLabel('push', null)).toBe('Up next');
  });
  it('(build-22dec S1) one line: the live estimate and the gym; VoiceOver reads both in words', () => {
    const m = todayCardMeta(view, 'Main Gym');
    expect(plain(m.text)).toBe('~45 min, Main Gym');
    expect(plain(m.accessibilityLabel)).toBe('Gym, Main Gym. Est. time, 45 min');
  });
  it('done card: Time and New best (none: no row; a date-only workout: no time)', () => {
    expect(doneCardRows(47 * 60_000, 1).map((r) => [r.label, plain(r.value)])).toEqual([
      ['Time', '47 min'],
      ['New best', '1'],
    ]);
    expect(doneCardRows(null, 0)).toEqual([]);
  });
  it('a planned day’s line: `Back squat · 5 exercises · 45 min`', () => {
    expect(plain(plannedDayDetail({ ...view, list: [row({ main: true, fullName: 'Back squat' })] }))).toBe('Back squat · 5 exercises · 45 min');
  });
  it('the header’s date line and a day sheet’s title', () => {
    expect(todayDateLine('2026-10-27T08:00:00.000Z', 'Europe/London')).toBe('27 October');
    expect(daySheetTitle('2026-10-26')).toBe('Mon 26 Oct');
  });
  it('the WorkoutList’s target header is two short lines', () => {
    expect(workoutListTargetLines('Target kg')).toEqual(['Target', 'kg']);
    expect(workoutListTargetLines('Target kg ea')).toEqual(['Target', 'kg ea']);
  });
});

const workout = (key: string, sessionId: string, title: string, value: string): FeedItem => ({ key, kind: 'workout', sessionId, source: 'manual', localDate: '2026-10-26', sortMs: 2, when: 'Mon 26 Oct', title, value, accessibilityLabel: `Monday 26 October, ${title}, ${value}` });
const activity = (key: string, activityId: string, fromHealth?: string): FeedItem => ({ key, kind: 'activity', activityId, source: 'ben', localDate: '2026-10-26', sortMs: 1, when: 'Mon 26 Oct', title: 'Run', value: '5.2 km · 28 min', accessibilityLabel: 'Monday 26 October, Run, 5.2 km · 28 min', ...(fromHealth === undefined ? {} : { fromHealth }) });

describe('a tapped day and Recent (Ben, 27 Oct)', () => {
  const feed = [workout('w:s1', 's1', 'Pull', '54 min · 17 sets'), activity('a:a1', 'a1', 'Garmin')];
  const tiles = buildWeekTiles({
    today: '2026-10-27',
    workouts: [{ sessionId: 's1', localDate: '2026-10-26', title: 'Pull' }],
    activities: [{ activityId: 'a1', localDate: '2026-10-26', kind: 'run', status: 'done', distanceM: 5200, durationS: 1680, effort: null }],
    plannedDays: [{ localDate: '2026-10-29', name: 'Legs' }],
    chosen: 'Push',
  });
  it('done day: the workout (→ Summary) and the activity (→ it), with History’s values; ♥ for Health’s', () => {
    const rows = daySheetRows(tiles[0] ?? { items: [], marks: [] }, feed, () => null);
    expect(rows.map((r) => [r.title, r.detail, r.health, r.open?.kind ?? null, r.mark.shape])).toEqual([
      ['Pull', '54 min · 17 sets', false, 'summary', 'dot'],
      ['Run', '5.2 km · 28 min', true, 'activity', 'ring'],
    ]);
    expect(rows[1]?.accessibilityLabel).toContain('from Apple Health');
  });
  it('planned day: `Legs · planned` with its card’s line, opening the plan day; empty day: no rows (no sheet)', () => {
    const rows = daySheetRows(tiles[3] ?? { items: [], marks: [] }, feed, (name) => (name === 'Legs' ? 'Back squat · 5 exercises · 45 min' : null));
    expect(rows).toMatchObject([{ title: 'Legs · planned', detail: 'Back squat · 5 exercises · 45 min', open: { kind: 'plan_day', dayName: 'Legs' } }]);
    expect(daySheetRows(tiles[2] ?? { items: [], marks: [] }, feed, () => null)).toEqual([]);
  });
  it('Recent: every workout and activity, newest first, `Mon 26 · 54 min · 17 sets`, led by the tile marker', () => {
    const many = [...feed, workout('w:s2', 's2', 'Legs', '58 min'), workout('w:s3', 's3', 'Push', '50 min')];
    const rows = todayRecentRows(many);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => [r.title, r.line, r.mark.shape, r.mark.colour, r.health])).toEqual([
      ['Pull', 'Mon 26 · 54 min · 17 sets', 'dot', 'pull', false],
      ['Run', 'Mon 26 · 5.2 km · 28 min', 'ring', 'activity', true],
      ['Legs', 'Mon 26 · 58 min', 'dot', 'legs', false],
      ['Push', 'Mon 26 · 50 min', 'dot', 'push', false],
    ]);
  });

  it("Today's Recent redesign: date-grouped, no cap; a PR joins its workout as a pill; a review its own softer row", () => {
    const review: FeedItem = { key: 'rv:weekly:r1', kind: 'review', reviewId: 'r1', reviewKind: 'weekly', localDate: '2026-10-26', sortMs: 3, when: 'Mon 26 Oct', title: 'Week review', value: 'On track', accessibilityLabel: 'Monday 26 October, Week review, On track' };
    const record: FeedItem = {
      key: 'r:s1',
      kind: 'record',
      sessionId: 's1',
      localDate: '2026-10-26',
      sortMs: 1,
      when: 'Mon 26 Oct',
      title: 'Bench press',
      value: '82.5 kg × 5, best so far',
      records: [{ exerciseId: 'bench', name: 'Bench press', text: '82.5 kg × 5, best so far', accessibilityLabel: 'Bench press, 82.5 kg by 5, a new best' }],
      accessibilityLabel: 'Monday 26 October, Bench press, 82.5 kg × 5, best so far',
    };
    const days = [{ localDate: '2026-10-26', when: 'Mon 26 Oct', items: [workout('w:s1', 's1', 'Pull', '54 min · 17 sets'), record, review, activity('a:a1', 'a1')] }, { localDate: '2026-10-19', when: 'Mon 19 Oct', items: [workout('w:s2', 's2', 'Legs', '58 min')] }];
    const grouped = todayRecentDays(days);
    expect(grouped.map((d) => d.localDate)).toEqual(['2026-10-26', '2026-10-19']);
    const first = grouped[0];
    expect(first?.entries.map((e) => e.kind)).toEqual(['row', 'review', 'row']);
    const pullRow = first?.entries[0];
    if (pullRow?.kind !== 'row') throw new Error('row');
    expect(pullRow.prs).toEqual([{ exerciseId: 'bench', text: '🏆 Bench press · 82.5 kg × 5', accessibilityLabel: 'Bench press, 82.5 kg by 5, a new best' }]);
    const reviewEntry = first?.entries[1];
    if (reviewEntry?.kind !== 'review') throw new Error('review');
    expect(reviewEntry.title).toBe('Week review');
    expect(reviewEntry.value).toBe('On track');
  });
});

describe('tile style (option B)', () => {
  for (const scheme of ['dark', 'light'] as const) {
    const theme = resolveTheme(PREMIUM_DIRECTION, scheme);
    it(`${scheme}: a trained day filled green, today outlined, the rest plain; marks say what the fill can't`, () => {
      const at = (state: 'done' | 'planned' | 'plain', today = false) => tileStyle({ state, today, past: false }, theme);
      expect(at('done')).toMatchObject({ backgroundColor: theme.colors['status.done.subtle'], borderWidth: 0, dateColor: 'text.primary' });
      expect(at('done', true)).toMatchObject({ backgroundColor: theme.colors['status.done.subtle'], borderWidth: TILE_LAYOUT.todayBorder });
      expect(at('planned', true)).toMatchObject({ borderWidth: TILE_LAYOUT.todayBorder, borderColor: theme.colors['text.primary'] });
      // Planned and rest: the same plain tile, told apart by weight, not colour alone.
      expect([at('planned').borderWidth, at('planned').dateWeight, at('plain').dateWeight]).toEqual([0, '600', '400']);
      expect(tileMarks([{ shape: 'dot', colour: 'push', planned: false }, { shape: 'ring', colour: 'push', planned: true }, { shape: 'missed', colour: 'pull', planned: false }, { shape: 'ring', colour: 'activity', planned: true }])).toEqual([{ kind: 'check' }, { kind: 'missed' }, { kind: 'activity', planned: true }]);
      expect(activityRingStyle(false, theme)).toMatchObject({ borderColor: ACTIVITY_COLOUR[scheme], borderStyle: 'solid' });
      expect(activityRingStyle(true, theme).borderStyle).toBe('dashed');
      // A row's marker (a day's sheet) keeps the session's colour.
      expect(markStyle({ shape: 'dot', colour: 'push', planned: false }, theme)).toMatchObject({ backgroundColor: PLAN_DAY_COLOURS.push[scheme], borderWidth: 0 });
      expect(markStyle({ shape: 'ring', colour: 'activity', planned: false }, theme)).toMatchObject({ backgroundColor: 'transparent', borderColor: ACTIVITY_COLOUR[scheme] });
      for (const c of ['text.primary', 'text.secondary'] as const) expect(contrastRatio(theme.colors[c], theme.colors['status.done.subtle'])).toBeGreaterThanOrEqual(4.5);
      // The ✓ is an icon: 3:1.
      expect(contrastRatio(theme.colors['status.done'], theme.colors['status.done.subtle'])).toBeGreaterThanOrEqual(3);
    });
  }
  it('(7 Dec) 72 pt tiles, 7 pt gaps, letter and date at the 16 pt floor', () => {
    expect(TILE_LAYOUT).toMatchObject({ height: 72, gap: 7, letterSize: 16, dateSize: 16 });
  });
});
