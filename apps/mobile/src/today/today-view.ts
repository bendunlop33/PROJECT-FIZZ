import type { BuilderCoachReach } from '@fizz/coach';
import { daysBetween, BEHIND_COPY, BEHIND_LONGER_COPY, behindOfferShown, clampMinutes, type FeedDayGroup, type FeedRecordEntry, localDateOf, prPillText, stepTodayMinutes, toMs, toggleTodayAbs, TODAY_PICK_COPY, TODAY_V2_COPY, weekdayIndexOfDate, withTodayControl, type FeedItem, type PlannedLinkChoice, type PlannedLinkState, planDayColourKey, type TodayControls, type TodayDay, type TodayMain, type WeekTile, type WeekTileMark } from '@fizz/domain';

/**
 * Today (v2)'s screen rules (workout-builder-v3 §2.0, prototypes/today-v2.html), pure so they are tested
 * without a renderer: the day control's segments and their VoiceOver labels, the card's selection
 * reducer (the five controls, Mix it up, the breakdown), the title, and whether a route exists yet.
 * The workout itself always comes from `todaySession.card` (the screen never computes it).
 */

const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/** `Tuesday`: the day title (§2.0.2 region 1). */
export function todayTitle(utc: string, tz: string): string {
  return LONG[weekdayIndexOfDate(localDateOf(toMs(utc), tz))] ?? '';
}

/** Plan days shown as segments; more go in `⋯` (§2.0.2, Proposal). */
export const MAX_DAY_SEGMENTS = 4;

export interface TodaySegment {
  key: string;
  label: string;
  next: boolean;
  selected: boolean;
  /** `⋯` (Other sessions, and any plan day past the fourth). */
  more: boolean;
  accessibilityLabel: string;
}

/**
 * The day control: the plan's first four days in plan order (`NEXT` under the next one), then `⋯`, which
 * shows the picked name when an Other session (or a fifth day) is on the card. VoiceOver: a tab
 * `Chest, next, 1 of 5`. Paused: no day is next.
 */
export function todaySegments(input: { days: readonly TodayDay[]; others: readonly TodayDay[]; nextKey: string | null; selectedKey: string | null; paused: boolean }): { segments: TodaySegment[]; overflow: TodayDay[] } {
  const shown = input.days.slice(0, MAX_DAY_SEGMENTS);
  const overflow = input.days.slice(MAX_DAY_SEGMENTS);
  const total = shown.length + 1;
  const segments: TodaySegment[] = shown.map((d, i) => {
    const next = !input.paused && d.key === input.nextKey;
    const selected = d.key === input.selectedKey;
    return { key: d.key, label: d.name, next, selected, more: false, accessibilityLabel: [d.name, next ? 'next' : null, `${String(i + 1)} of ${String(total)}`].filter((x): x is string => x !== null).join(', ') };
  });
  const picked = [...overflow, ...input.others].find((d) => d.key === input.selectedKey) ?? null;
  segments.push({
    key: 'more',
    label: picked?.name ?? TODAY_V2_COPY.other,
    next: picked !== null && !input.paused && picked.key === input.nextKey,
    selected: picked !== null,
    more: true,
    accessibilityLabel: picked === null ? `${TODAY_V2_COPY.otherLabel}, ${String(total)} of ${String(total)}` : `${picked.name}, ${TODAY_V2_COPY.otherLabel}, ${String(total)} of ${String(total)}`,
  });
  return { segments, overflow };
}

// ---------------------------------------------------------------------------
// The card's selection

export interface TodayCardState {
  dayKey: string;
  controls: TodayControls;
  /** Session breakdown open. */
  open: boolean;
  /** `Why?` open. */
  why: boolean;
}

export type TodayCardAction =
  | { kind: 'day'; dayKey: string; initial: TodayControls }
  | { kind: 'main_lift'; exerciseId: string | null }
  | { kind: 'accessories'; value: 'focused' | 'varied' }
  | { kind: 'minutes'; delta: -1 | 1 }
  /** The Time detail's `Undo`: back to the plan's length. */
  | { kind: 'minutes_to'; minutes: number }
  | { kind: 'abs'; planOn: boolean }
  | { kind: 'supersets' }
  | { kind: 'mix' }
  | { kind: 'mix_undo' }
  | { kind: 'breakdown' }
  | { kind: 'why' };

/**
 * Picking a day resets the controls to that day's own (its last-used main lift) and collapses the card
 * (§2.0.2 Day control). Mix it up is today only: `Another` moves to the next pick, `Undo` restores.
 */
