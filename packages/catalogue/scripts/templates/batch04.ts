/** Batch 04: paused, unilateral and kettlebell lifts, one spec per exercise. Numbers follow each entry's guide brief. */
import { add, fromDown, fromUp, scale, sub, v, type Vec } from '../../src/figure/math.ts';
import { angleOf, arcBetween, arm3, BACK_DEPTH, bothArms, bothHands, flatFeet, frontOf, hipFrom, lerp, mix, onTrunk, r4, R, SHOULDER_Z, solve, timedBy, trunkOf, UPPER, type Arm3, type Frame, type GuideSpec, type Ik } from './kit.ts';
import { barbell, dumbbells, flatBench, mat, pts, seat, smithFrame, type Props } from './equipment.ts';
import { ANKLE, EVEN, FINE, FRONT_FEET, FRONT_HIP, heldArm, lever, NEAR_HAND, ON_BENCH, through } from './batch02.ts';
import { BENCH_BODY, BENCH_LEGS, bodyOf, SEATED, SIT, STANDING, SUPINE_NECK, trunk } from './common.ts';
import { elbowHinge, handPath, MOTION, palmArm, pushUp, reach, squat } from './families.ts';

/** Side view: the far arm holding something on its own. */
const farArm = (a: Arm3, H: Vec): { ik: Ik; projection: NonNullable<Frame['projection']> } => ({ ik: { handFar: { x: H.x, y: H.y, bend: a.bend } }, projection: { armFar: a.k.arm, forearmFar: a.k.fore } });
const nearArm = (a: Arm3, H: Vec): { ik: Ik; projection: NonNullable<Frame['projection']> } => ({ ik: { handNear: { x: H.x, y: H.y, bend: a.bend } }, projection: { armNear: a.k.arm, forearmNear: a.k.fore } });
/** A nearly straight arm pointing from the shoulder towards `H`, as joint angles. */
const longArm = (S: Vec, H: Vec, lean: number, elbow = 6): NonNullable<Frame['joints']> => {
  const s = angleOf(S, H) + lean - elbow / 2;
  return { shoulderNear: s, elbowNear: elbow, shoulderFar: s, elbowFar: elbow };
};
const REST = trunkOf({ root: { x: 0, y: 0, pelvisDeg: 0 } });
/** Hands on the hips, elbows back and out. */
const HANDS_ON_HIPS = heldArm(onTrunk(REST, 'pelvis', 0.7, 0.03), 0.12, [-0.8, 0.1, 1]);
const BAR_ON_BACK = { kind: 'segment', segment: 'thorax', at: 0.97, front: -0.06 } as const;
const BAR_ARMS = { armNear: 0.8, armFar: 0.8, forearmNear: 0.68, forearmFar: 0.68 };
const barOnBack = (f: Frame): Vec => onTrunk(trunkOf(f), 'thorax', 0.97, -0.06);
const kettlebell = (size: 'small' | 'medium' | 'large'): Props => [{ id: 'kb', type: 'kettlebell', size, layer: 'mid', anchor: { kind: 'hand', hand: 'near' } }];

/* ---------- Paused lifts ---------- */

function pausedBench(): GuideSpec {
  const t = trunk(BENCH_BODY);
  const top = reach(t.shoulderNear, 178, 0.2, 0.98);
  const touch = onTrunk(t, 'thorax', 0.3, 0.09);
  return {
    key: 'barbell-paused-bench-press',
    props: [...flatBench(-0.45, 0.7, 0.24), ...barbell('large')],
    out: handPath({ body: BENCH_BODY, legs: BENCH_LEGS, hand: (p) => mix(top, touch, p), gripZ: 0.2, toward: (p) => [lerp(0.35, 0.1, p), -1, 0.35], prop: 'bar' }),
    start: ['Top', 'Arms straight, bar over the shoulders'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Lower under control, forearms vertical' },
    end: ['Pause', 'Bar light on the chest, completely still'],
    backMid: { p: 0.5, caption: 'Press hard from the dead stop' },
    ms: { out: 1600, hold: 2000, back: 1100 },
    work: 'back',
    trace: 'bar',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { ...ON_BENCH, barProp: 'bar', barDriftMax: 0.16 },
    summary: 'Side view, lying on a flat bench with the head on the left, feet flat. Lower the bar to a light touch on the chest, hold it completely still for two seconds, then press it back over the shoulders. The hips stay on the bench.',
    motion: MOTION.press,
  };
}

function backSquat(kind: 'paused' | 'box'): GuideSpec {
  const box = kind === 'box';
  const barX = 0.018;
  const move = timedBy(squat({ shin: box ? [7, 15] : [8, 29], knee: box ? [16, 104] : [15, 117], barX, neck: box ? [-4, -20] : [-4, -22] }), (f) => barOnBack(f).y, box ? 0.76 : 0.82);
  const low = move(1).root;
  return {
    key: box ? 'barbell-box-squat' : 'barbell-paused-back-squat',
    props: [...(box ? ([{ id: 'box', type: 'block', x: r4(low.x - 0.18), y: 0, w: 0.25, h: r4(low.y - SIT), layer: 'back' }] as Props) : []), ...barbell('large', BAR_ON_BACK)],
    out: move,
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    projection: BAR_ARMS,
    start: ['Start', box ? 'Stand tall just in front of the box' : 'Stand tall, bar over mid-foot'],
    mid: { p: 0.5, label: 'Halfway', caption: box ? 'Hips travel back towards the box' : 'Hips and knees bend together' },
    end: box ? ['On the box', 'Hips lightly on the box, back still braced'] : ['Pause', 'Dead stop at the bottom, nothing moves'],
    backMid: { p: 0.5, caption: box ? 'Drive up without rocking back' : 'Drive straight up from still' },
    ms: { out: box ? 1700 : 1600, hold: box ? 600 : 2000, back: box ? 1100 : 1200 },
    work: 'back',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.012, planted: ['footNear', 'footFar'] },
    summary: box
      ? 'Side view, facing right with a box behind, the bar on the upper back. Send the hips back and bend the knees until the hips touch the box lightly, pause with the back braced, then drive up. The bar stays over mid-foot.'
      : 'Side view, facing right, the bar on the upper back. Squat until the hip crease is just below the knee, hold completely still for two seconds, then drive straight up. The bar stays over mid-foot and the heels stay down.',
    motion: { main: [{ prop: 'bar' }, { point: 'hip' }], primary: ['hipNear', 'kneeNear', 'pelvis'], pairs: [['hipNear', 'kneeNear']] },
  };
}

/* ---------- Rows ---------- */

