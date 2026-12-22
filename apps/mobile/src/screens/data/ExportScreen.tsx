import { useState } from 'react';
import { View } from 'react-native';

import type { ExportKind } from '../../backup/data-domain-service';
import { pickBackupFolder, shareTextFile } from '../../device/files';
import { plural } from '../../format/numbers';
import { useScreenData, useServices } from '../../shell/context';
import { useTheme } from '../../theme';
import { ChoiceCard, InfoLine, PrimaryButton, Screen, StatusLine, TextButton } from '../../ui';

/**
 * `Export` (data-import-export §2.6, §3.5, §4.4; CSV: build-22dec S5): every
 * logged set as a spreadsheet file, `My data` as full JSON, or `Coaching
 * knowledge` with nothing about Ben (rule 10). The CSV goes to the share
 * sheet (or a Files folder); the JSON files go to a folder, as `Save to
 * Files` does. A folder save is claimed only after the file read back
 * correctly. All of it works offline. With nothing in the choice, Export is
 * disabled (§3.5).
 */
export function ExportScreen() {
  const theme = useTheme();
  const services = useServices();
  const [kind, setKind] = useState<ExportKind>('workouts_csv');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [data] = useScreenData(async (s) => ({ domains: await s.data.counts(), history: await s.yourData.counts() }));
  const counts = data.state === 'ready' ? data.value : null;
  const amount = counts === null ? null : { workouts_csv: counts.history.loggedSets, your_data: counts.domains.yourData.records, coaching_knowledge: counts.domains.coachingKnowledge.records }[kind];
  const empty = amount === 0;

  const choose = (k: ExportKind) => {
    setKind(k);
    setResult(null);
  };
  /** A workout whose records can't be read isn't in the file: said, never hidden. */
  const missing = (n: number) => (n === 0 ? '' : ` · ${plural(n, 'workout', 'workouts')} couldn’t be read`);

  async function run(work: () => Promise<{ ok: boolean; text: string } | null>) {
    if (busy || empty) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(await work());
    } catch (e) {
      setResult({ ok: false, text: `Couldn’t export: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  }

  const toFolder = () =>
    run(async () => {
      const picked = await pickBackupFolder();
      if (picked.kind === 'cancelled') return null;
      if (picked.kind === 'failed') return { ok: false, text: `Couldn’t open the folder picker: ${picked.message}.` };
      const r = await services.data.saveExportTo(picked.destination, kind);
      return r.ok ? { ok: r.unreadable === 0, text: `Saved to Files · ${r.destinationLabel}${missing(r.unreadable)}` } : { ok: false, text: r.message };
    });

  const share = () =>
    run(async () => {
      const r = await services.data.shareExport(shareTextFile, kind);
      if (!r.ok) return { ok: false, text: r.message };
      if (r.unreadable > 0) return { ok: false, text: `${r.shared ? 'Shared' : 'Not shared'}${missing(r.unreadable)}` };
      return r.shared ? { ok: true, text: 'Shared' } : null;
    });

  const csv = kind === 'workouts_csv';
  return (
    <Screen quiet footer={<PrimaryButton label={busy ? 'Preparing…' : 'Export'} busy={busy} disabled={busy || empty || counts === null} onPress={() => void (csv ? share() : toFolder())} />}>
      <View style={{ gap: theme.space['2'] }} accessibilityRole="radiogroup">
        <ChoiceCard
          title="Workouts (CSV)"
          subtitle={counts === null ? null : `${plural(counts.history.finishedWorkouts, 'workout', 'workouts')}, ${plural(counts.history.loggedSets, 'set', 'sets')}`}
          selected={csv}
          onPress={() => {
            choose('workouts_csv');
          }}
        />
        <ChoiceCard
          title="My data (JSON)"
          selected={kind === 'your_data'}
          onPress={() => {
            choose('your_data');
          }}
        />
        <ChoiceCard
          title="Coaching knowledge (JSON)"
          subtitle={counts === null ? null : plural(counts.history.exercises, 'exercise', 'exercises')}
          selected={kind === 'coaching_knowledge'}
          onPress={() => {
            choose('coaching_knowledge');
          }}
        />
      </View>
      {csv ? <TextButton label="Save to Files" tone="secondary" disabled={busy || empty || counts === null} onPress={() => void toFolder()} /> : null}
      <InfoLine text="Not a backup" variant="callout" info="Exports can’t be restored into GymSmarter. Use Backup › Save to Files for that." infoLabel="About exports" />
      {empty ? <StatusLine icon="info.circle" tone="info" text="Nothing to export" /> : null}
      {result ? <StatusLine icon={result.ok ? 'checkmark.circle.fill' : 'exclamationmark.triangle'} tone={result.ok ? 'done' : 'warning'} text={result.text} /> : null}
    </Screen>
  );
}
