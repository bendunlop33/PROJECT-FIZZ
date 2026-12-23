import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { checkRoutineName, effortWordOf, isRecordSet, startMoveWrite, summaryEditableSets, SUMMARY_VS_LAST_SHOWN, summaryHighlights, summaryPlanLine, summaryVolume, summaryTimeBounds, summaryTimeline, timingUndoCommand, toIso, toMs, type StartMove, type SummaryHighlight, type WorkoutSummary } from '@fizz/domain';
import type { SessionAggregate } from '@fizz/schemas';
import { nextTargetTapOpId } from '@fizz/coach';
import { readTextCoachState } from '@fizz/providers';

import { coachConnectionPorts } from '../../ai/coach-connection-ports';
import { summaryCoachView } from '../../ai/coach-connection-view';
import { arrowParts, foldNextTime, NEXT_LINE_COPY, nextTimeView, unchangedText, type NextTimeRowView, type NextTimeTap } from '../../coach/next-time-view';
import { FeelRow } from '../../reviews/FeelRow';
import { useAx } from '../../progress/components';
import { WorkoutReviewDetail, WorkoutReviewHero } from '../../reviews/ui/WorkoutReviewCard';
import { nowMs as clockNow } from '../../clock';
import { haptic } from '../../device/haptics';
import { newUuid } from '../../device/runtime';
import { formatCalendarDate, formatShortDate, formatTime } from '../../format/dates';
import { popToTabs, popToToday } from '../../navigation/actions';
import type { RootStackParams } from '../../navigation/types';
import type { WorkoutPresence } from '../../services/history-services';
import { useKeptSkips } from '../../device/use-kept-skip';
import { firstTime, useDataChanged, useScreenData, useServices } from '../../shell/context';
import { finishMotion, listEnterMotion, shouldPlayFinish, TIMING, useTheme } from '../../theme';
import { AppText, BottomBar, DelayedFade, FadeIn, RevealOnce, ChecklistRow, HeroHeader, Icon, KeyboardScrollView, LinkLine, PrimaryButton, SecondaryButton, SheetKeyboardAvoidingView, StatusLine, TextButton, TEXT_PRESSED_OPACITY, Toast, Trophy } from '../../ui';
import { summaryDoneRows, summaryMenu, summarySavedLine, summaryShownRows, type SummaryMenuId } from '../../workout/summary-view';
import { createAfterDismiss } from '../../workout/after-dismiss';
import { PlanChangeCard } from '../coach/PlanChangeCard';
import { NameSheet } from '../routines/NameSheet';
import { useSaveToWorkouts } from '../routines/SaveWorkoutSheet';
import { LIBRARY_COPY_UI } from '../../workout/library-view';
import { planChangeText, planChangeUndoOpId, type KeepMainLiftView, type KeepNextTimeView } from '../../builder/builder-service';
import { DELETE_COPY, deletedToastText, restoredToastText, summaryCanDelete } from '../../history/delete-view';
import { handOffDeleteToast } from '../../history/toast-handoff';
import { DeletedWorkoutView } from './DeletedWorkoutView';
import { WorkoutTimesRows, type WorkoutTimes } from './WorkoutTimesRows';
import { LinkedActivityRow } from './LinkedActivityRow';
import { PlanDayAskRow } from './PlanDayAskRow';
import { HEALTH_COPY } from '../../health/health-view';
import { painClearConfirm, painClearedToast } from '../../workout/pain-clear';

/**
 * Workout summary (workout-summary.md). Shown only after `finishWorkout`
 * committed. Facts first; `Next time` from the built-in rule, tagged with
 * its source; the pain or illness he reported; the on-phone backup line.
 * The coach has no summary turn in this build (ADR 0020 C8): the tag and the
 * note follow the real connection state and never claim a coach review.
 */
