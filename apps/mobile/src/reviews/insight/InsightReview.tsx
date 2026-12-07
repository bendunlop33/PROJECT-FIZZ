import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import type { Finding, FindingTone, InsightMuscle, MapMuscle, NumbersView, ReviewInsightView } from '@fizz/domain';

import { useTheme } from '../../theme';
import { AppText, BottomCard, Icon } from '../../ui';
import { BodyMap, BodyMapLegend } from './BodyMap';

/**
 * (Ben, 7 Dec; progress-visuals-7dec §3) The insight-first layout both reviews share: verdict, at most three findings
 * (each opens an evidence sheet), the changes slot, one body map, and `All the numbers` collapsed. It lays out
 * `ReviewInsightView` and computes nothing; the changes slot is the caller's (proposals with Apply / Skip / Undo).
 */

const TONE: Readonly<Record<FindingTone, { bg: string; fg: string; icon: 'arrow.right' | 'arrow.down' | 'arrow.up' | 'star.fill' }>> = {
  stalled: { bg: '#3A2E14', fg: '#E0A93B', icon: 'arrow.right' },
  low: { bg: '#3A1F1D', fg: '#E8857E', icon: 'arrow.down' },
  up: { bg: '#16301F', fg: '#6FCB93', icon: 'arrow.up' },
  record: { bg: '#16301F', fg: '#6FCB93', icon: 'star.fill' },
  over: { bg: '#2A2533', fg: '#A99BC9', icon: 'arrow.up' },
};

export function FindingIcon({ tone, size = 32 }: { tone: FindingTone; size?: number }) {
  const t = TONE[tone];
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <SymbolGlyph name={t.icon} colour={t.fg} size={Math.round(size * 0.6)} />
    </View>
  );
}

function SymbolGlyph({ name, colour, size }: { name: string; colour: string; size: number }) {
  // The shared Icon takes theme tokens; these tints are the spec's fixed status hexes, so the glyph is a text arrow.
  const glyph = name === 'arrow.right' ? '→' : name === 'arrow.down' ? '↓' : name === 'arrow.up' ? '↑' : '★';
  return (
    <AppText variant="callout" accessible={false} style={{ color: colour, fontSize: size, lineHeight: size + 2, fontWeight: '700' }}>
      {glyph}
    </AppText>
  );
}

