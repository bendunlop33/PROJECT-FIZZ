/** Batch 06: more static holds, alternating sides, lifts with several stops, and front-view moves the solid 3D arms can now show. Numbers follow each entry's guide brief. */
import { add, fromUp, rad, scale, sub, v, type Vec } from '../../src/figure/math.ts';
import { angleOf, ankleOnBall, arm3, bothArms, clamp01, LEG, lerp, onTrunk, r4, R, SHOULDER_Z, solve, trunkOf, UPPER, type Frame, type GuideSpec, type Ik } from './kit.ts';
import { mat, flatBench } from './equipment.ts';
import { bones, FLAT_ANKLE, handsAt, hold, legJoints, walkingLunge, type Load, BREATH } from './batch05.ts';
import { SUPINE_NECK } from './common.ts';
import { pushUp } from './families.ts';

export const HEAD_LEFT = 'the whole body lies across the picture, so these are its tilt, not joint angles';

/* ---------- Lying on the side, seen from the front (head on the left; "near" is the upper side) ---------- */

/** The upper hand on the hip. */
function handOnHip(root: Vec, tilt: number, joints: NonNullable<Frame['joints']> = {}): NonNullable<Ik['handNear']> | null {
  const t = trunkOf({ root: { x: root.x, y: root.y, pelvisDeg: -tilt }, joints }, 'front');
  const hip = onTrunk(t, 'pelvis', 0.55, 0.105);
  return handsAt([hip.x - t.shoulderNear.x, hip.y - t.shoulderNear.y, 0.02], [0.25, 1, 0.1]).handNear ?? null;
}
const FOREARM = hold(bones([0, -1, 0], [0.45, 0, 0.9])).handFar ?? null;
/** Upper body on the lower forearm, elbow under the shoulder; `shoulder` is the lower one. */
const PROP_SHOULDER = v(-0.27, 0.024 + UPPER);

function copenhagen(): GuideSpec {
  const h = 0.24;
  const tilt = 83;
  const t0 = trunkOf({ root: { x: 0, y: 0, pelvisDeg: -tilt } }, 'front');
  const root = sub(PROP_SHOULDER, t0.shoulderFar);
  const hipNear = add(root, t0.hipNear);
  const hipFar = add(root, t0.hipFar);
  const down = (hip: Vec, ankleY: number): number => (Math.asin((hip.y - ankleY) / LEG) * 180) / Math.PI;
  const [top, low] = [down(hipNear, h + 0.046), down(hipFar, 0.075)];
  const footX = hipNear.x + LEG * Math.cos(rad(top));
  return {
    key: 'bodyweight-copenhagen-plank',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', lying: true },
    props: [...mat(-0.62, 0.72), ...flatBench(footX - 0.18, 0.5, h)],
    out: (p) => {
      const near = handOnHip(root, tilt);
      return { root: { x: root.x, y: root.y, pelvisDeg: -tilt }, joints: { hipNear: 90 - top, hipFar: -(90 - low), neck: 1.5 * p }, ik: { handFar: FOREARM, handNear: near === null ? null : { ...near, reach: (near.reach ?? 0) - 0.004 * p } } };
    },
    ...BREATH,
    start: ['Hold', 'Top leg presses into the bench, hips up in line'],
    checks: { planted: [], besideProps: ['legFar'], romSkip: { angles: ['pelvis', 'hipNear', 'hipFar'], reason: HEAD_LEFT } },
    summary: 'Front view of the body lying across the picture, head on the left. On one forearm with the elbow under the shoulder and the inside of the top foot on a bench, the hips are lifted so the head, hips and top foot make one straight line. The bottom leg hangs under the bench, off the floor. The hold is still.',
    motion: { main: [{ point: 'head' }], primary: [], pairs: [] },
  };
}

