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
  'dumbbell-fly': 'Drafted from the feet: the torso squashes flat, so it reads as a seated lateral raise. Needs a real end-on trunk drawing.',
  'dumbbell-rear-delt-fly': 'Needs a trunk foreshortened towards the camera, and the rear delts cannot be coloured from the front.',
  'barbell-sumo-deadlift': 'Front view of a leaning trunk: without a foreshortened trunk the hands cannot reach the floor bar at the right height.',
  'dumbbell-incline-fly': 'The arms open towards the camera, and the end-on view drafted for the flat fly reads as a different exercise.',
  'dumbbell-suitcase-carry': 'Walking towards the camera needs a foreshortened gait the figure does not have.',
  'cable-hip-abduction': 'Drafted: the side glutes are a sliver in the front view, so the colour reads as an ab exercise. Needs a front-view hip muscle shape.',
  'bodyweight-scapular-pull-up': 'Drafted: the shoulder passes straight overhead and fails the joint limit check.',
  'barbell-landmine-squat': 'Drafted: keeping the hands on the bar arc made the trunk lean back at the bottom, against the brief.',
  'barbell-meadows-row': 'The staggered stance in the brief contradicts its side view.',
  'cable-pallof-press': 'The cable pulls sideways, straight at the camera in the side view, so the pull being resisted cannot be seen.',
  'machine-assisted-pull-up': 'Fixed hands swing the elbow forward and back down, so it needs the relaxed elbow limit approved only for five other exercises.',
  'dowel-hip-hinge': 'Drafted: the stick cannot touch the head, upper back and tailbone at once on this figure, and that contact is the whole point.',
  'bodyweight-bicycle-crunch': 'Two sides in one loop with a trunk twist. Needs an alternating-sides template and a rotated trunk.',
  'dumbbell-single-arm-bench-press': 'Needs the end-on view of a lying figure; the draft of it (flat fly) reads as sitting up.',
  'dumbbell-renegade-row': 'Needs an end-on or overhead view of a lying figure, which the rig does not have.',
  'bodyweight-oblique-crunch': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'bodyweight-russian-twist': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'cable-woodchop': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'barbell-landmine-rotation': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'kettlebell-press': 'The bell must rest on the back of the forearm; the prop only hangs from the hand.',
  'barbell-wrist-curl': 'The wrist joint does not move on this figure. Needs a wrist and hand drawing.',
  'barbell-reverse-wrist-curl': 'The wrist joint does not move on this figure. Needs a wrist and hand drawing.',
  'bodyweight-tibialis-raise': 'The figure has no front-of-shin muscle shape to colour.',
  'machine-leg-press-calf-raise': 'The leg press prop holds the whole foot flat; it has no edge for the balls of the feet.',
  'machine-plate-loaded-high-row': 'The handle path in the brief cannot be an arc round the pivot in the brief. Needs a brief fix.',
  'bodyweight-toes-to-bar': 'The brief needs more hip and spine bend than the figure allows.',
  'barbell-push-press': 'Drafted (batch06-held.ts), stills right. The legs finish part-way through one unbroken lift; the motion check allows no such stop, and a pause there would break the cue.',
  'dumbbell-thruster': 'Drafted (batch06-held.ts), stills right. The legs finish part-way through one unbroken lift; the motion check allows no such stop, and a pause there would break the cue.',
  'wall-ball': 'Drafted (batch06-held.ts), stills right. The legs finish part-way through one unbroken lift; the motion check allows no such stop, and a pause there would break the cue.',
  'bodyweight-squat-jump': 'Drafted (batch06-held.ts). The legs lock out at take-off, part-way up; the motion check allows no such stop.',
  'bodyweight-pogo-jump': 'Drafted (batch06-held.ts). Every key eases to a stop, so the quick bounce looks like slow calf raises.',
  'jump-rope': 'As the pogo jump, and it needs a turning rope.',
  'medicine-ball-slam': 'The ball would ease to a stop at the floor, so a slam would look like putting it down.',
  'bodyweight-box-jump': 'Needs take-off and flight, which the motion check does not allow yet (see the squat jump).',
  'bodyweight-broad-jump': 'Needs take-off and flight, and it ends a body length away, so it cannot loop.',
  'bodyweight-lateral-bound': 'Needs take-off and flight, and the figure cannot lean towards the camera.',
  'bodyweight-burpee': 'Needs take-off and flight, and more positions than one guide can hold.',
  'bodyweight-burpee-broad-jump': 'Needs take-off and flight, and more positions than one guide can hold.',
  'kettlebell-clean': 'The bell must turn over onto the forearm; the prop only hangs from the hand.',
  'kettlebell-snatch': 'The bell must turn over onto the forearm; the prop only hangs from the hand.',
  'kettlebell-front-rack-carry': 'The bells must rest on the forearms; the prop only hangs from the hand.',
  'kettlebell-turkish-get-up': 'More positions than one guide can hold, with trunk turns the figure cannot show.',
  'battle-ropes': 'The waves are the point. Needs a rope that bends.',
  'sled-pull': 'Hand over hand on a rope: needs a rope prop and a grip that changes hands.',
  'medicine-ball-rotational-throw': 'The point is the twist, which the figure cannot show. Needs a rotated trunk.',
  'band-external-rotation': 'Drafted: the movement reads, but the rotator cuff has no region on the figure, so no target muscle can be coloured.',
  'cable-external-rotation': 'Drafted: the movement reads, but the rotator cuff has no region on the figure, so no target muscle can be coloured.',
  'dumbbell-side-lying-external-rotation': 'Drafted: the movement reads, but the rotator cuff has no region on the figure, so no target muscle can be coloured.',
  'band-pull-apart': 'Drafted: the target muscles are on the back, and from behind the body hides the band.',
  'bodyweight-lateral-lunge': 'Drafted: at the bottom the bent thigh points at the camera and the hips look as if they sit on the knee.',
  'bodyweight-step-down': 'From the front the bent knee points at the camera, so the working leg would only look shorter.',
  'bodyweight-clamshell': 'Bent hips and knees point at the camera, and the knee opens straight away from the floor behind them.',
  'bodyweight-bear-crawl': 'Hands on a moving floor: the format can plant a moving foot but not a moving hand.',
};

