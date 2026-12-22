import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ActionSheetIOS, Alert, View } from 'react-native';

import { toMs } from '@fizz/domain';

import { deleteLeftoverView, finishLeftoverView } from '../../backup/data-domain-view';
import { describeBackupError, rollbackConfirmMessage, rollbackRowView } from '../../backup/restore-view';
import { useDevicePrefs } from '../../device/DevicePrefsContext';
import type { ProfileStackParams } from '../../navigation/types';
import { useDataChanged, useRelaunch, useScreenData, useServices } from '../../shell/context';
import { backupKeepView, KEEP_SAVE_FAILED } from '../../backup/status';
import { formatShortDate, formatWhen, formatWhenToday } from '../../format/dates';
import { formatCount, plural } from '../../format/numbers';
import { pausedLine } from '../../import/views';
import { useTheme } from '../../theme';
import { recentlyDeletedDataRow } from '../../history/delete-view';
import { AppText, DangerTextButton, Group, PrimaryButton, Row, Screen, SectionHeader, StatusLine, TextButton } from '../../ui';
import { BlockingCover } from './BlockingCover';
import { SaveCopyToFiles } from './SaveCopyToFiles';

const TONE = { done: 'done', info: 'info', warning: 'warning', progress: 'progress' } as const;

/** Copies shown before `Show all`. */
const SHOWN_COPIES = 2;

const TRIAL_RUN_STEPS =
  'Before real workouts: log a test workout, save a copy to Files, install the next build over the top, let one weekly refresh lapse and refresh again, then restore that copy here (Restore › Choose another file…). Steps are in the SideStore guide; GymSmarter can’t check them for you.';

/**
 * Backup (data-import-export.md §2.1; the look: build-22dec S5): when it last
 * backed up, `Back up now` and `Save to Files`, the copies on this phone, the
 * trial run, the quiet 30-day reminder, Restore, Check a backup and Undo last restore, FitNotes import
 * and Past imports, Export, and Delete my data / Reset coaching knowledge
 * (two danger buttons, each opening its own screen). After `Continue` on an
 * unfinished delete: one warning line with `Finish deleting` (review r2 S2).
 */
