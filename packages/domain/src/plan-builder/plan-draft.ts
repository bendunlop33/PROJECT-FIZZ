import type { PlanBuilderAnswers, PlanPrefAnswer, PlanSplit } from '@fizz/schemas';
import { PLAN_BUILDER_LIMITS, PlanSplitSchema } from '@fizz/schemas';

/**
 * The AI-drafted plan (docs/design/ai-plan-builder-7dec.md §4, §6). The model never writes slots or
 * loads: it picks ANSWERS to the same questions `PlanSetupScreen`/`buildPlanFromAnswers` already take
 * (split, days, session length, main lifts, pairing/accessory style), which this file sanitises
 * before they ever reach `s.build(answers)`. Pure, no I/O.
 *
 * Guardrails (spec §4): a candidate main lift or "like" that's pain-flagged or not doable at the
 * selected gym is dropped before building — never surfaced as an error, the day just falls back to
 * the deterministic pick for that slot. Sessions/minutes are clamped to the schema's own bounds
 * (never trust the model's numbers past what Ben could have typed himself).
 */

/** A candidate main lift choice, by split-day index (0-based, matches `PlanBuilderAnswers.days`' convention loosely — the day's position in the built week). */
export interface PlanDraftMainLift {
  /** Which day-ish slot this is for (`0` = first main-lift day, `1` = second, …); the engine still decides the actual day placement. */
  slot: number;
  /** A catalogue key (the same keys `PB_MAIN_A`/`PB_MAIN_B`/engine tables use), as the model named it. */
  key: string;
}

/** The model's one-shot draft: answers to the existing questions, never direct slot/load writes (spec §4.1). */
export interface PlanDraftCandidate {
  split?: string | null;
  sessions?: number;
  minutes?: number;
  supersets?: boolean;
  mainLifts?: readonly PlanDraftMainLift[];
  /** Any-preferences answers the model chose (by question ID), same shape as `PlanBuilderAnswers.prefs`. */
  prefs?: Readonly<Record<string, PlanPrefAnswer>>;
  /** Catalogue keys named explicitly by Ben in this conversation (spec §6.5) — never inferred by the model. */
  likes?: readonly string[];
  never?: readonly string[];
  /** Fact codes (from the known-input list the model was given, §3) it says it used; renders the claim-checked headline. */
  usedFactCodes?: readonly string[];
  /** Short, checkable reasons per section (split / mainLifts / setScheme); claim-checked before display (§6a). */
  reasons?: readonly { section: 'split' | 'mainLifts' | 'setScheme'; line: string }[];
}

/** What the sanitiser needs to know about the gym and Ben's held movements (the same ports `PlanBuilderSession` already exposes). */
export interface PlanDraftGymCheck {
  painHeld: ReadonlySet<string>;
  /** Null: not doable at this gym (no equipment, or not in the catalogue at all). */
  kitOf: (key: string) => unknown;
}

export interface PlanDraftSanitised {
  answers: PlanBuilderAnswers;
  /** Candidate main lifts dropped (pain-flagged or off-gym), by slot — so the caller can log/ignore, never show as an error (§4.2a). */
  droppedMainLifts: readonly PlanDraftMainLift[];
  droppedLikes: readonly string[];
  droppedNever: readonly string[];
}

