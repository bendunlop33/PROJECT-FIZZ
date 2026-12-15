import { useNavigation } from '@react-navigation/native';
import { Pressable, View } from 'react-native';

import { BLOCKS_COPY, type BlockBarState, type BlockWeekBar, type ThisBlockRow, type ThisBlockView } from '@fizz/domain';

import { useScreenData } from '../shell/context';
import { useTheme, type ColorToken } from '../theme';
import { AppText, Icon, TextButton } from '../ui';
import { newUuid } from '../device/runtime';
import { openYourPlan } from '../navigation/actions';
import { useReloadOn } from './use-reload-on';

/**
 * (Ben, 31 Oct; docs/design/block-progress.md §1) A block's view: Progress › Lifts › Block (2 Nov: `Week 3 of 6 ›` ·
 * `All blocks ›`, no heading) and a block opened from All blocks or Library (`This block` / `Block 2 · Muscle` · its
 * week or dates): one row per main lift of the plan (name, week-1 best → this block's best, six mini week bars, the
 * change or `Stalled`), and the legend. A row opens the lift's block detail. `All blocks ›` only once a block has
 * finished (Ben, 2 Nov). Lays out the service's view; computes nothing. Nothing when there is no block.
 */

/** Bar heights (pt): a trained week 10–24 by its level; grey 6; the deload dashed 8. */
const BAR = { min: 10, max: 24, none: 6, deload: 8, width: 4, gap: 2, box: 26 } as const;

const BAR_COLOR: Readonly<Record<BlockBarState, ColorToken>> = { up: 'status.done', stalled: 'status.warning', deload: 'border.control', none: 'border.divider' };

export function WeekBars({ bars }: { bars: readonly BlockWeekBar[] }) {
  const theme = useTheme();
  return (
    <View accessible={false} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: BAR.gap, height: BAR.box }}>
      {bars.map((b) => {
        const height = b.state === 'deload' ? BAR.deload : b.state === 'none' || b.level === null ? BAR.none : Math.round(BAR.min + (BAR.max - BAR.min) * b.level);
        const dashed = b.state === 'deload';
        return <View key={b.week} style={{ width: BAR.width, height, borderRadius: 2, ...(dashed ? { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors[BAR_COLOR.deload] } : { backgroundColor: theme.colors[BAR_COLOR[b.state]] }) }} />;
      })}
    </View>
  );
}

