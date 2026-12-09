import { describe, expect, it } from 'vitest';

import { buildTrainingHeadlines, buildTrainingPeriodView, periodBar, weekBars, type ProgressSession, type TrainingPlanDays } from '../src/index';

/**
 * (7 Dec redesign) Progress › Training: the weekly-average headline (replacing the flat Sessions/Time/A week tiles),
 * the plan's sessions-a-week winning over Profile's aim on the Training line while a plan runs, and the trend's
 * up/down tone. See docs/design/progress-visuals-7dec.md §5.
 */

const MIN = 60_000;
let n = 0;

function session(date: string, durationMin = 50): ProgressSession {
  n += 1;
  const startedMs = Date.parse(`${date}T17:30:00.000Z`);
  return {
    sessionId: `s${String(n)}`,
    version: 1,
    source: 'manual',
    name: 'Workout',
    gymId: null,
    startedAtUtc: new Date(startedMs).toISOString(),
    startedMs,
    tz: 'Europe/London',
    date,
    dateOnly: false,
    endedAtUtc: new Date(startedMs + durationMin * MIN).toISOString(),
    durationMs: durationMin * MIN,
    durationConfirmed: false,
    exercises: [],
  };
}

describe('buildTrainingHeadlines', () => {
  it('a weekly average for Sessions and Time, never a total, over a multi-month window', () => {
    // 4 full Monday–Sunday weeks, 1 session each (~1 a week), 50 min each.
    const sessions = [session('2026-09-07'), session('2026-09-14'), session('2026-09-21'), session('2026-09-28')];
    const bar = periodBar({ today: '2026-09-30', span: 'month', offset: 0, earliest: '2026-09-01' });
    const h = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: false, previousLabel: 'Aug' });
    expect(h.sessions.headline).toContain('a week');
    expect(h.sessions.headline).not.toBe('4 sessions a week'); // never the raw total
    expect(h.time.headline).toContain('a week');
  });

  it('Week span: that week\'s total, not an average, worded "this week"', () => {
    const sessions = [session('2026-10-05'), session('2026-10-07'), session('2026-10-09')];
    const bar = periodBar({ today: '2026-10-09', span: 'week', offset: 0, earliest: '2026-10-01' });
    const h = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: true, comparable: true, previousLabel: 'last week' });
    expect(h.sessions.headline).toBe('3 sessions this week');
  });

  it('an up change is tone "up"; a drop is tone "down" (never invented when not comparable)', () => {
    const sessions = [session('2026-10-05'), session('2026-10-06'), session('2026-10-07')];
    const bar = periodBar({ today: '2026-10-09', span: 'week', offset: 0, earliest: '2026-09-01' });
    const up = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: true, comparable: true, previousLabel: 'last week' });
    expect(up.sessions.change?.tone).toBe('up');

    const notComparable = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: true, comparable: false, previousLabel: 'last week' });
    expect(notComparable.sessions.change).toBeNull();
  });

  it('Time headline reads — with no timed session, never a fabricated 0', () => {
    const bar = periodBar({ today: '2026-10-09', span: 'week', offset: 0, earliest: '2026-09-01' });
    const h = buildTrainingHeadlines({ counted: [], window: bar.window, spanIsWeek: true, comparable: true, previousLabel: 'last week' });
    expect(h.time.headline).toBe('—');
    expect(h.time.change).toBeNull();
  });

  it('a chart series point per week, in step with the window', () => {
    const sessions = [session('2026-09-07'), session('2026-09-21')];
    const bar = periodBar({ today: '2026-09-30', span: 'month', offset: 0, earliest: '2026-09-01' });
    const h = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: false, previousLabel: 'Aug' });
    expect(h.sessions.series.length).toBeGreaterThan(0);
    expect(h.sessions.series.reduce((a, p) => a + p.value, 0)).toBe(2);
  });
});

describe('early-period comparison gate (bug: a barely-started window inflates the per-week rate, 8 Dec)', () => {
  // The rule: a comparison needs the current window to have covered at least half of a full period's days
  // (`window.days >= fullDays / 2`); any less and the rate is dominated by a handful of sessions rather than signal.
  it('a full, settled current period shows a comparison', () => {
    const sessions = [session('2026-11-07'), session('2026-11-14'), session('2026-11-21'), session('2026-11-28')];
    const bar = periodBar({ today: '2026-11-30', span: 'month', offset: 0, earliest: '2026-01-01' });
    const fullDays = 30; // Nov has 30 days; window.days === fullDays here (the month is over).
    const h = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: true, previousLabel: 'Oct', fullDays });
    expect(h.sessions.change).not.toBeNull();
  });

  it('a barely-started current period (8 days of 31) suppresses the comparison, even though the raw rate exists', () => {
    const sessions = [session('2026-12-01'), session('2026-12-03'), session('2026-12-05'), session('2026-12-06'), session('2026-12-07'), session('2026-12-08')];
    const bar = periodBar({ today: '2026-12-08', span: 'month', offset: 0, earliest: '2026-01-01' });
    // bar.window.days = 8 (clamped to today); December's full span is 31 days: 8 < 31/2, so this is "too early".
    const h = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: true, previousLabel: 'Nov', fullDays: 31 });
    expect(bar.window.days).toBe(8);
    expect(h.sessions.change).toBeNull();
    expect(h.time.change).toBeNull();
    expect(h.sets.change).toBeNull();
    // The headline itself still shows (it's the comparison that's suppressed, not the data).
    expect(h.sessions.headline).toContain('a week');
  });

  it('boundary: exactly half the full period\'s days elapsed still compares; one day short does not', () => {
    const sessions = [session('2026-12-01')];
    const bar = periodBar({ today: '2026-12-08', span: 'month', offset: 0, earliest: '2026-01-01' });
    const atHalf = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: true, previousLabel: 'Nov', fullDays: 16 }); // 8 >= 16/2
    expect(atHalf.sessions.change).not.toBeNull();
    const belowHalf = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: true, previousLabel: 'Nov', fullDays: 17 }); // 8 < 17/2 (8.5)
    expect(belowHalf.sessions.change).toBeNull();
  });

  it('with no fullDays given (old callers), the gate never fires: window.days always equals the default fullDays', () => {
    const sessions = [session('2026-12-01')];
    const bar = periodBar({ today: '2026-12-08', span: 'month', offset: 0, earliest: '2026-01-01' });
    const h = buildTrainingHeadlines({ counted: sessions, window: bar.window, spanIsWeek: false, comparable: true, previousLabel: 'Nov' });
    expect(h.sessions.change).not.toBeNull();
  });
});

