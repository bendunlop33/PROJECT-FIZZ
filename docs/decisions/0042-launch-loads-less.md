# 0042: Launch loads less, and is timed on the phone

**Status:** Accepted, 2026-12-21 (Ben: "Is there anything else we could do to speed the app up when opening"). Bundled and
tested on Linux only; the gain is **not yet measured on an iPhone**.

## Decision

1. **Modules load on first use.** `metro.config.js` turns on `inlineRequires` (with `experimentalImportSupport`), and the
   root stack's screens other than the tabs and the workout use `getComponent`, so their code is evaluated when first
   opened. The workout stays loaded at launch: reopening mid-workout goes straight to it.
2. **Housekeeping waits for Today.** Expiring old coach drafts and the replan of an open workout's targets run after the
   first screen's reads. Anything that can change today's workout (coach recovery, plan resume, plan updates) still runs first.
3. **Launch is timed.** `diagnostics/launch-timing.ts` keeps this launch's steps in memory (iOS, app code, data, Today) and
   Profile > App status shows them. Nothing is stored or sent.

## Consequences

- A module-evaluation error in a lazily loaded screen now shows when that screen opens, not at launch.
- First open of a screen pays its own load cost once per launch.
- To undo: remove `getTransformOptions` from `metro.config.js`; `getComponent` is harmless on its own.
