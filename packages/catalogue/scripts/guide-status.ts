/**
 * `node --import ./packages/catalogue/scripts/ts-hooks.ts packages/catalogue/scripts/guide-status.ts`
 *
 * Rewrites `guides/STATUS.md`: the plan and one row per exercise. "Done" and
 * "needs a brief" come from the files; only the left-out reasons live here.
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { guideIds, loadEntry } from './lib/guides.ts';
import { EXERCISES_DIR, GUIDES_DIR } from './lib/paths.ts';
import { TEMPLATE_SPECS } from './templates/index.ts';

/** Exercises looked at and left out, with what is missing. */
const LEFT_OUT: Readonly<Record<string, string>> = {
  'barbell-reverse-curl': 'The brief needs the overhand grip to be seen; the fist looks the same either way up. Needs a hand drawing that shows the grip.',
  'cable-reverse-grip-lat-pulldown': 'The brief needs the underhand grip to be seen; the fist looks the same either way up. Needs a hand drawing that shows the grip.',
  'barbell-reverse-lunge': 'The working front leg is the far one in this view, and far limbs carry no muscle colour. Brief needs the near leg in front.',
  'dumbbell-forward-lunge': 'Drafted: the stills were right, but the knee snapped while stepping (fails guide:motion). Needs a stepping template timed in phases.',
  'cable-fly': 'Drafted: with the hands together the arms point at the camera, shrink to stumps and lose the handles. Needs a foreshortened arm drawing.',
  'dumbbell-fly': 'Needs an end-on view of a lying figure, which the rig does not have.',
  'cable-face-pull': 'The finish (elbows out, forearms up) points the upper arm at the camera. Needs a foreshortened arm drawing.',
  'dumbbell-rear-delt-fly': 'Needs a trunk foreshortened towards the camera, which the front view does not have.',
  'machine-pec-deck': 'The upper arms finish pointing at the camera. Needs a foreshortened arm drawing.',
  'barbell-sumo-deadlift': 'Front view of a leaning trunk: without a foreshortened trunk the hands cannot reach the floor bar at the right height.',
  'dumbbell-walking-lunge': 'Alternating steps on a moving floor. Needs the stepping template (knee timing in phases).',
  'machine-lateral-raise': 'Drafted: the bent forearms point at the camera and look like stumps. Needs a foreshortened forearm drawing.',
  'dumbbell-incline-fly': 'The arms open towards the camera, out of the side view. Needs a front or head-end view.',
  'dumbbell-suitcase-carry': 'Walking towards the camera needs a foreshortened gait the figure does not have.',
  'cable-hip-abduction': 'Drafted: the side glutes are a sliver in the front view, so the colour reads as an ab exercise. Needs a front-view hip muscle shape.',
  'bodyweight-scapular-pull-up': 'Drafted: the shoulder passes straight overhead and fails the joint limit check.',
  'barbell-landmine-squat': 'Drafted: keeping the hands on the bar arc made the trunk lean back at the bottom, against the brief.',
  'barbell-meadows-row': 'The staggered stance in the brief contradicts its side view.',
  'bodyweight-side-plank': 'A static hold: a loop would show movement that should not be there. Needs a static-hold guide type.',
  'cable-pallof-press': 'The cable pulls sideways, straight at the camera in the side view, so the pull being resisted cannot be seen.',
  'machine-hip-abduction': 'Seated front view: the thighs point at the camera. Needs a foreshortened leg drawing.',
  'machine-hip-adduction': 'Seated front view: the thighs point at the camera. Needs a foreshortened leg drawing.',
  'machine-reverse-pec-deck': 'The arms start pointing at the camera. Needs a foreshortened arm drawing.',
  'machine-assisted-pull-up': 'Fixed hands swing the elbow forward and back down, so it needs the relaxed elbow limit approved only for five other exercises.',
  'dumbbell-arnold-press': 'Drafted: the elbows start pointing at the camera, so the target muscle shrinks to a dot and the arm jumps. Needs a foreshortened arm drawing.',
  'dumbbell-step-up': 'Drafted: the stills were right, but the free leg has to fold out and back to clear the bench (fails guide:motion). Needs a stepping template timed in phases.',
  'dowel-hip-hinge': 'Drafted: the stick cannot touch the head, upper back and tailbone at once on this figure, and that contact is the whole point.',
  'bodyweight-dead-bug': 'Two sides in one loop. Needs an alternating-sides template.',
  'bodyweight-bicycle-crunch': 'Two sides in one loop with a trunk twist. Needs an alternating-sides template and a rotated trunk.',
  'bodyweight-mountain-climber': 'Two sides in one loop. Needs an alternating-sides template.',
  'barbell-push-press': 'Four stops (rack, dip, drive, lockout). Needs a multi-stop template.',
  'dumbbell-thruster': 'Four stops (rack, squat, drive, lockout). Needs a multi-stop template.',
  'dumbbell-single-arm-bench-press': 'Needs an end-on or overhead view of a lying figure, which the rig does not have.',
  'dumbbell-renegade-row': 'Needs an end-on or overhead view of a lying figure, which the rig does not have.',
  'bodyweight-oblique-crunch': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'bodyweight-russian-twist': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'cable-woodchop': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'barbell-landmine-rotation': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'cable-rear-delt-fly': 'The arms start pointing at the camera. Needs a foreshortened arm drawing.',
  'kettlebell-press': 'The bell must rest on the back of the forearm; the prop only hangs from the hand.',
  'bodyweight-dead-hang': 'A static hold. Needs a static-hold guide type.',
  'bodyweight-hollow-body-hold': 'A static hold. Needs a static-hold guide type.',
  'bodyweight-mcgill-curl-up': 'A static hold. Needs a static-hold guide type.',
  'bodyweight-copenhagen-plank': 'A static hold. Needs a static-hold guide type.',
  'barbell-wrist-curl': 'The wrist joint does not move on this figure. Needs a wrist and hand drawing.',
  'barbell-reverse-wrist-curl': 'The wrist joint does not move on this figure. Needs a wrist and hand drawing.',
  'bodyweight-tibialis-raise': 'The figure has no front-of-shin muscle shape to colour.',
  'machine-leg-press-calf-raise': 'The leg press prop holds the whole foot flat; it has no edge for the balls of the feet.',
  'machine-plate-loaded-high-row': 'The handle path in the brief cannot be an arc round the pivot in the brief. Needs a brief fix.',
  'bodyweight-toes-to-bar': 'The brief needs more hip and spine bend than the figure allows.',
  'bodyweight-wall-sit': 'A 5 s hold does not fit the 6 s loop limit. Needs a static-hold guide type.',
};

