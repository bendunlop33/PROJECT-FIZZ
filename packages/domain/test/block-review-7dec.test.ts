import { describe, expect, it } from 'vitest';

import type { PlanBuilderAnswers, PlanDraft } from '@fizz/schemas';

import {
  applyPlan,
  blockReviewFacts,
  buildPlanFromAnswers,
  nextBlockOpen,
  nextBlockRowReason,
  nextBlockRowText,
  recentBlockSummaries,
  nextBlockText,
  pbNewPlanDraft,
  planMainLiftIds,
  trainingBlocks,
  type BlockSession,
  type PbFinishedRef,
} from '../src/index';
import { OWNER, TZ } from './fixtures';
import { HISTORY_OF, KIT_OF, NOW, answers } from './plan-builder-fixture';

/**
 * (Ben, 7 Dec; training-blocks.md §2.5, stage 1) The block recap's facts: weeks done, sessions against his aim, each
 * main lift planned vs done, targets hit, est. 1RM start to end, deload weeks never steering, and a block that was
 * ended early showing what it has so far.
 */

const op = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (utc: string) => ({ utc, tz: TZ });
const noon = (date: string) => `${date}T00:00:00.000Z`;

function draft(n: number, utc: string, over: Partial<PlanBuilderAnswers>): PlanDraft {
  const a = answers({ split: 'ul', sessions: 4, ...over });
  const built = buildPlanFromAnswers({ answers: a, profileSplit: null, kitOf: KIT_OF, historyOf: HISTORY_OF, nowMs: NOW });
  return pbNewPlanDraft({ plan: built, answers: a, kitOf: KIT_OF, ownerId: OWNER, gymId: null, equipmentVersion: 'v1', opId: op(n), at: at(utc) });
}

function apply(p: PlanDraft, n: number, utc: string, inUse: readonly PlanDraft[] = []) {
  const r = applyPlan(p, { expectedVersion: p.version, versionN: p.currentVersion, mode: 'replace', opId: op(n), at: at(utc), live: [], applied: inUse });
  if (r.kind !== 'write') throw new Error(r.kind);
  return { plan: r.next, superseded: r.supersede.map((x) => x.next) };
}

let sid = 0;
function session(date: string, exerciseId: string, load: number, reps: number, sets = 3): BlockSession {
  sid += 1;
  return {
    sessionId: `s${String(sid)}`,
    startedAtUtc: noon(date),
    date,
    exercises: [{ exerciseId, exerciseName: 'Bench press', equipmentKind: 'barbell', convention: 'total', unit: 'kg', sets: Array.from({ length: sets }, () => ({ setType: 'working' as const, load: { value: load, unit: 'kg' as const, convention: 'total' as const }, reps })) }],
  };
}

/** A 6-week Standard plan from Mon 7 Sep (deload week 6), a second plan applied Mon 26 Oct. Bench goes 92.5 up to 100, deload 90. */
function fixture(opts: { lastWeeks?: number } = {}) {
  const first = apply(draft(1, noon('2026-09-07'), { weeks: 6, effort: 'standard', focus: 'muscle' }), 2, noon('2026-09-07'));
  const second = apply(draft(3, noon('2026-10-26'), { weeks: 6, effort: 'standard', focus: 'muscle' }), 4, noon('2026-10-26'), [first.plan]);
  const old = second.superseded[0] as PlanDraft;
  const bench = planMainLiftIds(old)[0] as string;
  const dates = ['2026-09-08', '2026-09-15', '2026-09-22', '2026-09-29', '2026-10-06', '2026-10-13'];
  const loads: [number, number][] = [[92.5, 8], [95, 8], [97.5, 8], [100, 8], [100, 7], [90, 6]];
  const sessions: BlockSession[] = [];
  const refs: PbFinishedRef[] = [];
  dates.slice(0, opts.lastWeeks ?? 6).forEach((d, i) => {
    const [l, r] = loads[i] as [number, number];
    sessions.push(session(d, bench, l, r));
    refs.push({ routineId: null, startedAtUtc: noon(d), planDay: { planId: old.id, dayIndex: 0 } });
  });
  return { plans: [old, second.plan], refs, sessions, bench };
}

