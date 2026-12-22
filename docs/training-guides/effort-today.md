# Effort today: what Easier, As planned and Harder change

**Summary (plain words, for Ben)**
1. Strength varies by about 4% between tests, and adjusting to the day works about as well as a fixed plan, not clearly better. So the choice is worth having, but each step should be small.
2. **Easier:** about 5% lighter, same reps, one more rep in reserve, and one set fewer where there are three or more accessory sets or back-offs. The heavy top set stays.
3. **Harder:** one small push per exercise. The top set gets one more rep, or the next weight if last time clearly supports it. Up to two accessories get one more set if there's time. Always at least one rep in reserve.
4. Harder changes nothing on a pain-held exercise, in a deload week, on a comeback, or after a missed target. An Easier day never counts as a miss or a stall. A Harder success is kept, but not added to next time.
5. The direction has some support. **The exact sizes have no direct trial behind them**: they're worked out from strength variation and reps-in-reserve arithmetic.

*Library file with rules ET1–ET11 (Coaching knowledge, CLAUDE.md rule 10). **Approved by Ben 22 Dec 2026, in force.** Not medical advice: pain holds progression on that movement (rule 9) and the coach suggests seeing a professional; it never diagnoses. Compiled by the training researcher; sources checked 2026-12-22 unless stated. Code was read, not run.*

**Trigger.** Ben, 22 Dec 2026: *"I like the easier, harder, or as planned, because it might depend on how I'm feeling on the day."* The choice sits on the Start sheet with As planned preselected, applies today only, and replaces the 1–5 check-in.

## Playbook rules (approved 22 Dec 2026)

Terms:
- **As planned**: today's target after every existing rule has run (history, SF1–SF9, deload, return, pain hold, snapping).
- **RIR** = reps in reserve = 10 − RPE.
- **J** = the % jump to the next achievable load.
- **Comparable** = SF2's like-for-like exposure.

