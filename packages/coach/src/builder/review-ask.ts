import { BUILDER_COACH_TOOL_ARGS, TrainingReviewArgsSchema, WorkoutReviewArgsSchema, type BuilderCoachToolArgs } from '@fizz/schemas';

import { cleanFailure } from '../failure';
import type { CoachModelPort, ModelErrorKind, ModelInputItem, ModelRequest } from '../model-port';
import { COACH_PLAN_EVENT_MS, COACH_PLAN_WORK_CAP_MS, DEFAULT_COACH_TIMING, PLAIN_TURN_TIMERS, runModelStep, type CoachTiming, type StepOutcome, type TurnTimers } from '../turn';
import type { DroppedText } from './review-guard';

/**
 * (22 Dec, build 789: `Not reviewed.` with no way to tell why) The one ask of a workout or Training review: long windows
 * (nobody waits on it), a part that can't be used costs only itself, one repair when nothing it wrote can be shown, and
 * why it failed in the end. What is kept of a failure never holds the coach's words or Ben's data.
 */
export type ReviewTool = 'workout_review' | 'training_review';

/**
 * The windows plan work has: 3 minutes to the first event and between events, 5 in all, the repair included. The port's own two-minute
 * limit is lifted to the same (`ModelRequest.timeoutMs`).
 */
export const REVIEW_TIMING: CoachTiming & { totalMs: number } = { ...DEFAULT_COACH_TIMING, planEventMs: COACH_PLAN_EVENT_MS, totalMs: COACH_PLAN_WORK_CAP_MS };

/** `guard`: every sentence failed the check. `not_saved`: the review was made but couldn't be kept. */
export type ReviewFailureKind = ModelErrorKind | 'invalid_args' | 'no_answer' | 'guard' | 'not_saved' | 'app_error';

export interface ReviewFailure {
  kind: ReviewFailureKind;
  /** The field or rule, never its text: `lead too_big`, `headline: number`, `first_event`, `HTTP 429`. */
  detail: string | null;
  /** Characters in each part of the last answer. */
  sizes: Record<string, number> | null;
  ms: number;
  /** Answers asked for: 2 with the repair. */
  tries: number;
}

export interface ReviewCheck<T> {
  value: T;
  /** Enough of it can be shown. */
  good: boolean;
  /** Something of it can be, if not the headline. */
  some: boolean;
  dropped: readonly Pick<DroppedText, 'field' | 'reason'>[];
}

export type ReviewAnswerResult<T> = { ok: true; value: T } | { ok: false; failure: ReviewFailure };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const textOrNull = (x: unknown): string | null => (typeof x === 'string' && x.trim() !== '' ? x : null);

/** The answer with any part that can't be used left out: an unknown change never loses the words. */
function usable(tool: ReviewTool, raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  /** A point whose picture or change can't be used keeps its words. */
  const points = (point: (typeof TrainingReviewArgsSchema)['shape']['points']['element'] | (typeof WorkoutReviewArgsSchema)['shape']['points']['element'], max: number): unknown[] =>
    (Array.isArray(raw.points) ? raw.points : []).slice(0, max).flatMap((p: unknown) => {
      if (!isRecord(p) || textOrNull(p.statement) === null) return [];
      const show = point.shape.show.safeParse(p.show ?? null);
      const change = point.shape.change.safeParse(p.change ?? null);
      return [{ statement: p.statement, line: textOrNull(p.line), more: textOrNull(p.more), show: show.success ? show.data : null, change: change.success ? change.data : null }];
    });
  if (tool === 'training_review') {
    return { headline: raw.headline, week: textOrNull(raw.week), points: points(TrainingReviewArgsSchema.shape.points.element, 3) };
  }
  const question = WorkoutReviewArgsSchema.shape.question.safeParse(raw.question ?? null);
  return { headline: raw.headline, points: points(WorkoutReviewArgsSchema.shape.points.element, 2), question: question.success ? question.data : null };
}

/** Characters in each text of an answer, by field. */
function sizesOf(raw: unknown, chars: number): Record<string, number> {
  const out: Record<string, number> = { answer: chars };
  if (!isRecord(raw)) return out;
  for (const k of ['headline', 'week'] as const) if (typeof raw[k] === 'string') out[k] = raw[k].length;
  if (Array.isArray(raw.points)) {
    out.points = raw.points.length;
    for (const k of ['statement', 'line', 'more'] as const) out[k] = Math.max(0, ...raw.points.map((p: unknown) => (isRecord(p) && typeof p[k] === 'string' ? p[k].length : 0)));
  }
  return out;
}

interface Bad {
  kind: 'invalid_args' | 'no_answer' | 'guard';
  detail: string | null;
}

const RULES: Readonly<Record<DroppedText['reason'], string>> = {
  number: 'it had a number that is not in the data for that exercise, or not that way round',
  estimate: 'it gave an estimated max without calling it an estimate',
  diagnosis: 'it named an injury or a medical cause',
  pain: 'it made a movement with reported pain heavier or harder',
  scope: 'it talked about goals, the block or a trend after a single workout',
  light: 'it called lighter work a decline',
  claimed: 'it said a change was already made',
  link: 'it had a link',
  next_load: 'it gave a weight for next time',
  length: 'it was too long',
};

