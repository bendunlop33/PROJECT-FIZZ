/**
 * Batch 06, held back: drafts whose still positions are right but that fail a
 * check no guide may relax without a decision, so they are not in `index.ts`
 * and make no guide. See their rows in guides/STATUS.md.
 * - Leg drive into a press, throw or jump: the legs finish part-way through
 *   one unbroken lift, which `guide:motion` (M7v, J5) reads as a sudden stop.
 * - External rotations: the rotator cuff has no region on the figure (`target-legible`).
 * - Band pull-apart: the target muscles are on the back, the band in front.
 */
import { add, rad, v, type Vec } from '../../src/figure/math.ts';
import { ankleOnBall, arm3, bothArms, clamp01, flatFeet, hipFrom, LEG, lerp, mix, onTrunk, r4, R, SHOULDER_Z, solve, trunkOf, UPPER, type Frame, type GuideSpec, type Ik } from './kit.ts';
import { barbell, dumbbells, pts, type Props, flatBench } from './equipment.ts';
import { EVEN, FRONT_FEET } from './batch02.ts';
import { bones, FLAT_ANKLE, hold, mix3, SWEEP, STAND, STAND_SHOULDER, type V3, columns } from './batch05.ts';
import { STANDING } from './common.ts';
import { HEAD_LEFT, UNDER_HEAD } from './batch06.ts';
function sideLyingRotation(): GuideSpec {
  const h = 0.24;
  const root = v(-0.1, h + 0.143);
  const t = trunkOf({ root: { x: root.x, y: root.y, pelvisDeg: -90 } }, 'front');
  const rest = 90 - (Math.asin((t.hipNear.y - h - 0.1) / LEG) * 180) / Math.PI;
  const fore = (p: number): V3 => { const a = rad(lerp(-52, 52, p)); return [0.08, Math.sin(a), Math.cos(a)]; };
  return {
    key: 'dumbbell-side-lying-external-rotation',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'raise', lying: true },
    props: [...flatBench(-0.72, 1.2, h), { id: 'db', type: 'dumbbell', size: 'small', seen: 'side', anchor: { kind: 'hand', hand: 'near' } }],
    out: (p) => ({ root: { x: root.x, y: root.y, pelvisDeg: -90 }, joints: { hipNear: rest, hipFar: -88 }, ik: { handFar: UNDER_HEAD, handNear: hold(bones([1, -0.06, 0], fore(p))).handNear ?? null } }),
    samples: EVEN,
    start: ['Start', 'Elbow on your ribs, forearm across the stomach'],
    end: ['Top', 'Forearm turned up, elbow still on the ribs'],
    backMid: { p: 0.5, caption: 'Lower slowly to your stomach' },
    ms: { out: 1000, hold: 400, back: 1800 },
    work: 'out',
    checks: { planted: [], romSkip: { angles: ['pelvis', 'hipNear', 'hipFar'], reason: HEAD_LEFT } },
    summary: 'Front view of the body lying on its side on a bench, head on the left on the lower arm. The top elbow is bent to 90 degrees and rests on the ribs, a light dumbbell in the hand. Turn the forearm up like a gate, pause, then lower slowly. The elbow never leaves the ribs.',
    motion: { main: [{ point: 'gripNear' }], primary: [], pairs: [] },
  };
}

/* ---------- Standing, seen from the front ---------- */

