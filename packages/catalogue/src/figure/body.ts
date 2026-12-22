/**
 * Figure drawing v2 (guides v2 §3): the body as contoured segments instead of
 * capsules. `poseAt` solves the joints exactly as before (rig lengths, IK and
 * angles are unchanged) and records a `FigureBody`; this module turns it into
 * outlines, muscle-region frames and anatomical lines. Pure TypeScript.
 *
 * Segment frame (§3.2): `j0` proximal (trunk: bottom), `j1` distal (top),
 * `u` the unit axis, `s ∈ [0,1]` along it (a profile may run past either end),
 * `n` the profile's "front": the anterior normal in a side view, the lateral
 * normal in front/back views. Poses are built facing right; the projector
 * mirrors them.
 */
import { add, dist, lerp, perpCcw, scale, sub, v, type Vec } from './math';
import { convexHull, ellipsePoints, ribbonOutline } from './paths';
import { ADULT_V1_PROFILES, FAR_PROFILE_SCALE, profileAt, profileRange, type Profile, type SegmentName } from './profiles';

export type BodySide = 'Near' | 'Far';
export type BodyGroup = 'trunk' | 'legNear' | 'legFar' | 'armNear' | 'armFar';
export type SeenFrom = 'front' | 'back';

export interface BodySegment {
  name: SegmentName;
  /** null for the trunk, neck and head. */
  side: BodySide | null;
  group: BodyGroup;
  j0: Vec;
  j1: Vec;
  u: Vec;
  n: Vec;
  length: number;
  profile: Profile;
  /** Width multiplier (far limbs in a side view: 0.96). */
  widthScale: number;
  /** Drawing foreshortening of this segment (1 = in the picture plane). */
  projection: number;
  /** Trunk chain only: the normal blends to these at the ends, so the spine bends without seams. */
  nStart: Vec;
  nEnd: Vec;
  /**
   * `foreshorten` guides: how far each end is towards the camera from the
   * body, H. The segment is drawn as a solid limb (`solidOutline`).
   */
  depth?: { j0: number; j1: number };
}

export interface BodyHand {
  side: BodySide;
  group: BodyGroup;
  kind: 'fist' | 'palm';
  wrist: Vec;
  /** Fist: unit direction wrist → knuckles. Palm: forward along the surface. */
  dir: Vec;
  /** Fist: wrist → knuckles length. Palm: wrist → fingertips. */
  length: number;
  /** Palm only: the surface contact (middle of the palm). */
  contact: Vec;
  /** The forearm's front normal (the thumb sits on this side). */
  front: Vec;
  /** `foreshorten` guides: how far the fist is towards the camera; drawn as a solid, rounded fist. */
  depth?: number;
}

export interface BodyFoot {
  side: BodySide;
  group: BodyGroup;
  ankle: Vec;
  /** Foot frame: towards the toes, and up out of the sole. */
  u: Vec;
  n: Vec;
  ball: Vec;
  toe: Vec;
  /** Front view: +1 for the near (figure +x) foot, −1 for the far one. */
  sign: number;
}

export interface FigureBody {
  view: 'side' | 'front';
  seenFrom: SeenFrom;
  /** The guide's `legGroove: "wide"`: lighter leg shading (front view). */
  wideLegGroove?: boolean;
  segments: BodySegment[];
  hands: BodyHand[];
  feet: BodyFoot[];
  head: { c: Vec; rx: number; ry: number; rot: number };
}

/** Head ellipse radii (§3.5): side view front-to-back × tall; front view wide × tall. */
export const HEAD = { side: { rx: 0.056, ry: 0.063 }, front: { rx: 0.05, ry: 0.063 } } as const;
/** Fist and flat-hand drawing sizes (§3.5), H. */
export const HAND = { fistHalf: 0.017, fistHalfFront: 0.02, knuckleRadius: 0.01, thumbRadius: 0.007, palmLength: 0.095 } as const;

