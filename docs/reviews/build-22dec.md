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

# Second pass: review and Progress screens (HEAD 69fabf3b)

**Verdict: CHANGES NEEDED** (3 blocking, 5 non-blocking). The five visual fixes in progress were ignored.

## Blocking
1. **`Review now` with no signal throws away the review Ben already has.** `apps/mobile/src/reviews/training-review-service.ts`, `run` (records the new review before the call; `kept` holds only answered changes). Reproduced.
   - Steps: the week's review is written by the coach, with an open change. Log a workout that falls in the reviewed week, so there is something new. Lose signal, tap `Review now`.
   - Result: the coach's headline is replaced by code's `Getting stronger.` with "Not reviewed. You're offline."; the open change is gone (1 before, 0 after); Past reviews lists only the new one. The old review is still in the database as superseded, but no screen reaches it.
   - Fix: ask first and record only once there is an answer, as the after-workout review does. Or keep the old headline, lead and open changes in the replacement until an answer arrives. Add the test.
   - **Outcome (22 Dec):** fixed. The coach is asked first and a review is stored only with its answer. Offline, failed and not connected leave the old review, its open changes and Past reviews as they were; the screen says `Not updated. You're offline.` Retry waits use the after-workout review's file (15 minutes, then 3 hours, 3 tries).
2. **A set that only beat last time is presented as a personal best (rule 6).** `apps/mobile/src/reviews/ui/WorkoutReviewCard.tsx:69-78`; `reviewWin` in `packages/coach/src/builder/workout-review.ts`. Data reproduced (render read).
   - Steps: bench 100 kg x 5, then 80 x 5, then 82.5 x 5. The coach picks bench.
   - Result: 82.5 kg x 5 gets the gold trophy and best colour, and VoiceOver says "personal best". It is 17.5 kg under his best.
   - Fix: draw the trophy and say "personal best" only when the set is one of this workout's new bests (Summary already loads them). Otherwise plain text with "80 kg x 5 last time".
   - **Outcome (22 Dec):** fixed. Trophy and `personal best` only when the set itself is one of the workout's `New best`s or records (`isRecordSet`); otherwise green, and VoiceOver says `beat last time`.
3. **Code's headline can show as the coach's finished review (rule 1).** `training-review-service.ts`, `viewOf` (`by: 'code'` with `state: 'done'`, `statusText: null`); no screen reads `by`. Reproduced.
   - Steps: the coach's headline fails the number check but one of its changes passes.
   - Result: `state done, by code, "Getting stronger."`, with no mark on the review, the Progress row, Past reviews or the feed. The after-workout review does the same with `Push done.` (`checkWorkoutReview`, read only).
   - Fix: when `by` is `code`, show a short word such as `Coach's words not used` beside it. The after-workout view needs the same flag.
   - **Outcome (22 Dec):** fixed. `built-in` beside code's headline on the Training review, Progress row, Past reviews, the feed and the after-workout review. Recent and History show the coach's lead instead, or nothing.

## Non-blocking
4. **The trailing average can't be reached on a lift's page when the period before is empty.** `apps/mobile/src/screens/progress/ExercisesTab.tsx`, `trailing: compare?.on === true ? null : ...`. Reproduced: two weeks of history, open bench from Progress. Compare reads `No data` and is disabled but still counts as on, so the control is hidden and can't be brought back there. The same lift opened from a workout shows it. This breaks "nothing is removed from Progress". Fix: hide it only while an earlier line is really drawn.
   - **Outcome (22 Dec):** fixed. The control is hidden only while an earlier line is drawn.
5. **An unreviewed workout loses its `Try again` later.** `WorkoutReviewCard.tsx:26` leaves `none` out of `RETRYABLE`, though the service returns `canRetry: true`. State reproduced: finish offline, reopen the app two days later; state `none`, no status line, so no button. Fix: show `Review` for `none`.
   - **Outcome (22 Dec):** fixed. `Review now` shows for any finished workout with sets and no review.
6. **`See draft` has no draft.** `TrainingReviewScreen.tsx`, `navigate('PlanSetup', undefined)`. Read only. It opens a new plan from scratch; at a block's end the block review's own button passes `fromPlanId`, so `Draft the next block` loses the finished block's answers. The change also stays open, counted as `1 change` on Progress, until he taps Skip. Fix: pass the finished plan's ID, call it `Plan setup`, and mark the change answered.
   - **Outcome (22 Dec):** fixed. The builder opens on the finished block's plan. The change reads `Applied` once a plan made after the review is applied, by any route, and opens again if that Apply is undone.