const done = new Set(guideIds());
const made = new Set(TEMPLATE_SPECS.map((s) => s.key));
const rows = readdirSync(EXERCISES_DIR)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => f.slice(0, -5))
  .sort()
  .map((id) => {
    const entry = loadEntry(id);
    const rich = entry !== null && 'guideBrief' in entry;
    if (done.has(id)) return { id, status: 'done', note: made.has(id) ? 'template' : 'hand-authored' };
    const why = LEFT_OUT[id];
    if (why !== undefined) return { id, status: 'left out', note: why };
    return rich ? { id, status: 'not started', note: 'has a brief' } : { id, status: 'needs brief', note: 'no guide brief in its entry (exercise-researcher)' };
  });
const count = (s: string): number => rows.filter((r) => r.status === s).length;
const text = `# Guide status

Generated by \`packages/catalogue/scripts/guide-status.ts\`. Every guide is a draft until Ben approves it.

| Status | Count |
|---|---|
${['done', 'not started', 'needs brief', 'left out'].map((s) => `| ${s} | ${count(s)} |`).join('\n')}
| total | ${rows.length} |

## Plan

1. Next batch: the \`not started\` rows that fit an existing template in \`scripts/templates/families.ts\`.
2. Then new templates, in this order: step/lunge in phases, jump and throw, static hold, band and rotation in front view.
3. \`needs brief\` rows wait for \`exercise-researcher\` to write their guide briefs.
4. \`left out\` rows wait for the change named in their note.

## Adding a guide

1. Add a spec to a \`scripts/templates/batchNN.ts\` file, using a family template and the numbers in the entry's brief.
2. Run \`scripts/guide-build.ts\`, then \`npm run guide:check -- <id>\` and \`npm run guide:motion -- <id>\`.
3. Look at \`scripts/guide-sheet.ts --mid\` in both themes against the entry's cues. Leave it out if it can't be shown honestly.
4. Run \`scripts/guide-status.ts\` and update the guide count in \`apps/mobile/test/guide-playback.test.ts\`.

Edit the spec, not \`guide.json\`, for \`template\` guides; a test compares them.

## Exercises

| Exercise | Status | Note |
|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.status} | ${r.note} |`).join('\n')}
`;
writeFileSync(join(GUIDES_DIR, 'STATUS.md'), text);
console.log(`Wrote STATUS.md: ${count('done')} done, ${count('not started')} not started, ${count('needs brief')} need a brief, ${count('left out')} left out.`);