function hipDip(): GuideSpec {
  const ankleY = 0.05;
  const at = (bend: number, phi: number): { root: Vec; near: Vec; far: Vec } => {
    const t = trunkOf({ root: { x: 0, y: 0, pelvisDeg: phi }, joints: { lumbar: bend * 0.6, thoracic: bend * 0.4 } }, 'front');
    const root = sub(PROP_SHOULDER, t.shoulderFar);
    return { root, near: add(root, t.hipNear), far: add(root, t.hipFar) };
  };
  const len = LEG * 0.999;
  // Top: straight, so the lower ankle sets the tilt; that ankle then stays put.
  const top = solve((x) => { const b = at(0, -x); return b.far.y - len * Math.cos(rad(x + 4)) - ankleY; }, 50, 88);
  const b0 = at(0, -top);
  const foot = v(b0.far.x + len * Math.sin(rad(top + 4)), ankleY);
  const upper = v(b0.near.x + len * Math.sin(rad(top - 10)), b0.near.y - len * Math.cos(rad(top - 10)));
  const elbow = v(PROP_SHOULDER.x, PROP_SHOULDER.y - UPPER);
  const pose = (p: number): Frame => {
    // The legs swing down about the lower foot; the waist bends sideways so the shoulder stays on its arm.
    const leg = rad(top + 4 + 9 * p);
    const far = v(foot.x - len * Math.sin(leg), foot.y + len * Math.cos(leg));
    const bend = 24 * p;
    const joints = { lumbar: bend * 0.6, thoracic: bend * 0.4 };
    const at2 = (phi: number): { root: Vec; near: Vec; shoulder: Vec } => {
      const t = trunkOf({ root: { x: 0, y: 0, pelvisDeg: phi }, joints }, 'front');
      const root = sub(far, t.hipFar);
      return { root, near: add(root, t.hipNear), shoulder: add(root, t.shoulderFar) };
    };
    const phi = solve((x) => at2(x).shoulder.y - (elbow.y + Math.sqrt(Math.max(0, UPPER ** 2 - (at2(x).shoulder.x - elbow.x) ** 2))), -top - 30, -top + 12);
    const b = at2(phi);
    const arm = hold(bones([(b.shoulder.x - elbow.x) / UPPER, (elbow.y - b.shoulder.y) / UPPER, 0], [0.45, 0, 0.9])).handFar ?? null;
    return { root: { x: b.root.x, y: b.root.y, pelvisDeg: phi }, joints: { ...joints, neck: -bend * 0.3, hipNear: angleOf(b.near, upper), hipFar: -angleOf(far, foot) }, ik: { handFar: arm, handNear: handOnHip(b.root, -phi, joints) } };
  };
  return {
    key: 'bodyweight-side-plank-hip-dip',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', lying: true },
    props: mat(-0.5, 1.15),
    out: pose,
    start: ['Top', 'Straight line from head to heels'],
    end: ['Dip', 'Hips just off the floor, shoulder over the elbow'],
    backMid: { p: 0.5, caption: 'Drive the hips back up to the line' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: [], romSkip: { angles: ['pelvis', 'hipNear', 'hipFar'], reason: HEAD_LEFT } },
    summary: 'Front view of the body lying across the picture, head on the left, in a side plank on one forearm with the feet stacked. Lower the hips straight down until they are just above the floor, then lift them back until the body is one straight line. The elbow and feet stay put.',
    motion: { main: [{ point: 'hip' }], primary: [], pairs: [] },
  };
}

/** Straight arm along the floor under the head. */
export const UNDER_HEAD = hold(bones([1, -0.02, 0.12], [0.9, 0.05, 0.45])).handFar ?? null;

function sideLyingAbduction(): GuideSpec {
  const root = v(-0.1, 0.143);
  const t = trunkOf({ root: { x: root.x, y: root.y, pelvisDeg: -90 } }, 'front');
  const rest = 90 - (Math.asin((t.hipNear.y - 0.1) / LEG) * 180) / Math.PI;
  return {
    key: 'bodyweight-side-lying-hip-abduction',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', lying: true },
    props: mat(-0.75, 1.35),
    projection: { legFar: 0.97, shankFar: 0.3 },
    out: (p) => ({ root: { x: root.x, y: root.y, pelvisDeg: -90 }, joints: { hipNear: lerp(rest, rest + 38, p), hipFar: -88, kneeFar: 0 }, ik: { handFar: UNDER_HEAD, handNear: handOnHip(root, 90) } }),
    start: ['Down', 'Top leg long, in line with your body'],
    end: ['Up', 'Leg lifted heel first, hips still stacked'],
    backMid: { p: 0.5, caption: 'Lower slowly' },
    ms: { out: 900, hold: 500, back: 1500 },
    work: 'out',
    focus: { side: 'near', adjust: { abductors: { s: [0.05, 1], d: 0.6 } } },
    checks: { planted: [], romSkip: { angles: ['pelvis', 'hipNear', 'hipFar'], reason: HEAD_LEFT } },
    summary: 'Front view of the body lying on its side across the picture, head on the left on the lower arm, lower knee bent back. Lift the straight top leg about 38 degrees with the heel leading, pause, then lower slowly. The hips stay stacked and the trunk stays still.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['hipNear'], pairs: [] },
  };
}

