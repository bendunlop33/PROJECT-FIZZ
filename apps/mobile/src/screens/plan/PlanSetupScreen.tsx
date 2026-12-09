import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { toMs, fmt, deriveId, stableStringify, PB_EDIT_COPY, pbDaysReady, pbNeedsLiftCheck, pbSetExercisePreference, pbToggleDay, pbTapSport, pbTogglePriority, pbToggleSportDay, pbWarmUpText, pbWithSessions, planTabChips, planWeekStrip, PB_EXTRA_LIFTS, PB_PREF_DAYS, type PbEditScope, type PbExercise, type PlanKit } from '@fizz/domain';
import type { PlanBuilderAnswers, PlanPrefAnswer, PlanTarget } from '@fizz/schemas';

import { BUILDER_STATUS_WORD, type BuilderCoachReach } from '@fizz/coach';
import type { PlanDraftFact } from '@fizz/domain';
import { newUuid } from '../../device/runtime';
import { formatShortDate } from '../../format/dates';
import { CHANGE_PLAN_COPY } from '../../library/change-plan-view';
import { libraryAfterPlanChange, todayAfterPlanApplied } from '../../navigation/actions';
import { PlanWeeksBlock } from '../library/PlanWeeksBlock';
import { WeekStrip } from '../library/WeekStrip';
import { PlanChangesCard, type PlanEditScopeKind } from './PlanChangesCard';
import { NotPreferredInPlanLines } from './NotPreferredInPlan';
import type { RootStackParams } from '../../navigation/types';
import {
  PB_ABS_OPTIONS,
  PB_COPY as C,
  PB_EFFORTS,
  PB_FOCUSES,
  PB_GROUP_LIST,
  PB_INFO,
  PB_LENGTHS,
  PB_SPORT_CHIPS,
  PB_WARMUPS,
  PB_WEEKDAYS,
  PB_WEEKS,
  balanceRows,
  builderWeekView,
  checkHeader,
  checkRows,
  dayViews,
  expectTable,
  pbTableUnit,
  goalsRowValue,
  likeGroups,
  liftFromLine,
  ONEPAGE_COPY,
  onePageBlockValue,
  onePageDayRows,
  onePageDaysValue,
  onePageGoalValue,
  onePageLengthValue,
  onePageRunningDayRows,
  otherOf,
  pbFirstPage,
  prefQuestions,
  prefsRowValue,
  rotatesLine,
  splitBoxes,
  targetChoices,
  weekRowValue,
  type PbRunningDayRow,
} from '../../plan-builder/plan-builder-view';
import type { PlanBuilderSession } from '../../services/plan-builder-service';
import { useDataChanged, useServices } from '../../shell/context';
import { useTheme } from '../../theme';
import { AppText, BottomCard, Card, Chip, Group, Icon, PrimaryButton, Row, Screen, SecondaryButton, StatusLine, TextButton, Toast } from '../../ui';
import { chipGrid, tableValueWidths } from '../../ui/chip-fit';

type Page = 'check' | 'goals' | 'week' | 'plan' | 'prefs' | 'onepage';
/** (S2, plan-builder-onepage.md §2.1) The one-page new-plan screen's five answer sheets, plus `Lifts` when needed. */
type OnePageSheet = 'goal' | 'days' | 'length' | 'block' | 'prefs' | 'lifts';
type Sheet =
  | { kind: 'info'; title: string; lines: readonly (readonly [string, string])[] | string }
  | { kind: 'lift'; key: string; value: number; reps: number }
  | { kind: 'addLift' }
  | { kind: 'spec' }
  | { kind: 'abs' }
  | { kind: 'other'; qId: string }
  | { kind: 'likes' }
  | { kind: 'never' }
  | { kind: 'exercise'; day: number; key: string }
  | { kind: 'coachDraft' }
  | { kind: 'coachDraftWhy'; reasons: readonly { section: 'split' | 'mainLifts' | 'setScheme'; line: string }[] }
  | { kind: 'onePage'; which: OnePageSheet }
  | null;
type Draft = PlanBuilderSession['draft'];

/**
 * The plan builder (plan-builder.md; D7, Ben 22–23 Oct): (Check your lifts when needed) → Gym goals → Your week →
 * Your plan, with `Build plan` on every page and the ✦ answers already selected. Your plan: day cards that open to an
 * inset panel, Sets per week, Abs, and the `Goals ›` / `Week ›` / `Any preferences ›` rows; `Apply plan` goes to Today
 * with `Plan applied · Undo`. Offline: every number comes from the engine through the service; nothing here computes
 * a load, a set count or a progression.
 */