export function InsightReview({
  insight,
  heading,
  dates,
  onFinding,
  onMuscle,
  changes,
  after,
  numbersExtra,
  gender,
}: {
  insight: ReviewInsightView;
  heading: ReactNode;
  /** `6 weeks · 12 Oct – 22 Nov` or `Week of 30 Nov`. */
  dates: string;
  onFinding: (f: Finding) => void;
  onMuscle: (group: MapMuscle['group']) => void;
  /** Next block / Next week rows. */
  changes: ReactNode;
  /** Below the changes: `Start next block`. */
  after?: ReactNode;
  /** Inside `All the numbers` (the block's `How did it feel?`). */
  numbersExtra?: ReactNode;
  gender: 'male' | 'female' | undefined;
}) {
  const theme = useTheme();
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: theme.space['4'] }}>
      <View style={{ gap: 2 }}>
        {heading}
        <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 16, lineHeight: 21 }}>
          {[dates, insight.sub].filter((x): x is string => x !== null && x !== '').join(' · ')}
        </AppText>
      </View>
      <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 20, lineHeight: 26, fontWeight: '600' }}>
        {insight.verdict}
      </AppText>

      {insight.empty ? null : (
        <>
          <View style={{ backgroundColor: theme.colors['bg.surface'], borderRadius: theme.radius.lg, overflow: 'hidden' }}>
            {insight.nothingStood ? (
              <View style={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: theme.space['4'] }}>
                <AppText variant="body" color="text.secondary">
                  Nothing stood out
                </AppText>
              </View>
            ) : (
              insight.findings.map((f, i) => (
                <Pressable
                  key={`${f.kind}:${f.name}`}
                  accessibilityRole="button"
                  accessibilityLabel={f.accessibilityLabel}
                  onPress={() => {
                    onFinding(f);
                  }}
                  style={({ pressed }) => ({ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], paddingHorizontal: theme.space['4'], paddingVertical: theme.space['2'], borderTopWidth: i === 0 ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'], opacity: pressed ? 0.7 : 1 })}
                >
                  <FindingIcon tone={f.tone} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="body" numberOfLines={1} accessible={false} style={{ fontSize: 17, fontWeight: '700' }}>
                      {f.name}
                    </AppText>
                    <AppText variant="callout" color="text.secondary" numeric accessible={false} style={{ fontSize: 16, lineHeight: 21 }}>
                      {f.fact}
                    </AppText>
                  </View>
                  <Icon name="chevron.right" size={14} color="text.tertiary" />
                </Pressable>
              ))
            )}
          </View>

          {changes}
          {after}

          <View style={{ gap: theme.space['3'] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
              <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24, fontWeight: '600' }}>
                Trained
              </AppText>
              <View style={{ flexDirection: 'row', borderRadius: 10, borderWidth: 1, borderColor: theme.colors['border.control'], overflow: 'hidden' }}>
                {(['front', 'back'] as const).map((s) => (
                  <Pressable key={s} accessibilityRole="button" accessibilityState={{ selected: side === s }} accessibilityLabel={s === 'front' ? 'Front' : 'Back'} onPress={() => { setSide(s); }} style={{ minHeight: 40, minWidth: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: side === s ? theme.colors.accent : 'transparent' }}>
                    <AppText variant="callout" color={side === s ? 'on.accent' : 'text.primary'} accessible={false} style={{ fontSize: 16, fontWeight: '600' }}>
                      {s === 'front' ? 'Front' : 'Back'}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            </View>
            <BodyMap muscles={insight.map} side={side} gender={gender} onSelect={onMuscle} />
            <BodyMapLegend />
          </View>

          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { setOpen(!open); }} style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.space['4'], borderRadius: theme.radius.lg, backgroundColor: theme.colors['bg.surface'], opacity: pressed ? 0.7 : 1 })}>
            <AppText variant="body" accessible={false} style={{ fontWeight: '600' }}>
              All the numbers
            </AppText>
            <Icon name={open ? 'chevron.up' : 'chevron.down'} size={14} color="text.secondary" />
          </Pressable>
          {open ? (
            <>
              <AllTheNumbers numbers={insight.numbers} mode={insight.mode} />
              {numbersExtra}
            </>
          ) : null}
        </>
      )}
    </View>
  );
}

const NUM = { fontSize: 16, lineHeight: 21 } as const;
const HEAD = { fontSize: 15, lineHeight: 20 } as const;

