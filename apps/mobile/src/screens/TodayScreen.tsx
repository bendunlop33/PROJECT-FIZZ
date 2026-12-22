import { useFocusEffect, useNavigation, useRoute, type NavigationProp, type ParamListBase, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BEHIND_COPY, BEHIND_LONGER_COPY, DEFAULT_TODAY_HEALTH_SHOWS, deriveId, discardCommand, discardConfirmation, formatDuration, groupFeedByDay, HISTORY_COPY, TODAY_PICK_COPY, TODAY_V2_COPY, todayDayRows, todayRestDay, weekPickRows, toMs, type FeedItem, type ResumeRow, type TodayHealthLine, type TodayControls, type TodayMain, type WeekTile, type WorkoutMapView } from '@fizz/domain';
import type { Activity, Exercise, SessionAggregate } from '@fizz/schemas';
import { markLaunch } from '../diagnostics/launch-timing';
import { activitySavedToast } from '../activity/activity-toast';
import { ActivitySheet, type ActivitySaved } from './activity/ActivitySheet';

import { useStartAlertsAsk } from '../alerts/AlertsAskSheet';
import { useReportSheet } from '../report/ReportSheet';
import { useStartSheet } from '../start/StartSheet';
import { nowMs as clockNow } from '../clock';
import { newUuid } from '../device/runtime';
import { formatShortDate, formatTime, formatWhen } from '../format/dates';
import { openBlockReview, openPlanSetup, openYourPlan } from '../navigation/actions';
import { PB_COPY } from '../plan-builder/plan-builder-view';
import type { TabParams } from '../navigation/types';
import { DeleteToastView } from '../history/DeleteToastView';
import { useDeleteToast } from '../history/useDeleteToast';
import { TODAY_FIGURE_WIDTH, WorkoutFigure } from '../history/WorkoutThumbnail';
import { TODAY_SESSION_COPY, type TodaySelection, type TodaySessionData } from '../services/today-session';
import type { WorkoutReviewLine } from '../reviews/workout-review-service';
import { firstTime, useDataChanged, useDataVersion, useLaunchInfo, useScreenData, useServices } from '../shell/context';
import { loadBanners } from '../shell/system-banners';
import { useInstallStatus } from '../shell/useInstallStatus';
import { listEnterMotion, TIMING, useTheme } from '../theme';
import { MovedByYou } from '../today/MovedByYou';
import { behindChoicesView, behindOfferView, behindRowView, daySheetRows, daySheetTitle, doneCardRows, followLatestDraft, followUpNext, hasOwnDraftFor, missedDayNames, movedOffToday, plannedDayDetail, plannedOnOf, recentWhen, startPlanLabel, todayCardLabel, todayCardReducer, todayDateLine, todayRecentDays, todayStatusChip, todayTickMs, todayTitle, TODAY_SCREEN_COPY, type TodayCardState } from '../today/today-view';
import { plannedFigure } from '../today/planned-figure';
import { applyBehindLonger } from '../today/behind-apply';
import { takePlanDayToast } from '../workout/plan-day-edit';
import { AppText, FadeIn, HeroHeader, Icon, PrimaryButton, RowText, SecondaryButton, StatusLine, TextButton, Toast, type SymbolName } from '../ui';
import { BannerList } from './BannerList';
import { createAfterDismiss } from '../workout/after-dismiss';
import { FinishSheet } from './workout/FinishSheet';
import { DaySheetFlow } from './today/DaySheet';
import { BehindChoiceSheet, BehindRow, BehindSheet, BlockDoneRow, BlockHighlightLine, DoneCard, HealthLine, OfferSheet, PlanActionSheet, PlanActionsList, RecentFeed, RestDayCard, Ruled, ShowOnTodaySheet, StartDock, TodayCard, TodayHeader, TodayPickSheet, TODAY_SPACING, WeekTiles } from './today/TodaySession';
import { useDevicePrefs } from '../device/DevicePrefsContext';
import type { PlanActionRow, PlanActionSheet as PlanActionSheetView, PlanBlockLineParts } from '@fizz/domain';
import { LogPastWorkoutSheet } from './workout/LogPastWorkoutSheet';
import { builderApplyOpId, type BuilderCoachReach } from '@fizz/coach';
import { setTodaySetupDay } from '../builder/coach-ports';
import type { NudgeResult } from '../coach/builder-coach-service';
import { nudgeCardView } from '../coach/builder-coach-view';
import { todayAskParams } from '../coach/sheet-view';
import { CoachAskBar } from '../ui/coach-ask-bar';
import { TimeDetailSheet } from '../ui/time-stepper';
import { createOnDeviceSpeech } from '../voice/on-device-speech';

/**
 * Today (v2) (workout-builder-v3 §2.0 with Ben's 20 Oct additions; prototypes/today-v2.html): `Tuesday`
 * with the gym and a compact `✦ Coach` + mic, the 7-day strip (3 back, 3 ahead: only what Ben did,
 * logged or told the coach), the rare lines (banners, pain check), then Today's session: the
 * day control (the plan's days, or with no plan Profile › Split's; `NEXT`, `⋯` other workouts), the lean
 * session card (rows, Time with its fit note, Why?, one-tap Start and Edit; D3, V5); `Build your own` and
 * `＋ Activity` below. Resume and the stale card replace the session while a workout is open (today.md,
 * unchanged).
 *
 * The card's workout comes from `todaySession` (the builder rules); this screen only lays it out and
 * keeps the selection. Picking a day, chip or control writes nothing; Start commits the card as
 * today's builder draft and starts it from the Start sheet. Supersedes today.md's Up next card,
 * alternatives, Recent and Ask pill (§2.0.9, §7). (Ben, 26 Oct) `Recent` is back under the session: the last 14
 * days of workouts and activities, then `All history ›` (history.md §2).
 */

/** (No plan) The app's Up next: its routine or the last workout's next session (review today-fix-21oct B1). */
type UpNextIntent = { kind: 'routine'; routineId: string } | { kind: 'next'; sourceSessionId: string };
type Nav = NavigationProp<ParamListBase>;

