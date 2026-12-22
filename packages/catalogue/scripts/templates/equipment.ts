/** Machines, benches and racks composed from the building-block props (`cushion`, `frame`, `block`, `lever`). */
import type { Guide } from '../../src/figure/guide-schema.ts';
import { v, type Vec } from '../../src/figure/math.ts';
import { backPad, r4 } from './kit.ts';

export type Props = Guide['props'];
type Points = [number, number][];
const pts = (...p: [number, number][]): Points => p.map(([x, y]) => [r4(x), r4(y)]);

/** Flat bench: pad top at `h`, from `x` for `length`. */
export const flatBench = (x: number, length: number, h: number): Props => [{ id: 'bench', type: 'bench', x: r4(x), length: r4(length), height: r4(h) }];

/** Seat pad with a leg; its surface at `h`. */
export const seat = (x: number, length: number, h: number): Props => [
  { id: 'seat', type: 'cushion', x: r4(x), y: r4(h), length, angleDeg: 0 },
  { id: 'seatLeg', type: 'frame', points: pts([x + length * 0.5, h - 0.05], [x + length * 0.5, 0.006]) },
];

/** Back pad behind a trunk leaning `lean`, with a post to the floor. */
export function backRest(hip: Vec, lean: number, from: number, to: number): Props {
  const p = backPad(hip, lean, from, to);
  return [
    { id: 'back', type: 'cushion', ...p },
    { id: 'backPost', type: 'frame', points: pts([p.x + 0.06 * (hip.x - p.x) - 0.03, p.y - 0.07], [Math.min(p.x, hip.x - 0.1) - 0.03, 0.006], [hip.x + 0.1, 0.006]) },
  ];
}

/** Smith machine: the bar's rail (behind the bar), feet, and the safety stop under its lowest point. */
export const smithFrame = (x: number, top: number, stopY: number): Props => [
  { id: 'railA', type: 'frame', points: pts([x - 0.012, 0.01], [x - 0.012, top]), width: 0.008, faint: true },
  { id: 'railB', type: 'frame', points: pts([x + 0.012, 0.01], [x + 0.012, top]), width: 0.008, faint: true },
  { id: 'railFoot', type: 'frame', points: pts([x - 0.2, 0.008], [x + 0.2, 0.008]) },
  { id: 'railTop', type: 'frame', points: pts([x - 0.05, top], [x + 0.05, top]) },
  { id: 'stop', type: 'block', x: r4(x - 0.03), y: r4(stopY - 0.022), w: 0.06, h: 0.022, layer: 'back', solid: false },
];

/** Power rack behind the figure: two faint uprights, and a pin the bar rests on when `pinY` is given. */
export const rack = (x0: number, x1: number, top: number, pinY: number): Props => [
  { id: 'rackA', type: 'frame', points: pts([x0, 0.01], [x0, top]), width: 0.022, faint: true },
  { id: 'rackB', type: 'frame', points: pts([x1, 0.01], [x1, top]), width: 0.022, faint: true },
  { id: 'pin', type: 'block', x: r4(x0), y: r4(pinY - 0.024), w: r4(x1 - x0), h: 0.024, layer: 'back', solid: false },
];

/** A thin mat under the floor line. */
export const mat = (x: number, w: number): Props => [{ id: 'mat', type: 'block', x: r4(x), y: -0.014, w: r4(w), h: 0.014, solid: false }];

export const barbell = (plates: 'none' | 'small' | 'medium' | 'large', anchor: Extract<Props[number], { type: 'barbell' }>['anchor'] = { kind: 'keyframed' }, more: { gripHalfWidth?: number; bar?: 'ez' | 'trap' } = {}): Props => [{ id: 'bar', type: 'barbell', plates, anchor, ...more }];

export const dumbbells = (size: 'small' | 'medium' | 'large', seen: 'end' | 'side', turns = false): Props =>
  (['far', 'near'] as const).map((hand) => ({ id: hand === 'near' ? 'dbNear' : 'dbFar', type: 'dumbbell', size, seen, ...(turns ? { turns: true } : {}), anchor: { kind: 'hand', hand } }));

export { pts, v };
