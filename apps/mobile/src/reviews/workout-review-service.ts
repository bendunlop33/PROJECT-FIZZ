/**
 * The after-workout review (Ben, 21–22 Dec; build-22dec S3). In-process; the only network call is the model port, on
 * the ChatGPT-plan route only (rule 7), and nothing waits for it (rule 1).
 *
 * - **When:** once by itself when a live workout is finished (`ensure`, not awaited by Finish); a run a force-close cut
 *   off, or one that was offline within a day, is picked up on the next open (`resume`); else `Try again` (`retry`).
 * - **Stored** only once written (a phone with no coach stores nothing), on the workout's `post_session` review (Your data: in backups, export and Delete my data; removed with
 *   the workout when it is purged). One `current` review a workout. Its input hash is the workout as done (sets, order,
 *   pain, Start choice), so a corrected set makes it `out_of_date` until Ben runs it again; his feel tap or a note doesn't.
 * - **Never here:** next-time weights and reps. Those are the existing `Next time` rows (the coach's saved targets, or
 *   the built-in rule's, labelled), read in as they are. The one change it may suggest is a saved plan proposal.
 *
 * Not proven on the device: the request has to run on Ben's iPhone, on his plan, before it counts as working.
 */
import { askForReview, buildWorkoutReviewRequest, builderModelFor, checkWorkoutReview, WORKOUT_REVIEW_EARLIER_MAX, workoutDoneHeadline, workoutFactsLine, type CoachModelPort, type ReviewFailure, type TurnTimers, type WorkoutReviewInput } from '@fizz/coach';
import { comparableItems, deriveId, feedWorkoutTitle, formatMinutes, isInHistory, localDateOf, localDateText, stableStringify, toIso, toMs, workoutDurationMs, workoutMapMuscles, type HistoryWorkout, type WorkoutMapView } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import { BUILDER_COACH_TOOL, type Exercise, type ReviewAnswer, type ReviewCoach, type ReviewCompare, type SessionAggregate, type TrainingReview, type UserProfile, type WorkoutPicture, type WorkoutReviewChange, type WorkoutReviewContent, type ZonedTimestamp } from '@fizz/schemas';

import type { CoachAvailability, CoachService } from '../coach/coach-service';
import type { NextTimeView } from '../coach/next-time-view';
import type { PlanSwapService } from '../services/plan-swap-service';
import { createReviewReader, errorState, failedReason, failedWhy, type ReviewFailedWhy } from './review-inputs';
import type { ReviewFailures } from './review-failures';
import type { ReviewAttempts } from './review-attempts';
import { harderOn, REVIEW_CHANGE_COPY, type NextWorkoutView, type ReviewChangeOutcome, type ReviewChanges } from './review-changes';

export interface WorkoutReviewServiceDeps {
  store: () => Store;
  profile: () => Promise<UserProfile | null>;
  now: () => ZonedTimestamp;
  newId: () => string;
  availability: () => Promise<CoachAvailability>;
  model?: () => CoachModelPort;
  catalogueExercises?: () => readonly Exercise[];
  planContext: PlanSwapService['context'];
  nextBasis?: CoachService['nextWorkoutBasis'];
  changes: ReviewChanges;
  /** Automatic tries, remembered on this phone (`review-attempts`). */
  attempts: ReviewAttempts;
  /** Why one failed, for App status. */
  failures?: Pick<ReviewFailures, 'record'>;
  /** The app's timers: they stop while it is in the background. */
  timers?: TurnTimers;
  /** Called once a review is stored: the workout's own backup was made before it. */
  saved?: () => void;
  /** The Summary's own `Next time` (`nextTimeView`), as it stands. */
  nextTime: (sessionId: string) => Promise<NextTimeView | null>;
}

export type WorkoutReviewState = 'none' | 'writing' | 'done' | 'out_of_date' | 'offline' | 'not_connected' | 'failed';

export interface ReviewSuggestionView {
  id: string;
  /** Code's: `Move shoulder press to 2nd in Push A`. */
  title: string;
  why: string;
  /** Behind `Why?`. */
  evidence: string[];
  /** `Push A, every week`. */
  lands: string | null;
  status: ReviewAnswer;
  /** `Apply` and `Skip` while open; `Undo` once applied. */
  canApply: boolean;
  canUndo: boolean;
}