/* ---------- Lying and planked, side view ---------- */

function curlUp(): GuideSpec {
  const hip = v(0.06, 0.068);
  const lean = -90;
  return {
    key: 'bodyweight-mcgill-curl-up',
    props: mat(-0.6, 1.25),
    out: (p) => {
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { lumbar: 0, thoracic: 12 - 0.8 * p, neck: 2, hipFar: -1.8, kneeFar: 1, ankleFar: 0 } };
      const S = trunkOf(f).shoulderNear;
      const H = v(hip.x - 0.1, 0.02);
      const a = arm3(S, H, SHOULDER_Z, 0.05, [0, 0.05, 1]);
      return { ...f, ik: { footNear: { x: hip.x + 0.26, y: 0, planted: true }, handNear: { x: H.x, y: H.y, bend: a.bend }, handFar: { x: H.x, y: H.y, bend: a.bend } }, projection: { ...bothArms(a) } };
    },
    ...BREATH,
    start: ['Hold', 'Head and shoulders just off the floor, breathe'],
    checks: { planted: ['footNear'], rests: [{ part: 'trunk', on: 'floor' }] },
    summary: 'Side view, lying on the back with the head on the left, near knee bent with the foot flat, far leg straight and the hands under the lower back. The head, neck and shoulders are lifted together just a few centimetres. The lower back keeps its curve on the hands. The hold is still.',
    motion: { main: [{ point: 'head' }], primary: [], pairs: [] },
  };
}

function deadBug(): GuideSpec {
  const root = { x: 0, y: 0.068, pelvisDeg: -90 };
  /** `near`, `far`: how far the near leg and far arm, then the far leg and near arm, have reached. */
  const at = (near: number, far: number): Frame => ({
    root,
    joints: {
      lumbar: 3, neck: SUPINE_NECK,
      hipNear: lerp(90, 5, near), kneeNear: lerp(90, 4, near), ankleNear: lerp(0, -12, near),
      hipFar: lerp(90, 5, far), kneeFar: lerp(90, 4, far), ankleFar: lerp(0, -12, far),
      shoulderFar: lerp(90, 170, near), elbowFar: 4, shoulderNear: lerp(90, 170, far), elbowNear: 4,
    },
  });
  const [a, b] = [(p: number) => at(p, 0), (p: number) => at(0, p)];
  const two = [0.3, 0.7];
  return {
    key: 'bodyweight-dead-bug',
    props: mat(-0.8, 1.45),
    out: a,
    stages: [
      { move: a, ms: 1300, hold: 200, samples: two, end: ['Near leg reach', 'Near leg and far arm long, just off the floor'], work: true },
      { move: a, ms: 1200, samples: two, reverses: 0, end: [null, 'Come back up, then swap sides'], work: true },
      { move: b, ms: 1300, hold: 200, samples: two, end: ['Far leg reach', 'Other side, lower back still on the floor'], work: true },
      { move: b, ms: 1200, samples: two, reverses: 2, work: true },
    ],
    start: ['Start', 'Arms up, knees over hips, lower back down'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'trunk', on: 'floor' }] },
    summary: 'Side view, lying on the back with the head on the left, arms straight up and the knees bent over the hips. Slowly lower the near leg and the far arm until both are long and just off the floor, come back up, then do the same with the other leg and arm. The lower back stays on the floor.',
    motion: { main: [], primary: [], pairs: [] },
  };
}

