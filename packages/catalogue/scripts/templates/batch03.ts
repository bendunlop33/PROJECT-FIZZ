/** Batch 03 (work in progress, not in the index: no guide is built from it yet): one spec per exercise. Numbers follow each entry's guide brief. */
import { add, dist, fromDown, fromUp, scale, sub, v, type Vec } from '../../src/figure/math.ts';
import { ankleOnBall, angleOf, arcBetween, arm3, BACK_DEPTH, bothArms, bothHands, circleThrough, flatFeet, FORE, frontOf, hipFrom, lerp, mix, onTrunk, polar, r4, R, SHOULDER_Z, solve, timedBy, trunkOf, UPPER, type Frame, type GuideSpec, type Ik } from './kit.ts';
import { backRest, barbell, dumbbells, flatBench, mat, pts, seat, smithFrame, type Props } from './equipment.ts';
import { uprightRow } from './batch01.ts';
import { bodyOf, SEATED, SIT, SUPINE_NECK, trunk } from './common.ts';
import { bridge, elbowHinge, handPath, hipThrust, MOTION, palmArm, pushUp, reach } from './families.ts';

type Lever = Extract<Props[number], { type: 'lever' }>;
const lever = (pivot: Vec, rest: Omit<Lever, 'id' | 'type' | 'pivotX' | 'pivotY'>): Lever => ({ id: 'arm', type: 'lever', pivotX: r4(pivot.x), pivotY: r4(pivot.y), ...rest });
const NEAR_HAND = { kind: 'hand', hand: 'near' } as const;

/* ---------- Press ---------- */

function pinPress(): GuideSpec {
  const b = bodyOf(v(0.12, 0.308), -90, SUPINE_NECK);
  const t = trunk(b);
  const low = add(onTrunk(t, 'thorax', 0.3, 0.09), v(0, 0.026));
  const top = reach(t.shoulderNear, 180, 0.2, 0.98);
  const pinY = low.y - 0.019;
  return {
    key: 'barbell-pin-press',
    props: [
      { id: 'rackA', type: 'frame', points: pts([-0.42, 0.01], [-0.42, 0.98]), width: 0.022, faint: true },
      { id: 'rackB', type: 'frame', points: pts([0.17, 0.01], [0.17, 0.98]), width: 0.022, faint: true },
      { id: 'pin', type: 'block', x: -0.42, y: r4(pinY - 0.02), w: 0.59, h: 0.02, layer: 'back', solid: false },
      ...flatBench(-0.45, 0.7, 0.24),
      ...barbell('large'),
    ],
    out: handPath({ body: b, legs: { footNear: { x: 0.337, y: 0, planted: true }, footFar: { x: 0.325, y: 0, planted: true } }, hand: (p) => mix(top, low, p), gripZ: 0.2, toward: (p) => [lerp(0.5, 0.08, p), -1, 0.35], prop: 'bar' }),
    start: ['Lockout', 'Arms straight, bar over the shoulders'],
    end: ['On the pins', 'Bar rests on the pins; body stays tight'],
    backMid: { p: 0.5, caption: 'Press up from a dead stop' },
    ms: { out: 1500, hold: 1000, back: 1000 },
    work: 'back',
    trace: 'bar',
    focus: { adjust: { chest: { s: [0.2, 0.86], d: 0.8 } } },
    checks: { barProp: 'bar', barDriftMax: 0.12, planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'bench' }, { part: 'head', on: 'bench' }] },
    summary: 'Side view in a power rack, lying on a flat bench with the head on the left. Lower the bar from straight arms until it rests on the pins just above the chest, let it stop fully while the body stays tight, then press it back up over the shoulders.',
    motion: MOTION.press,
  };
}

function machineInclinePress(): GuideSpec {
  const b = bodyOf(v(0, 0.3), -35);
  const t = trunk(b);
  const start = onTrunk(t, 'thorax', 0.62, 0.095);
  const end = reach(t.shoulderNear, 150, 0.15, 0.97);
  const arc = arcBetween(start, end, 0.42);
  return {
    key: 'machine-incline-chest-press',
    props: [
      ...seat(-0.05, 0.25, 0.3 - SIT),
      ...backRest(b.hip, b.lean, 0, 0.5),
      { id: 'mast', type: 'frame', points: pts([arc.pivot.x, 0.01], [arc.pivot.x, arc.pivot.y]), width: 0.024 },
      { id: 'mastFoot', type: 'frame', points: pts([arc.pivot.x - 0.08, 0.008], [0, 0.008]) },
      lever(arc.pivot, { end: NEAR_HAND, tip: 'handle' }),
    ],
    out: handPath({ body: b, legs: SEATED, hand: arc.at, gripZ: 0.16, toward: (p) => [lerp(-0.1, 0.3, p), -1, 0.45], prop: null }),
    start: ['Start', 'Handles level with the upper chest, feet flat'],
    end: ['Lockout', 'Arms straight, shoulder blades on the pad'],
    backMid: { p: 0.5, caption: 'Return slowly to a light stretch' },
    ms: { out: 1000, hold: 200, back: 2000 },
    work: 'out',
    trace: 'arm',
    focus: { adjust: { upper_chest: { s: [0.55, 0.95], d: 0.7 } } },
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'back' }, { part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated against the reclined pad of an incline chest press, feet flat. Press the handles up and forward from the upper chest until the arms are straight, then return slowly. The shoulder blades and hips stay on the pad.',
    motion: MOTION.pressGrip,
  };
}

