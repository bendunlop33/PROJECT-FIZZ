import type { ResolvedWarmupPrefs } from '../training-profile';
import type { BuilderPace } from './pace';
import type { BuilderGroup, DraftLoadSource, EquipmentInstance, LoadConvention, PlanWarmups, SetType, WeightUnit } from '@fizz/schemas';
import type { RuleReps } from '../rep-range';
import type { LastTop } from '../session/builder-loads';
import type { WarmupExerciseFacts } from '../warmup/plan';
import type { RestDefaults } from './rest';

/**
 * Workout builder v3 (docs/design/workout-builder-v3.md, slice S2): the
 * domain model the pure builder rules work on. Display-level only; the
 * service maps it to `DraftPlan` slots (order + supersetGroup) when it saves.
 *
 * Muscle and group lookups are INJECTED (`BuilderExerciseInfo`): the muscles
 * stream owns the catalogue mapping (`builderGroupOf`, rear delts → Back,
 * `heavy?`, `builderFocusOf`). Nothing here reads the catalogue directly.
 */

/**
 * The builder's muscle groups (§4.7; D5, Ben 22–23 Oct): the schemas'
 * `BuilderGroup`. Display only: Legs = Quads + Hamstrings + Glutes + Calves;
 * Arms = Biceps + Triceps (forearm work is found there too, never picked).
 */
export type BuilderGroupName = BuilderGroup;

/** The parts of `Arms` (`BuilderExerciseInfo.part`), for pick order and pairing (a curl pairs with a pushdown). */
export type ArmPart = 'biceps' | 'triceps' | 'forearms';

/** Role for order, rest and warm-ups (§3.2–§3.4). Abs are isolations in group `Core`. */
export type BuilderRole = 'compound' | 'isolation';

/** What the injected lookup knows about one exercise. */
export interface BuilderExerciseInfo {
  exerciseId: string;
  name: string;
  group: BuilderGroupName;
  role: BuilderRole;
  /** Marked heavy in the catalogue, else a compound on a barbell or plate-loaded machine (§3.5). */
  heavy: boolean;
  /**
   * The part used for pairing and leg-day alternation (§3.4–§3.5): `quads`,
   * `hamstrings_glutes`, `calves` on legs; `biceps`, `triceps`, `forearms` on
   * arms (D5); the group name otherwise.
   */
  part: string;
  /** Muscles it works (lower-case words, e.g. `lats`, `upper chest`); shared muscle = no pair. */
  muscles: readonly string[];
  /** Focus heading / angle within the group (`Upper chest`, `Mid chest`, `Lats`…). */
  angle: string;
  /** Loaded on a bar (barbell, EZ or trap bar). */
  barbell: boolean;
  /** Loaded with the lifter's own dumbbells (never a machine, cable or barbell): no pair with another one (§3.5). Absent: false. */
  dumbbells?: boolean;
  /**
   * (Ben, 29 Oct) Loaded with plates on a machine (leg press, Smith): its `added` load is the plates, a kg target, never
   * bodyweight plus. Absent: false.
   */
  platesAdded?: boolean;
  /**
   * (WU1–WU12) The catalogue facts the warm-up planner classifies by (category, pattern, family, primary muscles).
   * Absent: the planner falls back on `role`, `group` and `barbell`.
   */
  warmup?: WarmupExerciseFacts;
}

/** The injected lookup. Null = unknown exercise (left out by the builder). */
export type BuilderInfoLookup = (exerciseId: string) => BuilderExerciseInfo | null;

// ---------------------------------------------------------------------------
// Loads

/** A known working load: value in the slot's unit and convention, for these reps at this RPE. */
export interface AnchorLoad {
  value: number;
  reps: number;
  rpe: number;
  /**
   * (Builder loads, 21 Oct) This anchor gives way to Ben's own recent sets
   * when it implies a clearly lower e1RM than they do (`HISTORY_WINS_SHARE`):
   * the built-in rule's load when it isn't a pain hold or a miss, and a
   * plan's first-week load with newer history than the plan.
   */
  yieldsToHistory?: boolean;
  /**
   * (Reps from history, 21 Oct) The top of the rep range this load is for (the built-in rule's). A set
   * of up to `repsMax` reps takes the load as is; a set of more reps follows from its e1RM.
   * Absent: the load is for `reps` only.
   */
  repsMax?: number;
}

/**
 * Where today's working load came from (§3.1, §9 Q12). Stored as
 * `DraftLoadSchema.source` through `draftLoadSourceOf` (a typed kg is `ben`).
 */
export type BuilderLoadSourceKind = 'coach_target' | 'plan' | 'rule' | 'calc' | 'none' | 'saved';

