import { describe, expect, it } from 'vitest';
import type { MuscleCreditInfo } from '@fizz/domain';

import { figureSide, plannedFigure } from '../src/today/planned-figure';
import { recentWhen, todayPreview } from '../src/today/today-view';

/** (build-22dec S1) Today's next workout and Recent, pure. */

const ex = (n: number, over = {}) => ({ key: `k${String(n)}`, name: `E${String(n)}`, sets: '3 × 6–8', target: '107.5', held: false, accessibilityLabel: `E${String(n)}, 3 sets`, ...over });

describe('todayPreview', () => {
  it('the first three exercises and how many more', () => {
    const p = todayPreview([ex(1), ex(2, { target: '—' }), ex(3, { held: true }), ex(4)]);
    expect(p.rows.map((r) => [r.name, r.value, r.held])).toEqual([['E1', '3 × 6–8, 107.5', false], ['E2', '3 × 6–8', false], ['E3', '3 × 6–8, 107.5', true]]);
    expect(p.more).toBe(1);
    expect(todayPreview([ex(1)]).more).toBe(0);
  });
});

describe('recentWhen', () => {
  it('Today, Yesterday, the weekday within a week, else the date', () => {
    const when = (d: string) => recentWhen(d, '2026-12-22', 'the date');
    expect(['2026-12-22', '2026-12-21', '2026-12-20', '2026-12-16', '2026-12-15'].map(when)).toEqual(['Today', 'Yesterday', 'Sun', 'Wed', 'the date']);
    expect(when('2026-12-23')).toBe('the date');
  });
});

describe('plannedFigure', () => {
  const info: Record<string, MuscleCreditInfo> = {
    squat: { id: 'squat', name: 'Squat', primaryMuscles: ['quads'], secondaryMuscles: ['glutes'], movementPattern: 'squat', measurement: 'reps' } as unknown as MuscleCreditInfo,
    row: { id: 'row', name: 'Row', primaryMuscles: ['lats'], secondaryMuscles: ['biceps'], movementPattern: 'horizontal_pull', measurement: 'reps' } as unknown as MuscleCreditInfo,
  };
  const of = (id: string) => info[id] ?? null;
  it('lights what the exercises train directly, on the side with most of it', () => {
    const v = plannedFigure(['squat'], of);
    expect(v?.muscles.filter((m) => m.step === 'worked').map((m) => m.group)).toEqual(['Quads']);
    expect(v && figureSide(v)).toBe('front');
    expect(plannedFigure(['row'], of)?.sides).toBe('back');
  });
  it('an exercise it doesn’t know: no figure, never a partial one', () => {
    expect(plannedFigure(['squat', 'mine'], of)).toBeNull();
    expect(plannedFigure([], of)).toBeNull();
  });
});