function declinePushUp(): GuideSpec {
  const benchY = 0.3;
  const g = pushUp({ ball: v(0, benchY), handY: 0, angle: [null, -13.5], gripZ: 0.17 });
  return {
    key: 'bodyweight-decline-push-up',
    facing: 'left',
    props: [...flatBench(-0.34, 0.46, benchY)],
    out: g.move,
    start: ['Top', 'Feet on the bench, body in one straight line'],
    end: ['Bottom', 'Chest just above the floor, elbows angled back'],
    backMid: { p: 0.5, caption: 'Push the floor away, hips in line' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar'], romProfile: 'adult-inclined' },
    summary: 'Side view, head on the left, hands on the floor and feet on a flat bench. Lower the chest to just above the floor with the elbows angled back, then push back up to straight arms. The body stays straight from head to heels.',
    motion: { main: [{ point: 'shoulderNear' }], primary: ['elbowNear'], pairs: [] },
  };
}

/* ---------- Rows ---------- */

/** A lever row: hands hang from the shoulders and pull the bar up its arc about a pivot behind the feet. */
function leverRow(o: { body: { hip: Vec; lean: number; neck: number }; legs: Ik; pivot: Vec; gripZ: number; belly: Vec; share: number; toward: readonly [number, number, number] }): { move: (p: number) => Frame; hang: Vec } {
  const S = trunk(o.body).shoulderNear;
  const hang = reach(S, 0, o.gripZ, o.share);
  const r = dist(hang, o.pivot);
  const ang = (q: Vec): number => (Math.atan2(q.y - o.pivot.y, q.x - o.pivot.x) * 180) / Math.PI;
  const [a0, a1] = [ang(hang), ang(o.belly)];
  return { hang, move: handPath({ body: o.body, legs: o.legs, hand: (p) => polar(o.pivot, r, lerp(a0, a1, p)), gripZ: o.gripZ, toward: o.toward, prop: null }) };
}

function tBarRow(): GuideSpec {
  const hip = hipFrom(v(0, R.foot.ankleHeight), 6, 30);
  const b = bodyOf(hip, 48, -16);
  const t = trunk(b);
  const pivot = v(-0.72, 0.03);
  const row = leverRow({ body: b, legs: flatFeet(0), pivot, gripZ: SHOULDER_Z, belly: onTrunk(t, 'lumbar', 0.75, 0.1), share: 0.985, toward: [-1, 0.4, 0.25] });
  return {
    key: 'barbell-t-bar-row',
    props: [
      { id: 'landmine', type: 'block', x: -0.77, y: 0, w: 0.1, h: 0.022, layer: 'back', solid: false },
      lever(pivot, { end: NEAR_HAND, tip: 'handle', plates: 'medium', platesAt: 1.16 }),
    ],
    out: row.move,
    start: ['Hang', 'Hinged forward, flat back, arms straight'],
    end: ['Top', 'Handle to the belly, elbows past the body'],
    backMid: { p: 0.5, caption: 'Lower to straight arms, torso still' },
    ms: { out: 900, hold: 300, back: 1500 },
    work: 'out',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, straddling a loaded bar whose far end pivots on the floor behind, hinged forward with a flat back. Pull the handle up to the belly with the elbows close to the body, pause, then lower to straight arms. The torso angle stays fixed.',
    motion: MOTION.pressGrip,
  };
}

function chestSupportedRow(): GuideSpec {
  const floorY = 0.07;
  const lean = 50;
  const hip = hipFrom(v(0, floorY + R.foot.ankleHeight), 12, 20);
  const b = bodyOf(hip, lean, -14);
  const t = trunk(b);
  const pivot = v(-0.42, 0.13);
  const row = leverRow({ body: b, legs: flatFeet(0, floorY), pivot, gripZ: 0.15, belly: onTrunk(t, 'thorax', 0.05, 0.13), share: 0.985, toward: [-1, 0.5, 0.5] });
  const pad = add(add(hip, scale(fromUp(lean), 0.125)), scale(frontOf(lean), 0.068));
  return {
    key: 'machine-chest-supported-t-bar-row',
    facing: 'left',
    props: [
      { id: 'platform', type: 'block', x: -0.12, y: 0, w: 0.28, h: floorY },
      { id: 'chestPad', type: 'cushion', x: r4(pad.x), y: r4(pad.y), length: 0.15, angleDeg: 90 - lean },
      { id: 'post', type: 'frame', points: pts([pad.x + 0.09, pad.y - 0.01], [pad.x + 0.24, 0.008], [-0.46, 0.008]) },
      lever(pivot, { end: NEAR_HAND, tip: 'handle', plates: 'small', platesAt: 1.17 }),
    ],
    out: row.move,
    start: ['Stretch', 'Chest on the pad, arms hanging straight'],
    end: ['Top', 'Elbows past the body, chest still on the pad'],
    backMid: { p: 0.5, caption: 'Lower to a full stretch' },
    ms: { out: 1000, hold: 400, back: 1500 },
    work: 'out',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'chestPad' }] },
    summary: 'Side view with the head on the left, standing on the platform of a T-bar row machine with the chest on its angled pad. Pull the handles up and back until the elbows pass the body, pause, then lower to a full stretch. The chest stays on the pad.',
    motion: MOTION.pressGrip,
  };
}

/* ---------- Hanging and kneeling pulls ---------- */

function scapularPullUp(): GuideSpec {
  const H = v(0.02, 1.3);
  const S = v(H.x - 0.03, H.y - 0.373);
  const out = (p: number): Frame => {
    const lift = lerp(0.036, -0.026, p);
    const lean = lerp(-1, -4, p);
    const at = trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean }, shoulderLift: lift }).shoulderNear;
    const hip = sub(S, at);
    const legs = { hip: 5, knee: 10, ankle: -28 };
    return {
      root: { x: hip.x, y: hip.y, pelvisDeg: lean },
      shoulderLift: lift,
      joints: { neck: lerp(0, -4, p), hipNear: legs.hip, kneeNear: legs.knee, ankleNear: legs.ankle, hipFar: legs.hip - 2, kneeFar: legs.knee + 2, ankleFar: legs.ankle },
      ik: bothHands({ x: H.x, y: H.y }),
    };
  };
  return {
    key: 'bodyweight-scapular-pull-up',
    props: [
      { id: 'post', type: 'frame', points: pts([-0.34, 0.01], [-0.34, 1.36], [H.x, 1.36], [H.x, H.y]), width: 0.024 },
      { id: 'foot', type: 'frame', points: pts([-0.48, 0.008], [-0.12, 0.008]) },
      { id: 'bar', type: 'barbell', plates: 'none', anchor: { kind: 'fixed', x: H.x, y: H.y } },
    ],
    out,
    start: ['Hang', 'Straight arms, shoulders up by the ears'],
    end: ['Pulled down', 'Shoulders down, arms still straight'],
    backMid: { p: 0.5, caption: 'Let the shoulders rise slowly' },
    ms: { out: 900, hold: 800, back: 1500 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view, hanging from a bar with straight arms and the shoulders up by the ears. Draw the shoulders down so the body rises a few centimetres with the arms still straight, hold, then let the shoulders rise slowly. The legs stay still.',
    motion: { main: [{ point: 'hip' }], primary: [], pairs: [] },
  };
}

/** Kneeling on both shins: knee at the origin, thigh tilted `back` degrees behind upright. */
const KNEE = v(0, 0.036);
const kneel = (back: number, lean: number): { hip: Vec; joints: NonNullable<Frame['joints']> } => {
  const hip = add(KNEE, scale(fromUp(-back), R.thigh));
  const j = { hip: back + lean, knee: 90 + back + 7, ankle: -48 };
  return { hip, joints: { hipNear: j.hip, kneeNear: j.knee, ankleNear: j.ankle, hipFar: j.hip, kneeFar: j.knee, ankleFar: j.ankle } };
};