const DRAFT_SOURCE: Readonly<Record<BuilderLoadSourceKind, DraftLoadSource>> = { coach_target: 'coach', plan: 'plan', rule: 'rule', calc: 'calc', none: 'none', saved: 'plan' };

/** A row's stored load source: Ben's typed kg is `ben`; every other row is its slot's source. */
export function draftLoadSourceOf(source: BuilderLoadSourceKind, typed: boolean): DraftLoadSource {
  return typed ? 'ben' : DRAFT_SOURCE[source];
}

/**
 * (D4, Ben 22–23 Oct) The main focus a back-off's band follows (`BACKOFF_BANDS`): Ben's goal, Strength, Muscle, or
 * both (Balanced).
 */
/** (Plan builder, D4) `fitness`: a builder plan's Fitness focus, band 2–15 %. Profile's goal never gives it. */
export type MainFocus = 'strength' | 'balanced' | 'muscle' | 'fitness';

/**
 * Resolved inputs for one exercise at the selected gym. The service fills
 * them from the existing code (§4.1): coach next-session targets / lift
 * targets, `planFirstLoads`, `nextTargetsFor`, `loadReferences` →
 * `referenceE1rm` (own recent sets), `noReferenceCeiling`, `painFlagCovering`.
 * Values are in `unit` and `convention`; the rules convert them to the
 * item's unit when it differs (`loadFrameOf`).
 */
export interface SlotLoadInput {
  /** (D4) The band back-offs sit in below the top set (`mainFocusOf` Ben's goal). Absent: Balanced. */
  mainFocus?: MainFocus;
  unit: WeightUnit;
  convention: LoadConvention;
  /** The item this gym maps the exercise to; null = none (bodyweight, or not here). */
  equipment: EquipmentInstance | null;
  /** The catalogue's default convention is `bodyweight` (dips, pull-ups): `added` loads are weighted bodyweight. */
  bodyweightExercise?: boolean;
  /** The gym's usable items, for added weight on a bodyweight lift (its dumbbells and plates). */
  gymEquipment?: readonly EquipmentInstance[];
  coachTarget: AnchorLoad | null;
  /**
   * (Ben, 23 Oct) The working-set count the coach set for this exercise's next session and that still stands (a small
   * change, or a bigger one Ben applied on the Summary; not used, not stale, not pain-flagged). The plan day's slot
   * takes it (`withCoachSetCounts`). Absent or null: the template's count.
   */
  coachSets?: number | null;
  /**
   * (Ben, 23 Oct: plan length = block 1; training-blocks §4.4) This week is the applied plan's deload week: every load
   * worked out from these inputs is ~10 % lighter, rounded down (`builderLoad`), and the slot has one working set fewer
   * (`withDeloadSets`). Absent: a normal week.
   */
  deload?: true;
  planFirstLoad: AnchorLoad | null;
  ruleTarget: AnchorLoad | null;
  /** Est. max from Ben's own recent sets (an estimate, rule 6). */
  e1rm: number | null;
  /**
   * (Review S1) Est. max from the most recent comparable session only (`lastSessionE1rm`): what a stale
   * anchor gives way to, so a drop Ben chose last time isn't undone by a heavier set before it.
   * Absent: `e1rm` is used.
   */
  lastE1rm?: number | null;
  /** Hardest set of the most recent normal session: the same load is never planned for fewer reps than this (Ben, 21 Dec). */
  lastTop?: LastTop | null;
  /** Days since the newest of those sets (`OwnReference.gapDays`): a gap of 14+ days cuts the e1RM when it overrides an anchor. */
  e1rmGapDays?: number | null;
  /** `noReferenceCeiling` for `Start light`; null = none. */
  startLightCeiling: number | null;
  /** Pain-flagged movement: no harder than this (the last comparable working load, rule 9). */
  painCap: number | null;
  /** The comparable history these loads were worked out from (`LoadReferences.historyVersion`); Start re-derives the slot once it moved (review B4). */
  historyVersion?: string | null;
  /**
   * (Reps from history, 21 Oct) The built-in rule's reps for this exercise (`NextTargets.reps`): what
   * Ben did last time, the range the rule used and the one count to plan. Absent or null: no history,
   * and the slot takes the builder's default range.
   */
  ruleReps?: RuleReps | null;
  /**
   * (Reps from history, 21 Oct) A main barbell lift's built-in rule read as a secondary lift's
   * (`NextTargetRequest.accessory`): what a non-main slot of it uses (`slotLoadOf`). Absent: the same as above.
   */
  secondary?: { ruleTarget: AnchorLoad | null; ruleReps: RuleReps | null };
}