export function SummaryScreen() {
  const theme = useTheme();
  const ax = useAx();
  const changed = useDataChanged();
  const services = useServices();
  const keptSkips = useKeptSkips();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { sessionId, back = false, justFinished: finishedNow = false, editTimes = false } = useRoute<RouteProp<RootStackParams, 'Summary'>>().params;
  // (Ben, 27 Oct) `⋯ › Link activity from Health`: how many Health workouts could be linked, and the pick list.
  const [healthChoices, setHealthChoices] = useState(0);
  const [healthPicker, setHealthPicker] = useState(false);
  // Opened from Progress `Edit times`: the time correction shows at once, and closing it returns there (progress.md §2.3).
  const [times, setTimes] = useState(editTimes);
  const [choosePain, setChoosePain] = useState(false);
  const [toast, setToast] = useState<{ text: string; action?: string; onAction?: () => void } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      setToast(null);
    }, TIMING.undoToast);
    return () => {
      clearTimeout(t);
    };
  }, [toast]);
  // True while this Summary's own review runs (shows `Reviewing…` on Next time).
  const reviewing = useRef(false);
  // `Keep for next time?`: one tap at a time (Apply then Skip can't race).
  const [keepBusy, setKeepBusy] = useState(false);
  // (Ben, 27 Oct; redesign §E2) `Exercises · done` shows 3, then `N more`. (Ben, 22 Nov) Behind a tap on the title.
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  // (Ben, 22 Nov; Summary v2) `+N more` on Highlights and Vs last time, `+N unchanged` on Next time.
  const [moreHighlights, setMoreHighlights] = useState(false);
  const [moreVsLast, setMoreVsLast] = useState(false);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [data, reload] = useScreenData(async (s) => {
    // Keychain + settings file only, no network; a read failure counts as not connected.
    const coach = summaryCoachView(await readTextCoachState(coachConnectionPorts().ports).catch(() => null));
    const [summary, backup, painFlags, routines, planVsDone] = await Promise.all([s.workout.summary(sessionId, coach.coach), s.backups.getStatus(), s.pain.active(), s.routines.list().catch(() => []), s.workout.planVsDone(sessionId).catch(() => null)]);
    // `Save to Workouts` (routines.md §A2.6): once saved from here, the link reads `Saved · Legs ›`.
    const savedAs = routines.find((r) => r.createdFromSessionId === sessionId) ?? null;
    // D21: the coach's saved targets over the built-in rule's, and the summary turn's checked reply as the note.
    const [coachRows, stale, availability, turnNote, ruleRows, holdRows] = await Promise.all([s.coach.nextTargets(sessionId).catch(() => []), s.coach.staleNextTargets(sessionId).catch(() => new Set<string>()), s.coach.availability(), s.coach.summaryNote(sessionId).catch(() => null), s.coach.ruleResets(sessionId).catch(() => []), s.coach.ruleHolds(sessionId).catch(() => [])]);
    const nextTime = summary === null ? null : nextTimeView({ title: summary.title, builtIn: summary.nextTime, from: summary.nextFrom, coachRows, ruleRows, holdRows, stale, availability, reviewing: s.coach.summaryRunning(sessionId) !== null && reviewing.current });
    // A deleted (or purged) workout opens read-only with Restore (delete-workouts §3.2).
    // A presence read that fails offers no delete rather than one that would be refused (review r2 N2).
    const presence = await s.history.presence(sessionId).catch((): WorkoutPresence => ({ kind: 'hidden' }));
    // (workout-builder-v3 §2.8) The plan change this Start made (`Chest · bench updated · Undo`), stored with the session.
    const planChange = await s.builder.planChangeOf(sessionId).catch(() => null);
    // (Ben, 23 Oct, D1) `Keep for next time?`: only when the structure differs from the plan day or saved workout.
    const keep = await s.builder.keepNextTimeOf(sessionId).catch(() => null);
    // (Ben, 23 Oct) A main lift Ben swapped on Your workout: its own row, `Make <lift> the main lift for <day>?`.
    const mainLift = await s.builder.keepMainLiftOf(sessionId).catch(() => null);
    // Progress v3 (Ben, 21 Oct): new PBs at the tracked reps, the Lifts chart's definition. Local only.
    const newBests = await s.reviews.sessionBests(sessionId).catch(() => []);
    // (Ben, 22 Nov; Summary v2) The plan line and the volume arrow's comparable workout. Local only.
    const extras = await s.workout.summaryExtras(sessionId).catch(() => ({ plan: null, previousVolumeKg: null }));
    // (Ben, 10 Dec; backlog #154) The full aggregate, only for "Edit sets": which sets a done exercise has to correct.
    const aggregate = (await s.workout.load(sessionId).catch(() => null))?.aggregate ?? null;
    // (Ben, 22 Dec, ET11) After three Easier workouts in a row: one lighter-week proposal. Skip is remembered on this phone.
    const lighterWeek = await s.lighterWeek.offer(sessionId).catch(() => null);
    // (22 Dec, build-22dec S3) The after-workout review, or code's facts with an honest line. Never waited for.
    const review = { view: await s.workoutReview.view(sessionId).catch(() => null), gender: await s.trainingReview.gender().catch(() => undefined) };
    return { review, lighterWeek, summary, backup, painFlags, savedAs, // The review above already says when the coach isn't there.
      coachNote: turnNote ?? (review.view === null ? coach.note : null), nextTime, presence, planVsDone, planChange, keep, mainLift, newBests, extras, aggregate };
  });
  // The one coach review after Finish (D21). It runs in the service, so leaving the Summary doesn't stop it;
  // its small changes are saved when it answers, until a workout starts from this one (CA10).
  useEffect(() => {
    if (!finishedNow) return;
    const run = services.coach.runSummaryTurn(sessionId);
    reviewing.current = true;
    reload();
    void run.finally(() => {
      reviewing.current = false;
      reload();
      changed();
    });
  }, [finishedNow, services, sessionId, reload, changed]);

  // The name sheets (premium-feel §2.6): one opId per sheet opening, so a double tap saves once.
  const [nameSheet, setNameSheet] = useState<'workout' | null>(null);
  const [nameVisible, setNameVisible] = useState(false);
  const nameOp = useRef(newUuid());
  const [nameAfter] = useState(() => createAfterDismiss());
  /** One op ID per Delete intent on this screen (a retry after a failure reuses it). */
  const deleteOp = useRef(newUuid());
  const openName = (kind: 'workout') => {
    nameOp.current = newUuid();
    setNameSheet(kind);
    setNameVisible(true);
  };

  // `Save to Workouts` (WL6): any finished workout, one sheet; Undo deletes the new workout.
  const saveSheet = useSaveToWorkouts(
    (made) => {
      changed();
      reload();
      setToast({
        text: LIBRARY_COPY_UI.savedToWorkouts,
        action: LIBRARY_COPY_UI.undo,
        onAction: () => {
          setToast(null);
          void services.routines.remove({ routineId: made.id, expectedVersion: made.version, opId: newUuid() }).then((u) => {
            if (!u.ok) setToast({ text: u.message });
            changed();
            reload();
          });
        },
      });
    },
    () => {
      setToast({ text: LIBRARY_COPY_UI.nothingToSave });
    },
  );

  const done = () => {
    if (back && navigation.canGoBack()) navigation.goBack();
    else navigation.dispatch(popToToday());
  };

  // The finish moment (premium-feel §6): one `haptic.finish` when a just-finished workout's summary
  // first shows, after the commit. Only when Finish itself opened it (review B2): a later visit from Today
  // or Progress is static. Never for a discard (no summary).
  const endedUtc = data.state === 'ready' ? (data.value.summary?.endedAtUtc ?? null) : null;
  const [justFinished] = useState(() => finishedNow);
  const [playedFinish] = useState(() => new Set<string>());
  useEffect(() => {
    if (endedUtc === null) return;
    const fresh = justFinished && clockNow() - toMs(endedUtc) < 5 * 60_000;
    if (shouldPlayFinish({ sessionStatus: 'finished', justFinished: fresh, played: playedFinish, sessionId }) && firstTime(`summary-success:${sessionId}`)) {
      playedFinish.add(sessionId);
      haptic('finish');
    }
  }, [endedUtc, sessionId, justFinished, playedFinish]);
  // The check draws and the title fades only for the moment itself; a later visit is static.
  const finish = finishMotion(theme.a11y.reduceMotion || !justFinished);
  /** Facts and rows follow the title (`motion.listEnter`), only in the finish moment itself. */
  const follow = (i: number) => {
    const m = finish.strokeMs > 0 ? listEnterMotion(i, theme.a11y.reduceMotion) : null;
    return m === null ? null : { ...m, delayMs: m.delayMs + finish.titleDelayMs + finish.titleFadeMs };
  };

  if (data.state === 'loading') return <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'] }} />;
  if (data.state === 'ready' && (data.value.presence.kind === 'deleted' || data.value.presence.kind === 'gone')) {
    const p = data.value.presence;
    return <DeletedWorkoutView summary={p.kind === 'deleted' ? data.value.summary : null} goneOn={p.kind === 'deleted' ? p.goneOn : null} version={p.kind === 'deleted' ? p.version : null} onDone={done} />;
  }
  if (data.state === 'error' || data.value.summary === null) {
    // Never a blank full-screen modal (review S2): say so, offer a retry and a way out.
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'], paddingTop: insets.top + theme.space['4'], paddingHorizontal: theme.components.screenMargin, gap: theme.space['4'] }}>
        <StatusLine
          icon="exclamationmark.triangle"
          tone="warning"
          text={data.state === 'error' ? 'Couldn’t show this summary.' : 'This workout wasn’t found.'}
          detail={data.state === 'error' ? `Your workout is saved. ${data.message}` : null}
        />
        {data.state === 'error' ? <SecondaryButton label="Try again" onPress={reload} /> : null}
        <TextButton label="Done" onPress={done} />
      </View>
    );
  }
  const { summary: sum, backup, painFlags, savedAs, coachNote, nextTime, presence, aggregate } = data.value;
  const canDelete = summaryCanDelete(presence);

  const openSave = () => void saveSheet.open({ kind: 'session', sessionId }, sum.storedName ?? null);

  /**
   * (Ben, 10 Dec; backlog #154) `Edit` on a done exercise: its logged sets, each opening `EditSet` (the live
   * workout's own correction sheet, rule 2); `Add a set` for one done but never logged, straight to `completed`
   * with the last set's values, then straight into `EditSet` to put them right.
   */
  function openEditSets(e: { sessionExerciseId: string; name: string }) {
    if (!aggregate) return;
    const sets = summaryEditableSets(aggregate, e.sessionExerciseId);
    const options = [...sets.map((x) => `${x.stepName} · ${x.text}`), 'Add a set', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: e.name, options, cancelButtonIndex: options.length - 1 }, (i) => {
      const picked = sets[i];
      if (picked) {
        navigation.navigate('EditSet', { sessionId, setId: picked.setId });
        return;
      }
      if (i !== options.length - 2) return;
      const opId = newUuid();
      const newSetId = newUuid();
      void services.workout.addForgottenSet({ sessionId, sessionExerciseId: e.sessionExerciseId, opId, newSetId }).then((r) => {
        changed();
        if (!r.ok) {
          setToast({ text: r.error.message });
          reload();
          return;
        }
        navigation.navigate('EditSet', { sessionId, setId: newSetId });
      });
    });
  }
  /**
   * (Ben, 27 Oct; redesign §E2) `⋯`: Edit times, Save as workout (until saved), Rename, Link activity from Health,
   * Delete workout (delete-workouts §2.2; the tap is the confirmation, Undo comes as a toast where Ben lands).
   */
  const menuRun: Record<SummaryMenuId, () => void> = {
    edit_times: () => {
      setTimes(true);
    },
    save: openSave,
    rename: () => {
      openName('workout');
    },
    link_health: () => {
      setHealthPicker(true);
    },
    delete: () => void deleteThis(),
  };
  const moreItems = summaryMenu({ dateOnly: sum.dateOnly !== null, saved: savedAs !== null, canDelete, healthChoices, linkLabel: HEALTH_COPY.linkFromHealth }).map((m) => ({ ...m, run: menuRun[m.id] }));
  function openMenu() {
    const options = [...moreItems.map((m) => m.label), DELETE_COPY.cancel];
    const destructive = moreItems.findIndex((m) => m.destructive === true);
    ActionSheetIOS.showActionSheetWithOptions({ options, ...(destructive >= 0 ? { destructiveButtonIndex: destructive } : {}), cancelButtonIndex: moreItems.length }, (i) => {
      moreItems[i]?.run();
    });
  }
  async function deleteThis() {
    const r = await services.history.deleteWorkouts([{ sessionId, expectedVersion: sum.sessionVersion }], deleteOp.current, { from: 'opened' });
    if (!r.ok) {
      if (r.kind === 'stale') deleteOp.current = newUuid();
      setToast({ text: r.message });
      reload();
      return;
    }
    const row = { title: sum.title, startedAtUtc: sum.startedAtUtc, tz: sum.tz, localDate: sum.dateOnly, source: sum.source, sessionId, version: sum.sessionVersion, gymName: sum.gymName ?? '', sets: sum.facts.workingSets };
    handOffDeleteToast({ text: deletedToastText([row], services.now().tz), undo: r.refs.map((x) => ({ sessionId: x.sessionId, expectedVersion: x.version })), restoredText: restoredToastText([row], services.now().tz) });
    changed();
    done();
  }

  async function tapNext(row: NextTimeRowView, tap: NextTimeTap) {
    // (Ben, 23 Oct) The built-in rule's own reset: Apply / Skip, then Undo. Offline too.
    // (Ben, 22 Nov) A built-in rule change's own Undo / Redo. Offline too; versioned, one op ID per tap.
    const hold = row.hold;
    if (hold !== undefined) {
      const r = await services.coach.tapRuleHold(sessionId, hold, tap).catch(() => null);
      if (r === null) setToast({ text: 'Couldn’t save.' });
      else if (r.status === 'not_possible') setToast({ text: r.reason === 'used' ? 'Already used.' : 'Changed since. Check it again.' });
      reload();
      changed();
      return;
    }
    const reset = row.reset;
    if (reset !== undefined) {
      const r = await services.coach.tapRuleReset(sessionId, reset, tap).catch(() => null);
      if (r === null) setToast({ text: tap === 'undo' ? 'Couldn’t undo.' : 'Couldn’t save.' });
      else if (r.status === 'not_possible') setToast({ text: r.reason === 'used' ? 'Already used.' : 'Changed since. Check it again.' });
      reload();
      changed();
      return;
    }
    if (row.row === null) return;
    // One opId per tap on this version of the row: a double tap replays instead of reading as `Changed since`.
    const r = await services.coach.tapNextTarget(row.row, tap, nextTargetTapOpId(row.row, tap)).catch(() => null);
    if (r === null) setToast({ text: tap === 'undo' ? 'Couldn’t undo.' : 'Couldn’t save.' });
    else if (r.status === 'not_possible') setToast({ text: r.reason === 'used' ? 'Already used.' : 'Changed since. Check it again.' });
    reload();
    changed();
  }
  async function renameWorkout(name: string): Promise<string | null> {
    const before = sum.storedName;
    const r = await services.workout.dispatch(sessionId, { type: 'rename_session', at: services.now(), opId: nameOp.current, name, expectedVersion: sum.sessionVersion });
    if (!r.ok) {
      if (r.error.code === 'stale_version') reload();
      return r.error.code === 'stale_version' ? 'The workout changed. Check it and try again.' : r.error.message;
    }
    const version = r.aggregate.session.version;
    nameAfter.arm(() => {
      setNameSheet(null);
      setToast({
        text: `Renamed to ${name}`,
        action: 'Undo',
        onAction: () => {
          setToast(null);
          void services.workout.dispatch(sessionId, { type: 'rename_session', at: services.now(), opId: newUuid(), name: before, expectedVersion: version }).then((u) => {
            if (!u.ok) setToast({ text: `Couldn’t undo: ${u.error.message}` });
            changed();
            reload();
          });
        },
      });
    });
    setNameVisible(false);
    changed();
    reload();
    return null;
  }

  /** `Keep for next time?` and the main-lift offer: one tap at a time (Apply then Skip can't race). */
  const keepTap = (run: () => Promise<{ ok: true } | { ok: false; message: string }>) => {
    if (keepBusy) return;
    setKeepBusy(true);
    void run()
      .catch(() => ({ ok: false as const, message: 'Couldn’t save. Try again.' }))
      .then((r) => {
        setKeepBusy(false);
        if (!r.ok) setToast({ text: r.message });
        changed();
        reload();
      });
  };

  const pvd = data.value.planVsDone;
  const review = data.value.review;
  // (Ben, 22 Nov; Summary v2) Every value from the domain; the screen lays them out.
  const volume = summaryVolume({ volume: sum.volume, previousVolumeKg: data.value.extras.previousVolumeKg });
  const planLine = summaryPlanLine(data.value.extras.plan);
  const highlights = summaryHighlights({ order: sum.exercises, bests: data.value.newBests, records: sum.recordItems, plan: pvd?.rows ?? null });
  const shownHighlights = moreHighlights ? [...highlights.shown, ...highlights.more] : highlights.shown;
  const vsShown = moreVsLast ? sum.vsLast : sum.vsLast.slice(0, SUMMARY_VS_LAST_SHOWN);
  const vsMore = moreVsLast ? 0 : sum.vsLast.length - vsShown.length;
  const fold = foldNextTime(nextTime?.rows ?? []);
  const nextRows = showUnchanged ? [...fold.changed, ...fold.unchanged] : fold.changed;
  const unchanged = showUnchanged ? null : unchangedText(fold.unchanged.length);
  const doneRows = summaryShownRows(summaryDoneRows(sum.exercises, pvd?.rows ?? null), showAll);
  const flaggedHere = painFlags.filter((f) => sum.exercises.some((e) => e.exerciseId === f.exerciseId));
  const tz = sum.tz;
  const range = `${formatTime(toMs(sum.startedAtUtc), tz)}–${sum.endedAtUtc ? formatTime(toMs(sum.endedAtUtc), tz) : ''}`;
  const edited = sum.timingEdited.end ? ' (end time edited)' : sum.timingEdited.start ? ' (start time edited)' : '';
  const failed = backup.onPhone.state === 'failed';
  const effort = effortWordOf(data.value.aggregate?.session.startChoice).effort ?? null;
  const when = [...(sum.dateOnly !== null ? [formatCalendarDate(sum.dateOnly), 'date only'] : [formatShortDate(toMs(sum.startedAtUtc), tz), `${range}${edited}`, sum.gymName?.includes('→') === true ? sum.gymName : null])].filter(Boolean).join(' · ');
  const headLines = [effort === null ? when : `${when} · ${effort}`, planLine];
  const savedLine = summarySavedLine(sum.endedAtUtc === null ? null : toMs(sum.endedAtUtc), (ms) => formatTime(ms, tz));
  const mainLift = data.value.mainLift;
  const keep = data.value.keep;
  const nextOpen = nextTime !== null || mainLift !== null || keep !== null;

  // (Ben, 21 Nov) The top inset is outside the scroll view, so scrolled content never draws under the status bar.
  return (
    <SheetKeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'], paddingTop: insets.top }} testID="summary-root">
      <KeyboardScrollView testID="summary-scroll" contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingTop: theme.space['3'], paddingHorizontal: theme.components.screenMargin, paddingBottom: theme.space['8'], gap: theme.space['5'] }}>
        {/* (Ben, 27 Oct; redesign §E2) The Saved line and ⋯: the check draws once (premium-feel §6), then the review fades in. */}
        <View style={{ gap: theme.space['1'] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }} accessible accessibilityLabel={`${savedLine} on this phone`}>
              <RevealOnce durationMs={finish.strokeMs} size={14} background={theme.colors['bg.canvas']}>
                <Icon name="checkmark.circle.fill" color="status.done" size={14} />
              </RevealOnce>
              <AppText variant="callout" color="text.secondary" numeric>
                {savedLine}
              </AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More"
              accessibilityActions={moreItems.map((m) => ({ name: m.label, label: m.label }))}
              onAccessibilityAction={(e) => {
                moreItems.find((m) => m.label === e.nativeEvent.actionName)?.run();
              }}
              onPress={openMenu}
              style={({ pressed }) => ({ minWidth: theme.target.min.width, minHeight: theme.target.min.height, alignItems: 'center', justifyContent: 'center', opacity: pressed ? TEXT_PRESSED_OPACITY : 1 })}
            >
              <Icon name="ellipsis" color="text.secondary" size={20} />
            </Pressable>
          </View>
          {failed ? (
            <LinkLine
              accessibilityLabel="Backup didn’t save. Open Data and backup."
              onPress={() => {
                navigation.dispatch(popToTabs({ screen: 'Profile', params: { screen: 'DataBackup', initial: false } }));
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
                <Icon name="exclamationmark.triangle" color="status.warning" size={16} />
                <AppText variant="callout">Backup didn’t save ›</AppText>
              </View>
            </LinkLine>
          ) : null}
          <DelayedFade delayMs={finish.titleDelayMs} durationMs={finish.titleFadeMs}>
            <View style={{ gap: theme.space['1'] }}>
              {/* A date-only (imported) workout shows its date and nothing else about time (rule 6). */}
              {/* (Ben, 22 Nov; Summary v2) `Pull B done`; tap: what he did, exercise by exercise. */}
              {review.view !== null ? (
                <WorkoutReviewHero
                  view={review.view}
                  record={review.view.win !== null && isRecordSet(review.view.win, data.value.newBests, sum.recordItems)}
                  gender={review.gender}
                  expanded={showDone}
                  reload={reload}
                  onTitle={() => {
                    setShowDone((v) => !v);
                  }}
                  effort={effort}
                  lines={[when, planLine]}
                />
              ) : (
                <Pressable
                    testID="summary-title"
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showDone }}
                    accessibilityHint="Shows the exercises done"
                    onPress={() => {
                      setShowDone((v) => !v);
                    }}
                  >
                    <HeroHeader
                      title={`${sum.title} done`}
                      titleLines={2}
                      lines={[...headLines, [...(sum.facts.activeMs === null ? [] : [`${String(Math.round(sum.facts.activeMs / 60_000))} min`]), `${String(sum.facts.workingSets)} ${sum.facts.workingSets === 1 ? 'set' : 'sets'}`].join(', ')]}
                    />
                  </Pressable>
              )}
              {savedAs !== null ? (
                <LinkLine
                  accessibilityLabel={`Saved to Workouts as ${savedAs.name}. Opens it.`}
                  onPress={() => {
                    navigation.navigate('BuilderWorkout', { open: { kind: 'routine', routineId: savedAs.id }, back: 'Summary' });
                  }}
                >
                  <AppText variant="callout" color="text.secondary">
                    {LIBRARY_COPY_UI.savedLink(savedAs.name)}
                  </AppText>
                </LinkLine>
              ) : null}
            </View>
          </DelayedFade>
        </View>

        {showDone && doneRows.shown.length > 0 ? (
          // (Ben, 30 Oct; redesign §E2) What he just did, before Next time: one line per exercise.
          <View>
            <Heading title="Exercises · done" />
            {doneRows.shown.map((e, i) => (
              <View key={e.key} style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: i === 0 ? 0 : theme.dividerWidth, borderColor: theme.colors['border.divider'], marginTop: i === 0 ? theme.space['1'] : 0 }}>
                {/* The exercise's history (progress.md §2.7, slice B): its series, with this workout's point selected. */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={e.spoken}
                  accessibilityHint="Opens this exercise’s history"
                  onPress={() => {
                    navigation.navigate('ExerciseProgress', { exerciseId: e.exerciseId, sessionId, sessionExerciseId: e.sessionExerciseId, name: e.name });
                  }}
                  style={({ pressed }) => ({ flex: 1, minHeight: theme.target.min.height, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], opacity: pressed ? 0.6 : 1 })}
                >
                  {/* The name gives way first; the numbers keep their width (up to most of the row). */}
                  <AppText variant="body" numberOfLines={1} ellipsizeMode="tail" style={{ flex: 1, flexShrink: 1 }}>
                    {e.name}
                  </AppText>
                  {e.line !== '' ? (
                    <AppText variant="callout" numeric numberOfLines={1} ellipsizeMode="tail" style={{ flexShrink: 0, maxWidth: '70%' }}>
                      {e.line}
                    </AppText>
                  ) : null}
                  {e.aside !== '' ? (
                    <AppText variant="callout" color="text.secondary" numeric numberOfLines={1} style={{ flexShrink: 0 }}>
                      {e.aside}
                    </AppText>
                  ) : null}
                </Pressable>
                {aggregate ? (
                  <CompactAction a={{ label: 'Edit', accessibilityLabel: `Edit ${e.name}’s sets`, tone: 'secondary', onPress: () => { openEditSets(e); } }} />
                ) : null}
              </View>
            ))}
            {doneRows.more !== null ? (
              <View style={{ alignSelf: 'flex-start' }}>
                <TextButton
                  label={doneRows.more}
                  tone="secondary"
                  onPress={() => {
                    setShowAll(true);
                  }}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {/* (22 Dec, build-22dec S3) The review's one comparison, change or question; then Next time and how it felt. */}
        {review.view !== null ? <WorkoutReviewDetail view={review.view} record={review.view.win !== null && isRecordSet(review.view.win, data.value.newBests, sum.recordItems)} reload={reload} /> : null}

        {nextOpen ? (
          // (Ben, 22 Nov; Summary v2) Only what changes, the new value bold, each row its own Undo; Why? behind a tap on
          // the row. The rest fold into `+N unchanged`. The coach's or the rule's offers to keep a change stay here.
          <View style={{ gap: theme.space['1'], borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
              <View style={{ flex: 1 }}>
                <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
                  Next time
                  {review.view?.nextTime?.builtIn === true ? <AppText variant="callout" color="text.secondary">{'  built-in'}</AppText> : null}
                </AppText>
              </View>
              {nextTime?.undoAll != null ? (
                <TextButton
                  label="Undo all"
                  tone="secondary"
                  onPress={() => {
                    const all = nextTime.undoAll;
                    if (all === null) return;
                    void services.coach
                      .undoNextTargets(all.actionId, all.rows)
                      .catch(() => ({ ok: false }))
                      .then((r) => {
                        if (!r.ok) setToast({ text: 'Couldn’t undo.' });
                        reload();
                        changed();
                      });
                  }}
                />
              ) : null}
            </View>
            {nextTime?.status != null ? (
              <AppText variant="callout" color="text.secondary">
                {nextTime.status}
              </AppText>
            ) : null}
            {nextTime?.emptyText != null ? (
              <AppText variant="callout" color="text.secondary">
                {nextTime.emptyText}
              </AppText>
            ) : null}
            {nextRows.length > 0 || unchanged !== null ? (
              <View>
                {nextRows.map((r, i) => (
                  <NextRow key={r.key} first={i === 0} row={r} onTap={(tap) => void tapNext(r, tap)} />
                ))}
                {unchanged !== null ? <MoreLink label={unchanged} onPress={() => { setShowUnchanged(true); }} /> : null}
              </View>
            ) : null}
            {mainLift !== null ? (
              <MainLiftRow
                view={mainLift}
                busy={keepBusy}
                onTap={(tap) => {
                  keepTap(() => (tap === 'undo' ? services.builder.undoKeepMainLift(sessionId) : services.builder.keepMainLift(sessionId, tap)));
                }}
              />
            ) : null}
            {keep !== null ? (
              <KeepRow
                view={keep}
                busy={keepBusy}
                onTap={(tap) => {
                  keepTap(() => (tap === 'undo' ? services.builder.undoKeepNextTime(sessionId) : services.builder.keepNextTime(sessionId, tap)));
                }}
              />
            ) : null}
          </View>
        ) : null}

        {data.value.lighterWeek !== null && !keptSkips.isSkipped(data.value.lighterWeek.actionId) ? (
          <View testID="lighter-week" style={{ gap: theme.space['2'] }}>
            <Heading title="Lighter week?" />
            <PlanChangeCard
              record={data.value.lighterWeek}
              onChanged={changed}
            />
          </View>
        ) : null}

        {/* (Ben, 21 Oct; workout-builder-v3 §6.2) One tap, a weekly review fact. */}
        <FeelRow sessionId={sessionId} />

        {data.value.planChange !== null ? (
          <StatusLine
            icon="checkmark.circle"
            tone="info"
            text={planChangeText(data.value.planChange)}
            action={
              <TextButton
                label="Undo"
                onPress={() => {
                  const u = data.value.planChange;
                  if (u === null) return;
                  void services.builder.undoPlanChange(u, planChangeUndoOpId(sessionId)).then((r) => {
                    if (!r.ok) setToast({ text: r.message });
                    changed();
                    reload();
                  });
                }}
              />
            }
          />
        ) : null}

        {/* (Ben, 22 Dec) Minutes and sets are under the name; volume, with its change against the comparable workout, is one line that wraps at large text. */}
        {volume === null ? null : (
          <FadeIn motion={follow(0)}>
            <View testID="summary-volume" accessible accessibilityLabel={volume.spoken} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: theme.space['3'], borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: 16 }}>
              <AppText variant="callout" style={{ fontWeight: '600' }}>
                {volume.label}
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: theme.space['3'] }}>
                {volume.change !== null ? (
                  <AppText variant="callout" numeric color={volume.change.dir === 'up' ? 'status.done' : 'text.secondary'}>
                    {volume.change.text}
                  </AppText>
                ) : null}
                <AppText variant="callout" numeric style={{ fontWeight: '600' }}>
                  {volume.value}
                </AppText>
              </View>
            </View>
          </FadeIn>
        )}

        {/* (Ben, 27 Oct; apple-health.md §2.3; 22 Nov) The linked Health workout's real values, or `Link to this workout?`. */}
        <LinkedActivityRow
          sessionId={sessionId}
          variant="summary"
          pickerOpen={healthPicker}
          onPickerClose={() => {
            setHealthPicker(false);
          }}
          onChoices={setHealthChoices}
          onTimesChanged={reload}
        />

        {shownHighlights.length > 0 ? (
          // (Ben, 22 Nov) New bests (gold trophy, Progress's definition) and anything cut short (amber dashed ring).
          <FadeIn motion={follow(1)}>
            <View style={{ gap: theme.space['1'] }}>
              <Heading title="Highlights" />
              <SummaryCard>
                {shownHighlights.map((h, i) => {
                  // The highlight's key carries its exercise or session-exercise id (`best:<exerciseId>`,
                  // `rec:<exerciseId>`, `short:<sessionExerciseId>`): look up the matching exercise to open its history.
                  const id = h.key.slice(h.key.indexOf(':') + 1);
                  const match = sum.exercises.find((e) => e.exerciseId === id || e.sessionExerciseId === id);
                  return (
                    <TwoLineRow
                      key={h.key}
                      first={i === 0}
                      name={h.name}
                      meta={h.meta}
                      spoken={h.spoken}
                      lead={<HighlightRing kind={h.ring} />}
                      value={<AppText variant="callout" numeric numberOfLines={1} style={{ fontWeight: h.ring === 'best' ? '600' : '400' }}>{h.value}</AppText>}
                      {...(match
                        ? {
                            hint: 'Opens this exercise’s history',
                            onPress: () => {
                              navigation.navigate('ExerciseProgress', { exerciseId: match.exerciseId, sessionId, sessionExerciseId: match.sessionExerciseId, name: h.name });
                            },
                          }
                        : {})}
                    />
                  );
                })}
                {!moreHighlights && highlights.more.length > 0 ? <MoreLink label={`+${String(highlights.more.length)} more`} onPress={() => { setMoreHighlights(true); }} /> : null}
              </SummaryCard>
            </View>
          </FadeIn>
        ) : null}

        {vsShown.length > 0 ? (
          // (Ben, 22 Nov) Each exercise's best set today against the last time; a plain change, no single verdict.
          <View style={{ gap: theme.space['1'] }}>
            <Heading title="Vs last time" />
            <SummaryCard>
              {vsShown.map((r, i) => (
                <TwoLineRow
                  key={r.key}
                  first={i === 0}
                  name={r.name}
                  meta={r.last}
                  spoken={r.spoken}
                  hint="Opens this exercise’s history"
                  onPress={() => {
                    navigation.navigate('ExerciseProgress', { exerciseId: r.exerciseId, sessionId, sessionExerciseId: r.sessionExerciseId, name: r.name });
                  }}
                  value={
                    <View style={{ alignItems: ax ? 'flex-start' : 'flex-end' }}>
                      <AppText variant="callout" numeric numberOfLines={1} style={{ fontWeight: '600' }}>
                        {r.today}
                      </AppText>
                      <AppText variant="callout" numeric numberOfLines={1} style={SMALL} color={r.tone === 'better' ? 'status.done' : r.tone === 'less' ? 'status.warning' : 'text.secondary'}>
                        {r.change}
                      </AppText>
                    </View>
                  }
                />
              ))}
              {vsMore > 0 ? <MoreLink label={`+${String(vsMore)} more`} onPress={() => { setMoreVsLast(true); }} /> : null}
            </SummaryCard>
          </View>
        ) : null}

        {sum.checkIn ? (
          <View style={{ gap: theme.space['1'] }}>
            <AppText variant="body" numeric>
              {sum.checkIn.said}
            </AppText>
            {sum.checkIn.reasons ? (
              <AppText variant="callout" color="text.secondary">
                {sum.checkIn.reasons}
              </AppText>
            ) : null}
            {sum.checkIn.note ? (
              // The note exactly as given, never cut off (review S4).
              <AppText variant="callout" color="text.secondary">{`“${sum.checkIn.note}”`}</AppText>
            ) : null}
            {sum.checkIn.painNotFlagged ? (
              <StatusLine
                icon="exclamationmark.triangle"
                tone="warning"
                text="Pain mentioned · which movements?"
                action={
                  <TextButton
                    label="Choose movements"
                    onPress={() => {
                      setChoosePain(true);
                    }}
                  />
                }
              />
            ) : null}
          </View>
        ) : null}

        {flaggedHere.map((f) => (
          <StatusLine
            key={f.id}
            icon="exclamationmark.triangle"
            tone="warning"
            text={`Pain flag: ${f.exerciseName} · no increases`}
            action={
              <TextButton
                label="Clear"
                onPress={() => {
                  // Same confirm as the set card and Profile, plus Undo here (rule 9, review S4).
                  const c = painClearConfirm(f);
                  Alert.alert(c.title, undefined, [
                    { text: c.cancel, style: 'cancel' },
                    {
                      text: c.confirm,
                      onPress: () => {
                        void services.pain.clearConfirmed({ flagId: f.id, expectedVersion: f.version }).then((w) => {
                          const r = w.ok ? { ok: true, cleared: w.cleared ? [w.cleared] : [] } : { ok: false, cleared: [] };
                          changed();
                          if (!r.ok) {
                            setToast({ text: 'The pain flag wasn’t cleared. Try again.' });
                            return;
                          }
                          const t = painClearedToast(f.exerciseName);
                          setToast({
                            text: t.text,
                            action: t.action,
                            onAction: () => {
                              setToast(null);
                              void services.pain.undoClear(r.cleared).then((ok) => {
                                changed();
                                if (!ok) setToast({ text: 'Couldn’t undo: flag changed' });
                              });
                            },
                          });
                        });
                      },
                    },
                  ]);
                }}
              />
            }
          />
        ))}

        {/* (Ben, 28 Oct) An imported or past-logged workout the plan couldn't place for sure: `Count as Pull?` once. */}
        <PlanDayAskRow sessionId={sessionId} onToast={setToast} />

        <View style={{ gap: theme.space['1'] }}>
          {/* No orphan label (design pass 3.5): the heading only over a note. */}
          {coachNote !== null ? <Heading title="Coach note" /> : null}
          {coachNote !== null ? (
            <AppText variant="callout" color="text.secondary">
              {coachNote}
            </AppText>
          ) : null}
          {sum.dateOnly === null ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <TextButton
                label="Ask about this workout"
                tone="secondary"
                onPress={() => {
                  navigation.navigate('Coach', { entry: { kind: 'summary', sessionId } });
                }}
              />
            </View>
          ) : null}
        </View>

        {/* A 0-set workout was offered Discard in the finish sheet; discarding a finished one isn't in the domain yet. */}
      </KeyboardScrollView>
      {toast ? <Toast icon="info.circle" text={toast.text} {...(toast.action ? { action: toast.action } : {})} {...(toast.onAction ? { onAction: toast.onAction } : {})} /> : null}
      <BottomBar>
        <PrimaryButton label="Done" onPress={done} />
      </BottomBar>
      {nameSheet !== null ? (
        <NameSheet
          visible={nameVisible}
          title="Rename workout"
          buttonLabel="Save name"
          initialName={sum.title}
          check={(n) => Promise.resolve(checkRoutineName(n, []))}
          onSubmit={renameWorkout}
          onClose={() => {
            setNameVisible(false);
          }}
          onDismissed={nameAfter.dismissed}
        />
      ) : null}
      {saveSheet.sheet}
      <EditTimesSheet
        summary={sum}
        visible={times}
        onClose={() => {
          setTimes(false);
          if (editTimes) done();
        }}
        onSaved={(after, editOpId) => {
          setTimes(false);
          changed();
          if (editTimes) done();
          else reload();
          // (Ben, 25 Oct) Only times moved; one tap puts them back (on the version this edit made, rule 5).
          const undo = timingUndoCommand(after, editOpId, newUuid(), services.now());
          if (undo === null || editTimes) return;
          setToast({
            text: 'Times changed',
            action: 'Undo',
            onAction: () => {
              setToast(null);
              void services.workout.dispatch(sessionId, { ...undo, at: services.now() }).then((u) => {
                if (!u.ok) setToast({ text: u.error.code === 'stale_version' ? 'Couldn’t undo: changed since' : `Couldn’t undo: ${u.error.message}` });
                changed();
                reload();
              });
            },
          });
        }}
      />
      <PainChooseSheet
        summary={sum}
        visible={choosePain}
        onClose={() => {
          setChoosePain(false);
        }}
        onSaved={() => {
          setChoosePain(false);
          changed();
          reload();
        }}
      />
    </SheetKeyboardAvoidingView>
  );
}

