/**
 * `guide.json` format v1 (research exercise-bank-and-visuals §5.3, ADR 0011).
 * The only guide file the app ships. Coordinates: origin on the floor under
 * the figure, y up, units = body height (H = 1). Angles in degrees, flexion
 * positive, relative to the parent segment (see `pose.ts` for each angle).
 */
import { CatalogueKeySchema } from '@fizz/schemas';
import { z } from 'zod';
import { GuideViewSchema } from '../entry-schema';
import { MuscleSchema } from '../vocab';
import { EASES } from './math';
import { ANGLE_NAMES, JOINT_NAMES, RIG_ID, ROM_PROFILE_NAMES } from './rig';

const num = z.number();
const coord = num.min(-3).max(3);
const angle = num.min(-360).max(360);
const propId = z.string().regex(/^[a-z][a-zA-Z0-9]{0,23}$/);
const text = (max: number) => z.string().trim().min(1).max(max);

/** IK bend side: the middle joint sits counter-clockwise (`ccw`) or clockwise of root→target, facing right. */
export const BendSchema = z.enum(['ccw', 'cw']);

/** Where a prop is. Trunk-segment anchors only (they are solved before the limbs). */
export const AnchorSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed'), x: coord, y: coord }),
  /** Position comes from the keyframes' `props.<id>` values. */
  z.strictObject({ kind: z.literal('keyframed') }),
  z.strictObject({
    kind: z.literal('segment'),
    segment: z.enum(['pelvis', 'lumbar', 'thorax', 'neck']),
    /** 0 = segment start (towards the hip), 1 = end. */
    at: num.min(0).max(1.5),
    /** Offset along the segment and towards the front (negative = behind the body). */
    along: coord.optional(),
    front: coord.optional(),
  }),
  /** Hangs from a hand (dumbbells). Solved after the arms. */
  z.strictObject({ kind: z.literal('hand'), hand: z.enum(['near', 'far']) }),
  /**
   * Side-view barbell held on straight-ish arms (a Romanian deadlift): the bar
   * stays at `x` and hangs at exactly arm's length from the shoulder with the
   * elbow bent `elbowDeg`, so the arms hang still instead of wobbling as the
   * trunk moves (ADR 0015). No `props.<id>` keyframe values.
   */
  z.strictObject({ kind: z.literal('hang'), x: coord, elbowDeg: num.min(0).max(60) }),
  /**
   * Rides on a limb segment (`lever` ends and `band` ends only; solved after
   * the limbs): a leg-extension roller on the shin, a pad on the upper arm.
   * `front` is towards the limb's front edge (shin, biceps side).
   */
  z.strictObject({
    kind: z.literal('limb'),
    segment: z.enum(['thighNear', 'shankNear', 'upperArmNear', 'forearmNear', 'thighFar', 'shankFar', 'upperArmFar', 'forearmFar']),
    at: num.min(-0.2).max(1.3),
    front: coord.optional(),
  }),
]);
export type Anchor = z.infer<typeof AnchorSchema>;

const base = { id: propId };
const layer = z.enum(['back', 'mid', 'front']);

