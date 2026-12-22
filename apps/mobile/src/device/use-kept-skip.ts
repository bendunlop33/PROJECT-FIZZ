import { useCallback } from 'react';

import { useDevicePrefs } from './DevicePrefsContext';

/**
 * (22 Dec) Ben's `Skip` on an offer or a proposal, kept on this phone so it stays skipped when its page opens again.
 * Nothing is written to his data: an offer changes nothing until Apply.
 */
export function useKeptSkips(): { isSkipped: (key: string) => boolean; skip: (key: string) => void } {
  const { prefs, update } = useDevicePrefs();
  const kept = prefs.reviewChanges;
  return {
    isSkipped: (key) => kept?.[key]?.status === 'skipped',
    skip: useCallback((key) => { update({ reviewChanges: { ...(kept ?? {}), [key]: { status: 'skipped' } } }); }, [kept, update]),
  };
}