function pendlayRow(): GuideSpec {
  const hip = hipFrom(ANKLE, 16, 58);
  const floor = 0.126;
  const lift = Math.sqrt((0.985 * (UPPER + R.forearm + R.grip)) ** 2 - (0.17 - SHOULDER_Z) ** 2);
  const lean = solve((l) => trunk(bodyOf(hip, l)).shoulderNear.y - floor - lift, 60, 95);
  const b = bodyOf(hip, lean, -20);
  const t = trunk(b);
  const low = v(t.shoulderNear.x, floor);
  const top = v(t.shoulderNear.x - 0.075, onTrunk(t, 'thorax', 0.15, 0.088).y);
  return {
    key: 'barbell-pendlay-row',
    props: barbell('large'),
    out: handPath({ body: b, legs: flatFeet(0), hand: (p) => mix(low, top, p), gripZ: 0.17, toward: [-0.6, 1, 0.45], prop: 'bar' }),
    start: ['Floor', 'Back level, arms straight, plates on the floor'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows drive up, back angle fixed' },
    end: ['Top', 'Bar at the lower chest, torso still level'],
    backMid: { p: 0.5, caption: 'Lower to a dead stop on the floor' },
    ms: { startHold: 400, out: 800, hold: 200, back: 1000 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.09, planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, bent over with the back about level and the bar on the floor. Pull the bar fast to the lower chest, then lower it to a dead stop on the floor before every rep. The torso, hips and knees stay still.',
    motion: MOTION.press,
  };
}

function threePointRow(): GuideSpec {
  const hip = v(-0.13, 0.485);
  const b = bodyOf(hip, 68, -14);
  const S = trunk(b).shoulderNear;
  const hang = reach(S, 0, SHOULDER_Z + 0.02, 0.985);
  const top = add(S, v(-0.115, -0.185));
  const bench = 0.25;
  const palm = v(S.x + 0.09, bench);
  const f = palmArm(S, v(palm.x - R.palm.back, bench + R.palm.up), 0.12, [1, -0.2, 0.5]);
  return {
    key: 'dumbbell-three-point-row',
    props: [...flatBench(palm.x - 0.12, 0.6, bench), { id: 'db', type: 'dumbbell', size: 'medium', seen: 'side', anchor: { kind: 'hand', hand: 'near' } }],
    out: (p) => {
      const H = mix(hang, top, p);
      const a = arm3(S, H, SHOULDER_Z, SHOULDER_Z + 0.02, [-1, 0.5, 0.2]);
      return {
        root: { x: hip.x, y: hip.y, pelvisDeg: b.lean },
        joints: { neck: b.neck },
        ik: { footNear: { x: -0.13, y: 0, planted: true }, footFar: { x: 0.0, y: 0, planted: true }, handNear: { x: H.x, y: H.y, bend: a.bend }, handFar: { x: palm.x, y: palm.y, contact: 'palm', bend: f.bend } },
        projection: { armNear: a.k.arm, forearmNear: a.k.fore, armFar: f.projection.armFar ?? 1, forearmFar: f.projection.forearmFar ?? 1 },
      };
    },
    start: ['Bottom', 'Far hand on the bench, near arm hanging'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbow drives back, torso still' },
    end: ['Top', 'Dumbbell beside the ribs, back flat'],
    backMid: { p: 0.5, caption: 'Lower to a straight arm' },
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'db',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear'] },
    summary: 'Side view, leaning well forward with a flat back, the far hand on a bench, both feet on the floor and a dumbbell hanging from the near arm. Row it up beside the lower ribs with the elbow driving back, pause, then lower to a straight arm.',
    motion: MOTION.pressGrip,
  };
}

function singleArmCableRow(): GuideSpec {
  const hip = v(0, 0.37);
  const [thigh, shank] = [80, 55];
  const knee = add(hip, scale(fromDown(thigh), R.thigh));
  const ankle = add(knee, scale(fromDown(shank), R.shank));
  const sole = add(ankle, scale(fromDown(shank), R.foot.ankleHeight + 0.009));
  const up = fromDown(shank + 90);
  const plate = [add(sole, scale(up, 0.15)), add(sole, scale(up, -0.07))] as const;
  const at = (p: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lerp(5, 0, p) }, joints: { neck: 0 } });
  const h0 = reach(trunkOf(at(0)).shoulderNear, 66, 0.1, 0.975);
  const h1 = onTrunk(trunkOf(at(1)), 'lumbar', 0.9, 0.05);
  const rest = add(hip, add(scale(fromDown(thigh), 0.15), v(0, 0.042)));
  return {
    key: 'cable-single-arm-row',
    props: [
      ...seat(-0.12, 0.24, hip.y - SIT),
      { id: 'rail', type: 'frame', points: pts([0, 0.008], [plate[1].x, 0.008], [plate[1].x, plate[1].y]) },
      { id: 'plate', type: 'frame', points: pts([plate[0].x, plate[0].y], [plate[1].x, plate[1].y]), width: 0.018 },
      { id: 'cable', type: 'cable_stack', x: 0.72, pulleyY: 0.5, hand: 'near', handle: 'stirrup', restLength: 0.35 },
    ],
    out: (p) => {
      const f = at(p);
      const lean = f.root.pelvisDeg;
      const S = trunkOf(f).shoulderNear;
      const H = mix(h0, h1, p);
      const n = nearArm(arm3(S, H, SHOULDER_Z, 0.11, [-0.8, -0.7, 0.15]), H);
      const o = farArm(arm3(S, rest, SHOULDER_Z, 0.08, [-0.8, -0.4, 0.4]), rest);
      return { ...f, joints: { ...f.joints, hipNear: thigh + lean, kneeNear: thigh - shank, ankleNear: 0, hipFar: thigh + lean - 1, kneeFar: thigh - shank, ankleFar: 0 }, ik: { ...n.ik, ...o.ik }, projection: { ...n.projection, ...o.projection } };
    },
    start: ['Start', 'Near arm straight out, far hand on the thigh'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbow moves back close to the body' },
    end: ['Finish', 'Elbow just behind the body, no twist'],
    backMid: { p: 0.5, caption: 'Return slowly to a full reach' },
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'cable',
    checks: { planted: [], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated facing a low cable with the feet on the plate, holding the handle in the near hand with the far hand on the thigh. Pull the handle to the lower ribs, pause, then return slowly to a straight arm. The torso stays square.',
    motion: MOTION.pressGrip,
  };
}

function singleArmPulldown(): GuideSpec {
  const hip = v(0, 0.317);
  const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: -4 }, joints: { neck: 2 } };
  const S = trunkOf(f).shoulderNear;
  const h0 = reach(S, 166, 0.11, 0.95);
  const h1 = v(S.x + 0.092, S.y + 0.008);
  const rest = v(0.15, 0.36);
  const o = farArm(arm3(S, rest, SHOULDER_Z, 0.08, [-0.8, -0.4, 0.4]), rest);
  return {
    key: 'cable-single-arm-pulldown',
    props: [
      ...seat(-0.1, 0.27, hip.y - SIT),
      { id: 'padPost', type: 'frame', points: pts([0.33, 0.008], [0.33, 0.38], [0.2, 0.38]), width: 0.018 },
      { id: 'base', type: 'frame', points: pts([0, 0.008], [0.4, 0.008]) },
      { id: 'thighPad', type: 'pad', x: 0.205, y: 0.386, w: 0.06, h: 0.045, front: true },
      { id: 'cable', type: 'cable_stack', x: 0.42, pulleyY: 1.2, hand: 'near', handle: 'stirrup', restLength: 0.3 },
    ],
    out: (p) => {
      const H = mix(h0, h1, p);
      const n = nearArm(arm3(S, H, SHOULDER_Z, 0.11, [0.7, -0.8, 0.1]), H);
      return { ...f, ik: { ...SEATED, ...n.ik, ...o.ik }, projection: { ...n.projection, ...o.projection } };
    },
    samples: FINE,
    start: ['Start', 'Near arm long overhead, far hand on the thigh'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbow drives down in front of the body' },
    end: ['Bottom', 'Elbow at the side, handle by the shoulder'],
    backMid: { p: 0.5, caption: 'Let it rise slowly to a full stretch' },
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    trace: 'cable',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar', 'armNear', 'armFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated tall with the thighs under a pad, one handle held overhead in the near hand and the far hand on the thigh. Pull the elbow down to the side until the handle is by the shoulder, pause, then let it rise slowly. The torso does not twist.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Hinges ---------- */

function goodMorning(): GuideSpec {
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, lerp(5, 3, p), lerp(12, 22, p));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(3, 71, p) }, joints: { neck: lerp(-2, -14, p) }, ik: { ...flatFeet(0), ...bothHands({ prop: 'bar' }) } };
  };
  return {
    key: 'barbell-good-morning',
    props: barbell('small', BAR_ON_BACK),
    out: move,
    projection: BAR_ARMS,
    start: ['Top', 'Stand tall, bar on the upper back, knees soft'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips go back, back stays flat' },
    end: ['Bottom', 'Torso just above level, shins near vertical'],
    backMid: { p: 0.5, caption: 'Drive the hips forward to stand' },
    ms: { out: 1900, hold: 200, back: 1200 },
    work: 'back',
    trace: 'bar',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing tall with a light bar on the upper back and soft knees. Push the hips back and tip forward with a flat back until the torso is just above level, then drive the hips forward to stand. The knees barely move.',
    motion: { main: [{ prop: 'bar' }], primary: ['pelvis', 'hipNear'], pairs: [] },
  };
}

function deficitRdl(): GuideSpec {
  const step = 0.06;
  const x = 0.062;
  const move = (p: number): Frame => {
    const hip = hipFrom(add(ANKLE, v(0, step)), lerp(5, 2, p), lerp(12, 22, p));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(0, 79, p) }, joints: { neck: lerp(0, -14, p) }, ik: { footNear: { x: 0, y: step, planted: true }, footFar: { x: -0.012, y: step, planted: true }, ...bothHands({ prop: 'bar', bend: 'cw' }) } };
  };
  return {
    key: 'barbell-deficit-romanian-deadlift',
    props: [{ id: 'step', type: 'block', x: -0.1, y: 0, w: 0.26, h: step, layer: 'back' }, ...barbell('large', { kind: 'hang', x, elbowDeg: 5 })],
    out: timedBy(move, (f) => trunkOf(f).shoulderNear.y, 0.75),
    start: ['Top', 'Stand tall on the low platform, bar at the thighs'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips back, bar close to the knees' },
    end: ['Bottom', 'Bar close to the lower shins, back flat'],
    backMid: { p: 0.5, caption: 'Drive the hips forward to stand' },
    ms: { out: 1900, hold: 200, back: 1200 },
    work: 'back',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing on a low platform with the bar at the thighs. Push the hips back with soft knees and a flat back until the bar is close to the lower shins, then drive the hips forward to stand. The bar stays close to the legs.',
    motion: { main: [{ prop: 'bar' }], primary: ['pelvis', 'hipNear'], pairs: [] },
  };
}

