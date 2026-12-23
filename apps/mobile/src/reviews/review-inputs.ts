/**
 * (22 Dec) What the after-workout review and the Training review read and write the same way: the exercises, a workout
 * as the coach reads it, the plan in use day by day, and a versioned change to a stored review. Local only.
 */
import { reviewLogOf, type ReviewLogSession, type ReviewPlanDayView } from '@fizz/coach';
import { exercisePool, toMs, workoutDurationMs, type HistoryWorkout } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { Exercise, SessionAggregate, TrainingReview, UserProfile, ZonedTimestamp } from '@fizz/schemas';

import type { CoachService } from '../coach/coach-service';
import type { NextWorkoutView } from './review-changes';
import type { PlanSwapService } from '../services/plan-swap-service';

export interface ReviewReaderDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  now: () => ZonedTimestamp;
  catalogueExercises?: () => readonly Exercise[];
  planContext: PlanSwapService['context'];
  /** What the next workout from a finished one starts from (`coach.nextWorkoutBasis`). */
  nextBasis?: CoachService['nextWorkoutBasis'];
}

const NEXT_WORKOUTS_MAX = 6;

/** A coach call's error as the review says it. */
export const errorState = (error: string): 'offline' | 'not_connected' | 'failed' =>
  error === 'network' ? 'offline' : error === 'auth_expired' || error === 'not_eligible' || error === 'model_gone' || error === 'unavailable' ? 'not_connected' : 'failed';

/** Why it failed, in a few words, when Ben can do something with it; null: only `Couldn’t review` (App status has the rest). */
export type ReviewFailedWhy = 'Took too long' | 'ChatGPT limit reached';
export const failedWhy = (error: string): ReviewFailedWhy | null => (error === 'timeout' ? 'Took too long' : error === 'usage_limit' ? 'ChatGPT limit reached' : null);

/** Behind `Why?` beside `Couldn’t review`. */
export const failedReason = (status: string, why: ReviewFailedWhy | null): string | null =>
  why ?? (status === 'offline' ? 'Couldn’t reach ChatGPT' : status === 'not_connected' ? 'ChatGPT isn’t connected' : status === 'failed' ? 'Something went wrong' : null);

export function createReviewReader(deps: ReviewReaderDeps) {
  const repos = () => deps.store().repos;

  async function infoOf(): Promise<(id: string) => Exercise | null> {
    const pool = new Map<string, Exercise>();
    for (const e of exercisePool(await repos().exercises.list().catch(() => [] as Exercise[]), deps.catalogueExercises?.() ?? [])) pool.set(e.id, e);
    return (id) => pool.get(id) ?? null;
  }

  const logOf = (a: HistoryWorkout | SessionAggregate, title: string, painFlagged?: ReadonlySet<string>): ReviewLogSession | null => {
    const log = reviewLogOf(a, { title, ...(painFlagged === undefined ? {} : { painFlagged }) });
    const ms = workoutDurationMs(a, toMs(deps.now().utc));
    return log === null ? null : { ...log, minutes: ms === null ? null : Math.round(ms / 60_000) };
  };

  async function planDays(info: (id: string) => Exercise | null): Promise<ReviewPlanDayView[] | null> {
    const c = await deps.planContext().catch(() => null);
    if (c === null) return null;
    // The plan's catalogue keys as this phone's exercise IDs, so the log and the plan name a lift the same way.
    const byKey = new Map<string, string>();
    const idOf = (key: string): string => byKey.get(key) ?? key;
    for (const e of deps.catalogueExercises?.() ?? []) if (e.catalogueKey != null) byKey.set(e.catalogueKey, e.id);
    for (const e of await repos().exercises.list().catch(() => [] as Exercise[])) if (e.catalogueKey != null) byKey.set(e.catalogueKey, e.id);
    return c.days.map((d) => ({ name: d.name, exercises: d.exercises.map((e) => ({ exerciseId: info(e.catalogueId) === null ? idOf(e.catalogueId) : e.catalogueId, name: e.name, sets: e.sets ?? 0, reps: e.reps ?? null })) }));
  }

  /**
   * (coach-review §5) With no plan: the next workout from each of these, newest first, one a name. A saved workout as it
   * is saved, else the workout as it was done.
   */
  async function nextWorkouts(sources: readonly { sessionId: string; name: string }[], info: (id: string) => Exercise | null): Promise<NextWorkoutView[]> {
    const out: NextWorkoutView[] = [];
    for (const s of sources) {
      if (out.length >= NEXT_WORKOUTS_MAX) break;
      if (out.some((d) => d.name === s.name)) continue;
      const b = await deps.nextBasis?.(s.sessionId).catch(() => null);
      if (b == null) continue;
      const routine = b.basis.kind === 'routine' ? await repos().routines.get(b.basis.routineId).catch(() => null) : null;
      const source = routine === null ? await repos().sessions.get(s.sessionId).catch(() => null) : null;
      const name = routine?.name ?? s.name;
      if (out.some((d) => d.name === name)) continue;
      out.push({
        name,
        sourceSessionId: s.sessionId,
        exercises: b.slots.map((slot) => {
          const work = routine?.exercises.find((e) => e.id === slot.slotKey)?.setTemplates.filter((t) => t.setType !== 'warmup');
          const reps = work?.[0]?.targetReps ?? null;
          const done = (source?.sets ?? []).filter((x) => x.status === 'completed' && x.setType !== 'warmup' && source?.exercises.some((e) => e.id === x.sessionExerciseId && e.exerciseId === slot.exerciseId) === true).length;
          return { exerciseId: slot.exerciseId, name: info(slot.exerciseId)?.name ?? slot.name, sets: work?.length ?? done, reps: reps === null ? null : reps.min === reps.max ? String(reps.min) : `${String(reps.min)}–${String(reps.max)}` };
        }),
      });
    }
    return out;
  }

  /** Read-modify-write of a stored review at the version read, one retry (rule 5). Null: gone or couldn't save. */
  async function change(reviewId: string, opId: string, next: (r: TrainingReview) => TrainingReview | null): Promise<TrainingReview | null> {
    const owner = await deps.profile();
    if (owner === null) return null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const r = await repos().reviews.get(reviewId).catch(() => null);
      if (r === null || r.ownerId !== owner.id) return null;
      if (r.opIds.includes(opId)) return r;
      const n = next(r);
      if (n === null) return null;
      const w = await repos().reviews.update(owner.id, { ...n, version: r.version + 1, updatedAtUtc: deps.now().utc, opIds: [...r.opIds.slice(-19), opId] }, r.version, opId).catch(() => null);
      if (w !== null && (w.status === 'written' || w.status === 'replayed')) return w.review;
    }
    return null;
  }

  return { infoOf, logOf, planDays, nextWorkouts, change };
}
