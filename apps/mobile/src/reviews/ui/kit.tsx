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

export function Pill({ label, spoken, onPress, disabled = false, quiet = false, outline = false }: { label: string; spoken?: string; onPress: () => void; disabled?: boolean; /** A plain ring: one of several in a list. */ outline?: boolean; /** On `bg.raised` (a reply). */ quiet?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: theme.target.min.height, paddingHorizontal: quiet ? 16 : 20, paddingVertical: theme.space['2'], borderRadius: 999, justifyContent: 'center', backgroundColor: outline ? 'transparent' : theme.colors[quiet ? 'bg.raised' : 'accent'], borderWidth: outline ? 1 : 0, borderColor: theme.colors['border.control'], opacity: pressed || disabled ? 0.6 : 1 })}
    >
      <AppText variant="callout" color={quiet || outline ? 'text.primary' : 'on.accent'} style={{ fontWeight: quiet ? '400' : '600' }}>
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

/** One suggested change: what it is and where it lands, then `Skip` and `Apply` beside it. Nothing happens before Apply (rule 2). */
export function ChangeAsk({ change: c, title = true, applyLabel = 'Apply', busy, message, onApply, onSkip, onUndo }: { change: SuggestedChange; /** False: the section's heading says it. */ title?: boolean; applyLabel?: string; busy: boolean; message: string | null; onApply: () => void; onSkip: () => void; onUndo: () => void }) {
  const theme = useTheme();
  const ax = useAx();
  const [why, setWhy] = useState(false);
  const open = c.status === 'open' && (c.canApply || applyLabel !== 'Apply');
  const tap = (run: () => void) => () => {
    haptic('step');
    run();
  };
  return (
    <View style={{ gap: theme.space['1'] }}>
      <View style={{ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', columnGap: theme.space['3'] }}>
        <View style={ax ? null : { flex: 1 }}>
          {title ? <AppText variant="callout">{c.title}</AppText> : null}
          {c.why === '' ? null : (
            <AppText variant="callout" color="text.secondary" numeric style={SMALL}>
              {c.why}
            </AppText>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 18 }}>
          {c.evidence.length > 0 ? <TextTap label="Why?" spoken={`Why? ${c.title}`} color="text.secondary" onPress={() => { setWhy((w) => !w); }} /> : null}
          {open ? (
            <>
              <TextTap label="Skip" spoken={`Skip: ${c.title}`} color="text.secondary" onPress={tap(onSkip)} />
              <Pill label={applyLabel} spoken={`${applyLabel}: ${c.title}`} outline disabled={busy} onPress={tap(onApply)} />
            </>
          ) : (
            <>
              <AppText variant="callout" color={c.status === 'applied' ? 'status.done' : 'text.secondary'} accessibilityLiveRegion="polite">
                {c.status === 'open' ? ANSWERED.stale : ANSWERED[c.status]}
              </AppText>
              {c.canUndo ? <TextTap label="Undo" spoken={`Undo: ${c.title}`} onPress={tap(onUndo)} /> : null}
            </>
          )}
        </View>
      </View>
      {why
        ? c.evidence.map((l) => (
            <AppText key={l} variant="callout" color="text.secondary" numeric style={SMALL}>
              {l}
            </AppText>
          ))
        : null}
      {message !== null ? (
        <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite" style={SMALL}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

/** `Couldn’t review`, `Why?`, `Try again`: one line. */
export function ReviewStatus({ text, reason, retryLabel, onRetry }: { text: string | null; reason: string | null; retryLabel: string | null; onRetry: () => void }) {
  const [why, setWhy] = useState(false);
  if (text === null && retryLabel === null) return null;
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18 }}>
        {text === null ? null : (
          <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
            {text}
          </AppText>
        )}
        {reason === null ? null : <TextTap label="Why?" color="text.secondary" onPress={() => { setWhy((w) => !w); }} />}
        {retryLabel === null ? null : <TextTap label={retryLabel} strong onPress={onRetry} />}
      </View>
      {why && reason !== null ? (
        <AppText variant="callout" color="text.secondary" style={SMALL}>
          {reason}
        </AppText>
      ) : null}
    </View>
  );
}

/** Front and back, `width` pt together: the one body graphic, small. Decorative; the words beside it say it. */
export function SmallBodies({ muscles, gender, width = 84 }: { muscles: readonly MapMuscle[]; gender: 'male' | 'female' | undefined; width?: number }) {
  const one = Math.floor((width - 4) / 2);
  const size = { width: one, height: Math.round(one * (FIGURE.height / FIGURE.width)) };
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 4 }}>
      <BodyMap muscles={muscles} side="front" gender={gender} onSelect={() => undefined} size={size} interactive={false} />
      <BodyMap muscles={muscles} side="back" gender={gender} onSelect={() => undefined} size={size} interactive={false} />
    </View>
  );
}
export const mapOf = (muscles: readonly MuscleWeek[]): MapMuscle[] => muscles.map((m) => ({ group: m.group, step: m.status === null ? 'none' : STEP[m.status], sets: m.perWeek, range: m.range, accessibilityLabel: spokenMuscle(m), word: null }));

export interface DoneWeek {
  monday: string;
  done: number;
  planned: number | null;
}
/** Sessions done (filled) of planned (a ring). One week: up to three a row; more: a row a week. Decorative. */
export function SessionDots({ weeks }: { weeks: readonly DoneWeek[] }) {
  const theme = useTheme();
  const one = weeks.length === 1;
  const size = one ? 14 : 8;
  const dot = (on: boolean, k: number) => <View key={k} style={{ width: size, height: size, borderRadius: size / 2, ...(on ? { backgroundColor: theme.colors['status.done'] } : { borderWidth: one ? 2 : 1.5, borderColor: theme.colors['border.control'] }) }} />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ gap: one ? 0 : 5, alignItems: one ? 'flex-end' : 'flex-start' }}>
      {weeks.map((w) => (
        <View key={w.monday} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: one ? 6 : 5, ...(one ? { maxWidth: 3 * size + 12 } : { minHeight: size }) }}>
          {Array.from({ length: Math.min(14, Math.max(w.done, w.planned ?? 0)) }, (_, i) => dot(i < w.done, i))}
        </View>
      ))}
    </View>
  );
}

/** Small bars side by side, 84 x 56: the last is today's. Decorative. */
export function SmallBars({ values, color, quiet = true }: { values: readonly number[]; color: ColorToken; /** All but the last are grey (an earlier workout's). */ quiet?: boolean }) {
  const theme = useTheme();
  const max = Math.max(1, ...values);
  const width = Math.min(22, Math.floor((84 - (values.length - 1) * 6) / Math.max(1, values.length)));
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: 56, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: values.length > 2 ? 6 : 10 }}>
      {values.map((v, i) => (
        <View key={String(i)} style={{ width, height: Math.max(4, Math.round((v / max) * 48)), borderRadius: 3, backgroundColor: theme.colors[quiet && i < values.length - 1 ? 'border.control' : color] }} />
      ))}
    </View>
  );
}
const SMALL = { fontSize: 14, lineHeight: 19 } as const;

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
  const map = mapOf(muscles);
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