export const PropSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...base,
    type: z.literal('barbell'),
    plates: z.enum(['none', 'small', 'medium', 'large']),
    anchor: AnchorSchema,
    /** Front view only: hands hold the bar this far either side of its centre (default 0.24 H). */
    gripHalfWidth: num.min(0.05).max(0.5).optional(),
    /**
     * `straight` (default), `ez` (front view: a zigzag; end-on from the side,
     * where it looks the same) or `trap` (side view: neutral handles seen
     * across the picture).
     */
    bar: z.enum(['straight', 'ez', 'trap']).optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('dumbbell'),
    size: z.enum(['small', 'medium', 'large']),
    anchor: AnchorSchema,
    /**
     * `end` (default): handle pointing at the camera, seen as one disc.
     * `side`: handle across the picture (a neutral grip seen from the side), both heads visible.
     * `upright`: handle vertical (a goblet hold).
     */
    seen: z.enum(['end', 'side', 'upright']).optional(),
    /** `seen: "side"` in a hand, side view only: the handle turns with the forearm (square to it, as a neutral grip holds it) instead of staying level. */
    turns: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('bench'),
    /** Pad from `x` to `x + length` (seat end at `x`). */
    x: coord,
    length: num.min(0.2).max(1.2).optional(),
    /** Top of the pad. */
    height: num.min(0.1).max(0.6).optional(),
    /** Backrest incline from the seat end, 0 = flat. */
    angleDeg: num.min(0).max(90).optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('cable_stack'),
    /** Column centre x and pulley height. */
    x: coord,
    pulleyY: num.min(0).max(1.4),
    /** Which hand holds the handle (both hands meet in a side view). */
    hand: z.enum(['near', 'far']),
    handle: z.enum(['bar', 'rope', 'stirrup']),
    /** Cable length at which the stack rests; longer cable lifts the stack. */
    restLength: num.min(0).max(3).optional(),
    /** Run the cable to another prop's centre (a pulldown bar) instead of the hand; no handle is drawn. */
    attach: propId.optional(),
    /** Draw the column and weight stack (default true); false leaves the pulley and cable. */
    column: z.boolean().optional(),
    /** The cable passes on the near side of the body (it is drawn over it); default behind. */
    cableFront: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('pad'),
    /** A fixed padded block or roller (thigh pad, seat back) centred on x, y; drawn in front of the body when `front`. */
    x: coord,
    y: coord,
    w: num.min(0.02).max(1.2),
    h: num.min(0.02).max(1.2),
    front: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('leg_press'),
    /** Carriage foot-plate centre at travel 0, and the rail angle from horizontal. */
    x: coord,
    y: coord,
    railDeg: num.min(10).max(80),
    /** Seat pad (back rest) as a line from `seat` along `seatDeg`, length `seatLength`. */
    seatX: coord,
    seatY: coord,
    seatDeg: num.min(0).max(90),
    plates: z.enum(['none', 'small', 'medium', 'large']),
  }),
  z.strictObject({
    ...base,
    type: z.literal('push_sled'),
    /** Front edge of the sled body, relative to the figure (the floor scrolls). */
    x: coord,
    /** Grip height on the poles. */
    gripY: num.min(0.3).max(1.2),
    /** Pole lean back towards the athlete, degrees from vertical (default 24; HYROX-style uprights ~8). */
    poleDeg: num.min(0).max(40).optional(),
    plates: z.enum(['none', 'small', 'medium', 'large']),
  }),
  /*
   * Building blocks for the rest of the catalogue: benches at any angle and
   * every machine, rack and station are composed from these, so a new
   * exercise needs no new prop type.
   */
  z.strictObject({
    ...base,
    type: z.literal('cushion'),
    /**
     * A bench, seat, back or arm pad at any angle. `x`, `y` is one end of its
     * *surface*, which runs `length` along `angleDeg` (0 = right, 90 = up);
     * the body rests on the left of that direction, the padding is on the
     * right. A flat seat is angle 0; a back pad behind a figure facing right
     * runs from its top down (angle −90 when upright). Solid.
     */
    x: coord,
    y: coord,
    length: num.min(0.05).max(1.4),
    angleDeg: num.min(-180).max(180),
    thickness: num.min(0.015).max(0.12).optional(),
    layer: layer.optional(),
    /** The pad rides with the hips (a hack squat sled): `x`, `y` hold when the hip is at this point, and the pad moves as the hip does. */
    ridesFrom: z.tuple([coord, coord]).optional(),
    /** `false`: drawn only, for a pad beside the body (a shoulder pad next to the neck). */
    solid: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('frame'),
    /** Steel tube through these points: uprights, rails, legs, a pull-up bar, handles. Never solid. */
    points: z.array(z.tuple([coord, coord])).min(2).max(8),
    width: num.min(0.006).max(0.05).optional(),
    /** `frame` (default, quiet steel) or `implement` (a part the hands hold). */
    paint: z.enum(['frame', 'implement']).optional(),
    layer: layer.optional(),
    /** Softer, for a rack or rails that only set the scene (straight tubes only: joints would double up). */
    faint: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('block'),
    /** A solid box: step, plyo box, calf block, wall, pin or safety stop, or (below the floor line) a mat. `x`, `y` = bottom left. */
    x: coord,
    y: coord,
    w: num.min(0.01).max(3),
    h: num.min(0.005).max(1.5),
    layer: layer.optional(),
    /** `false`: drawn only, the body may pass in front of it (a rack's safety arm). */
    solid: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('lever'),
    /**
     * A machine arm turning on a fixed pivot, its end carried by the body (a
     * hand on a handle, a roller on the shin). `guide:check` `lever-arc`
     * fails if the end doesn't stay on a circle about the pivot.
     */
    pivotX: coord,
    pivotY: coord,
    end: AnchorSchema,
    tip: z.enum(['handle', 'roller', 'none']),
    /** Roller radius (default 0.03). */
    tipR: num.min(0.01).max(0.08).optional(),
    /** Bend the arm: its elbow sits this far to the left of pivot → end. */
    bow: num.min(-0.4).max(0.4).optional(),
    /** Weight plates on a horn at this share of the arm. */
    plates: z.enum(['none', 'small', 'medium', 'large']).optional(),
    /** Above 1 the bar runs on past the hands to its plates (a T-bar or landmine). */
    platesAt: num.min(-0.6).max(1.5).optional(),
    layer: layer.optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('band'),
    /** A resistance band (or strap) from a fixed point or a limb to a hand or limb. */
    from: AnchorSchema,
    to: AnchorSchema,
    /** Draw a thin machine cable (to an ankle cuff) instead of a band. */
    cable: z.boolean().optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('kettlebell'),
    size: z.enum(['small', 'medium', 'large']),
    anchor: AnchorSchema,
    /** `mid`: between the legs, so the near leg covers it (a deadlift or swing). Default in front of the body. */
    layer: layer.optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('limb_pad'),
    /**
     * A machine pad, foot plate or upright handle that moves with a hand or
     * limb and stays upright: `out` (away from the midline) and `up` from the
     * anchor. `arm` draws the machine arm from a fixed point to its top (an
     * arm that swings about an upright axis, so it is no circle in the picture).
     */
    anchor: AnchorSchema,
    out: coord.optional(),
    up: coord.optional(),
    w: num.min(0.01).max(0.3),
    h: num.min(0.01).max(0.3),
    paint: z.enum(['pad', 'implement']).optional(),
    arm: z.tuple([coord, coord]).optional(),
    layer: layer.optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('ball'),
    r: num.min(0.03).max(0.25),
    anchor: AnchorSchema,
    /** A sandbag seen end on (across the shoulders): a slumped, soft roll about as big as the ball, without its seam. */
    look: z.literal('bag').optional(),
  }),
]);
export type GuideProp = z.infer<typeof PropSchema>;