export function todayCardReducer(s: TodayCardState, a: TodayCardAction): TodayCardState {
  switch (a.kind) {
    case 'day':
      return { dayKey: a.dayKey, controls: a.initial, open: false, why: false };
    case 'main_lift':
      return { ...s, controls: withTodayControl(s.controls, 'mainLiftExerciseId', a.exerciseId) };
    case 'accessories':
      return { ...s, controls: withTodayControl(s.controls, 'accessories', a.value) };
    case 'minutes':
      return { ...s, controls: withTodayControl(s.controls, 'minutes', stepTodayMinutes(s.controls.minutes, a.delta)) };
    case 'minutes_to':
      return { ...s, controls: withTodayControl(s.controls, 'minutes', clampMinutes(a.minutes)) };
    case 'abs':
      return { ...s, controls: toggleTodayAbs(s.controls, { absPlan: a.planOn }) };
    case 'supersets':
      return { ...s, controls: withTodayControl(s.controls, 'supersets', !s.controls.supersets) };
    case 'mix':
      return { ...s, controls: { ...s.controls, mix: s.controls.mix + 1 } };
    case 'mix_undo':
      return { ...s, controls: { ...s.controls, mix: 0 } };
    case 'breakdown':
      return { ...s, open: !s.open };
    case 'why':
      return { ...s, why: !s.why };
  }
}

/**
 * (D3) On a reload, the card follows a main lift Ben chose on Your workout (Main lift left Today's card): the day's
 * latest draft was written since the last read, is for another of the day's lifts (`initialMain`, which the service
 * only sets to one of them), and isn't the card's. Anything else keeps the card as Ben left it.
 */
export function followLatestDraft(cur: TodayCardState, latest: { mainLiftExerciseId: string | null; atUtc: string } | undefined, seenAtUtc: string | undefined, initialMain: string | null | undefined): TodayCardState {
  if (latest === undefined || latest.atUtc === seenAtUtc || latest.mainLiftExerciseId === cur.controls.mainLiftExerciseId || initialMain !== latest.mainLiftExerciseId) return cur;
  return todayCardReducer(cur, { kind: 'main_lift', exerciseId: latest.mainLiftExerciseId });
}

/**
 * (Ben, 28 Oct) Up next re-checks when history changes (an import committed, a past workout logged, edited or deleted,
 * an Undo of those): a card that was showing Up next's day and that Ben left untouched is redrafted for the new Up next
 * day (its own controls). A day Ben picked, a card whose controls he changed, or a day with a draft he edited (or a
 * coach offer he applied) keeps his choice. Anything else: the card as it is.
 */
export function followUpNext(
  cur: TodayCardState,
  i: {
    /** Up next before this read, and now. */
    prevNextKey: string | null;
    nextKey: string | null;
    /** Ben picked this day himself (the sheet, `Do today`). */
    picked: boolean;
    /** A draft of this day Ben edited, or a coach offer he applied. */
    hasOwnDraft: boolean;
    /** The day's controls as the previous read opened it (null: unknown). */
    initialWas: TodayControls | null;
    initial: Readonly<Record<string, TodayControls>>;
    /**
     * (Ben, 29 Oct) The card's day was moved, swapped or skipped off today by a this-week change (`movedOffToday`):
     * the card follows Up next even with a draft or changed controls (the draft stays with its day). Absent: false.
     */
    movedOff?: boolean;
  },
): TodayCardState {
  if (i.movedOff === true && !i.picked && i.nextKey !== null && i.nextKey !== cur.dayKey) {
    const next = i.initial[i.nextKey];
    return next === undefined ? cur : { dayKey: i.nextKey, controls: next, open: cur.open, why: false };
  }
  if (i.prevNextKey === null || i.nextKey === null || i.nextKey === i.prevNextKey || cur.dayKey !== i.prevNextKey) return cur;
  if (i.picked || i.hasOwnDraft || i.initialWas === null || JSON.stringify(cur.controls) !== JSON.stringify(i.initialWas)) return cur;
  const next = i.initial[i.nextKey];
  return next === undefined ? cur : { dayKey: i.nextKey, controls: next, open: cur.open, why: false };
}

/**
 * (Ben, 29 Oct: "it stays up on the calendar on today and also moves to new day") A this-week change took the card's
 * day `key` away from today: since the read before (the same day), it is newly dated later this week (Move…, `Do today
 * instead`'s swap) or newly skipped. Pure.
 */
export function movedOffToday(
  key: string,
  before: { localDate: string; plannedOn: Readonly<Record<string, string>>; skippedOn: Readonly<Record<string, string | null>> } | null,
  now: { localDate: string; plannedOn: Readonly<Record<string, string>>; skippedOn: Readonly<Record<string, string | null>> },
): boolean {
  if (before === null || before.localDate !== now.localDate) return false;
  if (key in now.skippedOn) return !(key in before.skippedOn);
  const was = before.plannedOn[key];
  const is = now.plannedOn[key];
  return is !== undefined && is > now.localDate && was !== is;
}

