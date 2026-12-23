/** Batch 05: limbs that point at the camera, stepping lifts and static holds, one spec per exercise. Numbers follow each entry's guide brief. */
import { rad, v, type Vec } from '../../src/figure/math.ts';
import { solveTwoBoneIk } from '../../src/figure/ik.ts';
import { angleOf, ankleOnBall, arm3, BACK_DEPTH, bothArms, bothHands, clamp01, flatFeet, hipFrom, lerp, mix, onTrunk, r4, R, solve, timedBy, trunkOf, UPPER, type Frame, type GuideSpec, type Ik } from './kit.ts';
import { barbell, dumbbells, mat, pts, type Props } from './equipment.ts';
import { EVEN, FINE, FRONT_FEET, FRONT_HIP } from './batch02.ts';
import { STANDING } from './common.ts';
import type { MotionConfig } from '../../src/figure/motion-metrics.ts';

export type V3 = readonly [number, number, number];
export const unit3 = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The direction `p` of the way round from `a` to `b`, along the great circle. */
const turn = (a: V3, b: V3, p: number): V3 => {
  const [m, n] = [unit3(a), unit3(b)];
  const w = Math.acos(Math.max(-1, Math.min(1, m[0] * n[0] + m[1] * n[1] + m[2] * n[2])));
  const [k, j] = [Math.sin((1 - p) * w) / Math.sin(w), Math.sin(p * w) / Math.sin(w)];
  return [k * m[0] + j * n[0], k * m[1] + j * n[1], k * m[2] + j * n[2]];
};
export const mix3 = (a: V3, b: V3, p: number): V3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
const deg = (r: number): number => (r * 180) / Math.PI;
export const FORE = R.forearm + R.grip;
/** Shoulder to grip with the elbow bent `deg`. */
const reachAt = (deg: number): number => Math.sqrt(R.upperArm ** 2 + FORE ** 2 + 2 * R.upperArm * FORE * Math.cos((deg * Math.PI) / 180));
/** Both hands `reach` from the shoulder, `sweep` round from the side to the front, `raise` above shoulder height. */
export function handsTo(reach: number, sweep: number, raise: number, pole: V3): Ik {
  const e = unit3(pole);
  const h = { reach, sweepDeg: sweep, raiseDeg: raise, elbowOut: e[0], elbowUp: e[1], elbowAhead: e[2] };
  return { handNear: h, handFar: { ...h } };
}
export const polarOf = (o: V3): V3 => [Math.hypot(...o), deg(Math.atan2(o[2], o[0])), deg(Math.asin(o[1] / Math.hypot(...o)))];
/** Both hands at `offset` from their shoulders (outwards, up, ahead), elbows pointing towards `pole`. */
export function handsAt(offset: V3, pole: V3): Ik {
  const [reach, sweep, raise] = polarOf(offset);
  return handsTo(reach, sweep, raise, pole);
}
/** How far across the picture a front-view hand is, for timing (`timedBy`). */
export const across = (f: Frame): number => {
  const h = f.ik?.handNear;
  return h?.reach === undefined ? 0 : h.reach * Math.cos(rad(h.raiseDeg ?? 0)) * Math.cos(rad(h.sweepDeg ?? 0));
};
/** The same for the elbow of an arm held at a right angle (a pec deck). */
const acrossElbow = (f: Frame): number => f.ik?.handNear?.elbowOut ?? 0;
/** How far in front of the shoulder a hand is. */
const ahead = (f: Frame): number => {
  const h = f.ik?.handNear;
  return h?.reach === undefined ? 0 : h.reach * Math.cos(rad(h.raiseDeg ?? 0)) * Math.sin(rad(h.sweepDeg ?? 0));
};
export const STAND = { x: 0, y: FRONT_HIP, pelvisDeg: 0 };
export const STAND_SHOULDER = trunkOf({ root: STAND }, 'front').shoulderNear;
export const SWEEP: MotionConfig = { main: [{ point: 'gripNear' }], primary: ['shoulderNear'], pairs: [] };

/** Two cable columns either side, pulleys at `pulleyY`. */
export const columns = (x: number, pulleyY: number, crossed = false): Props =>
  (['near', 'far'] as const).flatMap((hand) => {
    const s = (hand === 'near') === crossed ? -1 : 1;
    return [{ id: hand === 'near' ? 'cableNear' : 'cableFar', type: 'cable_stack' as const, x: s * x, pulleyY, hand, handle: 'stirrup' as const, restLength: 0.35, cableFront: true }];
  });

/* ---------- Limbs that point at the camera ---------- */

function cableFly(): GuideSpec {
  const S = STAND_SHOULDER;
  const L = reachAt(20);
  const open: V3 = [0.985, -0.06, 0.05];
  const dx = 0.027 - S.x;
  const dy = 0.675 - S.y;
  const together: V3 = [dx / L, dy / L, Math.sqrt(1 - (dx * dx + dy * dy) / (L * L))];
  return {
    key: 'cable-fly',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'sweep' },
    props: columns(0.66, 1.02),
    out: timedBy((p) => {
      const d = turn(open, together, p);
      return { root: STAND, ik: { ...FRONT_FEET, ...handsAt([d[0] * L, d[1] * L, d[2] * L], mix3([0, -0.6, -1], [1, -0.03, 0], p)) } };
    }, across, 0.5),
    start: ['Open', 'Arms wide, elbows softly bent, chest open'],
    end: ['Together', 'Hands meet in front of the lower chest'],
    backMid: { p: 0.5, caption: 'Open slowly, same elbow bend' },
    ms: { out: 1000, hold: 300, back: 1700 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing between two high pulleys with a handle in each hand. Sweep the arms in a wide arc down and in until the hands meet in front of the lower chest, then open slowly. The elbows keep the same soft bend and the torso stays still.',
    motion: SWEEP,
  };
}