/** Entries whose guide brief should change to match what the guide shows (exercise-researcher; not edited here). */
const BRIEFS_TO_CHANGE: Record<string, string> = {
  'cable-rear-delt-fly': 'The brief has a front camera; the rear delts only show from behind, so the guide is seen from behind.',
  'barbell-reverse-lunge': 'The brief steps the near leg back, which hides the working leg; the guide steps the far leg back.',
  'bodyweight-side-plank': 'A static hold: the guide shows only the held position, not the set-up.',
  'bodyweight-wall-sit': 'A static hold: the guide shows only the held position, not the set-up.',
  'bodyweight-dead-hang': 'A static hold: the guide shows only the held position, not the set-up.',
  'bodyweight-hollow-body-hold': 'A static hold: the guide shows only the held position, not the set-up.',
  'bodyweight-copenhagen-plank': 'A static hold: the guide shows only the held position, not the set-up.',
  'bodyweight-mcgill-curl-up': 'A static hold: the guide shows only the held position, not the rest position.',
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
2. Then decide how the motion check should treat a leg drive that ends mid-lift (push press, thruster, wall ball, jumps): the drafts wait in \`scripts/templates/batch06-held.ts\`.
3. \`needs brief\` rows wait for \`exercise-researcher\` to write their guide briefs.
4. \`left out\` rows wait for the change named in their note.

## Briefs to change

The guide differs from its entry's brief on purpose; the brief should follow.

| Exercise | Change |
|---|---|
${Object.entries(BRIEFS_TO_CHANGE).map(([id, why]) => `| ${id} | ${why} |`).join('\n')}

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
