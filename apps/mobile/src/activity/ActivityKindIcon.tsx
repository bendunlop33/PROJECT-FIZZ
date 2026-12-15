import type { MonthActivityKind } from '@fizz/domain';

import { Icon, type SymbolName } from '../ui';
import type { ColorToken } from '../theme/tokens';

/**
 * One icon per activity kind (Ben, 7 Dec), reused wherever a kind needs drawing: the Month calendar grid and
 * legend today; the activity feed later (name this file, don't rebuild it). SF Symbols through `Icon` (no new
 * artwork): `gym` for a finished strength workout, else the logged activity's kind. Only the kinds the schema
 * has (`ActivityKind`): run, ride, swim, sport, other; no walk, ski or row (Ben confirmed he doesn't log those).
 */

export const ACTIVITY_KIND_SYMBOL: Readonly<Record<MonthActivityKind, SymbolName>> = {
  gym: 'dumbbell.fill',
  run: 'figure.run',
  ride: 'bicycle',
  swim: 'figure.pool.swim',
  sport: 'sportscourt.fill',
  other: 'circle.fill',
};

export function ActivityKindIcon({ kind, size = 16, color = 'text.primary' }: { kind: MonthActivityKind; size?: number; color?: ColorToken }) {
  return <Icon name={ACTIVITY_KIND_SYMBOL[kind]} size={size} color={color} />;
}