const NOW_MS = Date.parse('2026-12-06T00:00:00.000Z');
const nameOf = () => 'Bench press';
const infoOf = () => ({ primaryMuscles: ['chest'], secondaryMuscles: ['triceps'] }) as never;

describe('blockReviewFacts', () => {
  it('a finished block: weeks, sessions vs aim, planned vs done, e1RM start to end (est.), deload never steers', () => {
    const f = fixture();
    const block = trainingBlocks(f.plans, f.refs, NOW_MS, TZ, null, [])[0];
    if (block === undefined) throw new Error('no block');
    const v = blockReviewFacts({
      block,
      sessions: f.sessions,
      nameOf,
      tz: TZ,
      planned: new Map([[f.bench, { value: 100, unit: 'kg', reps: 8 }]]),
      targets: new Map([[f.bench, { hit: 5, of: 6 }]]),
      workoutFeels: new Map([[f.sessions[0]?.sessionId ?? '', 'easy'], [f.sessions[1]?.sessionId ?? '', 'good'], [f.sessions[2]?.sessionId ?? '', 'good'], [f.sessions[5]?.sessionId ?? '', 'hard']]),
      infoOf,
    });
    expect(v.title).toBe('Block 1 · 6 weeks');
    expect(v.partial).toBe(false);
    expect(v.sessionsLine).toBe('Sessions 6 of 24');
    const lift = v.lifts[0];
    expect(lift?.plan).toBe('100 × 8');
    // Week 5 (100 × 7) is the last steering week; the deload week 6 (90 × 6) is not "done".
    expect(lift?.done).toBe('100 × 7');
    expect(lift?.mark).toBe('on');
    expect(lift?.targets).toBe('5 of 6');
    expect(lift?.e1rm).toMatch(/^\d+ → \d+ est\.$/);
    expect(v.targetsLine).toBe('Targets hit 5 of 6');
    expect(v.workoutFeel?.text).toBe('Easy 1 · Good 2 · Hard 1');
    // Muscles count non-deload weeks only: 5 weeks x 3 sets of chest.
    expect(v.muscles.find((m) => m.group === 'Chest')?.perWeek).toBe(3);
  });

  it('under the planned top set reads below; no plan path leaves the plan out', () => {
    const f = fixture();
    const block = trainingBlocks(f.plans, f.refs, NOW_MS, TZ, null, [])[0];
    if (block === undefined) throw new Error('no block');
    // (22 Dec) A muscle is read with the sets it gets from other lifts, and its priority.
    const heavy = f.sessions.map((x) => ({ ...x, exercises: x.exercises.map((e) => ({ ...e, sets: [...e.sets, ...e.sets, ...e.sets, ...e.sets] })) }));
    const read = (secondaryMuscles: string[], priorities: ReadonlySet<'Triceps'> = new Set()) =>
      blockReviewFacts({ block, sessions: heavy, nameOf, tz: TZ, goal: 'muscle', priorities, infoOf: () => ({ primaryMuscles: ['chest'], secondaryMuscles }) }).insight.muscles.find((m) => m.group === 'Triceps')?.range;
    expect(read([])?.min).toBeGreaterThan(read(['triceps'])?.min ?? 99);
    expect(read([], new Set(['Triceps']))).not.toEqual(read([]));
    const below = blockReviewFacts({ block, sessions: f.sessions, nameOf, tz: TZ, planned: new Map([[f.bench, { value: 107.5, unit: 'kg', reps: 8 }]]) });
    expect(below.lifts[0]?.mark).toBe('below');
    const none = blockReviewFacts({ block, sessions: f.sessions, nameOf, tz: TZ });
    expect(none.lifts[0]?.plan).toBeNull();
    expect(none.lifts[0]?.mark).toBeNull();
    expect(none.targetsLine).toBeNull();
    expect(none.workoutFeel).toBeNull();
  });

  it('a block ended early shows what it has so far, labelled with the weeks done', () => {
    const f = fixture({ lastWeeks: 3 });
    // Ended Mon 28 Sep by the next plan: weeks 1-3 trained.
    const first = f.plans[0] as PlanDraft;
    const early = trainingBlocks([{ ...first, status: 'ended', ended: { atUtc: noon('2026-09-28'), opId: op(9) } } as PlanDraft], f.refs, NOW_MS, TZ, null, [])[0];
    if (early === undefined) throw new Error('no block');
    const v = blockReviewFacts({ block: early, sessions: f.sessions, nameOf, tz: TZ });
    expect(v.partial).toBe(true);
    expect(v.title).toBe('Block 1 · 3 of 6 weeks');
    expect(v.lifts[0]?.done).toBe('97.5 × 8');
  });
});

