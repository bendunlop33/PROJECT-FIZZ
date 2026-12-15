# Review of requested functionality, 7 Dec 2026 (before any further building)

Scope: everything Ben asked for in the 7 Dec stretch. No app code changed. Sources read as data: CLAUDE.md, `docs/design/progress-visuals-7dec.md` (PV), `plan-home-actions.md` (PHA), `plan-builder-onepage.md` (PB), competitor-landscape Pass 6 §6.4-6.5, CHANGELOG (tail), and code under `apps/mobile/src` and `packages/domain/src`.

**Verification key.** "Read" = I read the named file or grepped it. "Not verified" = taken from a design doc or CHANGELOG. I did not run the app, tests or any prototype. Nothing was seen on a device.

**State of the repo.** Two WIP commits exist (`52952ba2`, `2b349cea`, "paused, unreviewed, not tested"): `planActionsView` in `packages/domain/src/progress/plan-actions.ts`, `plan-actions-service.ts`, and Today wiring (`PlanActionsList`, `PlanActionSheet`, `BlockDoneRow` in `screens/today/TodaySession.tsx`, `TodayScreen.tsx` ~l.869-1360, `prefs.planActionsDismissed`). Everything else in the 7 Dec design set is unbuilt except where noted.

---

## 0. Headline findings

1. **Today plan actions are partly built (Today only); the Library › Plan group (PHA §A) is absent.** The WIP is unreviewed and untested on device.
2. **Block review stage 1 is built** (`BlockReviewScreen.tsx`, `block-review.ts`, `block-review-service.ts`) as a facts recap with feel tap and next-block proposal. The new insight-first design (verdict, findings, evidence sheets, body map) is **entirely new**: no `reviewFindings`, `reviewVerdict`, `findingChange`, no body map, no evidence sheet.
3. **The scrubber contradicts a standing code decision.** `trend-chart.tsx` l.127 says "Design pass 6.3: tap only (no drag-to-scrub), so a scroll across the chart never selects or buzzes". PV §2 reverses it. Needs Ben's explicit yes, plus a gesture-conflict test with the scroll view.
4. **The body map needs a path-drawing route.** The app has Skia but not `react-native-svg` (read `package.json`). PV says add `react-native-svg`; Skia can draw the same SVG path strings, so no new native dependency is needed. Recommend Skia and skip the ADR for svg. The library licence (MIT) still needs a licences-screen line.
5. **Activity kinds: PV is internally inconsistent.** The icon set lists Gym, Run, Ride, Swim, Walk, Sport, Ski, Row. `ActivityKindSchema` (`packages/schemas/src/activity.ts` l.19) is `run | ride | swim | sport | other`. So **Walk, Ski and Row** all need adding (3, not the "2" in the brief), or Walk stays inside Sport. A schema enum change touches backup/restore compatibility and Apple Health mapping (`health.ts` already maps a Health "Walk").
6. **The calendar already exists** in Progress › Training (`buildCalendarMonthView`, `calendar-view.ts`; `TrainingTab.tsx` draws day text at 14 pt and labels at 10 pt, under the 16 pt floor). PV §6 moves the month to History and makes Training charts-only. That removes a built feature and needs Ben's OK.
7. **Several features need data that does not exist as a series** (section 9). Most is derivable from stored sets, but none is exposed.
8. **No design item forces invented data if the rules in PV are followed.** Risk points are the plan-met streak (needs past plan days), missed-planned marks (needs plan history) and the Training "plan 6" line (plan changes mid-range).

---

## 1. Today

### 1.1 "Block done" row above Up next
| | |
|---|---|
| Asked / spec | Ben, 7 Dec: Today summarises plan actions. PHA §B.3 row 1 `Block done` → `Start next block`. **Placement conflict:** PHA §B.2 puts all plan rows *below* Up next, above Recent. Ben's ask here says *above* Up next. Treat Ben's ask as the decision; PHA open question 3 already offered "one row above the card". |
| Code | **Built (WIP).** `BlockDoneRow` exists in `TodaySession.tsx` and is imported in `TodayScreen.tsx` l.34 (read). `planActionsView` emits `block_done` (read). Position on screen not verified. Existing Today already had a `Block done ›` entry (CHANGELOG 7 Dec, block review). Risk of two Block-done surfaces: not verified. |
| Data | `planTabView`/block state: have. |
| Rules | Rule 1 fine (local). Minimal copy: fine. Dismiss key for Block done is `block` (domain l.~95): a `✕` hides Block done permanently for that plan; the dock Start next block stays elsewhere. Acceptable but hiding the only prompt to start the next block is a small trap. Recommend no `✕` on this row. |
| Inconsistency | PHA says Block done opens `openNextBlock`; the WIP row targets `block_review` (read: `target: 'block_review'`, copy "Opens the block review"). CHANGELOG makes Apply in the review the Start-next-block path. Verb says "Start next block" but opens the review: mismatch of verb and destination. |
| Effort / risk | S. Low. |
| Additive? | Yes: a finished block is otherwise invisible on the home page. |
| Questions | Q1 below. |

