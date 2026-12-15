# Deload-week sets in progression, stalls and estimates

Checked 2026-12-06. Candidates DL1–DL5, awaiting Ben. Not in force. Not medical advice.

**Summary (5 lines)**
1. Ben's 100 x 11 bench is already counted as history, `Last`, records and volume. It is left out only of what steers: stall counting (ST1/ST2), next-session targets, the e1RM that sets loads, and the block bar.
2. "Smoothing by averages" does not exist in the code. Estimates are the highest of the newest 3 sessions, and block weeks use the week's best set. One outlier deload set would move them directly, so there is nothing to smooth it.
3. Recommendation: **show it, never let it steer.** Deload sets stay visible everywhere. They never trigger or clear a stall, never raise or lower a target, and never set loads alone. A strong one is passed to the coach as a labelled fact and checked by the next normal week.
4. Evidence: no study tests this. The case rests on how noisy e1RM and RIR are (Moderate), plus Practice. Risk is asymmetric: wrongly including can raise loads; wrongly excluding costs one conservative week.
5. Ben's preference is fine for display, history, records and volume. It carries risk only where a number drives a load or a stall label.

## Candidate playbook rules

| Rule | Applies when | Evidence grade | Sources |
|---|---|---|---|
| **DL1** A deload-week session never triggers or clears a stall. For ST1 it is neither a miss nor a hit; for ST2 it neither counts nor breaks the run (as ST2 already says). A clear miss at the lighter target is a note for the coach, never a stall count. | Stall detection, block view, weekly review, built-in rule | Practice (ST2 text already approved); reasoning Weak | [stall.ts](../../packages/domain/src/stall.ts); [frequency-and-volume-caps.md](frequency-and-volume-caps.md) ST1–ST3; [Bell 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/) |
| **DL2** Deload-week reps and loads never raise or lower the next target. Targets come from the newest comparable normal session. If the only history is a deload, use it as is (it errs light). Today's approved wording stays. | Built-in rule and builder targets, next block's week-1 loads | Practice; Moderate for why (estimate noise, below) | [progression.ts](../../packages/domain/src/progression.ts) `skipDeload`; [CHANGELOG 2026-10-23](../brief/CHANGELOG.md); [Reynolds 2006](https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf); [Zourdos 2016](https://openrepository.aut.ac.nz/items/efef3b25-6701-4fb5-bb82-55fcd2a26027/full) |
| **DL3** Deload sets stay in history, `Last`, records (including rep records such as 100 x 11), Progress volume and the lift's set list, marked `deload`. Not changed. | Display and records | Practice | CHANGELOG 2026-10-23 "Still read as is" |
| **DL4** A strong deload set is a fact, not a target. When a deload set of ≤ 10 reps with RPE logged implies an e1RM at least 5% above the best normal-week e1RM (5% is Practice, an inference for Ben to adjust), the coach gets the line `deload set implies est. X kg`. It may mention it when Ben asks or when the next block is planned. Any load rise is the coach's, as an offer, and is confirmed by the first normal-week top set (rule 4's two-session pattern). It is never applied by code. | Coach context, next-block planning, Ben asks | Weak (mechanistic) + Practice | rule 3, rule 4, rule 6; [Zourdos 2016](https://openrepository.aut.ac.nz/items/efef3b25-6701-4fb5-bb82-55fcd2a26027/full); [Casanova 2025](https://www.rdpc.uevora.pt/rdpc/bitstream/10174/39787/1/2025%20Casanova%20et%20al.%20Accuracy%20in%20predicting%20repetitions%20in%20reserve%20during%20resistance%20training.pdf) |
| **DL5** The block view's deload bar stays dashed and unranked, but its tap or `Why?` shows that week's best set, labelled `deload`. | Progress › blocks | Practice | UI copy rule (10 Oct): detail behind a tap |

No rule overrides CLAUDE.md or a guardrail. Pain holds still read the most recent session, deload or not (rule 9). Nothing here applies a change on its own (rule 3). Estimates stay labelled `est.` (rule 6).

## 1. What the code does today (read 2026-12-06; not run)

**Excluded, while a normal comparable session exists** (`skipDeload`: normal sessions if any, else all):

| Path | What is skipped |
|---|---|
| `packages/domain/src/progression.ts` 703–714 (`calculateNextTargets` read loop) | Deload sessions are skipped as the reference for next targets and for the ST1 miss streak. The `Why?` fact says `1 deload-week session was left out`. |
| `packages/domain/src/progression.ts` 110–113 (`skipDeload`) | The shared helper. |
| `packages/domain/src/session/builder-loads.ts` 271 (`loadReferences`) | The e1RM (`own.e1rm`) and `own.sessions` that builder and coach loads come from. `latest` and `all` still include deload. |
| `packages/domain/src/plan-builder/inputs.ts` 38 (`pbHistoryOf`) | Plan-builder lift checks: the 6-rep estimate and next block's week-1 loads. The session still counts as done. |
| `packages/domain/src/progress/block-lifts.ts` 199 | A deload week always reads as a `deload` bar. It is never compared, never a best, and never breaks a run (ST2). |
| `packages/domain/src/review/weekly.ts` 678, 690 | Weekly-review stall (ST2): deload sessions `skip`. |
| `packages/coach/src/builder/review-context.ts` 227 and 274 | The coach's builder-review stall and normal-weeks series. |
| `packages/domain/src/coach/training-view.ts` 341 | The overview trend compares normal weeks only. |
| `packages/domain/src/coach/trigger.ts` 140; `coach/session-adjust.ts` 183; `session/set-glance.ts` 168 | No `That looked easy` offer in a deload week. |

**Included (read as any workout):** `Last`, history, records, Progress volume, the pain hold, and `latest`/`all` in `loadReferences`. The coach sees deload sessions labelled (`training-view.ts` 164, 320; `review-context.ts` 269; `last-days.ts` 175; `coach/build.ts` 150).

**The Ben-relevant numbers.**
- `estimateOneRepMax` (`progress/e1rm.ts`, plain Epley) is defined only for 1–10 reps. **100 x 11 gets no Progress e1RM even in a normal week.** It is still a rep record at that load.
- `referenceE1rm` (`session/builder-loads.ts` 100–109) accepts 1–12 reps and adds RIR from the logged RPE (RIR = 10 − RPE).
  - 100 x 11 with no RPE: 100 × (1 + 11/30) = about 137 kg.
  - 100 x 11 at RPE 7: 100 × (1 + 14/30) = about 147 kg.
  - Both are my arithmetic. Whether either is a "strong" set depends on his normal e1RM, which I haven't seen.
- **No averaging.** `referenceE1rm` returns the highest estimate across the newest ≤ 3 sessions (`ownReferenceOf`, 221–227). The block view uses the week's best set (`block-history.ts` 301). ST2 compares weekly bests (`stall.ts`). The next-target rule reads the newest comparable session. So the "smoothing will happen anyway" premise does not hold here. A single high set is not diluted by a lower one; a maximum can only be pushed up by an outlier.

## 2. Evidence

All URLs checked 2026-12-06. Authors have no stated commercial interest unless noted.

**Documented fact**
- Deload definition and practice: Bell et al. 2023, Delphi of coaches. A deload is reduced training stress, usually about a week every 4–6 weeks, by cutting volume (sets, reps, days) and/or intensity. It does not discuss how to read performance during a deload. <https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/>
- A full week off gave trained lifters no hypertrophy or power benefit and slightly worse lower-body strength (Coleman 2024, one RCT). A reduced-load week was not tested. <https://pmc.ncbi.nlm.nih.gov/articles/PMC10809978/>
- Taper meta-analysis: Bosquet 2007 (27 studies; ~2 weeks, volume cut 41–60%, intensity kept, helps). It covers runners, swimmers and cyclists, **not strength**, and a 2023 endurance update agrees. Not transferable to a 1-week lifting deload. <https://pubmed.ncbi.nlm.nih.gov/17762369/>, <https://pubmed.ncbi.nlm.nih.gov/37163550/>
- Strength tapers: only qualitative evidence found. Pritchard et al. 2016 interviewed 11 elite powerlifters (practice, not tested effect). <https://pubmed.ncbi.nlm.nih.gov/26670988/>
- Multi-rep 1RM prediction gets less accurate as reps rise. Reynolds 2006 (70 adults) concluded to use ≤ 10 reps in linear equations; the 5RM load predicted best. <https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf>
- RIR/RPE ratings are most accurate near failure. Zourdos 2016 (RIR-RPE scale tracks bar velocity). Later work finds trained lifters still misjudge RIR on submaximal sets. Casanova 2025 reports accuracy varies with load, distance from failure and exercise. <https://openrepository.aut.ac.nz/items/efef3b25-6701-4fb5-bb82-55fcd2a26027/full>, <https://www.rdpc.uevora.pt/rdpc/bitstream/10174/39787/1/2025%20Casanova%20et%20al.%20Accuracy%20in%20predicting%20repetitions%20in%20reserve%20during%20resistance%20training.pdf> (from search results, not read in full)
- Already in the library: one rating is ±1 rep; distrust RPE on sets over 12 reps (approved rule 4; [evidence-core.md](evidence-core.md) §3).

**Expert opinion.** Coaches treat deload performance as recovery information, not a strength test (Bell 2023 describes use of performance data only generally). I found no published method for feeding deload sets into progression or stall detection. That absence is itself the finding.

**My inference** (flagged Weak)
- A deload set is both far from failure (RPE ≤ 7, so RIR is estimated least accurately) and high-rep. Both push e1RM noise up. Taking a maximum of noisy values biases the estimate upward. That is the main risk to Ben's "include everywhere".
- A deload week is fresher by design, so a strong set there may show recovery, not a higher training max. A normal week's top set tests that directly.
- Costs are asymmetric. Wrongly counting a deload set can raise next block's loads (overreach, and a load that may be hard to reach on real equipment). Wrongly skipping it costs about one week of conservative targets until a normal session shows the truth.

## 3. Where Ben is right, and where it carries risk

| Area | Include deload sets? | Why |
|---|---|---|
| History, `Last`, records, rep records, volume, set lists | **Yes (already)** | Display only; nothing steers from it. |
| Progress lift chart / best set, shown with a `deload` mark | **Yes** (DL5) | Honest and cheap; a strong set is worth seeing. |
| Coach awareness (labelled fact) | **Yes** (DL4) | Lets the coach and Ben notice it without code acting. |
| Stall: counting a deload session as a miss | **No** | Lighter target at lower RPE is not the same target (ST1). |
| Stall: letting a deload set clear a stall | **No** | One fresher-week outlier would hide a real plateau (ST2). |
| Next-session targets and e1RM that set loads | **No, not alone** | Max-of-noisy-values bias; confirm with a normal week. |
| Deload week as the *only* history for a lift | **Yes** | Nothing else exists; it errs light (already so). |

Ben's point has merit in one place: the app should not look as though the set vanished. DL3, DL4 and DL5 answer that. Where "include everywhere" would change a load or a stall label, there is no averaging to protect him.

## 4. Code paths per rule (nothing edited)

- **DL1.** No change to `stall.ts` (`skip` already skips). Confirm ST1 skips deload in the miss streak: `progression.ts` 704–714 does. Optional: a deload session that misses by ≥ 2 reps adds a coach fact in `coach/last-days.ts` ~175/206 and `coach/training-view.ts` ~164. Weekly review and block view already skip (`review/weekly.ts` 690; `block-lifts.ts` 199).
- **DL2.** No change. Keep `skipDeload` in `progression.ts` 110, `session/builder-loads.ts` 271, `plan-builder/inputs.ts` 38. A test should pin that a deload session newer than a normal one never changes `calculateNextTargets`.
- **DL3.** No change. A test should pin that records and `Last` include deload sessions.
- **DL4.** New and small, in the coach context only. `loadReferences` could return a `deloadImplied` e1RM computed with `referenceE1rm` over the skipped deload sessions (`builder-loads.ts` near 271). The coach text would be added in `coach/builder/review-context.ts` (~278–285, beside the existing est. 1RM line) and `coach/training-view.ts` (~164, the `deload` note). Gate: ≤ 10 reps, RPE logged, ≥ 5% above `own.e1rm`. Never feed it into `own.e1rm`, `calculateNextTargets` or any apply path.
- **DL5.** `progress/block-lifts.ts` 199 (the `deload` branch sets state only; add the week's best set to the row view) and the `block-history.ts` view builder near 301/389. Label it `deload`; keep the bar dashed.
- **Not changed:** `coach/trigger.ts` 140, `session-adjust.ts` 183 (no easy offers in deload week; Ben can still ask).

## 5. Open points for Ben

1. DL4's 5% line is my inference (Practice). Ben may prefer a different line, or no line (always give the coach the fact).
2. `progress/e1rm.ts` stops at 10 reps (Reynolds 2006) while `referenceE1rm` allows 12. Not a deload issue, but it is why 100 x 11 shows no Progress e1RM. I would leave it.
3. Open from 23 Oct (CHANGELOG): a Repeat or empty workout in a deload week is marked deload although its loads aren't lightened. That would wrongly skip a normal-load session, which matters more now. For PM.
4. Add `deload-sets-in-progression.md` to the README index when approved (I was asked to write only this file).

Paid material Ben could add: none needed; the RP and Juggernaut deload pages were not read, and I did not look for them.