function pullThrough(): GuideSpec {
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, lerp(4, 6, p), lerp(8, 30, p));
    const arm = lerp(12, 22, p);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(0, 65, p) }, joints: { neck: lerp(0, -14, p), shoulderNear: arm, elbowNear: 4, shoulderFar: arm, elbowFar: 4 }, ik: flatFeet(0) };
  };
  return {
    key: 'cable-pull-through',
    props: [{ id: 'cable', type: 'cable_stack', x: -0.62, pulleyY: 0.12, hand: 'near', handle: 'rope', restLength: 0.4 }, { id: 'mast', type: 'frame', points: pts([-0.62, 0.01], [-0.62, 0.95]), width: 0.03 }],
    out: timedBy(move, (f) => trunkOf(f).shoulderNear.y, 0.4),
    start: ['Top', 'Stand tall, rope in front of the hips'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips go back, arms stay long' },
    end: ['Bottom', 'Hands back between the thighs, back flat'],
    backMid: { p: 0.5, caption: 'Drive the hips forward to stand' },
    ms: { out: 1600, hold: 200, back: 1100 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing away from a low cable that runs back between the legs to a rope in both hands. Push the hips back with a flat back until the hands are back between the thighs, then drive the hips forward to stand tall. The arms stay long.',
    motion: { main: [{ point: 'c7' }], primary: ['pelvis', 'hipNear'], pairs: [] },
  };
}

function singleLegRdl(): GuideSpec {
  const x = 0.05;
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, lerp(5, 2, p), lerp(12, 20, p));
    const lean = lerp(0, 75, p);
    const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(0, -12, p) } };
    const S = trunkOf(f).shoulderNear;
    const H = v(x, S.y - Math.sqrt(0.3728 ** 2 - (x - S.x) ** 2));
    // The free leg stays in line with the trunk.
    return { ...f, joints: { ...f.joints, ...longArm(S, H, lean, 8), hipFar: 2, kneeFar: lerp(34, 4, p), ankleFar: lerp(8, -10, p) }, ik: { footNear: { x: 0, y: 0, planted: true } } };
  };
  return {
    key: 'dumbbell-single-leg-romanian-deadlift',
    props: [{ id: 'db', type: 'dumbbell', size: 'medium', seen: 'end', anchor: { kind: 'hand', hand: 'far' } }],
    out: timedBy(move, (f) => trunkOf(f).shoulderNear.y, 0.75),
    start: ['Top', 'Tall on the near leg, far foot just off the floor'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Torso and free leg tip as one line' },
    end: ['Bottom', 'Torso and free leg close to level'],
    backMid: { p: 0.5, caption: 'Drive the hip forward to stand' },
    ms: { out: 1900, hold: 200, back: 1300 },
    work: 'back',
    trace: 'db',
    checks: { planted: ['footNear'] },
    summary: 'Side view, facing right, balanced on the near leg with a soft knee and a dumbbell in the far hand. Push the hips back so the torso tips forward and the far leg rises behind in one line until both are close to level, then stand back up.',
    motion: { main: [{ point: 'gripNear' }], primary: ['pelvis', 'hipNear'], pairs: [] },
  };
}

function kettlebellDeadlift(): GuideSpec {
  const grip = 2 * 0.064 + 0.028 + 0.004;
  const at = (shin: number, knee: number, lean: number): Frame => {
    const hip = hipFrom(ANKLE, shin, knee);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.25 } };
  };
  const line = (f: Frame, p: number): { S: Vec; H: Vec } => {
    const S = trunkOf(f).shoulderNear;
    const x = lerp(0.035, 0.07, p);
    return { S, H: v(x, S.y - Math.sqrt(0.3728 ** 2 - (x - S.x) ** 2)) };
  };
  const floorLean = solve((l) => line(at(14, 68, l), 0).H.y - grip, 35, 85);
  const [shin, knee, lean] = [through(14, 7, 4), through(68, 33, 8), through(floorLean, 36, 1)];
  const pose = timedBy((p) => ({ ...at(shin(p), knee(p), lean(p)), props: { tag: { s: p } } }), (f) => line(f, f.props?.tag?.s ?? 0).H.y, 0.9);
  return {
    key: 'kettlebell-deadlift',
    props: kettlebell('large'),
    out: (p) => {
      const { props, ...f } = pose(p);
      const { S, H } = line(f, props?.tag?.s ?? 0);
      return { ...f, joints: { ...f.joints, ...longArm(S, H, f.root.pelvisDeg, 8) }, ik: flatFeet(0) };
    },
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: ['Bottom', 'Hips back, back flat, bell between the feet'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips and knees straighten together' },
    end: ['Top', 'Stand tall, bell in front of the thighs'],
    backMid: { p: 0.5, caption: 'Hips back first, arms straight' },
    ms: { startHold: 200, out: 1100, hold: 400, back: 1500 },
    work: 'out',
    trace: 'kb',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, hips back and back flat with both hands on a kettlebell on the floor between the feet. Straighten the hips and knees together to stand tall, then push the hips back to lower the bell to the same spot. The arms stay straight.',
    motion: { main: [{ point: 'gripNear' }], primary: ['pelvis', 'hipNear', 'kneeNear'], pairs: [] },
  };
}

function kettlebellSwing(): GuideSpec {
  return {
    key: 'kettlebell-swing',
    props: kettlebell('medium'),
    out: (p) => {
      const hip = hipFrom(ANKLE, lerp(5, 3, p), lerp(32, 6, p));
      const lean = lerp(60, 0, p);
      const S = trunkOf({ root: { x: hip.x, y: hip.y, pelvisDeg: lean } }).shoulderNear;
      const arm = longArm(S, add(S, fromDown(lerp(-32, 80, p))), lean, 5);
      return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(-16, 0, p), ...arm }, ik: flatFeet(0) };
    },
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: ['Back of swing', 'Deep hinge, bell back between the thighs'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips drive forward, arms stay long' },
    end: ['Top', 'Stand tall, bell floats at chest height'],
    backMid: { p: 0.5, caption: 'Let it fall, then hinge back with it' },
    ms: { out: 900, hold: 100, back: 1000 },
    work: 'out',
    trace: 'kb',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, in a hinge with a flat back and the kettlebell swung back between the thighs. Drive the hips forward to stand tall so the bell swings to chest height on long arms, then let it fall and hinge back with it. The knees only bend a little.',
    motion: { main: [{ point: 'gripNear' }], primary: ['pelvis', 'hipNear', 'shoulderNear'], pairs: [] },
  };
}