function latPrayer(): GuideSpec {
  const out = (p: number): Frame => {
    const lean = lerp(50, 18, p);
    const k = kneel(lerp(16, 8, p), lean);
    const [sh, el] = [lerp(168, 6, p), 14];
    return { root: { x: k.hip.x, y: k.hip.y, pelvisDeg: lean }, joints: { ...k.joints, neck: lerp(-10, -6, p), shoulderNear: sh, elbowNear: el, shoulderFar: sh, elbowFar: el } };
  };
  return {
    key: 'cable-lat-prayer',
    facing: 'left',
    props: [...mat(-0.36, 0.6), { id: 'cable', type: 'cable_stack', x: 0.74, pulleyY: 0.84, hand: 'near', handle: 'bar', restLength: 0.28, cableFront: true }, { id: 'mast', type: 'frame', points: pts([0.74, 0.01], [0.74, 1.0]), width: 0.03 }],
    out,
    samples: [0.25, 0.5, 0.75],
    start: ['Stretch', 'Kneel and lean forward, arms long to the cable'],
    mid: { p: 0.5, label: 'Halfway', caption: 'Sweep down in an arc, elbows nearly straight' },
    end: ['Finish', 'Handle at the thighs, chest lifted'],
    backMid: { p: 0.5, caption: 'Return slowly to the stretch' },
    ms: { out: 1000, hold: 300, back: 2000 },
    work: 'out',
    trace: 'cable',
    checks: { planted: [], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, kneeling and facing a cable column on the left, leaning forward with long arms reaching to the handle. Sweep the handle down in an arc to the thighs with nearly straight elbows as the chest lifts, pause, then return slowly to the stretch.',
    motion: { main: [{ point: 'gripNear' }], primary: ['shoulderNear'], pairs: [] },
  };
}

/* ---------- Arms ---------- */

function machinePreacher(): GuideSpec {
  const b = bodyOf(v(0, 0.36), 8, -4);
  const S = trunk(b).shoulderNear;
  const slope = 46;
  const along = fromDown(slope);
  const padTop = add(add(S, scale(along, 0.1)), scale(v(along.y, -along.x), 0.03));
  const elbow = add(S, scale(along, UPPER));
  return {
    key: 'machine-preacher-curl',
    props: [
      ...seat(-0.11, 0.17, 0.36 - SIT),
      { id: 'armPad', type: 'cushion', x: r4(padTop.x), y: r4(padTop.y), length: 0.2, angleDeg: slope - 90 },
      { id: 'padPost', type: 'frame', points: pts([padTop.x + 0.07, padTop.y - 0.13], [padTop.x + 0.07, 0.008], [padTop.x + 0.2, 0.008]), width: 0.024 },
      { id: 'padFoot', type: 'frame', points: pts([-0.14, 0.008], [padTop.x + 0.07, 0.008]) },
      lever(elbow, { end: NEAR_HAND, tip: 'handle', bow: -0.06 }),
    ],
    out: elbowHinge({ body: b, legs: flatFeet(0.2), shoulder: [slope + 8, slope + 8], elbow: [15, 122] }),
    start: ['Bottom', 'Arms nearly straight, elbows level with the pivot'],
    end: ['Top', 'Forearms about vertical, upper arms on the pad'],
    backMid: { p: 0.5, caption: 'Lower slowly, upper arms down' },
    ms: { out: 1000, hold: 400, back: 2000 },
    work: 'out',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'armNear', on: 'armPad' }, { part: 'trunk', on: 'seat' }], besideProps: ['armFar'] },
    summary: 'Side view, seated at a preacher curl machine with the upper arms along the angled pad and the elbows level with the pivot. Curl the handles until the forearms are about vertical, pause, then lower slowly. The upper arms stay on the pad.',
    motion: MOTION.elbowOnly,
  };
}

function benchDip(): GuideSpec {
  const handY = 0.24;
  const hand = v(-0.095, handY);
  const wrist = v(hand.x - R.palm.back, handY + R.palm.up);
  const sx = 0.0;
  const topY = wrist.y + Math.sqrt(((UPPER + R.forearm) * 0.985) ** 2 - (sx - wrist.x) ** 2);
  const lowY = topY - 0.112;
  const out = (p: number): Frame => {
    const lean = lerp(-1, 3, p);
    const at = trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear;
    const S = v(sx, lerp(topY, lowY, p));
    const hip = sub(S, at);
    const a = palmArm(S, wrist, SHOULDER_Z, [-1, 0, 0]);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean }, ik: { ...flatFeet(0.255), ...bothHands({ x: hand.x, y: hand.y, contact: 'palm', bend: a.bend }) }, projection: a.projection };
  };
  return {
    key: 'bodyweight-bench-dip',
    props: flatBench(-0.52, 0.445, handY),
    out,
    start: ['Top', 'Arms straight, hips just in front of the bench'],
    end: ['Bottom', 'Elbows about 90°, pointing straight back'],
    backMid: { p: 0.5, caption: 'Press up, back close to the bench' },
    ms: { out: 1500, hold: 200, back: 1000 },
    work: 'back',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'] },
    summary: 'Side view, hands on the edge of a flat bench behind the hips, knees bent and feet flat. Lower the hips straight down close to the bench until the elbows are bent about 90 degrees and point back, then press up to straight arms.',
    motion: { main: [{ point: 'hip' }], primary: ['elbowNear'], pairs: [] },
  };
}

/* ---------- Hips ---------- */

const loadAt = (hip: Vec, lean: number, front = 0.08): Vec => add(add(hip, scale(fromUp(lean), 0.15 * R.pelvis)), scale(frontOf(lean), front));

