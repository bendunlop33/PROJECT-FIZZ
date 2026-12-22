import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { formatNumber, measureMetric, selectorRows, type ExerciseGrouping, parseTrailing, PLAN_VERDICT_WORD, TRAILING_OPTIONS, type DateRange, type ExerciseExtrasView, type LiftChip, type LiftCompare, type ExerciseMeasure, type ExerciseTabView, type ExerciseTargetHistory } from '@fizz/domain';
import type { ProgressPeriodKey } from '@fizz/schemas';

import { useDevicePrefs } from '../../device/DevicePrefsContext';
import { ExerciseLiftTarget } from '../../lift-targets/ExerciseLiftTarget';
import { DropdownButton, DropdownPanel, PeriodPicker, Segmented, useAx } from '../../progress/components';
import { ExerciseLineChart } from '../../progress/exercise-line-chart';
import { CompareRow, LiftHead, liftTone, PeriodLegend } from '../../progress/compare-ui';
import { LIFT_PAGE_SECTIONS, LIFTS_TAB_SECTIONS, type LiftsTabSection } from '../../progress/lifts-tab-layout';
import { RepTable } from '../../progress/trend-chart';
import { useReloadOn } from '../../progress/use-reload-on';
import { unreadableText } from '../../progress/copy';
import type { ExerciseTab, PeriodChoice } from '../../services/progress-service';
import { useScreenData, useServices } from '../../shell/context';
import { useTheme, type ColorToken } from '../../theme';
import { AppText, Icon, InfoLine, StatStrip, StatusLine, TextButton, TextField, Trophy } from '../../ui';

/**
 * Progress › Lifts (Ben, 13–14 Oct 2026; ideas-2026-10-12 D3; layout Ben
 * 26 Oct): one Exercise button opening a searchable list (main lifts first), the line chart
 * with a dashed trailing average straight under them, then the series,
 * Measure and Period dropdowns, one stat line and the sessions table. In
 * Progress the period is the shared period bar's (redesign v3 C2); Exercise
 * detail keeps its own Period dropdown. Lays out the service's view model and computes
 * nothing. Local only.
 *
 * (Ben, 26 Oct: one exercise-progress screen) Exercise detail is this same component for one exercise
 * (`exerciseId`): no chip row, the same chart, controls, periods and table, then `BEST REPS` and `RECORDS`
 * (in Lifts too). A tap on a chart point, a record or a best-reps row opens that workout.
 */

type Open = 'exercise' | 'measure' | 'period' | 'series' | 'trailing' | null;

const DEFAULT_PERIOD: ProgressPeriodKey = '6m';

/** Open on this exercise and workout (a home record); a new `n` re-opens it. */
export interface ExercisesFocus {
  exerciseId: string;
  /** Null: the exercise's page (Overview's `Open Bench ›`); else that workout in it (a record's tap). */
  sessionId: string | null;
  sessionExerciseId: string | null;
  n: number;
}

export interface LiftComparison {
  choice: PeriodChoice;
  names: { now: string; previous: string };
  on: boolean;
  onToggle: () => void;
}

