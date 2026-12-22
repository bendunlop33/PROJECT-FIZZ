/**
 * Muscle focus (guides v2 §4): which body regions are coloured for the
 * muscles a catalogue entry lists. The map is written in the spec's notation
 * (§4.5) and parsed once into typed regions, so the table here can be read
 * against the spec line by line.
 *
 * Notation: `segment.surface s0–s1 dD` (an edge band, surface `front`/`back`
 * in a side view, `lat`/`med` in front/back views) or `segment.face s0–s1 cC
 * wW` (a lens across the segment; `±c` = a mirrored left/right pair on the
 * trunk; `wA>B` = width from A at s0 to B at s1; `cA>B` = centre moving
 * from A to B, e.g. a lat sweeping from the waist out to the armpit), or
 * `hand.full`. `blunt0` / `blunt1` end the region in a rounded cap at s0 /
 * s1 instead of tapering it to a point there (the deltoid's top; the lower
 * back and lats either side of their groove).
 *
 * `trunk` is the pelvis–lumbar–thorax chain read as one segment, so a muscle
 * that spans the trunk (abs, lower back, lats) is one smooth shape rather
 * than a bead per segment. Its `s` is segment index + local s: pelvis
 * −0.7…1, lumbar 1…2, thorax 2…3 (e.g. `trunk.front 0.3–2.35` runs from
 * pelvis 0.3 to thorax 0.35).
 *
 * Source of truth for *which* muscles: the catalogue entry only (rule 6);
 * a guide can hide, adjust or add regions only for muscles the entry lists.
 */
import type { Muscle } from '../vocab';
import { MUSCLES } from '../vocab';
import type { DetailTier } from './draw';
import type { GuideFocus, RegionAdjust } from './guide-schema';
import { SEGMENT_NAMES, type SegmentName } from './profiles';

export type FocusView = 'side' | 'front' | 'back';
export type MuscleLevel = 'strong' | 'soft';

/** A region's base: one body segment, or `trunk` (the pelvis–lumbar–thorax chain as one). */
export type RegionSeg = SegmentName | 'trunk';

/** Which ends of a region are a rounded cap rather than a taper to a point (`blunt0`, `blunt1`); omitted = both tapered. */
export type RegionEnds = readonly [boolean, boolean];

export type RegionSpec =
  | { kind: 'edge'; seg: RegionSeg; surface: 'front' | 'back' | 'lat' | 'med'; s: readonly [number, number]; d: number; blunt?: RegionEnds }
  | { kind: 'face'; seg: RegionSeg; s: readonly [number, number]; c: readonly [number, number]; w: readonly [number, number]; mirror: boolean; blunt?: RegionEnds }
  | { kind: 'hand' };

/** Highest `s` a region may reach: a little past a segment's end, or the top of the trunk chain. */
export const regionMaxS = (seg: RegionSeg): number => (seg === 'trunk' ? 3 : 1.5);

const NUM = String.raw`[+-]?\d*\.?\d+`;

/** `A` or `A>B` (a value that runs from A at s0 to B at s1). */
const pair = (text: string): [number, number] => {
  const [a, b] = text.split('>');
  return [Number(a), Number(b ?? a)];
};
const RANGE = new RegExp(String.raw`^(${NUM})(?:–|\.\.)(${NUM})$`);