### 1.2 Plan action rows and shared sheet (Today and Plan)
| | |
|---|---|
| Asked / spec | PHA §A (Plan group), §B (Today rows), §A.7.1 (one sheet template). |
| Code | **Today: partly built (WIP).** Domain `planActionsView` covers block_done, changes, muscles, deload, stalled; dismissal by key; `PlanActionSheet` on Today. **Plan: absent** (no `PlanActionsGroup`; grep found only Today files). **Absent from the domain:** `Catch up` and `Review now` rows (Plan-only, deliberately). Not built: `planMuscles.summary` used, `blockProgress.planSummary` (service derives stalled from `block.rows`, read). |
| Data | Changes count, muscle flags, block/deload, stalled names: all exist (read `plan-actions-service.ts`). Missed day name for `Catch up`: `weekBehind` exists; handing it to Library not built. `Review now` needs `weeklyReview.reviewNow()` (review-now.md, absent). |
| Rules | Rule 3: rows are pointers, nothing writes on tap: OK. Rule 9: stalled row ignores pain-held? Domain takes whatever `block.rows` marks stalled; PV says pain-held lifts never stall. Not verified that `block-lifts` excludes pain-held. Minimal copy: Plan rows' second lines ("4 sets a week planned · aim 6-10") are values, fine. "No cap" means up to 5 rows on Today plus behind row, which pushes Recent down; the dock keeps Start one tap. Deliberate, but the home page could get busy. |
| Inconsistencies | (a) PHA §A.3/A.7 say every row opens an existing **screen**, §A.7.1 says **sheet** and "Changes is a sheet now, not a screen"; the sheet table gives the Changes sheet `Review now`/`Close` buttons but §A.3 gives Changes row a plain `Open`. (b) §A.7: "No row writes anything on tap" vs sheet table with `Apply`/`Skip` primary on Behind and Rebalance sheets. (c) The WIP sheet's primary is the row verb (`Open`, `Rebalance`, `View`), matching neither table column. (d) PHA A.4: header card lines go neutral ("Muscles ›") while a row repeats them: an open question, still unanswered. (e) `Biceps low` wording: PHA recommends "4 sets a week planned · aim 6-10"; Today rows have no second line, so Today shows no number. |
| Effort / risk | M (Plan group + `Catch up` wiring + one sheet). Risk: six reads per page load on the plan, unmeasured (PHA §C). |
| Additive? | Mostly yes. Honest critique: five row types on the home page is the "busy" problem PHA itself names. The two with real decisions behind them are Changes and Muscles/Rebalance. `Stalled` and `Deload coming` are information, not actions, and duplicate Progress and the plan strip. |
| Questions | Q2, Q3. |

### 1.3 Deload suggestions
| | |
|---|---|
| Asked / spec | "Deload suggestions". PHA row 5 ("Week 6 is a deload") announces the **scheduled** deload only. PV finding rank 1 ("Deload signal": 2+ lifts stalled within 14 days → "Deload week first") is a **suggestion**. |
| Code | Scheduled deload: in the domain row (read). Stall-triggered offer: **exists as logic** (`STALL_RULES.deloadAfterStalls`/`deloadWindowDays` in `stall.ts`, ST3 offer in `review/weekly.ts` l.51, 694, read) but only inside the weekly review/offers; **not surfaced on Today or in a block review**. The deload chip exists (CHANGELOG 30 Nov). |
| Data | Have (stalls, deload weeks). |
| Rules | Rule 3: a coach-raised structural change must be an offer; Today may only point to an existing offer. ST3 says the offer appears "when Ben opens a review or asks"; a Today row nudging it is a change to ST3 and approved wording (CHANGELOG 2 Nov) needs Ben's yes. Rule 9: pain-held lifts must not count as stalled. |
| Effort | S for a Today row pointing at the existing offer. Risk low. |
| Additive? | Yes if it fires rarely (2+ stalls). The scheduled-deload row is merely nice. |
| Question | Q4. |

### 1.4 Notifications / highlights for suggested changes in the Today tab
| | |
|---|---|
| Spec | PHA §B only; there is **no separate notification design**. Rows with `✕`, in-app only (no push, ADR 0004). |
| Code | Same as 1.2. Not an OS notification, not a badge on the tab (tab-badge: absent, not specified). |
| Tension | A "highlight" beyond a row (tab badge, dot) would be new. Pointers are fine under rule 3; the `✕` dismiss-until-key-changes can silence a pain-related or stale item for weeks. |
| Rec | Rows only; no tab badge. |

---

## 2. Block review and weekly review (insight first), body map

