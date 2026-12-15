import { describe, expect, it } from 'vitest';
import { PlanDraftSchema } from '@fizz/schemas';
import { buildPlanFromAnswers, currentPlanVersion, pbNewPlanDraft, planDraftChangeLines, planDraftCheckedReasons, planDraftFactLine, planDraftKeyAllowed, sanitisePlanDraftCandidate, type PlanDraftCandidate, type PlanDraftFact, type PlanDraftGymCheck } from '../src';
import { answers, HISTORY_OF, KIT_OF } from './plan-builder-fixture';

const AT = { utc: '2026-10-22T12:00:00.000Z', tz: 'Europe/London' } as const;

/** docs/design/ai-plan-builder-7dec.md §4, §6, §6a — the AI draft's answers are sanitised the same way a hand-typed answer would be, never trusted past the schema's own bounds, equipment, or pain flags. */

function gym(painHeld: readonly string[] = []): PlanDraftGymCheck {
  return { painHeld: new Set(painHeld), kitOf: KIT_OF };
}

describe('planDraftKeyAllowed', () => {
  it('allows a key that is doable at this gym and not pain-held', () => {
    expect(planDraftKeyAllowed('barbell-back-squat', gym())).toBe(true);
  });

  it('refuses a pain-flagged key even when it is doable here', () => {
    expect(planDraftKeyAllowed('barbell-back-squat', gym(['barbell-back-squat']))).toBe(false);
  });

  it('refuses a key with no equipment at this gym', () => {
    expect(planDraftKeyAllowed('no-such-key', gym())).toBe(false);
  });
});

describe('sanitisePlanDraftCandidate', () => {
  it('drops a pain-flagged main lift candidate and falls back to the base answers (never surfaced as an error)', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { mainLifts: [{ slot: 0, key: 'barbell-back-squat' }] };
    const out = sanitisePlanDraftCandidate(candidate, base, gym(['barbell-back-squat']));
    expect(out.droppedMainLifts).toEqual([{ slot: 0, key: 'barbell-back-squat' }]);
    expect(out.answers.extraLifts).not.toContain('barbell-back-squat');
  });

  it('drops a main lift not doable at this gym', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { mainLifts: [{ slot: 0, key: 'no-such-key' }] };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.droppedMainLifts).toHaveLength(1);
    expect(out.answers.extraLifts).toEqual(base.extraLifts);
  });

  it('keeps a valid main lift as an extra lift for the engine to place', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { mainLifts: [{ slot: 0, key: 'barbell-overhead-press' }] };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.droppedMainLifts).toEqual([]);
    expect(out.answers.extraLifts).toContain('barbell-overhead-press');
  });

  it('clamps sessions and minutes to the schema bounds instead of trusting the model', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { sessions: 99, minutes: 1000 };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers.sessions).toBe(7);
    expect(out.answers.minutes).toBe(180);
  });

  it('clamps a too-low session count and minutes up to the minimum', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { sessions: 0, minutes: 1 };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers.sessions).toBe(2);
    expect(out.answers.minutes).toBe(15);
  });

  it('rounds minutes to the nearest 5, like the hand-built path', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { minutes: 47 };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers.minutes % 5).toBe(0);
  });

  it('ignores an invalid split string and falls back to the base split', () => {
    const base = answers({ split: 'ppl' });
    const candidate: PlanDraftCandidate = { split: 'not-a-split' };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers.split).toBe('ppl');
  });

  it('accepts a valid split', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { split: 'ul' };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers.split).toBe('ul');
  });

  it('drops a liked exercise not at this gym, keeps a valid one', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { likes: ['barbell-overhead-press', 'no-such-key'] };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers.likes).toContain('barbell-overhead-press');
    expect(out.droppedLikes).toEqual(['no-such-key']);
  });

  it('allows a "never" exercise even when it is pain-held or off-gym (ruling it out is always fine; only an unknown key is dropped)', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { never: ['barbell-back-squat', 'no-such-key'] };
    const out = sanitisePlanDraftCandidate(candidate, base, gym(['barbell-back-squat']));
    expect(out.answers.never).toContain('barbell-back-squat');
    expect(out.droppedNever).toEqual(['no-such-key']);
  });

  it('never writes slots or loads: the output is PlanBuilderAnswers only', () => {
    const base = answers();
    const candidate: PlanDraftCandidate = { mainLifts: [{ slot: 0, key: 'barbell-overhead-press' }] };
    const out = sanitisePlanDraftCandidate(candidate, base, gym());
    expect(out.answers).not.toHaveProperty('workout');
    expect(out.answers).not.toHaveProperty('days0');
  });

  it('a candidate with nothing set falls back entirely to the base answers', () => {
    const base = answers({ sessions: 5, minutes: 45 });
    const out = sanitisePlanDraftCandidate({}, base, gym());
    expect(out.answers.sessions).toBe(5);
    expect(out.answers.minutes).toBe(45);
    expect(out.droppedMainLifts).toEqual([]);
  });
});

describe('planDraftFactLine (claim check, rule 6)', () => {
  const known: PlanDraftFact[] = [
    { code: 'squatStall', text: 'your squat stall' },
    { code: 'availability', text: 'Tue/Thu availability' },
  ];

  it('builds the headline only from fact codes code actually sent', () => {
    expect(planDraftFactLine(['squatStall', 'availability'], known)).toBe('Drafted by coach · built around your squat stall and Tue/Thu availability');
  });

  it('drops a fact code the model invented, silently, never as an error', () => {
    expect(planDraftFactLine(['squatStall', 'madeUpFact'], known)).toBe('Drafted by coach · built around your squat stall');
  });

  it('falls back to the bare headline when nothing verifies', () => {
    expect(planDraftFactLine(['madeUpFact'], known)).toBe('Drafted by coach');
  });

  it('falls back to the bare headline when the model named no facts', () => {
    expect(planDraftFactLine([], known)).toBe('Drafted by coach');
  });

  it('de-duplicates repeated fact codes', () => {
    expect(planDraftFactLine(['squatStall', 'squatStall'], known)).toBe('Drafted by coach · built around your squat stall');
  });
});