/** The far (figure's right) forearm turns out about a pinned elbow; the pull comes from the figure's left. */
function externalRotation(kind: 'cable' | 'band'): GuideSpec {
  const S = STAND_SHOULDER;
  const y = r4(S.y - UPPER);
  const cable = kind === 'cable';
  const fore = (p: number): V3 => { const a = rad(lerp(-38, 48, p)); return [Math.sin(a), 0, Math.cos(a)]; };
  const rest = hold(bones([0.1, -1, 0], [0.02, -1, 0.12])).handNear ?? null;
  const props: Props = cable
    ? [...columns(0.5, y).filter((c) => c.id === 'cableNear').map((c) => ({ ...c, id: 'cable', hand: 'far' as const, restLength: 0.4 }))]
    : [{ id: 'post', type: 'frame', points: pts([0.5, 0.01], [0.5, 1]), width: 0.03 }, { id: 'band', type: 'band', from: { kind: 'fixed', x: 0.5, y }, to: { kind: 'hand', hand: 'far' } }];
  return {
    key: `${kind}-external-rotation`,
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'sweep' },
    props,
    out: (p) => ({ root: STAND, ik: { ...FRONT_FEET, handNear: rest, handFar: hold(bones([0.05, -1, 0.03], fore(p))).handFar ?? null } }),
    samples: EVEN,
    start: [cable ? 'In' : 'Start', 'Elbow at your side, forearm across the stomach'],
    end: [cable ? 'Out' : 'End', 'Forearm turned out, elbow still at your side'],
    backMid: { p: 0.5, caption: 'Return slowly toward your stomach' },
    ms: { out: 1000, hold: cable ? 300 : 400, back: cable ? 1800 : 1500 },
    work: 'out',
    focus: { side: 'far' },
    checks: { planted: ['footNear', 'footFar'] },
    summary: `Front view, standing side-on to a ${cable ? 'cable at elbow height, holding the handle' : 'band anchored at elbow height, holding it'} in the far hand. The elbow is bent to 90 degrees and tucked at the side, forearm across the stomach. Turn the forearm out like a gate, pause, then return slowly. The elbow and torso stay still.`,
    motion: { main: [{ point: 'gripFar' }], primary: [], pairs: [] },
  };
}

