/**
 * Motion templates, one per movement family. Each takes the numbers that make
 * one exercise different from another (bench angle, grip width, equipment,
 * range) and returns the movement; the geometry (bar path, contact points,
 * joint angles) follows from the rig, so it can't drift between exercises.
 */
import { add, dist, fromDown, fromUp, scale, sub, v, type Vec } from '../../src/figure/math.ts';
import type { MotionConfig } from '../../src/figure/motion-metrics.ts';
import { angleOf, ankleOnBall, arm3, ARM, BACK_DEPTH, bothArms, bothHands, clamp01, flatFeet, FORE, frontOf, HIP_TO_SHOULDER, hipFrom, lerp, mix, onTrunk, R, SHOULDER_Z, smoothstep, solve, trunkOf, UPPER, type Frame, type Ik } from './kit.ts';

const bar: MotionConfig['main'] = [{ prop: 'bar' }];
const grip: MotionConfig['main'] = [{ point: 'gripNear' }];
export const MOTION = {
  press: { main: bar, primary: ['shoulderNear', 'elbowNear'], pairs: [] },
  pressGrip: { main: grip, primary: ['shoulderNear', 'elbowNear'], pairs: [] },
  elbowOnly: { main: grip, primary: ['elbowNear'], pairs: [] },
  shoulderOnly: { main: grip, primary: ['shoulderNear'], pairs: [] },
  body: { main: [{ point: 'hip' }], primary: ['elbowNear', 'shoulderNear'], pairs: [] },
} as const satisfies Record<string, MotionConfig>;

/** A straight trunk: hip position, lean, and the head brought back level by `neck`. */
export interface Body {
  hip: Vec;
  lean: number;
  neck?: number;
}
const base = (b: Body): Frame => ({ root: { x: b.hip.x, y: b.hip.y, pelvisDeg: b.lean }, joints: { neck: b.neck ?? 0 } });

export type Toward = readonly [number, number, number];
/**
 * Press or row with both hands on something: the body stays still, the hand
 * runs along `hand(p)`, `toward` says where the elbow points.
 */
export function handPath(o: { body: Body; legs: Ik; legJoints?: Frame['joints']; hand: (p: number) => Vec; gripZ: number | ((p: number) => number); toward: Toward | ((p: number) => Toward); prop: string | null }): (p: number) => Frame {
  const S = trunkOf(base(o.body)).shoulderNear;
  return (p) => {
    const H = o.hand(p);
    const a = arm3(S, H, SHOULDER_Z, typeof o.gripZ === 'number' ? o.gripZ : o.gripZ(p), typeof o.toward === 'function' ? o.toward(p) : o.toward);
    const f = base(o.body);
    return {
      ...f,
      joints: { ...f.joints, ...o.legJoints },
      ik: { ...o.legs, ...bothHands(o.prop === null ? { x: H.x, y: H.y, bend: a.bend } : { prop: o.prop, bend: a.bend }) },
      ...(o.prop === null ? {} : { props: { [o.prop]: { x: H.x, y: H.y } } }),
      projection: bothArms(a),
    };
  };
}

/** Where the bar ends with nearly straight arms, `dir` from the shoulder (from-down degrees), hands `gripZ` from the midline. */
export function reach(S: Vec, dirDeg: number, gripZ: number, share = 0.985): Vec {
  const l = ARM * share;
  return add(S, scale(fromDown(dirDeg), Math.sqrt(l * l - (gripZ - SHOULDER_Z) ** 2)));
}
/** The point on the vertical line x that a nearly straight arm reaches, above (+1) or below (−1) the shoulder. */
export function reachOnLine(S: Vec, x: number, gripZ: number, sign: 1 | -1, share = 0.985): Vec {
  const l = ARM * share;
  return v(x, S.y + sign * Math.sqrt(l * l - (gripZ - SHOULDER_Z) ** 2 - (x - S.x) ** 2));
}

/** Only the elbows move: upper arm at `shoulder(p)`, forearm folding (planar joints). */
export function elbowHinge(o: { body: Body; legs: Ik; legJoints?: Frame['joints']; shoulder: readonly [number, number]; elbow: readonly [number, number]; farArm?: 'same' | { shoulder: number; elbow: number } }): (p: number) => Frame {
  return (p) => {
    const f = base(o.body);
    const sh = lerp(o.shoulder[0], o.shoulder[1], p);
    const el = lerp(o.elbow[0], o.elbow[1], p);
    const far = o.farArm === undefined || o.farArm === 'same' ? { shoulder: sh, elbow: el } : o.farArm;
    return { ...f, joints: { ...f.joints, ...o.legJoints, shoulderNear: sh, elbowNear: el, shoulderFar: far.shoulder, elbowFar: far.elbow }, ik: o.legs };
  };
}

