import { describe, expect, it } from 'vitest';
import type { AsPlannedSet, EquipmentInstance, Load, SessionAggregate, SessionStartChoice, SetType } from '@fizz/schemas';
import {
  calculateNextTargets,
  createMemoryRepositories,
  createSessionService,
  evaluateCoachTrigger,
  exerciseHistoryView,
  exerciseTargetHistory,
  evaluateCheckInOffer,
  DEFAULT_CHECK_IN_SETTINGS,
  effortFor,
  effortReadOf,
  lastSessionTop,
  lighterWeekOffer,
  loadReferences,
  nextTargetsFor,
  plannedVsDone,
  recentSessionsView,
  shouldAskCheckIn,
  startChoiceText,
  toHistorySessions,
  toIso,
  triggerOptsOf,
  type HistorySession,
  type HistorySet,
  type LighterWeekOfferInput,
  type NextTargetsInput,
} from '../src/index';
import { assisted, at, barbell, doubleProgression, exercise, GYM, id, idGen, kg, lb, OWNER, profile, stack, T0_MS, TZ, values } from './fixtures';
import { apply, BENCH, exercises, logCmd, setsFor, startFixture } from './session-fixture';

/** (Ben, 22 Dec) ET9–ET11: what an Easier or Harder day means next time, for stalls and for the coach. */

const DAY = 86_400_000;
const EX = id(9900);
const P = (load: Load | null, reps: number, rpe: number | null = 8, setType: SetType = 'working'): AsPlannedSet => ({ setType, load, reps: { min: reps, max: reps }, rpe });
const S = (load: Load | null, reps: number, rpe: number | null = 8, setType: SetType = 'working'): HistorySet => ({ setType, side: null, load, reps, rpe, rir: null });
const choice = (effort: 'easier' | 'harder', sets: AsPlannedSet[], change?: 'rep' | 'load' | 'sets'): SessionStartChoice => ({ effort, minutes: null, restsS: {}, planned: [{ exerciseId: EX, sets, ...(change === undefined ? {} : { change }) }] });

let n = 9950;
function hs(daysAgo: number, eq: EquipmentInstance, sets: HistorySet[], c?: SessionStartChoice): HistorySession {
  n += 1;
  return { sessionId: id(n), performedAtUtc: toIso(T0_MS - daysAgo * DAY), equipmentId: eq.id, gymId: eq.gymId, imported: false, sets, tz: TZ, ...effortFor(effortReadOf(c, EX, sets), sets) };
}
const three = (load: Load, reps: number, rpe: number | null = 8) => [0, 1, 2].map(() => S(load, reps, rpe));
const plan3 = (load: Load, reps: number) => [0, 1, 2].map(() => P(load, reps));
const rule = (history: HistorySession[], eq: EquipmentInstance): NextTargetsInput => ({ exerciseName: 'Lift', measurement: 'reps', history, rule: doubleProgression(), equipment: eq, unit: eq.unit, convention: eq.loadConvention, pain: { active: false, reportedAtUtc: null } });
const bar = barbell();

