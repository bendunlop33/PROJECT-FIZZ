import { type ComponentProps, type ReactNode } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, Switch, View, useWindowDimensions } from 'react-native';

import { PLAN_ACTIONS_COPY, REPORT_COPY, TODAY_PICK_COPY, type PlanActionRow as PlanActionRowView, type PlanActionSheet as PlanActionSheetView, TODAY_V2_COPY, WORKOUT_LIST_COPY, type TodayDayRow, type TodayHealthLine, type TodayHealthShows, type WeekTile, type WeekTileMark } from '@fizz/domain';

import type { TodayOptionChange, TodayOptions } from '../../builder/builder-service';
import type { TodayCardView } from '../../services/today-session';
import { useTheme } from '../../theme';
import { AppText, BestLine, BottomCard, DeloadChip, Group, HighlightChip, Icon, PrimaryButton, SecondaryButton, TextButton } from '../../ui';
import type { PlanBlockLineParts } from '@fizz/domain';
import { WorkoutList } from '../../ui/workout-list';
import { AX_FONT_SCALE } from '../../workout/screen-rules';
import { activityRingStyle, markStyle, TILE_LAYOUT, tileMarks, tileStyle } from '../../today/tile-style';
import { todayCardMeta, todayPreview, TODAY_SCREEN_COPY, type BehindChoiceRow, type LabelValueRow } from '../../today/today-view';
import { PAST_LOG_COPY } from '../../workout/past-log-view';
import type { PrPillData } from '../../history/PrPill';

/**
 * Today (redesign v3, Ben 27 Oct; options B and C; docs/design/redesign-27oct.md §A): the pieces only lay out what
 * `todaySession` and the pure view rules worked out; no rule lives here. Every gesture is a tap with a VoiceOver label;
 * every target is ≥ 44 pt; text scales with Dynamic Type, and at accessibility sizes the week becomes a list.
 */

/** Control rows are 44 pt with no gap between them, so a 34 pt chip's 5 pt slop stays inside its own row (review S9). */
const ROW_H = 44;
const HIT = { top: 5, bottom: 5, left: 4, right: 4 } as const;
const useAx = () => useWindowDimensions().fontScale >= AX_FONT_SCALE;

/** (Ben, 27 Oct) Spacing between Today's sections: extra above `Up next`, and between a label and its card. */
export const TODAY_SPACING = { labelToContent: 7, aboveCardLabel: 7, labelColumn: 96 } as const;

// ---------------------------------------------------------------------------
// Header: `Tuesday` over `27 October`, ✦ and mic as 44 pt icon buttons