/** Calf raise: the ankle turns on the ball of the foot; the straight body moves as one, bar on `barX`. */
export function calfRaise(o: { ball: Vec; sole: readonly [number, number]; barX: number; knee: number }): (p: number) => Frame {
  return (p) => {
    const sole = lerp(o.sole[0], o.sole[1], p);
    const ankle = ankleOnBall(o.ball, sole);
    // Knee soft, trunk upright; the shin leans just enough to keep the bar on its line.
    const at = (shin: number): Frame => {
      const hip = hipFrom(ankle, shin, o.knee);
      return { root: { x: hip.x, y: hip.y, pelvisDeg: shin * 0.75 }, joints: { neck: -shin * 0.6 } };
    };
    const shin = solve((s) => onTrunk(trunkOf(at(s)), 'thorax', 0.97, -0.06).x - o.barX, -20, 30);
    const foot = { x: o.ball.x, y: o.ball.y, soleDeg: sole, pivot: 'ball' as const, planted: true };
    return { ...at(shin), ik: { footNear: foot, footFar: { ...foot }, ...bothHands({ prop: 'bar' }) } };
  };
}

/** Squat on flat feet: shin and knee turn together, the trunk leans to keep the bar over `barX`. */
export function squat(o: { shin: readonly [number, number]; knee: readonly [number, number]; barX: number; neck: readonly [number, number] }): (p: number) => Frame {
  const ankle = v(0, R.foot.ankleHeight);
  return (p) => {
    const hip = hipFrom(ankle, lerp(o.shin[0], o.shin[1], p), lerp(o.knee[0], o.knee[1], p));
    const at = (lean: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(o.neck[0], o.neck[1], p) } });
    const lean = solve((l) => onTrunk(trunkOf(at(l)), 'thorax', 0.97, -0.06).x - o.barX, -10, 70);
    return { ...at(lean), ik: { ...flatFeet(0, 0, 0.006), ...bothHands({ prop: 'bar' }) } };
  };
}

/** Hinge on flat feet with straight arms (the bar hangs from the shoulders at its own x). */
export function hinge(o: { shin: readonly [number, number]; knee: readonly [number, number]; lean: readonly [number, number]; neck: readonly [number, number] }): (p: number) => Frame {
  const ankle = v(0, R.foot.ankleHeight);
  return (p) => {
    const hip = hipFrom(ankle, lerp(o.shin[0], o.shin[1], p), lerp(o.knee[0], o.knee[1], p));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(o.lean[0], o.lean[1], p) }, joints: { neck: lerp(o.neck[0], o.neck[1], p) }, ik: { ...flatFeet(0), ...bothHands({ prop: 'bar', bend: 'cw' }) } };
  };
}

/** Glute bridge: shoulders stay on the floor, feet stay put, the straight trunk swings up about the shoulders. */
export function bridge(o: { shoulder: Vec; kneeTop: number; hands: 'bar' | 'floor'; farLegUp?: boolean }): { move: (p: number) => Frame; footX: number; topLean: number } {
  // Top: shoulders, hips and knees in one line at angle a; the shin closes the leg down to a flat foot.
  const len = HIP_TO_SHOULDER + R.thigh;
  const knee = (a: number): Vec => add(o.shoulder, v(len * Math.cos((a * Math.PI) / 180), len * Math.sin((a * Math.PI) / 180)));
  const shinTilt = (a: number): number => a + 90 - o.kneeTop;
  const a = solve((x) => knee(x).y - R.shank * Math.cos((shinTilt(x) * Math.PI) / 180) - R.foot.ankleHeight, 5, 45);
  const footX = knee(a).x + R.shank * Math.sin((shinTilt(a) * Math.PI) / 180);
  const hipAt = (lean: number): Vec => {
    // Place the hip so the solved shoulder joint lands on the fixed point.
    const S = trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear;
    return sub(o.shoulder, S);
  };
  const topLean = -90 - a;
  const headY = trunkOf({ root: { x: 0, y: 0.068, pelvisDeg: -90 }, joints: { neck: -10 } }).head.y;
  return {
    footX,
    topLean,
    move: (p) => {
      const lean = lerp(-90, topLean, p);
      const hip = hipAt(lean);
      const at = (neck: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck } });
      // The head stays on the floor at every height.
      const f = at(solve((n) => trunkOf(at(n)).head.y - headY, -30, 40));
      const t = trunkOf(f);
      const foot = { x: footX, y: 0, planted: true };
      const legFar: Ik = o.farLegUp === true ? {} : { footFar: { ...foot, x: footX - 0.012 } };
      const farJoints = o.farLegUp === true ? { hipFar: 104, kneeFar: 105, ankleFar: -10 } : {};
      if (o.hands === 'bar') {
        const B = onTrunk(t, 'pelvis', 0.15, 0.066);
        const arm = arm3(t.shoulderNear, B, SHOULDER_Z, 0.2, [0, -0.25, 1]);
        return { ...f, ik: { footNear: foot, ...legFar, ...bothHands({ prop: 'bar', bend: 'cw' }) }, projection: bothArms(arm) };
      }
      // Arms flat on the floor beside the body.
      const shoulder = angleOf(o.shoulder, v(o.shoulder.x + 0.35, 0.03)) + lean;
      return { ...f, joints: { ...f.joints, ...farJoints, shoulderNear: shoulder, shoulderFar: shoulder, elbowNear: 3, elbowFar: 3 }, ik: { footNear: foot, ...legFar } };
    },
  };
}

