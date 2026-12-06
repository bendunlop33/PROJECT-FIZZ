# Options for Today, Plan builder and Plan home (7 Dec 2026)

Status: **Options for Ben to choose from. Nothing built, nothing committed.** Three clickable pages, each opening on **Current** so Ben compares forwards:

- [prototypes/options-today-7dec.html](prototypes/options-today-7dec.html)
- [prototypes/options-plan-builder-7dec.html](prototypes/options-plan-builder-7dec.html)
- [prototypes/options-plan-home-7dec.html](prototypes/options-plan-home-7dec.html)

Replaces the proposals in [insights-and-plan-visuals.md](insights-and-plan-visuals.md) (7 Dec), which Ben questioned: "How does this compare with decisions we've previously made, e.g. the home I don't like, and changes decisions we already made on design." and "doesn't seem that different to what we currently have in library".

## 0. What was wrong with the 7 Dec mockups

- I drew new screens without first reproducing the current ones, so Ben could not see what changed or why. This file fixes that: every page has a **Current** frame built from the code (`TodayScreen.tsx`, `today/TodaySession.tsx`, `library/YourPlanBlock.tsx`, `PlanTab.tsx`, `plan/PlanSetupScreen.tsx`) and the copy constants it uses.
- The 7 Dec Plan home was the current page re-skinned (same header card, same list, same day sheet), so it was not a real alternative. The options below change the idea, not the paint.
- The 7 Dec Today added a progress arc (against design-system principle 5, no rings) and a muscles strip. Both are dropped from every option here. The muscles strip is not proposed again; Plan › Muscles stays the one place for it.
- I overstated one thing: the 7 Dec doc said the `92% sets` stat was removed from Library › Plan. The code still shows it: `metaOf()` in `packages/domain/src/progress/plan-tab.ts` returns `2 of 4 days · 92% sets` once sets are done. Current frames show it.

## 1. Rules every option obeys

No readiness, recovery, sleep or `% ready` score (rule 6). `~` and `est.` on every estimate. Minimal copy; explanations behind `Why?` or `ⓘ`. Offline and AI-off are said in one word and never block Start, logging or Apply (rule 1). Targets say target, actuals say done. Targets of 44 pt or more, 16 pt text or more (the tracked-caps 13 pt section label is the design system's one exemption). Status is never colour alone (icon, shape or word as well). Both themes (Direction D tokens, dark default; D's light values are unreviewed, see the 7 Dec caveat). Coach changes the user did not ask for stay offers with Apply/Skip (rule 3); nothing here applies a plan change without a tap and an Undo.

**One honest flag about "Current":** the Today card and week tiles use 11 to 15 pt text (`TILE_LAYOUT`: letter 11, date 15; `CARD_TEXT`: rows 15, notes and links 14). `SmallLink` is annotated "(Ben, 27 Oct) 14 pt". That is below design-system §3's 16 pt floor, so Option A's text-size change is a change to a decision Ben made, not a bug fix. It is listed under decisions to look at first.

## 2. Decisions that matter (names used below)

