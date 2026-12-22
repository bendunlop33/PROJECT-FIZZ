import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkGuide } from '../src/figure/checks';
import { v, dist } from '../src/figure/math';
import { TEMPLATE_MOTION_CONFIG } from '../src/figure/motion-config';
import { poseAt, prepareGuide } from '../src/figure/pose';
import { GuideSchema } from '../src/figure/guide-schema';
import { arm3, ARM, FORE, timedBy, UPPER, withTurns, type Frame } from '../scripts/templates/kit';
import { motionConfigSource, templateGuides } from '../scripts/templates/index';
import { baseGuide } from './figure-helpers';

const ROOT = join(import.meta.dirname, '..');
const item = (g: unknown, id: string) => checkGuide({ raw: g, bytes: 2000, dirKey: 'test-guide', entry: null }).items.find((i) => i.id === id);
const lying = (y: number) => [
  { t: 0, label: 'Start', caption: 'Lie', root: { x: 0, y, pelvisDeg: -90 } },
  { t: 1, sameAs: 0 },
];

describe('template guides', () => {
  const guides = templateGuides();

  it('committed guide.json and motion config equal their templates', () => {
    for (const g of guides) expect(readFileSync(join(ROOT, 'guides', g.key, 'guide.json'), 'utf8'), g.key).toBe(g.text);
    expect(readFileSync(join(ROOT, 'src', 'figure', 'motion-config.ts'), 'utf8')).toBe(motionConfigSource());
    expect(Object.keys(TEMPLATE_MOTION_CONFIG).sort()).toEqual(guides.map((g) => g.key).sort());
  });

  it('stay drafts (only Ben approves) and small', () => {
    for (const g of guides) {
      expect(GuideSchema.parse(g.guide).review.status).toBe('draft');
      expect(Buffer.byteLength(g.text), g.key).toBeLessThan(4096);
    }
  });
});

describe('authoring kit', () => {
  it('arm3 keeps the real bone lengths whatever the grip width', () => {
    const S = v(0, 0);
    const H = v(0.12, 0.2);
    const a = arm3(S, H, 0.115, 0.2, [0, -1, 0.3]);
    expect(Math.hypot(dist(a.elbow, S), a.depth - 0.115)).toBeCloseTo(UPPER, 6);
    expect(Math.hypot(dist(a.elbow, H), a.depth - 0.2)).toBeCloseTo(FORE, 6);
    expect(() => arm3(S, v(ARM + 0.01, 0), 0, 0, [0, 1, 0])).toThrow(/reach/);
  });

  it('adds a key where a path turns round, and keeps the labelled one', () => {
    const arc = (p: number): Frame => ({ root: { x: Math.sin(Math.PI * p * 0.8), y: p, pelvisDeg: 0 } });
    expect(withTurns(arc, [0.25, 0.5, 0.75])).toEqual([0.25, 0.5, 0.625, 0.75]);
    expect(withTurns(arc, [0.6], 0.6)).toContain(0.6);
  });

  it('timedBy follows the measured travel and keeps both ends', () => {
    const move = (p: number): Frame => ({ root: { x: 0, y: p * p, pelvisDeg: 0 } });
    const m = timedBy(move, (f) => f.root.y, 1);
    expect(m(0).root.y).toBe(0);
    expect(m(1).root.y).toBe(1);
    expect(m(0.5).root.y).toBeCloseTo(0.5, 6);
  });
});

