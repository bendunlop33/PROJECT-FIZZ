/**
 * `node --import ./packages/catalogue/scripts/ts-hooks.ts packages/catalogue/scripts/guide-fingerprint.ts <out.json>|--compare=<file> [<id>…]`
 *
 * Proof that a renderer or schema change leaves existing guides alone. Hashes,
 * per guide, everything drawn in every playback frame: the full-precision
 * `frameOps` (what the app's Skia player executes) and the SVG text, at the
 * thumbnail and card sizes, for each muscle-definition mode, plus the fitted
 * camera. Equal hashes mean equal draw calls, so equal pixels. Write a file
 * before the change and compare after it. Not a committed baseline: the last
 * bit of a float may differ between Node builds.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { frameOps } from '../src/figure/draw.ts';
import { GuideSchema } from '../src/figure/guide-schema.ts';
import { MUSCLE_DEFINITIONS } from '../src/figure/muscle-map.ts';
import { overlayTraces, playbackTimes } from '../src/figure/playback.ts';
import { poseAt, prepareGuide } from '../src/figure/pose.ts';
import { DIRECTION_D_GUIDE_TOKENS, guideStyleFromTokens } from '../src/figure/style.ts';
import { fitCamera, renderFrameBody } from '../src/figure/svg.ts';
import { guideIds, loadGuideFile } from './lib/guides.ts';

const args = process.argv.slice(2);
const compare = args.find((a) => a.startsWith('--compare='))?.slice('--compare='.length);
const baseline = compare === undefined ? null : (JSON.parse(readFileSync(compare, 'utf8')) as Record<string, string>);
const out = baseline === null ? args[0] : undefined;
if (baseline === null && out === undefined) throw new Error('Give an output file or --compare=<file>');
const ids = baseline === null ? (args.length > 1 ? args.slice(1) : guideIds()) : Object.keys(baseline);

const result: Record<string, string> = {};
let frames = 0;
for (const id of ids) {
  const file = loadGuideFile(id);
  const prepared = prepareGuide(GuideSchema.parse(file.raw));
  const camera = fitCamera(prepared);
  const muscles = file.entry === null ? null : { primary: file.entry.primaryMuscles, secondary: file.entry.secondaryMuscles };
  const trace = overlayTraces(prepared, 'static')[0];
  const hash = createHash('sha256').update(JSON.stringify(camera));
  for (const t of playbackTimes(prepared.guide)) {
    const pose = poseAt(prepared, t);
    for (const px of [115, 240]) {
      for (const definition of MUSCLE_DEFINITIONS) {
        const opts = { px, camera, muscles, definition, ...(trace ? { trace } : {}) };
        hash.update(JSON.stringify(frameOps(pose, opts)));
        for (const scheme of ['dark', 'light'] as const) hash.update(renderFrameBody(pose, { ...opts, style: guideStyleFromTokens(DIRECTION_D_GUIDE_TOKENS[scheme]) }));
        frames += 1;
      }
    }
  }
  result[id] = hash.digest('hex');
}
if (baseline === null) {
  writeFileSync(out as string, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`Wrote ${ids.length} fingerprints (${frames} frame renders × dark/light).`);
} else {
  const changed = ids.filter((id) => result[id] !== baseline[id]);
  console.log(changed.length === 0 ? `All ${ids.length} guides draw identically (${frames} frame renders × dark/light).` : `CHANGED: ${changed.join(', ')}`);
  if (changed.length > 0) process.exitCode = 1;
}