/** Parses one region in the map's notation; null if it isn't valid. */
export function parseRegion(text: string): RegionSpec | null {
  const tokens = text.replace(/−/g, '-').trim().split(/\s+/);
  const head = tokens[0];
  if (head === undefined) return null;
  if (head === 'hand.full') return tokens.length === 1 ? { kind: 'hand' } : null;
  const [segName, surface] = head.split('.');
  if (segName !== 'trunk' && !(SEGMENT_NAMES as readonly string[]).includes(segName ?? '')) return null;
  const seg = segName as RegionSeg;
  let s: [number, number] | null = null;
  let d: number | null = null;
  let c: [number, number] | null = null;
  let mirror = false;
  let w: [number, number] | null = null;
  const blunt: [boolean, boolean] = [false, false];
  for (const tok of tokens.slice(1)) {
    const range = RANGE.exec(tok);
    if (range) {
      s = [Number(range[1]), Number(range[2])];
    } else if (tok === 'blunt0' || tok === 'blunt1') {
      const i = tok === 'blunt0' ? 0 : 1;
      if (blunt[i]) return null;
      blunt[i] = true;
    } else if (/^d/.test(tok)) {
      d = Number(tok.slice(1));
    } else if (/^±c/.test(tok)) {
      c = pair(tok.slice(2));
      mirror = true;
    } else if (/^c/.test(tok)) {
      c = pair(tok.slice(1));
    } else if (/^w/.test(tok)) {
      w = pair(tok.slice(1));
    } else {
      return null;
    }
  }
  if (s === null || !(s[0] < s[1]) || [...s].some((x) => !Number.isFinite(x) || x < -1 || x > regionMaxS(seg))) return null;
  // Only written when an end is blunt, so plain regions parse exactly as before.
  const ends = blunt[0] || blunt[1] ? { blunt: [blunt[0], blunt[1]] as const } : {};
  if (surface === 'front' || surface === 'back' || surface === 'lat' || surface === 'med') {
    if (d === null || !(d > 0 && d <= 1) || c !== null || w !== null) return null;
    return { kind: 'edge', seg, surface, s, d, ...ends };
  }
  if (surface === 'face') {
    if (c === null || w === null || d !== null || c.some((x) => !(x >= -1 && x <= 1)) || w.some((x) => !(x > 0 && x <= 1))) return null;
    return { kind: 'face', seg, s, c, w, mirror, ...ends };
  }
  return null;
}

type Cell = readonly string[] | null;
type Row = { side: Cell; front: Cell; back: Cell };

/**
 * §4.5, as written in the spec (`null` = not shown in that view). A muscle
 * that spans trunk segments is one `trunk` region, so it reads as one calm
 * shape (per-segment lenses read as blotches; review of 9 Oct 2026).
 */
