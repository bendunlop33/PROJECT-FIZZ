import {
  addMuscleSets,
  adviseSessionChange,
  directMuscleGroup,
  loadText,
  localWeekBounds,
  suggestAddExercises,
  suggestedSets,
  suggestionLine,
  toIso,
  toMs,
  weeklyNeeds,
  type AddSuggestion,
  type MuscleSetTotals,
  type SuggestPoolItem,
  currentGymEquipment,
  fitPlanToItem,
  isMainLiftRow,
  liveRoutines,
  mainLiftFirst,
  makeSlot,
  planDayMainLifts,
  planRoutines,
  pendingSetsOf,
  plannedFromBuilderRows,
  similarLast,
  splitInUse,
  supersetPartnerSets,
  workoutMainLifts,
  type BuilderAdvice,
  type CommandOutcome,
  type TargetExplanation,
} from '@fizz/domain';
import { builderFocusSections, BUILDER_GROUPS, type BuilderGroup, type MuscleGroup, type EquipmentInstance, type PlannedSet, type SessionAggregate, type SetType, type UserProfile } from '@fizz/schemas';
import type { Store } from '@fizz/persistence';

import type { BuilderEnv, BuilderEnvPort } from '../builder/builder-env';
import type { ChoiceSection } from '../ui/swap-sheet-model';
import { whyWeightLines } from './exercise-popup';

/**
 * Same editing as the builder, mid-workout (workout-table-v3 §7): the
 * builder's Swap / Add sheet (muscle-group dropdown, this gym's exercises by
 * focus with their works line, `May hurt`), loads for an added or swapped
 * exercise from the builder's load sources (§9 Q12: coach target → plan →
 * built-in rule → est. max; pain holds them, rule 9) rounded on the gym's kit
 * (rule 4), `Why this weight?`, and the builder's "not recommended" advice on
 * Ben's own changes. Every write is the workout's own versioned command
 * through `workout`; nothing here waits on the network or the coach.
 */

export interface WorkoutEditDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  env: BuilderEnvPort;
  workout: {
    addExercise: (req: { sessionId: string; exerciseId: string; equipmentId: string | null; opId: string; plan?: { setType: SetType; planned: PlannedSet }[]; shape?: { workingSets: number }; supersetWithSessionExerciseId?: string }) => Promise<CommandOutcome>;
    swapExercise: (req: { sessionId: string; sessionExerciseId: string; exerciseId: string; opId: string; builderPlan?: { plan: { setType: SetType; planned: PlannedSet }[]; pin: EquipmentInstance | null } }) => Promise<CommandOutcome & { fromName?: string; toName?: string }>;
    explainTarget: (sessionId: string, setId: string) => Promise<TargetExplanation | null>;
  };
}

/** One `Suggested` row in the add sheet (Ben, 30 Nov): `line` is `60 kg × 8–10 · 3 sets`, `est.` after an estimated load. */
export interface AddSuggestionRow extends AddSuggestion {
  line: string;
}

export interface ExerciseChoices {
  group: BuilderGroup;
  groups: BuilderGroup[];
  sections: ChoiceSection[];
}

/** The groups the dropdown offers, in the builder's order. */
const GROUPS: BuilderGroup[] = [...BUILDER_GROUPS];