/** The arm bones given as directions (outwards, up, ahead): hand offset and elbow direction. */
export const bones = (upper: V3, fore: V3): { offset: V3; pole: V3 } => {
  const [a, b] = [unit3(upper), unit3(fore)];
  return { offset: [a[0] * UPPER + b[0] * FORE, a[1] * UPPER + b[1] * FORE, a[2] * UPPER + b[2] * FORE], pole: a };
};
export const hold = (a: { offset: V3; pole: V3 }): Ik => handsAt(a.offset, a.pole);
/** Horizontal arm direction, `d` degrees round from straight out to the side towards straight ahead. */
const level = (d: number, up = 0): V3 => [Math.cos(rad(d)), up, Math.sin(rad(d))];

/*
 * Seated, seen from the front (or behind) with the camera a little above knee
 * height: the thighs point at the camera, so each knee sits `DROP` lower than
 * its hip and hides most of its thigh.
 */
const DROP = 0.08;
/** Hip height of a seat with the feet on plates `plate` above the floor. */
const seatHip = (plate = 0): number => plate + R.foot.ankleHeight + R.shank + DROP;
/** Thighs `abduct` degrees out from straight ahead, shins upright. */
function seatedLegs(abduct: number): Pick<Frame, 'joints' | 'projection'> {
  const along = Math.sqrt(R.thigh ** 2 - DROP ** 2);
  const x = along * Math.sin(rad(abduct));
  const a = deg(Math.atan2(x, DROP));
  const k = Math.hypot(x, DROP) / R.thigh;
  return { joints: { hipNear: a, kneeNear: -a, hipFar: a, kneeFar: -a }, projection: { legNear: k, legFar: k, shankNear: 1, shankFar: 1 } };
}
const seatedAt = (abduct: number, plate = 0): Frame => ({ root: { x: 0, y: seatHip(plate), pelvisDeg: 0 }, ...seatedLegs(abduct) });
const limb = (segment: 'upperArm' | 'forearm' | 'thigh' | 'shank', side: 'Near' | 'Far', at: number, front = 0): { kind: 'limb'; segment: `${typeof segment}${typeof side}`; at: number; front: number } => ({ kind: 'limb', segment: `${segment}${side}`, at, front });
const SIDES = ['Far', 'Near'] as const;
const mirrored = (side: 'Near' | 'Far', x: number): number => (side === 'Near' ? x : -x);
/** Seat and back pad behind a seated figure seen from the front. */
const seatFront = (hipY: number, backTop: number): Props => [
  { id: 'post', type: 'frame', points: pts([0, 0.01], [0, hipY]), width: 0.03 },
  { id: 'foot', type: 'frame', points: pts([-0.17, 0.008], [0.17, 0.008]) },
  { id: 'back', type: 'block', x: -0.085, y: r4(hipY + 0.05), w: 0.17, h: r4(backTop - hipY - 0.05), layer: 'back', solid: false },
  { id: 'seat', type: 'block', x: -0.15, y: r4(hipY - 0.105), w: 0.3, h: 0.05, layer: 'back', solid: false },
];

function pecDeck(): GuideSpec {
  const hip = seatHip();
  const top = hip + 0.55;
  return {
    key: 'machine-pec-deck',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'sweep', legs: true },
    props: [
      ...seatFront(hip, hip + 0.33),
      { id: 'yoke', type: 'frame', points: pts([-0.2, 0.01], [-0.2, top], [0.2, top], [0.2, 0.01]), width: 0.026 },
      ...SIDES.map((side) => ({ id: `pad${side}`, type: 'limb_pad' as const, anchor: limb('forearm', side, 0.42), out: -0.036, w: 0.036, h: 0.15, arm: [mirrored(side, 0.14), r4(top)] as [number, number] })),
    ],
    out: timedBy((p) => ({ ...seatedAt(16), ik: hold(bones(level(lerp(3, 101, p)), [0, 1, 0])) }), acrossElbow, 0.85),
    samples: EVEN,
    start: ['Open', 'Upper arms level, forearms on the pads'],
    end: ['Together', 'Pads meet in front of the chest'],
    backMid: { p: 0.5, caption: 'Open slowly, back stays on the pad' },
    ms: { out: 1000, hold: 400, back: 1700 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Front view, seated in a pec deck with the back on the pad, upper arms level and forearms upright on the pads. Sweep the pads round until they meet in front of the chest, pause, then open slowly. The upper arms stay level and the back stays on the pad.',
    motion: { ...SWEEP, main: [{ point: 'elbowNear' }] },
  };
}

const T_FLY = (p: number): { offset: V3; pole: V3 } => {
  const round = lerp(102, 9, p);
  const reach = reachAt(14);
  const o = level(round, -0.03);
  return { offset: [o[0] * reach, o[1] * reach, o[2] * reach], pole: mix3([1, -0.35, 0], [0, -0.45, -1], p) };
};