| ID | Rule | Applies when | Evidence grade | Sources |
|---|---|---|---|---|
| ET1 | **One choice, today only.** As planned is preselected every time and changes nothing. Easier and Harder are always worked out from As planned, never from each other, so switching back and forth never compounds. Easier never raises any value; Harder never lowers one. Only sets not yet done change. Warm-ups are re-planned from the new first working load. Values Ben typed, timed sets and cardio stay as they are. The plan and template never change. | Start sheet | Moderate (adjusting to the day is about as good as a fixed plan) / Practice (three choices) | [Hickmott 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8762534); [Colquhoun 2017](https://read.qxmd.com/read/28129275/comparison-of-powerlifting-performance-in-trained-men-using-traditional-and-flexible-daily-undulating-periodization); [Walts 2021](https://www.pubmed.gov/33900253/) |
| ET2 | **Easier, main lift.** Top set: **−5% load, same reps**, target RPE −1 (never below 6). Back-offs: the same % lighter as the top, rounded down, same reps, RPE −1. On a bar or plate-loaded machine, use the nearest load at or below that which is reached from the Easier top set by only taking plates off (PC1), unless it is over 10% lighter than the planned back-off; then the number above (22 Dec). Sets: keep the top set; **one back-off fewer only if there are 3 or more**. Straight-set main lifts: the same load and RPE change, one set fewer only from 4 or more. | Easier | Weak (sizes derived from strength variation and RPE loading) + Practice (cut back-offs before the top set) | [Grgic 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986); [Craven 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/); [Helms 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5877330/) |
| ET3 | **Easier, accessories.** **One set fewer from 3 or more** (never below 2), then −5% load at the same reps, RPE −1 (never below 6). Assisted machines: one step more assistance. Bodyweight: 1 rep fewer. A planned AMRAP or test: stop at its minimum reps. | Easier | Practice | ET2's sources; `lighter-session.ts` (existing pattern) |
| ET4 | **When one step is too big.** Easier: use the lighter achievable load nearest to −5%. If even that is **more than 10% lighter**, or there is no lighter load, keep the load and do **1 rep fewer** (minimum 1). Harder: never take a load step above **5%**; add a rep instead. Never below the equipment's minimum or above its maximum. | Every changed load | Guardrail (rule 4) + Weak (1 rep ≈ 2.2–3.2% load) | [equipment-aware-progression.md](equipment-aware-progression.md) EQ1–EQ10; rule 7 |
| ET5 | **Harder, main lift.** Change the **top set only**, one lever only. **Default: +1 rep at the same load**, target RPE +1, **never above RPE 9**, and never past the rep cap (7-F). **Instead, the next achievable load at the same reps** only if all of these hold: today's planned load isn't already above last time's; J ≤ 5%; last time's RPE was logged; and **(last reps − today's reps) + last RIR − ⌈J ÷ 2⌉ ≥ 1**. Back-offs and set count stay as planned. Straight-set main lifts: +1 rep on the last set only. | Harder | Weak + Practice. Moderate that strength doesn't need sets closer to failure | [Robinson 2024](https://sportrxiv.org/index.php/server/preprint/view/295); [Refalo 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800); rules 3, 7 and D3 |
| ET6 | **Harder, accessories.** After the time fit, **+1 set on at most 2 accessories**, the day's main muscle group first. Conditions: it fits the time Ben chose; at most 4 sets on that exercise; at most 8 direct sets for that muscle today; the time fit didn't trim that exercise. Every other accessory: +1 rep on its last set if that set is planned at RPE 8 or below, else unchanged. No accessory load steps. | Harder | Strong (more weekly sets → more growth) / Weak (one extra set on one day) / Practice (the limits) | Rule 1; VC3; `FIT_RULES.maxAccessorySets` |
| ET7 | **When Harder does nothing to an exercise:** a pain hold (rule 9; if the pain has no movement chosen, every exercise); a deload or lighter week; an R2/R3 return; no comparable history, or an `est.` target (SF3); last comparable session missed its target, or the lift is `Stalled`; already at RPE 9 or above; a planned AMRAP, test or taper. With the endurance switch on, no extra leg set within 48 h of a key session. If nothing in the workout can change, Harder is unavailable. | Harder | Guardrail (rule 9, SF9) + Practice | CLAUDE.md rules 4 and 9; [return-to-load.md](return-to-load.md); rule 12 |
| ET8 | **Order with the other rules.** (1) As planned. (2) Easier, or Harder's rep/load change. (3) Time fit. (4) Harder's extra sets, only in time left over. Time freed by Easier isn't refilled unless Ben raises Time himself. Easier's cuts are never offered as carry-over or make-up sets. **Deload week + Easier:** loads and RPE stay at the deload's; one set fewer, never below 2. **Return (R2/R3) + Easier:** use the lower load of the two, never both cuts. **SF:** count P after the set changes; Easier may still not exceed As planned. **Rule T:** compares with today's changed target; no "too easy" offer on an Easier day; missing only Harder's extra rep never triggers "too hard". | Start sheet, Time, rule T | Practice + guardrails | `builder/fit.ts`; `builder/deload.ts`; SF1–SF9; R2–R3; rule 1 (no make-up) |
| ET9 | **An Easier day never counts against Ben.** Store the choice on the workout. An Easier exposure is skipped when picking next targets and in both stall checks: not a miss, not a "no new best". The next target comes from the newest comparable session that wasn't Easier. **Exception:** an exercise where every As planned set was done at the As planned load and reps or better counts as a normal session. It still shows in history, `Last`, records and volume, and it still counts as training for R1's gap. If the newest non-Easier session is more than 28 days older, use the lower of the two loads. If only Easier history exists, use it. | Next targets, ST1, ST2, weekly review, block view | Practice (matches how deload weeks and SF5 are handled) | [frequency-and-volume-caps.md](frequency-and-volume-caps.md) ST1–ST3; SF2, SF5; `skipDeload` |
| ET10 | **A Harder success is kept, not added to.** It counts as a normal session (history, records, `est.` 1RM). If it was logged **at or below the As planned RPE**, normal progression runs from what he did. If **above** it (or no RPE), next time repeats what he did, with no extra step. Next time's target RPE goes back to the plan's. Meeting As planned but not the extra rep or load is a hit. Failing at the *raised* load is not a miss: next time returns to the As planned target. Falling short of As planned at the As planned load is an ordinary miss. Added sets aren't carried forward or offered as `Keep for next time?`. | Next targets, stall checks | Practice (rule 4: one rating is ± 1 rep) | Rules 4, 7 and 8 |
| ET11 | **Repeated Easier: at most one offer.** After **3 Easier workouts in a row within 14 days**, the Summary shows one `Lighter week?` offer (existing lighter-week proposal, Apply/Undo, LW1–LW3). Skip it in or within 7 days of a deload, or on a return. If Ben ignores it or says no, nothing more for 28 days. Never at Start, never a comment on the picks, never applied by itself. Repeated Harder: no offer. | Summary | Practice | Rule 10; [early-lighter-week.md](early-lighter-week.md) |

### Conflicts and flags (for Ben and the PM; not resolved here)

1. **Harder vs approved rule 1** ("sets grow only when he asks"). I read tapping Harder as asking, for today only. ET6 depends on Ben agreeing.
2. **Harder in a deload week does nothing.** CLAUDE.md rule 3 says that once Ben says yes, the coach's judgement limits don't block it. This rule defines what the *button* does. Ben can still type a heavier weight or ask the coach.
3. **It replaces two existing "lighter" sizes with one.** The low-check-in session (`LIGHTER_SESSION_RULE`: −10% and one fewer set) should retire with the check-in. Otherwise there would be two different lighter sessions.
4. **ET11 is a new prompt type.** Rule 10 triggers on falling performance; ET11 triggers on Ben's own picks. The cautious alternative is no offer at all, and the coach only mentions the pattern if he asks.
5. **ET9 adds a skip case to approved ST1/ST2 and rule 8.** ST2 already skips "planned light sessions", so this mostly makes the wording explicit.
6. **ET10 vs the 21 Dec rule** ("never plan last time's weight, or less, for fewer reps"). They agree after a Harder success: next time holds the same load and reps. That rule must ignore Easier days, and a failed raised load, when it reads "last time".
7. **R1–R6 are still candidates**, so ET7 and ET8's return cases wait on them. Until then they apply to any gap of 14 days or more, which the code already treats as a gap.
8. **No guardrail is overridden:** loads snap to real equipment, pain holds win, done sets are untouched, Undo stays.

---

## 1. What the evidence says

### Does adjusting to the day help?

**Documented fact**
- **Adjusting load by RPE or bar speed is about as good as fixed percentages (Moderate).** Hickmott et al. 2022 (*Sports Med Open*; 15 studies pooled, 6 on load): 1RM difference 2.07 kg in favour of autoregulation (95% CI −0.32 to 4.46, p = 0.09). RPE-based: 3.15 kg (−0.14 to 6.45, p = 0.06). Velocity-based: 0.88 kg (−2.59 to 4.34). None is significant. Growth couldn't be pooled for load (one study). No competing interests declared. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC8762534)
- **Choosing the day's session is about as good as a fixed order (Weak to Moderate; three small trials).**
  - Colquhoun et al. 2017 (*JSCR*; 25 trained men, 9 weeks): similar squat, bench and deadlift gains. No difference in motivation or satisfaction either. [Abstract](https://read.qxmd.com/read/28129275/comparison-of-powerlifting-performance-in-trained-men-using-traditional-and-flexible-daily-undulating-periodization)
  - Walts et al. 2021 (*JSCR*; 32 college lacrosse players, 8 weeks): volume and intensity changed daily from a readiness questionnaire. No between-group differences (p = 0.17–0.95). [PubMed](https://www.pubmed.gov/33900253/) (abstract via search). This is the closest test of Ben's idea.
  - McNamara & Stearne 2010 (*JSCR*; 16 beginners, 12 weeks): leg press rose 62 kg vs 16 kg with a free choice of day; chest press and jump didn't differ. [Record](https://lida.sport-iat.de/ta/Record/4019534?lng=en). With 8 people a group and one of three measures differing, I give it little weight.
- **How readiness relates to performance is unclear.** Greig et al. 2020 (*Sports Med*, narrative review) define readiness as variation from non-training factors such as sleep, nutrition and illness, and say how well-being measures relate to performance is still unclear. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC7575491/)

**My reading.** The choice is safe and probably costs nothing. It isn't proven to build more strength. Its real value is that Ben will use it, and that it keeps a bad day from turning into a missed target.

### How much does strength vary from day to day?

- **About 4% (Moderate for the figure).** Grgic et al. 2020 (systematic review, 32 studies, n = 1,595): median coefficient of variation for repeated 1RM tests 4.2% (range 0.5–12.1%); upper body 4.1%, lower body 4.7%. Tests were 1–10 days apart. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986). This mixes true daily variation with testing error, so real variation is probably smaller.
- **Poor sleep costs about 3% strength (Moderate).** Craven et al. 2022 (meta-analysis): strength −2.85% (95% CI −4.47 to −1.23, 66 outcomes), more in the lower body (−3.42%) than the upper (−1.63%, not significant). Strength-endurance −9.85%, but from 5 studies and unstable. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/)
- **Mental fatigue costs some reps (Weak to Moderate).** Solon-Júnior et al. 2026 (meta-analysis, 11 studies): resistance-exercise volume g = −0.39; the authors call the evidence low quality. [Record](https://cris.unibo.it/handle/11585/1065103) (via search)

### Why −5% for Easier

- Helms et al. 2018 (trained men, 8 weeks) moved load **2% per 0.5 RPE**, so 4% per RPE point. RPE-based and percentage-based groups gained similarly (squat +17.1 vs +13.9 kg, p = 0.32). [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC5877330/)
- The arithmetic (Epley, as the app uses; mine, `est.`): 100 × 6 at RPE 8 implies about 127 kg. On a normal day, 95 × 6 is about RPE 6. On a day 4% weaker, it's about RPE 7.5. So −5% lands near the RPE 7 target either way: a true bad day is absorbed, and it still feels easier.
- **−10% is too much for one day.** That's the deload week's size. Making Easier equal to a deload would lose more training than a normal bad day calls for.
- **Load and reserve first, then accessory sets, then back-offs, top set last.** The heavy set is what best keeps strength (rule 2, Strong for heavy loads). Volume lost on one day is small, and rule 1 already says not to make it up. The order itself is Practice.

### Why Harder is small

- Robinson et al. 2024 (meta-regressions): growth rises as sets end closer to failure; strength gains are similar across a wide range of RIR. Model fit was modest and RIR was estimated. [Preprint](https://sportrxiv.org/index.php/server/preprint/view/295). So on a main lift, grinding closer to failure buys little strength.
- Refalo et al. 2023 (bench press, trained men and women): bar speed fell about 25% after failure sets, 13% at 1 RIR and 8% at 3 RIR. At 24 h it was still down after failure and 1 RIR, but not 3 RIR; the authors think 48 h is likely enough. [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800) (via search summary; the page couldn't be opened). So even RPE 9 carries a small next-day cost. That's why only the top set moves, and never to RPE 10.
- The load-step check uses the approved, deliberately cautious "1 rep = 2%" (rule 7, D3) and leaves at least 1 rep in reserve.

### What coaches and apps do (Practice)

- **JuggernautAI** (sells the app) asks about sleep, mood, energy and soreness before each session, then changes volume or weight as needed. The amounts aren't published. [Help](https://help.jtsstrength.com/en/articles/3-how-juggernautai-is-individualized-to-you) (snippet)
- **5/3/1** (Wendler; paid books): do the minimum reps on a bad day; extra "Joker" sets on a good one, in 5–10% jumps, never missing reps. From third-party summaries, which disagree on details. [Lift Vault](https://liftvault.com/resources/joker-sets/) (snippet). ET5 is more cautious than this.

### Where sources disagree, and why

- **Does flexibility beat a fixed plan?** McNamara says yes for the leg press; Colquhoun and Walts found no difference. McNamara used beginners and very small groups. Colquhoun let lifters change the *order* only, so it says nothing about step sizes.
- **RPE vs bar speed.** RPE trends slightly better in Hickmott, but the intervals overlap. Bar speed needs a sensor the app doesn't have, so it's background only.
- **Failure and growth.** Closer to failure helps growth but not clearly strength. That's why Harder gives accessories the extra work, and the main lift only one rep or one small step.

## 2. Worked examples

Assumptions: Balanced focus, 2.5 kg barbell steps, top set 6 reps and back-offs 8 reps at RPE 8. Dumbbells go up in 2 kg steps per hand. `est.` applies to all RPE predictions.

| Exercise | As planned | Easier | Harder |
|---|---|---|---|
| **Bench**, top set. Last time 100 × 6 @ 8 | 100 × 6 @ 8 | 95 × 6 @ 7 | **100 × 7 @ 9.** The step to 102.5 is J = 2.5%: 0 + 2 − 2 = 0, below 1, so a rep instead |
| Bench, back-offs | 3 × 95 × 8 @ 8 | **2** × 90 × 8 @ 7 (95 × 0.95 = 90.25, down to 90) | 3 × 95 × 8 @ 8 (unchanged) |
| **Squat**, top set. Last time 140 × 6 @ 8 | 140 × 6 @ 8 | 132.5 × 6 @ 7 (133, nearest is 132.5; −5.4%) | **142.5 × 6 @ 9.** J = 1.8%: 0 + 2 − 1 = 1, so the step is allowed |
| Squat, back-offs | 3 × 132.5 × 8 @ 8 | **2** × 122.5 × 8 @ 7 (132.5 × 132.5 ÷ 140 = 125.4; from 132.5, taking plates off only reaches 122.5; −7.5%) | 3 × 132.5 × 8 @ 8 (unchanged) |
| **Incline dumbbell press**, per hand | 3 × 30 × 8 @ 8, 8, 9 | **2** × 28 × 8 @ 7 (28.5, nearest is 28; −6.7%) | **4** × 30 × 8 @ 8, 8, 8, 9 if time and the 8-set cap allow; else unchanged (last set is already RPE 9) |
| **Lateral raise**, per hand (step too big) | 3 × 10 × 12 @ 8, 8, 9 | **2** × 10 × **11** @ 7 (8 kg is −20%, over 10%, so 1 rep fewer) | Unchanged, or the second extra set |

In a session of bench 4 sets plus incline 4 sets, chest reaches the 8-direct-set cap, so no further chest set is added.

**What happens next time (bench)**
- After **Easier** (95 × 6, 90 × 8, 90 × 8): next time is worked out from the last non-Easier session, 100 × 6 @ 8. No miss, no stall.
- He picked Easier but did every As planned set anyway (100 × 6, 3 × 95 × 8): counts as a normal session.
- After **Harder**, 100 × 7 @ 9: next time 100 × 7 at the plan's RPE 8, no step. If he logged it @ 8, normal progression runs from 100 × 7.
- After **Harder**, only 100 × 6: As planned was met. Not a miss.

**Combinations**
- **Deload week, bench** (90 × 6 and 2 back-offs @ 7). Easier: 1 back-off, same loads. Harder: unchanged.
- **Pain hold on pressing.** Harder leaves bench and incline alone; squat can still change. Easier may lower all of them.
- **Easier with Time cut from 50 to 40 min.** Easier's cuts come first; the fit then removes only what's still over.
- **Harder with Time cut.** The top set's extra rep stays; no sets are added.

## 3. How sure is this?

| Part | Confidence |
|---|---|
| Adjusting to the day is no worse than a fixed plan | Moderate |
| Strength varies by about 4% between tests | Moderate, but includes testing error |
| Never training to failure on a Harder day | Moderate for the fatigue cost; Practice for the RPE 9 line |
| A feeling *before* training predicts that day's strength | **Weak.** Reviews call the link unclear. Rule T, using the first logged set, stays the better signal |
| The sizes: −5%, −1 set, +1 rep, +1 set on 2 accessories | **Weak/Practice.** No trial tests them |
| ET9–ET11 (what counts next time; 3 in a row) | **Practice.** No trial found |

**Main risk.** Picking Easier often means steadily less training, and because Easier days are skipped, progress would quietly stop without a stall label. ET11's single offer is the only nudge. **What would change the sizes:** Ben's own logs. If Easier sets mostly come in at RPE 5 or below, −5% is too much; if Harder top sets mostly hit RPE 10, the extra rep is too much.

## 4. What changes in the app (for the PM and developer; no code edited)

- **Domain:** a pure step between the draft and `fitToMinutes`, plus a second pass for Harder's sets after the fit. Record Easier's cuts as today's cut (as `todayCut`), but keep them out of `fitCarryOver`.
- **Fit:** `pushEffort` (accessory last sets to RPE 9) and Harder share the RPE 9 ceiling, so they never add up.
- **History:** a per-workout effort value beside `HistorySession.deload`, read by the next-target rule, the builder's reference loads and `lastTimeFloor`, ST1, ST2, block view and weekly review. The As planned targets must be stored with the workout so ET9's exception and ET10 can be judged.
- **Coach:** gets the choice as a fact. It never adds its own easier or harder change on top unless Ben asks.
- **UI:** the changed numbers are enough. Reasons go behind `Why?`.

## 5. Questions for Ben

None beyond **approve ET1–ET11 as recommended**. Two parts are worth a look, because they set what the button is allowed to do: Harder adding accessory sets (ET6), and the one `Lighter week?` offer after three Easier workouts (ET11).

## Sources (checked 2026-12-22)

| Source | Type | Commercial interest | Read as |
|---|---|---|---|
| [Hickmott et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8762534), *Sports Med Open* | Meta-analysis | None declared | Full text, first part |
| [Grgic et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986), *Sports Med Open* | Systematic review (32 studies) | None declared | Full text, first part |
| [Craven et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/), *Sports Med* | Meta-analysis | Not checked | Full text, first part |
| [Greig et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7575491/), *Sports Med* | Narrative review | Not checked | Full text, first part |
| [Helms et al. 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5877330/), *Front Physiol* | Trial (21 completed) | None declared | Full text |
| [Colquhoun et al. 2017](https://read.qxmd.com/read/28129275/comparison-of-powerlifting-performance-in-trained-men-using-traditional-and-flexible-daily-undulating-periodization), *JSCR* | Trial (n = 25) | Not checked | Abstract |
| [McNamara & Stearne 2010](https://lida.sport-iat.de/ta/Record/4019534?lng=en), *JSCR* | Trial (n = 16) | Not checked | Abstract |
| [Walts et al. 2021](https://www.pubmed.gov/33900253/), *JSCR* | Trial (n = 32) | Not checked | Abstract via search |
| [Robinson et al. 2024](https://sportrxiv.org/index.php/server/preprint/view/295), *Sports Med* | Meta-regression | Not checked | Abstract via search |
| [Refalo et al. 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800), *Sports Med Open* | Trial | Not checked | Search summary; page blocked |
| [Solon-Júnior et al. 2026](https://cris.unibo.it/handle/11585/1065103), *Eur J Sport Sci* | Meta-analysis (11 studies) | Not checked | Abstract via search |
| [JuggernautAI help](https://help.jtsstrength.com/en/articles/3-how-juggernautai-is-individualized-to-you) | Vendor documentation | Yes (app) | Snippet |
| [Lift Vault, Joker sets](https://liftvault.com/resources/joker-sets/) | Third-party summary | Yes (site) | Snippet |

**Copyright and availability.** Summaries only. Paid: the *JSCR* full texts (Colquhoun, McNamara, Walts) and Wendler's *Beyond 5/3/1*. Ben could add his own copies to the library.