export function TodayScreen() {
  const theme = useTheme();
  // Today is a bare tab screen (no native stack, so no navigation controller): `contentInsetAdjustmentBehavior`
  // never insets it for the status bar, and the header ran under the clock (Ben, 21 Oct). It pads itself, as
  // Library does.
  const insets = useSafeAreaInsets();
  const services = useServices();
  const changed = useDataChanged();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<TabParams, 'Today'>>();
  const install = useInstallStatus();
  const launch = useLaunchInfo();
  const [interrupted, setInterrupted] = useState(() => launch.restoreInterrupted && firstTime('restore-interrupted'));
  // One opId per Start intent, kept until it succeeds: a double tap or retry starts one workout.
  const startOps = useRef(new Map<string, string>());
  const timeBusy = useRef(false);
  const timeWritten = useRef<{ draftId: string; version: number } | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; action?: string; onAction?: () => void } | null>(null);
  const deleted = useDeleteToast();
  const [now, setNow] = useState(clockNow);
  const [finishFor, setFinishFor] = useState<SessionAggregate | null>(null);
  const [finishVisible, setFinishVisible] = useState(false);
  const [afterDismiss] = useState(() => createAfterDismiss());
  const alertsAsk = useStartAlertsAsk();
  const startSheet = useStartSheet();
  const [startAfter] = useState(() => createAfterDismiss());
  // (22 Dec, build-22dec S3) What the coach said after each workout, for Recent.
  const [reviewLines] = useScreenData((s) => s.workoutReview.headlines().catch(() => null));
  const workoutReviews = reviewLines.state === 'ready' ? reviewLines.value : null;
  const [data, reloadScreen] = useScreenData(async (s) => {
    const [gym, view, banners, active] = await Promise.all([s.yourData.currentGym(), s.today.view(), loadBanners(s, install), s.sessions.active()]);
    return { gym, view, banners, active };
  });
  const drawn = data.state !== 'loading';
  useEffect(() => {
    if (drawn) markLaunch('today');
  }, [drawn]);
  // Today's session loads on its own (review S1): Resume, stale and the banners never wait for it, and it isn't read
  // at all while a workout is open (the card is hidden then).
  const workoutOpen = data.state === 'ready' && data.value.active !== null;
  const [session, reloadSession, sessionFailed] = useTodaySessionData(data.state === 'ready' && !workoutOpen);
  // (perf fix, Today's Recent "load more") `load()` only computes the first page of thumbnails; scrolling near the
  // bottom asks the service for the next batch off the same already-read history (no new read). Reset whenever a
  // fresh `session` comes in (a new load's own cache; the service's own `thumbnailCache` still avoids recomputing).
  const [extraThumbnails, setExtraThumbnails] = useState<Readonly<Record<string, WorkoutMapView>>>({});
  // (Ben: cap the whole Recent row list, not just thumbnails, to the last 10 workouts) `load()` only computes the
  // first page of rows (workouts, their PR pills, activities, review rows); scrolling near the bottom pages the
  // next 10 workouts' worth off the same already-read history, same pattern as thumbnails.
  const [extraRecentRows, setExtraRecentRows] = useState<readonly FeedItem[]>([]);
  useEffect(() => {
    setExtraThumbnails({});
    setExtraRecentRows([]);
  }, [session]);
  const recentItems = useMemo(() => (session === null ? [] : [...session.recent, ...extraRecentRows]), [session, extraRecentRows]);
  const recentThumbnails = useMemo(() => (session === null ? {} : { ...session.recentThumbnails, ...extraThumbnails }), [session, extraThumbnails]);
  const loadMoreRecentThumbnails = useCallback(() => {
    if (session === null) return;
    const computed = new Set(Object.keys(session.recentThumbnails).concat(Object.keys(extraThumbnails)));
    const more = services.todaySession.loadMoreRecentThumbnails(session, computed, undefined, extraRecentRows);
    if (Object.keys(more).length > 0) setExtraThumbnails((prev) => ({ ...prev, ...more }));
  }, [session, extraThumbnails, extraRecentRows, services]);
  const loadMoreRecentRows = useCallback(() => {
    if (session === null) return;
    const loadedWorkouts = recentItems.filter((it) => it.kind === 'workout').length;
    const more = services.todaySession.loadMoreRecentRows(session, loadedWorkouts);
    if (more.length > 0) setExtraRecentRows((prev) => [...prev, ...more]);
  }, [session, recentItems, services]);
  const reload = useCallback(() => {
    reloadScreen();
    reloadSession();
  }, [reloadScreen, reloadSession]);
  const [activitySheet, setActivitySheet] = useState<{ activity: Activity | null } | null>(null);
  const [daySheet, setDaySheet] = useState<WeekTile | null>(null);
  // (Redesign v3 option C) `Push ⌄` → Today's workout; `✦ 1 change` → the offer; long-press Health → Show on Today.
  const [pickSheet, setPickSheet] = useState(false);
  const [offerSheet, setOfferSheet] = useState(false);
  // (Ben, 8 Nov: MS6) The built-in `Adjust today?` offer's sheet.
  const [behindSheet, setBehindSheet] = useState(false);
  const [behindBusy, setBehindBusy] = useState(false);
  const [healthSheet, setHealthSheet] = useState(false);
  // Ben picked a day this visit (the sheet, or Your plan's `Do today`): a rest day's card gives way to it.
  const [picked, setPicked] = useState(false);
  const { prefs, update: updatePrefs } = useDevicePrefs();
  const dataVersion = useDataVersion();
  const [pastLog, setPastLog] = useState(false);
  // The Time note's detail (fit-to-time 22 Oct revision): what the fit changed, and Undo back to the plan's length.
  const [timeDetail, setTimeDetail] = useState(false);
  const [listAfter] = useState(() => createAfterDismiss());

  const [selection, setSelection] = useState<TodayCardState | null>(null);
  // The builder coach (§2.0.5, §6.1): its reach for the bar, the card's pre-session nudge, Mix it up picks.
  const [reach, setReach] = useState<BuilderCoachReach>('not_connected');
  // The header chip waits for the first read (no `AI off` flash at launch).
  const [reachRead, setReachRead] = useState(false);
  const [speech] = useState(createOnDeviceSpeech);
  const [nudge, setNudge] = useState<{ key: string; result: NudgeResult } | null>(null);
  const [nudgeBusy, setNudgeBusy] = useState(false);
  const nudgeAsked = useRef<string | null>(null);

  // The card's selection: the plan's next day on open (or as Ben left it while the data reloads). Once today's
  // workout is done, no day is selected until Ben picks one for a second session (§2.0.4 Done today).
  const wasDone = useRef<boolean | null>(null);
  // (D3) When each day's latest draft was last seen: a newer one from Your workout (its Main lift) moves the card to it.
  const seenDraft = useRef<Readonly<Record<string, string>>>({});
  // (Ben, 28 Oct) The read before this one (Up next then, and each day's controls), and the day Ben picked himself.
  const lastRead = useRef<TodaySessionData | null>(null);
  const pickedKey = useRef<string | null>(null);
  // (Ben, 29 Oct) The day the card moved to when a this-week change took its day off today (its Undo follows back).
  const followedKey = useRef<string | null>(null);
  useEffect(() => {
    if (session === null) return;
    const justDone = wasDone.current === false && session.doneToday;
    wasDone.current = session.doneToday;
    const seen = seenDraft.current;
    seenDraft.current = Object.fromEntries(Object.entries(session.latestDraft).map(([k, v]) => [k, v.atUtc]));
    const before = lastRead.current;
    lastRead.current = session;
    setSelection((cur) => {
      if (justDone) return null;
      if (cur !== null && session.initial[cur.dayKey] !== undefined) {
        // (Ben, 28 Oct) History changed Up next: an untouched Up next card follows it; Ben's own choice stays.
        // (Ben, 29 Oct) Moved, swapped or skipped off today: the card (and today's ring) follow, even a day he picked.
        const movedOff = movedOffToday(cur.dayKey, before === null ? null : { localDate: before.localDate, plannedOn: plannedOnOf(before), skippedOn: before.week.skippedOn }, { localDate: session.localDate, plannedOn: plannedOnOf(session), skippedOn: session.week.skippedOn });
        if (movedOff && pickedKey.current === cur.dayKey) pickedKey.current = null;
        const moved = followUpNext(cur, {
          prevNextKey: session.doneToday ? null : (before?.nextKey ?? null),
          nextKey: session.nextKey,
          picked: pickedKey.current === cur.dayKey,
          // A card that followed a this-week change follows its Undo back the same way.
          hasOwnDraft: hasOwnDraftFor(cur.dayKey, session) && followedKey.current !== cur.dayKey,
          initialWas: before?.initial[cur.dayKey] ?? null,
          initial: session.initial,
          movedOff,
        });
        if (moved !== cur) {
          followedKey.current = movedOff || followedKey.current === cur.dayKey ? moved.dayKey : null;
          return moved;
        }
        return followLatestDraft(cur, session.latestDraft[cur.dayKey], seen[cur.dayKey], session.initial[cur.dayKey]?.mainLiftExerciseId);
      }
      const key = session.doneToday ? null : (session.nextKey ?? (session.status === 'no_plan' ? null : (session.days[0]?.key ?? null)));
      const initial = key === null ? undefined : session.initial[key];
      return key === null || initial === undefined ? null : { dayKey: key, controls: initial, open: false, why: false };
    });
  }, [session]);

  const act = (a: Parameters<typeof todayCardReducer>[1]) => {
    setSelection((cur) => (cur === null ? cur : todayCardReducer(cur, a)));
  };
  const pickDay = (key: string) => {
    const initial = session?.initial[key];
    if (initial === undefined) return;
    setPicked(true);
    pickedKey.current = key;
    followedKey.current = null;
    setSelection((cur) => todayCardReducer(cur ?? { dayKey: key, controls: initial, open: false, why: false }, { kind: 'day', dayKey: key, initial }));
  };

  const cardKey = selection === null ? null : `${selection.dayKey}|${selection.controls.mainLiftExerciseId ?? '-'}`;
  // The nudge is for the card as Ben has set it (wiring S1, integrity S2): its offer is dropped once a control moves.
  const nudgeKey = selection === null || cardKey === null ? null : `${cardKey}|${JSON.stringify(selection.controls)}`;
  const coachIn = useMemo(() => ({ nudge: nudge !== null && nudge.key === nudgeKey ? nudge.result : null }), [nudge, nudgeKey]);
  const view = useMemo(() => (session === null || selection === null ? null : services.todaySession.card(session, { dayKey: selection.dayKey, controls: selection.controls }, coachIn)), [services, session, selection, coachIn]);

  // The bar's status word, and Set up words asked here start from the card's day.
  useEffect(() => {
    void services.builderCoach
      .status()
      .catch((): BuilderCoachReach => 'not_connected')
      .then((r) => {
        setReach(r);
        setReachRead(true);
      });
  }, [services, session]);
  const cardDayId = view === null || session === null ? null : ([...session.days, ...session.others].find((d) => d.key === view.dayKey)?.splitDayId ?? null);
  useEffect(() => {
    setTodaySetupDay(cardDayId);
  }, [cardDayId]);

  // The pre-session nudge (§6.1): once per day and plan day, on the plan's next day as it opens. Silent unless a clear
  // real signal; never applied without Apply (rule 3). The card's draft is saved first (the coach reviews that draft).
  useEffect(() => {
    // Only with the coach reachable: offline the card already says `Not reviewed · Offline`, and nothing is written.
    if (reach !== 'ok' || session === null || selection === null || session.doneToday || session.nextKey === null || selection.dayKey !== session.nextKey || nudgeKey === null) return;
    const key = `${session.localDate}|${nudgeKey}|${session.gymId ?? '-'}`;
    if (nudgeAsked.current === key) return;
    nudgeAsked.current = key;
    let alive = true;
    // The controls on the card now: the offer is made on (and Apply writes) the workout Ben sees. The day's coach
    // line is stored once, so a control change asks code for a fresh offer, not the model again.
    void services.todaySession.review(session, { dayKey: selection.dayKey, controls: selection.controls }, `nudge:${deriveId(key)}`).then((r) => {
      if (alive && r !== null) setNudge({ key: nudgeKey, result: r });
    });
    return () => {
      alive = false;
    };
  }, [services, session, selection, nudgeKey, reach]);

  /**
   * (Ben, 29 Oct: "The mic listens but doesn't do anything") Words from Today's bar open the coach sheet at once, sent
   * as his message: the turn shows running there, and a failure is the sheet's own line. Nothing waits on a model call
   * before the sheet opens. The coach owns pain (rule 9) and every change from there (ADR 0039).
   */
  function askToday(words: string, spoken: boolean) {
    const params = todayAskParams(words, spoken, newUuid());
    if (params === null) navigation.navigate('Coach', { entry: { kind: 'today' }, focus: true });
    else navigation.navigate('Coach', params);
  }

  /** The nudge's offer: Apply writes it to the card's draft (Undo puts it back); Skip leaves it. Both quiet the card today. */
  async function onOffer(apply: boolean) {
    const n = nudge;
    if (n === null || session === null || n.result.kind !== 'line' || n.result.offer === null || nudgeBusy) return;
    const offer = n.result.offer;
    setNudgeBusy(true);
    try {
      if (!apply) {
        await services.builderCoach.skipNudge({ localDate: session.localDate, opId: newUuid() });
        setNudge({ key: n.key, result: { kind: 'settled', line: n.result.line, outcome: 'skipped' } });
        return;
      }
      const r = await services.builderCoach.applyNudge({ offer, localDate: session.localDate, opId: newUuid() });
      if (r.kind !== 'applied') {
        setToast({ text: r.kind === 'out_of_date' ? r.line : TODAY_SCREEN_COPY.offerFailed });
        return;
      }
      setNudge({ key: n.key, result: { kind: 'settled', line: n.result.line, outcome: 'applied' } });
      changed();
      reloadSession();
      const draftId = offer.proposal.draftId;
      setToast({
        text: TODAY_V2_COPY.applied,
        action: TODAY_V2_COPY.undo,
        onAction: () => {
          setToast(null);
          void services.builder.undo(draftId, builderApplyOpId(offer.proposal.id), newUuid()).then(() => {
            changed();
            reloadSession();
          });
        },
      });
    } finally {
      setNudgeBusy(false);
    }
  }
  // (Ben, 22 Dec) `Pain or illness` before starting, from today's sheet and the behind offer (ill today takes the offer away).
  const report = useReportSheet({
    sessionId: null,
    exercises: view === null ? [] : [...new Map(view.list.map((r) => [r.exerciseId, { exerciseId: r.exerciseId, name: r.fullName }])).values()],
    onMovement: (e) => {
      void services.pain.flagMovement({ exerciseId: e.exerciseId, exerciseName: e.name, opId: newUuid() }).then((r) => {
        if (!r.ok) {
          setToast({ text: r.message });
          return;
        }
        changed();
        reload();
        const { flags } = r;
        setToast({ text: `Pain noted · ${e.name}`, ...(flags.length === 0 ? {} : { action: TODAY_V2_COPY.undo, onAction: () => { setToast(null); void services.pain.retract(flags, newUuid()).then(() => { changed(); reload(); }); } }) });
      });
    },
    onToast: (t) => {
      setToast({ text: t.text, ...(t.onUndo === null ? {} : { action: TODAY_V2_COPY.undo, onAction: () => { setToast(null); t.onUndo?.(); } }) });
    },
    onChanged: () => {
      changed();
      reload();
    },
    onSkipped: () => {
      setToast({ text: 'Workout skipped' });
    },
  });
  /** One sheet at a time on iOS: opens once the one it came from has gone. */
  const reportAfterSheet = () => {
    startAfter.arm(report.open);
  };
  const offerCard = nudge !== null && nudge.key === nudgeKey ? nudgeCardView(nudge.result) : null;

  // (Ben, 8 Nov: MS1–MS9) `2 days behind · Adjust today?`: the coach builds today from the top missed day (its proposal,
  // Apply/Undo on its card), or with no coach that day whole (`Make next`, Undo).
  // (Ben, 21 Nov: MS3 amended) The longer choice (+15–20 min): `Usual · ~60 min` / `Longer · ~78 min · + …`.
  const behindLonger = useMemo(() => (session === null ? null : services.todaySession.behindLonger(session)), [services, session]);
  const behindDay = session?.behind?.builtIn ?? null;
  const behindCard = session === null || behindDay === null || session.initial[behindDay.dayKey] === undefined ? null : services.todaySession.card(session, { dayKey: behindDay.dayKey, controls: session.initial[behindDay.dayKey] as TodayControls });
  const behindChoices = session === null ? null : behindChoicesView(session.behind, behindLonger, { coach: reach === 'ok' });
  const behindOffer = behindSheet && session !== null && behindChoices === null ? behindOfferView(session.behind, behindCard?.minutes ?? null) : null;
  const [behindChoice, setBehindChoice] = useState<'usual' | 'longer'>('usual');
  function dismissBehind() {
    if (session !== null) updatePrefs({ behindDismissedOn: session.localDate });
    setBehindSheet(false);
  }
  function adjustBehind() {
    if (session?.behind == null) return;
    if (behindChoices !== null) {
      setBehindChoice(behindChoices.rows[0]?.choice ?? 'usual');
      setBehindSheet(true);
      return;
    }
    if (reach === 'ok') {
      void askBehind('usual');
      return;
    }
    setBehindSheet(true);
  }
  /** With the coach: the tap's words say which choice; the longer one carries the extra minutes (the extras ride in its facts). */
  async function askBehind(choice: 'usual' | 'longer') {
    const b = session?.behind;
    if (b == null) return;
    setBehindSheet(false);
    // (Ben, 8 Nov) Today's card becomes Your workout first, so the coach's answer is one Apply / Skip card that
    // replaces it (`propose_workout_edit`, Undo), never a separate draft to open.
    // The top missed day (MS4, MS6) when it isn't today's card already, so the coach adjusts that day.
    const top = b.builtIn === null || session === null ? undefined : session.initial[b.builtIn.dayKey];
    const pick: TodaySelection | null = b.builtIn !== null && top !== undefined ? { dayKey: b.builtIn.dayKey, controls: top } : selection === null ? null : { dayKey: selection.dayKey, controls: selection.controls };
    if (session !== null && pick !== null) {
      const sel: TodaySelection = pick;
      const key = `behind:${sel.dayKey}:${JSON.stringify(sel.controls)}:${session.gymId ?? '-'}:${session.equipmentVersion}`;
      const c = await commitCard(sel, session, key).catch(() => null);
      if (c?.ok === true) startOps.current.delete(key);
    }
    askToday(choice === 'longer' && behindLonger !== null ? BEHIND_LONGER_COPY.askLonger(b.line, behindLonger.addedMinutes) : BEHIND_COPY.ask(b.k), false);
  }
  async function applyBehindLongerTap() {
    if (session === null || behindLonger === null || behindBusy) return;
    setBehindBusy(true);
    try {
      const r = await applyBehindLonger(services, session, behindLonger, newUuid);
      setBehindSheet(false);
      if (!r.ok) {
        setToast({ text: r.message });
        reload();
        return;
      }
      changed();
      reloadSession();
      setToast({
        text: TODAY_V2_COPY.applied,
        action: TODAY_V2_COPY.undo,
        onAction: () => {
          setToast(null);
          void r.undo().then(() => {
            changed();
            reloadSession();
          });
        },
      });
    } finally {
      setBehindBusy(false);
    }
  }
  async function applyBehind() {
    if (behindChoices !== null && behindChoice === 'longer') {
      await applyBehindLongerTap();
      return;
    }
    const b = session?.behind;
    const day = b?.builtIn ?? null;
    if (session === null || b == null || day === null || session.planVersion === null || behindBusy) return;
    setBehindBusy(true);
    const opId = newUuid();
    try {
      const r = await services.plans.makeNext({ planId: b.planId, routineId: day.routineId, expectedVersion: session.planVersion, opId });
      setBehindSheet(false);
      if (!r.ok) {
        setToast({ text: r.message });
        reload();
        return;
      }
      changed();
      reloadSession();
      setToast({
        text: TODAY_V2_COPY.applied,
        action: TODAY_V2_COPY.undo,
        onAction: () => {
          setToast(null);
          void services.plans.undoControl({ planId: b.planId, targetOpId: opId, expectedVersion: r.plan.version, opId: newUuid() }).then(() => {
            changed();
            reloadSession();
          });
        },
      });
    } finally {
      setBehindBusy(false);
    }
  }

  // `Chest moves to next session` when another day is picked (a prediction; nothing is written until Start).
  const [moved, setMoved] = useState<string | null>(null);
  const movedKey = selection === null ? null : `${selection.dayKey}|${selection.controls.mainLiftExerciseId ?? '-'}`;
  useEffect(() => {
    if (session === null || selection === null) {
      setMoved(null);
      return;
    }
    let alive = true;
    void services.todaySession.movedLine(session, { dayKey: selection.dayKey, controls: selection.controls }).then((m) => {
      if (alive) setMoved(m);
    });
    return () => {
      alive = false;
    };
    // Only the day and main lift move the plan.
  }, [services, session, movedKey]);

  function activitySaved(saved: ActivitySaved) {
    setActivitySheet(null);
    changed();
    setToast(activitySavedToast(saved, { undo: services.activities.undo, newOpId: newUuid, changed, show: setToast }));
  }

  async function openActivity(activityId: string) {
    const a = await services.activities.get(activityId);
    if (a !== null) setActivitySheet({ activity: a });
  }

  useEffect(() => {
    reload();
  }, [install, reload]);

  // (App review 26 Oct, finding 8) Tick only while a clock is on screen: the Resume hero's rest countdown each
  // second, its start time each minute. No workout open: no tick, so Today isn't redrawn every second.
  const tickMs = todayTickMs(data.state === 'ready' ? (data.value.view?.main ?? null) : null);
  useEffect(() => {
    if (tickMs === null) return;
    setNow(clockNow());
    const t = setInterval(() => {
      setNow(clockNow());
    }, tickMs);
    return () => {
      clearInterval(t);
    };
  }, [tickMs]);

  const handed = route.params?.toast;
  useEffect(() => {
    if (!handed) return;
    setToast({ text: handed });
    navigation.setParams({ toast: undefined });
  }, [handed, navigation]);

  // (Ben, 3 Dec) Back from a plan day's editor (the day sheet's Edit): `Saved … · Undo`, handed off in memory, once.
  useFocusEffect(
    useCallback(() => {
      const t = takePlanDayToast();
      if (t === null) return;
      reload();
      const undo = t.undo;
      setToast(
        undo === null
          ? { text: t.text }
          : {
              text: t.text,
              action: 'Undo',
              onAction: () => {
                setToast(null);
                void undo().then((u) => {
                  changed();
                  reload();
                  if (!u.ok) setToast({ text: u.message });
                });
              },
            },
      );
    }, [reload, changed]),
  );

  // (Plan builder) Back from Apply plan: `Plan applied · Undo`, once per Apply; Undo only at that plan version (rule 5).
  const planApplied = route.params?.planApplied;
  const planToastKey = useRef<string | null>(null);
  useEffect(() => {
    if (planApplied === undefined || planToastKey.current === planApplied.key) return;
    planToastKey.current = planApplied.key;
    navigation.setParams({ planApplied: undefined });
    setToast({
      text: PB_COPY.applied,
      action: PB_COPY.undo,
      onAction: () => {
        setToast(null);
        // (Ben, 26 Oct) After `Apply changes`, Undo puts the plan as it was before the edit; after `Apply plan`, no plan.
        const undo = planApplied.edit === true ? services.planBuilder.undoEdit({ planId: planApplied.planId, expectedVersion: planApplied.version, opId: newUuid() }) : services.planBuilder.undo({ planId: planApplied.planId, expectedVersion: planApplied.version, opId: newUuid() });
        void undo.then((r) => {
          if (!r.ok) setToast({ text: r.message });
          changed();
          reload();
        });
      },
    });
  }, [planApplied, navigation]);

  // (Ben, 26 Oct) Your plan's `Do today ›`: that plan day on the card, today only, like Today's own day row (nothing is
  // written; the week reflows because Up next follows what is done). Undo puts the card back on the day it was on.
  const pickDayParam = route.params?.pickDay;
  const pickedNonce = useRef<string | null>(null);
  useEffect(() => {
    if (pickDayParam === undefined || session === null || pickedNonce.current === pickDayParam.nonce) return;
    pickedNonce.current = pickDayParam.nonce;
    navigation.setParams({ pickDay: undefined });
    const day = session.days.find((d) => d.key === pickDayParam.key);
    if (day === undefined) return;
    const was = selection?.dayKey ?? session.nextKey;
    pickDay(day.key);
    setToast({
      text: TODAY_V2_COPY.doToday(day.name),
      action: PB_COPY.undo,
      onAction: () => {
        setToast(null);
        if (was !== null) pickDay(was);
      },
    });
  }, [pickDayParam, session]);

  const startEmpty = route.params?.startEmpty;
  const startedEmpty = useRef<string | null>(null);
  useEffect(() => {
    if (startEmpty === undefined || data.state !== 'ready' || startedEmpty.current === startEmpty) return;
    startedEmpty.current = startEmpty;
    navigation.setParams({ startEmpty: undefined });
    void startEmptyWorkout();
  }, [startEmpty, data.state]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      setToast(null);
    }, TIMING.undoToast);
    return () => {
      clearTimeout(t);
    };
  }, [toast]);

  /** No gym yet: a typical one (not checked), so a first Start always works (audit B4). */
  async function ensureGym(): Promise<{ gymId: string; created: boolean } | null> {
    const gymId = data.state === 'ready' ? (data.value.gym?.id ?? null) : null;
    if (gymId !== null) return { gymId, created: false };
    const made = await services.setup.useTypicalGym();
    if (!made.ok || made.gymId === undefined) {
      setError(made.ok ? 'Couldn’t set up a gym. Try again.' : made.message);
      return null;
    }
    changed();
    return { gymId: made.gymId, created: true };
  }

  /** After a start: the workout, with the start's notice. */
  function openStarted(notice: string | null) {
    changed();
    navigation.navigate('Workout', notice === null ? undefined : { toast: { kind: 'info', text: notice } });
  }

  function guard(): boolean {
    if (starting) return false;
    setStarting(true);
    setError(null);
    setTimeout(() => {
      setStarting(false);
    }, TIMING.commitGuard);
    return true;
  }

  /** What the sheet's refusal does here: the page reads again, and says why. */
  function refusedStart(message: string) {
    setError(message);
    reload();
  }

  const refusal = (active: boolean, message: string) => ({ ok: false as const, message: active ? TODAY_SCREEN_COPY.started : message, close: true });

  /** An empty workout (`Empty workout`, Library's start): nothing planned, so no Start sheet. Never leaves a dead button (audit F9). */
  async function startEmptyWorkout() {
    if (!guard()) return;
    try {
      const g = await ensureGym();
      if (g === null) return;
      await alertsAsk.ensureAsked();
      const opId = startOps.current.get('empty') ?? newUuid();
      startOps.current.set('empty', opId);
      const r = await services.workout.start({ gymId: g.gymId, opId, checkIn: await services.checkIns.forStart() });
      if (!r.ok) {
        refusedStart(r.error.code === 'session_already_active' ? TODAY_SCREEN_COPY.started : r.error.message);
        return;
      }
      startOps.current.delete('empty');
      openStarted(r.notice ?? null);
    } catch (e) {
      refusedStart(TODAY_SCREEN_COPY.notStarted(e instanceof Error ? e.message : String(e)));
    }
  }

  /** (Ben, 26 Oct) Today's visible `Empty workout`: the same start as `⋯` and Library (idempotent per intent). */
  const startEmptyNow = () => void startEmptyWorkout();

  /** Up next's start with no plan (its routine, or the last workout's next session): the Start sheet on Your workout's draft of it. */
  async function startUpNext(intent: UpNextIntent) {
    if (!guard()) return;
    try {
      const g = await ensureGym();
      if (g === null) return;
      await alertsAsk.ensureAsked();
      const opened = await services.builder.openTarget(intent.kind === 'routine' ? { kind: 'routine', routineId: intent.routineId } : { kind: 'session', sourceSessionId: intent.sourceSessionId }, newUuid()).catch(() => null);
      const snap = opened?.snapshot ?? null;
      const model = snap === null ? null : await services.builder.startModel(snap.draftId).catch(() => null);
      startSheet.open(
        model,
        async (chosen, opId) => {
          const checkIn = await services.checkIns.forStart();
          // Changed on the sheet, or the draft holds a change already (Ben's, the coach's): the draft the sheet shows starts.
          if (snap !== null && (chosen !== undefined || !(await services.builder.untouched(snap.draftId)))) {
            const r = await services.builder.start(snap.draftId, { opId, expectedVersion: snap.version, gymId: g.gymId, checkIn, ...(chosen === undefined ? {} : { chosen }) });
            return r.ok ? { ok: true, go: () => { openStarted(null); } } : refusal(r.reason === 'active', r.message);
          }
          const r = await services.workout.start({ gymId: g.gymId, opId, checkIn, ...(intent.kind === 'routine' ? { routineOf: intent.routineId } : { nextOf: intent.sourceSessionId }) });
          if (!r.ok) return refusal(r.error.code === 'session_already_active', r.error.message);
          // The sheet's draft wasn't used: closed, so it isn't left open as today's workout.
          if (snap !== null) await services.builder.closeUntouched(snap.draftId, `${opId}:close`);
          return { ok: true, go: () => { openStarted(r.notice ?? null); } };
        },
        refusedStart,
      );
    } catch (e) {
      refusedStart(TODAY_SCREEN_COPY.notStarted(e instanceof Error ? e.message : String(e)));
    }
  }

  /**
   * (Ben, 23 Oct, D8) Up next's Your workout draft, changed there (by Ben, or a coach change he applied in chat):
   * Start starts that one, today only.
   */
  async function startUpNextDraft(e: { draftId: string; version: number }) {
    if (!guard()) return;
    try {
      const g = await ensureGym();
      if (g === null) return;
      await alertsAsk.ensureAsked();
      startSheet.open(
        await services.builder.startModel(e.draftId).catch(() => null),
        async (chosen, opId) => {
          const r = await services.builder.start(e.draftId, { opId, expectedVersion: e.version, gymId: g.gymId, checkIn: await services.checkIns.forStart(), ...(chosen === undefined ? {} : { chosen }) });
          return r.ok ? { ok: true, go: () => { openStarted(null); } } : refusal(r.reason === 'active', r.message);
        },
        refusedStart,
      );
    } catch (err) {
      refusedStart(TODAY_SCREEN_COPY.notStarted(err instanceof Error ? err.message : String(err)));
    }
  }

  /** The card's workout, saved as today's builder draft (Start and Edit use the same one, §2.0.2). */
  async function commitCard(sel: TodaySelection, data2: TodaySessionData, opKey: string) {
    const opId = startOps.current.get(opKey) ?? newUuid();
    startOps.current.set(opKey, opId);
    return services.todaySession.commit(data2, sel, opId);
  }

  /**
   * `Start` (Ben, 22 Dec): the Start sheet on the card's workout, from what Today has loaded; nothing is written until
   * the sheet's Start, which saves the card as today's draft and starts it with what he chose.
   */
  async function startCard(override?: TodaySelection) {
    const sel = override ?? (selection === null ? null : { dayKey: selection.dayKey, controls: selection.controls });
    if (session === null || sel === null || !guard()) return;
    try {
      // The one-time Rest alerts question comes first, so no sheet ever opens over another.
      await alertsAsk.ensureAsked();
      const shown = services.todaySession.card(session, sel);
      // Changed on Your workout (or by the coach's offer): that draft. Today's own card: straight from what is loaded.
      const changedDraft = shown?.edited ?? shown?.nudged ?? null;
      const model = changedDraft === null ? services.todaySession.startModel(session, sel) : await services.builder.startModel(changedDraft.draftId).catch(() => null);
      startSheet.open(
        model,
        async (chosen, opId) => {
          const g = await ensureGym();
          if (g === null) return { ok: false, message: TODAY_SCREEN_COPY.noGym };
          // A gym just made: the card is saved on it (its items); Start fits the loads to it (rule 4).
          const fresh = g.created ? await services.todaySession.load() : session;
          if (fresh === null) return { ok: false, message: TODAY_SCREEN_COPY.noGym };
          const commitKey = `commit:${sel.dayKey}:${JSON.stringify(sel.controls)}:${fresh.gymId ?? '-'}:${fresh.equipmentVersion}`;
          const c = await commitCard(sel, fresh, commitKey);
          if (!c.ok) return { ok: false, message: c.message };
          const checkIn = await services.checkIns.forStart();
          if (chosen !== undefined) {
            const r = await services.builder.start(c.draftId, { opId, expectedVersion: c.version, gymId: g.gymId, checkIn, chosen, ownDay: true });
            if (!r.ok) return refusal(r.reason === 'active', r.message);
            startOps.current.delete(commitKey);
            return { ok: true, go: () => { openStarted(null); } };
          }
          const r = await services.todaySession.start({ draftId: c.draftId, expectedVersion: c.version, gymId: g.gymId, opId, checkIn });
          if (!r.ok) return refusal(r.error.code === 'session_already_active', r.error.message);
          startOps.current.delete(commitKey);
          return { ok: true, go: () => { openStarted(r.notice ?? null); } };
        },
        refusedStart,
      );
    } catch (e) {
      refusedStart(TODAY_SCREEN_COPY.notStarted(e instanceof Error ? e.message : String(e)));
    }
  }

  /** (Ben, 27 Oct) A planned day's line in a tile's sheet: `Back squat · 5 exercises · 45 min`, from its own card. */
  function plannedDetailOf(data: TodaySessionData, dayName: string): string | null {
    const day = data.days.find((d) => d.name === dayName) ?? null;
    const initial = day === null ? undefined : data.initial[day.key];
    if (day === null || initial === undefined) return null;
    const v = services.todaySession.card(data, { dayKey: day.key, controls: initial });
    return v === null ? null : plannedDayDetail(v);
  }

  /** `Edit`: the builder on Your workout with this draft (the builder stream's screen). */
  async function editCard() {
    if (session === null || selection === null) return;
    const sel: TodaySelection = { dayKey: selection.dayKey, controls: selection.controls };
    // Keyed on what the card was built from too (gym, items), and cleared once saved (review S6): a later Edit with the
    // same controls never gets back an older draft.
    const editKey = `edit:${sel.dayKey}:${JSON.stringify(sel.controls)}:${session.gymId ?? '-'}:${session.equipmentVersion}`;
    const c = await commitCard(sel, session, editKey);
    if (!c.ok) {
      setError(c.message);
      return;
    }
    startOps.current.delete(editKey);
    navigation.navigate('BuilderWorkout', { draftId: c.draftId, back: 'Today' });
  }

  /** `Build your own`: the builder on Set up, Day = the card's day. */
  function buildYourOwn() {
    const day = selection === null || session === null ? null : ([...session.days, ...session.others].find((d) => d.key === selection.dayKey) ?? null);
    navigation.navigate('BuilderSetup', day === null ? undefined : { dayId: day.splitDayId });
  }

  /**
   * (Review todaylean S4) Time on an edited card: Your workout's Time on that draft (the same fit, Ben's edits never
   * cut; versioned, one op ID), then Today reads it back. Offline, no coach call.
   */
  async function editedTime(minutes: number) {
    const e = view?.edited;
    // (Review todaylean N1) One Time write at a time, each from the version the last one wrote (the card reloads after).
    if (!e || timeBusy.current) return;
    timeBusy.current = true;
    try {
      const last = timeWritten.current;
      const expectedVersion = last !== null && last.draftId === e.draftId ? Math.max(e.version, last.version) : e.version;
      const r = await services.builder.setTime(e.draftId, minutes, { opId: newUuid(), expectedVersion });
      if (r.status !== 'written' && r.status !== 'replayed') setError(r.message);
      else timeWritten.current = { draftId: e.draftId, version: r.snapshot.version };
    } finally {
      timeBusy.current = false;
    }
    changed();
    reload();
  }

  /**
   * (Ben, 23 Oct; fit-to-time SP3) The carry-over behind the Time note: `Carry over` (toast `Carried over · Undo`), `✕`,
   * or `Undo`. Today's own card writes it with Today's draft; an edited card on its Your workout draft. Versioned, one op
   * ID per tap; a stale answer is refused with a word.
   */
  async function carryOver(choice: 'carried' | 'skipped' | 'clear') {
    const c = view?.carry;
    if (!c || session === null || selection === null) return;
    const sel: TodaySelection = { dayKey: selection.dayKey, controls: selection.controls };
    const opId = newUuid();
    let ok: boolean;
    let undo: (() => Promise<unknown>) | null = null;
    if (c.via.kind === 'builder') {
      const r = await services.builder.carryOver(c.via.draftId, choice, { opId, expectedVersion: c.via.version });
      ok = r.status === 'written' || r.status === 'replayed';
      if (!ok) setError('message' in r ? r.message : TODAY_SESSION_COPY.stale);
      if (ok && choice === 'carried' && 'snapshot' in r && r.snapshot !== null) {
        const draftId = r.snapshot.draftId;
        const version = r.snapshot.version;
        undo = () => services.builder.carryOver(draftId, 'clear', { opId: newUuid(), expectedVersion: version });
      }
    } else {
      const r = await services.todaySession.carryOver(session, sel, choice, { opId, basis: c.basis });
      ok = r.status === 'written';
      if (r.status !== 'written') setError(r.message);
      if (ok && choice === 'carried') {
        undo = async () => {
          const fresh = await services.todaySession.load();
          const now = fresh === null ? null : services.todaySession.card(fresh, sel);
          if (fresh === null || now?.carry == null) return;
          await services.todaySession.carryOver(fresh, sel, 'clear', { opId: newUuid(), basis: now.carry.basis });
        };
      }
    }
    changed();
    reloadSession();
    if (ok && undo !== null) {
      const run = undo;
      setToast({
        text: TODAY_SESSION_COPY.carried,
        action: TODAY_V2_COPY.undo,
        onAction: () => {
          setToast(null);
          void run().then(() => {
            changed();
            reloadSession();
          });
        },
      });
    }
  }

  /** `Back to plan day` on an edited card: the edited draft is discarded (versioned), with Undo. */
  async function backToPlan() {
    const e = view?.edited;
    if (!e) return;
    const r = await services.coachDrafts.discard({ draftId: e.draftId, expectedVersion: e.version, opId: newUuid() });
    if (!r.ok) {
      setError('Changed since. Try again.');
      reload();
      return;
    }
    const gone = r.draft;
    changed();
    setToast({
      text: 'Edits discarded',
      action: 'Undo',
      onAction: () => {
        void services.coachDrafts.restore({ draftId: gone.id, expectedVersion: gone.version, opId: newUuid() }).then(() => {
          changed();
          setToast(null);
        });
      },
    });
  }

  async function resumeOn(row: ResumeRow) {
    const current = data.state === 'ready' ? data.value.active : null;
    if (row.firstPendingSetId !== null && current && row.status !== 'now') {
      const go = (version: number) => services.workout.dispatch(current.session.id, { type: 'set_active_set', at: services.now(), opId: newUuid(), setId: row.firstPendingSetId ?? '', expectedVersion: version });
      let r = await go(current.session.version);
      if (!r.ok && r.error.code === 'stale_version') {
        const fresh = await services.workout.load(current.session.id).catch(() => null);
        if (fresh && fresh.aggregate.sets.some((x) => x.id === row.firstPendingSetId && x.status === 'pending')) r = await go(fresh.aggregate.session.version);
      }
      if (r.ok) changed();
    }
    navigation.navigate('Workout');
  }

  async function discardEmpty(main: Extract<TodayMain, { kind: 'stale' }>) {
    const ask = { required: false, loggedSets: 0, expectedVersion: main.sessionVersion } as const;
    const r = await services.workout.dispatch(main.sessionId, discardCommand(ask, { opId: newUuid(), at: services.now() }));
    if (!r.ok) {
      setError(r.error.code === 'stale_version' || r.error.code === 'discard_unconfirmed' ? 'The workout changed. Check it and try again.' : `Couldn’t discard: ${r.error.message}`);
      reload();
      return;
    }
    changed();
    setToast({ text: 'Workout discarded' });
  }

  // (App review 26 Oct, finding 8) The week and the card's label only change with the session, the selection and the
  // main state, never with a re-render (a toast, a sheet, the rest tick). (Ben, 31 Oct) Trained today: the tiles ring
  // today only for a day Ben picks himself (`buildWeekTiles`).
  const selectedKey = selection?.dayKey ?? null;
  // (Redesign v3 option C) A rest day on a Set days plan: the rest card until Ben picks a day (`picked`).
  const restDay = useMemo(
    () => (session === null || picked || session.status !== 'plan' ? null : todayRestDay({ setDays: session.week.setDays, doneToday: session.doneToday, today: session.localDate, days: session.days, plannedOn: Object.fromEntries(session.week.planned.map((d) => [d.key, d.localDate])) })),
    [session, picked],
  );
  const chosenName = view === null || restDay !== null ? null : (session?.days.find((d) => d.key === view.dayKey)?.name ?? session?.others.find((d) => d.key === view.dayKey)?.name ?? null);
  const cardTiles = useMemo(() => (session === null ? [] : services.todaySession.week(session, chosenName, picked && pickedKey.current === selectedKey)), [services, session, chosenName, picked, selectedKey]);
  // (Ben, 7 Dec) `1 day behind · Lower B missed`: the missed day is the tile's own name (not `behind.builtIn`, the day the built-in offer builds).
  const behindRow = session === null ? null : behindRowView(session.behind, { today: session.localDate, dismissedOn: prefs.behindDismissedOn ?? null, picked: pickedKey.current !== null, coach: reach === 'ok', longer: behindLonger !== null, missed: missedDayNames(cardTiles) });
  // (Ben, 28 Oct) While a workout is open the card's session isn't read, but the week still is (the open workout ringed).
  const openWeek = useOpenWorkoutWeek(data.state === 'ready' ? data.value.active : null);
  const tiles = useMemo(() => (workoutOpen ? (openWeek?.tiles ?? []) : cardTiles), [workoutOpen, openWeek, cardTiles]);
  const blockLine = workoutOpen ? (openWeek?.block ?? null) : (session?.block ?? null);
  // (Ben, 7 Dec; plan-home-actions §B) The plan's rows: read after the card (local, no coach); none while a workout is open,
  // with no plan or a paused one (`session.block` is null then). A failed read shows no rows.
  const [planRows, setPlanRows] = useState<readonly PlanActionRow[]>([]);
  const [planSheet, setPlanSheet] = useState<{ row: PlanActionRow; sheet: PlanActionSheetView } | null>(null);
  const dismissedPlanRows = prefs.planActionsDismissed;
  const planRunning = !workoutOpen && session !== null && session.block !== null;
  const planBlockDone = session?.block?.done === true;
  useEffect(() => {
    if (!planRunning) {
      setPlanRows([]);
      return undefined;
    }
    let live = true;
    void services.planActions
      .read({ running: true, blockDone: planBlockDone, dismissed: dismissedPlanRows ?? {} })
      .then((r) => {
        if (live) setPlanRows(r.rows);
      })
      .catch(() => {
        if (live) setPlanRows([]);
      });
    return () => {
      live = false;
    };
  }, [services, planRunning, planBlockDone, dismissedPlanRows, dataVersion, session]);
  // (build-22dec) The figure beside the next workout: general exercise knowledge, read after the card; none while unknown.
  const [exerciseInfo, setExerciseInfo] = useState<ReadonlyMap<string, Exercise> | null>(null);
  const nextIds = view === null ? '' : view.list.map((r) => r.exerciseId).join('|');
  useEffect(() => {
    if (nextIds === '') return undefined;
    let live = true;
    void services.coachingKnowledge
      .exercises()
      .then((xs) => {
        if (live) setExerciseInfo(new Map(xs.map((x) => [x.id, x])));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [services, nextIds]);
  const nextFigure = useMemo(() => (exerciseInfo === null || nextIds === '' ? null : plannedFigure(nextIds.split('|'), (id) => exerciseInfo.get(id) ?? null)), [exerciseInfo, nextIds]);
  const blockDoneRow = planRows.find((r) => r.key === 'block_done') ?? null;
  const planListRows = planRows.filter((r) => r.key !== 'block_done');
  // (Dec, item 3) A condensed version of Library's lifts-up/stalled highlights, next to `Block done`.
  const [blockHighlight, setBlockHighlight] = useState<PlanBlockLineParts | null>(null);
  useEffect(() => {
    if (!planRunning) {
      setBlockHighlight(null);
      return undefined;
    }
    let live = true;
    void services.blockProgress
      .planLineParts()
      .then((p) => {
        if (live) setBlockHighlight(p);
      })
      .catch(() => {
        if (live) setBlockHighlight(null);
      });
    return () => {
      live = false;
    };
  }, [services, planRunning, dataVersion]);
  const openPlanRow = (row: PlanActionRow) => {
    if (row.sheet !== null) setPlanSheet({ row, sheet: row.sheet });
  };
  const openPlan = () => {
    navigation.dispatch(openYourPlan(newUuid()));
  };
  const goPlanTarget = (row: PlanActionRow) => {
    switch (row.target) {
      case 'block_review':
        navigation.dispatch(openBlockReview());
        return;
      case 'changes':
        navigation.navigate('Tabs', { screen: 'Library', params: { initial: false, screen: 'LibraryChanges' } });
        return;
      case 'muscles':
        navigation.navigate('Tabs', { screen: 'Library', params: { initial: false, screen: 'LibraryPlanMuscles' } });
        return;
      case 'plan':
        openPlan();
        return;
      case 'block_progress':
        navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressBlock' } });
        return;
    }
  };
  // (Ben, 29 Oct) `Push B ⌄` lists the week's plan days with weekday and status (no plan: Profile › Split's days).
  const pickRows = useMemo(() => {
    if (session === null) return [];
    const nextKey = session.status === 'paused' ? null : session.nextKey;
    const sel = restDay === null ? selectedKey : null;
    const week = services.todaySession.planWeek(session, selectedKey ?? nextKey);
    if (week.length > 0) return weekPickRows(week, { nextKey, selectedKey: sel, upNext: TODAY_PICK_COPY.upNext });
    return todayDayRows({ days: session.days, nextKey, selectedKey: sel, today: session.localDate, doneOn: session.week.doneOn, plannedOn: Object.fromEntries(session.week.planned.map((d) => [d.key, d.localDate])) });
  }, [services, session, selectedKey, restDay]);

  // (Redesign v3 §A2) The Health line: what Ben chose to show, read locally; hidden while Health is off or empty.
  const shown = prefs.todayHealth ?? DEFAULT_TODAY_HEALTH_SHOWS;
  const healthShows = useMemo(() => ({ sleep: shown.sleep, rhr: shown.rhr, bodyweight: shown.bodyweight }), [shown.sleep, shown.rhr, shown.bodyweight]);
  const [healthLine, setHealthLine] = useState<TodayHealthLine | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void services.health.todayLine(healthShows).then(
        (l) => {
          if (alive) setHealthLine(l);
        },
        () => undefined,
      );
      return () => {
        alive = false;
      };
    }, [services, healthShows, dataVersion]),
  );

  // (Ben, 7 Nov; ADR 0041) Today opened: one quiet location fix. At another saved gym (within 200 m) before Start,
  // Today's gym becomes it, `At Battersea · Undo`. No location saved, no permission, no fix: nothing at all.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void services.gymLocation.checkToday().then(
        (r) => {
          if (!alive || r.kind !== 'switched') return;
          changed();
          reload();
          setToast({
            text: `At ${r.gymName}`,
            action: 'Undo',
            onAction: () => {
              setToast(null);
              void services.gymLocation.undoToday(r).then(() => {
                changed();
                reload();
              });
            },
          });
        },
        () => undefined,
      );
      return () => {
        alive = false;
      };
    }, [services, changed, reload]),
  );

  // (Option C) The done card's `New best` count: the Summary's own definition (tracked lifts' new bests).
  const doneId = data.state === 'ready' && data.value.view?.main.kind === 'done_today' ? data.value.view.main.sessionId : null;
  const [doneBests, setDoneBests] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (doneId === null) return;
    let alive = true;
    void services.reviews.sessionBests(doneId).then(
      (b) => {
        if (alive) setDoneBests({ id: doneId, n: b.length });
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [services, doneId, dataVersion]);

  if (data.state === 'loading') return <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'] }} />;
  if (data.state === 'error') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'], padding: theme.components.screenMargin, paddingTop: insets.top + theme.space['3'] }}>
        <View style={{ gap: theme.space['3'] }}>
          <StatusLine icon="exclamationmark.triangle" tone="warning" text={launch.recoveryError ? 'Your unfinished workout couldn’t be read.' : 'Couldn’t open your training data.'} detail="Data unchanged" info={data.message} infoLabel="Error details" />
          <SecondaryButton label="Try again" onPress={reload} />
          <TextButton
            label="Restore from a backup"
            onPress={() => {
              navigation.navigate('Tabs', { screen: 'Profile', params: { screen: 'DataBackup', initial: false } });
            }}
          />
        </View>
      </View>
    );
  }
  const { gym, view: todayView, banners, active } = data.value;
  const zoned = services.now();
  const main = todayView?.main ?? { kind: 'no_plan' as const };
  const openWorkout = main.kind === 'resume' || main.kind === 'stale';

  const openHero = (() => {
    switch (main.kind) {
      case 'resume': {
        const status =
          main.status.kind === 'resting'
            ? toMs(main.status.deadlineUtc) <= now
              ? 'Rest over'
              : `Rest ${formatDuration(Math.ceil((toMs(main.status.deadlineUtc) - now) / 1000))} left`
            : main.status.kind === 'paused'
              ? 'Paused'
              : main.status.kind === 'all_done'
                ? 'All planned sets done'
                : main.status.kind === 'empty'
                  ? 'Add an exercise to start'
                  : 'Ready for next set';
        return (
          <Hero label={`In progress · started ${formatWhen(toMs(main.startedAtUtc), now, zoned.tz)}`} title={main.title} lines={[main.now, `${String(main.done)} of ${String(main.total)} sets done · ${status}`, main.timeLeft]}>
            <PrimaryButton
              label="Resume"
              onPress={() => {
                navigation.navigate('Workout');
              }}
            />
            <DetailList
              rows={main.rows.map((r) => ({
                key: r.sessionExerciseId,
                title: r.name,
                detail: r.text,
                status: r.status,
                onPress: () => {
                  void resumeOn(r);
                },
              }))}
            />
          </Hero>
        );
      }
      case 'stale':
        return (
          <Hero
            label={`Unfinished · ${formatShortDate(toMs(main.startedAtUtc), zoned.tz)}`}
            title={main.title}
            lines={[
              main.done === 0 ? 'Nothing logged' : `${String(main.done)} of ${String(main.total)} sets done`,
              main.lastSetAtUtc && !main.endedAboutUtc ? `Last set logged at ${formatTime(toMs(main.lastSetAtUtc), zoned.tz)}` : null,
              main.endedAboutUtc ? `Ended about ${formatTime(toMs(main.endedAboutUtc), zoned.tz)}` : null,
            ]}
          >
            {main.endedAboutUtc ? (
              <PrimaryButton
                label="Finish"
                onPress={() => {
                  if (active) {
                    setFinishFor(active);
                    setFinishVisible(true);
                  }
                }}
              />
            ) : (
              <PrimaryButton label="Discard (nothing logged)" onPress={() => void discardEmpty(main)} />
            )}
            <TextButton
              label="Resume instead"
              onPress={() => {
                navigation.navigate('Workout');
              }}
            />
          </Hero>
        );
      case 'done_today':
      case 'no_plan':
        return null;
    }
  })();

  // ---------------------------------------------------------------------------
  // (Redesign v3, Ben 27 Oct; options B and C) The card area: the workout card under `Up next` / `Today`, the rest-day
  // card, or the done card; the pinned dock starts it. Every value is the service's or a pure view rule's.
  const noPlan = session?.status === 'no_plan';
  const upNext = session !== null && noPlan && view === null && session.days.length === 0 ? session.upNext : null;
  const upNextTitle = upNext === null ? '' : upNext.edited != null ? `${upNext.title} · ${TODAY_V2_COPY.edited}` : upNext.title;
  const doneMain = main.kind === 'done_today' && selection === null ? main : null;
  const offerView = offerCard !== null && offerCard.offer !== null && offerCard.offer.lines.length > 0 ? { line: offerCard.line, lines: offerCard.offer.lines, busy: nudgeBusy, onApply: () => { setOfferSheet(false); void onOffer(true); }, onSkip: () => { setOfferSheet(false); void onOffer(false); } } : null;
  // The gym row: this gym's page (its equipment), or Add a gym. (No Today-only gym switch exists to call.)
  const openGym = () => {
    if (!gym) navigation.navigate('AddGym');
    else navigation.navigate('Tabs', { screen: 'Profile', params: { screen: 'GymDetail', params: { gymId: gym.id }, initial: false } });
  };
  const exercisesOpen = prefs.todayExercisesOpen === true;
  const cardBlock = (() => {
    if (openWorkout) return null;
    if (session === null) {
      return sessionFailed ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={TODAY_SCREEN_COPY.sessionFailed} action={<TextButton label="Try again" tone="secondary" onPress={reload} />} /> : null;
    }
    if (doneMain !== null) {
      return (
        <>
          <DoneCard
            title={doneMain.title}
            rows={doneCardRows(doneMain.activeMs, doneBests?.id === doneMain.sessionId ? doneBests.n : 0)}
            onSummary={() => {
              navigation.navigate('Summary', { sessionId: doneMain.sessionId });
            }}
          />
        </>
      );
    }
    if (restDay !== null) {
      return (
        <>
          <RestDayCard next={restDay.text} label={restDay.accessibilityLabel} />
        </>
      );
    }
    return (
      <>
        {noPlan ? (
          // (§2.0.4 No plan, V5) `No plan` with `Set up a plan ›` on one row.
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'], flexWrap: 'wrap' }}>
            <AppText variant="title2" accessibilityRole="header">
              {TODAY_V2_COPY.noPlan}
            </AppText>
            <TextButton
              label={`${TODAY_V2_COPY.setUpPlan} ›`}
              tone="secondary"
              onPress={() => {
                navigation.dispatch(openPlanSetup());
              }}
            />
          </View>
        ) : null}
        {session.status === 'paused' ? (
          <AppText variant="callout" color="text.secondary">
            {TODAY_V2_COPY.planPaused}
          </AppText>
        ) : null}
        {upNext !== null ? (
          // No plan and no Profile split: the old Today's Up next (routines in rotation, the longest gap), Start in one tap.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={TODAY_SCREEN_COPY.upNextLabel(upNextTitle)}
            disabled={starting}
            onPress={() => {
              if (upNext.edited != null) void startUpNextDraft(upNext.edited);
              else if (upNext.routineId !== null) void startUpNext({ kind: 'routine', routineId: upNext.routineId });
              else if (upNext.sourceSessionId !== null) void startUpNext({ kind: 'next', sourceSessionId: upNext.sourceSessionId });
            }}
            style={({ pressed }) => ({ minHeight: theme.target.workout.height, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], paddingLeft: theme.space['4'], paddingRight: theme.space['2'], borderRadius: theme.radius.lg, backgroundColor: theme.colors['bg.surface'], opacity: pressed ? 0.7 : 1 })}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="sectionLabel" color="text.secondary" accessible={false}>
                {TODAY_SCREEN_COPY.upNext}
              </AppText>
              <AppText variant="headline" numberOfLines={1} accessible={false}>
                {upNextTitle}
              </AppText>
            </View>
            <View pointerEvents="none" style={{ minHeight: theme.target.min.height, justifyContent: 'center', paddingHorizontal: theme.space['4'], borderRadius: theme.radius.pill, backgroundColor: theme.colors.accent }}>
              <AppText variant="headline" color="on.accent" accessible={false}>
                {TODAY_V2_COPY.start}
              </AppText>
            </View>
          </Pressable>
        ) : null}
        {behindRow !== null && view !== null ? <BehindRow row={behindRow} onAdjust={adjustBehind} onDismiss={dismissBehind} /> : null}
        {view !== null && selection !== null ? (
          <>
            <TodayCard
              view={view}
              label={todayCardLabel(selection.dayKey, session.status === 'paused' ? null : session.nextKey)}
              figure={nextFigure === null ? null : <WorkoutFigure view={nextFigure} gender={session.gender} width={TODAY_FIGURE_WIDTH.next} />}
              open={exercisesOpen}
              why={selection.why}
              moved={moved}
              movedByYou={
                selection.dayKey === session.nextKey ? (
                  <MovedByYou
                    dayIndex={[...session.days, ...session.others].find((d) => d.key === selection.dayKey)?.dayIndex ?? null}
                    onResult={(text) => {
                      setToast({ text });
                    }}
                  />
                ) : null
              }
              gymName={gym?.name ?? null}
              onGym={openGym}
              onTitle={() => {
                setPickSheet(true);
              }}
              onEdit={() => void editCard()}
              onToggle={() => {
                updatePrefs({ todayExercisesOpen: !exercisesOpen });
              }}
              onOffer={() => {
                setOfferSheet(true);
              }}
              onTimeNote={() => {
                setTimeDetail(true);
              }}
              onBackToPlan={() => void backToPlan()}
              onWhy={() => {
                act({ kind: 'why' });
              }}
            />
          </>
        ) : null}
        {view === null && upNext === null && (session.days.length > 0 || session.others.length > 0) ? (
          // Nothing on the card (a paused plan): the day sheet is one tap away.
          <View style={{ alignSelf: 'flex-start' }}>
            <TextButton
              label={`${TODAY_PICK_COPY.title} ›`}
              tone="secondary"
              onPress={() => {
                setPickSheet(true);
              }}
            />
          </View>
        ) : null}
      </>
    );
  })();

  // The dock's primary: the card's day; a rest day's next day early; done or nothing picked: the day sheet.
  const dockPlan: 'enabled' | 'disabled' | 'hidden' = openWorkout || session === null ? 'hidden' : restDay !== null || doneMain !== null ? 'enabled' : view !== null ? (view.startable ? 'enabled' : 'disabled') : session.days.length > 0 || session.others.length > 0 ? 'enabled' : 'hidden';
  // (Ben, 7 Dec) `Start Upper B` when the button starts the card's day; generic for a rest day's next day or a second session.
  const dockLabel = startPlanLabel(restDay === null && doneMain === null && view !== null ? view.title : null);
  const onDockPlan = () => {
    if (session === null) return;
    if (restDay !== null) {
      const initial = session.initial[restDay.nextKey];
      if (initial !== undefined) void startCard({ dayKey: restDay.nextKey, controls: initial });
      return;
    }
    if (doneMain !== null || view === null) {
      setPickSheet(true);
      return;
    }
    void startCard();
  };
  const recentDays = session === null || openWorkout ? [] : todayRecentDays(groupFeedByDay(recentItems));
  // (Ben, 29 Oct) The day sheet shows the day's plan day itself; these are what was done on it (Summary, activity).
  const sheetRows = daySheet === null || session === null ? [] : daySheetRows(daySheet, session.week.feed, (name) => plannedDetailOf(session, name)).filter((r) => r.open?.kind !== 'plan_day');

  return (
    // (build-22dec) The page starts below the clock and Dynamic Island: the inset is outside the scroll view, so nothing scrolls under them.
    <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'], paddingTop: insets.top }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        // Re-renders keep the scroll position (a control, the Health line): the ScrollView stays mounted (§2.0.2).
        contentContainerStyle={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['3'], paddingBottom: theme.space['6'], gap: theme.space['3'] }}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          // Near the bottom (one screen height's slack): the next page of Recent's row list, then its thumbnails.
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - layoutMeasurement.height) {
            loadMoreRecentRows();
            loadMoreRecentThumbnails();
          }
        }}
        scrollEventThrottle={200}
      >
        <TodayHeader
          title={todayTitle(zoned.utc, zoned.tz)}
          date={todayDateLine(zoned.utc, zoned.tz)}
          status={todayStatusChip(reach, reachRead)}
          coach={
            <CoachAskBar
              page="today"
              compact
              round
              reach={reach}
              speech={speech}
              onOpen={(heard) => {
                askToday(heard ?? '', true);
              }}
            />
          }
        />
        {healthLine !== null ? (
          <HealthLine
            line={healthLine}
            onPress={() => {
              navigation.navigate('Tabs', { screen: 'Progress', params: { screen: 'ProgressHome' } });
            }}
            onLongPress={() => {
              setHealthSheet(true);
            }}
          />
        ) : null}
        {tiles.length > 0 ? (
          <View style={{ gap: TODAY_SPACING.labelToContent }}>
            <WeekTiles tiles={tiles} onDay={setDaySheet} />
            {blockLine === null || blockLine.done ? null : (
              // (Ben, 7 Dec) `Block done` is its own row above the workout; the week line opens Your plan.
              <View style={{ alignSelf: 'flex-start', marginBottom: -theme.space['3'] }}>
                <TextButton label={TODAY_PICK_COPY.planWeek(blockLine.text)} tone="secondary" accessibilityLabel={blockLine.accessibilityLabel} onPress={() => { openPlan(); }} />
              </View>
            )}
          </View>
        ) : null}

        <BannerList banners={banners} />
        {interrupted ? (
          <StatusLine
            icon="info.circle"
            tone="info"
            text="Restore didn’t finish · data unchanged"
            action={
              <TextButton
                label="OK"
                tone="secondary"
                onPress={() => {
                  setInterrupted(false);
                }}
              />
            }
          />
        ) : null}

        {openHero}

        {error ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={error} /> : null}

        {blockDoneRow !== null && !openWorkout ? (
          <BlockDoneRow
            row={blockDoneRow}
            onPress={() => {
              goPlanTarget(blockDoneRow);
            }}
          />
        ) : null}

        {!openWorkout ? (
          <BlockHighlightLine
            parts={blockHighlight}
            onPress={() => {
              navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressBlock', params: {} } });
            }}
          />
        ) : null}

        {cardBlock}

        {!openWorkout ? (
          <PlanActionsList
            rows={planListRows}
            onOpen={openPlanRow}
            onDismiss={(row) => {
              updatePrefs({ planActionsDismissed: { ...(prefs.planActionsDismissed ?? {}), [row.key]: row.dismissKey } });
            }}
          />
        ) : null}

        {/* (Today's Recent redesign) Date-grouped, scrollable (no cap), PR pills under their workout, reviews their
            own softer row — reusing History's feed grouping. Nothing done: no section. */}
        {recentDays.length > 0 ? (
          <Ruled>
            <AppText variant="headline" accessibilityRole="header" style={{ marginBottom: theme.space['3'] }}>
              {HISTORY_COPY.recent}
            </AppText>
            <RecentFeed
              days={recentDays.map((d) => ({
                localDate: d.localDate,
                when: recentWhen(d.localDate, session?.localDate ?? d.localDate, d.when),
                entries: d.entries.map((e) => {
                  if (e.kind === 'review') {
                    return {
                      kind: 'review' as const,
                      key: e.item.key,
                      title: e.title,
                      value: e.value,
                      accessibilityLabel: e.accessibilityLabel,
                      onPress: () => {
                        if (e.item.reviewKind === 'weekly') navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressReview', params: { reviewId: e.item.reviewId } } });
                        else if (e.item.reviewKind === 'training') navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressTrainingReview', params: { reviewId: e.item.reviewId } } });
                        else navigation.navigate('BlockReview', { blockKey: e.item.reviewId });
                      },
                    };
                  }
                  const it = e.item;
                  return {
                    kind: 'row' as const,
                    key: it.key,
                    mark: e.mark,
                    health: e.health,
                    title: e.title,
                    line: e.line,
                    accessibilityLabel: e.accessibilityLabel,
                    ...(it.kind === 'workout' && workoutReviews?.has(it.sessionId) === true ? { review: workoutReviews.get(it.sessionId) as WorkoutReviewLine } : {}),
                    ...(session !== null && it.kind === 'workout' && recentThumbnails[it.sessionId] !== undefined
                      ? { leading: <WorkoutFigure view={recentThumbnails[it.sessionId] as WorkoutMapView} gender={session.gender} width={TODAY_FIGURE_WIDTH.recent} /> }
                      : {}),
                    prs: e.prs.map((pr) => ({
                      key: `${it.key}:${pr.exerciseId}`,
                      text: pr.text,
                      accessibilityLabel: pr.accessibilityLabel,
                      onPress: () => {
                        if (it.kind !== 'workout') return;
                        navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressExercise', params: { exerciseId: pr.exerciseId, sessionId: it.sessionId } } });
                      },
                    })),
                    onPress: () => {
                      if (it.kind === 'workout') navigation.navigate('Summary', { sessionId: it.sessionId, back: true });
                      else void openActivity(it.activityId);
                    },
                  };
                }),
              }))}
            />
          </Ruled>
        ) : null}
      </ScrollView>
      {!openWorkout ? <StartDock plan={dockPlan} planLabel={dockLabel} busy={starting} onPlan={onDockPlan} onEmpty={startEmptyNow} bottom={theme.space['2']} /> : null}
      <ActivitySheet
        visible={activitySheet !== null}
        activity={activitySheet?.activity ?? null}
        onClose={() => {
          setActivitySheet(null);
        }}
        onSaved={activitySaved}
      />
      <DaySheetFlow
        target={daySheet === null ? null : { date: daySheet.date }}
        from="today"
        chosenKey={selection?.dayKey ?? session?.nextKey ?? null}
        doneRows={sheetRows}
        dateTitle={daySheetTitle}
        onOpen={(o) => {
          setDaySheet(null);
          if (o.kind === 'summary') navigation.navigate('Summary', { sessionId: o.sessionId, back: true });
          else if (o.kind === 'activity') void openActivity(o.activityId);
        }}
        onStart={(key) => {
          setDaySheet(null);
          const initial = session?.initial[key];
          if (initial === undefined) return;
          // Once this sheet has gone: the Start sheet can't open over it.
          startAfter.arm(() => {
            void startCard({ dayKey: key, controls: selection?.dayKey === key ? selection.controls : initial });
          });
        }}
        onDismissed={startAfter.dismissed}
        onReport={() => {
          setDaySheet(null);
          reportAfterSheet();
        }}
        onEditDay={(e) => {
          setDaySheet(null);
          navigation.navigate('WorkoutEditor', { routineId: e.routineId, from: 'Today', planDay: { planId: e.planId, dayIndex: e.dayIndex, scope: e.scope } });
        }}
        onPick={(key) => {
          setDaySheet(null);
          const was = selection?.dayKey ?? session?.nextKey ?? null;
          const name = session?.days.find((d) => d.key === key)?.name ?? '';
          pickDay(key);
          setToast({
            text: TODAY_V2_COPY.doToday(name),
            action: PB_COPY.undo,
            onAction: () => {
              setToast(null);
              if (was !== null) pickDay(was);
            },
          });
        }}
        onClose={() => {
          setDaySheet(null);
        }}
        onChanged={() => {
          changed();
          reloadSession();
        }}
        onToast={setToast}
      />
      <TodayPickSheet
        visible={pickSheet}
        rows={pickRows}
        others={session === null ? [] : session.others.map((d) => ({ key: d.key, name: d.name, selected: restDay === null && d.key === selectedKey }))}
        onPick={(key) => {
          setPickSheet(false);
          pickDay(key);
        }}
        onBuild={() => {
          listAfter.arm(buildYourOwn);
          setPickSheet(false);
        }}
        onPastLog={() => {
          listAfter.arm(() => {
            setPastLog(true);
          });
          setPickSheet(false);
        }}
        onActivity={() => {
          listAfter.arm(() => {
            setActivitySheet({ activity: null });
          });
          setPickSheet(false);
        }}
        onClose={() => {
          setPickSheet(false);
        }}
      />
      <BehindChoiceSheet
        visible={behindSheet && behindChoices !== null}
        choices={behindChoices}
        selected={behindChoice}
        coach={reach === 'ok'}
        busy={behindBusy}
        onChoose={(c) => {
          if (reach === 'ok') void askBehind(c);
          else setBehindChoice(c);
        }}
        onApply={() => void applyBehind()}
        onSkip={dismissBehind}
        onReport={() => {
          setBehindSheet(false);
          reportAfterSheet();
        }}
        onDismissed={startAfter.dismissed}
        onClose={() => {
          setBehindSheet(false);
        }}
      />
      <BehindSheet
        offer={behindOffer}
        busy={behindBusy}
        onApply={() => void applyBehind()}
        onSkip={dismissBehind}
        onReport={() => {
          setBehindSheet(false);
          reportAfterSheet();
        }}
        onDismissed={startAfter.dismissed}
        onClose={() => {
          setBehindSheet(false);
        }}
      />
      <PlanActionSheet
        sheet={planSheet?.sheet ?? null}
        onPrimary={() => {
          const row = planSheet?.row;
          setPlanSheet(null);
          if (row !== undefined) goPlanTarget(row);
        }}
        onClose={() => {
          setPlanSheet(null);
        }}
      />
      <OfferSheet
        visible={offerSheet}
        offer={offerView}
        onClose={() => {
          setOfferSheet(false);
        }}
      />
      <ShowOnTodaySheet
        visible={healthSheet}
        shows={healthShows}
        onChange={(next) => {
          updatePrefs({ todayHealth: next });
        }}
        onClose={() => {
          setHealthSheet(false);
        }}
      />
      <LogPastWorkoutSheet
        visible={pastLog}
        onClose={() => {
          setPastLog(false);
        }}
      />
      <TimeDetailSheet
        visible={timeDetail && view?.time?.note != null}
        minutes={view?.time?.minutes ?? 0}
        lines={view?.time?.lines ?? []}
        undoMinutes={view?.time?.undoMinutes ?? null}
        onUndo={(minutes) => {
          if (view?.edited != null) void editedTime(minutes);
          else act({ kind: 'minutes_to', minutes });
        }}
        onClose={() => {
          setTimeDetail(false);
        }}
        carry={view?.carry == null ? null : { state: view.carry.state, lines: view.carry.lines }}
        onCarry={(choice) => void carryOver(choice)}
      />
      {alertsAsk.sheet}
      {startSheet.sheet}
      {report.sheet}
      {deleted.toast ? (
        <DeleteToastView state={deleted} />
      ) : toast ? (
        <Toast icon="info.circle" text={toast.text} {...(toast.action ? { action: toast.action } : {})} {...(toast.onAction ? { onAction: toast.onAction } : {})} />
      ) : null}
      {finishFor ? (
        <FinishSheet
          aggregate={finishFor}
          visible={finishVisible}
          onClose={() => {
            setFinishVisible(false);
          }}
          onFinished={(id) => {
            afterDismiss.arm(() => {
              setFinishFor(null);
              navigation.navigate('Summary', { sessionId: id });
            });
            setFinishVisible(false);
            changed();
          }}
          onDismissed={afterDismiss.dismissed}
          onDiscard={() => {
            const target = finishFor;
            const ask = discardConfirmation(target);
            const go = () => {
              void services.workout.dispatch(target.session.id, discardCommand(ask, { opId: newUuid(), at: services.now() })).then((r) => {
                if (!r.ok) {
                  setFinishFor(null);
                  setError(r.error.code === 'stale_version' || r.error.code === 'discard_unconfirmed' ? 'The workout changed. Check it and try again.' : `Couldn’t discard: ${r.error.message}`);
                  reload();
                  return;
                }
                afterDismiss.arm(() => {
                  setFinishFor(null);
                  setToast({ text: 'Workout discarded' });
                });
                setFinishVisible(false);
                changed();
              });
            };
            if (!ask.required) {
              go();
              return;
            }
            Alert.alert('Discard this workout?', ask.message, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Discard', style: 'destructive', onPress: go },
            ]);
          }}
          onStale={reload}
        />
      ) : null}
    </View>
  );
}

