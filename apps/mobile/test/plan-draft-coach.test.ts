import { describe, expect, it } from 'vitest';
import type { CoachModelPort, ModelEvent, ModelRequest } from '@fizz/coach';
import { pbDefaultAnswers, type PbLiftStart, type PlanKit } from '@fizz/domain';
import type { Memory, ZonedTimestamp } from '@fizz/schemas';
import { createPlanDraftCoachService, type PlanDraftMemoryStore } from '../src/coach/plan-draft-coach-service';
import type { PlanBuilderSession } from '../src/services/plan-builder-service';
import type { CoachAvailability } from '../src/coach/coach-service';

/**
 * The AI-drafted plan sheet's call (ai-plan-builder-7dec §1, §2, §6.5): the row/sheet's states (unavailable, loading,
 * success, failure), and that a likes/never write only happens when Ben's own free text named it. A scripted model
 * stands in for the plan route — not proven on the device (see the service's own file comment).
 */

class StepModel implements CoachModelPort {
  readonly requests: ModelRequest[] = [];
  constructor(private readonly steps: ((req: ModelRequest) => ModelEvent[])[]) {}
  async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
    this.requests.push(request);
    const step = this.steps[this.requests.length - 1];
    const events = step === undefined ? [{ type: 'error' as const, error: 'unavailable' as const }] : step(request);
    for (const e of events) {
      await Promise.resolve();
      yield e;
    }
  }
}
const call = (args: unknown): ModelEvent[] => [{ type: 'tool_call', callId: 'c1', name: 'plan_draft', arguments: JSON.stringify(args) }, { type: 'completed' }];

const CONNECTED: CoachAvailability = { status: 'ok', model: 'gpt-main' };
const OFFLINE: CoachAvailability = { status: 'offline', model: 'gpt-main' };
const NOT_CONNECTED: CoachAvailability = { status: 'not_connected', model: null };

const KIT: PlanKit = { equipmentId: 'eq1', kind: 'barbell', unit: 'kg', convention: 'total', loads: [20, 40, 60], barMass: 20 };

function session(opts: { painHeld?: readonly string[]; liftStatus?: PbLiftStart['status'] } = {}): PlanBuilderSession {
  const painHeld = new Set(opts.painHeld ?? []);
  const nameOf = (k: string) => (k === 'barbell-overhead-press' ? 'Overhead press' : k === 'barbell-back-squat' ? 'Back squat' : k);
  const lift: PbLiftStart = { key: 'barbell-back-squat', unit: 'kg', status: opts.liftStatus ?? 'recent', six: null, oneRm: null, estimate: false, light: false, open: false, from: null, sources: [] };
  return {
    answers: pbDefaultAnswers({}),
    draft: null,
    lastDraft: null,
    opensOn: 'start',
    gym: { id: 'g1', name: 'Main gym' },
    unit: 'kg',
    profileSplit: null,
    nowMs: 0,
    tz: 'Europe/London',
    nameOf,
    muscleInfoOf: () => null,
    kitOf: (k) => (k === 'no-such-key' ? null : KIT),
    historyOf: () => null,
    painHeld,
    lifts: () => [lift],
    needsCheck: false,
    build: () => {
      throw new Error('not used by the draft call');
    },
    carry: () => {
      throw new Error('not used by the draft call');
    },
    expect: () => {
      throw new Error('not used by the draft call');
    },
    prefSuggestion: () => null,
    equipmentVersion: 'v1',
    running: null,
  };
}

function harness(opts: { availability?: CoachAvailability; model?: StepModel | null } = {}) {
  let availability = opts.availability ?? CONNECTED;
  const model: StepModel = opts.model === undefined || opts.model === null ? new StepModel([]) : opts.model;
  const written: { memory: Memory }[] = [];
  const memories: PlanDraftMemoryStore = {
    commit(_ownerId, write) {
      written.push({ memory: write.memory });
      return Promise.resolve({ status: 'written' });
    },
  };
  const now = (): ZonedTimestamp => ({ utc: '2026-12-08T10:00:00Z', tz: 'Europe/London' });
  const service = createPlanDraftCoachService({
    availability: () => Promise.resolve(availability),
    ...(opts.model === null ? {} : { model: () => model }),
    now,
    ownerId: () => Promise.resolve('owner-1'),
    memories: () => memories,
  });
  return { service, model, written, setAvailability: (a: CoachAvailability) => { availability = a; } };
}