function smithHipThrust(): GuideSpec {
  const edge = v(0, 0.24);
  const x = 0.235;
  const g = hipThrust(edge, -56, (hip, lean) => loadAt(hip, lean).x - x);
  const lowY = loadAt(g.hipAt(-56), -56).y;
  return {
    key: 'smith-machine-hip-thrust',
    props: [
      ...smithFrame(x, 0.95, lowY - 0.05),
      { id: 'bench', type: 'cushion', x: -0.16, y: 0.24, length: 0.18, angleDeg: 0 },
      { id: 'benchLeg', type: 'frame', points: pts([-0.07, 0.19], [-0.07, 0.008]) },
      { id: 'benchFoot', type: 'frame', points: pts([-0.14, 0.008], [0, 0.008]) },
      ...barbell('large', { kind: 'segment', segment: 'pelvis', at: 0.15, front: 0.08 }),
    ],
    out: (p) => {
      const f = g.move(p);
      return { ...f, ik: { ...f.ik, ...bothHands({ prop: 'bar', bend: 'cw' }) } };
    },
    start: ['Bottom', 'Upper back on the bench, bar on the hip crease'],
    end: ['Top', 'Level from knees to shoulders, shins vertical'],
    backMid: { p: 0.5, caption: 'Lower the hips under control' },
    ms: { out: 1000, hold: 600, back: 1500 },
    work: 'out',
    trace: 'bar',
    checks: { barProp: 'bar', barDriftMax: 0.004, planted: ['footNear', 'footFar'], rests: [{ part: 'trunk', on: 'bench' }], romProfile: 'adult-inclined' },
    summary: 'Side view, upper back on the edge of a bench in a Smith machine, knees bent, feet flat and the bar across the hip crease. Drive the hips up until the body is level from knees to shoulders with the shins vertical, squeeze, then lower under control.',
    motion: { main: [{ prop: 'bar' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

function machineHipThrust(): GuideSpec {
  const edge = v(0, 0.24);
  const pivot = v(0.66, 0.24);
  const radius = 0.44;
  const g = hipThrust(edge, -60, (hip, lean) => dist(loadAt(hip, lean, 0.095), pivot) - radius);
  return {
    key: 'machine-hip-thrust',
    props: [
      { id: 'pad', type: 'cushion', x: -0.17, y: 0.24, length: 0.19, angleDeg: 0 },
      { id: 'padLeg', type: 'frame', points: pts([-0.075, 0.19], [-0.075, 0.008], [0.66, 0.008], [0.66, 0.24]) },
      lever(pivot, { end: { kind: 'segment', segment: 'pelvis', at: 0.15, front: 0.095 }, tip: 'roller', tipR: 0.032 }),
    ],
    out: g.move,
    start: ['Bottom', 'Upper back on the pad, hips low, feet flat'],
    end: ['Top', 'Level from knees to shoulders, ribs down'],
    backMid: { p: 0.5, caption: 'Lower the hips under control' },
    ms: { out: 1000, hold: 600, back: 1500 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], rests: [{ part: 'trunk', on: 'pad' }], romProfile: 'adult-inclined' },
    summary: 'Side view, upper back on the pad of a hip thrust machine with its roller across the hips, knees bent and feet flat. Drive the hips up until the body is level from knees to shoulders, squeeze, then lower under control. The ribs stay down.',
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

function singleLegBridge(): GuideSpec {
  const g = bridge({ shoulder: v(-0.25, 0.082), kneeTop: 90, hands: 'floor', farLegUp: true });
  return {
    key: 'bodyweight-single-leg-glute-bridge',
    props: mat(-0.5, 1.2),
    out: g.move,
    start: ['Bottom', 'Near foot flat, far knee drawn to the chest'],
    end: ['Top', 'Straight from shoulders to the near knee'],
    backMid: { p: 0.5, caption: 'Lower with the hips level' },
    ms: { out: 900, hold: 600, back: 1400 },
    work: 'out',
    checks: { planted: ['footNear'], rests: [{ part: 'head', on: 'floor' }, { part: 'trunk', on: 'floor', during: [0, 0.05] }], romProfile: 'adult-inclined' },
    summary: 'Side view, lying face up with the head on the left, near foot flat and the far knee drawn up. Push through the near heel until the body is straight from shoulders to knee, squeeze with the hips level, then lower slowly.',
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

/* ---------- Calf ---------- */

function singleLegCalf(): GuideSpec {
  const step = 0.09;
  const ball = v(0, step);
  const rail = v(0.27, 0.72);
  const out = (p: number): Frame => {
    const sole = lerp(-14, 32, p);
    const ankle = ankleOnBall(ball, sole);
    const at = (shin: number): Frame => {
      const hip = hipFrom(ankle, shin, 8);
      const lean = shin * 0.6;
      return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.8 } };
    };
    // The trunk stays over the ball of the foot.
    const shin = solve((s) => trunkOf(at(s)).shoulderNear.x - 0.02, -20, 30);
    const f = at(shin);
    const lean = f.root.pelvisDeg;
    const S = trunkOf(f).shoulderNear;
    const a = arm3(S, rail, SHOULDER_Z, SHOULDER_Z, [-0.3, -1, 0]);
    return {
      ...f,
      joints: { ...f.joints, hipFar: lean + 2, kneeFar: 62, ankleFar: -25, shoulderNear: lean + 2, elbowNear: 6 },
      ik: { footNear: { x: ball.x, y: ball.y, soleDeg: sole, pivot: 'ball', planted: true }, handFar: { x: rail.x, y: rail.y, bend: a.bend } },
    };
  };
  return {
    key: 'bodyweight-single-leg-calf-raise',
    props: [
      { id: 'step', type: 'block', x: -0.03, y: 0, w: 0.2, h: step },
      { id: 'rail', type: 'frame', points: pts([rail.x, 0.01], [rail.x, rail.y]), width: 0.018 },
      { id: 'railTop', type: 'frame', points: pts([rail.x - 0.03, rail.y], [rail.x + 0.1, rail.y]), width: 0.018 },
      { id: 'railFoot', type: 'frame', points: pts([rail.x - 0.05, 0.008], [rail.x + 0.1, 0.008]) },
    ],
    out: timedBy(out, (f) => f.root.y),
    start: ['Bottom', 'One foot on the step, heel below the edge'],
    end: ['Top', 'Heel high, knee still, hand only for balance'],
    backMid: { p: 0.5, caption: 'Lower slowly to the stretch' },
    ms: { startHold: 300, out: 900, hold: 600, back: 1800 },
    work: 'out',
    checks: { planted: ['footNear'], besideProps: ['legNear', 'legFar', 'armFar'] },
    summary: 'Side view, standing on one foot with its ball on the edge of a step, the other foot lifted behind and one hand on a rail. Let the heel sink below the step, rise as high as possible, pause and lower slowly. Only the ankle moves.',
    motion: { main: [{ point: 'hip' }], primary: ['ankleNear'], pairs: [] },
  };
}

/* ---------- Core ---------- */

function captainsChair(): GuideSpec {
  const S = v(0.012, 0.98);
  const out = (p: number): Frame => {
    const pel = lerp(0, -18, p);
    const joints = { lumbar: lerp(0, 9, p), thoracic: lerp(0, 9, p), neck: 0 };
    const at = trunkOf({ root: { x: 0, y: 0, pelvisDeg: pel }, joints }).shoulderNear;
    const hip = sub(S, at);
    const [h, k] = [lerp(5, 112, p), lerp(10, 100, p)];
    return {
      root: { x: hip.x, y: hip.y, pelvisDeg: pel },
      joints: { ...joints, hipNear: h, kneeNear: k, ankleNear: -20, hipFar: h - 2, kneeFar: k, ankleFar: -20, shoulderNear: 6, elbowNear: 84, shoulderFar: 6, elbowFar: 84 },
    };
  };
  const elbow = add(S, scale(fromDown(6), UPPER));
  return {
    key: 'bodyweight-captains-chair-knee-raise',
    props: [
      { id: 'back', type: 'cushion', x: r4(S.x - 0.012 - BACK_DEPTH), y: 1.03, length: 0.36, angleDeg: -90 },
      { id: 'post', type: 'frame', points: pts([-0.135, 1.0], [-0.135, 0.008]), width: 0.026 },
      { id: 'foot', type: 'frame', points: pts([-0.2, 0.008], [0.24, 0.008]) },
      { id: 'rest', type: 'cushion', x: r4(elbow.x + 0.045), y: r4(elbow.y - 0.024), length: 0.12, angleDeg: 0, thickness: 0.03 },
      { id: 'restArm', type: 'frame', points: pts([-0.135, elbow.y - 0.065], [elbow.x + 0.13, elbow.y - 0.065]) },
      { id: 'grip', type: 'frame', points: pts([elbow.x + FORE, elbow.y - 0.06], [elbow.x + FORE, elbow.y + 0.05]), paint: 'implement', width: 0.014 },
    ],
    out,
    start: ['Hang', 'Forearms on the rests, back on the pad'],
    end: ['Knees up', 'Knees above the hips, pelvis tipped up'],
    backMid: { p: 0.5, caption: 'Lower slowly without swinging' },
    ms: { out: 900, hold: 300, back: 1600 },
    work: 'out',
    checks: { planted: [], besideProps: ['armFar', 'legNear', 'legFar'], rests: [{ part: 'armNear', on: 'rest' }] },
    summary: 'Side view in a captain’s chair, back on the pad and forearms on the rests, legs hanging. Raise the bent knees above hip height and tip the pelvis up, pause, then lower slowly without swinging. The shoulders stay down.',
    motion: { main: [{ point: 'kneeNear' }], primary: ['hipNear', 'kneeNear'], pairs: [] },
  };
}

/** Arms flat on the floor beside a body lying face up with its shoulder joint at `S`. */
function floorArms(S: Vec, thoraxLean: number): { shoulder: number; elbow: number } {
  const drop = (Math.asin((S.y - 0.024) / (UPPER + FORE)) * 180) / Math.PI;
  return { shoulder: 90 - drop + thoraxLean, elbow: 0.5 };
}

function reverseCrunch(): GuideSpec {
  const flat = trunkOf({ root: { x: 0, y: 0.068, pelvisDeg: -90 }, joints: { neck: SUPINE_NECK } });
  const out = (p: number): Frame => {
    const roll = lerp(0, 34, p);
    const joints = { lumbar: roll * 0.55, thoracic: roll * 0.45, neck: SUPINE_NECK };
    const at = trunkOf({ root: { x: 0, y: 0, pelvisDeg: -90 - roll }, joints }).shoulderNear;
    const hip = sub(flat.shoulderNear, at);
    const h = lerp(90, 118, p);
    const arm = floorArms(flat.shoulderNear, -90);
    return {
      root: { x: hip.x, y: hip.y, pelvisDeg: -90 - roll },
      joints: { ...joints, hipNear: h, kneeNear: 90, ankleNear: -15, hipFar: h - 1, kneeFar: 90, ankleFar: -15, shoulderNear: arm.shoulder, elbowNear: arm.elbow, shoulderFar: arm.shoulder, elbowFar: arm.elbow },
    };
  };
  return {
    key: 'bodyweight-reverse-crunch',
    props: mat(-0.52, 1.0),
    out,
    start: ['Start', 'Knees over the hips, lower back on the mat'],
    end: ['Curled', 'Hips and lower back rolled up off the mat'],
    backMid: { p: 0.5, caption: 'Lower slowly to knees over hips' },
    ms: { out: 1000, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'trunk', on: 'floor' }, { part: 'head', on: 'floor' }], romProfile: 'adult-inclined' },
    summary: 'Side view, lying on the back with the head on the left, arms by the sides and the bent knees over the hips. Curl the hips and lower back up off the mat with the knee bend unchanged, pause, then lower slowly. The upper back and head stay down.',
    motion: { main: [{ point: 'kneeNear' }], primary: ['pelvis'], pairs: [] },
  };
}

function declineCrunch(): GuideSpec {
  const tilt = 25;
  const hip = v(0.08, 0.42);
  const lean = -90 - tilt;
  const surf = add(hip, scale(frontOf(lean), -BACK_DEPTH));
  const headEnd = add(surf, scale(fromUp(lean), 0.46));
  const thigh = 160;
  const knee = add(hip, scale(fromDown(thigh), R.thigh));
  const shank = fromDown(thigh - 92);
  const roller = add(add(knee, scale(shank, R.shank * 0.86)), scale(v(-shank.y, shank.x), 0.047));
  const under = add(add(knee, scale(shank, 0.06)), scale(v(-shank.y, shank.x), -0.063));
  const out = (p: number): Frame => {
    const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { lumbar: lerp(0, 7, p), thoracic: lerp(0, 28, p), neck: lerp(SUPINE_NECK, 6, p), hipNear: thigh + lean, kneeNear: 92, ankleNear: 5, hipFar: thigh + lean, kneeFar: 92, ankleFar: 5 } };
    const t = trunkOf(f);
    const H = add(t.head, scale(sub(t.neckTop, t.head), 0.15));
    const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.085, [0.35, 0.45, 1]);
    return { ...f, ik: bothHands({ x: H.x, y: H.y, bend: a.bend }), projection: bothArms(a) };
  };
  return {
    key: 'bodyweight-decline-crunch',
    props: [
      { id: 'bench', type: 'cushion', x: r4(headEnd.x), y: r4(headEnd.y), length: 0.52, angleDeg: tilt },
      { id: 'legA', type: 'frame', points: pts([headEnd.x + 0.09, headEnd.y - 0.015], [headEnd.x + 0.09, 0.008], [0.32, 0.008], [under.x, under.y]) },
      { id: 'legB', type: 'frame', points: pts([under.x, under.y], [roller.x, roller.y]) },
      { id: 'kneePad', type: 'pad', x: r4(under.x), y: r4(under.y), w: 0.06, h: 0.06 },
      { id: 'anklePad', type: 'pad', x: r4(roller.x), y: r4(roller.y), w: 0.056, h: 0.056, front: true },
    ],
    out,
    start: ['Down', 'Feet hooked, head lower than the hips'],
    end: ['Curled', 'Upper back off the pad, lower back down'],
    backMid: { p: 0.5, caption: 'Lower slowly to the pad' },
    ms: { out: 1000, hold: 400, back: 1600 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'trunk', on: 'bench' }], besideProps: ['legNear', 'legFar'], romProfile: 'adult-inclined' },
    summary: 'Side view, lying on a shallow decline bench with the head low on the left, knees bent and feet hooked under the rollers. Curl the head and upper back off the pad towards the hips, pause, then lower slowly. The lower back and hips stay down.',
    motion: { main: [{ point: 'head' }], primary: ['thoracic'], pairs: [] },
  };
}

