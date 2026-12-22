/** Body placements shared by the batches. */
import { v, type Vec } from '../../src/figure/math.ts';
import { flatFeet, hipFrom, R, trunkOf, type Ik } from './kit.ts';

export const bodyOf = (hip: Vec, lean: number, neck = 0): { hip: Vec; lean: number; neck: number } => ({ hip, lean, neck });
export const trunk = (b: { hip: Vec; lean: number; neck?: number }): ReturnType<typeof trunkOf> => trunkOf({ root: { x: b.hip.x, y: b.hip.y, pelvisDeg: b.lean }, joints: { neck: b.neck ?? 0 } });
/** Hip height sitting on a pad at `h`. */
export const SIT = 0.068;
/** Neck angle that rests the head on the pad or floor when lying face up. */
export const SUPINE_NECK = -10;
export const SEATED: Ik = flatFeet(0.262);

export const STANDING = hipFrom(v(0, R.foot.ankleHeight), 3, 7);

/** Lying on a flat bench (pad top 0.24 H), head on the left, feet flat: same framing as the bench press. */
export const BENCH_BODY = bodyOf(v(0.12, 0.308), -90, SUPINE_NECK);
export const BENCH_LEGS: Ik = { footNear: { x: 0.337, y: 0, planted: true }, footFar: { x: 0.325, y: 0, planted: true } };
