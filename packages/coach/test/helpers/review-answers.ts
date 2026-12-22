import type { TrainingReviewArgs, WorkoutReviewArgs } from '@fizz/schemas';

import { L } from './six-week-block';

/**
 * Answers as a model writes them over `six-week-block`: long leads, two-clause headlines, number words, percentages,
 * rounded weights, dates, ranges, curly quotes. Every sentence is true of that log.
 */
const t = (headline: string, lead: string | null, changes: TrainingReviewArgs['changes'] = []): TrainingReviewArgs => ({ headline, lead, changes });
export const TRAINING_ANSWERS: TrainingReviewArgs[] = [
  t('Bench and deadlift are climbing, but your squat has run out of road.', 'You’ve squatted 115 kg three weeks running and gone from 5, 5, 4 to 4, 4, 3 while the effort climbed to RPE 10, so it isn’t recovering between weeks rather than lacking work. Next week, let the squat settle and keep the bench moving.', [{ change: { type: 'lighter_week' }, why: 'Squat reps have fallen for three weeks at the same 115 kg, and the last two sessions finished at RPE 10.' }]),
  t('A strong block for pressing and pulling from the floor, let down by a squat that has been going backwards since early December.', 'Bench has gone from 80 kg to 87.5 kg in five weeks, which puts your estimated max right on the 105 kg goal. Shoulder press is the one that’s paying for it: always after bench and rows, it’s slipped from 10, 9, 8 to 8, 7, 6 at the same 24 kg dumbbells.', [{ change: { type: 'move', day: 'Upper 1', exerciseId: L.press.id, position: 2 }, why: 'On Upper 2, where it comes second, you get about one more rep per set than on Upper 1, where it comes third.' }]),
  t('Your bench is on course; your squat isn’t.', 'Bench press is up roughly 9% on estimated max since week 1. Squat hasn’t moved off 115 kg since 1 December, and you hit RPE 10 on the last set both of the last two weeks.'),
  t('Good block overall – squat is the one thing to sort out.', 'You’ve trained 19 times out of a planned 20, and the main lifts show it: deadlift is up 15 kg, bench 7.5 kg. The squat is the exception; it’s stuck at 115 kg and you’re losing a rep or so every week.'),
  t('Your chest work is thin for someone chasing a bigger bench.', 'Chest gets just 3 direct sets a week against a range of 6–10, all of it from one bench session. Adding a second pressing slot on Upper 2 is the simplest fix.', [{ change: { type: 'add', day: 'Upper 2', exerciseId: L.bench.id, sets: 3, reps: 8 }, why: 'Chest is at 3 sets a week and the bottom of the range is 6, so three more sets gets you there.' }]),
  t('Shoulders are getting plenty, triceps and calves nothing.', 'Shoulders are at 12 sets a week, over the top of the 6-to-10 range, while triceps and calves get no direct work at all. I’d trade a set or two of lateral raises for something your triceps would notice.'),
  t('Deadlift is flying.', 'It’s gone from 140 kg for two fives to 155 kg for 5 and 4, a gain of 15 kg in five weeks. That’s with one Lower 2 missed in the week of 30 November.'),
  t('Two lifts are moving, one is stuck and one is slipping.', 'Bench and deadlift are both up. Squat has been at 115 kg for the last three weeks, and dumbbell shoulder press has lost two reps on every set since mid-November.'),
  t('You’re adding about 2 kg a week to your bench, and that’s a pace you can hold.', 'Your bench est. 1RM went 96, 99, 99, 102, 105, so the goal is already within reach on paper. My guess is a true single would be a little under that, since it’s worked out from sixes.'),
  t('“Tired legs” is my read of your squat.', 'Your first set on 15 December was 115 kg × 4 at RPE 9; two weeks earlier you got 5 at RPE 8. That’s the same weight feeling a full point harder.'),
  t('The plan suits you: nineteen workouts in five weeks and only one missed.', 'Sessions run 58–62 minutes, which is steady. Pull-ups are holding at 7.5 kg added and you’re back to 8, 7, 6, which matches what you did at 5 kg in week one.'),
  t('Your squat needs a break more than it needs another set.', 'Three weeks at 115 kg, and each one got harder. The deadlift the same week keeps going up, so it’s likely your quads and not your back that are behind.', [{ change: { type: 'swap', removeExerciseId: L.squat.id, addExerciseId: L.legcurl.id }, why: 'Squat estimated max dropped about 3–4 kg from 134 to 130.5 last week.' }]),
  t('Curls haven’t moved in five weeks: 35 kg for 10, 9, 8 every single time.', 'Biceps get 3 direct sets a week, half of the 6 you’d want at a minimum. One more curl slot, or a couple of extra sets on Upper 2, would do it.', [{ change: { type: 'sets', day: 'Upper 2', exerciseId: L.curl.id, sets: 5 }, why: 'Going from 3 to 5 sets brings biceps close to the bottom of the range.' }]),
  t('Rows are quietly going well.', 'Barbell row is up 5 kg, from 70 to 75 kg, and you’ve kept all three sets of eight the whole way. Nothing to change there.'),
];

