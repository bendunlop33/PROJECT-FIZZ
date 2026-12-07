# Progress visuals, fixes after build 624 (7 Dec 2026)

Prototype: `docs/design/prototypes/progress-visuals-7dec.html` (before/after, example data, Direction D dark tokens, 400 px frames). Not rendered or screenshot-checked: no shell in this session, so no Playwright.

Applies to: Progress > Lifts (Block list), Overall chart, Progress > Training, Block review. Tokens come from `design-system.md`; no new tokens. Chart green is `status.done`; ticks and gridlines use `divider`.

## 1. Lifts, Block list: aligned columns

**Problem.** The STALLED pill takes variable width, so that row's bars shift left. Pull-up shows "0 kg".

**Change.** Fixed grid on every row: name (flexible, one line, truncates with an ellipsis) | block bars 72 pt | top set 56 pt, right-aligned | change 52 pt, right-aligned | status 24 pt. Rows are at least 48 pt tall. A column header row (Lift, Block, Top set, Change) shows once.
- Stalled becomes a 12 pt amber dot in the 24 pt status column, with VoiceOver label "Stalled". A one-line legend ("Stalled" with the dot) sits under the list, shown only if a row has it. Colour plus legend text meets the status rule. The row detail shows the word "Stalled".
- Bars: earlier sessions in `control` grey, latest in green (done), so the eye finds "now" at the same x on every row.
- Change for a stalled lift reads "0%" in secondary text, not green.
- Load display for bodyweight: `BW` when no added load; `BW +10` with added load (the weighted variant); `BW -20` for assisted. Never "0 kg". Percent change for bodyweight lifts uses reps (or added load if any).

**Acceptance.** Every row's bars start at the same x; same for load and %; stalled row identical geometry to others; no row reads "0 kg"; the longest exercise name truncates on one line.

## 2. Axis ticks, every chart

Each x-axis label sits under a 6 pt, 1 pt, faint tick (`divider` colour at about 70%) that connects to a faint vertical gridline running up through the plot. The label is centred on its tick (first label may left-align if it would clip). Horizontal gridlines stay. Same component for Overall, per-lift, Training and any later chart; y-axis labels get a 4 pt tick on the right side as the same rule. Ticks sit at real date boundaries (month start, or week start for Week/Month views), not evenly spaced guesses.

**Acceptance.** All charts use the shared axis component; a label never floats without a tick; ticks are decorative (hidden from VoiceOver); contrast stays faint, not competing with the data.

## 3. Training tab: labels, colour, plan line

- Bars are green (`status.done`), not the neutral accent. The current, unfinished week is the same green at about 55% with the caption "Faded bar: this week".
- Each chart has a bold title above it and the average at right: "Sessions a week  4.3 avg", "Sets a week  62 avg". Time per session is not charted (see 4).
- X-axis: month names at the first bar of each month (Jul, Aug, ...) with ticks from section 2. Week view labels days; Month view labels week starts ("2 Nov"); 3M/6M label months; 1Y labels every second month.
- Target line, dashed, labelled at its left end:
  - Plan running: "plan 6", the plan's training days a week.
  - No plan: "aim 5", the Profile days-a-week setting.
  - If the plan changed days mid-range, the line steps with the plan (label shows the current value).
- Drop the bare "aim 5" text under the chart.

## 4. Averages card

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

1. Is a dot alone enough for Stalled, or should the status column be a short fixed tag like "ST"? Recommendation: dot plus legend.
2. For the Training line, if the plan has 6 days but Profile says 5, should Profile be shown anywhere? Recommendation: no, the plan wins while it runs.
3. "Time per session" trend: is down good (efficient) or bad? Recommendation: neutral amber arrow either way, no judgement.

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
