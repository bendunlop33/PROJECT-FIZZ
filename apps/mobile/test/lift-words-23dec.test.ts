import { afterEach, describe, expect, it } from 'vitest';

import type { CoachModelPort, ModelEvent, ModelRequest } from '@fizz/coach';
import { LIFT_VERDICT_WORD } from '@fizz/domain';

import { apply, benWithBlocks, DAY, logPlanDay } from './block-seed';
import { CONNECTED, toolCall, trainingAnswer } from './coach-model';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/** (Ben, 22 Dec, coach-review §4) One rule: the same stored workouts give one word in every place that says how a lift is going. */
class Coach implements CoachModelPort {
  asked = '';
  async *stream(r: ModelRequest): AsyncIterable<ModelEvent> {
    await Promise.resolve();
    if (typeof r.toolChoice !== 'object' || r.toolChoice.name !== 'training_review') {
      yield { type: 'error', error: 'unavailable' };
      return;
    }
    this.asked = r.input.map((i) => (i.type === 'message' ? i.content : '')).join('\n');
    yield* toolCall('training_review', trainingAnswer({ headline: 'A look at bench.' }));
  }
}
let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});

describe('list, lift page, block page, review picture and the coach’s facts', () => {
  it.each([
    ['down', [90, 85, 82.5, 80, 80], 'bad'],
    ['stuck', [77.5, 80, 80, 80, 80], 'warn'],
    ['flat', [80, 80, 80], 'warn'],
    ['up', [80, 82.5, 85, 87.5, 90], 'good'],
  ] as const)('%s', async (want, loads, tone) => {
    const model = new Coach();
    const h = createHarness('2026-10-05T07:00:00.000Z', { coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });
    open.push(h);
    const { services: s } = await h.launch();
    const gymId = await setUpGym(h, s);
    await apply(h, s, { weeks: 6, effort: 'standard', focus: 'muscle' });
    const first = Date.parse('2026-10-06T10:00:00.000Z');
    for (const [i, load] of loads.entries()) {
      h.clockMs = first + i * 7 * DAY;
      await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [1, 2, 3].map(() => ({ load, reps: 6, rpe: 8 })) }]);
    }
    // The Sunday evening of the last week trained.
    h.clockMs = Date.parse('2026-10-11T18:30:00.000Z') + (loads.length - 1) * 7 * DAY;
    const word = LIFT_VERDICT_WORD[want];

    // The block's list and page.
    const row = (await s.blockProgress.thisBlock(null))?.rows.find((r) => r.name === 'Bench press');
    if (row === undefined) throw new Error('bench is not in the block');
    expect({ up: row.gain, stuck: row.stalled, down: row.down, flat: !row.gain && !row.stalled && !row.down }).toEqual({ up: false, stuck: false, down: false, flat: false, [want]: true });
    const pill = (await s.blockProgress.liftDetail(null, row.exerciseId))?.view.pill;
    expect(pill?.tone).toBe({ up: 'up', stuck: 'stalled', down: 'down', flat: 'neutral' }[want]);

    // The calendar list and the lift's page, over a period that holds all of it.
    const choice = { span: '6m', offset: 0 } as const;
    const listed = (await s.progressCompare.lifts(choice))?.lifts.find((l) => l.exerciseId === row.exerciseId);
    const page = (await s.progressCompare.lift({ exerciseId: row.exerciseId }, choice))?.lift;
    for (const l of [listed, page]) expect(l).toMatchObject({ verdict: want, stuck: want === 'stuck' });

    // The review: its picture, and what the coach was told.
    expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'reviewed' });
    const v = await s.trainingReview.view();
    expect(v?.lifts.find((l) => l.exerciseId === row.exerciseId)?.status).toEqual({ word, tone });
    const told = model.asked.split('\n').find((l) => l.trim().startsWith('Bench press (')) ?? '';
    expect(told).toContain(`trend ${word}`);
    if (want === 'down' || want === 'stuck') {
      expect(told).toContain(`status ${word}`);
      expect(model.asked).toContain(`Bench press (${want === 'down' ? 'going down' : 'no new best for about 3 weeks'})`);
    }
  });

  it('a falling lift with planned weights ahead of it is Down to the coach and in the picture, never Behind', async () => {
    const model = new Coach();
    const b = await benWithBlocks({ coach: { model: () => model, connection: () => Promise.resolve(CONNECTED) } });
    open.push(b.h);
    const { h, s } = b;
    const plan = b.plans[2];
    if (plan === undefined) throw new Error('no plan');
    h.clockMs = Date.parse('2026-11-03T10:00:00.000Z');
    await logPlanDay(h, s, b.gymId, plan.routineId, plan.mainId, 70, () => 2);
    h.clockMs = Date.parse('2026-11-08T18:30:00.000Z');
    expect((await s.blockProgress.thisBlock(null))?.rows.find((r) => r.exerciseId === plan.mainId)?.down).toBe(true);
    expect(await s.trainingReview.reviewNow()).toMatchObject({ kind: 'reviewed' });
    const lift = (await s.trainingReview.view())?.lifts.find((l) => l.exerciseId === plan.mainId);
    expect(lift?.chart.path).not.toBeNull();
    expect(lift?.status).toEqual({ word: 'Down', tone: 'bad' });
    expect(model.asked).toMatch(/Bench press \(.*; status Down; trend Down/);
  });

  it('stuck counts the weeks before the month it is in, for this month only', async () => {
    const h = createHarness('2026-09-28T07:00:00.000Z');
    open.push(h);
    const { services: s } = await h.launch();
    const gymId = await setUpGym(h, s);
    for (const [i, load] of [77.5, 80, 80, 80, 80, 80].entries()) {
      h.clockMs = Date.parse('2026-09-29T10:00:00.000Z') + i * 7 * DAY;
      await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load, reps: 6, rpe: 8 }] }]);
    }
    const of = async (offset: number) => (await s.progressCompare.lifts({ span: 'month', offset }))?.lifts[0];
    // One workout in November so far.
    expect(await of(0)).toMatchObject({ stuck: true, change: { text: 'Flat' } });
    expect(await of(-1)).toMatchObject({ stuck: false });
  });
});
