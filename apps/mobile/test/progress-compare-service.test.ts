import { afterEach, describe, expect, it } from 'vitest';

import { benWithBlocks, DAY } from './block-seed';
import { createHarness, logWorkout, setUpGym, type Harness } from './harness';

/** Progress against the period before, in the whole app on real SQLite, offline (build-22dec S4). */
let open: Harness[] = [];
afterEach(async () => {
  for (const h of open) await h.cleanup();
  open = [];
});

describe('Progress compared', () => {
  it('the Lifts list, one lift, Training and Body for a month and the one before', async () => {
    const b = await benWithBlocks();
    open.push(b.h);
    const { s } = b;
    const month = { span: 'month', offset: 0 } as const;
    const list = await s.progressCompare.lifts(month);
    expect(list?.bar.previousLabel).toBe('Sep');
    const main = list?.lifts[0];
    expect(main?.exerciseId).toBe(b.plans[2]?.mainId);
    expect(main).toMatchObject({ unit: 'kg', estimate: true });
    expect(main?.change?.tone).toBe('up');
    expect(main?.points?.length).toBe(4);
    const one = await s.progressCompare.lift({ exerciseId: main?.exerciseId ?? '', measure: 'weight' }, month);
    expect(one?.lift).toMatchObject({ measure: 'weight', best: 70, estimate: false });
    const training = await s.progressCompare.training(month);
    const bar = (await s.progress.training(month))?.view?.headlines;
    // The same buckets the chart draws.
    expect(training?.sessions.now?.map((p) => p.value)).toEqual(bar?.sessions.series.map((p) => p.value));
    expect(training?.sessions.previous).not.toBeNull();
    // Nothing weighed: null, not a flat line.
    expect(await s.progressCompare.body(month)).toMatchObject({ now: null, previous: null, change: null });
    expect(await s.progressCompare.lift({ exerciseId: 'nope' }, month)).toBeNull();
  });

  it('a new workout shows at once; a week view leaves an untrained week blank', async () => {
    const h = createHarness('2026-10-13T07:00:00.000Z');
    open.push(h);
    const { services: s } = await h.launch();
    const gymId = await setUpGym(h, s);
    const week = { span: 'week', offset: 0 } as const;
    expect((await s.progressCompare.lifts(week))?.lifts).toEqual([]);
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 80, reps: 5, rpe: 8 }] }]);
    expect((await s.progressCompare.lifts(week))?.lifts[0]).toMatchObject({ name: 'Bench press', change: null, previousChange: null, previous: null });
    h.clockMs += 7 * DAY;
    await logWorkout(h, s, gymId, [{ exercise: 'Bench press', sets: [{ load: 82.5, reps: 5, rpe: 8 }] }]);
    expect((await s.progressCompare.lifts(week))?.lifts[0]?.change?.tone).toBe('up');
    h.clockMs += 14 * DAY;
    expect((await s.progressCompare.lifts(week))?.lifts[0]).toMatchObject({ best: null, change: null, points: null, previous: null });
  });

  it('bodyweight: both periods and the change of the 7-day average', async () => {
    const h = createHarness('2026-10-13T07:00:00.000Z');
    open.push(h);
    const { services: s } = await h.launch();
    await setUpGym(h, s);
    for (const [i, [date, value]] of ([['2026-09-15', 80], ['2026-10-10', 81]] as const).entries()) {
      const v = (await s.bodyweight.card('all'))?.version ?? 1;
      expect(await s.bodyweight.log({ value, unit: 'kg', date, opId: `w${String(i)}`, expectedVersion: v })).toEqual({ ok: true });
    }
    const body = await s.progressCompare.body({ span: 'month', offset: 0 });
    expect(body).toMatchObject({ unit: 'kg', change: { value: 1, tone: 'up' } });
    expect(body?.now).toHaveLength(1);
    expect(body?.previous).toHaveLength(1);
  });
});