function reversePecDeck(): GuideSpec {
  const hip = seatHip();
  const top = hip + 0.55;
  return {
    key: 'machine-reverse-pec-deck',
    view: 'front',
    legGroove: 'wide',
    seenFrom: 'back',
    foreshorten: { arms: 'sweep', legs: true },
    props: [
      { id: 'chestPad', type: 'block', x: -0.09, y: r4(hip + 0.1), w: 0.18, h: 0.26, layer: 'back', solid: false },
      { id: 'yoke', type: 'frame', points: pts([-0.05, 0.01], [-0.05, top], [0.05, top], [0.05, 0.01]), width: 0.026 },
      { id: 'beam', type: 'frame', points: pts([-0.18, top], [0.18, top]), width: 0.026 },
      ...SIDES.map((side) => ({ id: `grip${side}`, type: 'limb_pad' as const, anchor: { kind: 'hand' as const, hand: side === 'Near' ? ('near' as const) : ('far' as const) }, w: 0.018, h: 0.1, paint: 'implement' as const, arm: [mirrored(side, 0.14), r4(top)] as [number, number], layer: 'mid' as const })),
      { id: 'seat', type: 'pad', x: 0, y: r4(hip - 0.085), w: 0.3, h: 0.05, front: true },
      { id: 'seatPost', type: 'frame', points: pts([0, 0.01], [0, hip - 0.12]), width: 0.03, layer: 'front' },
    ],
    out: timedBy((p) => ({ ...seatedAt(20), ik: hold(T_FLY(p)) }), across, 0.92),
    start: ['Start', 'Chest on the pad, arms reaching forward'],
    samples: EVEN,
    mid: { p: 0.5, label: 'Halfway', caption: 'Arms open wide at shoulder height' },
    end: ['Open', 'Arms out to the sides, shoulders down'],
    backMid: { p: 0.5, caption: 'Return slowly, same elbow bend' },
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Seen from behind, seated facing the machine with the chest on the pad and the arms reaching forward to the handles. Open the arms in a wide level arc until they are out to the sides at shoulder height, then return slowly. The elbow bend stays the same.',
    motion: SWEEP,
  };
}