export const FootIkSchema = z.strictObject({
  /** Contact point (on the sole) in world units; omitted = carried forward. */
  x: coord.optional(),
  y: coord.optional(),
  /** Planted: the contact point moves with the floor (doesn't slide). */
  planted: z.boolean().optional(),
  /** Sole angle; positive lifts the heel. */
  soleDeg: angle.optional(),
  /** Contact point: under the ankle (flat foot) or the ball of the foot. */
  pivot: z.enum(['ankle', 'ball']).optional(),
  /** Put the sole on a prop's foot plate instead (leg press). */
  prop: propId.optional(),
  bend: BendSchema.optional(),
});
export type FootIk = z.infer<typeof FootIkSchema>;

export const HandIkSchema = z.strictObject({
  x: coord.optional(),
  y: coord.optional(),
  /** Hold a prop's grip point instead of a fixed point. */
  prop: propId.optional(),
  bend: BendSchema.optional(),
  /**
   * `grip` (default): the target is the middle of a closed hand.
   * `palm` (side view): the target is where the palm presses on a surface;
   * the hand lies flat, fingers forward (a hand braced on a bench).
   */
  contact: z.enum(['grip', 'palm']).optional(),
  /**
   * Guides with `foreshorten.arms` only: the arm is solved in 3D, seen from
   * its own shoulder, instead of reaching for `x`, `y`. `reach` is shoulder to
   * grip (it sets the elbow bend), `sweepDeg` how far the hand is round from
   * straight out to the side (0) to straight ahead (90), `raiseDeg` how far
   * above (+) or below (−) shoulder height. The elbow points towards
   * `elbowOut` (away from the midline), `elbowUp`, `elbowAhead`.
   */
  reach: num.min(0.05).max(0.376).optional(),
  sweepDeg: angle.optional(),
  raiseDeg: angle.optional(),
  elbowOut: coord.optional(),
  elbowUp: coord.optional(),
  elbowAhead: coord.optional(),
});
export type HandIk = z.infer<typeof HandIkSchema>;

export const IK_LIMBS = ['footNear', 'footFar', 'handNear', 'handFar'] as const;
export const LIMB_GROUPS = ['armNear', 'armFar', 'legNear', 'legFar'] as const;
export type LimbGroup = (typeof LIMB_GROUPS)[number];
export type IkLimb = (typeof IK_LIMBS)[number];