/** One leg changes place with the other in mid-air: each follows the same path, one forwards and one back. */
interface LegPose { hip: number; knee: number; ankle: number }
const swapLegs = (path: (up: number) => LegPose, rest: Frame) => (p: number): Frame => {
  const [n, f] = [path(1 - p), path(p)];
  return { ...rest, joints: { ...rest.joints, hipNear: n.hip, kneeNear: n.knee, ankleNear: n.ankle, hipFar: f.hip, kneeFar: f.knee, ankleFar: f.ankle } };
};

function mountainClimber(): GuideSpec {
  const g = pushUp({ ball: v(0, 0), handY: 0, angle: [null, 7], gripZ: 0.14 }).move(0);
  const { handNear, handFar } = g.ik ?? {};
  const hands: Ik = { handNear: handNear ?? null, handFar: handFar ?? null };
  // Same shoulders over the same hands, but the hips level with them: high enough for a thigh to swing under.
  const lean = 87;
  const shoulder = trunkOf(g).shoulderNear;
  const root = sub(shoulder, trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear);
  const top: Frame = { ...g, root: { x: root.x, y: root.y, pelvisDeg: lean }, joints: { neck: -8 } };
  const sole = 58;
  const ankleY = ankleOnBall(v(0, 0), sole).y;
  const ankle = v(root.x - Math.sqrt((LEG * 0.998) ** 2 - (root.y - ankleY) ** 2), ankleY);
  const straight = legJoints(root, lean, ankle, sole);
  const knees: LegPose = { hip: 128, knee: 128, ankle: -50 };
  const path = (up: number): LegPose => ({ hip: lerp(straight.hip, knees.hip, up), knee: lerp(straight.knee, knees.knee, up ** 0.71), ankle: lerp(straight.ankle, knees.ankle, up ** 0.75) });
  const swap = swapLegs(path, { ...top, ik: { ...hands, footNear: null, footFar: null } });
  const back = (p: number): Frame => swap(1 - p);
  const four = [0.08, 0.3, 0.7, 0.92];
  return {
    key: 'bodyweight-mountain-climber',
    props: mat(-0.1, 1.15),
    out: swap,
    stages: [
      { move: swap, ms: 1000, samples: four, end: ['Far knee in', 'Switch legs, hips still level'], work: true },
      { move: back, ms: 1000, samples: four, work: true },
    ],
    start: ['Near knee in', 'Knee to chest, hips level, hands planted'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view in a high plank with straight arms, hands under the shoulders and head on the right. One knee drives toward the chest while the other leg is straight behind on the ball of the foot, then the legs switch in a steady rhythm. The hips stay level with the shoulders and the hands never move.',
    motion: { main: [{ point: 'kneeNear' }, { point: 'kneeFar' }], primary: [], pairs: [] },
  };
}

function wallDrive(): GuideSpec {
  const lean = 38;
  const sole = 52;
  const ankle = ankleOnBall(v(0, 0), sole);
  const hip = add(ankle, scale(fromUp(lean), LEG * 0.999));
  const straight = legJoints(hip, lean, ankle, sole);
  const rest: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -12 } };
  const S = trunkOf(rest).shoulderNear;
  const H = v(S.x + 0.365, S.y + 0.02);
  const a = arm3(S, H, SHOULDER_Z, SHOULDER_Z, [0, -1, 0]);
  const up: LegPose = { hip: 100, knee: 106, ankle: 22 };
  const path = (q: number): LegPose => ({ hip: lerp(straight.hip, up.hip, q), knee: lerp(straight.knee, up.knee, q ** 0.7), ankle: lerp(straight.ankle, up.ankle, q ** 0.75) });
  const swap = swapLegs(path, { ...rest, ik: { handNear: { x: H.x, y: H.y, bend: a.bend }, handFar: { x: H.x, y: r4(H.y + 0.012), bend: a.bend } }, projection: bothArms(a) });
  const keys = [0.08, 0.27, 0.5, 0.73, 0.92];
  return {
    key: 'bodyweight-wall-drive',
    props: [{ id: 'wall', type: 'block', x: r4(H.x + 0.016), y: 0, w: 0.05, h: 1.12 }],
    out: swap,
    stages: [
      { move: swap, ms: 1000, hold: 200, samples: keys, mid: { p: 0.5, label: 'Switch', caption: 'Legs swap, body angle unchanged' }, end: ['Far knee up', 'Near leg straight, pushing the floor away'], work: true },
      { move: (p) => swap(1 - p), ms: 1000, samples: keys, work: true },
    ],
    start: ['Near knee up', 'Straight line from head to heel, knee up'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0, startHold: 200 },
    work: 'out',
    checks: { planted: [], besideProps: ['armNear', 'armFar'] },
    summary: 'Side view, leaning into a wall on the right with straight arms, the head, hips and standing heel in one line. One thigh is driven up level with the hips while the other leg pushes the floor away, then the legs switch. The body angle and the arms never change.',
    motion: { main: [{ point: 'kneeNear' }, { point: 'kneeFar' }], primary: [], pairs: [] },
  };
}