describe('Sets metric and the Sessions target (chip-switcher data, 8 Dec)', () => {
  it('Sets gets its own weekly headline, series and change, from working sets, not health-session data', () => {
    const s1: ProgressSession = {
      ...session('2026-11-07'),
      exercises: [
        {
          sessionExerciseId: 'r1',
          exerciseId: 'bench',
          exerciseName: 'Bench press',
          equipmentId: null,
          equipmentKind: 'barbell',
          gymId: null,
          convention: 'total',
          unit: 'kg',
          measurement: 'reps',
          laterality: 'bilateral',
          sets: Array.from({ length: 3 }, (_, i) => ({ setId: `x${String(i)}`, setType: 'working' as const, side: null, load: { value: 60, unit: 'kg' as const, convention: 'total' as const }, reps: 8, durationS: null, rpe: null, rir: null, completedAtUtc: null, index: i })),
        },
      ],
    } as ProgressSession;
    const bar = periodBar({ today: '2026-11-30', span: 'month', offset: 0, earliest: '2026-01-01' });
    const h = buildTrainingHeadlines({ counted: [s1], window: bar.window, spanIsWeek: false, comparable: false, previousLabel: 'Oct', setsSessions: [s1] });
    expect(h.sets.series.reduce((a, p) => a + p.value, 0)).toBe(3);
  });

  it('sessionsTarget carries the plan/aim label through to the headline view, null with neither', () => {
    const bar = periodBar({ today: '2026-10-27', span: '3m', offset: 0, earliest: '2026-01-01' });
    const view = buildTrainingPeriodView({ sessions: [], exercises: new Map(), today: '2026-10-27', bar, plan: null, aim: 3, earliest: '2026-01-01' });
    expect(view.headlines?.sessionsTarget).toEqual({ value: 3, label: 'aim 3' });
    const noAim = buildTrainingPeriodView({ sessions: [], exercises: new Map(), today: '2026-10-27', bar, plan: null, aim: null, earliest: '2026-01-01' });
    expect(noAim.headlines?.sessionsTarget).toBeNull();
  });
});

describe('weekBars: the plan wins over the Profile aim while it runs (7 Dec)', () => {
  const PLAN: TrainingPlanDays = {
    planId: 'plan-1',
    days: [
      { dayIndex: 0, name: 'Push', routineIds: ['r-push'] },
      { dayIndex: 1, name: 'Pull', routineIds: ['r-pull'] },
      { dayIndex: 2, name: 'Legs', routineIds: ['r-legs'] },
      { dayIndex: 3, name: 'Upper', routineIds: ['r-upper'] },
      { dayIndex: 4, name: 'Lower', routineIds: ['r-lower'] },
      { dayIndex: 5, name: 'Rest', routineIds: [] }, // not an active plan day
    ],
  };

  it('reads "plan 5" (the plan\'s own sessions-a-week), not "aim 3" (Profile), when a plan is running', () => {
    const bar = periodBar({ today: '2026-10-27', span: '3m', offset: 0, earliest: '2026-01-01' });
    const view = buildTrainingPeriodView({ sessions: [], exercises: new Map(), today: '2026-10-27', bar, plan: PLAN, aim: 3, earliest: '2026-01-01' });
    expect(view.bars?.aim).toBe('plan 5');
  });

  it('falls back to "aim 3" with no plan running', () => {
    const bar = periodBar({ today: '2026-10-27', span: '3m', offset: 0, earliest: '2026-01-01' });
    const view = buildTrainingPeriodView({ sessions: [], exercises: new Map(), today: '2026-10-27', bar, plan: null, aim: 3, earliest: '2026-01-01' });
    expect(view.bars?.aim).toBe('aim 3');
  });

  it('weekBars itself: source defaults to "aim", can be told "plan"', () => {
    const full = { from: '2026-10-01', to: '2026-10-27' };
    expect(weekBars([], full, '2026-10-27', 4).aim).toBe('aim 4');
    expect(weekBars([], full, '2026-10-27', 4, 'plan').aim).toBe('plan 4');
  });
});
