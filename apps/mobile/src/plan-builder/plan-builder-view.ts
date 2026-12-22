import {
  PB_CORE,
  PB_EX,
  PB_OWN,
  PB_PREF_QUESTIONS,
  PB_TAG_OF,
  PB_TARGETS,
  dayChips,
  fmt,
  localDateText,
  muscleFlags,
  pbDayName,
  pbLoadText,
  pbMainWeekOneLine,
  pbStrengthBalance,
  pbSuggestedSplit,
  pbNextWeekStarts,
  planMusclesLine,
  plannedMuscleSets,
  priorityGroupsOf,
  volumeGoalOfFocus,
  type MuscleGoalInput,
  type PbBalanceWord,
  type PbChangeItem,
  type PbExercise,
  type PbLiftStart,
  type PbPlan,
  type PbPrefQuestion,
  type PlanMuscleDay,
} from '@fizz/domain';
import type { Exercise, PlanBuilderAnswers, PlanEffort, PlanFocus, PlanGroup, PlanSplit, PlanTarget, PlanWarmups, WeightUnit } from '@fizz/schemas';

/**
 * The plan builder's screens as values (plan-builder.md, D7; minimal copy, Ben 10 Oct). Formatting only: every
 * number comes from the engine (`@fizz/domain` plan builder). Pure, so it is tested without React Native.
 */

export const PB_COPY = {
  goals: 'Gym goals',
  week: 'Your week',
  check: 'Check your lifts',
  plan: 'Your plan',
  /** (Ben, 23 Oct) A built plan left unapplied: offered on the first page, never the landing page. */
  continueDraft: 'Continue last draft ›',
  /** (ai-plan-builder-7dec §1, §2) "Let the coach draft this": the row, the sheet and its states. */
  coachDraft: 'Let the coach draft this ›',
  coachDraftTitle: 'Coach draft',
  coachDraftButton: 'Draft plan',
  coachDraftContinue: 'Continue with questions',
  coachDraftFailed: "Couldn't reach the coach",
  coachDraftNeedsCheck: 'Uses recent/estimated numbers for lifts not yet checked.',
  coachDraftNoReasons: 'Nothing to show.',
  // (ai-plan-builder-7dec §5a, 9 Dec) The conversational round: in-sheet prompt and the two exits.
  coachDraftAsk: 'Ask for changes',
  coachDraftAskPlaceholder: 'Ask for changes',
  coachDraftUsePlan: 'Use this plan',
  coachDraftRoundFailed: "Couldn't reach the coach for that change. Try again?",
  coachDraftUnactionable: 'Can\'t tell what to change. Try something specific, like "fewer leg days" or "add more arms".',
  /** (Ben, 15 Dec) Library › Plan: reopening the coach draft's Why? content after Apply. */
  coachDraftWhyRow: 'Why this plan?',
  retry: 'Retry',
  prefs: 'Any preferences',
  rest: 'Rest',
  restBySet: 'By set type',
  restNotSaved: 'Not saved. Try again.',
  length: 'Plan length',
  effort: 'Effort',
  focus: 'Focus',
  priorities: 'Priorities',
  specific: 'Specific',
  add: '＋ Add',
  expect: (weeks: number) => `What to expect in ${String(weeks)} weeks`,
  sessions: 'Days a week',
  minutes: 'Usual workout',
  split: 'Split',
  days: 'Days',
  anyDays: 'Any days',
  setDays: 'Set days',
  other: 'Other training',
  supersets: 'Supersets',
  warmups: 'Warm-ups',
  gym: 'Gym',
  noGym: 'No gym',
  useTypicalGym: 'Use a typical gym',
  next: 'Next',
  nextWeek: 'Next: your week',
  build: 'Build plan',
  apply: 'Apply plan',
  done: 'Done',
  back: '‹ Back',
  close: 'Close',
  yourPlan: '‹ Your plan',
  absRow: 'Abs a week',
  absSets: (n: number) => `${String(n)} sets`,
  change: 'Change',
  goalsRow: 'Goals',
  weekRow: 'Week',
  prefsRow: 'Any preferences',
  none: 'None',
  addLift: '＋ Add a lift',
  stillRight: 'Still right',
  save: 'Save',
  weight: 'Weight',
  reps: 'Reps',
  otherLift: 'Estimate from another lift',
  balance: 'Strength balance',
  lift: 'Lift',
  sixReps: '6 reps',
  oneRmEst: '1RM est.',
  est: 'est.',
  pickDays: (n: number) => `Pick ${String(n)} days`,
  upTo2: 'Up to 2',
  upTo4: 'Up to 4',
  applied: 'Plan applied',
  updated: 'Plan updated',
  undo: 'Undo',
  stale: 'This plan changed. Showing the latest.',
  failed: 'Couldn’t save. Try again.',
  empty: 'Nothing here fits this gym.',
  warmup: 'Warm-up',
  why: 'Why?',
  otherPick: 'Other',
  noPreference: 'No preference',
  heldForPain: 'Left out for pain',
  likes: 'Others I like',
  notPreferred: 'Not preferred',
} as const;

