/**
 * Extracts the body-map path data from react-native-body-highlighter 3.2.0 (MIT, (c) 2022 ELABBASSI Hicham) into
 * `packages/catalogue/data/body-map/figures.json`. The package is untrusted data: its `dist/assets/*.js` files are READ
 * AS TEXT and parsed as a JSON-like literal; nothing from it is required, imported or run, and it is not a dependency.
 *
 * Usage (from the repo root; `<dir>` is the extracted package, e.g. from `npm pack react-native-body-highlighter@3.2.0`):
 *   node --import ./packages/catalogue/scripts/ts-hooks.ts packages/catalogue/scripts/build-body-map.ts <dir>/package
 *
 * The library's open-palm hands are dropped; our own side-on hand replaces them at the same place (the bounds of the
 * dropped hand paths), mirrored for the other side.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Region = { slug: string; role: 'muscle' | 'skin' | 'hair'; group: string | null; d: string[] };
type Bounds = [number, number, number, number];

const GROUP: Record<string, string | null> = {
  chest: 'Chest', biceps: 'Biceps', triceps: 'Triceps', deltoids: 'Shoulders', abs: 'Core', obliques: 'Core', 'upper-back': 'Back', 'lower-back': 'Back', trapezius: 'Back',
  adductors: 'Quads', quadriceps: 'Quads', gluteal: 'Glutes', hamstring: 'Hamstrings', calves: 'Calves', forearm: 'Forearms',
};

/** The library's file as data: strip comments and the export wrapper, quote keys, drop trailing commas, JSON.parse. */
function parseLiteral(file: string): { slug: string; path: { common?: string[]; left?: string[]; right?: string[] } }[] {
  let t = readFileSync(file, 'utf8').replace(/\/\/[^\n]*/g, '');
  t = t.slice(t.indexOf('= [') + 2).trim().replace(/;$/, '');
  t = t.replace(/([{,]\s*)([A-Za-z_]+)\s*:/g, '$1"$2":').replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(t) as { slug: string; path: { common?: string[]; left?: string[]; right?: string[] } }[];
}

/** Loose bounds of an SVG path (control points of resolved commands): enough to place a hand and fit a figure. */
function pathBounds(d: string): Bounds {
  let pos = 0;
  let x = 0, y = 0, sx = 0, sy = 0, cmd = 'M';
  const b: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (px: number, py: number) => { b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], py); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], py); };
  const skip = () => { while (pos < d.length && /[\s,]/.test(d[pos] as string)) pos += 1; };
  const num = (): number => {
    skip();
    const m = /^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(d.slice(pos));
    if (m === null) throw new Error(`bad path near ${d.slice(pos, pos + 12)}`);
    pos += m[0].length;
    return Number(m[0]);
  };
  const flag = (): number => { skip(); const c = d[pos]; pos += 1; return c === '1' ? 1 : 0; };
  const arity: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  while (true) {
    skip();
    if (pos >= d.length) break;
    if (/[a-zA-Z]/.test(d[pos] as string)) { cmd = d[pos] as string; pos += 1; }
    const rel = cmd === cmd.toLowerCase();
    const k = cmd.toLowerCase();
    if (k === 'z') { x = sx; y = sy; continue; }
    const a: number[] = [];
    for (let n = 0; n < (arity[k] ?? 0); n += 1) a.push(k === 'a' && (n === 3 || n === 4) ? flag() : num());
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (k === 'h') x = ox + (a[0] ?? 0);
    else if (k === 'v') y = oy + (a[0] ?? 0);
    else if (k === 'c') { add(ox + (a[0] ?? 0), oy + (a[1] ?? 0)); add(ox + (a[2] ?? 0), oy + (a[3] ?? 0)); x = ox + (a[4] ?? 0); y = oy + (a[5] ?? 0); }
    else if (k === 's' || k === 'q') { add(ox + (a[0] ?? 0), oy + (a[1] ?? 0)); x = ox + (a[2] ?? 0); y = oy + (a[3] ?? 0); }
    else if (k === 'a') { x = ox + (a[5] ?? 0); y = oy + (a[6] ?? 0); }
    else { x = ox + (a[0] ?? 0); y = oy + (a[1] ?? 0); }
    add(x, y);
    if (k === 'm') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
  }
  return b;
}

