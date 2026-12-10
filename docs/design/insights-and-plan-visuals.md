# Insights, plan builder and plan home: visual pass (7 Dec 2026)

Status: **Mockups for Ben's review.** Nothing built. Prototypes (self-contained, 390 px, inline SVG, dark/light via CSS tokens, state switchers above the phone; example data only):

- [prototypes/today-insights-7dec.html](prototypes/today-insights-7dec.html): Today with week hero, up next, muscles strip.
- [prototypes/plan-builder-7dec.html](prototypes/plan-builder-7dec.html): goal and days picker with live week preview, Check your lifts, edit-with-changes, Applied/Undo.
- [prototypes/plan-home-7dec.html](prototypes/plan-home-7dec.html): Library › Plan with block timeline, day cards, day sheet, standard editor.

Origin: Ben asked whether insights, plan builder and daily pages should be "more interesting, visual and useful" after seeing a competitor's marketing shots. Accepted approach: borrow useful ideas (a glanceable week, a preview before commit, a block timeline), never invented metrics or artwork. Everything below is drawn from data the app already has. No readiness, recovery, sleep or HRV score, no "% ready", no illustrations.

Look: Direction D tokens from `apps/mobile/src/theme/tokens.ts` (dark default; `accent` is the near-white `#EDE5DA`). **Light mode caveat:** the code marks D dark-only because its light variant was never reviewed (`schemeFor`, first-run audit B3). The mockups use D's light values from `tokens.ts` as written; their contrast has not been re-checked. No new colour values anywhere. Status = colour plus icon or word, always. Text is 16 px or more except tracked-caps labels and the 13 px 3-letter muscle labels (see Today, exception). All taps are 44 px or more. Numbers use tabular numerals. Nothing animates; the only transition is a 150 ms colour swap, removed under Reduce Motion.

---

## 1. Today / insights

**Purpose.** "How is my week going, what's next, and is anything lagging?" Primary action: **Start** (60 pt, one tap, same place as today).

**Layout (top to bottom).** Header (date, `Offline` / `AI off` chip) · week hero card · week tiles (7) · Up next card (name, `~52 min · 6 exercises`, Start, one recommendation line with `Why?`) · Muscles card · optional Apple Health line · tab bar.

**Data source per element**