/** Each plan day's date this week (Set days), as the week read it. */
export function plannedOnOf(s: { week: { planned: readonly { key: string; localDate: string }[] } }): Record<string, string> {
  return Object.fromEntries(s.week.planned.map((d) => [d.key, d.localDate]));
}

/** A day has a draft Ben edited, or a coach offer he applied (`edited` / `nudged` are keyed `dayKey|mainLift`). */
export function hasOwnDraftFor(dayKey: string, s: { edited: Readonly<Record<string, unknown>>; nudged: Readonly<Record<string, unknown>> }): boolean {
  const mine = (k: string) => k.startsWith(`${dayKey}|`);
  return Object.keys(s.edited).some(mine) || Object.keys(s.nudged).some(mine);
}

/** The card's one button for VoiceOver: `Chest, Bench, details, collapsed`. */
export function breakdownLabel(title: string, mainLift: string | null, open: boolean): string {
  return [title, mainLift, 'details', open ? 'expanded' : 'collapsed'].filter((x): x is string => x !== null && x !== '').join(', ');
}

/** `5 minutes less` / `5 minutes more`, and the value read out as `60 minutes`. */
export const TIME_LABELS = { less: '5 minutes less', more: '5 minutes more', value: (m: number) => `Time, ${String(m)} minutes` } as const;

export const TODAY_SCREEN_COPY = {
  /** The coach's offer couldn't be applied (not out of date: the write failed). */
  offerFailed: 'Not applied',
  started: 'A workout is already in progress.',
  noGym: 'Couldn’t set up a gym. Try again.',
  notStarted: (m: string) => `Couldn’t start the workout: ${m}. Try again.`,
  speak: 'Speak to the coach',
  coach: 'Ask the coach',
  activity: 'Add an activity',
  addActivity: '＋ Activity',
  daySheetEmpty: 'Nothing logged',
  /** Today's session couldn't be read: said, never shown as `No plan`. */
  sessionFailed: 'Couldn’t load',
  /** No plan in use: the old Today's Up next (split, rotation) still offered (review today-fix-21oct B1). */
  upNext: 'Up next',
  upNextLabel: (title: string) => `Start ${title}, up next`,
  /** (Redesign v3 §A2) The Health line's long-press sheet. */
  showOnToday: 'Show on Today',
  done: 'Done',
  /** (Redesign v3 §A5) The coach's offer sheet: `1 change for today`. */
  changesForToday: (n: number) => `${String(n)} ${n === 1 ? 'change' : 'changes'} for today`,
} as const;

/** What Today's session area offers in each state of its read (review today-fix-21oct B1, S2, S3). */
export interface TodayActions {
  /** The gym chip on the `Today's session` row: shown while it loads and after a failed read too. */
  gymRow: boolean;
  /** `Couldn't load · Try again`. */
  failed: boolean;
  /** The resolver's Up next with Start (No plan only). */
  upNext: boolean;
  /** `Build your own`: primary when nothing else is the main action. */
  buildYourOwn: 'primary' | 'secondary' | null;
  /**
   * (Ben, 26 Oct) `Empty workout` as a visible one-tap action in every state of a read (with a plan, no plan, paused,
   * nothing up next, done today) and after a failed read; hidden while loading (no button moving under a finger) and
   * while a workout is open (Resume takes over). It stays in `⋯` too.
   */
  emptyWorkout: boolean;
  /** Where it sits: under the card's Start when a card shows, else its own row in the session area. */
  emptyOnCard: boolean;
}

/**
 * Pure: the session area's actions. A failed read never removes the ways to start a workout (Build your own,
 * Empty workout); No plan with an Up next makes that the main action and Build your own secondary.
 */
export function todayActions(input: { openWorkout: boolean; read: 'loading' | 'failed' | 'ready'; noPlan: boolean; cardShown: boolean; upNext: boolean }): TodayActions {
  if (input.openWorkout) return { gymRow: false, failed: false, upNext: false, buildYourOwn: null, emptyWorkout: false, emptyOnCard: false };
  if (input.read === 'loading') return { gymRow: true, failed: false, upNext: false, buildYourOwn: null, emptyWorkout: false, emptyOnCard: false };
  if (input.read === 'failed') return { gymRow: true, failed: true, upNext: false, buildYourOwn: 'primary', emptyWorkout: true, emptyOnCard: false };
  const noPlanList = input.noPlan && !input.cardShown;
  const upNext = noPlanList && input.upNext;
  return { gymRow: true, failed: false, upNext, buildYourOwn: noPlanList && !upNext ? 'primary' : 'secondary', emptyWorkout: true, emptyOnCard: input.cardShown };
}

/**
 * How often Today's clock ticks (app review 26 Oct, finding 8): only while a clock is on screen. The Resume
 * hero's rest countdown needs a second-by-second tick; its `started 18:02` only changes its date at midnight, so a
 * minute is enough. With no workout open nothing on Today moves with time, so there is no tick at all (`null`)
 * and the page isn't redrawn every second.
 */