export function ExercisesTab({
  focus = null,
  active = true,
  exerciseId: only = null,
  opening = null,
  onLoaded,
  shared = null,
  compare = null,
}: {
  focus?: ExercisesFocus | null;
  /** Showing now: a hidden tab doesn't read (Ben, 26 Oct). */
  active?: boolean;
  /** Exercise detail: this exercise alone (no chip row; Ben's Lifts pick on this phone is left as it is). */
  exerciseId?: string | null;
  /** Exercise detail opened on a workout (Summary, history): its series, selected, in a period that holds it. */
  opening?: { sessionId: string; sessionExerciseId: string | null } | null;
  /** The tab's data each time it loads (Exercise detail's title and the coach's entry). */
  onLoaded?: (tab: ExerciseTab | null) => void;
  /** (Redesign v3 C2) Progress's period bar: its dates replace the tab's own Period dropdown. */
  shared?: { period: ProgressPeriodKey; range: DateRange } | null;
  /** (22 Dec) With the period bar: the period before drawn on the same chart, and its `Compare` row. */
  compare?: LiftComparison | null;
} = {}) {
  const theme = useTheme();
  const ax = useAx();
  const navigation = useNavigation();
  const [exerciseId, setExerciseId] = useState<string | null>(only);
  const [period, setPeriod] = useState<ProgressPeriodKey>(DEFAULT_PERIOD);
  const [range, setRange] = useState<DateRange | null>(null);
  const [measure, setMeasure] = useState<ExerciseMeasure | null>(null);
  const [trailing, setTrailing] = useState<number | null>(null);
  // Whether the period before is on the chart (it may have nothing to draw); null until read.
  const [earlierDrawn, setEarlierDrawn] = useState<boolean | null>(null);
  // Total weight per session or per week: this view only, nothing remembered (Ben, 7 Dec).
  const [grouping, setGrouping] = useState<ExerciseGrouping>('session');
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(opening?.sessionId ?? null);
  const [open, setOpen] = useState<Open>(null);
  const [repBy, setRepBy] = useState<'weight' | 'reps'>('weight');
  const [repAll, setRepAll] = useState(false);
  const [recordsAll, setRecordsAll] = useState(false);
  // The record's workout: picks its series and widens the period until Ben picks another exercise, series or period.
  const [opened, setOpened] = useState<{ sessionId: string; sessionExerciseId: string | null } | null>(opening);
  const { prefs, update } = useDevicePrefs();
  const [data, reload] = useScreenData(
    (s) =>
      s.progress.exerciseTab({
        exerciseId,
        remembered: only === null ? (prefs.liftsExercise ?? null) : null,
        period: shared?.period ?? period,
        range: shared?.range ?? range,
        measure,
        trailing,
        grouping,
        seriesId,
        open: shared === null ? opened : null,
        targetsHit: prefs.targetsHit,
        repBy,
      }),
    { enabled: active },
  );
  // (Redesign v3 C2) A new period on the bar: read again (a new period clears the selected point).
  useReloadOn(shared === null ? '' : `${shared.range.from}:${shared.range.to}`, reload);
  const loaded = data.state === 'ready' ? data.value : undefined;
  useEffect(() => {
    if (loaded !== undefined) onLoaded?.(loaded);
  }, [loaded, onLoaded]);
  // (Ben, 26 Oct) A chart point, a record or a best-reps row opens the workout it came from (read-only Summary).
  const openWorkout = (sessionId: string) => {
    navigation.navigate('Summary', { sessionId, back: true });
  };
  useEffect(() => {
    if (focus === null) return;
    setExerciseId(focus.exerciseId);
    setSeriesId(null);
    setMeasure(null);
    setOpened(focus.sessionId === null ? null : { sessionId: focus.sessionId, sessionExerciseId: focus.sessionExerciseId });
    setSelected(focus.sessionId);
    setOpen(null);
    reload();
  }, [focus, reload]);
  const toggle = (k: Exclude<Open, null>) => {
    setOpen((o) => (o === k ? null : k));
  };

  if (data.state === 'error') {
    return <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t open your training data." info={data.message} infoLabel="Error details" action={<TextButton label="Try again" onPress={reload} />} />;
  }
  if (data.state !== 'ready') return null;
  const tab = data.value;
  const view = tab?.view ?? null;
  if (tab === null || view === null) {
    return (
      <AppText variant="body" color="text.secondary">
        Nothing logged yet.
      </AppText>
    );
  }
  const selectedRow = selected === null ? undefined : view.table.rows.find((r) => r.sessionId === selected);

  const measurePanel =
    open === 'measure' ? (
      <DropdownPanel
        options={view.measures}
        selected={view.measure}
        onSelect={(k) => {
          setOpen(null);
          setMeasure(k);
          setSelected(null);
          reload();
        }}
      />
    ) : null;

  const pick = (id: string) => {
    setOpen(null);
    setExerciseId(id);
    setOpened(null);
    setSeriesId(null);
    setMeasure(null);
    setSelected(null);
    // His last pick opens the tab next time on this phone (Ben, 26 Oct).
    if (only === null && prefs.liftsExercise !== id) update({ liftsExercise: id });
    reload();
  };

  const extras = tab.extras;
  const sections: Record<LiftsTabSection, React.ReactNode> = {
    lifts: only !== null ? null : (
      <ExerciseSelector
        chips={tab.lifts.chips}
        selectedId={view.exerciseId}
        open={open === 'exercise'}
        onToggle={() => {
          toggle('exercise');
        }}
        onPick={pick}
      />
    ),
    chart:
      view.empty !== null ? (
        <AppText variant="body" color="text.secondary">
          {view.empty}
        </AppText>
      ) : (
        <View style={{ gap: theme.space['2'] }}>
          {view.groupable ? (
            <Segmented
              options={[
                { key: 'session' as const, label: 'Session' },
                { key: 'week' as const, label: 'Week' },
              ]}
              selected={view.grouping}
              onSelect={(k) => {
                setGrouping(k);
                reload();
              }}
              label="Group by"
            />
          ) : null}
          {compare === null ? (
            <ChartWithTarget view={view} selected={selected} readout={selectedRow?.readout ?? null} onOpen={openWorkout} />
          ) : (
            <ComparedChart view={view} selected={selected} readout={selectedRow?.readout ?? null} onOpen={openWorkout} compare={compare} onEarlier={setEarlierDrawn} />
          )}
        </View>
      ),
    pain:
      extras?.pain == null ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={extras.pain.words}
          onPress={() => {
            const flagId = extras.pain?.flagId;
            if (flagId) navigation.navigate('PainFlag', { flagId });
          }}
          style={{ minHeight: theme.target.min.height, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], paddingHorizontal: theme.space['3'], borderRadius: theme.radius.md, backgroundColor: theme.colors['bg.raised'] }}
        >
          <Icon name="exclamationmark.triangle" color="status.warning" size={16} />
          <AppText variant="callout" numeric style={{ flex: 1 }}>
            {extras.pain.text}
          </AppText>
          <Icon name="chevron.right" color="text.tertiary" size={14} />
        </Pressable>
      ),
    controls: (
      <View style={{ gap: theme.space['2'] }}>
        {view.series.length > 1 ? (
          <View style={{ gap: theme.space['1'] }}>
            <DropdownButton
              small
              label={view.series.find((s) => s.id === view.seriesId)?.label ?? ''}
              accessibilityLabel={`Type, ${view.series.find((s) => s.id === view.seriesId)?.label ?? ''}`}
              open={open === 'series'}
              onPress={() => {
                toggle('series');
              }}
            />
            {open === 'series' ? (
              <DropdownPanel
                options={view.series.map((s) => ({ key: s.id, label: s.label }))}
                selected={view.seriesId}
                onSelect={(k) => {
                  setOpen(null);
                  setOpened(null);
                  setSeriesId(k);
                  setMeasure(null);
                  setSelected(null);
                  reload();
                }}
              />
            ) : null}
          </View>
        ) : null}
        {shared !== null ? (
          view.measures.length > 1 ? (
            <View style={{ gap: theme.space['1'] }}>
              <View style={{ alignSelf: 'flex-start' }}>
                <DropdownButton
                  label={view.measureLabel}
                  accessibilityLabel={`Measure, ${view.measureLabel}`}
                  open={open === 'measure'}
                  onPress={() => {
                    toggle('measure');
                  }}
                />
              </View>
              {measurePanel}
            </View>
          ) : null
        ) : (
        <PeriodPicker
          period={tab.period}
          custom={tab.range !== null}
          today={tab.today}
          earliest={tab.earliest}
          current={tab.window}
          datesLine={tab.datesLine}
          datesWords={tab.datesWords}
          open={open === 'period'}
          onOpenChange={(o) => {
            setOpen(o ? 'period' : null);
          }}
          onPreset={(p) => {
            setOpened(null);
            setPeriod(p);
            setRange(null);
            setSelected(null);
            reload();
          }}
          onCustom={(r) => {
            setOpened(null);
            setRange(r);
            setSelected(null);
            reload();
          }}
          leading={
            view.measures.length > 1 ? (
              <DropdownButton
                label={view.measureLabel}
                accessibilityLabel={`Measure, ${view.measureLabel}`}
                open={open === 'measure'}
                onPress={() => {
                  toggle('measure');
                }}
              />
            ) : undefined
          }
          leadingPanel={measurePanel}
        />
        )}
      </View>
    ),
    stats: <StatStrip items={view.stats} accessibilityLabel={view.statsWords} ax={ax} />,
    target: <LiftTargetSection exerciseId={view.exerciseId} />,
    // The dashed average gives way to the period before while that is drawn.
    trailing: compare?.on === true && earlierDrawn !== false ? null : (
      <TrailingControl
        value={view.trailing}
        open={open === 'trailing'}
        onToggle={() => {
          toggle('trailing');
        }}
        onChoose={(n) => {
          setOpen(null);
          setTrailing(n);
          reload();
        }}
      />
    ),
    sessions: (
      <SessionsTable
        view={view}
        targets={tab.targets ?? null}
        selected={selected}
        onSelect={(id) => {
          setSelected((cur) => (cur === id ? null : id));
        }}
      />
    ),
    reps: (
      <BestReps
        extras={extras}
        showAll={repAll}
        onShowAll={() => {
          setRepAll(true);
        }}
        onBy={(k) => {
          setRepBy(k);
          reload();
        }}
        onOpen={openWorkout}
      />
    ),
    records: (
      <Records
        extras={extras}
        showAll={recordsAll}
        onShowAll={() => {
          setRecordsAll(true);
        }}
        onOpen={openWorkout}
      />
    ),
  };

  // (Ben, 26 Oct) The chips, the chart straight under them, then the rest (`LIFTS_TAB_SECTIONS`).
  const order = compare === null ? LIFTS_TAB_SECTIONS : LIFT_PAGE_SECTIONS;
  return (
    <View style={{ gap: theme.space['4'] }}>
      {tab.unreadable > 0 ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={unreadableText(tab.unreadable)} /> : null}
      {order.map((k) => (sections[k] === null ? null : <View key={k}>{sections[k]}</View>))}
    </View>
  );
}

