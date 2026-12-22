/** Batch 01: one spec per exercise, on the family templates. Numbers follow each entry's guide brief. */
import { add, fromDown, scale, v } from '../../src/figure/math.ts';
import { arm3, BACK_DEPTH, bothArms, bothHands, flatFeet, FORE, frontOf, lerp, mix, onTrunk, polar, r4, SHOULDER_Z, solve, timedBy, trunkOf, UPPER, R, type Frame, type GuideSpec } from './kit.ts';
import { backRest, barbell, dumbbells, flatBench, mat, pts, rack, seat, smithFrame } from './equipment.ts';
import { bridge, calfRaise, elbowHinge, handPath, hinge, MOTION, pushUp, reach, reachOnLine, squat } from './families.ts';
import { bodyOf, SEATED, SIT, STANDING, SUPINE_NECK, trunk } from './common.ts';

/* ---------- Horizontal press ---------- */

function declineBench(): GuideSpec {
  const tilt = 20;
  const b = bodyOf(v(0.1, 0.45), -90 - tilt);
  const t = trunk(b);
  const S = t.shoulderNear;
  const top = reach(S, 180, 0.2, 0.98);
  const touch = onTrunk(t, 'thorax', 0.12, 0.09);
  const behind = scale(frontOf(b.lean), -BACK_DEPTH);
  const headEnd = add(polar(b.hip, 0.47, 180 + tilt), behind);
  // Thighs lie along the pad, shins hang over its end behind the ankle roller.
  const knee = polar(b.hip, R.thigh, 17);
  const ankle = polar(knee, R.shank, -62);
  const roller = add(polar(knee, R.shank * 0.86, -62), polar(v(0, 0), 0.046, 28));
  return {
    key: 'barbell-decline-bench-press',
    props: [
      { id: 'upright', type: 'frame', points: pts([S.x - 0.09, 0.01], [S.x - 0.09, 0.64]), faint: true },
      { id: 'bench', type: 'cushion', x: r4(headEnd.x), y: r4(headEnd.y), length: 0.66, angleDeg: tilt },
      { id: 'legA', type: 'frame', points: pts([-0.2, 0.22], [-0.2, 0.008], [0.42, 0.008], [0.33, 0.4]) },
      { id: 'legB', type: 'frame', points: pts([0.33, 0.4], [ankle.x + 0.02, 0.25], [roller.x, roller.y]) },
      { id: 'anklePad', type: 'pad', x: r4(roller.x), y: r4(roller.y), w: 0.056, h: 0.056, front: true },
      ...barbell('large'),
    ],
    out: handPath({ body: b, legs: {}, legJoints: { hipNear: -3, kneeNear: 79, hipFar: -3, kneeFar: 79 }, hand: (p) => add(mix(top, touch, p), v(-0.012 * Math.sin(Math.PI * p), 0)), gripZ: 0.2, toward: (p) => [lerp(0.55, 0.08, p), -1, 0.35], prop: 'bar' }),
    start: ['Start', 'Legs hooked, arms straight, bar over the shoulders'],
    end: ['Bottom', 'Touch the lower chest, forearms vertical'],
    backMid: { p: 0.5, caption: 'Press up and slightly back over the shoulders' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    trace: 'bar',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { barProp: 'bar', barDriftMax: 0.12, planted: [], besideProps: ['armNear', 'armFar', 'legNear', 'legFar'], rests: [{ part: 'trunk', on: 'bench' }], romProfile: 'adult-inclined' },
    summary: 'Side view, lying head-down on a decline bench with the head on the left and the legs hooked under the pads. Lower the bar from over the shoulders to a light touch on the lower chest with the forearms vertical, then press it up and slightly back over the shoulders.',
    motion: MOTION.press,
  };
}

function floorPress(): GuideSpec {
  const b = bodyOf(v(0.1, 0.068), -90, SUPINE_NECK);
  const S = trunk(b).shoulderNear;
  const legs = flatFeet(0.45);
  // Upper arms swing from vertical to resting on the floor, 45° out from the body; forearms stay upright.
  const rest = (Math.acos((0.026 - S.y) / UPPER) * 180) / Math.PI;
  const out = (p: number): Frame => {
    const a = (lerp(9, rest, p) * Math.PI) / 180;
    const E = add(S, v(UPPER * Math.sin(a) * Math.SQRT1_2, UPPER * Math.cos(a)));
    const H = add(E, v(0, FORE));
    const arm = Math.hypot(E.x - S.x, E.y - S.y) / UPPER;
    return {
      root: { x: b.hip.x, y: b.hip.y, pelvisDeg: b.lean },
      joints: { neck: b.neck },
      ik: { ...legs, ...bothHands({ x: H.x, y: H.y, bend: 'cw' }) },
      projection: { armNear: arm, armFar: arm, forearmNear: 1, forearmFar: 1 },
    };
  };
  return {
    key: 'dumbbell-floor-press',
    props: [...mat(-0.45, 1.05), ...dumbbells('large', 'end')],
    out,
    start: ['Top', 'Arms straight, dumbbells over the chest'],
    end: ['Bottom', 'Upper arms rest on the floor, forearms vertical'],
    backMid: { p: 0.5, caption: 'Pause, then press back up' },
    ms: { out: 1500, hold: 500, back: 1000 },
    work: 'back',
    trace: 'dbNear',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'trunk', on: 'floor' }, { part: 'head', on: 'floor' }, { part: 'armNear', on: 'floor', during: [0.5, 0.66] }] },
    summary: 'Side view, lying on the floor with the head on the left, knees bent and feet flat. Lower both dumbbells from straight arms until the upper arms rest on the floor with the forearms vertical, pause, then press back up.',
    motion: MOTION.pressGrip,
  };
}