function vUp(): GuideSpec {
  const out = (p: number): Frame => {
    const pel = lerp(-90, -62, p);
    const joints = { lumbar: lerp(4, 10, p), thoracic: lerp(8, 26, p), neck: lerp(-2, 2, p) };
    const lt = pel + joints.lumbar + joints.thoracic;
    const legs = lerp(99, 152, p);
    // Arms swing from beside the ears to beside the shins.
    const arm = lerp(256, 128, p);
    return {
      root: { x: 0, y: lerp(0.07, 0.074, p), pelvisDeg: pel },
      joints: { ...joints, hipNear: legs + pel, kneeNear: 4, ankleNear: -35, hipFar: legs + pel - 1, kneeFar: 4, ankleFar: -35, shoulderNear: arm + lt, elbowNear: 4, shoulderFar: arm + lt, elbowFar: 4 },
    };
  };
  return {
    key: 'bodyweight-v-up',
    props: mat(-0.66, 1.25),
    out,
    start: ['Hover', 'Arms and legs just off the mat, back pressed down'],
    end: ['Top', 'Balanced in a V, hands beside the shins'],
    backMid: { p: 0.5, caption: 'Lower slowly back to the hover' },
    ms: { out: 900, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: [], rests: [{ part: 'trunk', on: 'floor' }] },
    summary: 'Side view, lying on the back with the head on the left, straight arms overhead and straight legs both just off the mat. Raise the arms and legs together to meet over the hips in a V, pause, then lower slowly back to the hover.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['hipNear', 'shoulderNear'], pairs: [] },
  };
}

