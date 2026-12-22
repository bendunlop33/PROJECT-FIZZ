import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type AccessibilityActionEvent } from 'react-native';

import type { EffortChoice } from '@fizz/schemas';

import { newUuid } from '../device/runtime';
import { useTheme } from '../theme';
import { AppText, BottomCard, Icon, PrimaryButton, TextButton } from '../ui';
import { createAfterDismiss } from '../workout/after-dismiss';
import { EFFORTS, FULL_PLAN, openingPick, setRest, START_COPY, startSheetView, stepTime, type StartChosen, type StartModel, type StartPick } from './start-model';

/** What a page does on the sheet's Start. `opId` is one per opening, so a second tap or a retry is the same start. */
export type StartBegin = (chosen: StartChosen | undefined, opId: string) => Promise<{ ok: true; /** Runs once the sheet has gone (the workout is a full-screen modal). */ go: () => void } | { ok: false; message: string; /** The page moved on: the sheet closes and the page says so. */ close?: boolean }>;

/**
 * (Ben, 22 Dec) The Start sheet, one for every start of a planned, built or repeated workout. `open` shows it from what
 * the page has read (nothing is written until Start); a workout with no model starts straight away, never a dead button.
 */
export function useStartSheet(): { open: (model: StartModel | null, begin: StartBegin, onRefused: (message: string) => void) => void; visible: boolean; sheet: ReactNode } {
  const [state, setState] = useState<{ model: StartModel; begin: StartBegin; onRefused: (message: string) => void; opId: string } | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const going = useRef(false);
  const [after] = useState(() => createAfterDismiss());

  const run = useCallback(async (begin: StartBegin, chosen: StartChosen | undefined, opId: string, onRefused: (message: string) => void, inSheet: boolean) => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    setError(null);
    let leaving = false;
    try {
      const r = await begin(chosen, opId).catch((e: unknown) => ({ ok: false as const, message: `Couldn’t start the workout: ${e instanceof Error ? e.message : String(e)}` }));
      if (r.ok) {
        if (!inSheet) r.go();
        else {
          // Busy until the page has moved on: a tap on the closing sheet does nothing.
          leaving = true;
          const { go } = r;
          after.arm(() => {
            going.current = false;
            setBusy(false);
            go();
          });
          setVisible(false);
        }
      }
      else if (inSheet && !('close' in r && r.close === true)) setError(r.message);
      else {
        setVisible(false);
        onRefused(r.message);
      }
    } finally {
      if (!leaving) {
        going.current = false;
        setBusy(false);
      }
    }
  }, [after]);

  const open = useCallback(
    (model: StartModel | null, begin: StartBegin, onRefused: (message: string) => void) => {
      if (going.current) return;
      const opId = newUuid();
      if (model === null) {
        void run(begin, undefined, opId, onRefused, false);
        return;
      }
      setError(null);
      setState({ model, begin, onRefused, opId });
      setVisible(true);
    },
    [run],
  );

  const sheet =
    state === null ? null : (
      <StartSheet
        key={state.opId}
        visible={visible}
        model={state.model}
        busy={busy}
        error={error}
        onClose={() => {
          if (!going.current) setVisible(false);
        }}
        onDismissed={after.dismissed}
        onStart={(chosen) => void run(state.begin, chosen, state.opId, state.onRefused, true)}
      />
    );
  return { open, visible, sheet };
}