const unit = (d: Vec): Vec => {
  const l = Math.hypot(d.x, d.y);
  return l < 1e-12 ? v(0, 1) : scale(d, 1 / l);
};
const perpCw = (a: Vec): Vec => v(a.y, -a.x);
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
const smoothstep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Builds one segment's frame. Side view: limbs n = perpCcw(u), trunk n = perpCw(u). Front/back: lateral. */
export function makeSegment(
  view: 'side' | 'front',
  name: SegmentName,
  side: BodySide | null,
  group: BodyGroup,
  j0: Vec,
  j1: Vec,
  projection = 1,
): BodySegment {
  const u = unit(sub(j1, j0));
  const trunk = side === null;
  let n: Vec;
  if (view === 'side') n = trunk ? perpCw(u) : perpCcw(u);
  else if (trunk) n = perpCw(u);
  else n = side === 'Near' ? perpCcw(u) : perpCw(u);
  const profile = ADULT_V1_PROFILES[view === 'side' ? 'side' : 'frontBack'][name];
  const widthScale = view === 'side' && side === 'Far' ? FAR_PROFILE_SCALE : 1;
  return { name, side, group, j0, j1, u, n, length: dist(j0, j1), profile, widthScale, projection, nStart: n, nEnd: n };
}

/** Joins trunk segments into one chain: normals at each joint are the bisector of the two segments. */
export function chainTrunk(segments: BodySegment[]): void {
  for (let i = 0; i + 1 < segments.length; i += 1) {
    const a = segments[i];
    const b = segments[i + 1];
    if (a === undefined || b === undefined) continue;
    const mid = unit(add(a.n, b.n));
    a.nEnd = mid;
    b.nStart = mid;
  }
}

/** How much bigger a limb looks per H it is nearer the camera: enough to read as nearer, not a wide-angle lens. */
const PERSPECTIVE = 0.45;
const nearness = (z: number): number => 1 + PERSPECTIVE * z;

/**
 * A segment that may point at the camera: the outline of the rounded solid
 * limb, i.e. the hull of a disc at each station of its profile. Side on it is
 * the usual shape; end on it is the limb's cross-section, never a stump.
 */
function solidOutline(seg: BodySegment): Vec[] {
  const depth = seg.depth ?? { j0: 0, j1: 0 };
  const pts: Vec[] = [];
  // From the joint itself: the profile's taper above the shoulder would stand up as a knob once the arm points forwards.
  for (const s of sampleS(seg.profile, Math.max(0, profileRange(seg.profile)[0]))) {
    const { p, n } = frameAt(seg, s);
    const w = widthsAt(seg, s);
    const k = nearness(lerp(depth.j0, depth.j1, Math.min(1, Math.max(0, s))));
    const c = add(p, scale(n, (k * (w.front - w.back)) / 2));
    pts.push(...ellipsePoints(c, (k * (w.front + w.back)) / 2, (k * (w.front + w.back)) / 2, 0, 16));
  }
  return convexHull(pts);
}

/** A segment's closed outline: solid in a `foreshorten` guide, else its flat profile. */
export const segmentOutline = (seg: BodySegment): Vec[] => (seg.depth === undefined ? chainOutline([seg]) : solidOutline(seg));

const BLEND = 0.25;

/**
 * Per-segment memo of `frameAt` and `widthsAt` by `s`: one frame's outline,
 * regions, shading and lines sample the same stations many times (the bake's
 * single largest cost, guides review B2). Segments are built per frame and
 * not changed once their trunk chain is joined (`chainTrunk`, before any
 * drawing), and callers never mutate the results.
 */
const frameMemo = new WeakMap<BodySegment, Map<number, { p: Vec; n: Vec }>>();
const widthMemo = new WeakMap<BodySegment, Map<number, { front: number; back: number }>>();

/** Axis point and front normal at `s` (the normal blends to the chain bisectors near trunk joints). */
export function frameAt(seg: BodySegment, s: number): { p: Vec; n: Vec } {
  let memo = frameMemo.get(seg);
  if (memo === undefined) {
    memo = new Map();
    frameMemo.set(seg, memo);
  }
  const hit = memo.get(s);
  if (hit !== undefined) return hit;
  const out = frameAtUncached(seg, s);
  memo.set(s, out);
  return out;
}

function frameAtUncached(seg: BodySegment, s: number): { p: Vec; n: Vec } {
  const p = add(seg.j0, scale(seg.u, s * seg.length));
  let n = seg.n;
  if (s < BLEND && seg.nStart !== seg.n) n = unit(add(scale(seg.nStart, 1 - smoothstep(Math.max(0, s) / BLEND)), scale(seg.n, smoothstep(Math.max(0, s) / BLEND))));
  else if (s > 1 - BLEND && seg.nEnd !== seg.n) {
    const k = smoothstep((Math.min(1, s) - (1 - BLEND)) / BLEND);
    n = unit(add(scale(seg.n, 1 - k), scale(seg.nEnd, k)));
  }
  return { p, n };
}

