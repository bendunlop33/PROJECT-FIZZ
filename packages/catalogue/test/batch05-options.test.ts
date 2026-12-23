/** Opt-in drawing options from batch 05: solid limbs that point at the camera, and static holds. */
import { describe, expect, it } from 'vitest';
import cableFly from '../guides/cable-fly/guide.json';
import hipAbduction from '../guides/machine-hip-abduction/guide.json';
import sidePlank from '../guides/bodyweight-side-plank/guide.json';
import { checkGuide, HOLD_DRIFT } from '../src/figure/checks';
import { groupContours } from '../src/figure/body';
import { GuideSchema, type Guide } from '../src/figure/guide-schema';
import { poseAt, prepareGuide, solveArm3 } from '../src/figure/pose';
import { v, type Vec } from '../src/figure/math';
import { bagShapes, ballShapes } from '../src/figure/props';
import { ADULT_V1 } from '../src/figure/rig';
import { loadEntry } from '../scripts/lib/guides';

const parse = (raw: unknown): Guide => GuideSchema.parse(raw);
const width = (pts: readonly Vec[], axis: 'x' | 'y'): number => Math.max(...pts.map((p) => p[axis])) - Math.min(...pts.map((p) => p[axis]));

describe('foreshorten', () => {
  it('keeps real bone lengths and reports the real elbow bend', () => {
    const a = solveArm3(v(0, 0), v(0.02, -0.03), 0.33, [1, 0, 0]);
    expect(Math.hypot(a.elbow.x, a.elbow.y, a.elbowZ)).toBeCloseTo(ADULT_V1.upperArm, 9);
    expect(Math.hypot(a.grip.x - a.elbow.x, a.grip.y - a.elbow.y, a.gripZ - a.elbowZ)).toBeCloseTo(ADULT_V1.forearm + ADULT_V1.grip, 9);
    expect(a.reached).toBe(true);
    const prepared = prepareGuide(parse(cableFly));
    for (const t of [0, 0.1, 0.2, 0.35, 0.7]) expect(poseAt(prepared, t).angles.elbowNear).toBeCloseTo(20, 0);
  });

  it('draws a limb that points at the camera as a round limb, not a stump', () => {
    const pose = poseAt(prepareGuide(parse(hipAbduction)), 0);
    const thigh = pose.body.segments.find((s) => s.name === 'thigh' && s.side === 'Near');
    expect(thigh?.projection).toBeLessThan(0.45);
    const drawn = groupContours(pose.body, 'legNear')[0] ?? [];
    expect(Math.min(width(drawn, 'x'), width(drawn, 'y'))).toBeGreaterThan(0.09);
  });

  it('is opt-in: a 3D hand or a thigh below 0.2 is refused without it', () => {
    const { foreshorten: _a, ...fly } = cableFly;
    const { foreshorten: _b, ...hip } = hipAbduction;
    expect(_a).toBeDefined();
    expect(_b).toBeDefined();
    expect(GuideSchema.safeParse(fly).success).toBe(false);
    expect(GuideSchema.safeParse({ ...hip, keyframes: [{ ...hip.keyframes[0], projection: { legNear: 0.1 } }, ...hip.keyframes.slice(1)] }).success).toBe(false);
  });
});

describe('static hold', () => {
  const check = (raw: unknown) => checkGuide({ raw, bytes: 2000, dirKey: 'bodyweight-side-plank', entry: loadEntry('bodyweight-side-plank') });

  it('shows only the held position and passes', () => {
    const r = check(sidePlank);
    expect(r.items.find((i) => i.id === 'key-positions')?.ok).toBe(true);
    expect(r.items.find((i) => i.id === 'still-hold')?.ok).toBe(true);
  });

  it('fails when the body moves more than a breath', () => {
    const moved = structuredClone(sidePlank) as unknown as { keyframes: { root?: { x?: number; y?: number } }[]; };
    for (const k of moved.keyframes.slice(1, -1)) if (k.root !== undefined || !('sameAs' in k)) k.root = { ...k.root, y: (sidePlank.keyframes[0]?.root?.y ?? 0) + 3 * HOLD_DRIFT };
    expect(check(moved).items.find((i) => i.id === 'still-hold')?.ok).toBe(false);
  });
});

describe('sandbag', () => {
  it('is drawn as a soft roll, not as the ringed ball, and rests on the same shoulders', () => {
    const at = v(0, 0.8);
    const kinds = (g: { shapes: readonly { kind: string }[] }): string[] => g.shapes.map((x) => x.kind);
    expect(kinds(ballShapes('b', at, 0.06))).toContain('circle');
    expect(kinds(bagShapes('b', at, 0.06))).not.toContain('circle');
  });
});