export const PB_WEEKS: readonly PlanBuilderAnswers['weeks'][] = [4, 6, 8, 12];
export const PB_EFFORTS: readonly { key: PlanEffort; label: string }[] = [
  { key: 'maintain', label: 'Maintain' },
  { key: 'standard', label: 'Standard' },
  { key: 'push', label: 'Push' },
];
export const PB_FOCUSES: readonly { key: PlanFocus; label: string }[] = [
  { key: 'strength', label: 'Strength' },
  { key: 'muscle', label: 'Muscle' },
  { key: 'balanced', label: 'Balanced' },
  { key: 'fitness', label: 'Fitness' },
];
export const PB_GROUP_LIST: readonly PlanGroup[] = ['Chest', 'Back', 'Shoulders', 'Legs', 'Arms', 'Core'];
export const PB_SPLITS: readonly { key: PlanSplit; label: string }[] = [
  { key: 'ul', label: 'Upper / Lower' },
  { key: 'ppl', label: 'Push / Pull / Legs' },
  { key: 'body', label: 'Chest / Legs / Shoulders / Back' },
  { key: 'full', label: 'Full body' },
];
/** (Ben, 23 Oct) Your week › Warm-ups: the three options. */
export const PB_WARMUPS: readonly { key: PlanWarmups; label: string }[] = [
  { key: 'full', label: 'Full' },
  { key: 'short', label: 'Short' },
  { key: 'none', label: 'None' },
];
export const PB_ABS_OPTIONS = [0, 6, 10, 14, 18] as const;
export const PB_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const PB_SPORT_CHIPS = ['Running', 'Cycling', 'Swimming', 'Boxing', 'Football', 'HIIT', 'Climbing', 'Yoga'] as const;

/** Behind ⓘ only (minimal copy). */
export const PB_INFO = {
  focus: [
    ['Strength', 'Lift heavier on your main lifts. Heavy top sets of 3–6 reps, longer rests, fewer extras.'],
    ['Muscle', 'Build size. Mostly 6–15 reps, more sets per muscle, each muscle twice a week.'],
    ['Balanced', 'Strength and size together: heavy main lifts first, then muscle-building work.'],
    ['Fitness', 'All-round health. 8–15 reps at moderate effort, every muscle twice a week.'],
  ],
  effort: [
    ['Maintain', 'Keep what you have with less time and effort.'],
    ['Standard', 'Steady progress you can keep up.'],
    ['Push', 'Faster progress from harder training. Needs more recovery.'],
  ],
  priority: 'A priority gets more sets (top of its range), is trained at least twice a week, and comes straight after the main lift. Specific: makes sure one part gets trained, about 6 sets a week over 2 days.',
  balance: 'Each lift’s estimated 1RM divided by your bench press estimated 1RM, against a usual range from strength standards and coaching rules of thumb. Not a target.',
  supersets: 'Two exercises back to back, then rest. Only accessories are paired; the main lift and heavy barbell lifts keep full rest.',
} as const;

