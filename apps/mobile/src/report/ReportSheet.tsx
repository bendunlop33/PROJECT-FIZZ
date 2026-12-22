import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { PAIN_PROFESSIONAL_TEXT, PAIN_RED_FLAG_TEXT, REPORT_COPY as C } from '@fizz/domain';

import { newUuid } from '../device/runtime';
import { useServices } from '../shell/context';
import { useTheme } from '../theme';
import { AppText, BottomCard, Icon, PrimaryButton, SecondaryButton, StatusLine } from '../ui';

/**
 * (Ben, 22 Dec) `Pain or illness`, the one entry for both, in the workout and before starting: an exercise that hurts
 * (its pain flag, rule 9), `Not sure where` (every exercise is held) or `Ill today` (then Skip workout or Train anyway).
 * Local writes, no AI, never a diagnosis; each has Undo in its toast.
 */
export interface ReportExercise {
  exerciseId: string;
  name: string;
}

export interface ReportSheetProps {
  /** The open workout; null before starting. */
  sessionId: string | null;
  exercises: readonly ReportExercise[];
  /** The movement's flag (the page's own write and toast). */
  onMovement: (e: ReportExercise) => void;
  onToast: (t: { text: string; onUndo: (() => void) | null }) => void;
  onChanged: () => void;
  /** `Skip workout` went through. */
  onSkipped: () => void;
}

export function useReportSheet(p: ReportSheetProps): { open: () => void; sheet: ReactNode } {
  const services = useServices();
  const theme = useTheme();
  const [step, setStep] = useState<'closed' | 'list' | 'ill'>('closed');
  // What shows while the card slides away.
  const [shown, setShown] = useState<'list' | 'ill'>('list');
  const [said, setSaid] = useState<{ ill: boolean; pain: boolean }>({ ill: false, pain: false });
  const [canSkip, setCanSkip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** `Ill today`'s toast, shown once he chose to train anyway (or closed the card). */
  const pending = useRef<Parameters<ReportSheetProps['onToast']>[0] | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const show = (next: 'list' | 'ill') => {
    setShown(next);
    setStep(next);
  };
  const close = () => {
    setStep('closed');
    const toast = pending.current;
    pending.current = null;
    if (toast !== null) p.onToast(toast);
  };

  function open() {
    setError(null);
    show('list');
    void Promise.all([services.checkIns.said(p.sessionId), p.sessionId === null ? Promise.resolve(true) : services.checkIns.canSkipWorkout(p.sessionId)])
      .then(([now, skip]) => {
        if (!alive.current) return;
        setSaid({ ill: now.ill, pain: now.pain });
        setCanSkip(skip);
      })
      .catch(() => undefined);
  }

  async function guarded(run: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await run();
    } finally {
      busy.current = false;
    }
  }

  const say = (what: 'ill' | 'pain') =>
    guarded(async () => {
      const r = await services.checkIns.say({ what, sessionId: p.sessionId, opId: newUuid() });
      if (!r.ok) {
        setError(r.message);
        return;
      }
      p.onChanged();
      const before = r.before;
      const toast = {
        text: what === 'ill' ? C.ill : `Pain · ${C.notSure.toLowerCase()}`,
        onUndo: before === null ? null : () => void services.checkIns.takeBack(before, newUuid()).then(() => { p.onChanged(); }),
      };
      pending.current = toast;
      if (what === 'ill' && canSkip) show('ill');
      else close();
    });

  const skip = () =>
    guarded(async () => {
      const opId = newUuid();
      if (p.sessionId !== null) {
        const r = await services.checkIns.skipWorkoutFrom({ sessionId: p.sessionId, opId });
        if (!r.ok) {
          setError(r.message);
          return;
        }
      } else {
        const { checkIn } = await services.checkIns.said(null);
        const r = checkIn === null ? null : await services.checkIns.update(checkIn.id, { outcome: 'skipped_workout' }, checkIn.version, opId);
        if (r?.ok !== true) {
          setError('Not saved. Try again.');
          return;
        }
      }
      pending.current = null;
      close();
      p.onChanged();
      p.onSkipped();
    });

  const row = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: theme.space['3'], borderBottomWidth: theme.dividerWidth, borderColor: theme.colors['border.divider'], opacity: pressed ? 0.6 : 1 })}
    >
      <AppText variant="body" style={{ flex: 1 }}>
        {label}
      </AppText>
      {on ? <Icon name="checkmark" size={16} color="text.primary" /> : null}
    </Pressable>
  );

  const sheet = (
    <BottomCard
      visible={step !== 'closed'}
      onClose={close}
      footer={
        shown === 'ill' ? (
          <>
            <PrimaryButton label={C.skipWorkout} onPress={() => void skip()} />
            <SecondaryButton label={C.trainAnyway} onPress={close} />
          </>
        ) : null
      }
    >
      <AppText variant="title2" accessibilityRole="header">
        {shown === 'ill' ? C.ill : C.title}
      </AppText>
      {error !== null ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={error} /> : null}
      {shown === 'ill' ? null : (
        <View>
          {p.exercises.map((e) =>
            row(e.exerciseId, e.name, false, () => {
              close();
              p.onMovement(e);
            }),
          )}
          {row('pain', C.notSure, said.pain, () => void say('pain'))}
          {row('ill', C.ill, said.ill, () => void say('ill'))}
          <View style={{ paddingTop: theme.space['3'], gap: theme.space['1'] }}>
            <AppText variant="callout" color="text.secondary">
              {PAIN_PROFESSIONAL_TEXT}
            </AppText>
            <AppText variant="callout" color="text.secondary">
              {PAIN_RED_FLAG_TEXT}
            </AppText>
          </View>
        </View>
      )}
    </BottomCard>
  );
  return { open, sheet };
}