const union = (bs: Bounds[]): Bounds => bs.reduce<Bounds>((u, b) => [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);

/** Our own side-on hand (fingers down, thumb on the inner side), drawn in a box; `inner` = +1 thumb on the right. */
function handPath(b: Bounds, inner: 1 | -1): string {
  const [x0, y0, x1, y1] = b;
  const w = x1 - x0, h = y1 - y0;
  const X = (u: number) => (x0 + (inner === 1 ? u : 1 - u) * w).toFixed(1);
  const Y = (v: number) => (y0 + v * h).toFixed(1);
  return `M${X(0.2)} ${Y(0)}L${X(0.78)} ${Y(0)}Q${X(0.92)} ${Y(0.05)} ${X(0.9)} ${Y(0.3)}L${X(1.05)} ${Y(0.5)}Q${X(1.08)} ${Y(0.58)} ${X(0.98)} ${Y(0.6)}L${X(0.88)} ${Y(0.55)}L${X(0.84)} ${Y(0.85)}Q${X(0.8)} ${Y(1)} ${X(0.5)} ${Y(1)}Q${X(0.2)} ${Y(1)} ${X(0.16)} ${Y(0.85)}L${X(0.1)} ${Y(0.3)}Q${X(0.08)} ${Y(0.05)} ${X(0.2)} ${Y(0)}Z`;
}

const dir = process.argv[2];
if (dir === undefined) throw new Error('usage: build-body-map.ts <extracted package dir>');
const figures: Record<string, { regions: Region[]; hands: string[]; bounds: Bounds }> = {};
for (const [key, file] of [['male_front', 'bodyFront.js'], ['male_back', 'bodyBack.js'], ['female_front', 'bodyFemaleFront.js'], ['female_back', 'bodyFemaleBack.js']] as const) {
  const entries = parseLiteral(join(dir, 'dist', 'assets', file));
  const regions: Region[] = [];
  const hands: string[] = [];
  const handBoxes: { side: 'left' | 'right'; box: Bounds[] }[] = [{ side: 'left', box: [] }, { side: 'right', box: [] }];
  for (const e of entries) {
    if (e.slug === 'hands') {
      for (const side of handBoxes) for (const p of e.path[side.side] ?? []) side.box.push(pathBounds(p));
      continue;
    }
    const d = [...(e.path.common ?? []), ...(e.path.left ?? []), ...(e.path.right ?? [])];
    const group = GROUP[e.slug] ?? null;
    regions.push({ slug: e.slug, role: e.slug === 'hair' ? 'hair' : group === null ? 'skin' : 'muscle', group, d });
  }
  // The figure's centre line decides which hand is on which side: the thumb faces the body.
  const all = union(regions.flatMap((r) => r.d.map(pathBounds)));
  const mid = (all[0] + all[2]) / 2;
  for (const side of handBoxes) {
    if (side.box.length === 0) continue;
    const u = union(side.box);
    // The library's open palm spans fingers wider than a side-on hand: ours is 60% as wide and 80% as tall, at the body side, from the wrist.
    const inner: 1 | -1 = (u[0] + u[2]) / 2 < mid ? 1 : -1;
    const w = u[2] - u[0];
    const box: Bounds = inner === 1 ? [u[2] - 0.6 * w, u[1], u[2], u[1] + 0.8 * (u[3] - u[1])] : [u[0], u[1], u[0] + 0.6 * w, u[1] + 0.8 * (u[3] - u[1])];
    hands.push(handPath(box, inner));
  }
  const withHands = union([all, ...handBoxes.filter((s) => s.box.length > 0).map((s) => union(s.box))]);
  figures[key] = { regions, hands, bounds: withHands.map((n) => Math.round(n * 10) / 10) as Bounds };
}
const out = {
  source: 'react-native-body-highlighter 3.2.0',
  licence: 'MIT, Copyright (c) 2022 ELABBASSI Hicham. See NOTICE.md next to this file.',
  figures,
};
writeFileSync(new URL('../data/body-map/figures.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(Object.fromEntries(Object.entries(figures).map(([k, f]) => [k, { regions: f.regions.length, hands: f.hands.length, bounds: f.bounds }])));
