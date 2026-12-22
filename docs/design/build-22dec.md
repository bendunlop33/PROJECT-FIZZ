# Build spec, 22 Dec 2026

Signed off by Ben on 22 Dec ("Yes everything we have agreed as outstanding pls build"). The mockups are the design; this file settles what they leave open. Where they differ from an older spec, these win. Rules in CLAUDE.md win over both.

| Screen | Mockup (`docs/design/prototypes/`) |
|---|---|
| Today, Start sheet, workout, coach | `app-look-21dec.html` |
| After a workout | `workout-review-21dec.html` |
| Training review | `training-review-21dec.html` |
| Progress | `progress-overview-21dec.html` |
| Settings, gyms, plan setup, backup | `settings-look-21dec.html` |

Reasons and Ben's words: `docs/brief/CHANGELOG.md`, entries dated 2026-12-21 and 2026-12-22.

## Everywhere
- Example data in the mockups is never copied into the app.
- **Nothing that exists today is removed** unless listed here. If a mockup doesn't draw a function, keep it, restyled.
- Hairline dividers instead of boxed cards; one filled button per screen; text 14 pt or larger, Dynamic Type kept; touch targets 44 pt or larger; no underlined links.
- Green: done or good. Amber: needs attention. Coral: muscle low. Gold trophy, thin line: personal best, the same everywhere. Never colour alone.
- Words: `Review`, `Apply`, `Skip`, `Undo`, `Why?`, `Usual`, `As planned`. Minimal copy.
- Light and dark themes, VoiceOver labels and Reduce Motion all work.
- Nothing runs under the clock or Dynamic Island on any screen.

## S1 Today, workout, coach
- Today: layout as drawn. Keep Edit, day picker, gym, `N days behind` row, offline and AI-off status, resume of an open workout, coach offers. Recent always shows minutes.
- Workout: numbered exercise buttons plus `All`; table `Set | Last | kg | Reps | RIR | tick`, centred, `Top set` / `Back-off` as headings above rows.
- `Just logged` bar with − and + for weight and reps, for the newest set only.
- Looking at another exercise never makes it next. Logging one of its sets, or tapping a set's number or ring, does. Tapping its weight or reps only edits that value. Until then the main button reads `Return to <exercise>` and a dot marks the exercise in progress.
- A long sideways swipe on the main frame moves between exercises, following the finger; a short one springs back. A superset is one page and one step.
- Delete a set: press and hold, then Delete, with Undo. The left swipe on a row goes. VoiceOver keeps a Delete action.
- Superset: button `4a-b`, both exercises on one page, one Log button that alternates and names the side.
- Rows for timed sets, cardio, assisted and bodyweight-plus loads keep what they can do now, in the new table.
- Coach changes: a Now / Suggested table with Apply and Skip.

## S2 Start sheet
- Every Start of a planned or built workout opens it; Start again begins. Empty workout skips it. Resume never shows it.
- Effort (`As planned` chosen each time), Time (5 min steps), Rest (one line: `Usual`, `Shorter`, `Your own`; opens top set, back-off, compound, isolation), the resulting exercises, one line saying what changed, Reset.
- Effort rules: `docs/training-guides/effort-today.md` ET1 to ET11. Time: the existing fit (`builder/fit.ts`). Both are pure functions in `packages/domain`. The sheet computes nothing.
- The choice is stored on the workout, and the coach's context and both reviews see it.
- Works offline. Opening the sheet never waits on the coach.
- Replaces the 1 to 5 check-in: its prompts, settings and lighter-session offer go. Past check-ins are kept in Your data, backups and history. Reporting pain stays reachable in the workout as now (rule 9). If the old check-in was the only way to say `ill`, tell the PM instead of dropping it.
- During a workout, Time and Rest stay changeable from the workout's menu.
- Plan builder: set caps use Ben's own rests, not a flat 3 minutes, so short rests aren't capped too early.

## S3 After a workout
- The review runs by itself when a workout is finished, if the coach is connected (ChatGPT plan only, rule 7). It never blocks Save, Done or leaving. States: writing, done, offline or not connected (with Try again).
- It compares only with today's plan and earlier single sessions. At most one suggested change, as a proposal.
- `Next time` list under it: small changes already applied, each with Undo and Why?; `built-in` when the rules made them. Existing Summary functions stay below.
- The figures and numbers come from our data; the coach's words are checked for numbers that aren't in the log.
- Stored with the workout; its headline shows in Recent.

## S4 Training review and Progress
- One review called Training review: weekly, at the end of a block, or `Review now`. With a plan it covers the block; without one, the last 8 weeks or since the first log if shorter.
- Goal lines only for goals Ben set. The likely range is labelled `likely`, and isn't drawn with too few sessions.
- Progress keeps every function in the CHANGELOG correction of 22 Dec.

## S5 Settings, gyms, export
- As drawn: one control per job; Save lit only after a change; destructive actions last, in red, with a confirm.
- A new gym needs only a name: full equipment is assumed and it learns loads Ben uses. `Limited` opens the detailed setup. Existing gyms keep their exact equipment.
- CSV export of all sets, one row a set, Strong-compatible columns where they fit, through the share sheet.

## Working rules for this build
- Several agents share this checkout. Edit only the files your task names. Don't commit, stash, reset or switch branch: the PM reads the diff and commits.
- Run tests for what you touched, not the whole suite (4 cores). Report real output.
- Migrations are forward-only. An update over the old app with an open workout must resume it.
