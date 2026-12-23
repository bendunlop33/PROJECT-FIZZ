/**
 * Authoring kit for template guides: turns a movement written as a function of
 * rep progress into `guide.json` keyframes. Dev tooling only, never shipped;
 * the app plays the keyframes it writes.
 *
 * A movement is `out(p)`: the whole pose at progress p, 0 at the start
 * position and 1 at the far one. Keys are sampled along it and each key's time
 * is the inverse of the player's minimum-jerk progress, so every joint follows
 * one shared, smooth motion and stops only where the rep stops (ADR 0015).
 * `back(p)` is the way home when it differs (a lunge's push back); otherwise
 * it is the same path in reverse.
 *
 * Arms are solved in 3D (`arm3`): the true upper-arm and forearm lengths with
 * the hands at their real width, projected to the picture. That gives the
 * foreshortening factors, so limb lengths are right in every view by
 * construction rather than tuned by eye.
 */
import type { Guide, Keyframe, Projection } from '../../src/figure/guide-schema.ts';
import { solveTrunk, segmentAnchor, type Trunk } from '../../src/figure/pose.ts';
import { add, angleFromDown, fromUp, minimumJerkInverse, rad, scale, v, wrapDeg, type Vec } from '../../src/figure/math.ts';
import { ADULT_V1, JOINT_NAMES, type JointName } from '../../src/figure/rig.ts';
import type { MotionConfig } from '../../src/figure/motion-metrics.ts';

export const R = ADULT_V1;
/** Upper arm, and elbow to the middle of the grip. */
export const UPPER = R.upperArm;
export const FORE = R.forearm + R.grip;
export const ARM = UPPER + FORE;
export const LEG = R.thigh + R.shank;
/** Hip joint to shoulder joint along a straight trunk. */
export const HIP_TO_SHOULDER = R.pelvis + R.lumbar + R.thorax * R.shoulderAt;
/** Hip–shoulder line to the back of the outline: a pad this far behind the spine line touches back and hips. */
export const BACK_DEPTH = 0.068;
export const FRONT_DEPTH = 0.06;
/** Shoulder joint from the midline. */
export const SHOULDER_Z = R.front.shoulderHalf;

export type Ik = NonNullable<Keyframe['ik']>;
export interface Frame {
  root: { x: number; y: number; pelvisDeg: number };
  joints?: Partial<Record<JointName, number>>;
  shoulderLift?: number;
  ik?: Ik;
  props?: Record<string, { x?: number; y?: number; s?: number }>;
  projection?: Projection;
}

/** One stop-to-stop part of a movement with more than two of them (step, drop, rise, step back). */
export interface Stage {
  /** The pose from the last stop (0) to this one (1). */
  move: (p: number) => Frame;
  ms: number;
  /** Still time at this stop. */
  hold?: number;
  samples?: readonly number[];
  /** Label and caption of the stop this part ends at (null: caption only, the brief has no such position; the last part ends at `start`). */
  end?: readonly [label: string | null, caption: string];
  /** Labelled pass key at `p`, one of the samples (a drive that runs on without stopping). */
  mid?: { p: number; label: string; caption: string };
  /** The same keys as an earlier part, backwards. */
  reverses?: number;
  /** Part of the effort (muscle emphasis). */
  work?: boolean;
}