| Element | Source |
|---|---|
| Sessions done of planned (`2 of 4`) | Done: `pbBlockWeekOf().daysDone` (this week's entry). Planned: the plan's day count, `weekPlanDays` / `weekBehind().slots`. No plan: planned = 0, arc shows a dotted empty ring and a `Set up a plan` card |
| Arc | One segment per planned session; the state of each is the same as its week tile (`buildWeekTiles`: `dot` done, `ring` planned, `missed`). Static SVG, never animated |
| `Week 5 of 6`, `Deload` chip, `Lighter, fewer sets` | `PbBlockWeek.week/of/deload`; copy `PB_BLOCK_COPY.week/deload/deloadNote` (`pbBlockLine`) |
| `1 day behind` chip, `Behind` tile | `weekBehind().k`, `behindLine(k)`; tile mark `shape: 'missed'` in `WeekTileMark` (week-tiles.ts). `Adjust today?` = `BEHIND_COPY.adjust` |
| Up next name, minutes, count | `TodayDay` / `todayPlanDays`, `todaySplitNext` (no plan), `TODAY_V2_COPY.summary` (`~52 min`) from `estimateBuilderSeconds` |
| Recommendation line | The main lift's target from the plan day's template (`topSetText`). It is labelled **target**. The line is one fact, not advice: `Overhead press 52.5 kg target` |
| `Why?` sheet | `todayWhy(TodayWhyInput)`: plan position, `Last Upper B, Mon 30 Nov: Overhead press 50 kg × 6 at RIR 2 → 52.5 kg`, goal, minutes, then the review line. Last session is an actual; the arrow value is a target |
| `Not reviewed` / `Not reviewed · Offline` | `TodayReviewStatus` (`todayWhy` review line), `TODAY_V2_COPY.notReviewed*`. Start is never disabled |
| Muscle done (`6`) | `muscleFrequency()` (progress/muscles.ts), **direct** sets this week, `½` for fractions (design-system §3) |
| Dashed planned extension | `plannedMuscleSets(days, infoOf)` for this week's days not skipped (`PlanMuscleWeek.days`); done so far = `PlanMuscleWeek.done` |
| Shaded range band | `directRange(goal, {priority, assisted})`: 6–10 Muscle, 4–10 Strength/Fitness (`MUSCLE_SET_RANGES`). No goal: no band, no flags |
| Low flag (icon plus `Low` in the list) | `muscleStatus` / `muscleFlags` on the **planned week**, never on done-so-far (otherwise every muscle looks low on Monday). Deload week, lead-in or a skipped day: neutral bars, no flags (plan-muscles.md §1) |
| `3d` days since trained | `lastTrained` on `MuscleFrequency` rows. **The day count is a date difference done in the view**; there is no existing function that returns it |
| Health line | `weekHealthFacts` / `weekHealthLine` (health-uses.ts): `Sleep avg 7 h 05 · RHR 56 → 58`. Raw averages and a first-to-last resting HR, labelled `Apple Health`, no slope, no score |

**New function needed (proposal):** `buildMuscleWeekStrip(...)` in `packages/domain`, composing `muscleFrequency`, `plannedMuscleSets`, `directRange`, `muscleStatus` and `lastTrained` into 10 rows (`group, done, planned, range, flag, daysSince`). Pure, unit-tested; the UI computes nothing.

**States** (switchers in the mockup)

- **Normal:** `Week 5 of 6`, `2 of 4`, done tiles ticked, today outlined, one Behind-free week.
- **Deload:** `Week 6 of 6`, dashed `Deload` chip with a down arrow, `Lighter, fewer sets`; muscle bars neutral, card title reads `Muscles · deload week`; target loads are lower and say so (`· lighter week`).
- **Behind:** hero chip `1 day behind` (triangle icon), the missed day's tile is dashed amber with a triangle, the arc segment is thin dashed amber; recommendation line becomes `1 day behind · Adjust today?`; lower-body muscles show `10d`.
- **No plan:** `No plan` card with `Set up a plan`; tiles show only done sessions; Up next comes from the Profile split (`Up next · Profile split`); muscle bars show done sets only, no band, no flags (no goal, no range).
- **Offline / AI off:** header chip (`Offline` with icon, or `AI off`), `Not reviewed` tag on the recommendation. Logging, Start and all numbers are unaffected.
- **Apple Health on / off:** off by default (SideStore installs often lack it). When absent the row is simply not rendered; nothing is reserved for it and no "Connect Health" prompt appears on Today (that lives in Profile › Apple Health).
- Loading: static grey placeholder rows after `timing.placeholderDelay`, as everywhere (no shimmer).

**Interactions.** Start: one tap. Tiles open the day sheet (existing). `Why?` opens a bottom sheet (Escape or Close returns focus). The key `i` button in the muscles card shows the three-line legend. Tapping the muscles strip expands a full-name list at 16 px (`Chest 6 of 8 · 6–10 · 3d`), which is also what VoiceOver reads from the strip's label. No voice equivalent added here.

**Copy.** `Week 5 of 6` · `Deload` · `Lighter, fewer sets` · `1 day behind` · `Behind` (tile) · `2 of 4` / `sessions` · `Up next` · `Start` · `target` · `Why?` · `Not reviewed` · `Offline` · `AI off` · `Muscles · this week` · `Low` · `Apple Health ·`.

**Deliberately not included.** Readiness, recovery, "ready" percentages, sleep or HRV scores, calorie rings, streaks, XP, "muscle readiness 9/12" (days since trained is shown as a plain count instead and is never turned into a score). No animated fill. No explanation paragraphs; the legend is behind `i`. No coach chat or card between sets or on the first screen. No AI-written insight text: the one line is code-generated from the plan.

**Exception to flag.** The strip uses 3-letter labels at 13 px so ten muscles fit one line. The full 16 px list is one tap away and in the accessible label. Alternative: a 5 × 2 grid with full names (taller, about 190 px more).

**Acceptance checks**
1. Every number on screen traces to the table above; no number without a source.
2. Changing the state switcher never leaves a gap: Health off or no plan leaves no empty row.
3. Behind tile is distinguishable in greyscale (dashed border plus triangle plus the word `Behind`).
4. Arc segments differ by line weight and dash, not only colour; the centre text says `2 of 4`.
5. Light and dark both readable; Start contrast matches `on.accent` on `accent`.
6. `Why?` sheet shows the review line; offline shows `Not reviewed · Offline`.
7. With Reduce Motion on, nothing changes (there is no motion).

---

## 2. Plan builder

**Purpose.** "What week will this give me?" Primary action: **Apply plan** (new) or **Apply changes** (running plan), always in the bottom bar above the home indicator.

**Proposal: one page instead of three.** The current flow is Gym goals, then Your week, then Your plan (plan-builder.md, D7). The mockup merges the two questions that decide the week's shape, **Goal** and **Days** (plus length), with the resulting week directly below, updating on every tap. Block length/effort and Any preferences stay as two rows. Reasons: Ben sees the cost of each choice immediately (tap a fifth day, the split and minutes change); nothing is hidden behind Next; D7's "Build plan at any step" becomes unnecessary because the page already is the built plan from the ✦ answers. Check your lifts stays a separate first step shown only when needed (`pbNeedsLiftCheck`); its `Next` goes to the merged page. This changes D7's page structure, so it needs Ben's yes.

**Layout.** Top bar (`Close`, title, status chip) · Goal (4 big buttons with simple geometric glyphs; Balanced marked `✦ Suggested`) · Days (7 chips, `Set days | Any days`, length `− 60 min +`) · Your week (7 rows) · rows `Block`, `Any preferences` · `Ask coach to change` field · bottom bar (`4 days · ~230 min`, `Starts Mon 14 Dec`, Apply plan).

**Week preview row.** Weekday · split label (`Upper A`) · `~55 min · 5 ex` · small bars, one per muscle hit that day (height = direct sets that day, 3-letter label under it). Rest days are a thin `Rest` row. Under the rows: split name and `Muscles · Biceps low ›`, which opens Plan › Muscles; a muscle the week can't hold is shown with a down arrow and the word, as in plan-muscles.md. Any days mode shows `Day 1…N` and no rest rows. Below 2 days: `Pick 2 days or more` and Apply is disabled and says so.

**Data source per element**

| Element | Source |
|---|---|
| Goal buttons, ✦ | `PlanBuilderAnswers.focus`; ✦ from `pbDefaultAnswers` |
| Day chips, count, Set/Any | `pbToggleDay`, `pbWithSessions`, `pbDaysReady` (answers.ts) |
| Split and day labels | engine split table (plan-builder.md §2: 2 Full body, 3–4 Upper/Lower, 5 PPL+U+L, 6 PPL, 7 +arms) via `pbNextWeekStarts` / engine days |
| `~55 min` | the one shared estimate `estimateBuilderSeconds` (`rebalanceDayMinutes` for plan days). Always prefixed `~`; an estimate |
| Muscle bars per day | `dayChips(day, infoOf)` → `PlanMuscleChip{group, sets, over}` (plan-muscles.ts), direct sets only |
| `Muscles · Biceps low` | `planMuscleGapLines`, `planMusclesLine`, ranges from `directRange` |
| Check your lifts rows | `PbLiftStart`, `pbNeedsLiftCheck` (lifts.ts); 6-rep load and `1RM ≈ 138 est.`; stale: `Still right` / `Edit`; none: estimate from the closest similar lift with `Use` / `Other lift` / `Enter a set` (plan-builder.md §1a). `est.` tag always shown |
| Changes list, Accept/Reject | `PlanMoveChange`, `pbWeekChange`, `pbWeekEditsFromRows` (week-change.ts); Apply to: `This week onwards` · `From week N` · `Only week N` (plan-builder.md editing notes) |
| Done days locked | rule 2: done days show `✓ Done`; a change to a done day reads `Changes from next week` |
| Apply / Undo / stale | one idempotent versioned write; `pbUndoWeekChange`; stale copy `Out of date. Nothing changed.` + `Refresh` |
| `Starts Mon 14 Dec` | `PB_BLOCK_COPY.starts` (lead-in week rule) |

**Proposal pattern reuse (running plan).** Each change is one line with before → after (`Calf raise 3 sets → 4 sets`, `+ Hammer curl 2 sets`), a two-state `Accept | Reject` control per line, scope chips, and a preview of the week after the accepted changes: the Biceps line flips from `Low` to `In range` when the hammer curl is accepted, so the benefit is visible before Apply. Bottom bar: `Apply changes` (`2 of 3 changes`). Applied: a result card (`Changes applied`, `2 of 3 changes · This week onwards`) with `Undo`; Undo gives `Changes undone · Nothing changed.` and `Apply again`. Same for a new plan: `Plan applied`, `Upper / Lower · 4 days · Starts Mon 14 Dec`.

**States.** New plan · Check your lifts (all three row kinds; confirming a row replaces its buttons with a tick and the word) · Edit running plan · Stale (banner, Apply replaced by Refresh) · Applied / Undone · `Offline` and `AI off` (chip; a `Not reviewed` tag on `Your week`; the coach field becomes `Ask coach · AI off` and is disabled; the built-in rules still build the same plan, plan-builder.md offline note).

**Interactions.** Goal buttons are a radio group. Day chips are toggles with a tick (not colour only). Stepper: 5-minute steps, 30–90. Close leaves nothing written. Apply is one tap; there is no confirm step because Undo exists. Day rows would open that day (as Plan home).

**Copy.** `Goal` · `Strength / Muscle / Balanced / Fitness` · `✦ Suggested` · `Days` · `Set days / Any days` · `Your week` · `Rest` · `~55 min · 5 ex` · `Muscles · Biceps low ›` · `Apply plan` · `Apply changes` · `Accept / Reject` · `This week onwards / From week 6 / Only week 5` · `Plan applied · Undo` · `Out of date. Nothing changed.` · `Check your lifts` · `Still right / Edit / Use / Other lift / Enter a set` · `est.`.

**Deliberately not included.** Goal artwork or illustrations (glyphs are plain geometry); a "plan score"; projected results or "you will gain X"; a fake coach reply on the page; What-to-expect numbers (they stay in the existing collapsed panel); animated week-building. Weekly muscle totals as a second chart (one line is enough; the full view is Plan › Muscles).

**Mock caveat.** Minutes and set counts in the prototype come from a toy table inside the file so the preview reacts to taps. They are examples, not engine output.

**Acceptance checks**
1. Toggling a day or goal changes the preview immediately; fewer than 2 days disables Apply and says why.
2. Every minutes figure begins with `~`; every estimated lift carries `est.`.
3. Done days never appear editable; their changes say `Changes from next week`.
4. Apply then Undo returns to `Nothing changed.`; Stale shows `Refresh` not Apply.
5. Offline and AI off leave the picker, preview and Apply fully working.
6. Bars have labels and the row's accessible name lists the sets per muscle.

---

## 3. Plan home (Library › Plan)

**Purpose.** "Where am I in the block, and what is this week's plan?" Primary action: open a day (the card tap); `Start` lives in the sheet for today's day.

**Layout.** Library title and status chip · `Plan | Workouts | Exercises` · header card (name, `⋯`, `Week 5 of 6 · ends Sun 13 Dec`, block timeline, goal line, `Edit plan`) · week caption (`This week` · `2 of 4 days`) · day cards · rows `Muscles · Biceps low ›` and `Blocks · 1 done ›`.

**Timeline.** One node per week, joined by a line. Done: filled green node with a tick, solid green line. This week: filled accent node with an outer ring and the word `Now`. Future: hollow numbered node, dotted line. Deload: dashed hollow node with the word `Deload`. The **selected** week (a tap) gets a raised background and an underline, separate from **current** (plan-tab-v2: they are different states). 12-week blocks scroll sideways with the current week centred. Status is never colour alone: tick, `Now`, `Deload`, dash style.

**Day cards.** Mark (tick / chevron for next / dashed ring / dashed triangle for behind), name with a `Next`, `Behind` or `Edited` tag, `Thu · Overhead press · ~55 min`, trailing date done or `Today`, and the day's small muscle bars. Tap opens the day sheet. Row swipes (`Do today`, `Move`) from plan-tab-v2 stay as in the app; the mockup shows them as sheet buttons.

**Day sheet.** `Thu · Upper B`, status line, exercise table (`Exercise · Sets · Target kg`; these are targets), a done day's actual line (`Upper A 52 min · 16 sets ›`, opens its Summary), `Start` (today's day only), `Edit`, `Move to…`, `Do today instead`, `Skip this week`. Existing behaviour (day-sheet.md).