describe('ET9 an Easier day', () => {
  const normal = hs(10, bar, three(kg(100), 7));
  const easy = hs(3, bar, three(kg(95), 7, 7).slice(0, 2), choice('easier', plan3(kg(100), 7)));

  it('is skipped by next targets: from the session before it, its set count too', () => {
    expect(easy).toMatchObject({ easier: true, asPlannedSets: 3 });
    const t = calculateNextTargets(rule([easy, normal], bar));
    expect(t.basedOnSessionIds[0]).toBe(normal.sessionId);
    expect(t.sets.map((s) => s.load)).toEqual([0, 1, 2].map(() => kg(100)));
    expect(t.explanation.facts).toContain('1 Easier session was left out.');
  });

  it('did every planned set anyway: a normal session, however it was logged', () => {
    const plan = [P(kg(100), 6, 8, 'top'), P(kg(95), 8, 8, 'backoff'), P(kg(95), 8, 8, 'backoff')];
    const read = (sets: HistorySet[]) => effortReadOf(choice('easier', plan), EX, sets);
    expect(read([S(kg(95), 8, 7, 'backoff'), S(kg(102.5), 6, 8, 'top'), S(kg(95), 9, 7, 'backoff')])).toEqual({});
    expect(read([S(kg(100), 5, 8, 'top'), S(kg(95), 8, 7, 'backoff'), S(kg(95), 8, 7, 'backoff')]).easier).toBe(true);
    expect(read([S(kg(100), 6, 8, 'top'), S(kg(95), 8, 7, 'backoff')]).easier).toBe(true);
    // Logged in lb, planned in kg.
    expect(effortReadOf(choice('easier', [P(kg(100), 6)]), EX, [S(lb(220.5), 6)])).toEqual({});
    // Assisted: less help is harder. Bodyweight and added 0 are the same thing.
    expect(effortReadOf(choice('easier', [P(kg(20, 'assistance'), 8)]), EX, [S(kg(15, 'assistance'), 8)])).toEqual({});
    expect(effortReadOf(choice('easier', [P(kg(20, 'assistance'), 8)]), EX, [S(kg(25, 'assistance'), 8)]).easier).toBe(true);
    expect(effortReadOf(choice('easier', [P(null, 8)]), EX, [S(kg(0, 'added'), 8)])).toEqual({});
  });

  it('only Easier history: used. 28 days after the last normal one: the lower load, held', () => {
    expect(calculateNextTargets(rule([easy], bar)).basedOnSessionIds).toEqual([easy.sessionId]);
    const req = (history: HistorySession[]) => nextTargetsFor({ ownerId: OWNER, exerciseId: EX, exerciseName: 'Lift', measurement: 'reps', unit: 'kg', convention: 'total', equipment: bar, exercise: null, rule: doubleProgression(), workingSets: 3, history, painFlags: [], sessionPain: { active: false, reportedAtUtc: null } }).result;
    const old = hs(40, bar, three(kg(100), 7));
    expect(req([easy, old]).basedOnSessionIds[0]).toBe(easy.sessionId);
    expect(req([easy, old]).sets[0]?.load).toEqual(kg(95));
    expect(req([easy, normal]).sets[0]?.load).toEqual(kg(100));
  });

  const LIFT = exercise(9900, 'Barbell row', { movementPattern: 'horizontal_pull', mechanic: 'compound', family: 'row' });
  const gymBar = barbell({ gymId: GYM });
  const ctx = { gym: { id: GYM, name: 'Main gym', equipment: [gymBar] }, knownEquipment: new Map([[gymBar.id, gymBar]]), unit: 'kg' as const };
  const refs = (history: HistorySession[]) => loadReferences({ exercise: LIFT, history, ctx, nowMs: T0_MS });

  it('the builder’s last time and estimate skip it (so the 21 Dec rule does), but it still counts as training', () => {
    const last = hs(20, gymBar, three(kg(100), 7));
    const eased = hs(3, gymBar, three(kg(95), 7, 7), choice('easier', plan3(kg(100), 7)));
    const own = refs([eased, last]).own;
    expect(lastSessionTop(own)).toMatchObject({ value: 100, reps: 7 });
    expect(own?.gapDays).toBe(3);
    expect(refs([eased, last]).all).toHaveLength(2);
  });

  it('is never part of a stall (ST2)', () => {
    const best = hs(30, gymBar, three(kg(100), 7));
    const flat = [21, 14, 7].map((d) => hs(d, gymBar, three(kg(100), 7)));
    expect(refs([...flat, best]).own?.stalled).toBe(true);
    const eased = [21, 14, 7].map((d) => hs(d, gymBar, three(kg(95), 7, 7), choice('easier', plan3(kg(100), 7))));
    expect(refs([...eased, best]).own?.stalled).toBeUndefined();
  });
});