function backExtension45(): GuideSpec {
  const L = 45;
  const hip = v(0, 0.55);
  const down = scale(fromUp(L), -1);
  const front = frontOf(L);
  const padLow = add(add(hip, scale(down, 0.17)), scale(front, 0.058));
  const ankle = add(hip, scale(down, R.thigh + R.shank));
  const sole = add(ankle, scale(down, R.foot.ankleHeight + 0.009));
  const heel = add(add(hip, scale(down, 0.44)), scale(front, -0.052));
  const arms = heldArm(onTrunk(REST, 'thorax', 0.5, 0.085), 0, [0, -0.7, 1]);
  return {
    key: 'bodyweight-45-degree-back-extension',
    props: [
      { id: 'pad', type: 'cushion', x: r4(padLow.x), y: r4(padLow.y), length: 0.14, angleDeg: 90 - L },
      { id: 'padPost', type: 'frame', points: pts([padLow.x + 0.075, padLow.y + 0.01], [0.13, 0.008], [-0.5, 0.008], [sole.x + 0.02, sole.y - 0.02]), width: 0.022 },
      { id: 'plate', type: 'frame', points: pts([sole.x - front.x * 0.05, sole.y - front.y * 0.05], [sole.x + front.x * 0.13, sole.y + front.y * 0.13]), width: 0.018 },
      { id: 'roller', type: 'pad', x: r4(heel.x), y: r4(heel.y), w: 0.05, h: 0.05, front: true },
    ],
    out: (p) => {
      const lean = lerp(L, 113, p);
      return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(0, -4, p), hipNear: lean - L, kneeNear: 3, ankleNear: 0, hipFar: lean - L, kneeFar: 3, ankleFar: 0, ...arms.joints }, ...(arms.projection === undefined ? {} : { projection: arms.projection }) };
    },
    start: ['Top', 'One straight line, pad just below the hips'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Fold at the hips, back stays straight' },
    end: ['Bottom', 'Torso a little below level, back straight'],
    backMid: { p: 0.5, caption: 'Rise until the body is straight, no further' },
    ms: { out: 1600, hold: 300, back: 1200 },
    work: 'back',
    checks: { planted: [], besideProps: ['legNear', 'legFar', 'armNear', 'armFar'], romProfile: 'adult-inclined' },
    summary: 'Side view on a 45 degree back extension bench, body in one sloping line with the arms crossed on the chest and the pad just below the hips. Fold at the hips with a straight back until the torso is a little below level, then rise until the body is straight again.',
    motion: { main: [{ point: 'c7' }], primary: ['pelvis', 'hipNear'], pairs: [] },
  };
}

/* ---------- Split squats and single-leg work ---------- */

