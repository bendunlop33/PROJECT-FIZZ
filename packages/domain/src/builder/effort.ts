import type { AsPlannedSet, EffortChoice, HarderLever, LoadConvention, RestDefaultKey, SessionStartChoice, WeightUnit } from '@fizz/schemas';
import { REST_DEFAULT_KEYS } from '@fizz/schemas';
import { compareDifficulty, getAchievableLoads, isPresenceOnly, loadDirection } from '../equipment';
import { deloadSetCount } from '../plan-builder/weeks';
import { expectedLoad, referenceE1rm } from '../session/builder-loads';
import { withCarriedBack, withoutCarried, type CarriedHold } from './carried';
import { estimateBuilderMinutes, estimateBuilderSeconds } from './estimate';
import { clampMinutes, FIT_RULES, fitToMinutes, TIME_STEP_RULES, type BuilderFitStep } from './fit';
import { fitHere, formulaApplies, inFrame, loadFrameOf, roundContextOf, type RoundContext } from './loads';
import { slotLoadOf } from './reps';
import { planPlateChain, plateKitOf } from '../plate-path';
import { clampBuilderRest, restAfterRows, restRoleOf, roundRestOf } from './rest';
import { isTimedSlot, workingCount } from './set-rows';
import { keepEffort, liveTime, todayTimeFit, type BuilderTimeFit } from './time-fit';
import type { BuilderContext, BuilderGroupName, BuilderSetRow, BuilderSlot, BuilderWorkout, RestKind, SlotLoadInput } from './types';
import { settleWarmups } from './warmups';

/**
 * (Ben, 22 Dec 2026) The Start sheet: Effort (Easier / As planned / Harder; docs/training-guides/effort-today.md
 * ET1–ET8), Time and Rest on today's draft. Pure.
 *
 * `planStart` always works from `base` (the draft before any Time change, as planned), so switching back and forth
 * never compounds (ET1). ET8's order:
 *   1. the rests Ben set himself (kept whatever the time: sets give way);
 *   2. Easier (its cuts come before Time's);
 *   3. the existing time fit (`fitToMinutes`): shorter as needed, longer only when Ben raised Time;
 *   4. Harder's rep or load (neither takes time, so doing it here cuts the same sets), then its extra accessory sets,
 *      in time left over only;
 *   5. warm-ups planned again (`settleWarmups`).
 * Loads come only from the gym's real equipment (`getAchievableLoads`, `fitHere`), never past its min or max. Kg Ben
 * typed, slots he edited (their sets and reps), timed sets and cardio stay as they are.
 */
export const EFFORT_RULES = {
  /** ET2, ET3: Easier's load. */
  easierShare: 0.95,
  /** ET4: a lighter step bigger than this is a rep fewer instead. */
  easierMaxDrop: 0.1,
  /** ET2, ET3: Easier's target RPE never goes below this. */
  minRpe: 6,
  /** ET4, ET5: Harder never takes a load step above this. */
  harderMaxStepPct: 5,
  /** ET5: Harder's target RPE never goes above this. */
  maxRpe: 9,
  /** ET6: extra sets, on this many accessories. */
  extraSets: 2,
  /** ET6 (VC3): direct sets of one muscle today. */
  maxDirectSets: 8,
  /** ET7, ET8: a return to training (R1–R2). */
  returnGapDays: 14,
} as const;

/** Why Harder leaves an exercise alone (ET7). */
export type HarderBlock = 'pain' | 'deload' | 'return' | 'no_history' | 'est' | 'missed' | 'stalled' | 'effort' | 'rep_cap' | 'edited' | 'timed';

export type StartChange =
  /** Rests after sets, against the plan's. */
  | { kind: 'rests'; direction: 'shorter' | 'longer' | 'mixed' }
  | { kind: 'superset'; slotKeys: readonly string[] }
  | { kind: 'sets'; slotKey: string; exerciseId: string; from: number; to: number }
  | { kind: 'dropped' | 'added'; slotKey: string; exerciseId: string }
  | { kind: 'load'; slotKey: string; exerciseId: string; from: number; to: number; unit: WeightUnit; convention: LoadConvention }
  | { kind: 'reps'; slotKey: string; exerciseId: string; from: number; to: number };

export interface StartPlanInput {
  /** Today's draft as planned, before any Time change (Today's `unfitted`; a live fit's `unfitWorkout`). */
  base: BuilderWorkout;
  effort: EffortChoice;
  /** The Time Ben chose; null: the plan's own length. */
  minutes: number | null;
  /** The plan day's (or built workout's) own length. */
  planMinutes: number;
  /** Rests by set type; null or absent: usual (Time decides). A value is Ben's own, kept. */
  restsS?: Partial<Record<RestDefaultKey, number | null>>;
  ctx: BuilderContext;
  mainGroup: BuilderGroupName | null;
  supersets: boolean;
  /** Exercises a longer Time may add, best first (as for `fitToMinutes`). */
  addCandidates?: { arm: readonly string[]; mainGroup: readonly string[] };
  /**
   * The workout the page already shows at a Time (Today's card, Your workout), with its Time record. As planned at that
   * Time with no rests of his own is exactly this, so the sheet opens on what the page showed; Harder is worked out from it.
   */
  opened?: { minutes: number | null; workout: BuilderWorkout; timeFit: BuilderTimeFit | null };
  /** Pain reported with no movement chosen: it holds every exercise (rule 9). */
  painUnspecified?: boolean;
  /** (Rule 12) The endurance switch is on and a key session is within 48 h: no extra leg set. */
  holdLegs?: boolean;
}