function clampInt(n: number | undefined, lo: number, hi: number, fallback: number): number {
  if (n === undefined || !Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

function validSplit(s: string | null | undefined, fallback: PlanSplit | null): PlanSplit | null {
  if (s === null) return null;
  if (s === undefined) return fallback;
  const r = PlanSplitSchema.safeParse(s);
  return r.success ? r.data : fallback;
}

/** Whether a candidate key is placeable: in the catalogue at this gym, and not currently pain-held (rule 9, spec §4.3). */
export function planDraftKeyAllowed(key: string, gym: PlanDraftGymCheck): boolean {
  if (gym.painHeld.has(key)) return false;
  return gym.kitOf(key) !== null;
}

/**
 * Turns a model candidate into real `PlanBuilderAnswers`, dropping anything pain-flagged, off-gym, or
 * out of the schema's own bounds. `base` is the session's starting answers (so every field the model
 * didn't touch, or that gets dropped, falls back to what Build would have used anyway).
 */
export function sanitisePlanDraftCandidate(candidate: PlanDraftCandidate, base: PlanBuilderAnswers, gym: PlanDraftGymCheck): PlanDraftSanitised {
  const sessions = clampInt(candidate.sessions, PLAN_BUILDER_LIMITS.minSessions, PLAN_BUILDER_LIMITS.maxSessions, base.sessions);
  const minutesRaw = clampInt(candidate.minutes, PLAN_BUILDER_LIMITS.minMinutes, PLAN_BUILDER_LIMITS.maxMinutes, base.minutes);
  const minutes = Math.round(minutesRaw / 5) * 5;
  const split = validSplit(candidate.split, base.split);

  const droppedMainLifts: PlanDraftMainLift[] = [];
  const keptMainLifts: PlanDraftMainLift[] = [];
  for (const m of candidate.mainLifts ?? []) {
    if (planDraftKeyAllowed(m.key, gym)) keptMainLifts.push(m);
    else droppedMainLifts.push(m);
  }
  // The engine takes main lifts as `lifts`/`extraLifts` entries, keyed by catalogue key, not by slot — any kept
  // candidate key that isn't already a checked lift is offered as an extra lift; the engine's own day-mix pools
  // (`pickFor`) still decide placement, exactly as a hand-typed "Add a lift" would (spec §4.1).
  const extraLifts = [...new Set([...base.extraLifts, ...keptMainLifts.map((m) => m.key)])].slice(0, 8);

  const droppedLikes: string[] = [];
  const keptLikes: string[] = [];
  for (const k of candidate.likes ?? []) {
    if (planDraftKeyAllowed(k, gym)) keptLikes.push(k);
    else droppedLikes.push(k);
  }
  const droppedNever: string[] = [];
  const keptNever: string[] = [];
  for (const k of candidate.never ?? []) {
    // "Never" is allowed even for a lift that's currently pain-held or not at this gym (Ben may be ruling out
    // something for a reason unrelated to today's hold); only an unknown catalogue key is dropped.
    if (gym.kitOf(k) !== null) keptNever.push(k);
    else droppedNever.push(k);
  }

  const prefs = candidate.prefs === undefined ? base.prefs : { ...base.prefs, ...candidate.prefs };

  const answers: PlanBuilderAnswers = {
    ...base,
    sessions,
    minutes,
    split,
    supersets: candidate.supersets ?? base.supersets,
    extraLifts,
    prefs,
    likes: [...new Set([...base.likes, ...keptLikes])].slice(0, PLAN_BUILDER_LIMITS.maxLikes),
    never: [...new Set([...base.never, ...keptNever])].slice(0, PLAN_BUILDER_LIMITS.maxLikes),
  };
  return { answers, droppedMainLifts, droppedLikes, droppedNever };
}

// ---------------------------------------------------------------------------
// Claim check (spec §2, §6a: "anything you say that isn't grounded in the facts given to you will be
// removed before Ben sees it" — rule 6, no invented data).

/** One fact the draft call could have used, as code built it (never the model's own words). */
export interface PlanDraftFact {
  code: string;
  /** How it reads in the headline/Why? line, e.g. "your squat stall", "Tue/Thu availability". */
  text: string;
}

/**
 * The one-line headline above "Your plan" (§2): built by code from the fact codes the model says it
 * used, filtered to the facts code actually sent (an unverifiable code is dropped silently, never
 * shown, never an error). Null when nothing verified is left (still a valid draft — the line is
 * cosmetic, never required for Apply).
 */
export function planDraftFactLine(usedFactCodes: readonly string[], known: readonly PlanDraftFact[]): string | null {
  const byCode = new Map(known.map((f) => [f.code, f.text]));
  const texts = [...new Set(usedFactCodes)].flatMap((c) => {
    const t = byCode.get(c);
    return t === undefined ? [] : [t];
  });
  if (texts.length === 0) return 'Drafted by coach';
  const joined = texts.length === 1 ? texts[0] : `${texts.slice(0, -1).join(', ')} and ${texts.at(-1)}`;
  return `Drafted by coach · built around ${joined}`;
}

/** A per-section reason line, checked: true only when it names no number, or every number it names is one of `verifiedNumbers`. */
export function planDraftReasonVerified(line: string, verifiedNumbers: ReadonlySet<number>): boolean {
  const nums = [...line.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  return nums.every((n) => verifiedNumbers.has(n));
}

/** Drops any reason line (split / mainLifts / setScheme) that names a number not independently verified (rule 6). */
export function planDraftCheckedReasons(reasons: readonly { section: 'split' | 'mainLifts' | 'setScheme'; line: string }[], verifiedNumbers: ReadonlySet<number>): { section: 'split' | 'mainLifts' | 'setScheme'; line: string }[] {
  return reasons.filter((r) => planDraftReasonVerified(r.line, verifiedNumbers));
}

// ---------------------------------------------------------------------------
// The conversational round's preview (ai-plan-builder-7dec §5a, 9 Dec): a compact, tick/cross-free list of what the
// draft changed vs Ben's own answers so far, reusing nothing of the running-plan Changes mechanic's accept/reject
// (the whole draft is one unit until `Use this plan`/`Apply plan`) — just plain comparison lines.

const SPLIT_WORD: Readonly<Record<string, string>> = { ul: 'Upper/Lower', ppl: 'Push/Pull/Legs', body: 'Body part', full: 'Full body' };

function splitWord(s: string | null): string {
  return s === null ? 'Coach picks' : SPLIT_WORD[s] ?? s;
}

/**
 * Plain lines comparing `before` (Ben's answers when the sheet opened, or the previous round's draft) to `after`
 * (the new candidate) — split, days, minutes, supersets, and any added like/never/main-lift keys. Pure, no icons, no
 * accept/reject (spec §5a point 1: "tick/cross-free here").
 */
export function planDraftChangeLines(before: PlanBuilderAnswers, after: PlanBuilderAnswers, nameOf: (key: string) => string): string[] {
  const lines: string[] = [];
  if (before.split !== after.split) lines.push(`Split: ${splitWord(before.split)} → ${splitWord(after.split)}`);
  if (before.sessions !== after.sessions) lines.push(`Days: ${String(before.sessions)} → ${String(after.sessions)}`);
  if (before.minutes !== after.minutes) lines.push(`Length: ${String(before.minutes)} → ${String(after.minutes)} min`);
  if (before.supersets !== after.supersets) lines.push(after.supersets ? 'Supersets: on' : 'Supersets: off');
  const addedExtra = after.extraLifts.filter((k) => !before.extraLifts.includes(k));
  for (const k of addedExtra) lines.push(`Added: ${nameOf(k)}`);
  const addedLikes = after.likes.filter((k) => !before.likes.includes(k));
  for (const k of addedLikes) lines.push(`Likes: ${nameOf(k)}`);
  const addedNever = after.never.filter((k) => !before.never.includes(k));
  for (const k of addedNever) lines.push(`Never: ${nameOf(k)}`);
  return lines;
}