const focusWord = (f: PlanFocus): string => PB_FOCUSES.find((x) => x.key === f)?.label ?? f;
const effortWord = (e: PlanEffort): string => PB_EFFORTS.find((x) => x.key === e)?.label ?? e;

/** `6 weeks · Standard · Balanced · ★ Back`. */
export function goalsRowValue(a: PlanBuilderAnswers): string {
  return [`${String(a.weeks)} weeks`, effortWord(a.effort), focusWord(a.focus), ...(a.priorities.length > 0 ? [`★ ${a.priorities.join(', ')}`] : [])].join(' · ');
}

/** `4 days · 60 min · supersets · short warm-ups` (Full warm-ups, the default, isn't named). */
export function weekRowValue(a: PlanBuilderAnswers): string {
  const w = a.warmups ?? 'full';
  return [`${String(a.sessions)} days`, `${String(a.minutes)} min`, ...(a.supersets ? ['supersets'] : []), ...(w === 'short' ? ['short warm-ups'] : w === 'none' ? ['no warm-ups'] : [])].join(' · ');
}

/**
 * (S2, plan-builder-onepage.md §2, §6) The one-page new-plan screen's own copy and row values: the five rows'
 * titles are singular (`Goal`, `Days`, `Length`, `Block`), separate from the old wizard's `Goals row` / `Week row`
 * which still carry everything (minutes, weeks, warm-ups) for the running-plan `Edit plan` pages this slice doesn't
 * touch.
 */
export const ONEPAGE_COPY = {
  /** (Build-22dec, settings look) The answers on one page, then `See plan`: the week and Apply. */
  title: 'New plan',
  planTitle: 'Your plan',
  setup: 'Setup',
  days: 'Days',
  time: 'Time',
  more: 'More',
  expect: 'What to expect',
  prefs: 'Exercise choices',
  suggested: (label: string) => `✦ ${label}`,
  seePlan: (days: number) => `See plan, ${String(days)} days`,
  lifts: 'Lifts',
  liftsToCheck: (n: number) => `${String(n)} to check`,
  continue: 'Continue',
  yourWeek: 'Your week',
  askCoach: 'Ask coach',
  askCoachOffline: 'Ask coach · Offline',
  askCoachAiOff: 'Ask coach · AI off',
  offline: 'Offline · Not reviewed',
  aiOff: 'AI off · Not reviewed',
  apply: 'Apply plan',
  /** (S3, plan-builder-onepage.md §2 item 3, §4.5) Running plan: the Apply to row and its scope sheet. */
  applyTo: 'Apply to',
  editTitle: 'Edit plan',
  applyChanges: 'Apply changes',
  applying: 'Applying…',
  noChanges: 'No changes',
  nextWeek: 'next week',
  acceptedOf: (n: number, of: number) => `${String(n)} of ${String(of)} accepted`,
  refresh: 'Refresh',
  stale: 'Out of date. Nothing changed.',
  discardTitle: 'Discard changes?',
  discard: 'Discard',
  keepEditing: 'Keep editing',
  /** (fix, 9 Dec) Day sheet: every load carries `target` or `est.` (rule 6); done days are read-only. */
  target: 'target',
  openInBuilder: 'Open in builder',
  done: 'Done',
} as const;

/** `4 days · Upper / Lower · any days` (Set days: `Mon Tue Thu Sat`). */
export function onePageDaysValue(a: PlanBuilderAnswers, profileSplit: 'ppl' | 'body' | null): string {
  const key = a.split ?? pbSuggestedSplit(a.sessions, profileSplit);
  const split = PB_SPLITS.find((s) => s.key === key)?.label ?? '';
  const days = a.schedule === 'set' ? [...a.days].sort((x, y) => x - y).map((d) => PB_WEEKDAYS[d] ?? '').join(' ') : 'any days';
  return [`${String(a.sessions)} days`, split, days].join(' · ');
}

