/** Batch 03, second half: common lifts, one spec per exercise. Numbers follow each entry's guide brief. */
import { add, dist, fromUp, scale, sub, v, type Vec } from '../../src/figure/math.ts';
import { arcBetween, arm3, BACK_DEPTH, bothArms, bothHands, flatFeet, FORE, frontOf, hipFrom, LEG, lerp, mix, onTrunk, r4, R, SHOULDER_Z, solve, timedBy, trunkOf, UPPER, type Frame, type GuideSpec } from './kit.ts';
import { backRest, barbell, dumbbells, flatBench, mat, pts, seat, smithFrame } from './equipment.ts';
import { ANKLE, EVEN, FINE, FRONT_FEET, FRONT_HIP, lever, NEAR_HAND, ON_BENCH, ON_INCLINE, through } from './batch02.ts';
import { BENCH_BODY, BENCH_LEGS, bodyOf, SEATED, SIT, STANDING, trunk } from './common.ts';
import { bridge, calfRaise, elbowHinge, handPath, MOTION, reach, reachOnLine, squat } from './families.ts';

const HIP_KNEE: GuideSpec['motion'] = { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [['hipNear', 'kneeNear']] };

/* ---------- Presses ---------- */

function seatedOverheadPress(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -8);
  const t = trunk(b);
  const x = t.head.x + 0.056 + 0.019 + 0.012;
  const low = v(x, t.head.y - 0.063);
  const topX = t.shoulderNear.x + 0.035;
  const top = reachOnLine(t.shoulderNear, topX, 0.2, 1);
  return {
    key: 'barbell-seated-overhead-press',
    props: [...seat(-0.07, 0.27, 0.3 - SIT), ...backRest(b.hip, b.lean, 0.02, 0.38), ...barbell('large')],
    // In front of the face until the bar is above the head, then in over the shoulders.
    out: handPath({ body: b, legs: SEATED, hand: (p) => v(lerp(low.x, top.x, p * p * p), lerp(low.y, top.y, p)), gripZ: 0.2, toward: [0.25, -1, 0.3], prop: 'bar' }),
    start: ['Bottom', 'Bar at chin height just in front of the face'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Bar clears the forehead, back on the pad' },
    end: ['Top', 'Arms straight, bar over the shoulders'],
    backMid: { p: 0.5, caption: 'Lower in front of the face to the chin' },
    ms: { out: 1100, hold: 200, back: 1600 },
    work: 'out',
    trace: 'bar',
    checks: { ...ON_INCLINE, barProp: 'bar', barDriftMax: 0.09 },
    summary: 'Side view, seated upright with the back on the pad and feet flat. Press the bar from chin height up past the face until the arms are straight and the bar is over the shoulders, then lower it the same way. The back stays on the pad.',
    motion: MOTION.press,
  };
}

