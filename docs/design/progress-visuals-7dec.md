# Progress visuals, fixes after build 624 (7 Dec 2026)

Prototype: `docs/design/prototypes/progress-visuals-7dec.html` (before/after, example data, Direction D dark tokens, 400 px frames). Not rendered or screenshot-checked: no shell in this session, so no Playwright.

Applies to: Progress > Lifts (Block list), Overall chart, Progress > Training, Block review. Tokens come from `design-system.md`; no new tokens. Chart green is `status.done`; ticks and gridlines use `divider`.

## 1. Lifts, Block list: aligned columns

**Problem.** The STALLED pill takes variable width, so that row's bars shift left. Pull-up shows "0 kg".

**Change.** Fixed grid on every row: name (flexible, one line, truncates with an ellipsis) | block bars 72 pt | top set 56 pt, right-aligned | change 52 pt, right-aligned | status 24 pt. Rows are at least 48 pt tall. A column header row (Lift, Block, Top set, Change) shows once.
- (Ben, 7 Dec) No stalled marker or legend on the list rows. A stalled lift is shown only in the lift detail and the block review. The status column stays so every row keeps the same geometry; the change reads "0%" in secondary text.
- Bars: earlier sessions in `control` grey, latest in green (done), so the eye finds "now" at the same x on every row.
- Change for a stalled lift reads "0%" in secondary text, not green.
- Load display for bodyweight: `BW` when no added load; `BW +10` with added load (the weighted variant); `BW -20` for assisted. Never "0 kg". Percent change for bodyweight lifts uses reps (or added load if any).

**Acceptance.** Every row's bars start at the same x; same for load and %; stalled row identical geometry to others; no row reads "0 kg"; the longest exercise name truncates on one line.

## 2. Axis ticks, every chart

Each x-axis label sits under a 6 pt, 1 pt, faint tick (`divider` colour at about 70%) that connects to a faint vertical gridline running up through the plot. The label is centred on its tick (first label may left-align if it would clip). Horizontal gridlines stay. Same component for Overall, per-lift, Training and any later chart; y-axis labels get a 4 pt tick on the right side as the same rule. Ticks sit at real date boundaries (month start, or week start for Week/Month views), not evenly spaced guesses.

**Acceptance.** All charts use the shared axis component; a label never floats without a tick; ticks are decorative (hidden from VoiceOver); contrast stays faint, not competing with the data.

## 3. Training tab: labels, colour, plan line (SUPERSEDED by section 7 where they conflict)

Still valid from this section: green, ticks at real date boundaries, plan/aim line rule. Replaced: bar chart (now area/line), per-metric chart titles, the "avg" at right (now the headline), month-only x labels for Week/Month (kept).

- Bars are green (`status.done`), not the neutral accent. The current, unfinished week is the same green at about 55% with the caption "Faded bar: this week".
- Each chart has a bold title above it and the average at right: "Sessions a week  4.3 avg", "Sets a week  62 avg". Time per session is not charted (see 4).
- X-axis: month names at the first bar of each month (Jul, Aug, ...) with ticks from section 2. Week view labels days; Month view labels week starts ("2 Nov"); 3M/6M label months; 1Y labels every second month.
- Target line, dashed, labelled at its left end:
  - Plan running: "plan 6", the plan's training days a week.
  - No plan: "aim 5", the Profile days-a-week setting.
  - If the plan changed days mid-range, the line steps with the plan (label shows the current value).
- Drop the bare "aim 5" text under the chart.

## 4. Averages card (REMOVED on Training by section 7; the trend rules below still apply to arrows)

Replaces the three big Sessions / Time / Sets blocks and the "vs Jan - Jun" deltas. One card, three rows, identical for Week, Month, 3M, 6M, 1Y:

| Row | Value | Trend |
|---|---|---|
| Sessions a week | 4.3 | up/down arrow + difference, e.g. up 0.4 |
| Time per session | 62 min | down 3 |
| Sets a week | 62 | up 5 |

- Caption under the card: "vs previous 6M" (previous equal-length period; Week = last week).
- Trend arrows: green when up for sessions and sets; amber when down; flat is "- 0" in secondary text. Neither direction is shown red, since a lower number can be a deliberate deload. Arrow plus number, never colour alone.
- Averages divide by full weeks in range (current partial week excluded). No data in the previous period: trend shows "-".
- No total time headline anywhere.

## 5. Block review, graphical