function smithIncline(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -55);
  const t = trunk(b);
  const touch = onTrunk(t, 'thorax', 0.62, 0.091);
  const top = reachOnLine(t.shoulderNear, touch.x, 0.2, 1);
  return {
    key: 'smith-machine-incline-press',
    props: [...smithFrame(touch.x, 1.02, touch.y - 0.026), ...seat(-0.05, 0.25, 0.3 - SIT), ...backRest(b.hip, b.lean, 0.0, 0.5), ...barbell('large')],
    out: handPath({ body: b, legs: SEATED, hand: (p) => mix(top, touch, p), gripZ: 0.2, toward: (p) => [lerp(0.35, 0.08, p), -1, 0.35], prop: 'bar' }),
    start: ['Lockout', 'Arms straight, bar above the upper chest'],
    end: ['Bottom', 'Touch the upper chest, just above the stops'],
    backMid: { p: 0.5, caption: 'Press straight up on the rails' },
    ms: { out: 1800, hold: 200, back: 1000 },
    work: 'back',
    trace: 'bar',
    focus: { adjust: { upper_chest: { s: [0.55, 0.95], d: 0.7 } } },
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view on an incline bench inside a Smith machine, feet flat. Lower the bar straight down its rails to the upper chest, just above the safety stops, then press it straight up to straight arms. Hips and back stay on the bench.',
    motion: MOTION.press,
  };
}

function plateLoadedChestPress(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -5);
  const t = trunk(b);
  const S = t.shoulderNear;
  const zOf = (p: number): number => lerp(0.21, 0.15, p);
  const start = onTrunk(t, 'thorax', 0.45, 0.085);
  const pivot = v(start.x - 0.02, start.y + 0.6);
  const radius = Math.hypot(start.x - pivot.x, start.y - pivot.y);
  const a0 = (Math.atan2(start.y - pivot.y, start.x - pivot.x) * 180) / Math.PI;
  const a1 = solve((a) => Math.hypot(polar(pivot, radius, a).x - S.x, polar(pivot, radius, a).y - S.y, zOf(1) - SHOULDER_Z) - 0.372, a0, a0 + 40);
  return {
    key: 'machine-plate-loaded-chest-press',
    props: [
      ...seat(-0.07, 0.27, 0.3 - SIT),
      ...backRest(b.hip, b.lean, 0.02, 0.47),
      { id: 'mast', type: 'frame', points: pts([-0.2, 0.01], [-0.2, pivot.y], [pivot.x, pivot.y]) },
      { id: 'arm', type: 'lever', pivotX: r4(pivot.x), pivotY: r4(pivot.y), end: { kind: 'hand', hand: 'near' }, tip: 'handle', plates: 'medium', platesAt: 0.36 },
    ],
    out: handPath({ body: b, legs: SEATED, hand: (p) => polar(pivot, radius, lerp(a0, a1, p)), gripZ: zOf, toward: [-0.45, -0.45, 0.9], prop: null }),
    start: ['Stretch', 'Handles level with mid-chest, elbows back'],
    end: ['Press', 'Arms nearly straight, shoulder blades on the pad'],
    backMid: { p: 0.5, caption: 'Let the handles come back slowly' },
    ms: { out: 1000, hold: 200, back: 1600 },
    work: 'out',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated against the back pad of a plate-loaded chest press, feet flat. Press the handles forward from mid-chest until the arms are nearly straight, then let them back slowly to a chest stretch. The back stays on the pad.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Vertical press ---------- */

function smithShoulder(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -5);
  const t = trunk(b);
  const x = t.head.x + 0.056 + 0.019 + 0.01;
  const low = v(x, t.head.y - 0.063);
  const top = reachOnLine(t.shoulderNear, x, 0.2, 1);
  return {
    key: 'smith-machine-shoulder-press',
    props: [...smithFrame(x, 1.12, low.y - 0.04), ...seat(-0.07, 0.27, 0.3 - SIT), ...backRest(b.hip, b.lean, 0.02, 0.36), ...barbell('medium')],
    out: handPath({ body: b, legs: SEATED, hand: (p) => mix(low, top, p), gripZ: 0.2, toward: [0.25, -1, 0.3], prop: 'bar' }),
    start: ['Bottom', 'Bar at chin height in front of the face'],
    end: ['Lockout', 'Arms straight overhead, back on the pad'],
    backMid: { p: 0.5, caption: 'Lower in front of the face to chin height' },
    ms: { out: 1000, hold: 200, back: 1500 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated upright with back support in a Smith machine. Press the bar from chin height in front of the face straight up the rails until the arms are straight, then lower it the same way. The back stays on the pad.',
    motion: MOTION.press,
  };
}

/* ---------- Pull ---------- */

function sealRow(): GuideSpec {
  const padY = 0.47;
  const b = bodyOf(v(0, padY + 0.069), 90, -8);
  const S = trunk(b).shoulderNear;
  const hang = reach(S, 0, 0.16);
  const top = v(S.x - 0.075, padY - 0.05 - 0.022);
  return {
    key: 'barbell-seal-row',
    props: [
      { id: 'bench', type: 'cushion', x: -0.4, y: padY, length: 0.69, angleDeg: 0 },
      { id: 'legA', type: 'frame', points: pts([-0.32, padY - 0.05], [-0.32, 0.008], [-0.4, 0.008], [-0.24, 0.008]) },
      { id: 'legB', type: 'frame', points: pts([0.1, padY - 0.05], [0.1, 0.008], [0.02, 0.008], [0.18, 0.008]) },
      ...barbell('medium'),
    ],
    out: handPath({ body: b, legs: {}, legJoints: { hipNear: 0, kneeNear: 2, ankleNear: -45, hipFar: 0, kneeFar: 2, ankleFar: -45 }, hand: (p) => mix(hang, top, p), gripZ: 0.16, toward: [-0.4, 1, 0.5], prop: 'bar' }),
    start: ['Bottom', 'Arms straight, plates clear of the floor'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows lead up beside the body' },
    end: ['Top', 'Bar to the underside of the bench'],
    backMid: { p: 0.5, caption: 'Lower to straight arms, chest on the pad' },
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.08, planted: [], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'bench' }] },
    summary: 'Side view, lying face down on a tall flat bench with the arms hanging straight. Pull the bar up to the underside of the bench, elbows leading past the body, hold briefly, then lower to straight arms. The chest stays on the bench.',
    motion: MOTION.press,
  };
}

