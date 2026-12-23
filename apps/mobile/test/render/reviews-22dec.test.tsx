import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CoachModelPort, ModelEvent, ModelRequest } from '@fizz/coach';
import { catalogueExerciseId } from '@fizz/domain';

import { ExerciseDetailScreen } from '../../src/screens/progress/ExerciseDetailScreen';
import { ProgressScreen } from '../../src/screens/progress/ProgressScreen';
import { BlockReviewScreen, PastReviewsScreen, TrainingReviewScreen } from '../../src/screens/progress/TrainingReviewScreen';
import { HistoryScreen } from '../../src/screens/history/HistoryScreen';
import { ChangesScreen } from '../../src/screens/library/ChangesScreen';
import { AppStatusScreen } from '../../src/screens/profile/AppStatusScreen';
import { TodayScreen } from '../../src/screens/TodayScreen';
import { SummaryScreen } from '../../src/screens/workout/SummaryScreen';
import type { AppServices } from '../../src/services/app-services';
import { updated, WORKOUT } from '../build-798-seed';
import { benWithBlocks, DAY, logPlanDay } from '../block-seed';
import { CONNECTED, toolCall, trainingAnswer, workoutAnswer } from '../coach-model';
import { createHarness, logWorkout, setUpGym, type Harness } from '../harness';
import { expectHealthy, renderScreen, type Launched } from './render-screen';
import { dumpHtml } from './support/dump-html';

/**
 * (build-22dec S3 and S4) The after-workout review on the Summary, the Training review and the new Progress, on real
 * SQLite with a scripted coach. The charts are the real canvases over a stand-in Skia, so `FIZZ_DUMP_DIR` shows them.
 */
vi.mock('@shopify/react-native-skia', async () => (await import('./support/skia-svg')).fakeSkia);
vi.mock('../../src/reviews/ui/load-shapes', async () => {
  const m = await import('../../src/reviews/ui/ShapesCanvas');
  return { loadShapesCanvas: () => ({ ok: true, value: m.ShapesCanvas }) };
});
vi.mock('../../src/progress/load-charts', async () => {
  const m = await import('../../src/progress/TrendCanvas');
  return { loadTrendCanvas: () => ({ ok: true, value: m.TrendCanvas }) };
});
vi.mock('../../src/reviews/insight/load-body-map', async () => {
  const m = await import('../../src/reviews/insight/BodyMapCanvas');
  return { loadBodyMapCanvas: () => ({ ok: true, value: m.BodyMapCanvas }) };
});

/** Chart labels are a few characters wide, everything else the page's column. */
const phone = (type: string) => (type === 'Text' ? 36 : 353);

type Answer = ((r: ModelRequest) => ModelEvent[]) | 'hang';
const offline: Answer = () => [{ type: 'error', error: 'network' }];
class Coach implements CoachModelPort {
  workout: Answer = offline;
  training: Answer = offline;
  async *stream(r: ModelRequest): AsyncIterable<ModelEvent> {
    await Promise.resolve();
    const tool = typeof r.toolChoice === 'object' ? r.toolChoice.name : '';
    const a = tool === 'workout_review' ? this.workout : tool === 'training_review' ? this.training : offline;
    if (a === 'hang') await new Promise(() => undefined);
    else yield* a(r);
  }
}
const idsIn = (r: ModelRequest) => {
  const text = r.input.map((i) => (i.type === 'message' ? i.content : '')).join('\n');
  return Object.fromEntries(Object.entries(JSON.parse(/Exercise IDs: (.*)/.exec(text)?.[1] ?? '{}') as Record<string, string>).map(([id, name]) => [name, id]));
};
const workout = (over: (ids: Record<string, string>) => Parameters<typeof workoutAnswer>[0]): Answer => (r) => toolCall('workout_review', workoutAnswer(over(idsIn(r))));
const training = (over: (ids: Record<string, string>) => Parameters<typeof trainingAnswer>[0]): Answer => (r) => toolCall('training_review', trainingAnswer(over(idsIn(r))));
const coachOf = (c: Coach) => ({ coach: { model: () => c, connection: () => Promise.resolve(CONNECTED) } });

