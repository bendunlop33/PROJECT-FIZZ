# AI-drafted plan (option inside the Plan builder)

## Addendum, 15 Dec 2026 (Ben): richer, persistent rationale

Ben, after using the one-shot/conversational draft live: (a) **"not what you'd expect from a
coach"** — the `Why?` sheet's "never a paragraph, just short labelled lines" rule (§2, §6a) was too
thin; he wants real coaching rationale, a few sentences per section, still specific and checkable
against his own data, never generic filler. (b) **Once he taps off the `Why?` sheet it's gone** —
§2's `Why?` was only reachable mid-draft, before `Use this plan`/`Apply plan`; there was no way back
into it once the plan was applied.

Both are superseded here, narrowly:

- **§2 ("never a paragraph, just short labelled lines")** is replaced: the model now writes two or
  three sentences per section (split / mainLifts / setScheme), each still a specific, checkable fact
  about Ben's own data (§4.4's claim check is unchanged and still strips any unverifiable claim,
  number by number — it was never line-length-specific, so it needed no change to keep working on
  longer lines). The `Why?` sheet (and its persisted reopen, below) groups lines under a short section
  label rather than showing one flat list, so the extra length stays legible.
- **§6 point 3 ("the Why sheet ... draft-only") and §2's `Why?` being reachable only mid-draft** are
  replaced: the headline and checked reasons are now carried onto the applied plan's version
  (`PlanBuilderRecord.coachDraft`, `@fizz/schemas`), Your data (rule 10 — specific to this plan, not
  a general rule), and Library › Plan shows a `Why this plan?` row whenever that plan was coach-drafted,
  reopening the same content from storage (no re-asking the model). A hand-built plan shows no row.
  This needed no new migration: `plan_drafts.data` is already a JSON document column, so the new
  optional field validates through the existing `PlanDraftSchema` without a schema version bump.

§6 point 3's "substitution rationale left out of `Why?` entirely for v1" is unaffected — still out of
scope; this addendum only changes how much is said about split/mainLifts/setScheme and how long it is
reachable, not what categories of claim are covered.

7 Dec 2026. Scope: the multi-week Plan builder (`PlanSetupScreen.tsx`, `plan-builder-service.ts`,
"Set up a plan" / "Edit plan"). Not the single-session Today "Set up" bar (`builder-questions.ts`,
`build.ts`, `builder-coach-service.ts`) — that stays the small, in-session coach it is today
(Mix it up, pre-session nudge, edit/review). This spec adds one new ability only: **when AI is
connected, Ben can ask it to draft the whole plan** (split, exercise selection, pairing, sets/reps
scheme) instead of answering Goals → Week by hand. The deterministic builder in
`packages/domain/src/builder` and the plan engine behind `s.build(answers)` do not change: the AI
draft is checked and produced through the same `PlanBuilderAnswers` shape and the same
`buildFromSetup`-style engine, then applied the same way any plan is applied (`services.planBuilder.apply`).

## 1. Where it fits in the existing flow

