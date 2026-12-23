/**
 * Pose solving: interpolated keyframe state → joint positions, effective
 * angles, body capsules and prop shapes. Pure and deterministic; the same
 * code feeds the Linux renderer/checks and (later) the in-app Skia player.
 *
 * Angle conventions (figure facing right; `facing: left` only mirrors the drawing):
 * - `root.pelvisDeg`: pelvis tilt from vertical, forward lean positive.
 *   Front view: sideways tilt, towards the figure's left (+x) positive.
 * - `lumbar`, `thoracic`, `neck`: flexion (forward bend) relative to the parent.
 * - `hip*`: thigh relative to the pelvis, 0 = in line, flexion (knee forward) positive.
 * - `knee*`: 0 = straight, flexion positive (shank folds back).
 * - `ankle*`: dorsiflexion positive (0 = foot at 90° to the shank).
 * - `shoulder*`: upper arm relative to the trunk, 0 = hanging, 90 = forward, 180 = overhead.
 * - `elbow*`: 0 = straight, flexion positive (forearm folds forward/up).
 * - Front view: `shoulder*`/`hip*` are abduction (outward positive), `elbow*`/`knee*` bend outward positive.
 *
 * A limb with a `projection` factor below 1 points partly at the camera, so
 * its projected joint angle has no meaningful sign; it is reported as the
 * fold magnitude and marked in `outOfPlane`.
 */
import { chainTrunk, frameAt, HEAD, makeSegment, type BodyFoot, type BodyHand, type BodySegment, type FigureBody } from './body';
import type { Anchor, Guide, GuideFocus, GuideProp } from './guide-schema';
import { applyDrive } from './drive';
import { solveTwoBoneIk } from './ik';
import { effectiveProjection, resolveKeyframes, stateAt, type FootTarget, type FrameState, type HandTarget, type ResolvedKeyframe } from './keyframes';
import { add, angleFromDown, dist, fromDown, fromUp, perpCcw, rad, scale, sub, v, wrapDeg, type Vec } from './math';
import {
  bagShapes, ballShapes,
  bandShapes,
  barbellShapes,
  benchShapes,
  blockShapes,
  cableStackShapes,
  cushionShapes,
  dumbbellShapes,
  frameShapes,
  frontBarbellShapes,
  kettlebellShapes,
  legPressGeometry,
  limbPadShapes,
  leverShapes,
  padShapes,
  pushSledGeometry,
  turnedDumbbellShapes,
  type Collider,
  type LegPressContact,
  type PropGeometry,
  type Shape,
} from './props';
import { ADULT_V1, type AngleName } from './rig';

const R = ADULT_V1;

/**
 * A 3D arm (`foreshorten.arms`): the real two-bone solve from the shoulder to
 * a grip `z` in front of it, with the elbow as far towards `pole` as the bones
 * allow. x and y are the picture; each result carries its depth.
 */
