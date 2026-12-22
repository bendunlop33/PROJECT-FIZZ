/**
 * Small screen-side rules shared across screens (first made for the Workout
 * overview, workout-overview.md, retired 22 Oct). Pure, so they run on
 * Linux. Nothing here computes a target, marker or duration.
 */

/** At AX1 and above (RN font scale ≈ 1.6+): strips and rows stack, the tiles collapse. */
export const AX_FONT_SCALE = 1.6;

/** Where a stat value was seen wrapping in its column (onTextLayout): the window width and font scale then. */
export interface StripWrap {
  width: number;
  fontScale: number;
}

/**
 * Whether the stat strip stacks (OV14; review r2 S2): at AX sizes, or once a
 * value (`≈ 19:05`) was measured wrapping in its column at this width and
 * text size, which can happen from xLarge up. Sticky for that width and
 * scale, so the strip doesn't flip back when the stacked values (full
 * width, one line) report no wrap.
 */
export function statStripStacked(p: { ax: boolean; width: number; fontScale: number; wrappedAt: StripWrap | null }): boolean {
  if (p.ax) return true;
  return p.wrappedAt !== null && p.wrappedAt.width === p.width && p.wrappedAt.fontScale === p.fontScale;
}
