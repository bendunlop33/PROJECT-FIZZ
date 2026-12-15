import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BLOCK_REVIEW_COPY, type BlockFeel, type Finding, type MapMuscle } from '@fizz/domain';

import { newUuid } from '../../device/runtime';
import type { RootStackParams } from '../../navigation/types';
import { ChangeRowCard, EvidenceSheet, InsightReview } from '../../reviews/insight/InsightReview';
import { useMuscleChange } from '../../reviews/insight/use-muscle-change';
import type { BlockRecap, BlockRecapRef } from '../../services/block-review-service';
import { useDataChanged, useScreenData, useServices } from '../../shell/context';
import { useTheme } from '../../theme';
import { AppText, Chip, PrimaryButton, StatusLine, TextButton } from '../../ui';

/**
 * (Ben, 7 Dec; progress-visuals-7dec §3) The block review, insight first: verdict from counts, at most three findings
 * (each opens its evidence), the next block and the muscle-set change as proposals with Skip / Apply, one body map, and
 * `All the numbers` collapsed. Opened from Today's `Block done` row, Library › Plan and Progress › All blocks. It lays out
 * the service's view and computes nothing. Facts are code's (rule 1): the same offline, with or without the coach.
 */

export function BlockReviewScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const services = useServices();
  const changed = useDataChanged();
  const route = useRoute<RouteProp<RootStackParams, 'BlockReview'>>();
  const p = route.params;
  const ref: BlockRecapRef = p?.blockKey !== undefined ? { blockKey: p.blockKey } : p?.planId !== undefined ? { planId: p.planId } : { current: true };
  const [data, reload] = useScreenData((s) => s.blockReview.recap(ref));
  const [note, setNote] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ finding: Finding | null; group: MapMuscle['group'] | null } | null>(null);
  const busy = useRef(false);
  // One op ID per choice, so a retried tap is the same write (rule 5).
  const ops = useRef(new Map<string, string>());
  const op = (k: string): string => {
    const have = ops.current.get(k);
    if (have !== undefined) return have;
    const id = newUuid();
    ops.current.set(k, id);
    return id;
  };
  const r: BlockRecap | null = data.state === 'ready' ? data.value : null;
  const muscleChange = useMuscleChange(r?.blockKey ?? 'block', r !== null);

  if (data.state === 'error') return <StatusLine icon="exclamationmark.triangle" tone="warning" text="Can’t load." info={data.message} infoLabel="Error details" action={<TextButton label="Retry" onPress={reload} />} />;
  if (r === null) return data.state === 'ready' ? <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t find that block." /> : null;
  const f = r.facts;
  const key = { blockKey: r.blockKey };

  const run = (k: string, call: (o: string) => Promise<{ ok: boolean; message?: string }>) => {
    if (busy.current) return;
    busy.current = true;
    setNote(null);
    void call(op(k))
      .then((o) => {
        if (o.ok) ops.current.delete(k);
        else setNote(o.message ?? 'Couldn’t save. Try again.');
        changed();
        reload();
      })
      .catch(() => {
        setNote('Couldn’t save. Try again.');
      })
      .finally(() => {
        busy.current = false;
      });
  };

  const next = r.next;
  const finding = sheet?.finding ?? null;
  const group = sheet?.group ?? null;
  const evidenceMuscle = group !== null ? (r.insight.evidence.muscles.find((m) => m.group === group) ?? null) : finding !== null && finding.groups.length > 0 ? (r.insight.evidence.muscles.find((m) => m.group === finding.groups[0]) ?? null) : null;
  const evidenceLifts = finding === null ? [] : r.insight.evidence.lifts.filter((l) => finding.liftIds.includes(l.id));
  const showMuscleChange = (finding?.change?.kind === 'muscle_sets' || (finding === null && group !== null)) && muscleChange.visible;

  const changes =
    next !== null || muscleChange.visible ? (
      <View style={{ gap: theme.space['1'] }}>
        <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24, fontWeight: '600' }}>
          {BLOCK_REVIEW_COPY.nextHead}
        </AppText>
        {next !== null ? (
          <ChangeRowCard
            text={next.text}
            answers={BLOCK_REVIEW_COPY.nextHead}
            state={next.status}
            busy={false}
            onApply={() => {
              run('apply', (id) => services.blockReview.applyNext(key, id));
            }}
            onSkip={() => {
              run('skip', (id) => services.blockReview.skipNext(key, id));
            }}
            onUndo={
              next.status === 'skipped' || (next.status === 'applied' && next.made !== null)
                ? () => {
                    run('undo', (id) => services.blockReview.undoNext(key, id));
                  }
                : undefined
            }
          />
        ) : null}
        {muscleChange.visible ? (
          <ChangeRowCard
            text={muscleChange.text ?? r.insight.findings.find((x) => x.change?.kind === 'muscle_sets')?.change?.text ?? ''}
            answers={r.insight.findings.find((x) => x.change?.kind === 'muscle_sets')?.change?.answers ?? ''}
            state={muscleChange.state}
            busy={muscleChange.busy}
            onApply={muscleChange.apply}
            onSkip={muscleChange.skip}
            onUndo={muscleChange.undo}
            onRefresh={muscleChange.refresh}
          />
        ) : null}
      </View>
    ) : null;

  return (
    <>
      <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ padding: theme.components.screenMargin, paddingBottom: theme.space['8'], gap: theme.space['4'] }}>
        <InsightReview
          insight={r.insight}
          gender={r.gender}
          heading={
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText variant="title2" accessibilityRole="header" style={{ fontSize: 22, fontWeight: '700' }}>
                {f.heading}
              </AppText>
              <TextButton
                label="Done"
                onPress={() => {
                  navigation.goBack();
                }}
              />
            </View>
          }
          dates={f.span}
          onFinding={(x) => {
            setSheet({ finding: x, group: null });
          }}
          onMuscle={(g) => {
            setSheet({ finding: null, group: g });
          }}
          changes={changes}
          after={
            <>
              {note !== null ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={note} /> : null}
              {r.waiting && (next === null || next.status !== 'applied') ? (
                <PrimaryButton
                  label={BLOCK_REVIEW_COPY.startNext}
                  onPress={() => {
                    navigation.navigate('PlanSetup', { fromPlanId: r.planId });
                  }}
                />
              ) : null}
            </>
          }
          numbersExtra={
            <View style={{ gap: theme.space['2'] }}>
              <AppText variant="callout" color="text.secondary" accessibilityRole="header" style={{ fontSize: 16 }}>
                {BLOCK_REVIEW_COPY.feelHead}
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
                {BLOCK_REVIEW_COPY.feelOptions.map((o) => (
                  <Chip
                    key={o.value}
                    size="min"
                    label={o.label}
                    selected={r.feel === o.value}
                    onPress={() => {
                      // Tapping the chosen one again clears it (optional, one tap).
                      const v: BlockFeel | null = r.feel === o.value ? null : o.value;
                      run(`feel:${String(v)}`, (id) => services.blockReview.setFeel(key, v, id));
                    }}
                  />
                ))}
              </View>
              {f.targetsLine !== null || f.workoutFeel !== null ? (
                <AppText variant="callout" color="text.secondary" numeric style={{ fontSize: 16 }}>
                  {[f.sessionsLine, f.targetsLine, f.workoutFeel?.text].filter((x): x is string => x !== null && x !== undefined).join(' · ')}
                </AppText>
              ) : null}
            </View>
          }
        />
      </ScrollView>
      <EvidenceSheet
        finding={finding}
        muscle={evidenceMuscle}
        liftSeries={evidenceLifts}
        onClose={() => {
          setSheet(null);
        }}
        change={
          showMuscleChange ? (
            <ChangeRowCard text={muscleChange.text ?? finding?.change?.text ?? ''} answers={finding?.change?.answers ?? ''} state={muscleChange.state} busy={muscleChange.busy} onApply={muscleChange.apply} onSkip={muscleChange.skip} onUndo={muscleChange.undo} onRefresh={muscleChange.refresh} />
          ) : null
        }
        why={finding?.why ?? null}
      />
    </>
  );
}