export function solveArm3(shoulder: Vec, hand: Vec, z: number, pole: readonly [number, number, number]): { elbow: Vec; elbowZ: number; grip: Vec; gripZ: number; flexion: number; reached: boolean } {
  const upper = R.upperArm;
  const fore = R.forearm + R.grip;
  const d = [hand.x - shoulder.x, hand.y - shoulder.y, z];
  const want = Math.hypot(...d);
  const L = Math.max(Math.abs(upper - fore) + 1e-6, Math.min(upper + fore, want));
  const e = d.map((x) => x / Math.max(1e-9, want));
  const a = (upper * upper - fore * fore + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a));
  const along = pole.reduce((s, x, i) => s + x * (e[i] ?? 0), 0);
  const w = pole.map((x, i) => x - along * (e[i] ?? 0));
  const wl = Math.hypot(...w) || 1;
  const off = (i: number): number => a * (e[i] ?? 0) + (h * (w[i] ?? 0)) / wl;
  const cos = (upper * upper + fore * fore - L * L) / (2 * upper * fore);
  return {
    elbow: v(shoulder.x + off(0), shoulder.y + off(1)),
    elbowZ: off(2),
    grip: v(shoulder.x + (e[0] ?? 0) * L, shoulder.y + (e[1] ?? 0) * L),
    gripZ: (e[2] ?? 0) * L,
    flexion: 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI,
    reached: Math.abs(L - want) < 1e-3,
  };
}
const degOf = (cos: number): number => (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;

/** Below this projection factor a segment's projected joint angles aren't range-of-motion checked. */
export const UNCHECKED_PROJECTION = 0.5;

export interface FootContact {
  limb: 'footNear' | 'footFar';
  heel: Vec;
  ball: Vec;
  toe: Vec;
  /** Ankle where IK wanted it, and where it ended up. */
  wanted: Vec | null;
  ankle: Vec;
  planted: boolean;
  /** Which sole point is the contact: under the ankle (flat foot) or the ball. */
  pivot: 'ankle' | 'ball';
  reached: boolean;
}

export interface HandContact {
  limb: 'handNear' | 'handFar';
  prop: string | null;
  wanted: Vec;
  actual: Vec;
  reached: boolean;
}

export interface Pose {
  t: number;
  view: Guide['view'];
  facing: Guide['facing'];
  /** Named joint positions (world units). */
  points: Record<string, Vec>;
  angles: Partial<Record<AngleName, number>>;
  outOfPlane: AngleName[];
  /**
   * Angles of segments foreshortened below `UNCHECKED_PROJECTION`: their
   * projected angle says nothing about the real joint (a seated thigh seen
   * from the front), so the ROM check skips them and says so.
   */
  unchecked: AngleName[];
  /** Prop shapes. The body is drawn from `body` (guides v2 §3), not from shapes. */
  shapes: Shape[];
  /** The figure's segments, hands, feet and head for the v2 drawing. */
  body: FigureBody;
  /** The guide's muscle-focus overrides (guides v2 §4.8); the muscles themselves come from the catalogue. */
  focus: GuideFocus | null;
  /** Head centre and its vertical radius (floor check). */
  head: { c: Vec; r: number };
  feet: FootContact[];
  hands: HandContact[];
  /** Prop reference points (bar centre, dumbbell centre, sled grip). */
  propPoints: Record<string, Vec>;
  colliders: Collider[];
  solidBottoms: number[];
  groundY: number;
  /** Floor pattern offset for scrolling floors (world units, already wrapped by the renderer). */
  groundOffset: number;
}

/** A guide prepared for sampling: keyframes resolved once. */
export interface PreparedGuide {
  guide: Guide;
  keys: ResolvedKeyframe[];
}

export function prepareGuide(guide: Guide): PreparedGuide {
  return { guide, keys: resolveKeyframes(guide) };
}

/** How far the drawn head sits below the rig's head centre, along the neck (H). */
export const HEAD_DRAW_DROP = 0.01;

export interface Trunk {
  hip: Vec;
  lumbarBase: Vec;
  thoraxBase: Vec;
  c7: Vec;
  neckTop: Vec;
  head: Vec;
  leans: { pelvis: number; lumbar: number; thorax: number; neck: number };
  shoulderNear: Vec;
  shoulderFar: Vec;
  hipNear: Vec;
  hipFar: Vec;
}

const frontOf = (leanDeg: number): Vec => v(Math.cos(rad(leanDeg)), -Math.sin(rad(leanDeg)));

/** Trunk joints of a state (also used by the authoring templates, so they place bars and pads on the same body). */
export function solveTrunk(s: Pick<FrameState, 'root' | 'joints' | 'shoulderLift'>, view: Guide['view']): Trunk {
  const hip = v(s.root.x, s.root.y);
  const lp = s.root.pelvisDeg;
  const ll = lp + s.joints.lumbar;
  const lt = ll + s.joints.thoracic;
  const ln = lt + s.joints.neck;
  const lumbarBase = add(hip, scale(fromUp(lp), R.pelvis));
  const thoraxBase = add(lumbarBase, scale(fromUp(ll), R.lumbar));
  const c7 = add(thoraxBase, scale(fromUp(lt), R.thorax));
  const neckTop = add(c7, scale(fromUp(ln), R.neck));
  const shoulderLine = add(thoraxBase, scale(fromUp(lt), R.thorax * R.shoulderAt + s.shoulderLift));
  if (view === 'side') {
    const shoulder = add(shoulderLine, scale(frontOf(lt), R.shoulderForward));
    const head = add(add(neckTop, scale(fromUp(ln), R.headOffset)), scale(frontOf(ln), R.headForward));
    return { hip, lumbarBase, thoraxBase, c7, neckTop, head, leans: { pelvis: lp, lumbar: ll, thorax: lt, neck: ln }, shoulderNear: shoulder, shoulderFar: shoulder, hipNear: hip, hipFar: hip };
  }
  // Front view: "front of" a lean is the figure's left (+x on screen).
  const head = add(neckTop, scale(fromUp(ln), R.headOffset));
  return {
    hip,
    lumbarBase,
    thoraxBase,
    c7,
    neckTop,
    head,
    leans: { pelvis: lp, lumbar: ll, thorax: lt, neck: ln },
    shoulderNear: add(shoulderLine, scale(frontOf(lt), R.front.shoulderHalf)),
    shoulderFar: add(shoulderLine, scale(frontOf(lt), -R.front.shoulderHalf)),
    hipNear: add(hip, scale(frontOf(lp), R.front.hipHalf)),
    hipFar: add(hip, scale(frontOf(lp), -R.front.hipHalf)),
  };
}

export function segmentAnchor(trunk: Trunk, segment: 'pelvis' | 'lumbar' | 'thorax' | 'neck', at: number, along: number, front: number): Vec {
  const spans = {
    pelvis: [trunk.hip, trunk.leans.pelvis, R.pelvis],
    lumbar: [trunk.lumbarBase, trunk.leans.lumbar, R.lumbar],
    thorax: [trunk.thoraxBase, trunk.leans.thorax, R.thorax],
    neck: [trunk.c7, trunk.leans.neck, R.neck],
  } as const;
  const [start, lean, length] = spans[segment];
  return add(add(start, scale(fromUp(lean), at * length + along)), scale(frontOf(lean), front));
}

/**
 * A `hang` bar (ADR 0015): at `x`, exactly arm's length below the shoulder
 * with the elbow bent `elbowDeg` (the hand IK then solves to that same
 * elbow). Out of reach it sits level with the shoulder and `hand-contact` fails.
 */
export function hangPoint(shoulder: Vec, x: number, elbowDeg: number, armK: number, forearmK: number): Vec {
  const l1 = R.upperArm * armK;
  const l2 = (R.forearm + R.grip) * forearmK;
  const reach = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(rad(elbowDeg)));
  const dx = x - shoulder.x;
  const below = reach * reach - dx * dx;
  return v(x, below > 0 ? shoulder.y - Math.sqrt(below) : shoulder.y);
}