/** The usual workout's exercise count, from the built days: `5–6 exercises`; null before anything is built. */
export function exerciseCountText(plan: Pick<PbPlan, 'days'>): string | null {
  const counts = plan.days.map((d) => d.exercises.length).filter((n) => n > 0);
  if (counts.length === 0) return null;
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  return lo === hi ? `${String(lo)} ${lo === 1 ? 'exercise' : 'exercises'}` : `${String(lo)}–${String(hi)} exercises`;
}

/** The session length's − / +: 5 min steps, 15 to 180. */
export function minutesSteps(minutes: number): { down: number | null; up: number | null } {
  return { down: minutes <= 15 ? null : Math.max(15, minutes - 5), up: minutes >= 180 ? null : Math.min(180, minutes + 5) };
}

/** − / + through a fixed list (plan weeks, abs sets); a value outside it goes to its nearest neighbours. */
export function listSteps<T extends number>(options: readonly T[], value: number): { down: T | null; up: T | null } {
  return { down: [...options].reverse().find((n) => n < value) ?? null, up: options.find((n) => n > value) ?? null };
}

/** `None`, `Chest, Back`: the groups, then the specific targets. */
export function prioritiesValue(a: PlanBuilderAnswers): string {
  const all = [...a.priorities, ...a.specific];
  return all.length === 0 ? PB_COPY.none : all.join(', ');
}

/** `None`, `Running, Yoga` (★: the main one). */
export function otherTrainingValue(a: PlanBuilderAnswers): string {
  return a.other.length === 0 ? PB_COPY.none : a.other.map((o) => `${o.star ? '★ ' : ''}${o.sport}`).join(', ');
}

/** `None`, `3 picked`. */
export function prefsRowValue(a: PlanBuilderAnswers): string {
  const n = Object.values(a.prefs).filter((x) => x !== 'either').length + a.likes.length + a.never.length;
  return n === 0 ? PB_COPY.none : `${String(n)} picked`;
}

/** The split boxes, ✦ on the suggested one; the selected one is Ben's pick, else the ✦. */
export function splitBoxes(a: PlanBuilderAnswers, profileSplit: 'ppl' | 'body' | null): { key: PlanSplit; label: string; selected: boolean }[] {
  const sug = pbSuggestedSplit(a.sessions, profileSplit);
  const pick = a.split ?? sug;
  return PB_SPLITS.map((s) => ({ key: s.key, label: `${s.key === sug ? '✦ ' : ''}${s.label}`, selected: s.key === pick }));
}

/** `Rotates · next week starts Legs`, or null on a whole cycle. */
export function rotatesLine(a: PlanBuilderAnswers, profileSplit: 'ppl' | 'body' | null): string | null {
  const next = pbNextWeekStarts(a.split ?? pbSuggestedSplit(a.sessions, profileSplit), a.sessions);
  return next === null ? null : `Rotates · next week starts ${next}`;
}

export interface PbRowView {
  key: string;
  /** Superset letter (`A1`), else null. */
  pair: string | null;
  name: string;
  main: boolean;
  /** Main lift: `1 × 6 + 2 × 8 · 102.5 / 95`; others: `3 × 10`. */
  scheme: string;
  /** Others: `30`, `24 each`, `BW`, `—`; main lifts: null (in the scheme). */
  kg: string | null;
  /** Estimated load (rule 6). */
  est: boolean;
}

export interface PbDayView {
  index: number;
  title: string;
  sub: string;
  right: string;
  rows: PbRowView[];
}

/** (Ben, 26 Oct) A plan row's load with its unit: `30 kg`, `24 kg each`, `1 × 6 + 2 × 8 · 100 / 95 kg`; `BW`, `—` and a scheme with no load as they are. */
function withUnit(text: string, e: PbExercise): string {
  if (e.load.kind !== 'kg' || !/\d$|\d each$/.test(text) || (e.role === 'main' && e.main !== null && e.main.top === null)) return text;
  return text.endsWith(' each') ? `${text.slice(0, -' each'.length)} ${e.load.unit} each` : `${text} ${e.load.unit}`;
}