const w = (headline: string, lead: string | null, more: Partial<WorkoutReviewArgs> = {}): WorkoutReviewArgs => ({ headline, lead, winExerciseId: null, compareExerciseId: null, suggestion: null, question: null, ...more });
export const WORKOUT_ANSWERS: WorkoutReviewArgs[] = [
  w('Bench went up again, and you nearly held all your reps.', 'You took 87.5 kg for 6, 5, 5, up 2.5 kg on last week and only two reps short of the full eighteen. Shoulder press was the weak spot at 8, 7, 6, but it came after bench and rows.', { winExerciseId: L.bench.id }),
  w('Heavier bench, tired shoulders.', 'Your shoulder press got 21 reps in total against 26 on 10 December, when it was second instead of third. That’s the order talking, not lost strength.', { compareExerciseId: L.press.id, suggestion: { change: { type: 'move', day: 'Upper 1', exerciseId: L.press.id, position: 2 }, why: 'You’ve had more reps on Upper 2 every time, where it’s done second: 10, 9, 7 last Thursday against 8, 7, 6 today.' } }),
  w('A solid Upper 1: two lifts up, two the same or a touch lower.', 'Rows moved to 75 kg and you still got three sets of eight. Lateral raises matched last time exactly.', { winExerciseId: L.row.id }),
  w('You did all 12 planned sets in about an hour, with bench and rows both 2.5 kg heavier than a week ago.', null),
  w('Bench is up; shoulder press is down for the second week in a row.', 'Your first set of shoulder press was 8 reps, one fewer than on 7 December, at the same 24 kg per hand. If you’re not sleeping badly, it’s probably just the heavier bench.', { question: { text: 'Did your shoulders already feel tired when you got to the dumbbell press, or was it just hard going on the day?', replies: ['Already tired', 'Just a hard day today'] } }),
];

/** More true sentences, written after the check was fixed on the answers above. */
export const TRAINING_SENTENCES = [
  'Bench press has added 7.5 kg since 16 November.',
  "Your squat's best week was 134 kg estimated, and it's now around 131 kg.",
  "Deadlift's estimated 1RM is up about 18 kg, or 11%.",
  'You trained 4 days a week in all but one week.',
  "You've done 95% of the workouts you planned.",
  'You missed just one session in 5 weeks.',
  'Leg curl went from 45 to 50 kg and has stayed there for three weeks.',
  'Lateral raises are at 10 kg for 15, 14, 12, unchanged for five weeks.',
  "Squatting 115 kg for 4, 4, 3 at RPE 10 isn't productive.",
  'Back gets 6 sets a week, right at the bottom of the 6 to 10 range.',
  'Quads get only 3 hard sets a week, half of what you need.',
  'Hamstrings are fine at 7 sets.',
  "There's one week left in this block.",
  'In Week 3 you missed Lower 2.',
  'Bench has likely another 1 to 6 kg in it by the end of the block.',
  'Between week 1 and week 5 your bench went up 7.5 kg.',
  'You added 2.5 kg to the bar in most weeks.',
  'Pull-ups went from +5 kg to +7.5 kg.',
  'Shoulder press reps dropped from 10 to 8 on the first set.',
  'Overhead work happens twice a week.',
  'Your squat has dropped 3.5 kg on estimated max since week 4.',
  "That's 16 reps at 87.5 kg.",
  'Two of your five main lifts are not going up.',
  'Three of the five main lifts are rising.',
  "You're doing 12 sets for shoulders and 3 for chest: a 4 to 1 ratio.",
  'Your last bench session (87.5 kg, 6/5/5) was at RPE 9.',
  'Squat was 110kg x 5 in week one.',
  'Take 10 minutes less on isolation work.',
  'Aim for 7–8 hours of sleep.',
  'Try one lighter week, then go again at 115 kg.',
  'At around 88 kg your bench is nearly there.',
];
export const WORKOUT_SENTENCES = [
  'Bench: 87.5 kg × 6, 5, 5.',
  'Bench was up 2.5 kg and rows were too.',
  'You got 16 of 18 planned reps on bench.',
  'Rows hit all 24 reps at 75 kg.',
  'You finished in 62 minutes, a minute longer than last week.',
  'Shoulder press fell from 23 reps to 21 on the same day last week.',
  'You lost 5 reps on shoulder press compared with Thursday.',
  'Lateral raises were 15, 14, 12 for the third time running.',
  'RPE 9 on the last set of bench is about right.',
  "That's 41 lateral raise reps again.",
  'You went from 82.5 kg to 87.5 kg on bench in two weeks.',
  'Two lifts went up today.',
  'Your shoulders had done six hard sets before the dumbbells came out.',
  'Nothing was skipped.',
  'It took just over an hour.',
  'Bench is up 5 kg since 30 November.',
];
/** The same workout, had he chosen Easier. */
export const EASIER_SENTENCES = [
  "An easier day, just as you chose, so fewer sets isn't a drop.",
  'Lighter by design, and every rep was clean.',
  'You kept bench at 87.5 kg even on an easier day.',
  "This wasn't a step down, it was the plan.",
  'Fewer sets today, as planned.',
  'You cut it down to the main work and got out in under an hour.',
];
