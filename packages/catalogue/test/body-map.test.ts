import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { bodyMapFigure } from '../src/body-map';

const GROUPS = new Set(['Chest', 'Back', 'Shoulders', 'Quads', 'Hamstrings', 'Glutes', 'Triceps', 'Biceps', 'Calves', 'Core', 'Forearms']);

describe('body map data', () => {
  for (const gender of [undefined, 'male', 'female'] as const)
    for (const side of ['front', 'back'] as const)
      it(`${gender ?? 'unset'} ${side}: regions, two hands, valid groups`, () => {
        const f = bodyMapFigure(gender, side);
        expect(f.hands).toHaveLength(2);
        expect(f.regions.some((r) => r.role === 'muscle')).toBe(true);
        for (const r of f.regions) {
          expect(r.d.length).toBeGreaterThan(0);
          if (r.role === 'muscle') expect(GROUPS.has(r.group ?? '')).toBe(true);
          for (const d of r.d) expect(d).toMatch(/^[Mm]/);
        }
        expect(f.bounds.every((n) => Number.isFinite(n))).toBe(true);
      });
  it('unset gender is the male figure; the MIT notice sits next to the data', () => {
    expect(bodyMapFigure(undefined, 'front')).toBe(bodyMapFigure('male', 'front'));
    const notice = readFileSync(new URL('../data/body-map/NOTICE.md', import.meta.url), 'utf8');
    expect(notice).toContain('ELABBASSI Hicham');
    expect(existsSync(new URL('../data/body-map/figures.json', import.meta.url))).toBe(true);
  });
});