function abCrunchMachine(): GuideSpec {
  const hip = v(0, 0.33);
  const trunkAt = (p: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: -2 }, joints: { lumbar: lerp(0, 20, p), thoracic: lerp(0, 24, p), neck: lerp(0, 8, p) } });
  const pad = (p: number): Vec => onTrunk(trunkOf(trunkAt(p)), 'thorax', 0.72, 0.1);
  const pivot = circleThrough(pad(0), pad(0.5), pad(1));
  const roller = v(0.262 - 0.05, 0.07);
  return {
    key: 'machine-ab-crunch',
    props: [
      ...seat(-0.07, 0.27, hip.y - SIT),
      ...backRest(hip, -2, 0.02, 0.27),
      { id: 'mast', type: 'frame', points: pts([-0.2, 0.01], [-0.2, pivot.y], [pivot.x, pivot.y]), width: 0.024 },
      lever(pivot, { end: { kind: 'segment', segment: 'thorax', at: 0.72, front: 0.1 }, tip: 'roller', tipR: 0.034 }),
      { id: 'footPad', type: 'pad', x: r4(roller.x + 0.105), y: 0.1, w: 0.05, h: 0.05, front: true },
      { id: 'footBar', type: 'frame', points: pts([0.2, 0.008], [roller.x + 0.125, 0.008], [roller.x + 0.105, 0.1]) },
    ],
    out: (p) => {
      const f = trunkAt(p);
      const t = trunkOf(f);
      const H = onTrunk(t, 'thorax', 0.95, 0.135);
      const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.13, [0.1, -1, 0.5]);
      return { ...f, ik: { ...flatFeet(0.262), ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    },
    start: ['Upright', 'Sit tall, pads on the chest, feet hooked'],
    end: ['Curled', 'Ribs towards the hips, hips still on the seat'],
    backMid: { p: 0.5, caption: 'Return slowly to upright' },
    ms: { out: 1000, hold: 500, back: 1800 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar', 'armNear', 'armFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated in an ab crunch machine with the pad on the chest and the feet hooked. Round the upper back forward to bring the ribs towards the hips, squeeze, then return slowly to upright. The hips and thighs stay on the seat.',
    motion: { main: [{ point: 'c7' }], primary: ['thoracic'], pairs: [] },
  };
}

function backExtensionMachine(): GuideSpec {
  const hip = v(0, 0.33);
  return {
    key: 'machine-back-extension',
    facing: 'left',
    props: [
      ...seat(-0.07, 0.27, hip.y - SIT),
      { id: 'mast', type: 'frame', points: pts([-0.17, 0.008], [-0.17, hip.y], [hip.x, hip.y]), width: 0.024 },
      { id: 'base', type: 'frame', points: pts([-0.22, 0.008], [0.36, 0.008]) },
      lever(hip, { end: { kind: 'segment', segment: 'thorax', at: 0.45, front: -0.1 }, tip: 'roller', tipR: 0.034 }),
    ],
    out: (p) => {
      const f: Frame = { root: { x: hip.x, y: hip.y, pelvisDeg: lerp(40, 0, p) }, joints: { neck: lerp(-10, 0, p) } };
      const t = trunkOf(f);
      // Arms crossed on the chest.
      const H = onTrunk(t, 'thorax', 0.5, 0.09);
      const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.0, [0, -0.8, 1]);
      return { ...f, ik: { ...flatFeet(0.262), ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
    },
    start: ['Forward', 'Lean from the hips, long back on the pad'],
    end: ['Upright', 'Push back to upright and stop there'],
    backMid: { p: 0.5, caption: 'Lean forward slowly, back long' },
    ms: { out: 1200, hold: 300, back: 1800 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['legNear', 'legFar'], rests: [{ part: 'trunk', on: 'seat' }] },
    summary: 'Side view, seated in a back extension machine with the roller behind the upper back and the arms crossed. From a forward lean at the hips, push back against the roller to upright with a long back, pause, then lean forward slowly.',
    motion: { main: [{ point: 'c7' }], primary: ['pelvis'], pairs: [] },
  };
}

/* ---------- Quads ---------- */

function reverseNordic(): GuideSpec {
  return {
    key: 'bodyweight-reverse-nordic',
    props: mat(-0.36, 0.6),
    out: (p) => {
      const back = lerp(0, 42, p);
      const k = kneel(back, -back);
      const f: Frame = { root: { x: k.hip.x, y: k.hip.y, pelvisDeg: -back }, joints: { ...k.joints, neck: lerp(0, 6, p) } };
      const t = trunkOf(f);
      const H = onTrunk(t, 'thorax', 0.5, 0.09);
      const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.0, [0, -0.8, 1]);
      return { ...f, ik: bothHands({ x: H.x, y: H.y, bend: a.bend }), projection: bothArms(a) };
    },
    start: ['Kneeling', 'Kneel tall, straight from knees to head'],
    end: ['Lean back', 'Lean back as one line, hips straight'],
    backMid: { p: 0.5, caption: 'Pull back up with the thighs' },
    ms: { out: 3000, hold: 300, back: 1500 },
    work: 'back',
    checks: { planted: [], rests: [{ part: 'legNear', on: 'floor' }] },
    summary: 'Side view, kneeling tall on a mat with the arms crossed on the chest. Lean back slowly from the knees with the body in one straight line from knees to head, pause at a moderate lean, then pull back up with the thighs. The hips stay straight.',
    motion: { main: [{ point: 'hip' }], primary: ['kneeNear'], pairs: [] },
  };
}

function landmineSquat(): GuideSpec {
  const ankle = v(0, R.foot.ankleHeight);
  const pivot = v(1.02, 0.03);
  const grip = (f: Frame): Vec => onTrunk(trunkOf(f), 'thorax', 0.62, 0.105);
  const at = (p: number, lean: number): Frame => {
    const hip = hipFrom(ankle, lerp(6, 36, p), lerp(12, 110, p));
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -lean * 0.5 } };
  };
  const radius = dist(grip(at(0, 14)), pivot);
  const move = (p: number): Frame => {
    // The bar end stays against the chest and on its arc: that fixes the lean.
    const lean = solve((l) => dist(grip(at(p, l)), pivot) - radius, -15, 60);
    const f = at(p, lean);
    const t = trunkOf(f);
    const H = grip(f);
    const a = arm3(t.shoulderNear, H, SHOULDER_Z, 0.03, [0.1, -1, 0.35]);
    return { ...f, ik: { ...flatFeet(0, 0, 0.006), ...bothHands({ x: H.x, y: H.y, bend: a.bend }) }, projection: bothArms(a) };
  };
  return {
    key: 'barbell-landmine-squat',
    props: [
      { id: 'landmine', type: 'block', x: 0.97, y: 0, w: 0.1, h: 0.022, layer: 'back', solid: false },
      lever(pivot, { end: NEAR_HAND, tip: 'handle', plates: 'medium', platesAt: 0.88 }),
    ],
    out: timedBy(move, (f) => f.root.y, 0.6),
    start: ['Standing', 'Stand tall, bar end held at the chest'],
    end: ['Bottom', 'Thighs about level, heels down, bar at the chest'],
    backMid: { p: 0.5, caption: 'Drive up, leaning slightly into the bar' },
    ms: { out: 1600, hold: 200, back: 1200 },
    work: 'back',
    trace: 'arm',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right towards a bar that pivots on the floor, its loaded end held at the chest. Squat until the thighs are about level with the heels down and the bar still on the chest, then drive back up with a slight lean into the bar.',
    motion: { main: [{ point: 'hip' }], primary: ['hipNear', 'kneeNear'], pairs: [['hipNear', 'kneeNear']] },
  };
}