export function todayTickMs(main: TodayMain | null): number | null {
  if (main === null || main.kind !== 'resume') return null;
  return main.status.kind === 'resting' ? 1000 : 60_000;
}

/**
 * (Ben, 26 Oct; app review finding 14) Today's text at large sizes. The day row's segments share a fixed width, so
 * from xxxLarge (RN font scale ≈ 1.35) the row becomes the one-line `Day  Chest ›` control (the list sheet), not at
 * AX1 as before, when `Shoulders` and `Full body` were already cut. Below that, a label shrinks to fit (never `…`)
 * and grows with Dynamic Type only so far.
 */
export const DAY_LIST_FONT_SCALE = 1.3;

export const TODAY_TEXT_FIT = {
  segmentLabel: { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7, maxFontSizeMultiplier: 1.3 },
  segmentNext: { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8, maxFontSizeMultiplier: 1.3 },
  weekLabel: { adjustsFontSizeToFit: true, minimumFontScale: 0.85 },
} as const;

export function dayRowAsList(fontScale: number): boolean {
  return fontScale >= DAY_LIST_FONT_SCALE;
}

/**
 * The header's `· Week 6 of 6 · Deload` sits beside the day name only when there's room: on a 375 pt phone at the
 * default sizes. On a narrower screen (320 pt) or from xLarge text it goes on its own line under the name, so
 * neither it, the name nor the coach bar is cut.
 */
export function todayWeekStacked(widthPt: number, fontScale: number): boolean {
  return widthPt < 375 || fontScale >= 1.1;
}

// ---------------------------------------------------------------------------
// Redesign v3 (Ben, 27 Oct): option C card rows, the day sheet, Recent, the section label

/** What the next workout is: `Up next` on the plan's next day, `Today` when Ben picked another. VoiceOver reads it before the name. */
export function todayCardLabel(selectedKey: string | null, nextKey: string | null): string {
  return selectedKey !== null && nextKey !== null && selectedKey !== nextKey ? TODAY_PICK_COPY.today : TODAY_PICK_COPY.upNext;
}

export interface LabelValueRow {
  label: string;
  value: string;
}

/** (build-22dec S1) The line over the next workout: `~45 min, Main Gym`. The time is the live estimate, so it carries a `~` (rule 6). */
export function todayCardMeta(v: { minutes: number; time: { minutes: number } | null }, gymName: string): { text: string; accessibilityLabel: string } {
  const minutes = TODAY_V2_COPY.minutesValue(v.time?.minutes ?? v.minutes);
  return { text: `~${minutes}, ${gymName}`, accessibilityLabel: `${TODAY_PICK_COPY.gym}, ${gymName}. ${TODAY_PICK_COPY.estTime}, ${minutes}` };
}

export interface TodayPreviewRow {
  key: string;
  name: string;
  /** `3 × 6–8, 107.5`; no target known: `3 × 6–8`. */
  value: string;
  held: boolean;
  accessibilityLabel: string;
}

/** (build-22dec S1) The next workout at a glance: its first exercises, and how many more there are. */
export function todayPreview(list: readonly { key: string; name: string; sets: string; target: string; held: boolean; accessibilityLabel: string }[], max = 3): { rows: TodayPreviewRow[]; more: number } {
  const rows = list.slice(0, max).map((r) => ({ key: r.key, name: r.name, value: r.target === '' || r.target === '—' ? r.sets : `${r.sets}, ${r.target}`, held: r.held, accessibilityLabel: r.accessibilityLabel }));
  return { rows, more: Math.max(0, list.length - rows.length) };
}

/** The day on a Recent row: `Today`, `Yesterday`, `Tue` within the last week, else the feed's own `Sat 13 Dec`. */
export function recentWhen(localDate: string, today: string, when: string): string {
  const days = daysBetween(localDate, today);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return days > 1 && days < 7 ? (SHORT_DAYS[weekdayIndexOfDate(localDate)] ?? when) : when;
}

/** The done card's rows (`Time 47 min`, `New best 1`); a date-only workout has no time; no bests: no row. */
export function doneCardRows(activeMs: number | null, newBests: number): LabelValueRow[] {
  return [
    ...(activeMs === null ? [] : [{ label: TODAY_PICK_COPY.time, value: TODAY_V2_COPY.minutesValue(Math.max(1, Math.round(activeMs / 60_000))) }]),
    ...(newBests > 0 ? [{ label: TODAY_PICK_COPY.newBest, value: String(newBests) }] : []),
  ];
}

const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** `27 October`: the header's date line under the day name (Ben, 27 Oct). */
export function todayDateLine(utc: string, tz: string): string {
  const d = localDateOf(toMs(utc), tz);
  return `${String(Number(d.slice(8, 10)))} ${LONG_MONTHS[Number(d.slice(5, 7)) - 1] ?? ''}`;
}