/** Below 0.2 only in guides with `foreshorten` (checked on the guide): without it such a limb draws as a stump. */
const projection = num.min(0.02).max(1);
const MIN_FLAT_PROJECTION = 0.2;

/** Foreshortening factors per limb (1 = in the picture plane). */
export const ProjectionSchema = z.strictObject({
  armNear: projection.optional(),
  armFar: projection.optional(),
  /** Forearm (and hand) only; defaults to the arm value. A wide grip foreshortens the forearm more. */
  forearmNear: projection.optional(),
  forearmFar: projection.optional(),
  legNear: projection.optional(),
  legFar: projection.optional(),
  /** Shank (and foot) only; defaults to the leg value. A seated thigh points at the camera, the shank doesn't. */
  shankNear: projection.optional(),
  shankFar: projection.optional(),
});
export type Projection = z.infer<typeof ProjectionSchema>;
export const PROJECTION_KEYS = ['armNear', 'armFar', 'forearmNear', 'forearmFar', 'legNear', 'legFar', 'shankNear', 'shankFar'] as const;

/** A normalised-time range of the cycle (`focus.workPhase`). */
const PhaseSchema = z.strictObject({ from: num.min(0).max(1), to: num.min(0).max(1) });

/**
 * Overrides to one mapped muscle region (§4.8); each number moves at most
 * ±0.25 from the map. `s` reaches 3 for `trunk` regions (the whole trunk
 * chain, pelvis −0.7 to thorax top 3).
 */
export const RegionAdjustSchema = z.strictObject({
  s: z.tuple([num.min(-1).max(3), num.min(-1).max(3)]).optional(),
  d: num.min(0).max(1).optional(),
  c: num.min(-1).max(1).optional(),
  w: num.min(0).max(1).optional(),
});
export type RegionAdjust = z.infer<typeof RegionAdjustSchema>;

/**
 * Muscle focus overrides (guides v2 §4.8). Muscles always come from the
 * catalogue entry; a guide can only hide, adjust or add regions for muscles
 * the entry already lists (`guide:check` enforces that).
 */
export const FocusSchema = z.strictObject({
  /** Which limbs carry colour: side view default `near`, front/back default `both`. */
  side: z.enum(['near', 'far', 'both']).optional(),
  /** When the target muscles are loaded (lifting): drives the optional work-phase emphasis (§4.9). */
  workPhase: z.array(PhaseSchema).min(1).max(4).optional(),
  hide: z.array(MuscleSchema).max(23).optional(),
  adjust: z.partialRecord(MuscleSchema, RegionAdjustSchema).optional(),
  /** A region the map leaves out in this view, in the map's notation (e.g. `thorax.back 0.10–0.70 d0.5`). */
  add: z.array(z.strictObject({ muscle: MuscleSchema, region: text(60) })).max(6).optional(),
});
export type GuideFocus = z.infer<typeof FocusSchema>;

export const KeyframeSchema = z.strictObject({
  t: num.min(0).max(1),
  label: text(40).optional(),
  caption: text(80).optional(),
  /** Copy the pose of an earlier keyframe (closes the loop exactly). */
  sameAs: z.int().min(0).optional(),
  root: z.strictObject({ x: coord.optional(), y: coord.optional(), pelvisDeg: angle.optional() }).optional(),
  joints: z.partialRecord(z.enum(JOINT_NAMES), angle).optional(),
  /** Shoulder girdle lift along the trunk, in H (a shrug; about 0.03 = 5 cm at the top). Negative = pressed down. */
  shoulderLift: num.min(-0.03).max(0.05).optional(),
  ik: z
    .strictObject({
      footNear: FootIkSchema.nullable().optional(),
      footFar: FootIkSchema.nullable().optional(),
      handNear: HandIkSchema.nullable().optional(),
      handFar: HandIkSchema.nullable().optional(),
    })
    .optional(),
  /** Keyframed prop positions (`anchor.kind = keyframed`): x, y, or `s` = leg-press travel. */
  props: z.record(propId, z.strictObject({ x: coord.optional(), y: coord.optional(), s: num.min(-1).max(1).optional() })).optional(),
  /**
   * Per-keyframe foreshortening (carried forward, interpolated like angles).
   * For limbs that swing towards the camera mid-movement, e.g. a bench-press
   * upper arm that points almost straight at the camera halfway down.
   */
  projection: ProjectionSchema.optional(),
  holdMs: z.int().min(0).max(5000).optional(),
  /** Easing of the segment that starts at this keyframe. */
  ease: z.enum(EASES).optional(),
  /**
   * `motion: "phases"` guides only: the figure passes through this pose
   * without stopping (a mid-movement key such as "Halfway"). Keys without it
   * are stops. Inherited through `sameAs`; an explicit `false` overrides.
   * No hold, and no IK mode, prop, contact, bend, pivot or planted change.
   */
  pass: z.boolean().optional(),
});
export type Keyframe = z.infer<typeof KeyframeSchema>;

