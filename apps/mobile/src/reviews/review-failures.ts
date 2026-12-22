/**
 * (22 Dec, build 789) Why the last reviews failed, for App status and its `Copy or share`: the kind, the field or rule,
 * sizes, how long it took and the build. Never the coach's words or Ben's data. A small file on this phone: not in a
 * backup, sent nowhere, removed by Delete my data.
 */
import type { ReviewFailure } from '@fizz/coach';
import { toMs } from '@fizz/domain';
import type { ZonedTimestamp } from '@fizz/schemas';

import type { TextFile } from '../backup/backup-service';

export const REVIEW_FAILURES_FILE = 'review-failures.json';
const KEEP = 5;

export interface ReviewFailureRecord extends ReviewFailure {
  review: 'workout' | 'training';
  atUtc: string;
}

function parse(text: string | null): ReviewFailureRecord[] {
  try {
    const json = JSON.parse(text ?? '[]') as unknown;
    if (!Array.isArray(json)) return [];
    return (json as Partial<ReviewFailureRecord>[]).flatMap((r) => {
      if (typeof r.kind !== 'string' || typeof r.atUtc !== 'string' || typeof r.ms !== 'number') return [];
      toMs(r.atUtc);
      return [{ review: r.review === 'workout' ? 'workout' : 'training', atUtc: r.atUtc, kind: r.kind, detail: typeof r.detail === 'string' ? r.detail : null, sizes: typeof r.sizes === 'object' ? r.sizes : null, ms: r.ms, tries: typeof r.tries === 'number' ? r.tries : 1 }];
    });
  } catch {
    return [];
  }
}

/** Newest first. Never throws: a note that can't be kept never fails a review. */
export function createReviewFailures(file: TextFile, now: () => ZonedTimestamp) {
  const list = async (): Promise<ReviewFailureRecord[]> => parse(await file.read().catch(() => null));
  return {
    list,
    async record(review: ReviewFailureRecord['review'], f: ReviewFailure): Promise<void> {
      const next = [{ review, atUtc: now().utc, kind: f.kind, detail: f.detail === null ? null : f.detail.slice(0, 200), sizes: f.sizes, ms: Math.round(f.ms), tries: f.tries }, ...(await list())].slice(0, KEEP);
      await file.write(JSON.stringify(next)).catch(() => undefined);
    },
    async clear(): Promise<void> {
      await file.write('[]').catch(() => undefined);
    },
  };
}
export type ReviewFailures = ReturnType<typeof createReviewFailures>;

const KIND: Readonly<Record<ReviewFailure['kind'], string>> = {
  timeout: 'took too long',
  usage_limit: 'ChatGPT limit reached',
  not_eligible: 'plan not eligible',
  auth_expired: 'signed out',
  model_gone: 'model gone',
  unavailable: 'coach unavailable',
  request_error: 'request refused',
  network: 'no connection',
  cancelled: 'stopped',
  invalid_args: 'answer not in its form',
  no_answer: 'no answer',
  guard: 'nothing passed the check',
  not_saved: 'couldn’t save',
  app_error: 'app error',
};
const NAME = { workout: 'Workout review', training: 'Training review' } as const;

/** `Training review: took too long`. */
export const reviewFailureTitle = (r: ReviewFailureRecord): string => `${NAME[r.review]}: ${KIND[r.kind]}`;

/** `headline: number · 62 s · 2 tries · headline 96, lead 340`. */
export function reviewFailureDetail(r: ReviewFailureRecord): string {
  const sizes = r.sizes === null ? null : Object.entries(r.sizes).map(([k, v]) => `${k} ${String(v)}`).join(', ');
  return [r.detail, `${String(Math.round(r.ms / 1000))} s`, r.tries > 1 ? `${String(r.tries)} tries` : null, sizes].filter((x) => x !== null && x !== '').join(' · ');
}

/** Plain text for `Copy or share`. */
export function formatReviewFailures(records: readonly ReviewFailureRecord[], build: string | null): string {
  return ['GymSmarter reviews not made', `Build: ${build ?? 'unknown'}`, ...records.map((r) => `${r.atUtc} ${r.review} ${r.kind}: ${reviewFailureDetail(r)}`)].join('\n');
}
