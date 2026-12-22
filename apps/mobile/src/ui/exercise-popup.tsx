import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { TextInput } from 'react-native';
import { ActionSheetIOS, InputAccessoryView, Pressable, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native';

import type { SetType } from '@fizz/schemas';

import { useTheme } from '../theme';
import { DangerTextButton, PrimaryButton, SecondaryButton, TextButton } from './buttons';
import { Eyebrow, StatusLine, TextField } from './layout';
import { BottomCard } from './sheet';
import { AppText } from './Text';
import { Divider, Stepper, SwipeRow, Table } from './table-parts';
import { POPUP_CELL_MAX_SCALE, POPUP_CELL_PAD, POPUP_VALUE_COL_W, popupKgColumnWidth, EFFORT_HEADER, effortCellText, holdMenu, KEY_STEPS, shownRir, stepRir, storedEffort, nextFieldByKey, popupRowActions, popupRowByKey, POPUP_COPY, typeMenu, type PopupField, type PopupRestRow, type PopupSetRow, type PopupView } from './exercise-popup-model';

/**
 * The exercise pop-up (workout-builder-v3 §2.4), one component for the
 * builder's Your workout and the active workout (workout-table-v3 §7, "same
 * functionality as when building them"): name and works line, `Swap
 * exercise` top right, the per-set table `# · Type · Reps · Kg · RPE` with
 * the keyboard bar (− + Next Done), a Type picker per set, `＋ Warm-up`,
 * `＋ Set`, rest per set type, Move up / Move down, Superset with next /
 * Unlink, `Why this weight?`. Each page maps its own data into `PopupView`
 * and sends Ben's edits through its own service; nothing here works out a
 * load, a rest default or a count.
 *
 * Each set row: tap `# Type` for the Type picker; swipe left to Delete;
 * press and hold for its menu (Change type, Move up, Move down, Delete); the
 * same actions are VoiceOver actions on the row.
 */

export const POPUP_SET_BAR_ID = 'exercise-popup-set-bar';

const VALUE_COL_W = POPUP_VALUE_COL_W;

export interface ExercisePopupProps {
  view: PopupView | null;
  /** Changes when another exercise opens: typed drafts, the note and `Why?` reset. */
  resetKey: string | null;
  /** A typed value, sent when the field closes. Resolves to a refusal line, or null. */
  onEditCell: (row: PopupSetRow, field: PopupField, value: number) => Promise<string | null>;
  onType: (row: PopupSetRow, type: SetType) => Promise<string | null>;
  onDeleteRow: (row: PopupSetRow) => void;
  /** Move up / Move down for a set (sets not done yet). Absent: the page keeps sets in type order. */
  onMoveRow?: (row: PopupSetRow, dir: 'up' | 'down') => void;
  onAddWarmup: () => Promise<string | null>;
  onAddSet: () => void;
  onRestStep: (rest: PopupRestRow, dir: 1 | -1) => void;
  onMove: (dir: 'up' | 'down') => void;
  onSupersetNext: () => void;
  onUnlink: () => void;
  onSwap: () => void;
  /** `Delete` (builder) / `Remove` (workout). */
  onDelete: () => void;
  onClose: () => void;
  /** `Why this weight?`; absent: no link (a saved workout's loads are `Auto` or Ben's own). */
  why?: (() => Promise<string[]>) | undefined;
  /** (Ben, 23 Oct: one editor) A row's `extraActions` item picked (hold menu or VoiceOver). */
  onRowExtra?: ((row: PopupSetRow, name: string) => void) | undefined;
  /** (Ben, 23 Oct: one editor) `Default` on a rest the workout sets itself. */
  onRestDefault?: ((rest: PopupRestRow) => void) | undefined;
  /** (Ben, 23 Oct: one editor) More for this exercise, under the rest (a saved workout's `Main`, `Reps`, `Target RPE`). */
  options?: ReactNode;
  /** The next weight this gym can load for the set's item, up or down (§2.7). */
  kgStep: (row: PopupSetRow, value: number | null, dir: 1 | -1) => Promise<number | null>;
  /** (22 Oct) `How to`: the exercise guide; absent when it has none (or the page doesn't link it). */
  onHowTo?: (() => void) | undefined;
  /** (22 Oct) `History`: the exercise's history; absent when it was never logged (or the page doesn't link it). */
  onHistory?: (() => void) | undefined;
  /** (Ben, 26 Oct) A read-only `History` section (mid-workout: the last 3 comparable sessions and a top-set chart). */
  history?: ReactNode;
  toast?: ReactNode;
  /**
   * (Redesign 27 Oct, D6) Expanded in place under its row in the workout editor (plan day, saved workout, Your
   * workout), not a sheet. The active workout keeps the sheet.
   */
  inline?: boolean;
  /** (D6) `Last · 12 Oct  80 × 8, 8, 7, 6` and `Best 82.5 × 6` with `History`, above the sets. */
  recap?: ReactNode;
}

export function ExercisePopup(p: ExercisePopupProps) {
  const theme = useTheme();
  const view = p.view;
  const [whyLines, setWhyLines] = useState<string[] | null>(null);
  const [focus, setFocus] = useState<{ key: string; field: PopupField } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  // (Redesign D6) The inline card's ⋯: rests by type, options, move, links, Delete.
  const [more, setMore] = useState(false);
  const refs = useRef(new Map<string, TextInput | null>());
  const { fontScale } = useWindowDimensions();
  // The Kg column fits every load (and anything Ben types), never less than `102.5` / `1,000` (Ben, 1 Nov).
  const kgColW = popupKgColumnWidth([...(view?.rows ?? []).map((r) => (r.load === null ? '' : String(r.load))), ...Object.values(drafts)], fontScale);
  useEffect(() => {
    setWhyLines(null);
    setDrafts({});
    setNote(null);
    setFocus(null);
    setMore(false);
  }, [p.resetKey]);
  // Every draft, ref and focus is keyed by the row's key (its set ID), never its position (review B1).
  const keyOf = (rowKey: string, field: PopupField) => `${rowKey}:${field}`;

  async function commit(rowKey: string, field: PopupField, text: string) {
    if (view === null) return;
    const r = popupRowByKey(view.rows, rowKey);
    const value = Number(text.replace(',', '.'));
    const key = keyOf(rowKey, field);
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== key)));
    if (r === undefined || text.trim() === '' || !Number.isFinite(value)) return;
    // (Ben, 26 Oct) The effort cell is typed as RIR; stored in the view's own scale.
    const stored = field === 'rpe' ? storedEffort(view, value) : value;
    if (stored === null) return;
    const same = field === 'reps' ? value === r.reps && r.repsText === String(r.reps) : field === 'rpe' ? stored === r.rpe : value === r.load;
    if (same) return;
    setNote(await p.onEditCell(r, field, stored));
  }

  async function step(dir: 1 | -1) {
    if (focus === null || view === null) return;
    const r = popupRowByKey(view.rows, focus.key);
    if (r === undefined) return;
    const k = keyOf(focus.key, focus.field);
    const cur = Number(drafts[k] ?? (focus.field === 'reps' ? (r.reps ?? 0) : focus.field === 'rpe' ? (shownRir(view, r.rpe) ?? 2) : (r.load ?? 0)));
    let next: number | null;
    if (focus.field === 'reps') next = Math.max(1, cur + dir * KEY_STEPS.reps);
    else if (focus.field === 'rpe') next = stepRir(view, cur, dir);
    else next = await p.kgStep(r, Number.isFinite(cur) ? cur : null, dir);
    if (next !== null) setDrafts((d) => ({ ...d, [k]: String(next) }));
  }

  function goNext() {
    if (focus === null || view === null) return;
    const n = nextFieldByKey(view.rows, focus.key, focus.field);
    if (n === null) refs.current.get(keyOf(focus.key, focus.field))?.blur();
    else refs.current.get(keyOf(n.key, n.field))?.focus();
  }

  const cell = (r: PopupSetRow, field: PopupField, value: string, label: string) => {
    const k = keyOf(r.key, field);
    return (
      <TextField
        ref={(el) => {
          refs.current.set(k, el);
        }}
        accessibilityLabel={label}
        editable={r.editable && !(field === 'reps' && r.reps === null) && !(field === 'kg' && r.kgEditable === false)}
        value={drafts[k] ?? value}
        {...(field === 'kg' && r.kgPlaceholder !== undefined ? { placeholder: r.kgPlaceholder } : {})}
        keyboardType={field === 'reps' ? 'number-pad' : 'decimal-pad'}
        inputAccessoryViewID={POPUP_SET_BAR_ID}
        selectTextOnFocus
        onFocus={() => {
          setFocus({ key: r.key, field });
        }}
        onChangeText={(t) => {
          setDrafts((d) => ({ ...d, [k]: t }));
        }}
        onEndEditing={(e) => void commit(r.key, field, e.nativeEvent.text)}
        maxFontSizeMultiplier={POPUP_CELL_MAX_SCALE}
        style={{ minHeight: 44, width: field === 'kg' ? kgColW : VALUE_COL_W, paddingHorizontal: POPUP_CELL_PAD, textAlign: 'right', fontVariant: ['tabular-nums'], ...(r.done ? { color: theme.colors['status.done'] } : {}) }}
      />
    );
  };

  const pickType = (r: PopupSetRow) => {
    const m = typeMenu(r.type);
    ActionSheetIOS.showActionSheetWithOptions({ options: m.options, cancelButtonIndex: m.cancelButtonIndex, title: POPUP_COPY.type }, (i) => {
      const t = m.typeAt(i);
      if (t !== null) void p.onType(r, t).then(setNote);
    });
  };

  const rowAction = (r: PopupSetRow, name: string) => {
    switch (name) {
      case 'type':
        pickType(r);
        break;
      case 'move_up':
        p.onMoveRow?.(r, 'up');
        break;
      case 'move_down':
        p.onMoveRow?.(r, 'down');
        break;
      case 'delete_set':
        p.onDeleteRow(r);
        break;
      default:
        p.onRowExtra?.(r, name);
        break;
    }
  };

  const actionsOf = (r: PopupSetRow): { name: string; label: string }[] => [...popupRowActions(p.onMoveRow === undefined ? { ...r, canMoveUp: false, canMoveDown: false } : r), ...(p.onRowExtra === undefined ? [] : (r.extraActions ?? []))];
  /** Press and hold a set row: its menu (§7 "long-press menu fallback"; the same actions as VoiceOver's). */
  const openMenu = (r: PopupSetRow) => {
    const m = holdMenu(actionsOf(r));
    ActionSheetIOS.showActionSheetWithOptions({ title: `${r.spokenName} · ${r.typeText}`, options: m.options, cancelButtonIndex: m.cancelButtonIndex, destructiveButtonIndex: m.destructiveButtonIndex }, (i) => {
      const a = m.actionAt(i);
      if (a !== null) rowAction(r, a);
    });
  };

  if (view === null) return p.inline === true ? null : <BottomCard visible={false} onClose={p.onClose}>{null}</BottomCard>;

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space['2'] }}>
      <View style={{ flex: 1, gap: theme.space['1'] }}>
        <AppText variant="title2" accessibilityRole="header">
          {view.name}
        </AppText>
        {view.works !== null ? (
          <AppText variant="label" color="text.secondary">
            {view.works}
          </AppText>
        ) : null}
        {view.mayHurt ? (
          <AppText variant="label" color="status.warning">
            {POPUP_COPY.mayHurt}
          </AppText>
        ) : null}
      </View>
      {view.canSwap ? <TextButton label={POPUP_COPY.swapExercise} onPress={p.onSwap} /> : null}
    </View>
  );

  /** One set row; the inline card's columns are `SET · KG · REPS · RIR` (redesign D6), the sheet's `# · Type · Reps · Kg · RIR`. */
  const setRow = (r: PopupSetRow, inline: boolean) => {
    const actions = actionsOf(r);
    const onAction = (name: string) => {
      const a = actions.find((x) => x.name === name);
      if (a !== undefined) rowAction(r, a.name);
    };
    const effort = r.noRpe ? (
      <AppText variant="callout" color="text.tertiary" style={{ width: VALUE_COL_W, textAlign: 'right' }} accessibilityElementsHidden importantForAccessibility="no">
        –
      </AppText>
    ) : (
      cell(r, 'rpe', effortCellText(view, r.rpe), `${r.spokenName}, ${r.done ? 'reps in reserve' : 'target reps in reserve'}`)
    );
    const kg = cell(r, 'kg', r.load === null ? '' : String(r.load), `${r.spokenName}, ${view.kgHeader}`);
    const reps = cell(r, 'reps', r.repsText, `${r.spokenName}, reps`);
    return (
      <SwipeRow
        key={`${r.key}:${r.type}`}
        container
        onPress={() => {
          pickType(r);
        }}
        accessibilityLabel={r.accessibilityLabel}
        actions={actions}
        onAction={onAction}
        holdProps={{ onLongPress: () => { openMenu(r); } }}
        {...(r.canDelete ? { leftAction: { label: POPUP_COPY.delete, onPress: () => { p.onDeleteRow(r); } } } : {})}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.space['3'], gap: theme.space['2'], minHeight: inline ? 48 : 52 }}>
          {/* `#` and Type are one VoiceOver element with the row's actions; the fields after it stay reachable (review B6). */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={r.accessibilityLabel}
            accessibilityHint="Changes the set type"
            accessibilityActions={actions}
            onAccessibilityAction={(e: AccessibilityActionEvent) => {
              onAction(e.nativeEvent.actionName);
            }}
            onPress={() => {
              pickType(r);
            }}
            onLongPress={() => {
              openMenu(r);
            }}
            style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
          >
            <AppText variant="callout" color={r.done ? 'status.done' : 'text.secondary'} numeric style={{ width: 24 }}>
              {r.mark}
            </AppText>
            {inline && r.type === 'working' ? null : (
              <AppText variant={inline ? 'label' : 'callout'} color={inline ? 'text.secondary' : 'text.primary'} style={{ flex: 1 }} numberOfLines={1}>
                {r.typeText}
              </AppText>
            )}
          </Pressable>
          {inline ? kg : reps}
          {inline ? reps : kg}
          {effort}
        </View>
      </SwipeRow>
    );
  };

  const columns = (inline: boolean) => (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', paddingHorizontal: theme.space['3'], paddingTop: theme.space['2'], gap: theme.space['2'] }}>
      {(inline ? ['SET', view.kgHeader.toUpperCase(), 'REPS', EFFORT_HEADER.toUpperCase()] : ['#', 'Type', 'Reps', view.kgHeader, EFFORT_HEADER]).map((h, i) => {
        const lead = inline ? i === 0 : i <= 1;
        return (
          <AppText key={h} variant="label" color="text.secondary" style={{ width: lead ? (i === 0 && !inline ? 24 : undefined) : h === view.kgHeader || h === view.kgHeader.toUpperCase() ? kgColW : VALUE_COL_W, flex: lead && (inline || i === 1) ? 1 : undefined, textAlign: lead ? 'left' : 'right' }}>
            {h}
          </AppText>
        );
      })}
    </View>
  );

  const rests = <RestRows rests={view.rests} onStep={p.onRestStep} {...(p.onRestDefault !== undefined ? { onDefault: p.onRestDefault } : {})} />;

  const moveButtons = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
      {view.canMoveUp ? <SecondaryButton label={`↑ ${POPUP_COPY.moveUp}`} onPress={() => { p.onMove('up'); }} /> : null}
      {view.canMoveDown ? <SecondaryButton label={`↓ ${POPUP_COPY.moveDown}`} onPress={() => { p.onMove('down'); }} /> : null}
      {view.canSupersetNext ? <SecondaryButton label={POPUP_COPY.supersetNext} onPress={p.onSupersetNext} /> : null}
      {view.canUnlink ? <SecondaryButton label={POPUP_COPY.unlink} onPress={p.onUnlink} /> : null}
    </View>
  );

  const links =
    p.onHowTo !== undefined || p.onHistory !== undefined ? (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space['5'] }}>
        {p.onHowTo !== undefined ? <TextButton label={POPUP_COPY.howTo} icon="chevron.right" tone="secondary" accessibilityLabel={`How to, ${view.name}`} onPress={p.onHowTo} /> : null}
        {p.onHistory !== undefined ? <TextButton label={POPUP_COPY.history} icon="chevron.right" tone="secondary" accessibilityLabel={`History, ${view.name}`} onPress={p.onHistory} /> : null}
      </View>
    ) : null;

  const why =
    p.why !== undefined ? (
      <>
        <TextButton
          label={`${POPUP_COPY.whyWeight}${whyLines === null ? ' ›' : ''}`}
          tone="secondary"
          onPress={() => {
            if (whyLines !== null) setWhyLines(null);
            else void p.why?.().then(setWhyLines);
          }}
        />
        {whyLines !== null
          ? whyLines.map((l) => (
              <AppText key={l} variant="label" color="text.secondary" numeric>
                {l}
              </AppText>
            ))
          : null}
      </>
    ) : null;

  const keyBar = (
    <InputAccessoryView nativeID={POPUP_SET_BAR_ID}>
      <View style={{ flexDirection: 'row', gap: theme.space['2'], padding: theme.space['2'], backgroundColor: theme.colors['bg.raised'] }}>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Less" onPress={() => void step(-1)} style={{ minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.sm, backgroundColor: theme.colors['bg.surface'] }}>
          <AppText variant="headline">−</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => void step(1)} style={{ minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.sm, backgroundColor: theme.colors['bg.surface'] }}>
          <AppText variant="headline">+</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={POPUP_COPY.next} onPress={goNext} style={{ minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.sm, backgroundColor: theme.colors['bg.surface'] }}>
          <AppText variant="headline">{POPUP_COPY.next}</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={POPUP_COPY.done}
          onPress={() => {
            if (focus !== null) refs.current.get(keyOf(focus.key, focus.field))?.blur();
          }}
          style={{ minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.sm, backgroundColor: theme.colors.accent }}
        >
          <AppText variant="headline" color="on.accent">
            {POPUP_COPY.done}
          </AppText>
        </Pressable>
      </View>
    </InputAccessoryView>
  );

  if (p.inline === true) {
    // (Redesign 27 Oct, D6) Expanded in place under its row: last time and best, every set (kg, reps, RIR, warm-ups),
    // ＋ Add set / ＋ Warm-up, Rest, then Superset / Swap / ⋯ (⋯: rests by type, the exercise's options, move, How to,
    // History, Why this weight?, Delete).
    const restChip = view.rests.find((x) => x.kind === 'working') ?? view.rests[0];
    const chip = (label: string, value: string | null, onPress: () => void, a11y?: string) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y ?? (value === null ? label : `${label}, ${value}`)}
        onPress={onPress}
        style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: theme.space['3'], borderRadius: 999, borderWidth: 1, borderColor: theme.colors['border.divider'], opacity: pressed ? 0.7 : 1 })}
      >
        <AppText variant="callout" color="text.secondary">
          {label}
        </AppText>
        {value !== null ? (
          <AppText variant="callout" numeric style={{ fontWeight: '600' }}>
            {value}
          </AppText>
        ) : null}
      </Pressable>
    );
    return (
      <View style={{ gap: theme.space['2'], paddingHorizontal: theme.space['3'], paddingBottom: theme.space['3'] }}>
        {view.mayHurt ? (
          <AppText variant="label" color="status.warning">
            {POPUP_COPY.mayHurt}
          </AppText>
        ) : null}
        {p.recap}
        <View>
          {columns(true)}
          {view.rows.map((r) => setRow(r, true))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space['2'] }}>
          <TextButton label={POPUP_COPY.addSet} disabled={!view.canAddSet} onPress={p.onAddSet} />
          <TextButton label={POPUP_COPY.warmup} tone="secondary" disabled={!view.canAddWarmup} onPress={() => void p.onAddWarmup().then(setNote)} />
        </View>
        {note !== null ? <StatusLine icon="info.circle" tone="info" text={note} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
          {restChip !== undefined
            ? chip(POPUP_COPY.rest, restChip.text, () => {
                setMore((m) => !m);
              }, `${POPUP_COPY.rest}, ${restChip.text}. Change rests`)
            : null}
          {view.canSupersetNext ? chip(POPUP_COPY.superset, null, p.onSupersetNext, POPUP_COPY.supersetNext) : view.canUnlink ? chip(POPUP_COPY.unlink, null, p.onUnlink) : null}
          {view.canSwap ? chip(POPUP_COPY.swap, null, p.onSwap, `${POPUP_COPY.swap} ${view.name}`) : null}
          {chip('⋯', null, () => {
            setMore((m) => !m);
          }, `${POPUP_COPY.more}, ${view.name}`)}
        </View>
        {more ? (
          <View style={{ gap: theme.space['3'] }}>
            {rests}
            {p.options}
            {moveButtons}
            {links}
            {why}
            {view.canDeleteExercise ? <DangerTextButton label={view.deleteLabel} onPress={p.onDelete} /> : null}
          </View>
        ) : null}
        {keyBar}
      </View>
    );
  }

  return (
    <BottomCard
      visible
      onClose={p.onClose}
      footer={
        <View style={{ gap: theme.space['2'] }}>
          {p.toast}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton label={POPUP_COPY.done} onPress={p.onClose} />
            </View>
            {view.canDeleteExercise ? <DangerTextButton label={view.deleteLabel} onPress={p.onDelete} /> : null}
          </View>
        </View>
      }
    >
      {header}
      {p.recap}
      <Table>
        {columns(false)}
        {view.rows.map((r) => setRow(r, false))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: theme.space['3'] }}>
          <TextButton label={POPUP_COPY.warmup} disabled={!view.canAddWarmup} onPress={() => void p.onAddWarmup().then(setNote)} />
          <TextButton label={POPUP_COPY.set} disabled={!view.canAddSet} onPress={p.onAddSet} />
        </View>
      </Table>
      {note !== null ? <StatusLine icon="info.circle" tone="info" text={note} /> : null}
      {view.rests.length > 0 ? <Eyebrow>{POPUP_COPY.rest}</Eyebrow> : null}
      {rests}
      {p.options}
      {p.history}
      {moveButtons}
      {links}
      {why}
      {keyBar}
    </BottomCard>
  );
}