function rowOf(e: PbExercise, nameOf: (k: string) => string): PbRowView {
  const loaded = e.role === 'main' && e.main !== null;
  return {
    key: e.key,
    pair: e.pair,
    name: nameOf(e.key),
    main: e.role === 'main',
    scheme: loaded ? withUnit(pbMainWeekOneLine(e), e) : `${String(e.sets)} × ${String(e.reps)}`,
    kg: loaded ? null : withUnit(pbLoadText(e), e),
    est: e.estimate && e.load.kind === 'kg',
  };
}

/**
 * (fix, 9 Dec, plan-builder-onepage.md §4 interaction 2) A day sheet row's load, labelled: a main lift's scheme
 * already carries its weight (`1 × 6 + 2 × 8 · 102.5 / 95 kg`); others show `sets × reps` then the load. Every load
 * that names a number (not `BW` or `—`) carries `est.` (rule 6, `row.est`) or, when it is not an estimate, `target`.
 */
export function pbDaySheetSubtitle(r: PbRowView): string {
  const label = r.est ? PB_COPY.est : ONEPAGE_COPY.target;
  if (r.kg === null) return /\d/.test(r.scheme) ? `${r.scheme} · ${label}` : r.scheme;
  return /\d/.test(r.kg) ? `${r.scheme} · ${r.kg} · ${label}` : `${r.scheme} · ${r.kg}`;
}

/**
 * The day cards: `Mon · Upper A` (Set days) or `1 · Upper A` (Any days); the main lift under it, with the day's own
 * warm-up time when it has one (`Barbell bench press · warm-up 9′`, Ben 23 Oct); `5 ex · ~58′`, the day's minutes with
 * its warm-ups (the engine's estimate, not the session length).
 */
export function dayViews(plan: PbPlan, _a: PlanBuilderAnswers, nameOf: (k: string) => string): PbDayView[] {
  return plan.days.map((d) => {
    const main = d.exercises.find((e) => e.role === 'main');
    const lead = d.weekday === null ? String(d.index + 1) : (PB_WEEKDAYS[d.weekday] ?? String(d.index + 1));
    return {
      index: d.index,
      title: `${lead} · ${pbDayName(d)}`,
      sub: [main === undefined ? `${String(d.exercises.length)} exercises` : nameOf(main.key), ...(d.warmupS > 0 ? [`warm-up ${String(Math.max(1, Math.round(d.warmupS / 60)))}′`] : [])].join(' · '),
      right: `${String(d.exercises.length)} ex · ~${String(d.minutes)}′`,
      rows: d.exercises.map((e) => rowOf(e, nameOf)),
    };
  });
}

/** One built day's minutes and its muscle chips (`Back 7, Chest 6`), the same count as Plan › Muscles. */
export interface PbWeekDayView {
  index: number;
  minutes: number;
  /** `Back 7, Chest 6, Shoulders 4`; empty string with nothing credited. */
  chipsText: string;
}

/**
 * (S1, plan-builder-onepage.md §3.5, §6, §8) The builder's muscle count, from the same engine `@fizz/domain` uses for
 * Plan › Muscles (`plannedMuscleSets`, `muscleFlags`, `planMusclesLine`, `directRange`): never the half-credit
 * `weekly` / `ranges` on `PbPlan` (`volumeRows`, now gone). `infoOf`: the built exercise's catalogue muscle info, by
 * its engine key (`PlanBuilderSession.muscleInfoOf`).
 */
export interface PbWeekView {
  days: PbWeekDayView[];
  /** `Muscles · Biceps low`, `Muscles · all in range`; null with no goal. */
  line: string | null;
}

export function builderWeekView(plan: PbPlan, a: PlanBuilderAnswers, infoOf: (key: string) => Exercise | null): PbWeekView {
  const days: PlanMuscleDay[] = plan.days.map((d) => ({
    dayIndex: d.index,
    name: pbDayName(d),
    minutes: d.minutes,
    rows: d.exercises.map((e, i) => ({ key: e.key, exerciseId: e.key, sets: e.sets, main: e.role === 'main', order: i, superset: e.pair })),
  }));
  const goal: MuscleGoalInput = { goal: volumeGoalOfFocus(a.focus), priorities: priorityGroupsOf(a.priorities) };
  const flags = muscleFlags(plannedMuscleSets(days, infoOf), goal);
  return {
    days: days.map((d) => ({ index: d.dayIndex, minutes: d.minutes ?? 0, chipsText: dayChips(d, infoOf).map((c) => c.text).join(', ') })),
    line: planMusclesLine(flags, goal.goal),
  };
}