/** A load after rounding down to what this gym can load. */
export interface RoundedLoad {
  /** In `unit` (the item's unit; the slot's own unit when no item is needed). */
  value: number;
  unit: WeightUnit;
  /** The requested value (before the pain hold and rounding), in `requestedUnit`, for `Why this weight?`. */
  requested: number;
  requestedUnit: WeightUnit;
  /** The value moved to be loadable on the item (plates, rack, stack). */
  rounded: boolean;
  /** Clamped to the item's max or min (rule 4). */
  bounded: 'max' | 'min' | null;
  /** Held to the pain-flag cap before rounding (rule 9): `Why?` names the pain hold, not the plates. */
  capped: 'pain' | null;
}

// ---------------------------------------------------------------------------
// Sets, slots, blocks

export interface BuilderSetRow {
  type: SetType;
  /** Target reps; with `repsMax`, the bottom of a rep range. */
  reps: number;
  /**
   * Top of a saved rep range (a library or past workout's `3–6`; retire-overview R1), above `reps`. Absent = fixed
   * reps. Kept through the codec so Start plans the range Ben saved; a reps edit on the set fixes it.
   */
  repsMax?: number;
  /** Target load in the slot's unit and convention; null = `—` (unknown, or no load). */
  load: number | null;
  /** Target RPE; null on warm-ups. */
  rpe: number | null;
  /** Ben typed this kg: kept on reps/RPE edits (§2.4). */
  typed?: true;
  /** A typed kg this gym's item rounded down: what Ben typed, in the slot's unit (`Why?` names the item; review S6). */
  roundedFrom?: number;
  /**
   * (D4, HT8; review B1) A back-off whose load isn't worked out from the slot's anchor (a saved or coach-built
   * workout's own back-off, or one the coach's load op kept): its load (`load`) against the top it was set for
   * (`top`), both in the slot's unit. Today's top lower than `top` lowers it by the same %; higher leaves it at
   * `load`. Measured from here, lowering the top again never compounds and putting it back puts the back-off back.
   * `follow` (Ben, 23 Oct, SP2): the top is one Ben asked the coach for, so the back-off follows it both ways
   * (`followTop`), inside the D4 band; a top Ben types himself ends it (`raising the top never raises` again).
   */
  backoffFrom?: { load: number; top: number; follow?: true };
  /**
   * (22 Oct) A timed set's work time, seconds (a plank, a ride): the set is counted in time, not reps (`reps` is
   * then only a placeholder). Kept through the codec as the saved workout has it, so Start plans it as saved.
   */
  durationS?: number;
  /** (22 Oct) Cardio: a distance to aim for, metres, with or without a time (`20:00 · 5,000 m`). */
  distanceM?: number;
}

export interface RepRangeT {
  min: number;
  max: number;
}

/** Rest kinds a slot can override (§3.2). */
export type RestKind = 'warmup' | 'top' | 'backoff' | 'working' | 'drop' | 'before_drop';

/**
 * (Ben, 23 Oct, D1) What Ben himself changed on a slot's structure, for Summary's `Keep for next time?`: he added the
 * exercise (`added`), swapped it (`from`: the exercise before his first swap), or changed its set count (`setsFrom`:
 * its working sets before that, with Time's cuts put back). Loads, reps, rests and order are never structure.
 */
export interface BuilderKeepMarks {
  added?: true;
  from?: string;
  setsFrom?: number;
  /** (Ben, 27 Oct) Ben himself changed this slot's superset (paired, unlinked) or moved it. */
  placed?: true;
}