function pullApart(): GuideSpec {
  const e = rad(10);
  const arm = (p: number): Ik => {
    const a = rad(lerp(88, 5, p));
    const d: V3 = [Math.cos(a), 0, Math.sin(a)];
    const d2: V3 = [Math.cos(a + e), 0.02, Math.sin(a + e)];
    return hold(bones(d, d2));
  };
  return {
    key: 'band-pull-apart',
    view: 'front',
    legGroove: 'wide',
    foreshorten: { arms: 'sweep' },
    props: [{ id: 'band', type: 'band', from: { kind: 'hand', hand: 'near' }, to: { kind: 'hand', hand: 'far' } }],
    out: (p) => ({ root: STAND, ik: { ...FRONT_FEET, ...arm(p) } }),
    samples: EVEN,
    start: ['Together', 'Arms straight ahead at shoulder height'],
    end: ['Apart', 'Hands out wide, shoulder blades squeezed'],
    backMid: { p: 0.5, caption: 'Return slowly, keep some tension' },
    ms: { out: 900, hold: 600, back: 1500 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Front view, standing tall with a long band held straight ahead at shoulder height, hands about shoulder width. Pull the hands straight out to the sides until the arms make a T and the band crosses the chest, pause, then return slowly. The torso stays still.',
    motion: SWEEP,
  };
}

/* ---------- Leg drive into a press or throw ---------- */

const FEET = flatFeet(0, 0, 0.006);
const ANKLE = v(0, FLAT_ANKLE);
/** Body bent to `knee`, the trunk leaning enough to keep the load (`front` of the shoulders) over `x`. */
function legsAt(o: { knee: number; shin: number; front: number; x: number; neck?: number }): Frame {
  const hip = hipFrom(ANKLE, o.shin, o.knee);
  const at = (lean: number): Frame => ({ root: { x: hip.x, y: hip.y, pelvisDeg: lean }, joints: { neck: (o.neck ?? 0) - lean * 0.45 } });
  return at(solve((l) => onTrunk(trunkOf(at(l)), 'thorax', 0.9, o.front).x - o.x, -12, 70));
}
/** Hands at `H`, both arms alike. */
function reachTo(f: Frame, H: Vec, gripZ: number, toward: V3, prop: string | null): Frame {
  const a = arm3(trunkOf(f).shoulderNear, H, SHOULDER_Z, gripZ, toward);
  const h = prop === null ? { x: H.x, y: H.y, bend: a.bend } : { prop, bend: a.bend };
  return { ...f, ik: { ...FEET, handNear: h, handFar: { ...h } }, projection: bothArms(a) };
}

function pushPress(): GuideSpec {
  const front = 0.082;
  const x = 0.045;
  const grip = 0.19;
  const body = (dip: number, neck: number): Frame => legsAt({ knee: lerp(6, 40, dip), shin: lerp(3, 17, dip), front, x, neck });
  const shelf = (f: Frame): Vec => onTrunk(trunkOf(f), 'thorax', 0.93, front);
  const posed = (f: Frame, B: Vec, up: number): Frame => ({ ...reachTo(f, B, grip, mix3([1, -0.25, 0.15], [0.25, -1, 0.3], clamp01(up * 2.2)), 'bar'), props: { bar: { x: B.x, y: B.y } } });
  const rack = shelf(body(0, 0));
  const low = shelf(body(1, 0));
  const topY = trunkOf(body(0, 0)).shoulderNear.y + 0.362;
  const neckAt = (y: number): number => { const q = (y - rack.y) / (topY - rack.y); return -14 * Math.sin(Math.PI * clamp01(q)) ** 2 + 10 * clamp01(q) ** 3; };
  const bar = (y: number): Vec => { const q = clamp01((y - rack.y) / (topY - rack.y)); return v(lerp(rack.x, 0.012, q ** 3) + 0.03 * Math.sin(Math.PI * q ** 0.8) ** 2, y); };
  const dip = (p: number): Frame => { const f = body(p, 0); return posed(f, shelf(f), 0); };
  const drive = (p: number): Frame => {
    const y = lerp(low.y, topY, p);
    if (y <= rack.y) { const d = solve((q) => shelf(body(q, 0)).y - y, -0.02, 1.02); return dip(clamp01(d)); }
    return posed(body(0, neckAt(y)), bar(y), (y - rack.y) / (topY - rack.y));
  };
  const lower = (p: number): Frame => { const y = lerp(topY, rack.y, p); return posed(body(0, neckAt(y)), bar(y), (y - rack.y) / (topY - rack.y)); };
  const straight = Number(((rack.y - low.y) / (topY - low.y)).toFixed(4));
  return {
    key: 'barbell-push-press',
    props: barbell('large'),
    out: dip,
    stages: [
      { move: dip, ms: 500, samples: [0.5], end: ['Dip', 'Short, straight dip, chest up, heels down'] },
      { move: drive, ms: 800, hold: 400, samples: [straight, 0.34, 0.62, 0.84], mid: { p: 0.34, label: 'Drive', caption: 'Legs finish first, then the arms press' }, end: ['Lockout', 'Arms straight, bar over the shoulders'], work: true },
      { move: lower, ms: 1300, samples: [0.16, 0.38, 0.66] },
    ],
    start: ['Rack', 'Bar on the front of the shoulders, stand tall'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0, startHold: 200 },
    work: 'out',
    trace: 'bar',
    checks: { planted: ['footNear', 'footFar'], barProp: 'bar', barDriftMax: 0.075 },
    summary: 'Side view, facing right, standing tall with the bar on the front of the shoulders. Dip a little by bending the knees with the torso upright, drive up at once, and press the bar past the face to straight arms overhead as the legs finish. Then lower the bar to the shoulders. The feet stay flat.',
    motion: { main: [{ prop: 'bar' }], primary: [], pairs: [] },
  };
}

function thruster(): GuideSpec {
  const front = 0.075;
  const grip = 0.15;
  const body = (sq: number, neck = 0): Frame => legsAt({ knee: lerp(6, 114, sq), shin: lerp(3, 31, sq ** 0.9), front, x: lerp(0.045, 0.06, sq), neck });
  const shelf = (f: Frame): Vec => add(onTrunk(trunkOf(f), 'thorax', 0.97, front), v(0, 0.02));
  const posed = (f: Frame, B: Vec, up: number): Frame => reachTo(f, B, grip, mix3([1, -0.35, 0.1], [0.3, -1, 0.3], clamp01(up * 2)), null);
  const rack = shelf(body(0));
  const low = shelf(body(1));
  const topY = trunkOf(body(0)).shoulderNear.y + 0.366;
  const up = (y: number): number => clamp01((y - rack.y) / (topY - rack.y));
  const above = (y: number): Frame => { const q = up(y); return posed(body(0, 6 * q ** 3 - 8 * Math.sin(Math.PI * q) ** 2), v(lerp(rack.x, 0.012, q ** 2.4), y), q); };
  const height = (y: number): Frame => {
    if (y > rack.y) return above(y);
    const f = body(clamp01(solve((q) => shelf(body(clamp01(q))).y - (q < 0 ? q : q > 1 ? q - 1 : 0) - y, -0.05, 1.05)));
    return posed(f, shelf(f), 0);
  };
  const [down, drive, lower] = [(p: number) => height(lerp(rack.y, low.y, p)), (p: number) => height(lerp(low.y, topY, p)), (p: number) => height(lerp(topY, rack.y, p))];
  const straight = Number(((rack.y - low.y) / (topY - low.y)).toFixed(4));
  return {
    key: 'dumbbell-thruster',
    props: dumbbells('medium', 'end'),
    out: down,
    stages: [
      { move: down, ms: 1100, hold: 100, samples: [0.25, 0.5, 0.75], end: ['Bottom', 'Thighs about level, elbows forward, heels down'] },
      { move: drive, ms: 1100, hold: 200, samples: [0.2, straight, r4(straight + 0.1), 0.78], mid: { p: r4(straight + 0.1), label: 'Drive', caption: 'Legs finish, then the arms press' }, end: ['Lockout', 'Arms straight overhead, ribs down'], work: true },
      { move: lower, ms: 1100, samples: [0.25, 0.5, 0.75] },
    ],
    start: ['Rack', 'Dumbbells at the shoulders, elbows forward'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0, startHold: 100 },
    work: 'out',
    trace: 'dbNear',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing right, standing tall with the dumbbells at the shoulders and the elbows forward. Squat until the thighs are about level, then drive up hard and let the leg drive carry the dumbbells overhead to straight arms. Lower them to the shoulders and go again. The feet stay flat.',
    motion: { main: [{ point: 'gripNear' }], primary: [], pairs: [] },
  };
}

function wallBall(): GuideSpec {
  const r = 0.085;
  const wall = 0.5;
  const hitY = 1.6;
  const front = 0.06 + r;
  const body = (sq: number): Frame => legsAt({ knee: lerp(6, 124, sq), shin: lerp(3, 34, sq ** 0.9), front: 0.075, x: lerp(0.045, 0.06, sq) });
  const chest = (f: Frame): Vec => onTrunk(trunkOf(f), 'thorax', 0.6, front);
  const tall = body(0);
  const S = trunkOf(tall).shoulderNear;
  const [stand, low] = [chest(tall), chest(body(1))];
  const release = v(S.x + 0.14, S.y + 0.345 + r * 0.6);
  /** Hands hold the ball from behind and below. */
  const hands = (B: Vec): Vec => add(B, v(-0.045, -r * 0.62));
  const frame = (f: Frame, B: Vec, H: Vec, up: number): Frame => ({ ...reachTo(f, H, 0.07, mix3([0.1, -1, 0.35], [0.5, -1, 0.2], up), null), props: { ball: { x: B.x, y: B.y } } });
  const height = (y: number): Frame => {
    if (y <= stand.y) {
      const f = body(clamp01(solve((q) => chest(body(clamp01(q))).y - (q < 0 ? q : q > 1 ? q - 1 : 0) - y, -0.05, 1.05)));
      return frame(f, chest(f), hands(chest(f)), 0);
    }
    const q = clamp01((y - stand.y) / (release.y - stand.y));
    const held = mix(stand, release, q);
    const B = y <= release.y ? v(lerp(stand.x, release.x, q ** 1.6), y) : v(lerp(release.x, wall - r, (y - release.y) / (hitY - release.y)), y);
    return frame({ ...tall, joints: { neck: -16 * q } }, B, hands(v(lerp(stand.x, release.x, q ** 1.6), held.y)), q);
  };
  // Caught at the upper chest as the knees start to give.
  const give = 0.16;
  const caught = chest(body(give));
  const fall = (p: number): Frame => {
    const y = lerp(hitY, caught.y, p);
    const sq = give * clamp01((p - 0.55) / 0.45) ** 1.5;
    const f = height(Math.max(y, stand.y));
    if (sq === 0) return f;
    const b = body(sq);
    const c = chest(b);
    const q = clamp01((y - c.y) / (release.y - c.y));
    const B = v(lerp(c.x, release.x, q ** 1.6), y);
    return frame({ ...b, joints: { neck: (b.joints?.neck ?? 0) - 16 * q } }, B, hands(B), q);
  };
  const at = (y: number): number => Number(((y - low.y) / (hitY - low.y)).toFixed(4));
  return {
    key: 'wall-ball',
    props: [
      { id: 'wall', type: 'block', x: wall, y: 0, w: 0.05, h: 1.5 },
      { id: 'wallTop', type: 'block', x: wall, y: 1.5, w: 0.05, h: 0.26 },
      { id: 'target', type: 'frame', points: pts([wall - 0.008, hitY - 0.1], [wall - 0.008, hitY + 0.1]), width: 0.016, paint: 'implement' },
      { id: 'ball', type: 'ball', r, anchor: { kind: 'keyframed' } },
    ],
    out: (p) => height(lerp(stand.y, low.y, p)),
    stages: [
      { move: (p) => height(lerp(stand.y, low.y, p)), ms: 1100, hold: 100, samples: [0.3, 0.7], end: ['Bottom', 'Hips below the knees, ball at the chest'] },
      { move: (p) => height(lerp(low.y, hitY, p)), ms: 1200, samples: [0.14, at(stand.y), 0.42, at(release.y), 0.85], mid: { p: at(release.y), label: 'Release', caption: 'Legs finish, then throw to the target' }, end: ['Hit', 'Ball touches the target, hands stay up'], work: true },
      { move: fall, ms: 900, samples: [0.2, 0.45, 0.72], end: ['Catch', 'Catch at the chest, knees giving'] },
      { move: (p) => { const f = body(lerp(give, 0, p)); return frame(f, chest(f), hands(chest(f)), 0); }, ms: 400, samples: [] },
    ],
    start: ['Start', 'Stand tall, ball at the chest, elbows tucked'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    checks: { planted: ['footNear', 'footFar'] },
    summary: 'Side view, facing a wall on the right with a ball held at the chest. Squat until the hips are below the knees, drive up hard and throw the ball to a target high on the wall. Catch it at the chest with the knees giving, then go into the next squat. The feet stay flat.',
    motion: { main: [{ prop: 'ball' }], primary: [], pairs: [] },
  };
}

/* ---------- Jumps on the spot ---------- */

/**
 * Hips at height `y` with the knee as straight as `knee` allows: the feet stay
 * down (rolling onto the toes, `sole`) until the legs are long, then leave.
 */
function jumpFrame(o: { y: number; sole: number; lean: number; hipX: number; maxLeg: number; arms: NonNullable<Frame['joints']> }): Frame {
  const reach = (h: number): number => { const a = ankleOnBall(v(R.foot.ball, h), o.sole); return Math.hypot(a.x - o.hipX, a.y - o.y); };
  const h = reach(0) <= o.maxLeg ? 0 : solve((q) => reach(q) - o.maxLeg, 0, 0.5);
  const foot = { x: R.foot.ball, y: h, soleDeg: o.sole, pivot: 'ball' as const, planted: false };
  return { root: { x: o.hipX, y: o.y, pelvisDeg: o.lean }, joints: { neck: -o.lean * 0.5, ...o.arms }, ik: { footNear: foot, footFar: { ...foot, x: foot.x - 0.012 } } };
}

function squatJump(): GuideSpec {
  const dipHip = hipFrom(ANKLE, 27, 84);
  const landHip = hipFrom(ANKLE, 24, 72);
  const standY = STANDING.y;
  const airY = 0.7;
  const chestArms = (lean: number): NonNullable<Frame['joints']> => ({ shoulderNear: 38 + lean * 0.3, elbowNear: 118, shoulderFar: 38 + lean * 0.3, elbowFar: 118 });
  const jump = (from: Vec, lean0: number) => (p: number): Frame => {
    const y = lerp(from.y, airY, p);
    const q = clamp01((y - from.y) / (0.575 - from.y));
    const lean = lean0 * (1 - q) ** 1.1;
    return jumpFrame({ y, sole: 58 * clamp01((q - 0.45) / 0.55) ** 1.2, lean, hipX: lerp(from.x, 0.03, q), maxLeg: LEG * 0.995, arms: chestArms(lean) });
  };
  const up = jump(dipHip, 32);
  const down = jump(landHip, 27);
  const sit = (to: Vec, lean1: number) => (p: number): Frame => {
    const y = lerp(standY, to.y, p);
    return jumpFrame({ y, sole: 0, lean: lean1 * p, hipX: lerp(STANDING.x, to.x, p), maxLeg: LEG * 0.999, arms: chestArms(lean1 * p) });
  };
  const five = [0.2, 0.45, 0.62, 0.82];
  return {
    key: 'bodyweight-squat-jump',
    props: [],
    out: up,
    stages: [
      { move: up, ms: 600, samples: five, end: ['Air', 'Hips, knees and ankles straight, toes down'], work: true },
      { move: (p) => down(1 - p), ms: 600, hold: 500, samples: five.map((p) => 1 - p).reverse(), end: ['Landing', 'Land softly, hips back, knees bent'] },
      { move: (p) => sit(landHip, 27)(1 - p), ms: 600, samples: [0.5], end: [null, 'Stand tall and reset'] },
      { move: sit(dipHip, 32), ms: 700, samples: [0.5] },
    ],
    start: ['Dip', 'Hips back, knees bent, heels down'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view, facing right with the hands at the chest. Dip into about a half squat, then drive up and jump until the hips, knees and ankles are straight and the feet leave the floor. Land softly on the same spot with the hips back and knees bent, hold it, then stand and reset.',
    motion: { main: [{ point: 'hip' }], primary: [], pairs: [] },
  };
}

function pogo(): GuideSpec {
  const [low, high] = [0.548, 0.62];
  const at = (p: number): Frame => jumpFrame({ y: lerp(low, high, p), sole: lerp(16, 48, p), lean: 1.5, hipX: 0.035, maxLeg: LEG * lerp(0.996, 0.999, p), arms: { shoulderNear: 4, elbowNear: 14, shoulderFar: 4, elbowFar: 14 } });
  const [rise, fall] = [at, (p: number) => at(1 - p)];
  const hop = (label: boolean, first: number): NonNullable<GuideSpec['stages']> => [
    { move: rise, ms: 250, samples: [], end: label ? ['Air', 'Toes down, legs nearly straight'] : [null, 'Quick, light bounces'], work: true },
    { move: fall, ms: 250, samples: [], ...(first === 3 ? {} : { end: [null, 'Spring straight back up, heels off the floor'] as const }) },
  ];
  return {
    key: 'bodyweight-pogo-jump',
    props: [],
    out: rise,
    stages: [0, 1, 2, 3].flatMap((i) => hop(i === 0, i)),
    start: ['Contact', 'Balls of the feet, heels off, knees nearly straight'],
    end: ['', ''],
    ms: { out: 0, hold: 0, back: 0 },
    work: 'out',
    checks: { planted: [] },
    summary: 'Side view, standing tall on the balls of the feet with the heels off the floor. Bounce straight up a few centimetres from the ankles with the knees nearly straight, land on the balls of the feet and spring straight back up. The body stays upright.',
    motion: { main: [{ point: 'hip' }], primary: [], pairs: [] },
  };
}


export const BATCH_06_HELD: readonly (() => GuideSpec)[] = [pushPress, thruster, wallBall, squatJump, pogo, sideLyingRotation, () => externalRotation('cable'), () => externalRotation('band'), pullApart];
