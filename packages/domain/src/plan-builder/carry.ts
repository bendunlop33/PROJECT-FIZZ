import type { PlanCarriedChange, WorkoutReviewChange } from '@fizz/schemas';
import { lastLoadOn, pbChartMuscles, pbDayEstimateS, pbDayWarmups, pbMainExercise, weeklySetsOf, whyOf, type PbDay, type PbExercise, type PbPlan, type PlanEngineInput } from './engine';
import { pbNotPreferred } from './plan-swap';
import { PB_EX, type PbMuscle } from './tables';
import { pbDayName, pbExerciseId } from './to-draft';

/**
 * (22 Dec, coach-review §5) The reviews' changes Ben applied, made again on a new block: a move, sets, a swap or an add
 * goes on top of what the builder worked out, and wins over it. Only a pain hold (rule 9), this gym's equipment (rule 4)
 * or an exercise he has marked not preferred since stops one. Pure.
 */
export interface PbCarryChange {
  actionId: string;
  change: WorkoutReviewChange;
  atUtc: string;
}

/** `gone`: its day or exercise isn't in this block. */
export type PbCarryLeft = 'pain' | 'gym' | 'not_preferred' | 'gone';

export interface PbCarryResult {
  plan: PbPlan;
  /** Made on this block, naming its days. */
  made: PlanCarriedChange[];
  left: { actionId: string; change: WorkoutReviewChange; why: PbCarryLeft }[];
}

export interface PbCarryInput extends PlanEngineInput {
  /** An exercise's catalogue key, or its own ID when it has none (Ben's own); null: unknown. */
  keyOf: (exerciseId: string) => string | null;
  /** The muscle an exercise trains first. */
  muscleOf: (key: string) => PbMuscle | null;
}

const dayKey = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** The day a change names in this block: the same name, else the first of the same kind (`Push A` where there is only `Push`). */
function dayNamed(days: readonly PbDay[], name: string): PbDay | null {
  const want = dayKey(name);
  const kind = want.replace(/ [ab]$/, '');
  return days.find((d) => dayKey(pbDayName(d)) === want) ?? days.find((d) => dayKey(d.focus) === kind) ?? null;
}

const muscleOfKey = (key: string): PbMuscle | null => {
  for (const [m, list] of Object.entries(PB_EX)) if (list.some((x) => x.key === key)) return m as PbMuscle;
  return null;
};