**Edit opens the standard editor.** Top segmented control `This week only | Every week`, rows with `Swap` / `Remove` revealed on tap, `Add exercise`, and one bottom button that names its scope: `Save · this week only` / `Save · every week`. A swapped-in exercise with no history shows its first-time load with `est.`. Save closes and shows `Saved for this week only · Undo` for 8 s (`timing.undoToast`). On a done day `This week only` is disabled, `Every week` is selected, and the button reads `Save · from next week` (rule 2).

**Data source per element**

| Element | Source |
|---|---|
| Week line, node states | `pbBlockWeekOf` / `pbBlockView(s)` (`week`, `of`, `deload`, `done`, `mondays`, `daysDone`), `pbBlockLine`; deload weeks `pbDeloadWeeks` |
| `ends Sun 13 Dec` | `pbBlockEndsOn` |
| `Week 6 of 6 · Deload · Next week` caption for other weeks | `pbPickedWeekLine` |
| Day cards and statuses | `weekPlanDays` → `WeekPlanDay`, `DayStatus` (`done / today / planned / missed / skipped / rest`), `daySheetOf` |
| Card muscle bars | `dayChips` (as above) |
| Target loads in sheet | day-sheet.md §3: the day's template for that week, `weekEdits` layered over it; `est.` for first-time estimates |
| Edit scopes | This week only: `weekEdits` (this block week). Every week: one versioned `update_routine` write with Undo (day-sheet.md §3) |
| `Muscles · Biceps low` | `planMusclesLine` |
| `Blocks · 1 done` | `trainingBlocks`, `hasFinishedBlock` (progress/block-history.ts); `blockWeekSlots` for each block's weeks |
| Offline / AI off | chip; `Ask coach to change` in `⋯` is disabled with the reason as one word |

