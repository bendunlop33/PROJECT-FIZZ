import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TodayScreen } from '../../src/screens/TodayScreen';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * (progress-visuals-7dec §7, threaded onto Today's Recent per Ben's repeated request) Today's Recent reuses the
 * same per-workout body-map thumbnail as History's feed: a workout row carries one, an activity row doesn't.
 * `benWithHistory` seeds four empty-start workouts (no plan), so each thumbnail reads the fallback (worked muscles
 * green, the rest grey).
 */
let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

describe('Today Recent: workout thumbnails', () => {
  it('a workout row in Recent carries a body-map thumbnail', async () => {
    const ben = await benWithHistory(h);
    const r = await renderScreen(h, ben.launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Recent'));
    await r.waitFor((t) => t.includes('Full body'), 'recent rows');
    // Recent's leading content for a workout row is a Canvas (the body-map thumbnail), same as History's.
    const canvases = r.all((n) => n.type === 'Canvas');
    expect(canvases.length).toBeGreaterThan(0);
    expectHealthy(r);
    await r.unmount();
  });

  it('an activity row in Recent carries no thumbnail', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await s.setup.saveUnits('kg');
    await s.setup.saveGym({ gymId: h.ids(), name: 'Main Gym', draft: s.coachingKnowledge.buildGymDraft('commercial', 'kg') });
    await s.setup.complete();
    const today = s.now().utc.slice(0, 10);
    const add = await s.activities.add({ id: h.ids(), fields: { kind: 'run', status: 'done', date: today, durationS: 1800, distanceM: 5000, effort: null }, opId: h.ids() });
    if (!add.ok) throw new Error(`activity not added: ${add.reason} ${add.message}`);
    const r = await renderScreen(h, launched, TodayScreen, { name: 'Today' }, (t) => t.includes('Recent'));
    await r.waitFor((t) => t.includes('Run') || t.includes('run'), 'the activity row');
    // The activity row's leading content is the plain recent mark (a small coloured dot/ring), never a Canvas.
    const canvases = r.all((n) => n.type === 'Canvas');
    expect(canvases).toHaveLength(0);
    expectHealthy(r);
    await r.unmount();
  });
});