| Tag | Decision | Where |
|---|---|---|
| D-tiles | Redesign v3 A+B: week tiles (option B), workout card (option C), pinned dock `Start Plan Workout` / `Start Empty Workout`, `Push ⌄` day sheet. Ben, 27 Oct | CHANGELOG 2026-10-27 |
| D-recent | Today › Recent (last three), one History screen. Ben, 26 Oct | CHANGELOG 2026-10-26 |
| D-lean | Start just starts; lean Today; coach offers (D1 to D9). Ben, 22 to 23 Oct | CHANGELOG 2026-10-23 |
| D-behind | `N days behind · Adjust today?` above the card, ✕ hides it for the day (MS1 to MS9). Ben, 8 Nov | CHANGELOG 2026-11-08 |
| D-upnext | Up next = least recently trained type of the days left; most rested type first after missed days. Ben, 31 Oct and 21 Nov | CHANGELOG 2026-10-31, 2026-11-21 |
| D-deload | `Deload` chip on Today's card, workout top bar, Your workout. Ben asked 30 Nov | CHANGELOG 2026-11-30 |
| D-d7 | Plan builder D7: ✦ answers start selected, `Build plan` at any step, flow Check lifts → Gym goals → Your week → Your plan, Any preferences optional. Ben, 22 to 23 Oct | plan-builder.md top revision |
| D-editplan | Editing a running plan: Changes card with `✓ Accept` / `✕ Reject`, `Apply to` (This week onwards, From week N, Only week N), one versioned write, Undo. Ben, 26 Oct | plan-builder.md; CHANGELOG 2026-10-26 |
| D-oneplan | One plan screen, one plan time, week strip in the header. Ben, 2 Nov | CHANGELOG 2026-11-02 |
| D-planv2 | Library › Plan v2: header card, one list of days, swipes `Do today` / `Move`, `Edit plan` visible, opens on Plan. Ben, 27 Oct | plan-tab-v2.md |
| D-daysheet | Day sheet: Start, Do today instead, Move to…, Skip this week, Edit. Ben, 29 Oct. Edit opens the standard editor with `This week only | Every week`. Ben, 3 Dec | day-sheet.md; CHANGELOG 2026-12-03 |
| D-norings | Principle 5: no progress rings or animated dashboards | design-system.md §1 |
| D-muscles | One muscle count; Plan › Muscles; the plan line `Muscles · Biceps low ›`. Ben, 1 Nov | CHANGELOG 2026-11-01 |
| D-block | Block progress line `5 lifts up · 1 stalled ›`. Ben, 31 Oct | block-progress.md |

---

## 3. Screen 1: Today (home)

**What Ben has now (reproduced in the page).** Header: day name, date, ✦ and mic buttons. `THIS WEEK` with `Plan week 5 of 6 ›` and seven tiles (64 pt tall). If behind, one 14 pt line `1 day behind · Adjust today? ✕`. `UP NEXT` card: `Upper B ⌄`, `Edit`, `Deload` chip in a deload week, rows `Main lift`, `Exercises`, `Est. time`, `Gym ⌄`, `Show exercises`, `✦ 1 change`. `RECENT` (three rows). Pinned dock: `Start Plan Workout`, `Start Empty Workout`. No plan: `No plan` and `Set up a plan ›`, with an Up next row.

**What the code says is wrong or weak (real, not invented):**
1. The Start button does not name the day. The day is named only in the card title, which is also how Ben changes it (title ⌄ → sheet → row, or tile → sheet → `Do today instead`).
2. Text under 16 pt (see §1).
3. `1 day behind` says how many, not which day, and is quiet grey 14 pt text.
4. No `Offline` / `AI off` word on Today itself; the ✦ and mic grey out, and `Not reviewed · Offline` lives inside `Why?`.
5. The week and the card describe the same thing twice (tile ring and card title) and connect only by the ring.

### 3.1 Comparison

| | **Current** | **A. Fix what is there** | **B. The week is the picker** | **C. One recommendation** |
|---|---|---|---|---|
| Idea | Week tiles, then one card for the day the app picked | Same screen, five small corrections | The week's plan days are one list; tapping a row selects it and it opens into the card | One recommended session with Start, two alternatives, the week as one line |
| Ben sees first | Seven tiles, then the card | Same as now, plus an `Offline` / `AI off` word and a bigger tile row | `Week 5 of 6 · 2 of 4 done`, then four day rows with Up next opened | `UP NEXT  Upper B`, `~55 min`, one fact line, Start |
| What changes vs current | n/a | Start names the day; text 16 pt; `~` on minutes; status chip; behind row gets an icon and names the missed day | Tiles, `Push ⌄` sheet and card merge; behind attaches to the missed row; Recent becomes `History ›`; deload note sits on the week line | Tiles move behind one row; alternatives are chips; behind and coach offers sit inside the card; Recent becomes `History ›` |
| Why | `Start Plan Workout` hides which day; sub-16 pt text; behind is easy to miss | Cheapest cure for "Up next picked the wrong day" is to show the day at the Start button | Changing the day is the most common correction Ben has needed (21 Nov report); one tap beats two. Also removes the tile/card duplicate | Today's real question is "do what it suggests, or something else?". Make that one decision, not a dashboard |
| Decisions overridden | None of Ben's layout decisions. Overrides the 27 Oct 14/15 pt text sizes (D-tiles) | | D-tiles (tiles and card), D-recent, `Push ⌄` sheet (29 Oct) and D-behind's placement (words and rules kept) | D-tiles (tiles off home), D-recent, D-lean's card contents (exercises list folded) |
| Stays | | D-tiles, D-recent, D-behind, D-deload, D-upnext | D-upnext, D-lean (Start just starts), D-behind rules, D-deload meaning, Moved by you | D-upnext, D-lean, D-behind rules (Usual / Longer), D-deload meaning, nudge Apply/Skip |
| Rules touched | | Rule 1 (honest status chip) | Rule 3 (selecting a day writes nothing; behind offer keeps Apply/Undo) | Rule 3 (coach and behind offers stay offers); rule 6 (fact line is a date, not a score) |
| Size / risk | | **S**, low | **M** to **L**, medium (selection logic `followUpNext`, `movedOffToday` is reused, not rewritten; test churn on `TodayScreen`) | **M**, medium (new `todayHero` view; the week sheet reuses `DaySheetFlow`) |
| Given up | | Nothing; it does not try to reduce the screen | Rest days and the seven-day rhythm at a glance; Recent list; per-day dots. Ben approved the tiles | Week glance on home (one tap away); exercises on home; Recent list |