**States.** Normal · Deload week (`Deload: lighter, fewer sets`, targets about 10 % lighter and one set fewer in the sheet, the mock applies this to display only) · Behind (`1 day behind` chip, dashed amber `Behind` card) · Block done (`Block done · ended Sun 20 Dec`, all nodes ticked, `Start next block`) · No plan (`No plan`, `Set up a plan`; Muscles row hidden, Blocks row stays) · 6 or 12 weeks · Offline / AI off. Nothing on this tab needs the network.

**Deliberately not included.** A per-week "score" or completion percentage on the timeline (a count of days is shown instead); week cards with artwork or hero illustrations; a projected end-of-block result; "recovery" or "readiness" chips on day cards; the old `92% sets` stat is not repeated (it was removed from the card in plan-tab-v2).

**Acceptance checks**
1. Done, now, future and deload nodes are four distinct shapes or labels in greyscale.
2. Tapping a week changes the list and caption without changing which week is `Now`.
3. A card is one tap to its sheet; Edit is two taps from the card; Save is one tap and always names its scope.
4. Undo from the toast restores the previous rows, and the `Edited` tag goes.
5. Done-day edit cannot choose `This week only`.
6. No Plan, Block done and 12 weeks render without overflow at 390 px.

---

## Open questions for Ben (5)