Order top to bottom, each its own card:
1. **Summary bars.** Sessions done vs planned as a progress bar with "21 / 24" in a fixed right column; time vs plan likewise (grey fill, since it is not a goal to maximise).
2. **Lifts.** Per lift: name on its own full-width line (truncates, never wraps beside numbers); below it a row with targets-hit dots on the left (filled green = hit, amber ring = missed, one dot per session, max 8 then "+n") and the numbers on the right on their own line: start, arrow, end, change ("22.5 -> 25 kg +11%"). Legend under the list.
3. **Sets a week by muscle.** Horizontal bar per muscle against a shaded band for the target range; label row above each bar with the muscle and "9 / 12-16". Out-of-range bars turn amber and add the word "below" or "above" (colour plus text). Target ranges come from the playbook, not invented here.
4. **Feel.** Three chips with counts: Easy, Right, Hard (from the rated sessions). Counts only, no score.

Removed: prose sentences summarising the same numbers. Dots and bars have text equivalents in VoiceOver (e.g. "Incline Dumbbell Press, 3 of 4 sessions hit target").

**Acceptance.** No exercise name shares a line with numbers; every block-review fact is visible without reading a sentence; all text at least 16 pt; the layout survives Dynamic Type by stacking chips and truncating names.

## Data needed

Existing view functions only, plus these fields if missing: per-lift per-session target-hit boolean; bodyweight flag and added load on lift rows; plan days a week from the active plan (fall back to Profile); previous-period averages; muscle weekly set targets from the playbook; per-session feel rating counts.

## Open questions (max 3)

1. Is a dot alone enough for Stalled, or should the status column be a short fixed tag like "ST"? Resolved by Ben, 7 Dec: no marker on the list.
2. For the Training line, if the plan has 6 days but Profile says 5, should Profile be shown anywhere? Recommendation: no, the plan wins while it runs.
3. "Time per session" trend: is down good (efficient) or bad? Recommendation: neutral amber arrow either way, no judgement.

## 7. Progress > Training v2: average headline, one chart, compare (Ben, 7 Dec)

Prototype: section 9 of the HTML file (frames A to D). Not rendered or screenshot-checked: no shell this session, so no Playwright. Pattern borrowed: metric chips, headline with change, range chips, compare sheet with radio rows. No artwork or colours copied; Direction D tokens only.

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

**Interactions.** Tap chips; tap Compare opens the sheet; swipe down or Close dismisses. Touch and hold on the chart (optional, build later) shows the value and date for a point. VoiceOver: chart is one element: "Sessions a week, 6 months, average 3.4, up 0.4 from prior 6 months, plan 6." Ticks hidden. Read only, no undo.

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

## 8. Month calendar, type icons (Ben, 7 Dec)

Prototype: section 10 of the HTML file, frames A to C. Not rendered or screenshot-checked: no shell this session, so no Playwright. Pattern borrowed: icon-in-circle days, ringed today, weekly column. No artwork copied; icons are SF Symbols through `apps/mobile/src/ui/Icon.tsx`. The prototype uses letter and arrow stand-ins because a browser cannot draw SF Symbols.

**Where it lives.** `All workouts` (`apps/mobile/src/screens/history/HistoryScreen.tsx`, reached from Progress top right). Add a `List | Month` segment under its title; List stays the default. Reasons: History already takes a `month` (`YYYY-MM`) param and opens from Training's "October workouts >", and it is the screen about specific days; Progress > Training is about trend and should stay charts only. The Training link "October workouts >" opens Month view on that month. Not a new tab.

**Purpose.** Which days did I train, and did I hit the week? Primary action: tap a day.

**Layout.** Month header (48 pt: previous, "December 2026", next; chevrons 44 pt; swipe sideways also switches). Weekday row (M T W T F S S, 16 pt). Grid: 7 day columns of 44 pt, 64 pt rows, plus a 60 pt week column on the right (fits 400 px). Each day: 36 pt circle above a 16 pt tabular date. Beneath: "2 weeks at plan" (only if 2 or more) and a legend of the icons present this month.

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

**Icon set (SF Symbols; names to verify in the SF Symbols app, replace any that do not exist).** Push `arrow.up.to.line`; Pull `arrow.down.to.line`; Legs and Lower `figure.step.training`; Upper `figure.arms.open`; Full body `figure.strengthtraining.functional`; empty or other strength `dumbbell.fill`; Run `figure.run`; Ride `figure.outdoor.cycle`; Swim `figure.pool.swim`; Walk `figure.walk`; Sport and Other `figure.mixed.cardio`. Custom-named day with no known type: its first letter, 17 pt bold, in the same circle. Endurance icons use the same green circle (done is done); the legend names them.