describe('ET10 a Harder day', () => {
  const plan = [P(kg(100), 7), P(kg(100), 7), P(kg(100), 7)];
  const last = (load: number, reps: number, rpe: number | null) => [S(kg(100), 7), S(kg(100), 7), S(kg(load), reps, rpe)];

  it('the extra rep above the planned RPE, or with none logged: repeated, no step', () => {
    expect(effortReadOf(choice('harder', plan, 'rep'), EX, last(100, 8, 9))).toEqual({ hold: true });
    expect(effortReadOf(choice('harder', plan, 'rep'), EX, last(100, 8, null))).toEqual({ hold: true });
    expect(effortReadOf(choice('harder', plan, 'rep'), EX, last(100, 8, 8))).toEqual({});
    // Only the plan met, or short of it: an ordinary session.
    expect(effortReadOf(choice('harder', plan, 'rep'), EX, last(100, 7, 9))).toEqual({});
    expect(effortReadOf(choice('harder', plan, 'rep'), EX, last(100, 5, 10))).toEqual({});
  });

  it('a raised load he made holds there; one he failed is no miss: back to the planned load', () => {
    const top = [P(kg(140), 6, 8, 'top')];
    const eq = barbell({ maxLoad: 200, plates: [{ mass: 20, count: 8 }, { mass: 10, count: 2 }, { mass: 5, count: 2 }, { mass: 2.5, count: 2 }, { mass: 1.25, count: 2 }] });
    const next = (reps: number, rpe: number) => calculateNextTargets(rule([hs(3, eq, [S(kg(142.5), reps, rpe, 'top')], choice('harder', top, 'load'))], eq));
    expect(next(6, 9)).toMatchObject({ decision: 'hold' });
    expect(next(6, 9).sets[0]?.load).toEqual(kg(142.5));
    const failed = next(4, 10);
    expect(failed.decision).toBe('hold');
    expect(failed.sets[0]?.load).toEqual(kg(140));
    const s = hs(3, eq, [S(kg(142.5), 4, 10, 'top')], choice('harder', top, 'load'));
    expect(s.sets[0]?.load).toEqual(kg(142.5));
  });

  it('an added set isn’t judged or carried forward', () => {
    const s = hs(3, bar, [...plan.map(() => S(kg(100), 8)), S(kg(100), 3, 10)], choice('harder', plan3(kg(100), 8), 'sets'));
    expect(s.asPlannedSets).toBe(3);
    expect(s.judged).toHaveLength(3);
    expect(calculateNextTargets(rule([s], bar)).decision).toBe('increase_load');
  });

  it('a hold at the stack’s max stays there', () => {
    const cable = stack();
    const t = calculateNextTargets(rule([hs(3, cable, [S(kg(50, 'stack'), 9, 9)], choice('harder', [P(kg(50, 'stack'), 8)], 'rep'))], cable));
    expect(t.sets[0]?.load?.value).toBe(50);
  });

  it('exercises it left alone, timed sets and old workouts read as ever', () => {
    expect(effortReadOf(undefined, EX, three(kg(100), 7))).toEqual({});
    expect(effortReadOf({ effort: 'as_planned', minutes: 40, restsS: { top: 120 } }, EX, three(kg(100), 7))).toEqual({});
    expect(effortReadOf(choice('harder', plan), EX, last(100, 7, 8))).toEqual({});
    expect(effortReadOf(choice('easier', plan), EX, [{ ...S(null, 0), reps: null }])).toEqual({});
    const m = assisted();
    expect(calculateNextTargets(rule([hs(3, m, three(kg(20, 'assistance'), 9, 9).slice(0, 1), choice('harder', [P(kg(20, 'assistance'), 8)], 'rep'))], m)).sets[0]?.load).toEqual(kg(20, 'assistance'));
  });
});

describe('ET10 plan vs done', () => {
  it('missing only Harder’s rep or added set is a hit; short of the plan is still short', () => {
    let s = startFixture().state;
    const sets = setsFor(s, BENCH).filter((x) => x.setType === 'working');
    const min = sets[0]?.planned.reps?.min ?? 0;
    const load = sets[0]?.planned.load ?? null;
    if (load === null) throw new Error('fixture');
    const day = (reps: number, change: 'rep' | 'sets', count: number) => {
      s = startFixture().state;
      setsFor(s, BENCH).filter((x) => x.setType === 'working').forEach((x, i) => {
        if (i < count) s = apply(s, logCmd(x.id, values(load, reps), 100 + i * 100, `h-${String(i)}`));
      });
      const raise = change === 'rep' ? sets.at(-1)?.id : null;
      return {
        ...s,
        sets: s.sets.map((x) => (x.id === raise ? { ...x, planned: { ...x.planned, reps: { min: min + 1, max: min + 1 } } } : x)),
        session: { ...s.session, startChoice: { effort: 'harder' as const, minutes: null, restsS: {}, planned: [{ exerciseId: BENCH, change, sets: sets.slice(0, change === 'rep' ? sets.length : -1).map(() => P(load, min)) }] } },
      };
    };
    const verdict = (a: SessionAggregate) => exerciseTargetHistory([a], BENCH).rows[0]?.verdict;
    expect(verdict(day(min, 'rep', sets.length))).toBe('hit');
    expect(verdict(day(min - 1, 'rep', sets.length))).toBe('short');
    expect(verdict(day(min, 'sets', sets.length - 1))).toBe('hit');
    expect(plannedVsDone(day(min, 'rep', sets.length))?.rows.find((r) => r.exerciseId === BENCH)?.verdict).toBe('hit');
  });
});

