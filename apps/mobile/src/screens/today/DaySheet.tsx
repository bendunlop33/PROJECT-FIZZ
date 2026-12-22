import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ACTIVITY_COPY, DAY_SHEET_COPY, MAIN_LIFT_COPY, REPORT_COPY, TODAY_V2_COPY, type PlannedLinkState, type WorkoutListRow } from '@fizz/domain';
import type { PlanWeekExerciseEdit } from '@fizz/schemas';

import { newUuid } from '../../device/runtime';
import { HEALTH_COPY, NO_DAY_PAIRS, type DayPairsView } from '../../health/health-view';
import type { TodayDaySheet, TodaySessionData } from '../../services/today-session';
import { useServices } from '../../shell/context';
import { useTheme } from '../../theme';
import { AppText, BottomCard, Group, Icon, PrimaryButton, TextButton } from '../../ui';
import { TextField } from '../../ui/layout';
import { SwapSheet } from '../../ui/swap-sheet';
import type { ChoiceSection } from '../../ui/swap-sheet-model';
import { useExercisePicker, usePickerView } from '../../ui/use-exercise-picker';
import { WorkoutList } from '../../ui/workout-list';
import { Chip } from '../../ui/workout';
import { pairedDaySheetRows, type DaySheetOpen, type DaySheetRow, type PairedDaySheetRow } from '../../today/today-view';
import { createAfterDismiss } from '../../workout/after-dismiss';
import { planDayEditScope, type PlanDayEditParam } from '../../workout/plan-day-edit';

/**
 * The day sheet (Ben, 29 Oct; docs/design/day-sheet.md): tap a day on Today's week (or a day row on Library › Plan)
 * → `Thu · Push B`, its status, the day's exercises as Today's card lists them, and this week's actions: `Start`
 * (today), `Do today instead`, `Move to…`, `Skip this week`, `Edit`. (Ben, 3 Dec) Edit opens the standard workout editor on
 * the plan day (`onEditDay`), with the scope switch at its top; the list below is the fallback. It lists the exercises: tap one for `Swap` or
 * `Remove`, or `Add exercise`, with the scope `This week only` (from Today) or `Every week` (from Library). Every
 * change is one versioned write with one Undo (the toast); the tiles and Up next follow on the next read. Values and
 * actions only (minimal copy); every value is the services'. Self-contained, so Today and Library open the same flow.
 */

export type DaySheetTarget = { date: string } | { dayKey: string };
type Toast = { text: string; action?: string; onAction?: () => void };