/**
 * Rest by set type with a 15 s stepper each (`Default` on Ben's own when the page offers it). The pop-up's rows
 * and (Ben, 2 Nov) the round menu's `Rest` sheet. Nothing when there are no rows.
 */
export function RestRows({ rests, onStep, onDefault }: { rests: readonly PopupRestRow[]; onStep: (rest: PopupRestRow, dir: 1 | -1) => void; onDefault?: (rest: PopupRestRow) => void }) {
  const theme = useTheme();
  if (rests.length === 0) return null;
  return (
    <Table>
      {rests.map((x, i) => (
        <View key={x.kind}>
          {i > 0 ? <Divider /> : null}
          <View style={{ minHeight: 54, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingLeft: theme.space['4'], paddingRight: theme.space['2'] }}>
            <AppText variant="body" style={{ flexGrow: 1 }}>
              {x.label}
            </AppText>
            {x.own === true && onDefault !== undefined ? <TextButton label={POPUP_COPY.restDefault} tone="secondary" accessibilityLabel={`${x.label}, ${POPUP_COPY.restDefault}`} onPress={() => { onDefault(x); }} /> : null}
            <Stepper
              label={x.label}
              valueText={x.text}
              canMinus={x.canMinus}
              canPlus={x.canPlus}
              repeat
              onStep={(d) => {
                onStep(x, d > 0 ? 1 : -1);
              }}
            />
          </View>
        </View>
      ))}
    </Table>
  );
}

/** (Ben, 2 Nov) The round menu's `Rest`: the exercise's rest by set type, in a sheet. */
export function RestSheet({ name, rests, onStep, onClose, onDismissed, toast }: { name: string | null; rests: readonly PopupRestRow[]; onStep: (rest: PopupRestRow, dir: 1 | -1) => void; onClose: () => void; onDismissed?: () => void; toast?: ReactNode }) {
  const theme = useTheme();
  return (
    <BottomCard
      visible={name !== null}
      onClose={onClose}
      {...(onDismissed !== undefined ? { onDismissed } : {})}
      footer={
        <View style={{ gap: theme.space['2'] }}>
          {toast}
          <PrimaryButton label={POPUP_COPY.done} onPress={onClose} />
        </View>
      }
    >
      <Eyebrow>{name ?? ''}</Eyebrow>
      <AppText variant="title2" accessibilityRole="header">
        {POPUP_COPY.rest}
      </AppText>
      <RestRows rests={rests} onStep={onStep} />
    </BottomCard>
  );
}