let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});

const written = async (s: AppServices, id: string) => {
  for (let i = 0; i < 300; i += 1) {
    const v = await s.workoutReview.view(id);
    if (v !== null && v.state !== 'writing' && v.state !== 'none') return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('still writing');
};
const push = (bench: number, reps: number[], pressFirst = false) => {
  const b = { exercise: 'Bench press', sets: reps.map((x) => ({ load: bench, reps: x, rpe: 8 })) };
  const p = { exercise: 'Dumbbell shoulder press', sets: (pressFirst ? [8, 8, 7] : [7, 5, 4]).map((x) => ({ load: 24, reps: x, rpe: 9 })) };
  return [...(pressFirst ? [p, b] : [b, p]), { exercise: 'Lat pulldown', sets: [10, 10, 9].map((x) => ({ load: 59, reps: x, rpe: 8 })) }];
};

/** A push workout three times: shoulder press first, then twice after bench; a best on bench last. Returns the last one. */
async function threeWorkouts(coach: Coach) {
  const h = createHarness('2026-12-01T07:00:00.000Z', coachOf(coach));
  open.push(h);
  const launched = await h.launch();
  const s = launched.services;
  const gymId = await setUpGym(h, s);
  const last = coach.workout;
  coach.workout = offline;
  let id = '';
  for (const [day, plan] of [['2026-12-05', push(77.5, [6, 6, 6], true)], ['2026-12-10', push(80, [6, 6, 6])], ['2026-12-14', push(82.5, [7, 6, 6])]] as const) {
    h.clockMs = Date.parse(`${day}T17:00:00.000Z`);
    if (day === '2026-12-14') coach.workout = last;
    id = await logWorkout(h, s, gymId, plan);
    if (last !== 'hang' || day !== '2026-12-14') await written(s, id);
    await h.settle(s);
  }
  return { h, s, launched, gymId, id };
}
/** A review point's row (its statement, line and picture are one button). */
const tapPoint = async (r: Awaited<ReturnType<typeof renderScreen>>, statement: string) => {
  const row = r.text().split('|').find((x) => x === statement);
  const t = r.all((n) => typeof n.props['onPress'] === 'function' && (n.props['accessibilityState'] as { expanded?: boolean } | undefined)?.expanded !== undefined && textOf(n).startsWith(row ?? '?'))[0];
  if (t === undefined) throw new Error(`no point ${statement}`);
  await act(async () => {
    (t.props['onPress'] as () => void)();
    await Promise.resolve();
  });
};
const textOf = (n: unknown): string => (typeof n === 'string' ? n : (n as { children: unknown[] }).children.map(textOf).join(''));
const openTitle = async (r: Awaited<ReturnType<typeof renderScreen>>) => {
  const t = r.all((n) => n.props['testID'] === 'summary-title' && typeof n.props['onPress'] === 'function')[0];
  await act(async () => {
    (t?.props['onPress'] as () => void)();
    await Promise.resolve();
  });
  await r.waitFor((x) => x.includes('Exercises · done'), 'the exercises done');
};
const summary = (h: Harness, launched: Launched, id: string, until: (t: string) => boolean = (t) => t.includes('Next time')) => renderScreen(h, launched, SummaryScreen, { name: 'Summary', params: { sessionId: id } }, until);

describe('the after-workout review on the Summary', () => {
  it('headline, best and the sets against last time; the title still opens the exercises done', async () => {
    const coach = new Coach();
    coach.workout = workout((ids) => ({ headline: 'A strong bench day.', line: 'Shoulder press dropped again after bench.', win: ids['Bench press'] ?? null, compare: ids['Dumbbell shoulder press'] ?? null }));
    const { h, launched, id } = await threeWorkouts(coach);
    const r = await summary(h, launched, id);
    dumpHtml(r, 'summary-win-compare');
    expect(r.text()).toContain('A strong bench day.');
    expect(r.text()).toContain('82.5');
    expect(r.text()).toContain('Dumbbell shoulder press');
    await r.press('Set by set');
    expect(r.text()).toContain('done 1st');
    expect(r.text()).toContain('How did it feel?');
    expect(r.text()).not.toContain('Exercises · done');
    await openTitle(r);
    expect(r.text()).toContain('Exercises · done');
    expectHealthy(r);
  });

  it('a question: a reply is kept and shown', async () => {
    const coach = new Coach();
    coach.workout = workout(() => ({ headline: 'An off day.', line: 'Everything felt heavier than last week.', question: { text: 'Did you sleep badly?', replies: ['Yes', 'No, just tired'] } }));
    const { h, launched, id } = await threeWorkouts(coach);
    const r = await summary(h, launched, id);
    dumpHtml(r, 'summary-question');
    await r.press('Yes');
    await r.waitFor((t) => t.includes('“Yes”'), 'the answer');
    dumpHtml(r, 'summary-answered');
    expectHealthy(r);
  });

  it('writing: says so over the log’s own facts', async () => {
    const coach = new Coach();
    coach.workout = 'hang';
    const { h, launched, id } = await threeWorkouts(coach);
    const r = await summary(h, launched, id);
    expect(r.text()).toContain('Reviewing…');
    expect(r.text()).not.toContain('Try again');
    dumpHtml(r, 'summary-writing');
    expectHealthy(r);
  });

  it('offline: an honest line, then Try again writes it', async () => {
    const coach = new Coach();
    const { h, launched, id } = await threeWorkouts(coach);
    const r = await summary(h, launched, id);
    expect(r.text()).toContain('Couldn’t review');
    dumpHtml(r, 'summary-offline');
    coach.workout = workout(() => ({ headline: 'Back on the bar.' }));
    await r.press('Try again');
    await r.waitFor((t) => t.includes('Back on the bar.'), 'the review');
    expect(r.text()).not.toContain('Couldn’t review');
    expectHealthy(r);
  });

  it('a set that only beat last time has no trophy; a headline of code’s says so (second pass 2, 3)', async () => {
    const coach = new Coach();
    const h = createHarness('2026-12-01T07:00:00.000Z', coachOf(coach));
    open.push(h);
    const launched = await h.launch();
    const s = launched.services;
    const gymId = await setUpGym(h, s);
    let id = '';
    for (const load of [100, 80, 82.5]) {
      coach.workout = workout((ids) => ({ headline: 'Up 40% already!', win: ids['Bench press'] ?? null }));
      id = await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load, reps: 5, rpe: 8 }] }]);
      await written(s, id);
      h.clockMs += 2 * DAY;
    }
    const r = await summary(h, launched, id);
    dumpHtml(r, 'summary-not-a-record');
    await r.press('Worth a look');
    const said = r.all((n) => typeof n.props['accessibilityLabel'] === 'string').map((n) => String(n.props['accessibilityLabel'])).join('\n');
    expect(said).toContain('beat last time');
    expect(said).not.toContain('personal best');
    expect(r.text()).toContain('built-in');
    expectHealthy(r);
  });

  it('an unreviewed workout can still be reviewed days later (second pass 5)', async () => {
    const coach = new Coach();
    const { h, id } = await threeWorkouts(coach);
    await h.forceClose();
    h.clockMs += 2 * DAY;
    const again = await h.launch();
    expect((await again.services.workoutReview.view(id))?.state).toBe('none');
    const r = await summary(h, again, id);
    coach.workout = workout(() => ({ headline: 'Better late.' }));
    await r.press('Review now');
    await r.waitFor((t) => t.includes('Better late.'), 'the review');
    expectHealthy(r);
  });

  it('a plan change: Apply, then Undo; Recent and History show the headline', async () => {
    const coach = new Coach();
    const b = await benWithBlocks(coachOf(coach));
    open.push(b.h);
    const { h, s, launched } = b;
    const plan = b.plans[2];
    const day = (await s.planSwap.context())?.days.find((d) => d.exercises.length > 2);
    if (plan === undefined || day === undefined) throw new Error('no plan day');
    const last = day.exercises.at(-1);
    coach.workout = workout((ids) => ({ headline: 'Your last lift is fading.', suggestion: { change: { type: 'move', day: day.name, exerciseId: ids[last?.name ?? ''] ?? '', position: 1 }, why: 'It gets your freshest sets.' } }));
    h.clockMs += DAY;
    const id = await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 70, (f) => f);
    await written(s, id);
    const r = await summary(h, launched, id);
    dumpHtml(r, 'summary-change');
    // Build 789: the main lift stays where it is, so it folds into `unchanged`; never `70×6 → 70×3–6 kg · back-off 70`.
    expect(r.text()).not.toMatch(/→ 70×3–6|back-off 70(?!\.)/);
    await r.press('Apply');
    await r.waitFor((t) => t.includes('Undo'), 'Undo');
    dumpHtml(r, 'summary-applied');
    expectHealthy(r);
    await r.unmount();
    const t = await renderScreen(h, launched, TodayScreen, { name: 'Today' }, (x) => x.includes('Your last lift is fading'), { prefs: { alertsAsk: 'answered' } });
    dumpHtml(t, 'today-recent');
    expectHealthy(t);
    await t.unmount();
    const hist = await renderScreen(h, launched, HistoryScreen, { name: 'ProgressHistory' }, (x) => x.includes('Your last lift is fading'));
    dumpHtml(hist, 'history');
    expectHealthy(hist);
  });
});