/** What to put right, by rule: no new facts. */
function repairText(bad: Bad, tool: ReviewTool, dropped: readonly Pick<DroppedText, 'field' | 'reason'>[]): string {
  if (bad.kind === 'no_answer') return `Answer by calling ${tool} once.`;
  if (bad.kind === 'invalid_args') return `Not shown: the answer did not fit ${tool}${bad.detail === null ? '' : ` (${bad.detail})`}. Call ${tool} again with every field in its form.`;
  const parts = [...new Set(dropped.map((d) => `${d.field}: ${RULES[d.reason]}`))];
  return `Not shown. ${parts.length === 0 ? 'The headline or every point was empty' : parts.join('; ')}. Call ${tool} again, same data, putting only that right. A sentence without numbers is fine.`;
}

const summary = (dropped: readonly Pick<DroppedText, 'field' | 'reason'>[]): string | null => {
  const by = new Map<string, Set<string>>();
  for (const d of dropped) by.set(d.field, (by.get(d.field) ?? new Set()).add(d.reason));
  return by.size === 0 ? null : [...by].map(([f, r]) => `${f}: ${[...r].join(', ')}`).join('; ');
};

/** Kind, HTTP status and code of a failed call; its message can echo the request, so it isn't kept. */
function errorDetail(out: Extract<StepOutcome, { kind: 'error' }>): string | null {
  if (out.failure === undefined) return null;
  const f = cleanFailure(out.failure);
  const parts = [f.status === undefined ? null : `HTTP ${String(f.status)}`, f.code ?? (f.kind === out.error ? null : f.kind)].filter((x) => x !== null);
  return parts.length === 0 ? null : parts.join(' ');
}

export async function askForReview<K extends ReviewTool, T>(o: {
  port: CoachModelPort;
  request: ModelRequest;
  tool: K;
  check: (args: BuilderCoachToolArgs[K]) => ReviewCheck<T>;
  timing?: CoachTiming & { totalMs: number };
  timers?: TurnTimers;
  now: () => number;
}): Promise<ReviewAnswerResult<T>> {
  const timing = o.timing ?? REVIEW_TIMING;
  const timers = o.timers ?? PLAIN_TURN_TIMERS;
  const { now } = o;
  const started = now();
  const cap = new AbortController();
  const over = { fired: false };
  const timer = timers.set(() => {
    over.fired = true;
    cap.abort();
  }, timing.totalMs);
  const step = (request: ModelRequest) => runModelStep(o.port, request, timing, cap.signal, { timers });
  let sizes: Record<string, number> | null = null;
  let partial: { value: T } | null = null;
  let first: Bad | null = null;
  const fail = (kind: ReviewFailureKind, detail: string | null, tries: number): ReviewAnswerResult<T> => ({ ok: false, failure: { kind, detail, sizes, ms: now() - started, tries } });
  try {
    let request: ModelRequest = { ...o.request, timeoutMs: timing.totalMs };
    for (let tries = 1; ; tries += 1) {
      let out = await step(request);
      // A dropped connection or a 5xx before any answer: once more, as a coach turn does.
      if (out.kind === 'error' && out.transient === true && !cap.signal.aborted) out = await step(request);
      if (out.kind === 'error') {
        if (partial !== null) return { ok: true, value: partial.value };
        // The repair didn't come back: the first answer's fault is still the reason, never "offline".
        if (first !== null) return fail(first.kind, [first.detail, `then ${over.fired ? 'timeout' : out.error}`].filter((x) => x !== null).join('; '), tries);
        return over.fired ? fail('timeout', 'whole review', tries) : fail(out.error, errorDetail(out), tries);
      }
      let bad: Bad;
      let dropped: readonly Pick<DroppedText, 'field' | 'reason'>[] = [];
      if (out.kind !== 'call' || out.name !== o.tool) bad = { kind: 'no_answer', detail: out.kind === 'call' ? 'another function' : 'text only' };
      else {
        let raw: unknown;
        try {
          raw = JSON.parse(out.arguments);
        } catch {
          raw = undefined;
        }
        sizes = sizesOf(raw, out.arguments.length);
        const parsed = BUILDER_COACH_TOOL_ARGS[o.tool].safeParse(usable(o.tool, raw));
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          bad = { kind: 'invalid_args', detail: raw === undefined ? 'not JSON' : `${issue?.path.map(String).join('.') || 'answer'} ${issue?.code ?? 'invalid'}` };
        } else {
          const c = o.check(parsed.data as BuilderCoachToolArgs[K]);
          if (c.good) return { ok: true, value: c.value };
          if (c.some) partial ??= { value: c.value };
          dropped = c.dropped;
          bad = { kind: 'guard', detail: summary(c.dropped) };
        }
      }
      if (tries > 1) return partial !== null ? { ok: true, value: partial.value } : fail(bad.kind, bad.detail, tries);
      first = bad;
      const said: ModelInputItem[] = out.kind === 'call' && bad.kind === 'guard' ? [{ type: 'function_call', callId: out.callId, name: out.name, arguments: out.arguments }, { type: 'function_call_output', callId: out.callId, output: 'Not shown.' }] : [];
      request = { ...request, input: [...o.request.input, ...said, { type: 'message', role: 'developer', content: repairText(bad, o.tool, dropped) }] };
    }
  } finally {
    timers.clear(timer);
  }
}
