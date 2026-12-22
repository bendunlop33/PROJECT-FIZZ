import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

import { RASTER_SHARDS, rasterShard } from './definition-raster-shard';

it('has one test file for every part, so no guide is skipped', () => {
  const files = readdirSync(import.meta.dirname).filter((f) => /^definition-raster-\d+\.test\.ts$/.test(f)).sort();
  expect(files).toEqual(Array.from({ length: RASTER_SHARDS }, (_, i) => `definition-raster-${String(i + 1)}.test.ts`));
});

rasterShard(1);
