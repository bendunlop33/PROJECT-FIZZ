# Plan builder B: one page, answers as rows

Status: **v2 visual redesign, 7 Dec 2026, for Ben's review.** Structure (option B, CHANGELOG 2026-12-07) is unchanged; the look is redrawn from the real app's screens (§0). Nothing built, nothing committed. Prototype v2: [prototypes/plan-builder-onepage-v2-7dec.html](prototypes/plan-builder-onepage-v2-7dec.html) (390 pt frame, Direction D dark tokens from `tokens.ts`, all values labelled example data, a `Compare with Library` view). The v1 prototype [prototypes/plan-builder-onepage-7dec.html](prototypes/plan-builder-onepage-7dec.html) is kept only for the diff.

Chosen from [options-7dec.md](options-7dec.md) §4 (option B). Size **L**; sliced in §8. Tokens and components: [design-system.md](design-system.md) (Direction D values as in `apps/mobile/src/theme/tokens.ts`).

> Ben, 22 Oct: "the plan should be built around goals etc." · 7 Dec: option B.

## 0. v2: what changed and why (7 Dec)

Ben liked the idea (answers as rows, the built week underneath) and not the design. Two comments, one earlier remark, and what each caused:

| Ben said | Cause in v1 | v2 change |
|---|---|---|
| (1) On `✓ Accept` / `✕ Reject` under `− Face pull`: "I don't understand what this is. Why is it standing out so much and bigger than everything else." | A two-segment control, 44 pt tall with filled segments and text, sat under the line and looked like the primary action. Nothing else on the page had a button that size except `Apply`. | **Change line = one 44 pt row of the day list**: the change in 16 pt text (`− Face pull`), then a bare tick and a bare cross (icon buttons, 44 x 44 hit area, 16 pt glyph, no fill, no border). The chosen one gets a small `bg.raised` disc. Same weight as the `⋯` button on a Library day row. It is never a button with a label. `Accept all` / `Reject all` become two underlined text links under the list (the `TextButton` look). Only `Apply plan` / `Apply changes` is a filled pill. VoiceOver keeps the words: `Accept change: − Face pull`. |
| (2) On the day cards: "This is all quite jumbled up and not clear and clean." Earlier: "looks different to the rest of the app". | Each day was a card with name, minutes, exercise count, three text values and three bars: five ideas per row. Rounded boxes inside a rounded box. Muscle bars repeated on every day. Spacing and sizes were invented in the mockup. | **The week is Library › Plan's flat day list**, same `DayRow`: mark, name, one grey line, date or minutes, chevron, 60 pt, hairline divider, on the canvas (no card). No bars, no counts on a day. Muscles are one line under the week (`Muscles · Biceps low ›`, as Library's `PlanMusclesLine`) and it opens the existing Muscles page. Answers use the `ChangePlanSheet` row (title, grey value, chevron) in one `Group`. Sheets are `BottomCard`. All text is the app's type tokens, nothing under 16 pt except the section label (13 pt, the design system's one exemption). |
| Liked the icons in the mockups, the real app lacks them | The v1 mockup invented icons. The tab bar is text-only (Direction D). | **Only icons the app already uses** (`apps/mobile/src/ui/Icon.tsx` names in use): `chevron.right`, `checkmark`, `xmark`, `wifi.slash`, `nosign`, `sparkles`, `exclamationmark.triangle`. No new icon is needed. Proposals if Ben wants more, none used: `calendar` is already used on coach cards (could mark the Days row); `scope` / `target` for Goal and `timer` for Length would be new. Recommendation: add none. Icons stay where they carry state (warning, offline, AI off, the tick and cross, the coach row). |

Other v2 simplifications that follow from the same rule (one idea per row, minimal copy):

- **Bottom bar is only the button.** The `4 days · ~230 min` / `Starts Mon 14 Dec` line is gone: the week's own header already says `4 days · ~220 min` (running: `2 of 2 accepted`).
- **`Apply to` is one row** (`Apply to` / `This week onwards ›`, opens an action sheet with the three scopes) at the end of the answers group, not a row of three chips.
- **The coach box is a row**, not a text field (`✦ Ask coach ›`, same as `ChangePlanSheet`). It opens the existing coach sheet with the plan as context (what §4.8 already said it did). No keyboard on this page, so the primary button never needs to dodge one.
- **Status is one line under the title** (`StatusLine` pattern: icon + words), not a chip in the top bar: `Offline · Not reviewed`, `AI off · Not reviewed`, or the stale warning with `Refresh`.
- **The muscle opens the existing page, not a new sheet** (was §2.1 / §4.3). See open question 1.
- **Week strip** is Library's `WeekStrip`, shown on a running plan only, between the answers and the week.
- **Done days are locked the way Library shows them**: green check, date, no chevron, no change line is editable except a `next week` line (rule 2 unchanged).

Unchanged: all five answers and what each sheet holds (§2.1), the states' behaviour (§3), the rules, data, slices (§8), reuse map (§6) and risks. Edits to those sections are marked inline `v2`.

### 0.0 Revision 2 (7 Dec, after Ben's comments on the v2 prototype)

