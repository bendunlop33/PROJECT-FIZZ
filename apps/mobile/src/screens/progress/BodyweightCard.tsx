import DateTimePicker from '@react-native-community/datetimepicker';
import { useRef, useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';

import { BODYWEIGHT_RANGE_LABEL, BODYWEIGHT_RANGES, localDateOf, localHourUtcMs, weightText, type BodyweightRange, type DateRange } from '@fizz/domain';
import type { WeightEntry, WeightUnit } from '@fizz/schemas';

import { dateAt } from '../../clock';
import { formatCalendarDate } from '../../format/dates';
import { newUuid } from '../../device/runtime';
import { useAxisWidth } from '../../progress/axis-measure';
import { TICK_MAX_SCALE } from '../../progress/axis-width';
import { haptic } from '../../device/haptics';
import { loadTrendCanvas } from '../../progress/load-charts';
import { Segmented, useAx } from '../../progress/components';
import { dateLabel, nearestPointIndex, trendLayout } from '../../progress/trend-layout';
import { CompareRow, PeriodLegend } from '../../progress/compare-ui';
import type { TrainingComparison } from '../../progress/TrainingHeadlines';
import type { PeriodChoice } from '../../services/progress-service';
import { useReloadOn } from '../../progress/use-reload-on';
import type { BodyweightCard as CardData } from '../../services/bodyweight-service';
import { useDataChanged, useScreenData, useServices } from '../../shell/context';
import { useTheme } from '../../theme';
import { readWeightEntry } from '../../training/training-view';
import { AppText, BottomCard, Chip, ChipRow, PrimaryButton, RuledSection, TextButton, TextField, Toast } from '../../ui';

/**
 * (Ben, 27 Oct) Progress › Training: bodyweight over time. Gym first: it sits below the lifting cards. Points (one a
 * day; his entry wins over Health's) with the 7-day average as the thin dashed line the Exercises tab uses for its
 * average, one axis, latest value and the change over the range. `＋ Weight` logs one (number pad, kg/lb, date
 * defaulting to today); `Entries` lists his own to edit or delete, each with Undo. Values only (minimal copy).
 */

const COPY = { title: 'Bodyweight', add: '＋ Weight', entries: 'Entries', save: 'Save', cancel: 'Cancel', delete: 'Delete', undo: 'Undo', saved: 'Saved', deleted: 'Deleted', edited: 'Changed', date: 'Date' } as const;

type Sheet = { kind: 'add' } | { kind: 'edit'; entry: WeightEntry } | { kind: 'list' } | null;
type UndoState = { text: string; run: () => Promise<unknown> } | null;

export function BodyweightCard({ active, window = null, compare = null }: { active: boolean; /** (Redesign v3 C2) Progress › Body: the period bar's dates replace the range control. */ window?: { from: string; to: string } | null; /** (22 Dec) The period before, on the same chart. */ compare?: (TrainingComparison & { choice: PeriodChoice }) | null }) {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const [range, setRange] = useState<BodyweightRange>('3m');
  const [data, reload] = useScreenData((s) => s.bodyweight.card(range, window), { enabled: active });
  useReloadOn(window === null ? '' : `${window.from}:${window.to}`, reload);
  const [beforeData, reloadBefore] = useScreenData((s) => (compare === null ? Promise.resolve(null) : s.progressCompare.body(compare.choice).catch(() => null)), { enabled: active });
  useReloadOn(compare === null ? '' : `${compare.choice.span}:${String(compare.choice.offset)}`, reloadBefore);
  const before = beforeData.state === 'ready' ? beforeData.value : null;
  const [sheet, setSheet] = useState<Sheet>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoState>(null);
  const busy = useRef(false);
  const card = data.state === 'ready' ? data.value : null;
  if (card === null) return null;

  const after = (ok: boolean, msg: string | undefined) => {
    setMessage(ok ? null : (msg ?? null));
    changed();
    reload();
  };
  // Every tap is one op ID on the version the card read (rule 5); a stale card is refused and reloads.
  const run = async (fn: () => Promise<{ ok: true } | { ok: false; message: string }>, undoText: string | null, undoFn: ((version: number) => Promise<unknown>) | null) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await fn();
      setSheet(null);
      after(r.ok, r.ok ? undefined : r.message);
      if (r.ok && undoText !== null && undoFn !== null) {
        setUndo({
          text: undoText,
          // Undo is a new versioned write on the profile as it is after this one.
          run: async () => {
            const fresh = await services.bodyweight.card(range, window);
            if (fresh !== null) await undoFn(fresh.version);
          },
        });
      }
    } finally {
      busy.current = false;
    }
  };

  const v = card.view;
  // `81.4 kg · 26 Oct`: the figure large, then `kg bodyweight · 26 Oct`.
  const latest = v.latest === null ? null : /^([\d.,]+)\s*(\S+)(.*)$/.exec(v.latest);
  return (
    <RuledSection title={v.empty ? COPY.title : null}>
      {message !== null ? <Toast icon="exclamationmark.triangle" text={message} onDismiss={() => { setMessage(null); }} /> : null}
      {undo !== null && message === null ? (
        <Toast
          text={undo.text}
          action={COPY.undo}
          showClose
          onAction={() => {
            const u = undo;
            setUndo(null);
            void u.run().then(() => {
              changed();
              reload();
            });
          }}
          onDismiss={() => { setUndo(null); }}
        />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'] }}>
        <View style={{ flexShrink: 1 }} accessible accessibilityLabel={v.accessibilityLabel}>
          {latest === null ? (
            <AppText variant="headline">—</AppText>
          ) : (
            <AppText variant="callout" color="text.secondary" numeric>
              <AppText variant="title2" numeric style={{ fontWeight: '500' }}>
                {latest[1]}
              </AppText>
              {` ${latest[2] ?? ''} bodyweight${latest[3] ?? ''}`}
            </AppText>
          )}
          {v.change !== null && !(compare?.on === true && before?.change != null) ? (
            <AppText variant="callout" color="text.secondary" numeric>
              {v.change}
            </AppText>
          ) : null}
          {compare?.on === true && before?.change != null ? (
            <AppText variant="callout" color="text.secondary" numeric>
              {before.change.tone === 'flat' ? `Same as ${compare.names.previous}` : `${before.change.value > 0 ? 'Up' : 'Down'} ${before.change.text.replace(/^[+−]/, '')} on ${compare.names.previous}`}
            </AppText>
          ) : null}
        </View>
        <TextButton label={COPY.add} accessibilityLabel="Add weight" onPress={() => { setSheet({ kind: 'add' }); }} />
      </View>
      {!v.empty ? (
        <>
          {window === null ? <Segmented options={BODYWEIGHT_RANGES.map((k) => ({ key: k, label: BODYWEIGHT_RANGE_LABEL[k] }))} selected={range} onSelect={setRange} label="Bodyweight range" /> : null}
          <BodyweightPlot card={card} previous={compare?.on === true ? (before?.previous ?? null) : null} full={before?.bar.full ?? null} name={compare?.names.previous ?? ''} />
          {compare === null ? null : (
            <>
              <PeriodLegend now={compare.names.now} previous={compare.on && before?.previous != null ? compare.names.previous : null} />
              <CompareRow on={compare.on} name={before !== null && before.previous === null ? null : compare.names.previous} onToggle={compare.toggle} />
            </>
          )}
          {v.source !== null ? (
            <AppText variant="callout" color="text.secondary">
              {v.source}
            </AppText>
          ) : null}
        </>
      ) : null}
      {card.mine.length > 0 ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <TextButton label={`${COPY.entries} ›`} tone="secondary" onPress={() => { setSheet({ kind: 'list' }); }} />
        </View>
      ) : null}
      <BottomCard visible={sheet !== null} onClose={() => { setSheet(null); }}>
        {sheet === null ? null : sheet.kind === 'list' ? (
          <EntryList card={card} onPick={(entry) => { setSheet({ kind: 'edit', entry }); }} onClose={() => { setSheet(null); }} />
        ) : (
          <WeightForm
            key={sheet.kind === 'edit' ? sheet.entry.id : 'add'}
            unit={card.unit}
            today={card.today}
            tz={services.now().tz}
            entry={sheet.kind === 'edit' ? sheet.entry : null}
            onCancel={() => { setSheet(null); }}
            onSave={(value, unit, date) => {
              const opId = newUuid();
              if (sheet.kind === 'add') {
                void run(() => services.bodyweight.log({ value, unit, date, opId, expectedVersion: card.version }), COPY.saved, (version) => services.bodyweight.remove({ entryId: opId, opId: newUuid(), expectedVersion: version }));
              } else {
                const before = sheet.entry;
                void run(() => services.bodyweight.edit({ entryId: before.id, value, unit, date, opId, expectedVersion: card.version }), COPY.edited, (version) => services.bodyweight.edit({ entryId: before.id, value: before.value, unit: before.unit, date: before.date, opId: newUuid(), expectedVersion: version }));
              }
            }}
            onDelete={
              sheet.kind === 'edit'
                ? () => {
                    const e = sheet.entry;
                    void run(() => services.bodyweight.remove({ entryId: e.id, opId: newUuid(), expectedVersion: card.version }), COPY.deleted, (version) => services.bodyweight.restore({ entry: e, opId: newUuid(), expectedVersion: version }));
                  }
                : null
            }
          />
        )}
      </BottomCard>
    </RuledSection>
  );
}

