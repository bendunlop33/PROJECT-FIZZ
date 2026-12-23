import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { LOW_CORAL, type FillStep, type MapMuscle } from '@fizz/domain';
import type { ReviewAnswer } from '@fizz/schemas';

import { haptic } from '../../device/haptics';
import { useTheme, type ColorToken } from '../../theme';
import { AppText } from '../../ui';
import { useAx } from '../../progress/components';
import { BodyMap } from '../insight/BodyMap';
import { loadShapesCanvas } from './load-shapes';
import type { Shapes } from './review-chart-layout';

/** (build-22dec S3, S4) The pieces the after-workout review, the Training review and Progress share: flush on the canvas, a hairline between sections. */

export function ReviewSection({ title, aside, first = false, children }: { title: string | null; /** Quiet, beside the title (`built-in`). */ aside?: string | null; first?: boolean; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ borderTopWidth: first ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: first ? 0 : 20, gap: theme.space['3'] }}>
      {title === null ? null : (
        <AppText variant="callout" accessibilityRole="header" style={{ fontWeight: '600' }}>
          {title}
          {aside == null ? null : <AppText variant="callout" color="text.secondary" style={{ fontWeight: '400' }}>{`  ${aside}`}</AppText>}
        </AppText>
      )}
      {children}
    </View>
  );
}

/** Beside a headline code wrote, as Next time marks its rows: never read as the coach's. */
export function BuiltIn() {
  return <AppText variant="callout" color="text.secondary" style={{ fontWeight: '400' }}>{'  built-in'}</AppText>;
}