**Week column.** "done / plan", e.g. "4/6", tabular. Done = strength workouts finished that Monday to Sunday week; plan = training days a week from the active plan, else the Profile aim (as section 7); with neither, the count alone. Green text with "4/4" met, secondary otherwise; the number is the status, so no colour-only cue. Imported runs and rides show as icons but do not count toward the strength plan (see questions). Current week shows progress so far ("1/6").

**Streak (only this, no flames).** "N weeks at plan": consecutive completed weeks, ending with the last full week, where done >= plan (or aim). The current week counts only once met. Hidden below 2, and when no plan or aim exists. Text only, no icon. Tapping shows "Why?": the definition.

**Day sheet (shared sheet, 16 pt rows).** Tap any day. Title "Sat 5 Dec", Close right. One 48 pt row per workout, 17 pt: type icon, name ("Push"), duration or distance (actual result), chevron; tap opens the workout summary or activity detail. Past empty: "Rest day". Missed: "Missed: Pull". Future planned: planned day name, no link. No edit actions here.

**States.** Empty month: plain grid, "No workouts". Loading: outline circles, no week numbers. Error: "Can't load. Retry." Offline and AI unavailable: no change (local data). Months before the first workout: plain, previous chevron disabled at the earliest month.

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

## 9. Activity feed (Ben, 7 Dec: "an activity feed you can scroll through")

Prototype: section 11 of the HTML file, frames A to C. Not rendered or screenshot-checked: no shell this session, so no Playwright. Check by eye at 400 px. Pattern borrowed: a dated, scrolling stream of compact cards. No social parts (no likes, comments, follows, sharing).

**Where it lives (decision).** The List side of `All workouts` (`HistoryScreen.tsx`) becomes the feed. It already is a newest-first list grouped by week with an `All | Workouts | Activities` filter (`FEED_FILTERS`, `groupFeedByWeek`), so the feed extends it instead of adding a screen. Segment stays `List | Month`; rename "List" to "Feed". Rejected: expanding Today's Recent (Today must stay one-tap to resume, and a long scroll there pushes the primary action away); a new tab (navigation is full, and this is read-only history).
**Feed vs Month.** They answer different questions. Month: "which days did I train, did I hit the week?" (pattern, spatial, needs no reading). Feed: "what happened, in order, and what changed?" (events, includes things with no day-cell: records, reviews, plan changes). Month taps lead to the day sheet; the feed is where the sheet's links are listed with context. They share data and one header; the feed does not repeat the week-met column.

**Purpose.** What happened lately? Primary action: tap a card to open it.

**Layout.** Title "All workouts"; segment `Feed | Month` (44 pt); filter chips row (All, Workouts, Records, Reviews, Plan; 44 pt tall, horizontal, wraps to scroll at large type); then week headers ("This week", "Last week", "30 Nov", sticky, 16 pt semibold secondary) with day sub-labels ("Sat 5 Dec", 16 pt) over cards. Cards: 12 pt radius, surface fill, min 64 pt, 16 pt text minimum, one line of title, one line of detail, chevron when tappable. The existing select/delete mode and "Recently deleted" footer stay as built.

**Card types (all from stored data).**
| Type | Icon | Title | Detail line | Tap opens |
|---|---|---|---|---|
| Workout | day-type icon (section 8) | Name ("Push") | "52 min, 18 sets, Bench 80 kg x 6" (actual; top lift = heaviest done working set) | Workout summary |
| Imported activity | endurance icon | "Run" | "5.2 km, 31 min" plus "Imported" caption | Activity detail |
| Record | `trophy` | "Bench press" | "80 kg x 6, best so far" or "Est. 1RM 96 kg (estimate)" | That lift's Progress |
| Weekly review | `chart.bar` plus 44 pt body-map thumbnail (section 6, no chips) | "Week review" | "4 of 6 sessions, 2 muscles below range" | Weekly review |
| Block review | same | "Block 2 review" | "6 weeks, 22 sessions" | Block review |
| Plan change | `arrow.triangle.2.circlepath` | "Plan updated" | "Bench +2.5 kg, next session" and state word "Applied" or "Undone" | Changes detail (existing `ChangesScreen`) with Undo if still allowed |
| Deload, block start or end | `flag` | "Deload week" / "Block 3 started" / "Block 2 ended" | Date range | Block review or Plan |
Colour: record uses accent outline, not a new hue; status is always a word ("Applied", "Undone", "Imported", "Estimate"). Thumbnails are optional: if the review has no done sets the card shows no thumbnail.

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