/** `Mon 26 Oct`: a day sheet's title. */
export function daySheetTitle(date: string): string {
  return `${SHORT_DAYS[weekdayIndexOfDate(date)] ?? ''} ${String(Number(date.slice(8, 10)))} ${MONTHS[Number(date.slice(5, 7)) - 1] ?? ''}`;
}

export type DaySheetOpen = { kind: 'summary'; sessionId: string } | { kind: 'activity'; activityId: string } | { kind: 'plan_day'; dayName: string } | null;

export interface DaySheetRow {
  key: string;
  mark: WeekTileMark;
  title: string;
  /** Imported from Apple Health: a small `♥` after the name (Ben, 27 Oct); VoiceOver says `from Apple Health`. */
  health: boolean;
  detail: string | null;
  open: DaySheetOpen;
  accessibilityLabel: string;
}

/**
 * A tapped tile's rows (Ben, 27 Oct): a done workout (`54 min · 17 sets`, opens its Summary), an activity (`5.2 km ·
 * 28 min`, opens it), a planned day (`Legs · planned`, `Back squat · 5 exercises · 45 min`, opens the plan day). The
 * values are History's (`feed`) and the plan day's card (`plannedDetail`); nothing invented. A tile with nothing on it
 * has no sheet (`[]`).
 */
export function daySheetRows(tile: Pick<WeekTile, 'items' | 'marks'> & { past?: boolean }, feed: readonly FeedItem[], plannedDetail: (dayName: string) => string | null): DaySheetRow[] {
  return tile.items.map((it, i) => {
    const mark = tile.marks[i] ?? { shape: 'ring', colour: 'neutral', planned: true };
    switch (it.kind) {
      case 'workout': {
        const f = feed.find((x) => x.kind === 'workout' && x.sessionId === it.sessionId);
        return { key: `w:${it.sessionId}`, mark, title: f?.title ?? it.text, health: false, detail: f?.value ?? null, open: { kind: 'summary', sessionId: it.sessionId }, accessibilityLabel: [f?.title ?? it.text, 'done', f?.value ?? null].filter((x): x is string => x !== null).join(', ') };
      }
      case 'activity': {
        const f = feed.find((x) => x.kind === 'activity' && x.activityId === it.activityId);
        const title = f?.title ?? it.text;
        // (Ben, 2 Nov: "otherwise its just missed") A planned one whose day has passed with no run linked or matched.
        const detail = it.planned ? (tile.past === true ? 'missed' : 'planned') : (f?.value ?? null);
        const health = f?.kind === 'activity' && f.fromHealth !== undefined;
        return { key: `a:${it.activityId}`, mark, title, health, detail, open: { kind: 'activity', activityId: it.activityId }, accessibilityLabel: [title, health ? 'from Apple Health' : null, detail].filter((x): x is string => x !== null).join(', ') };
      }
      case 'plan_day':
      case 'today': {
        const title = `${it.text} · ${it.kind === 'today' ? 'today' : 'planned'}`;
        const detail = plannedDetail(it.text);
        return { key: `p:${it.text}:${String(i)}`, mark, title, health: false, detail, open: { kind: 'plan_day', dayName: it.text }, accessibilityLabel: [title, detail].filter((x): x is string => x !== null).join(', ') };
      }
      case 'rest':
        return { key: `r:${String(i)}`, mark, title: it.text, health: false, detail: null, open: null, accessibilityLabel: it.text };
      case 'missed':
        // (Ben, 8 Nov) A plan day that doesn't fit this week: `Pull A · missed`, opening the plan day.
        return { key: `m:${it.text}:${String(i)}`, mark, title: `${it.text} · missed`, health: false, detail: null, open: { kind: 'plan_day', dayName: it.text }, accessibilityLabel: `${it.text}, missed` };
    }
  });
}

/**
 * (Ben, 29 Oct: "These two strength sessions should be linkable? Why no option to pair workouts together") A day sheet
 * row with its pairing: a Health strength workout not paired yet gets `Pair` (one workout that day: one tap; several: a
 * choice of the day's workouts by title and time); a paired workout reads as one row, the app's values with Health's
 * after (`59 min · 22 sets · avg 128 bpm`), its source small (`Garmin`), and `Unpair`. Pure.
 */
