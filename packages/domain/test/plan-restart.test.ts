import { describe, expect, it } from 'vitest';

import type { PlanBuilderAnswers, PlanDraft } from '@fizz/schemas';

import { applyPlan, buildPlanFromAnswers, endPlan, pbNewPlanDraft, previousPlanLine, previousPlans, restartPlan, restartedPlanIdFor } from '../src/index';
import { OWNER, TZ } from './fixtures';
import { HISTORY_OF, KIT_OF, NOW, answers } from './plan-builder-fixture';

/**
 * Library › Plan › Previous (plan-restart.ts). Ben (9 Dec): a previous
 * plan's row showed "ended 24 Oct" when the plan he was actually using kept
 * running, under later plan documents, until 6 Dec.
 *
 * Root cause: a builder edit mid-block ("Apply changes") continues the
 * running block on a *new* plan document (`applied.block`; block.ts
 * "edits never restart the block") without `restartedFrom` — that linkage
 * is only set by `Start again`. `previousPlans`' dedup only looked at
 * `restartedFrom`, so the plan the edit superseded (still the same ongoing
 * plan, from Ben's point of view) stayed listed under its own mid-block
 * edit date, instead of being hidden like a `Start again` copy's source.
 */

const op = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (utc: string) => ({ utc, tz: TZ });
const SET: Partial<PlanBuilderAnswers> = { split: 'ppl', sessions: 6, schedule: 'set', days: [0, 1, 2, 3, 4, 5] };

function draft(n: number, utc: string, over: Partial<PlanBuilderAnswers> = SET): PlanDraft {
  const a = answers(over);
  const built = buildPlanFromAnswers({ answers: a, profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: NOW });
  return pbNewPlanDraft({ plan: built, answers: a, kitOf: KIT_OF, ownerId: OWNER, gymId: null, equipmentVersion: 'v1', opId: op(n), at: at(utc) });
}

function apply(p: PlanDraft, n: number, utc: string, inUse: readonly PlanDraft[] = []): { plan: PlanDraft; superseded: PlanDraft[] } {
  const r = applyPlan(p, { expectedVersion: p.version, versionN: p.currentVersion, mode: 'replace', opId: op(n), at: at(utc), live: [], applied: inUse });
  if (r.kind !== 'write') throw new Error(r.kind);
  return { plan: r.next, superseded: r.supersede.map((x) => x.next) };
}

describe('previousPlans', () => {
  it('a builder edit mid-block (no restartedFrom) hides the plan it continued, not just the edit date (regression, Ben 9 Dec)', () => {
    // Applied 26 Oct; a mid-block edit (`Apply changes`) on 24 Oct-equivalent... actually: applied, then edited mid-block.
    const first = apply(draft(1, '2026-10-20T07:00:00.000Z'), 2, '2026-10-20T07:00:00.000Z').plan;
    // Edit mid-block: a new plan document continues the running block (within its weeks), superseding `first`.
    const { plan: edited, superseded } = apply(draft(3, '2026-10-24T07:00:00.000Z'), 4, '2026-10-24T07:00:00.000Z', [first]);
    expect(edited.applied?.block).toBeDefined(); // sanity: this really is a block-continuing re-apply
    expect(superseded.map((x) => x.status)).toEqual(['superseded']);
    const firstSuperseded = superseded[0];
    if (firstSuperseded === undefined) throw new Error('no superseded plan');

    // The whole thing (now `edited`) finally ends 6 Dec.
    const finallyEnded = endPlan(edited, { expectedVersion: edited.version, opId: op(5), at: at('2026-12-06T07:00:00.000Z'), routines: new Map() });
    if (finallyEnded.kind !== 'write') throw new Error(finallyEnded.kind);

    const mine = [firstSuperseded, finallyEnded.next];
    const prev = previousPlans(mine, OWNER);

    // Before the fix: `first` (mid-block edit date, 24 Oct) showed up as its own entry, because nothing's
    // `restartedFrom` named it — only `endedWithBlock`'s dedup (added by the fix) hides it.
    expect(prev.map((p) => p.planId)).toEqual([finallyEnded.next.id]);
    expect(prev.map((p) => p.endedAtUtc)).toEqual(['2026-12-06T07:00:00.000Z']);
    const first0 = prev[0];
    if (first0 === undefined) throw new Error('no previous plan');
    const line = previousPlanLine(first0, TZ);
    expect(line.endsWith('ended 6 Dec')).toBe(true);
  });

  it('a plan started again (`Start again`) still shows once, as its newest copy', () => {
    const first = apply(draft(1, '2026-10-20T07:00:00.000Z'), 2, '2026-10-20T07:00:00.000Z').plan;
    const ended = endPlan(first, { expectedVersion: first.version, opId: op(3), at: at('2026-10-24T07:00:00.000Z'), routines: new Map() });
    if (ended.kind !== 'write') throw new Error(ended.kind);
    const r = restartPlan(ended.next, { expectedVersion: ended.next.version, mode: 'replace', opId: op(5), at: at('2026-11-01T07:00:00.000Z'), live: [], applied: [] });
    if (r.kind !== 'write') throw new Error(r.kind);
    const restartedAgain = r.apply.next;
    expect(restartedAgain.id).toBe(restartedPlanIdFor(op(5)));

    const finalEnd = endPlan(restartedAgain, { expectedVersion: restartedAgain.version, opId: op(6), at: at('2026-12-06T07:00:00.000Z'), routines: new Map() });
    if (finalEnd.kind !== 'write') throw new Error(finalEnd.kind);

    const prev = previousPlans([ended.next, finalEnd.next], OWNER);
    expect(prev.map((p) => p.planId)).toEqual([finalEnd.next.id]);
    expect(prev[0]?.endedAtUtc).toBe('2026-12-06T07:00:00.000Z');
  });

  it('an unrelated plan Ben really did stop using (not a block continuation) still shows its own end date', () => {
    const a = apply(draft(1, '2026-09-01T07:00:00.000Z'), 2, '2026-09-01T07:00:00.000Z').plan;
    const aEnded = endPlan(a, { expectedVersion: a.version, opId: op(3), at: at('2026-09-10T07:00:00.000Z'), routines: new Map() });
    if (aEnded.kind !== 'write') throw new Error(aEnded.kind);
    const prev = previousPlans([aEnded.next], OWNER);
    expect(prev).toHaveLength(1);
    expect(prev[0]?.endedAtUtc).toBe('2026-09-10T07:00:00.000Z');
  });
});
