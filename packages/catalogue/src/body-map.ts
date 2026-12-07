import type { Gender } from '@fizz/schemas';

import figuresJson from '../data/body-map/figures.json';

/**
 * The body map's artwork: muscle-region SVG path data (MIT, see `data/body-map/NOTICE.md`), front and back, male and
 * female. Colours are not here: they come from the muscle's state (`fillStep` in `@fizz/domain`).
 */
export interface BodyMapRegion {
  slug: string;
  /** `muscle` regions are coloured by their group; `skin` and `hair` are the plain silhouette. */
  role: 'muscle' | 'skin' | 'hair';
  /** The weekly-sets group (`Chest`, `Back`, ...), `Forearms` (no range: grey), null for skin and hair. */
  group: string | null;
  d: readonly string[];
}

export interface BodyMapFigure {
  regions: readonly BodyMapRegion[];
  /** Our own side-on hands. */
  hands: readonly string[];
  /** minX, minY, maxX, maxY of the artwork, in path units. */
  bounds: readonly [number, number, number, number];
}

export type BodyMapSide = 'front' | 'back';

const figures = (figuresJson as unknown as { figures: Record<string, BodyMapFigure> }).figures;

/** The figure for Profile gender (male when unset: no prompt) and side. */
export function bodyMapFigure(gender: Gender | undefined, side: BodyMapSide): BodyMapFigure {
  const f = figures[`${gender === 'female' ? 'female' : 'male'}_${side}`];
  if (f === undefined) throw new Error('body map data missing');
  return f;
}