export interface PairedDaySheetRow extends DaySheetRow {
  /** The source of a paired workout's Health facts (`Garmin`), shown small; null: not paired. */
  source: string | null;
  /** (Ben, 31 Oct) `Paired with Garmin`, shown small under a paired workout (with `Unpair`); null: not paired. */
  note: string | null;
  /** `same`: (Ben, 31 Oct) a paired workout this one may be a second recording of (`Same workout` joins that link). */
  pair: { healthUuid: string; choices: { sessionId: string; label: string; same?: { linkUuid: string; linkVersion: number } }[] } | null;
  unpair: { healthUuid: string; linkVersion: number } | null;
  /**
   * (Ben, 2 Nov) Ben's planned activity with nothing paired: `Link` with the day's Health workouts of its kind (one:
   * one tap; several: he picks). Null: none to offer.
   */
  runLink?: { activityId: string; version: number; choices: readonly PlannedLinkChoice[] } | null;
  /** (Ben, 2 Nov) His planned activity he linked: `Unlink`. */
  runUnlink?: { activityId: string; version: number; healthUuid: string } | null;
}

export function pairedDaySheetRows(
  rows: readonly DaySheetRow[],
  pairs: {
    unpaired: Readonly<Record<string, readonly { sessionId: string; time: string | null }[]>>;
    same?: Readonly<Record<string, readonly { sessionId: string; linkUuid: string; linkVersion: number }[]>>;
    paired: Readonly<Record<string, { healthUuid: string; linkVersion: number; facts: string | null; source: string }>>;
  },
  /** (Ben, 2 Nov) Each of Ben's activities' Link / Unlink (`activities.links`). */
  runLinks: Readonly<Record<string, PlannedLinkState>> = {},
): PairedDaySheetRow[] {
  const titleOf = new Map(rows.flatMap((r) => (r.open?.kind === 'summary' ? [[r.open.sessionId, r.title] as const] : [])));
  return rows.flatMap((r): PairedDaySheetRow[] => {
    const o = r.open;
    if (o?.kind === 'activity') {
      const choices = (pairs.unpaired[o.activityId] ?? []).filter((c) => titleOf.has(c.sessionId));
      // A paired Health workout shows on its workout's row only.
      if (Object.values(pairs.paired).some((x) => x.healthUuid === o.activityId)) return [];
      const same = (pairs.same?.[o.activityId] ?? []).filter((c) => titleOf.has(c.sessionId));
      const all = [
        ...choices.map((c) => ({ sessionId: c.sessionId, label: [titleOf.get(c.sessionId) ?? 'Workout', c.time].filter((x): x is string => x !== null).join(' · ') })),
        ...same.map((c) => ({ sessionId: c.sessionId, label: `Same as ${titleOf.get(c.sessionId) ?? 'Workout'}`, same: { linkUuid: c.linkUuid, linkVersion: c.linkVersion } })),
      ];
      const pair = all.length === 0 ? null : { healthUuid: o.activityId, choices: all };
      const rl = runLinks[o.activityId];
      const runLink = rl?.state === 'open' && rl.choices.length > 0 ? { activityId: rl.activityId, version: rl.version, choices: rl.choices } : null;
      const runUnlink = rl?.state === 'linked' ? { activityId: rl.activityId, version: rl.version, healthUuid: rl.healthUuid } : null;
      return [{ ...r, source: null, note: null, pair, unpair: null, runLink, runUnlink }];
    }
    if (o?.kind === 'summary') {
      const p = pairs.paired[o.sessionId];
      if (p === undefined) return [{ ...r, source: null, note: null, pair: null, unpair: null }];
      const detail = [r.detail, p.facts].filter((x): x is string => x !== null && x !== '').join(' · ') || null;
      return [{ ...r, detail, source: p.source, note: `Paired with ${p.source}`, pair: null, unpair: { healthUuid: p.healthUuid, linkVersion: p.linkVersion }, accessibilityLabel: [r.accessibilityLabel, p.facts, `paired with ${p.source}`].filter((x): x is string => x !== null).join(', ') }];
    }
    return [{ ...r, source: null, note: null, pair: null, unpair: null }];
  });
}

/** `Back squat · 5 exercises · 45 min`: a planned day's line from its card. */
export function plannedDayDetail(v: { list: readonly { main: boolean; fullName: string }[]; exerciseCount: number; minutes: number; time: { minutes: number } | null }): string {
  const main = v.list.find((r) => r.main)?.fullName ?? null;
  const n = v.exerciseCount;
  return [main, `${String(n)} ${n === 1 ? 'exercise' : 'exercises'}`, TODAY_V2_COPY.minutesValue(v.time?.minutes ?? v.minutes)].filter((x): x is string => x !== null).join(' · ');
}