/** Foot frame from a sole angle: u towards the toes, v up out of the sole. */
function footFrame(soleDeg: number): { u: Vec; n: Vec } {
  const u = v(Math.cos(rad(soleDeg)), -Math.sin(rad(soleDeg)));
  return { u, n: perpCcw(u) };
}

const inFoot = (ankle: Vec, u: Vec, n: Vec, a: number, b: number): Vec => add(add(ankle, scale(u, a)), scale(n, b));

/**
 * The state `poseAt` draws at t: `stateAt` plus the guide's joint drive, if it
 * has one (ADR 0017, E6). Anything that measures what is drawn samples this,
 * never bare `stateAt`.
 */
export function drivenStateAt(prepared: PreparedGuide, t: number): FrameState {
  const s = stateAt(prepared.guide, prepared.keys, t);
  applyDrive(prepared.guide, prepared.keys, s, t);
  return s;
}

export function poseAt(prepared: PreparedGuide, t: number): Pose {
  const { guide } = prepared;
  const s = drivenStateAt(prepared, t);
  const view = guide.view;
  const groundY = guide.ground.y;
  const trunk = solveTrunk(s, view);
  const shapes: Shape[] = [];
  const colliders: Collider[] = [];
  const solidBottoms: number[] = [];
  const propPoints: Record<string, Vec> = {};
  const legPress: Record<string, LegPressContact> = {};
  const angles: Partial<Record<AngleName, number>> = {
    pelvis: s.root.pelvisDeg,
    lumbar: s.joints.lumbar,
    thoracic: s.joints.thoracic,
    neck: s.joints.neck,
  };
  const outOfPlane: AngleName[] = [];
  const unchecked: AngleName[] = [];
  const addGeometry = (g: PropGeometry): void => {
    shapes.push(...g.shapes);
    colliders.push(...g.colliders);
    solidBottoms.push(...g.solidBottoms);
  };

  /** Where an anchor is, if it doesn't depend on a limb. */
  const fixedAnchor = (a: Anchor, id: string): Vec | null => {
    if (a.kind === 'fixed') return v(a.x, a.y);
    if (a.kind === 'keyframed') return v(s.props[id]?.x ?? 0, s.props[id]?.y ?? 0);
    if (a.kind === 'segment') return segmentAnchor(trunk, a.segment, a.at, a.along ?? 0, a.front ?? 0);
    return null;
  };

  // 1. Props that don't depend on the limbs.
  const later: GuideProp[] = [];
  for (const p of guide.props) {
    switch (p.type) {
      case 'barbell':
      case 'dumbbell': {
        const a = p.anchor;
        let c: Vec | null = null;
        if (a.kind === 'fixed') c = v(a.x, a.y);
        else if (a.kind === 'keyframed') c = v(s.props[p.id]?.x ?? 0, s.props[p.id]?.y ?? 0);
        else if (a.kind === 'segment') c = segmentAnchor(trunk, a.segment, a.at, a.along ?? 0, a.front ?? 0);
        else if (a.kind === 'hang') {
          const k = effectiveProjection(s.proj);
          c = hangPoint(trunk.shoulderNear, a.x, a.elbowDeg, k.armNear, k.forearmNear);
        }
        if (c === null) later.push(p);
        else propPoints[p.id] = c;
        break;
      }
      case 'bench':
        addGeometry(benchShapes(p.id, { x: p.x, length: p.length ?? 0.68, height: p.height ?? 0.24, angleDeg: p.angleDeg ?? 0 }, groundY));
        break;
      case 'leg_press': {
        const lp = legPressGeometry(p.id, p, s.props[p.id]?.s ?? 0, groundY);
        addGeometry(lp.geometry);
        legPress[p.id] = lp.contact;
        propPoints[p.id] = lp.contact.point;
        break;
      }
      case 'push_sled': {
        const sled = pushSledGeometry(p.id, p, groundY);
        addGeometry(sled.geometry);
        propPoints[p.id] = sled.grip;
        break;
      }
      case 'cable_stack':
        later.push(p);
        break;
      case 'pad':
        addGeometry(padShapes(p.id, p));
        break;
      case 'cushion':
        {
          const g = cushionShapes(p.id, p.ridesFrom === undefined ? p : { ...p, x: p.x + trunk.hip.x - p.ridesFrom[0], y: p.y + trunk.hip.y - p.ridesFrom[1] });
          addGeometry(p.solid === false ? { ...g, colliders: [] } : g);
        }
        break;
      case 'frame':
        addGeometry(frameShapes(p.id, p));
        break;
      case 'block':
        addGeometry(blockShapes(p.id, p));
        break;
      case 'lever':
      case 'band':
      case 'kettlebell':
      case 'ball':
      case 'limb_pad':
        later.push(p);
        if (p.type !== 'band' && p.type !== 'limb_pad') {
          // Known before the arms where it can be, so a hand can hold it by IK.
          const c = fixedAnchor(p.type === 'lever' ? p.end : p.anchor, p.id);
          if (c !== null) propPoints[p.id] = c;
        }
        break;
    }
  }

  const proj = s.proj;
  const points: Record<string, Vec> = {
    hip: trunk.hip,
    lumbarBase: trunk.lumbarBase,
    thoraxBase: trunk.thoraxBase,
    c7: trunk.c7,
    neckTop: trunk.neckTop,
    head: trunk.head,
  };
  const feet: FootContact[] = [];
  const hands: HandContact[] = [];
  const sideSign = (side: 'Near' | 'Far'): number => (view === 'front' && side === 'Far' ? -1 : 1);
  const flipBend = (bend: 'ccw' | 'cw', side: 'Near' | 'Far'): 'ccw' | 'cw' => (sideSign(side) < 0 ? (bend === 'ccw' ? 'cw' : 'ccw') : bend);
  const lean = view === 'side' ? trunk.leans.pelvis : 0;
  const thoraxLean = view === 'side' ? trunk.leans.thorax : 0;
  const segments: BodySegment[] = [];
  const bodyHands: BodyHand[] = [];
  const bodyFeet: BodyFoot[] = [];

  // 2. Legs.
  for (const side of ['Near', 'Far'] as const) {
    const sign = sideSign(side);
    const limb = `foot${side}` as const;
    const hipPt = side === 'Near' ? trunk.hipNear : trunk.hipFar;
    const kt = proj[`leg${side}`] ?? 1;
    const ks = proj[`shank${side}`] ?? kt;
    const k = Math.min(kt, ks);
    const thighL = R.thigh * kt;
    const shankL = R.shank * ks;
    const target: FootTarget | null = s.ik[limb];
    let knee: Vec;
    let ankle: Vec;
    let u: Vec;
    let n: Vec;
    let wanted: Vec | null = null;
    let reached = true;
    let footPivot: 'ankle' | 'ball' = 'ankle';
    if (target !== null) {
      let contact = v(target.x, target.y);
      let soleDeg = target.soleDeg;
      let pivot = target.pivot;
      if (target.prop !== null) {
        const c = legPress[target.prop];
        if (c !== undefined) {
          contact = c.point;
          soleDeg = c.soleDeg;
          pivot = 'ankle';
        }
      }
      ({ u, n } = footFrame(view === 'side' ? soleDeg : 0));
      footPivot = view === 'side' ? pivot : 'ankle';
      const lx = footPivot === 'ball' ? R.foot.ball : 0;
      wanted = sub(sub(contact, scale(u, lx)), scale(n, -R.foot.ankleHeight));
      const bend = target.bend ?? (view === 'side' ? 'ccw' : 'cw');
      const sol = solveTwoBoneIk(hipPt, wanted, thighL, shankL, flipBend(bend, side));
      knee = sol.mid;
      ankle = sol.end;
      reached = sol.reached;
    } else {
      const aThigh = view === 'side' ? s.joints[`hip${side}`] - lean : sign * s.joints[`hip${side}`];
      knee = add(hipPt, scale(fromDown(aThigh), thighL));
      const aShank = view === 'side' ? aThigh - s.joints[`knee${side}`] : aThigh + sign * s.joints[`knee${side}`];
      ankle = add(knee, scale(fromDown(aShank), shankL));
      const aFoot = aShank + 90 + s.joints[`ankle${side}`];
      u = view === 'side' ? fromDown(aFoot) : v(1, 0);
      n = perpCcw(u);
    }
    const aThigh = angleFromDown(sub(knee, hipPt));
    const aShank = angleFromDown(sub(ankle, knee));
    const kneeAngle = view === 'side' ? wrapDeg(aThigh - aShank) : sign * wrapDeg(aShank - aThigh);
    angles[`hip${side}`] = view === 'side' ? wrapDeg(aThigh + lean) : sign * wrapDeg(aThigh);
    angles[`knee${side}`] = k < 1 ? Math.abs(kneeAngle) : kneeAngle;
    if (k < 1) outOfPlane.push(`knee${side}`);
    if (kt < UNCHECKED_PROJECTION) unchecked.push(`hip${side}`, `knee${side}`);
    else if (ks < UNCHECKED_PROJECTION) unchecked.push(`knee${side}`);
    angles[`ankle${side}`] = view === 'side' ? wrapDeg(angleFromDown(u) - aShank - 90) : 0;
    if (guide.foreshorten?.lying === true) {
      n = scale(sub(ankle, knee), -1 / Math.max(1e-9, dist(knee, ankle)));
      u = scale(perpCcw(n), -1);
    }
    const heel = view === 'side' ? inFoot(ankle, u, n, R.foot.heel, -R.foot.ankleHeight) : add(ankle, v(-0.03 * sign, -R.foot.ankleHeight));
    const ball = view === 'side' ? inFoot(ankle, u, n, R.foot.ball, -R.foot.ankleHeight) : ankle;
    let toe = view === 'side' ? inFoot(ankle, u, n, R.foot.toe, -R.foot.ankleHeight) : add(ankle, v(0.035 * sign, -R.foot.ankleHeight));
    // Toes bend at the ball: on a raised heel they stay flat instead of dipping below the ball.
    if (view === 'side' && toe.y < ball.y && target?.prop == null) toe = add(ball, v(Math.sign(u.x || 1) * (R.foot.toe - R.foot.ball), 0));
    feet.push({ limb, heel, ball, toe, wanted, ankle, planted: target?.planted ?? false, pivot: footPivot, reached });
    points[`hip${side}`] = hipPt;
    points[`knee${side}`] = knee;
    points[`ankle${side}`] = ankle;
    points[`heel${side}`] = heel;
    points[`toe${side}`] = toe;
    const group = `leg${side}` as const;
    const thigh = makeSegment(view, 'thigh', side, group, hipPt, knee, kt);
    const shank = makeSegment(view, 'shank', side, group, knee, ankle, ks);
    if (guide.foreshorten?.legs === true) {
      // The thigh points forwards by what the picture doesn't show of it; the shank hangs from the knee.
      const z = R.thigh * Math.sqrt(Math.max(0, 1 - kt * kt));
      thigh.depth = { j0: 0, j1: z };
      shank.depth = { j0: z, j1: z };
      angles[`hip${side}`] = (Math.atan2(sign * (knee.x - hipPt.x), z) * 180) / Math.PI;
      angles[`knee${side}`] = degOf(kt * ks * (thigh.u.x * shank.u.x + thigh.u.y * shank.u.y));
      outOfPlane.splice(0, outOfPlane.length, ...outOfPlane.filter((x) => x !== `knee${side}`));
      // The front view's knee limits are for a knee bending sideways, so a seated knee stays unchecked as before.
      unchecked.splice(0, unchecked.length, ...unchecked.filter((x) => x !== `hip${side}`));
      if (!unchecked.includes(`knee${side}`)) unchecked.push(`knee${side}`);
    }
    segments.push(thigh, shank);
    bodyFeet.push({ side, group, ankle, u, n, ball, toe, sign });
  }

  // 3. Arms.
  for (const side of ['Near', 'Far'] as const) {
    const sign = sideSign(side);
    const limb = `hand${side}` as const;
    const shoulder = side === 'Near' ? trunk.shoulderNear : trunk.shoulderFar;
    const ku = proj[`arm${side}`] ?? 1;
    const kf = proj[`forearm${side}`] ?? ku;
    const k = Math.min(ku, kf);
    const upperL = R.upperArm * ku;
    const foreL = R.forearm * kf;
    const gripL = R.grip * kf;
    const target: HandTarget | null = s.ik[limb];
    let elbow: Vec;
    let wrist: Vec;
    let grip: Vec;
    let palm = false;
    let solid: ReturnType<typeof solveArm3> | null = null;
    if (target !== null && target.depth !== null && guide.foreshorten?.arms !== undefined) {
      const d = target.depth;
      // Out to the side is along the picture from the front, towards (or away from) the camera from the side.
      const place = (out: number, up: number, ahead: number): readonly [number, number, number] => (view === 'front' ? [sign * out, up, ahead] : [ahead, up, out]);
      const level = d.reach * Math.cos(rad(d.raiseDeg));
      const [hx, hy, hz] = place(level * Math.cos(rad(d.sweepDeg)), d.reach * Math.sin(rad(d.raiseDeg)), level * Math.sin(rad(d.sweepDeg)));
      const wanted = add(shoulder, v(hx, hy));
      solid = solveArm3(shoulder, wanted, hz, place(d.elbowOut, d.elbowUp, d.elbowAhead));
      ({ elbow, grip } = solid);
      wrist = add(elbow, scale(sub(grip, elbow), R.forearm / (R.forearm + R.grip)));
      hands.push({ limb, prop: target.prop, wanted, actual: grip, reached: solid.reached });
    } else if (target !== null && target.contact === 'palm' && view === 'side') {
      // Flat hand: solve the arm to the wrist, then lay the hand forward along the surface.
      palm = true;
      const wanted = v(target.x, target.y);
      const wristWanted = add(wanted, v(-R.palm.back, R.palm.up));
      const sol = solveTwoBoneIk(shoulder, wristWanted, upperL, foreL, flipBend(target.bend ?? 'cw', side));
      elbow = sol.mid;
      wrist = sol.end;
      grip = add(wrist, v(R.palm.back, -R.palm.up));
      hands.push({ limb, prop: target.prop, wanted, actual: grip, reached: sol.reached });
    } else if (target !== null) {
      const propPt = target.prop === null ? undefined : gripPoint(guide, target.prop, propPoints, side);
      const wanted = propPt ?? v(target.x, target.y);
      const bend = target.bend ?? (view === 'side' ? 'ccw' : 'cw');
      const sol = solveTwoBoneIk(shoulder, wanted, upperL, foreL + gripL, flipBend(bend, side));
      elbow = sol.mid;
      grip = sol.end;
      const fd = sub(grip, elbow);
      wrist = add(elbow, scale(fd, foreL / (foreL + gripL)));
      hands.push({ limb, prop: target.prop, wanted, actual: grip, reached: sol.reached });
    } else {
      const aUpper = view === 'side' ? s.joints[`shoulder${side}`] - thoraxLean : sign * s.joints[`shoulder${side}`];
      elbow = add(shoulder, scale(fromDown(aUpper), upperL));
      const aFore = aUpper + sign * s.joints[`elbow${side}`];
      wrist = add(elbow, scale(fromDown(aFore), foreL));
      grip = add(wrist, scale(fromDown(aFore + sign * s.joints[`wrist${side}`]), gripL));
    }
    const aUpper = angleFromDown(sub(elbow, shoulder));
    const aFore = angleFromDown(sub(wrist, elbow));
    const elbowAngle = sign * wrapDeg(aFore - aUpper);
    angles[`shoulder${side}`] = view === 'side' ? wrapDeg(aUpper + thoraxLean) : sign * wrapDeg(aUpper);
    angles[`elbow${side}`] = k < 1 ? Math.abs(elbowAngle) : elbowAngle;
    if (k < 1) outOfPlane.push(`elbow${side}`);
    if (ku < UNCHECKED_PROJECTION) unchecked.push(`shoulder${side}`, `elbow${side}`);
    else if (kf < UNCHECKED_PROJECTION) unchecked.push(`elbow${side}`);
    angles[`wrist${side}`] = target === null ? s.joints[`wrist${side}`] : 0;
    points[`shoulder${side}`] = shoulder;
    points[`elbow${side}`] = elbow;
    points[`wrist${side}`] = wrist;
    points[`grip${side}`] = grip;
    const group = `arm${side}` as const;
    const upper = makeSegment(view, 'upperArm', side, group, shoulder, elbow, solid === null ? ku : Math.min(1, dist(shoulder, elbow) / R.upperArm));
    const fore = makeSegment(view, 'forearm', side, group, elbow, wrist, solid === null ? kf : Math.min(1, dist(elbow, wrist) / R.forearm));
    segments.push(upper, fore);
    const gripDir = scale(sub(grip, wrist), 1 / Math.max(1e-9, dist(grip, wrist)));
    if (solid !== null) {
      const { elbowZ, gripZ } = solid;
      // Real angles: the elbow's flexion, and the upper arm from straight ahead (`sweep`) or from hanging (`raise`).
      const down = fromDown(-thoraxLean);
      const cosDown = ((elbow.x - shoulder.x) * down.x + (elbow.y - shoulder.y) * down.y) / R.upperArm;
      const [away, ahead] = view === 'front' ? [sign * (elbow.x - shoulder.x), elbowZ] : [elbowZ, elbow.x - shoulder.x];
      angles[`shoulder${side}`] = guide.foreshorten?.arms === 'raise' ? degOf(cosDown) : (Math.atan2(away, ahead) * 180) / Math.PI;
      angles[`elbow${side}`] = solid.flexion;
      // Towards the camera: forwards from the front, backwards from behind; side view, outwards for the near arm.
      const toCamera = view === 'front' ? (guide.seenFrom === 'back' ? -1 : 1) : side === 'Near' ? 1 : -1;
      const wristZ = elbowZ + ((gripZ - elbowZ) * R.forearm) / (R.forearm + R.grip);
      upper.depth = { j0: 0, j1: toCamera * elbowZ };
      fore.depth = { j0: toCamera * elbowZ, j1: toCamera * wristZ };
      bodyHands.push({ side, group, kind: 'fist', wrist, dir: gripDir, length: dist(wrist, grip) * (R.hand / R.grip), contact: grip, front: fore.n, depth: toCamera * gripZ });
      continue;
    }
    bodyHands.push(
      palm
        ? { side, group, kind: 'palm', wrist, dir: v(1, 0), length: R.hand, contact: grip, front: fore.n }
        : { side, group, kind: 'fist', wrist, dir: gripDir, length: R.hand * kf, contact: grip, front: fore.n },
    );
  }

  /** Where an anchor is once the limbs are solved. */
  const solvedAnchor = (a: Anchor, id: string): Vec | null => {
    if (a.kind === 'hand') return points[a.hand === 'near' ? 'gripNear' : 'gripFar'] ?? null;
    if (a.kind !== 'limb') return fixedAnchor(a, id);
    const side = a.segment.endsWith('Near') ? 'Near' : 'Far';
    const seg = segments.find((x) => x.side === side && x.name === a.segment.slice(0, -side.length));
    if (seg === undefined) return null;
    const f = frameAt(seg, a.at);
    return add(f.p, scale(f.n, a.front ?? 0));
  };

  // 4. Props that hang from the hands, and the cable.
  for (const p of later) {
    if (p.type === 'dumbbell' && p.anchor.kind === 'hand') {
      const c = points[p.anchor.hand === 'near' ? 'gripNear' : 'gripFar'];
      if (c !== undefined) {
        propPoints[p.id] = c;
        const near = p.anchor.hand === 'near';
        const hand = p.turns === true && view === 'side' ? bodyHands.find((h) => h.side === (near ? 'Near' : 'Far')) : undefined;
        if (p.seen === 'upright') {
          // Both hands under one end: it hangs end down, or (`turns`) stays in line with the forearms.
          const axis = hand === undefined ? v(0, 1) : hand.dir;
          addGeometry(turnedDumbbellShapes(p.id, add(c, scale(axis, -0.045)), p.size, axis));
          continue;
        }
        addGeometry(hand === undefined ? dumbbellShapes(p.id, c, p.size, p.seen === 'side' ? 'side' : 'end') : turnedDumbbellShapes(p.id, c, p.size, perpCcw(hand.dir)));
      }
    } else if (p.type === 'barbell' && p.anchor.kind === 'hand') {
      const c = points[p.anchor.hand === 'near' ? 'gripNear' : 'gripFar'];
      if (c !== undefined) propPoints[p.id] = c;
    } else if (p.type === 'cable_stack') {
      const end = p.attach === undefined ? points[p.hand === 'near' ? 'gripNear' : 'gripFar'] : propPoints[p.attach];
      if (end !== undefined) {
        propPoints[p.id] = end;
        const spec = { x: p.x, pulleyY: p.pulleyY, handle: p.attach === undefined ? p.handle : null, restLength: p.restLength ?? null, column: p.column ?? true, front: p.cableFront };
        const g = cableStackShapes(p.id, spec, end, groundY);
        // Seen from behind, a handle held in front of the body is behind it: under the trunk and the arms, like the cable.
        const behind = guide.foreshorten?.arms !== undefined && guide.seenFrom === 'back';
        addGeometry(behind ? { ...g, shapes: g.shapes.map((x) => (x.layer === 'front' ? { ...x, layer: 'mid' as const } : x)) } : g);
      }
    } else if (p.type === 'band') {
      const a = solvedAnchor(p.from, p.id);
      const b = solvedAnchor(p.to, p.id);
      if (a !== null && b !== null) addGeometry(bandShapes(p.id, a, b, p.cable));
    } else if (p.type === 'limb_pad') {
      const a = p.anchor;
      const c = solvedAnchor(a, p.id);
      if (c === null) continue;
      const away = view === 'front' && ((a.kind === 'hand' && a.hand === 'far') || (a.kind === 'limb' && a.segment.endsWith('Far'))) ? -1 : 1;
      const at = add(c, v(away * (p.out ?? 0), p.up ?? 0));
      propPoints[p.id] = at;
      addGeometry(limbPadShapes(p.id, p, at));
    } else if (p.type === 'lever' || p.type === 'kettlebell' || p.type === 'ball') {
      const c = solvedAnchor(p.type === 'lever' ? p.end : p.anchor, p.id);
      if (c === null) continue;
      propPoints[p.id] = c;
      if (p.type === 'lever') addGeometry(leverShapes(p.id, p, c));
      else if (p.type === 'ball') addGeometry(p.look === 'bag' ? bagShapes(p.id, c, p.r) : ballShapes(p.id, c, p.r));
      else {
        // A bell held in a hand hangs in line with the forearm (a swing), else straight down.
        const hand = p.anchor.kind === 'hand' ? bodyHands.find((h) => h.side === (p.anchor.kind === 'hand' && p.anchor.hand === 'near' ? 'Near' : 'Far')) : undefined;
        addGeometry(kettlebellShapes(p.id, c, p.size, view === 'side' && hand !== undefined ? hand.dir : v(0, -1), p.layer));
      }
    }
  }
  for (const p of guide.props) {
    const c = propPoints[p.id];
    if (c === undefined) continue;
    if (p.type === 'barbell') addGeometry(view === 'front' ? frontBarbellShapes(p.id, c, p.plates, guide.seenFrom === 'back' ? 'mid' : 'front', p.bar) : barbellShapes(p.id, c, p.plates, p.bar));
    if (p.type === 'dumbbell' && p.anchor.kind !== 'hand') addGeometry(p.seen === 'upright' ? turnedDumbbellShapes(p.id, c, p.size, v(0, 1)) : dumbbellShapes(p.id, c, p.size, p.seen === 'side' ? 'side' : 'end'));
  }

  // 5. Trunk, neck and head (drawn between the far and near limbs): one chain, pelvis to thorax (§3.5).
  const thoraxTop = add(trunk.c7, scale(fromUp(trunk.leans.thorax), -0.025));
  const chain = [
    makeSegment(view, 'pelvis', null, 'trunk', trunk.hip, trunk.lumbarBase),
    makeSegment(view, 'lumbar', null, 'trunk', trunk.lumbarBase, trunk.thoraxBase),
    makeSegment(view, 'thorax', null, 'trunk', trunk.thoraxBase, thoraxTop),
  ];
  chainTrunk(chain);
  segments.unshift(...chain, makeSegment(view, 'neck', null, 'trunk', trunk.c7, trunk.neckTop));
  const headSize = view === 'side' ? HEAD.side : HEAD.front;
  const body: FigureBody = {
    view,
    seenFrom: guide.seenFrom ?? 'front',
    ...(guide.legGroove === 'wide' ? { wideLegGroove: true } : {}),
    segments,
    hands: bodyHands,
    feet: bodyFeet,
    // Drawn a little lower on the neck than the rig's head centre (the floor check keeps the rig's), so the visible
    // neck is about 15% shorter and the head doesn't stand forward on a stalk (visual review, round 4).
    head: { c: add(trunk.head, scale(fromUp(trunk.leans.neck), -HEAD_DRAW_DROP)), rx: headSize.rx, ry: headSize.ry, rot: -rad(trunk.leans.neck) },
  };
  const head = { c: trunk.head, r: headSize.ry };

  const scroll = guide.ground.scrollPerCycle;
  return {
    t,
    view,
    facing: guide.facing,
    points,
    angles,
    outOfPlane,
    unchecked,
    shapes,
    body,
    focus: guide.focus ?? null,
    head,
    feet,
    hands,
    propPoints,
    colliders,
    solidBottoms,
    groundY,
    groundOffset: -scroll * t,
  };
}

export type { PropGeometry, Shape };

/** Where a hand holds a prop. In the front view a bar is held either side of its centre. */
function gripPoint(guide: Guide, propId: string, propPoints: Record<string, Vec>, side: 'Near' | 'Far'): Vec | undefined {
  const c = propPoints[propId];
  if (c === undefined) return undefined;
  const prop = guide.props.find((p) => p.id === propId);
  if (guide.view === 'front' && prop?.type === 'barbell') {
    const half = prop.gripHalfWidth ?? 0.24;
    return add(c, v(side === 'Near' ? half : -half, 0));
  }
  return c;
}
