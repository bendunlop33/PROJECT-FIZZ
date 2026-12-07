# Plan home actions, and plan actions on Today

Status: **Spec for Ben's decision of 7 Dec 2026** (CHANGELOG 2026-12-07: "Plan home: Ben's own variant, not A/B/C … Today also summarises the plan's actions"). Nothing built, nothing committed. Prototype: [prototypes/plan-home-actions-7dec.html](prototypes/plan-home-actions-7dec.html) (390 pt frame, Direction D tokens; opens on Library › Plan; switch to Today and Changes inside it; example data labelled; states normal, deload, behind, block done, no plan, offline, AI off). `Review now` is specified in [review-now.md](review-now.md) and demonstrated in the same prototype.

> Ben, 7 Dec: "keep Library > Plan as it is, but make the plan's ACTIONS stand out more directly under the summary card, and move `This week` further down." And: Today is the home page, so it should summarise the same actions.

Builds on [options-7dec.md](options-7dec.md) §5 (what the code shows), [plan-tab-v2.md](plan-tab-v2.md), [plan-muscles.md](plan-muscles.md), [block-progress.md](block-progress.md) and the Today A layout Ben chose (built now: `Start <day>` button, behind row naming the missed day, header chip).

---

# A. Library › Plan: the actions group

## A.1 Purpose

**Question:** "Does this plan need anything from me right now?" **Primary action:** the first row's verb (or none: when nothing needs doing the group is absent and the page reads as it does today).

The group is a short list of what needs doing, directly under the summary card, one line each, an icon and a verb, hidden when empty. It does not replace any existing screen: every row opens something that already exists (or, for Review now, the one new action in review-now.md).

## A.2 Layout

Top to bottom (Library header and `Plan | Workouts | Exercises` unchanged):

1. **Summary (header) card**, contents unchanged (§A.4 lists the two small changes).
2. **`ACTIONS`** group, new: tracked-caps label, then a card on `accent.subtle` with one row per action (56 pt min, 64 pt with a second line), dividers between rows. Absent when empty.
3. **`THIS WEEK`** list with its meta (`2 of 4 days · 92% sets`), unchanged except that it now sits below the group (with an empty group it sits where the old `✦ 3 changes` row was, i.e. where it is today).
4. Activity lines, Lift targets, `Edit plan` (full width, bottom, as now), `PREVIOUS`: unchanged.

```
┌──────────────────────────────────────┐
│ Library                    AI off    │  chip only when needed
│ [ Plan | Workouts | Exercises ]      │
│ ┌──────────────────────────────────┐ │
│ │ Balanced · 6 weeks            ⋯  │ │
│ │ Week 5 of 6 · ends Sun 13 Dec    │ │
│ │ [✓1][✓2][✓3][✓4][ 5 ][6 ↓]       │ │
│ │ 4 days/wk   ~60 min   Standard   │ │
│ │ 5 lifts up ›                     │ │   neutral while a row below says it
│ │ Muscles ›                        │ │
│ └──────────────────────────────────┘ │
│ ACTIONS                              │
│ ┌──────────────────────────────────┐ │
│ │ ⚠ Lower B missed         Catch up ›│ │
│ │ ✦ 3 changes · next week     Open ›│ │
│ │ ⚠ Biceps low            Rebalance ›│ │
│ │   4 sets a week planned · aim 6–10│ │
│ │ ↓ Week 6 is a deload        View ›│ │
│ │   Lighter, fewer sets · Mon 14 Dec│ │
│ │ ↔ 1 lift stalled            View ›│ │
│ │   Bench press · 3 weeks           │ │
│ └──────────────────────────────────┘ │
│ THIS WEEK            2 of 4 days · 92%│
│  ✓ Upper A   Mon · Bench     Mon 7 Dec│
│  ...                                  │
│ [           Edit plan               ] │
│ PREVIOUS ...                          │
└──────────────────────────────────────┘
```

## A.3 The actions, in order

Order is by how soon the thing matters (today first, then next week, then standing facts). A row is hidden when its condition is false; the group is hidden when no row shows. Every row is a whole-row button (44 pt or more); the verb is shown as text at the right (bold, `accent`) so the row reads as an action and is not colour alone.