function neutralPullUp(): GuideSpec {
  const H = v(0.05, 1.3);
  const out = (p: number): Frame => {
    const S = mix(v(H.x - 0.01, H.y - 0.372), v(H.x - 0.125, H.y - 0.05), p);
    const lean = lerp(-2, -12, p);
    const at = trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear;
    const hip = add(S, scale(at, -1));
    const a = arm3(S, H, SHOULDER_Z, 0.13, [0.35, -1, 0.1]);
    const legs = { hip: 8, knee: 14, ankle: -25 };
    return {
      root: { x: hip.x, y: hip.y, pelvisDeg: lean },
      joints: { neck: lerp(-8, -2, p), hipNear: legs.hip, kneeNear: legs.knee, ankleNear: legs.ankle, hipFar: legs.hip - 3, kneeFar: legs.knee + 2, ankleFar: legs.ankle },
      ik: bothHands({ x: H.x, y: H.y, bend: a.bend }),
      projection: bothArms(a),
    };
  };
  return {
    key: 'bodyweight-neutral-grip-pull-up',
    props: [
      { id: 'post', type: 'frame', points: pts([-0.34, 0.01], [-0.34, 1.5], [0.22, 1.5]), width: 0.024 },
      { id: 'foot', type: 'frame', points: pts([-0.48, 0.008], [-0.12, 0.008]) },
      { id: 'stubs', type: 'frame', points: pts([H.x - 0.1, 1.5], [H.x - 0.1, H.y], [H.x + 0.1, H.y], [H.x + 0.1, 1.5]) },
      { id: 'handle', type: 'frame', points: pts([H.x - 0.1, H.y], [H.x + 0.1, H.y]), paint: 'implement', width: 0.014, layer: 'front' },
    ],
    out,
    start: ['Hang', 'Straight arms, palms facing each other, legs still'],
    end: ['Top', 'Chin above the handles, elbows down by the ribs'],
    backMid: { p: 0.5, caption: 'Lower all the way to straight arms' },
    ms: { out: 1200, hold: 300, back: 2000 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view, hanging from parallel handles with the palms facing each other. Drive the elbows down to the ribs until the chin is above the handles, pause, then lower to straight arms. The legs stay together and still.',
    motion: {
      ...MOTION.body,
      allowance: { limits: { reversalPoint: 0.09, ikAccel: 2.2 }, why: 'neutral grip: the elbow travels forward, then back down to the ribs, as the body rises (brief path)' },
    },
  };
}

/* ---------- Curl ---------- */

function preacher(): GuideSpec {
  const b = bodyOf(v(0, 0.36), 8, -4);
  const S = trunk(b).shoulderNear;
  const slope = 46;
  const along = fromDown(slope);
  const padTop = add(add(S, scale(along, 0.1)), scale(v(along.y, -along.x), 0.03));
  return {
    key: 'ez-bar-preacher-curl',
    props: [
      ...seat(-0.11, 0.17, 0.36 - SIT),
      { id: 'armPad', type: 'cushion', x: r4(padTop.x), y: r4(padTop.y), length: 0.24, angleDeg: slope - 90 },
      { id: 'padPost', type: 'frame', points: pts([padTop.x + 0.07, padTop.y - 0.13], [padTop.x + 0.07, 0.008], [padTop.x + 0.2, 0.008]) },
      { id: 'padFoot', type: 'frame', points: pts([0.02, 0.008], [padTop.x + 0.07, 0.008]) },
      ...barbell('small', { kind: 'hand', hand: 'near' }, { bar: 'ez' }),
    ],
    out: elbowHinge({ body: b, legs: flatFeet(0.2), shoulder: [slope + 8, slope + 8], elbow: [15, 122] }),
    start: ['Bottom', 'Arms nearly straight along the pad'],
    end: ['Top', 'Forearms about vertical, upper arms on the pad'],
    backMid: { p: 0.5, caption: 'Lower slowly, wrists straight' },
    ms: { out: 1000, hold: 300, back: 2000 },
    work: 'out',
    trace: 'bar',
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'armNear', on: 'armPad' }, { part: 'trunk', on: 'seat' }], besideProps: ['armFar'] },
    summary: 'Side view, seated at a preacher bench with the upper arms along the sloped pad. Curl the EZ bar until the forearms are about vertical, pause, then lower slowly until the arms are nearly straight. The upper arms stay on the pad.',
    motion: MOTION.elbowOnly,
  };
}