export function Pill({ text, tone }: { text: string; tone: 'stalled' | 'up' | 'neutral' }) {
  const theme = useTheme();
  const bg: ColorToken = tone === 'stalled' ? 'status.warning.subtle' : tone === 'up' ? 'status.done.subtle' : 'bg.raised';
  const fg: ColorToken = tone === 'stalled' ? 'status.warning' : tone === 'up' ? 'status.done' : 'text.secondary';
  return (
    <View style={{ backgroundColor: theme.colors[bg], borderRadius: theme.radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
      <AppText variant="sectionLabel" color={fg} numeric>
        {text}
      </AppText>
    </View>
  );
}

/** (Ben, 7 Dec; progress-visuals §1) Fixed grid: name (flexible, wraps) | bars 40 | top set 60 | change 44 | status 10. */
const COL = { bars: 40, top: 60, change: 44, status: 10, gap: 6 } as const;
/** (Ben, 7 Dec) Decreases are red, the same `#E8857E` as `low` everywhere. */
const LOW_RED = '#E8857E';
const NUM = { fontSize: 15, lineHeight: 20 } as const;

function ListHeader() {
  const theme = useTheme();
  const h = (text: string, w: number | null, right: boolean) => (
    <AppText variant="callout" color="text.tertiary" accessible={false} numberOfLines={1} style={{ ...NUM, ...(w === null ? { flex: 1 } : { width: w }), textAlign: right ? 'right' : 'left' }}>
      {text}
    </AppText>
  );
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', gap: COL.gap, paddingHorizontal: theme.space['4'], paddingTop: theme.space['2'] }}>
      {h('Lift', null, false)}
      {h('Block', COL.bars, false)}
      {h('Top set', COL.top, true)}
      {h('Change', COL.change, true)}
      <View style={{ width: COL.status }} />
    </View>
  );
}

function Row({ row, first, onPress }: { row: ThisBlockRow; first: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={row.accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: COL.gap, paddingHorizontal: theme.space['4'], paddingVertical: theme.space['2'], borderTopWidth: first ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'], opacity: pressed ? 0.7 : 1 })}
    >
      <AppText variant="body" accessible={false} style={{ flex: 1, minWidth: 0, fontWeight: '600' }}>
        {row.name}
      </AppText>
      <View style={{ width: COL.bars }}>
        <WeekBars bars={row.bars} />
      </View>
      <AppText variant="callout" numeric accessible={false} style={{ ...NUM, width: COL.top, textAlign: 'right' }}>
        {row.top ?? ''}
      </AppText>
      <AppText variant="callout" color={row.gain ? 'status.done' : 'text.secondary'} numeric accessible={false} style={{ ...NUM, width: COL.change, textAlign: 'right', fontWeight: '600', ...(row.down ? { color: LOW_RED } : {}) }}>
        {row.change ?? ''}
      </AppText>
      <View style={{ width: COL.status, alignItems: 'flex-end' }}>
        <Icon name="chevron.right" color="text.tertiary" size={10} />
      </View>
    </Pressable>
  );
}

/** The section itself, from a loaded view (render tests and the Block screen share it). */
export function ThisBlockList({ view, blocksLink, onOpen, onBlocks, onPlan = null, heading = true }: { view: ThisBlockView; blocksLink: boolean; onOpen: (row: ThisBlockRow) => void; onBlocks: () => void; /** (Ben, 2 Nov) The current block's `Week 3 of 6 ›`: Library › Plan. */ onPlan?: (() => void) | null; /** (Ben, 2 Nov) Off under Lifts › Block (the strip names it). */ heading?: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['3'] }}>
      <View style={{ minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['2'] }}>
        {heading ? (
          <AppText variant="sectionLabel" color="text.tertiary" accessibilityRole="header">
            {view.title}
          </AppText>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], ...(heading ? {} : { flex: 1, justifyContent: 'space-between' }) }}>
          {onPlan !== null ? (
            <TextButton label={`${view.meta} ›`} tone="secondary" accessibilityLabel={`Your plan, ${view.meta}`} onPress={onPlan} />
          ) : (
            <AppText variant="callout" color="text.secondary" numeric>
              {view.meta}
            </AppText>
          )}
          {blocksLink && view.allBlocks ? <TextButton label={`${BLOCKS_COPY.blocksLink} ›`} tone="secondary" onPress={onBlocks} /> : null}
        </View>
      </View>
      {view.rows.length > 0 ? (
        <View style={{ backgroundColor: theme.colors['bg.surface'], borderRadius: theme.radius.lg, overflow: 'hidden' }}>
          <ListHeader />
          {view.rows.map((r, i) => (
            <Row
              key={r.exerciseId}
              row={r}
              first={i === 0}
              onPress={() => {
                onOpen(r);
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The view's taps: a row opens the lift's block detail, `All blocks ›`, the current block's week opens Library › Plan. */
function useBlockTaps(view: ThisBlockView | null) {
  const navigation = useNavigation();
  return {
    onOpen: (r: ThisBlockRow) => {
      navigation.navigate('Tabs', { screen: 'Progress', params: { screen: 'ProgressLiftBlock', params: { blockKey: view === null || view.current ? null : view.blockKey, exerciseId: r.exerciseId, name: r.name } } });
    },
    onBlocks: () => {
      navigation.navigate('Tabs', { screen: 'Progress', params: { screen: 'ProgressBlocks' } });
    },
    onPlan:
      view?.current === true
        ? () => {
            navigation.dispatch(openYourPlan(newUuid()));
          }
        : null,
  };
}

/** Progress › Lifts › Block: the current block's view, loaded by the screen (which needs it for the strip). */
export function CurrentBlock({ view }: { view: ThisBlockView }) {
  const taps = useBlockTaps(view);
  return <ThisBlockList view={view} blocksLink heading={false} {...taps} />;
}

/** A block's view reading its own data (`blockKey` null: the current block). */
export function ThisBlockSection({ blockKey = null, active = true, blocksLink = true }: { blockKey?: string | null; active?: boolean; blocksLink?: boolean }) {
  const [data, reload] = useScreenData((s) => s.blockProgress.thisBlock(blockKey).catch(() => null), { enabled: active });
  useReloadOn(blockKey ?? '', reload);
  const view = data.state === 'ready' ? data.value : null;
  const taps = useBlockTaps(view);
  if (view === null) return null;
  return <ThisBlockList view={view} blocksLink={blocksLink} {...taps} />;
}