const MODE_FIELDS = ['prop', 'contact', 'bend', 'pivot', 'planted'] as const;

/**
 * The discrete IK state of each keyframe (which limbs have a target and their
 * prop, contact, bend, pivot and planted flag), carried forward and copied
 * by `sameAs` as in `resolveKeyframes`, as one comparable string per limb.
 */
function ikModes(keyframes: readonly Keyframe[]): Record<IkLimb, string>[] {
  const out: Record<IkLimb, string>[] = [];
  let cur: Record<IkLimb, Record<string, unknown> | null> = { footNear: null, footFar: null, handNear: null, handFar: null };
  const all: (typeof cur)[] = [];
  keyframes.forEach((k) => {
    const ref = k.sameAs === undefined ? undefined : all[k.sameAs];
    if (ref !== undefined) cur = { ...ref };
    else {
      cur = { ...cur };
      for (const limb of IK_LIMBS) {
        const spec = k.ik?.[limb];
        if (spec === null) cur[limb] = null;
        else if (spec !== undefined) {
          const next: Record<string, unknown> = { ...(cur[limb] ?? {}) };
          for (const f of MODE_FIELDS) if (f in spec) next[f] = (spec as Record<string, unknown>)[f];
          cur[limb] = next;
        }
      }
    }
    all.push(cur);
    const modes = {} as Record<IkLimb, string>;
    for (const limb of IK_LIMBS) {
      const m = cur[limb];
      modes[limb] = m === null ? 'none' : MODE_FIELDS.map((f) => `${f}=${JSON.stringify(m[f] ?? null)}`).join(',');
    }
    out.push(modes);
  });
  return out;
}

/** Each keyframe's `pass` flag after `sameAs` inheritance. */
export function resolvedPass(keyframes: readonly Keyframe[]): boolean[] {
  const out: boolean[] = [];
  keyframes.forEach((k) => out.push(k.pass ?? (k.sameAs === undefined ? false : (out[k.sameAs] ?? false))));
  return out;
}