/* ---------- Raises ---------- */

function yRaise(): GuideSpec {
  const lean = 50;
  const hip = v(0, 0.46);
  const b = bodyOf(hip, lean, -10);
  const pad = add(add(hip, scale(fromUp(lean), -0.02)), scale(frontOf(lean), 0.068));
  const out = (p: number): Frame => {
    // The arms rise forward and open out to a Y, 30 degrees each side.
    const open = (lerp(0, 30, p) * Math.PI) / 180;
    const shoulder = lerp(2, 128, p) + lean;
    const k = Math.cos(open);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: b.neck, shoulderNear: shoulder, elbowNear: 4, shoulderFar: shoulder, elbowFar: 4 }, ik: flatFeet(-0.215, 0, 0.012), projection: { armNear: k, armFar: k, forearmNear: k, forearmFar: k } };
  };
  return {
    key: 'dumbbell-incline-y-raise',
    props: [
      { id: 'pad', type: 'cushion', x: r4(pad.x), y: r4(pad.y), length: 0.31, angleDeg: 90 - lean },
      { id: 'legA', type: 'frame', points: pts([pad.x + 0.12, pad.y + 0.05], [pad.x + 0.12, 0.008]) },
      { id: 'legFoot', type: 'frame', points: pts([pad.x - 0.02, 0.008], [pad.x + 0.26, 0.008]) },
      ...dumbbells('small', 'side', true),
    ],
    out,
    start: ['Hang', 'Chest on the pad, arms hanging straight'],
    end: ['Y', 'Arms by the ears in a Y, thumbs up'],
    backMid: { p: 0.5, caption: 'Lower slowly, chest on the pad' },
    ms: { out: 1200, hold: 600, back: 1800 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'], besideProps: ['armNear', 'armFar'], rests: [{ part: 'trunk', on: 'pad' }] },
    summary: 'Side view, lying chest-down on an incline bench with the head on the right and light dumbbells hanging. Raise the straight arms forward and out into a Y, in line with the body with the thumbs up, pause, then lower slowly. The chest stays on the pad.',
    motion: MOTION.shoulderOnly,
  };
}

/* ---------- Standing front views ---------- */

const FRONT_HIP = v(0, 0.527);
const frontFeet = (half: number): Ik => ({ footNear: { x: half, y: 0, planted: true }, footFar: { x: -half, y: 0, planted: true } });

/** Side bend in a front view: the pelvis stays, the spine bends towards the figure's right (screen left) for negative angles. The right arm hangs long; the left hand is on the hip. */
function sideBend(bend: readonly [number, number], hang: (S: Vec, p: number) => Vec): (p: number) => Frame {
  return (p) => {
    const a = lerp(bend[0], bend[1], p);
    const f: Frame = { root: { x: FRONT_HIP.x, y: FRONT_HIP.y, pelvisDeg: 0 }, joints: { lumbar: a * 0.5, thoracic: a * 0.5, neck: -a * 0.35 } };
    const t = trunkOf(f, 'front');
    const H = hang(t.shoulderFar, p);
    const onHip = v(0.104, 0.555);
    const n = arm3(t.shoulderNear, onHip, 0, 0.03, [1, 0, -0.25]);
    return { ...f, ik: { ...frontFeet(0.09), handFar: { x: H.x, y: H.y, bend: 'cw' }, handNear: { x: onHip.x, y: onHip.y, bend: n.bend } }, projection: { armNear: n.k.arm, forearmNear: n.k.fore } };
  };
}

function dumbbellSideBend(): GuideSpec {
  return {
    key: 'dumbbell-side-bend',
    view: 'front',
    legGroove: 'wide',
    props: [{ id: 'db', type: 'dumbbell', size: 'medium', seen: 'end', anchor: { kind: 'hand', hand: 'far' } }],
    out: sideBend([0, -25], (S, p) => {
      const x = S.x - lerp(0.045, 0.012, p);
      return v(x, S.y - Math.sqrt(0.374 ** 2 - (x - S.x) ** 2));
    }),
    start: ['Upright', 'Stand tall, one dumbbell, other hand on the hip'],
    end: ['Bend', 'Bend straight to the side, hips still'],
    backMid: { p: 0.5, caption: 'Pull back up with the other side' },
    ms: { out: 1500, hold: 300, back: 1200 },
    work: 'back',
    trace: 'db',
    focus: { side: 'near' },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing tall with one dumbbell in the right hand and the left hand on the hip. Bend straight to the right so the dumbbell slides down the leg, then pull back up with the left side of the waist. The hips stay still, with no lean or twist.',
    motion: { main: [{ point: 'c7' }], primary: ['lumbar', 'thoracic'], pairs: [] },
  };
}