function cableRearDelt(): GuideSpec {
  return {
    key: 'cable-rear-delt-fly',
    view: 'front',
    legGroove: 'wide',
    seenFrom: 'back',
    foreshorten: { arms: 'sweep' },
    props: columns(0.66, 0.86, true).map((c) => ({ ...c, cableFront: false })),
    out: timedBy((p) => ({ root: STAND, ik: { ...FRONT_FEET, ...hold(T_FLY(p)) } }), across, 0.92),
    samples: EVEN,
    start: ['Crossed', 'Arms reach forward, cables crossed'],
    end: ['Open', 'Arms out like a T, shoulders down'],
    backMid: { p: 0.5, caption: 'Return slowly, cables cross again' },
    ms: { out: 1000, hold: 400, back: 1800 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Seen from behind, standing between two cable columns with each hand holding the opposite cable and the arms reaching forward. Sweep the arms out to the sides at shoulder height until they make a T, then return slowly. The elbow bend stays the same and the torso stays still.',
    motion: SWEEP,
  };
}

function facePull(): GuideSpec {
  const body: Frame = { root: { x: STANDING.x, y: STANDING.y, pelvisDeg: 0 } };
  const start: V3 = [-0.085, 0.06, 0.352];
  const end = bones([1, -0.02, 0.06], [-0.22, 0.92, 0.3]);
  return {
    key: 'cable-face-pull',
    foreshorten: { arms: 'sweep' },
    props: [{ id: 'cable', type: 'cable_stack', x: 0.72, pulleyY: 1.06, hand: 'near', handle: 'rope', restLength: 0.25, cableFront: false }],
    out: timedBy((p) => ({ ...body, ik: { ...flatFeet(0), ...handsTo(...mix3(polarOf(start), polarOf(end.offset), p), mix3([1, -0.25, 0.1], end.pole, p)) } }), ahead, 0.5),
    start: ['Start', 'Arms straight, reaching to the high pulley'],
    end: ['Finish', 'Rope at the forehead, elbows out wide'],
    backMid: { p: 0.5, caption: 'Reach forward slowly, torso still' },
    ms: { out: 1000, hold: 400, back: 1600 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, standing and facing a high pulley with a rope in both hands, arms straight. Pull the rope to the forehead with the elbows out to the sides at shoulder height, until the hands are beside the head, then reach forward slowly. The torso stays upright.',
    motion: { main: [{ point: 'gripNear' }], primary: ['shoulderNear', 'elbowNear'], pairs: [] },
  };
}

function arnoldPress(): GuideSpec {
  const hip = seatHip();
  const pose = (p: number): Ik => {
    // The elbows open early, so the press is already overhead-bound by half-way.
    const front = (1 - p) ** 2.2;
    return handsTo(lerp(0.144, 0.372, p), 12 + 86 * front, lerp(-2, 86, p ** 0.93), mix3([1, -0.4, 0.2], [0, -1, 0.75], front));
  };
  return {
    key: 'dumbbell-arnold-press',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', legs: true },
    props: [...seatFront(hip, hip + 0.3), ...dumbbells('small', 'side')],
    out: (p) => ({ ...seatedAt(18), ik: pose(p) }),
    samples: EVEN,
    start: ['Bottom', 'Dumbbells in front of the chest, elbows in'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows open out to the sides as you press' },
    end: ['Top', 'Arms straight overhead'],
    backMid: { p: 0.5, caption: 'Same path back down, elbows come in' },
    ms: { out: 1200, hold: 200, back: 1700 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Front view, seated with the back on an upright bench, dumbbells close together in front of the upper chest and the elbows in front of the body. Open the elbows out to the sides and press overhead in one movement, then follow the same path down.',
    motion: { main: [{ point: 'gripNear' }], primary: ['shoulderNear'], pairs: [] },
  };
}

function machineLateral(): GuideSpec {
  const hip = seatHip();
  const S = trunkOf({ root: { x: 0, y: hip, pelvisDeg: 0 } }, 'front').shoulderNear;
  return {
    key: 'machine-lateral-raise',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', legs: true },
    props: [
      ...seatFront(hip, hip + 0.33),
      { id: 'yoke', type: 'frame', points: pts([-S.x, S.y], [-S.x, S.y + 0.24], [S.x, S.y + 0.24], [S.x, S.y]), width: 0.02 },
      ...SIDES.map((side) => ({ id: `arm${side}`, type: 'lever' as const, pivotX: r4(mirrored(side, S.x)), pivotY: r4(S.y), end: limb('upperArm', side, 0.8, 0.052), tip: 'roller' as const, tipR: 0.03 })),
    ],
    out: (p) => {
      const t = rad(lerp(14, 89, p));
      const upper: V3 = [Math.sin(t), -Math.cos(t), 0];
      return { ...seatedAt(16), ik: hold(bones(upper, [-0.3 * Math.cos(t), -0.18 * Math.sin(t), 0.95])) };
    },
    samples: EVEN,
    start: ['Bottom', 'Elbows bent, pads outside the upper arms'],
    end: ['Top', 'Upper arms level with the shoulders'],
    backMid: { p: 0.5, caption: 'Lower slowly, shoulders down' },
    ms: { out: 1000, hold: 400, back: 1800 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Front view, seated in a lateral raise machine with the elbows bent and the pads on the outside of the upper arms. Raise the elbows out to the sides until the upper arms are level with the shoulders, then lower slowly. The shoulders stay down and the torso stays still.',
    motion: { main: [{ point: 'elbowNear' }], primary: ['shoulderNear'], pairs: [] },
  };
}

function hipMachine(kind: 'abduction' | 'adduction'): GuideSpec {
  const outwards = kind === 'abduction';
  const plate = 0.07;
  const hip = seatHip(plate);
  const arms = hold(bones([0.35, -1, -0.12], [0.12, -1, 0.35]));
  const [narrow, wide] = outwards ? [7, 38] : [13, 38];
  return {
    key: `machine-hip-${kind}`,
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', legs: true },
    props: [
      ...seatFront(hip, hip + 0.4),
      ...SIDES.flatMap((side) => [
        { id: `rest${side}`, type: 'limb_pad' as const, anchor: limb('shank', side, 1), up: -0.048, w: 0.1, h: 0.018, layer: 'back' as const },
        { id: `pad${side}`, type: 'limb_pad' as const, anchor: limb('shank', side, 0.04), out: outwards ? 0.05 : -0.05, w: 0.036, h: 0.12 },
        { id: `grip${side}`, type: 'frame' as const, points: pts([mirrored(side, 0.1), hip - 0.09], [mirrored(side, 0.21), hip - 0.09], [mirrored(side, 0.21), hip + 0.03]), width: 0.018 },
      ]),
    ],
    out: (p) => ({ ...seatedAt(outwards ? lerp(narrow, wide, p) : lerp(wide, narrow, p), plate), ik: arms }),
    start: outwards ? ['Closed', 'Knees together, pads outside the knees'] : ['Open', 'Knees apart, pads inside the knees'],
    end: outwards ? ['Open', 'Knees pushed wide, hips still'] : ['Closed', 'Knees squeezed together, hips still'],
    backMid: { p: 0.5, caption: outwards ? 'Come back together slowly' : 'Open slowly under control' },
    ms: outwards ? { out: 1000, hold: 400, back: 1600 } : { out: 1000, hold: 500, back: 1700 },
    work: 'out',
    ...(outwards ? { focus: { adjust: { abductors: { s: [-0.25, 0.95], d: 0.6 } } } } : {}),
    checks: { planted: [] },
    summary: outwards
      ? 'Front view, seated in a hip abduction machine with the back on the pad, hands on the handles and pads on the outside of the knees. Push both knees wide by the same amount, pause, then come back slowly. The hips and torso stay still.'
      : 'Front view, seated in a hip adduction machine with the back on the pad, hands on the handles and pads on the inside of the knees. Squeeze both knees together, pause, then open slowly. The hips and torso stay still.',
    motion: { main: [{ point: 'kneeNear' }], primary: ['hipNear'], pairs: [] },
  };
}

/* ---------- Stepping lifts ---------- */

/** Joint angles of a leg whose ankle is at `ankle` with the heel `sole` degrees up. */
export function legJoints(hip: Vec, lean: number, ankle: Vec, sole: number): { hip: number; knee: number; ankle: number } {
  const sol = solveTwoBoneIk(hip, ankle, R.thigh, R.shank, 'ccw');
  const thigh = angleOf(hip, sol.mid);
  const shank = angleOf(sol.mid, sol.end);
  return { hip: thigh + lean, knee: thigh - shank, ankle: -sole - shank };
}
export const FLAT_ANKLE = R.foot.ankleHeight;
/** Split stance, near foot flat at x = 0, far foot on its ball behind: hips `p` of the way from tall to the bottom. */
export const LUNGE = { ball: -0.41, hip: (p: number): Vec => mix(v(-0.195, 0.468), v(-0.205, 0.292), p), 
  /** The heel stays as it landed until the first key of the drop: the stop before the foot leaves again can't carry a turning foot. */
  sole: (p: number): number => lerp(43, 60, clamp01((p - 0.25) / 0.75) ** 1.7) };
/** Where the step lands: hips already on their way down, so both knees are bent. */
const LANDED = 0.24;
const HANG = (lean: number): NonNullable<Frame['joints']> => ({ shoulderNear: lean, elbowNear: 4, shoulderFar: lean, elbowFar: 4, neck: -lean * 0.4 });

/** The drop from the landed step to the bottom. */
const lungeDrop = (lean: (p: number) => number) => (p: number): Frame => {
  const hip = LUNGE.hip(lerp(LANDED, 1, p));
  return { root: { x: hip.x, y: hip.y, pelvisDeg: lean(p) }, ik: { footNear: { x: 0, y: 0, planted: true }, footFar: { x: LUNGE.ball, y: 0, soleDeg: LUNGE.sole(p), pivot: 'ball', planted: true } } };
};

/** What a lunge carries. */
export interface Load {
  props: Props;
  joints: (lean: number) => NonNullable<Frame['joints']>;
  ik: Ik;
  projection?: NonNullable<Frame['projection']>;
}
const DUMBBELLS: Load = { props: dumbbells('medium', 'side'), joints: HANG, ik: {} };
const BAR: Load = { props: barbell('medium', { kind: 'segment', segment: 'thorax', at: 0.97, front: -0.06 }), joints: (lean) => ({ neck: -lean * 0.4 }), ik: bothHands({ prop: 'bar' }), projection: { armNear: 0.8, armFar: 0.8, forearmNear: 0.68, forearmFar: 0.68 } };
export const carrying = (load: Load, move: (p: number) => Frame) => (p: number): Frame => {
  const f = move(p);
  return { ...f, joints: { ...f.joints, ...load.joints(f.root.pelvisDeg) }, ik: { ...f.ik, ...load.ik }, ...(load.projection === undefined ? {} : { projection: load.projection }) };
};
const LANDED_HIP = ((): Vec => {
  const at = LUNGE.hip(LANDED);
  return v(r4(at.x), r4(at.y));
})();
const PUSH = { ms: 750, work: true } as const;
const STEP_KEYS = [0.22, 0.6] as const;

/** Far leg steps back: near foot planted, the far leg swings as joint angles so the knee never snaps. */
function reverseLunge(kind: 'dumbbell' | 'barbell'): GuideSpec {
  const bar = kind === 'barbell';
  const load = bar ? BAR : DUMBBELLS;
  const lean = 5;
  const drop = carrying(load, lungeDrop((p) => lerp(lean, bar ? 10 : 8, p)));
  const a = legJoints(STANDING, 0, v(-0.012, FLAT_ANKLE), 0);
  const b = legJoints(LANDED_HIP, lean, ankleOnBall(v(LUNGE.ball, 0), LUNGE.sole(0)), LUNGE.sole(0));
  const near = legJoints(LANDED_HIP, 0, v(0, FLAT_ANKLE), 0);
  const step = carrying(load, (p) => {
    // The near knee and shin bend evenly, so the hips swing back on the planted leg.
    const hip = hipFrom(v(0, FLAT_ANKLE), lerp(3, near.knee - near.hip, p), lerp(7, near.knee, p));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(0, lean, p) }, joints: { hipFar: lerp(a.hip, b.hip, p ** 1.2), kneeFar: lerp(a.knee, b.knee, p ** 0.6), ankleFar: lerp(a.ankle, b.ankle, p ** 0.42) }, ik: { footNear: { x: 0, y: 0, planted: true }, footFar: null } };
  });
  return {
    key: `${kind}-reverse-lunge`,
    props: load.props,
    out: step,
    stages: [
      { move: step, ms: 800, samples: STEP_KEYS, end: [bar ? null : 'Step back', 'Far foot lands on its ball, near foot unmoved'] },
      { move: drop, ms: 900, hold: 200, end: ['Bottom', 'Near thigh level, back knee off the floor'] },
      { ...PUSH, move: drop, reverses: 1, ...(bar ? { end: ['Return', 'Push through the front foot to step back in'] as const } : {}) },
      { ...PUSH, move: step, samples: STEP_KEYS, reverses: 0 },
    ],
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: [bar ? 'Standing' : 'Stand', bar ? 'Stand tall, bar on the upper back' : 'Stand tall, dumbbells at your sides'],
    end: ['Bottom', ''],
    ms: { out: 0, hold: 0, back: 0, startHold: 200 },
    work: 'back',
    checks: { planted: ['footNear'], ...(bar ? { barProp: 'bar', barDriftMax: 0.25 } : {}) },
    summary: `Side view, standing tall with ${bar ? 'the bar on the upper back' : 'a dumbbell in each hand'}. Step the far leg back onto the ball of the foot, then drop until the near thigh is level and the back knee is just above the floor. Push through the near foot to stand and bring the feet together. The near foot never moves.`,
    motion: { main: [{ point: 'hip' }], primary: ['kneeNear', 'kneeFar'], pairs: [] },
  };
}

/** Near leg steps forward: the far foot stays on its ball, the near leg swings as joint angles. */
function forwardLunge(): GuideSpec {
  const lean = 5;
  const drop = carrying(DUMBBELLS, lungeDrop(() => lean));
  const farFlat = v(LUNGE.ball - R.foot.ball, FLAT_ANKLE);
  const stand = hipFrom(farFlat, 5, 12);
  const a = legJoints(stand, 0, v(farFlat.x + 0.012, FLAT_ANKLE), 0);
  const b = legJoints(LANDED_HIP, lean, v(0, FLAT_ANKLE), 0);
  const far = legJoints(LANDED_HIP, 0, ankleOnBall(v(LUNGE.ball, 0), LUNGE.sole(0)), LUNGE.sole(0));
  const step = carrying(DUMBBELLS, (p) => {
    const sole = LUNGE.sole(0) * p;
    const hip = hipFrom(ankleOnBall(v(LUNGE.ball, 0), sole), lerp(5, far.knee - far.hip, p), lerp(12, far.knee, p));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(0, lean, p) }, joints: { hipNear: lerp(a.hip, b.hip, p ** 0.9), kneeNear: lerp(a.knee, b.knee, p ** 0.8), ankleNear: lerp(a.ankle, b.ankle, p) }, ik: { footNear: null, footFar: { x: LUNGE.ball, y: 0, soleDeg: sole, pivot: 'ball', planted: true } } };
  });
  return {
    key: 'dumbbell-forward-lunge',
    props: DUMBBELLS.props,
    out: step,
    stages: [
      { move: step, ms: 700, samples: [0.12, 0.4, 0.75], end: [null, 'Land heel first about a stride in front'] },
      { move: drop, ms: 900, samples: [0.25, 0.62], hold: 200, end: ['Bottom', 'Back knee just above the floor, torso upright'] },
      { ...PUSH, move: drop, samples: [0.25, 0.62], reverses: 1, end: ['Push back', 'Push off the front foot to step back'] },
      { ...PUSH, move: step, samples: [0.12, 0.4, 0.75], reverses: 0 },
    ],
    start: ['Standing', 'Stand tall, dumbbells at your sides'],
    end: ['Bottom', ''],
    ms: { out: 0, hold: 0, back: 0, startHold: 200 },
    work: 'back',
    checks: { planted: ['footFar'] },
    summary: 'Side view, standing tall with a dumbbell in each hand. Step the near leg forward about a stride and land heel first, then lower until the back knee is just above the floor. Push off the front foot to step back and stand tall. The torso stays upright and the back foot stays on its ball.',
    motion: { main: [{ point: 'hip' }], primary: ['kneeNear', 'kneeFar'], pairs: [] },
  };
}

/** Near foot on the bench; the far leg trails as joint angles, bending to clear the edge. */
function stepUp(): GuideSpec {
  const h = 0.16;
  const box = v(0, h + FLAT_ANKLE);
  const near = { shin: [16, 2], knee: [88, 5] } as const;
  const hipAt = (p: number): Vec => hipFrom(box, lerp(near.shin[0], near.shin[1], p), lerp(near.knee[0], near.knee[1], p));
  const [low, top] = [hipAt(0), hipAt(1)];
  const farX = low.x - Math.sqrt(0.488 ** 2 - (low.y - FLAT_ANKLE) ** 2);
  const a = legJoints(low, 12, v(farX, FLAT_ANKLE), 0);
  const b = legJoints(top, 0, v(-0.014, h + FLAT_ANKLE), 0);
  /** 0 at both ends, 1 at `peak`. */
  const bump = (p: number, peak: number): number => {
    const q = clamp01(p) ** (Math.log(0.5) / Math.log(peak));
    return 4 * q * (1 - q);
  };
  const lean = (p: number): number => 12 * (1 - clamp01(p) ** 2);
  const move = carrying(DUMBBELLS, (p) => {
    const hip = hipAt(p);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean(p) }, joints: { hipFar: lerp(a.hip, b.hip, p) + 6 * bump(p, 0.58), kneeFar: lerp(a.knee, b.knee, p) + 60 * bump(p, 0.5), ankleFar: lerp(a.ankle, b.ankle, p ** 4) }, ik: { footNear: { x: 0, y: h, planted: true } } };
  });
  return {
    key: 'dumbbell-step-up',
    props: [{ id: 'bench', type: 'block', x: -0.085, y: 0, w: 0.42, h }, ...DUMBBELLS.props],
    out: move,
    samples: FINE,
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: ['Start', 'Whole near foot on the bench, lean in slightly'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Push through the top leg' },
    end: ['Top', 'Stand tall on the bench'],
    backMid: { p: 0.5, caption: 'Lower yourself slowly' },
    ms: { out: 1200, hold: 300, back: 1700 },
    work: 'out',
    checks: { planted: ['footNear'] },
    summary: 'Side view, facing a bench with the whole near foot on it, a dumbbell in each hand and a slight forward lean. Push through the near foot to stand up on the bench until that leg is straight, then lower slowly back to the floor. The dumbbells hang straight down.',
    motion: {
      main: [{ point: 'hip' }],
      primary: ['kneeNear', 'hipNear'],
      pairs: [['hipNear', 'kneeNear']],
      excursions: {
        kneeFar: { maxDeg: 75, why: 'the free leg bends to lift its foot over the bench edge, then straightens beside the other' },
        hipFar: { maxDeg: 20, why: 'the free thigh swings forward to bring its foot over the bench edge' },
      },
    },
  };
}