/**
 * The chart: one y axis (Ben's unit), points, and the 7-day average as a thin dashed line; Skia, else plain dots.
 * Tap a point to select it and see its date and value, the same tap-to-select pattern as `TrendChart`/
 * `ExerciseLineChart`/`TrainingMiniChart`; bodyweight entries aren't tied to a session, so there is no "open workout".
 */
function BodyweightPlot({ card, previous, full, name }: { card: CardData; previous: readonly { x: number; value: number }[] | null; full: DateRange | null; name: string }) {
  const theme = useTheme();
  const ax = useAx();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const v = card.view;
  const height = ax ? theme.chart.detailHeightAX : theme.chart.detailHeight;
  // Each point stands alone (no joining line): the average is the line.
  const base = { points: v.points.map((p) => ({ date: p.date, value: p.value, // Against the period before: this one's weigh-ins as one solid line, the average left out.
    breakBefore: previous === null })), from: previous === null ? v.from : (full?.from ?? v.from), to: previous === null ? v.to : (full?.to ?? v.to), previous, width, height, bars: false, format: 'number' as const, inset: 8, overlay: previous === null ? v.average : [] };
  // Design pass 6.3: the axis is as wide as its widest label (the ticks don't depend on the width).
  const axis = useAxisWidth(trendLayout({ ...base, axisWidth: 40 }).yTicks.map((t) => t.label));
  const layout = trendLayout({ ...base, axisWidth: axis.width });
  const canvas = loadTrendCanvas();
  const selectedIndex = selected !== null && selected < v.points.length ? selected : null;
  const selectedPoint = selectedIndex === null ? null : v.points[selectedIndex];
  const readout = selectedPoint === undefined || selectedPoint === null ? null : `${dateLabel(selectedPoint.date)} · ${weightText({ value: selectedPoint.value, unit: card.unit }, card.unit)}`;
  const pick = (e: GestureResponderEvent): number => nearestPointIndex(layout.xs, e.nativeEvent.locationX);
  return (
    <View accessible accessibilityLabel={`${v.accessibilityLabel}${previous === null ? '' : ` Dotted, ${name}.`}${readout === null ? '' : ` ${readout}`}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space['2'] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppText variant="label" color="chart.axisText">
          {card.unit}
        </AppText>
        {readout !== null ? (
          <AppText variant="label" numeric color="text.primary" numberOfLines={1}>
            {readout}
          </AppText>
        ) : null}
      </View>
      <View
        style={{ height }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(e) => {
          setWidth(Math.floor(e.nativeEvent.layout.width));
        }}
      >
        {width > 0 ? (
          canvas.ok ? (
            <canvas.value
              layout={layout}
              width={width}
              height={height}
              bars={false}
              hollow={v.points.map((p) => p.from === 'health')}
              selected={selectedIndex}
              lineWidth={theme.chart.activeLineWidth}
              pointSize={theme.chart.point}
              pointSelectedSize={theme.chart.pointSelected}
              gridWidth={theme.a11y.increaseContrast ? 2 : 1}
              overlay={{ color: theme.colors['chart.line'], width: 1.5 }}
              previousColor={previous === null ? null : theme.colors['text.secondary']}
              colors={{ line: theme.colors['chart.line'], point: theme.colors['chart.point'], selected: theme.colors['chart.selected'], grid: theme.a11y.increaseContrast ? theme.colors['border.control'] : theme.colors['chart.grid'], bar: theme.colors['chart.bar'], surface: theme.colors['bg.canvas'] }}
            />
          ) : (
            <View style={{ width, height }}>
              {layout.xs.map((x, i) => {
                const size = i === selectedIndex ? theme.chart.pointSelected : theme.chart.point;
                return <View key={v.points[i]?.id ?? String(i)} style={{ position: 'absolute', left: x - size / 2, top: (layout.ys[i] ?? 0) - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: theme.colors['chart.point'] }} />;
              })}
            </View>
          )
        ) : null}
        {layout.yTicks.map((t) => (
          <View key={t.label} pointerEvents="none" style={{ position: 'absolute', left: 0, width: axis.width - 6, top: t.y - 10 }}>
            <AppText variant="label" numeric color="chart.axisText" align="right" maxFontSizeMultiplier={TICK_MAX_SCALE}>
              {t.label}
            </AppText>
          </View>
        ))}
        {axis.measure}
        {/* Design pass 6.3: tap only. A scroll that starts on the chart scrolls; it never selects or buzzes. */}
        {v.points.length > 0 ? (
          <Pressable
            accessible={false}
            style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
            onPress={(e) => {
              const i = pick(e);
              if (i < 0) return;
              haptic('step');
              setSelected((cur) => (cur === i ? null : i));
            }}
          />
        ) : null}
      </View>
      <View style={{ height: 22 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {layout.xTicks.map((m) => (
          <View key={`${m.label}${String(Math.round(m.x))}`} style={{ position: 'absolute', left: m.x - 24, width: 48, alignItems: 'center' }}>
            <AppText variant="label" color="chart.axisText" numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {m.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

function EntryList({ card, onPick, onClose }: { card: CardData; onPick: (e: WeightEntry) => void; onClose: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['2'] }}>
      <AppText variant="headline">{COPY.entries}</AppText>
      {card.mine.slice(0, 60).map((e) => {
        const text = `${formatCalendarDate(e.date)} · ${weightText(e, card.unit)}`;
        return (
          <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${text}. Edit`} onPress={() => { onPick(e); }} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <AppText variant="body" numeric>
              {text}
            </AppText>
          </Pressable>
        );
      })}
      <TextButton label={COPY.cancel} tone="secondary" onPress={onClose} />
    </View>
  );
}