**Interactions.** Tap card opens its target. Pull to refresh not needed (local). Chip tap filters; one chip at a time. Select mode (existing) applies to workout and activity cards only; other cards are not deletable here. Plan-change Undo is not offered on the card itself, only in its detail, so a scroll cannot undo a change by accident. Swipe on cards: none new. Voice: "show my records" is a coach navigation action, no feed-specific voice. VoiceOver: each card one element, "Saturday 5 December, Push, 52 minutes, 18 sets"; week headers are headings; chips are a tab-like group with selected state. Dynamic Type: card detail wraps to 2 lines, thumbnails stay 44 pt.

**Copy.** Segment "Feed", "Month". Chips "All", "Workouts", "Records", "Reviews", "Plan". Existing chip "Activities" is folded into Workouts (imported runs show an endurance icon and "Imported"). Headers as above. Words: "Applied", "Undone", "Imported", "Est. 1RM", "Show more". Targets never appear on feed cards except inside a plan-change line, where the word "next session" marks it as a target; everything else is an actual result.

**Data needed.** Extend `FeedItem` (`packages/domain/src/history-feed.ts`) from workout and activity to: `record`, `review` (weekly, block), `plan_change`, `block_event`, all with local date and ids; `filterFeed` gets the new filters. Sources: `historyView`/`historyFeedFrom` (existing), a records derivation over stored sets (pure domain, tested), stored weekly and block reviews, the changes log behind `ChangesScreen`, block and deload records from the plan. The build may lack: a stored or derivable PR record list (compute on read, or store at save to avoid recompute per page); stored weekly and block review snapshots dated by week (reviews may be computed on demand, with no history to list); plan-change entries with applied and undone timestamps; block start, end and deload events as dated records; a day type per session (section 8).

**Acceptance checks.**
1. Order is newest first by local date, grouped under week headers, then days.
2. Every card shows only stored or derived facts; a record exists only if it beats all earlier stored history; a first session produces none.
3. Est. 1RM is labelled "Est." and as an estimate to VoiceOver.
4. Chips filter correctly and an empty filter shows its own line.
5. Each card opens the named target; plan-change Undo exists in the detail, not in the feed.
6. Applied and Undone are words, not only colour; no likes, comments, scores or badge art.
7. All text 16 pt or more, cards 64 pt or more, chips 44 pt, fits 400 px without horizontal scroll (chip row aside).
8. Works offline; empty state shows "Start a workout".

**Open questions (max 3).**
1. Fold "Activities" into "Workouts", dropping the existing chip? Recommendation: yes, to hold five chips; the icon tells them apart.
2. Show weekly review cards for the current, unfinished week? Recommendation: no, only on week end, so early-week "below" never appears in the feed.
3. Count a record only for working sets, never warm-ups or imported estimates? Recommendation: yes.

## 6. Body-map muscle review (weekly review and Block review)

Prototype: frames 6 to 8 in `docs/design/prototypes/progress-visuals-7dec.html`. Not rendered or screenshot-checked: this session had no shell, so no Playwright run. Open the file at 400 px and check by eye.