/**
 * Walking lunge: the floor scrolls one stride per half cycle under hips that
 * travel evenly, so each foot stays where it lands until it swings through.
 */
export function walkingLunge(o: { key: string; load: Load; lean: number; low: number; captions: readonly [string, string, string, string]; summary: string; props?: Props }): GuideSpec {
  const stride = 0.495;
  const N = 14;
  /** Lift-off and landing, in half cycles after the bottom of the other leg's lunge. */
  const LIFT = 1 / 7;
  const LAND = 6 / 7;
  /** Hip x over a front foot at 0 at the bottom. */
  const X = -0.195;
  /** Ball of a foot `u` half cycles after its own lunge bottom (−LAND…2−LAND planted from landing on), in the floor's frame (its ball planted at 0). */
  const footAt = (u: number): { x: number; y: number; soleDeg: number; planted: boolean } => {
    // Planted from landing (u = LAND − 1) to lift-off (u = 1 + LIFT); swinging for the rest of the two half cycles.
    if (u <= 1 + LIFT + 1e-9) {
      const roll = clamp01((u - 0.45) / 0.55);
      return { x: 0, y: 0, soleDeg: u <= 1 ? 60 * roll ** 1.6 : lerp(60, 74, (u - 1) / LIFT), planted: true };
    }
    const q = clamp01((u - 1 - LIFT) / (LAND - LIFT));
    const e = q * q * (3 - 2 * q);
    return { x: 2 * stride * e, y: 0.1 * Math.max(0, Math.sin(Math.PI * q)) ** 1.3 * (1 - 0.35 * q), soleDeg: lerp(74, 0, q ** 1.3), planted: false };
  };
  const frameAt = (t: number): Frame => {
    const y = (0.518 + o.low) / 2 - ((0.518 - o.low) / 2) * Math.cos(4 * Math.PI * t);
    const foot = (own: number): NonNullable<Ik['footNear']> => {
      // Half cycles since this foot's own bottom, in [LAND − 1, LAND + 1).
      const raw = 2 * t - own;
      const u = raw < LAND - 1 - 1e-9 ? raw + 2 : raw;
      const f = footAt(u);
      return { x: f.x - stride * u + R.foot.ball, y: f.y, soleDeg: f.soleDeg, pivot: 'ball', planted: f.planted };
    };
    return carrying(o.load, () => ({ root: { x: X, y, pelvisDeg: o.lean }, ik: { footNear: foot(0), footFar: foot(1) } }))(0);
  };
  const labels: Record<number, readonly [string, string]> = {
    0: ['Near-leg lunge', o.captions[0]],
    [N / 4]: ['Far leg passes', o.captions[1]],
    [N / 2]: ['Far-leg lunge', o.captions[2]],
    [(3 * N) / 4]: ['Near leg passes', o.captions[3]],
  };
  const at = [0, 1, 2, 3.5, 5, 6, 7, 8, 9, 10.5, 12, 13];
  return {
    key: o.key,
    props: o.load.props,
    out: (p) => frameAt(p),
    gait: {
      scroll: 2 * stride,
      ms: 4000,
      keys: at.map((k) => ({ t: k / N, frame: frameAt(r4(k / N)), ...(labels[k] === undefined ? {} : { label: labels[k][0], caption: labels[k][1] }) })),
      work: [{ from: 0, to: 0.25 }, { from: 0.5, to: 0.75 }],
    },
    start: ['', ''],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: o.summary,
    motion: { main: [{ point: 'hip' }], primary: [], pairs: [], phases: [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1]] },
  };
}

