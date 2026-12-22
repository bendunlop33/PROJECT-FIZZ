/** Batch 02: the common lifts, one spec per exercise. Numbers follow each entry's guide brief. */
import { add, dist, fromDown, fromUp, scale, sub, v, wrapDeg, type Vec } from '../../src/figure/math.ts';
import { angleOf, ankleOnBall, arcBetween, arm3, bothArms, bothHands, flatFeet, FORE, frontOf, hipFrom, HIP_TO_SHOULDER, LEG, lerp, mix, onTrunk, r4, R, SHOULDER_Z, solve, timedBy, trunkOf, UPPER, type Frame, type GuideSpec, type Ik } from './kit.ts';
import { backRest, barbell, dumbbells, flatBench, mat, pts, seat, type Props } from './equipment.ts';
import { legExtension, lyingLegCurl } from './batch01.ts';
import { BENCH_BODY, BENCH_LEGS, bodyOf, SEATED, SIT, STANDING, trunk } from './common.ts';
import { calfRaise, elbowHinge, handPath, hipThrust, MOTION, pushUp, reach, reachOnLine } from './families.ts';

type Lever = Extract<Props[number], { type: 'lever' }>;
export const lever = (pivot: Vec, rest: Omit<Lever, 'id' | 'type' | 'pivotX' | 'pivotY'>): Lever => ({ id: 'arm', type: 'lever', pivotX: r4(pivot.x), pivotY: r4(pivot.y), ...rest });
export const NEAR_HAND = { kind: 'hand', hand: 'near' } as const;
export const ANKLE = v(0, R.foot.ankleHeight);
/** Smooth curve through three positions: start, half way, end. */
export const through = (a: number, m: number, b: number) => (p: number): number => a * (1 - p) * (1 - 2 * p) + m * 4 * p * (1 - p) + b * p * (2 * p - 1);

/** Closer keys where a nearly straight arm folds: the elbow moves fast there. */
export const FINE = [0.12, 0.28, 0.5, 0.75];
export const EVEN = [0.15, 0.32, 0.5, 0.68, 0.85];

/** An arm rigid with the trunk (hands on a load held to the chest): joint angles from the solved arm on an upright trunk. */
export function heldArm(H: Vec, gripZ: number, toward: readonly [number, number, number]): Pick<Frame, 'joints' | 'projection'> {
  const S = trunkOf({ root: { x: 0, y: 0, pelvisDeg: 0 } }).shoulderNear;
  const a = arm3(S, H, SHOULDER_Z, gripZ, toward);
  const shoulder = angleOf(S, a.elbow);
  const elbow = wrapDeg(angleOf(a.elbow, H) - shoulder);
  return { joints: { shoulderNear: shoulder, elbowNear: elbow, shoulderFar: shoulder, elbowFar: elbow }, projection: bothArms(a) };
}

/* ---------- Bench presses ---------- */

export const ON_BENCH: GuideSpec['checks'] = { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'bench' }, { part: 'head', on: 'bench' }] };
export const ON_INCLINE: GuideSpec['checks'] = { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] };