**Purpose.** Which muscles got too few or too many direct sets? Primary action: tap a flagged muscle. The map leads; Numbers is the second view. Segment `Map | Numbers`, default Map. Same component in two places: Weekly (Library > Plan > Changes / Progress this week; one week's sets) and Block review (weekly average over the block, replacing the "Sets a week by muscle" card in section 5 when Map is shown; Numbers shows that card).

**Layout (400 px).** Header segment Map | Numbers. Title row "Direct sets, this week" (Block: "Direct sets a week, avg") with a Front | Back segment (44 pt tall). Card: map left (150 x 321 pt), chip column right, one chip per flagged muscle, each at least 56 pt tall: name, then arrow, sets and "/ min-max". Legend under the card (swatch plus word). Selected region gets a 3 pt accent outline and its chip an accent outline. Sheet opens under the card, using the shared sheet sizes: 16 pt rows, 48 pt high, grab handle, "Close".

**Artwork.** Original stylised regions drawn as inline SVG (half-figure paths mirrored), in the prototype's `<defs>`. Regions: chest, shoulders (front and rear delts), biceps, triceps, forearms, core, quads, hamstrings, glutes, calves, back (lats and traps, one group). Region fill is a CSS variable per muscle, so the build sets `--r-<muscle>` from status.

**Colour and non-colour cues (real data only).** Status comes from `muscleStatus` and `overTarget` in `packages/domain/src/progress/muscle-sets.ts`, using the range from `directRange`.

| State | Rule | Fill token | Pattern | Marker |
|---|---|---|---|---|
| In range | `in` and not over | `--done` | solid | none |
| Over target | `overTarget` (above range top, up to 20) | darker green `#2F7A52` | solid | none |
| Below | `below` | `--warn` | diagonal stripes | down arrow |
| Above | `above` (more than 20 direct sets a week) | `--danger` | dots | up arrow |
| No data | no done sets, no range, or no group | `--divider` grey | flat | none |

Amber vs coral are close for some colour-blind users, so stripes vs dots and the arrows carry the difference. No gradients, no intensity scale, no score. A muscle with 0 done sets but a range counts as below (0 is real data); a muscle with no range (no goal set) is no data.

**States.** Normal; empty (no done sets in the period: all grey, one line "No sets this week", chips hidden); loading (grey map, chips absent); no goal (all grey, Numbers shows sets without a band); partial current week (Weekly only: "in progress" caption, still flagged by the same rules, so early-week "below" can show; caption "Week in progress" mitigates); offline and AI unavailable change nothing (local data).

**Interactions.** Tap region or chip: select and open the sheet (tap again or Close dismisses). Chip tap on the other side flips Front/Back to show the region. Swipe sideways on the map flips Front/Back. VoiceOver: the map is a group; each region is a button reading "Back, 5 sets, below 6 to 10"; Numbers is the accessible default order. Region hit areas at least 44 pt: small regions (forearms, calves) get an invisible padded hit path; chips are the fallback. No undo needed (read only).

**Sheet content.** Weekly: Direct sets this week; Target (range, "target" word); Last week with arrow and change; then the lifts that trained it with their direct sets (done working sets only), top 5 then "+n". Block: Avg direct sets a week; Target; First half then second half ("4 -> 6"); Previous block with arrow; lifts with average sets a week. Change arrows follow section 4: up green, down amber, neither red.

**Numbers view.** Row: muscle, sets (tabular, right), range bar 104 pt wide on a 0 to 24 sets scale with the target band shaded, then the arrow. Bar colours match the map; the arrow is the non-colour cue. Fixed body order. Block: same list with the average; the first-to-second-half hint lives in the sheet and under the chips.

**Copy.** Titles "Direct sets, this week" / "Direct sets a week, avg"; segments "Map", "Numbers", "Front", "Back"; legend "In range", "Below", "Above", "Over target", "No data"; sheet rows as above; empty "No sets this week". "Direct" because sets counted are done working sets assigned to their prime mover only; indirect work is not credited. The sets are actual results; the range is a target.

**Data needed.** `buildProgressView` per muscle group: direct done working sets for the week, and per half-block; `directRange` plus `muscleStatus`/`overTarget` (existing); previous week and previous block; lifts contributing per muscle. Mapping from catalogue prime muscles to the 10 `PLAN_MUSCLE_GROUPS` plus Forearms (no range) and the map regions (Back covers lats and traps).

**Acceptance checks.**
1. Each region colour and pattern is derivable from a status; no region is coloured without a done-set count or range.
2. Greyscale screenshot: all four states still distinguishable.
3. Every flagged muscle appears as a chip and as an arrow in Numbers.
4. All text at least 16 pt; chips and rows at least 44 pt; fits 400 px without horizontal scroll; Dynamic Type stacks the chip column under the map.
5. Weekly shows one week's sets; Block shows the mean over full weeks, with the partial week excluded.
6. No score, no percentage of "recovery", no total.

**Possible missing data.** Per-set prime-muscle attribution (catalogue prime vs secondary); Forearms and Traps are not in `PLAN_MUSCLE_GROUPS` (forearms shown grey, traps merged into Back); half-block split; previous-block averages; range per muscle if priorities differ by block (use the range active in that block); warm-up flag on sets to exclude them.

**Open questions (max 3).**
1. Should secondary muscles ever count (e.g. 0.5 set)? Recommendation: no, direct sets only, matching the playbook ranges.
2. Show Forearms and Traps as separate ranged regions? Recommendation: no, no approved range; keep grey and merged.
3. Mid-week, should "below" be shown before the week ends? Recommendation: yes with a "Week in progress" caption, since hiding it delays a useful nudge.