/** A plain text control, 44 pt tall. */
export function TextTap({ label, spoken, onPress, color = 'text.primary', strong = false }: { label: string; spoken?: string; onPress: () => void; color?: ColorToken; strong?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken ?? label} onPress={onPress} hitSlop={{ left: 6, right: 6 }} style={({ pressed }) => ({ minHeight: theme.target.min.height, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <AppText variant="callout" color={color} style={{ fontWeight: strong ? '600' : '400' }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Pill({ label, spoken, onPress, disabled = false, quiet = false }: { label: string; spoken?: string; onPress: () => void; disabled?: boolean; /** On `bg.raised` (a reply). */ quiet?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: theme.target.min.height, paddingHorizontal: quiet ? 16 : 20, paddingVertical: theme.space['2'], borderRadius: 999, justifyContent: 'center', backgroundColor: theme.colors[quiet ? 'bg.raised' : 'accent'], opacity: pressed || disabled ? 0.6 : 1 })}
    >
      <AppText variant="callout" color={quiet ? 'text.primary' : 'on.accent'} style={{ fontWeight: quiet ? '400' : '600' }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const ANSWERED: Readonly<Record<Exclude<ReviewAnswer, 'open'>, string>> = { applied: 'Applied', skipped: 'Skipped', undone: 'Undone', stale: 'Out of date' };

export interface SuggestedChange {
  title: string;
  why: string;
  evidence: readonly string[];
  status: ReviewAnswer;
  canApply: boolean;
  canUndo: boolean;
}

/** One suggested change: nothing happens before Apply (rule 2). `Why?` shows the figures behind it. */
export function ChangeAsk({ change: c, title = true, applyLabel = 'Apply', busy, message, onApply, onSkip, onUndo }: { change: SuggestedChange; /** False: the section's heading says it. */ title?: boolean; applyLabel?: string; busy: boolean; message: string | null; onApply: () => void; onSkip: () => void; onUndo: () => void }) {
  const theme = useTheme();
  const [why, setWhy] = useState(false);
  const open = c.status === 'open' && (c.canApply || applyLabel !== 'Apply');
  const tap = (run: () => void) => () => {
    haptic('step');
    run();
  };
  return (
    <View style={{ gap: theme.space['1'] }}>
      {title ? (
        <AppText variant="callout" style={{ fontWeight: '600' }}>
          {c.title}
        </AppText>
      ) : null}
      {c.why === '' ? null : (
        <AppText variant="callout" color="text.secondary" numeric>
          {c.why}
        </AppText>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20, marginTop: theme.space['2'] }}>
        {open ? (
          <>
            <Pill label={applyLabel} spoken={`${applyLabel}: ${c.title}`} disabled={busy} onPress={tap(onApply)} />
            <TextTap label="Skip" spoken={`Skip: ${c.title}`} color="text.secondary" onPress={tap(onSkip)} />
          </>
        ) : (
          <>
            <AppText variant="callout" color={c.status === 'applied' ? 'status.done' : 'text.secondary'} accessibilityLiveRegion="polite">
              {c.status === 'open' ? ANSWERED.stale : ANSWERED[c.status]}
            </AppText>
            {c.canUndo ? <TextTap label="Undo" spoken={`Undo: ${c.title}`} onPress={tap(onUndo)} /> : null}
          </>
        )}
        <View style={{ flex: 1 }} />
        {c.evidence.length > 0 ? (
          <TextTap
            label="Why?"
            spoken={`Why? ${c.title}`}
            color="text.secondary"
            onPress={() => {
              setWhy((w) => !w);
            }}
          />
        ) : null}
      </View>
      {why
        ? c.evidence.map((l) => (
            <AppText key={l} variant="callout" color="text.secondary" numeric>
              {l}
            </AppText>
          ))
        : null}
      {message !== null ? (
        <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

/** Skia's drawing of `shapes`, or its points as plain views when Skia can't load. */
export function ShapesView({ shapes, color }: { shapes: Shapes; color: ColorToken }) {
  const theme = useTheme();
  const canvas = loadShapesCanvas();
  if (canvas.ok) {
    const Canvas = canvas.value;
    return <Canvas shapes={shapes} main={theme.colors[color]} faint={theme.colors['text.secondary']} rule={theme.colors['border.divider']} surface={theme.colors['bg.canvas']} />;
  }
  return (
    <View style={{ width: shapes.width, height: shapes.height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {(shapes.lines.find((l) => l.tone === 'main')?.pts ?? shapes.dots).map((p, i) => (
        <View key={String(i)} style={{ position: 'absolute', left: p.x - 2.5, top: p.y - 2.5, width: 5, height: 5, borderRadius: 3, backgroundColor: theme.colors[color] }} />
      ))}
    </View>
  );
}

export interface MuscleWeek {
  group: MapMuscle['group'];
  perWeek: number;
  range: { min: number; max: number } | null;
  status: 'below' | 'in' | 'above' | null;
}
const STEP: Readonly<Record<'below' | 'in' | 'above', FillStep>> = { below: 'below', in: 'mid', above: 'over' };
const FIGURE = { width: 88, height: 189 } as const;

const n = (v: number): string => String(v);

/** Front and back, green in range and red under it, with the low muscles' figures beside them; the rest are one tap away. */
export function MuscleSets({ muscles, gender }: { muscles: readonly MuscleWeek[]; gender: 'male' | 'female' | undefined }) {
  const theme = useTheme();
  const ax = useAx();
  const [all, setAll] = useState(false);
  const map = muscles.map((m): MapMuscle => ({ group: m.group, step: m.status === null ? 'none' : STEP[m.status], sets: m.perWeek, range: m.range, accessibilityLabel: spokenMuscle(m), word: null }));
  const low = muscles.filter((m) => m.status === 'below');
  const over = muscles.filter((m) => m.status === 'above');
  const shown = all ? muscles : low.slice(0, 4);
  const legend = (color: string, label: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: color }} />
      <AppText variant="callout" color="text.secondary">
        {label}
      </AppText>
    </View>
  );
  return (
    <View style={{ flexDirection: ax ? 'column' : 'row', gap: 10, alignItems: ax ? 'flex-start' : 'center' }}>
      <View style={{ flexDirection: 'row', gap: 10 }} accessible accessibilityRole="image" accessibilityLabel={`Sets a week. ${muscles.map(spokenMuscle).join('. ')}`}>
        <BodyMap muscles={map} side="front" gender={gender} onSelect={() => undefined} size={FIGURE} interactive={false} />
        <BodyMap muscles={map} side="back" gender={gender} onSelect={() => undefined} size={FIGURE} interactive={false} />
      </View>
      <View style={{ ...(ax ? { alignSelf: 'stretch' as const } : { flex: 1, paddingLeft: theme.space['2'] }), gap: 14 }}>
        {shown.map((m) => (
          <View key={m.group} accessible accessibilityLabel={spokenMuscle(m)} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.space['2'] }}>
              <AppText variant="callout">{m.group}</AppText>
              <AppText variant="callout" color="text.secondary" numeric>
                {m.range === null ? n(m.perWeek) : `${n(m.perWeek)} of ${n(m.range.min)}`}
              </AppText>
            </View>
            {m.range === null ? null : (
              <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.colors['border.divider'] }}>
                <View style={{ height: 3, borderRadius: 2, width: `${Math.min(100, Math.round((m.perWeek / Math.max(1, m.range.min)) * 100))}%`, backgroundColor: m.status === 'below' ? LOW_CORAL : theme.colors['status.done'] }} />
              </View>
            )}
          </View>
        ))}
        {muscles.some((m) => m.status === 'in') ? legend(theme.colors['status.done'], 'In range') : null}
        {over.length > 0 ? legend('#A99BC9', 'Over') : null}
        {muscles.length > shown.length || all ? (
          <TextTap
            label={all ? 'Show less' : 'All muscles'}
            color="text.secondary"
            onPress={() => {
              setAll((a) => !a);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

function spokenMuscle(m: MuscleWeek): string {
  const range = m.range === null ? '' : m.status === 'below' ? `, below ${n(m.range.min)} to ${n(m.range.max)}` : m.status === 'above' ? `, over ${n(m.range.min)} to ${n(m.range.max)}` : `, in range`;
  return `${m.group}, ${n(m.perWeek)} ${m.perWeek === 1 ? 'set' : 'sets'} a week${range}`;
}