describe('next block text', () => {
  it('shows where he finished and where the next block starts', () => {
    expect(nextBlockRowText({ name: 'Bench', from: 107.5, to: 115 })).toBe('Bench 107.5 → 115');
    expect(nextBlockRowText({ name: 'Bench', from: 100, to: 100 })).toBe('Bench 100');
    expect(nextBlockRowText({ name: 'Row', from: null, to: 80 })).toBe('Row 80');
    expect(nextBlockText(6, [{ exerciseId: 'a', name: 'Bench', from: 107.5, to: 115, unit: 'kg' }, { exerciseId: 'b', name: 'Squat', from: 125, to: 135, unit: 'kg' }])).toBe('6 weeks · Bench 107.5 → 115 · Squat 125 → 135');
  });
  it('explains a decrease from a rep-short finish (9 Dec, Ben: "slightly unusual")', () => {
    // Bench finished at 107.5 for 5 reps; the next block's top set reads for 6 reps, so the 6-rep-equivalent
    // (Epley) estimate reads below 107.5 even though nothing is stale or estimated.
    expect(nextBlockRowReason({ from: 107.5, to: 105, fromReps: 5, toReps: 6, light: false, estimate: false })).toBe('5 reps, not 6');
    expect(nextBlockRowText({ name: 'Bench press', from: 107.5, to: 105, reason: '5 reps, not 6' })).toBe('Bench press 107.5 → 105 (5 reps, not 6)');
  });
  it('explains a decrease from a stale or estimated start, else says nothing invented', () => {
    expect(nextBlockRowReason({ from: 107.5, to: 105, fromReps: null, toReps: 6, light: true, estimate: false })).toBe('no recent check, a step lighter');
    expect(nextBlockRowReason({ from: 107.5, to: 105, fromReps: null, toReps: 6, light: true, estimate: true })).toBe('estimated, a step lighter');
    // No known reason: null, never a made-up one.
    expect(nextBlockRowReason({ from: 107.5, to: 105, fromReps: null, toReps: 6, light: false, estimate: false })).toBeNull();
    // Not a decrease: no reason needed.
    expect(nextBlockRowReason({ from: 100, to: 102.5, fromReps: 6, toReps: 6, light: false, estimate: false })).toBeNull();
    expect(nextBlockRowReason({ from: null, to: 100, fromReps: null, toReps: 6, light: false, estimate: false })).toBeNull();
  });
  it('is open until applied or skipped; Undo opens it again', () => {
    expect(nextBlockOpen(undefined)).toBe(true);
    expect(nextBlockOpen('undone')).toBe(true);
    expect(nextBlockOpen('applied')).toBe(false);
    expect(nextBlockOpen('skipped')).toBe(false);
  });
});

describe('recentBlockSummaries', () => {
  const mk = (n: number) => ({ v: 1 as const, n, takenAtUtc: '2026-12-0' + String(n) + 'T00:00:00.000Z', goal: 'Muscle', effort: 'standard' as const, weeks: { planned: 6, done: 6 }, endedEarly: false, deloadWeeks: [6], sessions: { done: 1, aim: 1 }, days: [], lifts: [], muscles: [] });
  it('returns the last N, newest block first', () => {
    expect(recentBlockSummaries([mk(1), mk(3), mk(2), mk(4)], 3).map((x) => x.n)).toEqual([4, 3, 2]);
    expect(recentBlockSummaries([mk(1)], 0)).toEqual([]);
  });
});