export function widthsAt(seg: BodySegment, s: number): { front: number; back: number } {
  let memo = widthMemo.get(seg);
  if (memo === undefined) {
    memo = new Map();
    widthMemo.set(seg, memo);
  }
  const hit = memo.get(s);
  if (hit !== undefined) return hit;
  const w = profileAt(seg.profile, s);
  const out = { front: w.front * seg.widthScale, back: w.back * seg.widthScale };
  memo.set(s, out);
  return out;
}

/**
 * A point in segment coordinates: `x ∈ [−1, 1]` across the segment, +1 on the
 * front edge (side view; lateral in front/back views), −1 on the back
 * (medial) edge, 0 on the axis. `inset` pulls an edge point inwards.
 */
export function segmentPoint(seg: BodySegment, s: number, x: number, inset = 0): Vec {
  const { p, n } = frameAt(seg, s);
  const w = widthsAt(seg, s);
  const off = x >= 0 ? x * Math.max(0, w.front - inset) : x * Math.max(0, w.back - inset);
  return add(p, scale(n, off));
}

/** Station-aligned samples along a profile range (stations plus midpoints), so curves follow every bulge. */
export function sampleS(profile: Profile, from?: number, to?: number): number[] {
  const [a, b] = profileRange(profile);
  const lo = from ?? a;
  const hi = to ?? b;
  const xs = new Set<number>([lo, hi]);
  profile.forEach((st, i) => {
    if (st.s > lo && st.s < hi) xs.add(st.s);
    const nxt = profile[i + 1];
    if (nxt !== undefined) {
      const m = (st.s + nxt.s) / 2;
      if (m > lo && m < hi) xs.add(m);
    }
  });
  return [...xs].sort((p, q) => p - q);
}

/** Semicircle-like cap points between two edge points, bulging `depth` along `dir` (excludes the ends). */
function capPoints(c: Vec, nrm: Vec, dir: Vec, halfWidth: number, depth: number, from: 1 | -1): Vec[] {
  return [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4].map((a) => add(c, add(scale(nrm, from * Math.cos(a) * halfWidth), scale(dir, Math.sin(a) * depth))));
}

/**
 * Closed outline of a run of segments sharing one edge chain (§3.2): along
 * the front edge, an end cap, back along the back edge, a start cap. One
 * segment for a limb; pelvis + lumbar + thorax for the trunk (§3.5).
 * `capDepth` flattens a cap (0–1 of its half-width); limbs use round caps.
 */
export function chainOutline(chain: readonly BodySegment[], caps: { start: number; end: number } = { start: 1, end: 1 }): Vec[] {
  const parts = chainParts(chain, caps);
  return parts === null ? [] : [...parts.front, ...parts.endCap, ...parts.back, ...parts.startCap];
}

/**
 * A limb segment's outline without its proximal cap, as an open path: along
 * the front edge, round the distal cap, back along the back edge. The M/L
 * contour strokes arm segments with it, so no line is drawn across the
 * shoulder or inside the elbow where the segment joins its parent (ADR 0015).
 */
export function openSegmentOutline(seg: BodySegment): Vec[] {
  const parts = chainParts([seg], { start: 1, end: 1 });
  return parts === null ? [] : [...parts.front, ...parts.endCap, ...parts.back];
}

/** The pieces of `chainOutline`: front edge (proximal → distal), end cap, back edge (distal → proximal), start cap. */
function chainParts(chain: readonly BodySegment[], caps: { start: number; end: number }): { front: Vec[]; endCap: Vec[]; back: Vec[]; startCap: Vec[] } | null {
  const front: Vec[] = [];
  const back: Vec[] = [];
  chain.forEach((seg, i) => {
    const ss = sampleS(seg.profile);
    for (const s of ss) {
      // Shared joints: the next segment starts where this one ends; keep one sample.
      if (i > 0 && s <= 0 && seg.profile[0] !== undefined && seg.profile[0].s >= 0) continue;
      front.push(segmentPoint(seg, s, 1));
      back.push(segmentPoint(seg, s, -1));
    }
  });
  const first = chain[0];
  const last = chain[chain.length - 1];
  if (first === undefined || last === undefined) return null;
  const [s0] = profileRange(first.profile);
  const [, s1] = profileRange(last.profile);
  const endF = widthsAt(last, s1);
  const endFrame = frameAt(last, s1);
  const endC = add(endFrame.p, scale(endFrame.n, (endF.front - endF.back) / 2));
  const endHalf = (endF.front + endF.back) / 2;
  const startF = widthsAt(first, s0);
  const startFrame = frameAt(first, s0);
  const startC = add(startFrame.p, scale(startFrame.n, (startF.front - startF.back) / 2));
  const startHalf = (startF.front + startF.back) / 2;
  return {
    front,
    endCap: capPoints(endC, endFrame.n, last.u, endHalf, endHalf * caps.end, 1),
    back: back.reverse(),
    startCap: capPoints(startC, startFrame.n, scale(first.u, -1), startHalf, startHalf * caps.start, -1),
  };
}

