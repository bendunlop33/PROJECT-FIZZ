import { painHeldToday, toIso, toMs } from '@fizz/domain';
import type { Store } from '@fizz/persistence';

const DAY_MS = 86_400_000;

/** Whether pain with no movement chosen holds the whole of a workout started today (rule 9). Local reads; unread: not held. */
export async function readPainHeldToday(repos: Store['repos'], ownerId: string, today: string, nowUtc: string): Promise<boolean> {
  try {
    const [reports, last] = await Promise.all([repos.checkIns.listSince(ownerId, toIso(toMs(nowUtc) - DAY_MS)), repos.sessions.latestFinished(ownerId)]);
    const linked = last?.session.checkIn?.kind === 'answered' ? await repos.checkIns.get(last.session.checkIn.checkInId) : null;
    return painHeldToday(reports, today, linked);
  } catch {
    return false;
  }
}