export function StartSheet({ visible, model, busy, error, onClose, onDismissed, onStart }: { visible: boolean; model: StartModel; busy: boolean; error: string | null; onClose: () => void; onDismissed?: () => void; onStart: (chosen: StartChosen | undefined) => void }) {
  const theme = useTheme();
  const [pick, setPick] = useState<StartPick>(() => openingPick(model));
  const [rests, setRests] = useState(false);
  const [listHeight, setListHeight] = useState(0);
  const v = useMemo(() => startSheetView(model, pick), [model, pick]);
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, flexWrap: 'wrap' as const, columnGap: theme.space['3'], minHeight: 48 };
  // What changed; with nothing changed, why Harder can't be picked.
  const note = v.line ?? (v.harder.why === null ? null : `${START_COPY.efforts.harder}: ${v.harder.why}`);

  return (
    <BottomCard visible={visible} onClose={onClose} {...(onDismissed ? { onDismissed } : {})} footer={<PrimaryButton label={START_COPY.start} busy={busy} onPress={() => { onStart(v.chosen.workout === null && v.chosen.choice === null ? undefined : v.chosen); }} />}>
      <View style={{ gap: theme.space['3'] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'], minHeight: 44 }}>
          <AppText variant="title2" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {v.title}
          </AppText>
          {v.canReset ? <TextButton label={START_COPY.reset} tone="secondary" onPress={() => { setPick(FULL_PLAN); }} /> : null}
        </View>
        <EffortPicker value={v.effort} harderOff={v.harder.why} onChange={(effort) => { setPick((p) => ({ ...p, effort })); }} />
        <View>
          <View style={row}>
            <AppText variant="body">{START_COPY.time}</AppText>
            <Stepper label={START_COPY.minutes(v.minutes)} name={START_COPY.time} spoken={`${START_COPY.time}, about ${String(v.minutes)} minutes`} warn={v.over} onStep={(d) => { setPick((p) => stepTime(model, p, d)); }} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${START_COPY.rest}, ${v.rest.text}`}
            accessibilityState={{ expanded: rests }}
            onPress={() => { setRests((o) => !o); }}
            style={({ pressed }) => ({ ...row, opacity: pressed ? 0.7 : 1 })}
          >
            <AppText variant="body">{START_COPY.rest}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
              <AppText variant="body" color="text.secondary">
                {rests ? START_COPY.done : v.rest.text}
              </AppText>
              <Icon name={rests ? 'chevron.up' : 'chevron.down'} color="text.secondary" size={14} />
            </View>
          </Pressable>
        </View>
        {/* One line's height kept, so the list doesn't jump when something changes. */}
        <View accessibilityLiveRegion="polite" style={{ minHeight: theme.type.callout.lineHeight }}>
          {error !== null ? (
            <AppText variant="callout" color="status.warning">
              {error}
            </AppText>
          ) : note !== null ? (
            <AppText variant="callout" color="text.secondary" numeric>
              {note}
            </AppText>
          ) : null}
        </View>
        <View onLayout={(e) => { const h = e.nativeEvent.layout.height; setListHeight((x) => Math.max(x, h)); }} style={{ minHeight: listHeight }}>
          {rests
            ? v.rest.rows.map((r) => (
                <View key={r.key} style={row}>
                  <AppText variant="body">{r.label}</AppText>
                  <Stepper
                    label={r.text}
                    name={`${r.label} rest`}
                    spoken={`${r.label} rest, ${r.text}`}
                    onStep={(d) => {
                      const to = d < 0 ? r.down : r.up;
                      if (to !== null) setPick((p) => setRest(p, r.key, to));
                    }}
                  />
                </View>
              ))
            : v.list.map((r) => (
                <View key={r.key} accessible accessibilityLabel={r.accessibilityLabel} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.space['3'], paddingVertical: 6 }}>
                  <AppText variant="body" style={{ flexShrink: 1 }}>
                    {r.name}
                  </AppText>
                  <AppText variant="body" color="text.secondary" numeric>
                    {r.value}
                  </AppText>
                </View>
              ))}
        </View>
      </View>
    </BottomCard>
  );
}

function EffortPicker({ value, harderOff, onChange }: { value: EffortChoice; harderOff: string | null; onChange: (e: EffortChoice) => void }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={START_COPY.effort} style={{ flexDirection: 'row', backgroundColor: theme.colors['bg.raised'], borderRadius: theme.radius.md, padding: 3 }}>
      {EFFORTS.map((e) => {
        const on = e === value;
        const off = e === 'harder' && harderOff !== null;
        const label = START_COPY.efforts[e];
        return (
          <Pressable
            key={e}
            accessibilityRole="radio"
            accessibilityLabel={off ? `${label}, ${harderOff}` : label}
            accessibilityState={{ checked: on, disabled: off }}
            disabled={off}
            onPress={() => { onChange(e); }}
            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.md - 3, paddingHorizontal: 2, backgroundColor: on ? theme.colors[theme.scheme === 'dark' ? 'border.divider' : 'bg.surface'] : 'transparent' }}
          >
            <AppText variant="callout" color={off ? 'text.tertiary' : on ? 'text.primary' : 'text.secondary'} style={{ textAlign: 'center', fontWeight: on ? '600' : '400' }}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `− ~50 min +`: 44 pt buttons either side of the value; one adjustable element for VoiceOver. */
function Stepper({ label, name, spoken, warn = false, onStep }: { label: string; name: string; spoken: string; warn?: boolean; onStep: (d: -1 | 1) => void }) {
  const theme = useTheme();
  const btn = (d: -1 | 1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${d < 0 ? 'less' : 'more'}`} onPress={() => { onStep(d); }} style={({ pressed }) => ({ width: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <AppText variant="headline">{d < 0 ? '−' : '+'}</AppText>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors['bg.raised'], borderRadius: theme.radius.md }}>
      {btn(-1)}
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={spoken}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e: AccessibilityActionEvent) => {
          onStep(e.nativeEvent.actionName === 'increment' ? 1 : -1);
        }}
      >
        <AppText variant="body" numeric color={warn ? 'status.warning' : 'text.primary'} style={{ minWidth: 78, textAlign: 'center' }}>
          {label}
        </AppText>
      </View>
      {btn(1)}
    </View>
  );
}