/** One line of a list: the headline without its full stop, and the lead. */
export interface WorkoutReviewLine {
  headline: string;
  lead: string | null;
}

export interface WorkoutReviewView {
  sessionId: string;
  title: string;
  /** `65 min · 12 sets`. */
  meta: string;
  state: WorkoutReviewState;
  /** `Reviewing…`, `Couldn’t review`; null when done. */
  statusText: string | null;
  /** Why it couldn't, when Ben can do something with it: never on the line itself. */
  why: ReviewFailedWhy | null;
  /** Behind `Why?` beside `Couldn’t review`; null: it didn't fail. */
  reason: string | null;
  canRetry: boolean;
  /** The coach's, else code's `Push A done.` */
  headline: string;
  by: 'coach' | 'code';
  lead: string | null;
  win: WorkoutReviewContent['win'];
  compare: ReviewCompare | null;
  suggestion: ReviewSuggestionView | null;
  /** (22 Dec, coach-review §2) Empty: made before points (`lead`, `win`, `compare`). `change`: the one is under this point. */
  points: { id: string; statement: string; line: string | null; more: string | null; picture: WorkoutPicture | null; change: boolean }[];
  question: (NonNullable<WorkoutReviewContent['question']> & { reviewId: string }) | null;
  /** Code's: planned sets done and what was skipped; null with no plan. */
  facts: { planned: number; done: number; skipped: string[] } | null;
  /** This workout's sets against that day's plan. */
  map: WorkoutMapView;
  /** Null in a lighter week, or with nothing to show. `builtIn`: the rules made every row (label it `built-in`). */
  nextTime: { view: NextTimeView; builtIn: boolean; /** Row keys held for pain: no `Undo` on them. */ held: string[] } | null;
}

export const WORKOUT_REVIEW_COPY = {
  writing: 'Reviewing…',
  offline: 'Couldn’t review',
  not_connected: 'Couldn’t review',
  failed: 'Couldn’t review',
  out_of_date: 'Out of date',
  missing: 'Not found',
} as const;

const DAY_MS = 86_400_000;
const LOOK_BACK_DAYS = 70;

type Run = { status: 'reviewed' | 'cached' | 'offline' | 'not_connected' | 'failed' | 'nothing'; why?: ReviewFailedWhy };
type Asked = { coach: ReviewCoach; content?: WorkoutReviewContent; failure?: ReviewFailure };

/** What the review was made from: a corrected set, order, pain mark or Start choice changes it; feel and notes don't. */
export function workoutReviewHash(a: Pick<SessionAggregate, 'session' | 'exercises' | 'sets'>): string {
  const rows = a.exercises.filter((e) => e.removed === undefined).map((e) => ({ id: e.id, exerciseId: e.exerciseId, order: e.order }));
  const sets = a.sets.filter((s) => s.status !== 'deleted' && s.setType !== 'warmup').map((s) => ({ id: s.id, status: s.status, actual: s.actual, out: [...(s.exclusions ?? [])].sort() }));
  return deriveId(`workout-review:${stableStringify({ rows, sets, choice: a.session.startChoice?.effort ?? null, deload: a.session.deload !== undefined })}`);
}

/** False: the coach's own headline couldn't be used, so `Push A done.` is code's. */
const headlineByCoach = (r: TrainingReview | null): boolean => r?.coach.status === 'reviewed' && r.coach.verdict !== null;

/** The best set a point shows, for the record check and an older layout. */
const winOf = (c: WorkoutReviewContent): WorkoutReviewContent['win'] => {
  const p = (c.points ?? []).find((x) => x.picture?.kind === 'last_today')?.picture;
  return p?.kind === 'last_today' ? { exerciseId: p.exerciseId, name: p.name, before: p.before.text, now: p.now.text } : null;
};