function bayesian(): GuideSpec {
  const b = bodyOf(v(0.0, 0.5), 10, -6);
  return {
    key: 'cable-bayesian-curl',
    props: [{ id: 'cable', type: 'cable_stack', x: -0.62, pulleyY: 0.14, hand: 'near', handle: 'stirrup', restLength: 0.45, cableFront: true }, { id: 'mast', type: 'frame', points: pts([-0.62, 0.01], [-0.62, 1.02]), width: 0.03 }],
    out: elbowHinge({ body: b, legs: { footNear: { x: -0.13, y: 0, planted: true }, footFar: { x: 0.12, y: 0, planted: true } }, shoulder: [-30, -15], elbow: [6, 130], farArm: { shoulder: 6, elbow: 12 } }),
    start: ['Stretch', 'Arm long behind the hip, cable taut'],
    end: ['Top', 'Handle near the shoulder, upper arm still back'],
    backMid: { p: 0.5, caption: 'Lower slowly back to the stretch' },
    ms: { out: 1000, hold: 300, back: 2000 },
    work: 'out',
    trace: 'cable',
    focus: { adjust: { biceps: { d: 0.84 } } },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing away from a low cable in a staggered stance with a slight forward lean. The near arm starts long behind the hip. Curl the handle up to the shoulder with the upper arm staying behind the body, pause, then lower slowly to the stretch.',
    motion: MOTION.elbowOnly,
  };
}

/* ---------- Triceps ---------- */

function skullCrusher(): GuideSpec {
  const b = bodyOf(v(0.12, 0.308), -90, SUPINE_NECK);
  return {
    key: 'dumbbell-skull-crusher',
    props: [...flatBench(-0.45, 0.7, 0.24), ...dumbbells('small', 'side', true)],
    out: elbowHinge({ body: b, legs: { footNear: { x: 0.337, y: 0, planted: true }, footFar: { x: 0.325, y: 0, planted: true } }, shoulder: [91, 100], elbow: [4, 112] }),
    start: ['Top', 'Arms straight up over the chest, palms facing'],
    end: ['Bottom', 'Dumbbells beside the head, elbows pointing up'],
    backMid: { p: 0.5, caption: 'Straighten the arms; upper arms stay still' },
    ms: { out: 1800, hold: 200, back: 1000 },
    work: 'back',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'bench' }, { part: 'head', on: 'bench' }] },
    summary: 'Side view, lying on a flat bench with the head on the left, feet flat. From straight arms over the chest, bend only the elbows to lower the dumbbells beside the head, then straighten the arms again. The elbows keep pointing up.',
    motion: MOTION.elbowOnly,
  };
}

function overheadExtension(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -4);
  return {
    key: 'ez-bar-overhead-triceps-extension',
    props: [...seat(-0.07, 0.27, 0.3 - SIT), ...backRest(b.hip, b.lean, 0.02, 0.26), ...barbell('small', { kind: 'hand', hand: 'near' }, { bar: 'ez' })],
    out: elbowHinge({ body: b, legs: SEATED, shoulder: [171, 166], elbow: [5, 130] }),
    start: ['Top', 'Arms straight overhead, upper arms by the ears'],
    end: ['Stretch', 'Bar behind the head, elbows still up'],
    backMid: { p: 0.5, caption: 'Straighten the arms back overhead' },
    ms: { out: 2000, hold: 300, back: 1000 },
    work: 'back',
    trace: 'bar',
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated on an upright bench holding an EZ bar overhead with straight arms. Bend the elbows to lower the bar behind the head while the upper arms stay beside the ears, then straighten the arms. The lower back stays on the pad.',
    motion: MOTION.elbowOnly,
  };
}