/** One edge of a segment between `from` and `to` (x = +1 front, −1 back), shifted inwards by `inset`. */
export function edgeCurve(seg: BodySegment, x: 1 | -1, from?: number, to?: number, inset = 0): Vec[] {
  return sampleS(seg.profile, from, to).map((s) => segmentPoint(seg, s, x, inset));
}

/** Fist (§3.5): a rounded box from the wrist to the knuckles, plus a thumb on the front side. */
export function handContours(hand: BodyHand, view: 'side' | 'front'): Vec[][] {
  if (hand.kind === 'palm') {
    // Flat hand: a tapered slab from the wrist down onto the surface and forward to the fingertips.
    const surfaceY = hand.contact.y;
    const heel = v(hand.contact.x - 0.012, surfaceY + 0.007);
    const dy = hand.wrist.y - (surfaceY + 0.004);
    const reach = Math.sqrt(Math.max(0, HAND.palmLength ** 2 - dy * dy));
    const tip = v(hand.wrist.x + reach * Math.sign(hand.dir.x || 1), surfaceY + 0.004);
    const slab = ribbonOutline([hand.wrist, heel, tip], [0.009, 0.007, 0.004]);
    const thumb = ribbonOutline([v(lerp(hand.wrist.x, heel.x, 0.5), surfaceY + 0.012), v(heel.x + 0.01 * Math.sign(hand.dir.x || 1), surfaceY + 0.01)], [HAND.thumbRadius * 0.8, HAND.thumbRadius * 0.7]);
    return [slab, thumb];
  }
  const half = view === 'front' ? HAND.fistHalfFront : HAND.fistHalf;
  if (hand.depth !== undefined) {
    // A solid fist: rounded from every side, a little wider at the knuckles.
    const r = half * nearness(hand.depth);
    const end = add(hand.wrist, scale(hand.dir, Math.max(0, hand.length - r)));
    return [convexHull([...ellipsePoints(hand.wrist, r * 0.85, r * 0.85, 0, 16), ...ellipsePoints(end, r * 1.08, r * 1.08, 0, 16)])];
  }
  const L = hand.length;
  const u = hand.dir;
  // The box's thumb side follows the forearm's front, whichever way the hand points.
  const nn = dot(perpCcw(u), hand.front) >= 0 ? perpCcw(u) : perpCw(u);
  const at = (s: number, x: number): Vec => add(add(hand.wrist, scale(u, s * L)), scale(nn, x));
  const h = (s: number): number => half * (s < 0.4 ? lerp(0.85, 1, s / 0.4) : lerp(1, 0.94, (s - 0.4) / 0.6));
  const r = Math.min(HAND.knuckleRadius, L * 0.3);
  const box: Vec[] = [];
  for (const s of [0, 0.2, 0.4, 0.6]) box.push(at(s, h(s)));
  const hk = h(1);
  const rs = r / L;
  // Knuckle corners: quarter arcs of radius r.
  for (const a of [0, Math.PI / 4, Math.PI / 2]) box.push(at(1 - rs + (Math.sin(a) * r) / L, hk - r + Math.cos(a) * r));
  for (const a of [Math.PI / 2, (3 * Math.PI) / 4, Math.PI]) box.push(at(1 - rs + (Math.sin(a) * r) / L, -hk + r + Math.cos(a) * r));
  for (const s of [0.6, 0.4, 0.2, 0]) box.push(at(s, -h(s)));
  box.push(at(-0.12, 0));
  const thumb = ribbonOutline([at(0.3, h(0.3) - 0.003), at(0.7, h(0.7) - 0.004)], [HAND.thumbRadius, HAND.thumbRadius * 0.85]);
  return view === 'front' ? [box] : [box, thumb];
}

