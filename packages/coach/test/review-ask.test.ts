import { describe, expect, it, vi } from 'vitest';

import { askForReview, buildTrainingReviewRequest, checkTrainingReview, REVIEW_TIMING } from '../src/builder';
import type { CoachModelPort, ModelEvent, ModelRequest } from '../src/model-port';
import { trainingInput } from './helpers/six-week-block';

/** (Build 789) One ask of a review: long windows, one repair, and a reason that never holds the words. */
type Turn = ModelEvent[] | 'hang' | { afterMs: number; events: ModelEvent[] };
function port(turns: Turn[]) {
  const asked: ModelRequest[] = [];
  const p: CoachModelPort = {
    async *stream(r) {
      asked.push(r);
      const t = turns[Math.min(asked.length, turns.length) - 1] ?? 'hang';
      if (t === 'hang') await new Promise(() => undefined);
      else if (Array.isArray(t)) yield* t;
      else {
        await new Promise((ok) => setTimeout(ok, t.afterMs));
        yield* t.events;
      }
    },
  };
  return { asked, p };
}
const answer = (args: unknown): ModelEvent[] => [{ type: 'tool_call', callId: 'c1', name: 'training_review', arguments: typeof args === 'string' ? args : JSON.stringify(args) }, { type: 'completed' }];
const p = { statement: 'Bench press is moving', line: null, more: null, show: null, change: null };
const GOOD = { headline: 'Bench press is on course.', week: null, points: [p] };
const rest = { ...p, statement: 'Take it easier', line: 'You need a rest.', change: { type: 'lighter_week' } };
const input = trainingInput();
const ask = (p: CoachModelPort) =>
  askForReview({
    port: p,
    request: buildTrainingReviewRequest(input, 'm'),
    tool: 'training_review',
    now: () => Date.now(),
    check: (a) => {
      const c = checkTrainingReview(a, input);
      return { value: c, good: c.headline !== null, some: c.points.length > 0, dropped: c.dropped };
    },
  });
const last = (r: ModelRequest | undefined): string => {
  const m = r?.input.at(-1);
  return m?.type === 'message' ? m.content : '';
};

describe('one repair', () => {
  it.each([
    ['not JSON', answer('{"headline":'), 'did not fit'],
    ['no words', answer({ headline: 5 }), 'headline'],
    ['text instead of an answer', [{ type: 'text_delta', delta: 'Nice work.' }, { type: 'completed' }] satisfies ModelEvent[], 'Answer by calling'],
    ['every sentence fails the check', answer({ ...GOOD, points: [], headline: 'Bench is up 40%.' }), 'a number that is not in the data'],
  ])('%s: asked once more, saying what was wrong', async (_, first, said) => {
    const m = port([first, answer(GOOD)]);
    expect(await ask(m.p)).toMatchObject({ ok: true, value: { headline: GOOD.headline } });
    expect(m.asked).toHaveLength(2);
    expect(last(m.asked[1])).toContain(said);
    // No new facts, and none of its sentence said back as one.
    expect(last(m.asked[1])).not.toMatch(/40|kg/);
  });

  it('still wrong: failed, with the rule, sizes and tries, and no words', async () => {
    const m = port([answer({ ...GOOD, headline: 'Bench is up 40%.', points: [{ ...p, statement: 'I’ve changed your plan.' }] })]);
    const r = await ask(m.p);
    expect(m.asked).toHaveLength(2);
    expect(r).toMatchObject({ ok: false, failure: { kind: 'guard', detail: 'headline: number; statement: claimed', sizes: { headline: 16, points: 1, statement: 23, line: 0, more: 0 }, tries: 2 } });
    expect(JSON.stringify(r)).not.toMatch(/Bench|40|plan/);
  });

  it('a change that can be offered is kept when the headline stays wrong; a repair cut off is not called offline', async () => {
    const some = { ...GOOD, headline: 'Bench is up 40%.', points: [rest] };
    expect(await ask(port([answer(some), [{ type: 'error', error: 'network' }]]).p)).toMatchObject({ ok: true, value: { headline: null, points: [{ change: { title: 'Lighter week next week' } }] } });
    expect(await ask(port([answer({ headline: 5 }), [{ type: 'error', error: 'network' }]]).p)).toMatchObject({ ok: false, failure: { kind: 'invalid_args', detail: 'headline invalid_type; then network' } });
  });
});

describe('a part that can’t be used costs only itself', () => {
  it('an unknown change, too many, an extra field, a missing line, very long text', async () => {
    const m = port([answer({ headline: GOOD.headline, notes: 'x', points: [{ ...rest, change: { type: 'delete_history' } }, { ...rest, show: { kind: 'pie' }, more: `You need a rest. ${'And more. '.repeat(200)}` }, 'x', rest, rest] })]);
    expect(await ask(m.p)).toMatchObject({ ok: true, value: { headline: GOOD.headline, week: null, points: [{ change: null }, { picture: null, change: { title: 'Lighter week next week' } }] } });
    expect(m.asked).toHaveLength(1);
  });
});

describe('errors and time', () => {
  it('a limit or a refusal: its kind, status and code, never its message; not asked again', async () => {
    const m = port([[{ type: 'error', error: 'request_error', failure: { kind: 'bad_request', status: 400, code: 'invalid_schema', message: 'echo of "Ben squat 115"' } }]]);
    expect(await ask(m.p)).toMatchObject({ ok: false, failure: { kind: 'request_error', detail: 'HTTP 400 invalid_schema', tries: 1 } });
    expect(m.asked).toHaveLength(1);
  });

  it('two and a half minutes of thinking is waited for; three is a timeout; five in all', async () => {
    vi.useFakeTimers();
    try {
      const slow = port([{ afterMs: 150_000, events: answer(GOOD) }]);
      const a = ask(slow.p);
      await vi.advanceTimersByTimeAsync(150_001);
      expect(await a).toMatchObject({ ok: true });
      // The port's own two-minute limit is lifted too.
      expect(slow.asked[0]?.timeoutMs).toBe(REVIEW_TIMING.totalMs);
      const b = ask(port(['hang']).p);
      await vi.advanceTimersByTimeAsync(180_001);
      expect(await b).toMatchObject({ ok: false, failure: { kind: 'timeout', detail: 'first_event', ms: 180_000 } });
      const drip: CoachModelPort = {
        async *stream() {
          for (;;) {
            await new Promise((ok) => setTimeout(ok, 60_000));
            yield { type: 'heartbeat' };
          }
        },
      };
      const c = ask(drip);
      await vi.advanceTimersByTimeAsync(300_001);
      expect(await c).toMatchObject({ ok: false, failure: { kind: 'timeout', detail: 'whole review', ms: 300_000 } });
    } finally {
      vi.useRealTimers();
    }
  });
});