describe('planDraftCheckedReasons (claim check on the Why? sheet lines)', () => {
  it('keeps a reason line with no numbers', () => {
    const out = planDraftCheckedReasons([{ section: 'split', line: 'Upper/Lower fits your Tue/Thu availability' }], new Set());
    expect(out).toHaveLength(1);
  });

  it('keeps a reason line whose number is independently verified', () => {
    const out = planDraftCheckedReasons([{ section: 'setScheme', line: 'Squat stalled for 3 weeks, so a deload week is built in' }], new Set([3]));
    expect(out).toHaveLength(1);
  });

  it('drops a reason line with an unverified number (rule 6: no invented data)', () => {
    const out = planDraftCheckedReasons([{ section: 'mainLifts', line: 'Your squat went up 20% this month' }], new Set([3]));
    expect(out).toHaveLength(0);
  });

  it('keeps verified lines and drops only the unverified ones', () => {
    const out = planDraftCheckedReasons(
      [
        { section: 'split', line: 'Fits your 4 sessions a week' },
        { section: 'mainLifts', line: 'Bench press has stalled for 99 weeks' },
      ],
      new Set([4]),
    );
    expect(out).toEqual([{ section: 'split', line: 'Fits your 4 sessions a week' }]);
  });
});

describe('coachDraft round-trips on the applied version (Ben, 15 Dec: persistent "Why this plan?")', () => {
  it('carries the headline and reasons onto builder.coachDraft, valid against PlanDraftSchema', () => {
    const a = answers();
    const p = buildPlanFromAnswers({ answers: a, profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: Date.parse('2026-10-22T12:00:00Z') });
    const coachDraft = { headline: 'Drafted by coach · built around your squat stall', reasons: [{ section: 'split' as const, line: 'Upper/Lower fits your Tue/Thu availability and keeps the stalled squat off back-to-back days.' }] };
    const draft = pbNewPlanDraft({ plan: p, answers: a, kitOf: KIT_OF, ownerId: '00000000-0000-4000-8000-000000000001', gymId: null, equipmentVersion: 'v1', opId: '00000000-0000-4000-8000-0000000000ae', at: AT, coachDraft });
    const parsed = PlanDraftSchema.safeParse(draft);
    expect(parsed.error?.issues ?? []).toEqual([]);
    const v = currentPlanVersion(draft);
    expect(v.builder?.coachDraft).toEqual(coachDraft);
  });

  it('is absent when no coachDraft was given (a hand-built plan)', () => {
    const a = answers();
    const p = buildPlanFromAnswers({ answers: a, profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: Date.parse('2026-10-22T12:00:00Z') });
    const draft = pbNewPlanDraft({ plan: p, answers: a, kitOf: KIT_OF, ownerId: '00000000-0000-4000-8000-000000000001', gymId: null, equipmentVersion: 'v1', opId: '00000000-0000-4000-8000-0000000000af', at: AT });
    const v = currentPlanVersion(draft);
    expect(v.builder?.coachDraft).toBeUndefined();
  });
});

describe('planDraftCheckedReasons keeps the safety bar for the richer, multi-sentence rationale (Ben, 15 Dec)', () => {
  it('still rejects a longer, coach-like reason that names an unverifiable number', () => {
    const line =
      'Upper/Lower fits your four sessions a week and keeps the squat, which has stalled for 6 weeks, off back-to-back days. ' +
      'This gives it the most recovery before its next heavy session, with Tuesday and Thursday both free for it.';
    const out = planDraftCheckedReasons([{ section: 'split', line }], new Set([4]));
    expect(out).toHaveLength(0);
  });

  it('keeps a longer, multi-sentence reason whose every number is independently verified', () => {
    const line = 'Upper/Lower fits your four sessions a week. The squat has stalled for 3 weeks, so this week is a deload.';
    const out = planDraftCheckedReasons([{ section: 'split', line }], new Set([4, 3]));
    expect(out).toHaveLength(1);
  });
});

describe('planDraftChangeLines (ai-plan-builder-7dec §5a, the conversational round\'s tick/cross-free preview)', () => {
  const nameOf = (k: string) => (k === 'barbell-overhead-press' ? 'Overhead press' : k);

  it('is empty when nothing changed', () => {
    const base = answers();
    expect(planDraftChangeLines(base, base, nameOf)).toEqual([]);
  });

  it('lines up sessions, minutes and supersets changes', () => {
    const before = answers();
    const after = { ...before, sessions: before.sessions + 1, minutes: before.minutes + 5, supersets: !before.supersets };
    const out = planDraftChangeLines(before, after, nameOf);
    expect(out).toContain(`Days: ${String(before.sessions)} → ${String(before.sessions + 1)}`);
    expect(out).toContain(`Length: ${String(before.minutes)} → ${String(before.minutes + 5)} min`);
  });

  it('lines up an added extra lift, like and never by name', () => {
    const before = answers();
    const after = { ...before, extraLifts: [...before.extraLifts, 'barbell-overhead-press'], likes: [...before.likes, 'barbell-overhead-press'], never: [...before.never] };
    const out = planDraftChangeLines(before, after, nameOf);
    expect(out).toContain('Added: Overhead press');
    expect(out).toContain('Likes: Overhead press');
  });
});