/** Training-shoe outline in the foot frame (§3.5): x towards the toes, y up, origin at the ankle. */
export const SHOE_OUTLINE: readonly [number, number][] = [
  [-0.046, -0.039],
  [0.02, -0.039],
  [0.085, -0.039],
  [0.113, -0.031],
  [0.108, -0.022],
  [0.085, -0.018],
  [0.04, -0.002],
  [0.014, 0.014],
  [-0.03, 0.01],
  [-0.052, -0.02],
];
const BALL_X = 0.085;
const SOLE_Y = -0.039;
export const SOLE_BAND = 0.008;

/** The foot frame and the toe frame (toes bend at the ball, as in v1). */
function footMapper(foot: BodyFoot): (x: number, y: number) => Vec {
  const toeU = unit(sub(foot.toe, foot.ball));
  const toeN = dot(perpCcw(toeU), foot.n) >= 0 ? perpCcw(toeU) : perpCw(toeU);
  const ballBottom = add(add(foot.ankle, scale(foot.u, BALL_X)), scale(foot.n, SOLE_Y));
  return (x, y) => {
    if (x <= BALL_X) return add(add(foot.ankle, scale(foot.u, x)), scale(foot.n, y));
    return add(add(ballBottom, scale(toeU, x - BALL_X)), scale(toeN, y - SOLE_Y));
  };
}

export function footContour(foot: BodyFoot, view: 'side' | 'front'): Vec[] {
  if (view === 'front') {
    const cx = foot.ankle.x + 0.012 * foot.sign;
    const top = foot.ankle.y + 0.004;
    const bottom = foot.ankle.y - 0.039;
    if (foot.u.y !== 0) {
      // A body lying across the picture: the same foot, turned with its shin.
      const at = (x: number, y: number): Vec => add(foot.ankle, add(scale(foot.u, x), scale(foot.n, y)));
      return [at(-0.03, 0.004), at(0.03, 0.004), at(0.04, -0.023), at(0.045, -0.033), at(0.036, -0.039), at(-0.036, -0.039), at(-0.045, -0.033), at(-0.04, -0.023)];
    }
    return [v(cx - 0.03, top), v(cx + 0.03, top), v(cx + 0.04, bottom + 0.016), v(cx + 0.045, bottom + 0.006), v(cx + 0.036, bottom), v(cx - 0.036, bottom), v(cx - 0.045, bottom + 0.006), v(cx - 0.04, bottom + 0.016)];
  }
  const m = footMapper(foot);
  return SHOE_OUTLINE.map(([x, y]) => m(x, y));
}

/** Sole band (§3.5): a strip along the bottom of the shoe. */
export function soleBand(foot: BodyFoot, view: 'side' | 'front'): Vec[] {
  if (view === 'front') {
    const cx = foot.ankle.x + 0.012 * foot.sign;
    const bottom = foot.ankle.y - 0.039;
    if (foot.u.y !== 0) {
      const at = (x: number, y: number): Vec => add(foot.ankle, add(scale(foot.u, x), scale(foot.n, y)));
      return [at(-0.044, -0.039 + SOLE_BAND), at(0.044, -0.039 + SOLE_BAND), at(0.045, -0.033), at(0.036, -0.039), at(-0.036, -0.039), at(-0.045, -0.033)];
    }
    return [v(cx - 0.044, bottom + SOLE_BAND), v(cx + 0.044, bottom + SOLE_BAND), v(cx + 0.045, bottom + 0.006), v(cx + 0.036, bottom), v(cx - 0.036, bottom), v(cx - 0.045, bottom + 0.006)];
  }
  const m = footMapper(foot);
  const t = SOLE_BAND;
  return [m(-0.05, SOLE_Y + 0.006), m(-0.046, SOLE_Y), m(0.02, SOLE_Y), m(BALL_X, SOLE_Y), m(0.113, -0.031), m(0.109, -0.031 + t * 0.6), m(BALL_X, SOLE_Y + t), m(0.02, SOLE_Y + t), m(-0.049, SOLE_Y + t)];
}

export function headContour(body: FigureBody): Vec[] {
  const h = body.head;
  return ellipsePoints(h.c, h.rx, h.ry, h.rot, 16);
}

/** The trunk chain (pelvis → lumbar → thorax) and the neck. */
export function trunkSegments(body: FigureBody): BodySegment[] {
  return body.segments.filter((s) => s.side === null && s.name !== 'neck');
}