export interface GuideSpec {
  key: string;
  view?: Guide['view'];
  seenFrom?: Guide['seenFrom'];
  facing?: Guide['facing'];
  props: Guide['props'];
  out: (p: number) => Frame;
  back?: (p: number) => Frame;
  /** Stepping lifts: these parts in order instead of `out` and `back` (`out` is then the first of them, `ms` unused). */
  stages?: readonly Stage[];
  /** Progress of the pass keys on the way out (default quarters) and back (default the same, mirrored). */
  samples?: readonly number[];
  backSamples?: readonly number[];
  start: readonly [label: string, caption: string];
  end: readonly [label: string, caption: string];
  /** Labelled pass keys; `p` must be one of the samples. */
  mid?: { p: number; label: string; caption: string };
  backMid?: { p: number; label?: string; caption: string };
  ms: { out: number; hold: number; back: number; startHold?: number };
  /** Which half is the effort. */
  work: 'out' | 'back';
  /**
   * Walking: the whole cycle on a floor that scrolls `scroll` H, as keys at
   * these times instead of `out` and `back` (`t` 0–1; labels where the brief has a position).
   */
  gait?: { scroll: number; ms: number; keys: readonly { t: number; frame: Frame; label?: string; caption?: string }[]; work: readonly { from: number; to: number }[] };
  drive?: Guide['drive'];
  /** Front view standing: see `legGroove` in the guide schema. */
  legGroove?: 'wide';
  /** Limbs that point at the camera: see `foreshorten` in the guide schema. */
  foreshorten?: Guide['foreshorten'];
  /** A static hold: `out` is one breath (0 = the held position), `start` its label; `end` isn't used. */
  hold?: true;
  projection?: Projection;
  focus?: Omit<NonNullable<Guide['focus']>, 'workPhase'>;
  /** Prop whose path is drawn on the still key positions. */
  trace?: string;
  checks: Omit<Guide['checks'], 'romProfile'> & { romProfile?: Guide['checks']['romProfile'] };
  summary: string;
  motion: MotionConfig;
}