### 3.2 What already exists, what is new

| Need | Exists | New |
|---|---|---|
| Day name, minutes, count, gym | `services.todaySession.card()` → `TodayCardView` (`title`, `time`, `minutes`, `exerciseCount`, `list`, `why`, `coachChanges`, `deload`) | none |
| Week rows | `services.todaySession.planWeek(session, key)` and `weekPickRows` (used today for the `Push ⌄` sheet); `buildWeekTiles`, `weekPlanDays`, `daySheetOf` | B: a `todayWeekList` view that joins `weekPlanDays` with `doneCardRows`-style done lines. Pure formatting, no new rule |
| Behind | `weekBehind`, `behindRowView`, `behindChoicesView` (Usual / Longer), `BEHIND_COPY`; the missed tile's label already carries its day name (`Pull A, missed`) | A, B and C name the missed day from the tile, not from `session.behind.builtIn` (that is the day the built-in offer builds; not verified to be the same) |
| Selection without writing | `todayCardReducer`, `pickDay`, `movedLine` (`Chest moves to next session`) | none |
| Fact line (C) | `todayWhy`, `planDaysTypeLastTrained` (D-upnext) | one composed line, `Upper last trained Mon 7 Dec` (a date, no score) |
| Offline / AI-off word | `reach` from `services.builderCoach.status()`; `install` status | a header chip view |
| Start naming | `view.title` | button label `Start <title>` |

### 3.3 What changes and why, per option

**A. Fix what is there**
- Dock primary reads `Start Upper B`. Solves: the wrong-day worry (21 Nov); the commit point names the day.
- Tiles 72 pt tall, weekday letters and dates 16 pt; card rows and links 16 pt. Solves: 16 pt floor. **Overrides Ben's 27 Oct 14/15 pt card text.**
- `~55 min` on `Est. time` (an estimate, `~`).
- Header chip `Offline` or `AI off`; Start unaffected. Solves rule 1 on the first screen.
- Behind row gets a warning triangle and names the day (`1 day behind · Lower B missed · Adjust today?`); that day's tile gets a triangle too; Adjust still opens the Usual / Longer sheet. Solves: status was text only and said how many days, not which.

**B. The week is the picker**
- Four plan-day rows replace tiles and the title ⌄ sheet. One tap selects; the selected row opens into the card (main lift target, `~55 min`, gym, Show exercises, Edit). Solves: two-tap day change, duplicate tile/card.
- `Adjust today?` sits on the missed row (`Lower B · Missed`). Solves: behind said how many but not which.
- Week line `Week 5 of 6 · 2 of 4 done ›` (opens Library › Plan); in week 6 it reads `Week 6 of 6 · Deload` with `Lighter, fewer sets`. Solves: deload awareness on the first screen.
- Activities (runs) become rows; rest days vanish. Recent becomes `History ›`.
- Start names the day (as A).