| Ben said | Change |
|---|---|
| "Don't need these bullets; replace with Day column ... We don't need the days [Mon/Tue/Thu], can have session 1,2,3 etc as a column on the left." | **Session column.** Left column is the session number `1 2 3 4` (24 pt wide, tabular, grey). Done = a green check in that column (Library's real `DayRow` also shows a green check for done, so the family holds). Next = its number in accent, semibold. The ring marks and the `NEXT` tag are gone: the accent number is enough, and in a new plan nothing is next. Second line is only the main lifts (`Bench press, Row`): no weekday, no `Day 1`. Right: `~55 min`, or the date done (`30 Nov`) with no chevron and no tap (locked). The `Days` answer row still says `Mon Tue Thu Sat`. |
| (weekday on Set days plans) | The weekday moves into the **session sheet** (tap a not-done session: exercises, then `Weekday` chips on Set days plans). Library's `Move day` stays on Library. |
| "I don't know how this page comes into play w everything else." | New **Where this page sits** map (§0.3 and the top of the prototype): every entry, what it opens, where it exits, what it replaces. |

Library's real `DayRow` today still draws rings, the weekday line and `NEXT`. The prototype's compare view shows Library with the same column, as a proposal; changing Library is outside this task and Ben decides. If he declines, the builder keeps its column (it is a different job: sessions, not dates).

### 0.3 Where this page sits

```
 Today: Set up a plan ›  ─────────┐
 Library › Plan: Set up a plan ───┤                          ┌─> Apply plan / Apply changes
 Library › Plan: Block done ·     ├─> THIS PAGE ─────────────┤     -> Today, toast "Plan applied · Undo"
   Start next block › ────────────┤   new plan: "Plan"       ├─> Close -> where you came from
 Edit plan › Change plan ›        │   running: "Edit plan"   │     (new: draft kept; running: Discard?)
   Days and time / Goal ──────────┤   (Profile › Training    │
 Coach "build me a plan" ─────────┘    details > session too) └─ replaces: the three setup pages,
   (proposed, not in code)                                        PlanSetupScreen, the pages behind
                                                                  Change plan's Days and time / Goal
```

Entries are checked against `openPlanSetup` (Today, Library `Set up a plan`), `openNextBlock` (`Start next block`), `openPlanChange(planId, 'week' | 'goals')` (Change plan, and Profile › Training details). New plan vs running: `Set up a plan` and `Start next block` open a new plan (`Plan`); `Change plan` opens the running plan with changes to review (`Edit plan`). **Not confirmed in code:** the block recap's Apply opening this page, and the coach opening it pre-filled (the coach today proposes a plan card in chat; the builder is its offline fallback). Both are proposals. `Change plan` keeps its other rows (a day's exercises, Ask the coach, End plan). Title: the running page says `Edit plan` while the sheet that opens it says `Change plan`; see open question.

### 0.4 Revision 3 (7 Dec): Edit plan keeps every answer