export function createWorkoutEditService(deps: WorkoutEditDeps) {
  const sessionOf = (sessionId: string): Promise<SessionAggregate | null> => deps.store().repos.sessions.get(sessionId).catch(() => null);

  async function envFor(a: SessionAggregate, exerciseIds: readonly string[], groups: readonly BuilderGroup[]): Promise<{ env: BuilderEnv; owner: UserProfile } | null> {
    const owner = await deps.profile();
    if (owner === null) return null;
    let n = 0;
    const env = await deps.env({ profile: owner, gymId: a.session.gymId, exerciseIds, groups, newKey: (id) => `${a.session.id}:${id}:${String((n += 1))}` });
    return { env, owner };
  }

  /**
   * The builder's rows for an exercise at this workout's gym, as planned sets fitted to the item the
   * session will log it on. Null when the builder can't plan it here (not a strength exercise, its
   * item isn't in today's equipment, another unit or convention): the caller falls back to the
   * workout's own path (the built-in rule).
   */
  function builderPlan(a: SessionAggregate, env: BuilderEnv, exerciseId: string, workingSets: number): { plan: { setType: SetType; planned: PlannedSet }[]; item: EquipmentInstance | null; source: string } | null {
    const exercise = env.exercise(exerciseId);
    if (exercise === null || exercise.measurement !== 'reps' || env.info(exerciseId) === null) return null;
    const slot = makeSlot(exerciseId, { main: false, workingSets: Math.max(1, workingSets) }, env.ctx);
    const want = env.ctx.loads(exerciseId).equipment;
    const here = currentGymEquipment(a.session);
    const item = want === null ? null : (here.find((e) => e.id === want.id) ?? null);
    if (want !== null && (item === null || item.unit !== slot.unit || item.loadConvention !== slot.convention)) return null;
    if (want === null && slot.convention !== 'bodyweight' && slot.rows.some((r) => r.load !== null)) return null;
    return { plan: fitPlanToItem(plannedFromBuilderRows(slot.rows, { unit: slot.unit, convention: slot.convention }), item), item, source: slot.source };
  }

  /**
   * (Ben, 27 Oct; redesign §E3) Swapping the main lift: the plan day's main-lift options (Today's main-lift chips for
   * the day this workout was started as), in plan order, else none. Reads only; a failed read offers none.
   */
  async function mainLiftOptions(a: SessionAggregate, owner: UserProfile, sessionExerciseId: string): Promise<string[]> {
    const planDay = a.session.planDay;
    if (planDay === undefined) return [];
    const repos = deps.store().repos;
    const ref = a.session.coachDraft;
    const draft = ref === undefined ? null : await repos.workoutDrafts.get(ref.draftId).catch(() => null);
    const draftMains = new Set(draft === null || draft.ownerId !== owner.id ? [] : (draft.versions.find((v) => v.n === ref?.version)?.plan.slots ?? []).filter((x) => x.main).map((x) => x.exerciseId));
    if (!isMainLiftRow(a, sessionExerciseId, workoutMainLifts(a, draftMains))) return [];
    const plan = await repos.planDrafts.applied(owner.id).catch(() => null);
    if (plan === null || plan.id !== planDay.planId) return [];
    const templates = planRoutines(plan, liveRoutines(await repos.routines.listByOwner(owner.id).catch(() => [])));
    const training = await repos.trainingProfiles.get(owner.id).catch(() => null);
    return planDayMainLifts({ planDay, templates, split: training?.split ?? splitInUse(training), mainLifts: training?.mainLifts });
  }

  return {
    /**
     * Swap / Add (builder §2.5): this gym's exercises of a group by focus with their works line,
     * minus what's in the workout; pain-flagged ones marked. The group defaults to the swapped
     * exercise's (Add: the workout's first exercise's). (Ben, 27 Oct) Swapping the main lift: the plan's
     * main-lift alternatives this gym has come first (`Main lift`), then everything else.
     */
    async choices(sessionId: string, req: { sessionExerciseId: string | null; group?: BuilderGroup }): Promise<ExerciseChoices | null> {
      const a = await sessionOf(sessionId);
      if (a === null) return null;
      const live = a.exercises.filter((e) => e.removed === undefined).sort((x, y) => x.order - y.order);
      const probe = await envFor(a, live.map((e) => e.exerciseId), []);
      if (probe === null) return null;
      const anchor = req.sessionExerciseId === null ? live[0] : live.find((e) => e.id === req.sessionExerciseId);
      const anchorGroup = anchor === undefined ? null : (probe.env.info(anchor.exerciseId)?.group ?? null);
      const group: BuilderGroup = req.group ?? anchorGroup ?? 'Chest';
      const inWorkout = new Set(live.map((e) => e.exerciseId));
      const options = req.sessionExerciseId === null || group !== anchorGroup ? [] : (await mainLiftOptions(a, probe.owner, req.sessionExerciseId)).filter((id) => !inWorkout.has(id));
      const got = await envFor(a, options, [group]);
      if (got === null) return null;
      const { env } = got;
      // (Ben, 23 Oct) Near-duplicates of what stays in the workout go last, marked `Like …`; still pickable.
      const staying = live.filter((e) => e.id !== req.sessionExerciseId).map((e) => e.exerciseId);
      const ranked = similarLast(env.candidates(group).filter((id) => !inWorkout.has(id)), staying, env.info);
      const sections = builderFocusSections(
        ranked.order.flatMap((id) => {
          const e = env.exercise(id);
          return e === null ? [] : [e];
        }),
        (e) => e,
        group,
      ).map((sec) => ({ focus: sec.focus, items: sec.items.map((e) => ({ exerciseId: e.id, name: e.name, works: env.worksOf(e.id), mayHurt: env.painFlagged(e.id), painLine: env.painLine(e.id), similarTo: ranked.similarTo.get(e.id) ?? null })) }));
      const alternatives = options.flatMap((id) => {
        const e = env.exercise(id);
        return e === null || !env.doable(id) ? [] : [{ exerciseId: id, name: e.name, works: env.worksOf(id), mayHurt: env.painFlagged(id), painLine: env.painLine(id), similarTo: null }];
      });
      return { group, groups: GROUPS, sections: mainLiftFirst(sections, alternatives) };
    },

    /**
     * `＋ Add exercise` (§7): the builder's 3 sets with its loads on this gym's item; Undo is `undo_op` on `opId`.
     * (Ben, 26 Oct) `Superset with…` adds it as `supersetWith`'s partner, with as many sets as that one has left.
     */
    async add(sessionId: string, exerciseId: string, opId: string, opts: { supersetWith?: string; sets?: number } = {}): Promise<CommandOutcome> {
      const a = await sessionOf(sessionId);
      const got = a === null ? null : await envFor(a, [exerciseId], []);
      const sets = a === null || opts.supersetWith === undefined ? (opts.sets ?? 3) : Math.max(1, supersetPartnerSets(a, opts.supersetWith));
      const built = a === null || got === null ? null : builderPlan(a, got.env, exerciseId, sets);
      const fallbackItem = got?.env.ctx.loads(exerciseId).equipment ?? null;
      const here = a === null ? [] : currentGymEquipment(a.session);
      const equipmentId = built !== null ? (built.item?.id ?? null) : (here.find((e) => e.id === fallbackItem?.id)?.id ?? null);
      return deps.workout.addExercise({
        sessionId,
        exerciseId,
        equipmentId,
        opId,
        ...(built === null ? (opts.supersetWith === undefined ? {} : { shape: { workingSets: sets } }) : { plan: built.plan }),
        ...(opts.supersetWith === undefined ? {} : { supersetWithSessionExerciseId: opts.supersetWith }),
      });
    },

    /**
     * (Ben, 30 Nov) The add sheet's `Suggested` rows: `suggestAddExercises` over this gym's exercises, the day's
     * template, this week's sets and today's done sets, each with the start the add would give it (the same
     * `builderPlan`: history, snapped to the gym's kit, never past a max). Reads only; nothing is added until Ben
     * taps (rule 3). A read that fails gives none: the sheet is the picker alone.
     */
    async suggest(sessionId: string): Promise<AddSuggestionRow[]> {
      const a = await sessionOf(sessionId);
      if (a === null || a.session.status !== 'active' || a.session.pastLog !== undefined) return [];
      const repos = deps.store().repos;
      const live = a.exercises.filter((e) => e.removed === undefined).sort((x, y) => x.order - y.order);
      const got = await envFor(a, live.map((e) => e.exerciseId), []).catch(() => null);
      if (got === null) return [];
      const { env, owner } = got;
      const training = await repos.trainingProfiles.get(owner.id).catch(() => null);

      // The pool: every strength exercise in reps this gym can do.
      const pool: SuggestPoolItem[] = [];
      for (const g of BUILDER_GROUPS) {
        for (const id of env.candidates(g)) {
          const e = env.exercise(id);
          const info = env.info(id);
          if (e === null || info === null || e.measurement !== 'reps') continue;
          pool.push({ exerciseId: id, name: e.name, info: e, accessory: !info.heavy, doable: env.doable(id), painFlagged: env.painFlagged(id) });
        }
      }

      // What the day had that isn't in the workout: rows Ben removed (nothing done on them), and the plan day's
      // template exercises that never made it in (left out before Start).
      const everSeen = new Set(a.exercises.map((e) => e.exerciseId));
      const doneOn = new Set(a.sets.filter((s) => s.status === 'completed').map((s) => s.sessionExerciseId));
      const removed = a.exercises
        .filter((e) => e.removed?.by === 'remove' && !doneOn.has(e.id))
        .sort((x, y) => (x.removed?.at.utc ?? '') < (y.removed?.at.utc ?? '') ? 1 : -1)
        .map((e) => ({ exerciseId: e.exerciseId, by: 'removed' as const }));
      const templateId = a.session.planDay?.templateRoutineId ?? null;
      const template = templateId === null ? null : await repos.routines.get(templateId).catch(() => null);
      const leftOut = (template?.exercises ?? []).filter((r) => !everSeen.has(r.exerciseId)).map((r) => ({ exerciseId: r.exerciseId, by: 'left_out' as const }));
      const cut = [...removed, ...leftOut].filter((c, i, all) => all.findIndex((x) => x.exerciseId === c.exerciseId) === i);

      const groupOf = (exerciseId: string): MuscleGroup | null => {
        const e = env.exercise(exerciseId);
        return e === null ? null : directMuscleGroup(e);
      };
      const unique = <T,>(xs: readonly (T | null)[]): T[] => [...new Set(xs.filter((x): x is T => x !== null))];
      const focus = unique(live.map((e) => groupOf(e.exerciseId)));
      const dayGroups = unique([...a.exercises.map((e) => groupOf(e.exerciseId)), ...(template?.exercises ?? []).map((r) => groupOf(r.exerciseId))]);

      // This week's direct sets: finished workouts, plus today's done and still-to-do working sets (so the day's own
      // plan counts towards a gap before anything is suggested for it).
      const totals: MuscleSetTotals = new Map();
      const week = localWeekBounds(toMs(a.session.startedAt.utc), owner.timezone);
      const finished = await repos.sessions.listFinishedBetweenReadable(owner.id, toIso(week.startMs), toIso(week.endMs)).catch(() => ({ sessions: [] }));
      const WORK: ReadonlySet<SetType> = new Set(['working', 'top', 'backoff']);
      const count = (rows: SessionAggregate['exercises'], sets: SessionAggregate['sets'], keep: (status: string) => boolean): void => {
        for (const row of rows) {
          if (row.removed !== undefined) continue;
          const n = sets.filter((s) => s.sessionExerciseId === row.id && WORK.has(s.setType) && keep(s.status)).length;
          addMuscleSets(totals, env.exercise(row.exerciseId), n);
        }
      };
      for (const w of finished.sessions) if (w.session.id !== a.session.id) count(w.exercises, w.sets, (st) => st === 'completed');
      count(a.exercises, a.sets, (st) => st === 'completed' || st === 'pending');

      const deload = env.ctx.loads(live[0]?.exerciseId ?? pool[0]?.exerciseId ?? '').deload === true;
      const picked = suggestAddExercises({
        inWorkout: new Set(live.map((e) => e.exerciseId)),
        cut,
        focus,
        dayGroups,
        weekly: weeklyNeeds(totals, training?.goal ?? null),
        pool,
        workout: a,
        musclesOf: (id) => env.exercise(id),
        deload,
      });
      if (picked.length === 0) return [];

      const sets = suggestedSets(deload);
      const withLoads = await envFor(a, picked.map((p) => p.exerciseId), []).catch(() => null);
      return picked.map((p) => {
        const built = withLoads === null ? null : builderPlan(a, withLoads.env, p.exerciseId, sets);
        const first = built?.plan.find((x) => x.setType !== 'warmup')?.planned ?? null;
        const load = first?.load == null ? null : loadText(first.load, first.load.convention, built?.item ?? null);
        return { ...p, line: suggestionLine({ load, reps: first?.reps ?? null, sets, estimated: built?.source === 'calc' }) };
      });
    },

    /** Swap (§7): the builder's loads for the substitute (pending sets only move; done ones stay, rule 2). */
    async swap(sessionId: string, sessionExerciseId: string, exerciseId: string, opId: string): Promise<CommandOutcome & { fromName?: string; toName?: string }> {
      const a = await sessionOf(sessionId);
      const got = a === null ? null : await envFor(a, [exerciseId], []);
      const working = a === null ? 0 : pendingSetsOf(a, sessionExerciseId).filter((s) => s.setType !== 'warmup').length;
      const built = a === null || got === null ? null : builderPlan(a, got.env, exerciseId, working);
      return deps.workout.swapExercise({ sessionId, sessionExerciseId, exerciseId, opId, ...(built === null ? {} : { builderPlan: { plan: built.plan, pin: built.item } }) });
    },

    /** `Why this weight?` (§2.4): where the next set's target came from, from what was stored with it (no rule runs). */
    async why(sessionId: string, sessionExerciseId: string): Promise<string[]> {
      const a = await sessionOf(sessionId);
      if (a === null) return [];
      const own = a.sets.filter((s) => s.sessionExerciseId === sessionExerciseId && s.status !== 'deleted').sort((x, y) => x.index - y.index);
      const set = own.find((s) => s.status === 'pending' && s.setType !== 'warmup') ?? own.find((s) => s.status === 'pending') ?? own.at(-1);
      if (set === undefined) return [];
      return whyWeightLines(await deps.workout.explainTarget(sessionId, set.id).catch(() => null));
    },

    /** The builder's "not recommended" for what Ben's own change newly made (§7); null when nothing new. Never blocks. */
    async advice(before: SessionAggregate, after: SessionAggregate): Promise<BuilderAdvice | null> {
      const ids = [...new Set(after.exercises.map((e) => e.exerciseId))];
      const got = await envFor(after, ids, []).catch(() => null);
      return got === null ? null : adviseSessionChange(before, after, got.env.info);
    },
  };
}

export type WorkoutEditService = ReturnType<typeof createWorkoutEditService>;