/**
 * (Ben, 23 Oct, D1; one line, Ben 30 Oct) `Keep for next time?` as one line (`Swap Leg extension → Leg press`, `+1` when
 * more changed) with compact `Skip` / `Apply`; every change behind `Why?`. Once kept, `<day> updated` with `Undo`.
 * Values from the builder service only.
 */
function KeepRow({ view, busy, onTap }: { view: KeepNextTimeView; busy: boolean; onTap: (tap: 'apply' | 'skip' | 'undo') => void }) {
  if (view.state === 'kept') {
    return <StatusLine icon="checkmark.circle" tone="info" text={view.text} {...(view.canUndo ? { action: <TextButton label="Undo" disabled={busy} onPress={() => { onTap('undo'); }} /> } : {})} />;
  }
  const first = view.short[0] ?? view.lines[0] ?? KEEP_COPY.title;
  const more = view.short.length - 1;
  return (
    <OneLineRow
      text={more > 0 ? `${first} +${String(more)}` : first}
      spoken={`${KEEP_COPY.title} ${view.short.join(', ')}`}
      info={[KEEP_COPY.title, ...view.short]}
      actions={[
        { label: KEEP_COPY.skip, tone: 'secondary', disabled: busy, onPress: () => { onTap('skip'); } },
        { label: KEEP_COPY.apply, accessibilityLabel: `${KEEP_COPY.apply}: keep for next ${view.label}`, disabled: busy, onPress: () => { onTap('apply'); } },
      ]}
    />
  );
}