describe('ET8 rule T', () => {
  const state = (c: SessionStartChoice): SessionAggregate => {
    const s = startFixture().state;
    return { ...s, session: { ...s.session, startChoice: c } };
  };
  it('no `too easy` on an Easier day; missing only Harder’s rep isn’t `too hard`', () => {
    const s = state({ effort: 'harder', minutes: null, restsS: {}, planned: [{ exerciseId: BENCH, change: 'rep', sets: [P(kg(100), 7), P(kg(100), 7)] }] });
    const set = setsFor(s, BENCH).find((x) => x.setType === 'working');
    if (set === undefined) throw new Error('fixture');
    const raised = { ...set, planned: { ...set.planned, reps: { min: 8, max: 8 } } };
    expect(triggerOptsOf(s, raised).harderRep).toBe(true);
    expect(triggerOptsOf(s, { ...set, planned: { ...set.planned, reps: { min: 7, max: 7 } } }).harderRep).toBe(false);
    const easy = state({ effort: 'easier', minutes: null, restsS: {} });
    expect(triggerOptsOf(easy, set).easier).toBe(true);
    const done = { id: set.id, version: 2, setType: 'working' as const, status: 'completed' as const, planned: { reps: { min: 6, max: 8 }, rpe: 8, rir: null }, actual: { reps: 8, rpe: 4, rir: null } };
    expect(evaluateCoachTrigger(done, 1)?.kind).toBe('rpe_low');
    expect(evaluateCoachTrigger(done, 1, undefined, undefined, triggerOptsOf(easy, set))).toBeNull();
  });
});

describe('stored on the workout, and what the coach reads', () => {
  it('Start stores the choice once; commands keep it; absent as planned', async () => {
    const repos = createMemoryRepositories();
    await repos.profiles.save(profile(), null);
    for (const eq of [barbell(), stack()]) await repos.equipment.save(eq, null);
    for (const ex of exercises.values()) await repos.exercises.save(ex, null);
    const routine = startFixture().input.routine;
    if (!routine) throw new Error('fixture');
    await repos.routines.save(routine, null);
    const svc = createSessionService(repos, idGen());
    const c: SessionStartChoice = { effort: 'easier', minutes: 40, restsS: { top: 120 } };
    const req = { ownerId: OWNER, gymId: GYM, routineId: id(300), opId: 'start-e1', at: at(0), startChoice: c };
    const first = await svc.start(req);
    if (!first.ok) throw new Error('start');
    const sid = first.aggregate.session.id;
    expect((await repos.sessions.get(sid))?.session.startChoice).toEqual(c);
    const again = await svc.start({ ...req, startChoice: { ...c, effort: 'harder' } });
    expect(again.ok && again.duplicate && again.aggregate.session.startChoice).toEqual(c);
    const w = setsFor(first.aggregate, BENCH).find((x) => x.setType !== 'warmup');
    if (!w) throw new Error('fixture');
    const logged = await svc.dispatch(sid, logCmd(w.id, values(kg(60), 8), 30, 'log-e1'));
    expect(logged.ok && logged.aggregate.session.startChoice).toEqual(c);
  });

  it('the coach reads the day labelled, with what it means', () => {
    let s = startFixture().state;
    setsFor(s, BENCH).filter((x) => x.setType !== 'warmup').forEach((set, i) => {
      s = apply(s, logCmd(set.id, values(kg(95), 6), 100 + i * 100, `e-${String(i)}`));
    });
    s = apply(s, { type: 'finish', at: at(900), opId: 'fin', expectedVersion: s.session.version, endedAt: null });
    const eased: SessionAggregate = { ...s, session: { ...s.session, startChoice: { effort: 'easier', minutes: 40, restsS: {}, planned: [{ exerciseId: BENCH, sets: [P(kg(100), 7), P(kg(100), 7)] }] } } };
    expect(toHistorySessions(eased, BENCH)[0]?.easier).toBe(true);
    expect(toHistorySessions(s, BENCH)[0]?.easier).toBeUndefined();
    const r = recentSessionsView({ sessions: [eased], count: 5, gymNames: {} });
    expect(r.sessions[0]?.effort).toBe('Easier');
    expect(r.effortNote).toMatch(/lighter on purpose/);
    expect(recentSessionsView({ sessions: [s], count: 5, gymNames: {} }).effortNote).toBeUndefined();
    expect(exerciseHistoryView({ exerciseId: BENCH, exerciseName: 'Bench', sessions: [eased], limit: 5, gymNames: {}, equipmentNames: {} }).sessions[0]?.effort).toBe('Easier');
    expect(startChoiceText({ effort: 'harder', minutes: 40, restsS: { top: 90 } })).toBe('Harder · 40 min · own rests');
    expect(startChoiceText({ effort: 'as_planned', minutes: null, restsS: {} })).toBeNull();
  });
});

