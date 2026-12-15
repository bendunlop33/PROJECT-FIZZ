/**
 * The AI-drafted plan (docs/design/ai-plan-builder-7dec.md §1, §2, §3, §6, §6a): the Plan builder's "Let the coach
 * draft this" sheet, one-shot. Follows `builder-coach-service.ts`'s `askSetup` shape exactly (request → one tool
 * call → sanitise → claim-check → return), but is its own sibling file/function because it reads the already-open
 * `PlanBuilderSession` (gym, history, pain, profile) rather than a live workout draft, and its guardrail lives in
 * `@fizz/domain`'s `sanitisePlanDraftCandidate` (built in an earlier slice), not here.
 *
 * Nothing here ever writes a plan: the sanitised answers are handed back to the screen, which still calls the
 * existing `services.planBuilder.save`/`apply` path (rule 5, spec §4.5) — there is no "AI apply". A likes/never write
 * that traces to Ben's own words this turn is a separate, visible, undoable memory write (spec §6.5), never folded
 * into that apply.
 *
 * Not proven on the device: like every other builder-coach call, the ChatGPT-plan route for this one-tool request
 * has to run on Ben's iPhone before its draft output counts as working.
 */

import {
  buildPlanDraftRequest,
  BUILDER_STATUS_WORD,
  checkPlanDraft,
  newActionRecord,
  planDraftArgsUnactionable,
  requestPlanDraft,
  type BuilderCoachReach,
  type CoachModelPort,
  type PlanDraftArgs,
  type PlanDraftFacts,
} from '@fizz/coach';
import { deriveId, PB_CHECK_LIFTS, pbSuggestedSplit, type PbLiftStart, type PlanDraftFact } from '@fizz/domain';
import type { ActionDetail, Memory, PlanBuilderAnswers, ZonedTimestamp } from '@fizz/schemas';
import type { PlanBuilderSession } from '../services/plan-builder-service';
import type { CoachAvailability } from './coach-service';
import { builderReachOf } from './builder-coach-service';

export { BUILDER_STATUS_WORD };

export type PlanDraftCallStatus = BuilderCoachReach | 'failed';

export interface PlanDraftLikeWrite {
  kind: 'like' | 'never';
  key: string;
  name: string;
}

export type PlanDraftAsk =
  | { kind: 'drafted'; answers: PlanBuilderAnswers; headline: string; reasons: readonly { section: 'split' | 'mainLifts' | 'setScheme'; line: string }[]; likeWrites: readonly PlanDraftLikeWrite[]; status: 'ok'; rawArgs: PlanDraftArgs }
  /** (ai-plan-builder-7dec §5a point 4) A follow-up request that changed nothing and gave no reason — a fixed app refusal line, never model prose (rule 1/6). */
  | { kind: 'unactionable' }
  | { kind: 'failed'; status: PlanDraftCallStatus };

/** Where a memory write from a plan draft is saved (the owner's memory store; the same mechanic `createDayNotes` uses). */
export interface PlanDraftMemoryStore {
  commit(ownerId: string, write: { kind: 'save_memory'; action: ReturnType<typeof newActionRecord>; memory: Memory }): Promise<{ status: 'written' | 'replayed' | 'conflict' | 'invalid' }>;
}

export interface PlanDraftCoachDeps {
  availability: () => Promise<CoachAvailability>;
  /** The model port (the plan route). Absent: the row is disabled with `Coach not connected`. */
  model?: () => CoachModelPort;
  now: () => ZonedTimestamp;
  ownerId: () => Promise<string>;
  memories?: () => PlanDraftMemoryStore;
}

/** The session's gym-usable main-lift candidates, by slot (only keys the gym can actually load; spec §4.2a). */
function mainLiftOptionsOf(s: PlanBuilderSession): readonly { slot: number; options: readonly { key: string; name: string }[] }[] {
  const usable = PB_CHECK_LIFTS.filter((k) => s.kitOf(k) !== null && !s.painHeld.has(k));
  const options = usable.map((key) => ({ key, name: s.nameOf(key) }));
  return [0, 1, 2, 3].map((slot) => ({ slot, options }));
}

/** Core facts (§3): recent history/stalls on the checked lifts, pain holds, days/minutes availability — code-made, never the model's words. */
function factsOf(s: PlanBuilderSession, answers: PlanBuilderAnswers): PlanDraftFact[] {
  const out: PlanDraftFact[] = [];
  const lifts: readonly PbLiftStart[] = s.lifts(answers);
  for (const l of lifts) {
    if (l.status !== 'stale') continue;
    out.push({ code: `stall:${l.key}`, text: `your ${s.nameOf(l.key)} stall` });
  }
  for (const key of s.painHeld) out.push({ code: `pain:${key}`, text: `your ${s.nameOf(key)} being held for pain` });
  out.push({ code: 'days', text: `${String(answers.sessions)} days a week` });
  out.push({ code: 'minutes', text: `${String(answers.minutes)} min sessions` });
  return out;
}

function verifiedNumbersOf(answers: PlanBuilderAnswers): readonly number[] {
  return [answers.sessions, answers.minutes, answers.weeks];
}

/** The split keys the engine would otherwise suggest on its own, plus the usual alternatives Ben could pick by hand. */
function splitOptionsOf(s: PlanBuilderSession, answers: PlanBuilderAnswers): readonly string[] {
  return [...new Set([pbSuggestedSplit(answers.sessions, s.profileSplit), 'ul', 'ppl', 'body', 'full'])];
}