describe('equipment building blocks', () => {
  it('rests-on: passes in contact, fails when floating or sunk', () => {
    const at = (y: number) => item({ ...baseGuide({ keyframes: lying(y), checks: { planted: [], romProfile: 'adult-default', rests: [{ part: 'trunk', on: 'floor' }] } }) }, 'rests-on');
    expect(at(0.068)?.ok).toBe(true);
    expect(at(0.1)?.ok).toBe(false);
    expect(at(0.03)?.ok).toBe(false);
  });

  it('lever-arc: a machine arm may not change length', () => {
    const lever = { id: 'arm', type: 'lever', pivotX: 0, pivotY: 0.9, end: { kind: 'hand', hand: 'near' }, tip: 'handle' };
    const guide = (x: number) =>
      baseGuide({
        props: [lever],
        keyframes: [
          { t: 0, label: 'Start', caption: 'a', root: { x: 0, y: 0.5, pelvisDeg: 0 }, joints: { shoulderNear: 30, elbowNear: 20 } },
          { t: 0.5, label: 'End', caption: 'b', joints: { shoulderNear: 30 + x, elbowNear: 20 + x } },
          { t: 1, sameAs: 0 },
        ],
      });
    expect(item(guide(0), 'lever-arc')?.ok).toBe(true);
    expect(item(guide(60), 'lever-arc')?.ok).toBe(false);
  });

  it('a shoulder shrug lifts the shoulders and hands, not the hips', () => {
    const pose = (lift: number) => poseAt(prepareGuide(baseGuide({ keyframes: [{ t: 0, label: 'S', caption: 'c', root: { x: 0, y: 0.5, pelvisDeg: 0 }, shoulderLift: lift }, { t: 1, sameAs: 0 }] })), 0).points;
    const [a, b] = [pose(0), pose(0.03)];
    expect((b.shoulderNear?.y ?? 0) - (a.shoulderNear?.y ?? 0)).toBeCloseTo(0.03, 3);
    expect(b.hip).toEqual(a.hip);
  });

  it('rejects a contact with an unknown prop', () => {
    const bad = GuideSchema.safeParse({ ...baseGuide(), checks: { planted: [], romProfile: 'adult-default', rests: [{ part: 'trunk', on: 'nope' }] } });
    expect(bad.success).toBe(false);
  });

  it('draws the cable over the body only when asked', () => {
    const cable = (front: boolean) => ({ id: 'c', type: 'cable_stack', x: -0.6, pulleyY: 0.1, hand: 'near', handle: 'stirrup', ...(front ? { cableFront: true } : {}) });
    const layer = (front: boolean) => poseAt(prepareGuide(baseGuide({ props: [cable(front)] })), 0).shapes.find((s) => s.kind === 'line' && s.paint === 'cable')?.layer;
    expect(layer(false)).toBe('mid');
    expect(layer(true)).toBe('front');
  });

  it('kettlebell and ball render in the hand', () => {
    const hand = { kind: 'hand', hand: 'near' };
    const g = baseGuide({ props: [{ id: 'kb', type: 'kettlebell', size: 'medium', anchor: hand }, { id: 'ball', type: 'ball', r: 0.06, anchor: hand }] });
    expect(poseAt(prepareGuide(g), 0).shapes.length).toBeGreaterThan(poseAt(prepareGuide(baseGuide()), 0).shapes.length);
  });
});

describe('batch 02 figure options', () => {
  const guide = (key: string): Record<string, unknown> => JSON.parse(readFileSync(join(ROOT, 'guides', key, 'guide.json'), 'utf8')) as Record<string, unknown>;

  it('legGroove is opt-in, front view only, and only standing template guides use it', () => {
    expect(GuideSchema.safeParse({ ...guide('barbell-curl'), legGroove: 'wide' }).success).toBe(false);
    expect(guide('cable-lat-pulldown').legGroove).toBeUndefined();
    const { legGroove, ...without } = guide('dumbbell-lateral-raise');
    expect(legGroove).toBe('wide');
    expect(poseAt(prepareGuide(GuideSchema.parse(guide('dumbbell-lateral-raise'))), 0).body.wideLegGroove).toBe(true);
    expect(poseAt(prepareGuide(GuideSchema.parse(without)), 0).body.wideLegGroove).toBeUndefined();
  });

  it('a pad with ridesFrom moves exactly as the hips do', () => {
    const g = prepareGuide(GuideSchema.parse(guide('machine-hack-squat')));
    const at = (t: number) => {
      const p = poseAt(g, t);
      return { hip: p.points.hip ?? v(0, 0), pad: p.colliders.find((x) => x.propId === 'back') };
    };
    const [a, b] = [at(0), at(0.3)];
    expect(dist(a.hip, b.hip)).toBeGreaterThan(0.02);
    expect(JSON.stringify(a.pad)).not.toBe(JSON.stringify(b.pad));
  });

  it('only the approved pull-ups and push-up relax an elbow limit', () => {
    const relaxed = Object.entries(TEMPLATE_MOTION_CONFIG).filter(([, c]) => c.allowance !== undefined).map(([k]) => k).sort();
    expect(relaxed).toEqual(['bodyweight-chin-up', 'bodyweight-incline-push-up', 'bodyweight-neutral-grip-pull-up', 'bodyweight-pull-up']);
  });
});