function WeightForm({ unit, today, tz, entry, onCancel, onSave, onDelete }: { unit: WeightUnit; today: string; tz: string; entry: WeightEntry | null; onCancel: () => void; onSave: (value: number, unit: WeightUnit, date: string) => void; onDelete: (() => void) | null }) {
  const theme = useTheme();
  const [text, setText] = useState(entry === null ? '' : String(entry.value));
  const [u, setU] = useState<WeightUnit>(entry?.unit ?? unit);
  const [date, setDate] = useState(entry?.date ?? today);
  const noon = (d: string) => dateAt(localHourUtcMs(d, 12, tz));
  const read = readWeightEntry(text, date, today);
  return (
    <View style={{ gap: theme.space['3'] }}>
      <AppText variant="headline">{entry === null ? 'Weight' : formatCalendarDate(entry.date)}</AppText>
      <TextField accessibilityLabel={`Weight in ${u}`} keyboardType="decimal-pad" placeholder={u} value={text} onChangeText={setText} autoFocus />
      <ChipRow>
        {(['kg', 'lb'] as const).map((x) => (
          <Chip key={x} label={x} selected={u === x} onPress={() => { setU(x); }} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <AppText variant="body">{COPY.date}</AppText>
        <DateTimePicker
          value={noon(date)}
          mode="date"
          display="compact"
          timeZoneName={tz}
          maximumDate={noon(today)}
          themeVariant={theme.scheme}
          accessibilityLabel={COPY.date}
          onValueChange={(_e, d) => {
            setDate(localDateOf(d.getTime(), tz));
          }}
        />
      </View>
      <PrimaryButton label={COPY.save} disabled={read === null} onPress={() => { if (read !== null) onSave(read.value, u, read.date); }} />
      {onDelete !== null ? <TextButton label={COPY.delete} tone="secondary" onPress={onDelete} /> : null}
      <TextButton label={COPY.cancel} tone="secondary" onPress={onCancel} />
    </View>
  );
}