**C. One recommendation**
- Hero: `UP NEXT`, title, `~55 min · 5 exercises`, `Upper last trained Mon 7 Dec · Why?`, Start. Solves: the screen answers one question.
- Two alternatives as chips (`Lower B · ~50 min`), one tap swaps the hero. Solves: wrong-day change in one tap, with the other days' cost visible.
- Behind: `1 day behind` and a `Usual ~55 | Longer ~78` choice inside the hero (the existing `BehindChoiceSheet` rows, inline). Coach `✦ 1 change` expands in place with Apply / Skip.
- `This week · 2 of 4 done ›` row opens the week as a sheet (today's tiles and day sheet, unchanged).
- Offline / AI off: `Not reviewed · Offline` on the fact line, chip in the header.

**Recommendation, Today: A.** Every Today complaint in the project so far (Up next picking the wrong day, behind, deload awareness) was a data or rule problem that has since been fixed in code; none was about the layout. A is the only option that cannot make Today slower or lose something Ben approved on 27 Oct, and it fixes what the code shows is below the design system. B is the upgrade if the answer to open question 2 is "I change the day often" or "this is the home I dislike".

---

## 4. Screen 2: Plan builder

**What Ben has now.** Check your lifts (only when needed) → **Gym goals** (Plan length, Effort ⓘ, Main focus ⓘ, Any priorities?, `What to expect in 6 weeks` table) → **Your week** (Sessions a week, Session length − + , Split, Days Any/Set, Other training, Supersets, Warm-ups, Gym) → **Your plan** (Sets per week, `Abs: 10 sets a week · Change`, rows `Goals ›` `Week ›` `Any preferences ›`, week strip and day cards, `Apply plan`). Every page has `Build plan` beside `Next` (D-d7). Running plan: `Edit plan` opens the same pages on Your plan; the Changes card lists lines with `✓ Accept` / `✕ Reject`, `Apply to`, `Apply changes`. Library's `Edit plan` first opens a `Change plan` sheet (Days and time, Goal, A day's exercises, Ask the coach, End plan).

**What the code says is weak:**
1. The consequence of a choice (days, minutes, which muscles are low) appears only after `Build plan` on the last page.
2. `Change plan` ▸ `A day's exercises` is a second route to the editor that the day sheet's `Edit` already reaches (3 Dec).
3. Gym goals asks four questions plus a table on one scroll; most of the time Ben changes one answer.

### 4.1 Comparison

| | **Current** | **A. Same pages, live result** | **B. One page, answers as rows** | **C. Suggested plan first** |
|---|---|---|---|---|
| Idea | Three question pages, then the plan | Keep the three pages; a summary bar shows the result as you answer | One page: a row per answer (opens a small sheet), the built week underneath | Open on a built, appliable plan; questions only when Ben says `Change` |
| Ben sees first | `Gym goals` questions | `Gym goals` plus a bar: `4 days · ~230 min · Upper / Lower` | Answer rows (`Goal Balanced`, `Days Mon Tue Thu Sat`) and the week below | `Suggested`, the plan's name, `4 days · 60 min · 6 weeks`, `Apply plan` |
| What changes vs current | n/a | Sticky result bar on every page; minutes and muscle bars on the Your plan rows; `Change plan` loses `A day's exercises` | Pages 2 and 3 merge into one; each answer is a row with a sheet; running-plan Changes sit on the week rows | Plan before questions; running plans are edited day by day in the standard editor; the builder is for goal and days only |
| Why | Cost of a choice is invisible until the end | Smallest cure for the invisible cost; keeps D7 intact | Rare task done in one place; fewer taps for "change one answer" | Ben rebuilds rarely; the ✦ defaults are usually right; fewer pages to reach Apply |
| Decisions overridden | None | Only `Change plan` ▸ `A day's exercises` (D-planv2 / D-daysheet make it a duplicate) | D-d7 (page structure and the `Build plan` at any step button; answers and ✦ stay) | D-d7 (flow), D-editplan (Changes card is used only for goal / days edits, not for exercises) |
| Stays | D-d7 answers, ✦, Check your lifts | D-d7, D-editplan, `Apply plan` Undo | ✦ answers, Check your lifts, D-editplan lines and scopes | ✦ answers, Check your lifts, D-daysheet scopes |
| Rules touched | | Rule 6 (`~` minutes, `est.` lifts) | Rule 2 (done days locked), rule 5 (stale → `Out of date. Nothing changed.`) | Rule 3 (AI box offers only), rule 2 |
| Size / risk | | **S** to **M**, low-medium (engine is run per change: see §4.2) | **L**, medium (rebuilds the screen; D7 tests and `PlanSetupScreen` flow rewritten) | **L**, high (new entry flow; per-day edit of a running plan must carry `Only week N` scopes) |
| Given up | | Nothing structural; pages stay long | The linear walk-through some may find easier; the `What to expect` table needs its own row | Control: Ben sees a plan before choosing; rebuilding from scratch is one extra tap |

