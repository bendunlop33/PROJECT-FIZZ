# Two reviews: Workout review and Coach review (Ben approved, 22 Dec 2026)

Ben: "Is this too complicated now" → two reviews, not four. "Yes build all bar the backup."
Look: `prototypes/coach-review-22dec.html` (after a workout, Progress, Recent). Where it differs from this file, this file wins.
Replaces build-22dec S4's review screens and the older week and block review screens. Existing CLAUDE.md rules all apply.

## 1. A review point (both reviews)
- Statement (bold), one short line, a small picture on the right (~84 pt), then the change with `Skip` / `Apply` if there is one.
- Tap the point: it opens in place to the full picture and the coach's longer reasoning. One open at a time. Skip/Apply never need opening.
- Pictures are drawn by code from the log; the coach only writes words and picks from candidates code offers. Kinds: lift line, last time vs today bars, set-by-set bars, body map, session dots.
- Each change says where it lands: `Push, every week`, `Next block`, `Next week only`, `Next Push`.

## 2. Workout review (Summary)
Name, `Today, 37 min, 10 sets`, body map of that workout. Headline. 1–2 points. At most one change. `Next time` rows with Undo. `How did it feel?`. `Done`.
Compares only with that day's plan and earlier single sessions. Every existing Summary function stays reachable. Without the coach: numbers and Next time stay, one line `Couldn’t review` / `Try again`.

## 3. Coach review (Progress, under the numbers)
- Weekly as now (week ending Sunday 18:00, or next open), one stored per week, all kept under `Earlier`. In full on the page, not behind a click.
- `Coach review, 20 Dec` + `Earlier`; headline (overall picture, not a repeat of point 1); **This week**: one line and the session dots; **Your progress**: 2–3 points, at most 3 changes.
- Looks back over the current plan so far, or up to 8 weeks with no plan. Plus older history as context only: each main lift's best ever and roughly 3, 6 and 12 months ago; left out where not logged; never the basis of a change on its own.
- Coach unavailable: the last review stays with its date, and the one-line `Couldn’t review` / `Try again`.
- **Which lift gets a picture:** code offers main lifts with enough sessions that are falling, flat about 3 weeks, behind a goal, or (only when nothing is wrong) the standout. Easier and deload workouts don't count against a lift. The coach picks from those only; at most two lifts. Most important point first, of any kind. Body map only when a muscle is short.
- **When a plan ends** (or is stopped early): that week's review covers the whole plan, same layout. This week's line becomes sessions done of planned; points cover the plan; then **Next block**: one lift a row, `100 → 105 kg`, a reason under any drop, `Start next block`, `Not yet`. One button starts it, no separate Apply. It is also the plan's review from Library and Earlier blocks.
- The old week and block review screens and their entry points (Today, Recent, Library, All blocks, Recap) all open this one. Old stored reviews stay readable under `Earlier`. No code-only week review is made any more. Anything only the old screens did (block feel, muscle change offer) moves here or is listed for the PM; nothing dropped silently.

## 4. Progress page
- Header: `Progress`, `All workouts`, `Ask` (no floating pill). Tabs Lifts, Training, Body.
- One period control `This block ⌄` → This block, Week, Month, 3 months, 6 months, 1 year, Earlier blocks. Opens on This block, or Month with no plan. ‹ › stepping stays for calendar periods. It changes the numbers, never the review. Same control on every tab (This block = the block's dates).
- Lifts: one line a lift: name, best weight, change. Tap: its page (the block's week-by-week, or the period's chart). `All exercises`. Compare stays reachable.
- The review sits below the lifts on Lifts.
- One rule for up / flat / stuck / down in every place that says it (rows, points, lift pages, block, coach's facts). Say what the change is measured on. Reps-only lifts show reps (`+2 reps`), never `0 kg`.

## 5. Apply
- With a plan: as now (that day every week; swap everywhere; next week only; schedule; goal). Moves, sets, adds and swaps also carry into later blocks; lighter weeks don't.
- Plan ended: Apply lands in the next block and shows in the Next block list before it starts.
- No plan: move, sets, add, swap change the next workout of that type only (Up next's), once, with Undo. Saved workouts are never changed. Goals as now. No lighter week or days a week.
- No plan: the coach may offer to draft one, with `See draft`, when several lifts are stuck, the same muscles keep being missed, or weeks are very uneven. Skipped: not offered again for 8 weeks unless something big changed.
- Rules 2, 5 and 9 as ever: done sets untouched, stale refused, idempotent, pain blocks added work.

## 6. Facts for the coach
- Direct sets and sets from other lifts, both, labelled. `Assisted` reads `from other lifts` everywhere on screen.
- Plan › Muscles shows Triceps 0 with nothing from other lifts beside 10 chest and 10 shoulder sets: find out why; fix it if wrong, or say why it is right.

## Not in this build
Online backup; redesign of Library › Muscles; updating saved workouts from a review.
