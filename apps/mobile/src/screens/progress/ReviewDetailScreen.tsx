import { useNavigation } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import type { Finding, MapMuscle } from '@fizz/domain';

import type { ProgressStackParams } from '../../navigation/types';
import { ChangeRow } from '../../reviews/charts';
import { ChangeRowCard, EvidenceSheet, InsightReview } from '../../reviews/insight/InsightReview';
import { useMuscleChange } from '../../reviews/insight/use-muscle-change';
import { AskRow, useProposalActions } from '../../reviews/ReviewsSection';
import { useScreenData } from '../../shell/context';
import { useTheme } from '../../theme';
import { AppText, Icon, StatusLine, TextButton } from '../../ui';

/**
 * Progress › Past weeks (Progress v3: `Past weeks ›` under Coach's changes): each earlier week's facts and
 * the changes it made, as stored (never recomputed). Local only.
 */
export function PastWeeksScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const [data] = useScreenData((s) => s.reviews.pastWeeks());
  const rows = data.state === 'ready' ? data.value : [];
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['4'], paddingBottom: theme.space['8'] }}>
      {data.state === 'ready' && rows.length === 0 ? (
        <AppText variant="body" color="text.secondary">
          No past weeks yet
        </AppText>
      ) : null}
      {rows.map((h, i) => (
        <Pressable
          key={h.reviewId}
          accessibilityRole="button"
          accessibilityLabel={h.accessibilityLabel}
          onPress={() => {
            navigation.navigate('Tabs', { screen: 'Progress', params: { initial: false, screen: 'ProgressReview', params: { reviewId: h.reviewId } } });
          }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], minHeight: 56, paddingVertical: theme.space['2'], borderTopWidth: i === 0 ? 0 : theme.dividerWidth, borderColor: theme.colors['border.divider'], opacity: pressed ? 0.7 : 1 })}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="body" numeric>
              {h.title}
            </AppText>
            <AppText variant="callout" color="text.secondary" numeric>
              {h.detail}
            </AppText>
          </View>
          <Icon name="chevron.right" size={14} color="text.tertiary" />
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * (Ben, 7 Dec; progress-visuals-7dec §3) One week's review, insight first: verdict from counts, at most three findings
 * (evidence sheets), `Next week` (the review's own proposals with Apply / Skip / Undo, plus the muscle-set proposal),
 * one body map and `All the numbers`. Facts are the stored review's; a muscle-low finding waits for week end and for two
 * weeks running. Local only; the same offline.
 */
export function ReviewDetailScreen({ route }: NativeStackScreenProps<ProgressStackParams, 'ProgressReview'>) {
  const theme = useTheme();
  const [data, reload] = useScreenData((s) => s.reviews.review(route.params.reviewId));
  const d = data.state === 'ready' ? data.value : null;
  const actions = useProposalActions(d?.card.reviewId ?? null, reload);
  const [sheet, setSheet] = useState<{ finding: Finding | null; group: MapMuscle['group'] | null } | null>(null);
  const muscleChange = useMuscleChange(route.params.reviewId, d !== null);
  if (data.state === 'error') return <StatusLine icon="exclamationmark.triangle" tone="warning" text="Can’t load." action={<TextButton label="Retry" onPress={reload} />} />;
  const insight = d?.insight ?? null;
  const finding = sheet?.finding ?? null;
  const group = sheet?.group ?? null;
  const evidenceMuscle = insight === null ? null : group !== null ? (insight.evidence.muscles.find((m) => m.group === group) ?? null) : finding !== null && finding.groups.length > 0 ? (insight.evidence.muscles.find((m) => m.group === finding.groups[0]) ?? null) : null;
  const evidenceLifts = insight === null || finding === null ? [] : insight.evidence.lifts.filter((l) => finding.liftIds.includes(l.id));
  const linked = insight?.findings.find((x) => x.change?.kind === 'muscle_sets');
  const hasProposals = d !== null && d.changes !== null && d.changes.rows.length + d.changes.asks.length > 0;
  return (
    <>
      <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ paddingHorizontal: theme.components.screenMargin, paddingTop: theme.space['4'], paddingBottom: theme.space['8'], gap: theme.space['4'] }}>
        {data.state === 'ready' && d === null ? (
          <AppText variant="body" color="text.secondary">
            Not found
          </AppText>
        ) : null}
        {d !== null && insight !== null ? (
          <InsightReview
            insight={insight}
            gender={d.gender}
            heading={
              <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 22, fontWeight: '700' }}>
                Week review
              </AppText>
            }
            dates={d.card.week}
            onFinding={(x) => {
              setSheet({ finding: x, group: null });
            }}
            onMuscle={(g) => {
              setSheet({ finding: null, group: g });
            }}
            changes={
              hasProposals || muscleChange.visible ? (
                <View style={{ gap: theme.space['1'] }}>
                  <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24, fontWeight: '600' }}>
                    Next week
                  </AppText>
                  {d.changes?.rows.map((r, i) => (
                    <ChangeRow
                      key={r.id}
                      row={r}
                      first={i === 0}
                      onTap={(t) => {
                        actions.tap(r, t);
                      }}
                    />
                  ))}
                  {/* Offers as on Progress: Apply / Skip while open, never drawn as made (review v5offers 7). */}
                  {d.changes?.asks.map((r) => (
                    <AskRow
                      key={r.id}
                      row={r}
                      onTap={(t) => {
                        actions.tap(r, t);
                      }}
                    />
                  ))}
                  {muscleChange.visible ? <ChangeRowCard text={muscleChange.text ?? linked?.change?.text ?? ''} answers={linked?.change?.answers ?? ''} state={muscleChange.state} busy={muscleChange.busy} onApply={muscleChange.apply} onSkip={muscleChange.skip} onUndo={muscleChange.undo} onRefresh={muscleChange.refresh} /> : null}
                  {actions.message !== null ? (
                    <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
                      {actions.message}
                    </AppText>
                  ) : null}
                </View>
              ) : null
            }
          />
        ) : null}
      </ScrollView>
      <EvidenceSheet
        finding={finding}
        muscle={evidenceMuscle}
        liftSeries={evidenceLifts}
        onClose={() => {
          setSheet(null);
        }}
        change={(finding?.change?.kind === 'muscle_sets' || (finding === null && group !== null)) && muscleChange.visible ? <ChangeRowCard text={muscleChange.text ?? finding?.change?.text ?? ''} answers={finding?.change?.answers ?? ''} state={muscleChange.state} busy={muscleChange.busy} onApply={muscleChange.apply} onSkip={muscleChange.skip} onUndo={muscleChange.undo} onRefresh={muscleChange.refresh} /> : null}
        why={finding?.why ?? null}
      />
    </>
  );
}
