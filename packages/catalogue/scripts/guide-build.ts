/**
 * `node --import ./packages/catalogue/scripts/ts-hooks.ts packages/catalogue/scripts/guide-build.ts [<id>…] [--out=<dir>] [--check]`
 *
 * Writes `guide.json` for the template guides (`scripts/templates/`) and the
 * generated motion config (`src/figure/motion-config.ts`). `--out` writes to
 * another folder (a draft to look at); `--check` only reports files that
 * differ from their template.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { GUIDES_DIR } from './lib/paths.ts';
import { templateGuides, motionConfigSource } from './templates/index.ts';

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
const out = args.find((a) => a.startsWith('--out='))?.slice('--out='.length);
const check = args.includes('--check');
const files: [string, string][] = [];
for (const g of templateGuides()) if (only.length === 0 || only.includes(g.key)) files.push([join(out ?? GUIDES_DIR, g.key, 'guide.json'), g.text]);
if (out === undefined) files.push([join(GUIDES_DIR, '..', 'src', 'figure', 'motion-config.ts'), motionConfigSource()]);
let stale = 0;
for (const [path, text] of files) {
  if (existsSync(path) && readFileSync(path, 'utf8') === text) continue;
  stale += 1;
  if (check) console.log(`stale: ${path}`);
  else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    console.log(`wrote ${path}`);
  }
}
console.log(`${files.length} files, ${stale} ${check ? 'stale' : 'written'}.`);
if (check && stale > 0) process.exitCode = 1;