function standingDumbbellPress(): GuideSpec {
  const S = trunkOf({ root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 } }, 'front').shoulderNear;
  const low = v(S.x + 0.115, S.y + 0.045);
  const top = v(S.x + 0.03, S.y + 0.365);
  return {
    key: 'dumbbell-standing-shoulder-press',
    view: 'front',
    legGroove: 'wide',
    props: dumbbells('large', 'side'),
    out: (p) => {
      const H = mix(low, top, p);
      const a = arm3(S, H, 0, 0.03, [0.55, -1, 0.35]);
      return { root: { x: 0, y: FRONT_HIP, pelvisDeg: 0 }, ik: { ...FRONT_FEET, handNear: { x: H.x, y: H.y, bend: a.bend }, handFar: { x: -H.x, y: H.y, bend: a.bend } }, projection: bothArms(a) };
    },
    start: ['Bottom', 'Dumbbells beside the shoulders, elbows under'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Forearms stay vertical, legs still' },
    end: ['Top', 'Arms straight, dumbbells above the shoulders'],
    backMid: { p: 0.5, caption: 'Lower slowly to the shoulders' },
    ms: { out: 1100, hold: 200, back: 1600 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing tall with a dumbbell in each hand beside the shoulders, palms forward. Press both up and slightly in until the arms are straight overhead, then lower slowly. The legs and torso stay still.',
    motion: MOTION.pressGrip,
  };
}

function smithBench(): GuideSpec {
  const t = trunk(BENCH_BODY);
  const touch = onTrunk(t, 'thorax', 0.34, 0.09);
  const top = reachOnLine(t.shoulderNear, touch.x, 0.2, 1);
  return {
    key: 'smith-machine-bench-press',
    props: [...smithFrame(touch.x, 0.98, touch.y - 0.026), ...flatBench(-0.45, 0.7, 0.24), ...barbell('large')],
    out: handPath({ body: BENCH_BODY, legs: BENCH_LEGS, hand: (p) => mix(top, touch, p), gripZ: 0.2, toward: (p) => [lerp(0.35, 0.08, p), -1, 0.35], prop: 'bar' }),
    start: ['Top', 'Arms straight, bar over the chest'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Bar stays on its rail, forearms vertical' },
    end: ['Bottom', 'Light touch on the chest, just above the stops'],
    backMid: { p: 0.5, caption: 'Press straight up on the rails' },
    ms: { out: 1600, hold: 200, back: 1100 },
    work: 'back',
    trace: 'bar',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { ...ON_BENCH, barProp: 'bar', barDriftMax: 0.002 },
    summary: 'Side view, lying on a flat bench inside a Smith machine with the head on the left, feet flat. Lower the bar straight down its rails to a light touch on the chest, just above the stops, then press it straight back up. The back and hips stay on the bench.',
    motion: MOTION.press,
  };
}

/* ---------- Rows and pulldowns ---------- */

function invertedRow(): GuideSpec {
  const heel = v(0, 0.022);
  const at = (angle: number): Frame => {
    // Face up, head on the left: the straight body turns about the heels.
    const lean = -90 + angle;
    // Feet pointed a little: the heel, not the sole, is what touches the floor.
    const ankle = sub(heel, add(scale(fromUp(lean + 102), R.foot.heel), scale(fromUp(lean + 12), -R.foot.ankleHeight)));
    const hip = add(ankle, scale(fromUp(lean), LEG * 0.998));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: 8, hipNear: 0, kneeNear: 3, ankleNear: -12, hipFar: -1, kneeFar: 3, ankleFar: -12 } };
  };
  const TOP = 31;
  const H = onTrunk(trunkOf(at(TOP)), 'thorax', 0.42, 0.092);
  const far = (a: number): number => dist(trunkOf(at(a)).shoulderNear, H) - Math.sqrt(((UPPER + FORE) * 0.965) ** 2 - (0.17 - SHOULDER_Z) ** 2);
  const LOW = solve(far, 2, TOP);
  return {
    key: 'bodyweight-inverted-row',
    props: [
      { id: 'post', type: 'frame', points: pts([H.x, 0.01], [H.x, 0.86]), width: 0.024, faint: true },
      { id: 'postFoot', type: 'frame', points: pts([H.x - 0.12, 0.008], [H.x + 0.12, 0.008]) },
      { id: 'bar', type: 'barbell', plates: 'none', anchor: { kind: 'fixed', x: r4(H.x), y: r4(H.y) } },
    ],
    out: (p) => {
      const f = at(lerp(LOW, TOP, p));
      const a = arm3(trunkOf(f).shoulderNear, H, SHOULDER_Z, 0.17, [lerp(-0.5, 1.1, p), -1, 0.5]);
      return { ...f, ik: bothHands({ x: H.x, y: H.y, bend: a.bend }), projection: bothArms(a) };
    },
    start: ['Bottom', 'Arms straight, body in one line, heels down'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows drive down past the body' },
    end: ['Top', 'Lower chest at the bar, still one straight line'],
    backMid: { p: 0.5, caption: 'Lower slowly to straight arms' },
    samples: FINE,
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view, hanging face up under a fixed low bar with the head on the left, heels on the floor and the body straight. Pull the chest up to the bar with the elbows driving down past the body, pause, then lower to straight arms.',
    motion: { main: [{ point: 'shoulderNear' }], primary: ['elbowNear'], pairs: [] },
  };
}

function neutralPulldown(): GuideSpec {
  const hip = v(0, 0.317);
  const at = (p: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lerp(-10, -15, p) }, joints: { neck: lerp(4, 8, p) } });
  const h0 = reach(trunkOf(at(0)).shoulderNear, 168, 0.05, 0.95);
  const h1 = onTrunk(trunkOf(at(1)), 'thorax', 0.62, 0.1);
  return {
    key: 'cable-neutral-grip-pulldown',
    props: [
      ...seat(-0.1, 0.27, hip.y - SIT),
      { id: 'padPost', type: 'frame', points: pts([0.33, 0.008], [0.33, 0.38], [0.17, 0.38]), width: 0.018 },
      { id: 'base', type: 'frame', points: pts([0, 0.008], [0.4, 0.008]) },
      { id: 'thighPad', type: 'pad', x: 0.16, y: 0.386, w: 0.07, h: 0.045, front: true },
      { id: 'cable', type: 'cable_stack', x: 0.42, pulleyY: 1.2, hand: 'near', handle: 'stirrup', restLength: 0.3 },
    ],
    out: (p) => {
      const f = at(p);
      const H = v(lerp(h0.x, h1.x, p), lerp(h0.y, h1.y, p));
      const a = arm3(trunkOf(f).shoulderNear, H, SHOULDER_Z, 0.05, [0.7, -0.8, 0.12]);
      return { ...f, ik: { ...SEATED, ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    },
    start: ['Start', 'Arms long overhead, thighs under the pad'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows drive down in front of the body' },
    end: ['Bottom', 'Handle at the upper chest, elbows by the sides'],
    backMid: { p: 0.5, caption: 'Let the handle rise slowly to a full stretch' },
    samples: FINE,
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    trace: 'cable',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar', 'armNear', 'armFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated with the thighs under a pad and a slight lean back, holding a close-grip handle overhead with the palms facing. Pull it down to the upper chest with the elbows driving down to the sides, pause, then let it rise slowly.',
    motion: MOTION.pressGrip,
  };
}

function straightArmPulldown(): GuideSpec {
  const hip = hipFrom(ANKLE, 3, 15);
  return {
    key: 'cable-straight-arm-pulldown',
    props: [{ id: 'cable', type: 'cable_stack', x: 0.62, pulleyY: 1.12, hand: 'near', handle: 'bar', restLength: 0.32 }],
    out: elbowHinge({ body: bodyOf(hip, 25, -10), legs: flatFeet(0), shoulder: [135, 21], elbow: [9, 9] }),
    start: ['Start', 'Long arms up in front, bar at head height'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Sweep down, elbows softly bent and still' },
    end: ['Bottom', 'Bar at the front of the thighs, arms long'],
    backMid: { p: 0.5, caption: 'Let the bar rise slowly, torso still' },
    ms: { out: 1100, hold: 300, back: 1600 },
    work: 'out',
    trace: 'cable',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing a high cable with a slight forward lean, soft knees and long arms reaching up to the bar. Sweep the bar down in a wide arc to the front of the thighs without bending the elbows further, pause, then let it rise slowly.',
    motion: MOTION.shoulderOnly,
  };
}

function dumbbellChestRow(): GuideSpec {
  const lean = 50;
  const b = bodyOf(v(0, 0.46), lean, -10);
  const t = trunk(b);
  const pad = add(add(b.hip, scale(fromUp(lean), -0.02)), scale(frontOf(lean), 0.068));
  const hang = reach(t.shoulderNear, 0, 0.17, 0.985);
  const top = add(t.shoulderNear, v(-0.13, -0.175));
  return {
    key: 'dumbbell-chest-supported-row',
    props: [
      { id: 'pad', type: 'cushion', x: r4(pad.x), y: r4(pad.y), length: 0.31, angleDeg: 90 - lean },
      { id: 'legA', type: 'frame', points: pts([pad.x + 0.12, pad.y + 0.05], [pad.x + 0.12, 0.008]) },
      { id: 'legFoot', type: 'frame', points: pts([pad.x - 0.02, 0.008], [pad.x + 0.26, 0.008]) },
      ...dumbbells('medium', 'side'),
    ],
    out: handPath({ body: b, legs: flatFeet(-0.215), hand: (p) => mix(hang, top, p), gripZ: 0.17, toward: [-0.8, 1, 0.35], prop: null }),
    start: ['Bottom', 'Chest on the pad, arms hanging straight'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows drive back, forearms vertical' },
    end: ['Top', 'Dumbbells beside the ribs, chest on the pad'],
    backMid: { p: 0.5, caption: 'Lower to straight arms' },
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'pad' }] },
    summary: 'Side view, lying chest-down on an incline bench with the head on the right and a dumbbell in each hand hanging straight. Row both up beside the lower ribs with the elbows driving back, pause, then lower to straight arms. The chest stays on the pad.',
    motion: MOTION.pressGrip,
  };
}

function machineRow(): GuideSpec {
  const b = bodyOf(v(0, 0.3), 3);
  const t = trunk(b);
  const S = t.shoulderNear;
  const start = reach(S, 73, 0.16, 0.945);
  const end = v(S.x + 0.08, start.y - 0.04);
  const arc = arcBetween(start, end, 0.42);
  const pad = onTrunk(t, 'thorax', 0.82, 0.068);
  const padLow = onTrunk(t, 'thorax', 0.05, 0.068);
  return {
    key: 'machine-chest-supported-row',
    props: [
      ...seat(-0.12, 0.27, 0.3 - SIT),
      { id: 'chestPad', type: 'cushion', x: r4(padLow.x), y: r4(padLow.y), length: r4(dist(pad, padLow)), angleDeg: 87 },
      { id: 'padArm', type: 'frame', points: pts([padLow.x + 0.05, padLow.y + 0.06], [0.42, padLow.y + 0.06], [0.42, 0.008]), width: 0.024 },
      { id: 'mast', type: 'frame', points: pts([0.42, padLow.y + 0.06], [0.42, arc.pivot.y], [arc.pivot.x, arc.pivot.y]), width: 0.024 },
      { id: 'base', type: 'frame', points: pts([-0.05, 0.008], [0.48, 0.008]) },
      lever(arc.pivot, { end: NEAR_HAND, tip: 'handle' }),
    ],
    out: handPath({ body: b, legs: flatFeet(0.25), hand: arc.at, gripZ: 0.16, toward: [-0.8, -0.75, 0.12], prop: null }),
    start: ['Start', 'Chest on the pad, arms straight to the handles'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Elbows move back past the sides' },
    end: ['Finish', 'Handles beside the ribs, shoulder blades squeezed'],
    backMid: { p: 0.5, caption: 'Return slowly to a full reach' },
    samples: EVEN,
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar', 'legNear', 'legFar'], rests: [{ part: 'trunk', on: 'chestPad' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated upright in a row machine with the chest on the pad and the arms straight out to the handles. Pull the handles back until the elbows are just behind the body, squeeze the shoulder blades, then return slowly. The chest stays on the pad.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Arms ---------- */

function cableCurl(): GuideSpec {
  return {
    key: 'cable-curl',
    props: [{ id: 'cable', type: 'cable_stack', x: 0.46, pulleyY: 0.1, hand: 'near', handle: 'bar', restLength: 0.4, cableFront: true }, { id: 'mast', type: 'frame', points: pts([0.46, 0.01], [0.46, 1.0]), width: 0.03 }],
    out: elbowHinge({ body: bodyOf(STANDING, 0), legs: flatFeet(0), shoulder: [9, 12], elbow: [6, 132] }),
    start: ['Bottom', 'Arms straight, bar in front of the thighs'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Only the forearms move' },
    end: ['Top', 'Bar near the shoulders, elbows at the sides'],
    backMid: { p: 0.5, caption: 'Lower slowly to straight arms' },
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    trace: 'cable',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, standing tall and facing a low cable with the bar in front of the thighs. Bend only the elbows to curl the bar up near the shoulders, pause, then lower slowly to straight arms. The upper body stays still.',
    motion: MOTION.elbowOnly,
  };
}

function inclineCurl(): GuideSpec {
  const b = bodyOf(v(0, 0.36), -35, 6);
  return {
    key: 'dumbbell-incline-curl',
    props: [...seat(-0.05, 0.25, 0.36 - SIT), ...backRest(b.hip, b.lean, 0, 0.47), ...dumbbells('medium', 'end')],
    out: elbowHinge({ body: b, legs: flatFeet(0.24), shoulder: [-35, -32], elbow: [5, 132] }),
    start: ['Bottom', 'Arms hang straight down behind the body'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Upper arms stay hanging' },
    end: ['Top', 'Dumbbells up, elbows still pointing down'],
    backMid: { p: 0.5, caption: 'Lower slowly to a full stretch' },
    ms: { out: 1000, hold: 300, back: 1700 },
    work: 'out',
    trace: 'dbNear',
    checks: ON_INCLINE,
    summary: 'Side view, lying back on an incline bench with the head on the left, feet flat and the arms hanging straight down. Curl both dumbbells by bending only the elbows, pause, then lower slowly to a full stretch. The upper arms keep hanging straight down.',
    motion: MOTION.elbowOnly,
  };
}

function cableOverheadTriceps(): GuideSpec {
  const b = bodyOf(v(0.0, 0.5), 15, -4);
  return {
    key: 'cable-overhead-triceps-extension',
    props: [{ id: 'cable', type: 'cable_stack', x: -0.55, pulleyY: 0.14, hand: 'near', handle: 'rope', restLength: 0.5 }, { id: 'mast', type: 'frame', points: pts([-0.55, 0.01], [-0.55, 1.02]), width: 0.03 }],
    out: elbowHinge({ body: b, legs: { footNear: { x: -0.13, y: 0, planted: true }, footFar: { x: 0.12, y: 0, planted: true } }, shoulder: [172, 172], elbow: [120, 8] }),
    start: ['Bottom', 'Rope behind the head, upper arms by the ears'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Forearms swing up, upper arms still' },
    end: ['Top', 'Arms almost straight, in line with the body'],
    backMid: { p: 0.5, caption: 'Bend slowly back behind the head' },
    ms: { out: 1000, hold: 300, back: 1600 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing away from a low cable in a split stance with a slight forward lean and the rope behind the head. Straighten only the elbows until the arms are almost straight overhead, pause, then bend slowly back. The upper arms stay by the ears.',
    motion: MOTION.elbowOnly,
  };
}

/* ---------- Hanging core ---------- */

function hangingRaise(knees: boolean): GuideSpec {
  const H = v(0.03, 1.32);
  const S = v(H.x - 0.024, H.y - 0.371);
  const out = (p: number): Frame => {
    const joints = { lumbar: lerp(0, knees ? 10 : 6, p), thoracic: lerp(0, knees ? 8 : 5, p) };
    const pel = lerp(0, knees ? -24 : -17, p);
    const hip = sub(S, trunkOf({ root: { x: 0, y: 0, pelvisDeg: pel }, joints }).shoulderNear);
    // Leg angles against the room; the hip joint follows from the pelvis.
    const thigh = lerp(5, knees ? 118 : 88, p);
    const knee = lerp(knees ? 10 : 4, knees ? 100 : 8, p);
    return {
      root: { x: hip.x, y: hip.y, pelvisDeg: pel },
      joints: { ...joints, neck: lerp(0, 6, p), hipNear: thigh + pel, kneeNear: knee, ankleNear: -25, hipFar: thigh + pel - 1.5, kneeFar: knee + 1, ankleFar: -25 },
      ik: bothHands({ x: H.x, y: H.y, bend: 'cw' }),
    };
  };
  return {
    key: knees ? 'bodyweight-hanging-knee-raise' : 'bodyweight-hanging-leg-raise',
    props: [
      { id: 'post', type: 'frame', points: pts([-0.34, 0.01], [-0.34, H.y], [H.x, H.y]), width: 0.024 },
      { id: 'foot', type: 'frame', points: pts([-0.48, 0.008], [-0.12, 0.008]) },
      { id: 'bar', type: 'barbell', plates: 'none', anchor: { kind: 'fixed', x: H.x, y: H.y } },
    ],
    out,
    start: ['Bottom', 'Hang still on straight arms, legs together'],
    mid: { p: 0.5, label: 'Halfway', caption: knees ? 'Knees rise in front, no swing' : 'Straight legs rise in front, no swing' },
    end: ['Top', knees ? 'Knees above the hips, hips curled up a little' : 'Legs level with the floor, arms straight'],
    backMid: { p: 0.5, caption: 'Lower slowly without swinging' },
    ms: { out: knees ? 1000 : 1100, hold: knees ? 400 : 300, back: knees ? 1500 : 1700 },
    work: 'out',
    checks: { planted: [] },
    summary: knees
      ? 'Side view, hanging still from a bar with straight arms. Raise the bent knees above hip height and curl the hips up a little, pause, then lower slowly without swinging. The shoulders stay under the bar.'
      : 'Side view, hanging still from a bar with straight arms and the legs together. Raise the nearly straight legs until they are level with the floor, pause, then lower slowly without swinging. The shoulders stay under the bar.',
    motion: { main: [{ point: knees ? 'kneeNear' : 'ankleNear' }], primary: ['hipNear'], pairs: [] },
  };
}

/* ---------- Squats, hinges and bridge ---------- */

function bodyweightSquat(): GuideSpec {
  const move = (p: number): Frame => {
    const hip = hipFrom(ANKLE, through(5, 21, 31)(p), lerp(12, 119, p));
    const pose = (lean: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.5, shoulderNear: 88 + lean, elbowNear: 2, shoulderFar: 88 + lean, elbowFar: 2 } });
    // The arms balance the hips, so the shoulders stay over mid-foot.
    const lean = solve((l) => trunkOf(pose(l)).shoulderNear.x - lerp(0.0, 0.055, p), -10, 70);
    return { ...pose(lean), ik: flatFeet(0, 0, 0.006) };
  };
  return {
    key: 'bodyweight-squat',
    props: [],
    out: timedBy(move, (f) => f.root.y, 0.5),
    start: ['Start', 'Stand tall, arms out in front, feet flat'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips and knees bend together' },
    end: ['Bottom', 'Thighs about level, heels flat, back straight'],
    backMid: { p: 0.5, caption: 'Push through the whole foot to stand' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing tall with the arms held out in front. Bend the hips and knees together until the thighs are about level with the floor, heels flat and back straight, then stand up. The arms stay at shoulder height.',
    motion: HIP_KNEE,
  };
}

function smithSquat(): GuideSpec {
  const barX = -0.045;
  const move = timedBy(squat({ shin: [2, 24], knee: [12, 112], barX, neck: [-2, -12] }), (f) => f.root.y, 0.85);
  const low = onTrunk(trunkOf(move(1)), 'thorax', 0.97, -0.06);
  return {
    key: 'smith-machine-squat',
    props: [...smithFrame(barX, 1.12, low.y - 0.045), ...barbell('large', { kind: 'segment', segment: 'thorax', at: 0.97, front: -0.06 })],
    out: move,
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    projection: { armNear: 0.8, armFar: 0.8, forearmNear: 0.68, forearmFar: 0.68 },
    start: ['Start', 'Bar on the upper back, feet a little in front'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips and knees bend together' },
    end: ['Bottom', 'Thighs about level, heels flat, torso tall'],
    backMid: { p: 0.5, caption: 'Drive straight up on the rails' },
    ms: { out: 1600, hold: 200, back: 1100 },
    work: 'back',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.006, planted: ['footNear', 'footFar'] },
    summary: 'Side view in a Smith machine, facing right, the bar on the upper back and the feet a little in front of it. Bend the hips and knees together until the thighs are about level, heels flat, then drive up. The bar runs straight up and down its rails.',
    motion: { main: [{ prop: 'bar' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

function trapBarDeadlift(): GuideSpec {
  const x = 0.03;
  const at = (shin: number, knee: number, lean: number): Frame => {
    const hip = hipFrom(ANKLE, shin, knee);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.25 } };
  };
  const barY = (f: Frame): number => { const S = trunkOf(f).shoulderNear; return S.y - Math.sqrt(0.3745 ** 2 - (x - S.x) ** 2); };
  const floorLean = solve((l) => barY(at(22, 90, l)) - 0.126, 25, 85);
  const [shin, knee, lean] = [through(22, 13, 3), through(90, 48, 8), through(floorLean, 34, 2)];
  const move = timedBy((p) => at(shin(p), knee(p), lean(p)), barY, 0.9);
  return {
    key: 'trap-bar-deadlift',
    props: barbell('large', { kind: 'hang', x, elbowDeg: 4 }, { bar: 'trap' }),
    out: (p) => ({ ...move(p), ik: { ...flatFeet(0), ...bothHands({ prop: 'bar', bend: 'cw' }) } }),
    samples: EVEN,
    drive: { joint: 'legNear', solves: 'root.xy' },
    start: ['Start', 'Stand inside the bar, back flat, arms straight'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips and shoulders rise together' },
    end: ['Top', 'Stand tall, handles at the sides of the thighs'],
    backMid: { p: 0.5, caption: 'Hips back and down, bar beside the legs' },
    ms: { startHold: 200, out: 1200, hold: 300, back: 1300 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.002, planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing inside a trap bar with the plates on the floor, hips and knees bent, back flat and arms straight. Push the floor away so the hips and shoulders rise together, stand tall, then lower the bar the same way beside the legs.',
    motion: { main: [{ prop: 'bar' }], primary: ['pelvis', 'hipNear', 'kneeNear'], pairs: [] },
  };
}

function gluteBridge(): GuideSpec {
  const g = bridge({ shoulder: v(-0.25, 0.082), kneeTop: 90, hands: 'floor' });
  return {
    key: 'bodyweight-glute-bridge',
    props: mat(-0.5, 1.2),
    out: g.move,
    start: ['Bottom', 'Hips on the floor, knees bent, feet flat'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Hips rise, upper back and feet stay down' },
    end: ['Top', 'Straight line from shoulders to knees'],
    backMid: { p: 0.5, caption: 'Lower slowly to the floor' },
    ms: { out: 1000, hold: 700, back: 1400 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'head', on: 'floor' }, { part: 'trunk', on: 'floor', during: [0, 0.05] }], romProfile: 'adult-inclined' },
    summary: 'Side view, lying face up with the head on the left, knees bent, feet flat and the arms by the sides. Push through the heels until the body is straight from shoulders to knees, squeeze, then lower slowly. The ribs stay down.',
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

function seatedLegPress(): GuideSpec {
  const lean = -20;
  const hipY = 0.36;
  const contact = v(0.42, 0.36);
  const soleDeg = -72;
  const foot = { x: contact.x, y: contact.y, soleDeg, planted: true };
  const n = fromUp(soleDeg);
  const ankle = add(contact, scale(n, R.foot.ankleHeight));
  const hipAt = (knee: number): Vec => {
    const d = Math.sqrt(R.thigh ** 2 + R.shank ** 2 + 2 * R.thigh * R.shank * Math.cos((knee * Math.PI) / 180));
    return v(ankle.x - Math.sqrt(d * d - (ankle.y - hipY) ** 2), hipY);
  };
  const h0 = hipAt(92);
  const ridesFrom: [number, number] = [r4(h0.x), r4(h0.y)];
  const back = add(add(h0, scale(fromUp(lean), 0.45)), scale(frontOf(lean), -BACK_DEPTH));
  const along = v(n.y, -n.x);
  const grip = v(h0.x + 0.05, hipY - 0.045);
  return {
    key: 'machine-seated-leg-press',
    props: [
      { id: 'rail', type: 'frame', points: pts([-0.42, 0.18], [contact.x + 0.07, 0.18]), width: 0.024 },
      { id: 'legA', type: 'frame', points: pts([-0.38, 0.18], [-0.38, 0.008], [contact.x + 0.07, 0.008], [contact.x + 0.07, 0.18]) },
      { id: 'legB', type: 'frame', points: pts([contact.x + 0.07, 0.18], [contact.x + 0.05, contact.y]) },
      { id: 'plate', type: 'cushion', x: r4(contact.x - along.x * 0.09), y: r4(contact.y - along.y * 0.09), length: 0.27, angleDeg: r4((Math.atan2(along.y, along.x) * 180) / Math.PI), thickness: 0.02 },
      { id: 'seat', type: 'cushion', x: r4(h0.x - 0.06), y: r4(hipY - SIT), length: 0.17, angleDeg: 0, ridesFrom },
      { id: 'carriage', type: 'cushion', x: r4(h0.x - 0.02), y: 0.192, length: 0.1, angleDeg: 90, thickness: 0.05, solid: false, ridesFrom },
      { id: 'back', type: 'cushion', x: r4(back.x), y: r4(back.y), length: 0.43, angleDeg: -90 - lean, ridesFrom },
    ],
    out: timedBy((p) => {
      const hip = hipAt(lerp(92, 11, p));
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: 10 } };
      const H = add(hip, sub(grip, h0));
      return { ...f, ik: { footNear: foot, footFar: foot, ...bothHands({ x: H.x, y: H.y, bend: 'cw' }) } };
    }, (f) => f.root.x, 0.9),
    samples: EVEN,
    start: ['Bent', 'Knees about 90°, feet flat, back on the pad'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Knees and hips open together, heels down' },
    end: ['Pressed out', 'Legs almost straight, knees not locked'],
    backMid: { p: 0.5, caption: 'Bend slowly as the seat slides back in' },
    ms: { out: 1200, hold: 200, back: 1600 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated in a leg press with the back on the pad and the feet flat on a fixed plate. Push until the legs are almost straight and the seat has slid back, then bend slowly to about 90 degrees. The hips and back stay on the pads.',
    motion: { main: [{ point: 'hip' }], primary: ['kneeNear', 'hipNear'], pairs: [] },
  };
}

function bodyweightCalf(): GuideSpec {
  const raise = timedBy(calfRaise({ ball: v(0, 0), sole: [0, 36], barX: -0.05, knee: 7 }), (f) => f.root.y);
  const wall = 0.3;
  const S0 = trunkOf(raise(0)).shoulderNear;
  const H = v(wall - 0.022, S0.y + 0.03);
  return {
    key: 'bodyweight-calf-raise',
    props: [{ id: 'wall', type: 'block', x: wall, y: 0, w: 0.05, h: 1.05, layer: 'back' }],
    out: (p) => {
      const f = raise(p);
      const a = arm3(trunkOf(f).shoulderNear, H, SHOULDER_Z, 0.12, [-0.2, -1, 0.2]);
      return { ...f, ik: { ...f.ik, ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    },
    start: ['Bottom', 'Stand tall, feet flat, fingertips on the wall'],
    end: ['Top', 'Heels as high as they go, knees still'],
    backMid: { p: 0.5, caption: 'Lower slowly until the heels touch' },
    ms: { startHold: 200, out: 900, hold: 600, back: 1600 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'] },
    summary: 'Side view, standing tall with the feet flat and the fingertips on a wall for balance. Rise onto the balls of the feet as high as possible with the knees still, pause, then lower slowly until the heels touch the floor.',
    motion: { main: [{ point: 'hip' }], primary: ['ankleNear'], pairs: [] },
  };
}

export const BATCH_03B: readonly (() => GuideSpec)[] = [
  seatedOverheadPress, standingDumbbellPress, smithBench, invertedRow, neutralPulldown, straightArmPulldown, dumbbellChestRow, machineRow,
  cableCurl, inclineCurl, cableOverheadTriceps, () => hangingRaise(true), () => hangingRaise(false),
  bodyweightSquat, smithSquat, trapBarDeadlift, gluteBridge, seatedLegPress, bodyweightCalf,
];