| | |
|---|---|
| Asked / spec | PV §3: verdict, ≤3 findings (7-rank table), evidence sheets, next-block proposals, "All the numbers", body map with stepped colours, male/female figure by Profile gender; same structure for the weekly review. |
| Code | **Stage 1 built, new design absent.** `BlockReviewScreen.tsx` (213 lines) shows facts, feel, proposal. `block-review.ts` has `blockReviewFacts` with `muscles` (average per week only, `perWeek` = total ÷ weeks, l.212), lift `stalled`/`e1rmValues`, targets hit. Weekly review exists (`review/weekly.ts`, `reviews/weekly-review-service.ts`, 1,070 lines) with stalled lifts, group sets, lift trends and a stored verdict (`views.ts`). **Absent:** `reviewFindings`, `reviewVerdict`, `findingChange`, evidence sheet, body map, Front/Back, legend, any `react-native-svg`/body artwork. `GenderSchema` and `profile.gender` exist, optional (read `schemas/src/training-profile.ts` l.14, 176; edited in `TrainingDetailsScreen`). |
| Data lacking | (1) Per-week direct sets per muscle in a block (only the average today). (2) "Weeks below" count per muscle. (3) Weeks since last best: partially there (`block-lifts.ts` counts trained weeks with no gain, l.158). (4) Per-session top-set series for the sheet (sessions exist; series not exposed). (5) Missed planned sessions by weekday (needs plan history). (6) Stored proposals for review-linked changes with operation IDs. (7) Muscle-set change proposals ("+2 biceps sets") need a target exercise: is it a **small** change (sets on an existing exercise: default-apply with Undo per rule 3) or **structural** (new exercise: proposal)? PV treats all as proposals, which is safe but stricter than rule 3 needs. (8) Records list (see 5.4). All derivable from stored sets; none is invented. |
| Rules | Rule 3 OK (proposals, stale rejected, Undo). Rule 6: the "Strong block" lead word is a fixed rule over counts, fine; est. 1RM labelled; the coach verdict must not state a number not in the facts (stage 2). Rule 9: excluded sessions listed in PV; need to confirm code excludes them for per-muscle counts (not verified). Rule 10: findings and "deload first" use approved rules (ST1-ST3); "Muscle low in 2/3 of weeks", "Attendance pattern: 3 missed, 2/3 same weekday", ">=2.5% from 3 sessions" are **new thresholds not in the approved playbook** and need Ben's approval via `training-researcher` (CLAUDE.md: Ben is not a PT; one recommendation with evidence). Minimal copy: strongly followed; "Why?" holds rule text. Colour: PV reverses an earlier "never red" (change line for lifts) to use light red for "low" on the map and rows; the lift change column keeps "never red". Not a conflict but easy to mix up. The 15 pt numbers (Lifts list, chips) are Ben's stated exceptions to the 16 pt floor. |
| Inconsistency | PV §3 verdict lead words "Strong/Steady/Flat" vs the Stage 1 head `Block 1 · 6 weeks`. PV removes things Stage 1 shows (feel counts, Time vs plan, muscle bars): the built screen is partly replaced, so tests will churn. "Palette check ... not run". PV states the body-map hatch is gone, but earlier CHANGELOG/design used hatch; status without colour then relies on tap/sheet and words (PV addresses this). |
| Deps | Body map: Skia (present) or `react-native-svg` (new native module; ADR + pinned version + Ben's OK). Artwork derived from `react-native-body-highlighter` 3.2.0 (MIT): copying path data needs the licence line (PV notes). Female figure uses Profile gender, which is optional: unset uses male figure and never prompts (fine). |
| Effort / risk | L for the whole thing (findings engine M, evidence sheets M, body map M-L, numbers S-M). Real-device risk: Skia radial gradients on ~46 paths per figure and Front/Back swap performance (unmeasured). Free-provisioning: no entitlement impact. |
| Additive? | The verdict + max 3 findings + one change is the strongest part: it turns a data page into an action. The body map is the most "nice". It repeats what "Sets a week" shows, on a block page where most findings are lifts. Data is thin until per-week series exist. Gender-specific figure is cosmetic; keep but last. |
| Questions | Q5, Q6, Q7. |

### 2a. Weekly review
Same structure ("Next week", "Sets this week"). Code: weekly review exists with its own view; PV adds the findings layer. Extra tension: findings "Muscle low" in a week need two weeks running; a week in progress never qualifies (good). Weekly review "Review now" button (review-now.md) is separate and absent. Additive: moderate. Weekly review is mid-priority; the block review is the high-value one (once per 6 weeks), so insight-first matters less for the weekly one.

### 2b. Block review with and without AI (stage 2 coach text)
| | |
|---|---|
| Spec | PV §3 item 1: verdict slot filled by code (stage 1) or coach (stage 2), 80 chars, no numbers not in facts; findings and changes always from code. CHANGELOG: stage 2 "later, after the weekly coach route is proven on the phone". |
| Code | Stage 2 **absent**. `blockReview` has no coach route in the service (read `block-review-service.ts`, not exhaustively). Weekly review has a coach part with number checks (review-now.md §0, read). |
| Rules | Rule 1/5: no "AI/offline" badge, offline = plain facts: consistent. Rule 7: ChatGPT-plan route only. Rule 3: coach text may not apply changes. Reply-check reuse (CHANGELOG 24 Nov CC3) is available. |
| Rec | Ship code verdict only. Stage 2 deferred: one sentence of coach prose adds little over the code verdict; the cost is a second route to test. |
| Effort | M. Risk: route unproven on the phone. |

---

## 3. Progress

### 3.1 Lifts list (aligned columns)
| | |
|---|---|
| Spec | PV §1: fixed grid, no stalled marker on list rows, `BW`/`BW +10`/`BW -20` never "0 kg", 15 pt numbers (Ben's exception). |
| Code | Block list exists (`ThisBlockSection.tsx`, `BlockScreens.tsx`, `block-lifts.ts`). Not verified how rows are laid out or whether bodyweight shows "0 kg" today. Stalled lift `Stalled N weeks` copy exists. |
| Data | Bodyweight flag and added load on lift rows: "if missing" per PV; not verified. |
| Rules | 16 pt exception is Ben's; fine. Removing the stalled marker from the list hides a rule-2-adjacent signal; it stays in detail and review. |
| Effort | S. Low risk. **Additive:** fixes a real bug (0 kg), cheap. |

### 3.2 Chart ticks
PV §2: shared axis component, real date boundaries, y ticks. CHANGELOG 7 Dec already added fuller X-axis labels (built). `axis-measure.tsx`, `chart-layout.ts`, `trend-layout.ts` exist. Remaining: tick marks and gridlines (not verified). **S-M**, low risk. Additive but cosmetic.

### 3.3 Press-and-drag scrubber
| | |
|---|---|
| Code | **Absent, and explicitly rejected earlier** (`trend-chart.tsx` l.127: tap only; selection by `nearestPointIndex` on tap, read). |
| Spec | Horizontal drag scrubs, vertical drag scrolls, snaps, haptic per point, selection persists, VoiceOver adjustable. |
| Tension | Reverses a design decision made to avoid selection/buzz during page scroll. Gesture conflict with `ScrollView` is the top technical risk; the spec's "fail over when first movement is mostly vertical" is feasible with `react-native-gesture-handler` (not in `package.json` as far as I saw) or a `PanResponder`. If gesture-handler is not present, adding it is a native dependency (ADR + Ben). Not verified. |
| Effort / risk | M; medium-high on device (scroll feel, haptics, Skia redraw per frame). |
| Additive? | Mildly. Tap-to-select already exists and works with scroll; drag is "nice". Cut or defer. |

### 3.4 Training tab (weekly averages, metric chips, compare, plan/aim line)
| | |
|---|---|
| Code | `TrainingTab.tsx`, `training-period.ts` (`weekBars` with `aim`, sessions only), `training-view.ts` ("Weeks under the aim are greyed", l.43). **Absent:** metric chips (Sessions/Time/Sets), average headline over full weeks, Compare sheet, comparison line, "plan 6" vs "aim 5", range chips Week/Month/3M/6M/YTD/1Y (a `PeriodBar` exists; its ranges not verified). |
| Data | Weekly sessions: have. **Weekly minutes and sets series:** not exposed (per-session `durationMs` exists in `projection.ts`, unconfirmed durations possible: `durationConfirmed`; deriving minutes from `endedAt` can be wrong for forgotten Finish). Plan days a week history (plan 6 stepping mid-range): needs plan versions by date, not verified. First-workout date: derivable. Compare periods "has data" flags: derivable. |
| Rules | Rule 6: minutes only where durations are real; averages over full weeks only (design says so). "Time per session" arrow neutral. "plan 6" is a target: labelled. No streak/score: fine. |
| Inconsistency | PV §5 "Averages card: removed" duplicates were just reorganised in the 3 Nov/Redesign v3 work; headline "3.4 sessions a week" vs the current aim line. §5 says Week range plots 7 days and "this week's total" (not a mean), contrary to "never a total" in the same section (the doc notes the exception). |
| Effort / risk | M-L. Medium. |
| Additive? | Sessions-a-week average and compare-with-prior: useful. Time and Sets chips are low value (duration data unreliable; sets rewards junk volume). Recommend Sessions + Sets only, or Sessions only first. |

### 3.5 Month calendar with activity icons
| | |
|---|---|
| Code | Calendar **built in Progress › Training** (`calendar-view.ts`, `CalendarDayView.count/activities`; `TrainingTab.tsx`). No icons by kind, no week column, no streak, no missed marks. `HistoryScreen.tsx` has a month param and an `All | Workouts | Activities` segment (read l.231) but no Month mode. |
| Data | Day type per strength session: `sessionPlanDayName` exists in `training-period.ts` (read), derivation partial. Activity kind: schema lacks walk/ski/row (section 4). **Plan-met streak: absent.** Missed planned days and the week column for past weeks need the plan's days as they were then: plan documents are versioned, but a "plan days by weekday per past week" read was not found (`blockWeekSlots` is block-scoped). Month-range query: feed pages by week. |
| Rules | Rule 6: missed marks only with a plan; no plan = none (PV says so). **Streak:** the 7 Dec Today insights doc explicitly lists "streaks" under "Deliberately not included"; PV adds "Plan met N weeks running". Conflict between docs; and a streak invites skipping a deload or training sick. PV mitigates (text only, hidden below 2, no flame). Recommend cutting. "Missed" wording and the dashed circle are neutral, fine. |
| Inconsistency | PV moves month to History while `progress-goals`/Redesign v3 C3-C4 put it in Training (built). Week column counts strength only; imported runs show icons but don't count: a visible mismatch. Existing small text (14/10 pt) violates the floor; PV fixes it. |
| Effort / risk | L (icons + week column + streak + sheet + move). Medium. |
| Additive? | The icons and "done/plan" week column help. Streak and "Missed" marks: merely nice, plus data risk. |

### 3.6 Activity feed with filters
| | |
|---|---|
| Spec | PV §7: List becomes Feed; chips All/Workouts/Records/Reviews/Plan; card types record, review, plan change, block event. |
| Code | `history-feed.ts`: `FeedItem` is `workout | activity` only; `FEED_FILTERS` = All/Workouts/Activities (read). Records exist as `records.ts` (`recordsInWindow`, `exerciseRecords`, kind `new_best`), but PV's rule ("beats all earlier stored history; first session is not a record") not verified against it. Reviews are stored (weekly, block). Plan-change log exists behind `ChangesScreen`. **Absent:** record/review/plan_change/block_event items, new filters, stored block start/end/deload events as dated records. |
| Data | **Source of imported workouts:** present. `FeedItem.workout.source: 'manual'|'import'`; activity `source` and `fromHealth` name (read). Gap: FitNotes imports have no richer source label. PV says "no source word in the feed", detail shows source: consistent with rule 6 if the detail screen shows it. Per-day record computation on every page could be slow (PV flags: compute on read or store). |
| Rules | Rule 6: est. 1RM labelled "Est."; no score/badge art. Rule 3: Undo only in detail. Rule 10: all Your data. Filter chips at 15 pt are Ben's exception. "Plan" chip name vs coach "plan change cards": fine. |
| Inconsistency | Calendar and feed both live on History; `Feed | Month` segment plus five chips is dense on one screen. The existing select/delete mode must stay (PV says so). |
| Effort / risk | L. Medium (paging with computed records). |
| Additive? | A record card and plan-change card are fun and honest. Review and block cards duplicate Progress. The competitor evidence does not support a feed (no review theme cites it). **Mostly nice.** |

---

## 4. Own icon set (8 activity kinds)
| | |
|---|---|
| Spec | PV §6: Gym, Run, Ride, Ski, Swim, Walk, Row, Sport; own drawings, 24 pt grid; paths in the prototype (`#i-gym`..`#i-sport`). |
| Code | Absent. `ui/Icon.tsx` is SF Symbols (read via grep). Skia exists for drawing. |
| Data | **Kinds:** schema has 5, not 8. Walk, Ski, Row are new (see 0.5). Health import maps workout types to words (`health.ts`), not to kinds: mapping to the new kinds needs a decision. Backward compatibility: older backups stay valid (superset), but a backup made after the change fails to restore on an old build; bundle-ID/data format rule says don't rename, adding is OK; a migration is likely **not** needed (JSON enum) but a schema version bump may be (not verified). |
| Rules | None conflicting. Design-system: "no new tokens" holds; but own artwork needs the designer's sign-off and no copying of other apps (PV says original). |
| Effort / risk | M (8 icons as Skia paths + legend + kind pickers + Health mapping). Low device risk. |
| Additive? | Moderately: identifies the workout kind at a glance. Gym vs Run vs Ride is the useful distinction; Ski and Row are rare for Ben (unknown). Recommend only adding kinds Ben actually logs; others fall to Sport. |
| Question | Q8. |

---

## 5. Plan builder one-page v2 and running-plan answer rows

| | |
|---|---|
| Spec | PB (v2, revisions 2 and 3): five answer rows (Goal, Days, Length, Block, Preferences, + Lifts), sheets, flat week list as Library, tick/cross lines per proposed change, `Apply to` row, one filled button; running plan carries same answers. |
| Code | **Absent.** The D7 three-page builder is current (`PlanSetupScreen`, `services/plan-builder-service.ts`, `plan-builder-view.ts`, `plan-muscles-service.ts`; read the listing only, not the screens). Slice S1 (one muscle count) is not done: the builder prints half-credit `Sets per week` while Library uses direct sets (PB §3.5, not re-verified in code). |
| Data | All needed exists except: `PlanEditView.items` lacks `dayIndex`/`kind` (additive change in service); `slotRows` private in `plan-muscles-service.ts` (move to domain); build latency unmeasured. |
| Rules | Rule 3/5: Apply and Undo explicit, stale rejected. **Tension:** change lines default to *accepted*; one tap on `Apply changes` applies everything Ben has not read. Rule 3 wants proposals not applied until accepted: the explicit Apply satisfies it, but defaulting to accepted is a choice. Rule 2: done days locked, `next week` tags. Rule 1: offline works. Rule 10: n/a. Minimal copy: well observed. |
| Inconsistencies in PB | Acceptance check 2 still refers to a bottom line "N days · ~M min" that §0 removes; check numbering is out of order (16-18 before 13); §2.1 still describes a muscles *sheet* while §0 says it opens the existing page; Library's real `DayRow` has rings/weekday/`NEXT` while the builder uses session numbers (compare view proposes changing Library, not decided); title `Edit plan` vs the sheet's `Change plan`; §2.0 v1 text kept in the file as "superseded". Prototype vs spec: v2 prototype was not rendered or checked by me. |
| Dependencies | None new. No library, no native. Coach row reuses the existing coach sheet. In-page coach patch tool deferred (needs a restricted tool: ADR). |
| Effort / risk | L (S1 S, S2 M, S3 M, S4 S, S5 S). **Top risk:** live `session.build` latency per tap (was ~20 s on `open` before a perf fix); unmeasured on Ben's phone. Test churn (D7 tests, scripts). Draft saves per sheet `Done` may write many plan versions. |
| Additive? | Yes in principle (see the week change as you change answers; fixes the two-muscle-count mismatch). The most expensive item here by a distance, and Ben already rejected the first drawing. Do S1 (one muscle count) now; time-box a latency measurement before committing to S2. |
| Question | Q9. |

### 5a. Running-plan answer rows
Revision 3: Edit plan carries every answer row (incl. Length, which Ben said was missing). Not built. Coverage table in PB §0.4 maps every `PlanSetupScreen` question: complete on paper, prototype sheets simplified (Specific priorities add, weekday pickers, Not preferred add, lift balance, add-a-lift are specified but not drawn). **Risk:** sheets that hide options vs a flat page; check each option survives.

---

## 6. Competitor proposals P1-P10 (status from code greps, where I could)

| # | Proposal | State (verified?) | Additive? | Notes |
|---|---|---|---|---|
| P1 | Update-survival gate | Backup status UI exists (`backup/status.ts`, `DataBackupScreen.tsx`, `system-status.ts` mention last backup: read grep). Install-over-old-build gate: not verified. | **Yes, highest.** Milestone says backup before real workouts. | Process, not code. S. |
| P2 | Rest-timer robustness tests | Designed/built; device-unproven (Pass 6 §6.4). Probe and Live Activity code exists. | Yes. | S tests; fixes unknown. |
| P3 | Hold-progression switch; typed weight never overwritten | Typed weight kept as typed is a rule (28 Oct). Summary Per-row Undo `hold` exists (CHANGELOG 22 Nov). A per-exercise switch: not found. | Yes, small. | Rule 3 fits. S. |
| P4 | Failure-test pack additions | Process. | Yes. | S. |
| P5 | Add any exercise fast, incl. mid-workout and by coach | "Add exercise" in workout menu and Suggested built (CHANGELOG 30 Nov). | Largely done. Verify, no build. | |
| P6 | Timed sets carrying load | Not verified (grep found timed logic in session code, not weighted-timed). | Maybe. | Ask Ben if he does weighted carries/planks. |
| P7 | Pain flag → coach offers substitute | Not verified; `coach/structural.ts` and pain code exist. | Yes, if absent. | Rule 9: proposal, no diagnosis. Check first. |
| P8 | Tap-count budget | No written budget found. | Yes, cheap guard against the exact clutter this stretch adds (five Today rows). | S. |
| P9 | CSV export | Import has CSV; no export CSV found. Designed (`data-import-export.md`). | Low evidence ("no user asks"). | Rule 10: Your data only. |
| P10 | Home Screen widget | Absent (widget only for Live Activity). | Low (3 reviews). Free-provisioning risk. | Defer; needs ADR and device test. |

Competitor evidence supports: reliability, data safety, rest timer, no regressions, simple logging. It does **not** support any item in sections 2-4 (review verdicts, body map, scrubber, calendar icons, feed). The feature set Ben asked for is driven by his taste, not by reviewer demand. That is allowed, but the cost-benefit ranks below P1-P4/P8. Pass 6 itself says GymSmarter status was read from docs, not code.

---

## 7. Cross-cutting conflicts

- **Rule 3 (automatic vs proposal).** All review changes are proposals: stricter than needed for small adjustments. Fine. Builder's default-accepted lines: flagged. Today rows: pointers only: fine.
- **Rule 9.** Stall/gain rules exclude pain-held sessions per PV; verify in code before the findings engine reuses `block-lifts`.
- **Rule 10.** Findings and thresholds are coaching knowledge (needs approval); gender, history, flags are Your data. Don't store review verdicts in coach memory.
- **Minimal copy.** PHA and PV obey; the Plan "second lines" and Today's rows with `✕` add UI. Evidence-sheet "Why?" is a good pattern.
- **16 pt floor.** Exceptions requested: 15 pt Lifts numbers, 15 pt feed chips, 13 pt section labels, 13 pt week labels in `WeekStrip` (12 pt in code; PB says raise). Existing calendar text 14/10 pt. Track in one list in the design system.
- **No-AI fallback.** Reviews, findings, rows all work offline. Good. `Review now` hidden offline: fine.
- **Brief.** Not compared against `training-app-build-brief.md` (not read). CLAUDE.md-vs-brief conflicts not assessed.
- **Docs disagree on streaks** (insights doc excludes, PV adds), **Month location**, **Block done destination**, **Today row placement**, **sheet vs screen** (all above).
- **Prototypes.** None rendered or checked by the authors ("no shell"); palette validator not run. Treat all spacing and colour claims as unreviewed.

---

## 8. Recommended build order

1. **P1, P2, P8 (process and tests, S).** Protect the real-workout milestone.
2. **Finish and review the Today plan-actions WIP** (it is paused and untested): decide Block done placement/verb, drop `✕` on Block done, device check. S-M.
3. **Plan builder S1: one muscle count** (S), plus latency measurement for S2.
4. **Lifts list fix (0 kg, aligned columns) and chart ticks** (S).
5. **Block review findings engine** (pure domain: `reviewFindings`, `reviewVerdict`, `findingChange`; code verdict only), the findings card, the "All the numbers" fold. Needs per-week muscle series. M-L. Body map last.
6. **Training tab: Sessions chip, average headline, compare.** M.
7. **Activity kinds + icons, then month in History.** M-L.
8. **Plan builder S2-S5.** L, after the latency result.
9. **Feed** only records + plan changes first.

## 9. Cut or defer

| Item | Why |
|---|---|
| Press-and-drag scrubber | Reverses a deliberate decision; scroll conflict; tap select works. |
| Plan-met streak | Conflicts with the insights doc's "no streaks", invites gaming; thin value. |
| Body map (and gender figure) | Highest cost, repeats the table; needs per-week data; do after findings. |
| Time and Sets metric chips | Unreliable durations; sets reward junk volume. Keep Sessions. |
| Block review stage 2 coach verdict | Little gain over the code verdict; route unproven. |
| Feed review/block cards, Reviews filter | Duplicate Progress; no competitor demand. |
| Ski, Row (and maybe Walk) kinds | Add only if Ben logs them. |
| Library Plan actions group `Deload coming`, `Stalled` rows | Information, not action. |
| P9 CSV, P10 widget | Low evidence. |
| In-page builder coach patch | Separate decision, new tool. |

## 10. Data the build lacks

1. Per-week direct sets per muscle inside a block, and weeks-below counts.
2. Weekly Time and Sets series for Training; reliable durations (`durationConfirmed`).
3. Plan days by weekday for past weeks (missed marks, week column denominator, "plan 6" stepping, attendance by weekday).
4. Plan-met streak.
5. Activity kinds Walk, Ski, Row; Health-type to kind mapping.
6. Stored dated records for block start/end/deload and for plan-change applied/undone (feed).
7. A trusted record list (verify `records.ts` matches the PV rule; first session not a record).
8. Per-session top-set series for evidence sheets; weeks since last best as a number.
9. Stored proposals for review-linked changes with operation IDs.
10. Bodyweight flag and added load on lift rows (check).
11. Missed day name handed to Library; `blockProgress.planSummary` structured.
12. Profile gender is optional and may be unset (body map defaults to male figure).

## 11. Top 5 risks

1. **Builder latency** (`session.build` per tap, unmeasured on device) could make the one-page builder unusable; the design assumes <=400 ms.
2. **Scrubber vs scroll gesture** on a real phone, and Skia redraw per frame, reversing an earlier decision.
3. **Unreviewed WIP on Today** (home page): five rows, dismiss keys that can silence real prompts, never run on device; plus churn against built tests.
4. **Invented-data pressure** where history is missing: missed days, streak and "plan 6" need past plan versions; findings need per-week series. Any shortcut breaks rule 6.
5. **Scope and thresholds without approval:** new finding thresholds (2/3 of weeks, 3 missed Fridays, 2.5%) are training rules Ben has not approved; plus schema enum change and Skia body-map performance. Overall volume of design (about 5,000 lines of spec) vs one developer and no device checks.

## 12. Open questions for Ben (each with one recommendation)

| # | Question | Recommendation |
|---|---|---|
| Q1 | Block done row: above or below Up next, and should it open the review or start the next block? | Above Up next, one row, opens the review; no `✕`. |
| Q2 | Today plan rows: keep all five types? | Keep Block done, Changes, Muscles; drop Stalled and Deload-coming from Today (keep them on Plan). |
| Q3 | Header card lines neutral when a row repeats them (PHA Q2)? | Yes. |
| Q4 | May Today point to the stall-triggered deload offer (changes ST3 timing)? | Yes, as a row only when 2+ lifts stalled, opening the existing offer. |
| Q5 | Approve finding thresholds (muscle low 2/3 of weeks, attendance 3 missed same weekday, best gain >=2.5%)? | Send to `training-researcher` first; ship only stall, low muscle and record at first. |
| Q6 | Body map: build with Skia, no `react-native-svg`? | Yes, Skia; build after findings; female figure last. |
| Q7 | Should "+2 biceps sets" be a default small change with Undo (rule 3) or always a proposal? | Always a proposal here (it names which exercise). |
| Q8 | Which activity kinds does Ben actually log? | Add Walk only if logged; Ski and Row later. |
| Q9 | Builder: accept changes default-on, or default-off? | Default-off for lines that touch the current week. |
| Q10 | Reverse the "tap only" chart decision for a drag scrubber? | No; keep tap. |
| Q11 | Keep the calendar in Progress › Training, or move to History? | Keep it in Training; add icons there; defer the move. |
| Q12 | Plan-met streak? | Cut. |
| Q13 | Training chips: Sessions only first? | Yes, plus Compare; Time and Sets later. |

What I did not verify: screens' actual layouts (Lifts list, Today position of rows), `records.ts` rules, pain-hold exclusion in block lifts, whether `react-native-gesture-handler` is installed, the brief, the prototypes, and anything on a device.

---

## 13. Added item: import and export of the plan and of progress, to and from Claude or ChatGPT

**Asked (Ben, 7 Dec):** plan and progress, separately; copy a summary out, discuss it in another app, paste a revised plan back. No design doc exists yet. Everything below is from reading file names, greps and ADR titles; I did not open the backup, import or AI-import code in depth. Treat "exists" claims as unverified detail.

### 13.1 What exists today
| Piece | State |
|---|---|
| Full backup and restore | Built: `apps/mobile/src/backup/` (`backup-service`, `restore-service`, `manifest`, `data-domain-service`), `packages/persistence/src/backup`, ADR 0005, 0009. Whole-app, device-bound, not a readable or editable format. |
| Data domains (Your data vs Coaching knowledge) | Built: `packages/persistence/src/data-domains.ts`, `data-domain-view.ts` (rule 10 separation exists in backup/export/delete). |
| FitNotes import preview and commit | Built (ADR 0016, `apps/mobile/src/import/`). Reads a FitNotes file; not a plan format. |
| AI import | Built (ADR 0026, `docs/design/ai-import-build-plan.md`; `note-service.ts` for pasted Notes). Pasted past workouts are parsed and reviewed; this is the closest existing "paste text back" path and snaps typed loads to the gym's nearest load (CHANGELOG 24 Nov). Whether it can import a *plan* (templates) rather than past workouts: not verified. |
| CSV export | Designed only (`docs/design/data-import-export.md`, P9). Not found in code. |
| Share / copy | Only `Share.share({ message })` for diagnostic reports (`AppStatusScreen`, probe screens, import problem lines). No clipboard module found, no share of plan or progress. |
| Coach context builder | `packages/coach` / `coach-service.ts` already assembles a plan and history text for the coach (including gender, l.1651). It is the nearest existing "summary for an LLM" and applies rule 10 filtering; reusing it as the export text is attractive but unverified. |
| Plan proposals with before/after, Apply, Undo, stale rejection | Built for coach plan cards (`PlanChangeCard.tsx`, `propose_plan` in `coach/plan.ts`), `planBuilder.applyEdit`/`undoEdit`, versioned writes with op IDs. This is the path an imported plan must use. |
| Schemas | Plan documents and workout templates are typed in `@fizz/schemas`; no public, versioned "interchange" schema exists. |

### 13.2 Formats
Two outputs, one per purpose; do not merge them.
1. **Readable summary (Markdown/plain text), people and LLMs.** Plan: goal, days, each day's exercises with sets x reps and load convention and unit, deload weeks, gym name. Progress: per main lift top set and est. 1RM (labelled est.), sessions per week, sets per muscle per week against range, block outcomes. Every number is an actual or a labelled target. Header says what it is, its date and app version. No instructions to the other model are needed beyond a neutral header; Ben types his own question.
2. **Round-trip JSON, plan only, explicit and versioned.** `{ format: 'gymsmarter.plan', version: 1, exportedAt, unit, loadConventions, days: [{ name, exercises: [{ exerciseId or name, sets, reps/range, load?, loadConvention, rest?, notes? }] }], blockWeeks, deloadWeeks }`. Exercises referenced by catalogue ID where known, with the name as a fallback. Validated by a Zod schema in `packages/schemas` (new, additive). **Progress is export-only** (summary + optional read-only JSON): importing progress would rewrite history, which is FitNotes-import territory and rule 2 territory. Recommend no progress import.

A prompt block ("here is my plan; return the same JSON with changes") can be placed above the JSON so the round trip works with any chat; it is copy, not a coach feature.

### 13.3 Rules touched
| Rule | Effect |
|---|---|
| 8 Imported text is data | Pasted text is parsed by a strict schema, never executed or passed to the coach as instructions. Free-text fields (notes, exercise names) are shown as data and length-limited. If the app later hands the pasted block to the coach for repair, it goes in as quoted data, as AI import already does. |
| 2 and 5 Proposals, versions | An imported plan **never applies directly.** It arrives as a previewed proposal with before/after against the current plan, scope (this week onwards / from week N / only week N, as the builder offers), Apply and Undo; it records the plan version it was exported from (`basedOn`), and if the live plan has moved on, Apply is refused as stale ("Out of date. Refresh."). Op IDs from the paste so a double paste replays. Done days and completed sets are untouchable (rule 2). |
| 10 Your data vs coaching knowledge | Export contains the plan and progress only. No playbook rules, evidence, catalogue text, or memories. No unrelated personal memories (injuries, notes, goals text) unless added by Ben. |
| 9 Pain | Pain flags and holds are **off by default**; an opt-in tick adds "pain flags" as a plain line. On import, an exercise held for pain is still held; a pasted plan cannot clear a hold or add a held exercise silently (it is flagged in the preview). |
| 7 No credentials | Export never contains tokens, account IDs, device identifiers or the ChatGPT sign-in state. Static check: the exporter reads only plan and progress views. The owner ID is omitted (stable ID is a re-identifier; not needed). |
| 4 Loads | On import, every load is re-snapped to the *selected* gym's real equipment (plates, rack, stack, min/max), never past a machine max. A weight Ben typed in the pasted text is kept as typed and the gym learns it (28 Oct), except above a max. The preview shows `120 kg -> 120 kg` or `32 -> 32.5` per row so a change from the paste is visible. Load convention (total barbell, per-dumbbell, stack, assisted) and unit must be explicit in the JSON; a missing convention rejects the row, it is not guessed. |
| 6 No invented data | Missing fields stay missing. Est. loads in the summary say `est.`. |
| 1 | Works offline (copy and paste are local); no AI needed on the phone. |
| Minimal copy | One row each: "Copy plan", "Copy progress", "Paste plan". Detail behind "Why?". |

### 13.4 Privacy
- Data leaves the phone only when Ben taps Copy or Share and pastes it into another app; nothing is sent by GymSmarter, no network call, no background upload. The preview before copying (what is included: plan, progress, date range) is shown once as a sheet, with the pain-flags tick unchecked.
- Once pasted into Claude or ChatGPT it is under that service's terms. Say that in the share sheet in six words at most ("Leaves GymSmarter when you paste it"), not a paragraph.
- Clipboard contents are readable by other apps on iOS 16+ (paste prompt appears); prefer the share sheet or a one-tap Copy, and clear nothing automatically. Do not write exports to files in shared storage. If a file export is added later, it goes through the share sheet only.
- Name of gym, bodyweight and dates are personal; default off for bodyweight, birth year, height and gender (not needed for a plan).

### 13.5 Effort and risk
| Piece | Effort | Notes |
|---|---|---|
| Plan summary (Markdown) + progress summary | S-M | Pure domain functions over existing plan and progress views; unit-tested; one screen entry (Profile › Data or Library › Plan `⋯`). |
| Plan JSON schema + export | S | Additive schema, version field from day one. |
| Paste plan: parse, validate, preview as proposal | M-L | Reuse the plan-edit preview/apply/undo path (`applyEdit`), the gym snapping used by AI import, stale check. Hardest part: mapping names to catalogue exercises and showing a readable diff. |
| Clipboard/share | S | `Share.share` exists; clipboard module not in the app: adding `expo-clipboard` is a native module needing an ADR and Ben's OK (Expo SDK 57 pin). The paste field can be a plain multiline text input with the system paste action instead, so no new library is needed. |
| Risks | | LLMs alter JSON (wrong keys, invented exercises, loads above max): strict validation with row-level rejection and a readable error list; never auto-correct silently. Prompt-injection text inside a pasted block (rule 8): treated as data. A pasted plan that silently drops a lift or cuts sets: the before/after must show removals loudly. Format drift between versions: version field, refuse unknown versions. Real-device: paste prompt and keyboard behaviour, not verified. |

### 13.6 Additive or nice?
**Plan export/paste back: additive** for Ben, who plans by conversation and already pastes Notes workouts into AI import; it is the only item in this review that serves his stated way of working, and it reuses built machinery (proposals, snapping, AI import). **Progress summary export: additive and cheap** (one text, no round trip). **Progress import: not recommended.** Competitor evidence: Strong/Liftin praise data control and export (Pass 6 P9), nothing about LLM round-tripping; that is Ben-specific, so the evidence is thin but the cost is modest.

### 13.7 Recommendation
Build in this order, after P1 (backup safety): (1) progress summary and plan summary, copy via share sheet, pain flags off by default; (2) plan JSON export with versioned schema; (3) paste-back as a previewed proposal through the existing builder edit path, snapped to the selected gym, stale-rejected, with Undo. No progress import; no coach-hosted "send to ChatGPT" integration (rule 7, and ChatGPT-plan route is for the coach only). Put it ahead of the body map, scrubber, feed and streak in the build order.

### 13.8 Questions for Ben
| # | Question | Recommendation |
|---|---|---|
| Q14 | Is progress export read-only (summary text), with no progress import? | Yes. |
| Q15 | Include the current gym name and equipment limits in the plan export so the other model can respect them? | Yes, as plain text (min/max, rack steps), no address or GPS. |
| Q16 | Are pain flags ever included? | Only if ticked per export, default off. |
| Q17 | Should a pasted plan replace the plan (new version, Undo) or only edit it (changes against the running plan)? | Edit: show changes against the running plan; a whole new plan goes through the builder's new-plan path. |
| Q18 | Where does it live? | Library › Plan `⋯` for the plan, Progress for the summary; one "Data" row in Profile points to both. |
| Q19 | Is adding a clipboard library acceptable, or use the share sheet and a paste field? | Share sheet and a paste field; no new library. |

Data this item lacks: a public plan interchange schema and version; a name-to-catalogue-ID matcher for pasted exercise names (AI import may already have one, not verified); a plan version stamp (`basedOn`) exposed to the export (plan versions exist, per `expectedVersion` in the builder). Top risks added: malformed or hostile pasted text (rules 8, 4); stale or partial application (rules 2, 5); accidental over-sharing of personal data (rules 9, 10, 7).