const MAP_TEXT: Record<Exclude<Muscle, 'core'>, Row> = {
  abductors: { side: ['pelvis.face 0.08–0.54 c+0.12 w0.42'], front: ['pelvis.lat 0–0.9 d0.35'], back: ['pelvis.lat 0.1–1.0 d0.4'] },
  abs: { side: ['trunk.front 0.3–2.35 d0.45'], front: ['trunk.face 0.4–2.4 c0 w0.42'], back: null },
  adductors: { side: null, front: ['thigh.med 0.02–0.55 d0.55'], back: ['thigh.med 0.02–0.45 d0.5'] },
  biceps: { side: ['upperArm.front 0.30–0.88 d0.6'], front: ['upperArm.face 0.30–0.88 c-0.1 w0.6'], back: null },
  brachialis: { side: ['upperArm.face 0.60–0.95 c+0.35 w0.35'], front: ['upperArm.lat 0.60–0.95 d0.3'], back: null },
  calves: { side: ['shank.back 0.08–0.62 d0.7'], front: ['shank.med 0.10–0.50 d0.3', 'shank.lat 0.10–0.45 d0.25'], back: ['shank.face 0.05–0.65 c0 w0.85'] },
  chest: { side: ['thorax.front 0.42–0.86 d0.55'], front: ['thorax.face 0.50–0.88 ±c0.45 w0.55'], back: null },
  forearms: { side: ['forearm.face 0–0.65 c0 w0.8'], front: ['forearm.face 0–0.6 c0 w0.8'], back: ['forearm.face 0–0.6 c0 w0.8'] },
  front_delts: { side: ['upperArm.front -0.12–0.45 d0.9'], front: ['upperArm.face -0.10–0.35 c-0.3 w0.6'], back: null },
  glutes: { side: ['pelvis.back -0.65–0.75 d0.7'], front: null, back: ['pelvis.face -0.65–0.8 ±c0.45 w0.6'] },
  grip: {
    side: ['hand.full', 'forearm.front 0–0.45 d0.5'],
    front: ['hand.full', 'forearm.face 0–0.4 c0 w0.6'],
    back: ['hand.full', 'forearm.face 0–0.4 c0 w0.6'],
  },
  hamstrings: { side: ['thigh.back 0.08–0.88 d0.65'], front: null, back: ['thigh.face 0.10–0.88 c0 w0.7'] },
  lats: {
    side: ['trunk.face 1.05–2.74 c-0.42>-0.12 w0.3>0.52 blunt1'],
    front: ['thorax.lat 0.25–0.80 d0.25'],
    back: ['trunk.face 1.3–2.88 ±c0.3>0.6 w0.25>0.5'],
  },
  obliques: { side: ['trunk.face 0.6–2.3 c+0.1 w0.5'], front: ['trunk.lat 0.8–2.25 d0.35'], back: ['trunk.lat 0.8–2.25 d0.25'] },
  quads: { side: ['thigh.front 0.05–0.92 d0.75'], front: ['thigh.face 0.05–0.90 c+0.1 w0.7'], back: null },
  rear_delts: { side: ['upperArm.back -0.10–0.35 d0.7'], front: null, back: ['upperArm.face -0.10–0.35 c+0.3 w0.6'] },
  side_delts: { side: ['upperArm.face -0.12–0.40 c0 w0.7'], front: ['upperArm.lat -0.12–0.35 d0.6'], back: ['upperArm.lat -0.12–0.35 d0.6'] },
  spinal_erectors: { side: ['trunk.back 0.6–2.4 d0.4'], front: null, back: ['trunk.face 0.6–2.4 ±c0.2 w0.22'] },
  traps: {
    side: ['thorax.back 0.72–1 d0.55'],
    front: ['thorax.face 0.90–1.0 ±c0.55 w0.5'],
    back: ['thorax.face 0.55–1.0 c0 w0.3>0.7', 'neck.face 0–0.5 c0 w0.6'],
  },
  triceps: { side: ['upperArm.back 0.08–0.9 d1'], front: null, back: ['upperArm.face 0.10–0.85 c0 w0.75'] },
  upper_back: { side: ['thorax.back 0.58–0.95 d0.45'], front: null, back: ['thorax.face 0.55–0.95 c0 w0.5'] },
  upper_chest: { side: ['thorax.front 0.70–0.92 d0.45'], front: ['thorax.face 0.72–0.92 ±c0.45 w0.5'], back: null },
  // Added 23 Oct (catalogue expansion Q1) with no region art yet: listed in the text and under `Not shown`, never
  // drawn as a neighbouring muscle. Give each its §4.5 cells once the figure has the shapes.
  hip_flexors: { side: null, front: null, back: null },
  neck: { side: null, front: null, back: null },
  rotator_cuff: { side: null, front: null, back: null },
  serratus: { side: null, front: null, back: null },
  tibialis: { side: null, front: null, back: null },
};

const join = (...cells: Cell[]): Cell => {
  const all = cells.flatMap((c) => c ?? []);
  return all.length === 0 ? null : all;
};

/**
 * `core`: from the side, one deep band down the front of the trunk (abs and
 * obliques as one calm shape; two overlapping shapes read as blotches). From
 * the front, abs + obliques; from behind, spinal erectors + obliques (§4.5).
 */
export const MUSCLE_REGION_TEXT: Record<Muscle, Row> = {
  ...MAP_TEXT,
  core: {
    side: ['trunk.front 0.4–2.4 d0.75'],
    front: join(MAP_TEXT.abs.front, MAP_TEXT.obliques.front),
    back: join(MAP_TEXT.spinal_erectors.back, MAP_TEXT.obliques.back),
  },
};

const parseCell = (cell: Cell): readonly RegionSpec[] | null => (cell === null ? null : cell.map(parseRegion).filter((r): r is RegionSpec => r !== null));

/** §4.5 as typed regions, keyed by the `Muscle` vocabulary. A test fails on a missing muscle or an unparsable cell. */
export const MUSCLE_REGION_MAP: Record<Muscle, Record<FocusView, readonly RegionSpec[] | null>> = Object.fromEntries(
  MUSCLES.map((m) => {
    const row = MUSCLE_REGION_TEXT[m];
    return [m, { side: parseCell(row.side), front: parseCell(row.front), back: parseCell(row.back) }];
  }),
) as Record<Muscle, Record<FocusView, readonly RegionSpec[] | null>>;

