import { BLOCK_REVIEW_COPY } from '@fizz/domain';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { newUuid } from '../../device/runtime';
import type { ProgressStackParams, RootStackParams } from '../../navigation/types';
import { type NextBlockView, type TrainingChangeView, type TrainingLiftView, type TrainingPointView, type TrainingReviewView } from '../../reviews/training-review-service';
import { ReviewPoint, useOpenPoint } from '../../reviews/ui/ReviewPoint';
import { BuiltIn, ChangeAsk, mapOf, MuscleSets, ReviewSection, ReviewStatus, SessionDots, ShapesView, SmallBodies, TextTap } from '../../reviews/ui/kit';
import { pointChangeTitle } from '../../reviews/review-changes';
import { reviewChartLayout, sparkLayout } from '../../reviews/ui/review-chart-layout';
import { useDataChanged, useScreenData, useServices } from '../../shell/context';
import { useTheme, type ColorToken } from '../../theme';
import type { BlockRecapRef } from '../../services/block-review-service';
import { AppText, Chip, Icon, PrimaryButton, StatusLine, TextButton } from '../../ui';

/**
 * (Ben, 21–22 Dec; build-22dec S4; prototype training-review-21dec) Training review: one review for the week, a block's
 * end or `Review now`. The coach's headline and lead, or code's with an honest line when it couldn't be reached; the main
 * lifts with their goal and likely range; sets a week by muscle; what it would change, each Ben's tap (rules 2, 3).
 * Every figure is the stored review's; computes nothing. Local data; only `Review now` uses the network.
 */
const TONE: Readonly<Record<TrainingLiftView['status']['tone'], ColorToken>> = { good: 'status.done', warn: 'status.warning', bad: 'status.danger', neutral: 'text.secondary' };

export function TrainingReviewScreen() {
  const route = useRoute<RouteProp<ProgressStackParams, 'ProgressTrainingReview'>>();
  return <ReviewPage which={route.params?.reviewId} />;
}

/** (22 Dec, coach-review §3) A plan's review, from Today, Library and Earlier blocks: the same Coach review. */
export function BlockReviewScreen() {
  const p = useRoute<RouteProp<RootStackParams, 'BlockReview'>>().params;
  return <ReviewPage which={p?.blockKey !== undefined ? { blockKey: p.blockKey } : p?.planId !== undefined ? { planId: p.planId } : { current: true }} modal />;
}

function ReviewPage({ which, modal = false }: { which: string | BlockRecapRef | undefined; modal?: boolean }) {
  const theme = useTheme();
  const navigation = useNavigation();
  return (
    <ScrollView testID="training-review" contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['3'], paddingBottom: theme.space['8'] }}>
      {modal ? (
        <View style={{ alignItems: 'flex-end' }}>
          <TextButton label="Done" onPress={() => { navigation.goBack(); }} />
        </View>
      ) : null}
      <CoachReview which={which} empty />
    </ScrollView>
  );
}

