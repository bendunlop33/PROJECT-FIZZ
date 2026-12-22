import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import type { ProgressStackParams } from '../../navigation/types';
import { TRAINING_REVIEW_KEPT_COPY, type TrainingChangeView, type TrainingLiftView, type TrainingReviewView } from '../../reviews/training-review-service';
import { withWhy } from '../../reviews/review-inputs';
import { BuiltIn, ChangeAsk, MuscleSets, ReviewSection, ShapesView, TextTap } from '../../reviews/ui/kit';
import { reviewChartLayout } from '../../reviews/ui/review-chart-layout';
import { useDataChanged, useScreenData, useServices } from '../../shell/context';
import { useTheme, type ColorToken } from '../../theme';
import { AppText, Icon, StatusLine, TextButton } from '../../ui';

/**
 * (Ben, 21–22 Dec; build-22dec S4; prototype training-review-21dec) Training review: one review for the week, a block's
 * end or `Review now`. The coach's headline and lead, or code's with an honest line when it couldn't be reached; the main
 * lifts with their goal and likely range; sets a week by muscle; what it would change, each Ben's tap (rules 2, 3).
 * Every figure is the stored review's; computes nothing. Local data; only `Review now` uses the network.
 */
const TONE: Readonly<Record<TrainingLiftView['status']['tone'], ColorToken>> = { good: 'status.done', warn: 'status.warning', neutral: 'text.secondary' };

export function TrainingReviewScreen() {
  const route = useRoute<RouteProp<ProgressStackParams, 'ProgressTrainingReview'>>();
  const theme = useTheme();
  const navigation = useNavigation();
  const services = useServices();
  const changed = useDataChanged();
  const reviewId = route.params?.reviewId;
  const [data, reload] = useScreenData(async (s) => {
    const [view, about] = await Promise.all([s.trainingReview.view(reviewId), s.trainingReview.gender()]);
    return view === null ? null : { view, gender: about };
  });
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (data.state === 'error') {
    return (
      <View style={{ padding: theme.components.screenMargin }}>
        <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t open the review." action={<TextButton label="Try again" onPress={reload} />} />
      </View>
    );
  }
  const v = data.state === 'ready' ? (data.value?.view ?? null) : null;
  const ask = () => {
    if (asking) return;
    setAsking(true);
    setNote(null);
    void services.trainingReview
      .reviewNow()
      .then((r) => {
        setNote(r.kind === 'nothing_new' ? 'Nothing new since this review' : r.kind === 'not_reviewed' && v?.state === 'done' ? withWhy(TRAINING_REVIEW_KEPT_COPY[r.status], r.why) : null);
      })
      .finally(() => {
        setAsking(false);
        changed();
        reload();
      });
  };
  return (
    <ScrollView testID="training-review" contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['3'], paddingBottom: theme.space['8'], gap: 24 }}>
      {data.state === 'ready' && v === null ? (
        <AppText variant="body" color="text.secondary">
          Nothing logged yet
        </AppText>
      ) : null}
      {v !== null && data.state === 'ready' ? (
        <>
          <Head view={v} asking={asking} latest={reviewId === undefined} onAsk={ask} />
          {v.lifts.length > 0 ? <Lifts lifts={v.lifts} /> : null}
          {v.muscles.length > 0 ? (
            <ReviewSection title={`Sets a week, ${v.scope}`}>
              <MuscleSets muscles={v.muscles} gender={data.value?.gender} />
            </ReviewSection>
          ) : null}
          {v.changes.length > 0 && v.reviewId !== null ? <Changes reviewId={v.reviewId} changes={v.changes} onChanged={reload} /> : null}
          <ReviewSection title={null}>
            <View>
              {v.blockKey !== null ? <Link label="Block in full" onPress={() => { navigation.navigate('BlockReview', { blockKey: v.blockKey ?? '' }); }} /> : null}
              {reviewId === undefined && v.state !== 'none' ? <Link label={asking || v.state === 'writing' ? 'Reviewing…' : 'Review now'} onPress={ask} /> : null}
              <Link label="Past reviews" onPress={() => { navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressPastReviews' } }); }} />
            </View>
            {note !== null ? (
              <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
                {note}
              </AppText>
            ) : null}
          </ReviewSection>
        </>
      ) : null}
    </ScrollView>
  );
}

function Head({ view: v, asking, latest, onAsk }: { view: TrainingReviewView; asking: boolean; latest: boolean; onAsk: () => void }) {
  const theme = useTheme();
  const writing = asking || v.state === 'writing';
  const status = writing ? 'Reviewing…' : v.statusText;
  const retry = latest && !writing && (v.state === 'offline' || v.state === 'not_connected' || v.state === 'failed' || v.state === 'none');
  return (
    <View style={{ gap: theme.space['3'] }}>
      <AppText variant="callout" color="text.secondary" numeric>
        {v.meta}
      </AppText>
      <AppText variant="title1" accessibilityRole="header">
        {v.headline}
        {v.by === 'code' && !writing ? <BuiltIn /> : null}
      </AppText>
      {v.lead !== null ? (
        <AppText variant="callout" color="text.secondary" numeric>
          {v.lead}
        </AppText>
      ) : null}
      {status !== null || retry ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20 }}>
          {status !== null ? (
            <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
              {status}
            </AppText>
          ) : null}
          {retry ? <TextTap label={v.state === 'none' ? 'Review now' : 'Try again'} strong onPress={onAsk} /> : null}
        </View>
      ) : null}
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
  const c = reviewChartLayout({ ...l.chart, path: l.status.word === 'Too few sessions' ? null : l.chart.path }, Math.max(1, width));
  const nowX = c.nowX ?? 0;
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
        {width > 0 ? <ShapesView shapes={c} color={l.status.tone === 'good' && l.chart.falls ? 'text.primary' : TONE[l.status.tone]} /> : null}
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

function Changes({ reviewId, changes, onChanged }: { reviewId: string; changes: readonly TrainingChangeView[]; onChanged: () => void }) {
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
  return (
    <ReviewSection title="What I’d change">
      <View>
        {changes.map((c, i) => (
          <View key={c.id} style={{ paddingTop: i === 0 ? 0 : 16, paddingBottom: 16, borderTopWidth: i === 0 ? 0 : theme.dividerWidth, borderTopColor: theme.colors['border.divider'] }}>
            <ChangeAsk
              change={c}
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
          </View>
        ))}
      </View>
    </ReviewSection>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space['3'], opacity: pressed ? 0.6 : 1 })}>
      <AppText variant="callout" color="text.secondary" style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      <Icon name="chevron.right" size={14} color="text.tertiary" />
    </Pressable>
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