export function DaySheetFlow({
  target,
  from,
  chosenKey,
  doneRows,
  dateTitle,
  onOpen,
  onStart,
  onPick,
  onClose,
  onChanged,
  onToast,
  onMore,
  onEditDay,
  onDismissed,
  onReport,
}: {
  /** The tile's date or Library's plan day; null: closed. */
  target: DaySheetTarget | null;
  /** Today defaults the scope to This week only; Library to Every week. */
  from: 'today' | 'library';
  /** Today's card's day (Any days: it holds today). */
  chosenKey: string | null;
  /** Done workouts and activities on the tile's date (their Summary or page). */
  doneRows: readonly DaySheetRow[];
  dateTitle: (date: string) => string;
  onOpen: (open: NonNullable<DaySheetOpen>) => void;
  /** `Start` on today's day. */
  onStart: (dayKey: string) => void;
  /** (Ben, 22 Dec) `Pain or illness` on today's day. */
  onReport?: () => void;
  /** The day sheet has gone from the screen (another sheet can open). */
  onDismissed?: () => void;
  /** Any days `Do today instead`: the day on Today's card (nothing written). */
  onPick: (dayKey: string) => void;
  onClose: () => void;
  /** A write landed: re-read the screen. */
  onChanged: () => void;
  onToast: (t: Toast | null) => void;
  /** (Library) The plan day's own page (Open, Make next, Ask coach). */
  onMore?: (() => void) | undefined;
  /**
   * (Ben, 3 Dec) `Edit` opens the standard workout editor on this plan day, scope switch at its top (This week only from
   * Today, Every week from Library). The host navigates; absent (or the day isn't an editable plan day): the sheet's own
   * small exercise list below stays as the fallback.
   */
  onEditDay?: ((e: PlanDayEditParam & { routineId: string }) => void) | undefined;
}) {
  const theme = useTheme();
  const services = useServices();
  const [data, setData] = useState<TodaySessionData | null>(null);
  const [mode, setMode] = useState<'day' | 'edit' | 'to_swap' | 'swap' | 'from_swap'>('day');
  const [moving, setMoving] = useState(false);
  const [scope, setScope] = useState<'week' | 'every'>(from === 'today' ? 'week' : 'every');
  const [row, setRow] = useState<string | null>(null);
  const [weight, setWeight] = useState('');
  const [swap, setSwap] = useState<{ rowId: string | null; exerciseId: string | null; sections: ChoiceSection[] } | null>(null);
  const busy = useRef(false);
  const picker = useExercisePicker();
  const [afterDismiss] = useState(() => createAfterDismiss());
  const [swapAfter] = useState(() => createAfterDismiss());
  const open = target !== null;
  const targetKey = target === null ? null : 'date' in target ? `d:${target.date}` : `k:${target.dayKey}`;

  // Read once the sheet opens (and after each write): Today's data, local only.
  const [readN, setReadN] = useState(0);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void services.todaySession.load().then(
      (d) => {
        if (alive) setData(d);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [services, open, readN]);
  // (Ben, 29 Oct) The day's Health pairs: read with the sheet (and after each write), local only.
  const [pairs, setPairs] = useState<DayPairsView>(NO_DAY_PAIRS);
  const [choosing, setChoosing] = useState<string | null>(null);
  const pairDate = target !== null && 'date' in target ? target.date : null;
  useEffect(() => {
    setPairs(NO_DAY_PAIRS);
    if (pairDate === null) return;
    let alive = true;
    void services.health.dayPairs(pairDate).then(
      (p) => {
        if (alive) setPairs(p);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [services, pairDate, readN]);
  // (Ben, 2 Nov) Each planned run's Link / Unlink on that date: read with the sheet (and after each write), local only.
  const [runLinks, setRunLinks] = useState<Record<string, PlannedLinkState>>({});
  useEffect(() => {
    setRunLinks({});
    if (pairDate === null) return;
    let alive = true;
    void services.activities.links(pairDate).then(
      (l) => {
        if (alive) setRunLinks(l);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [services, pairDate, readN]);
  useEffect(() => {
    setChoosing(null);
    setMode('day');
    setMoving(false);
    setRow(null);
    setWeight('');
    setScope(from === 'today' ? 'week' : 'every');
  }, [targetKey, from]);

  const sheet: TodayDaySheet | null = data === null || target === null ? null : services.todaySession.daySheet(data, target, chosenKey, dateTitle);
  const exclude = sheet?.list.map((r) => r.exerciseId) ?? [];
  const suggested = swap?.sections.flatMap((s) => s.items.map((i) => i.exerciseId)) ?? [];
  const pickerView = usePickerView(picker, exclude, suggested);
  const day = sheet?.day ?? null;
  const rows = day === null || data === null ? null : (data.dayRows[day.key] ?? null);
  const planId = sheet?.planId ?? null;

  function reread() {
    setReadN((n) => n + 1);
    onChanged();
  }

  /** One this-week write against the plan as read, then its toast with Undo (rule 5: Undo against what it wrote). */
  async function weekWrite(change: Parameters<typeof services.plans.weekChange>[0]['change'], text: string) {
    if (busy.current || planId === null || data?.planVersion == null) return;
    busy.current = true;
    try {
      const r = await services.plans.weekChange({ planId, expectedVersion: data.planVersion, opId: newUuid(), change });
      reread();
      if (!r.ok) {
        onToast({ text: DAY_SHEET_COPY.stale });
        return;
      }
      const after = r.plan;
      const learned = r.learned ?? null;
      const drafts = r.draftEdits ?? [];
      onToast({
        text,
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void services.plans.undoWeekChange({ planId: after.id, expectedVersion: after.version, opId: newUuid() }).then(async (u) => {
            if (u.ok && learned !== null) await services.gyms.undoEdit(learned).catch(() => null);
            // The same change on today's Your workout comes back out with it.
            if (u.ok) for (const d of drafts) await services.builder.undo(d.draftId, d.opId, newUuid()).catch(() => null);
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  /** One exercise change in the chosen scope: this week's (the plan) or every week's (the template). */
  async function exerciseWrite(edit: Omit<PlanWeekExerciseEdit, 'week' | 'opId' | 'atUtc' | 'dayIndex'>, text: string) {
    if (day?.dayIndex == null || rows === null) return;
    if (scope === 'week') {
      await weekWrite({ kind: 'exercise', edit: { ...edit, dayIndex: day.dayIndex } }, text);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await services.plans.editDayEveryWeek({ routineId: rows.routineId, expectedVersion: rows.version, opId: newUuid(), edit });
      reread();
      if (!r.ok) {
        onToast({ text: DAY_SHEET_COPY.stale });
        return;
      }
      const actionId = r.actionId;
      const learned = r.learned ?? null;
      onToast({
        text,
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void services.routines.revert({ actionId, opId: newUuid() }).then(async (u) => {
            if (u.ok && learned !== null) await services.gyms.undoEdit(learned).catch(() => null);
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  /** (Ben, 1 Nov) `Make main lift`, every week: one versioned write on the day's template, its toast with Undo. */
  async function makeMain(exerciseId: string, name: string) {
    if (busy.current || rows === null) return;
    busy.current = true;
    try {
      const r = await services.plans.mainLiftEveryWeek({ routineId: rows.routineId, exerciseId, expectedVersion: rows.version, opId: newUuid() });
      reread();
      if (!r.ok) {
        onToast({ text: r.reason === 'stale' ? DAY_SHEET_COPY.stale : r.message });
        return;
      }
      const actionId = r.actionId;
      onToast({
        text: MAIN_LIFT_COPY.madeEveryWeek(name),
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void services.routines.revert({ actionId, opId: newUuid() }).then((u) => {
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  /**
   * (Ben, 2 Nov) `Link`: Ben's planned run is that Health run (one versioned write on his activity), its toast with
   * Undo (Unlink on the version it wrote); `Unlink` likewise, Undo links it again.
   */
  async function runLinkWrite(mode: 'link' | 'unlink', req: { activityId: string; version: number; healthUuid: string }) {
    if (busy.current) return;
    busy.current = true;
    setChoosing(null);
    try {
      type Req = Parameters<typeof services.activities.linkHealth>[0];
      const linkIt = (q: Req) => services.activities.linkHealth(q);
      const unlinkIt = (q: Req) => services.activities.unlinkHealth(q);
      const write = mode === 'link' ? linkIt : unlinkIt;
      const back = mode === 'link' ? unlinkIt : linkIt;
      const r = await write({ activityId: req.activityId, expectedVersion: req.version, healthUuid: req.healthUuid, opId: newUuid() });
      reread();
      if (!r.ok) {
        onToast({ text: r.message });
        return;
      }
      onToast({
        text: mode === 'link' ? ACTIVITY_COPY.linked : ACTIVITY_COPY.unlinked,
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void back({ activityId: req.activityId, expectedVersion: r.activity.version, healthUuid: req.healthUuid, opId: newUuid() }).then((u) => {
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  /** `Pair`: one versioned link (the workout's sets never change, rule 2), its toast with Undo (unlink on what it wrote). */
  /** A day sheet choice: `Pair` with a workout, or `Same workout` as a paired one (joins its link). */
  function choose(healthUuid: string, c: NonNullable<PairedDaySheetRow['pair']>['choices'][number]) {
    return c.same === undefined ? pair(healthUuid, c.sessionId) : sameAs(healthUuid, c.same.linkUuid, c.same.linkVersion);
  }

  /** (Ben, 31 Oct) `Same workout`: the Health workout joins the paired one's link; Undo takes it out again. */
  async function sameAs(healthUuid: string, linkUuid: string, linkVersion: number) {
    if (busy.current) return;
    busy.current = true;
    setChoosing(null);
    try {
      const r = await services.health.sameWorkout({ healthUuid, linkUuid, expectedVersion: linkVersion, opId: newUuid() });
      reread();
      if (!r.ok) {
        onToast({ text: r.message });
        return;
      }
      onToast({
        text: HEALTH_COPY.sameWorkout,
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void services.health.notSameWorkout({ healthUuid, linkUuid, expectedVersion: r.version, opId: newUuid() }).then((u) => {
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  async function pair(healthUuid: string, sessionId: string) {
    if (busy.current) return;
    busy.current = true;
    setChoosing(null);
    try {
      const r = await services.health.link({ healthUuid, sessionId, opId: newUuid() });
      reread();
      if (!r.ok) {
        onToast({ text: r.message });
        return;
      }
      onToast({
        text: HEALTH_COPY.paired,
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void services.health.unlink({ healthUuid: r.healthUuid, expectedVersion: r.version, opId: newUuid() }).then((u) => {
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  /** `Unpair`, on the version the row showed; Undo pairs them again. */
  async function unpair(healthUuid: string, linkVersion: number, sessionId: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await services.health.unlink({ healthUuid, expectedVersion: linkVersion, opId: newUuid() });
      reread();
      if (!r.ok) {
        onToast({ text: r.message });
        return;
      }
      onToast({
        text: HEALTH_COPY.unpaired,
        action: DAY_SHEET_COPY.undo,
        onAction: () => {
          onToast(null);
          void services.health.link({ healthUuid, sessionId, opId: newUuid() }).then((u) => {
            reread();
            if (!u.ok) onToast({ text: u.message });
          });
        },
      });
    } finally {
      busy.current = false;
    }
  }

  /** A row's own page: a Health activity's sheet opens once this one has gone (one sheet at a time on iOS). */
  function openRow(o: NonNullable<DaySheetOpen>) {
    if (o.kind !== 'activity') {
      onOpen(o);
      return;
    }
    afterDismiss.arm(() => {
      onOpen(o);
    });
    onClose();
  }

  // One sheet at a time on iOS: the day sheet closes, then Swap / Add opens once it has gone (and back the same way).
  async function openSwap(rowId: string | null, exerciseId: string | null) {
    const gymId = data?.gymId ?? null;
    picker.open(() => services.exercisePicker.forTemplate(gymId));
    const choices = await services.builder.templateChoices({ gymId, inWorkout: exclude, exerciseId }).catch(() => ({ sections: [] as ChoiceSection[] }));
    setSwap({ rowId, exerciseId, sections: choices.sections.map((x) => ({ focus: x.focus, items: x.items.map((i) => ({ ...i })) })) });
    afterDismiss.arm(() => {
      setMode('swap');
    });
    setMode('to_swap');
  }

  function leaveSwap() {
    swapAfter.arm(() => {
      setMode('edit');
    });
    setMode('from_swap');
  }

  function picked(exerciseId: string) {
    const s = swap;
    setSwap(null);
    picker.close();
    leaveSwap();
    if (s === null || rows === null) return;
    if (s.rowId === null) {
      const last = rows.rows.at(-1)?.rowId ?? null;
      void exerciseWrite({ kind: 'add', rowId: newUuid(), fromExerciseId: null, toExerciseId: exerciseId, afterRowId: last, sets: 3, reps: { min: 8, max: 12 } }, DAY_SHEET_COPY.added);
      return;
    }
    void exerciseWrite({ kind: 'swap', rowId: s.rowId, fromExerciseId: s.exerciseId, toExerciseId: exerciseId }, DAY_SHEET_COPY.swapped);
  }

  /** A typed target for a changed row, kept as typed (the gym learns it). */
  function keepWeight(r: WorkoutListRow, rowId: string) {
    const v = Number(weight.replace(',', '.'));
    if (!(v > 0) || data === null) return;
    // The convention is the exercise's own (the service's); the number is kept as typed.
    void exerciseWrite({ kind: 'swap', rowId, fromExerciseId: r.exerciseId, toExerciseId: r.exerciseId, load: { value: v, unit: data.unit, convention: 'total' } }, `${r.name} ${String(v)}`);
    setWeight('');
  }

  const changed = new Set(sheet?.changed ?? []);
  const shownRows = pairedDaySheetRows(doneRows, pairs, runLinks);
  const rowIdOf = (exerciseId: string) => rows?.rows.find((x) => x.exerciseId === exerciseId)?.rowId ?? null;
  const a = sheet?.actions;
  const status = sheet === null ? null : (
    <AppText variant="callout" color={sheet.status === 'today' ? 'accent' : 'text.secondary'}>
      {sheet.statusText}
    </AppText>
  );

  const dayContent =
    sheet === null || a === undefined ? null : (
      <>
        <View accessible accessibilityLabel={sheet.accessibilityLabel} style={{ gap: 2 }}>
          <AppText variant="title2" accessibilityRole="header">
            {sheet.title}
          </AppText>
          {status}
        </View>
        {sheet.list.length > 0 ? <WorkoutList rows={sheet.list} target={sheet.listTarget} changed={changed} /> : null}
        {shownRows.length > 0 ? (
          <Group>
            {shownRows.map((r) => (
              <DoneRow
                key={r.key}
                row={r}
                choosing={choosing === r.pair?.healthUuid}
                onOpen={openRow}
                onPair={(p) => {
                  const [only] = p.choices;
                  if (p.choices.length === 1 && only !== undefined) void choose(p.healthUuid, only);
                  else setChoosing((c) => (c === p.healthUuid ? null : p.healthUuid));
                }}
                onChoose={(healthUuid, c) => void choose(healthUuid, c)}
                onUnpair={(u, sessionId) => void unpair(u.healthUuid, u.linkVersion, sessionId)}
                runChoosing={choosing === `run:${r.runLink?.activityId ?? ''}`}
                onRunLink={(l) => {
                  const [only] = l.choices;
                  if (l.choices.length === 1 && only !== undefined) void runLinkWrite('link', { activityId: l.activityId, version: l.version, healthUuid: only.healthUuid });
                  else setChoosing((c) => (c === `run:${l.activityId}` ? null : `run:${l.activityId}`));
                }}
                onRunChoose={(l, healthUuid) => void runLinkWrite('link', { activityId: l.activityId, version: l.version, healthUuid })}
                onRunUnlink={(u) => void runLinkWrite('unlink', u)}
              />
            ))}
          </Group>
        ) : null}
        {a.start && day !== null ? <PrimaryButton label={DAY_SHEET_COPY.start} onPress={() => { onStart(day.key); }} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space['5'] }}>
          {a.doToday !== null && day !== null ? (
            <TextButton
              label={DAY_SHEET_COPY.doToday}
              onPress={() => {
                const d = a.doToday;
                if (d === null || day.dayIndex === null) {
                  if (d?.kind === 'pick') onPick(day.key);
                  return;
                }
                if (d.kind === 'pick') onPick(day.key);
                else void weekWrite({ kind: 'place', moves: d.moves }, DAY_SHEET_COPY.doingToday(day.name));
              }}
            />
          ) : null}
          {a.moveTo.length > 0 ? <TextButton label={DAY_SHEET_COPY.moveTo} onPress={() => { setMoving((m) => !m); }} /> : null}
          {a.edit ? (
            <TextButton
              label={DAY_SHEET_COPY.edit}
              onPress={() => {
                if (onEditDay !== undefined && planId !== null && day?.dayIndex != null && rows !== null) {
                  onEditDay({ planId, dayIndex: day.dayIndex, routineId: rows.routineId, scope: planDayEditScope(from) });
                  return;
                }
                setMode('edit');
              }}
            />
          ) : null}
          {a.skip && day?.dayIndex != null ? <TextButton label={DAY_SHEET_COPY.skip} tone="secondary" onPress={() => void weekWrite({ kind: 'skip', dayIndex: day.dayIndex ?? 0 }, DAY_SHEET_COPY.skipped(day.name))} /> : null}
          {onReport !== undefined && sheet.status === 'today' ? <TextButton label={REPORT_COPY.title} tone="secondary" onPress={onReport} /> : null}
          {onMore !== undefined ? <TextButton label={DAY_SHEET_COPY.more} tone="secondary" onPress={onMore} /> : null}
          {a.unskip && day?.dayIndex != null ? <TextButton label={DAY_SHEET_COPY.unskip} onPress={() => void weekWrite({ kind: 'unskip', dayIndex: day.dayIndex ?? 0 }, DAY_SHEET_COPY.unskipped(day.name))} /> : null}
        </View>
        {moving && day?.dayIndex != null ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
            {a.moveTo.map((m) => (
              <Chip key={m.weekday} size="min" label={m.label} selected={false} onPress={() => { setMoving(false); void weekWrite({ kind: 'place', moves: [{ dayIndex: day.dayIndex ?? 0, weekday: m.weekday }] }, DAY_SHEET_COPY.movedTo(day.name, m.label)); }} />
            ))}
          </View>
        ) : null}
      </>
    );

  const selected = sheet?.list.find((r) => r.key === row) ?? null;
  const editContent =
    sheet === null ? null : (
      <>
        <AppText variant="title2" accessibilityRole="header">
          {sheet.title}
        </AppText>
        <View style={{ flexDirection: 'row', gap: theme.space['2'] }}>
          <Chip size="min" label={DAY_SHEET_COPY.thisWeek} selected={scope === 'week'} onPress={() => { setScope('week'); }} />
          <Chip size="min" label={DAY_SHEET_COPY.everyWeek} selected={scope === 'every'} onPress={() => { setScope('every'); }} />
        </View>
        <WorkoutList rows={sheet.list} target={sheet.listTarget} changed={changed} onRow={(r) => { setRow((cur) => (cur === r.key ? null : r.key)); setWeight(''); }} />
        {selected !== null ? (
          <View style={{ gap: theme.space['2'] }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space['5'] }}>
              <TextButton label={DAY_SHEET_COPY.swap} onPress={() => void openSwap(rowIdOf(selected.exerciseId), selected.exerciseId)} />
              {/* (Ben, 1 Nov) Every week only: the plan day's template takes it as its main lift. */}
              {scope === 'every' && !selected.main ? (
                <TextButton
                  label={MAIN_LIFT_COPY.make}
                  onPress={() => {
                    setRow(null);
                    void makeMain(selected.exerciseId, selected.fullName);
                  }}
                />
              ) : null}
              <TextButton
                label={DAY_SHEET_COPY.remove}
                tone="secondary"
                onPress={() => {
                  const rid = rowIdOf(selected.exerciseId);
                  setRow(null);
                  if (rid !== null) void exerciseWrite({ kind: 'remove', rowId: rid, fromExerciseId: selected.exerciseId, toExerciseId: null }, DAY_SHEET_COPY.removed);
                }}
              />
            </View>
            {changed.has(selected.exerciseId) ? (
              <TextField
                accessibilityLabel={`${selected.fullName} target`}
                keyboardType="decimal-pad"
                placeholder={selected.target}
                value={weight}
                onChangeText={setWeight}
                onSubmitEditing={() => {
                  const rid = rowIdOf(selected.exerciseId);
                  if (rid !== null) keepWeight(selected, rid);
                }}
              />
            ) : null}
          </View>
        ) : null}
        <TextButton label={`＋ ${DAY_SHEET_COPY.add}`} onPress={() => void openSwap(null, null)} />
      </>
    );

  return (
    <>
      <BottomCard
        visible={open && (mode === 'day' || mode === 'edit') && sheet !== null}
        onClose={() => {
          if (mode === 'edit') setMode('day');
          else onClose();
        }}
        onDismissed={() => {
          afterDismiss.dismissed();
          onDismissed?.();
        }}
        footer={<TextButton label={mode === 'edit' ? DAY_SHEET_COPY.done : TODAY_V2_COPY.close} tone="secondary" onPress={() => { if (mode === 'edit') setMode('day'); else onClose(); }} />}
      >
        {mode === 'edit' ? editContent : dayContent}
      </BottomCard>
      <SwapSheet
        visible={open && mode === 'swap'}
        title={swap?.rowId === null ? DAY_SHEET_COPY.add : DAY_SHEET_COPY.swap}
        sections={swap?.sections ?? []}
        actionWord={swap?.rowId === null ? DAY_SHEET_COPY.add : DAY_SHEET_COPY.swap}
        onPick={picked}
        onClose={() => {
          setSwap(null);
          picker.close();
          leaveSwap();
        }}
        onDismissed={swapAfter.dismissed}
        picker={{
          view: pickerView,
          query: picker.query,
          onQuery: picker.setQuery,
          index: picker.index,
          equipment: picker.equipment,
          onEquipment: picker.setEquipment,
          onChip: (g) => {
            picker.setGroup(g);
          },
          onAddOwn: () => undefined,
        }}
      />
    </>
  );
}

/**
 * One done row on the day sheet: its title and values (opens its Summary or page), and its pairing (Ben, 29 Oct):
 * `Pair` on a Health strength workout (a choice of the day's workouts when there are several), or on a paired workout
 * the Health facts after its own, the source small, and `Unpair`.
 */
export function DoneRow({
  row: r,
  choosing,
  onOpen,
  onPair,
  onChoose,
  onUnpair,
  runChoosing = false,
  onRunLink,
  onRunChoose,
  onRunUnlink,
}: {
  row: PairedDaySheetRow;
  choosing: boolean;
  /** (Ben, 2 Nov) Several Health runs that day: the choice is open. */
  runChoosing?: boolean;
  onRunLink?: (l: NonNullable<PairedDaySheetRow['runLink']>) => void;
  onRunChoose?: (l: NonNullable<PairedDaySheetRow['runLink']>, healthUuid: string) => void;
  onRunUnlink?: (u: NonNullable<PairedDaySheetRow['runUnlink']>) => void;
  onOpen: (o: NonNullable<DaySheetOpen>) => void;
  onPair: (p: NonNullable<PairedDaySheetRow['pair']>) => void;
  onChoose: (healthUuid: string, choice: NonNullable<PairedDaySheetRow['pair']>['choices'][number]) => void;
  onUnpair: (u: NonNullable<PairedDaySheetRow['unpair']>, sessionId: string) => void;
}) {
  const theme = useTheme();
  const open = r.open;
  const sessionId = open?.kind === 'summary' ? open.sessionId : null;
  return (
    <View>
      <View style={{ minHeight: 52, paddingHorizontal: theme.space['4'], paddingVertical: theme.space['2'], flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
        <Pressable accessibilityRole={open === null ? 'text' : 'button'} accessibilityLabel={r.accessibilityLabel} disabled={open === null} onPress={() => { if (open !== null) onOpen(open); }} style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], opacity: pressed ? 0.7 : 1 })}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="body">{r.title}</AppText>
            {r.detail !== null ? (
              <AppText variant="callout" color="text.secondary" numeric>
                {r.detail}
              </AppText>
            ) : null}
            {r.note !== null ? (
              <AppText variant="callout" color="text.tertiary">
                {r.note}
              </AppText>
            ) : null}
          </View>
          {open !== null && r.pair === null && r.unpair === null && (r.runLink ?? null) === null && (r.runUnlink ?? null) === null ? <Icon name="chevron.right" size={14} color="text.tertiary" /> : null}
        </Pressable>
        {r.pair !== null ? (() => {
          const [only] = r.pair.choices;
          const sameOnly = r.pair.choices.length === 1 && only?.same !== undefined;
          const label = sameOnly ? HEALTH_COPY.sameWorkout : HEALTH_COPY.pair;
          return <TextButton label={label} accessibilityLabel={r.pair.choices.length === 1 ? (sameOnly ? only.label.replace(/^Same as/, HEALTH_COPY.sameWorkoutAs) : `${HEALTH_COPY.pair} with ${only?.label ?? ''}`) : label} onPress={() => { if (r.pair !== null) onPair(r.pair); }} />;
        })() : null}
        {r.unpair !== null && sessionId !== null ? <TextButton label={HEALTH_COPY.unpair} tone="secondary" onPress={() => { if (r.unpair !== null) onUnpair(r.unpair, sessionId); }} /> : null}
        {r.runLink != null && onRunLink !== undefined ? (() => {
          const l = r.runLink;
          const [only] = l.choices;
          return <TextButton label={ACTIVITY_COPY.link} accessibilityLabel={l.choices.length === 1 && only !== undefined ? `${ACTIVITY_COPY.link} ${only.label}` : ACTIVITY_COPY.link} onPress={() => { onRunLink(l); }} />;
        })() : null}
        {r.runUnlink != null && onRunUnlink !== undefined ? (() => {
          const u = r.runUnlink;
          return <TextButton label={ACTIVITY_COPY.unlink} tone="secondary" onPress={() => { onRunUnlink(u); }} />;
        })() : null}
      </View>
      {runChoosing && r.runLink != null && onRunChoose !== undefined ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'], paddingHorizontal: theme.space['4'], paddingBottom: theme.space['2'] }}>
          {r.runLink.choices.map((c) => (
            <Chip key={c.healthUuid} size="min" label={c.label} selected={false} onPress={() => { if (r.runLink != null) onRunChoose(r.runLink, c.healthUuid); }} />
          ))}
        </View>
      ) : null}
      {choosing && r.pair !== null ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'], paddingHorizontal: theme.space['4'], paddingBottom: theme.space['2'] }}>
          {r.pair.choices.map((c) => (
            <Chip key={`${c.same === undefined ? 'pair' : 'same'}:${c.sessionId}`} size="min" label={c.label} selected={false} onPress={() => { if (r.pair !== null) onChoose(r.pair.healthUuid, c); }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
