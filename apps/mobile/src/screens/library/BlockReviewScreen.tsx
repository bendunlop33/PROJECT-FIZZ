import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BLOCK_REVIEW_COPY, type BlockFeel } from '@fizz/domain';

import { newUuid } from '../../device/runtime';
import type { RootStackParams } from '../../navigation/types';
import type { BlockRecap, BlockRecapRef } from '../../services/block-review-service';
import { useDataChanged, useScreenData, useServices } from '../../shell/context';
import { useTheme } from '../../theme';
import { AppText, Chip, PrimaryButton, SecondaryButton, StatusLine, TextButton } from '../../ui';

/**
 * (Ben, 7 Dec; training-blocks.md §2.5 and §3.3, stage 1: no AI) The block review sheet: the facts, `How did it feel?`
 * and the next block as a proposal with Apply / Skip and Undo. Opened from Today's `Block done ›`, Library › Plan
 * (`Review`) and Previous (`Recap ›`), and Progress › All blocks. It lays out the service's view and computes nothing.
 * Facts are code's (rule 1) and read the same for a block that is over, ended early or replaced. No coach verdict
 * here yet (stage 2 adds it above the facts); no `Not reviewed` tag, as there is nothing the coach would have said.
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
  const [why, setWhy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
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

  if (data.state === 'error') return <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t open your training data." info={data.message} infoLabel="Error details" action={<TextButton label="Try again" onPress={reload} />} />;
  const r: BlockRecap | null = data.state === 'ready' ? data.value : null;
  if (r === null) return data.state === 'ready' ? <StatusLine icon="exclamationmark.triangle" tone="warning" text="Couldn’t find that block." /> : null;
  const f = r.facts;
  const key = { blockKey: r.blockKey };

  const run = (k: string, call: (o: string) => Promise<{ ok: boolean; message?: string }>, after?: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setNote(null);
    void call(op(k))
      .then((o) => {
        if (o.ok) {
          // The next tap is a new choice.
          ops.current.delete(k);
          after?.();
        } else setNote(o.message ?? 'Couldn’t save. Try again.');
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
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: theme.colors['bg.canvas'] }} contentContainerStyle={{ padding: theme.components.screenMargin, paddingBottom: theme.space['8'], gap: theme.space['5'] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="title2" accessibilityRole="header">
          {BLOCK_REVIEW_COPY.title}
        </AppText>
        <TextButton
          label="Done"
          onPress={() => {
            navigation.goBack();
          }}
        />
      </View>

      <View style={{ gap: theme.space['1'] }}>
        <AppText variant="headline" numeric>
          {f.title}
        </AppText>
        <AppText variant="callout" color="text.secondary" numeric>
          {f.dates}
        </AppText>
      </View>

      <View style={{ gap: theme.space['3'] }}>
        {f.lifts.map((l) => (
          <View key={l.exerciseId} accessible accessibilityLabel={l.line} style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: theme.space['2'] }}>
              <AppText variant="body" style={{ flex: 1 }}>
                {l.name}
              </AppText>
              <AppText variant="body" numeric>
                {[l.plan === null ? null : `${BLOCK_REVIEW_COPY.plan} ${l.plan}`, l.done === null ? '—' : `${BLOCK_REVIEW_COPY.done.toLowerCase()} ${l.done}`, l.mark === 'on' ? '✓' : l.mark === 'below' ? '▼' : null].filter((x): x is string => x !== null).join(' · ')}
              </AppText>
            </View>
            {l.targets !== null || l.e1rm !== null ? (
              <AppText variant="callout" color="text.secondary" numeric>
                {[l.targets === null ? null : `Targets hit ${l.targets}`, l.e1rm].filter((x): x is string => x !== null).join(' · ')}
              </AppText>
            ) : null}
          </View>
        ))}
        <AppText variant="body" numeric>
          {[f.sessionsLine, f.targetsLine].filter((x): x is string => x !== null).join(' · ')}
        </AppText>
        {f.workoutFeel !== null ? (
          <AppText variant="callout" color="text.secondary" numeric>
            {`${BLOCK_REVIEW_COPY.workouts} · ${f.workoutFeel.text}`}
          </AppText>
        ) : null}
        {f.muscles.length > 0 ? (
          <View style={{ gap: 2 }}>
            <AppText variant="sectionLabel" color="text.tertiary">
              {BLOCK_REVIEW_COPY.setsPerWeek}
            </AppText>
            <AppText variant="callout" color="text.secondary" numeric>
              {f.muscles.map((m) => `${m.group} ${String(m.perWeek)}`).join(' · ')}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={{ gap: theme.space['2'] }}>
        <AppText variant="sectionLabel" color="text.tertiary" accessibilityRole="header">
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
      </View>

      {next !== null ? (
        <View style={{ gap: theme.space['2'] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="sectionLabel" color="text.tertiary" accessibilityRole="header">
              {BLOCK_REVIEW_COPY.nextHead}
            </AppText>
            {next.status === 'open' ? (
              <TextButton
                label="Why?"
                tone="secondary"
                onPress={() => {
                  setWhy(!why);
                }}
              />
            ) : null}
          </View>
          <AppText variant="body" numeric>
            {next.text}
          </AppText>
          {why && next.status === 'open' ? (
            <AppText variant="callout" color="text.secondary">
              {`${BLOCK_REVIEW_COPY.why}. ${BLOCK_REVIEW_COPY.whyText}`}
            </AppText>
          ) : null}
          {next.status === 'open' ? (
            <View style={{ gap: theme.space['2'] }}>
              <PrimaryButton label={BLOCK_REVIEW_COPY.apply} onPress={() => {
                run('apply', (id) => services.blockReview.applyNext(key, id));
              }} />
              <SecondaryButton label={BLOCK_REVIEW_COPY.skip} onPress={() => {
                run('skip', (id) => services.blockReview.skipNext(key, id));
              }} />
            </View>
          ) : next.status === 'applied' && next.made !== null ? (
            <View style={{ alignItems: 'flex-start' }}>
              <TextButton label={BLOCK_REVIEW_COPY.undo} onPress={() => {
                run('undo', (id) => services.blockReview.undoNext(key, id));
              }} />
            </View>
          ) : null}
        </View>
      ) : null}

      {note !== null ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={note} /> : null}

      {r.waiting && (next === null || next.status !== 'applied') ? (
        <View style={{ alignItems: 'flex-start' }}>
          <TextButton
            label={`${BLOCK_REVIEW_COPY.startNext} ›`}
            tone="secondary"
            onPress={() => {
              navigation.navigate('PlanSetup', { fromPlanId: r.planId });
            }}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