export interface StartPlan {
  workout: BuilderWorkout;
  /** `about N min`. */
  minutes: number;
  /** Still longer than the time asked for, with everything cut that may be. */
  over: boolean;
  /** Against the plan as it opens (As planned, its own length, usual rests); empty: nothing changed. */
  changes: StartChange[];
  /** `Shorter rests, 2 fewer sets`; null: nothing changed. */
  line: string | null;
  harder: { available: boolean; /** The main reason when it isn't. */ reason: HarderBlock | null; blocked: { slotKey: string; exerciseId: string; reason: HarderBlock }[] };
  /** The draft before Time's fit, Effort and rests applied: what a carry-over offer compares with (never Easier's cuts). */
  beforeFit: BuilderWorkout;
  /** Time's record for Your workout and the workout's Time menu; null: Time changed nothing. */
  timeFit: BuilderTimeFit | null;
  /** What Start stores on the workout (`StartRequest.startChoice`). */
  choice: SessionStartChoice;
}

const slotsIn = (w: BuilderWorkout): BuilderSlot[] => w.blocks.flatMap((b) => b.slots);
const mapSlots = (w: BuilderWorkout, f: (s: BuilderSlot) => BuilderSlot): BuilderWorkout => ({ ...w, blocks: w.blocks.map((b) => ({ ...b, slots: b.slots.map(f) })) });
const isWork = (r: BuilderSetRow): boolean => r.type !== 'warmup';
const EPS = 1e-6;

// ---------------------------------------------------------------------------
// Rests

/** Ben's own rests on the draft. A rest he set on one exercise stays (it is the more exact one). */
function withRests(w: BuilderWorkout, rests: Partial<Record<RestDefaultKey, number>>, ctx: BuilderContext): BuilderWorkout {
  if (Object.keys(rests).length === 0) return w;
  const out = mapSlots(w, (s) => {
    const role = restRoleOf(s, ctx.info);
    // The sheet's `Top set` is the main lift's heavy sets, straight ones included, unless `workingMain` is given.
    const working = role === 'main' ? (rests.workingMain ?? rests.top) : role === 'compound' ? rests.workingCompound : rests.workingIsolation;
    const own: Partial<Record<RestKind, number>> = {
      ...(rests.top === undefined ? {} : { top: rests.top }),
      ...(rests.backoff === undefined ? {} : { backoff: rests.backoff }),
      ...(working === undefined ? {} : { working, drop: working }),
      ...(rests.warmup === undefined ? {} : { warmup: rests.warmup }),
    };
    return Object.keys(own).length === 0 ? s : { ...s, restS: { ...own, ...s.restS } };
  });
  if (rests.round === undefined) return out;
  const round = rests.round;
  return { ...out, blocks: out.blocks.map((b) => (b.slots.length < 2 || b.roundRestS !== undefined ? b : { ...b, roundRestS: round })) };
}

