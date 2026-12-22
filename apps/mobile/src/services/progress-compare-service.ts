/**
 * (Ben, 22 Dec; build-22dec S4) Progress against the period before: the Lifts list with each lift's change, and the
 * earlier period's line for one lift, Training and bodyweight, placed over this one. Local reads only, no AI, nothing
 * stored. The Training headlines, records, calendar and muscles stay `progress.training()`'s.
 */
import { alignPoints, compareChange, defaultLiftPicks, liftCompare, localDateOf, localWeekBounds, periodBar, toIso, toMs, trackedLiftPicks, trainingCompare, type CompareChange, type CompareInput, type CompareLiftRequest, type ComparePoint, type LiftCompare, type PeriodBarView, type TrainingCompare } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { Exercise, UserProfile, ZonedTimestamp } from '@fizz/schemas';

import type { BodyweightService } from './bodyweight-service';
import type { PeriodChoice, ProgressService } from './progress-service';
import { createVersionMemo } from './version-memo';

export interface ProgressCompareDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  now: () => ZonedTimestamp;
  progress: Pick<ProgressService, 'projected' | 'healthSessions'>;
  bodyweight: Pick<BodyweightService, 'card'>;
  planMainLifts: () => Promise<string[] | null>;
  /** Ben's own picks (Overview). */
  progressLifts: () => Promise<string[]>;
  catalogueExercises: () => readonly Exercise[];
}

export interface LiftsCompareView {
  bar: PeriodBarView;
  /** His tracked lifts, then the plan's main lifts; empty: nothing logged. */
  lifts: LiftCompare[];
}

export interface BodyCompareView {
  bar: PeriodBarView;
  unit: 'kg' | 'lb';
  now: ComparePoint[] | null;
  previous: ComparePoint[] | null;
  /** The 7-day average at the end of the period against the one before's; null: one side has nothing. `tone` is only the direction: more isn't better here. */
  change: CompareChange | null;
}

const WEEK_MS = 7 * 86_400_000;

export function createProgressCompareService(deps: ProgressCompareDeps) {
  const repos = () => deps.store().repos;

  async function base(choice: PeriodChoice): Promise<{ input: CompareInput; bar: PeriodBarView; nameOf: (id: string) => string | null } | null> {
    const p = await deps.profile();
    const projected = p === null ? null : await deps.progress.projected();
    if (p === null || projected === null) return null;
    const nowMs = toMs(deps.now().utc);
    const today = localDateOf(nowMs, p.timezone);
    const { sessions } = projected;
    const held = await repos().painFlags.heldSessions(p.id).catch(() => new Map<string, Set<string>>());
    const easier = new Set(sessions.flatMap((s) => s.exercises.filter((e) => e.easier === true).map((e) => `${s.sessionId}|${e.exerciseId}`)));
    // A deload week is a whole week: only the week view can turn on it (a longer period's best is from its other weeks).
    const deload = new Set<string>();
    if (choice.span === 'week') {
      const start = localWeekBounds(nowMs, p.timezone).startMs + (Math.min(0, choice.offset) - 2) * WEEK_MS;
      const read = await repos().sessions.listFinishedBetweenReadable(p.id, toIso(start - 86_400_000), toIso(start + 3 * WEEK_MS + 86_400_000)).catch(() => null);
      for (const a of read?.sessions ?? []) if (a.session.deload !== undefined) deload.add(a.session.id);
    }
    const earliest = sessions.reduce((d, s) => (s.date < d ? s.date : d), today);
    return {
      bar: periodBar({ today, span: choice.span, offset: choice.offset, earliest }),
      nameOf: projected.nameOf,
      input: { sessions, today, span: choice.span, offset: Math.min(0, choice.offset), unit: p.preferredUnit, implementsOf: projected.implementsOf, skip: (sessionId, exerciseId) => deload.has(sessionId) || easier.has(`${sessionId}|${exerciseId}`) || held.get(exerciseId)?.has(sessionId) === true },
    };
  }

  async function readLifts(choice: PeriodChoice): Promise<LiftsCompareView | null> {
    const b = await base(choice);
    if (b === null) return null;
    const [planMains, picked, stored] = await Promise.all([deps.planMainLifts().catch(() => null), deps.progressLifts().catch(() => []), repos().exercises.list().catch(() => [] as Exercise[])]);
    const info = new Map([...deps.catalogueExercises(), ...stored].map((e) => [e.id, e]));
    const logged = new Set(b.input.sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId)));
    const { ids } = trackedLiftPicks({ picked, defaults: defaultLiftPicks({ planMains, sessions: b.input.sessions, info: (id) => info.get(id) ?? null, today: b.input.today }), logged: (id) => logged.has(id) });
    return { bar: b.bar, lifts: ids.flatMap((exerciseId) => liftCompare(b.input, { exerciseId, ...nameFor(b.nameOf(exerciseId)) }) ?? []) };
  }

  const nameFor = (name: string | null): { name?: string } => (name === null ? {} : { name });

  /** Kept while nothing is written, as Progress's own reads are. */
  const memo = createVersionMemo<unknown>(12);
  async function kept<T>(kind: string, req: unknown, read: () => Promise<T>): Promise<T> {
    const p = await deps.profile();
    const day = p === null ? '' : localDateOf(toMs(deps.now().utc), p.timezone);
    return (await memo.get(deps.store(), JSON.stringify([kind, p?.id, p?.timezone, p?.preferredUnit, day, req]), read)) as T;
  }

  return {
    /** Lifts › Overall: each tracked lift, its change this period and the one before. Null without a profile. */
    lifts(choice: PeriodChoice): Promise<LiftsCompareView | null> {
      return kept('lifts', choice, () => readLifts(choice));
    },

    /** One lift opened: this period's line and the one before's, in the measure shown. Null: never logged. */
    lift(req: CompareLiftRequest, choice: PeriodChoice): Promise<{ bar: PeriodBarView; lift: LiftCompare } | null> {
      return kept('lift', [req, choice], async () => {
        const b = await base(choice);
        const lift = b === null ? null : liftCompare(b.input, { ...nameFor(b.nameOf(req.exerciseId)), ...req });
        return b === null || lift === null ? null : { bar: b.bar, lift };
      });
    },

    /** Training: Sessions, Time and Sets, both periods, in the chart's own buckets. */
    training(choice: PeriodChoice): Promise<TrainingCompare | null> {
      return kept('training', choice, async () => {
        const b = await base(choice);
        return b === null ? null : trainingCompare({ sessions: b.input.sessions, healthSessions: await deps.progress.healthSessions().catch(() => []), today: b.input.today, span: choice.span, offset: choice.offset });
      });
    },

    /** Body: bodyweight as logged, both periods. */
    async body(choice: PeriodChoice): Promise<BodyCompareView | null> {
      const p = await deps.profile();
      if (p === null) return null;
      const today = localDateOf(toMs(deps.now().utc), p.timezone);
      const bar = periodBar({ today, span: choice.span, offset: choice.offset });
      const before = periodBar({ today, span: choice.span, offset: Math.min(0, choice.offset) - 1 });
      const [now, previous] = await Promise.all([deps.bodyweight.card('all', bar.window), deps.bodyweight.card('all', before.window)]);
      if (now === null || previous === null) return null;
      return { bar, unit: now.unit, now: alignPoints(now.view.points, bar.full), previous: alignPoints(previous.view.points, before.full), change: compareChange(now.view.average.at(-1) ?? null, previous.view.average.at(-1) ?? null, now.unit) };
    },
  };
}

export type ProgressCompareService = ReturnType<typeof createProgressCompareService>;