describe('the Training review and Progress', () => {
  async function blocks(coach: Coach) {
    const b = await benWithBlocks(coachOf(coach));
    open.push(b.h);
    return b;
  }

  it('the review: headline, lifts, muscles and changes to answer; past reviews', async () => {
    const coach = new Coach();
    const { h, s, launched } = await blocks(coach);
    const day = (await s.planSwap.context())?.days.find((d) => d.exercises.length > 2);
    const last = day?.exercises.at(-1);
    coach.training = training((ids) => ({ headline: 'Your main lift is flat.', line: 'It has not moved for three weeks.', changes: [{ change: { type: 'sets', day: day?.name ?? '', exerciseId: ids[last?.name ?? ''] ?? '', sets: (last?.sets ?? 0) + 1 }, why: 'It gets little work.' }] }));
    expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'reviewed' });
    const r = await renderScreen(h, launched, TrainingReviewScreen, { name: 'ProgressTrainingReview' }, (t) => t.includes('Your main lift is flat.'));
    await r.layout(phone);
    dumpHtml(r, 'training-review');
    expect(r.text()).toContain('Apply');
    expectHealthy(r);
    await r.unmount();
    const p = await renderScreen(h, launched, PastReviewsScreen, { name: 'ProgressPastReviews' }, (t) => t.includes('Your main lift is flat'));
    dumpHtml(p, 'past-reviews');
    expectHealthy(p);
  });

  it('offline: the log’s verdict is not the coach’s', async () => {
    const { h, launched } = await blocks(new Coach());
    const r = await renderScreen(h, launched, TrainingReviewScreen, { name: 'ProgressTrainingReview' }, (t) => t.includes('Review now'));
    await r.layout(phone);
    dumpHtml(r, 'training-review-none');
    expect(r.text()).toContain('Review now');
    expect(r.text()).not.toContain('Apply');
    expectHealthy(r);
  });

  it('with nothing the period before, the trailing average is still there (second pass 4)', async () => {
    const h = createHarness('2026-12-01T07:00:00.000Z', coachOf(new Coach()));
    open.push(h);
    const launched = await h.launch();
    const s = launched.services;
    const gymId = await setUpGym(h, s);
    for (const day of ['2026-12-05', '2026-12-10', '2026-12-14']) {
      h.clockMs = Date.parse(`${day}T17:00:00.000Z`);
      await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 80, reps: 5, rpe: 8 }] }]);
    }
    const lift = (await s.progressCompare.lifts({ span: 'month', offset: 0 }))?.lifts[0];
    if (lift === undefined) throw new Error('no lift');
    const page = await renderScreen(h, launched, ExerciseDetailScreen, { name: 'ProgressExercise', params: { exerciseId: lift.exerciseId, name: lift.name, period: { span: 'month', offset: 0 }, compare: true } }, (t) => t.includes('No data'));
    await page.waitFor((t) => /[Tt]railing/.test(t), 'the trailing average');
    expectHealthy(page);
  });

  it('a failed try leaves the coach’s review on screen and says so; code’s headline is marked (second pass 1, 3)', async () => {
    const coach = new Coach();
    const { h, s, launched, gymId } = await blocks(coach);
    coach.training = training(() => ({ headline: 'Up 40% already!', changes: [{ change: { type: 'lighter_week' }, why: 'You need a rest.' }] }));
    await s.trainingReview.reviewNow();
    const toDate = (await s.trainingReview.view())?.toDate ?? '';
    const now = h.clockMs;
    h.clockMs = Date.parse(`${toDate}T10:00:00.000Z`);
    await logWorkout(h, s, gymId, [{ exercise: 'Lat pulldown', sets: [{ load: 59, reps: 10, rpe: 8 }] }]);
    h.clockMs = now;
    coach.training = offline;
    const r = await renderScreen(h, launched, TrainingReviewScreen, { name: 'ProgressTrainingReview' }, (t) => t.includes('built-in'));
    await r.press('Review now');
    await r.waitFor((t) => t.includes('Couldn’t review'), 'the reason');
    expect(r.text()).toContain('Lighter week');
    expect(r.text()).toContain('Apply');
    dumpHtml(r, 'training-review-kept');
    expectHealthy(r);
  });

  it('build 789: writing is never `built-in`; a timeout says so, and App status has why, to copy or clear', async () => {
    const coach = new Coach();
    const { h, s, launched } = await blocks(coach);
    coach.training = 'hang';
    void s.trainingReview.reviewNow();
    await new Promise((ok) => setTimeout(ok, 300));
    const r = await renderScreen(h, launched, TrainingReviewScreen, { name: 'ProgressTrainingReview' }, (t) => t.includes('Reviewing…'));
    expect(r.text()).not.toContain('built-in');
    await r.unmount();
    const row = await renderScreen(h, launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Reviewing…'));
    expect(row.text()).not.toContain('Reviewing…, built-in');
    await row.unmount();

    const other = new Coach();
    const b = await blocks(other);
    other.training = () => [{ type: 'error', error: 'timeout' }];
    await b.s.trainingReview.reviewNow();
    const f = await renderScreen(b.h, b.launched, TrainingReviewScreen, { name: 'ProgressTrainingReview' }, (t) => t.includes('Couldn’t review'));
    expect(f.text()).toContain('Couldn’t review');
    expect(f.text()).toContain('Try again');
    expect(f.text()).not.toContain('offline');
    await f.unmount();
    const a = await renderScreen(b.h, b.launched, AppStatusScreen, { name: 'AppStatus' }, (t) => t.includes('Last review not made'));
    expect(a.text()).toContain('Coach review: took too long');
    expect(a.text()).toContain('Copy or share');
    dumpHtml(a, 'app-status-review');
    await a.press('Clear');
    await a.waitFor((t) => !t.includes('Last review not made'), 'cleared');
    expectHealthy(a);
  });

  it('a plan’s end, opened from Today, Library or Earlier blocks: points, Next block, one button to start it, and Undo', async () => {
    const coach = new Coach();
    const b = await blocks(coach);
    const { h, s, launched } = b;
    const plan = b.plans[2];
    if (plan === undefined) throw new Error('no plan');
    for (const date of ['2026-11-03', '2026-11-10']) {
      h.clockMs = Date.parse(`${date}T10:00:00.000Z`);
      await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 72.5, (f) => f);
    }
    h.clockMs = Date.parse('2026-11-16T09:00:00.000Z');
    coach.training = training(() => ({ headline: 'That is the block done.', points: [{ statement: 'You missed sessions', line: null, more: 'Get these in before adding more work.', show: { kind: 'sessions' }, change: null }] }));
    await s.trainingReview.reviewNow();
    const r = await renderScreen(h, launched, BlockReviewScreen, { name: 'BlockReview' }, (t) => t.includes('Start next block'));
    expect(r.text()).toContain('That is the block done.');
    expect(r.text()).toContain('How did it feel?');
    expect(r.text()).not.toContain('Get these in');
    await r.press('You missed sessions');
    expect(r.text()).toContain('Get these in before adding more work.');
    dumpHtml(r, 'coach-review-end');
    await r.press('Start next block');
    await r.waitFor((t) => t.includes('Started'), 'started');
    await r.press('Undo');
    await r.waitFor((t) => t.includes('Start next block'), 'undone');
    expectHealthy(r);
  });

  it('Progress mid-plan: the review in full under the lifts; one point opens at a time, Skip and Apply never need opening', async () => {
    const coach = new Coach();
    const { h, s, launched, plans, gymId } = await blocks(coach);
    // Week 5, the bar still where it was: enough sessions for its line.
    h.clockMs = Date.parse('2026-11-03T10:00:00.000Z');
    await logPlanDay(h, s, gymId, plans[2]?.routineId ?? '', plans[2]?.mainId ?? '', 70, () => 2);
    h.clockMs = Date.parse('2026-11-08T18:30:00.000Z');
    const day = (await s.planSwap.context())?.days.find((d) => d.exercises.length > 2);
    const last = day?.exercises.at(-1);
    coach.training = training((ids) => ({
      headline: 'Bench is stuck; the rest is steady.',
      week: 'One plan day and an extra pulldown workout.',
      points: [
        { statement: 'Bench press has stalled', line: 'No new best for three weeks.', more: 'You missed the rep target three weeks running at the same weight, so a small reset should help.', show: { kind: 'lift', exerciseId: ids['Bench press'] ?? '' }, change: null },
        { statement: 'Your legs are getting little work', line: 'Below the usual range most weeks.', more: 'One more set is a small step you can recover from.', show: { kind: 'muscles' }, change: { type: 'sets', day: day?.name ?? '', exerciseId: ids[last?.name ?? ''] ?? '', sets: (last?.sets ?? 0) + 1 } },
        { statement: 'You are missing sessions', line: 'One of three most weeks.', more: 'Getting these in matters more than adding work.', show: { kind: 'sessions' }, change: null },
      ],
    }));
    expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'reviewed' });
    const r = await renderScreen(h, launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Bench is stuck'));
    await r.layout(phone);
    dumpHtml(r, 'progress-mid-plan');
    for (const w of ['Est. max since week 1', 'This week', 'Your progress', 'Skip', 'Apply', `${day?.name ?? ''}, every week`]) expect(r.text()).toContain(w);
    expect(r.text()).not.toContain('a small reset');
    await tapPoint(r, 'Bench press has stalled');
    await r.layout(phone);
    expect(r.text()).toContain('a small reset');
    dumpHtml(r, 'progress-point-open');
    await tapPoint(r, 'You are missing sessions');
    expect(r.text()).toContain('matters more than');
    expect(r.text()).not.toContain('a small reset');
    await r.press('Apply');
    await r.waitFor((t) => t.includes('Applied'), 'applied');
    expectHealthy(r);
    await r.unmount();
    // In Library › Changes too, with its Undo.
    const c = await renderScreen(h, launched, ChangesScreen, { name: 'LibraryChanges' }, (t) => t.includes('From reviews'));
    dumpHtml(c, 'library-changes');
    expect(c.text()).toContain('Coach review, ');
    expect(c.text()).not.toContain('Nothing changed');
    await c.press('Undo');
    await c.waitFor((t) => t.includes('Undone'), 'undone');
    expectHealthy(c);
  });

  it('Couldn’t review: no verdict in the coach’s place, and Why? says why', async () => {
    const coach = new Coach();
    const { h, launched, s } = await blocks(coach);
    coach.training = () => [{ type: 'error', error: 'timeout' }];
    await s.trainingReview.reviewNow();
    const r = await renderScreen(h, launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Couldn’t review'));
    await r.layout(phone);
    dumpHtml(r, 'progress-no-coach');
    expect(r.text()).not.toContain('Took too long');
    await r.press('Why?');
    expect(r.text()).toContain('Took too long');
    expect(r.text()).toContain('Try again');
    expect(r.text()).not.toContain('built-in');
    expectHealthy(r);
  });

  it('Progress once the plan is over: the whole plan’s review and the next block, held and not-preferred lifts said', async () => {
    const coach = new Coach();
    const b = await blocks(coach);
    const { h, s, launched } = b;
    const plan = b.plans[2];
    const day = (await s.planSwap.context())?.days.find((d) => d.exercises.length > 2);
    if (plan === undefined || day === undefined) throw new Error('no plan');
    const [one, two] = [...day.exercises].reverse();
    coach.training = training((ids) => ({ headline: 'Two changes.', changes: [one, two].map((e) => ({ change: { type: 'sets' as const, day: day.name, exerciseId: ids[e?.name ?? ''] ?? '', sets: (e?.sets ?? 0) + 1 }, why: 'It gets little work.' })) }));
    await s.trainingReview.reviewNow();
    const first = await s.trainingReview.view();
    for (const c of first?.changes ?? []) expect(await s.trainingReview.apply(first?.reviewId ?? '', c.id)).toEqual({ ok: true });
    for (const date of ['2026-11-03', '2026-11-10']) {
      h.clockMs = Date.parse(`${date}T10:00:00.000Z`);
      await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 72.5, (f) => f);
    }
    h.clockMs = Date.parse('2026-11-16T09:00:00.000Z');
    // Pain on one since, and the other set to Not preferred: neither goes in, and the block says so.
    const poolId = (e: { catalogueId?: string | null } | undefined) => (/^[0-9a-f-]{36}$/.test(e?.catalogueId ?? '') ? (e?.catalogueId ?? '') : catalogueExerciseId(e?.catalogueId ?? ''));
    expect((await s.pain.flagMovement({ exerciseId: poolId(one), exerciseName: one?.name ?? '', opId: 'pain-1' })).ok).toBe(true);
    const prefs = await s.exercisePrefs.view();
    expect(await s.exercisePrefs.set({ exercise: poolId(two), preference: 'not_preferred', expectedVersion: prefs.kind === 'ready' ? prefs.version : 0, opId: 'nope-1' })).toMatchObject({ ok: true });
    coach.training = training((ids) => ({
      headline: 'You finished the plan, but missed half of it.',
      week: 'A steady finish on bench.',
      points: [
        { statement: 'Bench press moved at the end', line: 'A new best in the last week.', more: 'It came after you repeated the same weight.', show: { kind: 'lift', exerciseId: ids['Bench press'] ?? '' }, change: null },
        { statement: 'You missed sessions', line: 'Fewer than planned most weeks.', more: 'Get these in before adding more work.', show: { kind: 'sessions' }, change: null },
      ],
    }));
    await s.trainingReview.reviewNow();
    const r = await renderScreen(h, launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Start next block'));
    await r.layout(phone);
    dumpHtml(r, 'progress-plan-ended');
    for (const w of ['This plan', 'Next block', 'Not yet', 'Held · pain', 'Not preferred']) expect(r.text()).toContain(w);
    expectHealthy(r);
  });

  it('Progress with no plan: the month, and the review of up to 8 weeks; a flat lift’s line has its flat weeks marked', async () => {
    const coach = new Coach();
    const h = createHarness('2026-11-09T07:00:00.000Z', coachOf(coach));
    open.push(h);
    const launched = await h.launch();
    const s = launched.services;
    const gymId = await setUpGym(h, s);
    for (const [i, load] of [75, 80, 80, 80, 80, 80].entries()) {
      h.clockMs = Date.parse('2026-11-10T17:00:00.000Z') + i * 7 * DAY;
      await logWorkout(h, s, gymId, push(load, [6, 6, 6]));
    }
    h.clockMs = Date.parse('2026-12-20T18:30:00.000Z');
    coach.training = training((ids) => ({ headline: 'Everything is steady, bench is flat.', week: 'One push workout.', points: [{ statement: 'Bench press is flat', line: 'The same top set for weeks.', more: 'One session a week keeps it where it is.', show: { kind: 'lift', exerciseId: ids['Bench press'] ?? '' }, change: null }] }));
    await s.trainingReview.reviewNow();
    const r = await renderScreen(h, launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('bench is flat'));
    await r.layout(phone);
    dumpHtml(r, 'progress-no-plan');
    await tapPoint(r, 'Bench press is flat');
    await r.layout(phone);
    dumpHtml(r, 'progress-no-plan-open');
    // The month counts the weeks before it, so its list says what the review says; November is as it was.
    expect(r.text()).toContain('Stuck 4 weeks');
    expect(r.text()).toMatch(/Bench press\|[^|]*est\.\|Stuck\|/);
    expect(r.text()).toContain('December 2026');
    expect(r.text()).not.toContain('This block');
    expectHealthy(r);
  });

  it('build 798’s stored reviews open: its Coach review on Progress and from Earlier, and its workout review', async () => {
    const { h, launched, s } = await updated();
    open.push(h);
    const p = await renderScreen(h, launched, PastReviewsScreen, { name: 'ProgressPastReviews' }, (t) => t.includes('Weekly reviews'));
    expect(p.text()).toContain('Your main lift is flat.');
    dumpHtml(p, 'earlier');
    await p.unmount();
    const id = (await s.trainingReview.past())[0]?.reviewId ?? '';
    const r = await renderScreen(h, launched, TrainingReviewScreen, { name: 'ProgressTrainingReview', params: { reviewId: id } }, (t) => t.includes('Your main lift is flat.'));
    await r.layout(phone);
    for (const w of ['It has not moved for three weeks.', 'Applied', 'Undo']) expect(r.text()).toContain(w);
    dumpHtml(r, 'earlier-old-review');
    expectHealthy(r);
    await r.unmount();
    const sum = await summary(h, launched, WORKOUT, (t) => t.includes('A solid day.'));
    expect(sum.text()).toContain('Every set was done.');
    expectHealthy(sum);
  });

  it('Progress: every tab against the period before, and Compare off again', async () => {
    const { h, s, launched } = await blocks(new Coach());
    for (const [back, kg] of [[50, 82.4], [40, 82], [33, 81.8], [20, 81.9], [9, 81.5], [2, 81.4]] as const) {
      const card = await s.bodyweight.card('3m');
      const date = new Date(h.clockMs - back * DAY).toISOString().slice(0, 10);
      expect(await s.bodyweight.log({ value: kg, unit: 'kg', date, opId: h.ids(), expectedVersion: card?.version ?? 0 })).toEqual({ ok: true });
    }
    const r = await renderScreen(h, launched, ProgressScreen, { name: 'ProgressHome' }, (t) => t.includes('Lifts') && t.includes('This block'));
    await r.layout(phone);
    dumpHtml(r, 'progress-block');
    await r.press('This block');
    await r.press('Month');
    await r.waitFor((t) => t.includes('Compare') && t.includes('All exercises'), 'the lifts');
    dumpHtml(r, 'progress-lifts');
    expect(r.text()).toContain('September');
    await r.press('Training');
    await r.waitFor((t) => t.includes('Sets a week, by muscle'), 'Training');
    await r.layout(phone);
    dumpHtml(r, 'progress-training');
    await r.press('Body');
    await r.waitFor((t) => t.includes('bodyweight') || t.includes('Bodyweight'), 'Body');
    await r.layout(phone);
    dumpHtml(r, 'progress-body');
    expectHealthy(r);
    await r.unmount();
    const lifts = await s.progressCompare.lifts({ span: 'month', offset: 0 });
    const lift = lifts?.lifts[0];
    if (lift === undefined) throw new Error('no lift');
    const page = await renderScreen(h, launched, ExerciseDetailScreen, { name: 'ProgressExercise', params: { exerciseId: lift.exerciseId, name: lift.name, period: { span: 'month', offset: 0 }, compare: true } }, (t) => t.includes('Compare') && t.includes('est.'));
    await page.layout(phone);
    dumpHtml(page, 'lift-page');
    expectHealthy(page);
  });
});