/** Trunk outline caps: the buttocks round off; the front view's pelvis bottom stays flat between the thighs. */
export function trunkOutline(body: FigureBody): Vec[] {
  let out = trunkOutlineCache.get(body);
  if (out === undefined) {
    out = chainOutline(trunkSegments(body), { start: body.view === 'side' ? 0.55 : 0.25, end: 0.6 });
    trunkOutlineCache.set(body, out);
  }
  return [...out];
}
/** The fillets and the trunk contour all start from the trunk outline: built once per body. */
const trunkOutlineCache = new WeakMap<FigureBody, Vec[]>();

/** Every closed contour of a body group, in drawing order within the group. */
export function groupContours(body: FigureBody, group: BodyGroup): Vec[][] {
  if (group === 'trunk') {
    const neck = body.segments.find((s) => s.name === 'neck');
    const fillet = neckFillet(body);
    const crease = hipCreaseFill(body);
    const girdle = shoulderGirdle(body);
    return [trunkOutline(body), ...(girdle ? [girdle] : []), ...(crease ? [crease] : []), ...(neck ? [chainOutline([neck])] : []), ...(fillet ? [fillet] : []), headContour(body)];
  }
  const out: Vec[][] = [];
  const fillet = group === 'legNear' ? hipFillet(body) : null;
  if (fillet !== null) out.push(fillet);
  const knee = group === 'legNear' || group === 'legFar' ? kneeCreaseFill(body, group === 'legNear' ? 'Near' : 'Far') : null;
  if (knee !== null) out.push(knee);
  for (const seg of body.segments) if (seg.group === group) out.push(segmentOutline(seg));
  for (const f of body.feet) if (f.group === group) out.push(footContour(f, body.view));
  for (const h of body.hands) if (h.group === group) out.push(...handContours(h, body.view));
  return out;
}

export const BODY_GROUPS: readonly BodyGroup[] = ['trunk', 'legNear', 'legFar', 'armNear', 'armFar'];

/** Shoulder joint disc of the girdle patch, H. */
const GIRDLE_RADIUS = 0.024;

/**
 * Front and back views of a `foreshorten` guide: the shoulders themselves,
 * from the top of the ribcage out to both shoulder joints, so an arm that
 * points at the camera grows out of a shoulder instead of floating beside the chest.
 */
function shoulderGirdle(body: FigureBody): Vec[] | null {
  if (body.view !== 'front') return null;
  const arms = body.segments.filter((s) => s.name === 'upperArm' && s.depth !== undefined);
  const thorax = body.segments.find((s) => s.name === 'thorax');
  if (arms.length === 0 || thorax === undefined) return null;
  return convexHull([...arms.flatMap((a) => ellipsePoints(a.j0, GIRDLE_RADIUS, GIRDLE_RADIUS, 0, 16)), segmentPoint(thorax, 0.62, 1), segmentPoint(thorax, 0.62, -1)]);
}

/** Neck fillet reach: trunk outline within this distance of the neck base (side, front/back view), and the neck's edges up to this share of its length. */
const NECK_FILLET_RADIUS = { side: 0.075, front: 0.1 } as const;
const NECK_FILLET_S = 0.5;

/**
 * A convex patch from the top of the trunk outline (the trapezius in a side
 * view, the shoulder line from the front or back) up the neck's lower half,
 * drawn with the trunk, so the neck rises out of the shoulders in one slope
 * instead of standing on them as a tube with a collar (visual review, round 4).
 */
export function neckFillet(body: FigureBody): Vec[] | null {
  const neck = body.segments.find((s) => s.name === 'neck');
  if (neck === undefined) return null;
  const base = neck.j0;
  const r = body.view === 'side' ? NECK_FILLET_RADIUS.side : NECK_FILLET_RADIUS.front;
  // Only the outline at or above the neck base's level along the trunk (not the chest or back further down).
  const top = trunkOutline(body).filter((p) => dist(p, base) < r && dot(sub(p, base), neck.u) > -r * 0.45);
  if (top.length < 2) return null;
  const up = [...edgeCurveOf(neck, 1, 0, NECK_FILLET_S), ...edgeCurveOf(neck, -1, 0, NECK_FILLET_S)];
  return convexHull([...top, ...up]);
}

/** Hip fillet reach: buttock outline within this distance of the hip joint, and the thigh's back edge over this share of its length. */
const FILLET_RADIUS = 0.16;
const FILLET_THIGH_S = 0.35;

