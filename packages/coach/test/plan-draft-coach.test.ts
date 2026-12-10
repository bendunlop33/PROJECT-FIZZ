import { describe, expect, it } from 'vitest';
import { pbDefaultAnswers, type PlanDraftGymCheck } from '@fizz/domain';
import type { PlanDraftArgs } from '@fizz/schemas';
import { buildPlanDraftRequest, checkPlanDraft, planDraftArgsUnactionable, planDraftContextText, type PlanDraftFacts } from '../src/index';

/**
 * The plan-draft request/response glue (ai-plan-builder-7dec §2, §3, §6a): the request carries YOUR DATA facts and
 * the fixed `PLAN_DRAFT_INSTRUCTIONS`, and the response is run through the domain sanitiser + claim check before it
 * is anything Ben could see. Mirrors `builder-coach-setup.test.ts`'s level (pure request/response glue, no model).
 */

const KIT_OF = (key: string) => (key === 'no-such-key' ? null : 'bodyweight' as const);

function names(key: string): string {
  return key === 'barbell-overhead-press' ? 'Overhead press' : key === 'cable-fly' ? 'Cable fly' : key;
}

function gym(painHeld: readonly string[] = []): PlanDraftGymCheck {
  return { painHeld: new Set(painHeld), kitOf: KIT_OF };
}

function facts(overrides: Partial<PlanDraftFacts> = {}): PlanDraftFacts {
  return {
    facts: [{ code: 'squat_stall', text: 'your squat stall' }, { code: 'days', text: 'Tue/Thu availability' }],
    verifiedNumbers: [3],
    mainLiftOptions: [{ slot: 0, options: [{ key: 'barbell-overhead-press', name: 'Overhead press' }] }],
    splitOptions: ['ppl', 'ul'],
    prefQuestions: [],
    benWords: '',
    current: { split: null, sessions: 4, minutes: 60, supersets: false, likes: [], never: [] },
    ...overrides,
  };
}

const baseArgs = (overrides: Partial<PlanDraftArgs> = {}): PlanDraftArgs => ({
  split: null,
  sessions: null,
  minutes: null,
  supersets: null,
  mainLifts: [],
  likes: [],
  never: [],
  usedFactCodes: [],
  reasons: [],
  ...overrides,
});

describe('buildPlanDraftRequest', () => {
  it('sends the YOUR DATA facts, the fixed plan-draft instructions, and forces the plan_draft tool call', () => {
    const req = buildPlanDraftRequest(facts(), 'gpt-main');
    expect(req.model).toBe('gpt-main');
    expect(req.instructions).toContain('drafting a new training plan');
    expect(req.toolChoice).toEqual({ type: 'function', name: 'plan_draft' });
    expect(req.tools).toHaveLength(1);
    expect(req.tools[0]?.name).toBe('plan_draft');
    const data = req.input.find((i) => i.type === 'message' && i.role === 'developer');
    expect(data?.type === 'message' && data.content).toContain('your squat stall');
  });

  it('planDraftContextText includes the current answers and split/main-lift options for the model to choose among', () => {
    const text = planDraftContextText(facts());
    expect(text).toContain('ppl');
    expect(text).toContain('Overhead press');
  });

  it('sends "Draft my plan." as the user turn when Ben left the free-text field empty', () => {
    const req = buildPlanDraftRequest(facts({ benWords: '' }), 'gpt-main');
    const user = req.input.find((i) => i.type === 'message' && i.role === 'user');
    expect(user?.type === 'message' && user.content).toBe('Draft my plan.');
  });

  it('(§5a) carries the previous round\'s raw answer forward as `previousDraft` when given one', () => {
    const previous = baseArgs({ sessions: 4, usedFactCodes: ['days'] });
    const withPrevious = buildPlanDraftRequest(facts({ previous }), 'gpt-main');
    const data = withPrevious.input.find((i) => i.type === 'message' && i.role === 'developer');
    expect(data?.type === 'message' && data.content).toContain('previousDraft');
    const withoutPrevious = buildPlanDraftRequest(facts(), 'gpt-main');
    const data2 = withoutPrevious.input.find((i) => i.type === 'message' && i.role === 'developer');
    expect(data2?.type === 'message' && data2.content).not.toContain('previousDraft');
  });
});