function closeGripBench(): GuideSpec {
  const t = trunk(BENCH_BODY);
  const top = reach(t.shoulderNear, 180, 0.125, 0.98);
  const touch = onTrunk(t, 'thorax', 0.18, 0.09);
  return {
    key: 'barbell-close-grip-bench-press',
    props: [...flatBench(-0.45, 0.7, 0.24), ...barbell('large')],
    out: handPath({ body: BENCH_BODY, legs: BENCH_LEGS, hand: (p) => mix(top, touch, p), gripZ: 0.125, toward: [0.3, -1, 0.12], prop: 'bar' }),
    start: ['Start', 'Hands shoulder width, bar over the shoulders'],
    end: ['Chest touch', 'Light touch on the lower chest, wrists straight'],
    backMid: { p: 0.5, caption: 'Press back up over the shoulders' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    trace: 'bar',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { ...ON_BENCH, barProp: 'bar', barDriftMax: 0.16 },
    summary: 'Side view, lying on a flat bench with the head on the left, feet flat and hands shoulder width on the bar. Lower the bar to a light touch on the lower chest with the elbows close to the ribs, then press it back over the shoulders.',
    motion: MOTION.press,
  };
}

function dumbbellBench(): GuideSpec {
  const t = trunk(BENCH_BODY);
  const top = reach(t.shoulderNear, 180, 0.17, 0.98);
  const low = onTrunk(t, 'thorax', 0.36, 0.085);
  return {
    key: 'dumbbell-bench-press',
    props: [...flatBench(-0.45, 0.7, 0.24), ...dumbbells('large', 'end')],
    out: handPath({ body: BENCH_BODY, legs: BENCH_LEGS, hand: (p) => mix(top, low, p), gripZ: (p) => lerp(0.17, 0.2, p), toward: [0.25, -1, 0.25], prop: null }),
    samples: FINE,
    start: ['Top', 'Arms straight, dumbbells over the shoulders'],
    end: ['Bottom', 'Dumbbells beside the mid-chest, forearms vertical'],
    backMid: { p: 0.5, caption: 'Press back up over the shoulders' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    trace: 'dbNear',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: ON_BENCH,
    summary: 'Side view, lying on a flat bench with the head on the left, feet flat and a dumbbell in each hand over the shoulders. Lower them to beside the mid-chest with the forearms vertical, then press them back up to straight arms.',
    motion: MOTION.pressGrip,
  };
}

function inclineBench(db: boolean): GuideSpec {
  const b = bodyOf(v(0, 0.3), -55);
  const t = trunk(b);
  const [wide, close] = db ? [0.2, 0.17] : [0.2, 0.2];
  const top = reach(t.shoulderNear, 180, close, 0.98);
  const touch = onTrunk(t, 'thorax', db ? 0.62 : 0.6, db ? 0.085 : 0.091);
  const uprightX = r4(t.shoulderNear.x - 0.1);
  return {
    key: db ? 'dumbbell-incline-bench-press' : 'barbell-incline-bench-press',
    props: [
      ...(db ? [] : [{ id: 'upright', type: 'frame' as const, points: pts([uprightX, 0.01], [uprightX, 0.86]), width: 0.022, faint: true }]),
      ...seat(-0.05, 0.25, 0.3 - SIT),
      ...backRest(b.hip, b.lean, 0, 0.5),
      ...(db ? dumbbells('large', 'end') : barbell('large')),
    ],
    out: handPath({ body: b, legs: SEATED, hand: (p) => mix(top, touch, p), gripZ: (p) => lerp(close, wide, p), toward: [0.25, -1, 0.25], prop: db ? null : 'bar' }),
    samples: FINE,
    start: [db ? 'Top' : 'Start', `Arms straight, ${db ? 'dumbbells' : 'bar'} over the shoulders`],
    end: ['Bottom', db ? 'Dumbbells beside the upper chest' : 'Light touch on the upper chest'],
    backMid: { p: 0.5, caption: 'Press up, back and hips on the pad' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    trace: db ? 'dbNear' : 'bar',
    focus: { adjust: { upper_chest: { s: [0.55, 0.95], d: 0.7 } } },
    checks: { ...ON_INCLINE, ...(db ? {} : { barProp: 'bar', barDriftMax: 0.09 }) },
    summary: db
      ? 'Side view, lying back on an incline bench with the head on the left, feet flat and a dumbbell in each hand over the shoulders. Lower them to beside the upper chest with the forearms vertical, then press back up. The back and hips stay on the pad.'
      : 'Side view, lying back on an incline bench with the head on the left and feet flat. Lower the bar from over the shoulders to a light touch on the upper chest with the forearms close to vertical, then press it back up. The back and hips stay on the pad.',
    motion: db ? MOTION.pressGrip : MOTION.press,
  };
}

/* ---------- Machine presses ---------- */

function chestPress(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -10);
  const t = trunk(b);
  const start = onTrunk(t, 'thorax', 0.45, 0.08);
  const end = v(t.shoulderNear.x + 0.345, start.y + 0.02);
  const arc = arcBetween(start, end, 0.62);
  return {
    key: 'machine-chest-press',
    props: [
      ...seat(-0.07, 0.27, 0.3 - SIT),
      ...backRest(b.hip, b.lean, 0.02, 0.47),
      { id: 'mast', type: 'frame', points: pts([-0.26, 0.01], [-0.26, arc.pivot.y], [arc.pivot.x, arc.pivot.y]), width: 0.024 },
      lever(arc.pivot, { end: NEAR_HAND, tip: 'handle' }),
    ],
    out: handPath({ body: b, legs: SEATED, hand: arc.at, gripZ: (p) => lerp(0.21, 0.15, p), toward: [-0.45, -0.5, 0.8], prop: null }),
    start: ['Start', 'Handles level with the mid-chest'],
    end: ['Press', 'Arms almost straight, back on the pad'],
    backMid: { p: 0.5, caption: 'Let the handles come back slowly' },
    ms: { out: 1000, hold: 200, back: 1600 },
    work: 'out',
    trace: 'arm',
    checks: ON_INCLINE,
    summary: 'Side view, seated in a chest press machine with the back on the pad and feet flat. Press the handles forward from the mid-chest until the arms are almost straight, then let them come back slowly. The back stays on the pad.',
    motion: MOTION.pressGrip,
  };
}

function machineShoulder(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -5);
  const S = trunk(b).shoulderNear;
  const start = v(S.x + 0.085, S.y + 0.03);
  const end = v(S.x + 0.03, S.y + 0.36);
  const arc = arcBetween(start, end, 0.55);
  return {
    key: 'machine-shoulder-press',
    props: [
      ...seat(-0.07, 0.27, 0.3 - SIT),
      ...backRest(b.hip, b.lean, 0.02, 0.4),
      { id: 'mast', type: 'frame', points: pts([arc.pivot.x, 0.01], [arc.pivot.x, arc.pivot.y]), width: 0.024 },
      { id: 'mastFoot', type: 'frame', points: pts([arc.pivot.x - 0.08, 0.008], [-0.1, 0.008]) },
      lever(arc.pivot, { end: NEAR_HAND, tip: 'handle' }),
    ],
    out: handPath({ body: b, legs: SEATED, hand: arc.at, gripZ: (p) => lerp(0.2, 0.17, p), toward: [0.35, -1, 0.4], prop: null }),
    start: ['Start', 'Handles at shoulder height, elbows under the hands'],
    end: ['Top', 'Arms almost straight overhead, back on the pad'],
    backMid: { p: 0.5, caption: 'Lower slowly to shoulder height' },
    ms: { out: 1000, hold: 200, back: 1600 },
    work: 'out',
    trace: 'arm',
    checks: ON_INCLINE,
    summary: 'Side view, seated in a shoulder press machine with the back on the pad and feet flat. Press the handles from shoulder height until the arms are almost straight overhead, then lower slowly. The back stays on the pad.',
    motion: MOTION.pressGrip,
  };
}

function seatedDumbbellPress(): GuideSpec {
  const hipY = 0.317;
  const S = trunkOf({ root: { x: 0, y: hipY, pelvisDeg: 0 } }, 'front').shoulderNear;
  const low = v(S.x + 0.115, S.y + 0.045);
  const top = v(S.x + 0.03, S.y + 0.365);
  return {
    key: 'dumbbell-seated-shoulder-press',
    view: 'front',
    props: [
      { id: 'backPad', type: 'pad', x: 0, y: 0.47, w: 0.2, h: 0.46 },
      { id: 'seat', type: 'bench', x: -0.13, length: 0.26, height: 0.25 },
      ...dumbbells('large', 'side'),
    ],
    projection: { legNear: 0.2, legFar: 0.2, shankNear: 1, shankFar: 1 },
    out: (p) => {
      const H = mix(low, top, p);
      const a = arm3(S, H, 0, 0.03, [0.55, -1, 0.35]);
      return {
        root: { x: 0, y: hipY, pelvisDeg: 0 },
        ik: { footNear: { x: 0.125, y: 0, planted: true, bend: 'ccw' }, footFar: { x: -0.125, y: 0, planted: true, bend: 'ccw' }, handNear: { x: H.x, y: H.y, bend: a.bend }, handFar: { x: -H.x, y: H.y, bend: a.bend } },
        projection: bothArms(a),
      };
    },
    start: ['Start', 'Dumbbells at shoulder height, forearms vertical'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows out, forearms still vertical' },
    end: ['Top', 'Arms straight, dumbbells above the shoulders'],
    backMid: { p: 0.5, caption: 'Lower slowly to shoulder height' },
    ms: { out: 1000, hold: 200, back: 1500 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar'] },
    summary: 'Front view, seated upright against a bench with a dumbbell in each hand at shoulder height, palms forward. Press both up and slightly in until the arms are straight above the shoulders, then lower slowly. The forearms stay vertical.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Rows and pulls ---------- */

function bentOverRow(): GuideSpec {
  const hip = hipFrom(ANKLE, 5, 25);
  const b = bodyOf(hip, 60, -14);
  const t = trunk(b);
  const hang = reachOnLine(t.shoulderNear, 0.11, 0.17, -1);
  const top = onTrunk(t, 'lumbar', 0.75, 0.088);
  return {
    key: 'barbell-bent-over-row',
    props: barbell('large'),
    out: handPath({ body: b, legs: flatFeet(0), hand: (p) => mix(hang, top, p), gripZ: 0.17, toward: [-0.75, 1, 0.45], prop: 'bar' }),
    start: ['Start', 'Hinged, back flat, bar hanging on straight arms'],
    end: ['Top', 'Bar to the upper stomach, shoulder blades back'],
    backMid: { p: 0.5, caption: 'Lower to straight arms, torso still' },
    ms: { out: 1000, hold: 300, back: 1400 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.12, planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, hinged well forward at the hips with a flat back and soft knees, the bar hanging on straight arms. Pull the bar to the upper stomach with the elbows driving back, hold briefly, then lower to straight arms. The torso stays still.',
    motion: MOTION.press,
  };
}

function seatedRow(): GuideSpec {
  const hip = v(0, 0.37);
  const thigh = 80;
  const shank = 55;
  const knee = add(hip, scale(fromDown(thigh), R.thigh));
  const ankle = add(knee, scale(fromDown(shank), R.shank));
  const sole = add(ankle, scale(fromDown(shank), R.foot.ankleHeight + 0.009));
  const up = fromDown(shank + 90);
  const plate = [add(sole, scale(up, 0.15)), add(sole, scale(up, -0.07))] as const;
  const at = (p: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lerp(6, -3, p) }, joints: { neck: 0 } });
  const h0 = reach(trunkOf(at(0)).shoulderNear, 62, 0.05, 0.985);
  const h1 = onTrunk(trunkOf(at(1)), 'lumbar', 0.7, 0.085);
  return {
    key: 'cable-seated-row',
    props: [
      ...seat(-0.12, 0.24, hip.y - SIT),
      { id: 'rail', type: 'frame', points: pts([0, 0.008], [plate[1].x, 0.008], [plate[1].x, plate[1].y]) },
      { id: 'plate', type: 'frame', points: pts([plate[0].x, plate[0].y], [plate[1].x, plate[1].y]), width: 0.018 },
      { id: 'cable', type: 'cable_stack', x: 0.72, pulleyY: 0.46, hand: 'near', handle: 'stirrup', restLength: 0.35 },
    ],
    out: (p) => {
      const f = at(p);
      const lean = f.root.pelvisDeg;
      const H = mix(h0, h1, p);
      const a = arm3(trunkOf(f).shoulderNear, H, SHOULDER_Z, 0.05, [-0.8, -0.7, 0.2]);
      const leg = { hip: thigh + lean, knee: thigh - shank, ankle: 0 };
      return { ...f, joints: { ...f.joints, hipNear: leg.hip, kneeNear: leg.knee, ankleNear: 0, hipFar: leg.hip - 1, kneeFar: leg.knee, ankleFar: 0 }, ik: bothHands({ x: H.x, y: H.y, bend: a.bend }), projection: bothArms(a) };
    },
    start: ['Start', 'Arms straight, back flat, knees softly bent'],
    end: ['Finish', 'Handle at the lower stomach, torso upright'],
    backMid: { p: 0.5, caption: 'Return slowly until the arms are straight' },
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    trace: 'cable',
    checks: { planted: [], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated facing a low cable with the feet on the plate, knees softly bent and arms straight. Pull the handle to the lower stomach with the elbows close to the ribs, hold briefly, then return slowly to straight arms. The torso stays almost still.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Curls ---------- */

const CURL_WORDS = 'Side view, facing right, standing tall with the arms straight and';
function curl(kind: 'barbell' | 'ez' | 'dumbbell' | 'hammer'): GuideSpec {
  const db = kind === 'dumbbell' || kind === 'hammer';
  const thing = db ? 'dumbbells' : 'bar';
  return {
    key: { barbell: 'barbell-curl', ez: 'ez-bar-curl', dumbbell: 'dumbbell-curl', hammer: 'dumbbell-hammer-curl' }[kind],
    props: db ? dumbbells('medium', kind === 'hammer' ? 'side' : 'end', kind === 'hammer') : barbell(kind === 'ez' ? 'small' : 'medium', { kind: 'hand', hand: 'near' }, kind === 'ez' ? { bar: 'ez' } : {}),
    out: elbowHinge({ body: bodyOf(STANDING, 0), legs: flatFeet(0), shoulder: db ? [2, 6] : [9, 12], elbow: [6, 130] }),
    start: ['Start', kind === 'hammer' ? 'Arms straight, palms facing the thighs' : db ? 'Arms straight, palms forward' : 'Arms straight, bar at the front of the thighs'],
    end: ['Top', db ? 'Dumbbells near the front of the shoulders' : kind === 'ez' ? 'Bar near the upper chest, wrists straight' : 'Bar near the front of the shoulders'],
    backMid: { p: 0.5, caption: 'Lower slowly to straight arms' },
    ms: { out: 1000, hold: 300, back: 1700 },
    work: 'out',
    trace: db ? 'dbNear' : 'bar',
    checks: { planted: ['footNear', 'footFar'] },
    summary: `${CURL_WORDS} ${kind === 'hammer' ? 'a dumbbell in each hand, palms facing in' : db ? 'a dumbbell in each hand, palms forward' : `${kind === 'ez' ? 'an EZ bar' : 'a barbell'} against the front of the thighs`}. Bend only the elbows to curl the ${thing} up near the shoulders, pause, then lower slowly to straight arms. The body stays still.`,
    motion: MOTION.elbowOnly,
  };
}

/* ---------- Triceps ---------- */

function ropePushdown(): GuideSpec {
  const hip = hipFrom(ANKLE, 5, 10);
  return {
    key: 'cable-rope-triceps-pushdown',
    props: [{ id: 'cable', type: 'cable_stack', x: 0.35, pulleyY: 1.12, hand: 'near', handle: 'rope', restLength: 0.4 }],
    out: elbowHinge({ body: bodyOf(hip, 10, -6), legs: flatFeet(0), shoulder: [11, 11], elbow: [106, 3] }),
    start: ['Start', 'Upper arms by the ribs, hands at chest height'],
    end: ['Bottom', 'Arms straight, rope ends beside the thighs'],
    backMid: { p: 0.5, caption: 'Let the rope rise slowly, elbows still' },
    ms: { out: 900, hold: 300, back: 1400 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing a high cable with a slight forward lean and the upper arms beside the ribs. Push the rope down by straightening only the elbows until the arms are straight, pause, then let it rise slowly to chest height.',
    motion: MOTION.elbowOnly,
  };
}

function ezSkullCrusher(): GuideSpec {
  return {
    key: 'ez-bar-skull-crusher',
    props: [...flatBench(-0.45, 0.7, 0.24), ...barbell('small', { kind: 'hand', hand: 'near' }, { bar: 'ez' })],
    out: elbowHinge({ body: BENCH_BODY, legs: BENCH_LEGS, shoulder: [94, 98], elbow: [4, 108] }),
    start: ['Start', 'Arms straight up, bar above the face'],
    end: ['Bottom', 'Bar just above the forehead, elbows pointing up'],
    backMid: { p: 0.5, caption: 'Straighten the arms; upper arms stay still' },
    ms: { out: 1800, hold: 200, back: 1000 },
    work: 'back',
    trace: 'bar',
    checks: ON_BENCH,
    summary: 'Side view, lying on a flat bench with the head on the left, feet flat, holding an EZ bar on straight arms. Bend only the elbows to lower the bar to just above the forehead, then straighten the arms. The upper arms stay close to vertical.',
    motion: MOTION.elbowOnly,
  };
}

function dip(): GuideSpec {
  const H = v(0, 0.74);
  const out = (p: number): Frame => {
    const lean = lerp(10, 25, p);
    // Forearm tips back a little; the upper arm goes from upright to level.
    const elbow = add(H, scale(fromUp(lerp(-3, -20, p)), FORE));
    const S = add(elbow, scale(fromUp(lerp(9, 88, p)), UPPER));
    const hip = add(S, scale(trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear, -1));
    return {
      root: { x: hip.x, y: hip.y, pelvisDeg: lean },
      joints: { neck: lerp(-6, -14, p), hipNear: lerp(8, 16, p), kneeNear: 72, ankleNear: -30, hipFar: lerp(8, 16, p) - 4, kneeFar: 78, ankleFar: -30 },
      ik: bothHands({ x: H.x, y: H.y, bend: 'cw' }),
    };
  };
  return {
    key: 'bodyweight-dip',
    props: [
      { id: 'postA', type: 'frame', points: pts([-0.24, 0.01], [-0.24, H.y - 0.012]), width: 0.022 },
      { id: 'postB', type: 'frame', points: pts([0.24, 0.01], [0.24, H.y - 0.012]), width: 0.022 },
      { id: 'foot', type: 'frame', points: pts([-0.32, 0.008], [0.32, 0.008]) },
      { id: 'handle', type: 'frame', points: pts([-0.27, H.y], [0.27, H.y]), paint: 'implement', width: 0.016, layer: 'front' },
    ],
    out: timedBy(out, (f) => f.root.y, 0.4),
    start: ['Top', 'Straight arms, shoulders down, slight forward lean'],
    end: ['Bottom', 'Shoulders at about elbow height'],
    backMid: { p: 0.5, caption: 'Press back up to straight arms' },
    ms: { out: 1600, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: [] },
    summary: 'Side view, supported on straight arms between two parallel bars with a slight forward lean and the knees bent. Lower with the elbows pointing back until the shoulders are at about elbow height, then press back up. The legs stay still.',
    motion: MOTION.body,
  };
}

/* ---------- Raises (front view) ---------- */

export const FRONT_HIP = 0.527;
export const FRONT_FEET: Ik = { footNear: { x: 0.1, y: 0, planted: true }, footFar: { x: -0.1, y: 0, planted: true } };

function lateralRaise(): GuideSpec {
  return {
    key: 'dumbbell-lateral-raise',
    view: 'front',
    legGroove: 'wide',
    props: dumbbells('large', 'end'),
    projection: { armNear: 1, armFar: 1, forearmNear: 0.97, forearmFar: 0.97 },
    out: (p) => {
      const sh = lerp(10, 87, p);
      const el = lerp(3.5, 1.5, p);
      return { root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 }, joints: { shoulderNear: sh, elbowNear: el, shoulderFar: sh, elbowFar: el }, ik: FRONT_FEET };
    },
    start: ['Start', 'Arms at the sides, elbows softly bent'],
    end: ['Top', 'Arms at shoulder height, shoulders down'],
    backMid: { p: 0.5, caption: 'Lower slowly, torso still' },
    ms: { out: 1000, hold: 300, back: 1700 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing tall with a dumbbell in each hand at the sides. Raise both arms out to the sides with softly bent elbows until they reach shoulder height, pause, then lower slowly. The torso stays still.',
    motion: MOTION.shoulderOnly,
  };
}

function cableLateralRaise(): GuideSpec {
  const S = trunkOf({ root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 } }, 'front').shoulderFar;
  const hold = v(-0.115, FRONT_HIP + 0.035);
  const far = arm3(v(-S.x, S.y), v(-hold.x, hold.y), 0, 0.05, [1, 0, -0.1]);
  return {
    key: 'cable-lateral-raise',
    view: 'front',
    legGroove: 'wide',
    props: [{ id: 'cable', type: 'cable_stack', x: -0.34, pulleyY: 0.1, hand: 'near', handle: 'stirrup', restLength: 0.7, cableFront: true }, { id: 'mast', type: 'frame', points: pts([-0.34, 0.01], [-0.34, 0.98]), width: 0.03 }],
    projection: { armNear: 1, forearmNear: 0.97, armFar: far.k.arm, forearmFar: far.k.fore },
    out: (p) => ({
      root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 },
      joints: { shoulderNear: lerp(-6, 88, p), elbowNear: 1.5 },
      ik: { ...FRONT_FEET, handFar: { x: hold.x, y: hold.y, bend: far.bend } },
    }),
    start: ['Start', 'Outside hand in front of the thigh, elbow soft'],
    end: ['Top', 'Arm at shoulder height, torso still'],
    backMid: { p: 0.5, caption: 'Lower slowly across the body' },
    ms: { out: 1000, hold: 300, back: 1700 },
    work: 'out',
    trace: 'cable',
    focus: { side: 'near', adjust: { side_delts: { d: 0.7 } } },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing side-on to a low cable that crosses in front of the body to the outside hand. Raise that arm out to the side with a softly bent elbow to shoulder height, pause, then lower slowly. The torso stays upright.',
    motion: MOTION.shoulderOnly,
  };
}

/* ---------- Squat and hinge ---------- */

function uprightSquat(goblet: boolean): GuideSpec {
  const knee = [13, goblet ? 126 : 128] as const;
  const [at, front] = goblet ? [0.56, 0.098] : [0.93, 0.082];
  const [startX, loadX] = goblet ? [0.085, 0.075] : [0.055, 0.045];
  const rest = trunkOf({ root: { x: 0, y: 0, pelvisDeg: 0 } });
  const load = onTrunk(rest, 'thorax', at, front);
  const arms = goblet ? heldArm(add(load, v(0, 0.036)), 0.035, [0.1, -1, 0.3]) : heldArm(load, 0.19, [1, -0.2, 0.1]);
  // The knees go forward early, so the hips don't swing back and the torso stays tall; the lean keeps the load over mid-foot.
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, through(6, 24, 35)(p), lerp(knee[0], knee[1], p));
    const pose = (lean: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { ...arms.joints, neck: -lean * 0.5 }, projection: arms.projection ?? {} });
    const lean = solve((l) => onTrunk(trunkOf(pose(l)), 'thorax', at, front).x - lerp(startX, loadX, p), -10, 70);
    return { ...pose(lean), ik: flatFeet(0, 0, 0.006) };
  };
  const anchor = { kind: 'segment', segment: 'thorax', at, front } as const;
  return {
    key: goblet ? 'dumbbell-goblet-squat' : 'barbell-front-squat',
    props: goblet ? [{ id: 'db', type: 'dumbbell', size: 'large', seen: 'upright', anchor }] : barbell('large', anchor),
    out: timedBy(move, (f) => f.root.y, 0.5),
    start: ['Start', goblet ? 'Stand tall, dumbbell against the chest' : 'Bar on the front of the shoulders, elbows high'],
    ...(goblet ? {} : { mid: { p: 0.5, label: 'Halfway', caption: 'Sit down, elbows still high' } }),
    end: ['Bottom', 'Hips just below the knees, heels down, torso tall'],
    backMid: { p: 0.5, caption: goblet ? 'Stand up, chest tall' : 'Drive up, elbows high' },
    ms: { out: goblet ? 1500 : 1600, hold: 200, back: goblet ? 1000 : 1100 },
    work: 'back',
    trace: goblet ? 'db' : 'bar',
    checks: { planted: ['footNear', 'footFar'], barProp: goblet ? 'db' : 'bar', barDriftMax: 0.03 },
    summary: goblet
      ? 'Side view, facing right, standing tall with one dumbbell held upright against the chest. Sit down with the knees over the toes until the hips are just below the knees, heels flat and torso tall, then stand up. The dumbbell stays against the chest.'
      : 'Side view, facing right, with the bar resting on the front of the shoulders and the elbows high. Sit down until the hips are just below the knees with the heels flat and the torso tall, then drive back up. The bar stays over mid-foot.',
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [['hipNear', 'kneeNear']] },
  };
}

function deadlift(): GuideSpec {
  const x = 0.056;
  const reachDown = 0.3745;
  const at = (shin: number, knee: number, lean: number): Frame => {
    const hip = hipFrom(ANKLE, shin, knee);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.25 } };
  };
  const barY = (f: Frame): number => { const S = trunkOf(f).shoulderNear; return S.y - Math.sqrt(reachDown ** 2 - (x - S.x) ** 2); };
  // On the floor: the plates touch, so the lean follows from the hip height.
  const floorLean = solve((l) => barY(at(12, 78, l)) - 0.126, 40, 85);
  const [shin, knee, lean] = [through(12, 4, 2), through(78, 28, 7), through(floorLean, 48, 2)];
  const move = timedBy((p) => at(shin(p), knee(p), lean(p)), barY, 0.85);
  return {
    key: 'barbell-deadlift',
    props: barbell('large', { kind: 'hang', x, elbowDeg: 4 }),
    out: (p) => { const f = move(p); return { ...f, ik: { ...flatFeet(0), ...bothHands({ prop: 'bar', bend: 'cw' }) } }; },
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: ['Start', 'Bar over mid-foot, back flat, arms straight'],
    mid: { p: 0.5, label: 'Knee level', caption: 'Shins vertical, bar close to the legs' },
    end: ['Top', 'Stand tall, bar at the thighs, no lean back'],
    backMid: { p: 0.5, caption: 'Hips back, bar slides down the legs' },
    ms: { startHold: 200, out: 1200, hold: 300, back: 1500 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, with a loaded bar on the floor over mid-foot, back flat and arms straight. Push the floor away so the hips and chest rise together, keep the bar close to the legs and stand tall, then lower it the same way to the floor.',
    motion: { main: [{ prop: 'bar' }], primary: ['pelvis', 'hipNear', 'kneeNear'], pairs: [] },
  };
}

function dumbbellRdl(): GuideSpec {
  const x = 0.052;
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, lerp(5, 2, p), lerp(13, 21, p));
    const lean = lerp(0, 72, p);
    const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: lerp(0, -10, p) } };
    const S = trunkOf(f).shoulderNear;
    const arm = angleOf(S, v(x, S.y - Math.sqrt(0.3728 ** 2 - (x - S.x) ** 2))) + lean - 4;
    return { ...f, joints: { ...f.joints, shoulderNear: arm, elbowNear: 8, shoulderFar: arm, elbowFar: 8 }, ik: flatFeet(0) };
  };
  return {
    key: 'dumbbell-romanian-deadlift',
    props: dumbbells('large', 'end'),
    out: timedBy(move, (f) => trunkOf(f).shoulderNear.y, 0.75),
    start: ['Start', 'Stand tall, dumbbells at the front of the thighs'],
    end: ['Bottom', 'Back flat, dumbbells just below the knees'],
    backMid: { p: 0.5, caption: 'Drive the hips forward to stand' },
    ms: { out: 1600, hold: 200, back: 1200 },
    work: 'back',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing tall with a dumbbell in each hand at the front of the thighs. Push the hips back with softly bent knees and a flat back until the dumbbells are just below the knees, then drive the hips forward to stand.',
    motion: { main: [{ point: 'gripNear' }], primary: ['pelvis', 'hipNear'], pairs: [] },
  };
}

