/**
 * `node --import ./packages/catalogue/scripts/ts-hooks.ts packages/catalogue/scripts/guide-sheet.ts --out=<file.png> [--guides=<dir>] [--px=220] [--light] [--mid] [--per=<n>] <id>…`
 *
 * One review sheet for many guides: a row each with every key position (and,
 * with `--mid`, the in-between frames), so a batch can be looked at without a
 * 2.8 MB preview set per guide. Written outside the repo.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { GuideSchema } from '../src/figure/guide-schema.ts';
import { DEFAULT_MUSCLE_DEFINITION } from '../src/figure/muscle-map.ts';
import { keyFrameStops, overlayTraces } from '../src/figure/playback.ts';
import { poseAt, prepareGuide } from '../src/figure/pose.ts';
import { DIRECTION_D_GUIDE_TOKENS, guideStyleFromTokens } from '../src/figure/style.ts';
import { fitCamera, renderFrameBody } from '../src/figure/svg.ts';
import { loadEntry } from './lib/guides.ts';
import { GUIDES_DIR } from './lib/paths.ts';

const args = process.argv.slice(2);
const opt = (n: string): string | undefined => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const ids = args.filter((a) => !a.startsWith('--'));
const out = opt('out');
if (out === undefined || ids.length === 0) throw new Error('Usage: guide-sheet --out=<file.png> <id>…');
const dir = opt('guides') ?? GUIDES_DIR;
const PX = Number(opt('px') ?? 220);
const per = Number(opt('per') ?? 1);
const scheme = args.includes('--light') ? 'light' : 'dark';
const style = guideStyleFromTokens(DIRECTION_D_GUIDE_TOKENS[scheme]);
const [bg, fg] = scheme === 'light' ? ['#F6F3EF', '#57504A'] : ['#0D0C0B', '#B5ADA5'];
const GAP = 8;
const rows = ids.map((id, n) => {
  const prepared = prepareGuide(GuideSchema.parse(JSON.parse(readFileSync(join(dir, id, 'guide.json'), 'utf8'))));
  const camera = fitCamera(prepared);
  const entry = loadEntry(id);
  const muscles = entry === null ? null : { primary: entry.primaryMuscles, secondary: entry.secondaryMuscles };
  const trace = overlayTraces(prepared, 'static')[0];
  const stops = keyFrameStops(prepared).map((k) => ({ t: k.t, name: k.label, key: true }));
  const last = stops[stops.length - 1]?.t ?? 1;
  const mids = args.includes('--mid') ? [0.3, 0.5, 0.7].map((x) => ({ t: x * last, name: '', key: false })) : [];
  const frames = [...stops, ...mids].sort((a, b) => a.t - b.t);
  return {
    id,
    frames: frames.map((f, i) => ({
      name: f.name,
      body: renderFrameBody(poseAt(prepared, f.t), { px: PX, style, camera, muscles, definition: DEFAULT_MUSCLE_DEFINITION, idPrefix: `r${n}f${i}`, ...(f.key && trace ? { trace } : {}) }),
    })),
  };
});
const cols = Math.max(...rows.map((r) => r.frames.length));
const cellW = cols * (PX + GAP) + GAP;
const cellH = PX + 26;
const w = cellW * per;
const h = Math.ceil(rows.length / per) * cellH;
const text = (x: number, y: number, s: string): string => `<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="12" fill="${fg}">${s}</text>`;
const parts = rows.flatMap((r, i) => {
  const x0 = (i % per) * cellW;
  const y0 = Math.floor(i / per) * cellH;
  return r.frames.map((f, j) => `<g transform="translate(${x0 + GAP + j * (PX + GAP)} ${y0 + 4})">${f.body}</g>${text(x0 + GAP + j * (PX + GAP) + 2, y0 + PX + 18, j === 0 ? `${r.id}: ${f.name}` : f.name)}`);
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${bg}"/>${parts.join('')}</svg>`;
writeFileSync(out, new Resvg(svg, { fitTo: { mode: 'zoom', value: Number(opt('zoom') ?? 1.5) }, font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' } }).render().asPng());
console.log(`Wrote ${out}`);