/**
 * The Exercise selector (Ben, 7 Dec: one button, not a scrolling row): the current exercise and a chevron;
 * it opens the list in place under the button, like the measure and period dropdowns.
 */
function ExerciseSelector({ chips, selectedId, open, onToggle, onPick }: { chips: readonly LiftChip[]; selectedId: string; open: boolean; onToggle: () => void; onPick: (id: string) => void }) {
  const theme = useTheme();
  const name = chips.find((c) => c.exerciseId === selectedId)?.label ?? '';
  return (
    <View style={{ gap: theme.space['2'] }}>
      <DropdownButton label={name} accessibilityLabel={`Exercise, ${name}`} open={open} onPress={onToggle} />
      {open ? <ExercisePicker mainIds={chips.filter((c) => c.main).map((c) => c.exerciseId)} onPick={onPick} selectedId={selectedId} /> : null}
    </View>
  );
}

/**
 * Every exercise with history in one compact, searchable list: his main lifts first, each with a `Main`
 * tag (a word, not colour), then `All` and the rest by last done. Rows are one 16 pt line at the 44 pt
 * touch minimum (no second line; the sessions and last date stay in VoiceOver). A tap selects and closes.
 */
export function ExercisePicker({ mainIds, onPick, selectedId }: { mainIds: readonly string[]; onPick: (id: string) => void; selectedId: string }) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [data, reload] = useScreenData((s) => s.progress.exercises({ query }));
  const rows = selectorRows(data.state === 'ready' ? (data.value?.view.rows ?? []) : [], mainIds);
  const noMatches = data.state === 'ready' ? (data.value?.view.noMatches ?? null) : null;
  const firstOther = rows.findIndex((r) => !r.main);
  return (
    <View style={{ gap: theme.space['1'], borderRadius: theme.radius.md, backgroundColor: theme.colors['bg.surface'], borderWidth: theme.dividerWidth, borderColor: theme.colors['border.divider'], padding: theme.space['2'] }}>
      <TextField
        value={query}
        placeholder="Search"
        returnKeyType="search"
        clearButtonMode="while-editing"
        autoCorrect={false}
        accessibilityLabel="Search exercises"
        onChangeText={(t) => {
          setQuery(t);
          reload();
        }}
      />
      {noMatches !== null ? (
        <AppText variant="callout" color="text.secondary">
          {noMatches}
        </AppText>
      ) : null}
      <ScrollView style={{ maxHeight: 420 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {rows.map((r, i) => {
          const on = r.exerciseId === selectedId;
          return (
            <View key={r.exerciseId}>
              {i === firstOther && i > 0 ? (
                <AppText variant="label" color="text.secondary" accessibilityRole="header" style={{ paddingHorizontal: theme.space['2'], paddingTop: theme.space['2'] }}>
                  All
                </AppText>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={r.main ? `${r.words} Main lift.` : r.words}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  setQuery('');
                  onPick(r.exerciseId);
                }}
                style={({ pressed }) => ({ minHeight: theme.target.min.height, paddingHorizontal: theme.space['2'], flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], backgroundColor: pressed ? theme.colors['bg.raised'] : 'transparent' })}
              >
                <AppText variant="callout" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {r.name}
                </AppText>
                {r.main ? (
                  <View style={{ paddingHorizontal: theme.space['2'], borderRadius: theme.radius.sm, backgroundColor: theme.colors['bg.raised'] }}>
                    <AppText variant="label" color="text.secondary">
                      Main
                    </AppText>
                  </View>
                ) : null}
                <View style={{ flex: 1 }} />
                {on ? <Icon name="checkmark" color="text.primary" /> : null}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** `Trailing average · Last 5 ▾`: Last 3 / 5 / 10 / 20, or Other (a number). The dashed swatch matches the chart's average line. */
function TrailingControl({ value, open, onToggle, onChoose }: { value: number; open: boolean; onToggle: () => void; onChoose: (n: number) => void }) {
  const theme = useTheme();
  const [other, setOther] = useState('');
  const preset = TRAILING_OPTIONS.includes(value);
  const typed = parseTrailing(other);
  return (
    <View style={{ gap: theme.space['1'] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <View style={{ width: 18, flexDirection: 'row', gap: 2 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ width: 4, height: 2, backgroundColor: theme.colors['chart.bar'] }} />
          ))}
        </View>
        <AppText variant="callout" color="text.secondary">
          Trailing average
        </AppText>
        <DropdownButton
          small
          label={`Last ${String(value)}`}
          accessibilityLabel={`Trailing average, last ${String(value)} sessions`}
          open={open}
          onPress={() => {
            setOther(preset ? '' : String(value));
            onToggle();
          }}
        />
      </View>
      {open ? (
        <DropdownPanel
          options={TRAILING_OPTIONS.map((n) => ({ key: n, label: `Last ${String(n)}` }))}
          selected={preset ? value : null}
          onSelect={onChoose}
          footer={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], padding: theme.space['3'] }}>
              <AppText variant="body">Other</AppText>
              <TextField
                value={other}
                keyboardType="number-pad"
                returnKeyType="done"
                accessibilityLabel="Other, sessions"
                placeholder="8"
                style={{ flex: 1 }}
                onChangeText={setOther}
                onSubmitEditing={() => {
                  if (typed !== null) onChoose(typed);
                }}
              />
              <TextButton
                label="Show"
                disabled={typed === null}
                onPress={() => {
                  if (typed !== null) onChoose(typed);
                }}
              />
            </View>
          }
        />
      ) : null}
    </View>
  );
}

const COLS = { date: 64, sets: 36 } as const;

/** Sessions in the period, newest first; tapping a row selects its point. */
function SessionsTable({ view, targets, selected, onSelect }: { view: ExerciseTabView; targets: ExerciseTargetHistory | null; selected: string | null; onSelect: (sessionId: string) => void }) {
  const theme = useTheme();
  const ax = useAx();
  if (view.table.rows.length === 0) return null;
  const head = (t: string, style: object) => (
    <AppText variant="sectionLabel" color="text.tertiary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={style}>
      {t}
    </AppText>
  );
  const cell = (t: string, style: object) => (
    <AppText variant="callout" numeric numberOfLines={1} style={style}>
      {t}
    </AppText>
  );
  return (
    <View style={{ gap: theme.space['2'] }}>
      <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
        {`Sessions · ${view.table.unit}`}
      </AppText>
      {/* Only when there's something to say (20 Oct): `Converted from lb`, an assumed dumbbell count behind a `≈` total. Below the header so it wraps (review N1). */}
      {view.info !== null ? <InfoLine info={view.info} infoLabel="Details" /> : null}
      {/* Plan tracker v1 (19 Oct): targets hit, counted from what was planned and logged. */}
      {targets?.hitText != null ? (
        <AppText variant="callout" color="text.secondary" numeric>
          {targets.hitText}
        </AppText>
      ) : null}
      {ax ? null : (
        <View style={{ flexDirection: 'row', gap: theme.space['2'] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {head('DATE', { width: COLS.date })}
          {/* Design pass 6.4: TOP SET gets the most room (`L 22.5×12` uncut at 375pt). */}
          {head('TOP SET', { flex: 1.6 })}
          {/* Its own plain unit: a total counts both dumbbells, never `kg each` (review B1). */}
          {head(view.table.totalUnit === null ? 'TOTAL' : `TOTAL ${view.table.totalUnit.toUpperCase()}`, { flex: 1, textAlign: 'right' })}
          {head('SETS', { width: COLS.sets, textAlign: 'right' })}
          {head('EST. 1RM', { flex: 1, textAlign: 'right' })}
        </View>
      )}
      <View>
        {view.table.rows.map((r) => {
          const on = r.sessionId === selected;
          // One line per copy when the exercise was done twice that day (review S1).
          const ts = on ? (targets?.rows.filter((x) => x.sessionId === r.sessionId && x.target !== null && x.verdict !== null) ?? []) : [];
          return (
            <View key={r.sessionId}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={r.words}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  onSelect(r.sessionId);
                }}
                style={({ pressed }) => ({
                  minHeight: theme.target.min.height,
                  paddingVertical: theme.space['2'],
                  flexDirection: ax ? 'column' : 'row',
                  alignItems: ax ? 'flex-start' : 'center',
                  gap: ax ? 2 : theme.space['2'],
                  borderTopWidth: theme.dividerWidth,
                  borderTopColor: theme.colors['border.divider'],
                  backgroundColor: on ? theme.colors['accent.subtle'] : pressed ? theme.colors['bg.raised'] : 'transparent',
                })}
              >
                {ax ? (
                  <>
                    <AppText variant="body">{r.cells.date}</AppText>
                    <AppText variant="callout" color="text.secondary" numeric>{`${r.cells.topSet} · ${r.cells.total}${view.table.totalUnit !== null && r.cells.total !== '—' ? ` ${view.table.totalUnit}` : ''} · ${r.cells.sets} sets · ${r.cells.e1rm}`}</AppText>
                  </>
                ) : (
                  <>
                    {cell(r.cells.date, { width: COLS.date })}
                    <AppText variant="callout" numeric numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1.6 }}>
                      {r.cells.topSet}
                    </AppText>
                    {cell(r.cells.total, { flex: 1, textAlign: 'right' })}
                    {cell(r.cells.sets, { width: COLS.sets, textAlign: 'right' })}
                    {cell(r.cells.e1rm, { flex: 1, textAlign: 'right' })}
                  </>
                )}
              </Pressable>
              {ts.map((t) =>
                t.verdict !== null ? (
                  <AppText key={t.sessionExerciseId} variant="callout" color="text.secondary" numeric accessibilityLabel={`Target ${t.target ?? ''}, did ${t.actual}. ${PLAN_VERDICT_WORD[t.verdict]}.`}>
                    {`Target ${t.target ?? ''} · ${t.actual} · ${PLAN_VERDICT_WORD[t.verdict]}`}
                  </AppText>
                ) : null,
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** The chart, with the lift target's dotted line when the measure is the target's (Est. 1RM or top set; Ben, 20 Oct). */
function ChartWithTarget({ view, selected, readout, onOpen, previous = null, color }: { view: ExerciseTabView; selected: string | null; readout: string | null; onOpen: (sessionId: string) => void; previous?: LiftCompare['previous']; color?: ColorToken }) {
  const services = useServices();
  const [liftData] = useScreenData((s) => s.liftTargets.forExercise(view.exerciseId));
  const lift = liftData.state === 'ready' ? liftData.value : null;
  const metric = measureMetric(view.measure);
  const target = lift?.on === true && lift.target !== null && metric !== null ? services.liftTargets.chartValue(lift.target, view.seriesTerms, metric) : null;
  return <ExerciseLineChart chart={view.chart} selected={selected} readout={readout} target={target} onOpen={onOpen} previous={previous} {...(color === undefined ? {} : { color })} />;
}

/** (22 Dec) The lift's best and change, then this period and the one before on one chart. Week totals have no line before them. */
function ComparedChart({ view, selected, readout, onOpen, compare: c, onEarlier }: { view: ExerciseTabView; selected: string | null; readout: string | null; onOpen: (sessionId: string) => void; compare: LiftComparison; /** Whether the period before is drawn, once read. */ onEarlier: (drawn: boolean) => void }) {
  const theme = useTheme();
  const { exerciseId, seriesId, measure } = view;
  const [data, reload] = useScreenData((s) => s.progressCompare.lift({ exerciseId, seriesId, measure }, c.choice));
  useReloadOn(`${exerciseId}:${seriesId}:${measure}:${c.choice.span}:${String(c.choice.offset)}`, reload);
  const got = data.state === 'ready' ? data.value : null;
  const lift = got !== null && got.lift.measure === measure && got.lift.seriesId === seriesId ? got.lift : null;
  const weekly = view.groupable && view.grouping === 'week';
  const previous = c.on && !weekly ? (lift?.previous ?? null) : null;
  const drawn = got === null ? null : previous !== null;
  useEffect(() => {
    if (drawn !== null) onEarlier(drawn);
  }, [drawn, onEarlier]);
  const shown = got === null || previous === null ? view : { ...view, chart: { ...view.chart, from: got.bar.full.from, to: got.bar.full.to, words: `${view.chart.words} ${previousWords(previous, lift?.unit ?? '', c.names.previous)}` } };
  return (
    <View style={{ gap: theme.space['2'] }}>
      {lift === null ? null : <LiftHead lift={lift} names={c.names} compare={c.on} />}
      <ChartWithTarget view={shown} selected={selected} readout={readout} onOpen={onOpen} previous={previous} color={lift?.change == null ? 'chart.line' : liftTone(lift)} />
      <PeriodLegend now={c.names.now} previous={previous === null ? null : c.names.previous} />
      {weekly ? null : <CompareRow on={c.on} name={got !== null && lift?.previous == null ? null : c.names.previous} onToggle={c.onToggle} />}
    </View>
  );
}

function previousWords(points: NonNullable<LiftCompare['previous']>, unit: string, name: string): string {
  const [a, b] = [points[0]?.value, points.at(-1)?.value];
  return a === undefined || b === undefined ? '' : `Dotted, ${name}: ${formatNumber(a)} to ${formatNumber(b)} ${unit}.`;
}

/** This exercise's lift target (Ben approved 20 Oct): its line, or `Add target`; nothing while the setting is off. */
function LiftTargetSection({ exerciseId }: { exerciseId: string }) {
  const [liftData, reloadLift] = useScreenData((s) => s.liftTargets.forExercise(exerciseId));
  const lift = liftData.state === 'ready' ? liftData.value : null;
  return <ExerciseLiftTarget data={lift} exerciseId={exerciseId} onChanged={reloadLift} />;
}

/** `BEST REPS` (by weight or by reps) for the period showing, or `BEST DISTANCE`; a row opens its workout. */
function BestReps({ extras, showAll, onShowAll, onBy, onOpen }: { extras: ExerciseExtrasView | null; showAll: boolean; onShowAll: () => void; onBy: (by: 'weight' | 'reps') => void; onOpen: (sessionId: string) => void }) {
  const theme = useTheme();
  if (extras === null) return null;
  if (extras.distanceTable !== null) {
    return (
      <View style={{ gap: theme.space['2'] }}>
        <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
          Best distance
        </AppText>
        {extras.distanceTable.rows.length === 0 ? (
          <AppText variant="callout" color="text.secondary">
            None in this period.
          </AppText>
        ) : (
          <RepTable table={extras.distanceTable} showAll={showAll} onShowAll={onShowAll} onOpen={onOpen} />
        )}
      </View>
    );
  }
  const table = extras.repTable;
  if (table === null) return null;
  return (
    <View style={{ gap: theme.space['2'] }}>
      <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
        Best reps
      </AppText>
      <Segmented
        options={[
          { key: 'weight' as const, label: 'By weight' },
          { key: 'reps' as const, label: 'By reps' },
        ]}
        selected={table.by}
        onSelect={onBy}
        label="Best reps"
      />
      {table.rows.length === 0 ? (
        <AppText variant="callout" color="text.secondary">
          None in this period.
        </AppText>
      ) : (
        <RepTable table={table} showAll={showAll} onShowAll={onShowAll} onOpen={onOpen} />
      )}
    </View>
  );
}

/** `RECORDS` (all time): each opens the workout it was set in (Ben, 26 Oct). */
function Records({ extras, showAll, onShowAll, onOpen }: { extras: ExerciseExtrasView | null; showAll: boolean; onShowAll: () => void; onOpen: (sessionId: string) => void }) {
  const theme = useTheme();
  const records = extras?.records ?? null;
  if (records === null) return null;
  const rows = showAll ? records.items : records.items.slice(0, 5);
  return (
    <View style={{ gap: theme.space['2'] }}>
      <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
        Records
      </AppText>
      {records.empty !== null ? (
        <AppText variant="callout" color="text.secondary">
          {records.empty}
        </AppText>
      ) : (
        rows.map((r) => (
          <Pressable
            key={r.key}
            accessibilityRole="button"
            accessibilityLabel={r.words}
            accessibilityHint="Opens the workout"
            onPress={() => {
              onOpen(r.sessionId);
            }}
            style={({ pressed }) => ({ minHeight: theme.target.min.height, paddingVertical: theme.space['2'], flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], backgroundColor: pressed ? theme.colors['bg.raised'] : 'transparent' })}
          >
            <Trophy />
            <AppText variant="body" numeric style={{ flex: 1 }}>{`${r.label}  ${r.value} · ${r.date}`}</AppText>
            <Icon name="chevron.right" color="text.tertiary" size={14} />
          </Pressable>
        ))
      )}
      {!showAll && records.items.length > 5 ? <TextButton label={`Show all (${String(records.items.length)})`} onPress={onShowAll} /> : null}
    </View>
  );
}