export interface BuilderSlot {
  /** Stable for the draft's life. */
  key: string;
  exerciseId: string;
  main: boolean;
  repRange: RepRangeT;
  rows: BuilderSetRow[];
  /** Unit and convention of every row's load (the item's unit; review B1). */
  unit: WeightUnit;
  convention: LoadConvention;
  /** Where the working load came from; `none` when no load resulted. */
  source: BuilderLoadSourceKind;
  /** `Start light` cap (in `unit`) when the load is unknown; null otherwise. */
  startLight: number | null;
  /** The anchor e1RM other sets are derived from (Epley, RIR = 10 − RPE); null = no formula. */
  anchorE1rm: number | null;
  /** Ben's own rest per kind (seconds); defaults otherwise. */
  restS?: Partial<Record<RestKind, number>>;
  /**
   * (Ben, 27 Oct) The plan day's stored rest per kind (seconds), drafted from Library › Plan › day: used instead of the
   * builder's default at normal length; a shorter rest level (Time) may still shorten an accessory's, never the main
   * lift's. `restS` (Ben's own edit on Your workout) wins over it.
   */
  planRestS?: Partial<Record<RestKind, number>>;
  /** Ben edited this slot (swap, sets, reps…): merges and fits leave it alone. */
  touched?: true;
  /**
   * (WU1–WU12) Ben set this slot's warm-ups himself (added, removed, retyped or edited one): kept as he set them.
   * Absent: the warm-up planner plans them (`settleWarmups`) from the slot's load, reps and place in the workout.
   */
  ownWarmups?: true;
  /** Ben unlinked this slot from a superset: automatic pairing never re-pairs it (review B3). */
  unlinked?: true;
  /**
   * (Ben, 2 Nov) A cardio or timed slot from a plan-day row Ben asked for as a warm-up (`RoutineExercise.warmup`):
   * `Warm-up` in its meta, carried to Start. Its sets are working sets; nothing plans or counts it differently.
   */
  warmup?: true;
  /** The plan-day template exercise this slot came from (kept through a swap): `Cable fly → Incline press` (§2.8). */
  origin?: string;
  /**
   * (D1) Ben's own structure edits on this slot. Only his edits on Your workout and Set up write it; Today's card,
   * Time, a gym change and the coach never do (a swap they make clears it).
   */
  keep?: BuilderKeepMarks;
  /** (D1) Working sets Today's Time took from this slot (Today's card only): Keep compares Ben's count like with like. */
  todayCut?: number;
  /** (Ben, 23 Oct; review ben-8-decisions S3) Working sets a carry-over landed here: Time fits without them, then puts them back. */
  carried?: number;
  /** The comparable history its loads were worked out from (stored as `checkedHistoryVersion`; review B4). */
  historyVersion?: string;
  /**
   * (Retire-overview R3) Why its loads are what they are, from what it was opened on (a library or past workout's
   * own rule, held on pain, capped or rounded at this gym). Shown by `Why this weight?`; dropped when the builder
   * works the loads out again (gym change, swap).
   */
  why?: string[];
}

export interface BuilderBlock {
  slots: BuilderSlot[];
  /** A pair the builder made (re-paired by `Supersets` on/off); Ben's own pairs have false. */
  auto: boolean;
  /** Ben's `After each round` rest (seconds). */
  roundRestS?: number;
}

/** Rest level from the fit ladder (§2.0.2 3a). */
export type RestLevel = 'normal' | 'shorter' | 'shortest';

export interface BuilderWorkout {
  blocks: BuilderBlock[];
  restLevel: RestLevel;
}

/** The context every rule that touches loads or slots needs. */
export interface BuilderContext {
  info: BuilderInfoLookup;
  /** Load inputs for one exercise at today's gym. */
  loads: (exerciseId: string) => SlotLoadInput;
  /** (Ben, 28 Oct) Profile › Rest times: Ben's default rests (`restDefaultsOf`). Absent: the standard ones. */
  restDefaultsS?: RestDefaults;
  /** Stable key for a new slot (injected so the rules stay pure and deterministic). */
  newKey: (exerciseId: string) => string;
  /**
   * (Ben, 23 Oct) The plan's Warm-ups setting (`full` / `short` / `none`); absent: `full`. Read by `settleWarmups`, so
   * Today, Your workout and Start plan warm-ups the same way; a slot with Ben's own warm-ups keeps them.
   */
  warmups?: PlanWarmups;
  /** (Ben, 1 Nov) Profile › Training warm-up preferences (`warmupPrefsOf`). Absent: simple loads on, no per-exercise settings. */
  warmupPrefs?: ResolvedWarmupPrefs;
  /**
   * (Ben, 27 Oct) Profile › Training › `Rest when short on time`: the shortest rest level a time fit may take the
   * accessories' rests to (`normal`: never shortened). Absent: `DEFAULT_FIT_REST_LEVEL` (`shortest`, Minimum rest).
   */
  fitRestLevel?: RestLevel;
  /**
   * (Ben, 27 Oct: "add 8 min bike warm up") An exercise with no builder group that the builder still holds
   * (`BuilderExtraInfo`: cardio, a timed hold, plyometric or med-ball reps). Absent or null: not one.
   */
  extra?: (exerciseId: string) => BuilderExtraInfo | null;
  /** (Ben, 28 Oct) Ben's own pace for the one estimate (`learnPace`); absent: the defaults. */
  pace?: BuilderPace;
}

/**
 * (Ben, 27 Oct) An exercise with no builder group that Your workout still holds: a cardio machine or timed hold (a
 * work time, no reps or load), or rep work outside the strength groups (box jumps, med-ball slams, wall balls: reps,
 * no planned load). Added by Ben or the coach; never picked by the builder itself.
 */
export interface BuilderExtraInfo {
  exerciseId: string;
  name: string;
  measurement: 'cardio' | 'duration' | 'reps';
  /** Reps: the built-in rule's range for it; null for cardio and timed work. */
  repRange: { min: number; max: number } | null;
}