export const GuideSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    exerciseKey: CatalogueKeySchema,
    /** Templates (research §5.2) are a later slice; only `null` is accepted. */
    extends: z.null().optional(),
    rig: z.literal(RIG_ID),
    view: GuideViewSchema,
    facing: z.enum(['right', 'left']),
    units: z.literal('bodyHeight'),
    durationMs: z.int().min(500).max(20_000),
    loop: z.enum(['cycle', 'pingpong']),
    ground: z.strictObject({
      y: num.min(-0.5).max(0.5),
      scrollPerCycle: num.min(0).max(3),
      /**
       * Scrolling floors only: a foot leaves and lands on the floor at the
       * floor's speed (no velocity jump at lift-off or touch-down; ADR 0015).
       * Off by default: on its own it drives a near-straight trailing leg to
       * full reach, so a guide turns it on together with a stride that keeps
       * toe-off reach at or below 0.97 (`guide:motion` S3).
       */
      matchFloorSpeed: z.boolean().optional(),
    }),
    /** Shortens limbs that point partly towards the camera (1 = in the picture plane). Keyframes may override it. */
    projection: ProjectionSchema.optional(),
    /**
     * Front-view guides only: drawn facing the camera (`front`, default) or
     * from behind (`back`). Same pose maths; the drawing and the muscle map
     * change (guides v2 §4.8, §4.10). The spec calls this `camera`, but that
     * key already holds the fixed camera below.
     */
    seenFrom: z.enum(['front', 'back']).optional(),
    /**
     * Front view, opt-in: a wider gap between the thigh's quads and adductors
     * shading, for a figure standing with its legs in the picture plane.
     * Guides without it draw exactly as before.
     */
    legGroove: z.literal('wide').optional(),
    /**
     * Opt-in: limbs that point at the camera are drawn as solid, rounded
     * limbs seen end on, nearer parts over further ones, instead of flat
     * outlines that shrink. `arms`: hands are solved in 3D (`ik.hand*.reach`) and
     * the elbow angle is the real one; the shoulder angle is how far the upper
     * arm is from straight ahead (`sweep`) or from hanging (`raise`).
     * `legs` (front view): the thighs may point straight at the camera, and
     * the hip angle is how far each one is from straight ahead.
     * `lying` (front view): the feet turn with the shins, for a body lying across the picture.
     * Guides without it draw exactly as before.
     */
    foreshorten: z.strictObject({ arms: z.enum(['sweep', 'raise']).optional(), legs: z.literal(true).optional(), lying: z.literal(true).optional() }).optional(),
    focus: FocusSchema.optional(),
    /**
     * Interpolation model (ADR 0015). `channels` (default): each channel is a
     * C2 spline through its key values. `phases`: the stretch between two
     * stop keys (keys without `pass`) is one movement: every channel shares
     * one minimum-jerk progress, so the figure leaves and reaches each stop
     * with zero velocity and acceleration, and joints stay in step. Pass keys
     * are timed with `npm run guide:motion -- <id> --suggest`.
     */
    motion: z.enum(['channels', 'phases']).optional(),
    /**
     * A static hold (a side plank, a wall sit): the guide shows only the held
     * position, breathing gently, so the loop never suggests a repetition. It
     * is labelled as the brief's last position; `guide:check` `still-hold`
     * fails if anything moves more than a breath.
     */
    hold: z.literal(true).optional(),
    /**
     * A joint that drives a root channel (ADR 0017, E6). Only
     * `{ joint: "kneeNear", solves: "root.y" }`, for `motion: "phases"`
     * side-view guides whose near foot is planted on the floor at every key:
     * the near knee's flexion follows the phase's minimum-jerk progress and
     * the hip height is solved from it, so a straight-knee stop eases in
     * instead of snapping. Key poses are unchanged.
     * `{ joint: "legNear", solves: "root.xy" }` (E7) drives the whole hip
     * position from the near shin angle and knee flexion (forward kinematics
     * from the planted ankle), so each leg joint follows one spline.
     */
    drive: z
      .union([
        z.strictObject({ joint: z.literal('kneeNear'), solves: z.literal('root.y') }),
        z.strictObject({ joint: z.literal('legNear'), solves: z.literal('root.xy') }),
      ])
      .optional(),
    /** Fixed square camera; omitted = fitted to every frame. */
    camera: z.strictObject({ cx: coord, cy: coord, size: num.min(0.3).max(4) }).optional(),
    props: z.array(PropSchema).max(16),
    keyframes: z.array(KeyframeSchema).min(2).max(16),
    overlays: z
      .array(z.strictObject({ type: z.literal('path'), of: propId, showIn: z.array(z.enum(['static', 'animated'])).min(1) }))
      .max(4)
      .optional(),
    checks: z.strictObject({
      /** Max horizontal travel of `barProp` (default: the first barbell), in H. */
      barDriftMax: num.min(0).max(1).optional(),
      barProp: propId.optional(),
      planted: z.array(z.enum(['footNear', 'footFar'])).max(2),
      /**
       * Limbs that pass *beside* a bench, seat or pad (outside its width, out
       * of the picture plane), e.g. a bench-press elbow dropping past the pad.
       * They skip the prop-penetration test only; the floor test still applies.
       */
      besideProps: z.array(z.enum(LIMB_GROUPS)).max(4).optional(),
      /**
       * Contact that must hold in every frame: this body part's outline
       * touches the prop (a cushion, bench, block or leg press) or the floor,
       * without a gap or sinking in (`rests-on`).
       */
      rests: z.array(z.strictObject({ part: z.enum(['trunk', 'head', ...LIMB_GROUPS]), on: z.union([z.literal('floor'), propId]), during: z.tuple([num.min(0).max(1), num.min(0).max(1)]).optional() })).max(6).optional(),
      /**
       * Angles the rig can't range-check for this movement, with the reason
       * (shown in the check output). E.g. a laces-down rear foot on a bench:
       * the rig's ankle angle is measured on the sole line, which lies near
       * in line with the shin although the real plantarflexion is ~50°.
       */
      romSkip: z.strictObject({ angles: z.array(z.enum(ANGLE_NAMES)).min(1).max(4), reason: text(160) }).optional(),
      romProfile: z.enum(ROM_PROFILE_NAMES),
    }),
    a11y: z.strictObject({ summary: text(400) }),
    review: z.strictObject({ status: z.enum(['draft', 'checked', 'approved']), renderedWith: text(60) }),
  })
  .superRefine((g, ctx) => {
    const solidArm = g.foreshorten?.arms !== undefined;
    if (g.foreshorten?.legs === true && g.view !== 'front') ctx.addIssue({ code: 'custom', path: ['foreshorten'], message: 'foreshorten.legs is for front-view guides' });
    [g.projection, ...g.keyframes.map((k) => k.projection)].forEach((p) => {
      for (const key of PROJECTION_KEYS) {
        const x = p?.[key];
        if (x !== undefined && x < MIN_FLAT_PROJECTION && !(key.startsWith('leg') && g.foreshorten?.legs === true)) ctx.addIssue({ code: 'custom', message: `projection.${key} below ${String(MIN_FLAT_PROJECTION)} needs foreshorten.legs` });
      }
    });
    g.keyframes.forEach((k, i) => {
      for (const limb of ['handNear', 'handFar'] as const) {
        const h = k.ik?.[limb];
        if (h != null && !solidArm && h.reach !== undefined) ctx.addIssue({ code: 'custom', path: ['keyframes', i, 'ik', limb], message: 'A 3D hand needs foreshorten.arms' });
      }
    });
    if (g.legGroove !== undefined && g.view !== 'front') ctx.addIssue({ code: 'custom', path: ['legGroove'], message: 'legGroove is for front-view guides' });
    const ids = g.props.map((p) => p.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Prop ids must be unique', path: ['props'] });
    const known = new Set(ids);
    g.keyframes.forEach((k, i) => {
      if (k.sameAs !== undefined && k.sameAs >= i) {
        ctx.addIssue({ code: 'custom', message: 'sameAs must point to an earlier keyframe', path: ['keyframes', i, 'sameAs'] });
      }
      for (const id of Object.keys(k.props ?? {})) {
        if (!known.has(id)) ctx.addIssue({ code: 'custom', message: `Unknown prop ${id}`, path: ['keyframes', i, 'props'] });
      }
      for (const limb of IK_LIMBS) {
        const target = k.ik?.[limb];
        if (target?.prop !== undefined && !known.has(target.prop)) {
          ctx.addIssue({ code: 'custom', message: `Unknown prop ${target.prop}`, path: ['keyframes', i, 'ik', limb] });
        }
      }
    });
    g.props.forEach((p, i) => {
      if (!('anchor' in p) || p.anchor.kind !== 'hang') return;
      if (p.type !== 'barbell' || g.view !== 'side') ctx.addIssue({ code: 'custom', message: 'A hang anchor is for a side-view barbell', path: ['props', i, 'anchor'] });
      g.keyframes.forEach((k, j) => {
        if (k.props?.[p.id] !== undefined) ctx.addIssue({ code: 'custom', message: `${p.id} hangs from the shoulders; it has no keyframe position`, path: ['keyframes', j, 'props', p.id] });
      });
    });
    g.props.forEach((p, i) => {
      if (p.type === 'frame' && p.faint === true && p.points.length > 2) ctx.addIssue({ code: 'custom', message: 'A faint frame is one straight tube', path: ['props', i, 'faint'] });
      const anchors = p.type === 'lever' ? [p.end] : p.type === 'band' ? [p.from, p.to] : [];
      for (const a of anchors) if (a.kind === 'hang') ctx.addIssue({ code: 'custom', message: 'A hang anchor is for a side-view barbell', path: ['props', i] });
      if ('anchor' in p && p.type !== 'limb_pad' && p.anchor.kind === 'limb') ctx.addIssue({ code: 'custom', message: 'A limb anchor is for lever ends, band ends and limb pads', path: ['props', i, 'anchor'] });
    });
    for (const r of g.checks.rests ?? []) {
      if (r.on !== 'floor' && !known.has(r.on)) ctx.addIssue({ code: 'custom', message: `Unknown prop ${r.on}`, path: ['checks', 'rests'] });
    }
    for (const o of g.overlays ?? []) {
      if (!known.has(o.of)) ctx.addIssue({ code: 'custom', message: `Unknown prop ${o.of}`, path: ['overlays'] });
    }
    if (g.seenFrom !== undefined && g.view !== 'front') ctx.addIssue({ code: 'custom', message: 'seenFrom is for front-view guides only', path: ['seenFrom'] });
    const pass = resolvedPass(g.keyframes);
    if (g.motion === 'phases') {
      const modes = ikModes(g.keyframes);
      if (g.ground.scrollPerCycle !== 0) ctx.addIssue({ code: 'custom', message: 'motion "phases" needs a still floor (scrollPerCycle 0)', path: ['motion'] });
      g.keyframes.forEach((k, i) => {
        const at = ['keyframes', i];
        if (k.ease !== undefined && k.ease !== 'smooth') ctx.addIssue({ code: 'custom', message: 'motion "phases" keyframes use the smooth ease', path: [...at, 'ease'] });
        if (pass[i] !== true) return;
        if (i === 0 || i === g.keyframes.length - 1) ctx.addIssue({ code: 'custom', message: 'The first and last keyframes are stops, not pass keys', path: [...at, 'pass'] });
        if ((k.holdMs ?? 0) > 0) ctx.addIssue({ code: 'custom', message: 'A pass key has no hold', path: [...at, 'holdMs'] });
        const prev = modes[i - 1];
        const here = modes[i];
        for (const limb of IK_LIMBS) {
          if (prev !== undefined && here !== undefined && prev[limb] !== here[limb]) {
            ctx.addIssue({ code: 'custom', message: `${limb} changes IK mode at a pass key (change it at a stop)`, path: [...at, 'ik', limb] });
          }
        }
      });
    } else if (pass.some((x) => x)) {
      ctx.addIssue({ code: 'custom', message: 'pass keys need motion "phases"', path: ['motion'] });
    }
    if (g.drive !== undefined) {
      if (g.motion !== 'phases' || g.view !== 'side') ctx.addIssue({ code: 'custom', message: 'drive is for motion "phases" side-view guides', path: ['drive'] });
      ikModes(g.keyframes).forEach((m, i) => {
        if (!m.footNear.includes('planted=true') || !m.footNear.includes('prop=null')) {
          ctx.addIssue({ code: 'custom', message: 'drive needs footNear planted on the floor (IK, no prop) at every keyframe', path: ['keyframes', i, 'ik', 'footNear'] });
        }
      });
    }
    if (g.ground.matchFloorSpeed === true && g.ground.scrollPerCycle === 0) {
      ctx.addIssue({ code: 'custom', message: 'matchFloorSpeed is for scrolling floors only', path: ['ground', 'matchFloorSpeed'] });
    }
    const phases = g.focus?.workPhase ?? [];
    phases.forEach((ph, i) => {
      const prev = phases[i - 1];
      if (ph.to <= ph.from) ctx.addIssue({ code: 'custom', message: 'A work phase must end after it starts', path: ['focus', 'workPhase', i] });
      if (prev !== undefined && ph.from < prev.to) ctx.addIssue({ code: 'custom', message: 'Work phases must be in order and not overlap', path: ['focus', 'workPhase', i] });
    });
    if (g.checks.barProp !== undefined && !known.has(g.checks.barProp)) {
      ctx.addIssue({ code: 'custom', message: `Unknown prop ${g.checks.barProp}`, path: ['checks', 'barProp'] });
    }
  });
export type Guide = z.infer<typeof GuideSchema>;

/** `meta.json`, written by `guide:check` next to `guide.json` (not shipped). */
export const GuideMetaSchema = z.strictObject({
  schemaVersion: z.literal(1),
  exerciseKey: CatalogueKeySchema,
  format: z.literal('fizz-figure-guide@1'),
  rig: z.literal(RIG_ID),
  view: GuideViewSchema,
  durationMs: z.int(),
  keyframes: z.int(),
  renderFps: z.int(),
  frames: z.int(),
  guideBytes: z.int(),
  attribution: text(200),
  reviewStatus: z.enum(['draft', 'checked', 'approved']),
  check: z.strictObject({
    status: z.enum(['pass', 'fail']),
    failed: z.array(z.string()),
    /** Checks that passed with a note for the guide-maker (e.g. v2 outline overlap). */
    warnings: z.array(z.string()).optional(),
  }),
  /** Muscle focus table (guides v2 §4.8): each listed muscle, its level and whether this view shows it. */
  focus: z.array(z.strictObject({ muscle: z.string(), level: z.enum(['strong', 'soft']), shown: z.boolean() })).optional(),
  /** Muscle groups drawn faint with muscle definition on (guides v2 §4.11.5). */
  faintGroups: z.array(z.string()).optional(),
});
export type GuideMeta = z.infer<typeof GuideMetaSchema>;