/**
 * Side view: a convex patch from the buttock's back outline to the top of the
 * near thigh's back edge, drawn with the near leg, so the glute blends into
 * the thigh instead of meeting it with a notch (review of 10 Oct 2026). Its
 * outline is the leg's, so the silhouette stroke runs round it without a
 * seam. Null in front/back views or without a near thigh.
 */
export function hipFillet(body: FigureBody): Vec[] | null {
  if (body.view !== 'side') return null;
  const thigh = body.segments.find((s) => s.name === 'thigh' && s.side === 'Near');
  const pelvis = body.segments.find((s) => s.name === 'pelvis');
  if (thigh === undefined || pelvis === undefined) return null;
  const hip = thigh.j0;
  // Behind the pelvis axis (its front normal points the other way) and near the hip joint.
  const buttock = trunkOutline(body).filter((p) => dist(p, hip) < FILLET_RADIUS && dot(sub(p, hip), pelvis.n) < 0);
  if (buttock.length < 2) return null;
  const back = edgeCurveOf(thigh, -1, 0, FILLET_THIGH_S);
  return convexHull([...buttock, ...back, hip]);
}

/** Hip crease fill: reach from the hip joint at full size, and the hip flexion (degrees) over which it grows to it. */
const CREASE_RADIUS = 0.2;
const CREASE_FLEXION: readonly [number, number] = [70, 110];
const CREASE_THIGH_S = 0.7;

/** Near hip flexion in degrees (0 = thigh in line with the pelvis), from the drawn segments. */
export function hipFlexion(body: FigureBody): number {
  const thigh = body.segments.find((s) => s.name === 'thigh' && s.side === 'Near');
  const pelvis = body.segments.find((s) => s.name === 'pelvis');
  if (thigh === undefined || pelvis === undefined) return 0;
  return 180 - (Math.acos(Math.max(-1, Math.min(1, dot(thigh.u, pelvis.u)))) * 180) / Math.PI;
}

/**
 * Side view, deep hip flexion: a convex patch from the belly to the top of the
 * near thigh's front edge, drawn with the trunk (under the near leg and over
 * the trunk's colour), so the fold reads as soft
 * tissue meeting rather than a background-coloured wedge cut into the body
 * (visual review, round 4). It grows in with the flexion (none below 70°),
 * so it never pops. Null in front/back views or without a near thigh.
 */
export function hipCreaseFill(body: FigureBody): Vec[] | null {
  if (body.view !== 'side') return null;
  const thigh = body.segments.find((s) => s.name === 'thigh' && s.side === 'Near');
  const pelvis = body.segments.find((s) => s.name === 'pelvis');
  if (thigh === undefined || pelvis === undefined) return null;
  const grow = smoothstep((hipFlexion(body) - CREASE_FLEXION[0]) / (CREASE_FLEXION[1] - CREASE_FLEXION[0]));
  const r = CREASE_RADIUS * grow;
  if (r < 0.02) return null;
  const hip = thigh.j0;
  // In front of the pelvis axis and near the hip joint: the belly side of the fold.
  const belly = trunkOutline(body).filter((p) => dist(p, hip) < r && dot(sub(p, hip), pelvis.n) > 0);
  const front = edgeCurveOf(thigh, 1, 0, CREASE_THIGH_S).filter((p) => dist(p, hip) < r);
  if (belly.length < 2 || front.length < 2) return null;
  return convexHull([...belly, ...front, hip]);
}

/** Knee crease fill: reach from the fold's apex at full size, and the knee flexion (degrees) over which it grows to it. */
const KNEE_CREASE_RADIUS = 0.03;
const KNEE_CREASE_FLEXION: readonly [number, number] = [80, 130];

/** Where two polylines first cross (null if they don't). */
function crossing(a: readonly Vec[], b: readonly Vec[]): Vec | null {
  for (let i = 1; i < a.length; i += 1) {
    const p = a[i - 1] as Vec;
    const r = sub(a[i] as Vec, p);
    for (let j = 1; j < b.length; j += 1) {
      const q = b[j - 1] as Vec;
      const sv = sub(b[j] as Vec, q);
      const den = r.x * sv.y - r.y * sv.x;
      if (Math.abs(den) < 1e-12) continue;
      const qp = sub(q, p);
      const t = (qp.x * sv.y - qp.y * sv.x) / den;
      const u = (qp.x * r.y - qp.y * r.x) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return add(p, scale(r, t));
    }
  }
  return null;
}