export interface PbOnePageDayRow {
  index: number;
  /** Session number shown in the leading column, 1-based. */
  n: number;
  name: string;
  /** `Bench press, Row`: the day's first exercises (main lift(s) first), joined; empty with no exercises. */
  mainLifts: string;
  /** `~55 min`. */
  minutesText: string;
}

/**
 * (S2, plan-builder-onepage.md §0.0 Revision 2, §2) The one-page builder's flat day list: a session number, name,
 * main lifts, `~min`. No bars, counts or muscle names on a day (those moved to the one muscle line, S1).
 */
export function onePageDayRows(plan: PbPlan, nameOf: (k: string) => string): PbOnePageDayRow[] {
  return plan.days.map((d) => ({
    index: d.index,
    n: d.index + 1,
    name: pbDayName(d),
    mainLifts: d.exercises.slice(0, 2).map((e) => nameOf(e.key)).join(', '),
    minutesText: `~${String(d.minutes)} min`,
  }));
}

/** A change line under its day: the day-name prefix dropped (`Upper B: + Hammer curl 2` → `+ Hammer curl 2`). */
export function pbChangeLineText(text: string): string {
  const i = text.indexOf(': ');
  return i < 0 ? text : text.slice(i + 2);
}

export interface PbChangeLineView {
  id: string;
  text: string;
  accepted: boolean;
  /** (plan-builder-onepage.md §3.4) The day it reaches is already done this week: the change is deferred. */
  nextWeek: boolean;
}

export interface PbRunningDayRow extends PbOnePageDayRow {
  done: boolean;
  /** `1 Dec`; null: not done. */
  doneText: string | null;
  changes: PbChangeLineView[];
}

/**
 * (S3, plan-builder-onepage.md §2, §3.4, §6) The running plan's flat day list: `onePageDayRows`' rows (session
 * number, name, main lifts, minutes) plus the viewed week's done state and date, and each change line placed under
 * its day by `dayIndex` (the additive `PlanEditView.items` fields). A `gone` day (removed from the rebuild, so it
 * has no row of its own) gets a line-only pseudo-row, dimmed, with no session number of its own content.
 */
export function onePageRunningDayRows(
  plan: PbPlan,
  blockDays: readonly { index: number; done: boolean; doneOn: string | null }[],
  nameOf: (k: string) => string,
  items: readonly { id: string; text: string; accepted: boolean; dayIndex: number; kind: PbChangeItem['kind'] }[],
): PbRunningDayRow[] {
  const base = onePageDayRows(plan, nameOf);
  const haveIndex = new Set(base.map((r) => r.index));
  const rows: PbRunningDayRow[] = base.map((r) => {
    const bd = blockDays.find((d) => d.index === r.index);
    const done = bd?.done ?? false;
    const mine = items.filter((it) => it.dayIndex === r.index);
    return {
      ...r,
      done,
      doneText: done && bd?.doneOn != null ? localDateText(bd.doneOn) : null,
      changes: mine.map((it) => ({ id: it.id, text: pbChangeLineText(it.text), accepted: it.accepted, nextWeek: done })),
    };
  });
  const goneIndexes = [...new Set(items.filter((it) => it.kind === 'gone' && !haveIndex.has(it.dayIndex)).map((it) => it.dayIndex))].sort((a, b) => a - b);
  for (const idx of goneIndexes) {
    const mine = items.filter((it) => it.dayIndex === idx);
    const name = mine[0]?.text.split(': ')[0]?.replace(/^\d+ · /, '') ?? '';
    rows.push({ index: idx, n: idx + 1, name, mainLifts: '', minutesText: '', done: false, doneText: null, changes: mine.map((it) => ({ id: it.id, text: pbChangeLineText(it.text), accepted: it.accepted, nextWeek: false })) });
  }
  return rows.sort((a, b) => a.index - b.index);
}

