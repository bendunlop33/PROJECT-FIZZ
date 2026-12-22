/**
 * (22 Dec) How often a finished workout's review was tried by itself, so a call that keeps failing doesn't use up Ben's
 * plan: at most 3 tries, 15 minutes and then 3 hours after a failure. Being offline or not connected doesn't count.
 * A small file on this phone, not training data: never in a backup, so it makes no difference to one.
 */
import { toMs } from '@fizz/domain';
import type { ZonedTimestamp } from '@fizz/schemas';

import type { TextFile } from '../backup/backup-service';

export const REVIEW_ATTEMPTS_FILE = 'review-attempts.json';
export const REVIEW_ATTEMPTS = { max: 3, waitMs: [15 * 60_000, 3 * 3_600_000] } as const;
const KEEP_MS = 3 * 86_400_000;

interface Tries {
  n: number;
  atMs: number;
  /** False while a try is out: a force-close then may try again at once. */
  failed: boolean;
}

function parse(text: string | null): Record<string, Tries> {
  try {
    const json = JSON.parse(text ?? '{}') as unknown;
    if (typeof json !== 'object' || json === null) return {};
    return Object.fromEntries(Object.entries(json as Record<string, Partial<Tries> | null>).flatMap(([id, t]) => (typeof t?.n === 'number' && typeof t.atMs === 'number' ? [[id, { n: t.n, atMs: t.atMs, failed: t.failed === true }]] : [])));
  } catch {
    return {};
  }
}

export function createReviewAttempts(file: TextFile, now: () => ZonedTimestamp) {
  let tries: Record<string, Tries> | null = null;
  const read = async (): Promise<Record<string, Tries>> => (tries ??= parse(await file.read().catch(() => null)));
  async function write(id: string, next: Tries | null): Promise<void> {
    const nowMs = toMs(now().utc);
    const all = Object.entries(await read()).filter(([k, t]) => k !== id && nowMs - t.atMs < KEEP_MS);
    tries = Object.fromEntries(next === null ? all : [...all, [id, next]]);
    await file.write(JSON.stringify(tries)).catch(() => undefined);
  }
  return {
    /** Whether an automatic try may run now. */
    async due(sessionId: string): Promise<boolean> {
      const t = (await read())[sessionId];
      if (t === undefined) return true;
      if (t.n >= REVIEW_ATTEMPTS.max) return false;
      return !t.failed || toMs(now().utc) - t.atMs >= (REVIEW_ATTEMPTS.waitMs[t.n - 1] ?? 0);
    },
    /** Before an automatic try goes out. */
    async started(sessionId: string): Promise<void> {
      const t = (await read())[sessionId];
      await write(sessionId, { n: (t?.n ?? 0) + 1, atMs: toMs(now().utc), failed: false });
    },
    /** `failed` keeps the count; `free` (offline, not connected) gives the try back; `done` forgets it. */
    async ended(sessionId: string, how: 'failed' | 'free' | 'done'): Promise<void> {
      const t = (await read())[sessionId];
      if (t === undefined) return;
      if (how === 'done' || (how === 'free' && t.n <= 1)) return write(sessionId, null);
      await write(sessionId, how === 'free' ? { ...t, n: t.n - 1 } : { ...t, atMs: toMs(now().utc), failed: true });
    },
  };
}

export type ReviewAttempts = ReturnType<typeof createReviewAttempts>;
