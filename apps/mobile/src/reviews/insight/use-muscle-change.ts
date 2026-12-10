import { useCallback, useEffect, useRef, useState } from 'react';

import { useDevicePrefs } from '../../device/DevicePrefsContext';
import { newUuid } from '../../device/runtime';
import { useDataChanged, useDataVersion, useServices } from '../../shell/context';
import type { ChangeState } from './InsightReview';

/**
 * (Ben, 7 Dec) The review's `+2 biceps sets` change: a proposal from the Rebalance engine's own numbers
 * (`planMuscles.setsProposal`), applied through its versioned, idempotent plan edit (a stale Apply is refused and the row
 * says so, rule 5) and undone through the plan edit's Undo. Applied and Skipped are remembered on this phone per review.
 * Nothing applies until Apply is tapped.
 */
export function useMuscleChange(reviewKey: string, wanted: boolean) {
  const services = useServices();
  const changed = useDataChanged();
  const version = useDataVersion();
  const { prefs, update } = useDevicePrefs();
  const [proposal, setProposal] = useState<Awaited<ReturnType<typeof services.planMuscles.setsProposal>>>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const ops = useRef(new Map<string, string>());
  const key = `${reviewKey}:muscles`;
  const stored = prefs.reviewChanges?.[key];

  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    void services.planMuscles
      .setsProposal()
      .then((p) => {
        if (live) setProposal(p);
      })
      .catch(() => {
        if (live) setProposal(null);
      });
    return () => {
      live = false;
    };
  }, [services, wanted, version]);

  const op = (k: string): string => {
    const have = ops.current.get(k);
    if (have !== undefined) return have;
    const id = newUuid();
    ops.current.set(k, id);
    return id;
  };
  const remember = useCallback(
    (next: { status: 'applied' | 'skipped'; planId?: string; version?: number } | null) => {
      const rest = Object.fromEntries(Object.entries(prefs.reviewChanges ?? {}).filter(([k]) => k !== key));
      update({ reviewChanges: next === null ? rest : { ...rest, [key]: next } });
    },
    [key, prefs.reviewChanges, update],
  );

  const state: ChangeState = stale ? 'stale' : (stored?.status ?? 'open');
  const visible = wanted && (proposal !== null || stored !== undefined);

  return {
    visible,
    text: proposal?.text ?? null,
    state,
    busy,
    apply: () => {
      if (proposal === null || busy) return;
      setBusy(true);
      void services.planMuscles
        .apply({ planId: proposal.planId, expectedVersion: proposal.expectedVersion, rejected: [], opId: op('apply') })
        .then((o) => {
          if (o.ok) {
            ops.current.delete('apply');
            remember({ status: 'applied', planId: o.planId, version: o.version });
            changed();
          } else if (o.reason === 'stale' || o.reason === 'changed_since') setStale(true);
        })
        .catch(() => undefined)
        .finally(() => {
          setBusy(false);
        });
    },
    skip: () => {
      remember({ status: 'skipped' });
    },
    undo: () => {
      if (stored === undefined || busy) return;
      if (stored.status === 'skipped' || stored.planId === undefined || stored.version === undefined) {
        remember(null);
        return;
      }
      setBusy(true);
      void services.planMuscles
        .undo({ planId: stored.planId, expectedVersion: stored.version, opId: op('undo') })
        .then((o) => {
          if (o.ok) {
            ops.current.delete('undo');
            remember(null);
            changed();
          } else setStale(true);
        })
        .catch(() => undefined)
        .finally(() => {
          setBusy(false);
        });
    },
    /** Pull the latest after `Out of date`. */
    refresh: () => {
      setStale(false);
      changed();
    },
  };
}