/** Largest change `focus.adjust` may make to any mapped number (§4.8). */
export const MAX_ADJUST = 0.25;

/** A mapped region with `focus.adjust` applied. */
export function adjustRegion(spec: RegionSpec, adj: RegionAdjust): RegionSpec {
  if (spec.kind === 'hand') return spec;
  const s = adj.s ?? spec.s;
  if (spec.kind === 'edge') return { ...spec, s, d: adj.d ?? spec.d };
  return { ...spec, s, c: adj.c === undefined ? spec.c : [adj.c, adj.c], w: adj.w === undefined ? spec.w : [adj.w, adj.w] };
}

/** Problems with an adjust (numbers moved more than `MAX_ADJUST`, or fields the region doesn't have). */
export function adjustProblems(spec: RegionSpec, adj: RegionAdjust): string[] {
  const out: string[] = [];
  const far = (a: number, b: number): boolean => Math.abs(a - b) > MAX_ADJUST + 1e-9;
  if (spec.kind === 'hand') return Object.keys(adj).length > 0 ? ['hand regions have nothing to adjust'] : [];
  if (adj.s && (far(adj.s[0], spec.s[0]) || far(adj.s[1], spec.s[1]))) out.push('s moves more than 0.25');
  if (adj.s && !(adj.s[0] < adj.s[1])) out.push('s must run low to high');
  if (adj.s && adj.s.some((x) => x < -1 || x > regionMaxS(spec.seg))) out.push(`s must stay within −1…${regionMaxS(spec.seg)} on ${spec.seg}`);
  if (spec.kind === 'edge') {
    if (adj.c !== undefined || adj.w !== undefined) out.push('an edge band has no c or w');
    if (adj.d !== undefined && far(adj.d, spec.d)) out.push('d moves more than 0.25');
  } else {
    if (adj.d !== undefined) out.push('a face region has no d');
    if (adj.c !== undefined && (far(adj.c, spec.c[0]) || far(adj.c, spec.c[1]))) out.push('c moves more than 0.25');
    if (adj.w !== undefined && (far(adj.w, spec.w[0]) || far(adj.w, spec.w[1]))) out.push('w moves more than 0.25');
  }
  return out;
}

/** Muscles a figure is given: the catalogue entry's lists (unknown names are ignored). */
export interface MuscleInput {
  primary: readonly string[];
  secondary: readonly string[];
}

export interface FocusRegion {
  muscle: Muscle;
  level: MuscleLevel;
  spec: RegionSpec;
}

export interface ResolvedFocus {
  view: FocusView;
  /** Which limbs carry colour. */
  side: 'near' | 'far' | 'both';
  /** The entry's primary muscles, as listed, drawn or not (§4.7: the text always names them). */
  strong: Muscle[];
  /** The entry's secondary muscles, as listed, drawn or not. */
  soft: Muscle[];
  /** Listed muscles with at least one region in this view. */
  drawn: Muscle[];
  /** Listed muscles not coloured: the view can't show them, or the guide hides them (§4.7), in listed order. */
  notShown: Muscle[];
  regions: FocusRegion[];
}

const known = (xs: readonly string[]): Muscle[] => [...new Set(xs.filter((x): x is Muscle => (MUSCLES as readonly string[]).includes(x)))];

/**
 * Applies §4.3–4.8: strong = primary, soft = secondary (every listed muscle
 * stays in its list, §4.7), `grip` drawn at soft at most, the `core` expansion
 * (already in the map), the guide's `hide`/`adjust`/`add` overrides, and which
 * muscles aren't coloured (`notShown`: no region in this view, or hidden).
 * Overrides naming a muscle the entry doesn't list are ignored here (and fail
 * `guide:check`), so the figure never shows a muscle the text doesn't name.
 */