Ben: "the plan builder doesn't have things like length of session". The running-plan view (`Edit plan`) now carries the **same five answer rows as a new plan** (`Goal`, `Days`, `Length`, `Block`, `Preferences`, plus `Lifts` when a lift needs checking), then `Apply to`, the week strip and the week. Each row shows its current answer (`Length` / `60 min · warm-ups full`) and opens the same sheet as in New plan. Changing an answer recomputes the plan and shows **proposed changes as quiet lines under the affected sessions** (tick / cross, scope under the answers, `Apply changes`); plan-level changes (`Plan 6 → 8 weeks`, `Sessions 4 → 5`) sit under the list. Done sessions stay locked; a change that reaches one reads `next week`. Time per session is the one `Session length` answer (the real builder has no per-day time question; each session's own `~min` is an estimate and moves with it). The prototype's sheets are live: try `Length` on `Running plan`.

**Every question the real builder asks, and where it lives (both views).** Source: `PlanSetupScreen` question labels (`C.length` ... `C.setsPerWeek`) and plan-builder.md.

| Real question (PlanSetupScreen) | Row / sheet, New plan and Edit plan |
|---|---|
| Plan length (`C.length`, 4 / 6 / 8 / 12 weeks) | `Block` / Plan length |
| What to expect in N weeks (`C.expect`) | `Block` / What to expect (est.) |
| Effort (`C.effort`) | `Goal` / Effort |
| Main focus (`C.focus`) | `Goal` / Main focus |
| Any priorities? (`C.priorities`, up to 2; Specific) | `Goal` / Any priorities? |
| Abs sets a week (`Sets per week` table, Abs `Change`) | `Goal` / Abs sets a week |
| Sessions a week (`C.sessions`) | `Days` / Sessions a week |
| Session length (`C.minutes`, 30 to 60, Other 15 to 180) | `Length` / Session length |
| Split (`C.split`, rotation note) | `Days` / Split |
| Days: Any / Set days and the weekday chips (`C.days`) | `Days` / Days, Weekdays; one session's weekday also in its session sheet |
| Other training (`C.other`, sport days, long run) | `Days` / Other training |
| Supersets (`C.supersets`) | `Length` / Supersets |
| Warm-ups (`C.warmups`) | `Length` / Warm-ups |
| Gym (`C.gym`) | `Length` / Gym |
| Likes, by muscle (`C.likes`) | `Preferences` / the "I like" groups |
| Not preferred (`C.notPreferred`) | `Preferences` / Not preferred |
| Check your lifts (`needsCheck`, `Still right` / `Edit`, add a lift) | `Lifts` row (sheet); first step on a new plan when needed |
| Lift balance table (`C.balance`) | `Lifts` sheet (read-only) |
| Apply to (this week onwards / from week N / only week N) | `Apply to` row, running plan only |
| Held-for-pain note (`heldForPain`) | Status line under the title when true (unchanged copy) |

Open gaps in the **prototype only** (sheets are simplified, the real ones keep every option): `Specific ＋ Add` priorities, the `Other` weekday pickers, Not preferred add, Lift balance rows, add-a-lift. The spec requires them; none is dropped.

### 0.1 Reuse map: v2 screen part to real component

| v2 part | Real component (exact reuse) |
|---|---|
| Screen shell, 20 pt margin, 20 pt gaps, pinned bar | `Screen` with `footer` (`BottomBar`, canvas, no rule) |
| `Close` | `TextButton` tone secondary |
| Title | `AppText` `title1` (30/36) |
| Answer rows and `Apply to` | `Group` + the `row()` of `ChangePlanSheet` (52 pt min, body title, callout grey value, `chevron.right` 14 pt `text.tertiary`) |
| Status line | `StatusLine` (`wifi.slash` / `nosign` / `exclamationmark.triangle`) + `TextButton` `Refresh` |
| `YOUR WEEK` and its right-hand text | `Eyebrow` + callout `text.secondary` (Library's `listTitle` / `listMeta`, 36 pt header) |
| Day rows | `YourPlanBlock.DayRow` and `Mark` (60 pt, 24 pt mark, `Next` tag, callout grey sub line, trailing callout) minus the swipe and `⋯` (not needed here) |
| Change line | new small `ChangeLine` using `AppText` callout + two 44 pt `Pressable` icon buttons (`Icon` `checkmark`, `xmark`); the nearest existing pattern is `TweakRow`'s `TextButton` beside a title |
| `Accept all` / `Reject all` | two `TextButton` tone secondary |
| Muscles line | `PlanMusclesLine` (44 pt, callout grey, chevron) |
| Week strip | `WeekStrip` (week labels there are 12 pt; the prototype draws them at 16 pt to hold the floor, recommend the component is raised too) |
| Coach row | `ChangePlanSheet` Ask-the-coach row (`sparkles`); disabled: `nosign` and `Ask coach · AI off` |
| Sheets | `BottomCard` (title2, callout result line, `Chip` size `min` choices, footer `TextButton` `Done`) |
| `Apply plan` / `Apply changes` / `Refresh` | `PrimaryButton` (60 pt pill), the only one on the screen |
| Check your lifts | existing page; `Continue` is the `PrimaryButton` |

### 0.2 Side by side: Library › Plan (real) and the builder (new)

Both are on the canvas, 20 pt margin, with the same four parts in the same order. The builder swaps the header card for a title and the answers group, and drops `Edit plan` for `Apply changes`. Open the prototype's `Compare with Library` button to see the two at 390 pt.

```
LIBRARY > PLAN (real, YourPlanBlock)        BUILDER (new, running plan)
┌───────────────────────────────┐          ┌───────────────────────────────┐
│                               │          │ Close                         │
│ ┌───────────────────────────┐ │          │ Edit plan                     │
│ │ Muscle · 6 weeks       ⋯  │ │          │ ┌───────────────────────────┐ │
│ │ Week 3 of 6 · ends Sun 6D │ │          │ │ Goal                      │ │
│ │ ▇▇ ▇▇ ▇▇ ▁▁ ▁▁ ┄┄         │ │          │ │ Balanced · Standard     › │ │
│ │ 4 days/wk │ ~55 min │ Std │ │          │ │ Days                      │ │
│ │ Muscles · Biceps low    › │ │          │ │ Mon Tue Thu Sat · U/L   › │ │
│ └───────────────────────────┘ │          │ │ Length / Block / Prefs  › │ │
│                               │          │ │ Apply to                  │ │
│ THIS WEEK            2 of 4   │          │ │ This week onwards       › │ │
│ ✓ Upper A                     │          │ └───────────────────────────┘ │
│   Mon · Bench press, Row      │          │ ▇▇ ▇▇ ▇▇ ▁▁ ▁▁ ┄┄  (week strip) │
│                  Mon 30 Nov   │          │                               │
│ ✓ Lower A                     │          │ YOUR WEEK     2 of 2 accepted │
│   Tue · Squat, RDL  Tue 1 Dec │          │ ✓ Upper A       Mon 30 Nov    │
│ ② Upper B  NEXT               │          │ ✓ Lower A        Tue 1 Dec    │
│   Thu · OHP, Pulldown ~58 min›│          │     Calf raise 3 → 4          │
│ ○ Lower B                     │          │     next week        ✓  ✕     │
│   Sat · Deadlift   ~52 min  › │          │ ② Upper B  NEXT   ~58 min   › │
│                               │          │     − Face pull      ✓  ✕     │
│ ┌───────────────────────────┐ │          │ ○ Lower B         ~52 min   › │
│ │        Edit plan          │ │          │ Accept all   Reject all       │
│ └───────────────────────────┘ │          │ Muscles · Biceps low        › │
│   (outline pill)              │          │ ┌───────────────────────────┐ │
│                               │          │ │ ✦ Ask coach             › │ │
└───────────────────────────────┘          │ └───────────────────────────┘ │
                                           │ [        Apply changes      ] │
                                           └───────────────────────────────┘
```

What is deliberately the same: the day row (mark, name, grey line, date or minutes), the `Next` tag, the week strip, the muscles line, the grouped rows with chevrons, text sizes and dividers. What differs, and only because the job differs: answer rows instead of the header card; tick and cross under changed days; one filled button.

## 1. Purpose

**Question it answers:** "What week does this give me, and what do I change to get the week I want?"

**Single primary action:** `Apply plan` (new plan) or `Apply changes` (running plan). Always visible in the bottom bar, above the keyboard when the coach box is focused.

Answers are five rows. Each row shows its answer in one line and opens a small sheet. The built week sits underneath and re-draws as answers change, so the cost of a choice (a fifth day, a longer session) is visible at once, not after a last page.

### 1.1 Which D7 decisions (22 to 23 Oct) this replaces, and which stay

| D7 / plan-builder.md decision | Under the one page |
|---|---|
| "Build plan at any step" (every setup page has `Build plan` beside `Next`) | **Replaced.** The page is always built from the current answers (✦ answers at first). There is no `Build plan` button. |
| Flow Check your lifts → Gym goals → Your week → Your plan, no step counter | **Replaced** by Check your lifts (only when needed) → the one page. Still no step counter. |
| Three question pages (Gym goals, Your week, Your plan) | **Replaced** by five rows with sheets. Every question and option moves, none is dropped (§3.3 maps each). |
| Your plan rows `Goals ›`, `Week ›`, `Any preferences ›` open pages with `‹ Your plan` / `Done` | **Replaced** by the five rows opening sheets with `Done`. The "only its own back control" rule is satisfied by the sheet. |
| `Sets per week` table with ↓ marks and `Abs: N sets a week · Change` | **Replaced.** Sets per week becomes the one muscle count (§3.5); Abs moves into the Goal sheet. |
| Changes **card** with `✓ Accept` / `✕ Reject` and `Apply to` (D-editplan, 26 Oct) | **Moved, same behaviour.** Each change is a line under its day in the week; `Apply to` sits under the week. `Accept all` / `Reject all`, the three scopes, one versioned write and Undo are unchanged. |
| ✦ answers start selected; each keeps its ✦ | **Stays.** ✦ is shown on the option inside each sheet. |
| Any preferences is optional, not a step; `Done` rebuilds | **Stays** as the `Preferences` row. |
| Other training is on Your week as chips | **Stays**, inside the Days sheet. |
| Check your lifts only when needed; `Still right` / `Edit`; est. labels (D6) | **Stays unchanged.** |
| One back control on the plan you have; no day-chip row; no Swap day; Previous plans with Start again; one split source | **Stays.** (`Move day` stays on Library › Plan's row swipes and day sheet, not here.) |
| D4 back-offs, D5 rear delts under Back, D6 stale-lift rule, D1/D3 | **Stay** (engine, not screens). |
| Never changes weeks done or this week's done days (rule 2) | **Stays.** |
| Draft persists across restarts for a new plan | **Stays**, by saving on each sheet's `Done` (§4.5). |
| An edit in progress is not kept across a force-close (running plan) | **Stays** (known limitation, plan-builder.md V6 note). |

Not touched: Library's `Change plan` sheet keeps its rows; its `Days and time` and `Goal` rows open this page with the matching sheet already open (`openPlanChange(planId, 'week' | 'goals')` already exists). `A day's exercises` and the duplicate route it makes to the day editor are left as they are (not part of option B).

## 2. Layout (v2)

Top to bottom, iPhone 390 pt wide, 20 pt side margins, dark (Direction D is dark only). Built from the §0.1 components.

1. `Close` (text link, left). Title `Plan` or `Edit plan`.
2. **Status line** (only when true): `Offline · Not reviewed` (`wifi.slash`), `AI off · Not reviewed` (`nosign`), or `Out of date. Nothing changed.` + `Refresh` (`exclamationmark.triangle`, `status.warning`). Offline wins over AI off; stale can sit above either.
3. **Answers group:** `Goal`, `Days`, `Length`, `Block`, `Preferences` (value under each, e.g. `4 days · Upper / Lower · any days`); `Lifts` / `1 to check` with a warning triangle only when a lift needs checking; running plan: `Apply to` / `This week onwards`.
4. **Week strip** (running plan only).
5. **YOUR WEEK** header, right text `4 days · ~220 min` (new), `2 of 2 accepted` (running with changes) or `Updating`.
6. **Day list**, flat, as Library. Rest days are not listed (Library does not list them; a Set days plan shows the weekday in the grey line). A change is a line under its day (below).
7. `Accept all` · `Reject all` (running with changes).
8. **`Muscles · Biceps low ›`** (or `Muscles · all in range ›`).
9. **Coach row** `✦ Ask coach ›`.
10. **Bottom bar:** the one `PrimaryButton`.

```
┌──────────────────────────────────────┐
│ Close                                │
│ Plan                                 │
│ ⚠ Offline · Not reviewed             │   only when true
│ ┌──────────────────────────────────┐ │
│ │ Goal                             │ │
│ │ Balanced · Standard            › │ │
│ │ Days                             │ │
│ │ 4 days · Upper / Lower · any…  › │ │
│ │ Length / Block / Preferences   › │ │
│ │ ⚠ Lifts   1 to check           › │ │   only when true
│ └──────────────────────────────────┘ │
│ YOUR WEEK            4 days · ~220 min│
│ 1  Upper A                  ~55 min ›│
│    Bench press, Row                  │
│ ──────────────────────────────────── │
│ 2  Lower A                  ~55 min ›│
│    Squat, Romanian deadlift          │
│ …                                    │
│ Muscles · Biceps low               › │
│ ┌──────────────────────────────────┐ │
│ │ ✦ Ask coach                    › │ │
│ └──────────────────────────────────┘ │
│ [            Apply plan             ]│
└──────────────────────────────────────┘
```

A change under its day (running plan; the line lines up with the day's name, 36 pt in):

```
 3  Upper B                    ~58 min ›      (3 in accent: next)
    Overhead press, Pulldown
    − Face pull                  ✓   ✕      accepted: ✓ has a small disc
 ✓  Lower A                      1 Dec        (green check: done, locked)
    Squat, Romanian deadlift
    Calf raise 3 → 4 next week   ✓   ✕
 Accept all   Reject all                     (text links)
```

A rejected line is struck through and grey with the ✕ disc. Tick and cross are 44 x 44 hit areas with a 16 pt glyph and no border; nothing about them is larger than a day row's chevron area.

Everything below in this section up to §2.1 is the **v1 layout, superseded**, kept for the diff.

### 2.0 v1 layout (superseded)

Top to bottom, iPhone 390 pt wide, 20 pt side margins, dark default.

1. **Top bar** (44 pt): `Close` left; right, the status chip (`Offline` with a no-signal icon, or `AI off`, never both; Offline wins). No chip when the coach is reachable.
2. **Title:** `Plan` (new) or `Edit plan` (running). 28/34, one line.
3. **Banners (only when true):** stale: `Out of date. Nothing changed.` + `Refresh`. Warning-level, icon + text. Not reviewed: dashed tag `Not reviewed · Offline` or `Not reviewed` (AI off).
4. **Answer rows** (grouped card, rows 56 pt min, chevron):
   - `Goal`  `Balanced · Standard` (adds `· Back priority` when picked)
   - `Days`  `4 days · Upper / Lower · any days` (Set days: `Mon Tue Thu Sat`)
   - `Length`  `60 min · warm-ups full` (adds `· supersets` when on)
   - `Block`  `6 weeks · deload week 6`
   - `Preferences`  `None` (or `3 set`)
   - When answers make a lift need checking (`pbNeedsLiftCheck` flips true after a change): a sixth quiet row `Lifts` `1 to check`, opening Check your lifts as a sheet. Absent otherwise.
5. **Your week** (section label `YOUR WEEK`, right side `4 days · ~230 min`): the split name under it (`Upper / Lower`), then the day rows. Set days plans show seven lines (rest days as one 44 pt `Rest` line); Any days plans show `Day 1` … `Day N`. A day row: day name, `~55 min · 5 ex`, then its three biggest muscles as text and a short bar each (`Back 7`, `Chest 6`, `Shoulders 4`; bar fills to the 8-set session cap; a group above 8 gets a warning icon). A done day (running plan) reads `✓ Done` and is not editable.
6. **Muscles line** under the week: `Muscles · Biceps low ›` (or `Muscles · all in range ›`), with `4 sets a week planned · aim 6–10` underneath when low (§3.5). Opens the Muscles sheet.
7. **Running plan only:** the week strip (compact chips, done / this week / deload `↓`), then under the week the **scope**: `Apply to` with `This week onwards`, `From week 5`, `Only week 5` (N = the strip's selected week, never before this week), and `Accept all` / `Reject all` text buttons.
8. **Coach box:** one text field, `Ask coach to change`. Disabled with `Ask coach · AI off` or `Ask coach · Offline` when the coach can't be reached.
9. **Bottom bar** (pinned): one line, left `4 days · ~230 min`, right `Starts Mon 14 Dec` (running: `2 of 3 accepted` · `From this week`). Under it the primary button: `Apply plan` / `Apply changes` (60 pt). With the keyboard up the line collapses and only the button remains above the keyboard.

```
┌──────────────────────────────────────┐
│ 9:41                              5G │
│ Close                       Offline  │   chip only when needed
│ Plan                                 │
│ ┌──────────────────────────────────┐ │
│ │ Goal         Balanced · Standard ›│ │
│ │ Days   4 days · Upper / Lower ·… ›│ │
│ │ Length        60 min · warm-ups… ›│ │
│ │ Block     6 weeks · deload wk 6  ›│ │
│ │ Preferences                None  ›│ │
│ └──────────────────────────────────┘ │
│ YOUR WEEK            4 days · ~230 min│
│ Upper / Lower                         │
│ ┌──────────────────────────────────┐ │
│ │ Mon  Upper A        ~55 min · 5 ex│ │
│ │      Back 7 ▇▇▇▇▇▇▇ Chest 6 ▇▇▇▇▇▇│ │
│ │      Shoulders 4 ▇▇▇▇             ›│ │
│ │ Tue  Lower A ...                  │ │
│ │ Wed  Rest                         │ │
│ │ ...                               │ │
│ └──────────────────────────────────┘ │
│ ⚠ Muscles · Biceps low             › │
│   4 sets a week planned · aim 6–10   │
│ [ Ask coach to change              ] │
├──────────────────────────────────────┤
│ 4 days · ~230 min     Starts Mon 14 Dec│
│ [            Apply plan             ]│
└──────────────────────────────────────┘
```

Running plan, the week with changes (lines sit under their day; `next week` tags the lines for a done day):

```
 Thu  Upper B          ~58 min · 6 ex
      + Hammer curl 2
      [ ✓ Accept ] [ ✕ Reject ]
 Tue  Lower A  ✓ Done
      Calf raise 3 → 4   next week
      [ ✓ Accept ] [ ✕ Reject ]
 Apply to  [This week onwards][From week 5][Only week 5]
 Accept all · Reject all
```

### 2.1 The five sheets

Each is a bottom sheet (medium detent, grows to large at Dynamic Type AX sizes), title, controls, a one-line live result, and `Done` (44 pt). Edits apply live and the week redraws behind the sheet; swiping down is `Done`. Nothing is written by a sheet except the draft save in §4.5.

| Sheet | Contents (every question from Gym goals and Your week) |
|---|---|
| **Goal** | Main focus (Strength / Muscle / ✦ Balanced / Fitness, each with ⓘ). Effort (Maintain / ✦ Standard / Push, ⓘ). Any priorities? (✦ answer preselected; chips for Chest, Back, Shoulders, Legs, Arms, Core, up to 2; `Specific ＋ Add` up to 4). Abs sets a week (0, 6, 10, 14, 18, ✦ on the plan's pick). Result line: `Balanced · Standard · Back priority`. |
| **Days** | Sessions a week (2 to 7, ✦). Days: `Any days` (default) / `Set days` with weekday chips. Split (✦ pre-selected; Push/Pull/Legs, Upper/Lower, Full body, Chest/Legs/Shoulders/Back, with the rotation line `Rotates: next week starts Legs`). Other training chips (tap to add, again for ★, again to remove) with their day rows. Result line: `4 days · ~230 min`. Under 2 days: `Pick 2 days or more` (warning, Apply disabled). |
| **Length** | Session length (30 to 60 in 5 steps + Other, 15 to 180). Warm-ups (Full / Short / None). Supersets (No / Yes). Gym (current gym, one box). Result line: `60 min · ~230 min a week`. |
| **Block** | Plan length (4 / ✦ 6 / 8 / 12 weeks). The deload week(s) in words. `What to expect in 6 weeks`: table `Lift · kg × 6 now · Week 6 est.` (unit named once in the header; est. on every value). |
| **Preferences** | The Any preferences questions as today (Chest, Legs, Back, Shoulders; Other lists; `Others I like ＋ Add`); this sheet opens at large detent. `Done` rebuilds the plan (a running plan: as changes to review). |

### 2.2 Check your lifts

Unchanged page, shown first only when `session.needsCheck` is true. Its primary button is `Continue` (was `Next` / `Build plan`); `Continue` opens the one page. The page's `Lifts` row (above) re-opens it later.

## 3. States

### 3.1 The page

| State | What shows | Transition |
|---|---|---|
| **Loading** | Top bar with `Close` at once; after `timing.placeholderDelay`, static placeholder blocks for the rows and week (no shimmer). Never a blank page with no way out. | → Normal when `planBuilder.open` resolves |
| **Normal (new plan)** | Rows + week + muscles line + coach box + `Apply plan` | Answer sheet `Done` → stays Normal; week redraws |
| **Rebuilding** | After an answer change, the previous week stays on screen, dimmed to 60 % with the text `Updating` in the week header (`aria-busy`). Taps are never blocked. | → Normal when the build returns |
| **Running plan** | `Edit plan`; rows hold the plan's answers; week strip; changes as lines; scope; `Apply changes` disabled until `PlanEditView.canApply` | Accept / Reject toggles recompute the muscles line and bar |
| **No changes yet (running)** | Week with no lines; bottom line `No changes`; button disabled | An answer change creates lines |
| **Too short** | New length shorter than the week the plan is in: warning `Plan can't end before week 5` (PB_EDIT_COPY.tooShort), Apply disabled | Lengthen the Block |
| **Fewer than 2 days** | Warning `Pick 2 days or more`, week empty, Apply disabled | Pick days |
| **Empty build** | `save()` refuses an all-empty build (`reason: 'empty'`): `Nothing fits. Change days or length.` Apply disabled | Change answers |
| **Offline** | Chip `Offline`; tag `Not reviewed · Offline`; coach box disabled `Ask coach · Offline`. Rows, sheets, week, Accept / Reject, Apply, Undo all work (the engine and every write are local, rule 1). | Back online: chip clears, box enables |
| **AI off** | Chip `AI off`; tag `Not reviewed`; coach box disabled `Ask coach · AI off`. Everything else works. | Connect AI: clears |
| **Stale** | Banner `Out of date. Nothing changed.` + `Refresh`; primary button reads `Refresh` | `Refresh` re-opens the session, keeps the answers where the plan still allows them, and resets Accept / Reject to accepted. Apply is never applied to the newer state (rule 5) |
| **Apply failed** | Toast `Couldn’t apply. Try again.`; the draft is kept (a new plan: `Continue last draft` on the next open) | Retry uses the same op ID |
| **Applying** | Button shows `Applying…`, disabled, ≤ 1 s typical | → Today with the Undo toast |
| **Applied** | Today with toast `Plan applied · Undo` (new) or `Plan updated · This week onwards · Undo` (running). Existing 4 s Undo toast. | Undo → previous setup exactly (`undo` / `undoEdit`), refused if changed since |
| **Discard?** | `Close` on a running plan whose answers differ from the plan: sheet `Discard changes?` `Discard` (destructive) / `Keep editing`. New plan: closes (the draft is saved). | |

### 3.1a v2 states as drawn (prototype buttons in brackets)

| State | What differs from the plain page |
|---|---|
| **New plan** [New plan] | Five answers (+ `Lifts` row if needed), week of `~min` rows, `Muscles` line, coach row, `Apply plan`. |
| **Running, 2 proposed changes** [Running plan] | `Edit plan`, `Apply to` row, week strip, `2 of 2 accepted`, tick / cross lines under `Upper B` (`− Face pull`) and the done `Lower A` (`Calf raise 3 → 4 next week`), `Accept all` / `Reject all`, `Apply changes` (disabled at 0 accepted). Done days: green check, date, no chevron. |
| **Check lifts** [Check lifts] | The existing page: `Check your lifts`, each lift with `est.` load, `Still right` / `Edit`, `Continue`. The page's `Lifts` row returns here. |
| **Offline** [Offline] | Status line `Offline · Not reviewed`; coach row greyed `Ask coach · Offline` with `nosign`, no chevron. Everything else works. |
| **AI off** [AI off] | Status line `AI off · Not reviewed`; coach row `Ask coach · AI off`. |
| **Stale** [Stale] | Warning line `Out of date. Nothing changed.` + `Refresh`; the primary button also reads `Refresh`. |
| **Updating** [Updating] | The week stays, dimmed to 60 %, header right text `Updating`; taps never blocked. |

### 3.2 Answer rows and sheets

Row states: default; ✦ is not shown on the row (kept to the sheet). A row whose answer produced a warning shows the warning icon before its value (`Days`: `Pick 2 days or more`). A row never greys out.

### 3.3 Where each existing question lives

Plan length → Block. Effort, Main focus, Any priorities?, Specific, Abs → Goal. Sessions a week, Days (Any / Set), Split, Other training → Days. Session length, Warm-ups, Supersets, Gym → Length. What to expect → Block. Any preferences → Preferences. Check your lifts → first step and `Lifts` row.

### 3.4 Changes (running plan)

Each line is a `PbChangeItem` (`add`, `remove`, `sets`, `focus`, `day`, `gone`) shown under its day by `dayIndex`. A `gone` day appears dimmed and struck through with `removed`. Lines for a day already done this week carry the tag `next week` and are Accept / Reject like the others (rule 2: the change reaches that day from next week). Accepted lines are the default (D-editplan). `Accept all` / `Reject all` act on every line.

### 3.5 The muscle count (one count, not two)

**Finding.** Today's builder prints `Sets per week` from `PbPlan.weekly` / `ranges` / `short` (indirect work counted as half sets, floored; `volumeRows` in `plan-builder-view.ts`). Library's `Muscles · Biceps low` and Plan › Muscles use **direct** working sets against `directRange` (Balanced 6 to 10, 4 to 8 when other lifts assist, priority 10 to 20). These can disagree for the same plan: Arms can read "12" in the builder while Library says Biceps low. Ben decided one muscle count on 1 Nov. The one-page builder therefore:

- computes its muscle line and bars from `plannedMuscleSets` / `muscleFlags` / `planMusclesLine` / `dayChips` over the built days (the Plan › Muscles count), and
- drops the half-credit `Sets per week` table (`volumeRows`) from the page. The Muscles sheet shows the same ten bars as Plan › Muscles, with the same Why? text (`muscleWhyText`).

The builder-side flag reads the plan's **typical week** exactly as Library does. It says nothing about sessions done or missed (see [plan-home-actions.md](plan-home-actions.md) §A.5 for the wording and why the two must stay apart).

Rebalance is not offered inside the builder (the builder itself is the rebuild). After Apply, Plan › Muscles keeps `Rebalance`.

## 4. Interactions

1. **Row tap** opens its sheet. **Sheet controls** apply live; `Done` or swipe-down closes. A control change is one tap, one redraw.
2. **Day row tap** opens the day sheet: exercises with sets × reps and loads, each load labelled `target`; a load from a similar lift or an entered set also carries `est.` (rule 6, `row.est`). Main lift bold. Actions: `Open in builder ›` (today's rule; carries the day's template). Done days: `Done`, read-only.
3. **Muscles line tap** (v2) opens the existing Plan › Muscles page for the built week (ten bars, `Why?`), read-only in the builder. See open question 1.
4. **Tick / cross** (v2) are two bare icon buttons per line (44 x 44, `aria-pressed`); the chosen one has a small disc, a rejected line is struck through. The header text (`2 of 2 accepted`) and the muscles line update. No Undo needed (nothing written); Apply has Undo. `Apply to` opens an action sheet with the three scopes.
5. **Scope** (`This week onwards` default, `From week N`, `Only week N`): N follows the week strip's selection; choosing a strip week changes the labels.
6. **Apply plan** = `planBuilder.save` (open plan, op ID) then `planBuilder.apply` (op ID, `mode: 'replace'`), run in one tap. **Apply changes** = `applyEdit` (one versioned, idempotent write). A double tap replays the same op ID. Undo is the toast's, 4 s, as built.
7. **Draft save (new plan).** Each sheet's `Done` calls `save` with an op ID derived from the answers (`deriveId(stableStringify(answers))`), so a force-close keeps the page via `lastDraft` / `Continue last draft`. No save while a sheet is open and none for a build that did not change the days.
8. **Coach row (v2: a row, not a text field).** In S4 it opens the coach sheet (focused) with the plan as context. Before, it sent the words to the existing coach sheet with the plan as context (the route `Change plan › Ask the coach` already uses). It never applies anything: the coach's change comes back as a proposal (rule 3). An in-page "answers patch" tool does not exist yet (see §9).
9. **Keyboard.** Only the coach box and `Other` (session length, custom days) use the keyboard. The primary button stays above it. `Done` on the keyboard bar closes it and keeps what was typed, logging nothing.
10. **Voice.** No in-app voice command on this page (voice.md covers workouts). The keyboard's dictation key works in the coach box. VoiceOver: each row reads `Goal, Balanced, Standard. Opens a sheet`; each day row reads its minutes and muscles in words; Accept / Reject are one segmented control per line; the status chip is read first.
11. **Undo paths:** Apply plan / Apply changes (toast). A sheet edit is undone by changing it back (no destructive step).

## 5. Copy

**v2 changes to the table below:** no `Starts Mon 14 Dec`, `N days · ~M min` or `From this week` in a bottom line (they are gone; the week header carries the numbers). `✓ Accept` / `✕ Reject` become glyphs only, with VoiceOver names `Accept change: …` / `Reject change: …`; `Accept all` / `Reject all` stay as words. New: `Apply to` / `This week onwards` row; `✦ Ask coach`; status lines `Offline · Not reviewed`, `AI off · Not reviewed`. `Muscles` opens the existing page. Everything shown is a target or an estimate (`~` minutes, `est.` loads) until applied.

Values are targets or estimates until applied; the page never shows an actual result.

| Place | Text |
|---|---|
| Title | `Plan` · `Edit plan` |
| Rows | `Goal` · `Days` · `Length` · `Block` · `Preferences` · `Lifts` |
| Row values | `Balanced · Standard` · `4 days · Upper / Lower · any days` · `60 min · warm-ups full` · `6 weeks · deload week 6` · `None` · `1 to check` |
| Week | `YOUR WEEK` · `4 days · ~230 min` · `~55 min · 5 ex` · `Rest` · `Day 1` |
| Muscles | `Muscles · Biceps low` · `Muscles · all in range` · `4 sets a week planned · aim 6–10` |
| Changes | `+ Hammer curl 2` · `Calf raise 3 → 4` · `− Face pull` · `next week` · `removed` · `✓ Accept` · `✕ Reject` · `Accept all` · `Reject all` |
| Scope | `Apply to` · `This week onwards` · `From week 5` · `Only week 5` |
| Bottom | `4 days · ~230 min` · `Starts Mon 14 Dec` · `2 of 3 accepted` · `From this week` · `Apply plan` · `Apply changes` · `Applying…` |
| Status | `Offline` · `AI off` · `Not reviewed · Offline` · `Not reviewed` |
| Coach box | `Ask coach to change` · `Ask coach · AI off` · `Ask coach · Offline` |
| Warnings | `Pick 2 days or more` · `Nothing fits. Change days or length.` · `Plan can't end before week 5` |
| Stale / errors | `Out of date. Nothing changed.` · `Refresh` · `Couldn’t apply. Try again.` |
| Toasts | `Plan applied · Undo` · `Plan updated · This week onwards · Undo` · `Undone` |
| Discard | `Discard changes?` · `Discard` · `Keep editing` |
| Lifts | `est.` on every estimated load; `Still right` · `Edit` · `Use` · `Other lift` · `Enter a set` (unchanged) |

Labels: minutes per day and per week are estimates (`~`); session length and sets are targets; `kg` values in the day sheet are `target`; est. loads add `est.`.

## 6. Data needed (reuse these; new code is marked **new**)

| Part | Reads | Notes |
|---|---|---|
| Session, answers, ✦ defaults | `services.planBuilder.open({ fromPlanId?, editPlanId? })` → `PlanBuilderSession` (`answers`, `needsCheck`, `lifts`, `expect`, `prefSuggestion`, `running`); `pbDefaultAnswers`; `pbNeedsLiftCheck` | Reused whole. |
| The built week | `session.build(answers)` → `PbPlan` (`days[].minutes`, `exercises`, `weekday`, `focus`, `cap`, `warmupS`; `split`; `nextWeekStarts`) | One estimate everywhere (`estimateBuilderSeconds`, `rebalanceDayMinutes`). Split text from `pbNextWeekStarts` and the engine split table. |
| Muscle bars, count, line | `dayChips`, `plannedMuscleSets`, `muscleFlags`, `planMusclesLine`, `rangesOf`, `directRange`, `muscleWhyText`, `planMusclesView` | Needs the built days as `PlanMuscleDay[]`. The mapping `slotRows` is private in `plan-muscles-service.ts`; **new:** move it to `@fizz/domain` as a pure helper so both read the same rows. |
| Running preview | `session.running.preview(answers, rejected, scope)` → `PlanEditView` (`items`, `accepted`, `counted`, `views`, `changed`, `tooShort`, `canApply`) | **New (additive):** return each item's `dayIndex` and `kind` (the domain `PbChangeItem` already has them; the service maps them away) so lines sit under their day without parsing text. |
| Week strip / block | `planTabChips`, `planWeekStrip`, `pbBlockWeekOf`, `PbBlockView`, `pbDeloadWeeks` | |
| Write new plan | `planBuilder.save(session, answers, draft, opId)` then `planBuilder.apply({ planId, versionN, expectedVersion, opId })`; `planBuilder.undo` | Apply plan runs both; failure after `save` leaves an open draft. |
| Write running plan | `planBuilder.applyEdit(session, answers, rejected, scope, opId)`; `planBuilder.undoEdit` | Stale refusal: `PLAN_COPY.stale` (`Out of date. Nothing changed.`). |
| Check your lifts | `PbLiftStart`, `pbNeedsLiftCheck`, existing page | Unchanged. |
| Status | `services.builderCoach.status()` (`BuilderCoachReach`), `BUILDER_STATUS_WORD` | Offline wins over AI off. |
| Draft | `session.lastDraft`, `session.draft` | |
| Row text | **new** pure `builderRowsView(answers, plan)` building the five one-line values (reuses `goalsRowValue`, `weekRowValue` logic) | |

## 7. Acceptance checks

1. Opening `Plan` with no history shows the five rows with the ✦ answers and a built week; no `Build plan` and no step counter exist anywhere.
2. Changing Days from 4 to 5 in its sheet redraws the week behind the sheet within the build budget (§9) and the bottom line shows the new `N days · ~M min`; the previous week stays visible meanwhile.
3. `Plan` and `Library › Plan` agree: for one built plan, the builder's muscles line and Plan › Muscles (after Apply) name the same low groups with the same set counts. The half-credit `Sets per week` table is gone.
4. Every minutes figure carries `~`; every estimated load carries `est.`; session length and sets are not marked `~`.
5. With Offline on: chip `Offline`, tag `Not reviewed · Offline`, coach box disabled with its reason; rows, sheets, week, Accept / Reject, Apply plan and Undo work with the network off.
6. With AI off: chip `AI off`; same as 5 for the coach box; no canned coach text anywhere (rule 1).
7. Running plan: each change line appears under the right day; toggling Accept / Reject updates `N of M accepted` and the muscles line; a line for a done day says `next week`; done days offer no edit.
8. `Apply changes` with scope `Only week 5` writes once (same op ID on a double tap) and shows `Plan updated · Only week 5 · Undo`; Undo restores the plan and its workouts exactly and is refused with a message once either changed since.
9. Stale: after the plan changes elsewhere, `Apply changes` shows `Out of date. Nothing changed.` and writes nothing; `Refresh` re-reads.
10. `Apply plan` writes the draft then applies; killing the app between them leaves `Continue last draft`, never a half-applied plan.
11. Check your lifts appears first only when `needsCheck`; `Continue` opens the page; a later answer that creates a need adds the `Lifts` row without blocking Apply.
12. Keyboard: the only text entry is `Other` inside a sheet; `Apply plan` stays visible above it (v2: the coach is a row, so the page has no keyboard).
16. (v2) Day rows have the Library `DayRow` height (60 pt), mark, name, one grey line, trailing text; no bar, count or muscle name appears on a day. Put the builder and Library › Plan side by side: type sizes, row heights, dividers and margins match.
17. (v2) A change line's tick and cross are 44 x 44, glyph 16 pt, unfilled; no control on the page except the primary button has a filled pill or a visible border; only one filled button is on screen.
18. (v2) Only the SF Symbols named in §0 appear; no tab or nav icon is added.
13. Targets: every row, chip, Accept / Reject segment and Done is at least 44 pt; body text is at least 16 pt (the tracked-caps section labels are the design system's one 13 pt exemption); at the largest Dynamic Type size rows wrap, bars hide and the text values remain.
14. Status is never colour alone: warnings carry the triangle and words; Accept / Reject carry ✓ / ✕ and words; bars carry numbers.
15. Both themes render from tokens (light values are unreviewed for contrast, as in the 7 Dec caveat).

## 8. Slicing plan (size L, five shippable slices)

| Slice | Size | Ships | Why it can ship alone |
|---|---|---|---|
| **S1. One muscle count and week rows** | S | A pure `builderWeekView` (day minutes, `dayChips`, muscle line from the Plan › Muscles count); the current `Your plan` page uses it: `~min` and muscle text on day rows, `Muscles · …` line instead of the half-credit `Sets per week`. Moves `slotRows` into the domain package. | Fixes the two-count disagreement on today's UI. No flow change. |
| **S2. One page, new plan** | M | `PlanSetupScreen` replaced for new plans: five rows, five sheets, week, Apply plan (`save` + `apply`), draft save on `Done`, Check your lifts as first step, `Lifts` row. Old pages deleted behind no flag (the new plan flow is the only entry). | New-plan flow is complete without running-plan edits. Running plans still use today's Your plan page. |
| **S3. Running plan on the page** | M | Lines in the week, scope, `Apply changes`, Undo, stale banner, `Discard changes?`; `Change plan › Days and time / Goal` open the matching sheet; `PlanEditView` items carry `dayIndex` and `kind`. | Replaces the Changes card; nothing else depends on it. |
| **S4. Status and coach box** | S | Chip, Not reviewed tag, coach box (launches the existing coach sheet), disabled reasons; verify offline and AI off end to end. | Pure status layer. |
| **S5. Clean-up** | S | Delete `PlanSetupScreen`'s old pages and their tests; update `plan-builder.md`'s revision note and `build_app.py` / `check_app.mjs` expectations; README. | Housekeeping once S2 and S3 are live. |

Not in these slices: an in-page coach "answers patch" (§9, risk 8).

## 9. Risks

1. **Live re-run latency of `session.build` per change is not measured.** The build runs the warm-up settle loop (up to 8 rounds per day) and the muscle count; `open` alone was once ~20 s before a perf fix, so a per-tap build could be slow on the iPhone. **Before S2:** time `session.build` (and `running.preview`) on Ben's iPhone for 2, 4, 5 and 7 days at 30 and 60 min, with and without a running block. **Budget:** a sheet control change redraws the week in ≤ 150 ms (feels instant), ≤ 400 ms is acceptable with the dimmed `Updating` state; over that, debounce 250 ms, run after interactions, and keep the previous week on screen. Never block a tap and never show a blank week.
2. **`running.preview` is heavier** (diff, `pbEditPreview`, `weekViews` over all weeks) and runs on every Accept / Reject and answer change. Measure with the same plan; if slow, recompute only the muscles line and counts on Accept / Reject and defer the strip.
3. **Two muscle counts** (§3.5). Until S1 ships, the builder and Library can disagree; do not ship S2 without S1.
4. **`Apply plan` is two writes** (`save`, `apply`). A failure between them leaves an open draft; the copy and `Continue last draft` cover it, but test the kill between the writes.
5. **`PlanEditView.items` has no `dayIndex`.** Parsing the `text` prefix is fragile; the additive change in §6 is required for S3.
6. **Test churn.** D7 tests, `PlanSetupScreen` tests, `build_app.py` and `check_app.mjs` assert the three-page flow; S2 and S5 rewrite them.
7. **Long page at large Dynamic Type.** Five rows plus up to seven week lines plus changes is long. Rows wrap, bars hide, the bottom bar stays; check at the largest size.
8. **No in-page coach patch.** The builder has no tool that turns "make it 3 days" into an answers change (`plan.ts` only has `propose_plan`). S4 launches the coach sheet instead; an in-page patch needs a new restricted tool with Apply / Undo and is a separate decision.
9. **Draft saves on every sheet `Done`** could write many plan versions. The op ID from the answers and the "unchanged days" no-op in `save` limit this; check storage growth.
10. **Light-mode tokens** for Direction D are unreviewed.

## 10. Not grounded in real data

- No timing of `session.build` or `running.preview` exists; the prototype's minutes, splits and muscle counts come from a toy table.
- Whether the coach can be reached from the builder inline is not built (risk 8).
- `Muscles · Biceps low` with the set numbers is example data.
- I did not run the app; findings come from reading `PlanSetupScreen.tsx`, `plan-builder-service.ts`, `plan-builder-view.ts`, `plan-muscles-service.ts`.