const KEEP_COPY = { title: 'Keep for next time?', skip: 'Skip', apply: 'Apply' } as const;

/**
 * (Ben, 23 Oct) A main lift Ben swapped: `Make Incline barbell press the main lift for Chest?` with compact `Skip` /
 * `Apply`; once kept, `<lift> · main lift for <day>` with `Undo`. Values from the builder service only.
 */
function MainLiftRow({ view, busy, onTap }: { view: KeepMainLiftView; busy: boolean; onTap: (tap: 'apply' | 'skip' | 'undo') => void }) {
  if (view.state === 'kept') {
    return <StatusLine icon="checkmark.circle" tone="info" text={view.text} {...(view.canUndo ? { action: <TextButton label="Undo" disabled={busy} onPress={() => { onTap('undo'); }} /> } : {})} />;
  }
  return (
    <OneLineRow
      text={view.text}
      spoken={view.text}
      lines={2}
      actions={[
        { label: KEEP_COPY.skip, tone: 'secondary', disabled: busy, onPress: () => { onTap('skip'); } },
        { label: KEEP_COPY.apply, accessibilityLabel: `${KEEP_COPY.apply}: ${view.text}`, disabled: busy, onPress: () => { onTap('apply'); } },
      ]}
    />
  );
}

/** (Ben, 27 Oct; redesign §E2) One item of the one `Next time` list: ruled rows, not cards. */
function NextTimeItem({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ gap: theme.space['1'], paddingTop: theme.space['1'], borderTopWidth: theme.dividerWidth, borderColor: theme.colors['border.divider'] }}>{children}</View>;
}