describe('ET11 one `Lighter week?` offer', () => {
  const w = (date: string, effort: 'easier' | 'as_planned' | 'harder' = 'easier', deload = false) => ({ date, startedAtUtc: `${date}T08:00:00.000Z`, effort, deload });
  const base: LighterWeekOfferInput = { workouts: [w('2026-12-20'), w('2026-12-17'), w('2026-12-14'), w('2026-12-11', 'as_planned')], nextDeloadDate: null, lastOfferedDate: null };
  it('three Easier in a row within 14 days', () => {
    expect(lighterWeekOffer(base)).toBe(true);
    expect(lighterWeekOffer({ ...base, workouts: base.workouts.slice(0, 2) })).toBe(false);
    expect(lighterWeekOffer({ ...base, workouts: [w('2026-12-20'), w('2026-12-17', 'as_planned'), w('2026-12-14'), w('2026-12-12')] })).toBe(false);
    expect(lighterWeekOffer({ ...base, workouts: [w('2026-12-20'), w('2026-12-17'), w('2026-12-06')] })).toBe(true);
    expect(lighterWeekOffer({ ...base, workouts: [w('2026-12-20'), w('2026-12-17'), w('2026-12-05')] })).toBe(false);
    expect(lighterWeekOffer({ ...base, workouts: base.workouts.map((x) => ({ ...x, effort: 'harder' as const })) })).toBe(false);
  });
  it('not in or within 7 days of a deload, nor on a return', () => {
    expect(lighterWeekOffer({ ...base, nextDeloadDate: '2026-12-27' })).toBe(false);
    expect(lighterWeekOffer({ ...base, nextDeloadDate: '2026-12-28' })).toBe(true);
    expect(lighterWeekOffer({ ...base, workouts: [w('2026-12-20', 'easier', true), w('2026-12-17'), w('2026-12-14')] })).toBe(false);
    expect(lighterWeekOffer({ ...base, workouts: [w('2026-12-20'), w('2026-12-19'), w('2026-12-18'), w('2026-12-13', 'as_planned', true)] })).toBe(false);
    expect(lighterWeekOffer({ ...base, workouts: [w('2026-12-20'), w('2026-12-17'), w('2026-12-14'), w('2026-11-30', 'as_planned')] })).toBe(false);
  });
  it('then nothing for 28 days', () => {
    expect(lighterWeekOffer({ ...base, lastOfferedDate: '2026-11-23' })).toBe(false);
    expect(lighterWeekOffer({ ...base, lastOfferedDate: '2026-11-22' })).toBe(true);
  });
});

describe('the check-in is retired', () => {
  it('Start never asks and a low one offers nothing, whatever was saved', () => {
    expect(shouldAskCheckIn({ settings: { ...DEFAULT_CHECK_IN_SETTINGS, schedule: { kind: 'every_workout' } }, nowMs: T0_MS, weekday: 'mon', entry: 'start', recent: [] })).toEqual({ kind: 'skip', reason: 'off' });
    expect(evaluateCheckInOffer({ checkIn: { id: id(1), score: 1, reasons: ['tired'] }, settings: DEFAULT_CHECK_IN_SETTINGS, coach: 'available', anyWorkingSetLogged: false, hasPendingWorkingSet: true })).toBeNull();
  });
});