function seatedDip(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -5);
  const S = trunk(b).shoulderNear;
  const gripZ = 0.16;
  const low = reach(S, 7, gripZ);
  const highY = S.y - 0.258;
  const pivot = v(low.x - 0.46, (low.y + highY) / 2);
  const radius = Math.hypot(low.x - pivot.x, low.y - pivot.y);
  const aLow = (Math.asin((low.y - pivot.y) / radius) * 180) / Math.PI;
  const aHigh = (Math.asin((highY - pivot.y) / radius) * 180) / Math.PI;
  return {
    key: 'machine-seated-dip',
    props: [
      ...seat(-0.07, 0.27, 0.3 - SIT),
      ...backRest(b.hip, b.lean, 0.02, 0.38),
      { id: 'mast', type: 'frame', points: pts([pivot.x, 0.01], [pivot.x, pivot.y]), width: 0.024 },
      { id: 'mastFoot', type: 'frame', points: pts([pivot.x - 0.08, 0.008], [-0.1, 0.008]) },
      { id: 'arm', type: 'lever', pivotX: r4(pivot.x), pivotY: r4(pivot.y), end: { kind: 'hand', hand: 'near' }, tip: 'handle' },
    ],
    out: handPath({ body: b, legs: SEATED, hand: (p) => polar(pivot, radius, lerp(aHigh, aLow, p)), gripZ, toward: [-1, 0, 0.12], prop: null }),
    start: ['Top', 'Elbows bent about 90°, pointing back'],
    end: ['Bottom', 'Arms straight, handles beside the hips'],
    backMid: { p: 0.5, caption: 'Let the handles rise slowly' },
    ms: { out: 1000, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated upright in a dip machine with the back on the pad. Push the handles down beside the hips until the arms are straight, elbows close to the body, pause, then let them rise slowly until the elbows are bent about 90 degrees.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Raises and shrug ---------- */


function frontRaise(): GuideSpec {
  const b = bodyOf(STANDING, 0);
  return {
    key: 'dumbbell-front-raise',
    props: dumbbells('small', 'end'),
    out: elbowHinge({ body: b, legs: flatFeet(0), shoulder: [9, 90], elbow: [10, 10] }),
    start: ['Down', 'Stand tall, dumbbells in front of the thighs'],
    end: ['Up', 'Arms at shoulder height, elbows soft'],
    backMid: { p: 0.5, caption: 'Lower slowly, torso still' },
    ms: { out: 1000, hold: 400, back: 1800 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing tall with a dumbbell in each hand in front of the thighs. Raise both arms forward to shoulder height with a soft elbow, pause, then lower slowly. The torso stays still.',
    motion: MOTION.shoulderOnly,
  };
}

function shrug(): GuideSpec {
  const f = (p: number): Frame => ({ root: { x: STANDING.x, y: STANDING.y, pelvisDeg: 0 }, joints: { neck: 0 }, shoulderLift: lerp(-0.004, 0.046, p), ik: { ...flatFeet(0), ...bothHands({ prop: 'bar', bend: 'cw' }) } });
  return {
    key: 'barbell-shrug',
    props: barbell('large', { kind: 'hang', x: r4(STANDING.x + 0.07), elbowDeg: 6 }),
    out: f,
    start: ['Start', 'Stand tall, bar hanging on straight arms'],
    end: ['Top', 'Shoulders straight up towards the ears, arms long'],
    backMid: { p: 0.5, caption: 'Lower slowly to a full stretch' },
    ms: { out: 900, hold: 600, back: 1600 },
    work: 'out',
    trace: 'bar',
    focus: { adjust: { traps: { s: [0.58, 1], d: 0.75 } } },
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'] },
    summary: 'Side view, standing tall with a barbell hanging on straight arms in front of the thighs. Lift the shoulders straight up towards the ears without bending the elbows, hold, then lower slowly. The head stays level.',
    motion: { main: [{ prop: 'bar' }], primary: [], pairs: [] },
  };
}

/** Built with a later batch, once standing front views had `legGroove`. */
export function uprightRow(): GuideSpec {
  const hipY = 0.527;
  const t = trunkOf({ root: { x: 0, y: hipY, pelvisDeg: 0 } }, 'front');
  const S = t.shoulderNear;
  const grip = 0.11;
  const y0 = S.y - Math.sqrt(0.37 ** 2 - 0.075 ** 2);
  const out = (p: number): Frame => {
    const H = v(grip, lerp(y0, S.y - 0.115, p));
    const a = arm3(S, H, 0, 0.075, [1, 0.45, 0.1]);
    return {
      root: { x: 0, y: hipY, pelvisDeg: 0 },
      ik: { footNear: { x: 0.1, y: 0, planted: true }, footFar: { x: -0.1, y: 0, planted: true }, ...bothHands({ prop: 'bar', bend: a.bend }) },
      props: { bar: { x: 0, y: H.y } },
      projection: bothArms(a),
    };
  };
  return {
    key: 'barbell-upright-row',
    view: 'front',
    legGroove: 'wide',
    props: barbell('small', { kind: 'keyframed' }, { gripHalfWidth: grip, bar: 'ez' }),
    out,
    start: ['Down', 'Stand tall, bar on the thighs'],
    end: ['Top', 'Elbows at shoulder height, higher than the hands'],
    backMid: { p: 0.5, caption: 'Lower slowly, bar close to the body' },
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing tall with a bar on the thighs in a shoulder-width overhand grip. Lead with the elbows out to the sides, keeping the bar close, until the elbows reach shoulder height with the hands lower, then lower slowly.',
    motion: MOTION.press,
  };
}

/* ---------- Leg machines ---------- */

export function legExtension(both = false): GuideSpec {
  const b = bodyOf(v(0, 0.4), -12, 4);
  const thighAngle = 91;
  const knee = add(b.hip, scale(fromDown(thighAngle), R.thigh));
  const hipJoint = thighAngle + b.lean;
  const hands = { x: 0.04, y: 0.37, bend: 'cw' as const };
  return {
    key: both ? 'machine-leg-extension' : 'machine-single-leg-extension',
    props: [
      ...seat(-0.06, 0.26, 0.4 - SIT),
      ...backRest(b.hip, b.lean, 0.02, 0.4),
      { id: 'post', type: 'frame', points: pts([knee.x, knee.y], [knee.x - 0.05, 0.008], [-0.25, 0.008]) },
      { id: 'arm', type: 'lever', pivotX: r4(knee.x), pivotY: r4(knee.y), end: { kind: 'limb', segment: 'shankNear', at: 0.86, front: 0.046 }, tip: 'roller', tipR: 0.03 },
      { id: 'handle', type: 'pad', x: 0.045, y: 0.37, w: 0.06, h: 0.026 },
    ],
    out: (p) => ({
      root: { x: b.hip.x, y: b.hip.y, pelvisDeg: b.lean },
      joints: { neck: b.neck, hipNear: hipJoint, kneeNear: lerp(92, 3, p), ankleNear: 5, hipFar: hipJoint, ...(both ? { kneeFar: lerp(92, 3, p), ankleFar: 5 } : { kneeFar: 90, ankleFar: 0 }) },
      ik: bothHands(hands),
    }),
    start: ['Start', both ? 'Knees at 90°, pad on the lower shins' : 'Knee at 90°, pad on the lower shin'],
    end: ['Top', both ? 'Legs straight, thighs still on the seat' : 'Near leg straight, thigh still on the seat'],
    backMid: { p: 0.5, caption: both ? 'Lower slowly to the start' : 'Lower slowly; the other leg stays relaxed' },
    ms: { out: 1000, hold: 500, back: 1800 },
    work: 'out',
    checks: { planted: [], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }, { part: 'legNear', on: 'seat' }] },
    summary: both ? 'Side view, seated in a leg extension machine with the back on the pad and the roller on both shins. Straighten both legs fully, squeeze the thighs, then lower slowly. The hips and thighs stay on the seat.' : 'Side view, seated in a leg extension machine with the back on the pad and the roller on the near shin. Straighten the near leg fully, squeeze the thigh, then lower slowly. The far leg and the hips stay still.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['kneeNear'], pairs: [] },
  };
}

export function lyingLegCurl(both = false): GuideSpec {
  const padY = 0.4;
  const b = bodyOf(v(0, padY + 0.069), 90, -6);
  const hipJoint = 3;
  const knee = add(b.hip, scale(fromDown(hipJoint - 90), R.thigh));
  const S = trunk(b).shoulderNear;
  const hand = v(S.x + 0.07, padY - 0.16);
  return {
    key: both ? 'machine-lying-leg-curl' : 'machine-single-leg-curl',
    facing: 'left',
    props: [
      { id: 'bench', type: 'cushion', x: -0.2, y: padY, length: 0.49, angleDeg: 0 },
      { id: 'legA', type: 'frame', points: pts([0.2, padY - 0.05], [0.2, 0.008]) },
      { id: 'legB', type: 'frame', points: pts([knee.x, knee.y], [knee.x, 0.008]) },
      { id: 'foot', type: 'frame', points: pts([knee.x - 0.08, 0.008], [0.3, 0.008]) },
      { id: 'grab', type: 'frame', points: pts([0.2, padY - 0.16], [hand.x + 0.02, hand.y]), width: 0.014 },
      { id: 'arm', type: 'lever', pivotX: r4(knee.x), pivotY: r4(knee.y), end: { kind: 'limb', segment: 'shankNear', at: 0.92, front: -0.048 }, tip: 'roller', tipR: 0.03 },
    ],
    out: (p) => ({
      root: { x: b.hip.x, y: b.hip.y, pelvisDeg: b.lean },
      joints: { neck: b.neck, hipNear: hipJoint, kneeNear: lerp(9, 110, p), ankleNear: -8, hipFar: hipJoint, ...(both ? { kneeFar: lerp(9, 110, p), ankleFar: -8 } : { kneeFar: 9, ankleFar: -20 }) },
      ik: bothHands({ x: hand.x, y: hand.y, bend: 'cw' }),
    }),
    start: ['Start', both ? 'Legs almost straight, pad above the heels' : 'Near leg almost straight, pad above the heel'],
    end: ['Top', both ? 'Heels towards the glutes, hips pressed down' : 'Heel towards the glutes, hips pressed down'],
    backMid: { p: 0.5, caption: both ? 'Lower slowly until almost straight' : 'Lower slowly to a straight knee' },
    ms: { out: 1000, hold: 400, back: 1800 },
    work: 'out',
    checks: { planted: [], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'bench' }] },
    summary: both ? 'Side view, lying face down on a leg curl machine with the head on the left and the pad above the heels. Curl both heels towards the glutes, squeeze, then lower slowly until the legs are almost straight. The hips stay down.' : 'Side view, lying face down on a leg curl machine with the head on the left and the pad above the near heel. Curl the near heel towards the glutes, squeeze, then lower slowly until the knee is almost straight. The hips and the far leg stay down.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['kneeNear'], pairs: [] },
  };
}