export function pbCarry(plan: PbPlan, changes: readonly PbCarryChange[], input: PbCarryInput): PbCarryResult {
  const made: PlanCarriedChange[] = [];
  const left: PbCarryResult['left'] = [];
  if (changes.length === 0) return { plan, made, left };
  const days: PbDay[] = plan.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e })) }));
  const pain = input.painHeld ?? new Set<string>();
  const disliked = pbNotPreferred(input.answers);
  const touched = new Set<number>();

  const incoming = (key: string): PbCarryLeft | null => (pain.has(key) ? 'pain' : input.kitOf(key) === null ? 'gym' : disliked.has(key) ? 'not_preferred' : null);
  const accessory = (id: string, key: string, sets: number, range: { min: number; max: number }): PbExercise => {
    const kit = input.kitOf(key);
    const h = input.historyOf(key);
    const e: PbExercise = {
      key,
      muscle: muscleOfKey(key) ?? input.muscleOf(key) ?? 'Core',
      role: 'i',
      tags: [],
      sets,
      reps: range.min,
      range,
      load: kit === null || kit === 'bodyweight' ? { kind: 'bodyweight' } : lastLoadOn(kit, h),
      bodyweightMain: false,
      main: null,
      estimate: h?.last == null,
      pair: null,
      why: whyOf(h),
    };
    return pbExerciseId(e) === id ? e : { ...e, exerciseId: id };
  };
  const setSets = (e: PbExercise, sets: number): PbExercise => ({ ...e, sets, ...(e.main === null ? {} : { main: { ...e.main, backs: Math.max(0, sets - 1) } }) });
  /** An exercise that moves away from its superset partner leaves the pair. */
  const unpair = (d: PbDay, e: PbExercise): void => {
    const letter = e.pair?.charAt(0);
    if (letter !== undefined) d.exercises = d.exercises.map((x) => (x.pair?.charAt(0) === letter ? { ...x, pair: null } : x));
  };

  for (const c of [...changes].sort((a, b) => a.atUtc.localeCompare(b.atUtc))) {
    const { change } = c;
    const leave = (why: PbCarryLeft): void => {
      left.push({ actionId: c.actionId, change, why });
    };
    if (change.type === 'swap') {
      const key = input.keyOf(change.addExerciseId);
      const hits = days.filter((d) => d.exercises.some((e) => pbExerciseId(e) === change.removeExerciseId));
      if (key === null || hits.length === 0) {
        leave('gone');
        continue;
      }
      const no = incoming(key);
      if (no !== null) {
        leave(no);
        continue;
      }
      const at: PlanCarriedChange['days'] = [];
      for (const d of hits) {
        const i = d.exercises.findIndex((e) => pbExerciseId(e) === change.removeExerciseId);
        const out = d.exercises[i];
        if (out === undefined) continue;
        const range = out.range ?? (out.role === 'main' ? { min: out.reps, max: out.reps } : { min: Math.min(out.reps, 8), max: Math.max(out.reps, 12) });
        const merged = d.exercises.some((e) => pbExerciseId(e) === change.addExerciseId);
        at.push({ index: d.index, position: i + 1, sets: Math.min(20, out.sets), reps: range, ...(merged ? { merged: true as const } : {}) });
        touched.add(d.index);
        if (merged) {
          unpair(d, out);
          d.exercises = d.exercises.filter((e) => pbExerciseId(e) !== change.removeExerciseId);
          continue;
        }
        const muscle = muscleOfKey(key) ?? input.muscleOf(key) ?? out.muscle;
        const next = out.role === 'main' ? setSets(pbMainExercise(input, key, muscle), out.sets) : { ...accessory(change.addExerciseId, key, out.sets, range), role: out.role, reps: out.reps, pair: out.pair, tags: [] };
        d.exercises[i] = pbExerciseId(next) === change.addExerciseId ? next : { ...next, exerciseId: change.addExerciseId };
      }
      made.push({ actionId: c.actionId, change, atUtc: c.atUtc, days: at });
      continue;
    }
    const d = dayNamed(days, change.day);
    if (d === null) {
      leave('gone');
      continue;
    }
    const day = pbDayName(d);
    const i = d.exercises.findIndex((e) => pbExerciseId(e) === change.exerciseId);
    const row = d.exercises[i];
    if (change.type === 'add') {
      const key = input.keyOf(change.exerciseId);
      const no = key === null ? 'gone' : incoming(key);
      if (key === null || no !== null) {
        leave(no ?? 'gone');
        continue;
      }
      const range = { min: change.reps, max: change.reps };
      if (row === undefined) d.exercises.push(accessory(change.exerciseId, key, change.sets, range));
      else d.exercises[i] = setSets(row, change.sets);
      touched.add(d.index);
      made.push({ actionId: c.actionId, change: { ...change, day }, atUtc: c.atUtc, days: [{ index: d.index, sets: row === undefined ? null : row.sets }] });
      continue;
    }
    if (row === undefined) {
      // The builder itself leaves a held or not-preferred exercise out: say that, not nothing.
      const key = input.keyOf(change.exerciseId);
      leave((key === null ? null : incoming(key)) ?? 'gone');
      continue;
    }
    const held = pain.has(row.key);
    if (change.type === 'sets') {
      if (held && change.sets > row.sets) {
        leave('pain');
        continue;
      }
      d.exercises[i] = setSets(row, change.sets);
      touched.add(d.index);
      made.push({ actionId: c.actionId, change: { ...change, day }, atUtc: c.atUtc, days: [{ index: d.index, sets: row.sets }] });
      continue;
    }
    if (held) {
      leave('pain');
      continue;
    }
    const to = Math.min(change.position, d.exercises.length);
    if (to !== i + 1) {
      unpair(d, row);
      const moved = d.exercises[i];
      const rest = d.exercises.filter((_, k) => k !== i);
      if (moved !== undefined) d.exercises = [...rest.slice(0, to - 1), moved, ...rest.slice(to - 1)];
    }
    touched.add(d.index);
    made.push({ actionId: c.actionId, change: { ...change, day }, atUtc: c.atUtc, days: [{ index: d.index, position: i + 1 }] });
  }

  if (touched.size === 0) return { plan, made, left };
  // The day's warm-ups, minutes and the week's sets as they now are.
  const out = days.map((d) => {
    if (!touched.has(d.index)) return d;
    const w = pbDayWarmups(d, input.answers, input);
    const exercises = d.exercises.map((e, k) => (e.role !== 'main' || e.main === null ? e : { ...e, main: { ...e.main, warmup: w.mainSteps(k) ?? e.main.warmup } }));
    return { ...d, exercises, warmupS: w.timeS, minutes: Math.round(pbDayEstimateS(d, w, input.pace, input.restDefaultsS) / 60) };
  });
  const chart = pbChartMuscles(input.answers);
  const weekly = weeklySetsOf(out, chart);
  return { plan: { ...plan, days: out, weekly, short: chart.filter((m) => (weekly[m] ?? 0) < (plan.ranges[m]?.[0] ?? 0)) }, made, left };
}