export const lerp = (a: number, b: number, s: number): number => a + (b - a) * s;
export const mix = (a: Vec, b: Vec, s: number): Vec => v(lerp(a.x, b.x, s), lerp(a.y, b.y, s));
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** Smooth 0 → 1 between a and b. */
export const smoothstep = (a: number, b: number, x: number): number => {
  const s = clamp01((x - a) / (b - a));
  return s * s * (3 - 2 * s);
};
export const polar = (c: Vec, r: number, deg: number): Vec => v(c.x + r * Math.cos(rad(deg)), c.y + r * Math.sin(rad(deg)));
/** Root of a monotone function on [lo, hi]. */
export function solve(f: (x: number) => number, lo: number, hi: number): number {
  let [a, b] = [lo, hi];
  const fa = f(a);
  if (fa * f(b) > 0) throw new Error(`No solution between ${lo} and ${hi}: ${fa}, ${f(b)}`);
  for (let i = 0; i < 80; i += 1) {
    const m = (a + b) / 2;
    if (f(m) * fa > 0) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** Trunk joints for a frame. */
export function trunkOf(f: Pick<Frame, 'root' | 'joints' | 'shoulderLift'>, view: Guide['view'] = 'side'): Trunk {
  const joints = Object.fromEntries(JOINT_NAMES.map((j) => [j, f.joints?.[j] ?? 0])) as Record<JointName, number>;
  return solveTrunk({ root: f.root, joints, shoulderLift: f.shoulderLift ?? 0 }, view);
}
export const onTrunk = (t: Trunk, segment: 'pelvis' | 'lumbar' | 'thorax' | 'neck', at: number, front: number): Vec => segmentAnchor(t, segment, at, 0, front);

/** Forward and up-the-spine directions of a straight trunk leaning `lean` (0 = upright, −90 = on the back, head left). */
export const frontOf = (lean: number): Vec => v(Math.cos(rad(lean)), -Math.sin(rad(lean)));

/** A back pad (surface) behind a straight trunk leaning `lean`, from `from` to `to` H up the spine from the hip. */
export function backPad(hip: Vec, lean: number, from: number, to: number, depth = BACK_DEPTH): { x: number; y: number; length: number; angleDeg: number } {
  const behind = scale(frontOf(lean), -depth);
  const top = add(add(hip, scale(fromUp(lean), to)), behind);
  // Runs from its top down, so the body is on its left.
  return { x: r4(top.x), y: r4(top.y), length: r4(to - from), angleDeg: r2(wrapDeg(-90 - lean)) };
}

/** Hip from a planted ankle: shin leaning `shin` forward, knee flexed `knee`. */
export const hipFrom = (ankle: Vec, shin: number, knee: number): Vec => add(add(ankle, scale(fromUp(shin), R.shank)), scale(fromUp(shin - knee), R.thigh));

/** Ankle of a foot whose ball is at `ball` with the heel raised by `sole` degrees. */
export function ankleOnBall(ball: Vec, sole: number): Vec {
  const u = v(Math.cos(rad(sole)), -Math.sin(rad(sole)));
  const n = v(-u.y, u.x);
  return add(add(ball, scale(u, -R.foot.ball)), scale(n, R.foot.ankleHeight));
}

export interface Arm3 {
  /** Elbow in the picture. */
  elbow: Vec;
  k: { arm: number; fore: number };
  bend: 'ccw' | 'cw';
  /** Real elbow flexion, degrees. */
  flexion: number;
  /** Elbow distance from the midline (side view) or in front of the shoulder (front view). */
  depth: number;
}

/**
 * A real arm from shoulder to hand. `zS`, `zH`: depth of each out of the
 * picture (side view: distance from the midline; front view: in front of the
 * body). The elbow goes as far towards `toward` as the bone lengths allow, e.g.
 * straight down for a press, so the forearm stays under the bar.
 */
export function arm3(S: Vec, H: Vec, zS: number, zH: number, toward: readonly [number, number, number]): Arm3 {
  const d = [H.x - S.x, H.y - S.y, zH - zS] as const;
  const L = Math.hypot(...d);
  if (L > ARM) throw new Error(`Arm can't reach: ${L.toFixed(4)} > ${ARM.toFixed(4)}`);
  const u = d.map((x) => x / L);
  const a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
  const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
  const along = dot(toward, u);
  const w = toward.map((x, i) => x - along * (u[i] ?? 0));
  const wl = Math.hypot(...w) || 1;
  const at = (o: number, i: number): number => o + a * (u[i] ?? 0) + (h * (w[i] ?? 0)) / wl;
  const elbow = v(at(S.x, 0), at(S.y, 1));
  const k = { arm: Math.hypot(elbow.x - S.x, elbow.y - S.y) / UPPER, fore: Math.hypot(H.x - elbow.x, H.y - elbow.y) / FORE };
  const cross = (H.x - S.x) * (elbow.y - S.y) - (H.y - S.y) * (elbow.x - S.x);
  const cosE = (UPPER * UPPER + FORE * FORE - L * L) / (2 * UPPER * FORE);
  return { elbow, k: { arm: Math.min(1, k.arm), fore: Math.min(1, k.fore) }, bend: cross > 0 ? 'ccw' : 'cw', flexion: 180 - (Math.acos(Math.max(-1, Math.min(1, cosE))) * 180) / Math.PI, depth: at(zS, 2) };
}

/** Both arms with the same projection. */
export const bothArms = (a: Arm3): Projection => ({ armNear: a.k.arm, armFar: a.k.arm, forearmNear: a.k.fore, forearmFar: a.k.fore });
export const bothHands = (h: NonNullable<Ik['handNear']>): Ik => ({ handNear: h, handFar: h });
/** Side-view feet flat on the floor, the far one a touch behind so both read. */
export const flatFeet = (x: number, y = 0, farBehind = 0.012): Ik => ({ footNear: { x, y, planted: true }, footFar: { x: x - farBehind, y, planted: true } });
/** Angle of a segment from straight down. */
export const angleOf = (a: Vec, b: Vec): number => angleFromDown(v(b.x - a.x, b.y - a.y));

export const r4 = (n: number): number => Number(n.toFixed(4)) + 0;
export const r2 = (n: number): number => Number(n.toFixed(2)) + 0;

/**
 * The same movement timed partly by how far something travels (`measure`, e.g.
 * the bar's height) instead of only by joint angle, so the bar doesn't crawl
 * where the joints still turn but it hardly rises (near lockout).
 */
export function timedBy(move: (p: number) => Frame, measure: (f: Frame) => number, share = 0.5): (p: number) => Frame {
  const a = measure(move(0));
  const b = measure(move(1));
  const progress = (q: number): number => (1 - share) * q + (share * (measure(move(q)) - a)) / (b - a);
  return (p) => move(p <= 0 ? 0 : p >= 1 ? 1 : solve((q) => progress(q) - p, 0, 1));
}

/** Every keyed coordinate of a frame (positions only, in H). */
function coordinates(f: Frame): Record<string, number> {
  const out: Record<string, number> = { 'root.x': f.root.x, 'root.y': f.root.y };
  for (const [id, q] of Object.entries(f.props ?? {})) for (const [n, x] of Object.entries(q)) out[`${id}.${n}`] = x;
  for (const [id, q] of Object.entries(f.ik ?? {})) for (const n of ['x', 'y'] as const) {
    const x = q?.[n];
    if (typeof x === 'number') out[`${id}.${n}`] = x;
  }
  for (const [id, q] of Object.entries(f.ik ?? {})) if (q != null && 'soleDeg' in q && typeof q.soleDeg === 'number') out[`${id}.sole`] = q.soleDeg / 100;
  return out;
}

/** Sample points with one at each place where a coordinate turns round (an arc's extreme): the interpolation is only smooth through a turn that is a key. */
export function withTurns(move: (p: number) => Frame, samples: readonly number[], fixed?: number): number[] {
  const N = 400;
  const at = Array.from({ length: N + 1 }, (_, i) => coordinates(move(i / N)));
  const turns: number[] = [];
  for (const c of Object.keys(at[0] ?? {})) {
    const y = at.map((o) => o[c] ?? 0);
    if (Math.max(...y) - Math.min(...y) < 5e-4) continue;
    for (let i = 1; i < N; i += 1) {
      const [l, m, r] = [y[i - 1] ?? 0, y[i] ?? 0, y[i + 1] ?? 0];
      if ((m - l) * (r - m) <= 0 && (m !== l || m !== r)) if (!turns.some((q) => Math.abs(q - i / N) < 0.03) && i / N > 0.04 && i / N < 0.96) turns.push(i / N);
    }
  }
  return [...samples.filter((p) => p === fixed || !turns.some((q) => Math.abs(q - p) < 0.1)), ...turns].sort((x, y) => x - y);
}

/** The circle through `a` and `b` whose centre is `d` to the left (or, negative, the right) of a → b, and the short arc along it. */
export function arcBetween(a: Vec, b: Vec, d: number): { pivot: Vec; at: (p: number) => Vec } {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const u = v((b.x - a.x) / l, (b.y - a.y) / l);
  const pivot = add(mix(a, b, 0.5), v(-u.y * d, u.x * d));
  const ang = (q: Vec): number => (Math.atan2(q.y - pivot.y, q.x - pivot.x) * 180) / Math.PI;
  const [r, a0] = [Math.hypot(a.x - pivot.x, a.y - pivot.y), ang(a)];
  const turn = wrapDeg(ang(b) - a0);
  return { pivot, at: (p) => polar(pivot, r, a0 + turn * p) };
}

/** Centre of the circle through three points. */
export function circleThrough(a: Vec, b: Vec, c: Vec): Vec {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const sq = (q: Vec): number => q.x * q.x + q.y * q.y;
  return v((sq(a) * (b.y - c.y) + sq(b) * (c.y - a.y) + sq(c) * (a.y - b.y)) / d, (sq(a) * (c.x - b.x) + sq(b) * (a.x - c.x) + sq(c) * (b.x - a.x)) / d);
}

/* ---------- Spec → guide.json ---------- */

/** `fine`: joint angles to 5 places, so a foot swung by joint angles lands exactly where its planted contact holds it; foot positions to 6, so one planted on a moving floor keeps the floor's speed. */
const round = (f: Frame, minLeg = 0.2, fine = false): Frame => ({
  root: { x: r4(f.root.x), y: r4(f.root.y), pelvisDeg: r2(f.root.pelvisDeg) },
  joints: Object.fromEntries(Object.entries(f.joints ?? {}).map(([k, x]) => [k, fine && /^(hip|knee|ankle)/.test(k) ? Number(x.toFixed(5)) + 0 : r2(x)])),
  ...(f.shoulderLift === undefined ? {} : { shoulderLift: r4(f.shoulderLift) }),
  ...(f.ik === undefined
    ? {}
    : { ik: Object.fromEntries(Object.entries(f.ik).map(([k, t]) => [k, t === null ? null : Object.fromEntries(Object.entries(t as Record<string, unknown>).map(([n, x]) => [n, typeof x === 'number' ? (n.endsWith('Deg') ? r2(x) : fine && n === 'x' ? Number(x.toFixed(6)) + 0 : r4(x)) : x]))])) }),
  ...(f.props === undefined ? {} : { props: Object.fromEntries(Object.entries(f.props).map(([k, q]) => [k, Object.fromEntries(Object.entries(q).map(([n, x]) => [n, r4(x)]))])) }),
  ...(f.projection === undefined ? {} : { projection: Object.fromEntries(Object.entries(f.projection).map(([k, x]) => [k, r4(Math.max(k.startsWith('leg') ? minLeg : 0.2, Math.min(1, x ?? 1)))])) }),
});

/** Only what changed since the previous key (values carry forward). */
function changes(cur: Record<string, unknown>, prev: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(cur)) {
    const y = prev[k];
    if (typeof x === 'object' && x !== null && typeof y === 'object' && y !== null) {
      const d = changes(x as Record<string, unknown>, y as Record<string, unknown>);
      if (Object.keys(d).length > 0) out[k] = d;
    } else if (x !== y) out[k] = x;
  }
  return out;
}

/** Cycle length: whole tenths of a second (the player's frame grid), 2–6 s. */
function cycleMs(ms: GuideSpec['ms']): number {
  return Math.min(6000, Math.max(2000, Math.round(((ms.startHold ?? 0) + ms.out + ms.hold + ms.back) / 100) * 100));
}

/** Keys, length and work phases of a movement in more than two parts. */
function stagedKeys(s: GuideSpec, stages: readonly Stage[]): { keys: Record<string, unknown>[]; durationMs: number; work: { from: number; to: number }[] } {
  const total = stages.reduce((t, x) => t + x.ms + (x.hold ?? 0), s.ms.startHold ?? 0);
  const durationMs = Math.min(6000, Math.max(2000, Math.round(total / 100) * 100));
  const holdMs = (ms: number): number => Math.round((ms * durationMs) / total);
  const keys: Record<string, unknown>[] = [];
  const work: { from: number; to: number }[] = [];
  const spans: { first: number; last: number }[] = [];
  let prev: Record<string, unknown> = {};
  const push = (t: number, extra: Record<string, unknown>, f: Frame): void => {
    const cur = round(f, 0.2, true) as unknown as Record<string, unknown>;
    keys.push({ t: r4(t), ...extra, ...changes(cur, prev), ease: 'smooth' });
    prev = cur;
  };
  push(0, { label: s.start[0], caption: s.start[1], ...(s.ms.startHold ? { holdMs: holdMs(s.ms.startHold) } : {}) }, s.out(0));
  let at = (s.ms.startHold ?? 0) / total;
  stages.forEach((stage, i) => {
    const from = at;
    const to = i === stages.length - 1 ? 1 : from + stage.ms / total;
    const first = keys.length - 1;
    const named = { ...(stage.end === undefined ? {} : { ...(stage.end[0] === null ? {} : { label: stage.end[0] }), caption: stage.end[1] }), ...(stage.hold ? { holdMs: holdMs(stage.hold) } : {}) };
    const next = stages[i + 1];
    const nextStart = next === undefined ? null : next.reverses === undefined ? next.move(0) : next.move(1);
    // The stop takes the next part's IK (a foot leaves or lands there) and keeps this part's joint angles, so both sides meet at one pose.
    const stopAt = (f: Frame): Frame => ({ ...f, joints: { ...(nextStart?.joints ?? {}), ...(f.joints ?? {}) }, ...(nextStart?.ik === undefined ? {} : { ik: { ...(f.ik ?? {}), ...nextStart.ik } }) });
    const mirror = stage.reverses === undefined ? undefined : spans[stage.reverses];
    if (mirror !== undefined) {
      const source = stage.samples ?? [0.25, 0.5, 0.75];
      source.map((p) => 1 - p).reverse().forEach((p, j) => keys.push({ t: r4(from + (to - from) * minimumJerkInverse(p)), sameAs: mirror.last - 1 - j, ease: 'smooth' }));
      prev = {};
      push(to, { pass: false, ...named }, stopAt(stage.move(0)));
    } else {
      for (const p of stage.samples ?? [0.25, 0.5, 0.75]) push(from + (to - from) * minimumJerkInverse(p), { pass: true, ...(stage.mid?.p === p ? { label: stage.mid.label, caption: stage.mid.caption } : {}) }, stage.move(p));
      push(to, { pass: false, ...named }, stopAt(stage.move(1)));
    }
    spans.push({ first, last: keys.length - 1 });
    if (stage.work === true) work.push({ from: r4(from), to: r4(to) });
    at = to + (stage.hold ?? 0) / total;
  });
  keys.pop();
  keys.push({ t: 1, sameAs: 0 });
  return { keys, durationMs, work };
}

function gaitKeys(gait: NonNullable<GuideSpec['gait']>): Record<string, unknown>[] {
  let prev: Record<string, unknown> = {};
  const keys = gait.keys.map((k) => {
    const cur = round(k.frame, 0.2, true) as unknown as Record<string, unknown>;
    const out = { t: r4(k.t), ...(k.label === undefined ? {} : { label: k.label }), ...(k.caption === undefined ? {} : { caption: k.caption }), ...changes(cur, prev), ease: 'smooth' };
    prev = cur;
    return out;
  });
  return [...keys, { t: 1, sameAs: 0 }];
}

export function buildGuide(s: GuideSpec): Record<string, unknown> {
  const total = (s.ms.startHold ?? 0) + s.ms.out + s.ms.hold + s.ms.back;
  const durationMs = cycleMs(s.ms);
  const at = (ms: number): number => ms / total;
  const holdMs = (ms: number): number => Math.round((ms * durationMs) / total);
  const A0 = at(s.ms.startHold ?? 0);
  const B0 = A0 + at(s.ms.out);
  const A1 = B0 + at(s.ms.hold);
  const outP = withTurns(s.out, s.samples ?? [0.25, 0.5, 0.75], s.mid?.p);
  const backP = s.backSamples ?? (s.back === undefined ? outP.map((p) => 1 - p).reverse() : [0.25, 0.5, 0.75]);
  // The way back's caption goes on the key nearest to where it was asked for.
  const captionP = s.backMid === undefined ? null : [...backP].sort((x, y) => Math.abs(x - (s.backMid?.p ?? 0)) - Math.abs(y - (s.backMid?.p ?? 0)))[0];
  const keys: Record<string, unknown>[] = [];
  let prev: Record<string, unknown> = {};
  const push = (t: number, extra: Record<string, unknown>, f: Frame): void => {
    const cur = round(f, s.foreshorten?.legs === true ? 0.02 : 0.2) as unknown as Record<string, unknown>;
    keys.push({ t: r4(t), ...extra, ...changes(cur, prev), ease: 'smooth' });
    prev = cur;
  };
  push(0, { label: s.start[0], caption: s.start[1], ...(s.ms.startHold ? { holdMs: holdMs(s.ms.startHold) } : {}) }, s.out(0));
  for (const p of outP) push(A0 + (B0 - A0) * minimumJerkInverse(p), { pass: true, ...(s.mid?.p === p ? { label: s.mid.label, caption: s.mid.caption } : {}) }, s.out(p));
  push(B0, { ...(s.hold === true ? {} : { label: s.end[0], caption: s.end[1] }), holdMs: holdMs(s.ms.hold) }, s.out(1));
  for (const p of backP) {
    const t = r4(A1 + (1 - A1) * minimumJerkInverse(p));
    const extra = s.backMid !== undefined && p === captionP ? { ...(s.backMid.label === undefined ? {} : { label: s.backMid.label }), caption: s.backMid.caption } : {};
    const mirror = s.back === undefined ? outP.findIndex((q) => Math.abs(q - (1 - p)) < 1e-9) : -1;
    if (mirror >= 0) keys.push({ t, sameAs: mirror + 1, ...extra, ease: 'smooth' });
    else push(t, { pass: true, ...extra }, s.back === undefined ? s.out(1 - p) : s.back(p));
  }
  keys.push({ t: 1, sameAs: 0 });
  const staged = s.gait !== undefined ? { keys: gaitKeys(s.gait), durationMs: s.gait.ms, work: [...s.gait.work] } : s.stages === undefined ? null : stagedKeys(s, s.stages);
  const work = staged?.work ?? [s.hold === true ? { from: 0, to: 1 } : s.work === 'out' ? { from: r4(A0), to: r4(B0) } : { from: r4(A1), to: 1 }];
  return {
    schemaVersion: 1,
    exerciseKey: s.key,
    extends: null,
    rig: R.id,
    view: s.view ?? 'side',
    facing: s.facing ?? 'right',
    units: 'bodyHeight',
    durationMs: staged?.durationMs ?? durationMs,
    loop: 'cycle',
    ...(s.gait === undefined ? { motion: 'phases' } : {}),
    ...(s.hold === undefined ? {} : { hold: s.hold }),
    ...(s.drive === undefined ? {} : { drive: s.drive }),
    ground: s.gait === undefined ? { y: 0, scrollPerCycle: 0 } : { y: 0, scrollPerCycle: s.gait.scroll, matchFloorSpeed: true },
    ...(s.projection === undefined ? {} : { projection: s.projection }),
    ...(s.seenFrom === undefined ? {} : { seenFrom: s.seenFrom }),
    ...(s.legGroove === undefined ? {} : { legGroove: s.legGroove }),
    ...(s.foreshorten === undefined ? {} : { foreshorten: s.foreshorten }),
    props: s.props,
    keyframes: staged?.keys ?? keys,
    ...(s.trace === undefined ? {} : { overlays: [{ type: 'path', of: s.trace, showIn: ['static'] }] }),
    focus: { workPhase: work, ...(s.focus ?? {}) },
    checks: { ...s.checks, romProfile: s.checks.romProfile ?? 'adult-default' },
    a11y: { summary: s.summary },
    review: { status: 'draft', renderedWith: 'fizz-figure@0.2.0' },
  };
}

/** One keyframe, prop or field a line: small diffs, and the size stays near the minified one. */
export function guideText(g: Record<string, unknown>): string {
  const line = (x: unknown): string => JSON.stringify(x);
  const body = Object.entries(g).map(([k, x]) => (Array.isArray(x) && (k === 'props' || k === 'keyframes') && x.length > 0 ? `  ${line(k)}: [\n${x.map((y) => `    ${line(y)}`).join(',\n')}\n  ]` : `  ${line(k)}: ${line(x)}`));
  return `{\n${body.join(',\n')}\n}\n`;
}