export function resolveFocus(muscles: MuscleInput, focus: GuideFocus | undefined, view: FocusView): ResolvedFocus {
  const primary = known(muscles.primary);
  const secondary = known(muscles.secondary).filter((m) => !primary.includes(m));
  const hidden = new Set<Muscle>(focus?.hide ?? []);
  const regions: FocusRegion[] = [];
  const drawn: Muscle[] = [];
  const notShown: Muscle[] = [];
  for (const m of [...primary, ...secondary]) {
    if (hidden.has(m)) {
      notShown.push(m);
      continue;
    }
    const level: MuscleLevel = primary.includes(m) && m !== 'grip' ? 'strong' : 'soft';
    const mapped = [...(MUSCLE_REGION_MAP[m][view] ?? [])];
    const adj = focus?.adjust?.[m];
    const first = mapped[0];
    if (adj !== undefined && first !== undefined && adjustProblems(first, adj).length === 0) mapped[0] = adjustRegion(first, adj);
    for (const a of focus?.add ?? []) {
      if (a.muscle !== m) continue;
      const spec = parseRegion(a.region);
      if (spec !== null) mapped.push(spec);
    }
    if (mapped.length === 0) notShown.push(m);
    else {
      drawn.push(m);
      for (const spec of mapped) regions.push({ muscle: m, level, spec });
    }
  }
  const side = focus?.side ?? (view === 'side' ? 'near' : 'both');
  return { view, side, strong: primary, soft: secondary, drawn, notShown, regions };
}

/** The focus view of a guide: side, or front/back for a front-view guide. */
export function focusViewOf(guide: { view: 'side' | 'front'; seenFrom?: 'front' | 'back' | undefined }): FocusView {
  return guide.view === 'side' ? 'side' : (guide.seenFrom ?? 'front');
}

/*
 * Muscle definition (guides v2 §4.11): one faint, always-visible shape for
 * every muscle group the view can show, so the figure reads as a body with
 * muscles and the coloured groups read as "these ones". Anatomy only: faint
 * makes no claim about effort (rule 6).
 */

/** `off` draws today's figure; `neutral` (recommended) a faint body tone; `tint` faint violet (B8). */
export type MuscleDefinition = 'off' | 'neutral' | 'tint';

/**
 * The mode the app ships until Ben decides B8 (`neutral`, recommended), and
 * what `guide:render` draws by default. The app's `MUSCLE_DEFINITION` must
 * equal it (a test checks), so the previews show what the phone shows.
 */
export const DEFAULT_MUSCLE_DEFINITION: MuscleDefinition = 'neutral';

export const MUSCLE_DEFINITIONS = ['off', 'neutral', 'tint'] as const satisfies readonly MuscleDefinition[];

/** The 16 definition groups (§4.11.3): muscle groups a gym-goer would point to, one calm shape each. */
export const DEFINITION_GROUPS = [
  'chest',
  'abs',
  'obliques',
  'lowerBack',
  'lats',
  'upperBack',
  'glutes',
  'outerHip',
  'deltoid',
  'frontArm',
  'triceps',
  'forearm',
  'quads',
  'hamstrings',
  'adductors',
  'calves',
] as const;
export type DefinitionGroup = (typeof DEFINITION_GROUPS)[number];

interface DefinitionRow extends Row {
  /** A group isn't drawn faint while any of these muscles is coloured in the view, or hidden by the guide (§4.11.5). */
  replacedBy: readonly Muscle[];
  /** Muscles that replace it in one view only (lower back: `core` from behind, where core is the erectors and obliques). */
  replacedByIn?: Partial<Record<FocusView, readonly Muscle[]>>;
}

/**
 * §4.11.3, as written in the spec (`null` = no group in that view). Cells
 * marked `= §4.5` there reuse the highlight's own text, so they can't drift.
 * The others are trimmed or deepened so neighbouring groups sit side by side
 * with a narrow groove of body tone (`DEFINITION_GROOVE`), never overlapping
 * within a body group. Sub-parts (`upper_chest`, `brachialis`) and composites
 * (`core`, `grip`) have no group of their own: they'd put two tones on one muscle.
 */