/** The review itself, in full: under the lifts on Progress, and on its own page for an earlier one or a plan's. */
export function CoachReview({ which, active = true, empty = false }: { which?: string | BlockRecapRef | undefined; active?: boolean; /** Say so with nothing logged. */ empty?: boolean }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const services = useServices();
  const changed = useDataChanged();
  const [data, reload] = useScreenData(
    async (s) => {
      const [view, about] = await Promise.all([s.trainingReview.view(which), s.trainingReview.gender()]);
      return view === null ? null : { view, gender: about };
    },
    { enabled: active },
  );
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (data.state === 'error') return <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t open the review." action={<TextButton label="Try again" onPress={reload} />} />;
  if (data.state !== 'ready') return null;
  const v = data.value?.view ?? null;
  if (v === null) {
    return empty ? (
      <AppText variant="body" color="text.secondary">
        Nothing logged yet
      </AppText>
    ) : null;
  }
  const gender = data.value?.gender;
  const ask = () => {
    if (asking) return;
    setAsking(true);
    setNote(null);
    void services.trainingReview
      .reviewNow()
      .then((r) => {
        setNote(r.kind === 'nothing_new' ? 'Nothing new since this review' : null);
      })
      .finally(() => {
        setAsking(false);
        changed();
        reload();
      });
  };
  const writing = asking || v.state === 'writing';
  // Never reviewed: no verdict of code's in its place. A plan that ended with no review still opens on its own figures.
  const words = v.reviewId !== null || v.end;
  const failed = v.notice !== null || v.state === 'offline' || v.state === 'not_connected' || v.state === 'failed';
  const status = writing ? 'Reviewing…' : (v.statusText ?? v.notice);
  const old = words && v.points.length === 0;
  return (
    <View testID="coach-review" style={{ gap: 20 }}>
      <View style={{ gap: theme.space['1'] }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'] }}>
          <AppText variant="callout" color="text.secondary" numeric>
            {v.reviewId === null && !v.end ? 'Coach review' : v.title}
          </AppText>
          <TextTap label="Earlier" color="text.secondary" onPress={() => { navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressPastReviews' } }); }} />
        </View>
        {words ? (
          <AppText variant="title2" accessibilityRole="header">
            {v.headline}
            {v.by === 'code' && !writing ? <BuiltIn /> : null}
          </AppText>
        ) : null}
        {old && v.lead !== null ? (
          <AppText variant="callout" color="text.secondary" numeric>
            {v.lead}
          </AppText>
        ) : null}
        <ReviewStatus text={status} reason={writing ? null : v.reason} retryLabel={!v.canAsk || writing ? null : failed ? 'Try again' : v.state === 'none' ? 'Review now' : null} onRetry={ask} />
      </View>
      {words && v.week !== null ? <Week view={v} /> : null}
      {v.points.length > 0 && v.reviewId !== null ? <Changes reviewId={v.reviewId} view={v} gender={gender} onChanged={reload} /> : null}
      {v.nextBlock !== null ? <NextBlock next={v.nextBlock} onChanged={reload} /> : null}
      {old && v.lifts.length > 0 ? <Lifts lifts={v.lifts} /> : null}
      {old && v.muscles.length > 0 ? (
        <ReviewSection title={`Sets a week, ${v.scope}`}>
          <MuscleSets muscles={v.muscles} gender={gender} />
        </ReviewSection>
      ) : null}
      {old && v.changes.length > 0 && v.reviewId !== null ? <Changes reviewId={v.reviewId} view={v} gender={gender} onChanged={reload} /> : null}
      {v.feel !== null ? <Feel feel={v.feel} onChanged={reload} /> : null}
      {v.canAsk && v.state === 'done' && !failed && !writing ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18, borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
          <TextTap label="Review now" color="text.secondary" onPress={ask} />
          {note !== null ? (
            <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
              {note}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** `This week`: one line and the sessions done; at a plan's end, its sessions done of planned. */
function Week({ view: v }: { view: TrainingReviewView }) {
  const theme = useTheme();
  const w = v.week;
  if (w === null) return null;
  const weeks = v.end ? v.attendance : v.attendance.slice(-1);
  const count = `${String(w.done)}${w.planned === null ? '' : ` of ${String(w.planned)}`} sessions done`;
  return (
    <View accessible accessibilityLabel={`${v.end ? 'This plan' : 'This week'}. ${w.text}. ${count}`} style={{ borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: 16, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="callout" style={{ fontWeight: '600' }}>
          {v.end ? 'This plan' : 'This week'}
        </AppText>
        <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 15, lineHeight: 20 }}>
          {w.text}
        </AppText>
      </View>
      <View style={{ width: 84, alignItems: 'center' }}>
        <SessionDots weeks={weeks} />
      </View>
    </View>
  );
}

function Lifts({ lifts }: { lifts: readonly TrainingLiftView[] }) {
  const theme = useTheme();
  const [picked, setPicked] = useState<string | null>(null);
  const l = lifts.find((x) => x.exerciseId === picked) ?? lifts[0];
  if (l === undefined) return null;
  return (
    <ReviewSection title={null}>
      <View style={{ gap: 2 }}>
        <View accessible accessibilityLabel={`${l.name}. ${l.now === null ? 'Not done' : `${String(l.now)} ${l.unit}${l.estimate ? ' estimated max' : ''}`}. ${l.line}. ${l.status.word}`} style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: theme.space['3'] }}>
            <AppText variant="callout" style={{ fontWeight: '600', flexShrink: 1 }}>
              {l.name}
            </AppText>
            {l.now === null ? null : (
              <AppText variant="callout" color="text.secondary" numeric>
                <AppText variant="title2" numeric style={{ fontWeight: '500' }}>
                  {String(l.now)}
                </AppText>
                {` ${l.unit}${l.estimate ? ' est. max' : ''}`}
              </AppText>
            )}
          </View>
          {l.shown === null ? null : (
            <AppText variant="callout" color="text.secondary" numeric>
              {l.shown}
            </AppText>
          )}
        </View>
        <LiftChart lift={l} />
      </View>
      <View>
        {lifts.map((x) => {
          const on = x.exerciseId === l.exerciseId;
          return (
            <Pressable
              key={x.exerciseId}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${x.name}, ${x.status.word}`}
              onPress={() => {
                setPicked(x.exerciseId);
              }}
              style={({ pressed }) => ({ minHeight: 48, paddingVertical: theme.space['2'], flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'], borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], opacity: pressed ? 0.6 : 1 })}
            >
              <AppText variant="callout" color={on ? 'text.primary' : 'text.secondary'} style={{ fontWeight: on ? '600' : '500', flexShrink: 1 }}>
                {x.name}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors[TONE[x.status.tone]] }} />
                <AppText variant="callout" color="text.secondary">
                  {x.status.word}
                </AppText>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ReviewSection>
  );
}

function LiftChart({ lift: l }: { lift: TrainingLiftView }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  if (l.now === null) return null;
  const c = reviewChartLayout(l.chart, Math.max(1, width));
  const nowX = c.nowX ?? 0;
  // The weeks with no new best, shaded at the end of the line.
  const step = l.chart.slots <= 1 ? 0 : (width - 8) / (l.chart.slots - 1);
  const flat = l.chart.flat;
  const band = flat === null || c.nowX === null || width === 0 ? null : { left: Math.max(0, nowX - flat.weeks * step), width: Math.min(nowX, flat.weeks * step) };
  const label = (key: string, text: string, style: object) => (
    <AppText key={key} variant="callout" color="text.secondary" numeric numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ position: 'absolute', fontSize: 14, lineHeight: 20, ...style }}>
      {text}
    </AppText>
  );
  // `Now` sits under its point; it gives way where it would run into an end label.
  const showNow = l.chart.slots > 1 && nowX > 96 && nowX < width - 112;
  return (
    <View
      style={{ marginTop: theme.space['2'] }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => {
        setWidth(Math.floor(e.nativeEvent.layout.width));
      }}
    >
      <View style={{ height: c.height }}>
        {band === null ? null : <View style={{ position: 'absolute', top: 24, bottom: 1, ...band, backgroundColor: theme.colors['status.warning'], opacity: 0.12 }} />}
        {width > 0 ? <ShapesView shapes={c} color={l.status.tone === 'good' && l.chart.falls ? 'text.primary' : TONE[l.status.tone]} /> : null}
        {band === null || flat === null ? null : label('flat', `${flat.word} ${String(flat.weeks)} weeks`, { right: Math.max(0, width - nowX), top: 2 })}
        {/* The plan's own path, for a lift with no goal of Ben's. */}
        {c.planY !== null && c.goalY === null ? label('plan', 'Plan', { right: 0, top: Math.max(0, c.planY - 24) }) : null}
        {c.goalY !== null && l.chart.goal !== null ? label('goal', `Goal ${String(l.chart.goal)}`, { left: 0, top: Math.max(0, c.goalY - 24) }) : null}
      </View>
      <View style={{ height: 30, marginTop: 6 }}>
        {label('start', l.chart.start, { left: 0 })}
        {showNow ? label('now', 'Now', { left: nowX - 24, width: 48, textAlign: 'center' }) : null}
        {label('end', l.chart.end, { right: 0 })}
      </View>
    </View>
  );
}

/** A point's picture on its row, and in full once opened. */
function picturesOf(p: TrainingPointView['picture'], v: TrainingReviewView, gender: 'male' | 'female' | undefined): { small: ReactNode; full: ReactNode } {
  if (p === null) return { small: null, full: null };
  if (p.kind === 'lift') {
    const pts = p.lift.chart.series.flatMap((value, x) => (value === null ? [] : [{ x, value }]));
    return { small: pts.length === 0 ? null : <ShapesView shapes={sparkLayout(pts, 84, 40)} color={TONE[p.lift.status.tone]} />, full: <LiftChart lift={p.lift} /> };
  }
  if (p.kind === 'muscles') return { small: <SmallBodies muscles={mapOf(v.muscles)} gender={gender} />, full: <MuscleSets muscles={v.muscles} gender={gender} /> };
  // At a plan's end `This plan` above already draws them.
  return { small: v.end ? null : <SessionDots weeks={v.attendance} />, full: <WeeksDone weeks={v.attendance} /> };
}

function WeeksDone({ weeks }: { weeks: TrainingReviewView['attendance'] }) {
  return (
    <View style={{ gap: 6 }}>
      {weeks.map((w, i) => (
        <View key={w.monday} accessible accessibilityLabel={`Week ${String(i + 1)}, ${String(w.done)}${w.planned === null ? '' : ` of ${String(w.planned)}`} sessions`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <AppText variant="callout" color="text.secondary" numeric style={{ minWidth: 64, fontSize: 15, lineHeight: 20 }}>{`Week ${String(i + 1)}`}</AppText>
          <View style={{ flex: 1 }}>
            <SessionDots weeks={[w, { monday: 'pad', done: 0, planned: 0 }]} />
          </View>
          <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 15, lineHeight: 20 }}>
            {w.planned === null ? String(w.done) : `${String(w.done)} of ${String(w.planned)}`}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function Changes({ reviewId, view: v, gender, onChanged }: { reviewId: string; view: TrainingReviewView; gender: 'male' | 'female' | undefined; onChanged: () => void }) {
  const points = useOpenPoint();
  const theme = useTheme();
  const navigation = useNavigation();
  const services = useServices();
  const changed = useDataChanged();
  const busy = useRef(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null);
  const run = (id: string, act: () => Promise<string | null>) => () => {
    if (busy.current) return;
    busy.current = true;
    setBusyId(id);
    setMessage(null);
    void act()
      .catch(() => 'Couldn’t save. Try again.')
      .then((text) => {
        if (text !== null) setMessage({ id, text });
      })
      .finally(() => {
        busy.current = false;
        setBusyId(null);
        changed();
        onChanged();
      });
  };
  const ask = (c: TrainingChangeView, pointed: boolean) => (
            <ChangeAsk
              // Under a point its line is the reason; where it lands is what is left to say.
              change={pointed ? { ...c, title: pointChangeTitle(c.title, c.lands), why: c.lands ?? '', evidence: [] } : c}
              applyLabel={c.opens === 'plan_builder' ? 'See draft' : 'Apply'}
              busy={busyId === c.id}
              message={message?.id === c.id ? message.text : null}
              onApply={
                c.opens === 'plan_builder'
                  ? () => {
                      navigation.navigate('PlanSetup', c.fromPlanId === null ? undefined : { fromPlanId: c.fromPlanId });
                    }
                  : run(c.id, async () => {
                      const o = await services.trainingReview.apply(reviewId, c.id);
                      return o.ok ? null : o.message;
                    })
              }
              onSkip={run(c.id, async () => ((await services.trainingReview.skip(reviewId, c.id)) ? null : 'Couldn’t save. Try again.'))}
              onUndo={run(c.id, async () => ((await services.trainingReview.undo(reviewId, c.id)) ? null : 'Couldn’t undo: changed since'))}
            />
  );
  return (
    <>
      {v.points.length > 0 ? (
        <ReviewSection title="Your progress">
          <View>
            {v.points.map((p, i) => {
              const { small, full } = picturesOf(p.picture, v, gender);
              return (
                <ReviewPoint key={p.id} statement={p.statement} line={p.line} more={p.more} evidence={p.change?.evidence ?? []} small={small} full={full} first={i === 0} open={points.isOpen(p.id)} onToggle={points.toggle(p.id)}>
                  {p.change === null ? null : ask(p.change, true)}
                </ReviewPoint>
              );
            })}
          </View>
        </ReviewSection>
      ) : null}
      {v.otherChanges.length > 0 ? (
        <ReviewSection title={v.points.length > 0 ? null : 'What I’d change'}>
          <View>
            {v.otherChanges.map((c, i) => (
              <View key={c.id} style={{ paddingTop: i === 0 ? 0 : 16, paddingBottom: 16, borderTopWidth: i === 0 ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
                {ask(c, false)}
              </View>
            ))}
          </View>
        </ReviewSection>
      ) : null}
    </>
  );
}

/** One write at a time, one op ID a choice, so a retried tap is the same write (rule 5). */
function useBlockTap(onChanged: () => void) {
  const changed = useDataChanged();
  const busy = useRef(false);
  const ops = useRef(new Map<string, string>());
  const [message, setMessage] = useState<string | null>(null);
  const run = (key: string, act: (opId: string) => Promise<{ ok: true } | { ok: false; message: string }>) => {
    if (busy.current) return;
    busy.current = true;
    setMessage(null);
    const opId = ops.current.get(key) ?? newUuid();
    ops.current.set(key, opId);
    void act(opId)
      .then((o) => {
        if (o.ok) ops.current.delete(key);
        else setMessage(o.message);
      })
      .catch(() => {
        setMessage('Couldn’t save. Try again.');
      })
      .finally(() => {
        busy.current = false;
        changed();
        onChanged();
      });
  };
  return { run, message };
}

/** `Next block`: one lift a row; one button starts it. */
function NextBlock({ next: n, onChanged }: { next: NextBlockView; onChanged: () => void }) {
  const theme = useTheme();
  const services = useServices();
  const { run, message } = useBlockTap(onChanged);
  const ref = { blockKey: n.blockKey };
  return (
    <ReviewSection title="Next block">
      <View style={{ gap: theme.space['3'] }}>
        {n.rows.map((r) => (
          <View key={`${r.exerciseId}:${r.text}`}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.space['3'] }}>
              <AppText variant="callout">{r.name}</AppText>
              <AppText variant="callout" numeric>
                {r.text}
              </AppText>
            </View>
            {r.reason !== null ? (
              <AppText variant="callout" color="text.secondary" numeric>
                {r.reason}
              </AppText>
            ) : null}
          </View>
        ))}
        {n.status === 'applied' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
            <AppText variant="callout" color="status.done">
              Started
            </AppText>
            {n.canUndo ? <TextTap label="Undo" onPress={() => { run('undo', (op) => services.blockReview.undoNext(ref, op)); }} /> : null}
          </View>
        ) : n.canStart ? (
          <View style={{ gap: theme.space['2'] }}>
            <PrimaryButton label="Start next block" onPress={() => { run('start', (op) => services.blockReview.applyNext(ref, op)); }} />
            {n.status === 'open' ? <TextTap label="Not yet" color="text.secondary" onPress={() => { run('skip', (op) => services.blockReview.skipNext(ref, op)); }} /> : null}
          </View>
        ) : null}
        {message !== null ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={message} /> : null}
      </View>
    </ReviewSection>
  );
}

/** The plan's own `How did it feel?`: one tap, tapped again to clear. */
function Feel({ feel, onChanged }: { feel: NonNullable<TrainingReviewView['feel']>; onChanged: () => void }) {
  const theme = useTheme();
  const services = useServices();
  const { run, message } = useBlockTap(onChanged);
  return (
    <ReviewSection title={BLOCK_REVIEW_COPY.feelHead}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
        {BLOCK_REVIEW_COPY.feelOptions.map((o) => (
          <Chip
            key={o.value}
            size="min"
            label={o.label}
            selected={feel.value === o.value}
            onPress={() => {
              const next = feel.value === o.value ? null : o.value;
              run(`feel:${String(next)}`, (op) => services.blockReview.setFeel({ blockKey: feel.blockKey }, next, op));
            }}
          />
        ))}
      </View>
      {message !== null ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={message} /> : null}
    </ReviewSection>
  );
}

/** `Past reviews`: Training reviews, then the weekly ones made before them, newest first, as stored. */
export function PastReviewsScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const [data] = useScreenData(async (s) => {
    const [training, weekly] = await Promise.all([s.trainingReview.past(), s.reviews.pastWeeks().catch(() => [])]);
    return { training, weekly };
  });
  const v = data.state === 'ready' ? data.value : null;
  const row = (key: string, first: boolean, title: string, detail: string, screen: 'ProgressTrainingReview' | 'ProgressReview') => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      onPress={() => {
        navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen, params: { reviewId: key } } });
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], minHeight: 60, paddingVertical: theme.space['2'], borderTopWidth: first ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'], opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="callout" style={{ fontWeight: '600' }}>
          {title}
        </AppText>
        <AppText variant="callout" color="text.secondary" numeric>
          {detail}
        </AppText>
      </View>
      <Icon name="chevron.right" size={14} color="text.tertiary" />
    </Pressable>
  );
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['3'], paddingBottom: theme.space['8'], gap: 24 }}>
      {v !== null && v.training.length + v.weekly.length === 0 ? (
        <AppText variant="body" color="text.secondary">
          No past reviews yet
        </AppText>
      ) : null}
      {v !== null && v.training.length > 0 ? <View>{v.training.map((r, i) => row(r.reviewId, i === 0, r.headline, [r.meta, r.dateText, r.by === 'code' ? 'built-in' : null].filter((x) => x !== null).join(' · '), 'ProgressTrainingReview'))}</View> : null}
      {v !== null && v.weekly.length > 0 ? (
        <ReviewSection title="Weekly reviews" first={v.training.length === 0}>
          <View>{v.weekly.map((r, i) => row(r.reviewId, i === 0, r.title, r.detail, 'ProgressReview'))}</View>
        </ReviewSection>
      ) : null}
    </ScrollView>
  );
}