function splitSquat(kind: 'floor' | 'bench' | 'bar' | 'smith'): GuideSpec {
  const raised = kind !== 'floor';
  const [h0, h1] = kind === 'floor' ? [v(-0.195, 0.468), v(-0.205, 0.292)] : [v(-0.1203, 0.5015), v(-0.105, 0.3036)];
  const loaded = kind === 'bar' || kind === 'smith';
  const at = (p: number, lean: number): Frame => {
    const hip = mix(h0, h1, p);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.4 } };
  };
  const barX = kind === 'smith' ? -0.1 : -0.075;
  const leanAt = (p: number): number => (loaded ? solve((l) => barOnBack(at(p, l)).x - barX, -10, 45) : lerp(kind === 'floor' ? 3 : 5, kind === 'floor' ? 5 : 12, p));
  const move = (p: number): Frame => {
    const f = at(p, leanAt(p));
    return {
      ...f,
      joints: { ...f.joints, ...(loaded ? {} : HANDS_ON_HIPS.joints) },
      ik: {
        footNear: { x: 0, y: 0, planted: true },
        footFar: raised ? { x: -0.2866, y: 0.302, soleDeg: 158, planted: true } : { x: -0.41, y: 0, soleDeg: lerp(38, 60, p), pivot: 'ball', planted: true },
        ...(loaded ? bothHands({ prop: 'bar' }) : {}),
      },
      projection: loaded ? BAR_ARMS : (HANDS_ON_HIPS.projection ?? {}),
    };
  };
  const bench: Props = raised ? [{ id: 'bench', type: 'bench', x: -0.735, length: 0.45, height: 0.25 }] : [];
  const key = { floor: 'bodyweight-split-squat', bench: 'bodyweight-bulgarian-split-squat', bar: 'barbell-bulgarian-split-squat', smith: 'smith-machine-bulgarian-split-squat' }[kind];
  const rear = raised ? 'the top of the back foot on a bench' : 'the back foot on its ball behind';
  return {
    key,
    props: [...bench, ...(kind === 'smith' ? smithFrame(barX, 1.12, barOnBack(at(1, leanAt(1))).y - 0.045) : []), ...(loaded ? barbell('medium', BAR_ON_BACK) : [])],
    out: timedBy(move, (f) => f.root.y, 0.6),
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: ['Start', raised ? 'Tall on the near leg, back foot on the bench' : 'Tall split stance, back heel up'],
    mid: { p: 0.5, label: 'Halfway', caption: loaded ? 'Bar travels straight down' : 'Hips drop straight down' },
    end: ['Bottom', 'Front thigh about level, back knee off the floor'],
    backMid: { p: 0.5, caption: 'Drive up through the front foot' },
    ms: { out: kind === 'floor' ? 1500 : 1700, hold: 200, back: 1100 },
    work: 'back',
    ...(loaded ? { trace: 'bar' } : {}),
    checks: {
      planted: ['footNear', 'footFar'],
      ...(loaded ? { barProp: 'bar', barDriftMax: 0.01 } : {}),
      ...(raised ? { romSkip: { angles: ['ankleFar'], reason: "laces-down rear foot: the rig's sole-line ankle lies near in line with the shin; real plantarflexion is about 50 degrees" } } : {}),
    },
    summary: `Side view, facing right, in a split stance with the near foot flat in front and ${rear}${loaded ? ', the bar on the upper back' : ', hands on the hips'}. Lower the hips straight down until the front thigh is about level and the back knee is just above the floor, then drive up through the front foot.`,
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

function singleLegPress(): GuideSpec {
  return {
    key: 'machine-single-leg-press',
    props: [
      { id: 'press', type: 'leg_press', x: 0.25, y: 0.661, railDeg: 45, seatX: 0, seatY: 0.3, seatDeg: 30, plates: 'medium' },
      { id: 'handle', type: 'pad', x: 0.075, y: 0.335, w: 0.06, h: 0.026 },
    ],
    out: (p) => ({
      root: { x: 0.0322, y: 0.3617, pelvisDeg: -60 },
      joints: { neck: 6 },
      props: { press: { s: lerp(0.15, 0.03, p) } },
      ik: { footNear: { prop: 'press' }, footFar: { x: 0.31, y: 0, planted: true }, ...bothHands({ x: 0.07, y: 0.335, bend: 'cw' }) },
    }),
    start: ['Start', 'Near knee just short of straight, far foot down'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Knee bends in line with the foot' },
    end: ['Bottom', 'Knee about 90°, hips still on the pad'],
    backMid: { p: 0.5, caption: 'Press through the whole foot' },
    ms: { out: 1700, hold: 200, back: 1100 },
    work: 'back',
    checks: { planted: ['footFar'], besideProps: ['legFar', 'armNear', 'armFar'] },
    summary: 'Side view, lying back in a leg press with only the near foot on the plate and the far foot on the floor. Lower the sled until the near knee is at about 90 degrees, then press until it is just short of straight. The hips stay on the pad.',
    motion: { main: [{ prop: 'press' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

function gluteKickback(): GuideSpec {
  const hip = hipFrom(ANKLE, 6, 10);
  const lean = 25;
  const S = trunk(bodyOf(hip, lean)).shoulderNear;
  const H = v(S.x + 0.17, S.y - 0.24);
  const a = arm3(S, H, SHOULDER_Z, 0.12, [-0.4, -1, 0.3]);
  return {
    key: 'cable-glute-kickback',
    props: [
      { id: 'mast', type: 'frame', points: pts([0.5, 0.01], [0.5, 1.0]), width: 0.03 },
      { id: 'base', type: 'frame', points: pts([0.3, 0.008], [0.6, 0.008]) },
      { id: 'grip', type: 'frame', points: pts([0.5, H.y], [H.x - 0.01, H.y]), paint: 'implement', width: 0.014 },
      { id: 'cable', type: 'band', from: { kind: 'fixed', x: 0.5, y: 0.07 }, to: { kind: 'limb', segment: 'shankNear', at: 0.93 }, cable: true },
    ],
    out: (p) => ({
      root: { x: hip.x, y: hip.y, pelvisDeg: lean },
      joints: { neck: -10, hipNear: lerp(40, -8, p), kneeNear: 28, ankleNear: 10 },
      ik: { footFar: { x: 0, y: 0, planted: true }, ...bothHands({ x: H.x, y: H.y, bend: a.bend }) },
      projection: bothArms(a),
    }),
    start: ['Start', 'Slight lean, near leg just in front, cable tight'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Only the near leg moves' },
    end: ['Back', 'Leg long behind, lower back unchanged'],
    backMid: { p: 0.5, caption: 'Return slowly, cable stays tight' },
    ms: { out: 1000, hold: 400, back: 1500 },
    work: 'out',
    checks: { planted: ['footFar'] },
    summary: 'Side view, facing a low cable with both hands on the frame, a slight forward lean and a cuff on the near ankle. Sweep the near leg back until it is long behind the body, squeeze, then return slowly. The torso and the standing leg stay still.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['hipNear'], pairs: [] },
  };
}

/* ---------- Presses and arms ---------- */

function assistedDip(): GuideSpec {
  const H = v(0, 0.8);
  const pose = (p: number): Frame => {
    const lean = lerp(8, 18, p);
    const elbow = add(H, scale(fromUp(lerp(-3, -20, p)), R.forearm + R.grip));
    const S = add(elbow, scale(fromUp(lerp(9, 88, p)), UPPER));
    const hip = sub(S, trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(-5, -10, p), hipNear: lean, kneeNear: 90, ankleNear: -52, hipFar: lean, kneeFar: 90, ankleFar: -52 }, ik: bothHands({ x: H.x, y: H.y, bend: 'cw' }) };
  };
  const top = pose(0).root;
  const ridesFrom: [number, number] = [r4(top.x), r4(top.y)];
  const kneeY = top.y - R.thigh;
  return {
    key: 'machine-assisted-dip',
    props: [
      { id: 'mast', type: 'frame', points: pts([-0.4, 0.008], [-0.4, 1.12]), width: 0.03 },
      { id: 'base', type: 'frame', points: pts([-0.48, 0.008], [0.3, 0.008]) },
      { id: 'post', type: 'frame', points: pts([0.24, 0.01], [0.24, H.y - 0.012]), width: 0.022 },
      { id: 'handle', type: 'frame', points: pts([-0.4, H.y], [0.27, H.y]), paint: 'implement', width: 0.016, layer: 'front' },
      { id: 'kneePad', type: 'cushion', x: -0.48, y: r4(kneeY - 0.036), length: r4(top.x + 0.05 + 0.48), angleDeg: 0, ridesFrom },
    ],
    out: timedBy(pose, (f) => f.root.y, 0.4),
    start: ['Top', 'Arms straight, knees on the pad'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Body and pad move down together' },
    end: ['Bottom', 'Upper arms about level, elbows behind'],
    backMid: { p: 0.5, caption: 'Press back up to straight arms' },
    ms: { out: 1600, hold: 200, back: 1100 },
    work: 'back',
    checks: { planted: [], besideProps: ['legNear', 'legFar'] },
    summary: 'Side view, kneeling on the moving pad of an assisted dip machine with straight arms on the bars. Bend the elbows straight back until the upper arms are about level, the pad moving down with the body, then press back up to straight arms.',
    motion: MOTION.body,
  };
}

function kickback(): GuideSpec {
  const hip = v(-0.05, 0.478);
  const b = bodyOf(hip, 65, -12);
  const S = trunk(b).shoulderNear;
  const H = v(0.075, 0.345);
  const o = farArm(arm3(S, H, SHOULDER_Z, 0.1, [1, -0.1, 0.5]), H);
  const hinge = elbowHinge({ body: b, legs: { footNear: { x: -0.1, y: 0, planted: true }, footFar: { x: 0.12, y: 0, planted: true }, ...o.ik }, shoulder: [-3, -3], elbow: [70, 4], farArm: { shoulder: 60, elbow: 20 } });
  return {
    key: 'dumbbell-triceps-kickback',
    props: [{ id: 'db', type: 'dumbbell', size: 'small', seen: 'side', turns: true, anchor: { kind: 'hand', hand: 'near' } }],
    out: (p) => ({ ...hinge(p), projection: o.projection }),
    start: ['Start', 'Upper arm along the body, forearm hanging'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Only the forearm swings back' },
    end: ['Straight', 'Arm straight back along the body'],
    backMid: { p: 0.5, caption: 'Lower the forearm, upper arm still' },
    ms: { out: 900, hold: 500, back: 1500 },
    work: 'out',
    trace: 'db',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, leaning well forward with a flat back in a split stance, the far hand on the front thigh and the near upper arm along the body. Straighten the elbow until the arm is straight back, pause, then lower the forearm slowly. The upper arm stays still.',
    motion: MOTION.elbowOnly,
  };
}

function overheadDumbbell(): GuideSpec {
  return {
    key: 'dumbbell-overhead-triceps-extension',
    props: [{ id: 'db', type: 'dumbbell', size: 'medium', seen: 'upright', anchor: { kind: 'hand', hand: 'near' } }],
    out: elbowHinge({ body: bodyOf(v(0, 0.515), 0, -2), legs: { footNear: { x: -0.07, y: 0, planted: true }, footFar: { x: 0.09, y: 0, planted: true } }, shoulder: [172, 170], elbow: [8, 108] }),
    start: ['Top', 'Arms almost straight, dumbbell hanging end down'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Forearms tip back, upper arms still' },
    end: ['Bottom', 'Dumbbell behind the head, clear of it'],
    backMid: { p: 0.5, caption: 'Straighten the elbows overhead' },
    ms: { out: 1700, hold: 200, back: 1100 },
    work: 'back',
    trace: 'db',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, standing tall in a short split stance with one dumbbell held overhead in both hands. Bend only the elbows to lower it behind the head, clear of it, then straighten the arms overhead. The upper arms stay beside the ears.',
    motion: MOTION.elbowOnly,
  };
}

function pullover(): GuideSpec {
  return {
    key: 'dumbbell-pullover',
    props: [...flatBench(-0.45, 0.7, 0.24), { id: 'db', type: 'dumbbell', size: 'medium', seen: 'upright', turns: true, anchor: { kind: 'hand', hand: 'near' } }],
    out: elbowHinge({ body: BENCH_BODY, legs: BENCH_LEGS, shoulder: [84, 158], elbow: [15, 20] }),
    start: ['Start', 'Dumbbell over the chest, elbows slightly bent'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Arms move back, elbow bend unchanged' },
    end: ['Stretch', 'Upper arms in line with the body, hips down'],
    backMid: { p: 0.5, caption: 'Pull back over the chest' },
    ms: { out: 1900, hold: 200, back: 1300 },
    work: 'back',
    trace: 'db',
    checks: ON_BENCH,
    summary: 'Side view, lying on a flat bench with the head on the left, feet flat and one dumbbell held in both hands over the chest. Move the arms back until the upper arms are about in line with the body, then pull the dumbbell back over the chest. The elbow bend stays the same.',
    motion: MOTION.shoulderOnly,
  };
}

function concentrationCurl(): GuideSpec {
  const b = bodyOf(v(0, 0.33), 45, -14);
  const S = trunk(b).shoulderNear;
  const H = v(0.235, 0.385);
  const o = farArm(arm3(S, H, SHOULDER_Z, 0.14, [-0.8, -0.2, 1]), H);
  const hinge = elbowHinge({ body: b, legs: { ...flatFeet(0.262), ...o.ik }, shoulder: [47, 47], elbow: [6, 128], farArm: { shoulder: 40, elbow: 60 } });
  return {
    key: 'dumbbell-concentration-curl',
    props: [...flatBench(-0.3, 0.42, 0.33 - SIT), { id: 'db', type: 'dumbbell', size: 'small', seen: 'end', anchor: { kind: 'hand', hand: 'near' } }],
    out: (p) => ({ ...hinge(p), projection: o.projection }),
    start: ['Bottom', 'Upper arm against the inner thigh, arm straight'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Only the forearm moves' },
    end: ['Top', 'Dumbbell in front of the shoulder'],
    backMid: { p: 0.5, caption: 'Lower slowly to a straight arm' },
    ms: { out: 1000, hold: 400, back: 1700 },
    work: 'out',
    trace: 'db',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'bench' }] },
    summary: 'Side view, seated on a bench and leaning forward with a straight back, the near upper arm against the inner thigh. Curl the dumbbell up in front of the shoulder by bending only the elbow, pause, then lower slowly to a straight arm.',
    motion: MOTION.elbowOnly,
  };
}

function bandPushdown(): GuideSpec {
  const hip = hipFrom(ANKLE, 5, 10);
  return {
    key: 'band-triceps-pushdown',
    props: [
      { id: 'post', type: 'frame', points: pts([0.36, 0.01], [0.36, 1.16], [0.24, 1.16]), width: 0.026 },
      { id: 'foot', type: 'frame', points: pts([0.22, 0.008], [0.5, 0.008]) },
      { id: 'band', type: 'band', from: { kind: 'fixed', x: 0.26, y: 1.155 }, to: NEAR_HAND },
    ],
    out: elbowHinge({ body: bodyOf(hip, 8, -4), legs: flatFeet(0), shoulder: [10, 10], elbow: [105, 3] }),
    start: ['Top', 'Elbows at the sides, hands at chest height'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Forearms swing down, band stretches' },
    end: ['Bottom', 'Arms straight, hands beside the thighs'],
    backMid: { p: 0.5, caption: 'Let the band pull back slowly' },
    ms: { out: 1000, hold: 400, back: 1500 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing a band fixed high, with soft knees, a slight forward lean and the elbows at the sides. Push the band down until the arms are straight, pause, then let it rise slowly. The upper arms stay still.',
    motion: MOTION.elbowOnly,
  };
}

function dumbbellShrug(): GuideSpec {
  const S0 = trunkOf({ root: { x: STANDING.x, y: STANDING.y, pelvisDeg: 0 } }).shoulderNear;
  return {
    key: 'dumbbell-shrug',
    props: dumbbells('large', 'side'),
    out: (p) => {
      const lift = lerp(-0.004, 0.046, p);
      return { root: { x: STANDING.x, y: STANDING.y, pelvisDeg: 0 }, shoulderLift: lift, joints: { neck: 0 }, ik: { ...flatFeet(0), ...bothHands({ x: S0.x + 0.03, y: S0.y + lift - 0.371, bend: 'cw' }) } };
    },
    start: ['Bottom', 'Arms straight, shoulders fully down'],
    end: ['Top', 'Shoulders up to the ears, arms straight'],
    backMid: { p: 0.5, caption: 'Lower slowly to a full stretch' },
    ms: { out: 800, hold: 600, back: 1400 },
    work: 'out',
    trace: 'dbNear',
    focus: { adjust: { traps: { s: [0.58, 1], d: 0.75 } } },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, standing tall with a dumbbell in each hand at the sides. Lift the shoulders straight up towards the ears with the arms straight, pause at the top, then lower slowly. The head stays still.',
    motion: { main: [{ point: 'gripNear' }], primary: [], pairs: [] },
  };
}

function oneArmPress(): GuideSpec {
  const S = trunkOf({ root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 } }, 'front').shoulderNear;
  const low = v(S.x + 0.115, S.y + 0.045);
  const top = v(S.x + 0.03, S.y + 0.365);
  const hold = v(0.104, FRONT_HIP + 0.03);
  const far = arm3(S, hold, 0, 0.03, [1, 0, -0.25]);
  return {
    key: 'dumbbell-one-arm-shoulder-press',
    view: 'front',
    legGroove: 'wide',
    props: [{ id: 'db', type: 'dumbbell', size: 'large', seen: 'side', anchor: { kind: 'hand', hand: 'near' } }],
    out: (p) => {
      const H = mix(low, top, p);
      const a = arm3(S, H, 0, 0.03, [0.55, -1, 0.35]);
      return {
        root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 },
        ik: { ...FRONT_FEET, handNear: { x: H.x, y: H.y, bend: a.bend }, handFar: { x: -hold.x, y: hold.y, bend: far.bend } },
        projection: { armNear: a.k.arm, forearmNear: a.k.fore, armFar: far.k.arm, forearmFar: far.k.fore },
      };
    },
    start: ['Bottom', 'Dumbbell at one shoulder, other hand on the hip'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Forearm vertical, torso upright' },
    end: ['Top', 'Arm straight overhead, shoulders level'],
    backMid: { p: 0.5, caption: 'Lower slowly to the shoulder' },
    ms: { out: 1100, hold: 200, back: 1600 },
    work: 'out',
    trace: 'db',
    focus: { side: 'near' },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing tall with one dumbbell beside the shoulder and the other hand on the hip. Press the dumbbell up and slightly in until the arm is straight overhead, then lower slowly. The torso stays upright and the hips level.',
    motion: MOTION.pressGrip,
  };
}

function landminePress(): GuideSpec {
  const KNEE = v(0, 0.036);
  const hip = add(KNEE, scale(fromUp(6), R.thigh));
  const b = bodyOf(hip, 9, -4);
  const S = trunk(b).shoulderNear;
  const h0 = v(S.x + 0.085, S.y - 0.015);
  const h1 = reach(S, 129, SHOULDER_Z, 0.975);
  // The bar's far end is on the floor in front: the one point there as far from both ends of the path.
  const px = solve((x) => (x - h0.x) ** 2 + (0.03 - h0.y) ** 2 - (x - h1.x) ** 2 - (0.03 - h1.y) ** 2, -3, 3);
  const arc = arcBetween(h0, h1, (px > h0.x ? -1 : 1) * Math.sqrt((px - (h0.x + h1.x) / 2) ** 2 + (0.03 - (h0.y + h1.y) / 2) ** 2));
  const rest = v(0.2, 0.315);
  const o = farArm(arm3(S, rest, SHOULDER_Z, 0.12, [-0.8, -0.3, 0.5]), rest);
  return {
    key: 'barbell-landmine-press',
    props: [
      ...mat(-0.36, 0.6),
      { id: 'landmine', type: 'block', x: r4(arc.pivot.x - 0.05), y: 0, w: 0.1, h: 0.022, layer: 'back', solid: false },
      lever(arc.pivot, { end: NEAR_HAND, tip: 'handle', plates: 'small', platesAt: 0.86 }),
    ],
    out: (p) => {
      const H = arc.at(p);
      const n = nearArm(arm3(S, H, SHOULDER_Z, SHOULDER_Z, [0.2, -1, 0.1]), H);
      return {
        root: { x: hip.x, y: hip.y, pelvisDeg: b.lean },
        joints: { neck: b.neck, hipNear: b.lean - 6, kneeNear: 91, ankleNear: -48 },
        ik: { footFar: { x: 0.24, y: 0, planted: true }, ...n.ik, ...o.ik },
        projection: { ...n.projection, ...o.projection },
      };
    },
    start: ['Bottom', 'Bar end in front of the shoulder, elbow under it'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Arm drives up and forward' },
    end: ['Top', 'Arm straight on the diagonal, ribs down'],
    backMid: { p: 0.5, caption: 'Lower slowly to the shoulder' },
    ms: { out: 1000, hold: 200, back: 1500 },
    work: 'out',
    trace: 'arm',
    focus: { adjust: { front_delts: { s: [-0.2, 0.6], d: 1 } } },
    checks: { planted: ['footFar'], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, half kneeling on the near knee with the end of a bar in the near hand in front of the shoulder; its other end pivots on the floor. Press up and forward until the arm is straight on the diagonal, then lower slowly. The torso stays still.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Kneeling, floor and core ---------- */

function nordicCurl(): GuideSpec {
  const KNEE = v(0, 0.036);
  const END = 76;
  const endS = trunkOf({ root: { x: scale(fromUp(END), R.thigh).x, y: KNEE.y + scale(fromUp(END), R.thigh).y, pelvisDeg: END } }).shoulderNear;
  const w = v(0.03, R.palm.up - endS.y);
  const ready = { up: w.x * fromUp(END).x + w.y * fromUp(END).y, front: w.x * frontOf(END).x + w.y * frontOf(END).y };
  return {
    key: 'bodyweight-nordic-curl',
    props: [...mat(-0.36, 1.05), { id: 'hold', type: 'pad', x: -0.235, y: 0.085, w: 0.05, h: 0.05, front: true }],
    out: (p) => {
      const f = lerp(0, END, p);
      const hip = add(KNEE, scale(fromUp(f), R.thigh));
      const frame: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: f }, joints: { neck: lerp(0, -10, p), hipNear: 0, kneeNear: 97 - f, ankleNear: -48, hipFar: 0, kneeFar: 97 - f, ankleFar: -48 } };
      const S = trunkOf(frame).shoulderNear;
      // The palms keep one place in front of the shoulders, so they arrive at the floor as the body does.
      const wrist = add(S, add(scale(fromUp(f), ready.up), scale(frontOf(f), ready.front)));
      const a = palmArm(S, wrist, 0.15, [-0.9 * fromUp(f).x - 0.2 * frontOf(f).x, -0.9 * fromUp(f).y - 0.2 * frontOf(f).y, 0.7]);
      const H = v(wrist.x + R.palm.back, wrist.y - R.palm.up);
      return { ...frame, ik: bothHands({ x: H.x, y: H.y, contact: 'palm', bend: a.bend }), projection: a.projection };
    },
    samples: [0.12, 0.28, 0.5, 0.7, 0.87],
    start: ['Tall kneel', 'Straight from knees to head, ankles held down'],
    mid: { p: 0.5, label: 'Lean', caption: 'Whole body tips from the knees as one piece' },
    end: ['Catch', 'Hands catch the floor, body still straight'],
    backMid: { p: 0.5, caption: 'Push off with the hands to come back up' },
    ms: { out: 3000, hold: 300, back: 1500 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, kneeling tall on a mat with the ankles held down. Lower slowly from the knees with the body straight from knees to head, catch the floor with both hands, then push off to come back up. The hips stay straight.',
    motion: { main: [{ point: 'c7' }], primary: ['kneeNear'], pairs: [] },
  };
}

function abWheel(): GuideSpec {
  const KNEE = v(0, 0.036);
  const r = 0.06;
  const L = 0.3725;
  return {
    key: 'bodyweight-ab-wheel-rollout',
    props: [...mat(-0.3, 1.25), { id: 'wheel', type: 'ball', r, anchor: { kind: 'hand', hand: 'near' } }],
    out: timedBy((p) => {
      const tilt = lerp(2, 62, p);
      const lean = lerp(63, 76, p);
      const hip = add(KNEE, scale(fromUp(tilt), R.thigh));
      const S = trunkOf({ root: { x: hip.x, y: hip.y, pelvisDeg: lean } }).shoulderNear;
      const H = v(S.x + Math.sqrt(L * L - (S.y - r) ** 2), r);
      return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(-6, -12, p), ...longArm(S, H, lean, 7), hipNear: lean - tilt, kneeNear: 97 - tilt, ankleNear: -48, hipFar: lean - tilt, kneeFar: 97 - tilt, ankleFar: -48 } };
    }, (f) => { const S = trunkOf(f).shoulderNear; return S.x + Math.sqrt(L * L - (S.y - r) ** 2); }, 0.7),
    samples: EVEN,
    start: ['Start', 'Hips over the knees, arms straight to the wheel'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips and wheel move forward together' },
    end: ['Rolled out', 'Long, low line, chest clear of the floor'],
    backMid: { p: 0.5, caption: 'Pull back without letting the back sag' },
    ms: { out: 2000, hold: 300, back: 1500 },
    work: 'back',
    checks: { planted: [], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, kneeling with straight arms on an ab wheel under the shoulders and a flat back. Roll the wheel forward with the hips following until the body is long and low, then pull back to the start. The lower back never sags and the knees stay put.',
    motion: { main: [{ point: 'gripNear' }], primary: ['hipNear', 'shoulderNear'], pairs: [] },
  };
}

function diamondPushUp(): GuideSpec {
  const u = pushUp({ ball: v(-0.55, 0), handY: 0, angle: [null, 5.5], gripZ: 0.03 });
  return {
    key: 'bodyweight-diamond-push-up',
    props: mat(-0.7, 1.35),
    out: u.move,
    start: ['Top', 'Hands together under the upper chest, arms straight'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows bend back along the body' },
    end: ['Bottom', 'Chest just above the hands, body straight'],
    backMid: { p: 0.5, caption: 'Press back up, body in one line' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, in a push-up position with the hands together under the upper chest and the body straight from head to heels. Lower the chest to just above the hands with the elbows close to the sides, then press back up.',
    motion: MOTION.body,
  };
}

function cableCrunch(): GuideSpec {
  const KNEE = v(0, 0.036);
  const hip = add(KNEE, scale(fromUp(-8), R.thigh));
  return {
    key: 'cable-crunch',
    props: [...mat(-0.36, 0.7), { id: 'cable', type: 'cable_stack', x: 0.52, pulleyY: 1.0, hand: 'near', handle: 'rope', restLength: 0.4 }],
    out: (p) => {
      const pel = lerp(18, 34, p);
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: pel }, joints: { lumbar: lerp(0, 24, p), thoracic: lerp(2, 30, p), neck: lerp(0, 14, p), hipNear: pel + 8, kneeNear: 105, ankleNear: -48, hipFar: pel + 8, kneeFar: 105, ankleFar: -48 } };
      const t = trunkOf(f);
      // Hands stay beside the head all the way.
      const H = add(t.head, add(scale(sub(t.neckTop, t.head), 0.2), scale(frontOf(t.leans.thorax), 0.045)));
      const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.075, [0.7, -0.75, 0.5]);
      return { ...f, ik: bothHands({ x: H.x, y: H.y, bend: a.bend }), projection: bothArms(a) };
    },
    start: ['Top', 'Hips above the knees, hands beside the head'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Ribs curl towards the hips' },
    end: ['Bottom', 'Back fully rounded, hips in the same place'],
    backMid: { p: 0.5, caption: 'Uncurl slowly, hips still' },
    ms: { out: 1100, hold: 400, back: 1500 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, kneeling and facing a high cable with the rope held beside the head. Round the back to bring the ribs down towards the hips, squeeze, then uncurl slowly. The hips stay over the same spot and the hands stay by the head.',
    motion: { main: [{ point: 'c7' }], primary: ['thoracic', 'lumbar'], pairs: [] },
  };
}

function declineSitUp(): GuideSpec {
  const tilt = 25;
  const hip = v(0.08, 0.42);
  const base = -90 - tilt;
  const surf = add(hip, scale(frontOf(base), -BACK_DEPTH));
  const headEnd = add(surf, scale(fromUp(base), 0.46));
  const thigh = 160;
  const knee = add(hip, scale(fromDown(thigh), R.thigh));
  const shank = fromDown(thigh - 92);
  const roller = add(add(knee, scale(shank, R.shank * 0.86)), scale(v(-shank.y, shank.x), 0.047));
  const under = add(add(knee, scale(shank, 0.06)), scale(v(-shank.y, shank.x), -0.063));
  const arms = heldArm(onTrunk(REST, 'thorax', 0.5, 0.085), 0, [0, -0.7, 1]);
  return {
    key: 'bodyweight-decline-sit-up',
    props: [
      { id: 'bench', type: 'cushion', x: r4(headEnd.x), y: r4(headEnd.y), length: 0.52, angleDeg: tilt },
      { id: 'legA', type: 'frame', points: pts([headEnd.x + 0.09, headEnd.y - 0.015], [headEnd.x + 0.09, 0.008], [0.32, 0.008], [under.x, under.y]) },
      { id: 'legB', type: 'frame', points: pts([under.x, under.y], [roller.x, roller.y]) },
      { id: 'kneePad', type: 'pad', x: r4(under.x), y: r4(under.y), w: 0.06, h: 0.06 },
      { id: 'anklePad', type: 'pad', x: r4(roller.x), y: r4(roller.y), w: 0.056, h: 0.056, front: true },
    ],
    out: timedBy((p) => {
      // The curl leads; the hips bend after it.
      const curl = Math.sin((Math.PI / 2) * p);
      const lean = lerp(base, -28, through(0, 0.36, 1)(p));
      return {
        root: { x: hip.x, y: hip.y, pelvisDeg: lean },
        joints: { lumbar: 16 * curl, thoracic: 20 * curl, neck: lerp(SUPINE_NECK, 6, curl), hipNear: thigh + lean, kneeNear: 92, ankleNear: 5, hipFar: thigh + lean, kneeFar: 92, ankleFar: 5, ...arms.joints },
        ...(arms.projection === undefined ? {} : { projection: arms.projection }),
      };
    }, (f) => trunkOf(f).c7.y, 0.4),
    samples: EVEN,
    start: ['Down', 'Feet hooked, back on the pad, arms crossed'],
    mid: { p: 0.5, label: 'Curling', caption: 'The chest curls up first, then the hips bend' },
    end: ['Up', 'Torso about upright, back gently rounded'],
    backMid: { p: 0.5, caption: 'Lower slowly, rounded back to the pad' },
    ms: { out: 1300, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: [], besideProps: ['legNear', 'legFar'], romProfile: 'adult-inclined' },
    summary: 'Side view, lying on a decline bench with the head low on the left, feet hooked under the rollers and the arms crossed. Curl the chest up first, then bend at the hips until the torso is about upright, and lower slowly to the pad.',
    motion: { main: [{ point: 'c7' }], primary: ['hipNear'], pairs: [] },
  };
}

function birdDog(): GuideSpec {
  const KNEE = v(0, 0.036);
  const hip = add(KNEE, scale(fromUp(-3), R.thigh));
  const len = (UPPER + R.forearm) * 0.985;
  const lean = solve((l) => trunkOf({ root: { x: hip.x, y: hip.y, pelvisDeg: l } }).shoulderNear.y - R.palm.up - len, 40, 89);
  const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -8 } };
  const S = trunkOf(f).shoulderNear;
  const floor = v(S.x + R.palm.back, 0);
  // The reaching arm: from a soft elbow with the hand on the floor to straight and level.
  const down = arm3(S, v(S.x + 0.02, 0.02), SHOULDER_Z, SHOULDER_Z, [-1, 0, 0]);
  const s0 = angleOf(S, down.elbow) + lean;
  return {
    key: 'bodyweight-bird-dog',
    props: mat(-0.36, 0.95),
    out: (p) => {
      const reachLeg = lerp(0, 1, p);
      return {
        ...f,
        joints: { ...f.joints, hipNear: lean + 3, kneeNear: 94, ankleNear: -48, hipFar: lerp(lean + 3, lean - 88, reachLeg), kneeFar: lerp(94, 5, reachLeg), ankleFar: lerp(-48, -20, p), shoulderNear: lerp(s0, lean + 90, p), elbowNear: lerp(down.flexion, 4, p) },
        ik: { handFar: { x: floor.x, y: floor.y, contact: 'palm', bend: 'cw' } },
      };
    },
    samples: EVEN,
    start: ['Table', 'Hands under shoulders, knees under hips'],
    end: ['Reach', 'Near arm and far leg level, back unchanged'],
    backMid: { p: 0.5, caption: 'Return slowly without tipping' },
    ms: { out: 1200, hold: 1500, back: 1200 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, on hands and knees with a flat back. Reach the near arm forward and the far leg back until both are level with the body, hold, then return slowly. The back and hips stay still.',
    motion: { main: [{ point: 'gripNear' }], primary: ['shoulderNear'], pairs: [] },
  };
}

function kettlebellGoblet(): GuideSpec {
  const load = onTrunk(REST, 'thorax', 0.62, 0.105);
  const arms = heldArm(load, 0.045, [0.1, -1, 0.3]);
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, through(6, 24, 35)(p), lerp(12, 122, p));
    const pose = (lean: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { ...arms.joints, neck: -lean * 0.5 }, projection: arms.projection ?? {} });
    const lean = solve((l) => onTrunk(trunkOf(pose(l)), 'thorax', 0.62, 0.105).x - lerp(0.09, 0.08, p), -10, 70);
    return { ...pose(lean), ik: flatFeet(0, 0, 0.006) };
  };
  return {
    key: 'kettlebell-goblet-squat',
    props: [{ id: 'kb', type: 'kettlebell', size: 'medium', anchor: { kind: 'segment', segment: 'thorax', at: 0.62, front: 0.105 } }],
    out: timedBy(move, (f) => f.root.y, 0.5),
    start: ['Start', 'Stand tall, bell against the chest'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips and knees bend together, chest up' },
    end: ['Bottom', 'Thighs about level, heels down, bell at the chest'],
    backMid: { p: 0.5, caption: 'Stand up, chest tall' },
    ms: { out: 1600, hold: 200, back: 1100 },
    work: 'back',
    trace: 'kb',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing tall with a kettlebell held by the sides of its handle against the chest. Sit down until the thighs are level or just below, heels flat and torso tall, then stand up. The bell stays against the chest.',
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [['hipNear', 'kneeNear']] },
  };
}

export const BATCH_04: readonly (() => GuideSpec)[] = [
  pausedBench, () => backSquat('paused'), () => backSquat('box'), pendlayRow, threePointRow, singleArmCableRow, singleArmPulldown,
  goodMorning, deficitRdl, pullThrough, singleLegRdl, kettlebellDeadlift, kettlebellSwing, kettlebellGoblet, backExtension45,
  () => splitSquat('floor'), () => splitSquat('bench'), () => splitSquat('bar'), () => splitSquat('smith'), singleLegPress, gluteKickback,
  assistedDip, kickback, overheadDumbbell, pullover, concentrationCurl, bandPushdown, dumbbellShrug, oneArmPress, landminePress,
  nordicCurl, abWheel, diamondPushUp, cableCrunch, declineSitUp, birdDog,
];