export const DEFINITION_TEXT: Record<DefinitionGroup, DefinitionRow> = {
  chest: { replacedBy: ['chest', 'upper_chest'], side: MAP_TEXT.chest.side, front: ['thorax.face 0.55–0.85 ±c0.5 w0.42'], back: null },
  abs: { replacedBy: ['abs', 'core'], side: MAP_TEXT.abs.side, front: MAP_TEXT.abs.front, back: null },
  obliques: { replacedBy: ['obliques', 'core'], side: ['trunk.face 0.65–2.05 c+0.03 w0.35'], front: ['trunk.lat 1.05–2.2 d0.35'], back: MAP_TEXT.obliques.back },
  lowerBack: { replacedBy: ['spinal_erectors'], replacedByIn: { back: ['core'] }, side: ['trunk.back 0.85–1.9 d0.42 blunt1'], front: null, back: ['trunk.face 0.85–1.9 ±c0.24 w0.2'] },
  lats: { replacedBy: ['lats'], side: ['trunk.back 1.98–2.56 d0.48 blunt0'], front: ['thorax.lat 0.30–0.58 d0.25'], back: ['trunk.face 1.95–2.72 ±c0.42>0.64 w0.3>0.4'] },
  upperBack: { replacedBy: ['upper_back', 'traps'], side: ['thorax.back 0.64–1.0 d0.45'], front: MAP_TEXT.traps.front, back: MAP_TEXT.traps.back },
  glutes: { replacedBy: ['glutes', 'abductors'], side: MAP_TEXT.glutes.side, front: null, back: ['pelvis.face -0.65–0.8 ±c0.5 w0.44'] },
  outerHip: { replacedBy: ['abductors'], side: null, front: MAP_TEXT.abductors.front, back: null },
  deltoid: {
    replacedBy: ['front_delts', 'side_delts', 'rear_delts'],
    side: ['upperArm.face -0.02–0.32 c0 w0.9 blunt0'],
    front: ['upperArm.face -0.02–0.32 c0 w0.9 blunt0'],
    back: ['upperArm.face -0.02–0.32 c0 w0.9 blunt0'],
  },
  frontArm: { replacedBy: ['biceps', 'brachialis'], side: ['upperArm.front 0.38–0.88 d0.7'], front: ['upperArm.face 0.38–0.88 c-0.1 w0.6'], back: null },
  triceps: { replacedBy: ['triceps'], side: ['upperArm.back 0.36–0.86 d0.74'], front: null, back: ['upperArm.face 0.36–0.86 c0 w0.75'] },
  forearm: { replacedBy: ['forearms', 'grip'], side: MAP_TEXT.forearms.side, front: MAP_TEXT.forearms.front, back: MAP_TEXT.forearms.back },
  quads: { replacedBy: ['quads'], side: ['thigh.front 0.05–0.92 d0.86'], front: ['thigh.face 0.05–0.90 c+0.15 w0.62'], back: null },
  hamstrings: { replacedBy: ['hamstrings'], side: ['thigh.back 0.08–0.88 d0.8'], front: null, back: ['thigh.face 0.10–0.88 c+0.1 w0.62'] },
  adductors: { replacedBy: ['adductors'], side: null, front: ['thigh.med 0.02–0.55 d0.4'], back: ['thigh.med 0.02–0.45 d0.3'] },
  calves: { replacedBy: ['calves'], side: MAP_TEXT.calves.side, front: MAP_TEXT.calves.front, back: MAP_TEXT.calves.back },
};

export interface DefinitionEntry {
  replacedBy: readonly Muscle[];
  replacedByIn: Partial<Record<FocusView, readonly Muscle[]>>;
  side: readonly RegionSpec[] | null;
  front: readonly RegionSpec[] | null;
  back: readonly RegionSpec[] | null;
}

/** §4.11.3 as typed regions, parsed with the highlight's own `parseRegion`. A test fails on an unparsable cell. */
export const DEFINITION_MAP: Record<DefinitionGroup, DefinitionEntry> = Object.fromEntries(
  DEFINITION_GROUPS.map((g) => {
    const row = DEFINITION_TEXT[g];
    return [g, { replacedBy: row.replacedBy, replacedByIn: row.replacedByIn ?? {}, side: parseCell(row.side), front: parseCell(row.front), back: parseCell(row.back) }];
  }),
) as Record<DefinitionGroup, DefinitionEntry>;