/** Today's Recent (Ben, 27 Oct): the things done, newest first, `Push` over `Mon 26 · 54 min · 17 sets`. */
export function todayRecentRows(items: readonly FeedItem[]): { item: FeedItem; mark: WeekTileMark; title: string; health: boolean; line: string; accessibilityLabel: string }[] {
  return items
    .filter((it): it is Extract<FeedItem, { kind: 'workout' | 'activity' }> => it.kind === 'workout' || it.kind === 'activity')
    .map((it) => {
      const day = it.when.split(' ').slice(0, 2).join(' ');
      // (Ben, 27 Oct) The week tiles' marker leads every row: a session dot in its plan day's colour, a ring for an activity.
      const mark: WeekTileMark = it.kind === 'workout' ? { shape: 'dot', colour: planDayColourKey(it.title), planned: false } : { shape: 'ring', colour: 'activity', planned: false };
      const health = it.kind === 'activity' && it.fromHealth !== undefined;
      return { item: it, mark, title: it.title, health, line: [day, it.value].filter((x) => x !== '').join(' · '), accessibilityLabel: health ? `${it.accessibilityLabel}, from Apple Health` : it.accessibilityLabel };
    });
}

// ---------------------------------------------------------------------------
// Today's Recent redesign (date groups, PR pills, a softer review row; reuses History's `groupFeedByDay`)

export interface TodayRecentRowEntry {
  kind: 'row';
  item: Extract<FeedItem, { kind: 'workout' } | { kind: 'activity' }>;
  mark: WeekTileMark;
  title: string;
  health: boolean;
  /** Just the value (`54 min · 17 sets`): the date already leads the day group, never repeated on the row. */
  line: string;
  accessibilityLabel: string;
  /** PRs from this workout, each its own pill (never collapsed into a count); empty: none, or an activity row. */
  prs: readonly { exerciseId: string; text: string; accessibilityLabel: string }[];
}

export interface TodayRecentReviewEntry {
  kind: 'review';
  item: Extract<FeedItem, { kind: 'review' }>;
  title: string;
  value: string;
  accessibilityLabel: string;
}

export type TodayRecentEntry = TodayRecentRowEntry | TodayRecentReviewEntry;

export interface TodayRecentDay {
  localDate: string;
  /** `Sat 25 Dec`. */
  when: string;
  entries: readonly TodayRecentEntry[];
}

/**
 * (progress-visuals-7dec §8, Today's Recent redesign) Each day's rows and reviews, from the same merged feed History
 * reads (`groupFeedByDay`): a PR pill joins its workout's row (from the existing `record` card's claims, no new
 * detection); a review is its own, softer row between date groups. Pure; the screen wires `onPress` per entry.
 */
export function todayRecentDays(days: readonly FeedDayGroup[]): TodayRecentDay[] {
  return days.map((d) => {
    const prsBySession = new Map<string, readonly FeedRecordEntry[]>();
    for (const it of d.items) if (it.kind === 'record') prsBySession.set(it.sessionId, it.records);
    const entries: TodayRecentEntry[] = [];
    for (const it of d.items) {
      if (it.kind === 'record') continue;
      if (it.kind === 'review') {
        entries.push({ kind: 'review', item: it, title: it.title, value: it.value, accessibilityLabel: it.accessibilityLabel });
        continue;
      }
      const mark: WeekTileMark = it.kind === 'workout' ? { shape: 'dot', colour: planDayColourKey(it.title), planned: false } : { shape: 'ring', colour: 'activity', planned: false };
      const health = it.kind === 'activity' && it.fromHealth !== undefined;
      const prs = it.kind === 'workout' ? (prsBySession.get(it.sessionId) ?? []).map((r) => ({ exerciseId: r.exerciseId, text: prPillText(r), accessibilityLabel: r.accessibilityLabel })) : [];
      entries.push({ kind: 'row', item: it, mark, title: it.title, health, line: it.value, accessibilityLabel: health ? `${it.accessibilityLabel}, from Apple Health` : it.accessibilityLabel, prs });
    }
    return { localDate: d.localDate, when: d.when, entries };
  });
}

// ---------------------------------------------------------------------------
// Behind this week (Ben, 8 Nov: MS1–MS9)

/** The behind facts Today's row reads (`TodayBehind`). */
export interface BehindRowInput {
  k: number;
  line: string;
  gate: { lighterWeek: boolean; paused: boolean; trainedOrOpenToday: boolean; pickedToday: boolean; ill: boolean; gapDays: number | null };
  builtIn: { dayKey: string; name: string; sets: number } | null;
}

/**
 * Today's `2 days behind · Adjust today?` (MS2, MS6): shown when behind and nothing excludes it; `Adjust today?` when
 * the coach can build or the built-in rule has a day other than the card's (else the status only). `picked`: Ben
 * picked the card's day on this visit. `dismissedOn`: this phone's Skip or ✕ date. Pure.
 */