1. **A static arc in the Today hero.** design-system principle 5 says "no progress rings". The arc is one segment per planned session, static, a count (`2 of 4`) not a percentage, and the rest timer still never shows a ring. OK to allow it and amend principle 5 to say so, or use plain pips?
2. **Raw Apple Health values on Today.** apple-health.md §1 row 5 says sleep and resting heart rate are "not in this version"; `weekHealthLine` already exists for the weekly review. The mock shows them as one plain line only when present. Include on Today, keep to the weekly review only, or leave out?
3. **One merged builder page** (Goal + Days + week preview) instead of Gym goals → Your week → Your plan. Yes, or keep three pages and add the preview only to the last?
4. **Edit scope default.** day-sheet.md says Library defaults to `Every week`, Today to `This week only`. The mock defaults to `This week only` everywhere and puts the scope in the Save button. Agree, or keep the old split?
5. **Muscles strip on Today.** Ten columns with 3-letter labels (compact, 13 px) or a 5 × 2 grid of full names (taller)? And is days since trained worth a row here, or should Today show only sets against range?

## Could not ground in real data

- `buildMuscleWeekStrip` (the Today strip's view function) does not exist; its parts do. Days since trained has no existing helper (only `lastTrained` dates).
- Today's recommendation line wording is composed from `topSetText` and `TODAY_V2_COPY`; no function returns that single line yet.
- Per-day muscle bars rely on `dayChips`; check it returns every group hit that day, not just those over 8 sets.
- Builder minutes and sets in the prototype use a toy table; real values come from the plan engine.
- All dates, loads and `1 day behind` examples are invented for the mock; `Blocks · 1 done` is an example.
- Direction D light colours are from `tokens.ts` but unreviewed (see top). Contrast ratios here are not newly measured.