interface RowAction {
  label: string;
  accessibilityLabel?: string | undefined;
  tone?: 'accent' | 'secondary';
  disabled?: boolean;
  onPress: () => void;
}

/** A compact trailing action (`Why?`, `Undo`, `Skip`, `Apply`): callout text, a full-size touch target. */
function CompactAction({ a, expanded }: { a: RowAction; expanded?: boolean }) {
  const theme = useTheme();
  const disabled = a.disabled === true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a.accessibilityLabel ?? a.label}
      accessibilityState={{ disabled, ...(expanded !== undefined ? { expanded } : {}) }}
      disabled={disabled}
      onPress={a.onPress}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      style={({ pressed }) => ({ minHeight: theme.target.min.height, minWidth: 32, justifyContent: 'center', alignItems: 'center', opacity: pressed ? TEXT_PRESSED_OPACITY : 1 })}
    >
      <AppText variant="callout" color={disabled ? 'text.tertiary' : a.tone === 'secondary' ? 'text.secondary' : 'accent'} numberOfLines={1}>
        {a.label}
      </AppText>
    </Pressable>
  );
}

/**
 * (Ben, 30 Oct; redesign §E2) One offer's line (`Keep for next time?`, a main lift swap): its text, `Why?` when there is something behind it, then the row's compact actions or a one-word state. `Why?`
 * opens the reasons as an info line under the row. VoiceOver: `Bench press, 100 to 102.5 kilograms`, then each button.
 */
