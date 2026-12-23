import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { LIFT_VERDICT_WORD, type CompareChange, type LiftCompare, type LiftVerdict } from '@fizz/domain';

import { haptic } from '../device/haptics';
import { useTheme, type ColorToken } from '../theme';
import { AppText, Icon } from '../ui';
import { useAx } from './components';

/**
 * (Ben, 22 Dec; build-22dec S4; prototype progress-overview-21dec) Progress against the period before: the lifts list, the
 * Training review's row, the `Compare` row every tab has, and the names under a chart with both periods on it. Lays out
 * `services.progressCompare`; computes nothing.
 */
export const CHANGE_COLOR: Readonly<Record<CompareChange['tone'], ColorToken>> = { up: 'status.done', down: 'status.danger', flat: 'text.secondary' };

const VERDICT_COLOR: Readonly<Record<Exclude<LiftVerdict, 'too_few'>, ColorToken>> = { up: 'status.done', flat: 'status.warning', stuck: 'status.warning', down: 'status.danger' };

/** A lift's colour is the one rule's (`liftVerdict`), never a gain's beside a worse number or a fall's beside a better one. */
export function liftTone(l: LiftCompare): ColorToken {
  if (l.stuck) return 'status.warning';
  if (l.change === null) return 'text.secondary';
  if (l.verdict === 'too_few') return l.change.tone === 'up' ? 'status.done' : l.change.tone === 'flat' ? 'status.warning' : 'text.primary';
  // (Ben, build 789: a flat red line) Under the last period's best but level or rising in this one isn't a fall.
  if ((l.verdict === 'up' && l.change.tone === 'down') || (l.verdict === 'down' && l.change.tone === 'up')) return 'text.primary';
  return VERDICT_COLOR[l.verdict];
}

/** `Compare   November`: a tap shows or hides the period before. `null`: nothing logged in it. */
export function CompareRow({ on, name, onToggle }: { on: boolean; name: string | null; onToggle: () => void }) {
  const theme = useTheme();
  const value = name === null ? 'No data' : on ? name : 'None';
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on && name !== null, disabled: name === null }}
      accessibilityLabel={`Compare, ${value}`}
      disabled={name === null}
      onPress={() => {
        haptic('step');
        onToggle();
      }}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'], opacity: pressed ? 0.6 : 1 })}
    >
      <AppText variant="callout">Compare</AppText>
      <AppText variant="callout" color="text.secondary">
        {value}
      </AppText>
    </Pressable>
  );
}

