import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { createHarness } from './harness';

/**
 * `fixtures/build-798.db.gz`: a database written by build 798's own code (commit e43f1221) from made-up data: block 3
 * running, its old weekly, block, workout and training reviews (one change applied), a block feel, and a workout in
 * progress with one set logged. An update over it must open all of it (forward-only).
 */
export const WORKOUT = '00000000-0000-4000-8000-000000000773';
export const IN_PROGRESS = '00000000-0000-4000-8000-000000000809';

/** The app as it opens after the update, on build 798's own database. */
export async function updated(opts: Parameters<typeof createHarness>[1] = {}) {
  const h = createHarness('2026-10-30T17:20:00.000Z', { ...opts, idStart: 500_000 });
  await h.launch();
  await h.forceClose();
  const name = readdirSync(h.dir).find((n) => /^training-\d+\.db$/.test(n)) ?? '';
  for (const n of readdirSync(h.dir).filter((x) => x.startsWith(`${name}-`))) rmSync(join(h.dir, n));
  writeFileSync(join(h.dir, name), gunzipSync(readFileSync(join(import.meta.dirname, 'fixtures/build-798.db.gz'))));
  const launched = await h.launch();
  return { h, launched, s: launched.services };
}