export interface PbCheckRow {
  key: string;
  name: string;
  six: string;
  oneRm: string;
  /** Grey: an estimate. */
  est: boolean;
  /** Amber dot: stale and not confirmed, or nothing yet. */
  open: boolean;
}

/**
 * (Ben, 26 Oct; app review finding 12) kg/lb is always explicit. A table names its unit once in the header
 * (`6 reps (kg)`); a value in another unit (a lb-only item at a kg gym) carries its own (`45 lb`).
 */
const kgText = (n: number | null, perHand: boolean, unit: WeightUnit | null = null): string => (n === null ? '—' : `${fmt(n)}${unit === null ? '' : ` ${unit}`}${perHand ? ' each' : ''}`);

/** The unit a table's header names: the one its rows share, else Ben's own. */
export function pbTableUnit(units: readonly (WeightUnit | null)[], preferred: WeightUnit): WeightUnit {
  const known = [...new Set(units.filter((u): u is WeightUnit => u !== null))];
  return known.length === 1 && known[0] !== undefined ? known[0] : preferred;
}

/** Check your lifts' header: `Lift · 6 reps (kg) · 1RM est. (kg)`. */
export function checkHeader(unit: WeightUnit): [string, string, string] {
  return [PB_COPY.lift, `${PB_COPY.sixReps} (${unit})`, `${PB_COPY.oneRmEst} (${unit})`];
}

/** Check your lifts rows: Lift · 6 reps · 1RM est. `unitOf`: the lift's kit unit; `header`: the unit the header names. */
export function checkRows(lifts: readonly PbLiftStart[], nameOf: (k: string) => string, perHand: (k: string) => boolean, unitOf: (k: string) => WeightUnit | null = () => null, header: WeightUnit | null = null): PbCheckRow[] {
  return lifts.map((l) => {
    const u = unitOf(l.key);
    const own = u !== null && header !== null && u !== header ? u : null;
    return { key: l.key, name: nameOf(l.key), six: kgText(l.six, perHand(l.key), own), oneRm: kgText(l.oneRm, perHand(l.key), own), est: l.estimate, open: l.open };
  });
}

/** `What to expect`: header `kg × 6 · Now · Week 6 (est.)`, then each lift's now and end loads. */
export function expectTable(
  expect: { reps: number; rows: readonly { key: string; now: number | null; end: number | null; perHand: boolean }[] },
  weeks: number,
  nameOf: (k: string) => string,
  unitOf: (k: string) => WeightUnit | null,
  preferred: WeightUnit,
): { head: [string, string, string]; rows: { key: string; cells: [string, string, string] }[] } {
  const unit = pbTableUnit(expect.rows.map((r) => unitOf(r.key)), preferred);
  return {
    head: [`${unit} × ${String(expect.reps)}`, 'Now', `Week ${String(weeks)} (${PB_COPY.est})`],
    rows: expect.rows.map((r) => {
      const u = unitOf(r.key);
      const own = u !== null && u !== unit ? u : null;
      return { key: r.key, cells: [nameOf(r.key), kgText(r.now, r.perHand, own), kgText(r.end, r.perHand, own)] };
    }),
  };
}

/** The lift sheet's line: `Last set: 120 × 5 · 3 Aug`, `Estimated from …`, `You entered`, `No history`. */
export function liftFromLine(l: PbLiftStart, nameOf: (k: string) => string, dateText: (utc: string) => string): string {
  const f = l.from;
  if (f === null) return 'No history. Enter a recent set.';
  if (f.kind === 'entered') return 'You entered';
  if (f.kind === 'similar') return `Estimated from ${nameOf(f.fromKey)} ${fmt(f.value)} × ${String(f.reps)}`;
  return `Last set: ${fmt(f.value)} × ${String(f.reps)} · ${dateText(f.atUtc)}`;
}