export function createWorkoutReviewService(deps: WorkoutReviewServiceDeps) {
  const repos = () => deps.store().repos;
  const { infoOf, logOf, planDays, nextWorkouts, change } = createReviewReader(deps);
  const running = new Map<string, Promise<Run>>();
  /** Why a workout has no review yet, this run of the app only: nothing is stored until there is a review to keep. */
  const unsettled = new Map<string, 'offline' | 'not_connected' | 'failed'>();
  const failedFor = new Map<string, ReviewFailedWhy>();
  const listeners = new Set<(sessionId: string) => void>();
  const emit = (sessionId: string) => {
    for (const l of listeners) {
      try {
        l(sessionId);
      } catch {
        // A listener's failure never stops the run.
      }
    }
  };

  async function workoutOf(owner: UserProfile, sessionId: string): Promise<SessionAggregate | null> {
    const a = await repos().sessions.get(sessionId).catch(() => null);
    return a === null || a.session.ownerId !== owner.id || !isInHistory(a.session) ? null : a;
  }

  /** Today's workout, up to 3 earlier sessions of its day and the last 2 of each of its lifts. */
  async function gather(owner: UserProfile, a: SessionAggregate): Promise<(WorkoutReviewInput & { next: NextWorkoutView[] }) | null> {
    const info = await infoOf();
    const title = feedWorkoutTitle(a, info);
    const flags = await repos().painFlags.listActive(owner.id).catch(() => []);
    const painFlagged = new Set(flags.map((f) => f.exerciseId));
    const today = logOf(a, title, painFlagged);
    if (today === null) return null;
    const startMs = toMs(a.session.startedAt.utc);
    const past = await repos().sessions.listFinishedBetweenReadable(owner.id, toIso(startMs - LOOK_BACK_DAYS * DAY_MS), a.session.startedAt.utc).catch(() => ({ sessions: [] as HistoryWorkout[] }));
    const before = past.sessions.filter((x) => x.session.id !== a.session.id && toMs(x.session.startedAt.utc) < startMs).sort((x, y) => toMs(y.session.startedAt.utc) - toMs(x.session.startedAt.utc));
    const routineOf = (x: Pick<SessionAggregate, 'session'>): string | null => x.session.planDay?.templateRoutineId ?? x.session.routineId;
    const sameDay = before.filter((x) => (routineOf(a) !== null ? routineOf(x) === routineOf(a) : feedWorkoutTitle(x, info) === title)).slice(0, 3);
    const picked = new Map(sameDay.map((x) => [x.session.id, x]));
    for (const e of today.exercises) {
      const with2 = before.filter((x) => x.exercises.some((r) => r.exerciseId === e.exerciseId && r.removed === undefined && x.sets.some((s) => s.sessionExerciseId === r.id && s.status === 'completed'))).slice(0, 2);
      // The last time on the same equipment too, when neither of those was: what today can be set against.
      const logs = with2.flatMap((x) => logOf(x, '')?.exercises.filter((r) => r.exerciseId === e.exerciseId && r.done.length > 0) ?? []);
      if (e.done.length > 0 && with2.length > 0 && !logs.some((r) => comparableItems(r.item, e.item))) {
        const same = before.find((x) => x.exercises.some((r) => r.exerciseId === e.exerciseId) && logOf(x, '')?.exercises.some((r) => r.exerciseId === e.exerciseId && r.done.length > 0 && comparableItems(r.item, e.item)) === true);
        if (same !== undefined) with2.push(same);
      }
      for (const x of with2) if (picked.size < WORKOUT_REVIEW_EARLIER_MAX) picked.set(x.session.id, x);
    }
    const earlier = [...picked.values()].flatMap((x) => logOf(x, feedWorkoutTitle(x, info)) ?? []);
    const answers = (await repos().reviews.listCurrent(owner.id, 'post_session', 40).catch(() => [] as TrainingReview[])).filter((r) => r.workout?.question?.answer != null && r.subject.kind === 'post_session' && picked.has(r.subject.sessionId));
    const answered = answers[0];
    const from = answered?.subject.kind === 'post_session' ? earlier.find((s) => answered.subject.kind === 'post_session' && s.sessionId === answered.subject.sessionId) : undefined;
    const q = answered?.workout?.question;
    const plan = await planDays(info);
    const next = plan === null ? await nextWorkouts([{ sessionId: a.session.id, name: title }], info) : [];
    return { today, earlier, plan, next, ended: plan !== null && (await deps.changes.waiting()), painFlagged, lastAnswer: q?.answer == null || from === undefined ? null : { date: from.date, question: q.text, answer: q.answer } };
  }

  const currentOf = (ownerId: string, sessionId: string): Promise<TrainingReview | null> => repos().reviews.current(ownerId, { kind: 'post_session', sessionId }).catch(() => null);

  async function ask(input: WorkoutReviewInput & { next: NextWorkoutView[] }, reviewId: string): Promise<Asked> {
    if (deps.model === undefined) return { coach: { status: 'not_connected' } };
    const a = await deps.availability().catch((): CoachAvailability => ({ status: 'not_connected', model: null }));
    if (a.status !== 'ok' || a.model === null) return { coach: { status: a.status === 'offline' ? 'offline' : 'not_connected' } };
    const model = builderModelFor('review', { main: a.model, light: a.workoutModelGone === true ? null : (a.workoutModel ?? null) });
    const answer = await askForReview({
      port: deps.model(),
      request: buildWorkoutReviewRequest(input, model),
      tool: BUILDER_COACH_TOOL.workoutReview,
      ...(deps.timers === undefined ? {} : { timers: deps.timers }),
      now: () => toMs(deps.now().utc),
      check: (args) => {
        const c = checkWorkoutReview(args, input);
        return { value: c, good: c.headlineBy === 'coach' && (c.content.points ?? []).length > 0, some: c.headlineBy === 'coach' || (c.content.points ?? []).length > 0 || c.content.question !== null, dropped: c.dropped };
      },
    });
    if (!answer.ok) {
      await deps.failures?.record('workout', answer.failure);
      const status = errorState(answer.failure.kind);
      return { coach: status === 'failed' ? { status, atUtc: deps.now().utc } : { status }, failure: answer.failure };
    }
    const checked = answer.value;
    let content = checked.content;
    let changeId: string | null = null;
    if (checked.suggestion !== null) {
      const s = checked.suggestion;
      const actionId = await deps.changes.propose({ change: s.change, plan: input.plan, next: input.next, reason: s.why, opId: `workout-review-change:${reviewId}:${deps.newId()}` });
      changeId = actionId;
      if (actionId !== null) content = { ...content, suggestion: { id: actionId, change: s.change, title: s.title, why: s.why, evidence: s.evidence, ...(s.lands === null ? {} : { lands: s.lands }), actionId, status: 'open' } };
    }
    // The check marks the point its change is on; the saved change has its own ID, or was refused.
    content = { ...content, points: (content.points ?? []).map((p) => ({ ...p, changeId: p.changeId === null ? null : changeId })) };
    return { coach: { status: 'reviewed', verdict: checked.headlineBy === 'coach' ? content.headline : null, lines: (content.points ?? []).flatMap((p) => p.line ?? []), actionIds: content.suggestion?.actionId == null ? [] : [content.suggestion.actionId], numbersChecked: true }, content };
  }

  async function run(sessionId: string): Promise<Run> {
    const owner = await deps.profile();
    if (owner === null) return { status: 'nothing' };
    const a = await workoutOf(owner, sessionId);
    if (a === null || !a.sets.some((s) => s.status === 'completed' && s.setType !== 'warmup')) return { status: 'nothing' };
    const inputsHash = workoutReviewHash(a);
    const previous = await currentOf(owner.id, sessionId);
    if (previous?.coach.status === 'reviewed' && previous.inputsHash === inputsHash) return { status: 'cached' };
    emit(sessionId);
    const opId = `workout-review:${deps.newId()}`;
    const id = deriveId(opId);
    const input = await gather(owner, a).catch(() => null);
    const askedAtMs = toMs(deps.now().utc);
    const broken = async (kind: 'app_error' | 'not_saved', detail: string | null): Promise<void> => {
      await deps.failures?.record('workout', { kind, detail, sizes: null, ms: toMs(deps.now().utc) - askedAtMs, tries: 1 });
    };
    if (input === null) await broken('app_error', 'reading the log');
    const asked = input === null ? null : await ask(input, id).catch(async (e: unknown) => {
      await broken('app_error', e instanceof Error ? e.name : null);
      return null;
    });
    const status = asked?.coach.status;
    if (asked?.content === undefined) {
      const why = asked?.failure === undefined ? null : failedWhy(asked.failure.kind);
      return { status: status === 'offline' || status === 'not_connected' ? status : 'failed', ...(why === null ? {} : { why }) };
    }
    // A change Ben applied from the review this one replaces stays, with its Undo.
    const applied = previous?.workout?.suggestion?.status === 'applied' ? previous.workout.suggestion : null;
    const at = deps.now();
    const review: TrainingReview = { id, ownerId: owner.id, version: 1, createdAtUtc: at.utc, updatedAtUtc: at.utc, subject: { kind: 'post_session', sessionId }, inputsHash, facts: [], coach: asked.coach, status: 'current', supersededById: null, opIds: [opId], createdAt: at, workout: { ...asked.content, suggestion: applied ?? asked.content.suggestion } };
    const w = await repos().reviews.record(owner.id, review).catch(() => null);
    if (w === null || w.status === 'invalid' || w.status === 'stale') {
      await broken('not_saved', w?.status ?? null);
      return { status: 'failed' };
    }
    if (w.status !== 'written') return { status: 'cached' };
    deps.saved?.();
    return { status: 'reviewed' };
  }

  function start(sessionId: string): Promise<Run> {
    const existing = running.get(sessionId);
    if (existing !== undefined) return existing;
    const p = run(sessionId)
      .catch((): Run => ({ status: 'failed' }))
      .then((r) => {
        if (r.status === 'offline' || r.status === 'not_connected' || r.status === 'failed') unsettled.set(sessionId, r.status);
        else unsettled.delete(sessionId);
        if (r.why === undefined) failedFor.delete(sessionId);
        else failedFor.set(sessionId, r.why);
        return r;
      })
      .finally(() => {
        running.delete(sessionId);
        emit(sessionId);
      });
    running.set(sessionId, p);
    return p;
  }

  /** By itself: at most 3 tries, spaced out. */
  async function tryAlone(sessionId: string): Promise<Run> {
    if (running.has(sessionId)) return start(sessionId);
    if (!(await deps.attempts.due(sessionId))) {
      unsettled.set(sessionId, unsettled.get(sessionId) ?? 'failed');
      return { status: 'failed' };
    }
    await deps.attempts.started(sessionId);
    const r = await start(sessionId);
    await deps.attempts.ended(sessionId, r.status === 'failed' ? 'failed' : r.status === 'offline' || r.status === 'not_connected' ? 'free' : 'done');
    return r;
  }

  async function suggestionView(r: TrainingReview, outOfDate: boolean): Promise<ReviewSuggestionView | null> {
    const s = r.workout?.suggestion;
    if (s == null || s.actionId === null) return null;
    let status = s.status;
    let used = false;
    // A force-close between the plan's write and its mark: the plan says what happened.
    if (status === 'open' || status === 'applied') {
      const now = await deps.changes.state(s.actionId).catch(() => 'gone' as const);
      used = now === 'used';
      if (used) status = 'applied';
      else if (now === 'applied' || now === 'undone') status = now;
      else if (now === 'gone') status = 'stale';
    }
    return { id: s.id, title: s.title, lands: s.lands ?? null, why: s.why, evidence: s.evidence, status, canApply: status === 'open' && !outOfDate, canUndo: status === 'applied' && !used };
  }

  async function mine(sessionId: string): Promise<{ owner: UserProfile; review: TrainingReview } | null> {
    const owner = await deps.profile();
    const review = owner === null ? null : await currentOf(owner.id, sessionId);
    return owner === null || review === null ? null : { owner, review };
  }

  const mark = (reviewId: string, status: ReviewAnswer): Promise<TrainingReview | null> =>
    change(reviewId, `workout-review-mark:${deriveId(`${reviewId}|${status}`)}`, (r) => (r.workout?.suggestion == null ? null : { ...r, workout: { ...r.workout, suggestion: { ...r.workout.suggestion, status } } }));

  const missing: ReviewChangeOutcome = { ok: false, reason: 'stale', message: WORKOUT_REVIEW_COPY.missing };

  return {
    /** Called with the workout's ID whenever its review moves (started, answered, a tap). */
    subscribe(listener: (sessionId: string) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** After Finish: the one automatic run. Nothing when it has a review already, or the workout was logged later or imported. */
    async ensure(sessionId: string): Promise<Run> {
      const owner = await deps.profile().catch(() => null);
      const a = owner === null ? null : await workoutOf(owner, sessionId);
      if (owner === null || a === null || a.session.pastLog !== undefined || a.session.source === 'import' || (await currentOf(owner.id, sessionId)) !== null) return { status: 'nothing' };
      return tryAlone(sessionId);
    },

    /** `Try again`, and `Review again` once it is out of date. A settled review of the same workout runs nothing. */
    retry(sessionId: string): Promise<Run> {
      return start(sessionId);
    },

    /** On open: finish what a force-close cut off; ask again after being offline; a workout finished just before a kill. */
    async resume(): Promise<void> {
      const owner = await deps.profile().catch(() => null);
      if (owner === null) return;
      const nowMs = toMs(deps.now().utc);
      const recent = await repos().sessions.listFinishedBetweenReadable(owner.id, toIso(nowMs - 2 * DAY_MS), toIso(nowMs + 1)).catch(() => ({ sessions: [] as HistoryWorkout[] }));
      for (const a of recent.sessions) {
        const endedMs = a.session.endedAt === null ? 0 : toMs(a.session.endedAt.utc);
        if (nowMs - endedMs < DAY_MS && a.session.pastLog === undefined && a.session.source !== 'import' && (await currentOf(owner.id, a.session.id)) === null) await tryAlone(a.session.id);
      }
    },

    /** Everything the review screen draws. Local only; null: no such finished workout. */
    async view(sessionId: string): Promise<WorkoutReviewView | null> {
      const owner = await deps.profile();
      const a = owner === null ? null : await workoutOf(owner, sessionId);
      if (owner === null || a === null) return null;
      const info = await infoOf();
      const r = await currentOf(owner.id, sessionId);
      const title = feedWorkoutTitle(a, info);
      const outOfDate = r !== null && r.inputsHash !== workoutReviewHash(a);
      const missed = unsettled.get(sessionId);
      // An older review that couldn't be written again still shows, out of date.
      const state: WorkoutReviewState = running.has(sessionId) ? 'writing' : r?.coach.status === 'reviewed' ? (outOfDate ? 'out_of_date' : 'done') : (missed ?? 'none');
      const c = state === 'done' || state === 'out_of_date' ? (r?.workout ?? null) : null;
      const day = localDateOf(toMs(a.session.startedAt.utc), owner.timezone);
      const ms = workoutDurationMs(a, toMs(deps.now().utc));
      const sets = a.sets.filter((s) => s.status === 'completed' && s.pairedWithSetId === null && s.setType !== 'warmup').length;
      const flags = new Set((await repos().painFlags.listActive(owner.id).catch(() => [])).map((f) => f.exerciseId));
      const next = a.session.deload !== undefined ? null : await deps.nextTime(sessionId).catch(() => null);
      const held = next === null ? [] : next.rows.filter((x) => flags.has(x.row?.exerciseId ?? x.key)).map((x) => x.key);
      return {
        sessionId,
        title,
        meta: [day === localDateOf(toMs(deps.now().utc), owner.timezone) ? 'Today' : localDateText(day), ...(ms === null ? [] : [formatMinutes(ms)]), `${String(sets)} ${sets === 1 ? 'set' : 'sets'}`].join(', '),
        state,
        statusText: state === 'done' || state === 'none' ? null : WORKOUT_REVIEW_COPY[state],
        why: state === 'failed' ? (failedFor.get(sessionId) ?? null) : null,
        reason: failedReason(state, failedFor.get(sessionId) ?? null),
        canRetry: (state === 'none' && sets > 0) || state === 'offline' || state === 'not_connected' || state === 'failed' || state === 'out_of_date',
        headline: c?.headline ?? workoutDoneHeadline(title),
        by: c !== null && headlineByCoach(r) ? 'coach' : 'code',
        lead: c?.lead ?? null,
        // Figures of sets corrected since aren't drawn beside the corrected ones.
        win: outOfDate || c === null ? null : (c.win ?? winOf(c)),
        compare: outOfDate ? null : (c?.compare ?? null),
        suggestion: r === null || c === null ? null : await suggestionView(r, outOfDate),
        points: (c?.points ?? []).map(({ changeId, ...p }) => ({ ...p, picture: outOfDate ? null : p.picture, change: changeId !== null && changeId === c?.suggestion?.id })),
        question: r === null || c?.question == null || outOfDate ? null : { ...c.question, reviewId: r.id },
        facts: workoutFactsLine(a),
        map: workoutMapMuscles(a, info),
        nextTime: next === null || (next.rows.length === 0 && next.emptyText === null) ? null : { view: next, builtIn: next.rows.every((x) => x.row === null || x.tag === 'Rule'), held },
      };
    },

    /** Recent: each reviewed workout's headline, no full stop. Only the coach's words: its lead or first point where the headline is code's. */
    async headlines(limit = 200): Promise<Map<string, WorkoutReviewLine>> {
      const owner = await deps.profile();
      const out = new Map<string, WorkoutReviewLine>();
      if (owner === null) return out;
      for (const r of await repos().reviews.listCurrent(owner.id, 'post_session', limit).catch(() => [] as TrainingReview[])) {
        if (r.subject.kind !== 'post_session' || r.workout === undefined || r.coach.status !== 'reviewed') continue;
        const [headline, lead] = headlineByCoach(r) ? [r.workout.headline, r.workout.lead] : [r.workout.lead ?? r.workout.points?.[0]?.statement ?? null, null];
        if (headline !== null) out.set(r.subject.sessionId, { headline: headline.replace(/\.$/, ''), lead });
      }
      return out;
    },

    /** Library › Changes: what Ben applied from these reviews, newest first, with Undo while it still works. */
    async made(limit = 20): Promise<{ sessionId: string; dateText: string; change: ReviewSuggestionView }[]> {
      const owner = await deps.profile();
      if (owner === null) return [];
      const out: { sessionId: string; dateText: string; change: ReviewSuggestionView }[] = [];
      for (const r of await repos().reviews.listCurrent(owner.id, 'post_session', limit).catch(() => [] as TrainingReview[])) {
        const s = r.workout?.suggestion;
        if (r.subject.kind !== 'post_session' || s == null || s.actionId === null || s.status === 'skipped') continue;
        const v = await suggestionView(r, false);
        if (v !== null && (v.status === 'applied' || v.status === 'undone')) out.push({ sessionId: r.subject.sessionId, dateText: localDateText(localDateOf(toMs(r.createdAtUtc), owner.timezone)), change: v });
      }
      return out;
    },

    /** Ben's Apply on the suggestion. A second tap, or one after a restart, changes nothing more. */
    async apply(sessionId: string): Promise<ReviewChangeOutcome> {
      const m = await mine(sessionId);
      const s = m?.review.workout?.suggestion;
      if (m === null || s == null || s.actionId === null) return missing;
      if (s.status === 'applied') return { ok: true };
      const a = await workoutOf(m.owner, sessionId);
      if (s.status !== 'open' || a === null || m.review.inputsHash !== workoutReviewHash(a)) return { ok: false, reason: 'stale', message: REVIEW_CHANGE_COPY.stale };
      const info = await infoOf();
      const plan = (await planDays(info)) ?? (await nextWorkouts([{ sessionId, name: feedWorkoutTitle(a, info) }], info));
      const o = await deps.changes.apply(s.actionId, s.change, harderOn(s.change satisfies WorkoutReviewChange, plan));
      if (o.ok) await mark(m.review.id, 'applied');
      else if (o.reason !== 'failed') await mark(m.review.id, 'stale');
      emit(sessionId);
      return o;
    },

    async skip(sessionId: string): Promise<boolean> {
      const m = await mine(sessionId);
      if (m?.review.workout?.suggestion?.status !== 'open') return m?.review.workout?.suggestion?.status === 'skipped';
      const r = await mark(m.review.id, 'skipped');
      emit(sessionId);
      return r !== null;
    },

    async undo(sessionId: string): Promise<boolean> {
      const m = await mine(sessionId);
      const s = m?.review.workout?.suggestion;
      if (m === null || s == null || s.actionId === null) return false;
      if (s.status === 'undone') return true;
      const ok = await deps.changes.undo(s.actionId);
      if (ok) await mark(m.review.id, 'undone');
      emit(sessionId);
      return ok;
    },

    /** Ben's reply (a tapped one or his own words), kept with the review; the next review of these lifts reads it. */
    async answer(req: { sessionId: string; text: string; opId: string }): Promise<boolean> {
      const m = await mine(req.sessionId);
      const text = req.text.trim().slice(0, 500);
      if (m?.review.workout?.question == null || text === '') return false;
      const r = await change(m.review.id, req.opId, (x) => (x.workout?.question == null ? null : { ...x, workout: { ...x.workout, question: { ...x.workout.question, answer: text } } }));
      emit(req.sessionId);
      return r !== null;
    },
  };
}

export type WorkoutReviewService = ReturnType<typeof createWorkoutReviewService>;