/* ---------- Walking ---------- */

const SANDBAG: Load = {
  // Across both shoulders: seen end on from the side, the bag is a round roll behind the neck.
  props: [{ id: 'bag', type: 'ball', look: 'bag', r: 0.068, anchor: { kind: 'segment', segment: 'thorax', at: 1, front: -0.074 } }],
  joints: (lean) => ({ neck: -lean * 0.3 }),
  ik: { handNear: { prop: 'bag' }, handFar: { prop: 'bag' } },
  projection: { armNear: 0.8, armFar: 0.8, forearmNear: 0.68, forearmFar: 0.68 },
};
const sandbagLunge = (): GuideSpec =>
  walkingLunge({
    key: 'sandbag-lunge',
    load: SANDBAG,
    lean: 7,
    low: 0.289,
    captions: ['Lower the back knee gently, torso upright', 'Stand tall and step straight through', 'Same depth on the other leg', 'Each step runs into the next'],
    summary: 'Side view, walking forward over a moving floor with a sandbag across both shoulders, held still by both hands. Take a step, lower the back knee gently to the floor, then push through the front foot to stand tall and step straight into the next lunge on the other leg. The torso stays upright.',
  });

/** Upright walking with short steps: the floor moves `step` per half cycle and the hips stay over it. */
function farmersCarry(): GuideSpec {
  const step = 0.27;
  /** Stance length, in half cycles. */
  const STANCE = 1.2;
  /** Heel lands this far ahead of the hip. */
  const AHEAD = 0.12;
  const foot = (raw: number): NonNullable<Ik['footNear']> => {
    // u: half cycles since this foot landed.
    const u = ((raw % 2) + 2) % 2;
    if (u <= STANCE + 1e-9) {
      const roll = clamp01((u - 0.62) / (STANCE - 0.62));
      return { x: AHEAD - step * u + R.foot.ball, y: 0, soleDeg: 46 * roll ** 1.7, pivot: 'ball', planted: true };
    }
    const q = clamp01((u - STANCE) / (2 - STANCE));
    const e = q * q * (3 - 2 * q);
    return { x: AHEAD - step * u + R.foot.ball + 2 * step * e, y: 0.028 * Math.sin(Math.PI * q) ** 1.4, soleDeg: lerp(46, 0, q ** 0.8) + 12 * Math.sin(Math.PI * q) ** 2 * (1 - q), pivot: 'ball', planted: false };
  };
  const frame = (t: number): Frame => ({
    root: { x: 0, y: 0.505 - 0.006 * Math.cos(4 * Math.PI * t), pelvisDeg: 2 },
    joints: { neck: -1, shoulderNear: 2, elbowNear: 3, shoulderFar: 2, elbowFar: 3 },
    ik: { footNear: foot(2 * t), footFar: foot(2 * t + 1) },
  });
  const at = [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.55, 0.6, 0.7, 0.8, 0.9];
  return {
    key: 'farmers-carry',
    props: (['far', 'near'] as const).map((hand) => ({ id: hand === 'near' ? 'kbNear' : 'kbFar', type: 'kettlebell', size: 'medium', anchor: { kind: 'hand', hand } })),
    out: frame,
    gait: {
      scroll: 2 * step,
      ms: 2000,
      keys: at.map((t) => ({ t, frame: frame(t), ...(t === 0 ? { label: 'Near step', caption: 'Walk tall, weights still beside the thighs' } : t === 0.5 ? { label: 'Far step', caption: 'Short, quick steps, shoulders level' } : {}) })),
      work: [{ from: 0, to: 1 }],
    },
    start: ['', ''],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    focus: { adjust: { traps: { s: [0.5, 1.05], d: 0.75 } } },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, walking tall over a moving floor with a heavy weight in each hand. The steps are short, the arms hang straight and the weights stay still beside the thighs. The torso stays upright.',
    motion: { main: [{ point: 'hip' }], primary: [], pairs: [], phases: [[0, 0.5], [0.5, 1]] },
  };
}