describe('planDraftArgsUnactionable', () => {
  it('is true when every field is null/empty and no reasons are given (spec §5a point 4)', () => {
    expect(planDraftArgsUnactionable(baseArgs())).toBe(true);
  });

  it('is false when any field actually changed', () => {
    expect(planDraftArgsUnactionable(baseArgs({ sessions: 3 }))).toBe(false);
    expect(planDraftArgsUnactionable(baseArgs({ mainLifts: [{ slot: 0, key: 'barbell-overhead-press' }] }))).toBe(false);
    expect(planDraftArgsUnactionable(baseArgs({ likes: ['barbell-overhead-press'] }))).toBe(false);
  });

  it('is false when a reason was given even with no field changes (the model explained something)', () => {
    expect(planDraftArgsUnactionable(baseArgs({ reasons: [{ section: 'split', line: 'Kept as is' }] }))).toBe(false);
  });
});

describe('checkPlanDraft', () => {
  it('sanitises the candidate through the domain guardrail before it is anything Ben could see', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ mainLifts: [{ slot: 0, key: 'no-such-key' }], sessions: 99 });
    const out = checkPlanDraft(args, base, gym(), facts(), names);
    expect(out.sanitised.droppedMainLifts).toEqual([{ slot: 0, key: 'no-such-key' }]);
    expect(out.sanitised.answers.sessions).toBe(7);
  });

  it('drops a pain-flagged main lift candidate the same way a hand-typed one would be', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ mainLifts: [{ slot: 0, key: 'barbell-overhead-press' }] });
    const out = checkPlanDraft(args, base, gym(['barbell-overhead-press']), facts(), names);
    expect(out.sanitised.droppedMainLifts).toEqual([{ slot: 0, key: 'barbell-overhead-press' }]);
  });

  it('builds the claim-checked headline from only the fact codes it actually sent', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ usedFactCodes: ['squat_stall', 'unknown_code'] });
    const out = checkPlanDraft(args, base, gym(), facts(), names);
    expect(out.headline).toBe('Drafted by coach · built around your squat stall');
  });

  it('falls back to a plain headline when no fact code is verifiable', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ usedFactCodes: ['nothing_here'] });
    const out = checkPlanDraft(args, base, gym(), facts(), names);
    expect(out.headline).toBe('Drafted by coach');
  });

  it('drops a reason line naming a number that was never independently verified', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ reasons: [{ section: 'split', line: 'Split for 3 weeks of stall' }, { section: 'setScheme', line: '5 sets, matches nothing verified' }] });
    const out = checkPlanDraft(args, base, gym(), facts({ verifiedNumbers: [3] }), names);
    expect(out.reasons).toEqual([{ section: 'split', line: 'Split for 3 weeks of stall' }]);
  });

  it('writes a like only when the model named it AND Ben\'s own free text this turn named it explicitly (spec §6.5)', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ likes: ['barbell-overhead-press'] });
    const saidIt = checkPlanDraft(args, base, gym(), facts({ benWords: 'I love Overhead press, build around it' }), names);
    expect(saidIt.likeWrites).toEqual([{ kind: 'like', key: 'barbell-overhead-press' }]);

    const didNotSayIt = checkPlanDraft(args, base, gym(), facts({ benWords: '' }), names);
    expect(didNotSayIt.likeWrites).toEqual([]);
  });

  it('writes a never the same way, never inferred from what the model picked for him', () => {
    const base = pbDefaultAnswers({});
    const args = baseArgs({ never: ['cable-fly'] });
    const said = checkPlanDraft(args, base, gym(), facts({ benWords: 'no cable fly please' }), names);
    expect(said.likeWrites).toEqual([{ kind: 'never', key: 'cable-fly' }]);
  });

  it('never re-writes a like/never already on the base answers', () => {
    const base = { ...pbDefaultAnswers({}), likes: ['barbell-overhead-press'] };
    const args = baseArgs({ likes: ['barbell-overhead-press'] });
    const out = checkPlanDraft(args, base, gym(), facts({ benWords: 'I love Overhead press' }), names);
    expect(out.likeWrites).toEqual([]);
  });
});
