import { createGuardedLoader } from '../../guide/guarded-load';
import type { BodyMapCanvas } from './BodyMapCanvas';

/** Skia for the body map, required on first draw so a Skia failure becomes the plain list, never a crashed screen. */
export const loadBodyMapCanvas = createGuardedLoader(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberate lazy, guarded load
  const mod = require('./BodyMapCanvas') as { BodyMapCanvas: typeof BodyMapCanvas };
  return mod.BodyMapCanvas;
});
