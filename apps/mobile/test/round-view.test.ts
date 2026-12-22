import { describe, expect, it } from 'vitest';
import type { SetEditView } from '@fizz/domain';

import { claimsPageSwipe, headerWord, justLoggedView, PAGE_SWIPE, pageOffset, setHeadings, settlePageSwipe } from '../src/workout/round-view';

/** (build-22dec S1) The round page's pure rules: headings, the page swipe, the Just logged bar. */

const r = (setId: string, typeLabel: string | null, warmup = false) => ({ setId, typeLabel, warmup });

describe('headings over the set rows', () => {
  it('warm-ups and straight sets have none; Top set and Back-off once each', () => {
    expect([...setHeadings([r('w', null, true), r('a', null), r('b', null)])]).toEqual([]);
    expect([...setHeadings([r('w', null, true), r('t', 'Top'), r('b1', 'Back-off'), r('b2', 'Back-off'), r('d', 'Drop')])]).toEqual([['t', 'Top set'], ['b1', 'Back-off'], ['d', 'Drop set']]);
  });
  it('straight sets after a headed one say so, so they never read as back-offs', () => {
    expect([...setHeadings([r('t', 'Top'), r('s1', null), r('s2', null)])]).toEqual([['t', 'Top set'], ['s1', 'Working sets']]);
  });
  it('column words in sentence case, units as written', () => {
    expect(['KG', 'KG EACH', 'LB', '+KG', 'ASSIST KG', 'REPS', 'TIME'].map(headerWord)).toEqual(['kg', 'kg each', 'lb', '+kg', 'Assist kg', 'Reps', 'Time']);
  });
});

describe('the page swipe', () => {
  it('claims a clear sideways drag only: not a tap, a vertical or diagonal scroll, or the back gesture’s edge', () => {
    expect(claimsPageSwipe({ startX: 200, dx: -30, dy: 5 })).toBe(true);
    expect(claimsPageSwipe({ startX: 200, dx: 30, dy: -5 })).toBe(true);
    expect(claimsPageSwipe({ startX: 200, dx: -PAGE_SWIPE.claimDx, dy: 0 })).toBe(false);
    expect(claimsPageSwipe({ startX: 200, dx: 5, dy: 60 })).toBe(false);
    expect(claimsPageSwipe({ startX: 200, dx: 40, dy: 30 })).toBe(false);
    expect(claimsPageSwipe({ startX: PAGE_SWIPE.edge, dx: 80, dy: 0 })).toBe(false);
  });
  it('follows the finger, and only gives a little where there is no page', () => {
    expect(pageOffset({ dx: -120, canPrev: false, canNext: true })).toBe(-120);
    expect(pageOffset({ dx: 120, canPrev: false, canNext: true })).toBe(30);
    expect(pageOffset({ dx: -120, canPrev: true, canNext: false })).toBe(-30);
  });
  it('a long one lands one step on, a short one springs back; never past the ends or before it is measured', () => {
    const both = { width: 400, canPrev: true, canNext: true };
    expect(settlePageSwipe({ ...both, dx: -113 })).toBe('next');
    expect(settlePageSwipe({ ...both, dx: 113 })).toBe('prev');
    expect(settlePageSwipe({ ...both, dx: -112 })).toBeNull();
    expect(settlePageSwipe({ ...both, dx: -390 })).toBe('next');
    expect(settlePageSwipe({ dx: -300, width: 400, canPrev: true, canNext: false })).toBeNull();
    expect(settlePageSwipe({ dx: 300, width: 400, canPrev: false, canNext: true })).toBeNull();
    expect(settlePageSwipe({ ...both, width: 0, dx: -300 })).toBeNull();
  });
});

describe('Just logged', () => {
  const step = (enabled: boolean) => ({ enabled });
  const view = (over: Record<string, unknown>) => ({ setId: 's1', exerciseName: 'Back squat', stepName: 'Set 1', convention: 'total', loadField: { value: 107.5, unitText: 'kg', assisted: false, down: step(true), up: step(false) }, reps: { value: 8, down: step(true), up: step(true) }, ...over }) as unknown as SetEditView;
  it('the newest set with its weight and reps; a step the gym can’t make is off (top of the rack)', () => {
    expect(justLoggedView(view({}))).toEqual({ setId: 's1', title: 'Just logged · Back squat, set 1', load: { text: '107.5 kg', spoken: 'weight', down: true, up: false }, reps: { text: '8 reps', spoken: 'reps', down: true, up: true } });
  });
  it('per hand, assisted and one rep read right', () => {
    expect(justLoggedView(view({ convention: 'per_hand', loadField: { value: 24, unitText: 'kg each', assisted: false, down: step(true), up: step(true) } }))?.load?.text).toBe('24 kg each');
    expect(justLoggedView(view({ convention: 'assistance', loadField: { value: 20, unitText: 'kg', assisted: true, down: step(true), up: step(true) } }))?.load?.spoken).toBe('assistance');
    expect(justLoggedView(view({ reps: { value: 1, down: step(false), up: step(true) } }))?.reps?.text).toBe('1 rep');
  });
  it('bodyweight steps reps only; a timed hold or cardio, or no logged set: no bar', () => {
    expect(justLoggedView(view({ loadField: null }))).toMatchObject({ load: null, reps: { text: '8 reps' } });
    expect(justLoggedView(view({ loadField: null, reps: null }))).toBeNull();
    expect(justLoggedView(null)).toBeNull();
  });
});
