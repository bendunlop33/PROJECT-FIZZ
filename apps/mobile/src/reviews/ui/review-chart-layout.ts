/**
 * (build-22dec S4) Pure geometry for the Training review's lift chart and Progress's small trend lines. The canvas only
 * draws these shapes; every label is a native `Text`.
 */
export interface Pt {
  x: number;
  y: number;
}
export interface Shapes {
  width: number;
  height: number;
  baseline: number | null;
  lines: { pts: Pt[]; tone: 'main' | 'faint'; dotted: boolean }[];
  /** The likely range, fading out to the right. */
  wedge: Pt[] | null;
  dots: { x: number; y: number; r: number; tone: 'main' | 'quiet' }[];
}

export interface LiftChartInput {
  slots: number;
  series: readonly (number | null)[];
  path: readonly (number | null)[] | null;
  likely: { low: number; high: number } | null;
  goal: number | null;
}

const HEIGHT = 150;
const TOP = 30;
const BOTTOM = 132;

/** With fewer than this many weeks done there's no line, only what was lifted. */
const LINE_FROM = 2;

export function reviewChartLayout(c: LiftChartInput, width: number): Shapes & { goalY: number | null; planY: number | null; nowX: number | null } {
  const path = (c.path ?? []).filter((v): v is number => v !== null);
  const known = c.series.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
  const all = [...known.map((k) => k.v), ...path, ...(c.goal === null ? [] : [c.goal]), ...(c.likely === null ? [] : [c.likely.low, c.likely.high])];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const y = (v: number): number => (hi === lo ? (TOP + BOTTOM) / 2 : BOTTOM - ((v - lo) / (hi - lo)) * (BOTTOM - TOP));
  const x = (slot: number): number => (c.slots <= 1 ? width / 2 : 4 + (slot / (c.slots - 1)) * (width - 8));
  const last = known.at(-1) ?? null;
  const pts = known.map((k) => ({ x: x(k.i), y: y(k.v) }));
  const line = pts.length >= LINE_FROM;
  const end = pts.at(-1);
  const pathPts = (c.path ?? []).flatMap((v, i) => (v === null ? [] : [{ x: x(i), y: y(v) }]));
  return {
    width,
    height: HEIGHT,
    baseline: HEIGHT - 1,
    lines: [
      ...(c.goal === null || all.length === 0 ? [] : [{ pts: [{ x: 0, y: y(c.goal) }, { x: width, y: y(c.goal) }], tone: 'faint' as const, dotted: true }]),
      ...(pathPts.length < 2 ? [] : [{ pts: pathPts, tone: 'faint' as const, dotted: false }]),
      ...(line ? [{ pts, tone: 'main' as const, dotted: false }] : []),
    ],
    wedge: c.likely === null || end === undefined ? null : [end, { x: x(c.slots - 1), y: y(c.likely.high) }, { x: x(c.slots - 1), y: y(c.likely.low) }],
    dots: line && end !== undefined ? [{ ...end, r: 4.5, tone: 'main' }] : pts.map((p) => ({ ...p, r: 4, tone: 'quiet' as const })),
    goalY: c.goal === null || all.length === 0 ? null : y(c.goal),
    planY: pathPts.length < 2 ? null : (pathPts.at(-1)?.y ?? null),
    nowX: last === null ? null : x(last.i),
  };
}

/** A lift's trend on its row (64 x 26): the line alone; one workout is a dot. */
export function sparkLayout(points: readonly { x: number; value: number }[], width = 64, height = 26): Shapes {
  const vs = points.map((p) => p.value);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const x0 = points[0]?.x ?? 0;
  const x1 = points.at(-1)?.x ?? 1;
  const pts = points.map((p) => ({ x: x1 === x0 ? width / 2 : 3 + ((p.x - x0) / (x1 - x0)) * (width - 6), y: hi === lo ? height / 2 : height - 4 - ((p.value - lo) / (hi - lo)) * (height - 8) }));
  return { width, height, baseline: null, lines: pts.length < 2 ? [] : [{ pts, tone: 'main', dotted: false }], wedge: null, dots: pts.length === 1 && pts[0] !== undefined ? [{ ...pts[0], r: 3, tone: 'main' }] : [] };
}