export function balanceRows(lifts: readonly PbLiftStart[], nameOf: (k: string) => string): { key: string; name: string; word: PbBalanceWord; warn: boolean }[] {
  return pbStrengthBalance(lifts).map((b) => ({ key: b.key, name: nameOf(b.key), word: b.word, warn: b.word === 'Below' }));
}

/** Specific targets offered: those this gym has an exercise for. */
export function targetChoices(usable: (key: string) => boolean): PlanTarget[] {
  const has = (t: PlanTarget): boolean => {
    if (t === 'Obliques') return usable(PB_CORE.woodchop);
    const own = (PB_OWN as readonly string[]).includes(t) ? PB_EX[t as (typeof PB_OWN)[number]] : null;
    if (own !== null) return own.some((x) => usable(x.key));
    const m = PB_TAG_OF[t];
    if (m === undefined || m === 'Core') return false;
    return PB_EX[m].some((x) => (x.tags ?? []).includes(t) && usable(x.key));
  };
  return Object.values(PB_TARGETS).flat().filter(has);
}

/** Any preferences questions shown (Hips only with a legs priority or a hips target), by group. */
export function prefQuestions(a: PlanBuilderAnswers): { group: string; questions: PbPrefQuestion[] }[] {
  const hips = a.priorities.includes('Legs') || a.specific.some((t) => t === 'Glutes' || t === 'Adductors' || t === 'Abductors');
  const qs = PB_PREF_QUESTIONS.filter((q) => q.hips !== true || hips);
  return (['Chest', 'Legs', 'Back', 'Shoulders'] as const).map((g) => ({ group: g, questions: qs.filter((q) => q.group === g) })).filter((x) => x.questions.length > 0);
}

/** Whether a preference answer is the Other pick, and its name. */
export function otherOf(a: PlanBuilderAnswers, qId: string): string | null {
  const x = a.prefs[qId];
  return typeof x === 'object' ? x.other : null;
}


/** `Others I like ＋ Add`: every exercise the engine picks from, by muscle, that this gym has. */
export function likeGroups(usable: (key: string) => boolean): { muscle: string; keys: string[] }[] {
  return Object.entries(PB_EX)
    .map(([muscle, list]) => ({ muscle, keys: list.map((x) => x.key).filter(usable) }))
    .filter((g) => g.keys.length > 0);
}

/**
 * (Ben, 23 Oct) The page the plan builder opens on: a new plan (`Set up a plan`, `Start next block`) always at its
 * first step (Check your lifts when needed, else Gym goals), never on Your plan; only `Edit plan` opens on Your plan.
 */
export function pbFirstPage(s: { opensOn: 'start' | 'plan'; needsCheck: boolean }): 'check' | 'goals' | 'plan' {
  if (s.opensOn === 'plan') return 'plan';
  return s.needsCheck ? 'check' : 'goals';
}

/** (Ben, 15 Dec) The coach draft's Why? sheet: a short label per section, grouping its (now multi-sentence) reasons. */
export const COACH_DRAFT_SECTION_LABEL: Readonly<Record<'split' | 'mainLifts' | 'setScheme', string>> = {
  split: 'Split',
  mainLifts: 'Main lifts',
  setScheme: 'Sets and reps',
};

export type CoachDraftReason = { section: 'split' | 'mainLifts' | 'setScheme'; line: string };
export type CoachDraftReasonGroup = { section: 'split' | 'mainLifts' | 'setScheme'; lines: string[] };

/**
 * (15 Dec) The coach draft's reasons, grouped under their section label — shared by every place that shows them
 * (the live-draft sheet inline, Library › Plan's persisted `Why this plan?`), so the grouping logic is written once.
 */
export function groupCoachDraftReasons(reasons: readonly CoachDraftReason[]): CoachDraftReasonGroup[] {
  const bySection: CoachDraftReasonGroup[] = [];
  for (const r of reasons) {
    const g = bySection.find((x) => x.section === r.section);
    if (g === undefined) bySection.push({ section: r.section, lines: [r.line] });
    else g.lines.push(r.line);
  }
  return bySection;
}