/** Under a chart: `December` and, dotted as its line is, `November`. */
export function PeriodLegend({ now, previous }: { now: string; previous: string | null }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.space['3'] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText variant="callout" color="text.secondary" maxFontSizeMultiplier={1.6} style={{ fontSize: 14, lineHeight: 20 }}>
        {cap(now)}
      </AppText>
      {previous === null ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ flexDirection: 'row', gap: 3 }}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ width: 2, height: 2, backgroundColor: theme.colors['text.secondary'] }} />
            ))}
          </View>
          <AppText variant="callout" color="text.secondary" maxFontSizeMultiplier={1.6} style={{ fontSize: 14, lineHeight: 20 }}>
            {cap(previous)}
          </AppText>
        </View>
      )}
    </View>
  );
}
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** (22 Dec, coach-review §4) One lift, one line: its name, best weight and change. A tap opens the lift. */
export function LiftLine({ name, best, change, color, words, onOpen }: { name: string; best: string; change: string | null; color: ColorToken; words: string; onOpen: () => void }) {
  const theme = useTheme();
  const ax = useAx();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={words} onPress={onOpen} style={({ pressed }) => ({ minHeight: 46, paddingVertical: 10, flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', columnGap: theme.space['3'], borderBottomWidth: theme.dividerWidth, borderBottomColor: theme.colors['border.divider'], opacity: pressed ? 0.6 : 1 })}>
      <AppText variant="callout" style={{ fontWeight: '600', ...(ax ? {} : { flex: 1 }) }}>
        {name}
      </AppText>
      <AppText variant="callout" color="text.secondary" numeric>
        {best}
      </AppText>
      <AppText variant="callout" numeric style={{ color: theme.colors[color], ...(ax ? {} : { minWidth: 62, textAlign: 'right' as const }) }}>
        {change ?? '–'}
      </AppText>
    </Pressable>
  );
}

/** A tracked lift over a calendar period, against the one before. */
export function LiftCompareRow({ lift: l, onOpen }: { lift: LiftCompare; onOpen: () => void }) {
  const best = l.best === null ? 'Not done' : `${String(l.best)}\u00a0${l.unit}${l.estimate ? ' est.' : ''}`;
  return <LiftLine name={l.name} best={best} change={l.stuck ? LIFT_VERDICT_WORD.stuck : (l.change?.text ?? null)} color={liftTone(l)} words={`${l.name}. ${l.stuck ? `Best ${best}, stuck` : l.change === null ? best : `Best ${best}, ${spokenChange(l.change)}`}`} onOpen={onOpen} />;
}

export function spokenChange(c: CompareChange): string {
  return c.tone === 'flat' ? 'no change' : c.text.replace('+', 'up ').replace('−', 'down ').replace(/\u00a0/g, ' ');
}

/** The top of an opened lift: `102 kg est. max`, then `Best +3 kg on November, +2 kg before`. */
export function LiftHead({ lift: l, names, compare }: { lift: LiftCompare; names: { now: string; previous: string }; compare: boolean }) {
  const theme = useTheme();
  if (l.best === null) return null;
  const c = l.change;
  return (
    <View accessible accessibilityLabel={`Best ${String(l.best)} ${l.unit}${l.estimate ? ', estimated max' : ''}. ${l.stuck ? 'Stuck. ' : ''}${c === null ? '' : `Best ${spokenChange(c)} on ${names.previous}`}${compare && l.previousChange !== null ? `. The period before, best ${spokenChange(l.previousChange)}` : ''}`} style={{ gap: 2 }}>
      <AppText variant="callout" color="text.secondary" numeric>
        <AppText variant="title2" numeric style={{ fontWeight: '500' }}>
          {String(l.best)}
        </AppText>
        {` ${l.unit}${l.estimate ? ' est. max' : ' best'}`}
      </AppText>
      {l.stuck ? (
        <AppText variant="callout" color="status.warning">
          {LIFT_VERDICT_WORD.stuck}
        </AppText>
      ) : null}
      {c === null ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
          {c.tone === 'flat' || (c.tone === 'up' && l.verdict === 'down') ? null : <Icon name={c.value > 0 ? 'arrow.up' : 'arrow.down'} size={14} color={liftTone(l)} />}
          <AppText variant="callout" numeric color="text.secondary" style={{ flex: 1 }}>
            <AppText variant="callout" numeric color={c.tone === 'flat' ? 'text.secondary' : liftTone(l)}>
              {c.tone === 'flat' ? `Best same as ${names.previous}` : `Best ${c.text} on ${names.previous}`}
            </AppText>
            {compare && l.previousChange !== null ? `, ${l.previousChange.tone === 'flat' ? 'flat' : l.previousChange.text} before` : ''}
          </AppText>
        </View>
      )}
    </View>
  );
}

/** `Compare` for one screen: on until he turns it off. */
export function useCompare(initial = true): { on: boolean; toggle: () => void } {
  const [on, setOn] = useState(initial);
  return {
    on,
    toggle: () => {
      setOn((x) => !x);
    },
  };
}

/** Text tabs: `underline`, with a hairline under the row (Lifts, Training, Body); else the weight alone (Block, Overall). */
export function PageTabs<K extends string>({ options, selected, onSelect, label, underline = false }: { options: readonly { key: K; label: string }[]; selected: K; onSelect: (k: K) => void; label: string; underline?: boolean }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, borderBottomWidth: underline ? theme.dividerWidth : 0, borderBottomColor: theme.colors['border.divider'] }}>
      {options.map((o, i) => {
        const on = o.key === selected;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${o.label}, ${String(i + 1)} of ${String(options.length)}`}
            hitSlop={{ left: 8, right: 8 }}
            onPress={() => {
              if (on) return;
              haptic('step');
              onSelect(o.key);
            }}
            style={{ minHeight: theme.target.min.height, justifyContent: 'center', borderBottomWidth: underline ? 2 : 0, borderBottomColor: on ? theme.colors.accent : 'transparent' }}
          >
            <AppText variant="callout" color={on ? 'text.primary' : 'text.secondary'} style={{ fontWeight: on ? '600' : '400' }}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