/* ---------- Squat and hinge ---------- */

function pinSquat(): GuideSpec {
  const move = timedBy(squat({ shin: [33, 8.5], knee: [112, 15], barX: 0.018, neck: [-22, -4] }), (f) => onTrunk(trunkOf(f), 'thorax', 0.97, -0.06).y, 0.76);
  const low = move(0);
  const bar = onTrunk(trunkOf(low), 'thorax', 0.97, -0.06);
  return {
    key: 'barbell-pin-squat',
    props: [...rack(-0.17, 0.27, 1.08, bar.y - 0.019), ...barbell('large', { kind: 'segment', segment: 'thorax', at: 0.97, front: -0.06 })],
    out: move,
    projection: { armNear: 0.8, armFar: 0.8, forearmNear: 0.68, forearmFar: 0.68 },
    start: ['Bottom on pins', 'Bar at rest on the pins, brace, heels down'],
    end: ['Standing', 'Stand fully, hips and chest rise together'],
    backMid: { p: 0.5, caption: 'Lower to the pins and let the bar settle' },
    ms: { startHold: 700, out: 1200, hold: 200, back: 1800 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.012, planted: ['footNear', 'footFar'] },
    summary: 'Side view in a power rack, facing right. The bar starts at rest on the pins with the figure braced under it in a squat. Drive up to standing with the hips and chest rising together, then lower the bar back onto the pins and let it settle.',
    motion: { main: [{ prop: 'bar' }, { point: 'hip' }], primary: ['hipNear', 'kneeNear', 'pelvis'], pairs: [['hipNear', 'kneeNear']] },
  };
}