/** Hip thrust: the upper back rolls on a pad edge at `edge` while the hips drive up to level; `keep(hip, lean)` = 0 holds the load on its track. */
export function hipThrust(edge: Vec, low: number, keep: (hip: Vec, lean: number) => number): { move: (p: number) => Frame; footX: number; hipAt: (lean: number) => Vec } {
  const hipAt = (lean: number): Vec => {
    const at = (a: number): Vec => add(add(edge, scale(frontOf(lean), BACK_DEPTH)), scale(fromUp(lean), -a));
    return at(solve((a) => keep(at(a), lean), 0.12, 0.33));
  };
  const top = hipAt(-90);
  const footX = top.x + R.thigh;
  return {
    footX,
    hipAt,
    move: (p) => {
      const lean = lerp(low, -90, p);
      const hip = hipAt(lean);
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(26, 30, p) } };
      const t = trunkOf(f);
      const B = onTrunk(t, 'pelvis', 0.15, 0.08);
      const a = arm3(t.shoulderNear, B, SHOULDER_Z, 0.2, [0, -0.25, 1]);
      const foot = { x: footX, y: 0, planted: true };
      return { ...f, ik: { footNear: foot, footFar: { ...foot, x: footX - 0.012 }, ...bothHands({ x: B.x, y: B.y, bend: 'cw' }) }, projection: bothArms(a) };
    },
  };
}

/** Push-up: one straight body turning about the balls of the feet over planted hands. */
export function pushUp(o: { ball: Vec; handY: number; angle: readonly [number | null, number]; gripZ: number }): { move: (p: number) => Frame; handX: number } {
  const at = (angle: number): Frame => {
    // Angle of the body line above the floor (negative: feet higher than hands).
    const lean = 90 - angle;
    const sole = lean - 12;
    const ankle = ankleOnBall(o.ball, sole);
    const hip = add(ankle, scale(fromUp(lean), (R.shank + R.thigh) * 0.998));
    const foot = { x: o.ball.x, y: o.ball.y, soleDeg: sole, pivot: 'ball' as const, planted: true };
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -6 }, ik: { footNear: foot, footFar: { ...foot } } };
  };
  const S = (angle: number): Vec => trunkOf(at(angle)).shoulderNear;
  const wristUp = R.palm.up;
  // Top: hands under the shoulders with nearly straight arms, unless an angle is given.
  const across = o.gripZ - SHOULDER_Z;
  const straight = Math.sqrt(((UPPER + R.forearm) * 0.975) ** 2 - across ** 2);
  const topAngle = o.angle[0] ?? solve((x) => S(x).y - (o.handY + wristUp) - straight, o.angle[1], 80);
  const handX = S(topAngle).x + R.palm.back;
  return {
    handX,
    move: (p) => {
      const f = at(lerp(topAngle, o.angle[1], p));
      const s = trunkOf(f).shoulderNear;
      const wrist = v(handX - R.palm.back, o.handY + wristUp);
      const a = palmArm(s, wrist, o.gripZ, [-1, 0.2, 0.75]);
      return { ...f, ik: { ...f.ik, ...bothHands({ x: handX, y: o.handY, contact: 'palm', bend: a.bend }) }, projection: a.projection };
    },
  };
}

/** Arm to a flat palm: the forearm ends at the wrist. */
export function palmArm(S: Vec, wrist: Vec, gripZ: number, toward: readonly [number, number, number]): { bend: 'cw' | 'ccw'; projection: NonNullable<Frame['projection']> } {
  const U = UPPER;
  const F = R.forearm;
  const d = [wrist.x - S.x, wrist.y - S.y, gripZ - SHOULDER_Z];
  const L = Math.hypot(...d);
  if (L > U + F) throw new Error(`Palm out of reach: ${L.toFixed(4)} > ${(U + F).toFixed(4)}`);
  const u = d.map((x) => x / L);
  const a = (U * U - F * F + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, U * U - a * a));
  const along = toward.reduce((s, x, i) => s + x * (u[i] ?? 0), 0);
  const w = toward.map((x, i) => x - along * (u[i] ?? 0));
  const wl = Math.hypot(...w) || 1;
  const E = v(S.x + a * (u[0] ?? 0) + (h * (w[0] ?? 0)) / wl, S.y + a * (u[1] ?? 0) + (h * (w[1] ?? 0)) / wl);
  const cross = (wrist.x - S.x) * (E.y - S.y) - (wrist.y - S.y) * (E.x - S.x);
  const arm = Math.min(1, dist(E, S) / U);
  const fore = Math.min(1, dist(E, wrist) / F);
  return { bend: cross > 0 ? 'ccw' : 'cw', projection: { armNear: arm, armFar: arm, forearmNear: fore, forearmFar: fore } };
}

export { ARM, clamp01, FORE, frontOf, mix, smoothstep };
