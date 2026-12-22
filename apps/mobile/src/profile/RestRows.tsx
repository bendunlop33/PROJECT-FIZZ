import { useCallback, useRef, useState } from 'react';

import { restDefaultsOf, restTimesView } from '@fizz/domain';
import type { TrainingChange, TrainingProfile } from '@fizz/schemas';

import { newUuid } from '../device/runtime';
import { useDataChanged, useServices } from '../shell/context';
import { Group, StepRow } from '../ui';

/**
 * Ben's default rests (Ben, 28 Oct), read and written in one place for Profile › Rest and Plan setup. Each tap is one
 * versioned write on the training profile (Your data, op ID, rule 5); a stale write shows the newer values. New drafts
 * and future workouts use them; an open workout and done sets keep theirs (rule 2).
 */
export function useRestTimes(onSaved?: () => void) {
  const services = useServices();
  const changed = useDataChanged();
  const [profile, setProfile] = useState<TrainingProfile | null | 'error'>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const load = useCallback(() => {
    void services.training
      .snapshot()
      .then((s) => {
        setProfile(s?.profile ?? 'error');
      })
      .catch(() => {
        setProfile('error');
      });
  }, [services]);

  async function save(change: TrainingChange) {
    if (profile === null || profile === 'error' || busy.current) return;
    busy.current = true;
    try {
      const r = await services.training.change(change, profile.version, newUuid());
      setFailed(!r.ok);
      if (r.ok) {
        setProfile(r.profile);
        changed();
        onSaved?.();
      } else if (r.profile !== null) setProfile(r.profile);
    } finally {
      busy.current = false;
    }
  }

  return { profile, failed, load, save };
}

/** The seven rests: `Main lift … − 3:00 +`, 15 s steps, 0:30 to 6:00. The domain gives every value. */
export function RestRows({ profile, onChange }: { profile: TrainingProfile; onChange: (change: TrainingChange) => void }) {
  return (
    <Group>
      {restTimesView(restDefaultsOf(profile)).rows.map((row) => (
        <StepRow
          key={row.key}
          title={row.label}
          valueText={row.text}
          canMinus={row.down !== null}
          canPlus={row.up !== null}
          onStep={(d) => {
            const seconds = d > 0 ? row.up : row.down;
            if (seconds !== null) onChange({ kind: 'rest_default', key: row.key, seconds });
          }}
        />
      ))}
    </Group>
  );
}