export function behindRowView(b: BehindRowInput | null, o: { today: string; dismissedOn: string | null; picked: boolean; coach: boolean; /** (21 Nov) A longer choice exists. */ longer?: boolean; /** (Ben, 7 Dec) The missed days' names from the week tiles (`missedDayNames`). */ missed?: readonly string[] }): { text: string; /** `Lower B missed`; null: no tile is marked missed (Any days plans have none). */ missed: string | null; adjust: string | null; accessibilityLabel: string } | null {
  if (b === null || !behindOfferShown(b, { ...b.gate, pickedToday: b.gate.pickedToday || o.picked, today: o.today, dismissedOn: o.dismissedOn })) return null;
  const adjust = o.coach || b.builtIn !== null || o.longer === true ? BEHIND_COPY.adjust : null;
  const names = o.missed ?? [];
  const missed = names.length === 0 ? null : `${names.join(', ')} missed`;
  const said = missed === null ? b.line : `${b.line}, ${missed}`;
  return { text: b.line, missed, adjust, accessibilityLabel: adjust === null ? said : `${said}. ${adjust}` };
}

/**
 * (Ben, 7 Dec, Today A) The names of the days the week tiles mark missed, in week order: the tile's own name, not
 * `behind.builtIn` (that is the day the built-in offer builds: MS4's top-scored not-done day, which can be a day that
 * is not missed, and is null when it is the card's day). Pure.
 */
export function missedDayNames(tiles: readonly Pick<WeekTile, 'items'>[]): string[] {
  const out: string[] = [];
  for (const t of tiles) for (const it of t.items) if (it.kind === 'missed' && !out.includes(it.text)) out.push(it.text);
  return out;
}

/**
 * (Ben, 7 Dec, Today A) The dock's primary: `Start Upper B` when it starts the card's day; the generic label for a rest
 * day's next day, a second session after one is done, and a paused plan (nothing named to start). Pure.
 */
export function startPlanLabel(dayTitle: string | null): string {
  return dayTitle === null || dayTitle === '' ? TODAY_PICK_COPY.startPlan : `Start ${dayTitle}`;
}

/**
 * (Ben, 7 Dec, Today A; rule 1) The header's one-word status: `Offline` or `AI off`; null when the coach is reachable
 * or its status isn't read yet (no flash at launch). Only a label: Start and logging are never gated on it.
 */
export function todayStatusChip(reach: BuilderCoachReach, read: boolean): { word: string; accessibilityLabel: string } | null {
  if (!read || reach === 'ok') return null;
  const word = reach === 'offline' ? TODAY_STATUS_WORD.offline : TODAY_STATUS_WORD.aiOff;
  return { word, accessibilityLabel: word };
}

export const TODAY_STATUS_WORD = { offline: 'Offline', aiOff: 'AI off' } as const;

/** The built-in offer's sheet (MS6): the day whole, `13 sets · ~52 min` (the card's own estimate), `Built-in`. Pure. */
export function behindOfferView(b: BehindRowInput | null, minutes: number | null): { title: string; line: string; label: string } | null {
  if (b?.builtIn == null) return null;
  const sets = `${String(b.builtIn.sets)} sets`;
  return { title: b.builtIn.name, line: minutes === null ? sets : `${sets} · ~${String(minutes)} min`, label: BEHIND_COPY.builtIn };
}

/** (Ben, 21 Nov: MS3 amended) One of the offer's two choices. */
export interface BehindChoiceRow {
  choice: 'usual' | 'longer';
  text: string;
  accessibilityLabel: string;
}

/**
 * (Ben, 21 Nov: MS3 amended) The offer's choices: `Usual · ~60 min` (the top missed day as planned) and `Longer · ~78 min
 * · + incline press, lateral raise` (`behindLonger`'s extras; the full list is in the proposal). With the coach each
 * is a tap that asks it; with none, a built-in proposal (`Built-in`, Apply / Skip). Usual is left out when it would
 * change nothing (no coach, and the top day is today's card already). Null: no longer choice (the single offer). Pure.
 */
export function behindChoicesView(
  b: (BehindRowInput & { scores?: readonly { key: string; name: string }[] }) | null,
  longer: { dayKey: string; usualMinutes: number; minutes: number; extras: readonly { name: string }[] } | null,
  o: { coach: boolean },
): { title: string; label: string | null; rows: BehindChoiceRow[] } | null {
  if (b === null || longer === null) return null;
  const title = b.builtIn?.name ?? b.scores?.find((x) => x.key === longer.dayKey)?.name ?? '';
  const usual = BEHIND_LONGER_COPY.usual(longer.usualMinutes);
  const more = BEHIND_LONGER_COPY.longer(longer.minutes, longer.extras.map((x) => x.name));
  const rows: BehindChoiceRow[] = [];
  if (o.coach || b.builtIn !== null) rows.push({ choice: 'usual', text: usual, accessibilityLabel: usual });
  rows.push({ choice: 'longer', text: more, accessibilityLabel: `Longer, about ${String(longer.minutes)} minutes, adds ${longer.extras.map((x) => x.name).join(', ')}` });
  return { title, label: o.coach ? null : BEHIND_COPY.builtIn, rows };
}