7. **After a force-close while writing, the review says "You're offline" when he may not be.** `viewOf` maps a stored `pending` to `offline`. Reproduced; it lasts until the open pass runs again. Fix: map it to `Not reviewed.`
   - **Outcome (22 Dec):** fixed. Nothing is stored while writing, so a force-close leaves `Review now`; an unanswered review from an earlier build is no longer shown.
8. **An estimated figure without `est.` behind `Why?`.** `packages/coach/src/builder/training-review.ts`, `evidenceOf` adds the lift's line, for example `Bench press: up 11 kg in 8 weeks`, which is a change in est. 1RM. The line itself was produced as an estimate in a test; its place behind `Why?` was read. On the main screen it sits under `est. max`, which is fine. Fix: add `est. max` to the evidence line.
   - **Outcome (22 Dec):** fixed. `Bench press est. max: ...`.

## Old Progress and Summary functions against 9ad2a0a8
From reading both versions, except where a test is named.

| Old function | Now |
|---|---|
| All workouts, ResumeBar, Ask, delete Undo | Progress, same places |
| Lifts, Training, Body; Block, Overall | Same, as plain tabs |
| Week to 1Y, arrows, a span keeps its place | Same bar (`periodTaps`), also on a lift's page |
| One lift's chart on the Lifts tab | The lift's own page, from its row or All exercises |
| Exercise search and list | All exercises |
| Machine or grip, measure, session or week, stats, sessions, best reps, records, target, pain | The lift's page |
| Trailing average | The lift's page, only with Compare off (finding 4) |
| Block list: bars, change, plan link, all blocks | Same |
| Block list: `Top set` column | Replaced by the best set of each of the last 3 weeks; an earlier best isn't in the list |
| Training: sessions, time, sets; calendar; week tiles; day list; records; recap; consistency; muscles; how counted; activity | Training, same functions |
| Training: Compare sheet | A Compare row that switches on and off |
| Training: total sets line and its change | The Sets figure and Sets a week, by muscle |
| Body: weight, change, chart, log, Health trends | Same; the average line is hidden while the earlier period is drawn |
| Summary: Saved, edit times, link activity, done exercises, next time, feel, plan change, highlights, last time, pain, plan day, coach note, ask, delete and restore | All there, in a new order |
| Summary: edit the check-in | Removed with the check-in, as designed |

**Outcome (22 Dec), block's best set:** still on the lift's block page, in the line under its name (first to best) and the week table. No change needed.

## Checked and sound
From reading and the existing tests, except where marked reproduced.
- **Done:** never waits for a review. The review runs in a service, so leaving the screen doesn't stop it.
- **Calls:** ChatGPT-plan route only. Two taps make one call; a settled review asks nothing; the after-workout review stops after 3 automatic tries. The next-time targets are still a separate call after Finish, as before.
- **Apply, Skip, Undo:** a second tap changes nothing more, a plan changed since is refused, pain refuses added work, and only the newest Training review can be applied.
- **Deleted workout:** its review isn't shown, Apply is refused, and no new call is made (reproduced).
- **Corrected workout:** the review reads `Out of date`, its figures are hidden and Apply goes away.
- **Easier, deload:** never drawn as a drop and never the time to beat. The Progress change also skips pain-held workouts.
- **Little data:** two weeks of history opens with `Too few sessions to judge yet.`; no workouts gives `Nothing logged yet` (read).
- **Speed, 500 workouts with 500 reviews, in Node on this machine:** two runs, first read: the after-workout review 75 to 112 ms, the lifts list 21 to 26 ms, muscles over a year 26 to 32 ms, Recent's headlines 14 to 16 ms, the history feed 143 to 161 ms. The run without JIT (closer to the phone) didn't take effect, so expect a phone to be slower. The live Training review before any is stored was not timed on its own.

## First-pass findings
- 1, 2 and 3: fixes read, and their new tests pass. I did not rerun my own reproductions.
- 4: not rechecked.

## Checks run
- 22 targeted test files, 173 tests: all passed. The full suite was not run.
- Typecheck: only errors were in my throwaway tests, since deleted. ESLint on the review, Progress, history and Summary screens: clean.
- These ran on the shared checkout, including the visual fixes in progress. Nothing was tested on a phone or against the real coach.
