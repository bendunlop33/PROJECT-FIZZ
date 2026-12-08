# Progress visuals, fixes after build 624 (7 Dec 2026)

Prototype: `docs/design/prototypes/progress-visuals-7dec.html` (before/after, example data, Direction D dark tokens, 400 px frames). Not rendered or screenshot-checked: no shell in this session, so no Playwright.

Applies to: Progress > Lifts (Block list), Overall chart, Progress > Training, Block review. Tokens come from `design-system.md`; no new tokens. Chart green is `status.done`; ticks and gridlines use `divider`.

## 1. Lifts, Block list: aligned columns

**Problem.** The STALLED pill takes variable width, so that row's bars shift left. Pull-up shows "0 kg".

**Change.** Fixed grid on every row, numbers pushed right so the name gets the space (Ben, 7 Dec): name (flexible, full name, wraps to 2 lines, never truncates) | block bars 40 pt | top set 60 pt, right-aligned | change 44 pt, right-aligned | status 10 pt; 6 pt gaps. Numbers and header at 15 pt tabular (Ben's exception to the 16 pt floor; names stay 17 pt). Rows are at least 52 pt tall and grow for two-line names. At 400 px the name column is about 170 pt: "Barbell Overhead Press" fits on one or two lines, "Single-arm Dumbbell Romanian Deadlift" takes two. A column header row (Lift, Block, Top set, Change) shows once.
- (Ben, 7 Dec) No stalled marker or legend on the list rows. A stalled lift is shown only in the lift detail and the block review. The status column stays so every row keeps the same geometry; the change reads "0%" in secondary text.
- Bars: earlier sessions in `control` grey, latest in green (done), so the eye finds "now" at the same x on every row.
- Change for a stalled lift reads "0%" in secondary text, not green.
- Load display for bodyweight: `BW` when no added load; `BW +10` with added load (the weighted variant); `BW -20` for assisted. Never "0 kg". Percent change for bodyweight lifts uses reps (or added load if any).

**Acceptance.** Every row's bars start at the same x; same for load and %; stalled row identical geometry to others; no row reads "0 kg"; the longest exercise name shows in full on at most two lines at 400 px with numbers still aligned.

## 2. Axis ticks, every chart

Each x-axis label sits under a 6 pt, 1 pt, faint tick (`divider` colour at about 70%) that connects to a faint vertical gridline running up through the plot. The label is centred on its tick (first label may left-align if it would clip). Horizontal gridlines stay. Same component for Overall, per-lift, Training and any later chart; y-axis labels get a 4 pt tick on the right side as the same rule. Ticks sit at real date boundaries (month start, or week start for Week/Month views), not evenly spaced guesses.

**Scrubber (every line and bar chart: Lifts, Training, Compare, evidence sheets; Ben, 7 Dec).** Press and drag horizontally: a 1 pt vertical rule follows the finger and snaps to the nearest data point; a hollow ring marks the point (bars: the bar is highlighted, others dim). A callout on the card surface (`raised`, 1 pt `divider` border, 8 pt radius, no shadow, 16 pt tabular) sits above the point, kept inside the chart: centred, flipped to the right or left of the point near an edge. Text is the evidence for that point, all actual results: lift "12 Nov · 100 kg × 5", plus "est. 1RM 116" when the chart plots est. 1RM; Training "w/c 10 Nov · 5 sessions" (with compare: "· prior 3"); muscle bar "w/c 9 Nov · 6 sets". On lift the selection stays until a tap outside the chart. Horizontal drag scrubs; vertical drag scrolls the page (gesture fails over to the scroll view when the first movement is mostly vertical). Haptics: a light selection tick each time it snaps to a new point. VoiceOver: each point is an adjustable element (swipe up/down moves point) reading the same text as the callout.

**Acceptance.** All charts use the shared axis component; a label never floats without a tick; ticks are decorative (hidden from VoiceOver); contrast stays faint, not competing with the data. Dragging on any chart snaps to points, the callout never leaves the chart, and the selection persists after lift-off until an outside tap.

## 3. Block review and weekly review: insight first, data on demand (Ben, 7 Dec)

Ben: "If someone wants the data great but important to get to the point." Prototype: HTML sections 3 to 6, frames A to F. Not rendered or screenshot-checked: no shell this session, so no Playwright. Check by eye at 400 px. Patterns borrowed: verdict line plus ranked insight rows with status icons, disclosure row for detail, bottom sheet for evidence. Nothing copied; Direction D tokens.

**Purpose.** Block: what did this block do, and what should change next? Weekly: anything to act on this week? Primary action: Apply (or Skip) a proposed change; block also "Start next block".

**One structure, both reviews (top to bottom).**

```
+--------------------------------------+
| < Progress                           |  nav 44 pt
| Block 3 review              (22 bold)|
| 6 weeks . 12 Oct - 22 Nov            |  16 pt secondary
| Strong block: 4 lifts up, 1 stalled. |  1. verdict, 20 pt semibold
| +----------------------------------+ |
| | (->) Back Squat                 > | |  2. findings, max 3,
| |      Stalled 3 weeks              | |     rows 60 pt: 32 pt icon,
| | (v)  Biceps                     > | |     name bold, fact secondary
| |      Low 5 of 6 weeks             | |
| | (^)  Bench Press                > | |
| |      Up 6 kg est. 1RM             | |
| +----------------------------------+ |
| Next block                           |  3. changes (weekly: "Next week",
| | Squat 5x5 -> 4x8    Skip [Apply] | |     only if one exists)
| | Squat stalled                    | |
| | +2 biceps sets      Skip [Apply] | |
| [        Start next block          ] |  block only, 50 pt
| Trained              [Front|Back]    |  4. one body map 168 x 360 pt,
| |          (figure)                | |     centred
| |   # In range  # Below  # Over    | |     legend: one row under it
| All the numbers                   v  |  5. collapsed row, 52 pt
+--------------------------------------+
```

1. **Verdict.** One sentence, 20 pt semibold, no card, no label. Built by code from the findings and counts when the coach is offline (stage 1); coach-written in the same slot when connected (stage 2), max 80 characters, must not state a number the findings and counts do not contain. No "AI" or "offline" badge: offline it is just facts. Code templates:
   - Block: `<Lead> block: <n> lifts up, <m> stalled.` ("stalled" part dropped when 0; "lifts up" part "no lifts up" when 0). Lead word by fixed rule on main lifts: **Strong** when at least two thirds of compared lifts are up (est. 1RM, or reps for bodyweight) and sessions done are at least 80% of planned; **Steady** when any lift is up; **Flat** otherwise. Stopped early: `Block ended at week 4: ...`.
   - Weekly: `<done> of <plan> sessions.` (no plan: `<done> sessions.`) then up to two short finding words: `Bench up, back low.` Nothing stood out: the count alone.
2. **Findings.** At most 3, card of rows (60 pt min): 32 pt tinted circle icon (same treatment as the activity icons; 20 pt stroke glyph on the 24 grid), then the name in 17 pt bold (one line, truncates), the fact beneath in 16 pt secondary ("Stalled 3 weeks"), chevron right. Icons: stalled = amber circle, flat arrow; low = light red circle (`#E8857E` on `#3A1F1D`), down arrow; up = green circle, up arrow; record = green circle, star; over/high = lavender circle (`#A99BC9` on `#2A2533`), up arrow under a dashed line. Colour plus glyph plus word, never colour alone. No sparklines or mini-bars on rows; charts live only in the evidence sheet. Tap opens the evidence sheet. If no rule passes: one row "Nothing stood out" (secondary), no padding, no filler.
3. **What changes next.** Block heading "Next block"; weekly "Next week", section absent when no change exists. Each row: the change (17 pt semibold, tabular: "+2 biceps sets", "Squat 5x5 -> 4x8"), beneath it the finding it answers in secondary ("Biceps low"), then Skip (60 pt) and Apply (76 pt, accent fill), both 44 pt tall. Apply turns the row into "Applied" (check icon plus word) with Undo; Skip into "Skipped" with Undo. Rule 3: these are proposals; nothing applies until tapped; stale proposals (plan changed since) are rejected with "Out of date. Refresh." Block keeps "Start next block" (existing flow) below the rows; its carried-forward loads live in All the numbers.
4. **Body map.** "Trained" heading with a Front | Back segment (40 pt inside a 44 pt hit row). One map 168 x 360 pt, centred, from the shaded artwork (see Body-map artwork); under it a stepped gradient bar (max 300 pt) labelled "Below", "In range", "Over", with "Not trained" and a grey swatch beneath; the bar is decorative to VoiceOver. The figure follows Profile gender (`GenderSchema` in `packages/schemas`: `'male' | 'female'`, optional): female uses `#fig-front-f`/`#fig-back-f`, male or unset uses `#fig-front`/`#fig-back`. Unset never prompts. Block uses the weekly average over counted weeks; weekly uses this week. Tapping a region opens the same evidence sheet as a muscle finding. No chips, no second map, no Numbers segment.
5. **All the numbers.** One 52 pt row, chevron down; opens in place (chevron up), state not remembered. Detail is compact rows (44 pt, 16 pt, tabular), grouped under 16 pt secondary headings:
   - **Lifts** (main lifts), heading "Lifts" with "top set, kg": header row "Lift | Previous | Now | Change" (15 pt muted). Columns: full name (wraps to 2 lines) | previous top set (64 pt, right, secondary) | now (64 pt, right) | change % (60 pt, right; green up, secondary 0%, amber down; never red). Footnote "Change is est. 1RM (reps for BW)." Weekly: Previous = last week, Now = this week.
   - **Sets a week** (weekly: "Sets this week"): header row "Muscle | Avg | Target" (15 pt muted; weekly: "Sets"), one line each. Muscles grouped under small muted sub-headers (15 pt semibold `t3`, a divider line, no boxes): **Upper body** (Chest, Back, Shoulders), **Arms** (Biceps, Triceps, Forearms if present), **Legs & core** (Quads, Hamstrings, Glutes, Calves, Core). Columns: muscle | sets (56 pt, right, bold) | target range (64 pt, right, muted) | status icon (28 pt): the finding-row glyphs at 24 pt (low: light red circle, down arrow; over and high: lavender circle, over mark; in range: empty; same tints as the finding rows). Each row's accessible label states the word ("Biceps 5, target 6 to 10, low"). No bars.
   - Same Previous/Now layout wherever a comparison repeats.
   - **Sessions**: Done "21 of 24"; Targets hit "31 of 40"; Missed by weekday "Fri 2, Mon 1"; Feel "Easy 2 . Good 16 . Hard 3" (counts, no score).
   - Block only, **Next block starts**: header "Lift, kg | Now | Next | Change"; the built-in carry-forward loads (Barbell Bench Press 85 | 87.5 | +2.5). Next is a target.

**Removed from the reviews.** Time vs plan; per-session target dots; the Map | Numbers segment and muscle chips; duplicate muscle bars; feel counts on the main view; the separate weekly "Numbers view".

**Body-map fill (stepped scale, Ben 7 Dec; real data only).** Position `p` of the muscle's weekly direct sets against its `directRange` [lo, hi]: below lo uses `sets / lo`; in range uses `(sets - lo) / (hi - lo)`. Status still from `muscleStatus` and `overTarget`. No hatch or dots.

| Step | Rule | Base (radial centre / base / edge) | Word in detail |
|---|---|---|---|
| Far below | `below`, sets < 50% of lo | `#F07A73` / `#D9443F` / `#9A2A26` | "low" + down arrow |
| A bit below | `below`, sets ≥ 50% of lo | `#F4ACA6` / `#E8857E` / `#B25A54` | "low" + down arrow |
| Bottom of range | `in`, p < 1/3 | `#EEF9F1` / `#D4F0DC` / `#9CC3A8` | none |
| Mid range | `in`, 1/3 ≤ p < 2/3 | `#A3E2BC` / `#6FCB93` / `#43965F` | none |
| Top of range | `in`, p ≥ 2/3 | `#5CBF84` / `#2E9A5C` / `#1B6339` | none |
| Over | `overTarget` or `above` | `#C9BEE0` / `#A99BC9` / `#776A98` | "over" (or "high" + up arrow above 20) |
| No data | no range, no group, untrained | `#8C847D` / `#6A635D` / `#45403C` | none |

Separation lines between muscles: `rgba(20,18,16,.28)`, 0.6 pt (softer than before); body outline unchanged (`t1` 30%, 4 pt).

**Meaning without colour alone.** The map is a summary; the hatch is gone, so status is carried elsewhere: every muscle tap opens its evidence sheet with sets, target and the word; below/over muscles also appear as finding rows (icon shape plus word) and in "Sets a week" (arrow icon plus accessible word); VoiceOver reads each region as "Biceps, 5 sets a week, below 6 to 10". The red and purple ends also differ in lightness from the greens.

**Final base colours (Ben approved, 7 Dec).** Far below `#D9443F`; a bit below / "low" `#E8857E`; bottom of range `#D4F0DC`; mid range `#6FCB93`; top of range `#2E9A5C`; over target (dusty lavender) `#A99BC9`; no data `#6A635D`. "Low" is `#E8857E` everywhere (map, finding-row and Sets-table icons on `#3A1F1D` tint, evidence-sheet bars, "low" text); "Stalled" stays amber `--warn`. "Over" icons: `#A99BC9` on `#2A2533`. Red-green lightness gap: `#E8857E` (about L* 66) vs `#D4F0DC` (about L* 93), a clear margin for red-green colour blindness. Arrow shapes stay on every status icon.

**Palette check.** To run with `node scripts/validate_palette.js` (dataviz skill) against `--surface #181615`; not run this session (no shell). Result to be recorded here.

A ranged muscle with 0 done sets is below (0 is real data). Forearms: grey (no range); traps merged into Back.

**Finding rules (code, no AI; stored data and approved rules only).** Computed after excluding warm-ups, deload weeks (DL1 to DL3), pain-held sessions for the held lift (rule 9) and other-context workouts, as `blockReviewFacts` already does. Rank order below is the order shown; within a rank, larger magnitude first; a lift appears in at most one finding (higher rank wins).

| Rank | Finding | Trigger | Text | Visual | Linked change |
|---|---|---|---|---|---|
| 1 | Deload signal | ST3: 2 or more lifts stalled within 14 days (`STALL_RULES.deloadAfterStalls`, `deloadWindowDays`). Replaces those lifts' stall findings | "2 lifts stalled" | amber, flat arrow | "Deload week first" (rule 10 offer) |
| 2 | Lift stalled | ST1 or ST2 from `stall.ts` (block: `liftBlockProgress` status `stalled`; weekly: `stalled_lift` fact). Not when pain-held or at a `ceiling` | "Back Squat stalled 3 weeks" (weeks since last best) | amber, flat arrow | ST3 offer: rep-scheme change first, else 5-10% reset snapped to equipment |
| 3 | Muscle low | Block: `below` in at least 2/3 of counted weeks (min 2). Weekly: `below` this week and last week ("2 weeks running"); a week in progress never qualifies. Several muscles: one finding, up to 2 names then "+n" | "Biceps low 5 of 6 weeks" | light red, down arrow | "+2 <muscle> sets" a week (to the range floor, max +4) |
| 4 | Muscle high | Same window, `above` (more than 20 a week) | "Chest high 4 of 6 weeks" | lavender, over mark | "-2 <muscle> sets" |
| 5 | New record | Feed record rule (section 7): beats all earlier stored history, same unit and convention, working sets only, not a lift's first session | "Bench Press record 85x6" | green, star | none |
| 6 | Best gain (block only) | Largest est. 1RM gain among main lifts, at least 2.5% and from 3 or more counted sessions; bodyweight lifts by reps. Skipped if the lift already has a record finding | "Bench Press up 6 kg est. 1RM" | green, up arrow | none |
| 7 | Attendance pattern | At least 3 missed planned sessions in the window (block, or last 4 weeks for weekly) and at least 2/3 of them on one weekday. Weekly: only if this week's miss is on that weekday | "Fridays missed 3 of 4" | 7 weekday cells, that day dashed | "Move Friday's day?" opens the plan editor (proposal) |

Findings without a linked change still show; changes exist only for ranks 1 to 4 and 7. Ranks 1 to 4 fill first, so a stall always outranks good news. If no lift was compared (no main lifts trained), ranks 1, 2, 5, 6 cannot fire.

**Evidence sheet (shared sheet: grab handle, title left, "Close" right 44 pt, rows 48 pt at 16-17 pt; medium detent about half height, drag to large).** One per finding type:
- Lift: chart of top set per counted session in the window (shared axis, section 2), last best ringed; rows Best "120x5 . 1 Nov", Since "4 sessions, 3 weeks", Last "120x4"; est. 1RM rows labelled "est."; then the linked change row (same Apply/Skip state as the review); "Why?" last.
- Muscle (also opened by a map tap): bars per week against the dashed target band, deload week drawn as a dashed outline labelled "DL"; rows Avg a week (with arrow and target), contributing lifts with average direct sets, top 5 then "+n"; linked change row; "Why?".
- Attendance: the window's weeks as rows of weekday cells; the change row.
"Why?" opens one short text: the rule that fired, in a sentence. No rule text elsewhere.

**States.**
| State | Result |
|---|---|
| Normal | As above |
| Nothing stood out | Verdict counts only; findings card shows "Nothing stood out"; no changes section; map and numbers stay |
| Empty (no done sets) | Verdict "No workouts this week." / "No workouts in this block."; no findings, no map, no numbers row |
| Block ended early | Sub-line "4 of 6 weeks"; rules use the weeks done |
| Week in progress (weekly opened mid-week) | Sub-line "So far"; muscle-low rule waits for week end; other findings show |
| Loading | Verdict and rows as grey skeletons, no spinner text |
| Error | "Can't load. Retry." |
| Offline or AI unavailable | Code verdict; everything else identical (local data). No message |
| Coach connected | Coach verdict in the same slot; findings and changes still from code |
| Change applied / skipped | Row shows "Applied" or "Skipped" plus Undo until the next session starts (block: until Start next block) |
| Stale proposal | Apply rejected, row reads "Out of date. Refresh." |

**Interactions.** Tap finding row or map region: evidence sheet; swipe down or Close dismisses. Apply / Skip / Undo per row, each one tap, idempotent operation ID. All the numbers toggles in place. Front/Back by segment or horizontal swipe on the map. Voice: "apply the biceps change", "what stalled?" route through the coach tool registry to the same actions. VoiceOver: verdict is a heading; each finding one button ("Back Squat stalled 3 weeks. Show evidence."); row icons hidden; map regions are buttons ("Biceps, 5 sets a week, below 6 to 10"). Dynamic Type: the fact line wraps, icon stays 32 pt; change rows stack buttons under the text at the largest sizes; the legend row wraps.

**Copy.** Headings "Next block", "Next week", "Trained", "All the numbers", "Lifts", "Sets a week, avg", "Sets this week", "Sessions", "Next block starts". Buttons "Apply", "Skip", "Undo", "Start next block", "Close", "Why?". Words "Applied", "Skipped", "Nothing stood out", "low", "high", "over", "est.", "record", "stalled". Changes and target ranges are targets; every other number is an actual result.

**Data needed.** `blockReviewFacts` (lifts with `stalled`, `e1rmValues`, `doneSet`; `targetsHit`; `workoutFeel`; `muscles` per-week averages), `nextBlockRowText` rows, `weeklyReviewFacts` (`stalled_lift`, `group_sets`, `lift_trend`, `sessions_vs_plan`, `week_day`, `feel`), `muscleStatus`, `overTarget`, `directRange`, `STALL_RULES`, the feed's records derivation. New pure domain (tested): `reviewFindings(facts) -> Finding[]` (ranked, max 3), `reviewVerdict(findings, counts)`, `findingChange(finding) -> Proposal | null` (snapped loads, rule 4).

**Build lacks (likely).** Per-week direct sets per muscle inside a block (today only the average); weeks-below count per muscle; weeks since last best per lift as a number; per-session top-set series for the sheet; missed planned sessions by weekday (plan history); stored proposals for review-linked changes with Applied/Skipped and operation IDs; muscle-set change proposals (adding sets to a template is a structural-ish change: confirm it counts as "small"); record list (shared with the feed).

**Acceptance checks.**
1. Main view shows verdict, at most 3 findings, changes, one map, one collapsed row; nothing else.
2. Each finding traces to one rule in the table; disabling the coach changes only the verdict wording.
3. No time vs plan, no target dots, no feel counts, no muscle bars on the main view.
4. A day with no passing rule shows "Nothing stood out" and no changes section.
5. Every change names its finding; Apply, Skip and Undo each one tap; a stale Apply is rejected.
6. Est. 1RM always reads "est."; records beat all stored history; deload and pain-held sessions never produce a stall or gain.
7. Text 16 pt or more, rows 44 pt or more, fits 400 px; greyscale still separates below, over and in range.

## Data needed (sections 1, 2)

Existing view functions only, plus these fields if missing: bodyweight flag and added load on lift rows; plan days a week from the active plan (fall back to Profile); previous-period averages.

## Open questions (max 3)

1. Is a dot alone enough for Stalled, or should the status column be a short fixed tag like "ST"? Resolved by Ben, 7 Dec: no marker on the list.
2. For the Training line, if the plan has 6 days but Profile says 5, should Profile be shown anywhere? Recommendation: no, the plan wins while it runs.
3. "Time per session" trend: is down good (efficient) or bad? Recommendation: neutral amber arrow either way, no judgement.

## 5. Progress > Training: average headline, one chart, compare (Ben, 7 Dec)
Kept from the first Training pass: charts are green (`status.done`); x labels sit on the shared ticks (section 2) at real month or week starts; the dashed target line reads "plan 6" (the plan's days a week) while a plan runs, steps if the plan changed mid-range, and reads "aim 5" (Profile) only with no plan. Trend arrows: arrow plus number, never colour alone, never red (a lower number can be a deliberate deload). Averages divide by full weeks (the current partial week is excluded). No total-time headline.


Prototype: section 7 of the HTML file (frames A to D). Not rendered or screenshot-checked: no shell this session, so no Playwright. Pattern borrowed: metric chips, headline with change, range chips, compare sheet with radio rows. No artwork or colours copied; Direction D tokens only.

**Purpose.** How much am I training, and is it more or less than before? Primary action: change range or metric; Compare is secondary.

**Layout (top to bottom).**
1. Metric chips: Sessions | Time | Sets, 44 pt, one selected (default Sessions). Volume is left out (see open questions).
2. Card: headline (28 pt bold, tabular) = weekly average for the range, then a change line, then the chart, then a legend row.
3. Secondary line: "62 min a session" (Sessions and Time only).
4. Range chips: Week | Month | 3M | 6M | YTD | 1Y, 44 pt, remembered per session.
5. Compare button, 48 pt, 17 pt: "Compare" left, current choice right ("Prior 6M >").

**Headline per metric.** Sessions "3.4 sessions a week"; Time "3 h 20 a week"; Sets "62 sets a week". Always the mean per full week in range; the current partial week is excluded from the average but drawn as a hollow marker. Never a total. Week range: a daily average is meaningless, so Week shows that week's total with the words "this week", compares with last week, and plots the 7 days.

**Change line.** Arrow, absolute change, percent in brackets, then "vs prior 6M, 3.0": up green, down amber, flat "- 0" secondary (section 4 rules, never red). No comparison chosen: "Compare to see change". Comparison has no data for the period: "No data" instead of a change.

**Chart.** One green area (18% fill) plus 2.5 pt line with markers at each weekly point (month for 1Y). Comparison is a second line, `t2` grey at 55% opacity, 2 pt, aligned by position in the period (not by date), with no area. Y labels on the right (0, mid, max) with 4 pt ticks; X ticks per section 2. Legend row: "6M", "Prior 6M", "this week" with a line swatch plus words. Sessions chart only: dashed target line, "plan 6" when a plan runs, else "aim 5" (Profile); the plan wins while it runs, steps if the plan changed.

**Compare sheet (shared component, also usable by Lifts).** Bottom sheet, grab handle, title "Compare 6M with", "Close" at right. Radio rows, minimum 48 pt, 17 pt label (page-row size) with the date range beneath at 16 pt tabular. Rows offered, only if that period has at least one workout: Prior period (Week: "Last week"), Same period last year, 2 years ago, and "None". Selecting applies and dismisses. Default on first open: none; the choice persists across metrics, resets on range change to Prior period when it has data.

**Averages card: removed.** The headline now carries the weekly average and the chips swap metrics, so the Sessions/Time/Sets rows duplicated it. Only "Time per session" added information, so it survives as the one secondary line.

**States.**
- Empty (no workouts at all): headline "-", flat axis, "No workouts yet", Compare disabled.
- Partial history (range starts before first workout): average uses weeks since the first workout; caption "Since 14 Sep" under the legend; periods lacking data are absent from the sheet.
- Loading: headline "-", chart skeleton grey lines. Error reading data: "Can't load. Retry." Offline and AI unavailable: no change (local data).
- Comparison selected, then range changed: comparison recomputes; if its period has no data, falls back to None.

**Interactions.** Tap chips; tap Compare opens the sheet; swipe down or Close dismisses. Press and drag on the chart scrubs (section 2). VoiceOver: chart is one element: "Sessions a week, 6 months, average 3.4, up 0.4 from prior 6 months, plan 6." Ticks hidden. Read only, no undo.

**Copy.** Chips "Sessions", "Time", "Sets"; ranges "Week", "Month", "3M", "6M", "YTD", "1Y"; "Compare"; "None"; "No workouts yet"; "Since 14 Sep". Values are actual results; "plan 6" and "aim 5" are targets.

**Data needed.** `buildProgressView` training series: per week sessions, minutes, done working sets, with week boundaries; averages over full weeks; same series for a supplied comparison range; first-workout date; plan days a week (fallback Profile); list of candidate comparison periods with a has-data flag.

**Acceptance checks.**
1. Headline is a per-week mean, never a total; changing range changes it.
2. Comparison appears only as a faint second line and an exact change line; none shown when no data.
3. Sheet lists only periods with data; every row 48 pt or more, 17 pt text.
4. New user sees dashes and "No workouts yet", no zeros presented as results.
5. Plan 6 line shows with a plan; "aim 5" without; only on Sessions.
6. All text 16 pt or more; Dynamic Type stacks range chips into two rows of three.

**Possible missing data.** Weekly minutes per session (duration stored?); the has-data check for last year and earlier; Volume (kg times reps) is computed in places in `packages/domain/src/progress` but not as a weekly series, so it is left out.

**Open questions (max 3).**
1. Add Volume as a fourth chip? Recommendation: not now; it rewards junk sets and mixes bodyweight and machines.
2. Week range: daily points, headline this week's total. OK? Recommendation: yes.
3. Align comparison by position in the period, not by calendar date? Recommendation: yes, it is the only way two ranges overlay.

## 6. Month calendar, type icons (Ben, 7 Dec)

Prototype: section 8 of the HTML file, frames A to C. Not rendered or screenshot-checked: no shell this session, so no Playwright. Pattern borrowed: icon-in-circle days, ringed today, weekly column. No artwork copied; icons are SF Symbols through `apps/mobile/src/ui/Icon.tsx`. The prototype uses letter and arrow stand-ins because a browser cannot draw SF Symbols.

**Where it lives.** `All workouts` (`apps/mobile/src/screens/history/HistoryScreen.tsx`, reached from Progress top right). Add a `List | Month` segment under its title; List stays the default. Reasons: History already takes a `month` (`YYYY-MM`) param and opens from Training's "October workouts >", and it is the screen about specific days; Progress > Training is about trend and should stay charts only. The Training link "October workouts >" opens Month view on that month. Not a new tab.

**Purpose.** Which days did I train, and did I hit the week? Primary action: tap a day.

**Layout.** Month header (48 pt: previous, "December 2026", next; chevrons 44 pt; swipe sideways also switches). Weekday row (M T W T F S S, 16 pt). Grid: 7 day columns of 44 pt, 64 pt rows, plus a 60 pt week column on the right (fits 400 px), headed "Done/plan" (15 pt muted, two lines) in the weekday row. The full month shows, 5 or 6 rows; leading and trailing days of other months are dimmed. Each day: 36 pt circle above a 16 pt tabular date. Beneath: the streak line "Plan met N weeks running" (only when N is 2 or more) and the legend: each item a 28 pt mark identical to the grid mark (tinted icon circle, or the dashed circle with a dash for Missed) followed by the kind name, 8 pt between mark and word, 20 pt between items. Only kinds present in the month; "Missed" only when the month has a missed day; no legend when the month has a single kind and no missed days. The example December has 0 weeks met (4/6, then the current week), so it shows no streak line.

**Day states (colour plus shape).**
| State | Mark |
|---|---|
| Done | Icon for type in a tinted green circle (`done-s` fill, `done` icon). Two or more workouts: first icon plus a count badge "2" |
| Missed planned (past, plan had a day, nothing done) | Dashed grey circle with a dash; VoiceOver "Missed, Pull" |
| Today | 2 pt accent ring around the circle (also when done) |
| Future planned | Plain outline circle (no icon) |
| Rest or unplanned | Date only |
| Outside month | Date at 50% |
With no plan there are no missed or future-planned marks.

**Icon set: one icon per activity kind, drawn in motion (Ben, 7 Dec: "dumbbells vs trainer", "angled as if running").** Our own icons, not SF Symbols (SF has no angled trainer): Gym, any strength workout (plan day, Repeat or empty), dumbbell tilted; Run, a trainer tilted heel-up with speed lines; Ride, a bike tilted forward with speed lines; Ski, skis and poles with speed lines; Swim, swimmer over waves; Walk, two footprints; Row, oar and water; Sport and other, a ball. 24 pt grid, one green colour, same tinted circle for every kind. Source paths are in the prototype (`#i-gym` to `#i-sport`); the build draws them with Skia (already in the app, ADR 0013) or react-native-svg if the body map brings it in. Ski and Row need new activity kinds (today: run, ride, swim, sport, other); until then they fall under Sport. The day name (Push, Pull A) is in the day sheet and the feed card, not the icon. The legend names the kinds shown that month by kind name only ("Gym", "Run", "Ride", "Swim", "Walk", "Sport", "Ski", "Row"), no qualifiers.

**Week column.** "done / plan", e.g. "4/6", tabular. Done = strength workouts finished that Monday to Sunday week; plan = training days a week from the active plan, else the Profile aim (as section 7); with neither, the count alone. Green text with "4/4" met, secondary otherwise; the number is the status, so no colour-only cue. Imported runs and rides show as icons but do not count toward the strength plan (see questions). Current week shows progress so far ("1/6").

**Streak (only this, no flames).** "Plan met N weeks running": consecutive completed weeks, ending with the last full week, where done >= plan (or aim). The current week counts only once met. Hidden when N is 0 or 1, and when no plan or aim exists. Text only, no icon. Tapping shows "Why?": the definition.

**Day sheet (shared sheet, 16 pt rows).** Tap any day. Title "Sat 5 Dec", Close right. One 48 pt row per workout, 17 pt: type icon, name ("Push"), duration or distance (actual result), chevron; tap opens the workout summary or activity detail. Past empty: "Rest day". Missed: "Missed: Pull". Future planned: planned day name, no link. No edit actions here.

**States.** Empty month: plain grid, "No workouts" under it; week column "0/6" in secondary; no plan and no aim: the count alone ("4"). Loading: outline circles, no week numbers. Error: "Can't load. Retry." Offline and AI unavailable: no change (local data). Months before the first workout: plain, previous chevron disabled at the earliest month.

**Interactions.** Tap day opens sheet; chevrons or horizontal swipe change month; tapping the month title returns to the current month. Read only, no undo. VoiceOver: each day is a button, "5 December, Push and Run, 2 workouts"; week column "Week of 30 November, 4 of 6 planned"; icons hidden, the label carries the type. Dynamic Type: date and week text scale, circles stay 36 pt, rows grow; at the largest sizes the week column moves under each row.

**Data needed.** From the history feed (`historyView`/feed items): per local date, list of workouts and activities (id, name, type, duration, distance), the `kind` of each item; day type for strength sessions (Push, Pull, Legs, Upper, Lower, Full body, empty or custom name); the active plan's days by weekday (past weeks as they were then) for missed and planned marks; plan days a week and Profile aim; earliest workout date. `ActivityKind` in `packages/domain/src/activity.ts` is run, ride, swim, sport, other: it has no walk. The build may lack: a stored day type on a session (derive from the plan day or name, else letter), plan history for past weeks, a month-range query (the feed pages by week from `historyFeedFrom`).

**Acceptance checks.**
1. A done day shows the icon for its type; a custom name shows its letter; two workouts show a badge "2".
2. Missed, future and rest days are distinguishable in greyscale (dashed circle with a dash, solid outline, nothing).
3. Today is ringed whether or not done.
4. Week column equals the count of finished strength workouts over the plan or aim; never shown as a percentage or score.
5. No streak text unless 2 or more completed weeks met plan; no flame or badge art.
6. Day rows 48 pt or more at 17 pt; all text 16 pt or more; fits 400 px without horizontal scroll.
7. Month switch works offline; sheet link opens the right workout.

**Open questions (max 3).**
1. Should imported runs, rides and swims count toward the week column? Recommendation: no, strength plan only, until a plan includes endurance days.
2. Show future planned days as plain outlines, or with the planned type icon in grey? Recommendation: plain outline; the icon appears once done.
3. Is "Missed" the right tone for a skipped planned day? Recommendation: keep the mark subtle and wording neutral ("Missed: Pull"); no red.

## 7. Activity feed (Ben, 7 Dec: "an activity feed you can scroll through")

Prototype: section 9 of the HTML file, frames A to C. Not rendered or screenshot-checked: no shell this session, so no Playwright. Check by eye at 400 px. Pattern borrowed: a dated, scrolling stream of compact cards. No social parts (no likes, comments, follows, sharing).

**Where it lives (decision).** The List side of `All workouts` (`HistoryScreen.tsx`) becomes the feed. It already is a newest-first list grouped by week with an `All | Workouts | Activities` filter (`FEED_FILTERS`, `groupFeedByWeek`), so the feed extends it instead of adding a screen. Segment stays `List | Month`; rename "List" to "Feed". Rejected: expanding Today's Recent (Today must stay one-tap to resume, and a long scroll there pushes the primary action away); a new tab (navigation is full, and this is read-only history).
**Feed vs Month.** They answer different questions. Month: "which days did I train, did I hit the week?" (pattern, spatial, needs no reading). Feed: "what happened, in order, and what changed?" (events, includes things with no day-cell: records, reviews, plan changes). Month taps lead to the day sheet; the feed is where the sheet's links are listed with context. They share data and one header; the feed does not repeat the week-met column.

**Purpose.** What happened lately? Primary action: tap a card to open it.

**Layout.** Title "All workouts"; segment `Feed | Month` (44 pt); filter chips row (All, Workouts, Records, Reviews, Plan; 44 pt tall, five equal-width segments in one row, 4 pt gaps, 6 pt side padding, 15 pt text: a deliberate exception to the 16 pt floor at Ben's request, 7 Dec). The row never scrolls sideways: total about 306 pt, fits 376 pt inside a 400 px frame and 336 pt at 360 px. If Dynamic Type makes a label wider than its segment, the row wraps to a second row (chips keep their natural width), never scrolls; then week headers ("This week", "Last week", "30 Nov", sticky, 16 pt semibold secondary) with day sub-labels ("Sat 5 Dec", 16 pt) over cards. Cards: 12 pt radius, surface fill, min 64 pt, 16 pt text minimum, one line of title, one line of detail, chevron when tappable. The existing select/delete mode and "Recently deleted" footer stay as built.

**Card types (all from stored data).**
| Type | Icon | Title | Detail line | Tap opens |
|---|---|---|---|---|
| Workout | body-map thumbnail (Ben, 8 Dec): front figure in a 40 x 56 pt cell, outline 1.2 pt, body 1 pt; part of the card's tap target. **Planned workout** (started from a plan day): each muscle's done direct sets vs that day's planned direct sets for it: met or more `#6FCB93` (green), short but at least half `#E8857E` (light red), under half or skipped `#D9443F` (red); not on the day `#6A635D` grey. A muscle hit only by an exercise added outside the plan: green (worked). **Fallback, unplanned** (empty start, no plan, FitNotes import): worked `#6FCB93`, rest grey. Same colours as the review map; no lavender (no session ceiling). Volume only: a load-only "Short" (all sets done, lighter) stays green; an unplanned exercise on a planned muscle counts toward it, same green (Ben, 8 Dec). Detail line shows "16/18 sets" when planned. **Front, back or both** (Ben, 8 Dec): sides are front = chest, shoulders, biceps, forearms, core, quads; back = back, triceps, hamstrings, glutes, calves. Count done direct sets per side; show both figures when the smaller side has at least 25% of the workout's direct sets, else only the larger side (tie: front). Example: Push 14 front, 4 triceps = 22%, front only; Legs 8 quads front, 12 hams/glutes/calves back, both. Both: two 23 x 50 pt figures in a 48 pt cell, row stays 64 pt | Name ("Push") | "52 min, 18 sets, Bench 80 kg x 6" (actual; top lift = heaviest done working set) | Workout summary |
| Imported activity | endurance icon | "Run" | "5.2 km, 31 min" (no source word in the feed) | Activity detail, which shows "Source: Apple Health" (the real source name) so provenance stays honest (rule 6) |
| Record | `trophy` | "Bench press" | "80 kg x 6, best so far" or "Est. 1RM 96 kg (estimate)" | That lift's Progress |
| Weekly review | the same 40 x 56 pt thumbnail with the full graded scale (section 3 fill table, front) | "Week review" | "4 of 6 sessions, 2 muscles below range" | Weekly review |
| Block review | same | "Block 2 review" | "6 weeks, 22 sessions" | Block review |
| Plan change | `arrow.triangle.2.circlepath` | "Plan updated" | "Bench +2.5 kg, next session". The title says it was applied; only exceptions get a small right-aligned tag (15 pt, divider outline): "Undone" or "Skipped" | Changes detail (existing `ChangesScreen`) with Undo if still allowed |
| Deload, block start or end | `flag` | "Deload week" / "Block 3 started" / "Block 2 ended" | Date range | Block review or Plan |
Thumbnail layout: the icon column grows from 36 to 40 pt (48 pt with two figures); the figures fit inside the 64 pt card, so card height is unchanged. At 400 px the text column is about 290 pt (282 with two); at 360 px about 250 (242): "52 min, 18 sets, Bench 80 kg x 6" fits on one line at both, so no new wrapping. Thumbnails are decorative to VoiceOver; the card label adds the muscles ("Push, chest, shoulders, triceps"). Thumbnail figure follows Profile gender like the review map. A workout with no mapped muscles (only unmapped exercises) shows the all-grey figure.
Colour: record uses accent outline, not a new hue; exception states are a word tag ("Undone", "Skipped"); estimates say "Est.". No "Applied" or "Imported" words in the feed.

**Records, rules.** Real only: computed from stored done working sets (heaviest weight at or above a rep count, or best est. 1RM) and shown only when it beats all earlier stored history for that lift in the same unit and load convention. A lift's first logged session is not a record. Imported FitNotes history counts as stored history. Estimated 1RM is always "Est." with "(estimate)" in the VoiceOver label; no score, level, streak or badge art. Several records in one workout collapse into one card "3 records" that expands in place (rows 48 pt).

**States.**
| State | Result |
|---|---|
| Empty (no history) | Centered "Nothing yet" and button "Start a workout" (44 pt). Filter chips hidden |
| Empty filter | "No records yet" / "No reviews yet" / "No plan changes yet" / "No workouts yet", chips stay |
| Loading | 4 grey card skeletons, no spinner text |
| Paging | Feed loads a week at a time (`historyFeedFrom`); at the end "Show more" row (existing) rather than endless auto-scroll, so the end is findable and reading position is stable |
| Error | "Can't load. Retry." |
| Offline, AI unavailable | No change; all data local. Coach-sourced plan changes show their stored reason |
| Unreadable row | Existing `unreadableLine` behaviour |
Transitions: switching a chip keeps scroll at top; returning from a detail restores scroll position; a new workout saved appears at top.

**Interactions.** Tap card opens its target. Pull to refresh not needed (local). Chip tap filters; one chip at a time. Select mode (existing) applies to workout and activity cards only; other cards are not deletable here. Plan-change Undo is not offered on the card itself, only in its detail, so a scroll cannot undo a change by accident. Swipe on cards: none new. Voice: "show my records" is a coach navigation action, no feed-specific voice. VoiceOver: each card one element, "Saturday 5 December, Push, 52 minutes, 18 sets"; week headers are headings; chips are a tab-like group with selected state. Dynamic Type: card detail wraps to 2 lines, icons stay 36 pt and thumbnails 40 x 56 pt.

**Copy.** Segment "Feed", "Month". Chips "All", "Workouts", "Records", "Reviews", "Plan". Existing chip "Activities" is folded into Workouts (imported runs show their endurance icon; source only on the detail screen, "Source: Apple Health"). Headers as above. Words: "Undone", "Skipped", "Est. 1RM", "Show more". Targets never appear on feed cards except inside a plan-change line, where the word "next session" marks it as a target; everything else is an actual result.

**Data needed.** Extend `FeedItem` (`packages/domain/src/history-feed.ts`) from workout and activity to: `record`, `review` (weekly, block), `plan_change`, `block_event`, all with local date and ids; `filterFeed` gets the new filters. Sources: `historyView`/`historyFeedFrom` (existing), a records derivation over stored sets (pure domain, tested), stored weekly and block reviews, the changes log behind `ChangesScreen`, block and deload records from the plan.

Body-map thumbnails. Weekly/block: the existing `bodyMapMuscles(muscles, mode)` (`progress/review-insight.ts`, range-graded `FillStep`). Per workout: a separate pure function, `workoutMapMuscles(aggregate, infoOf) -> { group; step: 'met' | 'short' | 'far_short' | 'worked' | 'none'; planned: number | null; done: number }[]` over `PLAN_MUSCLE_GROUPS`. It reuses the existing session comparison: `plannedVsDone(aggregate)` (`progress/plan-tracker.ts`, already behind the Summary's "Plan vs done": per exercise `plannedSets`, `doneSets`, verdict `hit | short | over`; null when nothing was planned). For each row, credit its planned and done sets to muscle groups with `muscleSetCredits` (`progress/muscle-sets.ts`, direct only), then compare per group. `plannedVsDone` null → fallback: `muscleSetTotals` over the done sets, worked = direct sets > 0. Needs per feed workout: its `SessionAggregate` (`exercises` with plan targets, `sets`) and catalogue muscles; warm-ups excluded as `plannedVsDone` already does. It also returns `sides: 'front' | 'back' | 'both'` from the 25% rule (direct done sets per side). Missing: a per-muscle roll-up of `plannedVsDone` (new, small) and a stored per-session result on `FeedItem` so the feed does not rebuild every aggregate per page. The app has per-session muscle logic today (`doneSoFarByMuscle` in `in-session-fatigue.ts`, `workoutMuscleGroups`) but no per-session muscle summary on `FeedItem`/`historyView`: add it at feed build (or store at save) so the feed does not reload every session's sets per page.

The build may lack: a stored or derivable PR record list (compute on read, or store at save to avoid recompute per page); stored weekly and block review snapshots dated by week (reviews may be computed on demand, with no history to list); plan-change entries with applied and undone timestamps; block start, end and deload events as dated records; a day type per session (section 8).

**Acceptance checks.**
1. Order is newest first by local date, grouped under week headers, then days.
2. Every card shows only stored or derived facts; a record exists only if it beats all earlier stored history; a first session produces none.
3. Est. 1RM is labelled "Est." and as an estimate to VoiceOver.
4. Chips filter correctly and an empty filter shows its own line.
5. Each card opens the named target; plan-change Undo exists in the detail, not in the feed.
6. Applied and Undone are words, not only colour; no likes, comments, scores or badge art.
7. All text 16 pt or more except filter chips (15 pt, Ben's exception), cards 64 pt or more, chips 44 pt; the whole screen, chip row included, fits 400 px and 360 px without horizontal scroll.
8. Works offline; empty state shows "Start a workout".

**Open questions (max 3).**
1. Fold "Activities" into "Workouts", dropping the existing chip? Recommendation: yes, to hold five chips; the icon tells them apart.
2. Show weekly review cards for the current, unfinished week? Recommendation: no, only on week end, so early-week "below" never appears in the feed.
3. Count a record only for working sets, never warm-ups or imported estimates? Recommendation: yes.

## Body-map artwork (7 Dec, Ben: first drawing too low quality)

The prototype figure now uses the muscle path data from `react-native-body-highlighter` 3.2.0 (MIT licence, (c) 2022 ELABBASSI Hicham): front and back, about 23 regions each, mapped onto our groups (deltoids to Shoulders, abs and obliques to Core, upper back, lower back and trapezius to Back, adductors to Quads; head, feet, knees and tibialis are the plain silhouette; the library's open-palm hands are replaced by our own side-on hands, Ben 7 Dec). Colours stay ours, from muscle status.

Realism (Ben, 7 Dec: "more realistic looking. Also female option"), all vector, buildable in `react-native-svg` or Skia. Each figure draws the same paths in three passes: (1) outline, stroke `t1` at 30%, 4 pt; (2) body, every path filled and stroked skin grey `#6A635D` at 2.5 pt so the gaps close into one silhouette; (3) muscles, the step's radial gradient per path (bounding box, centre 45%/40%, radius 75%) with soft 0.6 pt `rgba(20,18,16,.28)` separation strokes, then fibre lines (0.6 pt black 22%) on pecs, delts, lats and quads. Head, hands and feet use the skin gradient; female hair `#3F3A36`. Strokes do not scale with the figure.

Female figure: `bodyFemaleFront`/`bodyFemaleBack` from the same package, same slug mapping and passes (`#fig-front-f`/`#fig-back-f`, scale 0.17, which matches the male figure's height). Female back has no `head` slug (hair covers it) and no `ankles`; hands are again replaced by our side-on hand, scaled 0.8 and rotated 27 to 29 degrees to follow the more abducted forearms. The figure follows Profile gender (section 3, item 4). For the build the same library renders with `react-native-svg`, which the app does not have yet: adding both is an ADR and a pinned-version dependency change, and the MIT notice goes in the licences screen. Paths were read as data only; no code from the package was run.
