# Review: build-22dec, slices S1, S2, S5 and the review logic

Range `d3a7436f..56a7670d`, without the review and Progress screens (still being built).
Reviewed 22 Dec 2026.

**Verdict: CHANGES NEEDED** (one blocking finding).

## Blocking

### 1. After a cut-short Easier or Harder workout, the next one has its unfinished sets twice
- **Where:** `packages/domain/src/session/repeat.ts:263-272`. `easedOrPushed` already holds every as-planned set (skipped ones that are in `notDone` are not subtracted, line 179), then all of `notDone` is appended as well. An exercise he partly did can take the rule's targets instead (line 266), and the lightened leftovers are appended to those too.
- **Who sees it:** Ben with no plan in use, on Today's Up next from his last workout. The Start sheet and Your workout show the same wrong list, because their draft uses the same code. Plan days and `Repeat` do not go through this path.
- **Steps:** no plan. Start Up next with `Easier`. Log one bench set, then finish. Three days later open Up next.
- **What happens:** exercises not reached last time come back doubled, and the second copy keeps the lightened load. Incline dumbbell press was planned as `25 x 11`; next time it is `25 x 11, 22.5 x 11`. Lat pulldown is `60 x 6, 55 x 6`, squat `100 x 5, 95 x 5`. Bench comes back as `80 x 3, 75 x 3` instead of two sets at 80. The same workout started As planned comes back right (one set each).
- **Harder** goes through the same lines, so its pushed set is added on top of the plan (read, not run).
- **Reproduced:** through the real services (`workout.start({ nextOf })` and the Start sheet's model), with an As planned control.
- **Fix:** when `easedOrPushed` is used, don't append `notDone`; the as-planned list already includes those sets. When the rule's targets are used after an Easier or Harder workout, fill the rest from the as-planned sets, never from the changed ones. Add a test with `includeNotDone: true` for Easier and Harder; today's only covers a normal source.

- **Outcome: fixed (22 Dec), awaiting re-review.** Reproduced for Easier and Harder through the services. After either, the plan's own list is used once; where the rule has targets they come first and only the as-planned sets past them follow. Also found and fixed: a skipped warm-up, or a one-sided set's skipped other side, took a working set off the plan. No other start path adds unfinished sets this way. Still open: an exercise listed twice in an Easier or Harder workout has only one as-planned entry, so its unfinished sets keep the changed loads (never doubled). Tests: `packages/domain/test/repeat-effort-22dec.test.ts`, `apps/mobile/test/start-again-22dec.test.ts`.

## Not blocking

### 2. A review can show a "win" between two different machines
- **Where:** `packages/coach/src/builder/workout-review.ts:129` (`past`), used by `reviewWin`, `reviewCompare` and `workoutDifferences`. `ReviewLogExercise` carries no equipment or gym, so only unit and load type are compared.
- **Steps:** cable row 50 kg x 8 at one gym, then 60 kg x 8 on another gym's stack. The coach names that lift as the win.
- **What happens:** the review draws `50 kg stack x 8` to `60 kg stack x 8` as beaten, as code's own figure. The next-target rule compares sessions on the same item only (`packages/domain/src/progression.ts:136`), because stacks differ between machines.
- **Reproduced:** in the pure functions, with a different `equipmentId` and `gymId` on the second workout.
- **Fix:** carry `equipmentId` on the log row and compare only the same or an equivalent item for machine and stack loads.
- **Outcome (22 Dec): fixed, not re-reviewed.** One shared test, `comparableItems` (`packages/domain/src/comparable-item.ts`): stacks, assisted stacks and plate-loaded machines compare on the same item only; bars, dumbbells and bodyweight compare at any gym with the same kind and convention; an imported row matches any, as `matchesEquipment` does.
  - After-workout review: win, compare bars and counted lines use the last time on comparable equipment. Rows done elsewhere are marked `OTHER EQUIPMENT` in the coach's data, and their weights can't be quoted beside today's.
  - Training review had the same fault: a lift's line, status and likely range now read only the machine last used.
  - Progress: the change against the previous period had it too, and is now on the same machine, or not shown. The line itself still holds every gym (Ben, 20 Oct).
  - Tests: `comparable-item`, `workout-review`, `training-review-22dec`, `progress-compare`, `workout-review-service`.

### 3. Second library workout on the same day: the Start sheet shows the old loads
- **Where:** `apps/mobile/src/screens/TodayScreen.tsx:667-692` (`startUpNext`). Opening the sheet creates a draft (`openTarget`), but an unchanged Start goes through `workout.start({ routineOf })` and leaves that draft open. The next opening that day reuses it.
- **Steps:** no plan, a saved workout in the rotation. Start it unchanged, log it, finish. Open it again three hours later.
- **What happens:** the sheet shows bench `80 x 8` and Start gives `82.5 x 8`. By the code, choosing Easier or Harder starts from the old draft's loads (this part read, not run). It is right again the next day.
- **Reproduced:** through the services.
- **Fix:** start the draft the sheet was drawn from in both cases, or close it when the other path starts.

- **Outcome: fixed (22 Dec), awaiting re-review.** An unchanged Start closes the sheet's draft if nobody changed it. A draft still open (sheet dismissed, app force-closed) takes the current sets and loads on its next opening. One Ben or the coach changed is never closed or refreshed, and is what Start starts. Tests: `apps/mobile/test/start-again-22dec.test.ts`, `apps/mobile/test/render/start-sheet-22dec.test.tsx`.

### 4. Tapping a weight or reps cell on another exercise doesn't make it the one in progress
- **Where:** `apps/mobile/src/screens/workout/WorkoutTable.tsx:282`, `apps/mobile/src/workout/rounds.ts:366`. Only a tap on the set's number does.
- **Spec:** `docs/design/build-22dec.md:28`, "Logging or tapping one of its sets does."
- **What happens:** Ben edits a planned weight there and the main button still says `Return to <exercise>`. Nothing is lost.
- **Read only.** Either change the tap or the sentence in the spec.

- **Outcome: code kept (PM decision, 22 Dec).** The spec line now says that the set's number or ring makes the exercise current, and that tapping weight or reps only edits.

## Spec issues
None beyond the wording in finding 4.

## Checked, no fault found
- **Start sheet:** for 8 plan days (4 Easier, 4 Harder) the started sets equalled the sheet's. Double tap, stale draft and a workout already open are refused or give one workout (existing tests).
- **Reviews (read, and existing tests):** they go through the one ChatGPT-plan model port; automatic workout reviews stop after 3 failed tries; stale proposals are refused; purge removes a workout's review; notes are passed as quoted data and every shown sentence is checked.
- **CSV:** formula guard, units, sides and import provenance read right. The shared file's folder is in Caches, which Delete my data empties.
- **Equipment removal:** the item is retired, versioned and undoable (read, and existing tests).
- **Plan setup:** a change made just before Close is still saved; a stale save is refused.
- **Dead ends:** no navigation to a removed screen (typecheck and search).

## Checks run
- Typecheck, both projects: clean.
- ESLint on the changed source folders in scope: clean. Not the whole repo.
- 20 targeted test files, 182 tests: all passed. The full suite was not run.
- These ran on the checkout as it stood, which includes the other developer's unfinished work.
- Throwaway tests were deleted.

## Not verified
Nothing was tested on a phone: the share sheet, the swipe between exercises, and a real coach review call still need one.

# Second pass (HEAD 69fabf3b, in progress)
- Candidate: the review's `win` (beat the last time) is drawn with the gold trophy and spoken as "personal best" (`reviews/ui/WorkoutReviewCard.tsx`).
- Candidate: a Training review whose coach headline was rejected shows code's headline as a finished coach review (`by: 'code'` is never drawn).
- Candidate: `See draft` opens a plain new plan; no draft exists.
- Candidate: no way to ask for a review once the app has restarted and a day has passed (`none` isn't in `RETRYABLE`).