/** Resume / stale hero: tracked label, title, quiet lines, then the actions (today.md, unchanged). */
function Hero({ label, title, lines, children }: { label: string; title: string; lines: readonly (string | null)[]; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['6'] }}>
      <HeroHeader eyebrow={label} title={title} lines={lines} link={null} />
      <View style={{ gap: theme.space['4'] }}>{children}</View>
    </View>
  );
}

const ROW_ICON: Record<ResumeRow['status'], { icon: SymbolName; color: 'status.done' | 'accent' | 'text.tertiary' }> = {
  done: { icon: 'checkmark.circle.fill', color: 'status.done' },
  now: { icon: 'arrowtriangle.right.fill', color: 'accent' },
  pending: { icon: 'circle', color: 'text.tertiary' },
  skipped: { icon: 'slash.circle', color: 'text.tertiary' },
};
const ROW_WORD: Record<ResumeRow['status'], string> = { done: 'Done', now: 'Now', pending: 'Not started', skipped: 'Skipped' };
const DETAIL_CAP = 5;

interface DetailRow {
  key: string;
  title: string;
  detail: string;
  status: ResumeRow['status'];
  onPress: () => void;
}

/** Resume progress (premium-feel §2.3): one row per exercise with a status icon and words, ≥ 52 pt; `+2 more`. */
function DetailList({ rows }: { rows: readonly DetailRow[] }) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  if (rows.length === 0) return null;
  const shown = expanded ? rows : rows.slice(0, DETAIL_CAP);
  const hidden = rows.length - shown.length;
  return (
    <View>
      {shown.map((r, i) => (
        <FadeIn key={r.key} motion={i >= DETAIL_CAP ? listEnterMotion(i - DETAIL_CAP, theme.a11y.reduceMotion) : null}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${r.title}, ${ROW_WORD[r.status]}, ${r.detail}`}
            accessibilityHint="Resumes the workout on this exercise"
            onPress={r.onPress}
            style={({ pressed }) => ({ minHeight: theme.target.workout.height, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], backgroundColor: pressed ? theme.colors['bg.surface'] : 'transparent' })}
          >
            <Icon name={ROW_ICON[r.status].icon} color={ROW_ICON[r.status].color} size={16} />
            <RowText title={r.title} detail={r.detail} titleColor={r.status === 'pending' || r.status === 'skipped' ? 'text.secondary' : 'text.primary'} titleWeight={r.status === 'now' ? '600' : '400'} />
          </Pressable>
        </FadeIn>
      ))}
      {hidden > 0 ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <TextButton
            label={`+${String(hidden)} more`}
            tone="secondary"
            onPress={() => {
              setExpanded(true);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * (Ben, 28 Oct) This week's tiles while a workout is open: read on focus, and again whenever data changes (a plan
 * switched between Set days and Any days, a set logged). Reads only. Null: no workout open, or not read yet.
 */
function useOpenWorkoutWeek(active: SessionAggregate | null): { tiles: WeekTile[]; block: TodaySessionData['block'] } | null {
  const services = useServices();
  const version = useDataVersion();
  const [value, setValue] = useState<{ tiles: WeekTile[]; block: TodaySessionData['block'] } | null>(null);
  const sessionId = active?.session.id ?? null;
  const pd = active?.session.planDay;
  const planId = pd?.planId ?? null;
  const dayIndex = pd?.dayIndex ?? null;
  const title = active?.session.routineName ?? null;
  useFocusEffect(
    useCallback(() => {
      if (sessionId === null) {
        setValue(null);
        return;
      }
      let alive = true;
      void services.todaySession
        .weekWhileOpen({ planDay: planId === null || dayIndex === null ? null : { planId, dayIndex }, title: title ?? 'Workout' })
        .then(
          (v) => {
            if (alive) setValue(v);
          },
          () => undefined,
        );
      return () => {
        alive = false;
      };
    }, [services, version, sessionId, planId, dayIndex, title]),
  );
  return sessionId === null ? null : value;
}

/**
 * Today's session data (`todaySession.load()`), apart from the rest of the screen (review S1). Read on focus when
 * `enabled`, cached by the data version, the reload tick and the hour (so a new day re-reads), never while a workout
 * is open. An unreadable plan only hides the card (null), it never blocks Today or Start.
 */
function useTodaySessionData(enabled: boolean): [TodaySessionData | null, () => void, boolean] {
  const services = useServices();
  const version = useDataVersion();
  const [tick, setTick] = useState(0);
  const [value, setValue] = useState<TodaySessionData | null>(null);
  // A failed read says so (Couldn't load · Try again), never `No plan` (review planview S5, as Library).
  const [failed, setFailed] = useState(false);
  const cache = useRef<{ key: string; value: TodaySessionData | null; failed: boolean } | null>(null);
  const reload = useCallback(() => {
    setTick((t) => t + 1);
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const key = `${String(version)}|${String(tick)}|${services.now().utc.slice(0, 13)}`;
      if (cache.current?.key === key) {
        setValue(cache.current.value);
        setFailed(cache.current.failed);
        return;
      }
      let alive = true;
      void services.todaySession
        .load()
        .then(
          (v) => ({ v, bad: false }),
          () => ({ v: null, bad: true }),
        )
        .then(({ v, bad }) => {
          cache.current = { key, value: v, failed: bad };
          if (alive) {
            setValue(v);
            setFailed(bad);
          }
        });
      return () => {
        alive = false;
      };
    }, [services, version, tick, enabled]),
  );
  return [value, reload, failed];
}