function rackPull(): GuideSpec {
  const x = 0.052;
  const move = timedBy(hinge({ shin: [5, 2], knee: [24, 8], lean: [46, 0], neck: [-12, 0] }), (f) => trunkOf(f).shoulderNear.y);
  const t = trunkOf(move(0));
  const arm = 0.3728;
  const y = t.shoulderNear.y - Math.sqrt(arm * arm - (x - t.shoulderNear.x) ** 2);
  return {
    key: 'barbell-rack-pull',
    props: [...rack(-0.2, 0.3, 1.04, y - 0.019), ...barbell('large', { kind: 'hang', x, elbowDeg: 12 })],
    out: move,
    start: ['Start', 'Bar on the pins, back flat, arms straight'],
    end: ['Lockout', 'Hips through, stand tall, bar at the thighs'],
    backMid: { p: 0.5, caption: 'Hinge back and lower to the pins' },
    ms: { startHold: 200, out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'] },
    summary: 'Side view in a power rack, facing right. The bar starts on pins near the knees with the hips back and the back flat. Drive the hips forward to stand tall with the bar close to the thighs, then hinge back and lower it onto the pins under control.',
    motion: { main: [{ prop: 'bar' }], primary: ['pelvis', 'hipNear', 'kneeNear'], pairs: [] },
  };
}

function gluteBridge(): GuideSpec {
  const g = bridge({ shoulder: v(-0.25, 0.082), kneeTop: 90, hands: 'bar' });
  return {
    key: 'barbell-glute-bridge',
    props: [...mat(-0.5, 1.2), ...barbell('large', { kind: 'segment', segment: 'pelvis', at: 0.15, front: 0.066 })],
    out: g.move,
    start: ['Bottom', 'Hips on the floor, bar over the hip crease'],
    end: ['Top', 'Straight line from shoulders to knees'],
    backMid: { p: 0.5, caption: 'Lower until the plates touch lightly' },
    ms: { out: 900, hold: 600, back: 1300 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', planted: ['footNear', 'footFar'], rests: [{ part: 'head', on: 'floor' }, { part: 'trunk', on: 'floor', during: [0, 0.05] }], romProfile: 'adult-inclined' },
    summary: 'Side view, lying face up on the floor with the head on the left, knees bent, feet flat and a barbell across the hip crease. Drive the hips up until the body is straight from shoulders to knees, squeeze, then lower until the plates touch lightly.',
    motion: { main: [{ prop: 'bar' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

/* ---------- Calves ---------- */

function calf(smith: boolean): GuideSpec {
  const block = 0.075;
  const ball = v(0, block);
  const barX = -0.032;
  const move = timedBy(calfRaise({ ball, sole: [-13, 33], barX, knee: 8 }), (f) => f.root.y);
  const low = onTrunk(trunkOf(move(0)), 'thorax', 0.97, -0.06);
  return {
    key: smith ? 'smith-machine-calf-raise' : 'barbell-standing-calf-raise',
    props: [
      ...(smith ? smithFrame(barX, 1.12, low.y - 0.045) : []),
      { id: 'block', type: 'block', x: -0.03, y: 0, w: 0.2, h: block },
      ...barbell('large', { kind: 'segment', segment: 'thorax', at: 0.97, front: -0.06 }),
    ],
    out: move,
    projection: { armNear: 0.8, armFar: 0.8, forearmNear: 0.68, forearmFar: 0.68 },
    start: ['Bottom', 'Balls of the feet on the block, heels low'],
    end: ['Top', 'Heels as high as you can, knees soft'],
    backMid: { p: 0.5, caption: 'Lower slowly to the stretch' },
    ms: { startHold: 300, out: 900, hold: 800, back: 1600 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.003, planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar'] },
    summary: `Side view, standing tall with the bar on the upper back${smith ? ' in a Smith machine' : ''} and the balls of the feet on the edge of a block. Let the heels sink below the block, then rise as high as possible, pause and lower slowly. Only the ankles move.`,
    motion: { main: [{ prop: 'bar' }], primary: ['ankleNear'], pairs: [] },
  };
}

/* ---------- Core ---------- */

function crunch(): GuideSpec {
  const hip = v(0.08, 0.068);
  const out = (p: number): Frame => {
    const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: -90 }, joints: { lumbar: lerp(0, 6, p), thoracic: lerp(0, 27, p), neck: lerp(SUPINE_NECK, 6, p) } };
    const t = trunkOf(f);
    // Fingertips lightly beside the ears, elbows out towards the camera.
    const H = add(t.head, scale(v(t.neckTop.x - t.head.x, t.neckTop.y - t.head.y), 0.15));
    const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.085, [0.15, 0.55, 1]);
    return { ...f, ik: { ...flatFeet(0.43), ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
  };
  return {
    key: 'bodyweight-crunch',
    props: mat(-0.45, 1.05),
    out,
    start: ['Down', 'Knees bent, hands lightly by the head'],
    end: ['Curled', 'Shoulder blades off the floor, lower back down'],
    backMid: { p: 0.5, caption: 'Lower slowly, chin slightly tucked' },
    ms: { out: 1000, hold: 500, back: 1500 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'trunk', on: 'floor' }] },
    summary: 'Side view, lying on the back with the head on the left, knees bent, feet flat and hands lightly by the head. Curl the ribs towards the hips until the shoulder blades leave the floor, pause, then lower slowly. The lower back stays down.',
    motion: { main: [{ point: 'head' }], primary: ['thoracic'], pairs: [] },
  };
}

function lyingLegRaise(): GuideSpec {
  const hip = v(0.0, 0.068);
  const S = trunkOf({ root: { x: hip.x, y: hip.y, pelvisDeg: -90 } }).shoulderNear;
  const drop = (Math.asin((S.y - 0.024) / (UPPER + FORE)) * 180) / Math.PI;
  return {
    key: 'bodyweight-lying-leg-raise',
    props: mat(-0.52, 1.1),
    out: (p) => ({
      root: { x: hip.x, y: hip.y, pelvisDeg: -90 },
      joints: { neck: SUPINE_NECK, hipNear: lerp(3, 89, p), kneeNear: 4, ankleNear: -20, hipFar: lerp(3, 89, p) - 0.6, kneeFar: 4, ankleFar: -20, shoulderNear: -drop, elbowNear: 0.5, shoulderFar: -drop, elbowFar: 0.5 },
    }),
    start: ['Low', 'Heels just above the floor, lower back flat'],
    end: ['Up', 'Straight legs point at the ceiling'],
    backMid: { p: 0.5, caption: 'Lower slowly to just above the floor' },
    ms: { out: 1200, hold: 300, back: 2000 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'trunk', on: 'floor' }, { part: 'head', on: 'floor' }] },
    summary: 'Side view, lying on the back with the head on the left and the arms by the sides. Raise both straight legs until they point at the ceiling, pause, then lower slowly to just above the floor. The lower back stays flat throughout.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['hipNear'], pairs: [] },
  };
}

/* ---------- Push-ups ---------- */

function inclinePushUp(): GuideSpec {
  const handY = 0.25;
  const ball = v(0, 0);
  const g = pushUp({ ball, handY, angle: [null, 25.5], gripZ: 0.17 });
  return {
    key: 'bodyweight-incline-push-up',
    facing: 'left',
    props: [{ id: 'bench', type: 'bench', x: r4(g.handX - 0.035), length: 0.42, height: handY }],
    out: g.move,
    start: ['Top', 'Hands on the bench edge, body in one line'],
    end: ['Bottom', 'Chest just above the edge, elbows angled back'],
    backMid: { p: 0.5, caption: 'Push the bench away, body as one piece' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'] },
    summary: 'Side view, head on the left, hands on the edge of a flat bench and the body in a straight line to the feet. Lower the chest to just above the bench edge with the elbows angled back, then push back up to straight arms as one piece.',
    motion: { main: [{ point: 'shoulderNear' }], primary: ['elbowNear'], pairs: [], allowance: { limits: { reversalPoint: 0.02 }, why: 'planted hands: the elbow swings back past the wrist, then the body carries it forward again' } },
  };
}

export const BATCH_01: readonly (() => GuideSpec)[] = [
  declineBench, floorPress, smithIncline, plateLoadedChestPress, smithShoulder, sealRow, neutralPullUp, preacher, bayesian,
  skullCrusher, overheadExtension, seatedDip, frontRaise, shrug, () => legExtension(), () => lyingLegCurl(),
  pinSquat, rackPull, gluteBridge, () => calf(false), () => calf(true), crunch, lyingLegRaise, inclinePushUp,
];