function OneLineRow({ text, spoken, info = [], actions, trailing = null, lines = 1 }: { text: string; spoken: string; info?: readonly string[]; actions: readonly RowAction[]; trailing?: string | null; lines?: number }) {
  const theme = useTheme();
  const [why, setWhy] = useState(false);
  return (
    <NextTimeItem>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <View accessible accessibilityLabel={spoken} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
          <AppText variant="body" numberOfLines={lines} ellipsizeMode="tail" style={{ flex: 1, flexShrink: 1 }}>
            {text}
          </AppText>
        </View>
        {info.length > 0 ? (
          <CompactAction
            a={{ label: NEXT_LINE_COPY.why, tone: 'secondary', onPress: () => { setWhy((w) => !w); } }}
            expanded={why}
          />
        ) : null}
        {actions.map((a) => (
          <CompactAction key={a.label} a={a} />
        ))}
        {actions.length === 0 && trailing !== null ? (
          <AppText variant="callout" color="text.secondary" numberOfLines={1} style={{ flexShrink: 0 }}>
            {trailing}
          </AppText>
        ) : null}
      </View>
      {why ? (
        <AppText variant="callout" color="text.secondary" style={{ paddingBottom: theme.space['2'] }}>
          {info.join(' · ')}
        </AppText>
      ) : null}
    </NextTimeItem>
  );
}

