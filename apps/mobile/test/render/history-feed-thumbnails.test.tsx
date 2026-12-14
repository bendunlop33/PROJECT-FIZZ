import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { HistoryScreen } from '../../src/screens/history/HistoryScreen';
import type { Harness } from '../harness';
import { expectHealthy, renderScreen } from './render-screen';
import { benWithHistory, harness } from './seed';

/**
 * (docs/design/progress-visuals-7dec.md §7) The feed's workout thumbnail: a small body-map figure per workout row,
 * part of the row's own tap target. `benWithHistory` seeds an empty-start workout history (no plan on the day), so
 * each thumbnail reads the fallback: worked muscles green, the rest grey (no plan to fall short of).
 */
let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

describe('History feed: workout thumbnails', () => {
  it('a logged workout row carries a body-map thumbnail alongside its title and sets', async () => {
    const ben = await benWithHistory(h);
    const r = await renderScreen(h, ben.launched, HistoryScreen, { name: 'ProgressHistory' }, (t) => t.includes('This week') || t.includes('Oct'));
    await r.waitFor((t) => t.includes('Bench press, Incline dumbbell press'), 'history rows');
    // Each workout row's leading content is a Canvas (the body-map thumbnail), not an SF Symbol icon.
    const canvases = r.all((n) => n.type === 'Canvas');
    expect(canvases.length).toBeGreaterThan(0);
    expectHealthy(r);
    await r.unmount();
  });
});