/* ---------- Static holds: the held position, breathing ---------- */

/** One slow breath: the ribs lift a little, everything else stays put. */
export const BREATH = { ms: { out: 1600, hold: 200, back: 2200 }, work: 'out', end: ['', ''], hold: true } as const;

function sidePlank(): GuideSpec {
  // Lying across the picture: head on the left, the figure's right (far) side underneath.
  const elbowY = 0.024;
  const ankleY = 0.05;
  /** The lower leg's lean towards the body's line, and the upper leg's, so the feet stack. */
  const [LOWER, UPPER_LEG] = [4, 10];
  const bodyAt = (tilt: number): { root: Vec; S: Vec; T: Vec; hipFar: Vec } => {
    const t = trunkOf({ root: { x: 0, y: 0, pelvisDeg: -tilt } }, 'front');
    const root = v(0, elbowY + UPPER - t.shoulderFar.y);
    return { root, S: t.shoulderFar, T: t.shoulderNear, hipFar: t.hipFar };
  };
  const leg = R.thigh + R.shank;
  const tilt = solve((x) => {
    const b = bodyAt(x);
    return b.root.y + b.hipFar.y - leg * Math.cos(rad(x + LOWER)) - ankleY;
  }, 50, 88);
  const b = bodyAt(tilt);
  const support = bones([0, -1, 0], [0.45, 0, 0.9]);
  const hipTop = onTrunk(trunkOf({ root: { x: 0, y: 0, pelvisDeg: -tilt } }, 'front'), 'pelvis', 0.55, 0.105);
  const top = handsAt([hipTop.x - b.T.x, hipTop.y - b.T.y, 0.02], [0.25, 1, 0.1]);
  return {
    key: 'bodyweight-side-plank',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', lying: true },
    props: mat(-0.5, 1.15),
    out: (p) => ({
      root: { x: b.root.x, y: b.root.y, pelvisDeg: -tilt },
      joints: { hipNear: tilt - UPPER_LEG, hipFar: -(tilt + LOWER), neck: 1.5 * p },
      ik: { handFar: hold(support).handFar ?? null, handNear: { ...top.handNear, reach: (top.handNear?.reach ?? 0) - 0.004 * p } },
    }),
    ...BREATH,
    start: ['Hold', 'Straight line from head to feet, hips up'],
    checks: { planted: [], romSkip: { angles: ['pelvis', 'hipNear', 'hipFar'], reason: 'the whole body lies across the picture, so these are its tilt, not joint angles' } },
    summary: 'Front view of the body lying across the picture, head on the left. On one forearm with the elbow under the shoulder and the feet stacked, the hips are lifted so the head, hips and feet make one straight line. The top hand rests on the hip. The hold is still, with steady breathing.',
    motion: { main: [{ point: 'head' }], primary: [], pairs: [] },
  };
}

