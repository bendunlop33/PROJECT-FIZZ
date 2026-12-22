import {
  planStart,
  restClockText,
  startRestRows,
  stepRestDefault,
  stepStartTime,
  workoutListRows,
  type BuilderTimeFit,
  type BuilderWorkout,
  type HarderBlock,
  type StartPlan,
  type StartPlanInput,
  type StartRestKey,
} from '@fizz/domain';
import type { EffortChoice, SessionStartChoice } from '@fizz/schemas';

/**
 * (Ben, 22 Dec) The Start sheet's state, for every start of a planned, built or repeated workout. Pure: the numbers are
 * `planStart`'s (effort-today.md ET1–ET8), worked out from the as-planned workout on every tap, so going back and forth
 * never adds up. Nothing is written until Start.
 */

/** What a workout page hands the sheet: the as-planned workout and what `planStart` needs, already read. */
export interface StartModel {
  /** `Legs A`: the sheet's title reads `Legs A today`. */
  name: string;
  unit: 'kg' | 'lb';
  plan: Omit<StartPlanInput, 'effort' | 'minutes' | 'restsS'>;
  pained: (exerciseId: string) => boolean;
}

export interface StartPick {
  effort: EffortChoice;
  /** Null: the plan's own length. */
  minutes: number | null;
  restsS: Partial<Record<StartRestKey, number>>;
}

/** The sheet's result on Start. `workout` null: the page's own workout, as it is. */
export interface StartChosen {
  workout: BuilderWorkout | null;
  timeFit: BuilderTimeFit | null;
  /** The length it was fitted to, and the plan's own. */
  minutes: number;
  planMinutes: number;
  /** Null: as planned at its own length and rests (nothing to store). */
  choice: SessionStartChoice | null;
}

export const START_COPY = {
  title: (name: string) => `${name} today`,
  start: 'Start',
  reset: 'Reset',
  time: 'Time',
  rest: 'Rest',
  done: 'Done',
  effort: 'Effort',
  efforts: { easier: 'Easier', as_planned: 'As planned', harder: 'Harder' } satisfies Record<EffortChoice, string>,
  minutes: (n: number) => `~${String(n)} min`,
  rests: { usual: 'Usual', shorter: 'Shorter', longer: 'Longer', own: 'Your own' },
} as const;

/** `Harder · pain flag`: why nothing can be harder today, in a word or two. */
export const HARDER_OFF: Readonly<Record<HarderBlock, string>> = {
  pain: 'pain flag',
  deload: 'deload week',
  return: 'back after a break',
  no_history: 'no history yet',
  est: 'targets are estimates',
  missed: 'missed last time',
  stalled: 'lift stalled',
  effort: 'already hard',
  rep_cap: 'already hard',
  edited: 'your own numbers',
  timed: 'timed work only',
};

export const EFFORTS: readonly EffortChoice[] = ['easier', 'as_planned', 'harder'];

/** What the sheet opens on: as planned, at the length the page shows. */
export function openingPick(m: StartModel): StartPick {
  return { effort: 'as_planned', minutes: m.plan.opened?.minutes ?? null, restsS: {} };
}

/** `Reset`: the full plan, its own length and rests. */
export const FULL_PLAN: StartPick = { effort: 'as_planned', minutes: null, restsS: {} };

const inputOf = (m: StartModel, p: StartPick): StartPlanInput => ({ ...m.plan, effort: p.effort, minutes: p.minutes, restsS: p.restsS });

export interface StartSheetView {
  title: string;
  /** The effort in use (`Harder` with nothing to push is as planned). */
  effort: EffortChoice;
  minutes: number;
  over: boolean;
  /** One line of what changed; null: nothing. */
  line: string | null;
  harder: { available: boolean; why: string | null };
  rest: { text: string; rows: { key: StartRestKey; label: string; text: string; seconds: number; down: number | null; up: number | null }[] };
  list: { key: string; name: string; value: string; accessibilityLabel: string; superset: boolean }[];
  canReset: boolean;
  chosen: StartChosen;
}

function restWord(p: StartPick, plan: StartPlan): string {
  if (Object.keys(p.restsS).length > 0) return START_COPY.rests.own;
  const r = plan.changes.find((c) => c.kind === 'rests');
  if (r === undefined || r.kind !== 'rests') return START_COPY.rests.usual;
  return r.direction === 'longer' ? START_COPY.rests.longer : START_COPY.rests.shorter;
}

export function startSheetView(m: StartModel, picked: StartPick): StartSheetView {
  let p = picked;
  let plan = planStart(inputOf(m, p));
  // A change of Time or Rest can leave nothing to push: Harder goes back to as planned, never `Harder` with nothing in it.
  if (p.effort === 'harder' && !plan.harder.available) {
    p = { ...p, effort: 'as_planned' };
    plan = planStart(inputOf(m, p));
  }
  const { ctx } = m.plan;
  const trivial = plan.choice.effort === 'as_planned' && plan.choice.minutes === null && Object.keys(plan.choice.restsS).length === 0;
  const unit = m.unit;
  return {
    title: START_COPY.title(m.name),
    effort: p.effort,
    minutes: plan.minutes,
    over: plan.over,
    line: plan.line,
    harder: { available: plan.harder.available, why: plan.harder.available ? null : HARDER_OFF[plan.harder.reason ?? 'effort'] },
    rest: {
      text: restWord(p, plan),
      rows: startRestRows(plan.workout, p.restsS, ctx).map((r) => ({ ...r, text: restClockText(r.seconds), down: stepRestDefault(r.seconds, -1), up: stepRestDefault(r.seconds, 1) })),
    },
    list: workoutListRows(plan.workout, ctx.info, unit, { pained: m.pained, extraName: (id) => ctx.extra?.(id)?.name ?? null }).map((r) => ({
      key: r.key,
      name: r.name,
      value: r.target === '—' ? r.sets : /^[+\d]/.test(r.target) && !/(kg|lb)/.test(r.target) ? `${r.sets}, ${r.target.replace(/^(\+?[\d.]+)/, `$1\u00a0${unit}`)}` : `${r.sets}, ${r.target}${/^assist/.test(r.target) && !/(kg|lb)/.test(r.target) ? `\u00a0${unit}` : ''}`,
      accessibilityLabel: r.accessibilityLabel,
      superset: r.superset !== null,
    })),
    canReset: !trivial || Object.keys(p.restsS).length > 0,
    chosen: {
      workout: m.plan.opened !== undefined && plan.workout === m.plan.opened.workout ? null : plan.workout,
      timeFit: plan.timeFit,
      minutes: plan.choice.minutes ?? m.plan.planMinutes,
      planMinutes: m.plan.planMinutes,
      choice: trivial ? null : plan.choice,
    },
  };
}

/** One tap of Time's `−` / `+` (`stepStartTime`); the same pick when there is nothing shorter or longer. */
export function stepTime(m: StartModel, p: StartPick, dir: -1 | 1): StartPick {
  const to = stepStartTime(inputOf(m, p), dir);
  return to === null ? p : { ...p, minutes: to === m.plan.planMinutes ? null : to };
}

export function setRest(p: StartPick, key: StartRestKey, seconds: number): StartPick {
  return { ...p, restsS: { ...p.restsS, [key]: seconds } };
}