function cableSideBend(): GuideSpec {
  return {
    key: 'cable-side-bend',
    view: 'front',
    legGroove: 'wide',
    props: [
      { id: 'cable', type: 'cable_stack', x: -0.5, pulleyY: 0.12, hand: 'far', handle: 'stirrup', restLength: 0.4, cableFront: true },
      { id: 'mast', type: 'frame', points: pts([-0.5, 0.01], [-0.5, 1.0]), width: 0.03 },
    ],
    out: sideBend([-14, 20], (S, p) => {
      const x = S.x - lerp(0.02, 0.085, p);
      return v(x, S.y - Math.sqrt(0.374 ** 2 - (x - S.x) ** 2));
    }),
    start: ['Stretch', 'Arm long, body bent a little to the cable'],
    end: ['Top', 'Bend away from the cable, hips still'],
    backMid: { p: 0.5, caption: 'Return under control to the stretch' },
    ms: { out: 1000, hold: 300, back: 1500 },
    work: 'out',
    trace: 'cable',
    focus: { side: 'near' },
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing side-on to a low cable that the right hand holds with a long arm, left hand on the hip. From a small bend towards the cable, bend the body straight away from it, pause, then return slowly. The hips stay still.',
    motion: { main: [{ point: 'c7' }], primary: ['lumbar', 'thoracic'], pairs: [] },
  };
}

function cableHipAbduction(): GuideSpec {
  const hold = v(-0.3, 0.6);
  return {
    key: 'cable-hip-abduction',
    view: 'front',
    legGroove: 'wide',
    props: [
      { id: 'mast', type: 'frame', points: pts([-0.42, 0.01], [-0.42, 1.0]), width: 0.03 },
      { id: 'mastFoot', type: 'frame', points: pts([-0.5, 0.008], [-0.32, 0.008]) },
      { id: 'handle', type: 'frame', points: pts([-0.42, hold.y], [hold.x, hold.y]), width: 0.016 },
      { id: 'cable', type: 'band', from: { kind: 'fixed', x: -0.42, y: 0.07 }, to: { kind: 'limb', segment: 'shankNear', at: 0.95 }, cable: true },
    ],
    out: (p) => {
      const hip = v(0.012, 0.529);
      const t = trunkOf({ root: { x: hip.x, y: hip.y, pelvisDeg: 0 } }, 'front');
      const far = arm3(t.shoulderFar, hold, 0, 0.1, [-0.5, -1, 0]);
      const onHip = v(0.115, 0.555);
      const n = arm3(t.shoulderNear, onHip, 0, 0.03, [1, 0, -0.25]);
      return {
        root: { x: hip.x, y: hip.y, pelvisDeg: 0 },
        joints: { hipNear: lerp(-12, 34, p), kneeNear: 0, ankleNear: 0 },
        ik: { footFar: { x: -0.06, y: 0, planted: true }, handFar: { x: hold.x, y: hold.y, bend: far.bend === 'cw' ? 'ccw' : 'cw' }, handNear: { x: onHip.x, y: onHip.y, bend: n.bend } },
        projection: { armNear: n.k.arm, forearmNear: n.k.fore, armFar: far.k.arm, forearmFar: far.k.fore },
      };
    },
    start: ['Start', 'Stand tall, outside leg crossed in front'],
    end: ['Top', 'Leg out to the side, body upright'],
    backMid: { p: 0.5, caption: 'Return slowly, hips level' },
    ms: { out: 900, hold: 400, back: 1500 },
    work: 'out',
    focus: { side: 'near' },
    checks: { planted: ['footFar'], besideProps: ['armFar'] },
    summary: 'Front view, standing side-on to a low cable fixed to the ankle of the outside leg, one hand on the frame. Lift the straight leg out to the side with the body upright and the hips level, pause, then return slowly across the standing leg.',
    motion: { main: [{ point: 'ankleNear' }], primary: ['hipNear'], pairs: [] },
  };
}

/* ---------- Plank ---------- */

function bodySaw(): GuideSpec {
  const elbow = v(0, 0.024);
  const out = (p: number): Frame => {
    // Upper arm from the elbow: upright, then reaching 26 degrees back.
    const S = add(elbow, scale(fromUp(-lerp(0, 26, p)), UPPER));
    const at = (lean: number): { hip: Vec; ankle: Vec } => {
      const hip = sub(S, trunkOf({ root: { x: 0, y: 0, pelvisDeg: lean } }).shoulderNear);
      return { hip, ankle: add(hip, scale(fromUp(lean), -(R.thigh + R.shank))) };
    };
    const sole = 62;
    const lean = solve((l) => at(l).ankle.y - (ankleOnBall(v(0, 0), sole).y), 60, 100);
    const { hip } = at(lean);
    const sh = angleOf(S, elbow) + lean;
    const el = 90 - angleOf(S, elbow);
    return { root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: -8, shoulderNear: sh, elbowNear: el, shoulderFar: sh, elbowFar: el, ankleNear: lean - sole, ankleFar: lean - sole } };
  };
  return {
    key: 'bodyweight-body-saw',
    facing: 'left',
    props: mat(-0.12, 0.42),
    out,
    start: ['Plank', 'Elbows under the shoulders, body in one line'],
    end: ['Back', 'Slide back; shoulders behind the elbows'],
    backMid: { p: 0.5, caption: 'Pull forward over the elbows, hips level' },
    ms: { out: 1500, hold: 300, back: 1500 },
    work: 'back',
    checks: { planted: [], rests: [{ part: 'armNear', on: 'floor' }] },
    summary: 'Side view with the head on the left, in a forearm plank with the toes on sliders. Slide the whole body back until the shoulders are behind the elbows, then pull forward to the start. The body stays in one straight line and the hips do not sag.',
    motion: { main: [{ point: 'hip' }], primary: ['shoulderNear'], pairs: [] },
  };
}

export const BATCH_03: readonly (() => GuideSpec)[] = [
  pinPress, machineInclinePress, declinePushUp, tBarRow, chestSupportedRow, scapularPullUp, latPrayer, machinePreacher, benchDip,
  smithHipThrust, machineHipThrust, singleLegBridge, singleLegCalf, captainsChair, reverseCrunch, declineCrunch, vUp, abCrunchMachine,
  backExtensionMachine, reverseNordic, landmineSquat, yRaise, uprightRow, dumbbellSideBend, cableSideBend, cableHipAbduction, bodySaw,
];