function wallSit(): GuideSpec {
  const hip = hipFrom(v(0, FLAT_ANKLE), 0, 90);
  const wall = r4(hip.x - BACK_DEPTH);
  return {
    key: 'bodyweight-wall-sit',
    props: [{ id: 'wall', type: 'block', x: r4(wall - 0.05), y: 0, w: 0.05, h: 0.98 }],
    out: (p) => ({ root: { x: hip.x, y: hip.y, pelvisDeg: 0 }, shoulderLift: 0.005 * p, joints: { neck: -1.5 * p, shoulderNear: 4, elbowNear: 10, shoulderFar: 4, elbowFar: 10 }, ik: flatFeet(0) }),
    ...BREATH,
    start: ['Hold', 'Thighs level, back flat, breathe steadily'],
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'wall' }] },
    summary: 'Side view, back flat against a wall on the left, thighs level with the floor, knees over the ankles and arms hanging by the sides. The hold is still, with steady breathing.',
    motion: { main: [{ point: 'shoulderNear' }], primary: [], pairs: [] },
  };
}

function deadHang(): GuideSpec {
  const H = v(0.135, 1.4);
  const base = trunkOf({ root: { x: 0, y: 0, pelvisDeg: 0 } }, 'front').shoulderNear;
  const S = v(base.x, H.y - 0.3745);
  const a = arm3(S, H, 0, 0.01, [1, 0, 0.1]);
  return {
    key: 'bodyweight-dead-hang',
    view: 'front',
    legGroove: 'wide',
    props: [
      { id: 'posts', type: 'frame', points: pts([-0.42, 0.01], [-0.42, H.y], [0.42, H.y], [0.42, 0.01]), width: 0.024 },
      { id: 'bar', type: 'barbell', plates: 'none', anchor: { kind: 'fixed', x: 0, y: H.y }, gripHalfWidth: H.x },
      { id: 'box', type: 'block', x: -0.17, y: 0, w: 0.34, h: 0.13, layer: 'back', solid: false },
    ],
    out: (p) => ({ root: { x: 0, y: S.y - base.y, pelvisDeg: 0 }, joints: { neck: 1.5 * p, hipNear: 1, hipFar: 1 }, ik: bothHands({ prop: 'bar', bend: a.bend }), projection: bothArms(a) }),
    ...BREATH,
    start: ['Hang', 'Arms straight, body still, breathe steadily'],
    // The muscles that close the hand are in the forearm; a coloured fist alone is a spot at thumbnail size.
    focus: { hide: ['forearms'], add: [{ muscle: 'grip', region: 'forearm.face 0.05–0.85 c0 w0.8' }] },
    checks: { planted: [] },
    summary: 'Front view, hanging from a bar with straight arms, hands about shoulder width and the legs relaxed. A box is under the feet to step back onto. The hang is still, with steady breathing.',
    motion: { main: [{ point: 'head' }], primary: [], pairs: [] },
  };
}