function barbellHipThrust(): GuideSpec {
  const edge = v(0, 0.24);
  const g = hipThrust(edge, -52, (hip) => dist(hip, v(-0.32, 0.24)) - 0.549);
  return {
    key: 'barbell-hip-thrust',
    props: [
      { id: 'bench', type: 'cushion', x: -0.16, y: 0.24, length: 0.18, angleDeg: 0 },
      { id: 'benchLeg', type: 'frame', points: pts([-0.07, 0.19], [-0.07, 0.008]) },
      { id: 'benchFoot', type: 'frame', points: pts([-0.14, 0.008], [0, 0.008]) },
      ...barbell('large', { kind: 'segment', segment: 'pelvis', at: 0.15, front: 0.08 }),
    ],
    out: (p) => { const f = g.move(p); return { ...f, ik: { ...f.ik, ...bothHands({ prop: 'bar', bend: 'cw' }) } }; },
    start: ['Bottom', 'Upper back on the bench, bar in the hip crease'],
    end: ['Top', 'Shoulders, hips and knees level, shins vertical'],
    backMid: { p: 0.5, caption: 'Lower the hips under control' },
    ms: { out: 900, hold: 500, back: 1400 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', planted: ['footNear', 'footFar'], rests: [{ part: 'trunk', on: 'bench' }], romProfile: 'adult-inclined' },
    summary: 'Side view, upper back on the edge of a bench on the left, knees bent, feet flat and a barbell in the hip crease. Drive the hips up until the shoulders, hips and knees are level and the shins are vertical, squeeze, then lower under control.',
    motion: { main: [{ prop: 'bar' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

/* ---------- Leg machines ---------- */

function hackSquat(): GuideSpec {
  const lean = -45;
  const down = scale(fromUp(lean), -1);
  const front = frontOf(lean);
  // The foot plate: the sole's line, a little in front of the back pad's line.
  const contact = v(0.36, 0.17);
  const plateDeg = 38;
  const sole = v(Math.cos((plateDeg * Math.PI) / 180), Math.sin((plateDeg * Math.PI) / 180));
  const ankle = add(contact, scale(v(-sole.y, sole.x), R.foot.ankleHeight));
  const line = add(ankle, scale(front, -0.1));
  const hipAt = (knee: number): Vec => {
    const d = Math.sqrt(R.thigh ** 2 + R.shank ** 2 + 2 * R.thigh * R.shank * Math.cos((knee * Math.PI) / 180));
    return add(line, scale(down, -solve((s) => dist(add(line, scale(down, -s)), ankle) - d, 0, LEG)));
  };
  const top = hipAt(12);
  const pad = add(add(top, scale(fromUp(lean), 0.5)), scale(front, -0.068));
  const foot = { x: r4(contact.x), y: r4(contact.y), soleDeg: -plateDeg, planted: true };
  const rail = [add(add(line, scale(down, 0.02)), scale(front, -0.135)), add(add(top, scale(fromUp(lean), 0.6)), scale(front, -0.135))] as const;
  const t0 = trunkOf({ root: { x: top.x, y: top.y, pelvisDeg: lean } });
  const shoulderPad = add(add(t0.shoulderNear, scale(fromUp(lean), 0.036)), scale(front, 0.09));
  return {
    key: 'machine-hack-squat',
    props: [
      { id: 'rail', type: 'frame', points: pts([rail[0].x, rail[0].y], [rail[1].x, rail[1].y]), width: 0.02 },
      { id: 'legA', type: 'frame', points: pts([rail[1].x + 0.03, rail[1].y - 0.03], [rail[1].x + 0.03, 0.008], [contact.x + 0.1, 0.008]) },
      { id: 'legB', type: 'frame', points: pts([contact.x + 0.05, 0.008], [contact.x + 0.05, contact.y + 0.02]) },
      { id: 'plate', type: 'cushion', x: r4(contact.x - sole.x * 0.07), y: r4(contact.y - sole.y * 0.07), length: 0.25, angleDeg: plateDeg, thickness: 0.02 },
      { id: 'back', type: 'cushion', x: r4(pad.x), y: r4(pad.y), length: 0.55, angleDeg: -90 - lean, ridesFrom: [r4(top.x), r4(top.y)] },
      { id: 'shoulderPad', type: 'cushion', x: r4(shoulderPad.x), y: r4(shoulderPad.y), length: 0.12, angleDeg: -135, thickness: 0.035, layer: 'front', solid: false, ridesFrom: [r4(top.x), r4(top.y)] },
    ],
    out: timedBy((p) => {
      const hip = hipAt(lerp(12, 103, p));
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: 6 } };
      const t = trunkOf(f);
      const H = add(add(t.shoulderNear, scale(fromUp(lean), 0.05)), scale(front, 0.1));
      const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.13, [0.7, -0.7, 0.2]);
      return { ...f, ik: { footNear: foot, footFar: foot, ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    }, (f) => f.root.y, 0.85),
    samples: EVEN,
    start: ['Top', 'Back flat on the pad, legs almost straight'],
    end: ['Bottom', 'Knees just past 90°, heels flat, hips on the pad'],
    backMid: { p: 0.5, caption: 'Push the plate away, heels down' },
    ms: { out: 1700, hold: 200, back: 1100 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }] },
    summary: 'Side view, leaning back on the angled sled of a hack squat machine with the shoulders under the pads and the feet flat on the plate. Lower the sled along its rails until the knees are just past 90 degrees, then push back up. The back and hips stay on the pad.',
    motion: { main: [{ point: 'hip' }], primary: ['kneeNear', 'hipNear'], pairs: [['hipNear', 'kneeNear']] },
  };
}

function seatedLegCurl(): GuideSpec {
  const b = bodyOf(v(0, 0.42), -12, 4);
  const thigh = 91;
  const knee = add(b.hip, scale(fromDown(thigh), R.thigh));
  const hipJoint = thigh + b.lean;
  return {
    key: 'machine-seated-leg-curl',
    props: [
      ...seat(-0.06, 0.23, 0.42 - SIT),
      ...backRest(b.hip, b.lean, 0.02, 0.4),
      { id: 'post', type: 'frame', points: pts([knee.x, knee.y], [knee.x + 0.12, 0.2], [knee.x + 0.12, 0.008], [-0.1, 0.008]) },
      { id: 'thighPad', type: 'pad', x: r4(knee.x - 0.05), y: r4(knee.y + 0.066), w: 0.07, h: 0.045, front: true },
      { id: 'padArm', type: 'frame', points: pts([knee.x, knee.y], [knee.x + 0.02, knee.y + 0.066], [knee.x - 0.05, knee.y + 0.066]), width: 0.012 },
      lever(knee, { end: { kind: 'limb', segment: 'shankNear', at: 0.88, front: -0.048 }, tip: 'roller', tipR: 0.03 }),
    ],
    out: (p) => ({
      root: { x: b.hip.x, y: b.hip.y, pelvisDeg: b.lean },
      joints: { neck: b.neck, hipNear: hipJoint, kneeNear: lerp(8, 105, p), ankleNear: 5, hipFar: hipJoint, kneeFar: lerp(8, 105, p), ankleFar: 5 },
      ik: bothHands({ x: 0.06, y: 0.42, bend: 'cw' }),
    }),
    start: ['Start', 'Legs almost straight, roller above the heels'],
    end: ['Curl', 'Knees past 90°, heels under the seat'],
    backMid: { p: 0.5, caption: 'Return slowly, thighs under the pad' },
    ms: { out: 1000, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: [], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }, { part: 'legNear', on: 'seat' }] },
    summary: 'Side view, seated in a leg curl machine with the back on the pad, a pad over the thighs and a roller under the lower calves. Curl the heels down and back under the seat until the knees pass 90 degrees, pause, then return slowly.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['kneeNear'], pairs: [] },
  };
}

/** On top of the shoulders, along the thorax. */
const PAD_AT = R.shoulderAt + 0.032 / R.thorax;
function standingCalfMachine(): GuideSpec {
  const block = 0.075;
  const raise = calfRaise({ ball: v(0, block), sole: [-13, 33], barX: -0.032, knee: 8 });
  const move = timedBy(raise, (f) => f.root.y);
  const padAt = (p: number): Vec => onTrunk(trunkOf(move(p)), 'thorax', PAD_AT, 0);
  const mid = mix(padAt(0), padAt(1), 0.5);
  const pivot = v(mid.x - 0.42, mid.y);
  return {
    key: 'machine-standing-calf-raise',
    props: [
      { id: 'mast', type: 'frame', points: pts([pivot.x, 0.01], [pivot.x, pivot.y]), width: 0.028 },
      { id: 'mastFoot', type: 'frame', points: pts([pivot.x - 0.08, 0.008], [0.1, 0.008]) },
      { id: 'block', type: 'block', x: -0.03, y: 0, w: 0.2, h: block },
      lever(pivot, { end: { kind: 'segment', segment: 'thorax', at: PAD_AT, front: 0 }, tip: 'roller', tipR: 0.022, layer: 'front' }),
    ],
    out: (p) => {
      const f = move(p);
      const t = trunkOf(f);
      const H = add(t.shoulderNear, v(0.06, 0.04));
      const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.13, [0.5, -1, 0.2]);
      return { ...f, ik: { ...f.ik, ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    },
    start: ['Stretch', 'Balls of the feet on the step, heels low'],
    end: ['Top', 'Heels as high as they go, knees unchanged'],
    backMid: { p: 0.5, caption: 'Lower slowly to the stretch' },
    ms: { startHold: 200, out: 900, hold: 500, back: 1600 },
    work: 'out',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar'] },
    summary: 'Side view, standing under the shoulder pads of a calf machine with the balls of the feet on the edge of a step. Let the heels sink below the step, then rise as high as possible, pause and lower slowly. The knees stay almost straight.',
    motion: { main: [{ point: 'hip' }], primary: ['ankleNear'], pairs: [] },
  };
}

function seatedCalfMachine(): GuideSpec {
  const plateY = 0.09;
  const ball = v(0.3, plateY);
  const hip = v(0, 0.36);
  const at = (p: number): { footNear: NonNullable<Ik['footNear']>; knee: Vec } => {
    const sole = lerp(-14, 30, p);
    const ankle = ankleOnBall(ball, sole);
    const d = dist(ankle, hip);
    const a = Math.acos((R.thigh ** 2 + d * d - R.shank ** 2) / (2 * R.thigh * d));
    const base = Math.atan2(ankle.y - hip.y, ankle.x - hip.x);
    return { footNear: { x: ball.x, y: ball.y, soleDeg: sole, pivot: 'ball', planted: true }, knee: add(hip, v(R.thigh * Math.cos(base + a), R.thigh * Math.sin(base + a))) };
  };
  const padAt = (p: number): Vec => { const u = scale(sub(at(p).knee, hip), 1 / R.thigh); return add(add(hip, scale(u, R.thigh * 0.82)), scale(v(-u.y, u.x), 0.062)); };
  // The arm swings on a pivot beyond the knees, in line with the hip and the pad, so the pad follows the thighs.
  const m = mix(padAt(0), padAt(1), 0.5);
  const chord = sub(padAt(1), padAt(0));
  const pivot = add(m, scale(v(chord.y, -chord.x), 0.32 / Math.hypot(chord.x, chord.y)));
  return {
    key: 'machine-seated-calf-raise',
    props: [
      ...seat(-0.12, 0.24, hip.y - SIT),
      { id: 'mast', type: 'frame', points: pts([pivot.x, 0.01], [pivot.x, pivot.y]), width: 0.024 },
      { id: 'mastFoot', type: 'frame', points: pts([0, 0.008], [pivot.x + 0.06, 0.008]) },
      { id: 'block', type: 'block', x: r4(ball.x - 0.03), y: 0, w: 0.15, h: plateY },
      lever(pivot, { end: { kind: 'limb', segment: 'thighNear', at: 0.82, front: 0.062 }, tip: 'roller', tipR: 0.028, plates: 'medium', platesAt: 0.45, layer: 'front' }),
    ],
    out: timedBy((p) => {
      const { footNear } = at(p);
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: 0 } };
      const S = trunkOf(f).shoulderNear;
      const H = add(padAt(p), v(-0.02, 0.046));
      const a = arm3(S, H, SHOULDER_Z, 0.09, [-0.6, -1, 0.3]);
      return { ...f, ik: { footNear, footFar: footNear, ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    }, (f) => ankleOnBall(ball, f.ik?.footNear?.soleDeg ?? 0).y, 0.6),
    start: ['Stretch', 'Heels below the plate, pad on the thighs'],
    end: ['Top', 'Heels as high as they go, torso still'],
    backMid: { p: 0.5, caption: 'Lower slowly to the stretch' },
    ms: { startHold: 200, out: 900, hold: 500, back: 1600 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar', 'legNear', 'legFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated in a calf raise machine with the pad on the lower thighs and the balls of the feet on the plate. Let the heels sink below the plate, then raise them as high as they go, pause and lower slowly. The torso stays still.',
    motion: { main: [{ point: 'kneeNear' }], primary: ['ankleNear'], pairs: [] },
  };
}

/* ---------- Plank ---------- */

function plank(): GuideSpec {
  // The forearms stay flat; the upper arms tilt a little as the body rocks forward into the hold.
  const elbow = v(0, 0.022);
  const REST_TILT = 9;
  const shoulderAt = (tilt: number): Vec => add(elbow, scale(fromUp(-tilt), UPPER));
  const hipOf = (lean: number, tilt: number): Vec => sub(shoulderAt(tilt), trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear);
  const sole = 72;
  const straight = LEG * 0.997;
  // Held: the ankle is on the body's line, so head, hips and heels are straight.
  const ankleY = ankleOnBall(v(0, 0), sole).y;
  const holdLean = solve((l) => shoulderAt(0).y - (HIP_TO_SHOULDER + straight) * Math.cos((l * Math.PI) / 180) - ankleY, 60, 90);
  const ankle = add(hipOf(holdLean, 0), scale(fromUp(holdLean), -straight));
  const ballX = ankle.x - ankleOnBall(v(0, 0), sole).x;
  const at = (tip: number): Vec => ankleOnBall(v(ballX, 0), tip);
  // Set up: knees on the floor; the hip is where the thigh and the trunk then meet.
  const a0 = at(82);
  const kneeY = 0.036;
  const k0 = v(a0.x + Math.sqrt(R.shank ** 2 - (a0.y - kneeY) ** 2), kneeY);
  const downLean = solve((l) => dist(hipOf(l, REST_TILT), k0) - R.thigh, 55, 100);
  const h0 = hipOf(downLean, REST_TILT);
  const flex = (h: Vec, a: Vec): number => (Math.acos((dist(h, a) ** 2 - R.thigh ** 2 - R.shank ** 2) / (2 * R.thigh * R.shank)) * 180) / Math.PI;
  const setUp = flex(h0, a0);
  const kneeEnd = flex(hipOf(holdLean, 0), ankle);
  const poseAt = (p: number): { lean: number; tilt: number; hip: Vec; sole: number } => {
    const [lean, tilt] = [lerp(downLean, holdLean, p), lerp(REST_TILT, 0, p)];
    const hip = hipOf(lean, tilt);
    const knee = (lerp(setUp, kneeEnd, p) * Math.PI) / 180;
    const d = Math.sqrt(R.thigh ** 2 + R.shank ** 2 + 2 * R.thigh * R.shank * Math.cos(knee));
    return { lean, tilt, hip, sole: solve((x) => dist(hip, at(x)) - d, 40, 110) };
  };
  return {
    key: 'bodyweight-plank',
    facing: 'right',
    props: mat(-0.85, 1.15),
    out: (p) => {
      const { lean, tilt, hip, sole: tip } = poseAt(p);
      const foot = { x: ballX, y: 0, soleDeg: tip, pivot: 'ball' as const, planted: true };
      return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -4, shoulderNear: lean + tilt, elbowNear: 90 - tilt, shoulderFar: lean + tilt, elbowFar: 90 - tilt }, ik: { footNear: foot, footFar: foot } };
    },
    samples: EVEN,
    start: ['Set up', 'On the forearms, knees down, toes tucked'],
    end: ['Hold', 'One straight line from head to heels'],
    backMid: { p: 0.5, caption: 'Lower the knees to rest' },
    ms: { startHold: 200, out: 900, hold: 3200, back: 900 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, on the forearms with the elbows under the shoulders, head on the right. Lift the knees so the head, shoulders, hips and heels make one straight line, hold still, then lower the knees to rest.',
    motion: { main: [{ point: 'hip' }], primary: ['kneeNear'], pairs: [] },
  };
}

/* ---------- Push-up and pull-ups ---------- */

function pushUpFloor(): GuideSpec {
  const g = pushUp({ ball: v(0, 0), handY: 0, angle: [null, 7], gripZ: 0.17 });
  return {
    key: 'bodyweight-push-up',
    props: mat(-0.1, 1.15),
    out: g.move,
    start: ['Top', 'Straight arms, head, hips and heels in one line'],
    end: ['Bottom', 'Chest just above the floor, body in one line'],
    backMid: { p: 0.5, caption: 'Push the floor away, body as one piece' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, head on the right, hands under the shoulders and the body in a straight line to the feet. Lower the chest to just above the floor with the elbows pointing back and out, then push back up to straight arms as one piece.',
    motion: { main: [{ point: 'shoulderNear' }], primary: ['elbowNear'], pairs: [] },
  };
}

function pullUp(): GuideSpec {
  const H = v(0.19, 1.3);
  const base = trunkOf({ root: { x: 0, y: 0, pelvisDeg: 0 } }, 'front').shoulderNear;
  return {
    key: 'bodyweight-pull-up',
    view: 'front',
    seenFrom: 'back',
    props: [
      { id: 'posts', type: 'frame', points: pts([-0.42, 0.01], [-0.42, H.y], [0.42, H.y], [0.42, 0.01]), width: 0.024 },
      { id: 'bar', type: 'barbell', plates: 'none', anchor: { kind: 'fixed', x: 0, y: H.y }, gripHalfWidth: H.x },
    ],
    out: (p) => {
      const S = v(base.x, lerp(H.y - 0.364, H.y - 0.055, p));
      const a = arm3(S, H, 0, 0.02 + 0.05 * p, [1, -1.2, 0.2]);
      return {
        root: { x: 0, y: S.y - base.y, pelvisDeg: 0 },
        joints: { hipNear: 2, hipFar: 2, kneeNear: 0, kneeFar: 0 },
        ik: bothHands({ prop: 'bar', bend: a.bend }),
        projection: bothArms(a),
      };
    },
    start: ['Hang', 'Straight arms, hands just wider than the shoulders'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows drive down and out' },
    end: ['Top', 'Chin over the bar, elbows beside the ribs'],
    backMid: { p: 0.5, caption: 'Lower all the way to straight arms' },
    ms: { out: 1200, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Back view, hanging from a bar with straight arms and the hands just wider than the shoulders. Drive the elbows down until the chin is over the bar, pause, then lower all the way to straight arms. The body stays still.',
    motion: { ...MOTION.body, allowance: { limits: { reversalPoint: 0.045, ikAccel: 2.15 }, why: 'fixed hands: the elbow swings out and down, then in to the ribs as the body rises (brief path)' } },
  };
}

function chinUp(): GuideSpec {
  const H = v(0.05, 1.3);
  return {
    key: 'bodyweight-chin-up',
    props: [
      { id: 'post', type: 'frame', points: pts([-0.34, 0.01], [-0.34, H.y], [H.x, H.y]), width: 0.024 },
      { id: 'foot', type: 'frame', points: pts([-0.48, 0.008], [-0.12, 0.008]) },
      { id: 'bar', type: 'barbell', plates: 'none', anchor: { kind: 'fixed', x: H.x, y: H.y } },
    ],
    out: (p) => {
      const lean = lerp(-2, -10, p);
      const S = mix(v(H.x - 0.015, H.y - 0.37), v(H.x - 0.125, H.y - 0.05), p);
      const hip = sub(S, trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear);
      const a = arm3(S, H, SHOULDER_Z, 0.12, [0.35, -1, 0.05]);
      return {
        root: { x: hip.x, y: hip.y, pelvisDeg: lean },
        joints: { neck: lerp(-6, -2, p), hipNear: 6, kneeNear: 20, ankleNear: -25, hipFar: 3, kneeFar: 22, ankleFar: -25 },
        ik: bothHands({ prop: 'bar', bend: a.bend }),
        projection: bothArms(a),
      };
    },
    start: ['Hang', 'Straight arms, palms towards you'],
    end: ['Top', 'Chin over the bar, elbows in front of the ribs'],
    backMid: { p: 0.5, caption: 'Lower all the way to straight arms' },
    ms: { out: 1200, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view, facing right, hanging from a bar with straight arms and the palms towards the body. Drive the elbows down in front of the ribs until the chin is over the bar, pause, then lower all the way to straight arms. The legs stay still.',
    motion: { ...MOTION.body, allowance: { limits: { reversalPoint: 0.083, ikAccel: 2.05 }, why: 'fixed hands: the elbow travels forward, then back down to the ribs as the body rises (brief path)' } },
  };
}

export const BATCH_02: readonly (() => GuideSpec)[] = [
  closeGripBench, dumbbellBench, () => inclineBench(false), () => inclineBench(true), chestPress, machineShoulder, seatedDumbbellPress,
  bentOverRow, seatedRow, () => curl('barbell'), () => curl('ez'), () => curl('dumbbell'), () => curl('hammer'),
  ropePushdown, ezSkullCrusher, dip, lateralRaise, cableLateralRaise,
  () => uprightSquat(false), () => uprightSquat(true), deadlift, dumbbellRdl, barbellHipThrust,
  hackSquat, () => legExtension(true), () => lyingLegCurl(true), seatedLegCurl, standingCalfMachine, seatedCalfMachine, plank,
  pushUpFloor, pullUp, chinUp,
];