describe('plan-draft coach service', () => {
  it('status reads the same BuilderCoachReach word as the builder coach bar', async () => {
    const h = harness({ availability: OFFLINE });
    expect(await h.service.status()).toBe('offline');
  });

  it('is not_connected when there is no model wired at all', async () => {
    const h = harness({ model: null });
    expect(await h.service.status()).toBe('ok');
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    if (r.kind !== 'failed') throw new Error('expected failed');
    expect(r.status).toBe('not_connected');
  });

  it('facts() lists a stalled main lift and the sessions/minutes facts before Ben taps Draft plan', () => {
    const h = harness();
    const f = h.service.facts(session({ liftStatus: 'stale' }), pbDefaultAnswers({}));
    expect(f.map((x) => x.code)).toContain('stall:barbell-back-squat');
    expect(f.some((x) => x.code === 'days')).toBe(true);
  });

  it('a successful draft sanitises the candidate and returns a claim-checked headline', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [{ slot: 0, key: 'barbell-overhead-press' }], likes: [], never: [], usedFactCodes: ['days'], reasons: [] })]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    expect(r.kind).toBe('drafted');
    if (r.kind !== 'drafted') throw new Error('expected drafted');
    expect(r.headline).toContain('Drafted by coach');
    expect(r.answers.extraLifts).toContain('barbell-overhead-press');
  });

  it('drops a pain-flagged main-lift candidate the same way the hand-typed path would', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [{ slot: 0, key: 'barbell-overhead-press' }], likes: [], never: [], usedFactCodes: [], reasons: [] })]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session({ painHeld: ['barbell-overhead-press'] }), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    if (r.kind !== 'drafted') throw new Error('expected drafted');
    expect(r.answers.extraLifts).not.toContain('barbell-overhead-press');
  });

  it('offline: the sheet gets `offline`, never a fake reply', async () => {
    const h = harness({ availability: OFFLINE });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    expect(r).toEqual({ kind: 'failed', status: 'offline' });
  });

  it('coach not connected: the sheet gets `not_connected`', async () => {
    const h = harness({ availability: NOT_CONNECTED });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    expect(r).toEqual({ kind: 'failed', status: 'not_connected' });
  });

  it('a failed call (connected, no usable answer) reports `failed`, not offline or not connected', async () => {
    const model = new StepModel([() => [{ type: 'error', error: 'usage_limit' }]]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    expect(r).toEqual({ kind: 'failed', status: 'failed' });
  });

  it('writes a visible, undoable memory for a like Ben stated this turn, never for one the model only picked', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: ['barbell-overhead-press'], never: [], usedFactCodes: [], reasons: [] })]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: 'build around overhead press, I love it', opId: 'op1' });
    if (r.kind !== 'drafted') throw new Error('expected drafted');
    expect(r.likeWrites).toEqual([{ kind: 'like', key: 'barbell-overhead-press', name: 'Overhead press' }]);
    expect(h.written).toHaveLength(1);
    expect(h.written[0]?.memory.text).toBe('Likes Overhead press');
    expect(h.written[0]?.memory.source).toBe('coach_suggested');
  });

  it('writes nothing when the model picked a like Ben never said in his own words', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: ['barbell-overhead-press'], never: [], usedFactCodes: [], reasons: [] })]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    if (r.kind !== 'drafted') throw new Error('expected drafted');
    expect(r.likeWrites).toEqual([]);
    expect(h.written).toHaveLength(0);
  });

  it('a successful draft returns the raw model args, for a follow-up round to carry forward (§5a)', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: ['days'], reasons: [] })]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    if (r.kind !== 'drafted') throw new Error('expected drafted');
    expect(r.rawArgs.usedFactCodes).toEqual(['days']);
  });

  it('"Ask for changes": the follow-up request carries the previous candidate forward in the model call', async () => {
    const model = new StepModel([() => call({ split: null, sessions: 3, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: [], reasons: [] })]);
    const h = harness({ model });
    const previous = { split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: ['days'], reasons: [] };
    await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: 'fewer days', opId: 'op2', previous });
    const req = model.requests[0];
    const data = req?.input.find((i) => i.type === 'message' && i.role === 'developer');
    expect(data?.type === 'message' && data.content).toContain('previousDraft');
  });

  it('a follow-up answer that changes nothing and gives no reason is unactionable, never a model-generated question', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: [], reasons: [] })]);
    const h = harness({ model });
    const previous = { split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: [], reasons: [] };
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: 'make it better', opId: 'op2', previous });
    expect(r).toEqual({ kind: 'unactionable' });
  });

  it('the first call of a round (no `previous`) is never unactionable even with an empty answer', async () => {
    const model = new StepModel([() => call({ split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: [], reasons: [] })]);
    const h = harness({ model });
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: '', opId: 'op1' });
    expect(r.kind).toBe('drafted');
  });

  it('a failed follow-up call reports `failed`, so the screen can keep the last good draft', async () => {
    const model = new StepModel([() => [{ type: 'error', error: 'usage_limit' }]]);
    const h = harness({ model });
    const previous = { split: null, sessions: null, minutes: null, supersets: null, mainLifts: [], likes: [], never: [], usedFactCodes: [], reasons: [] };
    const r = await h.service.draft({ session: session(), answers: pbDefaultAnswers({}), words: 'fewer leg days', opId: 'op2', previous });
    expect(r).toEqual({ kind: 'failed', status: 'failed' });
  });
});