function hollowHold(): GuideSpec {
  const hip = v(0.02, 0.068);
  return {
    key: 'bodyweight-hollow-body-hold',
    props: mat(-0.85, 1.5),
    out: (p) => {
      const joints = { lumbar: 5, thoracic: 14 - 1.2 * p, neck: 6 + 0.6 * p, hipNear: 24, hipFar: 23.4, kneeNear: 2, kneeFar: 2, ankleNear: -38, ankleFar: -38, shoulderNear: 168, shoulderFar: 168, elbowNear: 5, elbowFar: 5 };
      return { root: { x: hip.x, y: hip.y, pelvisDeg: -90 }, joints };
    },
    ...BREATH,
    start: ['Hold', 'Lower back pressed down, ribs down, breathe'],
    checks: { planted: [], rests: [{ part: 'trunk', on: 'floor' }] },
    summary: 'Side view, lying on the back with the head on the left. The shoulder blades and the straight legs are lifted a little off the mat, arms by the ears, so the body makes a shallow curve and only the lower back and hips touch the mat. The hold is still, with steady breathing.',
    motion: { main: [{ point: 'head' }], primary: [], pairs: [] },
  };
}

export const BATCH_05: readonly (() => GuideSpec)[] = [cableFly, pecDeck, reversePecDeck, facePull, cableRearDelt, arnoldPress, machineLateral, () => hipMachine('abduction'), () => hipMachine('adduction'), () => reverseLunge('dumbbell'), () => reverseLunge('barbell'), forwardLunge, stepUp, () => walkingLunge({ key: 'dumbbell-walking-lunge', load: DUMBBELLS, lean: 5, low: 0.292, captions: ['Near thigh level, back knee just off the floor', 'Stand tall and step straight through', 'Same depth on the other leg', 'Each step runs into the next'], summary: 'Side view, walking forward over a moving floor with a dumbbell in each hand. Take a long step, lower the back knee to just above the floor, then push through the front foot and step straight into the next lunge on the other leg. The torso stays upright and the arms hang still.' }), sidePlank, wallSit, deadHang, hollowHold];