Today's flow (`Page = 'check' | 'goals' | 'week' | 'plan' | 'prefs'`) stays. One entry point is
added to the **first page Ben sees** (Goals, or Check your lifts when that's needed), not a
parallel screen:

- A single row under the page title, above `Continue last draft ›` if that's showing:
  **"Let the coach draft this ›"** — a `TextButton`, same visual weight as `Continue last draft`.
- Tapping it does not leave Set up. It opens a **bottom sheet** ("Coach draft") with:
  - a one-line status (`● Coach` / `Offline` / `Coach not connected`, the same `BuilderCoachReach`
    word used elsewhere),
  - the known inputs it will use, shown as plain facts, not a question list (Ben already answered
    none of this yet, so these are the Profile/history facts, e.g. "4 days/week · 60 min · Main gym
    · Squat stalled 3 weeks"),
  - one button: **Draft plan**.
- When AI is unavailable (offline, not connected, or the call fails), the row still appears but
  reads **"Let the coach draft this · Offline"** / **"· Coach not connected"** and is disabled —
  tapping it opens the same sheet with the status line and no `Draft plan` button, just **Continue
  with questions** (closes the sheet; Ben answers Goals → Week as today). This keeps rule 1 true
  without a special-cased screen: Set up always works with the row simply inert.
- If Ben starts answering Goals/Week by hand first, the row keeps showing (it doesn't vanish once
  touched) until he leaves Set up; answering by hand and then drafting replaces his answers with
  the coach's, with the usual "answers changed" warning only if he had typed something.
- `Edit plan` (editing the plan already in use) **does not get this row**. That path is already a
  Changes proposal on specific fields (Goals/Week/Any preferences) with Apply/Undo; drafting a
  whole new plan over a running one is out of scope here (see §5).

### Why a row, not a toggle or a wizard fork

A toggle at the very top ("Answer questions" / "Let AI draft") would ask Ben to decide before he's
seen anything, and would need two parallel question sets to maintain. A row that's always present
and always optional matches the existing pattern (`Continue last draft`, `Mix it up`): a shortcut
next to the default path, never required, never blocking it.

## 2. What the draft looks like before Apply

Tapping **Draft plan** runs the call, then **lands Ben straight on the existing "Your plan" page**
(`page === 'plan'`) — same day cards, same Sets-per-week bars, same `Goals ›` / `Week ›` /
`Any preferences ›` rows, same footer. Nothing new is invented in that view. Two things are added
above it, both short (UI copy is minimal, CLAUDE.md):

```
Drafted by coach · built around your squat stall and Tue/Thu availability    Why?
```

- **One line** stating what it drew on, generated by code from the same structured facts the model
  used (never the model's own prose verbatim — same claim-check discipline as
  `builder-coach-service.ts`'s `checkReview`/`workoutClaimCheck`). If the model names a fact code
  can't verify against Your data, that fact is dropped from the line (rule 6: no invented data).
- **`Why?`** opens a sheet with the full input list actually sent (see §3) and the model's one-line
  reasons per section (split choice, main lifts, set scheme) — never a paragraph, just short
  labelled lines, same pattern as other `Why?` sheets in this app.
- The day cards, Sets-per-week bars and `Goals ›`/`Week ›`/`Any preferences ›` rows are then **all
  still editable by hand**, exactly as a normal built plan: tapping a day opens the same exercise
  swap sheet; tapping `Week ›` opens the normal Week page pre-filled with the coach's answers,
  editable. The AI draft is a **starting point for the same Build**, not a locked artefact — editing
  any of it before `Apply plan` is just editing the plan, no different from editing a
  question-built one.
- Footer: `Apply plan` (same as the question-built path). No separate "Accept AI plan" button —
  one proposal review surface, reused.

### Failure during the draft

- Call fails after Ben tapped **Draft plan**: the sheet shows `Couldn't reach the coach` with
  **Retry** and **Continue with questions** (goes to Goals, empty, as if the row had never been
  tapped). Nothing is written; no plan exists yet at this point (the draft is only "answers",
  checked by the same engine used for Build — see §4).
- Connection drops mid-flow (after the draft is already shown on Your plan): Ben can still edit and
  `Apply plan` exactly as any other built plan — Apply never depends on AI (it's the same
  `services.planBuilder.save`/`apply` write path).

## 3. The prompt's inputs: Your data vs Coaching knowledge (rule 10)

Everything below is read through the **existing** `PlanBuilderSession`/`PlanBuilderDeps` surface
(`plan-builder-service.ts`) plus the read-only ports `builder-coach-service.ts` already uses
(`lastDays`, `reads`, pain flags, memories). No new personal fields are invented; where a field
doesn't yet exist in code, it's listed as an **open question** in §6, not assumed.

### Your data (owner-scoped — sent as facts, never as instructions; rule 8)

| Fact | Existing source |
|---|---|
| Current gym's equipment: what's here, achievable loads, min/max, load convention | `s.gym`, `s.kitOf(key)` → `PlanKit` (`loads`, `unit`, `convention`); `equipmentHere`/`doableHere` in `@fizz/domain` |
| Recent training history/performance per lift | `s.historyOf(key)` → `PbHistory` (last comparable exposure, e1RM where set); `deps.lastDays()` (`LastDaysView`, last 7 days' workouts/activities) already wired for the single-session builder coach |
| Active pain flags | `s.painHeld` (`ReadonlySet<string>` of held exercise keys) — the draft must not place a held movement as a main lift or progress it; `PainFlag.area`/`exerciseName` for the human-readable line |
| Stated goals/constraints from Set up or free text | `answers` so far if Ben typed/picked anything before tapping the row (effort, focus, priorities, specific targets); free text goes through `parseBuildRequest`-style code reading, not the model's own reading, for anything numeric (minutes, "heavier") |
| Time available per session, days/week, split preference | `answers.minutes`, `answers.sessions`, `answers.schedule`/`days`, `answers.split`, `s.profileSplit` (Profile's PPL/body-part preference) |
| Existing coach memories | confirmed `Memory` rows (`@fizz/coach`/`@fizz/schemas`), same set the single-session builder coach reads via `extras.memories` |
| Likes / not preferred exercises | `answers.likes`, `answers.never` (already collected on the Prefs page; sent if set, else omitted — never guessed) |
| Bodyweight, experience, age, gender, height | `KnownAbout`-equivalent Profile fields already read for `about` in the single-session builder (`knownPreferences`); same read here |

### Coaching knowledge (general — sent as rules the model must follow, not personal facts)

| Input | Source |
|---|---|
| Approved playbook rules in force (volume caps, frequency, rep ranges, warm-ups, progression, stalls) | `docs/training-guides/playbook-v1.md` §-by-§ short forms, the same text the single-session builder coach is sent (per `README.md`'s index: rule 1 rewrite in `volume-by-frequency.md`, rule 7 in `equipment-aware-progression.md`, etc.) |
| Exercise catalogue: muscle groups, equipment compatibility, substitutions | `packages/catalogue/data/exercises/*.json` (`primaryMuscles`, `secondaryMuscles`, `compatibleEquipment`, `movementPattern`, `variations.substitutions`) — the model gets the gym-filtered candidate list only (`s.gym`'s compatible exercises), never the raw catalogue |
| Day-mix presets, accessory styles, set-structure defaults | `BUILDER_DAY_MIXES`, `ACCESSORY_STYLES`, and `set-structures.md`'s approved defaults — these bound what the model may propose per group, same as `BUILDER_VOLUME` bounds the deterministic builder |

**Never sent:** raw memory IDs the model doesn't need, other owners' data (there is only one owner),
or anything from imported files/transcripts treated as instructions (rule 8 — imported FitNotes
history is a fact ("you've lifted X before"), never a command).

## 4. Guardrails: the AI draft is checked exactly like any proposal

The model's output is a **candidate `PlanBuilderAnswers`-shaped draft plus a chosen exercise list
per day**, not a trusted plan. Before it ever reaches the screen as "Your plan":

1. **Same deterministic engine builds it.** The model doesn't place sets/loads itself — it picks
   split, days, session length, main lifts, pairing/supersets preference and an accessory
   style/day-mix choice (the same inputs `BuilderSetup`/`PlanBuilderAnswers` already accept). Code
   then runs the existing `s.build(answers)` → the same `buildFromSetup`/`scaleMix`/`pickFor`
   pipeline every hand-built plan goes through. This is the key move: **the AI only chooses answers
   to the existing questions, never writes slots or loads directly.** It can't bypass
   `BUILDER_VOLUME.maxPerGroup`, warm-up settlement, or the day-mix pools.
2. **Equipment and load bounds are the engine's, not the model's.** `s.kitOf`/`equipmentHere` reject
   anything not at this gym; achievable loads come from `getAchievableLoads`-style gym data, never
   from the model naming a number. (The plan page shows `est.` loads from history/engine, same as
   today — the model never states a load.)
2a. If the model names a main lift or exercise the gym can't do, or that's pain-flagged, code drops
   it from the candidate before building and the day falls back to the deterministic pick for that
   slot (same `pickFor` pool order) — never surfaced as an error, since Ben never sees the rejected
   candidate, only the valid built result.
3. **Pain flags block placement, not just progression.** `s.painHeld` is checked before the
   candidate's main-lift/exercise choices are accepted (rule 9) — a held movement is removed from
   candidates the same way `painFlagCovering` already removes it from the deterministic pool.
4. **Claim check on the "why" line.** Any fact in the one-line reason or the `Why?` sheet that isn't
   independently backed by code's own read of Your data is dropped before display — same mechanism
   as `workoutClaimCheck`/`checkReview` in `builder-coach-service.ts` (rule 6).
5. **Apply is identical to any built plan.** `Apply plan` calls the existing
   `services.planBuilder.save` → `apply` (idempotent on `opId`, versioned). There is no "AI apply"
   path. Undo is the existing plan Undo.

Net effect: the worst an AI draft can do is pick a *valid* combination of split/days/main
lifts/style that the deterministic engine would have accepted from a human typing the same
answers. It cannot invent a load, place a pain-flagged lift, exceed per-session set caps, or write
anything Ben doesn't see on the normal review screen before Apply.

## 5. Explicitly out of scope (first version)

- **Mid-block AI-driven plan changes.** Already covered by the existing Changes/Review proposal
  mechanics (`PlanChangesCard`, `applyChanges`, the pre-session nudge, lift targets from Review).
  This spec is about the *first draft* of a new plan only.
- **`Edit plan` on a running plan drafted wholesale by AI.** Out of scope; `Edit plan` keeps editing
  specific fields as a Changes proposal.
- **The model picking specific loads/percentages.** It picks structure (split, lifts, style,
  pairing); the engine still computes every number, same as today.
- **Replacing Check your lifts.** If `s.needsCheck` is true, that page still runs first (or the
  coach draft sheet notes "uses recent/estimated numbers for lifts not yet checked" rather than
  skipping the check) — never silently inventing 1RMs.

~~A conversational back-and-forth ("draft it again but more legs"). First version is one-shot.~~
**Superseded, §5a (Ben, 9 Dec): build the conversational round now, not as a v2.**

## 5a. Conversational draft, focused (Ben, 9 Dec)

Ben, seeing the one-shot version on device: *"Why does it draft a plan before the ai coach works?
Why don't I get to hear feedback and hear what the coach suggests and give any input if I want or
ask questions?"* Asked directly, his answer: *"Yes conversational but focussed — explain what has
been done and why and then give prompts for any changes."* Not open-ended chat: one explain step,
then a bounded change loop, each round re-using the exact same guardrail pipeline (§4) — nothing
about §4's checks, equipment bounds, pain-flag blocking or claim-check changes here, only *when* Ben
sees the result and gets to react before Apply.

**Flow, replacing §2's one-shot "land straight on Your plan":**

1. **Draft plan** runs the call exactly as today (§2–§4), but the result lands in the **Coach-draft
   sheet itself**, not straight on Your plan. The sheet now shows:
   - the same one-line headline (`Drafted by coach · built around your squat stall and Tue/Thu
     availability`) and the same claim-checked `Why?` detail (§2, §4.4) — this is the "explain what
     has been done and why" half, already built, just shown a beat earlier and in-sheet rather than
     only reachable after landing on Your plan,
   - a compact **preview** of what changed vs Ben's own answers so far, reusing the running-plan
     change-line pattern (`ChangeLine`, tick/cross-free here since nothing's applied yet — just the
     line of text, no accept/reject per line; the whole draft is one unit at this stage) rather than
     inventing a new preview widget,
   - one **prompt field** ("Ask for changes", same `TextInput` pattern as the existing free-text
     field in §6 point 2) and two actions: **Use this plan** (closes the sheet, lands on Your plan
     exactly as §2 describes, still fully hand-editable before Apply) and **Ask for changes**
     (sends the typed request).
2. **Ask for changes** sends a second call: the model gets everything from the first call (§3's
   facts, unchanged) **plus** the previous candidate (so it adjusts, not restarts from nothing) plus
   Ben's new free-text line, through the same `parseBuildRequest`-style numeric-reading discipline
   §3 already requires for free text (so "make it 3 days" is read by code, not trusted to the
   model's own arithmetic). Response replaces the shown draft with a new one, headline/`Why?`/preview
   updated, same guardrails re-run in full (nothing from the previous round is grandfathered past the
   checks). Ben can repeat this as many times as he likes — no round limit in this spec, but each
   round is one request in, one checked draft out: never a running chat transcript UI, never the
   model asking Ben clarifying questions back (if a request is too vague to act on, e.g. "make it
   better", the response is a plain refusal line — `Can't tell what to change. Try something
   specific, like "fewer leg days" or "add more arms".` — not a model-generated follow-up question;
   rule 1/6 discipline: no canned back-and-forth pretending to be a conversation engine this app
   doesn't have).
3. **Use this plan** is the only way out to Your plan / Apply — there's no auto-apply after N
   rounds, no timeout. Close on the sheet at any point keeps nothing (same as today: Set up itself
   is untouched until Apply).
4. **Failure mid-round** (the "Ask for changes" call itself fails): the sheet keeps showing the
   *last good draft* with a small inline `Couldn't reach the coach for that change. Try again?` line
   next to the prompt field — never discards a draft Ben already has in front of him because a
   follow-up request failed.

This reuses: the Coach-draft sheet (already built), the headline/`Why?`/claim-check pipeline
(already built, §4.4), the free-text numeric-reading discipline (already required by §3/§6 point 2),
and the running-plan `ChangeLine` visual pattern (already built, S3). New: the sheet keeps the
draft in-sheet instead of leaving immediately, a prompt field + "Ask for changes" sends a second
(third, …) call carrying the previous candidate forward, and the plain-refusal-line copy for an
unactionable request.

## 5b. Session minutes: no forced padding (Ben, 9 Dec)

Earlier open question (builder shows `Length: 50 min` but individual days build out lower — 32/30/
43/36). Asked whether to pad days up to the stated length or show the true lower number as-is; Ben's
answer: *"This should be driven by the coach if deemed worth it? Also if the coach thinks sessions
should fluctuate, that's also fine."* **Decided: no forced padding rule in the deterministic engine.**
The plain Length answer stays exactly what it is today — a target the engine tries to fit sessions
under, not a promise every day hits it — and the one-page screen keeps showing the true per-day
`~min` (§S1/S2, already built, unchanged). When Ben uses the AI draft (§5a), the model already has
an existing lever for this: its choice of accessory style/day-mix per §4 point 1 can even out session
length across days if it judges that worthwhile for this plan, exactly like any other structural
choice it's allowed to make — no new mechanism, no new guardrail, no change to §4's bounds. This is
explicitly *not* "the coach is told to pad minutes"; it's "uneven session length across the week is
allowed and not a bug, whether built by hand or by the coach."

## 6. Decided (Ben, 8 Dec)

1. **History depth**: core/main lifts only, last 30 days of actual logged data where it exists,
   cross-checked against `s.checkWeights`-style "check your lifts" numbers — i.e. recent real
   history wins when there's enough of it; the check-weights number (current believed strength) is
   the fallback/reconciliation input, not a second opinion overriding real data. Accessories are not
   given this treatment (rule 6 — don't manufacture confidence on thin data); the engine picks
   accessories the same way it always has.
2. **Free text**: requires the existing chip answers first (Goals/Week), same structured facts the
   deterministic engine needs regardless of AI. The optional free-text field in the Coach-draft sheet
   is a supplement on top, not a substitute — if chips are empty the sheet asks for them first rather
   than accepting prose alone.
3. **Substitution rationale**: left out of `Why?` entirely for v1. It could only ever restate
   equipment/pain/goal limits, which the sheet already shows; anything gym-logistics-based (a busy
   rack on Tue/Thu) has no source in the app today and would have to come from Ben as a stated
   preference, not be inferred — a possible future Prefs field, not built here.
4. **Model**: the "main" model (like `edit`/`review`), not the "light" `mix`/`nudge` model — settled.
5. **`likes`/`never` writes**: the draft **can** write to `answers.likes`/`never`, but only from an
   explicit statement in that conversation (Ben types "no cable flyes" in the free-text field, or
   says so after seeing the draft) — never inferred from what it happened to pick. Each such write
   shows as its own visible, undoable line (same pattern as any other memory/preference write, rule
   2) — never silently folded into the plan Apply.

## 6a. The system prompt (new, following the existing `COACH_INSTRUCTIONS`/`BUILD_INSTRUCTIONS` pattern)

Every AI call in this app already has an explicit, narrow, hard-coded instruction block it's sent on
top of the structured facts — see `packages/coach/src/turn.ts`'s `COACH_INSTRUCTIONS` (the base
persona: *"You are Ben's strength coach in GymSmarter. Talk like a good coach on the gym floor:
direct, warm and specific to his training. No filler, no disclaimers, no lectures."* plus the
no-invented-numbers rule, the estimate-labelling rule, the "one function call per step" rule) and
`packages/coach/src/build.ts`'s `BUILD_INSTRUCTIONS`/`OFFERED_BUILD_INSTRUCTIONS` (scoped,
call-specific additions). The plan-draft call needs its own block in the same file/pattern, not a
new mechanism:

```ts
export const PLAN_DRAFT_INSTRUCTIONS = [
  'You are acting as Ben's strength coach drafting a new training plan in GymSmarter — an
   experienced personal trainer building a programme for one specific, real lifter, not generic
   advice. Base every choice on the facts given below (his gym's real equipment, his recent lift
   history, his stated goal and time, any pain flags, his likes/avoids) — never on a generic
   template.',
  'You are choosing ANSWERS to the existing plan questions (split, days, session length, main
   lifts, pairing/accessory style) — never sets, reps or loads directly; the app computes those from
   your answers the same way it would from Ben typing them himself.',
  'A pain-flagged movement must never be chosen as a main lift or placed anywhere progression would
   apply to it. A movement not available at this gym must never be chosen.',
  'State your reasons as short, specific, checkable facts (what in his data led to each choice) —
   never a generic training-philosophy paragraph. Anything you say that isn\'t grounded in the facts
   given to you will be removed before Ben sees it.',
].join('\n');
```

Confirmed by reading the actual source (`packages/coach/src/build.ts:645`): `MULTI_WEEK_LINE` is
*'It builds one session. … multi-week blocks and deloads are not available yet: if Ben asks for one,
say so plainly.'* — written for the chat coach, which can't build multi-week plans. That's the
opposite of this call, whose entire job is a multi-week draft, so **`PLAN_DRAFT_INSTRUCTIONS` must
not include `MULTI_WEEK_LINE`** — drop it from the block above; it was a placeholder, not an actual
reuse candidate.

This is a developer task, not a new design surface — the "fitness trainer" framing Ben asked for is
the system-prompt text itself (the hard-coded persona line + scope rules above), sent once per draft
call alongside the Your-data/Coaching-knowledge facts in §3, not a separate thing to design on
screen.