### 4.2 What already exists, what is new

| Need | Exists | New / to check |
|---|---|---|
| Build without writing | `PlanBuilderSession.build(answers)` (`plan-builder-service.ts`; `save()` is what writes) and `edit.preview(answers, rejected, scope)` | **Latency of `build()` per tap is not measured.** Debounce and keep the previous result on screen; never block a tap |
| Day minutes | `estimateBuilderSeconds`, `rebalanceDayMinutes` (one shared estimate) | none; always `~` |
| Muscle bars, low flags | `dayChips`, `plannedMuscleSets`, `planMuscleGapLines`, `planMusclesLine`, `directRange`, `muscleStatus` | none |
| Split label | `pbNextWeekStarts`, engine split table | none |
| Check your lifts | `pbNeedsLiftCheck`, `PbLiftStart` | none |
| Changes, scopes, Undo | `pbWeekChange`, `pbUndoWeekChange`, `applyEdit`, `undoEdit` | none |
| Suggested answers (C) | `pbDefaultAnswers` | none; `✦` priority needs the existing suggestion facts |

### 4.3 What changes and why, per option

**A. Same pages, live result**
- A bar above `Next` / `Build plan`: `4 days · ~230 min · Upper / Lower` and `Muscles · Biceps low`. Updates on every answer. Solves: cost of a choice invisible.
- Your plan day rows add `~55 min` and muscle bars (`dayChips`); `Sets per week` stays. Solves: estimates disagreeing: one estimate everywhere.
- `Change plan` sheet drops `A day's exercises`. Solves: duplicate path (the day sheet's Edit already opens the standard editor).
- Running-plan edit: the bar shows `2 of 3 accepted` and the muscle line that results.

**B. One page, answers as rows**
- Rows: `Goal`, `Days`, `Length`, `Block`, `Preferences`. Each shows its answer in one line and opens a sheet. The week (7 lines with split, minutes, muscle bars) sits under them. Solves: pages 2 and 3 merged; change one answer in two taps.
- `Check your lifts` stays a first step when needed; `est.` on every estimated load.
- Running plan: the same page; each change is a line in the week with `Accept | Reject`, scope under the week. Solves: Changes card separate from the week.
- Offline / AI off: chip; ask-coach box disabled with `AI off`; the picker, preview and Apply keep working.

**C. Suggested plan first**
- Opens on `Suggested · Upper / Lower · 4 days · 60 min · 6 weeks`, with `Apply plan` at once; week list below; `Change` rows for goal, days, length.
- A text box `Describe it` for the coach; with AI off it reads `AI off` and is disabled; the rows still work.
- Running plan: day rows → `Edit` opens the standard editor (This week only | Every week). `Change days or goal` reopens the suggestion with before and after.
- Gives Ben the fewest taps for the common case; the cost is more reworking for an unusual plan.

**Recommendation, Plan builder: A.** Ben builds a plan about once per block. The only thing the code shows missing is seeing the consequence before the last page, and the engine already builds in memory. A adds exactly that and removes one duplicate route, and keeps D7, which Ben decided in detail on 22 to 23 Oct. B and C are bigger rewrites for a screen he uses every six weeks.

---

## 5. Screen 3: Library › Plan home

**What Ben has now.** `Library`, `Plan | Workouts | Exercises`. Header card: `Balanced · 6 weeks` and ⋯; `Week 5 of 6 · ends Sun 13 Dec`; week strip (done, now, later, deload `6 ↓`); three facts (`4 days / week`, `~60 min`, `Standard effort`); `5 lifts up · 1 stalled ›`; `Muscles · Biceps low ›`. Then, if any, `✦ 3 changes · next week ›`. `THIS WEEK  2 of 4 days · 92% sets`; one row per day (mark, name, `NEXT` tag, `Thu · Overhead press`, date done, ⋯, chevron; swipes `Do today`, `Move`). Lift targets (a setting; not drawn). Full-width `Edit plan` (opens `Change plan`). `Previous` plans with `Start again`. A day row opens the day sheet (Start, Do today instead, Move to…, Skip this week, Edit → standard editor).

**What the code says is weak:**
1. Four stacked blocks say overlapping things before the list: the facts row, the block-lifts line, the muscles line and the changes row.
2. Missed sessions show on Today (D-behind) and the strip, but Library's list shows a missed day only as a plain ring (`plan-tab-v2` §4 asks whether to say `Not done`, still open).
3. A deload is visible only as a `↓` on a strip bar; nothing says "next week is lighter" in week 5.
4. Two routes to the same editor: `Edit plan` → `Change plan` ▸ `A day's exercises`, and day sheet ▸ `Edit`.
5. `Edit plan` sits at the bottom of a long page.

### 5.1 Comparison

| | **Current** | **A. Declutter** | **B. Block ladder** | **C. Needs-you first** |
|---|---|---|---|---|
| Idea | Header card, three info lines, this week's list, Edit plan at the bottom | Same content, duplicates removed, Edit plan at the top | The whole block as rows, one per week; the current week open | Only what needs a decision on top (missed day, coach changes, low muscle, deload ahead), then this week |
| Ben sees first | Plan name, strip, three facts | Plan name, week line, strip, one facts line, `Edit plan` | `W5 · now` open with its days; `W6 Deload` visible below it | `Needs you` rows (only if any), then `THIS WEEK` |
| What changes vs current | n/a | Facts fold into one line; the three info lines and changes row become one `Plan notes` group under the list; `Edit plan` moves up; `Change plan` loses `A day's exercises` | Strip and list become one accordion of weeks; each week shows its main-lift target and `Deload`; future weeks open read-only with `Edit from this week` | Info lines become action rows with one verb each; `Catch up` on a missed day; `Week 6 is a deload` row; settings fold to one row; `Edit` is per day |
| Why | n/a | "Busy, duplicating each other" is the stated problem | Block awareness (deload, what's ahead) in one view; the strip has to be tapped to see any week | Missed-session catch-up (D-behind) lives only on Today; Library should offer the same fix |
| Decisions overridden | | Only the bottom placement of `Edit plan` (D-planv2 §P4 said visible on the card; stays visible) and the `Change plan` row | D-planv2 (one list of the selected week, week chips), D-oneplan (strip in header) | D-planv2 (header card contents); D-block and D-muscles lines move but keep their words |
| Stays | | Day rows, swipes, day sheet, standard editor, Previous, strip | Day sheet, standard editor, swipes on the current week | Day rows, swipes, day sheet, strip, Previous |
| Rules touched | | | Rule 6 and the "one estimate" decision (future weeks show **est.** loads); rule 2 (done weeks read-only) | Rule 3 (`Catch up` opens the existing offer with Apply/Undo), rule 2 |
| Size / risk | | **S**, low | **L**, high: a future week's editor scope `Only week N` does not exist (`weekEdits` write for a week other than this one is unproven); estimates for future weeks can disagree with Today | **M**, low to medium (reuses `weekBehind`, `behindRowView`, `libraryChanges`, `planMusclesLine`, `blockProgress.planLine`) |
| Given up | | Nothing | The "this week" focus: the page becomes about the block, longer to scan on a gym floor | A fixed layout: the top changes by week, so the page looks different on different days |

### 5.2 What already exists, what is new

| Need | Exists | New |
|---|---|---|
| Header, strip, rows | `planTabView`, `planWeekStrip`, `planHeaderView`, `pbBlockWeekOf`, `pbBlockView`, `pbBlockEndsOn` | none |
| Facts, muscles, block lifts, changes | `planHeaderView.facts`, `planMusclesLine`, `blockProgress.planLine`, `libraryChanges.read` | A and C: a `planNotes` view that orders them (pure) |
| Missed / behind | `weekBehind`, `buildWeekTiles` (`missed`), `weekPlanDays` (`DayStatus.missed`) | C: pass the same `session.behind` Today uses to the Library read (it is Today's service today) |
| Deload ahead | `pbDeloadWeeks`, `PbBlockWeek.deload`, `PB_BLOCK_COPY.deloadNote` | C: `Week 6 is a deload` as one composed line |
| Future-week loads (B) | `PbBlockView.views[].days[].rows` has `kg`, `est`, `main` | B: per-week main-lift top set summary; future weeks are **targets, est.** |
| Day sheet and standard editor | `DaySheetFlow`, `WorkoutEditor` with `planDay` scope | B: scope for a week other than this one. Not built (3 Dec `Not done` note) |

### 5.3 What changes and why, per option

**A. Declutter**
- `4 days · ~60 min · Standard` as one line under the strip (was three boxed facts). Solves: busy.
- `Plan notes` group under the list holds block lifts, muscles and coach changes (one row each, only if present). Solves: four overlapping blocks above the list.
- `Edit plan` beside the title; sheet drops `A day's exercises`. Solves: two routes to one editor; `Edit plan` at the bottom.
- `92% sets` stays. Done strip bars get a tick (status was fill only). Offline / AI-off chip beside the title; `Ask coach` in ⋯ says why it is off. (B and C carry the chip and the tick too.)

**B. Block ladder**
- Rows `W1 ✓ 4 of 4 · W2 ✓ · W3 ✓ · W4 ✓ 3 of 4 · W5 now · W6 Deload`. The current week is open with its days. Solves: nothing says what is ahead or that a deload is coming.
- Each future week shows `Bench 85 kg × 6 target est.`; open a future week for its days; `Edit from week 6` is a proposal that needs a new editor scope.
- Honest about estimates: future weeks are targets, `est.`, and may move with what Ben lifts (history-target rules).

**C. Needs-you first**
- Top group `Needs you` (only rows that exist): `Lower A missed Tue · Catch up`, `3 coach changes · next week ›`, `Biceps low ›`, `1 lift stalled ›`, `Week 6 is a deload`. Each is one line with an icon and a verb. Solves: missed-session catch-up on Library; "busy" because empty groups vanish.
- `Catch up` opens the same Usual / Longer choice as Today (no new write path).
- `4 days · ~60 min · Standard ›` is one row that opens `Change plan` (goal, days, coach, End plan). Day edits go through the day sheet to the standard editor.

**Recommendation, Plan home: C.** Ben said the 7 Dec page "doesn't seem that different" and he is unhappy with a home. A only re-orders; B is the largest bet on the weakest data (future-week estimates; no editor scope yet). C changes what the page is for, uses only data that exists, and adds the one thing Library lacks, the missed-day catch-up Ben approved on 8 Nov. If he wants the smallest step first, A is C's layout without the action rows, so A can be built first and C grown from it.

---

## 6. Open questions for Ben (6)

1. **Which home do you dislike: Today or Library › Plan, and what bothers you?** (looks, too much on it, too many taps, wrong things on it). The answer decides whether Today needs more than option A.
2. **How often do you change the day Today picks?** Often → option B (one tap). Rarely → A.
3. **Keep the seven week tiles and `Recent` on Today** (you approved them 27 Oct, 26 Oct), or are you happy to lose them for B or C?
4. **Card text size.** You set rows 15 pt and links 14 pt on 27 Oct; the design system says 16 pt minimum. Raise it (option A), or keep it?
5. **Plan builder.** You rebuild about once per block. Is the three-page walk-through fine if you can see the result as you go (A), or do you want one page (B) or a plan to start from (C)?
6. **Library › Plan.** Should the page lead with what needs you (missed day, coach changes, deload coming) as in C, or stay a plain list of this week?

## 7. Not grounded in real data

- All dates, loads, minutes, set counts, `92% sets`, `5 lifts up · 1 stalled`, `Biceps low` and the coach's `✦ 1 change` text are example values.
- Today's fact line `Upper last trained Mon 7 Dec` is composed from `planDaysTypeLastTrained`, which exists, but no function returns that line yet.
- The offline copy on Today's first screen (a chip) is new; today's only wording is `Not reviewed · Offline` inside `Why?` and greyed ✦ / mic.
- Plan builder live preview: `session.build(answers)` runs in memory, but its latency per tap has not been measured. The prototype's minutes and split come from a toy table inside the page.
- Library Option B's `Edit from week N` needs an editor scope that does not exist.
- `session.behind.builtIn` names the day the built-in offer builds; I have not verified it is always the missed day.
- Direction D light colours come from `tokens.ts` and were not reviewed for contrast. The pages were not opened in a browser; JS was checked by reading.