function factsFor(s: PlanBuilderSession, answers: PlanBuilderAnswers, benWords: string, previous?: PlanDraftArgs): PlanDraftFacts {
  return {
    facts: factsOf(s, answers),
    verifiedNumbers: verifiedNumbersOf(answers),
    mainLiftOptions: mainLiftOptionsOf(s),
    splitOptions: splitOptionsOf(s, answers),
    prefQuestions: [],
    benWords,
    current: { split: answers.split, sessions: answers.sessions, minutes: answers.minutes, supersets: answers.supersets, likes: answers.likes, never: answers.never },
    ...(previous === undefined ? {} : { previous }),
  };
}

export function createPlanDraftCoachService(deps: PlanDraftCoachDeps) {
  return {
    /** The sheet's status word, no provider call beyond `availability()` (same word as the builder coach bar). */
    async status(): Promise<BuilderCoachReach> {
      const a = await deps.availability().catch((): CoachAvailability => ({ status: 'not_connected', model: null }));
      return builderReachOf(a);
    },

    /** The known inputs the sheet shows before Ben taps `Draft plan` (plain facts, spec §1). */
    facts(s: PlanBuilderSession, answers: PlanBuilderAnswers): readonly PlanDraftFact[] {
      return factsOf(s, answers);
    },

    /**
     * `Draft plan`: one request, checked and sanitised before it is anything Ben could see. The screen still runs
     * `s.build(sanitised.answers)` and the normal `save`/`apply` path — this never writes a plan itself.
     */
    async draft(req: { session: PlanBuilderSession; answers: PlanBuilderAnswers; words: string; opId: string; previous?: PlanDraftArgs; signal?: AbortSignal }): Promise<PlanDraftAsk> {
      if (deps.model === undefined) return { kind: 'failed', status: 'not_connected' };
      const a = await deps.availability().catch((): CoachAvailability => ({ status: 'not_connected', model: null }));
      const reach = builderReachOf(a);
      if (reach !== 'ok' || a.model === null) return { kind: 'failed', status: reach };
      const facts = factsFor(req.session, req.answers, req.words, req.previous);
      const request = buildPlanDraftRequest(facts, a.model);
      const answer = await requestPlanDraft(deps.model(), request, req.signal === undefined ? {} : { signal: req.signal });
      if (!answer.ok) {
        const st: PlanDraftCallStatus = answer.error === 'network' ? 'offline' : answer.error === 'auth_expired' || answer.error === 'not_eligible' || answer.error === 'model_gone' || answer.error === 'unavailable' ? 'not_connected' : 'failed';
        return { kind: 'failed', status: st };
      }
      // (ai-plan-builder-7dec §5a point 4) Only a follow-up round (a `previous` candidate was carried forward) can be
      // "unactionable" — the very first draft of a round always does something with the facts it's given.
      if (req.previous !== undefined && planDraftArgsUnactionable(answer.args)) return { kind: 'unactionable' };
      const checked = checkPlanDraft(answer.args, req.answers, { painHeld: req.session.painHeld, kitOf: req.session.kitOf }, facts, req.session.nameOf);
      const likeWrites: PlanDraftLikeWrite[] = checked.likeWrites.map((w) => ({ ...w, name: req.session.nameOf(w.key) }));
      if (likeWrites.length > 0) await writeLikes(deps, likeWrites, req.opId);
      return { kind: 'drafted', answers: checked.sanitised.answers, headline: checked.headline, reasons: checked.reasons, likeWrites, status: 'ok', rawArgs: answer.args };
    },
  };
}

export type PlanDraftCoachService = ReturnType<typeof createPlanDraftCoachService>;

/** Each like/never write as its own visible, undoable memory (spec §6.5) — the same `save_memory` mechanic `createDayNotes` uses, never folded into the plan Apply. */
async function writeLikes(deps: PlanDraftCoachDeps, writes: readonly PlanDraftLikeWrite[], opId: string): Promise<void> {
  if (deps.memories === undefined) return;
  const ownerId = await deps.ownerId();
  const now = deps.now();
  const store = deps.memories();
  for (const w of writes) {
    const text = w.kind === 'like' ? `Likes ${w.name}` : `Doesn't want to do ${w.name}`;
    const writeOpId = `${opId}:${w.kind}:${w.key}`;
    const memoryId = deriveId(`plan-draft-like:${writeOpId}`);
    const detail: ActionDetail = { kind: 'save_memory', memoryId, text };
    const record = { ...newActionRecord({ turnId: '', opId: writeOpId, now }, detail, { author: 'ben', entityVersions: [{ entity: 'memory', id: memoryId, before: null, after: 1 }] }), turnId: null };
    const memory: Memory = {
      id: memoryId,
      ownerId,
      version: 1,
      createdAtUtc: now.utc,
      updatedAtUtc: now.utc,
      text,
      contentKey: `plan-draft:${w.kind}:${w.key}`.slice(0, 160),
      status: 'active',
      quote: text,
      createdByActionId: record.actionId,
      source: 'coach_suggested',
    };
    await store.commit(ownerId, { kind: 'save_memory', action: record, memory }).catch(() => null);
  }
}
