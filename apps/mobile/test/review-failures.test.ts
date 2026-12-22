import { describe, expect, it } from 'vitest';

import type { TextFile } from '../src/backup/backup-service';
import { createReviewFailures, formatReviewFailures, REVIEW_FAILURES_FILE, reviewFailureDetail, reviewFailureTitle } from '../src/reviews/review-failures';
import { PERSONAL_DOCUMENTS } from '../src/device/personal-files';

/** (Build 789) Why reviews failed, kept on the phone for App status. */
function memory(start: string | null = null): TextFile & { text: string | null } {
  const f = { text: start, read: () => Promise.resolve(f.text), write: (t: string) => { f.text = t; return Promise.resolve(); } };
  return f;
}
const now = () => ({ utc: '2026-12-22T18:00:00.000Z', tz: 'Europe/London' });
const F = { kind: 'guard', detail: 'headline: number', sizes: { answer: 512, headline: 96, lead: 340 }, ms: 61_600, tries: 2 } as const;

describe('review failures', () => {
  it('kept across launches, newest first, at most 5; clear empties it; deleted with his data', async () => {
    const file = memory();
    const a = createReviewFailures(file, now);
    for (let i = 0; i < 7; i += 1) await a.record(i === 6 ? 'workout' : 'training', { ...F, ms: i });
    const b = await createReviewFailures(file, now).list();
    expect(b.map((r) => r.ms)).toEqual([6, 5, 4, 3, 2]);
    expect(b[0]?.review).toBe('workout');
    await a.clear();
    expect(await a.list()).toEqual([]);
    expect(PERSONAL_DOCUMENTS).toContain(REVIEW_FAILURES_FILE);
  });

  it('a damaged file reads as none; one that can’t be written fails nothing', async () => {
    expect(await createReviewFailures(memory('{oops'), now).list()).toEqual([]);
    expect(await createReviewFailures(memory('[null, 3, {"kind":"guard"}]'), now).list()).toEqual([]);
    const full: TextFile = { read: () => Promise.reject(new Error('x')), write: () => Promise.reject(new Error('full')) };
    await expect(createReviewFailures(full, now).record('training', F)).resolves.toBeUndefined();
  });

  it('as App status says it', async () => {
    const a = createReviewFailures(memory(), now);
    await a.record('training', F);
    const [r] = await a.list();
    if (r === undefined) throw new Error('none');
    expect(reviewFailureTitle(r)).toBe('Training review: nothing passed the check');
    expect(reviewFailureDetail(r)).toBe('headline: number · 62 s · 2 tries · answer 512, headline 96, lead 340');
    expect(formatReviewFailures([r], '0.1.0 (790)')).toBe('GymSmarter reviews not made\nBuild: 0.1.0 (790)\n2026-12-22T18:00:00.000Z training guard: headline: number · 62 s · 2 tries · answer 512, headline 96, lead 340');
  });
});