/**
 * Folds (§4.11.3): while every group listed is faint in the view, one shape
 * stands for them all, drawn as the first group, like `core` does for colour
 * (§4.5). From the side, a separate obliques lens floated mid-trunk as a
 * capsule (visual review of 9 Oct 2026), so abs and obliques are one deep
 * band down the front of the trunk. Each group still counts as faint (and
 * is still replaced by its own muscles); only the drawing is shared.
 */
export const DEFINITION_FOLD_TEXT = [{ view: 'side', groups: ['abs', 'obliques'], region: 'trunk.front 0.3–2.35 d0.75' }] as const satisfies readonly {
  view: FocusView;
  groups: readonly DefinitionGroup[];
  region: string;
}[];

/**
 * Front leg shading for guides with `legGroove: "wide"` (standing legs): the
 * adductors 0.08 shallower than §4.11.3, so the groove to the quads stays, and
 * no slivers beside the shins, which keeps the added ops under 20 (§4.11 budget).
 */
export const WIDE_GROOVE_LEGS: Partial<Record<DefinitionGroup, readonly RegionSpec[]>> = { adductors: parseCell(['thigh.med 0.02–0.55 d0.32']) ?? [], calves: [] };

export interface DefinitionFold {
  view: FocusView;
  groups: readonly DefinitionGroup[];
  region: RegionSpec;
}

/** The folds, parsed with `parseRegion` (a test fails on an unparsable one). */
export const DEFINITION_FOLDS: readonly DefinitionFold[] = DEFINITION_FOLD_TEXT.flatMap((f) => {
  const region = parseRegion(f.region);
  return region === null ? [] : [{ view: f.view, groups: f.groups, region }];
});

/** Muscles that take a group's place in a view (§4.11.5). */
export function definitionReplacedBy(group: DefinitionGroup, view: FocusView): readonly Muscle[] {
  const row = DEFINITION_MAP[group];
  return [...row.replacedBy, ...(row.replacedByIn[view] ?? [])];
}

/**
 * The faint groups of a view (§4.11.5): every group the view can show, minus
 * those a coloured muscle replaces (a group is faint or coloured, never both)
 * and those whose muscles the guide hides (`focus.hide`; a faint shape there
 * would contradict the `Not shown` line). `focus` null: no entry, so nothing
 * is coloured and every group the view can show is faint.
 */
export function definitionGroupsFor(view: FocusView, focus: Pick<ResolvedFocus, 'drawn'> | null, hidden: readonly string[] = []): DefinitionGroup[] {
  const taken = new Set<string>([...(focus?.drawn ?? []), ...hidden]);
  return DEFINITION_GROUPS.filter((g) => DEFINITION_MAP[g][view] !== null && !definitionReplacedBy(g, view).some((m) => taken.has(m)));
}

/** What decides the mode actually drawn (§4.11.9). */
export interface DefinitionContext {
  tier: DetailTier;
  /** Review only: draw definition at the S tier too. */
  definitionCompact?: boolean;
  increaseContrast?: boolean;
  differentiateWithoutColor?: boolean;
  /** The catalogue entry was read and lists at least one muscle. */
  hasMuscles: boolean;
}

/**
 * The one place the fallback rules live (§4.11.5, §4.11.7): nothing at the S
 * tier unless `definitionCompact`; `tint` draws nothing without the entry (no
 * violet without a source), and draws as `neutral` under Increase Contrast
 * or Differentiate Without Color. `frameOps` and the legend both use it.
 */
export function effectiveDefinition(mode: MuscleDefinition, ctx: DefinitionContext): MuscleDefinition {
  if (mode === 'off') return 'off';
  if (ctx.tier === 'compact' && ctx.definitionCompact !== true) return 'off';
  if (mode === 'tint') {
    if (!ctx.hasMuscles) return 'off';
    if (ctx.increaseContrast === true || ctx.differentiateWithoutColor === true) return 'neutral';
  }
  return mode;
}

/** Whether a caller's muscles include at least one vocabulary muscle (an entry that was read and lists some). */
export function hasListedMuscles(muscles: MuscleInput | null | undefined): boolean {
  return muscles != null && known([...muscles.primary, ...muscles.secondary]).length > 0;
}