export function PlanSetupScreen() {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const navigation = useNavigation();
  // (Ben, 23 Oct: plan length = block 1) `Start next block ›`: the finished block's answers.
  const params = useRoute<RouteProp<RootStackParams, 'PlanSetup'>>().params;
  const fromPlanId = params?.fromPlanId;
  // `Edit plan` only: the one entry that opens on Your plan. `Set up a plan` always starts a new plan at step 1.
  const editPlanId = params?.editPlanId;
  // (Redesign 27 Oct, D4) Change plan's `Days and time` / `Goal`: open on that page, then `Review changes` (the Changes
  // review on Your plan), and Apply lands back on Library › Plan with `Plan updated · Undo`.
  const start = editPlanId === undefined ? undefined : params?.start;
  // (S2, S3, plan-builder-onepage.md) Every entry (`Set up a plan`, `Start next block`, `Edit plan`, `Change plan`)
  // now opens the same one-page screen; the old Gym goals / Your week / Your plan wizard is reached by none of them.
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<PlanBuilderSession | null | 'error'>(null);
  const [answers, setAnswers] = useState<PlanBuilderAnswers | null>(null);
  const [page, setPage] = useState<Page>('goals');
  const [fromPlan, setFromPlan] = useState<PlanBuilderAnswers | null>(null);
  const [draft, setDraft] = useState<Draft>(null);
  // (Ben, 23 Oct) A built plan left unapplied: a quiet `Continue last draft ›` on the first page.
  const [lastDraft, setLastDraft] = useState<PlanBuilderSession['lastDraft']>(null);
  // (ai-plan-builder-7dec §1, §2) "Let the coach draft this": the row's status word, the sheet's phase, and the
  // headline/Why? shown on Your plan once drafted (null: a hand-built or edited plan, nothing to show).
  const [coachReach, setCoachReach] = useState<BuilderCoachReach | null>(null);
  const [draftPhase, setDraftPhase] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [draftWords, setDraftWords] = useState('');
  const [draftInfo, setDraftInfo] = useState<{ headline: string; reasons: readonly { section: 'split' | 'mainLifts' | 'setScheme'; line: string }[] } | null>(null);
  const draftOp = useRef(newUuid());
  const [openDay, setOpenDay] = useState(-1);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [priYes, setPriYes] = useState<boolean | null>(null);
  // (S2) Preferences sheet: which question's "Other" muscle-exercise chips are open (inline, no nested sheet).
  const [openOtherQ, setOpenOtherQ] = useState<string | null>(null);
  const [lenOpen, setLenOpen] = useState(false);
  const buildOp = useRef(newUuid());
  const applyOp = useRef(newUuid());
  // (Ben, 26 Oct) Editing the plan in use: rejected lines, `Apply to`, and the week viewed on the strip.
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const [scopeKind, setScopeKind] = useState<PlanEditScopeKind>('now');
  const [viewWeek, setViewWeek] = useState<number | null>(null);
  // (S3, plan-builder-onepage.md §3.1) `Apply changes` refused as stale: the banner + `Refresh` replace the toast.
  const [stale, setStale] = useState(false);
  // (S3) `Change plan › Days and time / Goal` pre-opens the matching sheet on first load only.
  const startSheetOpened = useRef(false);
  // (S2 bugfix, found while verifying S4 rule 1 end to end) The answers a new plan's `draft` was last saved against.
  // Sheets apply live into `answers` (spec §4 interaction 1), so by the time a sheet's `Done` runs, `answers` already
  // equals the just-picked value: comparing `onePageDone`'s result to `answers` itself was always equal and the
  // no-op guard skipped every save, leaving `draft` null and `Apply plan` permanently disabled. Compare to this
  // snapshot of what was actually last written instead.
  const savedAnswersRef = useRef<PlanBuilderAnswers | null>(null);

  /** Reads Ben's records for the builder. `keep`: the answers on screen stay (a gym was just added). */
  const load = (keep: PlanBuilderAnswers | null = null): void => {
    void services.planBuilder
      .open(editPlanId !== undefined ? { editPlanId } : fromPlanId === undefined ? {} : { fromPlanId })
      .then((s) => {
        if (s === null) {
          setSession('error');
          return;
        }
        setSession(s);
        setDraft(s.draft);
        setLastDraft(s.lastDraft);
        savedAnswersRef.current = s.draft !== null ? s.answers : null;
        if (keep !== null) {
          setAnswers(keep);
          return;
        }
        setAnswers(s.answers);
        // (S3) Every entry opens the one page: Check your lifts first only when needed and not already editing an
        // applied plan (`pbFirstPage` still names the running-plan step `'plan'`, now drawn as the one page).
        setPage(s.needsCheck && pbFirstPage(s) !== 'plan' ? 'check' : 'onepage');
        if (start !== undefined && !startSheetOpened.current) {
          startSheetOpened.current = true;
          setSheet({ kind: 'onePage', which: start === 'week' ? 'days' : 'goal' });
        }
      })
      .catch(() => {
        setSession('error');
      });
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { void services.planDraftCoach.status().then(setCoachReach); }, []);
  // (Ben, 26 Oct; app review findings 17, 20) While loading: the frame and Close at once, a light skeleton after a beat.
  const [placeholder, setPlaceholder] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { setPlaceholder(true); }, theme.timing.placeholderDelay);
    return () => { clearTimeout(t); };
  }, [theme.timing.placeholderDelay]);

  useEffect(() => {
    if (toast === null) return;
    const t = setTimeout(() => { setToast(null); }, theme.timing.undoToast);
    return () => { clearTimeout(t); };
  }, [toast, theme.timing.undoToast]);

  const s = session !== null && session !== 'error' ? session : null;
  const plan = useMemo(() => (s === null || answers === null || (page !== 'plan' && page !== 'onepage') ? null : s.build(answers)), [s, answers, page]);
  const run = s?.running ?? null;
  const scopeWeek = run === null ? 1 : Math.max(run.week, viewWeek ?? run.week);
  const scope: PbEditScope = scopeKind === 'now' || run === null ? { kind: 'from', week: run?.week ?? 1 } : { kind: scopeKind, week: scopeWeek };
  const editView = useMemo(() => (run === null || answers === null || (page !== 'plan' && page !== 'onepage') ? null : run.preview(answers, rejected, scope)), [run, answers, page, rejected, scope.kind, scope.week]);

  if (session === 'error') {
    return (
      <Screen>
        <StatusLine icon="exclamationmark.triangle" tone="warning" text={C.failed} action={<TextButton label="Try again" onPress={() => { load(); }} />} />
        <TextButton label={C.close} onPress={() => { navigation.goBack(); }} />
      </Screen>
    );
  }
  if (s === null || answers === null) return <PlanSetupLoading placeholder={placeholder} onClose={() => { navigation.goBack(); }} />;

  const set = (next: PlanBuilderAnswers): void => { setAnswers(next); };
  // (S3) Every entry's flow is now Check your lifts (when needed) then the one page; the old wizard's `goals` /
  // `week` / `prefs` / `plan` pages are no longer reached (kept only for their now-unreachable render branches
  // below, which S5 removes).
  const flow: Page[] = [...(s.needsCheck ? (['check'] as const) : []), 'onepage'];
  const kitOf = (k: string): PlanKit | null => {
    const kit = s.kitOf(k);
    return kit === null || kit === 'bodyweight' ? null : kit;
  };
  const perHand = (k: string): boolean => kitOf(k)?.convention === 'per_hand';

  /** Build plan (any page) or Done (a page opened from Your plan): write the plan, then Your plan. */
  async function build(next: PlanBuilderAnswers, undoText: string | null, before: PlanBuilderAnswers | null = fromPlan): Promise<void> {
    if (s === null) return;
    if (!pbDaysReady(next)) {
      setToast({ text: C.pickDays(next.sessions) });
      return;
    }
    const ready = next.schedule === 'any' && next.days.length !== next.sessions ? { ...next, days: [...(PB_PREF_DAYS[next.sessions] ?? [])] } : next;
    if (s.running !== null) {
      // (Ben, 26 Oct) The plan in use: nothing is written until `Apply changes`; the Changes card shows the difference.
      setAnswers(ready);
      setFromPlan(null);
      setOpenDay(-1);
      setPage('plan');
      if (undoText !== null && before !== null && JSON.stringify(before) !== JSON.stringify(ready)) setToast({ text: undoText, undo: () => { setToast(null); setAnswers(before); } });
      return;
    }
    setBusy(true);
    const r = await services.planBuilder.save(s, ready, draft, buildOp.current);
    setBusy(false);
    if (!r.ok) {
      setToast({ text: r.reason === 'empty' ? C.empty : r.reason === 'stale' ? C.stale : C.failed });
      if (r.reason === 'stale') load();
      return;
    }
    buildOp.current = newUuid();
    setAnswers(ready);
    setDraft({ planId: r.planId, version: r.version, versionN: r.versionN });
    setLastDraft(null);
    setFromPlan(null);
    setOpenDay(-1);
    setPage('plan');
    changed();
    if (undoText !== null && before !== null && JSON.stringify(before) !== JSON.stringify(ready)) {
      setToast({ text: undoText, undo: () => { setToast(null); void rebuildTo(before, { planId: r.planId, version: r.version, versionN: r.versionN }); } });
    }
  }

  /**
   * (S2, plan-builder-onepage.md §4 interaction 7) A one-page sheet's `Done`: the op ID is derived from the answers
   * (`deriveId(stableStringify(answers))`), not random, so a force-close keeps the page via `lastDraft` and a retried
   * `Done` on the same answers is idempotent rather than writing a new version each time. Nothing is written for a
   * sheet closed without changing anything from the last saved answers.
   */
  async function onePageDone(next: PlanBuilderAnswers): Promise<void> {
    if (s === null) return;
    setSheet(null);
    if (!pbDaysReady(next)) {
      setAnswers(next);
      setToast({ text: C.pickDays(next.sessions) });
      return;
    }
    const ready = next.schedule === 'any' && next.days.length !== next.sessions ? { ...next, days: [...(PB_PREF_DAYS[next.sessions] ?? [])] } : next;
    setAnswers(ready);
    // (S3) The plan in use: nothing is written until `Apply changes` (rule 2); the change lines under the week show
    // the difference, and this answers change is only a sheet state until Apply.
    if (s.running !== null) return;
    if (savedAnswersRef.current !== null && JSON.stringify(ready) === JSON.stringify(savedAnswersRef.current)) return;
    setBusy(true);
    const r = await services.planBuilder.save(s, ready, draft, deriveId(stableStringify(ready)));
    setBusy(false);
    if (!r.ok) {
      setToast({ text: r.reason === 'empty' ? C.empty : r.reason === 'stale' ? C.stale : C.failed });
      if (r.reason === 'stale') load();
      return;
    }
    setDraft({ planId: r.planId, version: r.version, versionN: r.versionN });
    setLastDraft(null);
    savedAnswersRef.current = ready;
    changed();
  }

  /** Undo of a change on Your plan: the answers before it, as a new version (rule 5). */
  async function rebuildTo(prev: PlanBuilderAnswers, at: NonNullable<Draft>): Promise<void> {
    if (s === null) return;
    const r = await services.planBuilder.save(s, prev, at, newUuid());
    if (!r.ok) {
      setToast({ text: r.reason === 'stale' ? C.stale : C.failed });
      return;
    }
    setAnswers(prev);
    setDraft({ planId: r.planId, version: r.version, versionN: r.versionN });
    changed();
  }

  async function apply(): Promise<void> {
    if (draft === null) return;
    setBusy(true);
    const r = await services.planBuilder.apply({ planId: draft.planId, versionN: draft.versionN, expectedVersion: draft.version, opId: applyOp.current });
    setBusy(false);
    if (!r.ok) {
      setToast({ text: r.message });
      if (r.reason === 'stale' || r.reason === 'closed') load();
      return;
    }
    changed();
    navigation.dispatch(todayAfterPlanApplied({ key: applyOp.current, planId: r.plan.id, version: r.plan.version }));
  }

  /** (Ben, 26 Oct) `Apply changes`: the accepted lines to the chosen weeks, one write; Today then shows `Plan applied · Undo`. */
  async function applyChanges(): Promise<void> {
    if (s === null || s.running === null || answers === null) return;
    setBusy(true);
    const r = await services.planBuilder.applyEdit(s, answers, rejected, scope, applyOp.current);
    setBusy(false);
    if (!r.ok) {
      // (S3/S4, plan-builder-onepage.md §3.1 Stale) Never applied to a newer state (rule 5): the banner + `Refresh`
      // replace the toast (not both: a toast and a banner with the same words would double up), and `Refresh`
      // resets Accept / Reject to accepted and re-reads.
      if (r.reason === 'stale' || r.reason === 'changed_since') setStale(true);
      else setToast({ text: r.message });
      return;
    }
    changed();
    const applied = { key: applyOp.current, planId: r.planId, version: r.version, edit: true as const };
    navigation.dispatch(start !== undefined ? libraryAfterPlanChange(applied) : todayAfterPlanApplied(applied));
  }

  /** `Refresh` (stale): re-open the session, keep the answers where it still allows them, reset Accept / Reject. */
  function refresh(): void {
    setStale(false);
    setRejected(new Set());
    load();
  }

  /** `Continue last draft ›`: that built plan's answers on Your plan (Build there writes its next version). */
  const continueLast = (): void => {
    if (lastDraft === null) return;
    setAnswers(lastDraft.answers);
    setDraft({ planId: lastDraft.planId, version: lastDraft.version, versionN: lastDraft.versionN });
    savedAnswersRef.current = lastDraft.answers;
    setLastDraft(null);
    setOpenDay(-1);
    setPage('onepage');
  };
  const continueRow = lastDraft !== null && draft === null && fromPlan === null && (page === flow[0] || page === 'onepage') ? <TextButton label={C.continueDraft} tone="secondary" onPress={continueLast} /> : null;

  /**
   * (Ben, 9 Dec) "Let the coach draft this ›" moved from the top of the flow to a row at the end of the one-page
   * screen, beside `✦ Ask coach` (§2 item 9 of plan-builder-onepage.md) — never recreated at the top. The underlying
   * draft mechanism (build 689) is unchanged: only where the row sits moved.
   */
  const draftRowLabel =
    coachReach === 'offline'
      ? `${C.coachDraft.replace(' ›', '')} · ${ONEPAGE_COPY.offline.split(' · ')[0]}`
      : coachReach !== null && coachReach !== 'ok'
        ? `${C.coachDraft.replace(' ›', '')} · ${ONEPAGE_COPY.aiOff.split(' · ')[0]}`
        : C.coachDraft;

  /** `Draft plan`: one request, checked and sanitised; lands on Your plan exactly like a hand-built one (spec §4.5). */
  async function runCoachDraft(): Promise<void> {
    if (s === null || answers === null) return;
    setDraftPhase('busy');
    const r = await services.planDraftCoach.draft({ session: s, answers, words: draftWords, opId: draftOp.current });
    if (r.kind === 'failed') {
      setDraftPhase('failed');
      setCoachReach(r.status === 'failed' ? coachReach : r.status);
      return;
    }
    draftOp.current = newUuid();
    setDraftPhase('idle');
    setDraftWords('');
    setDraftInfo({ headline: r.headline, reasons: r.reasons });
    setAnswers(r.answers);
    setSheet(null);
    setOpenDay(-1);
    setPage('onepage');
  }

  const openFromPlan = (p: Page): void => {
    setFromPlan(answers);
    setPage(p);
  };

  // ---------------------------------------------------------------------------
  // Top bar: one back control (D7)

  // (D4) From Change plan: `‹ Back` on its page closes; on the review it goes back to that page.
  const fromChange = start !== undefined && s.running !== null;
  const stepBack = (): void => {
    if (fromChange && fromPlan === null) {
      if (page === 'plan') setPage(start);
      else navigation.goBack();
      return;
    }
    if (fromPlan !== null) {
      setAnswers(fromPlan);
      setFromPlan(null);
      setPage('plan');
      return;
    }
    const at = page === 'plan' ? flow.length : flow.indexOf(page);
    const prev = flow[at - 1];
    if (prev !== undefined) setPage(prev);
  };
  // (S2, S3) The one page has no step counter and no back control (spec §1.1): only `Close`. `Check your lifts`
  // before it is still the first step, so it has none either.
  const canBack = page === 'onepage' ? false : fromChange || fromPlan !== null || (page === 'plan' ? (s.running === null || s.opensOn === 'start') && (draft === null || flow.length > 0) : flow.indexOf(page) > 0);
  /**
   * (S3, plan-builder-onepage.md §3.1 Discard?) `Close` on a running plan whose answers differ from the plan:
   * `Discard changes?` (Discard destructive / Keep editing; `Alert.alert`, the app's existing discard-confirm
   * pattern, e.g. TodayScreen's discard-workout alert). A new plan just closes (the draft is already saved).
   */
  const closePage = (): void => {
    if (s.running !== null && stableStringify(answers) !== stableStringify(s.answers)) {
      Alert.alert(ONEPAGE_COPY.discardTitle, undefined, [
        { text: ONEPAGE_COPY.keepEditing, style: 'cancel' },
        { text: ONEPAGE_COPY.discard, style: 'destructive', onPress: () => { navigation.goBack(); } },
      ]);
      return;
    }
    navigation.goBack();
  };
  const topBar = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: insets.top, paddingHorizontal: theme.components.screenMargin, minHeight: 44 + insets.top, backgroundColor: theme.colors['bg.canvas'] }}>
      {canBack ? <TextButton label={fromPlan !== null ? C.yourPlan : C.back} onPress={stepBack} /> : <View />}
      {fromPlan === null ? <TextButton label={C.close} tone="secondary" onPress={closePage} /> : <View />}
    </View>
  );

  const footer =
    page === 'check' ? (
      <PrimaryButton label={ONEPAGE_COPY.continue} busy={busy} onPress={() => { setPage('onepage'); }} />
    ) : page === 'onepage' ? (
      s.running !== null ? (
        <PrimaryButton
          label={stale ? ONEPAGE_COPY.refresh : busy ? ONEPAGE_COPY.applying : ONEPAGE_COPY.applyChanges}
          busy={busy}
          disabled={!stale && editView?.canApply !== true}
          onPress={() => { if (stale) refresh(); else void applyChanges(); }}
        />
      ) : (
        <PrimaryButton label={ONEPAGE_COPY.apply} busy={busy} disabled={draft === null} onPress={() => void apply()} />
      )
    ) : fromChange && fromPlan === null && page === start ? (
      <PrimaryButton label={CHANGE_PLAN_COPY.reviewChanges} busy={busy} onPress={() => void build(answers, null)} />
    ) : page === 'plan' ? (
      s.running !== null ? (
        <PrimaryButton label={PB_EDIT_COPY.apply} busy={busy} disabled={editView?.canApply !== true} onPress={() => void applyChanges()} />
      ) : (
        <PrimaryButton label={C.apply} busy={busy} disabled={draft === null} onPress={() => void apply()} />
      )
    ) : fromPlan !== null ? (
      <PrimaryButton label={C.done} busy={busy} onPress={() => void build(answers, C.updated)} />
    ) : (
      <View style={{ flexDirection: 'row', gap: theme.space['2'] }}>
        {page !== 'week' ? (
          <View style={{ flex: 1 }}>
            <SecondaryButton label={page === 'goals' ? C.nextWeek : C.next} onPress={() => { setPage(flow[flow.indexOf(page) + 1] ?? 'week'); }} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <PrimaryButton label={C.build} busy={busy} onPress={() => void build(answers, null)} />
        </View>
      </View>
    );

  const toastView = toast === null ? null : <Toast icon="info.circle" text={toast.text} {...(toast.undo ? { action: C.undo, onAction: toast.undo } : {})} />;

  // ---------------------------------------------------------------------------
  // Pages

  const title = (t: string): ReactNode => (
    <AppText variant="title1" accessibilityRole="header">
      {t}
    </AppText>
  );

  let body: ReactNode = null;
  // `Any priorities?`: Yes while a group or target is picked, or Ben tapped Yes (no ✦ pick yet: none is computed).
  const yes = priYes ?? (answers.priorities.length > 0 || answers.specific.length > 0);
  // (Ben, 26 Oct) Every load names its unit: each lift's kit unit, the header Ben's (or the one the rows share).
  const unitOf = (k: string) => kitOf(k)?.unit ?? null;
  if (page === 'goals') {
    const expect = s.expect(answers);
    const expectView = expectTable(expect, answers.weeks, s.nameOf, unitOf, s.unit);
    body = (
      <>
        {title(C.goals)}
        {continueRow}
        <Question label={C.length}>
          <Boxes items={PB_WEEKS.map((w) => ({ key: String(w), label: `${String(w)} weeks`, rec: w === 6, selected: answers.weeks === w }))} onPick={(k) => { set({ ...answers, weeks: Number(k) as PlanBuilderAnswers['weeks'] }); }} />
        </Question>
        <Question label={C.effort} onInfo={() => { setSheet({ kind: 'info', title: C.effort, lines: PB_INFO.effort }); }}>
          <Boxes items={PB_EFFORTS.map((e) => ({ key: e.key, label: e.label, rec: e.key === 'standard', selected: answers.effort === e.key }))} onPick={(k) => { set({ ...answers, effort: k as PlanBuilderAnswers['effort'] }); }} />
        </Question>
        <Question label={C.focus} onInfo={() => { setSheet({ kind: 'info', title: C.focus, lines: PB_INFO.focus }); }}>
          <Boxes items={PB_FOCUSES.map((f) => ({ key: f.key, label: f.label, rec: f.key === 'balanced', selected: answers.focus === f.key }))} onPick={(k) => { set({ ...answers, focus: k as PlanBuilderAnswers['focus'] }); }} />
        </Question>
        <Question label={C.priorities} onInfo={() => { setSheet({ kind: 'info', title: C.priorities, lines: PB_INFO.priority }); }}>
          <Boxes
            items={[
              { key: 'no', label: 'No', selected: !yes },
              { key: 'yes', label: 'Yes', selected: yes },
            ]}
            onPick={(k) => {
              setPriYes(k === 'yes');
              if (k === 'no') set({ ...answers, priorities: [], specific: [] });
            }}
          />
          {yes ? (
            <>
              <Boxes
                columns={3}
                items={PB_GROUP_LIST.map((g) => ({ key: g, label: g, selected: answers.priorities.includes(g) }))}
                onPick={(k) => {
                  const next = pbTogglePriority(answers, k as PlanBuilderAnswers['priorities'][number]);
                  if (next === null) setToast({ text: C.upTo2 });
                  else set(next);
                }}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space['2'] }}>
                <AppText variant="callout" color="text.secondary">
                  {C.specific}
                </AppText>
                {answers.specific.map((t) => (
                  <Chip key={t} size="min" label={`${t} ×`} selected onPress={() => { set({ ...answers, specific: answers.specific.filter((x) => x !== t) }); }} />
                ))}
                <Chip size="min" label={C.add} selected={false} onPress={() => { setSheet({ kind: 'spec' }); }} />
              </View>
            </>
          ) : null}
        </Question>
        {expect.rows.length > 0 ? (
          <Question label={C.expect(answers.weeks)}>
            <Card>
              <FitTable cells={[expectView.head, ...expectView.rows.map((r) => r.cells)]}>
                {(widths) => (
                  <>
                    <TableRow cells={expectView.head} widths={widths} head />
                    {expectView.rows.map((r) => (
                      <TableRow key={r.key} cells={r.cells} widths={widths} />
                    ))}
                  </>
                )}
              </FitTable>
            </Card>
          </Question>
        ) : null}
      </>
    );
  } else if (page === 'check') {
    const lifts = s.lifts(answers);
    const headUnit = pbTableUnit(lifts.map((l) => unitOf(l.key)), s.unit);
    const rows = checkRows(lifts, s.nameOf, perHand, unitOf, headUnit);
    const bal = balanceRows(lifts, s.nameOf);
    const left = PB_EXTRA_LIFTS.filter((k) => !answers.extraLifts.includes(k) && kitOf(k) !== null);
    body = (
      <>
        {title(C.check)}
        {continueRow}
        <Card>
          <FitTable cells={[checkHeader(headUnit), ...rows.map((r) => [r.name, r.six, r.oneRm])]}>
            {(widths) => (
              <>
                <TableRow cells={checkHeader(headUnit)} widths={widths} head />
                {rows.map((r) => (
            <Pressable
              key={r.key}
              accessibilityRole="button"
              accessibilityLabel={`${r.name}, ${r.six}${r.est ? `, ${C.est}` : ''}`}
              onPress={() => {
                const l = lifts.find((x) => x.key === r.key);
                const from = l?.from;
                const value = from?.kind === 'similar' || from == null ? (l?.six ?? kitOf(r.key)?.loads[0] ?? 20) : from.value;
                const reps = from?.kind === 'similar' || from == null ? 6 : from.reps;
                setSheet({ kind: 'lift', key: r.key, value, reps });
              }}
            >
              <TableRow cells={[r.name, r.six, r.oneRm]} widths={widths} dim={r.est} dot={r.open} />
            </Pressable>
                ))}
              </>
            )}
          </FitTable>
          {left.length > 0 ? <TextButton label={C.addLift} onPress={() => { setSheet({ kind: 'addLift' }); }} /> : null}
        </Card>
        {bal.length > 0 ? (
          <Question label={C.balance} onInfo={() => { setSheet({ kind: 'info', title: C.balance, lines: PB_INFO.balance }); }}>
            <Card>
              {bal.map((b) => (
                <TableRow key={b.key} cells={[b.name, '', b.word]} warn={b.warn} />
              ))}
            </Card>
          </Question>
        ) : null}
      </>
    );
  } else if (page === 'week') {
    const lenOther = !(PB_LENGTHS as readonly number[]).includes(answers.minutes);
    body = (
      <>
        {title(C.week)}
        <Question label={C.sessions}>
          <Boxes items={[2, 3, 4, 5, 6, 7].map((n) => ({ key: String(n), label: String(n), selected: answers.sessions === n }))} onPick={(k) => { set(pbWithSessions(answers, Number(k))); }} />
        </Question>
        <Question label={C.minutes}>
          <Boxes
            columns={4}
            items={[...PB_LENGTHS.map((n) => ({ key: String(n), label: String(n), selected: answers.minutes === n })), { key: 'other', label: lenOther ? String(answers.minutes) : C.otherPick, selected: lenOther }]}
            onPick={(k) => {
              setLenOpen(k === 'other');
              if (k !== 'other') set({ ...answers, minutes: Number(k) });
            }}
          />
          {lenOther || lenOpen ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
              <Chip size="min" label="−" accessibilityLabel="Shorter" selected={false} onPress={() => { set({ ...answers, minutes: Math.max(15, answers.minutes - 5) }); }} />
              <AppText variant="headline" numeric>{`${String(answers.minutes)} min`}</AppText>
              <Chip size="min" label="＋" accessibilityLabel="Longer" selected={false} onPress={() => { set({ ...answers, minutes: Math.min(180, answers.minutes + 5) }); }} />
            </View>
          ) : null}
        </Question>
        <Question label={C.split} note={rotatesLine(answers, s.profileSplit)}>
          <Boxes columns={2} items={splitBoxes(answers, s.profileSplit).map((b) => ({ key: b.key, label: b.label, selected: b.selected }))} onPick={(k) => { set({ ...answers, split: k as PlanBuilderAnswers['split'] }); }} />
        </Question>
        <Question label={C.days}>
          <Boxes
            columns={2}
            items={[
              { key: 'any', label: C.anyDays, selected: answers.schedule === 'any' },
              { key: 'set', label: C.setDays, selected: answers.schedule === 'set' },
            ]}
            onPick={(k) => { set({ ...answers, schedule: k as PlanBuilderAnswers['schedule'] }); }}
          />
          {answers.schedule === 'set' ? <DayRow on={(d) => answers.days.includes(d)} onTap={(d) => { set(pbToggleDay(answers, d)); }} /> : null}
        </Question>
        <Question label={C.other}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
            {PB_SPORT_CHIPS.map((sp) => {
              const o = answers.other.find((x) => x.sport === sp);
              return <Chip key={sp} size="min" label={`${o?.star === true ? '★ ' : ''}${sp}`} selected={o !== undefined} onPress={() => { set(pbTapSport(answers, sp)); }} />;
            })}
          </View>
          {answers.other.map((o) => (
            <View key={o.sport} style={{ gap: theme.space['1'] }}>
              <AppText variant="callout" color="text.secondary">
                {o.sport === 'Running' && o.longRunDay != null ? `Runs · long run ${PB_WEEKDAYS[o.longRunDay] ?? ''}` : o.sport}
              </AppText>
              <DayRow on={(d) => o.days.includes(d)} onTap={(d) => { set(pbToggleSportDay(answers, o.sport, d)); }} />
              {o.sport === 'Running' && o.days.length > 1 ? (
                <TextButton
                  label="Change long run"
                  tone="secondary"
                  onPress={() => {
                    const i = o.days.indexOf(o.longRunDay ?? -1);
                    const longRunDay = o.days[(i + 1) % o.days.length] ?? null;
                    set({ ...answers, other: answers.other.map((x) => (x.sport === 'Running' ? { ...x, longRunDay } : x)) });
                  }}
                />
              ) : null}
            </View>
          ))}
        </Question>
        <Question label={C.supersets} onInfo={() => { setSheet({ kind: 'info', title: C.supersets, lines: PB_INFO.supersets }); }}>
          <Boxes columns={2} items={[{ key: 'no', label: 'No', selected: !answers.supersets }, { key: 'yes', label: 'Yes', selected: answers.supersets }]} onPick={(k) => { set({ ...answers, supersets: k === 'yes' }); }} />
        </Question>
        <Question label={C.warmups}>
          <Boxes columns={3} items={PB_WARMUPS.map((w) => ({ key: w.key, label: w.label, selected: (answers.warmups ?? 'full') === w.key }))} onPick={(k) => { const w = PB_WARMUPS.find((x) => x.key === k); if (w !== undefined) set({ ...answers, warmups: w.key }); }} />
        </Question>
        <Question label={C.gym}>
          {s.gym === null ? (
            <StatusLine icon="info.circle" tone="info" text={C.noGym} action={<TextButton label={C.useTypicalGym} onPress={() => void services.setup.useTypicalGym().then(() => { changed(); load(answers); })} />} />
          ) : (
            <AppText variant="body">{s.gym.name}</AppText>
          )}
        </Question>
      </>
    );
  } else if (page === 'prefs') {
    body = (
      <>
        {title(C.prefs)}
        {run !== null ? <NotPreferredInPlanLines answers={answers} /> : null}
        {prefQuestions(answers).map((g) => (
          <View key={g.group} style={{ gap: theme.space['3'] }}>
            <AppText variant="title2">{g.group}</AppText>
            {g.questions.map((q) => {
              const a = answers.prefs[q.id];
              const sug = s.prefSuggestion(q.id);
              const other = otherOf(answers, q.id);
              const pick = (v: PlanPrefAnswer): void => { set({ ...answers, prefs: { ...answers.prefs, [q.id]: v } }); };
              return (
                <Question key={q.id} label={q.label}>
                  <Boxes
                    columns={2}
                    items={[
                      { key: '0', label: q.labels[0], rec: sug === 0 && a === undefined, selected: a === 0 },
                      { key: '1', label: q.labels[1], rec: sug === 1 && a === undefined, selected: a === 1 },
                      { key: 'other', label: other === null ? C.otherPick : s.nameOf(other), selected: other !== null },
                      { key: 'either', label: C.noPreference, selected: a === 'either' },
                    ]}
                    onPick={(k) => {
                      if (k === 'other') setSheet({ kind: 'other', qId: q.id });
                      else pick(k === 'either' ? 'either' : k === '0' ? 0 : 1);
                    }}
                  />
                </Question>
              );
            })}
          </View>
        ))}
        <Question label={C.likes}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
            {answers.likes.map((k) => (
              <Chip key={k} size="min" label={`${s.nameOf(k)} ×`} selected onPress={() => { set({ ...answers, likes: answers.likes.filter((x) => x !== k) }); }} />
            ))}
            <Chip size="min" label={C.add} selected={false} onPress={() => { setSheet({ kind: 'likes' }); }} />
          </View>
        </Question>
        {/* (Ben, 2 Nov) Not preferred: the same list as Profile › Likes & dislikes and the coach's dislikes. */}
        <Question label={C.notPreferred}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
            {answers.never.map((k) => (
              <Chip key={k} size="min" label={`${s.nameOf(k)} ×`} selected onPress={() => { set({ ...answers, never: answers.never.filter((x) => x !== k) }); }} />
            ))}
            <Chip size="min" label={C.add} selected={false} onPress={() => { setSheet({ kind: 'never' }); }} />
          </View>
        </Question>
      </>
    );
  } else if (page === 'onepage' && plan !== null) {
    const week = builderWeekView(plan, answers, s.muscleInfoOf);
    const needsLiftCheck = pbNeedsLiftCheck(s.lifts(answers));
    const offline = coachReach === 'offline';
    const aiOff = coachReach !== null && coachReach !== 'ok' && coachReach !== 'offline';
    const coachRowLabel = offline ? ONEPAGE_COPY.askCoachOffline : aiOff ? ONEPAGE_COPY.askCoachAiOff : ONEPAGE_COPY.askCoach;
    // (S3) Running plan: the week strip and scope sit with the answers; each change line is placed under its day.
    const viewed = run === null ? null : Math.max(run.week, viewWeek ?? run.week);
    const blockView = run === null || editView === null ? null : editView.views[Math.max(0, (viewed ?? run.week) - 1)] ?? null;
    const runningRows: readonly PbRunningDayRow[] | null = run !== null && editView !== null && blockView !== null ? onePageRunningDayRows(plan, blockView.days, s.nameOf, editView.items) : null;
    const rows = runningRows ?? onePageDayRows(plan, s.nameOf);
    const applyToValue = scopeKind === 'now' ? PB_EDIT_COPY.thisWeekOn : scopeKind === 'from' ? PB_EDIT_COPY.fromWeek(scopeWeek) : PB_EDIT_COPY.onlyWeek(scopeWeek);
    const openApplyTo = (): void => {
      const options = [PB_EDIT_COPY.thisWeekOn, PB_EDIT_COPY.fromWeek(scopeWeek), PB_EDIT_COPY.onlyWeek(scopeWeek), C.close];
      ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: 3 }, (i) => {
        if (i === 0) setScopeKind('now');
        else if (i === 1) setScopeKind('from');
        else if (i === 2) setScopeKind('only');
      });
    };
    body = (
      <>
        {title(run !== null ? ONEPAGE_COPY.editTitle : ONEPAGE_COPY.title)}
        {continueRow}
        {draftInfo !== null ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.space['2'] }}>
            <AppText variant="callout" color="text.secondary" style={{ flex: 1 }}>{draftInfo.headline}</AppText>
            <TextButton label={C.why} onPress={() => { setSheet({ kind: 'coachDraftWhy', reasons: draftInfo.reasons }); }} />
          </View>
        ) : null}
        {offline ? (
          <StatusLine icon="wifi.slash" tone="warning" text={ONEPAGE_COPY.offline} />
        ) : aiOff ? (
          <StatusLine icon="nosign" tone="warning" text={ONEPAGE_COPY.aiOff} />
        ) : null}
        {stale ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={ONEPAGE_COPY.stale} action={<TextButton label={ONEPAGE_COPY.refresh} onPress={refresh} />} /> : null}
        {plan.heldForPain.length > 0 ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={`${C.heldForPain}: ${plan.heldForPain.map(s.nameOf).join(', ')}`} /> : null}
        <Group>
          <Row title={ONEPAGE_COPY.goal} subtitle={onePageGoalValue(answers)} onPress={() => { setSheet({ kind: 'onePage', which: 'goal' }); }} />
          <Row title={ONEPAGE_COPY.days} subtitle={onePageDaysValue(answers, s.profileSplit)} onPress={() => { setSheet({ kind: 'onePage', which: 'days' }); }} />
          <Row title={ONEPAGE_COPY.length} subtitle={onePageLengthValue(answers)} onPress={() => { setSheet({ kind: 'onePage', which: 'length' }); }} />
          <Row title={ONEPAGE_COPY.block} subtitle={onePageBlockValue(answers)} onPress={() => { setSheet({ kind: 'onePage', which: 'block' }); }} />
          <Row title={ONEPAGE_COPY.prefs} subtitle={prefsRowValue(answers)} onPress={() => { setSheet({ kind: 'onePage', which: 'prefs' }); }} />
          {needsLiftCheck ? (
            <Row
              title={ONEPAGE_COPY.lifts}
              subtitle={ONEPAGE_COPY.liftsToCheck(s.lifts(answers).filter((l) => l.open).length)}
              icon="exclamationmark.triangle"
              onPress={() => { setSheet({ kind: 'onePage', which: 'lifts' }); }}
            />
          ) : null}
          {run !== null ? <Row title={ONEPAGE_COPY.applyTo} subtitle={applyToValue} onPress={openApplyTo} /> : null}
        </Group>
        {run !== null && blockView !== null ? (
          <WeekStrip weeks={planWeekStrip(planTabChips(blockView.strip, viewed ?? run.week))} onSelect={(w) => { setViewWeek(w); }} />
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <AppText variant="sectionLabel" color="text.secondary">{ONEPAGE_COPY.yourWeek}</AppText>
          <AppText variant="callout" color="text.secondary" numeric>
            {runningRows !== null
              ? (editView?.items.length ?? 0) > 0
                ? ONEPAGE_COPY.acceptedOf(editView?.accepted ?? 0, editView?.items.length ?? 0)
                : ONEPAGE_COPY.noChanges
              : `${String(answers.sessions)} days · ~${String(plan.days.reduce((n, d) => n + d.minutes, 0))} min`}
          </AppText>
        </View>
        <View>
          {rows.map((r, i) => {
            const rr = runningRows !== null ? (r as PbRunningDayRow) : null;
            return (
              <View key={r.index} style={{ paddingVertical: theme.space['2'], borderTopWidth: i === 0 ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'], opacity: rr !== null && rr.minutesText === '' && rr.mainLifts === '' ? 0.5 : 1 }}>
                <View style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
                  {rr?.done === true ? (
                    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: theme.colors['status.done.subtle'], alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="checkmark" color="status.done" size={12} weight="bold" />
                    </View>
                  ) : (
                    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: theme.colors['text.tertiary'], alignItems: 'center', justifyContent: 'center' }}>
                      <AppText variant="label" color="text.secondary" numeric style={{ fontSize: 13, lineHeight: 16 }}>{String(r.n)}</AppText>
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="body">{r.name}</AppText>
                    {r.mainLifts !== '' ? <AppText variant="callout" color="text.secondary" numberOfLines={1}>{r.mainLifts}</AppText> : null}
                  </View>
                  <AppText variant="callout" color="text.secondary" numeric>{rr?.done === true ? rr.doneText ?? '' : r.minutesText}</AppText>
                </View>
                {rr?.changes.map((c) => (
                  <ChangeLine
                    key={c.id}
                    text={c.text}
                    accepted={c.accepted}
                    nextWeek={c.nextWeek}
                    onAccept={() => { setRejected((prev) => { const n = new Set(prev); n.delete(c.id); return n; }); }}
                    onReject={() => { setRejected((prev) => { const n = new Set(prev); n.add(c.id); return n; }); }}
                  />
                ))}
              </View>
            );
          })}
        </View>
        {runningRows !== null && (editView?.items.length ?? 0) > 0 ? (
          <View style={{ flexDirection: 'row', gap: theme.space['4'] }}>
            <TextButton label={PB_EDIT_COPY.acceptAll} onPress={() => { setRejected(new Set()); }} />
            <TextButton label={PB_EDIT_COPY.rejectAll} tone="secondary" onPress={() => { setRejected(new Set(editView?.items.map((it) => it.id) ?? [])); }} />
          </View>
        ) : null}
        {week.line !== null ? (
          <AppText variant="callout" color="text.secondary" numeric style={{ minHeight: 44 }}>
            {week.line}
          </AppText>
        ) : null}
        <Group>
          <Row title={coachRowLabel} icon="sparkles" disabled={offline || aiOff} onPress={() => { navigation.navigate('Coach', { entry: { kind: 'today' }, focus: true, draft: '' }); }} />
        </Group>
        <Group>
          <Row title={draftRowLabel} icon="sparkles" disabled={offline || aiOff} onPress={() => { setDraftPhase('idle'); setSheet({ kind: 'coachDraft' }); }} />
        </Group>
      </>
    );
  } else if (plan !== null) {
    const days = dayViews(plan, answers, s.nameOf);
    const week = builderWeekView(plan, answers, s.muscleInfoOf);
    body = (
      <>
        {title(fromChange ? CHANGE_PLAN_COPY.changes : C.plan)}
        {draftInfo !== null ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.space['2'] }}>
            <AppText variant="callout" color="text.secondary" style={{ flex: 1 }}>{draftInfo.headline}</AppText>
            <TextButton label={C.why} onPress={() => { setSheet({ kind: 'coachDraftWhy', reasons: draftInfo.reasons }); }} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="callout" color="text.secondary">{`${String(answers.weeks)} weeks · ${PB_EFFORTS.find((e) => e.key === answers.effort)?.label ?? ''}`}</AppText>
          <AppText variant="callout" color="text.secondary">{`${String(answers.minutes)} min`}</AppText>
        </View>
        {plan.heldForPain.length > 0 ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={`${C.heldForPain}: ${plan.heldForPain.map(s.nameOf).join(', ')}`} /> : null}
        {editView !== null && run !== null ? (
          <>
            {editView.tooShort ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={PB_EDIT_COPY.tooShort(run.week)} /> : null}
            <PlanChangesCard
              view={editView}
              scope={scopeKind}
              week={scopeWeek}
              onToggle={(id) => {
                const next = new Set(rejected);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setRejected(next);
              }}
              onAll={(accept) => {
                setRejected(accept ? new Set() : new Set(editView.items.map((it) => it.id)));
              }}
              onScope={setScopeKind}
            />
            <PlanWeeksBlock
              block={{ views: editView.views, current: run.week, done: false, header: editView.views[0]?.header ?? '', line: '' }}
              viewed={viewWeek ?? run.week}
              onView={setViewWeek}
            />
          </>
        ) : null}
        {editView !== null ? null : (
        <View style={{ gap: theme.space['2'] }}>
          {days.map((d) => {
            const open = openDay === d.index;
            return (
              <Card key={d.index} style={{ padding: 0, gap: 0 }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { setOpenDay(open ? -1 : d.index); }} style={{ padding: theme.space['4'], flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.space['2'] }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="headline">{d.title}</AppText>
                    <AppText variant="callout" color="text.secondary">{d.sub}</AppText>
                  </View>
                  <AppText variant="callout" color="text.secondary" numeric>{`${d.right} ${open ? '⌄' : '›'}`}</AppText>
                </Pressable>
                {open ? (
                  <View style={{ backgroundColor: theme.colors['bg.raised'], paddingHorizontal: theme.space['4'], paddingVertical: theme.space['2'], borderBottomLeftRadius: theme.radius.md, borderBottomRightRadius: theme.radius.md }}>
                    {d.rows.map((r) => (
                      <Pressable key={r.key} accessibilityRole="button" onPress={() => { setSheet({ kind: 'exercise', day: d.index, key: r.key }); }} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: theme.space['2'], borderBottomWidth: theme.dividerWidth, borderBottomColor: theme.colors['border.divider'] }}>
                        {answers.supersets ? <AppText variant="label" color="text.tertiary" style={{ width: 20 }}>{r.pair ?? ''}</AppText> : null}
                        {r.main && r.kg === null ? (
                          <View style={{ flex: 1, paddingVertical: theme.space['1'] }}>
                            <AppText variant="callout" style={{ fontWeight: '600' }}>{r.name}</AppText>
                            <AppText variant="label" color="text.secondary" numeric>{`${r.scheme}${r.est ? ` ${C.est}` : ''}`}</AppText>
                          </View>
                        ) : (
                          <>
                            <AppText variant="callout" style={{ flex: 1, ...(r.main ? { fontWeight: '600' } : {}) }}>{r.name}</AppText>
                            <AppText variant="callout" color="text.secondary" numeric>{r.scheme}</AppText>
                            <AppText variant="callout" numeric style={{ minWidth: 64, textAlign: 'right' }}>{`${r.kg ?? ''}${r.est ? ` ${C.est}` : ''}`}</AppText>
                          </>
                        )}
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
        )}
        {week.line !== null ? (
          <AppText variant="callout" color="text.secondary" numeric style={{ minHeight: 44 }}>
            {week.line}
          </AppText>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
          <AppText variant="callout" color="text.secondary">{C.abs(plan.abs)}</AppText>
          <TextButton label={C.change} onPress={() => { setSheet({ kind: 'abs' }); }} />
        </View>
        <Group>
          <Row title={C.goalsRow} subtitle={goalsRowValue(answers)} onPress={() => { openFromPlan('goals'); }} />
          <Row title={C.weekRow} subtitle={weekRowValue(answers)} onPress={() => { openFromPlan('week'); }} />
          <Row title={C.prefsRow} subtitle={prefsRowValue(answers)} onPress={() => { openFromPlan('prefs'); }} />
        </Group>
      </>
    );
  }

  // ---------------------------------------------------------------------------
  // Sheets

  let sheetBody: ReactNode = null;
  let sheetFooter: ReactNode = null;
  if (sheet?.kind === 'info') {
    sheetBody = (
      <>
        <AppText variant="headline">{sheet.title}</AppText>
        {typeof sheet.lines === 'string' ? (
          <AppText variant="body" color="text.secondary">{sheet.lines}</AppText>
        ) : (
          sheet.lines.map(([k, v]) => (
            <View key={k} style={{ gap: 2 }}>
              <AppText variant="headline">{k}</AppText>
              <AppText variant="callout" color="text.secondary">{v}</AppText>
            </View>
          ))
        )}
      </>
    );
  } else if (sheet?.kind === 'lift') {
    const lift = s.lifts(answers).find((l) => l.key === sheet.key);
    const kit = kitOf(sheet.key);
    const step = (dir: 1 | -1): void => {
      if (kit === null) return;
      const loads = kit.loads;
      const next = dir > 0 ? loads.find((l) => l > sheet.value + 1e-9) : [...loads].reverse().find((l) => l < sheet.value - 1e-9);
      if (next !== undefined) setSheet({ ...sheet, value: next });
    };
    const stale = lift?.status === 'stale';
    sheetBody = (
      <>
        <AppText variant="headline">{s.nameOf(sheet.key)}</AppText>
        {lift === undefined ? null : <AppText variant="callout" color="text.secondary">{liftFromLine(lift, s.nameOf, (utc) => formatShortDate(toMs(utc), s.tz))}</AppText>}
        <Stepper label={C.weight} value={`${fmt(sheet.value)} ${kit?.unit ?? s.unit}${perHand(sheet.key) ? ' each' : ''}`} onDown={() => { step(-1); }} onUp={() => { step(1); }} />
        <Stepper label={C.reps} value={String(sheet.reps)} onDown={() => { setSheet({ ...sheet, reps: Math.max(1, sheet.reps - 1) }); }} onUp={() => { setSheet({ ...sheet, reps: Math.min(30, sheet.reps + 1) }); }} />
        {lift !== undefined && lift.status !== 'recent' && lift.sources.length > 1 && lift.from?.kind !== 'history' && lift.from?.kind !== 'entered' ? (
          <View style={{ gap: theme.space['1'] }}>
            <AppText variant="sectionLabel" color="text.secondary">{C.otherLift}</AppText>
            {lift.sources.map((src) => (
              <Chip key={src.index} size="min" label={`${s.nameOf(src.fromKey)} · ${C.est} ${src.six === null ? '—' : `${fmt(src.six)} ${kit?.unit ?? s.unit}`}`} selected={lift.from?.kind === 'similar' && lift.from.index === src.index} onPress={() => { set({ ...answers, lifts: { ...answers.lifts, [sheet.key]: { kind: 'similar', source: src.index } } }); setSheet(null); }} />
            ))}
          </View>
        ) : null}
      </>
    );
    sheetFooter = (
      <>
        {stale ? <SecondaryButton label={C.stillRight} onPress={() => { set({ ...answers, lifts: { ...answers.lifts, [sheet.key]: { kind: 'confirmed' } } }); setSheet(null); }} /> : null}
        <PrimaryButton
          label={C.save}
          onPress={() => {
            const unit = kit?.unit ?? 'kg';
            const f = lift?.from;
            const unchanged = f != null && (f.kind === 'history' || f.kind === 'entered') && f.value === sheet.value && f.reps === sheet.reps;
            set({ ...answers, lifts: { ...answers.lifts, [sheet.key]: unchanged ? (f.kind === 'history' && lift?.status === 'stale' ? { kind: 'confirmed' } : (answers.lifts[sheet.key] ?? { kind: 'confirmed' })) : { kind: 'entered', value: sheet.value, unit, reps: sheet.reps } } });
            setSheet(null);
          }}
        />
      </>
    );
  } else if (sheet?.kind === 'addLift') {
    sheetBody = (
      <>
        <AppText variant="headline">{C.addLift.replace('＋ ', '')}</AppText>
        <Group>
          {PB_EXTRA_LIFTS.filter((k) => !answers.extraLifts.includes(k) && kitOf(k) !== null).map((k) => (
            <Row key={k} title={s.nameOf(k)} onPress={() => { set({ ...answers, extraLifts: [...answers.extraLifts, k] }); setSheet(null); }} />
          ))}
        </Group>
      </>
    );
  } else if (sheet?.kind === 'spec') {
    const choices = targetChoices((k) => s.kitOf(k) !== null);
    sheetBody = (
      <>
        <AppText variant="headline">{C.specific}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
          {choices.map((t: PlanTarget) => (
            <Chip
              key={t}
              size="min"
              label={t}
              selected={answers.specific.includes(t)}
              onPress={() => {
                if (answers.specific.includes(t)) set({ ...answers, specific: answers.specific.filter((x) => x !== t) });
                else if (answers.specific.length >= 4) setToast({ text: C.upTo4 });
                else set({ ...answers, specific: [...answers.specific, t] });
              }}
            />
          ))}
        </View>
      </>
    );
  } else if (sheet?.kind === 'abs' && plan !== null) {
    sheetBody = (
      <>
        <AppText variant="headline">{C.abs(plan.abs)}</AppText>
        <Boxes
          items={PB_ABS_OPTIONS.map((n) => ({ key: String(n), label: String(n), selected: plan.abs === n }))}
          onPick={(k) => {
            setSheet(null);
            void build({ ...answers, abs: Number(k) as PlanBuilderAnswers['abs'] }, `Abs ${k} sets a week`, answers);
          }}
        />
      </>
    );
  } else if (sheet?.kind === 'other') {
    const q = prefQuestions(answers).flatMap((g) => g.questions).find((x) => x.id === sheet.qId);
    sheetBody =
      q === undefined ? null : (
        <>
          <AppText variant="headline">{`${q.label}: ${C.otherPick.toLowerCase()}`}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
            {q.other
              .filter((k) => s.kitOf(k) !== null)
              .map((k) => (
                <Chip key={k} size="min" label={s.nameOf(k)} selected={otherOf(answers, q.id) === k} onPress={() => { set({ ...answers, prefs: { ...answers.prefs, [q.id]: { other: k } } }); setSheet(null); }} />
              ))}
          </View>
        </>
      );
  } else if (sheet?.kind === 'likes' || sheet?.kind === 'never') {
    // (Ben, 2 Nov) One exercise is liked or not preferred, never both: adding it to one list takes it off the other
    // (`pbSetExercisePreference`, as Profile and the coach).
    const list = sheet.kind === 'likes' ? answers.likes : answers.never;
    const toggle = (k: string): void => {
      if (list.includes(k)) {
        set(sheet.kind === 'likes' ? { ...answers, likes: answers.likes.filter((x) => x !== k) } : { ...answers, never: answers.never.filter((x) => x !== k) });
        return;
      }
      const r = pbSetExercisePreference(answers, k, sheet.kind === 'likes' ? 'preferred' : 'not_preferred');
      if (r.kind === 'ok') set({ ...answers, ...r.parts });
    };
    sheetBody = (
      <>
        <AppText variant="headline">{sheet.kind === 'likes' ? C.likes : C.notPreferred}</AppText>
        {likeGroups((k) => s.kitOf(k) !== null).map((g) => (
          <View key={g.muscle} style={{ gap: theme.space['1'] }}>
            <AppText variant="sectionLabel" color="text.secondary">{g.muscle}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
              {g.keys.map((k) => (
                <Chip key={k} size="min" label={s.nameOf(k)} selected={list.includes(k)} onPress={() => { toggle(k); }} />
              ))}
            </View>
          </View>
        ))}
      </>
    );
  } else if (sheet?.kind === 'exercise' && plan !== null) {
    const e: PbExercise | undefined = plan.days.find((d) => d.index === sheet.day)?.exercises.find((x) => x.key === sheet.key);
    sheetBody =
      e === undefined ? null : (
        <>
          <AppText variant="headline">{s.nameOf(e.key)}</AppText>
          {e.main !== null && e.main.warmup.length > 0 ? <AppText variant="callout" color="text.secondary" numeric>{`${C.warmup}: ${pbWarmUpText(e.main.warmup, perHand(e.key))}`}</AppText> : null}
          <AppText variant="callout" color="text.secondary">
            {e.main?.start?.from?.kind === 'similar' ? `${C.est} · ${s.nameOf(e.main.start.from.fromKey)}` : e.why}
          </AppText>
        </>
      );
  } else if (sheet?.kind === 'coachDraft') {
    const facts: readonly PlanDraftFact[] = services.planDraftCoach.facts(s, answers);
    sheetBody = (
      <>
        <AppText variant="headline">{C.coachDraftTitle}</AppText>
        <StatusLine
          icon={coachReach === 'ok' ? 'checkmark.circle' : 'info.circle'}
          tone={coachReach === 'ok' ? 'info' : 'warning'}
          text={draftPhase === 'failed' ? C.coachDraftFailed : coachReach === null ? '…' : BUILDER_STATUS_WORD[coachReach]}
        />
        {/* (spec §5) Check your lifts still runs first; while it hasn't, the draft uses recent/estimated numbers rather than being skipped. */}
        {s.needsCheck ? <AppText variant="callout" color="text.secondary">{C.coachDraftNeedsCheck}</AppText> : null}
        {coachReach === 'ok' ? (
          facts.length === 0 ? null : (
            <View style={{ gap: theme.space['1'] }}>
              {facts.map((f) => (
                <AppText key={f.code} variant="callout" color="text.secondary">{f.text}</AppText>
              ))}
            </View>
          )
        ) : null}
      </>
    );
    sheetFooter =
      coachReach === 'ok' ? (
        <View style={{ flexDirection: 'row', gap: theme.space['2'] }}>
          <View style={{ flex: 1 }}>
            <SecondaryButton label={C.coachDraftContinue} onPress={() => { setSheet(null); }} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton label={draftPhase === 'failed' ? C.retry : C.coachDraftButton} busy={draftPhase === 'busy'} onPress={() => void runCoachDraft()} />
          </View>
        </View>
      ) : (
        <SecondaryButton label={C.coachDraftContinue} onPress={() => { setSheet(null); }} />
      );
  } else if (sheet?.kind === 'coachDraftWhy') {
    sheetBody = (
      <>
        <AppText variant="headline">{C.why}</AppText>
        {sheet.reasons.length === 0 ? (
          <AppText variant="callout" color="text.secondary">{C.coachDraftNoReasons}</AppText>
        ) : (
          sheet.reasons.map((r, i) => (
            <AppText key={`${r.section}${String(i)}`} variant="callout" color="text.secondary">{r.line}</AppText>
          ))
        )}
      </>
    );
  } else if (sheet?.kind === 'onePage') {
    const which = sheet.which;
    sheetFooter = <PrimaryButton label={C.done} busy={busy} onPress={() => void onePageDone(answers)} />;
    if (which === 'goal') {
      sheetBody = (
        <>
          <AppText variant="headline">{ONEPAGE_COPY.goal}</AppText>
          <Question label={C.effort} onInfo={() => { setSheet({ kind: 'info', title: C.effort, lines: PB_INFO.effort }); }}>
            <Boxes items={PB_EFFORTS.map((e) => ({ key: e.key, label: e.label, rec: e.key === 'standard', selected: answers.effort === e.key }))} onPick={(k) => { set({ ...answers, effort: k as PlanBuilderAnswers['effort'] }); }} />
          </Question>
          <Question label={C.focus} onInfo={() => { setSheet({ kind: 'info', title: C.focus, lines: PB_INFO.focus }); }}>
            <Boxes items={PB_FOCUSES.map((f) => ({ key: f.key, label: f.label, rec: f.key === 'balanced', selected: answers.focus === f.key }))} onPick={(k) => { set({ ...answers, focus: k as PlanBuilderAnswers['focus'] }); }} />
          </Question>
          <Question label={C.priorities} onInfo={() => { setSheet({ kind: 'info', title: C.priorities, lines: PB_INFO.priority }); }}>
            <Boxes
              items={[
                { key: 'no', label: 'No', selected: !yes },
                { key: 'yes', label: 'Yes', selected: yes },
              ]}
              onPick={(k) => {
                setPriYes(k === 'yes');
                if (k === 'no') set({ ...answers, priorities: [], specific: [] });
              }}
            />
            {yes ? (
              <>
                <Boxes
                  columns={3}
                  items={PB_GROUP_LIST.map((g) => ({ key: g, label: g, selected: answers.priorities.includes(g) }))}
                  onPick={(k) => {
                    const next = pbTogglePriority(answers, k as PlanBuilderAnswers['priorities'][number]);
                    if (next === null) setToast({ text: C.upTo2 });
                    else set(next);
                  }}
                />
                <AppText variant="callout" color="text.secondary">{C.specific}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
                  {targetChoices((k) => s.kitOf(k) !== null).map((t) => (
                    <Chip
                      key={t}
                      size="min"
                      label={t}
                      selected={answers.specific.includes(t)}
                      onPress={() => {
                        if (answers.specific.includes(t)) set({ ...answers, specific: answers.specific.filter((x) => x !== t) });
                        else if (answers.specific.length >= 4) setToast({ text: C.upTo4 });
                        else set({ ...answers, specific: [...answers.specific, t] });
                      }}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </Question>
          {plan !== null ? (
            <Question label={C.abs(plan.abs)}>
              <Boxes items={PB_ABS_OPTIONS.map((n) => ({ key: String(n), label: String(n), selected: plan.abs === n }))} onPick={(k) => { set({ ...answers, abs: Number(k) as PlanBuilderAnswers['abs'] }); }} />
            </Question>
          ) : null}
        </>
      );
    } else if (which === 'days') {
      sheetBody = (
        <>
          <AppText variant="headline">{ONEPAGE_COPY.days}</AppText>
          <Question label={C.sessions}>
            <Boxes items={[2, 3, 4, 5, 6, 7].map((n) => ({ key: String(n), label: String(n), selected: answers.sessions === n }))} onPick={(k) => { set(pbWithSessions(answers, Number(k))); }} />
          </Question>
          <Question label={C.days}>
            <Boxes
              columns={2}
              items={[
                { key: 'any', label: C.anyDays, selected: answers.schedule === 'any' },
                { key: 'set', label: C.setDays, selected: answers.schedule === 'set' },
              ]}
              onPick={(k) => { set({ ...answers, schedule: k as PlanBuilderAnswers['schedule'] }); }}
            />
            {answers.schedule === 'set' ? <DayRow on={(d) => answers.days.includes(d)} onTap={(d) => { set(pbToggleDay(answers, d)); }} /> : null}
          </Question>
          <Question label={C.split} note={rotatesLine(answers, s.profileSplit)}>
            <Boxes columns={2} items={splitBoxes(answers, s.profileSplit).map((b) => ({ key: b.key, label: b.label, selected: b.selected }))} onPick={(k) => { set({ ...answers, split: k as PlanBuilderAnswers['split'] }); }} />
          </Question>
          <Question label={C.other}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
              {PB_SPORT_CHIPS.map((sp) => {
                const o = answers.other.find((x) => x.sport === sp);
                return <Chip key={sp} size="min" label={`${o?.star === true ? '★ ' : ''}${sp}`} selected={o !== undefined} onPress={() => { set(pbTapSport(answers, sp)); }} />;
              })}
            </View>
            {answers.other.map((o) => (
              <View key={o.sport} style={{ gap: theme.space['1'] }}>
                <AppText variant="callout" color="text.secondary">
                  {o.sport === 'Running' && o.longRunDay != null ? `Runs · long run ${PB_WEEKDAYS[o.longRunDay] ?? ''}` : o.sport}
                </AppText>
                <DayRow on={(d) => o.days.includes(d)} onTap={(d) => { set(pbToggleSportDay(answers, o.sport, d)); }} />
                {o.sport === 'Running' && o.days.length > 1 ? (
                  <TextButton
                    label="Change long run"
                    tone="secondary"
                    onPress={() => {
                      const i = o.days.indexOf(o.longRunDay ?? -1);
                      const longRunDay = o.days[(i + 1) % o.days.length] ?? null;
                      set({ ...answers, other: answers.other.map((x) => (x.sport === 'Running' ? { ...x, longRunDay } : x)) });
                    }}
                  />
                ) : null}
              </View>
            ))}
          </Question>
        </>
      );
    } else if (which === 'length') {
      const lenOther = !(PB_LENGTHS as readonly number[]).includes(answers.minutes);
      sheetBody = (
        <>
          <AppText variant="headline">{ONEPAGE_COPY.length}</AppText>
          <Question label={C.minutes}>
            <Boxes
              columns={4}
              items={[...PB_LENGTHS.map((n) => ({ key: String(n), label: String(n), selected: answers.minutes === n })), { key: 'other', label: lenOther ? String(answers.minutes) : C.otherPick, selected: lenOther }]}
              onPick={(k) => {
                setLenOpen(k === 'other');
                if (k !== 'other') set({ ...answers, minutes: Number(k) });
              }}
            />
            {lenOther || lenOpen ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
                <Chip size="min" label="−" accessibilityLabel="Shorter" selected={false} onPress={() => { set({ ...answers, minutes: Math.max(15, answers.minutes - 5) }); }} />
                <AppText variant="headline" numeric>{`${String(answers.minutes)} min`}</AppText>
                <Chip size="min" label="＋" accessibilityLabel="Longer" selected={false} onPress={() => { set({ ...answers, minutes: Math.min(180, answers.minutes + 5) }); }} />
              </View>
            ) : null}
          </Question>
          <Question label={C.supersets} onInfo={() => { setSheet({ kind: 'info', title: C.supersets, lines: PB_INFO.supersets }); }}>
            <Boxes columns={2} items={[{ key: 'no', label: 'No', selected: !answers.supersets }, { key: 'yes', label: 'Yes', selected: answers.supersets }]} onPick={(k) => { set({ ...answers, supersets: k === 'yes' }); }} />
          </Question>
          <Question label={C.warmups}>
            <Boxes columns={3} items={PB_WARMUPS.map((w) => ({ key: w.key, label: w.label, selected: (answers.warmups ?? 'full') === w.key }))} onPick={(k) => { const w = PB_WARMUPS.find((x) => x.key === k); if (w !== undefined) set({ ...answers, warmups: w.key }); }} />
          </Question>
          <Question label={C.gym}>
            {s.gym === null ? (
              <StatusLine icon="info.circle" tone="info" text={C.noGym} action={<TextButton label={C.useTypicalGym} onPress={() => void services.setup.useTypicalGym().then(() => { changed(); load(answers); })} />} />
            ) : (
              <AppText variant="body">{s.gym.name}</AppText>
            )}
          </Question>
        </>
      );
    } else if (which === 'block') {
      const expect = s.expect(answers);
      const expectView = expectTable(expect, answers.weeks, s.nameOf, unitOf, s.unit);
      sheetBody = (
        <>
          <AppText variant="headline">{ONEPAGE_COPY.block}</AppText>
          <Question label={C.length}>
            <Boxes items={PB_WEEKS.map((w) => ({ key: String(w), label: `${String(w)} weeks`, rec: w === 6, selected: answers.weeks === w }))} onPick={(k) => { set({ ...answers, weeks: Number(k) as PlanBuilderAnswers['weeks'] }); }} />
          </Question>
          {expect.rows.length > 0 ? (
            <Question label={C.expect(answers.weeks)}>
              <Card>
                <FitTable cells={[expectView.head, ...expectView.rows.map((r) => r.cells)]}>
                  {(widths) => (
                    <>
                      <TableRow cells={expectView.head} widths={widths} head />
                      {expectView.rows.map((r) => (
                        <TableRow key={r.key} cells={r.cells} widths={widths} />
                      ))}
                    </>
                  )}
                </FitTable>
              </Card>
            </Question>
          ) : null}
        </>
      );
    } else if (which === 'prefs') {
      sheetBody = (
        <>
          <AppText variant="headline">{ONEPAGE_COPY.prefs}</AppText>
          {run !== null ? <NotPreferredInPlanLines answers={answers} /> : null}
          {prefQuestions(answers).map((g) => (
            <View key={g.group} style={{ gap: theme.space['3'] }}>
              <AppText variant="title2">{g.group}</AppText>
              {g.questions.map((q) => {
                const a = answers.prefs[q.id];
                const sug = s.prefSuggestion(q.id);
                const other = otherOf(answers, q.id);
                const pick = (v: PlanPrefAnswer): void => { set({ ...answers, prefs: { ...answers.prefs, [q.id]: v } }); };
                return (
                  <View key={q.id} style={{ gap: theme.space['2'] }}>
                    <Question label={q.label}>
                      <Boxes
                        columns={2}
                        items={[
                          { key: '0', label: q.labels[0], rec: sug === 0 && a === undefined, selected: a === 0 },
                          { key: '1', label: q.labels[1], rec: sug === 1 && a === undefined, selected: a === 1 },
                          { key: 'other', label: other === null ? C.otherPick : s.nameOf(other), selected: other !== null },
                          { key: 'either', label: C.noPreference, selected: a === 'either' },
                        ]}
                        onPick={(k) => { if (k === 'other') setOpenOtherQ(q.id); else { setOpenOtherQ(null); pick(k === 'either' ? 'either' : k === '0' ? 0 : 1); } }}
                      />
                    </Question>
                    {other !== null || openOtherQ === q.id ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
                        {q.other.filter((k) => s.kitOf(k) !== null).map((k) => (
                          <Chip key={k} size="min" label={s.nameOf(k)} selected={other === k} onPress={() => { setOpenOtherQ(null); set({ ...answers, prefs: { ...answers.prefs, [q.id]: { other: k } } }); }} />
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ))}
          <Question label={C.likes}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
              {answers.likes.map((k) => (
                <Chip key={k} size="min" label={`${s.nameOf(k)} ×`} selected onPress={() => { set({ ...answers, likes: answers.likes.filter((x) => x !== k) }); }} />
              ))}
            </View>
            {likeGroups((k) => s.kitOf(k) !== null).map((g) => (
              <View key={g.muscle} style={{ gap: theme.space['1'] }}>
                <AppText variant="sectionLabel" color="text.secondary">{g.muscle}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
                  {g.keys.map((k) => (
                    <Chip
                      key={k}
                      size="min"
                      label={s.nameOf(k)}
                      selected={answers.likes.includes(k)}
                      onPress={() => {
                        if (answers.likes.includes(k)) { set({ ...answers, likes: answers.likes.filter((x) => x !== k) }); return; }
                        const r = pbSetExercisePreference(answers, k, 'preferred');
                        if (r.kind === 'ok') set({ ...answers, ...r.parts });
                      }}
                    />
                  ))}
                </View>
              </View>
            ))}
          </Question>
          <Question label={C.notPreferred}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
              {answers.never.map((k) => (
                <Chip key={k} size="min" label={`${s.nameOf(k)} ×`} selected onPress={() => { set({ ...answers, never: answers.never.filter((x) => x !== k) }); }} />
              ))}
            </View>
            {likeGroups((k) => s.kitOf(k) !== null).map((g) => (
              <View key={g.muscle} style={{ gap: theme.space['1'] }}>
                <AppText variant="sectionLabel" color="text.secondary">{g.muscle}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
                  {g.keys.map((k) => (
                    <Chip
                      key={k}
                      size="min"
                      label={s.nameOf(k)}
                      selected={answers.never.includes(k)}
                      onPress={() => {
                        if (answers.never.includes(k)) { set({ ...answers, never: answers.never.filter((x) => x !== k) }); return; }
                        const r = pbSetExercisePreference(answers, k, 'not_preferred');
                        if (r.kind === 'ok') set({ ...answers, ...r.parts });
                      }}
                    />
                  ))}
                </View>
              </View>
            ))}
          </Question>
        </>
      );
    } else {
      // which === 'lifts'
      const lifts = s.lifts(answers);
      const headUnit = pbTableUnit(lifts.map((l) => unitOf(l.key)), s.unit);
      const liftRows = checkRows(lifts, s.nameOf, perHand, unitOf, headUnit);
      const bal = balanceRows(lifts, s.nameOf);
      const left = PB_EXTRA_LIFTS.filter((k) => !answers.extraLifts.includes(k) && kitOf(k) !== null);
      sheetBody = (
        <>
          <AppText variant="headline">{ONEPAGE_COPY.lifts}</AppText>
          <Card>
            <FitTable cells={[checkHeader(headUnit), ...liftRows.map((r) => [r.name, r.six, r.oneRm])]}>
              {(widths) => (
                <>
                  <TableRow cells={checkHeader(headUnit)} widths={widths} head />
                  {liftRows.map((r) => (
                    <Pressable
                      key={r.key}
                      accessibilityRole="button"
                      accessibilityLabel={`${r.name}, ${r.six}${r.est ? `, ${C.est}` : ''}`}
                      onPress={() => {
                        const l = lifts.find((x) => x.key === r.key);
                        const from = l?.from;
                        const value = from?.kind === 'similar' || from == null ? (l?.six ?? kitOf(r.key)?.loads[0] ?? 20) : from.value;
                        const reps = from?.kind === 'similar' || from == null ? 6 : from.reps;
                        setSheet({ kind: 'lift', key: r.key, value, reps });
                      }}
                    >
                      <TableRow cells={[r.name, r.six, r.oneRm]} widths={widths} dim={r.est} dot={r.open} />
                    </Pressable>
                  ))}
                </>
              )}
            </FitTable>
            {left.length > 0 ? <TextButton label={C.addLift} onPress={() => { setSheet({ kind: 'addLift' }); }} /> : null}
          </Card>
          {bal.length > 0 ? (
            <Question label={C.balance} onInfo={() => { setSheet({ kind: 'info', title: C.balance, lines: PB_INFO.balance }); }}>
              <Card>
                {bal.map((b) => (
                  <TableRow key={b.key} cells={[b.name, '', b.word]} warn={b.warn} />
                ))}
              </Card>
            </Question>
          ) : null}
        </>
      );
      sheetFooter = <TextButton label={C.done} onPress={() => { setSheet(null); }} />;
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'] }}>
      {topBar}
      <Screen footer={footer} toast={toastView}>
        {body}
      </Screen>
      <BottomCard visible={sheet !== null} onClose={() => { setSheet(null); }} {...(sheetFooter === null ? {} : { footer: sheetFooter })}>
        {sheetBody}
      </BottomCard>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Parts

/**
 * (Ben, 26 Oct; app review findings 17, 20) The builder while its read runs: the top bar with `Close` at once (the
 * modal has no swipe-down), then a few static placeholder blocks after `timing.placeholderDelay` (no shimmer).
 */
function PlanSetupLoading({ placeholder, onClose }: { placeholder: boolean; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', paddingTop: insets.top, paddingHorizontal: theme.components.screenMargin, minHeight: 44 + insets.top }}>
        <TextButton label={C.close} tone="secondary" onPress={onClose} />
      </View>
      {placeholder ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['4'], gap: theme.space['3'] }}>
          <View style={{ height: 34, width: '55%', borderRadius: theme.radius.sm, backgroundColor: theme.colors['bg.surface'] }} />
          {[0, 1, 2].map((i) => (
            <View key={String(i)} style={{ height: 64, borderRadius: theme.radius.sm, backgroundColor: theme.colors['bg.surface'] }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A question: its label (ⓘ when it has an explanation), its options, a divider under it (Ben, 22 Oct). */
function Question({ label, onInfo, note, children }: { label: string; onInfo?: () => void; note?: string | null; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['2'], paddingBottom: theme.space['3'], borderBottomWidth: theme.dividerWidth, borderBottomColor: theme.colors['border.divider'] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
          <AppText variant="sectionLabel" color="text.secondary" accessibilityRole="header">
            {label}
          </AppText>
          {onInfo ? <TextButton label="ⓘ" accessibilityLabel={`About ${label}`} tone="secondary" onPress={onInfo} /> : null}
        </View>
        {note ? (
          <AppText variant="label" color="text.tertiary">
            {note}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/**
 * (S3, plan-builder-onepage.md §0 item 1, §2, §4.4) A proposed change under its day: the change in 16 pt text, then
 * a bare tick and a bare cross (44 x 44 hit area, 16 pt glyph, no fill, no border); the chosen one gets a small
 * `bg.raised` disc. Never a labelled button. VoiceOver keeps the words (`Accept change: …` / `Reject change: …`).
 */
function ChangeLine({ text, accepted, nextWeek, onAccept, onReject }: { text: string; accepted: boolean; nextWeek: boolean; onAccept: () => void; onReject: () => void }) {
  const theme = useTheme();
  const label = nextWeek ? `${text} · ${ONEPAGE_COPY.nextWeek}` : text;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 24 + theme.space['3'] }}>
      <AppText variant="callout" numeric color={accepted ? 'text.primary' : 'text.tertiary'} style={{ flex: 1, ...(accepted ? {} : { textDecorationLine: 'line-through' }) }}>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Accept change: ${text}`}
        accessibilityState={{ selected: accepted }}
        onPress={onAccept}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: accepted ? theme.colors['bg.raised'] : 'transparent' }}>
          <Icon name="checkmark" size={16} color={accepted ? 'status.done' : 'text.tertiary'} />
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Reject change: ${text}`}
        accessibilityState={{ selected: !accepted }}
        onPress={onReject}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: !accepted ? theme.colors['bg.raised'] : 'transparent' }}>
          <Icon name="xmark" size={16} color={!accepted ? 'status.danger' : 'text.tertiary'} />
        </View>
      </Pressable>
    </View>
  );
}

/**
 * One row (or grid) of equal answer boxes. (Ben, 2 Nov) Labels never wrap mid-word: the grid drops to fewer columns
 * (`chipGrid`: 4 → 2 → 1, 7 → 4 → 1) until the widest label fits on one line at the row's width and Dynamic Type size;
 * `rec` is the inline ✦. A row's chips are one height. `tight`: 4 pt chip padding (the weekdays).
 */
function Boxes({ items, onPick, columns, gap: gapProp, tight = false }: { items: readonly { key: string; label: string; selected: boolean; rec?: boolean }[]; onPick: (key: string) => void; columns?: number; gap?: number; tight?: boolean }) {
  const theme = useTheme();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const gap = gapProp ?? theme.space['2'];
  const grid = chipGrid({
    labels: items.map((x) => x.label),
    marked: items.map((x) => x.rec === true),
    width: measured ?? windowWidth - 2 * theme.components.screenMargin,
    columns: columns ?? items.length,
    fontScale,
    gap,
    inset: (tight ? theme.space['1'] : theme.space['3']) + 1,
    fontSize: theme.type.label.fontSize,
    maxScale: theme.type.label.maxFontSizeMultiplier,
  });
  const per = grid.columns;
  const rows: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += per) rows.push(items.slice(i, i + per));
  return (
    <View
      style={{ gap }}
      onLayout={(e) => {
        setMeasured(e.nativeEvent.layout.width);
      }}
    >
      {rows.map((r) => (
        <View key={r.map((x) => x.key).join('|')} style={{ flexDirection: 'row', alignItems: 'stretch', gap }}>
          {r.map((x) => (
            <Chip key={x.key} grow tight={tight} oneLine={grid.oneLine} recommended={x.rec === true} size="min" label={x.label} selected={x.selected} onPress={() => { onPick(x.key); }} />
          ))}
          {r.length < per ? Array.from({ length: per - r.length }, (_, i) => <View key={`pad${String(i)}`} style={{ flex: 1 }} />) : null}
        </View>
      ))}
    </View>
  );
}

function DayRow({ on, onTap }: { on: (d: number) => boolean; onTap: (d: number) => void }) {
  const theme = useTheme();
  return <Boxes tight gap={theme.space['1']} items={PB_WEEKDAYS.map((w, d) => ({ key: String(d), label: w, selected: on(d) }))} onPick={(k) => { onTap(Number(k)); }} />;
}

/** A table's rows, given the value columns' widths (`tableValueWidths`) at its measured width and Dynamic Type size. */
function FitTable({ cells, children }: { cells: readonly (readonly string[])[]; children: (widths: readonly number[]) => ReactNode }) {
  const theme = useTheme();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const widths = tableValueWidths({
    rows: cells,
    width: measured ?? windowWidth - 2 * theme.components.screenMargin - 2 * theme.space['4'],
    fontScale,
    gap: theme.space['2'],
    fontSize: theme.type.callout.fontSize,
    maxScale: theme.type.callout.maxFontSizeMultiplier,
  });
  return (
    <View
      onLayout={(e) => {
        setMeasured(e.nativeEvent.layout.width);
      }}
    >
      {children(widths)}
    </View>
  );
}

/**
 * One table row. `widths`: the value columns' widths (`FitTable`), so `Week 6 (est.)` and `1RM est. (kg)` stay on one
 * line; the name column takes the rest and wraps at word boundaries.
 */
function TableRow({ cells, widths, head = false, dim = false, dot = false, warn = false }: { cells: readonly string[]; widths?: readonly number[]; head?: boolean; dim?: boolean; dot?: boolean; warn?: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: head ? 28 : 44, gap: theme.space['2'] }}>
      {cells.map((c, i) => {
        const w = i === 0 ? undefined : widths?.[i - 1];
        return (
          <View key={i} style={{ ...(w === undefined ? { flex: i === 0 && widths === undefined ? 2 : 1 } : { width: w }), flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: i === 0 ? 'flex-start' : 'center' }}>
            <AppText
              variant={head ? 'label' : 'callout'}
              numeric
              color={head ? 'text.tertiary' : warn && i === cells.length - 1 ? 'status.warning' : dim && i > 0 ? 'text.secondary' : 'text.primary'}
              style={i === 0 ? { flexShrink: 1 } : undefined}
              {...(i === 0 ? {} : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 })}
            >
              {c}
            </AppText>
            {dot && i === 0 ? <View accessibilityLabel="Check" style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors['status.warning'] }} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function Stepper({ label, value, onDown, onUp }: { label: string; value: string; onDown: () => void; onUp: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['3'] }}>
      <AppText variant="body">{label}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
        <Chip size="min" label="−" accessibilityLabel={`Less ${label.toLowerCase()}`} selected={false} onPress={onDown} />
        <AppText variant="headline" numeric style={{ minWidth: 72, textAlign: 'center' }}>
          {value}
        </AppText>
        <Chip size="min" label="＋" accessibilityLabel={`More ${label.toLowerCase()}`} selected={false} onPress={onUp} />
      </View>
    </View>
  );
}