export function TodayHeader({ title, date, coach, status = null }: { title: string; /** `27 October`. */ date: string; /** `CoachAskBar compact round`. */ coach: ReactNode; /** (Ben, 7 Dec) `Offline` / `AI off`; null: everything is available. */ status?: { word: string; accessibilityLabel: string } | null }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'] }}>
      {/* (build-22dec) The day name alone, as drawn: the tiles carry the dates, and VoiceOver still reads the full date. */}
      <AppText variant="title1" accessibilityRole="header" accessibilityLabel={`${title}, ${date}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flexShrink: 1 }}>
        {title}
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'], flexShrink: 0, marginRight: -theme.space['2'] }}>
        {status === null ? null : <StatusChip word={status.word} accessibilityLabel={status.accessibilityLabel} />}
        {coach}
      </View>
    </View>
  );
}

/** One word, informational (not a button): 16 pt plain text, never colour alone. */
export function StatusChip({ word, accessibilityLabel }: { word: string; accessibilityLabel: string }) {
  return (
    <AppText variant="callout" color="text.secondary" accessibilityLabel={accessibilityLabel} maxFontSizeMultiplier={1.3} style={{ fontSize: 16, lineHeight: 20 }}>
      {word}
    </AppText>
  );
}

// ---------------------------------------------------------------------------
// Apple Health line (redesign v3 §A2): one quiet row, tap → Progress, long-press → Show on Today

export function HealthLine({ line, onPress, onLongPress }: { line: TodayHealthLine; onPress: () => void; onLongPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={line.accessibilityLabel}
      accessibilityHint="Opens Progress. Long-press to choose what shows"
      accessibilityActions={[{ name: 'longpress', label: 'Choose what shows' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'longpress') onLongPress();
      }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({ minHeight: 40, marginTop: 4 - theme.space['3'], marginBottom: 8 - theme.space['3'], flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name="heart" size={16} color="text.secondary" />
      <AppText variant="body" color="text.secondary" numeric numberOfLines={1} style={{ flexShrink: 1 }}>
        {line.text}
      </AppText>
      <Icon name="chevron.right" size={12} color="text.tertiary" />
    </Pressable>
  );
}

/** Long-press on the Health line: what shows (Sleep, Resting heart rate, Bodyweight), saved on this phone. */
export function ShowOnTodaySheet({ visible, shows, onChange, onClose }: { visible: boolean; shows: TodayHealthShows; onChange: (next: TodayHealthShows) => void; onClose: () => void }) {
  const theme = useTheme();
  const row = (label: string, key: keyof TodayHealthShows) => (
    <Pressable key={key} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: shows[key] }} onPress={() => { onChange({ ...shows, [key]: !shows[key] }); }} style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: theme.space['4'], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', opacity: pressed ? 0.7 : 1 })}>
      <AppText variant="body">{label}</AppText>
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
        <Switch value={shows[key]} accessible={false} />
      </View>
    </Pressable>
  );
  return (
    <BottomCard visible={visible} onClose={onClose} footer={<PrimaryButton label={TODAY_SCREEN_COPY.done} onPress={onClose} />}>
      <AppText variant="title2" accessibilityRole="header">
        {TODAY_SCREEN_COPY.showOnToday}
      </AppText>
      <Group>
        {row('Sleep', 'sleep')}
        {row('Resting heart rate', 'rhr')}
        {row('Bodyweight', 'bodyweight')}
      </Group>
    </BottomCard>
  );
}

// ---------------------------------------------------------------------------
// Section label rows (`THIS WEEK  Plan week 3 of 6`, `YOUR SPLIT`, `UP NEXT`)

export function SectionLabel({ title, right, onRight, rightLabel }: { title: string; right?: string | null; onRight?: () => void; rightLabel?: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'], minHeight: 20 }}>
      <AppText variant="sectionLabel" color="text.tertiary" accessibilityRole="header">
        {title}
      </AppText>
      {right != null && right !== '' ? (
        onRight !== undefined ? (
          <Pressable accessibilityRole="button" accessibilityLabel={rightLabel ?? right} hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }} onPress={onRight} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <AppText variant="callout" color="text.secondary" numeric style={{ ...CARD_TEXT.small, flexShrink: 1, textAlign: 'right' }}>
              {right}
            </AppText>
          </Pressable>
        ) : (
          <AppText variant="callout" color="text.secondary" numeric style={{ ...CARD_TEXT.small, flexShrink: 1, textAlign: 'right' }}>
            {right}
          </AppText>
        )
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// The week: seven tiles Mon–Sun (option B)

/** 7 pt gaps leave ≈42 pt tiles at 375 pt: 3 pt of slop a side keeps each target ≥ 44 pt without overlapping its neighbour. */
const TILE_SLOP = { top: 4, bottom: 4, left: 3, right: 3 } as const;

export function WeekTiles({ tiles, onDay }: { tiles: readonly WeekTile[]; onDay: (tile: WeekTile) => void }) {
  const theme = useTheme();
  const ax = useAx();
  const L = TILE_LAYOUT;
  if (ax) {
    return (
      <View accessibilityRole="list">
        {tiles.map((t) => (
          <Pressable key={t.date} accessibilityRole="button" accessibilityLabel={t.accessibilityLabel} onPress={() => { onDay(t); }} style={({ pressed }) => ({ minHeight: theme.target.min.height, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <AppText variant="callout" color={t.today ? 'text.primary' : 'text.secondary'}>
              {t.accessibilityLabel}
            </AppText>
          </Pressable>
        ))}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: L.gap }}>
      {tiles.map((t) => {
        const st = tileStyle(t, theme);
        return (
          <Pressable
            key={t.date}
            accessibilityRole="button"
            accessibilityLabel={t.accessibilityLabel}
            hitSlop={TILE_SLOP}
            onPress={() => {
              onDay(t);
            }}
            style={({ pressed }) => ({ flex: 1, flexBasis: 0, minWidth: 0, height: L.height, borderRadius: L.radius, backgroundColor: st.backgroundColor, borderWidth: st.borderWidth, borderColor: st.borderColor, alignItems: 'center', justifyContent: 'center', gap: 2, opacity: pressed ? 0.7 : 1 })}
          >
            <AppText variant="callout" color="text.secondary" maxFontSizeMultiplier={1} style={{ fontSize: L.letterSize, lineHeight: 20 }}>
              {t.letter}
            </AppText>
            <AppText variant="label" numeric color={st.dateColor} maxFontSizeMultiplier={1} style={{ fontSize: L.dateSize, lineHeight: 20, fontWeight: st.dateWeight }}>
              {String(t.dayOfMonth)}
            </AppText>
            <View style={{ flexDirection: 'row', gap: L.markGap, height: L.missedIcon + 1, alignItems: 'center' }}>
              {tileMarks(t.marks)
                .slice(0, 3)
                .map((m, i) =>
                  m.kind === 'activity' ? (
                    <View key={`${m.kind}:${String(i)}`} style={{ width: L.mark, height: L.mark, borderRadius: L.mark / 2, ...activityRingStyle(m.planned, theme) }} />
                  ) : (
                    <SymbolView key={`${m.kind}:${String(i)}`} name={m.kind === 'missed' ? 'exclamationmark.triangle.fill' : 'checkmark'} tintColor={theme.colors[m.kind === 'missed' ? 'status.warning' : 'status.done']} size={m.kind === 'missed' ? L.missedIcon : L.checkIcon} style={{ width: L.missedIcon, height: L.missedIcon }} accessible={false} importantForAccessibility="no" />
                  ),
                )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** (Ben, 29 Oct) A tapped day opens the day sheet (`DaySheet.tsx`): every tile, a rest day too. */

// ---------------------------------------------------------------------------
// `Push ⌄` → Today's workout (option C)

export function TodayPickSheet({
  visible,
  rows,
  others,
  onPick,
  onBuild,
  onPastLog,
  onActivity,
  onClose,
}: {
  visible: boolean;
  /** (Ben, 29 Oct) The week's plan days: weekday (`Thu`), name and status; no plan: Profile › Split's days. */
  rows: readonly (TodayDayRow & { weekday?: string })[];
  /** Other sessions (Full body, Upper …) after the plan's days. */
  others: readonly { key: string; name: string; selected: boolean }[];
  onPick: (key: string) => void;
  onBuild: () => void;
  onPastLog: () => void;
  onActivity: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const dayRow = (key: string, name: string, status: string, selected: boolean, label: string, weekday?: string) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={() => { onPick(key); }} style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: theme.space['4'], flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], opacity: pressed ? 0.7 : 1 })}>
      {weekday !== undefined ? (
        <AppText variant="callout" color="text.secondary" numeric style={{ width: 36 }}>
          {weekday}
        </AppText>
      ) : null}
      <AppText variant="body" style={{ flex: 1, ...(selected ? { fontWeight: '600' } : {}) }}>
        {name}
      </AppText>
      <AppText variant="callout" color={status === TODAY_PICK_COPY.upNext ? 'accent' : 'text.secondary'} numeric>
        {status}
      </AppText>
      <View style={{ width: 20, alignItems: 'flex-end' }}>{selected ? <Icon name="checkmark" size={16} color="accent" /> : null}</View>
    </Pressable>
  );
  const link = (label: string, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: theme.space['4'], flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
      <AppText variant="body" style={{ flex: 1 }}>
        {label}
      </AppText>
      <Icon name="chevron.right" size={14} color="text.tertiary" />
    </Pressable>
  );
  return (
    <BottomCard visible={visible} onClose={onClose} footer={<TextButton label={TODAY_V2_COPY.close} tone="secondary" onPress={onClose} />}>
      <AppText variant="title2" accessibilityRole="header">
        {TODAY_PICK_COPY.title}
      </AppText>
      {rows.length + others.length > 0 ? (
        <Group>
          {rows.map((r) => dayRow(r.key, r.name, r.status, r.selected, r.accessibilityLabel, r.weekday))}
          {others.map((o) => dayRow(o.key, o.name, '', o.selected, o.selected ? `${o.name}, selected` : o.name))}
        </Group>
      ) : null}
      <Group>
        {link(TODAY_V2_COPY.buildYourOwn, onBuild)}
        {link(PAST_LOG_COPY.entry, onPastLog)}
        {link(TODAY_SCREEN_COPY.addActivity, onActivity)}
      </Group>
    </BottomCard>
  );
}

// ---------------------------------------------------------------------------
// Cards: the workout (collapsed / expanded), rest day, done

/** (Ben, 27 Oct; 7 Dec: the 16 pt floor, design-system §3) One text scale on the card: label/value rows and notes 16 pt (labels regular secondary, values semibold). */
export const CARD_TEXT = { row: { fontSize: 16, lineHeight: 21 }, small: { fontSize: 16, lineHeight: 21 } } as const;

function ValueRows({ rows }: { rows: readonly LabelValueRow[] }) {
  const theme = useTheme();
  const ax = useAx();
  return (
    <View>
      {rows.map((r) => (
        <View key={r.label} accessible accessibilityLabel={`${r.label}, ${r.value}`} style={{ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', minHeight: 28, gap: ax ? 0 : theme.space['2'] }}>
          <AppText variant="callout" color="text.secondary" accessible={false} style={{ ...CARD_TEXT.row, ...(ax ? {} : { width: TODAY_SPACING.labelColumn }) }}>
            {r.label}
          </AppText>
          <AppText variant="body" numeric accessible={false} style={{ ...CARD_TEXT.row, flexShrink: 1 }}>
            {r.value}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** A secondary link or note on the card: 16 pt, secondary (Ben, 27 Oct; 7 Dec). */
function SmallLink({ label, onPress, accessibilityLabel, tone = 'text.secondary' }: { label: string; onPress: () => void; accessibilityLabel?: string; tone?: 'text.secondary' | 'accent' }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} hitSlop={{ top: 12, bottom: 12, left: 4, right: 8 }} onPress={onPress} style={({ pressed }) => ({ minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start', opacity: pressed ? 0.7 : 1 })}>
      <AppText variant="callout" color={tone} style={CARD_TEXT.small}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** (build-22dec) The day's content sits on the canvas, no box around it. */
function CardShell({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ gap: theme.space['2'] }}>{children}</View>;
}

/** Hairline above a section of the page (build-22dec: dividers instead of boxed cards). */
export function Ruled({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], marginTop: theme.space['2'], paddingTop: theme.space['3'] }}>{children}</View>;
}

/**
 * Today's next workout (build-22dec S1, as signed off): `~50 min, Main gym ⌄` with `Edit`; `Legs A ⌄` (the day sheet)
 * over its first three exercises, the body figure beside them; `1 more exercise` opens the whole list (remembered on this
 * phone) with the moved / clash lines, `Back to plan day`, `Why?` and the coach's value on its row. `1 left out` opens the
 * fit with Undo; the coach's changes for today open its offer (Apply / Skip, rule 3).
 */
export function TodayCard({
  view,
  label,
  figure = null,
  open,
  why,
  moved,
  movedByYou = null,
  gymName,
  onGym,
  onTitle,
  onEdit,
  onToggle,
  onOffer,
  onTimeNote,
  onBackToPlan,
  onWhy,
}: {
  view: TodayCardView;
  /** `Up next`, or `Today` for a day Ben picked; read by VoiceOver before the name. */
  label: string;
  /** The body figure of what the workout trains; null: not known. */
  figure?: ReactNode;
  open: boolean;
  why: boolean;
  moved: string | null;
  /** (Ben, 31 Oct) `Moved by you · Undo` when Up next is a day Ben moved onto today; null otherwise. */
  movedByYou?: ReactNode;
  gymName: string | null;
  onGym: () => void;
  onTitle: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onOffer: () => void;
  onTimeNote: () => void;
  onBackToPlan: () => void;
  onWhy: () => void;
}) {
  const theme = useTheme();
  const ax = useAx();
  const time = view.time;
  const gymLabel = gymName ?? TODAY_PICK_COPY.addGym;
  const preview = todayPreview(view.list);
  const meta = todayCardMeta(view, gymLabel);
  const tag =
    view.coachChanges > 0 ? (
      <Pressable accessibilityRole="button" accessibilityLabel={WORKOUT_LIST_COPY.changesLabel(view.coachChanges)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={onOffer} style={({ pressed }) => ({ minHeight: 30, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <AppText variant="callout" color="accent" style={{ ...CARD_TEXT.small, fontWeight: '600' }}>
          {WORKOUT_LIST_COPY.changes(view.coachChanges)}
        </AppText>
      </Pressable>
    ) : null;
  const toggleRow = (label: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'], minHeight: 36 }}>
      <SmallLink label={label} accessibilityLabel={open ? WORKOUT_LIST_COPY.hideExercises : WORKOUT_LIST_COPY.showExercises} onPress={onToggle} />
      {tag}
    </View>
  );
  return (
    <CardShell>
      <View style={{ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', justifyContent: 'space-between', columnGap: theme.space['2'] }}>
        <View style={{ flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={meta.accessibilityLabel} onPress={onGym} style={({ pressed }) => ({ flexShrink: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space['1'], opacity: pressed ? 0.7 : 1 })}>
            <AppText variant="callout" color="text.secondary" numeric accessible={false} style={{ ...CARD_TEXT.row, flexShrink: 1 }}>
              {meta.text}
            </AppText>
            <Icon name="chevron.down" size={12} color="text.secondary" />
          </Pressable>
          {view.leftOut > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${String(view.leftOut)} left out. Shows what changed to fit`} hitSlop={{ left: 4, right: 8 }} onPress={onTimeNote} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingLeft: theme.space['2'], opacity: pressed ? 0.7 : 1 })}>
              <AppText variant="callout" color="text.secondary" numeric accessible={false} style={CARD_TEXT.small}>
                {TODAY_PICK_COPY.leftOut(view.leftOut)}
              </AppText>
            </Pressable>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`${TODAY_V2_COPY.edit} ${view.title}`} onPress={onEdit} style={({ pressed }) => ({ minHeight: 44, minWidth: 44, alignItems: ax ? 'flex-start' : 'flex-end', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
          <AppText variant="callout" color="accent" accessible={false} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600' }}>
            {TODAY_V2_COPY.edit}
          </AppText>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space['5'] }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: theme.space['2'] }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${view.title}. Change today’s workout`} onPress={onTitle} style={({ pressed }) => ({ flexShrink: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space['1'], opacity: pressed ? 0.7 : 1 })}>
              <AppText variant="title2" accessible={false} style={{ flexShrink: 1, fontSize: 24, lineHeight: 30 }}>
                {view.title}
              </AppText>
              <Icon name="chevron.down" size={14} color="text.secondary" />
            </Pressable>
            {view.deload ? <DeloadChip /> : null}
          </View>
          {open
            ? null
            : preview.rows.map((r) => (
                <View key={r.key} accessible accessibilityLabel={r.accessibilityLabel} style={{ minHeight: 28, flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', justifyContent: 'space-between', columnGap: theme.space['3'], paddingVertical: 3 }}>
                  <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
                    {r.held ? <Icon name="exclamationmark.triangle" size={14} color="status.warning" /> : null}
                    <AppText variant="callout" accessible={false} {...(ax ? {} : { numberOfLines: 1 })} style={{ ...CARD_TEXT.row, flexShrink: 1 }}>
                      {r.name}
                    </AppText>
                  </View>
                  <AppText variant="callout" color="text.secondary" numeric accessible={false} {...(ax ? {} : { numberOfLines: 1 })} style={{ ...CARD_TEXT.row, flexShrink: 0 }}>
                    {r.value}
                  </AppText>
                </View>
              ))}
        </View>
        {figure === null || ax ? null : <View style={{ marginTop: theme.space['1'] }}>{figure}</View>}
      </View>
      {movedByYou}
      {time?.overText != null ? (
        <AppText variant="callout" color="status.warning" numeric style={CARD_TEXT.small}>
          {time.overText}
        </AppText>
      ) : null}
      {open ? (
        <View style={{ gap: theme.space['2'] }}>
          {moved !== null ? (
            <AppText variant="callout" color="text.secondary" style={CARD_TEXT.small}>
              {moved}
            </AppText>
          ) : null}
          {view.clashLine !== null ? (
            <AppText variant="callout" color="status.warning" style={CARD_TEXT.small}>
              {view.clashLine}
            </AppText>
          ) : null}
          {view.edited !== null ? <SmallLink label={TODAY_V2_COPY.backToPlan} onPress={onBackToPlan} /> : null}
          <WorkoutList rows={view.list} target={view.listTarget} onCoach={() => { onOffer(); }} />
          <SmallLink label={TODAY_V2_COPY.why} accessibilityLabel={why ? 'Hide why' : 'Why this workout'} onPress={onWhy} />
          {why ? (
            <View style={{ gap: 2 }}>
              {view.why.map((l, i) => (
                <AppText key={`${String(i)}:${l}`} variant="callout" color="text.secondary" style={CARD_TEXT.small}>
                  {`· ${l}`}
                </AppText>
              ))}
            </View>
          ) : null}
          {toggleRow(WORKOUT_LIST_COPY.hideExercises)}
        </View>
      ) : (
        toggleRow(preview.more > 0 ? `${String(preview.more)} more ${preview.more === 1 ? 'exercise' : 'exercises'}` : WORKOUT_LIST_COPY.showExercises)
      )}
    </CardShell>
  );
}

/** A rest day on a Set days plan: `Rest day`, `Next  Legs · Thu`. Start Plan Workout starts that day early. */
export function RestDayCard({ next, label }: { next: string; label: string }) {
  return (
    <View accessible accessibilityLabel={label}>
      <CardShell>
        <AppText variant="title2">{TODAY_PICK_COPY.restDay}</AppText>
        <ValueRows rows={[{ label: TODAY_PICK_COPY.next, value: next }]} />
      </CardShell>
    </View>
  );
}

/** Done today: `Push ✓`, `Time 47 min`, `New best 1`, `Summary ›`. */
export function DoneCard({ title, rows, onSummary }: { title: string; rows: readonly LabelValueRow[]; onSummary: () => void }) {
  const theme = useTheme();
  return (
    <CardShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <AppText variant="title2" style={{ flexShrink: 1 }}>
          {title}
        </AppText>
        <Icon name="checkmark.circle.fill" size={20} color="status.done" />
      </View>
      {rows.length > 0 ? <ValueRows rows={rows} /> : null}
      <View style={{ alignSelf: 'flex-start' }}>
        <TextButton label={TODAY_PICK_COPY.summary} accessibilityLabel={`${title} summary`} onPress={onSummary} />
      </View>
    </CardShell>
  );
}

/**
 * (Ben, 8 Nov: MS2) `2 days behind · Adjust today?` above Today's card, with ✕ (gone for the day). Minimal copy; the
 * status alone when there's nothing to adjust (MS6).
 */
export function BehindRow({ row, onAdjust, onDismiss }: { row: { text: string; missed: string | null; adjust: string | null; accessibilityLabel: string }; onAdjust: () => void; onDismiss: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], minHeight: 44 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={row.accessibilityLabel} disabled={row.adjust === null} onPress={onAdjust} style={({ pressed }) => ({ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], opacity: pressed ? 0.7 : 1 })}>
        <Icon name="exclamationmark.triangle.fill" size={16} color="status.warning" />
        {/* Wraps at large text, never clipped: `1 day behind · Lower B missed · Adjust today?` */}
        <AppText variant="callout" color="text.secondary" numeric style={[CARD_TEXT.small, { flex: 1 }]}>
          {row.text}
          {row.missed === null ? null : ` · ${row.missed}`}
          {row.adjust === null ? null : <AppText variant="callout" color="accent" style={CARD_TEXT.small}>{` · ${row.adjust}`}</AppText>}
        </AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss for today" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={onDismiss} style={({ pressed }) => ({ minHeight: 36, minWidth: 36, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Icon name="xmark" size={14} color="text.secondary" />
      </Pressable>
    </View>
  );
}

/** (Ben, 8 Nov: MS6) The built-in offer: the top day whole (`Pull A`, `13 sets · ~52 min`, `Built-in`), Apply / Skip. */
export function BehindSheet({ offer, busy, onApply, onSkip, onClose, onReport, onDismissed }: { /** (Ben, 22 Dec) `Pain or illness`: ill today takes the offer away. */ onReport: () => void; onDismissed: () => void; offer: { title: string; line: string; label: string } | null; busy: boolean; onApply: () => void; onSkip: () => void; onClose: () => void }) {
  const theme = useTheme();
  return (
    <BottomCard
      visible={offer !== null}
      onClose={onClose}
      onDismissed={onDismissed}
      footer={
        offer === null ? null : (
          <View style={{ gap: theme.space['2'] }}>
            <PrimaryButton label={TODAY_V2_COPY.apply} disabled={busy} onPress={onApply} />
            <SecondaryButton label={TODAY_V2_COPY.skip} disabled={busy} onPress={onSkip} />
            <View style={{ alignItems: 'center' }}>
              <TextButton label={REPORT_COPY.title} tone="secondary" onPress={onReport} />
            </View>
          </View>
        )
      }
    >
      {offer === null ? null : (
        <View style={{ gap: theme.space['2'] }} accessible accessibilityLabel={`${offer.title}. ${offer.line}. ${offer.label}`}>
          <AppText variant="title2" accessibilityRole="header">
            {offer.title}
          </AppText>
          <AppText variant="body" numeric>
            {offer.line}
          </AppText>
          <AppText variant="callout" color="text.secondary">
            {offer.label}
          </AppText>
        </View>
      )}
    </BottomCard>
  );
}

/**
 * (Ben, 21 Nov: MS3 amended) The offer's two choices: `Usual · ~60 min` and `Longer · ~78 min · + …`. With the coach a
 * row tap asks it (Skip only); with none the rows pick one and Apply / Skip write the built-in proposal (`Built-in`).
 */
export function BehindChoiceSheet({ visible, choices, selected, coach, busy, onChoose, onApply, onSkip, onClose, onReport, onDismissed }: { /** (Ben, 22 Dec) `Pain or illness`: ill today takes the offer away. */ onReport: () => void; onDismissed: () => void; visible: boolean; choices: { title: string; label: string | null; rows: readonly BehindChoiceRow[] } | null; selected: 'usual' | 'longer'; coach: boolean; busy: boolean; onChoose: (c: 'usual' | 'longer') => void; onApply: () => void; onSkip: () => void; onClose: () => void }) {
  const theme = useTheme();
  return (
    <BottomCard
      visible={visible && choices !== null}
      onClose={onClose}
      onDismissed={onDismissed}
      footer={
        choices === null ? null : (
          <View style={{ gap: theme.space['2'] }}>
            {coach ? null : <PrimaryButton label={TODAY_V2_COPY.apply} disabled={busy} onPress={onApply} />}
            <SecondaryButton label={TODAY_V2_COPY.skip} disabled={busy} onPress={onSkip} />
            <View style={{ alignItems: 'center' }}>
              <TextButton label={REPORT_COPY.title} tone="secondary" onPress={onReport} />
            </View>
          </View>
        )
      }
    >
      {choices === null ? null : (
        <View style={{ gap: theme.space['2'] }}>
          <AppText variant="title2" accessibilityRole="header">
            {choices.title}
          </AppText>
          {choices.rows.map((r) => {
            const on = !coach && r.choice === selected;
            return (
              <Pressable
                key={r.choice}
                accessibilityRole={coach ? 'button' : 'radio'}
                accessibilityState={coach ? { disabled: busy } : { checked: on, disabled: busy }}
                accessibilityLabel={r.accessibilityLabel}
                disabled={busy}
                onPress={() => {
                  onChoose(r.choice);
                }}
                style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], paddingHorizontal: theme.space['3'], borderRadius: theme.radius.lg, borderWidth: 1, borderColor: on ? theme.colors.accent : theme.colors['border.control'], opacity: pressed ? 0.7 : 1 })}
              >
                <AppText variant="body" numeric style={{ flex: 1 }}>
                  {r.text}
                </AppText>
                {on ? <Icon name="checkmark" size={14} color="accent" weight="bold" /> : coach ? <Icon name="chevron.right" size={12} color="text.tertiary" /> : null}
              </Pressable>
            );
          })}
          {choices.label === null ? null : (
            <AppText variant="callout" color="text.secondary">
              {choices.label}
            </AppText>
          )}
        </View>
      )}
    </BottomCard>
  );
}

/** The coach's offer for today (`✦ 1 change`): its line, the before → after lines, Apply / Skip (rule 3). */
export function OfferSheet({ visible, offer, onClose }: { visible: boolean; offer: { line: string; lines: readonly string[]; busy: boolean; onApply: () => void; onSkip: () => void } | null; onClose: () => void }) {
  const theme = useTheme();
  return (
    <BottomCard
      visible={visible && offer !== null}
      onClose={onClose}
      footer={
        offer === null ? null : (
          <View style={{ gap: theme.space['2'] }}>
            <PrimaryButton label={TODAY_V2_COPY.apply} disabled={offer.busy} onPress={offer.onApply} />
            <SecondaryButton label={TODAY_V2_COPY.skip} disabled={offer.busy} onPress={offer.onSkip} />
          </View>
        )
      }
    >
      {offer === null ? null : (
        <View style={{ gap: theme.space['2'] }} accessible accessibilityLabel={[offer.line, ...offer.lines].join('. ')}>
          <AppText variant="title2" accessibilityRole="header">
            {TODAY_SCREEN_COPY.changesForToday(offer.lines.length)}
          </AppText>
          <AppText variant="callout" color="text.secondary">
            {offer.line}
          </AppText>
          {offer.lines.map((l) => (
            <AppText key={l} variant="body" numeric>
              {l}
            </AppText>
          ))}
        </View>
      )}
    </BottomCard>
  );
}

// ---------------------------------------------------------------------------
// Recent, reusing History's feed: scrollable, bests under their workout, reviews their own softer row.

/** (Ben, 27 Oct) The session's marker at the start of a row (Recent, a day's sheet), so rows align. */
function RowMark({ mark }: { mark: WeekTileMark }) {
  const theme = useTheme();
  return <View accessible={false} style={{ width: 9, height: 9, borderRadius: 4.5, ...markStyle(mark, theme) }} />;
}

/** One PR from a workout shown in Recent, its own pill under that workout's row (never collapsed into a count). */
export type RecentFeedPr = PrPillData;

export type RecentFeedEntry =
  | {
      kind: 'row';
      key: string;
      mark: WeekTileMark;
      title: string;
      health: boolean;
      line: string;
      accessibilityLabel: string;
      onPress: () => void;
      /** (progress-visuals-7dec §7) The row's own body-map thumbnail, decorative to VoiceOver; absent: no thumbnail (an activity, or a workout with none read yet). */
      leading?: ReactNode;
      /** PRs from this workout; empty or absent: none. Each is its own pill, independently tappable. */
      prs?: readonly RecentFeedPr[];
      /** (22 Dec) The coach's after-workout review; absent: not reviewed. */
      review?: { headline: string; lead: string | null };
    }
  | {
      /** A weekly or block review: its own row between date groups, never nested under a workout, softer weight. */
      kind: 'review';
      key: string;
      title: string;
      value: string;
      accessibilityLabel: string;
      onPress: () => void;
    };

export interface RecentFeedDay {
  localDate: string;
  /** `Tue`; older than a week `Sat 13 Dec` (`recentWhen`). */
  when: string;
  entries: readonly RecentFeedEntry[];
}

const ROW_STYLE = { minHeight: 56, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 18 } as const;
/** The figure's column, so a row with a mark (an activity) lines up with one with a figure. */
const FIGURE_COLUMN = 34;

function RecentReviewRow({ e }: { e: Extract<RecentFeedEntry, { kind: 'review' }> }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={e.accessibilityLabel} onPress={e.onPress} style={({ pressed }) => ({ ...ROW_STYLE, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: FIGURE_COLUMN, alignItems: 'center' }}>
        <Icon name="chart.bar.fill" size={18} color="text.secondary" />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" color="text.secondary">
          {e.title}
        </AppText>
        <AppText variant="callout" color="text.secondary" numeric style={CARD_TEXT.small}>
          {e.value}
        </AppText>
      </View>
    </Pressable>
  );
}

function RecentWorkoutRow({ e, when }: { e: Extract<RecentFeedEntry, { kind: 'row' }>; when: string }) {
  const theme = useTheme();
  const prs = e.prs ?? [];
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={e.review === undefined ? e.accessibilityLabel : [e.accessibilityLabel, e.review.headline, e.review.lead].filter((x) => x !== null).join('. ')} onPress={e.onPress} style={({ pressed }) => ({ ...ROW_STYLE, ...(prs.length > 0 ? { paddingBottom: 0 } : {}), opacity: pressed ? 0.7 : 1 })}>
        <View style={{ width: FIGURE_COLUMN, alignItems: 'center' }}>{e.leading ?? <RowMark mark={e.mark} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {e.review === undefined ? (
            <>
              <AppText variant="body" style={{ fontWeight: '600' }}>
                {e.title}
                {e.health ? <AppText variant="callout" color="text.secondary" style={CARD_TEXT.small}>{' ♥'}</AppText> : null}
              </AppText>
              <AppText variant="callout" color="text.secondary" numeric style={CARD_TEXT.small}>
                {e.line === '' ? when : `${when} · ${e.line}`}
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="callout" color="text.secondary" numeric style={CARD_TEXT.small}>
                {[e.title, when, e.line].filter((x) => x !== '').join(' · ')}
              </AppText>
              <AppText variant="body" style={{ fontWeight: '600' }}>
                {e.review.headline}
              </AppText>
              {e.review.lead === null ? null : (
                <AppText variant="callout" color="text.secondary" numeric style={CARD_TEXT.small}>
                  {e.review.lead}
                </AppText>
              )}
            </>
          )}
        </View>
      </Pressable>
      {/* Each best of this workout on its own gold line, never a count; a sibling of the row's Pressable so tapping one
          never also opens the workout. */}
      {prs.length === 0 ? null : (
        <View style={{ paddingLeft: FIGURE_COLUMN + ROW_STYLE.gap, paddingBottom: theme.space['2'] }}>
          {prs.map((pr) => (
            <BestLine key={pr.key} text={pr.text} accessibilityLabel={pr.accessibilityLabel} onPress={pr.onPress} />
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * Recent, no cap: scrolls as far back as `days` has data (`groupFeedByDay`, History's feed). (build-22dec) One plain list
 * with hairlines; each row carries its own day, so there are no date headings.
 */
export function RecentFeed({ days }: { days: readonly RecentFeedDay[] }) {
  const theme = useTheme();
  return (
    <View>
      {days.flatMap((d) =>
        d.entries.map((e) => (
          <View key={`${d.localDate}:${e.key}`} style={{ borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
            {e.kind === 'review' ? <RecentReviewRow e={e} /> : <RecentWorkoutRow e={e} when={d.when} />}
          </View>
        )),
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// The pinned dock (redesign v3 §A6)

/**
 * (build-22dec) One filled button, `Empty workout` as plain text beside it (VoiceOver reads `Start Empty Workout`). At
 * accessibility sizes they stack. With no plan day to start, `Start Empty Workout` is the one button.
 */
export function StartDock({ plan, planLabel = TODAY_PICK_COPY.startPlan, onPlan, onEmpty, busy, bottom }: { plan: 'enabled' | 'disabled' | 'hidden'; /** (Ben, 7 Dec) `Start Upper B`. */ planLabel?: string; onPlan: () => void; onEmpty: () => void; busy: boolean; bottom: number }) {
  const theme = useTheme();
  const ax = useAx();
  return (
    <View style={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['2'], paddingBottom: bottom, backgroundColor: theme.colors['bg.canvas'] }}>
      {plan !== 'hidden' ? (
        <View style={{ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'stretch' : 'center', gap: theme.space['4'] }}>
          <View style={ax ? undefined : { flex: 1 }}>
            <PrimaryButton label={planLabel} busy={busy} disabled={plan === 'disabled'} onPress={onPlan} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={TODAY_PICK_COPY.startEmpty} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onEmpty} style={({ pressed }) => ({ minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : pressed ? 0.7 : 1 })}>
            <AppText variant="callout" color="text.secondary" accessible={false} style={CARD_TEXT.row}>
              {TODAY_PICK_COPY.startEmptyShort}
            </AppText>
          </Pressable>
        </View>
      ) : (
        <SecondaryButton label={TODAY_PICK_COPY.startEmpty} disabled={busy} onPress={onEmpty} />
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Your workout's options (D3), unchanged rows; the Options card wraps them on Your workout

function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      hitSlop={HIT}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 34,
        paddingHorizontal: theme.space['3'],
        justifyContent: 'center',
        borderRadius: theme.radius.pill,
        backgroundColor: selected ? theme.colors.accent : 'transparent',
        borderWidth: 1,
        borderColor: selected ? theme.colors.accent : theme.colors['border.divider'],
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <AppText variant="label" color={selected ? 'on.accent' : 'text.secondary'} style={{ fontSize: 15, lineHeight: 18 }}>
        {selected ? `● ${label}` : label}
      </AppText>
    </Pressable>
  );
}

function ControlRow({ label, sub, children }: { label: string; sub?: string | null; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'], minHeight: ROW_H, flexWrap: 'wrap' }}>
      <View>
        <AppText variant="callout" color="text.secondary" style={{ fontSize: 15 }}>
          {label}
        </AppText>
        {sub ? (
          <AppText variant="callout" color="text.tertiary" style={{ fontSize: 14, lineHeight: 18 }}>
            {sub}
          </AppText>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'], justifyContent: 'flex-end', flexShrink: 1 }}>{children}</View>
    </View>
  );
}

/**
 * `Abs` / `Supersets`: the whole 44 pt row is the switch (review S9: a `hitSlop` on a View around a Switch doesn't
 * enlarge the Switch's own touch area on iOS). VoiceOver reads one switch with its state; the Switch inside only shows it.
 */
function ToggleRow({ label, sub, value, onChange }: { label: string; sub?: string | null; value: boolean; onChange: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      accessibilityState={{ checked: value }}
      onPress={onChange}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'], minHeight: ROW_H, opacity: pressed ? 0.7 : 1 })}
    >
      <View>
        <AppText variant="callout" color="text.secondary" style={{ fontSize: 15 }}>
          {label}
        </AppText>
        {sub ? (
          <AppText variant="callout" color="text.tertiary" style={{ fontSize: 14, lineHeight: 18 }}>
            {sub}
          </AppText>
        ) : null}
      </View>
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
        <Switch value={value} accessible={false} />
      </View>
    </Pressable>
  );
}

/**
 * (D3, Ben 22–23 Oct) The controls that left Today's card, on Your workout opened from Today: `Main lift` (only with more
 * than one template), `Accessories` Focused | Varied, `Abs` and `Supersets`. The same 44 pt rows as the card had; each
 * tap is one change the service makes (with Undo), never computed here.
 */
export function TodayOptionRows({ options, onChange, onMix }: { options: TodayOptions; onChange: (c: TodayOptionChange) => void; /** (Ben, 23 Oct) Your workout's fifth row, `↻ Mix it up`; absent: not shown. */ onMix?: () => void }) {
  const theme = useTheme();
  return (
    <View>
      {options.mainLifts.length > 1 ? (
        <ControlRow label={TODAY_V2_COPY.mainLift}>
          {options.mainLifts.map((m) => (
            <Chip key={m.exerciseId} label={m.label} selected={m.selected} accessibilityLabel={`Main lift, ${m.label}`} onPress={() => { if (!m.selected) onChange({ kind: 'main_lift', exerciseId: m.exerciseId }); }} />
          ))}
        </ControlRow>
      ) : null}
      <ControlRow label={TODAY_V2_COPY.accessories}>
        <Chip label={TODAY_V2_COPY.focused} selected={options.accessories === 'focused'} accessibilityLabel={`Accessories, ${TODAY_V2_COPY.focused}`} onPress={() => { if (options.accessories !== 'focused') onChange({ kind: 'accessories', style: 'focused' }); }} />
        <Chip label={TODAY_V2_COPY.varied} selected={options.accessories === 'varied'} accessibilityLabel={`Accessories, ${TODAY_V2_COPY.varied}`} onPress={() => { if (options.accessories !== 'varied') onChange({ kind: 'accessories', style: 'varied' }); }} />
      </ControlRow>
      <ToggleRow label={TODAY_V2_COPY.abs} value={options.abs} onChange={() => { onChange({ kind: 'abs', on: !options.abs }); }} />
      <ToggleRow label={TODAY_V2_COPY.supersets} value={options.supersets} onChange={() => { onChange({ kind: 'supersets', on: !options.supersets }); }} />
      {onMix !== undefined ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Mix it up" onPress={onMix} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: ROW_H, opacity: pressed ? 0.7 : 1, gap: theme.space['2'] })}>
          <AppText variant="callout" style={{ fontSize: 15 }}>
            {TODAY_V2_COPY.mix}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}


// ---------------------------------------------------------------------------
// (Ben, 7 Dec; plan-home-actions §B) Plan rows: a quiet 52 pt row (icon, one line, verb, ✕), one shared sheet

const PLAN_ROW_ICON: Readonly<Record<PlanActionRowView['key'], { name: ComponentProps<typeof Icon>['name']; tone: 'status.warning' | 'accent' | 'text.secondary' }>> = {
  block_done: { name: 'flag.fill', tone: 'accent' },
  changes: { name: 'sparkles', tone: 'accent' },
  muscles: { name: 'exclamationmark.triangle.fill', tone: 'status.warning' },
  deload: { name: 'arrow.right', tone: 'status.warning' },
};

/** `Block done`: its own line above Up next (Ben, 7 Dec), opening the block review. */
export function BlockDoneRow({ row, onPress }: { row: PlanActionRowView; onPress: () => void }) {
  return <PlanActionLine row={row} onPress={onPress} onDismiss={null} />;
}

/**
 * (Dec, item 3 restyle) A condensed version of Library's `5 lifts up · 1 stalled` highlights, next to `Block done`:
 * the same `HighlightChip`s, opening Progress's This block. Nothing while neither is true (same invent-nothing
 * rule as the Library row).
 */
export function BlockHighlightLine({ parts, onPress }: { parts: PlanBlockLineParts | null; onPress: () => void }) {
  const theme = useTheme();
  if (parts === null) return null;
  const label = [parts.up > 0 ? `${String(parts.up)} up` : null, parts.stalled > 0 ? `${String(parts.stalled)} stuck` : null, (parts.down ?? 0) > 0 ? `${String(parts.down)} down` : null].filter((x): x is string => x !== null).join(' · ');
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], opacity: pressed ? 0.7 : 1 })}>
      {parts.up > 0 ? <HighlightChip tone="up" label={`${String(parts.up)} up`} /> : null}
      {parts.stalled > 0 ? <HighlightChip tone="stalled" label={`${String(parts.stalled)} stuck`} /> : null}
      {(parts.down ?? 0) > 0 ? <HighlightChip tone="low" label={`${String(parts.down)} down`} /> : null}
    </Pressable>
  );
}

/** The rows below Up next: no cap, no `N more`. */
export function PlanActionsList({ rows, onOpen, onDismiss }: { rows: readonly PlanActionRowView[]; onOpen: (row: PlanActionRowView) => void; onDismiss: (row: PlanActionRowView) => void }) {
  if (rows.length === 0) return null;
  return (
    <View accessibilityLabel={PLAN_ACTIONS_HEAD}>
      <View>
        {rows.map((r) => (
          <PlanActionLine
            key={r.key}
            row={r}
            onPress={() => {
              onOpen(r);
            }}
            onDismiss={() => {
              onDismiss(r);
            }}
          />
        ))}
      </View>
    </View>
  );
}

const PLAN_ACTIONS_HEAD = 'Plan';

function PlanActionLine({ row, onPress, onDismiss }: { row: PlanActionRowView; onPress: () => void; onDismiss: (() => void) | null }) {
  const theme = useTheme();
  const ax = useAx();
  const icon = PLAN_ROW_ICON[row.key];
  return (
    <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={row.accessibilityLabel}
        accessibilityActions={onDismiss === null ? [] : [{ name: 'dismiss', label: PLAN_ACTIONS_COPY.dismiss }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'dismiss') onDismiss?.();
        }}
        onPress={onPress}
        style={({ pressed }) => ({ flex: 1, minHeight: 52, flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', justifyContent: ax ? 'center' : undefined, gap: ax ? 0 : theme.space['3'], paddingVertical: ax ? theme.space['2'] : 0, opacity: pressed ? 0.7 : 1 })}
      >
        <View accessible={false} style={{ flex: ax ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
          <Icon name={icon.name} size={16} color={icon.tone} />
          <AppText variant="callout" numeric accessible={false} style={{ ...CARD_TEXT.row, flexShrink: 1 }}>
            {row.title}
          </AppText>
        </View>
        <AppText variant="callout" color="accent" accessible={false} style={{ ...CARD_TEXT.row, fontWeight: '600', paddingRight: onDismiss === null ? 0 : theme.space['1'] }}>
          {row.verb}
        </AppText>
      </Pressable>
      {onDismiss === null ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={`${PLAN_ACTIONS_COPY.dismiss} ${row.title}`} onPress={onDismiss} style={({ pressed }) => ({ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
          <Icon name="xmark" size={14} color="text.secondary" />
        </Pressable>
      )}
    </View>
  );
}

/**
 * The one sheet every plan row opens (A.7.1): grab handle (BottomCard), title 18/24, 16 pt rows (48 pt, 12 pt radius,
 * 1 pt border, label left, value right), a 48 pt primary then a 48 pt outlined Close. It only points at a screen that
 * carries Apply, Skip and Undo; nothing is written here.
 */
export function PlanActionSheet({ sheet, onPrimary, onClose }: { sheet: PlanActionSheetView | null; onPrimary: () => void; onClose: () => void }) {
  const theme = useTheme();
  return (
    <BottomCard
      visible={sheet !== null}
      onClose={onClose}
      footer={
        sheet === null ? null : (
          <View style={{ gap: theme.space['2'] }}>
            <SheetButton label={sheet.primary} filled onPress={onPrimary} />
            <SheetButton label={sheet.secondary} filled={false} onPress={onClose} />
          </View>
        )
      }
    >
      {sheet === null ? null : (
        <View style={{ gap: theme.space['2'] }}>
          <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24, fontWeight: '600' }}>
            {sheet.title}
          </AppText>
          {sheet.rows.map((r, i) => (
            <View key={`${String(i)}:${r.label}`} accessible accessibilityLabel={r.value === '' ? r.label : `${r.label}, ${r.value}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['3'], paddingHorizontal: theme.space['3'], paddingVertical: theme.space['2'], borderRadius: 12, borderWidth: 1, borderColor: theme.colors['border.divider'] }}>
              <AppText variant="callout" accessible={false} style={{ ...CARD_TEXT.row, flexShrink: 1 }}>
                {r.label}
              </AppText>
              {r.value === '' ? null : (
                <AppText variant="callout" color="text.secondary" numeric accessible={false} style={{ ...CARD_TEXT.row, flexShrink: 1, textAlign: 'right' }}>
                  {r.value}
                </AppText>
              )}
            </View>
          ))}
        </View>
      )}
    </BottomCard>
  );
}

/** 48 pt, 16 pt semibold, full width: filled accent (primary) or outlined accent (secondary), as the page rows' size. */
function SheetButton({ label, filled, onPress }: { label: string; filled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.pill, ...(filled ? { backgroundColor: theme.colors.accent } : { borderWidth: 1, borderColor: theme.colors.accent }), opacity: pressed ? 0.7 : 1 })}>
      <AppText variant="callout" color={filled ? 'on.accent' : 'accent'} accessible={false} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600' }}>
        {label}
      </AppText>
    </Pressable>
  );
}