function ownRests(rests: StartPlanInput['restsS']): Partial<Record<RestDefaultKey, number>> {
  const out: Partial<Record<RestDefaultKey, number>> = {};
  for (const k of REST_DEFAULT_KEYS) {
    const v = rests?.[k];
    if (v != null) out[k] = clampBuilderRest('working', v);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Easier (ET2–ET4)

/** The lighter load ET4 picks: nearest to −5% here (assisted: one step more help); null: none, or more than 10% lighter. */
export function easierLoad(load: number, round: RoundContext): number | null {
  if (round.convention === 'bodyweight' || load <= 0) return null;
  const dir = loadDirection(round.convention);
  const eq = round.equipment;
  if (eq === null || isPresenceOnly(eq)) {
    if (dir === 'assistance') return null;
    const fit = fitHere(load * EFFORT_RULES.easierShare, round);
    return fit.ok && fit.load.value > 0 && fit.load.value < load - EPS && fit.load.value >= load * (1 - EFFORT_RULES.easierMaxDrop) - EPS ? fit.load.value : null;
  }
  const easier = getAchievableLoads(eq).loads.filter((l) => compareDifficulty(l, load, dir) < 0);
  if (dir === 'assistance') return easier.length === 0 ? null : Math.min(...easier);
  const target = load * EFFORT_RULES.easierShare;
  const nearest = [...easier].sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b)[0];
  return nearest === undefined || nearest < load * (1 - EFFORT_RULES.easierMaxDrop) - EPS ? null : nearest;
}

/**
 * (PC1; Ben's gym) An eased back-off on a bar or plate-loaded machine: the heaviest load at or below ET2's number
 * (`value`) reached from the eased top set by only taking plates off. None within ET4's 10% of the planned back-off
 * (`planned`): ET2's number.
 */
function strippedBackoff(value: number, top: number, planned: number, round: RoundContext): number {
  const eq = round.equipment;
  const kit = eq === null || eq.loadConvention !== round.convention ? null : plateKitOf(eq);
  if (eq === null || kit === null || kit.plates.length === 0 || value >= top - EPS) return value;
  const floor = planned * (1 - EFFORT_RULES.easierMaxDrop) - EPS;
  for (const l of [...getAchievableLoads(eq).loads].reverse()) {
    if (l > value + EPS) continue;
    if (l < floor || l <= 0) break;
    if (planPlateChain([top, l], kit).hassle === 0) return l;
  }
  return value;
}

const easierRpe = (rpe: number | null): number | null => (rpe === null || rpe <= EFFORT_RULES.minRpe ? rpe : Math.max(EFFORT_RULES.minRpe, rpe - 1));

const oneRepFewer = (r: BuilderSetRow): BuilderSetRow => {
  if (r.reps <= 1) return r;
  const out = { ...r, reps: r.reps - 1 };
  if (r.repsMax !== undefined) {
    if (r.repsMax - 1 > out.reps) out.repsMax = r.repsMax - 1;
    else delete out.repsMax;
  }
  return out;
};

/** ET8: a return's load is already cut; Easier uses the lower of the two loads. Whether the planned load is that one. */
function returnIsLower(row: BuilderSetRow, load: SlotLoadInput): boolean {
  if (row.load === null || (load.e1rmGapDays ?? 0) < EFFORT_RULES.returnGapDays) return false;
  const e1rm = load.lastE1rm ?? load.e1rm;
  if (e1rm !== null && formulaApplies(load.convention)) return row.load <= expectedLoad(e1rm, row.reps, row.rpe ?? 8) * EFFORT_RULES.easierShare + EPS;
  return load.lastTop != null && compareDifficulty(row.load, load.lastTop.value, loadDirection(load.convention)) < 0;
}

function withCut(slot: BuilderSlot, n: number): BuilderSlot {
  const cut = n;
  if (cut <= 0) return slot;
  const rows = [...slot.rows];
  for (let left = cut; left > 0; left -= 1) {
    const at = rows.map((r) => isWork(r) && r.type !== 'top').lastIndexOf(true);
    if (at < 0) break;
    rows.splice(at, 1);
  }
  return { ...slot, rows, todayCut: (slot.todayCut ?? 0) + (slot.rows.length - rows.length) };
}

/** Easier on one slot. `cutSets` false: loads, reps and RPE only (an exercise a longer Time added). */
function easierSlot(slot: BuilderSlot, ctx: BuilderContext, cutSets = true): BuilderSlot {
  if (isTimedSlot(slot)) return slot;
  const raw = slotLoadOf(ctx.loads(slot.exerciseId), slot.main);
  const n = workingCount(slot);
  const mine = slot.touched === true;
  // ET8: a deload week's loads and RPE stay; one set fewer, never below 2.
  if (raw.deload === true) return !cutSets || mine ? slot : withCut(slot, n - deloadSetCount(n));
  const backoffs = slot.rows.filter((r) => r.type === 'backoff').length;
  const hasTop = slot.rows.some((r) => r.type === 'top');
  const fewer = !cutSets || mine ? 0 : slot.main ? (hasTop ? (backoffs >= 3 ? 1 : 0) : n >= 4 ? 1 : 0) : n >= 3 ? 1 : 0;
  const s = withCut(slot, fewer);

  const load = inFrame(raw, loadFrameOf(raw));
  const round = roundContextOf(raw);
  // Rows in another unit or convention than this gym's item can't be rounded on it: effort only.
  const roundable = round.unit === s.unit && round.convention === s.convention;
  const dir = loadDirection(s.convention);
  const top = s.rows.find((r) => r.type === 'top' && r.typed !== true) ?? null;
  const fewerReps = (r: BuilderSetRow): BuilderSetRow => (mine ? r : oneRepFewer(r));
  const own = (r: BuilderSetRow): BuilderSetRow => {
    if (r.load === null && s.convention !== 'bodyweight' && s.convention !== 'added') return r;
    if (!roundable && r.load !== null) return r;
    if (returnIsLower(r, load)) return r;
    const to = r.load === null ? null : easierLoad(r.load, round);
    return to === null ? fewerReps(r) : { ...r, load: to };
  };
  const newTop = top === null ? null : own(top);
  const ratio = top?.load != null && newTop?.load != null && top.load > 0 && dir === 'resistance' ? newTop.load / top.load : null;
  const follow = (r: BuilderSetRow): BuilderSetRow => {
    // ET2: a back-off (or drop) goes down by the top's %, rounded down; the top a rep fewer: so is the back-off.
    if (ratio === null || r.load === null) return own(r);
    if (ratio === 1) return newTop !== null && top !== null && newTop.reps < top.reps ? fewerReps(r) : r;
    const fit = fitHere(r.load * ratio, round);
    const v = fit.ok ? Math.min(fit.load.value, newTop?.load ?? fit.load.value) : null;
    return v === null || v <= 0 || v >= r.load || v < r.load * (1 - EFFORT_RULES.easierMaxDrop) - EPS ? fewerReps(r) : { ...r, load: newTop?.load == null ? v : strippedBackoff(v, newTop.load, r.load, round) };
  };
  const first = s.rows.find((r) => isWork(r) && r.type !== 'top' && r.type !== 'backoff' && r.typed !== true);
  const rows = s.rows.map((r): BuilderSetRow => {
    if (!isWork(r) || r.typed === true) return r;
    const next = r === top && newTop !== null ? newTop : top !== null && (r.type === 'backoff' || r.type === 'drop') ? follow(r) : own(r);
    const out = { ...next, rpe: easierRpe(r.rpe) };
    // Measured against today's top, so a later edit starts from here (never from the heavier plan).
    if (out.type === 'backoff' && out.load !== null && newTop?.load != null) out.backoffFrom = { load: out.load, top: newTop.load };
    return out;
  });
  const lead = rows.find((r) => r.type === 'top') ?? (first === undefined ? undefined : rows[s.rows.indexOf(first)]);
  const anchor = s.anchorE1rm === null || lead?.load == null || lead.rpe === null ? s.anchorE1rm : (referenceE1rm([{ value: lead.load, reps: lead.reps, rpe: lead.rpe }]) ?? s.anchorE1rm);
  return { ...s, rows, anchorE1rm: s.anchorE1rm === null ? null : Math.min(s.anchorE1rm, anchor ?? s.anchorE1rm) };
}

// ---------------------------------------------------------------------------
// Harder (ET5–ET7)

/** ET7: why Harder does nothing to a slot; null: it may. */
export function harderBlockOf(slot: BuilderSlot, ctx: BuilderContext, painUnspecified = false): HarderBlock | null {
  const load = slotLoadOf(ctx.loads(slot.exerciseId), slot.main);
  if (isTimedSlot(slot)) return 'timed';
  if (painUnspecified || load.painCap !== null) return 'pain';
  if (load.deload === true) return 'deload';
  if ((load.e1rmGapDays ?? 0) >= EFFORT_RULES.returnGapDays) return 'return';
  const reps = load.ruleReps ?? null;
  if (load.lastTop == null && (reps === null || reps.last === null)) return 'no_history';
  if (reps?.noHarder !== undefined) return reps.noHarder;
  if (load.lastTop?.stalled === true) return 'stalled';
  // Its load is worked out from an estimated max, shown `est.`: nothing done at it to go above.
  if (slot.source === 'calc') return 'est';
  // No reps from the rule: its load says it (a miss or a reduction never yields to history).
  if (reps === null && load.ruleTarget !== null && load.ruleTarget.yieldsToHistory !== true) return 'missed';
  return slot.touched === true ? 'edited' : null;
}

/** ET5's load step: the next load up, only when last time clearly supports it; null: a rep instead. */
function harderStep(row: BuilderSetRow, slot: BuilderSlot, raw: SlotLoadInput): number | null {
  const load = inFrame(raw, loadFrameOf(raw));
  const round = roundContextOf(raw);
  const last = load.lastTop ?? null;
  const eq = round.equipment;
  if (row.load === null || row.load <= 0 || last === null || last.rpe == null || last.hold === true || eq === null || isPresenceOnly(eq) || !formulaApplies(slot.convention) || round.unit !== slot.unit || round.convention !== slot.convention) return null;
  if (row.load > last.value + EPS) return null;
  const planned = row.load;
  const next = getAchievableLoads(eq).loads.filter((l) => l > planned + EPS);
  if (next.length === 0) return null;
  const to = Math.min(...next);
  const jump = ((to - planned) / planned) * 100;
  if (jump > EFFORT_RULES.harderMaxStepPct + EPS) return null;
  return last.reps - row.reps + (10 - last.rpe) - Math.ceil(jump / 2 - 1e-9) >= 1 ? to : null;
}

const oneRepMore = (r: BuilderSetRow, rpe: number): BuilderSetRow => {
  const out = { ...r, reps: r.reps + 1, rpe: Math.min(EFFORT_RULES.maxRpe, rpe + 1) };
  if (out.repsMax !== undefined && out.repsMax <= out.reps) delete out.repsMax;
  return out;
};

type Levers = Map<string, HarderLever>;

/** ET5, and ET6's extra rep, on one slot; the lever used, or why none was. */
function harderSlot(slot: BuilderSlot, ctx: BuilderContext, painUnspecified: boolean): { slot: BuilderSlot; lever: HarderLever } | { slot: null; reason: HarderBlock } {
  const blocked = harderBlockOf(slot, ctx, painUnspecified);
  if (blocked !== null) return { slot: null, reason: blocked };
  const raw = slotLoadOf(ctx.loads(slot.exerciseId), slot.main);
  const topAt = slot.rows.findIndex((r) => r.type === 'top');
  const at = topAt >= 0 ? topAt : slot.rows.map((r) => r.type === 'working').lastIndexOf(true);
  const row = slot.rows[at];
  if (row === undefined) return { slot: null, reason: 'edited' };
  if (row.typed === true) return { slot: null, reason: 'edited' };
  if (row.rpe === null || row.rpe > EFFORT_RULES.maxRpe - 1) return { slot: null, reason: 'effort' };
  const step = slot.main && row.type === 'top' ? harderStep(row, slot, raw) : null;
  if (step !== null) {
    const rows = slot.rows.map((r, i): BuilderSetRow => (i === at ? { ...r, load: step, rpe: Math.min(EFFORT_RULES.maxRpe, (r.rpe ?? 8) + 1) } : r.type === 'backoff' && r.typed !== true && r.load !== null ? { ...r, backoffFrom: { load: r.load, top: step } } : r));
    return { slot: { ...slot, rows }, lever: 'load' };
  }
  const cap = raw.ruleReps?.cap;
  if (cap !== undefined && row.reps + 1 > cap) return { slot: null, reason: 'rep_cap' };
  const rpe = row.rpe;
  return { slot: { ...slot, rows: slot.rows.map((r, i) => (i === at ? oneRepMore(r, rpe) : r)) }, lever: 'rep' };
}

/** One more straight set, before the last one (which keeps its own target). */
function withExtraSet(slot: BuilderSlot): BuilderSlot {
  const at = slot.rows.map((r) => r.type === 'working').lastIndexOf(true);
  const before = slot.rows.slice(0, at).filter((r) => r.type === 'working').at(-1);
  const last = slot.rows[at];
  if (last === undefined) return slot;
  return { ...slot, rows: [...slot.rows.slice(0, at), { ...(before ?? last) }, ...slot.rows.slice(at)] };
}

/** ET6: the muscle an exercise's sets are direct for. */
const muscleOf = (s: BuilderSlot, ctx: BuilderContext): string | null => {
  const i = ctx.info(s.exerciseId);
  return i === null ? null : `${i.group}:${i.part}`;
};

/** ET6's extra sets, in the time left over after the fit. `asWas`: each slot without its extra rep. */
function withExtraSets(w: BuilderWorkout, asWas: ReadonlyMap<string, BuilderSlot>, i: StartPlanInput, limitS: number, levers: Levers): BuilderWorkout {
  const { ctx } = i;
  let out = w;
  let added = 0;
  const direct = (m: string): number => slotsIn(out).reduce((n, s) => n + (muscleOf(s, ctx) === m ? workingCount(s) : 0), 0);
  const all = slotsIn(w).filter((s) => !s.main);
  const isMain = (s: BuilderSlot) => i.mainGroup !== null && ctx.info(s.exerciseId)?.group === i.mainGroup;
  for (const s of [...all.filter(isMain), ...all.filter((x) => !isMain(x))]) {
    if (added >= EFFORT_RULES.extraSets) break;
    const muscle = muscleOf(s, ctx);
    if (muscle === null || harderBlockOf(s, ctx, i.painUnspecified) !== null) continue;
    if (i.holdLegs === true && ctx.info(s.exerciseId)?.group === 'Legs') continue;
    if (!s.rows.some((r) => r.type === 'working') || workingCount(s) >= FIT_RULES.maxAccessorySets || direct(muscle) + 1 > EFFORT_RULES.maxDirectSets) continue;
    // One lever only: the extra set in place of the extra rep.
    const next = mapSlots(out, (x) => (x.key === s.key ? withExtraSet(asWas.get(s.key) ?? x) : x));
    if (estimateBuilderSeconds(settleWarmups(next, ctx), ctx) > limitS) continue;
    out = next;
    levers.set(s.key, 'sets');
    added += 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// One run

interface Run extends Fitted {
  workout: BuilderWorkout;
  over: boolean;
  levers: Levers;
  blocked: StartPlan['harder']['blocked'];
}

/** A grown slot keeps the sets it had, with their own targets; the sets Time added follow. */
function withGrown(fitted: BuilderSlot, had: BuilderSlot): BuilderSlot {
  const extra = workingCount(fitted) - workingCount(had);
  if (extra <= 0) return fitted;
  const work = had.rows.filter(isWork);
  const like = work.filter((r) => r.type === 'backoff').at(-1) ?? (work.length > 1 ? work.filter((r) => r.type === 'working').at(0) : undefined);
  // Only a top set so far: Time's own back-off, never harder than the top.
  if (like === undefined && work[0]?.type === 'top') {
    const top = work[0];
    const rows = fitted.rows.filter((r) => r.type === 'backoff').map((r) => ({ ...r, ...(r.load !== null && top.load !== null && r.load > top.load ? { load: top.load } : {}), rpe: r.rpe === null || top.rpe === null ? r.rpe : Math.min(r.rpe, top.rpe) }));
    return { ...had, rows: [...had.rows, ...rows] };
  }
  const copy = like ?? work[0];
  if (copy === undefined) return fitted;
  const at = copy.type === 'backoff' ? had.rows.lastIndexOf(copy) + 1 : had.rows.map((r) => r.type === 'working').lastIndexOf(true);
  return { ...had, rows: [...had.rows.slice(0, at), ...Array.from({ length: extra }, () => ({ ...copy })), ...had.rows.slice(at)] };
}

/** The draft with the rests Ben set, as planned or Easier, fitted to the time. */
function run(i: StartPlanInput, effort: 'as_planned' | 'easier', minutes: number, rests: Partial<Record<RestDefaultKey, number>>): Run {
  const { ctx } = i;
  const { workout: whole, held } = withoutCarried(i.base, ctx);
  const rested = withRests(whole, rests, ctx);
  const beforeFit = settleWarmups(effort === 'easier' ? mapSlots(rested, (s) => easierSlot(s, ctx)) : rested, ctx);
  const grow = minutes > clampMinutes(i.planMinutes);
  const fit = fitToMinutes(beforeFit, ctx, { minutes, mainGroup: i.mainGroup, grow, supersets: i.supersets, settle: (x) => settleWarmups(x, ctx), ...(i.addCandidates === undefined ? {} : { addCandidates: i.addCandidates }) });
  let fitted = fit.workout;
  if (effort === 'easier') {
    // The fit marks a shortened exercise's last set @ RPE 9; an Easier day keeps its own targets, Time's sets too.
    const had = new Map(slotsIn(beforeFit).map((s) => [s.key, s]));
    fitted = mapSlots(keepEffort(fitted, beforeFit), (s) => {
      const was = had.get(s.key);
      return was === undefined ? easierSlot(s, ctx, false) : withGrown(s, was);
    });
  }
  const from = new Map<string, number>();
  for (const st of fit.steps) if (st.kind === 'sets' && st.to < st.from && !from.has(st.slotKey)) from.set(st.slotKey, st.from);
  fitted = mapSlots(fitted, (s) => {
    const cut = (from.get(s.key) ?? 0) - workingCount(s);
    return cut > 0 ? { ...s, todayCut: (s.todayCut ?? 0) + cut } : s;
  });
  return finished(i, { fitted, beforeFit, steps: fit.steps, held, minutes }, new Map(), []);
}

/** Before the last steps: the sets a carry-over landed, and the warm-ups. */
interface Fitted {
  fitted: BuilderWorkout;
  beforeFit: BuilderWorkout;
  steps: readonly BuilderFitStep[];
  held: readonly CarriedHold[];
  minutes: number;
}

function finished(i: StartPlanInput, f: Fitted, levers: Levers, blocked: Run['blocked']): Run {
  const over = estimateBuilderSeconds(settleWarmups(f.fitted, i.ctx), i.ctx) > clampMinutes(f.minutes) * 60 + 29;
  return { ...f, workout: settleWarmups(withCarriedBack(f.fitted, f.held, i.ctx), i.ctx), over, levers, blocked };
}

/**
 * Harder on the as-planned workout at the same time and rests: a rep or a load takes no time, so the fit's cuts are the
 * same ones, and the set it changes is one Time kept (ET8). Then the extra sets, in the time left over.
 */
function harderRun(i: StartPlanInput, asPlanned: Run): Run {
  const { ctx } = i;
  const levers: Levers = new Map();
  const blocked: Run['blocked'] = [];
  const pain = i.painUnspecified === true;
  const pushed = mapSlots(asPlanned.fitted, (s) => {
    const r = harderSlot(s, ctx, pain);
    if (r.slot === null) {
      blocked.push({ slotKey: s.key, exerciseId: s.exerciseId, reason: r.reason });
      return s;
    }
    levers.set(s.key, r.lever);
    return r.slot;
  });
  // Time took something to fit (rests, sets, an exercise): there is none left over, and nothing it trimmed grows back.
  const cut = asPlanned.steps.some((st) => st.kind === 'drop' || (st.kind === 'sets' && st.to < st.from) || (st.kind === 'rest' && st.to !== 'normal'));
  const fitted = cut ? pushed : withExtraSets(pushed, new Map(slotsIn(asPlanned.fitted).map((s) => [s.key, s])), i, clampMinutes(asPlanned.minutes) * 60 + 29, levers);
  const beforeFit = settleWarmups(mapSlots(asPlanned.beforeFit, (s) => harderSlot(s, ctx, pain).slot ?? s), ctx);
  return finished(i, { ...asPlanned, fitted, beforeFit }, levers, blocked);
}

// ---------------------------------------------------------------------------
// What changed

function restDirection(ref: BuilderWorkout, now: BuilderWorkout, ctx: BuilderContext): 'shorter' | 'longer' | 'mixed' | null {
  const restsOf = (w: BuilderWorkout) => {
    const out = new Map<string, number>();
    for (const b of w.blocks) {
      const solo = b.slots.length === 1;
      for (const s of b.slots) {
        const rests = restAfterRows(s, ctx.info, w.restLevel, ctx.restDefaultsS);
        // Warm-up rests follow the warm-ups; a superset rests once a round.
        s.rows.forEach((r, k) => {
          if (isWork(r) && !out.has(`${s.key}|${r.type}|${solo ? 'solo' : 'round'}`)) out.set(`${s.key}|${r.type}|${solo ? 'solo' : 'round'}`, solo ? (rests[k] ?? 0) : roundRestOf(b, w.restLevel, ctx.restDefaultsS));
        });
      }
    }
    return out;
  };
  const a = restsOf(ref);
  const steps = [...restsOf(now)].map(([k, v]) => v - (a.get(k) ?? v));
  const shorter = steps.some((d) => d < 0);
  const longer = steps.some((d) => d > 0);
  return shorter && longer ? 'mixed' : shorter ? 'shorter' : longer ? 'longer' : null;
}

function changesOf(ref: BuilderWorkout, now: BuilderWorkout, ctx: BuilderContext): StartChange[] {
  const out: StartChange[] = [];
  const rests = restDirection(ref, now, ctx);
  if (rests !== null) out.push({ kind: 'rests', direction: rests });
  const pairOf = (w: BuilderWorkout) => new Set(w.blocks.filter((b) => b.slots.length > 1).map((b) => b.slots.map((s) => s.key).join('|')));
  const were = pairOf(ref);
  const refKeys = new Set(slotsIn(ref).map((s) => s.key));
  for (const b of now.blocks) if (b.slots.length > 1 && !were.has(b.slots.map((s) => s.key).join('|')) && b.slots.every((s) => refKeys.has(s.key))) out.push({ kind: 'superset', slotKeys: b.slots.map((s) => s.key) });
  const after = new Map(slotsIn(now).map((s) => [s.key, s]));
  for (const s of slotsIn(ref)) {
    const id = { slotKey: s.key, exerciseId: s.exerciseId };
    const n = after.get(s.key);
    if (n === undefined) {
      out.push({ kind: 'dropped', ...id });
      continue;
    }
    const [from, to] = [workingCount(s), workingCount(n)];
    if (from !== to) out.push({ kind: 'sets', ...id, from, to });
    for (const type of ['top', 'backoff', 'working', 'drop'] as const) {
      const a = s.rows.filter((r) => r.type === type);
      const b = n.rows.filter((r) => r.type === type);
      const [x, y] = [a[0], b[0]];
      if (x?.load != null && y?.load != null && x.load !== y.load) out.push({ kind: 'load', ...id, from: x.load, to: y.load, unit: n.unit, convention: n.convention });
      // An extra rep is on the last set; a rep fewer on every one.
      const [p, q] = [a.at(-1), b.at(-1)];
      if (p !== undefined && q !== undefined && p.reps !== q.reps) out.push({ kind: 'reps', ...id, from: p.reps, to: q.reps });
    }
  }
  const before = new Set(slotsIn(ref).map((s) => s.key));
  for (const s of slotsIn(now)) if (!before.has(s.key)) out.push({ kind: 'added', slotKey: s.key, exerciseId: s.exerciseId });
  return out;
}

const RESTS = { shorter: 'shorter rests', longer: 'longer rests', mixed: 'new rests' } as const;
/** `Calf raise` reads `calf raise` in the line; `EZ-bar curl` stays. */
const inLine = (name: string): string => (/^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

/** The sheet's one line (`Shorter rests, 2 fewer sets, no calf raise`); null: nothing changed. */
export function startLineOf(changes: readonly StartChange[], nameOf: (exerciseId: string) => string): string | null {
  const parts: string[] = [];
  const rests = changes.find((c) => c.kind === 'rests');
  if (rests?.kind === 'rests') parts.push(RESTS[rests.direction]);
  const loads = changes.filter((c) => c.kind === 'load');
  const easierBy = loads.filter((c) => compareDifficulty(c.to, c.from, loadDirection(c.convention)) < 0).length;
  if (easierBy > 0) parts.push('lighter');
  for (const c of loads) if (compareDifficulty(c.to, c.from, loadDirection(c.convention)) > 0) parts.push(`heavier ${inLine(nameOf(c.exerciseId))}`);
  const reps = changes.filter((c) => c.kind === 'reps');
  if (easierBy === 0 && reps.some((c) => c.to < c.from)) parts.push('fewer reps');
  const more = reps.filter((c) => c.to > c.from).length;
  if (more > 0) parts.push(`${String(more)} more ${more === 1 ? 'rep' : 'reps'}`);
  const net = changes.reduce((n, c) => (c.kind === 'sets' ? n + c.to - c.from : n), 0);
  if (net !== 0) parts.push(`${String(Math.abs(net))} ${net < 0 ? 'fewer' : 'more'} ${Math.abs(net) === 1 ? 'set' : 'sets'}`);
  if (changes.some((c) => c.kind === 'superset')) parts.push('supersets');
  for (const c of changes) if (c.kind === 'dropped') parts.push(`no ${inLine(nameOf(c.exerciseId))}`);
  for (const c of changes) if (c.kind === 'added') parts.push(`adds ${inLine(nameOf(c.exerciseId))}`);
  const line = parts.join(', ');
  return line === '' ? null : line.charAt(0).toUpperCase() + line.slice(1);
}

// ---------------------------------------------------------------------------
// Entry point

/** Which reason speaks for the whole workout when nothing can be harder, most telling first. */
const REASON_ORDER: readonly HarderBlock[] = ['deload', 'return', 'pain', 'missed', 'stalled', 'est', 'no_history', 'effort', 'rep_cap', 'edited', 'timed'];

function asPlannedSets(slot: BuilderSlot): AsPlannedSet[] {
  return slot.rows.filter(isWork).map((r) => ({
    setType: r.type,
    load: r.load === null ? null : { value: r.load, unit: slot.unit, convention: slot.convention },
    reps: { min: r.reps, max: r.repsMax ?? r.reps },
    rpe: r.rpe,
  }));
}

/** `planStart`: today's workout for the Start sheet's choices, always from `base` (see the module comment). */
export function planStart(i: StartPlanInput): StartPlan {
  const { ctx } = i;
  const planMinutes = clampMinutes(i.planMinutes);
  const minutes = i.minutes === null ? planMinutes : clampMinutes(i.minutes);
  const rests = ownRests(i.restsS);
  const own = run(i, 'as_planned', planMinutes, {});
  // The page's own workout at the plan's length is the plan (Ben's additions are never cut to hold a length).
  const plan: Run = i.opened?.minutes === null ? { ...own, fitted: withoutCarried(i.opened.workout, ctx).workout, workout: i.opened.workout, over: false } : own;
  const noRests = Object.keys(rests).length === 0;
  const usual = minutes === planMinutes && noRests;
  const o = i.opened;
  const asOpened = o !== undefined && noRests && (o.minutes === null ? planMinutes : clampMinutes(o.minutes)) === minutes ? o : null;
  const fitted = usual ? plan : run(i, 'as_planned', minutes, rests);
  const asPlanned: Run = asOpened === null ? fitted : { ...fitted, fitted: withoutCarried(asOpened.workout, ctx).workout, workout: asOpened.workout, over: estimateBuilderSeconds(asOpened.workout, ctx) > (minutes + TIME_STEP_RULES.nearMin) * 60 };
  const harder = harderRun(i, asPlanned);
  const now = i.effort === 'harder' ? harder : i.effort === 'easier' ? run(i, 'easier', minutes, rests) : asPlanned;
  const available = harder.levers.size > 0;
  const reason = available ? null : (REASON_ORDER.find((r) => harder.blocked.some((b) => b.reason === r)) ?? 'effort');

  const changes = changesOf(plan.workout, now.workout, ctx);
  const planned = new Map<string, { exerciseId: string; sets: AsPlannedSet[]; change?: HarderLever }>();
  if (i.effort !== 'as_planned') {
    // An exercise only the longer plan had (Time left it out as planned): as the draft planned it.
    const was = new Map([...slotsIn(i.base), ...slotsIn(asPlanned.workout)].map((s) => [s.key, s]));
    for (const s of slotsIn(now.workout)) {
      if (isTimedSlot(s) || planned.has(s.exerciseId)) continue;
      const lever = now.levers.get(s.key);
      planned.set(s.exerciseId, { exerciseId: s.exerciseId, sets: asPlannedSets(was.get(s.key) ?? s), ...(lever === undefined ? {} : { change: lever }) });
    }
  }
  return {
    workout: now.workout,
    minutes: estimateBuilderMinutes(now.workout, ctx),
    over: now.over,
    changes,
    line: startLineOf(changes, (id) => ctx.info(id)?.name ?? ctx.extra?.(id)?.name ?? ''),
    harder: { available, reason, blocked: harder.blocked },
    beforeFit: now.beforeFit,
    timeFit: asOpened === null || i.effort === 'easier' ? todayTimeFit(now.beforeFit, now.steps, planMinutes, ctx, minutes) : asOpened.timeFit === null ? null : i.effort === 'harder' ? { ...asOpened.timeFit, base: now.beforeFit } : asOpened.timeFit,
    choice: { effort: i.effort, minutes: i.minutes === null || minutes === planMinutes ? null : minutes, restsS: rests, ...(planned.size === 0 ? {} : { planned: [...planned.values()] }) },
  };
}

// ---------------------------------------------------------------------------
// The sheet's Rest rows and Time steps

export type StartRestKey = 'top' | 'backoff' | 'workingCompound' | 'workingIsolation' | 'round';

export interface StartRestRow {
  key: StartRestKey;
  label: string;
  seconds: number;
}

export const REST_ROW_LABELS: readonly { key: StartRestKey; label: string }[] = [
  { key: 'top', label: 'Top set' },
  { key: 'backoff', label: 'Back-off' },
  { key: 'workingCompound', label: 'Compound' },
  { key: 'workingIsolation', label: 'Isolation' },
  { key: 'round', label: 'Superset round' },
];

/**
 * The sheet's rests, one row per set type the workout has: Ben's own for today (`rests`), else what the workout uses now
 * (Time's shorter ones included). A main lift of straight sets rests on the `Top set` row (`withRests`).
 */
export function startRestRows(w: BuilderWorkout, rests: StartPlanInput['restsS'], ctx: Pick<BuilderContext, 'info' | 'restDefaultsS'>): StartRestRow[] {
  const now = new Map<StartRestKey, number>();
  const put = (key: StartRestKey, s: number | undefined) => {
    if (s !== undefined && !now.has(key)) now.set(key, s);
  };
  for (const b of w.blocks) {
    if (b.slots.length > 1) {
      put('round', roundRestOf(b, w.restLevel, ctx.restDefaultsS));
      continue;
    }
    for (const s of b.slots) {
      const at = restAfterRows(s, ctx.info, w.restLevel, ctx.restDefaultsS);
      const role = restRoleOf(s, ctx.info);
      s.rows.forEach((r, k) => {
        // The rest before a drop is its own, never one of these.
        if (s.rows[k + 1]?.type === 'drop') return;
        if (r.type === 'top') put('top', at[k]);
        else if (r.type === 'backoff') put('backoff', at[k]);
        else if (r.type === 'working') put(role === 'main' ? 'top' : role === 'compound' ? 'workingCompound' : 'workingIsolation', at[k]);
      });
    }
  }
  return REST_ROW_LABELS.flatMap(({ key, label }) => {
    const seconds = now.get(key);
    return seconds === undefined ? [] : [{ key, label, seconds: rests?.[key] ?? seconds }];
  });
}

/**
 * One tap of the sheet's Time `−` / `+`: the length to fit to next, 5 minutes on from the estimate, stopping at the plan's
 * own length on the way back to it, and going on while a step changes nothing. Null: nothing shorter or longer.
 */
export function stepStartTime(i: StartPlanInput, dir: -1 | 1): number | null {
  const plan = clampMinutes(i.planMinutes);
  let length = i.minutes === null ? plan : clampMinutes(i.minutes);
  const from = planStart(i);
  const was = estimateBuilderSeconds(from.workout, i.ctx);
  let estimate = from.minutes;
  for (let n = 0; n < 8; n += 1) {
    const live = liveTime({ estimate, length });
    let to = dir < 0 ? live.less : live.more;
    if (to === null) return null;
    if ((length < plan && to > plan) || (length > plan && to < plan)) to = plan;
    const next = planStart({ ...i, minutes: to });
    const s = estimateBuilderSeconds(next.workout, i.ctx);
    if (dir < 0 ? s < was : s > was) return to;
    length = to;
    estimate = dir < 0 ? Math.min(estimate, to) : Math.max(estimate, to);
  }
  return null;
}