| # | Row (title, optional second line) | Icon | Verb | Opens | Shows when | Hidden when |
|---|---|---|---|---|---|---|
| 1 | `Block done` | flag with tick | `Start next block` | The plan builder with the finished block's answers (`openNextBlock(planId)`) | `planTabEditAction(view).kind === 'next'` (block done) | Block running. (The bottom `Start next block` button stays; it is the page as it is.) |
| 2 | `Lower B missed` (two or more: `2 days missed`); second line `Tue 8 Dec` when one | warning triangle | `Catch up` | Today, with the same `Usual \| Longer` choice `Adjust today?` opens (`behindChoicesView`, `BEHIND_COPY`). Applies nothing by itself | `weekBehind(...).k >= 1` and the Today gate passes without its day dismissal (`behindOfferShown` with `dismissedOn: null`) | A deload or lighter week (LW3), paused, a gym workout finished or open today, Ben picked today's day, today's check-in says ill, last gym workout 14 days or more ago (R2: return to load). |
| 3 | `3 changes · next week` | ✦ | `Open` | Library › Plan › Changes (`LibraryChanges`): Apply / Skip / Undo as built | `libraryChanges.view.count > 0` (`LIBRARY_CHANGES_COPY.row(n)`) | No changes made or asked |
| 4 | `Biceps low` · second line `4 sets a week planned · aim 6–10` | warning triangle | `Rebalance` (`View` when `canRebalance` is false) | Plan › Muscles with the Rebalance card open: before / after, Accept / Reject lines, Apply, Undo. **Never applies on tap** | Typical-week flags exist (`muscleFlags(plannedMuscleSets(typical), goal)` non-empty) and a goal is set | All in range; no goal; a Rebalance with nothing that fits is still shown, the card then says `Nothing fits within the days’ time.` |
| 5 | `Week 6 is a deload` · second line `Lighter, fewer sets · Mon 14 Dec` | down arrow | `View` | Selects week 6 on the strip in place and scrolls to the list (shows `Deload: lighter, fewer sets`) | The block's next week is a deload week (`pbDeloadWeeks`) and this week is not | In the deload week itself (the `Deload` chip and the list note carry it); no deload left; Maintain (none) |
| 6 | `1 lift stalled` · second line `Bench press · 3 weeks` (several: `3 lifts stalled`, no second line) | flat-trend glyph | `View` | Progress › This block (the page the card's `5 lifts up ›` line opens), on the stalled lift | At least one lift stalled in this block (`blockProgress`) | None stalled |
| 7 | `Not reviewed` · second line `Week of Mon 30 Nov` | refresh arrow | `Review now` | Runs the weekly review (review-now.md) | The newest weekly review has no coach part (offline, AI off or failed when it ran) **and the coach is reachable now** | A settled review; coach not reachable (the Changes screen shows the disabled button instead; the group does not nag while it can't work) |

Icons are drawn in the SF Symbols style used elsewhere (the prototype uses simple SVG stand-ins). Warning rows (2, 4) use `status.warning` with the triangle and words (principle 3).

### A.3.1 One cause per row

Rows 2 and 4 are different problems and are never merged. A row names one cause: `Biceps low` never mentions a missed session; `Lower B missed` never mentions a muscle. See §A.5.

## A.4 What changes in the header card

Everything in the card stays: title `Balanced · 6 weeks` with `⋯`, `Week 5 of 6 · ends Sun 13 Dec`, the week strip, the three facts (`4 days / week`, `~60 min`, `Standard effort`), `5 lifts up · 1 stalled ›` and `Muscles · Biceps low ›`. Three small changes:

1. **Status chip** beside `⋯`: `Offline` or `AI off` (same words and chip as Today A), only when true. It never blocks anything.
2. **The two link lines go neutral while a row below says the same thing.** If row 4 shows, the card's line reads `Muscles ›` (not `Muscles · Biceps low ›`); if row 6 shows, `5 lifts up ›` (not `… · 1 stalled ›`). With no row, the lines read as now (`Muscles · all in range ›`). Reason: the same fact twice, one inch apart, is the "busy and duplicating each other" problem. The line stays as the way into Plan › Muscles and This block. **This departs from "keep the card contents" by words only; open question 2.**
3. **The `✦ 3 changes · next week` row leaves the gap between the card and the list** and becomes row 3 of the group (nothing else about it changes).

The header card still has no `Edit plan` (it stays full width at the bottom, as Ben asked: keep the page as it is).

## A.5 What `Biceps low` means, and the two different fixes

**Answer for Ben.** `Biceps low` comes from the plan's **typical week only**: the direct working sets per muscle group per week in the plan's days as their workouts run now (every day, no deload, no skips), against the range that applies to the goal (`directRange`):

| Goal / case | Range (direct sets a week) |
|---|---|
| Balanced (`both`) and Muscle | 6 to 10 |
| …when the group is already trained by other lifts (6 or more assisted sets) | 4 to 8 |
| …a priority group | 10 to 20 |
| Strength, Fitness | 4 to 10 |

The group is flagged **low** below the range's minimum, **high** only above 20. Code path: `plan-muscles-service.ts` `read()` builds the typical week → `line()` → `muscleFlags(plannedMuscleSets(typical, infoOf), goal)` → `planMusclesLine` (`packages/domain/src/progress/plan-muscles.ts`).

**It is never derived from sessions missed or done.** Done totals (`doneBetween`, Progress's `muscleFrequency`) only draw the thin "done so far" marker on Plan › Muscles' bars for a chosen week and are never an input to a flag. A missed session shows in exactly two places: the plan's done marker (strip and list) and Today's behind row. Example: the plan has Upper A and Upper B with 2 biceps sets each, 4 a week, under 6. The flag reads `Biceps low` even if Ben never misses a session, and it does not change if he misses Upper B this week.

| | **Plan side** | **Adherence side** |
|---|---|---|
| Says | The plan, as written, trains Biceps 4 sets a week; the goal asks 6 to 10 | A planned day this week isn't done and no slot is left for it |
| Row | `Biceps low` | `Lower B missed` |
| Fix | **`Rebalance`**: a proposal that edits the plan from this week on (before / after, Accept / Reject lines, scope, Apply, Undo; `canRebalance`; done days never change) | **`Catch up`** (here) or **`Adjust today?`** (Today): choose Usual or Longer for today's workout. Edits **today's workout only**, with Undo. The plan is not edited |
| Never | Moves a missed session | Edits the plan or mentions a muscle range |

The two must never share a row, a verb or a sheet. (A missed day that would leave a muscle uncovered this week is handled inside Today's pick, `behindPick` / `behindCoverageGaps`, MS4 and MS5: that is adherence-side logic and stays in the Usual / Longer sheet.)

**Should the line say how many sets?** Yes. `Biceps low` alone makes Ben open a screen to learn it is 4 against 6; the number is cheap and the rule 6 honest thing (a planned value, labelled so). But **not `Biceps 4 of 6 sets`**: this page already uses `2 of 4 days` to mean *done so far*, so "4 of 6 sets" reads as 4 sets done out of 6, which is exactly the adherence reading we are separating. Proposal, minimal copy, Why? holds the rest:

- Row title: `Biceps low` (the words Ben knows).
- Second line: `4 sets a week planned · aim 6–10`.
- Two low groups: title `Biceps, Calves low`, second line `Biceps 4 · Calves 2 sets a week planned`.
- High: `Chest high` · `22 sets a week planned · above 20`.
- Low and high: `Biceps low · Chest high`, second line for the biggest gap.
- `Why?` (in Plan › Muscles, on the bar, as built): `Biceps 4 direct · +7 assisted from Barbell row, Lat pulldown · range 6–10: your goal` (`muscleWhyText`).
- Header card line, if open question 2 is yes: `Muscles ›`; if no: `Muscles · Biceps low ›` as now.

## A.6 States

| State | Group |
|---|---|
| **Normal** (week 5 of 6) | Changes, Muscles, Deload coming, Stalled as they apply |
| **Deload week** | No `Week 6 is a deload` row; Catch up hidden (lighter week); others as they apply. The `Deload` note under `THIS WEEK` stays |
| **Behind** | `Lower B missed` first (after Block done); `Catch up` |
| **Block done** | `Block done` is first; Catch up hidden; Deload coming hidden; Changes / Muscles / Stalled as they apply |
| **Paused** | Catch up hidden (paused); the rest as they apply |
| **No plan** | No group; the page shows `Set up a plan` and `PREVIOUS` as today |
| **Offline** | Chip `Offline`. Every row except `Review now` is a local read and still shows. `Review now` is hidden here (§A.3 row 7) |
| **AI off** | Chip `AI off`. Same as offline: Changes, Muscles, Stalled, Deload still show; `Review now` hidden |
| **Loading** | The group's rows are read together with the header card. A single failed read omits only its own row (never invented); the page never waits on one read |
| **All clear** | Group absent; no empty box and no "nothing to do" line |
| **Resolved** | Applying changes, a Rebalance or a Catch up removes its row on return (rows are derived, not stored) |

## A.7 Interactions

- **Tap** a row: its verb (§A.3). No row writes anything on tap; each opens a screen that already carries Apply, Skip and Undo.
- **No dismiss on Plan.** The group states what is true; the way to clear a row is to resolve it. (Today's rows have ✕, §B.)
- **No gestures.** No swipe actions on rows; the page's day rows keep their swipes.
- **Keyboard:** none on this page.
- **Voice:** none in-app. VoiceOver reads `Biceps low. 4 sets a week planned, aim 6 to 10. Rebalance, button`; the group has a header trait (`Actions`); rows are one stop each.
- **Dynamic Type:** rows wrap; the verb moves under the text at AX sizes (never truncated).
- **Undo paths:** inside the destinations (Changes: Undo; Rebalance: `Plan updated · Undo`; Catch up: today's workout Undo).

### A.7.1 One sheet template for every action destination (Ben, 7 Dec)

Every row's destination is the same bottom sheet (the app's `BottomCard`, as in `BehindChoiceSheet` and `OfferSheet`): grab handle, title (18/24 semibold, never larger than a card or section title on the page behind), rows, footer. Sheet type matches the page rows behind it, no larger: row text and sub-lines 16 pt regular (sub-line secondary colour), switch/action text 16 pt semibold. Rows: min 48 pt, 12 pt radius, 1 pt border, value left, control right (check, On/Off switch, text action or value). Footer: primary button (48 pt, 16 pt semibold, full width) above secondary (48 pt outline, same type, full width), always in that order. Dismiss: tap outside, or the secondary button. No Cancel links, no screens, no per-sheet button styles. Changes is a sheet now, not a screen.

| Sheet (row) | Title | Rows (left / right) | Primary | Secondary |
|---|---|---|---|---|
| Behind (Catch up) | Lower A missed | Usual ~55 min / check; Longer ~78 min · + 2 exercises / check | Apply | Skip |
| Rebalance (Biceps low) | Biceps low | Hammer curl + 2 sets / On-Off; Biceps sets / 4 → 6; Upper B / ~55 → ~58 min | Apply | Skip |
| Changes (Open, Review now) | 3 changes · next week | change / Undo or Apply, Skip; status line | Review now | Close |
| Deload (View) | Week 6 is a deload | Lighter, fewer sets; Starts / Mon 14 Dec | Show week 6 | Close |
| Stalled (View) | 1 lift stalled | Bench press / 3 weeks | Open block | Close |
| Block done (Start next block) | Block done | Strength block / 6 of 6 weeks | Start next block | Close |

## A.8 Copy (exact)

`ACTIONS` · `Block done` · `Start next block` · `Lower B missed` · `2 days missed` · `Catch up` · `3 changes · next week` · `1 change · next week` · `Open` · `Biceps low` · `Biceps, Calves low` · `Chest high` · `4 sets a week planned · aim 6–10` · `Rebalance` · `Week 6 is a deload` · `Lighter, fewer sets · Mon 14 Dec` · `View` · `1 lift stalled` · `3 lifts stalled` · `Bench press · 3 weeks` · `Not reviewed` · `Week of Mon 30 Nov` · `Review now` · header chip `Offline` / `AI off` · card lines `Muscles ›` / `5 lifts up ›` (when a row repeats them).

Targets and actuals: the `sets a week planned` figure is a target of the plan, labelled `planned`; `2 of 4 days · 92% sets` stays the actual.

## A.9 Data needed (reuse first)

| Row | Existing function / service | New (pure unless noted) |
|---|---|---|
| Block done | `planTabView`, `planTabEditAction`, `openNextBlock` | |
| Catch up | `weekBehind`, `behindOfferShown`, `behindChoicesView`, `BEHIND_COPY`; the missed day's name from `weekPlanDays` (`DayStatus.missed`) or the missed tile's label | Today's `session.behind` is Today's service. **New wiring:** hand the same behind read to the Library read. `session.behind.builtIn` names the day the built-in offer builds and was not verified to be the missed day, so use the missed day's own name. |
| Changes | `services.libraryChanges.read()` → `LibraryChangesView` (`count`, `rowText`) | |
| Muscles | `services.planMuscles.gaps()` (key, lines), `planMusclesLine`, `muscleFlags`, `canRebalance` from `muscles()` | **New:** `planMuscles.summary()` returning `{ key, flags, canRebalance }` from one `read()` (today `line()`, `gaps()` and `muscles()` each call `read()` again) and a pure `muscleActionText(flags)` for the row's two lines |
| Deload coming | `pbDeloadWeeks`, `pbBlockWeekOf`, `PbBlockView`, `PB_BLOCK_COPY.deloadNote`, block week Mondays | One composed line `Week 6 is a deload` |
| Stalled | `services.blockProgress.thisBlock()`; `planLine()` returns only a string | **New:** `blockProgress.planSummary()` → `{ up, stalled, stalledNames }` (structured) |
| Review now | `services.weeklyReview.changesNow()` (coach status of the newest review), `status()` | **New:** `weeklyReview.reviewNow()` (review-now.md) |
| The group | | **New:** pure `planActionsView(input)` in `@fizz/domain` → ordered rows with `key`, `kind`, `title`, `sub`, `verb`, `target`, `surfaces: ('plan' \| 'today')[]`. One source for Plan and Today |

New component names (to add to design-system §9 when built; no new tokens): `PlanActionsGroup`, `PlanActionRow`. Tokens used: `color.bg.surface`, `color.accent.subtle`, `color.status.warning`, `color.text.primary`, `color.text.secondary`, `color.accent`, `radius.lg`, tabular numerals for counts and dates, touch targets 44 pt or more, 16 pt text or more.

## A.10 Acceptance checks (Plan)

1. With changes, a low muscle and a stalled lift, the group shows three rows in the order of §A.3, directly under the card and above `THIS WEEK`.
2. With none of them, no group is drawn and `THIS WEEK` sits where it does today.
3. `Biceps low` appears with `4 sets a week planned · aim 6–10` from the typical week: removing Upper B's biceps sets from the plan changes the number; logging or missing a session changes nothing in this row.
4. A missed day shows `Lower B missed · Catch up`; the row has no muscle word. Dismissing Today's behind row (✕) does not remove this row; a deload week, a pause, a workout finished today or an ill check-in does.
5. `Catch up` opens Today with the Usual / Longer choice and writes nothing; `Rebalance` opens the proposal and writes nothing; `Open` opens Changes.
6. The card's lines read `Muscles ›` / `5 lifts up ›` only while the matching row shows (if open question 2 is yes).
7. Offline: chip `Offline`; Changes, Muscles, Stalled, Deload rows show; `Review now` row is absent.
8. Every row is at least 44 pt tall; text is at least 16 pt; the verb is text, the warning is a triangle plus words.
9. Both themes; Dynamic Type at the largest size wraps without clipping a verb.

---

# B. Today: plan actions

## B.1 Purpose

**Question:** "Anything about the plan I should know before I lift?" It answers in one glance and never gets in the way of the one job of Today, starting the workout. **Primary action** of the screen is unchanged: `Start <day>` in the pinned dock.

Today is the home page and Today A is being built (`Start Upper B` in the dock, the behind row naming the missed day with a triangle, `Offline` / `AI off` chip in the header, 16 pt card text). These rows are added to it, small and quiet.

## B.2 Layout and placement

Today A, top to bottom: header (day, date, chip, ✦, mic) → `THIS WEEK` tiles → behind row (only when behind) → `UP NEXT` card → **`PLAN` actions (new)** → `RECENT` → pinned dock.

**Placement: below the Up next card, above Recent.** Reasons: (1) the card and the dock Start are the logging loop and keep their position; nothing is pushed down by a row that may or may not exist; (2) the rows read after the plan facts they relate to; (3) they load after the card (local reads, but never ahead of it). The behind row stays where D-behind put it, above the card, because it is about today's workout. Ben approved this placement (7 Dec).

```
┌──────────────────────────────────────┐
│ Thursday               Offline  ✦  🎤│
│ 10 December                          │
│ THIS WEEK        Plan week 5 of 6 › │
│ [M][T][W][T][F][S][S]                │
│ ⚠ 1 day behind · Lower B missed · Adjust today?  ✕ │   behind row (D-behind)
│ UP NEXT                              │
│ ┌──────────────────────────────────┐ │
│ │ Upper B                    Edit  │ │   name 22 pt bold
│ │ Overhead press          ~55 min  │ │   TL main lift · TR est. time
│ │ 5 exercises          Main Gym ⌄  │ │   BL exercises · BR gym picker
│ └──────────────────────────────────┘ │
│ PLAN                                 │
│ ✦ 3 changes · next week     Open ›  ✕│   row 1
│ ⚠ Biceps low             Rebalance › ✕│   row 2
│ ✦ 1 lift stalled              View › ✕│   row 3 (all rows shown)
│ RECENT ...                           │
├──────────────────────────────────────┤
│ [          Start Upper B            ]│
│ [      Start Empty Workout          ]│
└──────────────────────────────────────┘
```

Each row: a 52 pt rounded surface (`bg.surface`), icon, **one line** (title only; no second line), the verb at the right, and a 44 pt `✕`. They look like notification rows but are in-app content, never OS notifications (no push, ADR 0004).

## B.3 Which rows, the cap and the dedupe

- **Same rows, same order as the Plan group** (`planActionsView(...).filter(surface includes 'today')`), without two kinds:
  - **`Catch up` never appears on Today.** The behind row is its Today form (`1 day behind · Lower B missed · Adjust today?`). This is the dedupe rule: a missed day has exactly one Today surface, the behind row. When Ben dismisses the behind row (✕), nothing else on Today says "missed" that day; the Plan group still carries `Catch up`.
  - **`Review now` never appears on Today** (it is housekeeping, not a plan decision; it lives on Plan and Changes).
- Today's order: Block done, Changes, Muscles, Deload coming, Stalled.
- **No cap (Ben, 7 Dec).** Every row shows, on Plan and on Today. There is no `N more ›` row.
- **Up next card: four corners (Ben, 7 Dec: "a bit smaller if we split the text into 4 corners rather than a list").** Header row: day name (22 pt bold, wraps to 2 lines, then truncates) with the `Deload` pill and `Edit` (outlined accent, 44 pt, labelled `Edit Upper B`) on the right. Under it a 2 x 2 grid, no labels: top-left the main lift (17 pt, primary, wraps to 2 lines); top-right `~55 min` (secondary, tabular, never wraps); bottom-left `5 exercises` (secondary); bottom-right the gym picker `Main Gym ⌄` (a 44 pt button, max 180 pt, truncates with an ellipsis; full name in its VoiceOver label "Gym, Main Gym. Change"). Rows 32 pt except the 44 pt gym button. About 150 pt tall against about 210 pt for the old 4-row list. The words are values, not labels; the dropped labels ("Main lift", "Est. time") stay in VoiceOver. Values are targets (the plan), not results.
  - **Long names, 400 and 360 px:** "Upper B: heavy press and pull day" wraps to 2 lines beside Edit; "Single-arm Dumbbell Romanian Deadlift" wraps to 2 lines in the left column (time stays on one line at the right); "Riverside Community Leisure Centre" truncates in the gym button. At 360 px the left column narrows to about 190 pt; same rules.
  - **Dynamic Type large and above (AX sizes):** the grid collapses to one column in reading order (main lift, time, exercises, gym), left-aligned, so nothing truncates except the gym name; the card grows rather than clipping.
  - Rows below it (0, 1 or 3 plan rows) do not change the card. With 0 rows nothing is drawn between the card and `RECENT`.
- **Never while a workout is in progress** (Today shows Resume instead), with no plan, or while the plan is paused: none of the rows show.
- **Deload week:** rows show as they apply; `Deload coming` is not a row (the `Deload` chip on the card carries it).
- The card's own `✦ 1 change` chip (today's pre-start offer) is a different thing from `3 changes · next week`; the words `· next week` keep them apart.

## B.4 States

| State | Rows |
|---|---|
| **Normal** | All rows |
| **Deload** | As Normal, without Deload coming |
| **Behind** | Behind row above the card; rows below as Normal; no Catch up row |
| **No plan / paused / workout open** | None |
| **Nothing to do** | Nothing drawn (no empty header) |
| **Offline** | Rows unchanged; all are local reads. The header chip says `Offline`. Opening Changes, Rebalance or Muscles works offline |
| **AI off** | Rows unchanged; chip `AI off`; no coach text is generated here |
| **Loading** | The card and the dock draw first. The `PLAN` block appears when its reads settle; it sits below the card, so nothing above it moves. A failed read omits its own row only |
| **Dismissed** | The row is gone |

## B.5 Interactions: dismiss, seen

- **Tap a row:** its verb, the same destination as on Plan (Changes, Rebalance card, Muscles, This block, the strip's week 6, Start next block). Today's own navigation stack is used; back returns to Today.
- **`✕` (44 pt):** hides that row **until its key changes**, not just for the day (these are standing facts; a daily nag on the home page is the cost we avoid). Keys: Changes = review ID + `changesContentKey`; Muscles = `planMuscleKey` (changes only when the plan changes); Deload coming = plan ID + block week; Stalled = the set of stalled lifts; Block done = plan ID. Stored in the same place as the behind row's `dismissedOn`; it never touches plan data; the same rows stay on Plan, so nothing is lost.
- **No "seen on tap".** Opening a row's destination does not hide it; resolving it (apply, skip, rebalance) does, because rows are derived. Opening and leaving unresolved leaves it, which is honest.
- **No undo** is needed for a dismissal (it hides a reminder); it comes back when the key changes or on Plan any time.
- **VoiceOver:** each row one stop, with the custom action `Dismiss`.
- **Keyboard / voice:** none.

## B.6 Copy

`PLAN` · `3 changes · next week` · `Biceps low` · `Week 6 is a deload` · `1 lift stalled` · `Block done` with verb `Start next block` · verbs `Open` · `Rebalance` · `View` · accessibility `Dismiss`. Titles only (no second lines on Today); the numbers behind `Biceps low` are on Plan and in Why?.

## B.7 Data needed

`planActionsView(...)` (A.9) with `surface === 'today'`; Today's existing reads for the behind gate (`weekBehind`, `behindOfferShown`) so the rows know whether the behind row is showing; `services.libraryChanges.read()`, `planMuscles.summary()`, `blockProgress.planSummary()`, `planTabView` for block state; the dismissal record (new, device-local, next to `dismissedOn`). All local; none calls the coach.

## B.8 Acceptance checks (Today)

1. With three actions, Today shows all three and no `more` row; the Up next card and the dock are unchanged and no row appears above the card.
2. With a missed day, Today shows the behind row and **no** Catch up row; with the behind row dismissed there is still no Catch up row on Today and the Plan group still has it.
3. `✕` on `Biceps low` hides it on Today until the plan changes; it remains on Plan; no plan data changes.
4. During a workout, with no plan, or with the plan paused, no plan rows show.
5. Offline and AI off: rows still show and open; no spinner; chip as in Today A.
6. Start still takes one tap from the dock; rows load after the card and never delay it.
7. Rows are at least 44 pt (52 pt drawn) with a 44 pt `✕`; text at least 16 pt; status by icon plus words.

---

# C. Not grounded in real data

- All values (`3 changes`, `Biceps 4 sets a week`, `1 lift stalled`, `Bench press · 3 weeks`, dates, minutes) are example values.
- `blockProgress.planLine()` returns a string only, so `1 lift stalled · Bench press · 3 weeks` assumes a structured `planSummary()` that does not exist yet.
- `session.behind.builtIn` was not verified to be the missed day (options-7dec.md §7); the row uses the missed day's own name.
- Whether the behind gate (`behindOfferShown`) can be evaluated on the Library page without Today's session was not checked in code; the spec assumes the same inputs can be handed over.
- No timing of reading the group's six sources together was measured (each calls `read()` on the plan; `planMuscles` already reads three times for three methods).
- The prototype was not opened in a browser by me; JavaScript was checked by reading. Light-mode Direction D values are unreviewed.

# D. Decisions and open questions

Decided (Ben, 7 Dec): `Biceps low` with `4 sets a week planned · aim 6–10`; the header card's link lines go neutral while a row repeats the fact; plan rows below the Up next card on Today; `Review now` reviews the same week as the app-open review (v1).

Open:
1. **Up next corners.** The prototype shows Corners and the old List side by side (control "Up next"). Pick Corners and the List is deleted from the prototype and this spec. Recommendation: Corners.
2. **Which block?** I read "today ... the block" as the Up next card, the only stacked list on Today (four label/value lines). If you meant the plan summary card on Library › Plan (`Balanced · 6 weeks`, week line, `5 lifts up ›`, `Muscles ›`), the same four-corner idea fits it too; say so and I will do that one.