/** Sideways steps on a floor that slides back under the hips: the lead (near) foot, then the far one. */
function lateralWalk(): GuideSpec {
  const step = 0.102;
  const wide = 0.136;
  const HIPS = handsAt([-0.01, -0.232, 0.03], [1, -0.2, -0.1]);
  const travel = (t: number, a: number, b: number): number => { const q = clamp01((t - a) / (b - a)); return q * q * (3 - 2 * q); };
  const lift = (t: number, a: number, b: number): number => 0.016 * Math.max(0, Math.sin(Math.PI * clamp01((t - a) / (b - a)))) ** 1.7;
  /** The knees bend towards the camera: as much as keeps them just outside the hip–ankle line. */
  const shorten = (dx: number, up: number): number => Math.hypot(dx, 0.482 - FLAT_ANKLE - up) / (LEG * 0.966);
  /** t = 0 wide; the far foot follows in by 0.5, the near foot leads out again by 1. */
  const frame = (t: number): Frame => {
    const far = -wide - step * t + step * travel(t, 0.05, 0.45);
    const near = wide - step * t + step * travel(t, 0.55, 0.95);
    const [farUp, nearUp] = [t > 0.05 + 1e-9 && t < 0.45 - 1e-9, t > 0.55 + 1e-9 && t < 0.95 - 1e-9];
    return {
      root: { x: 0, y: 0.482, pelvisDeg: 0 },
      ik: { footNear: { x: near, y: lift(t, 0.55, 0.95), planted: !nearUp, bend: 'ccw' }, footFar: { x: far, y: lift(t, 0.05, 0.45), planted: !farUp, bend: 'ccw' }, ...HIPS },
      projection: { legNear: shorten(near - R.front.hipHalf, lift(t, 0.55, 0.95)), legFar: shorten(far + R.front.hipHalf, lift(t, 0.05, 0.45)) },
    };
  };
  const at = [0, 0.05, 0.15, 0.25, 0.35, 0.45, 0.5, 0.55, 0.65, 0.75, 0.85, 0.95];
  return {
    key: 'band-lateral-walk',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise' },
    props: [{ id: 'band', type: 'band', from: { kind: 'limb', segment: 'shankFar', at: 0.86 }, to: { kind: 'limb', segment: 'shankNear', at: 0.86 } }],
    out: frame,
    gait: {
      scroll: step,
      ms: 2000,
      keys: at.map((t) => ({ t, frame: frame(t), ...(t === 0 ? { label: 'Wide', caption: 'Lead foot out wide, knees over the toes' } : t === 0.5 ? { label: 'Narrow', caption: 'Other foot follows in, band still taut' } : {}) })),
      work: [{ from: 0, to: 1 }],
    },
    start: ['', ''],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    focus: { adjust: { abductors: { s: [-0.25, 0.95], d: 0.6 } } },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view in a quarter squat with a mini-band round the ankles and the hands on the hips. The lead foot steps out to the side and stretches the band, then the other foot follows in to hip width. The hips stay at the same height and the band stays taut.',
    motion: { main: [{ point: 'ankleNear' }], primary: [], pairs: [], phases: [[0, 0.5], [0.5, 1]] },
  };
}

export const BATCH_06: readonly (() => GuideSpec)[] = [
  copenhagen, curlUp, sandbagLunge, deadBug, mountainClimber, wallDrive, hipDip, sideLyingAbduction, farmersCarry, lateralWalk,
];