const SMALL = { fontSize: 14, lineHeight: 18 } as const;

/** (Ben, 22 Nov; Summary v2) A card of ruled rows (Highlights, Vs last time, Next time). */
/** (22 Dec) A section's name in plain sentence case, as the review above it. */
function Heading({ title }: { title: string }) {
  return (
    <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
      {title}
    </AppText>
  );
}

function SummaryCard({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ backgroundColor: theme.colors['bg.surface'], borderRadius: theme.radius.md, paddingHorizontal: theme.space['3'] }}>{children}</View>;
}

/** A row's top rule (none on the first). */
function useRule(first: boolean) {
  const theme = useTheme();
  return { borderTopWidth: first ? 0 : theme.dividerWidth, borderColor: theme.colors['border.divider'] } as const;
}

/** `+2 more`, `+3 unchanged`: shows the rest in place. */
function MoreLink({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: theme.target.min.height, justifyContent: 'center', borderTopWidth: theme.dividerWidth, borderColor: theme.colors['border.divider'], opacity: pressed ? TEXT_PRESSED_OPACITY : 1 })}>
      <AppText variant="callout" color="text.secondary">
        {label}
      </AppText>
    </Pressable>
  );
}

/** A best's green ring (as on Progress) or a cut-short's amber dashed one. Never colour alone: the row says which. */
function HighlightRing({ kind }: { kind: SummaryHighlight['ring'] }) {
  const theme = useTheme();
  // (build-22dec) A best is the gold trophy, as everywhere; cut short stays an amber dashed ring.
  if (kind === 'best') {
    return (
      <View testID="ring-best" importantForAccessibility="no-hide-descendants" style={{ width: 18, alignItems: 'center' }}>
        <Trophy />
      </View>
    );
  }
  return <View testID={`ring-${kind}`} importantForAccessibility="no-hide-descendants" style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: theme.colors['status.warning'], borderStyle: 'dashed' }} />;
}

/** Name over a meta line on the left, the value on the right (Highlights, Vs last time). */
function TwoLineRow({ first, name, meta, value, spoken, lead = null, onPress, hint }: { first: boolean; name: string; meta: string; value: ReactNode; spoken: string; lead?: ReactNode; onPress?: () => void; hint?: string }) {
  const theme = useTheme();
  const rule = useRule(first);
  const ax = useAx();
  const body = (
    <>
      {lead}
      <View style={ax ? { flexBasis: '80%', flexGrow: 1, gap: 2 } : { flex: 1, flexShrink: 1, gap: 2 }}>
        <AppText variant="body" numberOfLines={ax ? 2 : 1} ellipsizeMode="tail">
          {name}
        </AppText>
        <AppText variant="callout" color="text.secondary" numeric numberOfLines={1} style={SMALL}>
          {meta}
        </AppText>
      </View>
      <View style={ax ? null : { flexShrink: 0, maxWidth: '55%' }}>{value}</View>
    </>
  );
  const style = { ...rule, minHeight: theme.target.min.height, paddingVertical: theme.space['2'], flexDirection: 'row', flexWrap: ax ? 'wrap' : 'nowrap', alignItems: 'center', gap: theme.space['3'] } as const;
  if (onPress === undefined) {
    return (
      <View accessible accessibilityLabel={spoken} style={style}>
        {body}
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} {...(hint !== undefined ? { accessibilityHint: hint } : {})} onPress={onPress} style={({ pressed }) => ({ ...style, opacity: pressed ? 0.6 : 1 })}>
      {body}
    </Pressable>
  );
}

/**
 * (PM, 22 Dec) The name is never cut: when both don't fit on one line the change goes under it, `Undo` still beside them.
 * One `Next time` row (D21; Ben 22 Nov, Summary v2): `Cable crunch  80 → 85 kg  Undo`, the new value bold. A tap on the
 * row shows `Why?` (the source, %, note and reasons) under it, never by default (Ben, 15 Nov). Values from the saved
 * rows (`nextTimeView`).
 */
