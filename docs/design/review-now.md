# Review now (manual weekly review)

Status: **Spec for Ben's decision of 7 Dec 2026** (the plan home spec's fourth item). Nothing built, nothing committed. Prototype: the Changes screen and the actions group in [prototypes/plan-home-actions-7dec.html](prototypes/plan-home-actions-7dec.html) (controls `Last review`, `Review result`, `Offline`, `AI off`). Context: [plan-home-actions.md](plan-home-actions.md), [progress-goals.md](progress-goals.md) (Progress v3, Coach's changes), `apps/mobile/src/reviews/weekly-review-service.ts`.

> Ben, 7 Dec: the weekly review runs only on app open from Sunday 18:00 and has no manual trigger.

## 0. What the code does today (so the spec is honest about it)

- `runOnOpen()` runs on app open at any time. `weeklyReviewWeek(now)` picks the week: **this** week from Sunday 18:00 local, otherwise **the week just ended**. So on a Wednesday an app open reviews last week, and it is almost always cached.
- A run is cached by an input hash: the same inputs with a settled coach part run nothing (`cached`). The same inputs whose coach part never settled (offline, not connected, failed) ask again on the next open. A failed call is not retried for 6 hours (`FAILED_RETRY_MS`).
- Only one run at a time (`running`). The coach is the **ChatGPT-plan route only** and never a paid route (rule 7); every number in its words is checked; its changes follow D2 (small ones are applied with Undo, everything else is Apply / Skip).
- There is no way to ask for a run except to close and reopen the app.

So the useful cases for a manual button are: **retry now** after an offline or failed review (without relaunching, and without the 6-hour wait), **pick up new data** (a late-logged or corrected workout, a new pain flag, a plan change since the last run), and **ask again** when Ben simply wants to see it run. It does not review a week that has not ended (open question 4 in plan-home-actions.md).

## 1. Purpose

**Question:** "Has the coach looked at my last week, and can it look now?" **Primary action:** `Review now`.

## 2. Where it lives

1. **Library › Plan › Changes** (the existing `LibraryChanges` screen), a status line and the `Review now` button at the very top, above the rows. This is the permanent home: it is always there, and it always says honestly what state the review is in.
2. **The actions group on Library › Plan** (row 7 of plan-home-actions.md §A.3): only when the newest review has no coach part **and the coach is reachable now**, so tapping can do something. While offline or AI off the row is absent (the Changes screen shows the reason and a disabled button; the group does not nag about something that cannot work).
3. **Not on Today and not on Progress.** Today's plan rows are decisions about the plan; a review is housekeeping.

## 3. Layout (Changes screen, top to bottom)

```
┌──────────────────────────────────────┐
│ ‹ Plan        Changes        AI off  │   chip only when needed
│ Not reviewed · AI off  [ Review now ]│   status line + 44 pt button
│ Why?                                 │
│ NEXT WEEK                            │
│ Bench press 82.5 → 85 kg    Undo     │
│ ...                                  │
│ Earlier changes ›                    │
└──────────────────────────────────────┘
```

Status line (secondary text, 16 pt) on the left, button (secondary style, 44 pt tall, at least 120 pt wide) on the right; at large Dynamic Type the button drops under the line. `Why?` is a text button under them.

## 4. States

| State | Status line | Button | Notes |
|---|---|---|---|
| **Reviewed** | `Reviewed Mon 7 Dec` | `Review now` (enabled) | The week's review exists with a settled coach part |
| **Not reviewed yet** | `Not reviewed` | enabled | History exists, no review stored for the period |
| **Running** | `Reviewing…` | disabled | Text only, no animation. Also shown when the app-open run is in flight (the button joins it). Navigating away does not stop it; the screen updates when it returns (`subscribe`) |
| **New changes** | `2 new changes` for 4 s, then `Reviewed Thu 10 Dec` | enabled | New rows carry the existing `NEW` mark until `Got it`. Small coach changes are applied with Undo, the rest are Apply / Skip, exactly as an app-open review (D2) |
| **Nothing new** | `Nothing new` for 4 s, then the reviewed line | enabled | Cached, or the coach ran and found no new change. No toast |
| **No data** | `Nothing to review yet` | enabled | No history (`weeklyReviewWorthwhile` false) |
| **Not reviewed · Offline** | `Not reviewed · Offline` | disabled, label `Review now` | Facts are stored; no coach part. No queue: nothing runs later by itself except the normal next app open |
| **Not reviewed · AI off** | `Not reviewed · AI off` | disabled | Not connected, or only a paid API key is set: reviews never use it (rule 7) |
| **Failed** | `Couldn’t review. Try again.` | enabled | A coach call that failed or ran past `timing.coachTimeout` (20 s). The button bypasses the 6-hour wait (Ben asked) |
| **Stale review** | the status line follows the newest stored review | | A review for a week that is not next week's is shown under `Earlier changes`, as built |

Transitions: tap → Running → one of New changes / Nothing new / Failed / Not reviewed. A second tap while Running is ignored (the button is disabled; the service also joins the in-flight run).

## 5. Interactions

1. **Tap `Review now`:** calls `weeklyReview.reviewNow()`. One run at a time; a tap during an app-open run attaches to it.
2. **Why?** (behind the status line): `Reviews the week just ended, or this week from Sunday 18:00.` and `Uses your ChatGPT plan. Never your API key.`
3. **No undo for the review itself** (it only reads, stores the review and, for small changes, writes the same changes an app-open review writes). Each change has its own Undo, as built.
4. **Keyboard:** none. **Voice:** none in-app; VoiceOver reads the status line, then `Review now, button` (disabled state announced with its reason).
5. **Rule 7:** the button never offers a different route when the plan route is unavailable. With only an API key connected the state is `Not reviewed · AI off` and no call is made.
6. **Rule 3:** Ben asking for a review does not widen what the coach may change: its small adjustments are applied with Undo as D2 decided, structural or larger ones are offers, a change on a stalled lift is an offer, and nothing touches a done set.

## 6. Copy

`Review now` · `Reviewing…` · `Reviewed Mon 7 Dec` · `Not reviewed` · `Not reviewed · Offline` · `Not reviewed · AI off` · `2 new changes` · `1 new change` · `Nothing new` · `Nothing to review yet` · `Couldn’t review. Try again.` · `Why?` · `Reviews the week just ended, or this week from Sunday 18:00.` · `Uses your ChatGPT plan. Never your API key.` · chip `Offline` / `AI off`.

The chip words match Today A (`Offline`, `AI off`); today's `BUILDER_STATUS_WORD` says `Coach not connected` for the same state, so the screen maps `not_connected` to `AI off` (one word everywhere).

## 7. Data needed

| Need | Function |
|---|---|
| Status line, new-change count, rows | `services.libraryChanges.read()` → `LibraryChangesView` (`count`, `note`, `reviewId`, `hasEarlier`); `services.weeklyReview.changesNow()` (coach status and `reviewing` flag in `CoachChangesView`) |
| Reachability for chip and button | `services.weeklyReview.status()` / `builderCoach.status()` (`BuilderCoachReach`) |
| The run | **New:** `weeklyReview.reviewNow({ signal? })` returning `{ kind: 'reviewed', newChanges, review } \| { kind: 'nothing_new', review } \| { kind: 'no_data' } \| { kind: 'not_reviewed', status: 'offline' \| 'not_connected' \| 'failed', review }` |
| Refresh after a run | `weeklyReview.subscribe` (already emitted at every stored step) |

`reviewNow` differs from `runOnOpen` in three ways only: it joins the in-flight `running` promise instead of returning a separate one; it passes a `force` flag that skips the `FAILED_RETRY_MS` guard (and nothing else); and it counts `newChanges` as proposals present after the run and not before. Same `weeklyReviewWeek`, same `gather`, same op ID scheme (`weekly-review:${newId()}`), same `autoApply`, same availability port (the plan route). No new write path and no schema change. `runOnOpen` stays as it is.

## 8. Acceptance checks

1. On Wednesday with a settled review and no new data, `Review now` shows `Nothing new` and makes no coach call.
2. After an offline review, back online, `Review now` runs the coach and, on success, the status line reads `Reviewed …` and any new offers appear with Apply / Skip.
3. After a failed call 10 minutes ago, `Review now` runs (the 6-hour wait is bypassed); `runOnOpen` still honours it.
4. Offline: the button is disabled, the line reads `Not reviewed · Offline`, nothing is queued, and logging, Apply and Undo elsewhere still work.
5. With only an API key connected, the line reads `Not reviewed · AI off`, the button is disabled, and the model port is never called (test).
6. Tapping twice, or tapping during an app-open run, produces one run and one review record.
7. Small coach changes from a manual run are applied with Undo exactly as an app-open run's are; offers stay offers; a pain-flagged movement is never changed.
8. The `Review now` row on Plan appears only when the newest review is un-reviewed **and** the coach is reachable, and disappears after a run that settles it.
9. Status is words plus the chip, never colour alone; the button is 44 pt or more; text 16 pt or more.

## 9. Not grounded

- `deps.availability()` is described in the service header as the ChatGPT-plan route only; I did not trace it to confirm a paid-key route can never return a model there. The acceptance check 5 should be a real test.
- The ChatGPT-plan route with this request is not proven on Ben's iPhone (the service header says so).
- The 20 s timeout, the 4 s result lines and the "no queue" decision are my proposals.