function AllTheNumbers({ numbers, mode }: { numbers: NumbersView; mode: 'block' | 'week' }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['4'] }}>
      {numbers.lifts.length > 0 ? (
        <View style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <AppText variant="callout" color="text.secondary" accessibilityRole="header" style={NUM}>
              Lifts
            </AppText>
            <AppText variant="callout" color="text.secondary" style={NUM}>
              top set
            </AppText>
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 6 }}>
            <AppText variant="callout" color="text.tertiary" style={{ ...HEAD, flex: 1 }}>
              Lift
            </AppText>
            <AppText variant="callout" color="text.tertiary" style={{ ...HEAD, width: 64, textAlign: 'right' }}>
              {mode === 'week' ? 'Last' : 'Previous'}
            </AppText>
            <AppText variant="callout" color="text.tertiary" style={{ ...HEAD, width: 64, textAlign: 'right' }}>
              Now
            </AppText>
            <AppText variant="callout" color="text.tertiary" style={{ ...HEAD, width: 60, textAlign: 'right' }}>
              Change
            </AppText>
          </View>
          {numbers.lifts.map((l) => (
            <View key={l.name} accessible accessibilityLabel={`${l.name}, ${l.previous} to ${l.now}, ${l.change}`} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppText variant="body" accessible={false} style={{ ...NUM, flex: 1 }}>
                {l.name}
              </AppText>
              <AppText variant="body" color="text.secondary" numeric accessible={false} style={{ ...NUM, width: 64, textAlign: 'right' }}>
                {l.previous}
              </AppText>
              <AppText variant="body" numeric accessible={false} style={{ ...NUM, width: 64, textAlign: 'right' }}>
                {l.now}
              </AppText>
              <AppText variant="body" color={l.gain ? 'status.done' : 'text.secondary'} numeric accessible={false} style={{ ...NUM, width: 60, textAlign: 'right', ...(l.down ? { color: '#E8857E' } : {}) }}>
                {l.change}
              </AppText>
            </View>
          ))}
          <AppText variant="callout" color="text.secondary" style={NUM}>
            Change is est. 1RM (reps for BW).
          </AppText>
        </View>
      ) : null}
      {numbers.groups.length > 0 ? (
        <View style={{ gap: 2 }}>
          <AppText variant="callout" color="text.secondary" accessibilityRole="header" style={NUM}>
            {mode === 'week' ? 'Sets this week' : 'Sets a week, avg'}
          </AppText>
          {numbers.groups.map((g) => (
            <View key={g.heading}>
              <View style={{ borderBottomWidth: theme.dividerWidth, borderBottomColor: theme.colors['border.divider'], paddingTop: theme.space['2'] }}>
                <AppText variant="callout" color="text.tertiary" style={{ ...HEAD, fontWeight: '600' }}>
                  {g.heading}
                </AppText>
              </View>
              {g.rows.map((r) => (
                <View key={r.group} accessible accessibilityLabel={r.accessibilityLabel} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <AppText variant="body" accessible={false} style={{ ...NUM, flex: 1 }}>
                    {r.group}
                  </AppText>
                  <AppText variant="body" numeric accessible={false} style={{ ...NUM, width: 56, textAlign: 'right', fontWeight: '700' }}>
                    {r.sets}
                  </AppText>
                  <AppText variant="body" color="text.tertiary" numeric accessible={false} style={{ ...NUM, width: 64, textAlign: 'right' }}>
                    {r.target}
                  </AppText>
                  <View style={{ width: 28, alignItems: 'center' }}>{r.word === null ? null : <FindingIcon tone={r.word === 'low' ? 'low' : 'over'} size={24} />}</View>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** One proposed change: the change, the finding it answers, Skip and Apply; then Applied or Skipped with Undo; stale is refused. */
export type ChangeState = 'open' | 'applied' | 'skipped' | 'stale';

export function ChangeRowCard({ text, answers, state, busy, onApply, onSkip, onUndo, onRefresh }: { text: string; answers: string; state: ChangeState; busy: boolean; onApply: () => void; onSkip: () => void; onUndo?: (() => void) | undefined; onRefresh?: (() => void) | undefined }) {
  const theme = useTheme();
  const btn = (label: string, width: number, filled: boolean, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, minWidth: width, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.pill, ...(filled ? { backgroundColor: theme.colors.accent } : {}), opacity: pressed || busy ? 0.6 : 1 })}>
      <AppText variant="callout" color={filled ? 'on.accent' : 'accent'} accessible={false} style={{ fontSize: 16, fontWeight: '600' }}>
        {label}
      </AppText>
    </Pressable>
  );
  return (
    <View style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: theme.space['2'], paddingVertical: theme.space['2'] }}>
      <View style={{ flex: 1 }} accessible accessibilityLabel={`${text}. ${answers}${state === 'applied' ? '. Applied' : state === 'skipped' ? '. Skipped' : state === 'stale' ? '. Out of date. Refresh.' : ''}`}>
        <AppText variant="body" numeric accessible={false} style={{ fontSize: 17, fontWeight: '600' }}>
          {text}
        </AppText>
        <AppText variant="callout" color="text.secondary" accessible={false} style={{ fontSize: 16, lineHeight: 21 }}>
          {state === 'stale' ? 'Out of date. Refresh.' : answers}
        </AppText>
      </View>
      {state === 'open' ? (
        <>
          {btn('Skip', 60, false, onSkip)}
          {btn('Apply', 76, true, onApply)}
        </>
      ) : state === 'stale' ? (
        onRefresh === undefined ? null : btn('Refresh', 76, false, onRefresh)
      ) : (
        <>
          <AppText variant="callout" color="text.secondary" accessible={false} style={{ fontSize: 16 }}>
            {state === 'applied' ? '✓ Applied' : 'Skipped'}
          </AppText>
          {onUndo === undefined ? null : btn('Undo', 60, false, onUndo)}
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Evidence sheet

export function EvidenceSheet({ finding, muscle, liftSeries, onClose, change, why }: { finding: Finding | null; muscle: InsightMuscle | null; liftSeries: { name: string; rows: { label: string; text: string }[] }[]; onClose: () => void; change: ReactNode; why: string | null }) {
  const theme = useTheme();
  const [showWhy, setShowWhy] = useState(false);
  const max = muscle === null ? 0 : Math.max(1, ...muscle.weeks.map((w) => w.sets), muscle.range?.max ?? 0);
  return (
    <BottomCard
      visible={finding !== null || muscle !== null}
      onClose={() => {
        setShowWhy(false);
        onClose();
      }}
    >
      <View style={{ gap: theme.space['2'] }}>
        <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24, fontWeight: '600' }}>
          {muscle !== null ? muscle.group : (finding?.name ?? '')}
        </AppText>
        {finding !== null ? (
          <AppText variant="body" color="text.secondary" numeric style={{ fontSize: 16 }}>
            {finding.fact}
          </AppText>
        ) : null}
        {muscle !== null ? (
          <View style={{ gap: 2 }}>
            {muscle.weeks.map((w) => (
              <View key={w.label} accessible accessibilityLabel={`${w.label}, ${String(w.sets)} sets${w.deload ? ', deload' : ''}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
                <AppText variant="body" color="text.secondary" accessible={false} style={{ fontSize: 16, width: 56 }}>
                  {w.deload ? 'DL' : w.label}
                </AppText>
                <View style={{ flex: 1, height: 14, justifyContent: 'center' }}>
                  {muscle.range === null ? null : <View style={{ position: 'absolute', left: `${(muscle.range.min / max) * 100}%`, width: `${((muscle.range.max - muscle.range.min) / max) * 100}%`, height: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors['border.control'] }} />}
                  <View style={{ width: `${(w.sets / max) * 100}%`, height: 8, borderRadius: 2, ...(w.deload ? { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors['border.control'] } : { backgroundColor: theme.colors['status.done'] }) }} />
                </View>
                <AppText variant="body" numeric accessible={false} style={{ fontSize: 16, width: 32, textAlign: 'right' }}>
                  {String(w.sets)}
                </AppText>
              </View>
            ))}
            {muscle.avg !== null ? (
              <Row label="Avg a week" value={`${String(muscle.avg)}${muscle.range === null ? '' : ` · target ${String(muscle.range.min)}–${String(muscle.range.max)}`}`} />
            ) : null}
            {muscle.contributors.slice(0, 5).map((c) => (
              <Row key={c.name} label={c.name} value={String(c.sets)} />
            ))}
            {muscle.contributors.length > 5 ? <Row label={`+${String(muscle.contributors.length - 5)}`} value="" /> : null}
          </View>
        ) : null}
        {liftSeries.map((s) => (
          <View key={s.name}>
            {liftSeries.length > 1 ? (
              <AppText variant="body" style={{ fontSize: 17, fontWeight: '700' }}>
                {s.name}
              </AppText>
            ) : null}
            {s.rows.map((r) => (
              <Row key={`${s.name}:${r.label}`} label={r.label} value={r.text} />
            ))}
          </View>
        ))}
        {change}
        {why === null ? null : (
          <>
            <Pressable accessibilityRole="button" onPress={() => { setShowWhy(!showWhy); }} style={{ minHeight: 48, justifyContent: 'center' }}>
              <AppText variant="body" color="accent" accessible={false} style={{ fontSize: 16, fontWeight: '600' }}>
                Why?
              </AppText>
            </Pressable>
            {showWhy ? (
              <AppText variant="body" color="text.secondary" style={{ fontSize: 16 }}>
                {why}
              </AppText>
            ) : null}
          </>
        )}
      </View>
    </BottomCard>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={value === '' ? label : `${label}, ${value}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['3'], borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
      <AppText variant="body" accessible={false} style={{ fontSize: 16, flexShrink: 1 }}>
        {label}
      </AppText>
      <AppText variant="body" color="text.secondary" numeric accessible={false} style={{ fontSize: 16 }}>
        {value}
      </AppText>
    </View>
  );
}