function NextRow({ row, first, onTap }: { row: NextTimeRowView; first: boolean; onTap: (tap: NextTimeTap) => void }) {
  const theme = useTheme();
  const rule = useRule(first);
  // At accessibility sizes the change goes under the name, whole, and may wrap.
  const ax = useAx();
  const [why, setWhy] = useState(false);
  const parts = arrowParts(row.line.text);
  const hasWhy = row.info.length > 0;
  return (
    <View style={rule}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <Pressable
          accessibilityRole={hasWhy ? 'button' : 'text'}
          accessibilityLabel={`${row.exerciseName}, ${row.line.spoken}`}
          {...(hasWhy ? { accessibilityHint: NEXT_LINE_COPY.why, accessibilityState: { expanded: why } } : {})}
          disabled={!hasWhy}
          onPress={() => {
            setWhy((w) => !w);
          }}
          style={({ pressed }) => ({ flex: 1, minHeight: theme.target.min.height, paddingVertical: theme.space['1'], flexDirection: ax ? 'column' : 'row', flexWrap: ax ? 'nowrap' : 'wrap', alignItems: ax ? 'flex-start' : 'center', alignContent: 'center', justifyContent: ax ? 'center' : 'space-between', columnGap: theme.space['3'], opacity: pressed ? TEXT_PRESSED_OPACITY : 1 })}
        >
          <AppText variant="body" style={{ flexShrink: 1 }}>
            {row.exerciseName}
          </AppText>
          <AppText variant="callout" numeric style={{ flexShrink: 1 }}>
            {parts === null ? row.line.text : parts.before}
            {parts === null ? null : <AppText variant="callout" numeric style={{ fontWeight: '700' }}>{parts.after}</AppText>}
          </AppText>
        </Pressable>
        {row.actions.map((a) => (
          <CompactAction key={a.label} a={{ label: a.label, accessibilityLabel: a.accessibilityLabel, tone: 'secondary', onPress: () => { onTap(a.tap); } }} />
        ))}
        {row.actions.length === 0 && row.trailing !== null ? (
          <AppText variant="callout" color="text.secondary" numberOfLines={1} style={{ flexShrink: 0 }}>
            {row.trailing}
          </AppText>
        ) : null}
      </View>
      {why ? (
        <AppText variant="callout" color="text.secondary" style={{ paddingBottom: theme.space['2'] }}>
          {row.info.join(' · ')}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Summary `Edit times` (workout-summary §4), also a past workout's: Started / Ended on the same
 * wheels as the Finish sheet (Ben, 19 Oct), bounds from the domain; one audited
 * `update_session_timing`, versioned. (Ben, 25 Oct) Moving Started moves the whole workout to any
 * past date and time (its sets with it, `shift`); Ended can then be set on its own. Logged values
 * never change; the caller shows `Times changed` with Undo.
 */
function EditTimesSheet({ summary, visible, onClose, onSaved }: { summary: WorkoutSummary; visible: boolean; onClose: () => void; onSaved: (after: SessionAggregate, editOpId: string) => void }) {
  const theme = useTheme();
  const services = useServices();
  const insets = useSafeAreaInsets();
  const tz = summary.tz;
  const recorded = (): WorkoutTimes => ({ startMs: toMs(summary.startedAtUtc), endMs: toMs(summary.endedAtUtc ?? summary.startedAtUtc) });
  const [times, setTimes] = useState<WorkoutTimes>(recorded);
  const [opId, setOpId] = useState(newUuid);
  const [error, setError] = useState<string | null>(null);
  // (Ben, 26 Oct) A moved Started: the whole workout (default) or only the start.
  const [startMove, setStartMove] = useState<StartMove>('whole');
  const [lastShown, setLastShown] = useState(false);
  if (visible !== lastShown) {
    setLastShown(visible);
    if (visible) {
      setTimes(recorded());
      setOpId(newUuid());
      setError(null);
      setStartMove('whole');
    }
  }
  const timeline = summaryTimeline(summary.startedAtUtc, summary.timeline);
  const pastLog = summary.pastLog;

  async function save() {
    const startChanged = times.startMs !== toMs(summary.startedAtUtc);
    const endChanged = times.endMs !== toMs(summary.endedAtUtc ?? '');
    if (!startChanged && !endChanged) {
      onClose();
      return;
    }
    const at = services.now();
    const r = await services.workout.dispatch(summary.sessionId, {
      type: 'update_session_timing',
      at,
      opId,
      expectedVersion: summary.sessionVersion,
      // The workout's own zone, not the phone's current one (review N6). A moved start moves the whole workout.
      startedAt: startChanged ? { utc: toIso(times.startMs), tz } : null,
      endedAt: endChanged || startChanged ? { utc: toIso(times.endMs), tz } : null,
      // `Only the start` (Ben, 26 Oct) keeps the sets where they were; a past log always moves whole.
      ...startMoveWrite(pastLog ? 'whole' : startMove, startChanged),
    });
    if (!r.ok) {
      setError(r.error.code === 'stale_version' ? 'The workout changed. Close and try again.' : r.error.message);
      return;
    }
    onSaved(r.aggregate, opId);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={{ backgroundColor: theme.colors['bg.surface'] }} contentContainerStyle={{ padding: theme.space['4'], paddingBottom: theme.space['8'] + insets.bottom, gap: theme.space['4'] }}>
        <AppText variant="title2" accessibilityRole="header">
          Edit workout times
        </AppText>
        <WorkoutTimesRows
          times={times}
          shift={{ timeline, nowMs: clockNow() }}
          startMove={{ mode: startMove, onMode: setStartMove, fixed: summaryTimeBounds(summary.timingBounds, summary.startedAtUtc, clockNow()), pastLog }}
          tz={tz}
          onChange={setTimes}
        />
        {error ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={error} /> : null}
        <PrimaryButton label="Save" onPress={() => void save()} />
        <TextButton label="Cancel" tone="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

/** Summary `Choose movements` (check-in.md CI8): flag the exercises that hurt; the rest progress again. */
function PainChooseSheet({ summary, visible, onClose, onSaved }: { summary: WorkoutSummary; visible: boolean; onClose: () => void; onSaved: () => void }) {
  const theme = useTheme();
  const services = useServices();
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<string[]>([]);
  const [opId] = useState(newUuid);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const id = summary.checkIn?.checkInId;
    const checkIn = id ? await services.checkIns.get(id) : null;
    if (!checkIn) {
      setError('That wasn’t found.');
      return;
    }
    const exercises = summary.exercises.filter((e) => picked.includes(e.exerciseId)).map((e) => ({ id: e.exerciseId, name: e.name }));
    const r = await services.pain.flagFromCheckIn({ checkIn, exercises, area: null, opId });
    if (!r.ok) {
      setError(r.message);
      return;
    }
    onSaved();
  }
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: theme.colors['bg.surface'] }} contentContainerStyle={{ padding: theme.space['4'], paddingBottom: theme.space['4'] + insets.bottom, gap: theme.space['3'] }}>
        <AppText variant="title2" accessibilityRole="header">
          Which movements hurt?
        </AppText>
        {summary.exercises.map((e) => (
          <ChecklistRow
            key={e.sessionExerciseId}
            title={e.name}
            checked={picked.includes(e.exerciseId)}
            onToggle={() => {
              setPicked((p) => (p.includes(e.exerciseId) ? p.filter((x) => x !== e.exerciseId) : [...p, e.exerciseId]));
            }}
          />
        ))}
        {error ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={error} /> : null}
        <PrimaryButton label={picked.length === 0 ? 'Choose at least one' : `Flag ${String(picked.length)} ${picked.length === 1 ? 'movement' : 'movements'}`} disabled={picked.length === 0} onPress={() => void save()} />
        <TextButton label="Cancel" tone="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}
