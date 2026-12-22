import { createGuardedLoader } from '../../guide/guarded-load';
import type { ShapesCanvas } from './ShapesCanvas';

/** Skia on first draw, as Progress's other charts: a failure costs the drawing, not the screen. */
export const loadShapesCanvas = createGuardedLoader(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberate lazy, guarded load
  const mod = require('./ShapesCanvas') as { ShapesCanvas: typeof ShapesCanvas };
  return mod.ShapesCanvas;
});