/**
 * Side view, a deeply bent knee (either leg): the inside of the fold, where
 * the back of the thigh meets the calf, is rounded off by a small convex patch
 * at the apex, so it reads as a soft crease instead of a sharp V notch (the
 * split squat's rear knee; visual review, round 4). Grows in with the
 * flexion, none below 80°.
 */
export function kneeCreaseFill(body: FigureBody, side: BodySide): Vec[] | null {
  if (body.view !== 'side') return null;
  const thigh = body.segments.find((s) => s.name === 'thigh' && s.side === side);
  const shank = body.segments.find((s) => s.name === 'shank' && s.side === side);
  if (thigh === undefined || shank === undefined) return null;
  const flex = (Math.acos(Math.max(-1, Math.min(1, dot(thigh.u, shank.u)))) * 180) / Math.PI;
  const r = KNEE_CREASE_RADIUS * smoothstep((flex - KNEE_CREASE_FLEXION[0]) / (KNEE_CREASE_FLEXION[1] - KNEE_CREASE_FLEXION[0]));
  if (r < 0.004) return null;
  const tb = edgeCurveOf(thigh, -1, 0.3, 1);
  const sb = edgeCurveOf(shank, -1, 0, 0.7);
  const apex = crossing(tb, sb);
  if (apex === null) return null;
  // Each edge's direction away from the apex, measured a little way along it (the edges curve).
  const away = (pts: readonly Vec[], dir: Vec): Vec => {
    const far = pts.filter((p) => dot(sub(p, apex), dir) > 1.5 * r).sort((p, q) => dist(p, apex) - dist(q, apex))[0];
    return far === undefined ? dir : unit(sub(far, apex));
  };
  return filletPatch(apex, away(tb, scale(thigh.u, -1)), away(sb, shank.u), r);
}

/**
 * The patch that rounds off the corner between two edges leaving `apex` along
 * `dA` and `dB` (unit vectors): apex, the tangent point on each edge `reach`
 * from the apex, and the concave arc between them.
 */
export function filletPatch(apex: Vec, dA: Vec, dB: Vec, reach: number): Vec[] | null {
  const c = Math.max(-1, Math.min(1, dot(dA, dB)));
  const half = Math.acos(c) / 2;
  if (half < 0.05 || half > 1.45) return null;
  const rr = reach * Math.tan(half);
  const bis = unit(add(dA, dB));
  const centre = add(apex, scale(bis, rr / Math.sin(half)));
  const ta = add(apex, scale(dA, reach));
  const tb = add(apex, scale(dB, reach));
  const a0 = Math.atan2(ta.y - centre.y, ta.x - centre.x);
  let a1 = Math.atan2(tb.y - centre.y, tb.x - centre.x);
  // The short way round (the side facing the apex).
  while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
  while (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
  const arc: Vec[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const a = a0 + ((a1 - a0) * i) / 8;
    arc.push(add(centre, v(Math.cos(a) * rr, Math.sin(a) * rr)));
  }
  return [apex, ...arc];
}


/** `edgeCurve` without the forward reference (defined below). */
function edgeCurveOf(seg: BodySegment, x: 1 | -1, from: number, to: number): Vec[] {
  return sampleS(seg.profile, from, to).map((s) => segmentPoint(seg, s, x));
}

/**
 * What the M/L outline contour strokes for a group: closed contours, except
 * arm segments, which are open (`openSegmentOutline`) so the arm joins the
 * shoulder and the forearm joins the upper arm without a stroked seam. The
 * arm's edges over the torso are real occlusion edges and keep their line.
 */
export function groupStrokeContours(body: FigureBody, group: BodyGroup): { open: Vec[][]; closed: Vec[][] } {
  if (group !== 'armNear' && group !== 'armFar') return { open: [], closed: groupContours(body, group) };
  const open: Vec[][] = [];
  for (const seg of body.segments) if (seg.group === group) open.push(seg.depth === undefined ? openSegmentOutline(seg) : segmentOutline(seg));
  const closed: Vec[][] = [];
  for (const h of body.hands) if (h.group === group) closed.push(...handContours(h, body.view));
  return { open, closed };
}

/** Every outline point of the figure (bounds, collision reports). */
export function bodyOutlinePoints(body: FigureBody): Vec[] {
  return BODY_GROUPS.flatMap((g) => groupContours(body, g).flat());
}