export function DataBackupScreen() {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const [showAll, setShowAll] = useState(false);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const [keepFailed, setKeepFailed] = useState(false);
  const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParams>>();
  const root = useNavigation();
  const relaunch = useRelaunch();
  const prefs = useDevicePrefs();
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [data] = useScreenData(async (s) => {
    const [status, blocked, undoBlocked, imports, leftover, layouts] = await Promise.all([
      s.backups.getStatus(),
      s.restore.blockedBy(),
      s.restore.undoBlockedBy(),
      s.imports.list(),
      s.data.leftover(),
      s.importLayouts.listLayouts(),
    ]);
    const recentlyDeleted = await s.history.recentlyDeletedCount();
    return { status, blocked, undoBlocked, imports, leftover, recentlyDeleted, rollback: s.restore.rollbackTarget(), savedLayouts: layouts.rows.length };
  });
  const now = services.now();

  async function backUpNow() {
    if (running) return;
    setRunning(true);
    setRunResult(null);
    const r = await services.backups.backUpOnPhone('manual');
    setRunning(false);
    setRunResult(r.ok ? { ok: true, text: `Backed up on this phone · ${formatWhen(toMs(r.record.createdAtUtc), toMs(now.utc), now.tz)}` } : { ok: false, text: `Last backup on this phone didn’t save. ${r.error}` });
    changed();
  }

  if (data.state !== 'ready') return <Screen quiet>{null}</Screen>;
  const { status, blocked, undoBlocked, imports, leftover, recentlyDeleted, rollback, savedLayouts } = data.value;
  const deletedRow = recentlyDeletedDataRow(recentlyDeleted);
  const leftoverView = leftover ? deleteLeftoverView(leftover) : null;

  function finishDeleting() {
    if (!leftoverView) return;
    Alert.alert(`${leftoverView.action}?`, leftoverView.confirmMessage, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: leftoverView.action,
        style: 'destructive',
        onPress: () => {
          setFinishing(true);
          setFinishError(null);
          void services.data
            .finishLeftover()
            .catch((e: unknown) => ({ ok: false as const, step: leftover?.step ?? ('database' as const), message: e instanceof Error ? e.message : String(e) }))
            .then((r) => {
              const view = finishLeftoverView(r);
              if (view.relaunch) {
                // Settings files may be gone: never write this phone's prefs back (as Delete).
                prefs.clear();
                relaunch();
                return;
              }
              setFinishing(false);
              setFinishError(view.line);
              changed();
            });
        },
      },
    ]);
  }
  const pausedImport = imports.find((p) => p.state === 'paused') ?? null;
  const undoRow = rollbackRowView(rollback, { nowMs: toMs(now.utc), tz: now.tz });

  function undoRestore() {
    if (!undoRow || rollback.last === null) return;
    Alert.alert(`${undoRow.title}?`, rollbackConfirmMessage(undoRow, rollback.last.reason), [
      { text: 'Cancel', style: 'cancel' },
      {
        text: undoRow.title,
        onPress: () => {
          setUndoing(true);
          setUndoError(null);
          // Any throw dismisses the cover with a message (review S3).
          void services.restore
            .undo()
            .catch((e: unknown) => ({ ok: false as const, reason: 'failed' as const, error: { code: 'restore_failed' as const, message: e instanceof Error ? e.message : String(e) } }))
            .then((r) => {
              if (r.ok) {
                relaunch();
                return;
              }
              setUndoing(false);
              setUndoError(r.reason === 'workout_unfinished' ? `Finish or discard your workout first (${r.block.title}).` : describeBackupError(r.error));
            });
        },
      },
    ]);
  }
  const on = status.onPhone.line;
  const off = status.offPhone.line;
  const keepView = backupKeepView(status.keep);

  /** `Keep 7 / 14 / 30 / All copies` (DX9): an action sheet; applies at the next backup. */
  function chooseKeep() {
    const options = [...keepView.choices.map((c) => (c.keep === null ? 'Keep all copies' : `Keep ${c.label} copies`)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: options.length - 1 }, (i) => {
      const choice = keepView.choices[i];
      if (!choice || choice.selected) return;
      setKeepFailed(false);
      void services.backups
        .setKeep(choice.keep)
        .catch(() => false)
        .then((ok) => {
          if (!ok) setKeepFailed(true);
          changed();
        });
    });
  }

  const copies = showAll ? status.copiesOnPhone : status.copiesOnPhone.slice(0, SHOWN_COPIES);
  const unfinished = blocked ? `Finish or discard your workout first (${blocked.title})` : null;

  /** The install trial run (ADR 0004): its steps on a tap, and `Mark as done`. */
  function trialRun() {
    if (status.trialRunDoneAtUtc !== null) return;
    Alert.alert('Trial run', TRIAL_RUN_STEPS, [
      { text: 'Close', style: 'cancel' },
      {
        text: 'Mark as done',
        onPress: () =>
          void services.backups.markTrialRunDone().then(() => {
            changed();
          }),
      },
    ]);
  }

  return (
    <Screen quiet>
      <View style={{ gap: theme.space['3'] }}>
        {on.tone === 'warning' ? (
          <StatusLine icon={on.icon} tone={TONE[on.tone]} text={on.text} detail={on.detail} />
        ) : (
          <AppText variant="callout" color="text.secondary" numeric>
            {status.onPhone.state === 'backed_up' && status.onPhone.lastSuccess !== null ? `Last backup ${formatWhenToday(toMs(status.onPhone.lastSuccess.createdAtUtc), toMs(now.utc), now.tz).replace(/^Today/, 'today')}` : status.onPhone.lastSuccess === null ? 'No backup yet' : on.text}
          </AppText>
        )}
        <SaveCopyToFiles variant="beside" label="Save to Files" lead={<PrimaryButton label={running ? 'Backing up…' : 'Back up now'} busy={running} onPress={() => void backUpNow()} />} />
        {runResult ? <StatusLine icon={runResult.ok ? 'iphone' : 'exclamationmark.triangle'} tone={runResult.ok ? 'done' : 'warning'} text={runResult.text} /> : null}
        <StatusLine
          icon={off.icon}
          tone={TONE[off.tone]}
          text={off.text}
          detail={off.detail}
          action={
            status.offPhone.state === 'reminder' ? (
              <TextButton
                label="Not now"
                tone="secondary"
                onPress={() =>
                  void services.backups.dismissOffPhoneReminder().then(() => {
                    changed();
                  })
                }
              />
            ) : undefined
          }
        />
      </View>

      {status.manifestProblem ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={status.manifestProblem} /> : null}
      {leftoverView ? (
        <StatusLine
          icon="exclamationmark.triangle"
          tone="warning"
          text={finishError ?? leftoverView.line}
          action={<TextButton label={leftoverView.action} onPress={finishDeleting} disabled={finishing} />}
        />
      ) : null}
      <BlockingCover visible={finishing} title="Deleting…" lines={[{ text: 'Coaching knowledge kept', done: true }]} />

      <SectionHeader title="On this phone" />
      <Group>
        <Row title="Keep" value={status.keep === null ? 'All' : `Last ${String(status.keep)}`} onPress={chooseKeep} />
        {copies.map((f) => (
          <Row
            key={f.fileName}
            title={formatWhenToday(toMs(f.createdAtUtc), toMs(now.utc), now.tz)}
            value={plural(f.finishedWorkouts, 'workout', 'workouts')}
            subtitle={showAll ? `${f.kind === 'automatic' ? 'Automatic' : 'Made by you'} · ${formatCount(Math.ceil(f.textLength / 1024))} KB` : null}
            {...(f.integrityOk ? {} : { secondLine: 'Can’t be restored (damaged records)', icon: 'exclamationmark.triangle' as const, iconColor: 'status.warning' as const })}
          />
        ))}
        {status.copiesOnPhone.length > SHOWN_COPIES ? (
          <Row
            title={showAll ? 'Show fewer' : 'Show all'}
            chevron={false}
            onPress={() => {
              setShowAll((v) => !v);
            }}
          />
        ) : null}
      </Group>
      {keepFailed ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={KEEP_SAVE_FAILED} /> : null}
      {/* D3, shown once and always (review S3): phone backups made after a Files copy are still at risk. */}
      <AppText variant="callout" color="text.secondary">
        Lost if the app is deleted or signed with another Apple ID. Save a copy to Files.
      </AppText>

      <SectionHeader title="Move data" />
      <Group>
        <Row
          title="Restore"
          subtitle={unfinished}
          disabled={blocked !== null}
          onPress={() => {
            navigation.navigate('Restore', { mode: 'restore' });
          }}
        />
        <Row
          title="Check a backup"
          onPress={() => {
            navigation.navigate('Restore', { mode: 'check' });
          }}
        />
        {undoRow ? (
          <Row
            title={undoRow.title}
            subtitle={undoBlocked ? `Finish or discard your workout first (${undoBlocked.title})` : blocked ? `${undoRow.subtitle}. The unfinished workout came with the restored data and stays in it.` : undoRow.subtitle}
            disabled={undoBlocked !== null || undoing}
            onPress={undoRestore}
          />
        ) : null}
        <Row
          title="Import history"
          subtitle={unfinished ?? (pausedImport ? pausedLine(pausedImport) : null)}
          onPress={() => {
            navigation.navigate('ImportHistory');
          }}
        />
        {imports.length > 0 ? (
          <Row
            title="Past imports"
            value={String(imports.length)}
            onPress={() => {
              navigation.navigate('PastImports');
            }}
          />
        ) : null}
        {savedLayouts > 0 ? (
          <Row
            title="Saved import layouts"
            value={String(savedLayouts)}
            onPress={() => {
              navigation.navigate('SavedLayouts');
            }}
          />
        ) : null}
        <Row
          title="Export"
          onPress={() => {
            navigation.navigate('Export');
          }}
        />
      </Group>
      {undoError ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={undoError} /> : null}
      <BlockingCover visible={undoing} title="Switching back…" lines={[{ text: undoRow?.subtitle ?? 'Switching databases', done: false }]} />

      <SectionHeader title="More" />
      <Group>
        {/* Recently deleted (delete-workouts §2.5): always present; `None` isn't tappable. */}
        <Row
          title={deletedRow.title}
          value={deletedRow.value}
          {...(deletedRow.opens
            ? {
                onPress: () => {
                  root.navigate('RecentlyDeleted');
                },
              }
            : {})}
        />
        <Row title="Trial run" value={status.trialRunDoneAtUtc === null ? 'Not done' : formatShortDate(toMs(status.trialRunDoneAtUtc), now.tz)} {...(status.trialRunDoneAtUtc === null ? { onPress: trialRun } : {})} />
      </Group>

      {/* Destructive last, in red; each opens its own screen with a confirm. */}
      <View style={{ gap: theme.space['4'], marginTop: theme.space['4'], borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: theme.space['3'] }}>
        <DangerTextButton
          label="Reset coaching knowledge"
          onPress={() => {
            navigation.navigate('ResetKnowledge');
          }}
        />
        <DangerTextButton
          label="Delete my data"
          onPress={() => {
            navigation.navigate('DeleteMyData');
          }}
        />
      </View>
    </Screen>
  );
}
