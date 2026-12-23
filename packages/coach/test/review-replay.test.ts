import { describe, expect, it } from 'vitest';
import { TrainingReviewContentSchema, TrainingReviewSchema, WorkoutReviewContentSchema } from '@fizz/schemas';

import { checkTrainingReview, checkWorkoutReview, REVIEW_LENGTHS, reviewSentenceProblem, trainingGuardFacts, TRAINING_REVIEW_INSTRUCTIONS, WORKOUT_REVIEW_INSTRUCTIONS, workoutGuardFacts, type ReviewGuardFacts } from '../src/builder';
import { splitSentences } from '../src/sentences';
import { EASIER_SENTENCES, TRAINING_ANSWERS, TRAINING_SENTENCES, WORKOUT_ANSWERS, WORKOUT_SENTENCES } from './helpers/review-answers';
import { plainTraining, trainingArgs, workoutArgs, type PlainTraining } from './helpers/plain-answers';
import { L, trainingInput, workoutInput } from './helpers/six-week-block';

/** (Build 789: `Not reviewed.`) Answers as a model writes them, over a realistic block: true ones stay, wrong ones don't. */
const training = trainingGuardFacts(trainingInput());
const workout = workoutGuardFacts(workoutInput());
const split = (texts: readonly (string | null | undefined)[]): string[] => texts.flatMap((t) => splitSentences(t ?? ''));
const said = split(TRAINING_ANSWERS.flatMap((a) => [a.headline, a.lead, ...a.changes.map((c) => c.why)]));
const saidAfter = split(WORKOUT_ANSWERS.flatMap((a) => [a.headline, a.lead, a.suggestion?.why, a.question?.text]));
const dropped = (sentences: readonly string[], f: ReviewGuardFacts) => sentences.flatMap((s) => { const why = reviewSentenceProblem(s, f); return why === null ? [] : [`${why}: ${s}`]; });

describe('true sentences are kept', () => {
  it('19 whole answers', () => {
    expect(TRAINING_ANSWERS.length + WORKOUT_ANSWERS.length).toBe(19);
    expect(dropped(said, training)).toEqual([]);
    expect(dropped(saidAfter, workout)).toEqual([]);
  });

  it('single sentences: percentages, rounded kg, dates, ranges, rates, totals, Easier', () => {
    expect(dropped(TRAINING_SENTENCES, training)).toEqual([]);
    expect(dropped(WORKOUT_SENTENCES, workout)).toEqual([]);
    expect(dropped(EASIER_SENTENCES, { ...workout, light: true })).toEqual([]);
  });

  it('every answer gives a headline, a lead when it had one, and content the stored review takes', () => {
    for (const a of TRAINING_ANSWERS) {
      const r = plainTraining(checkTrainingReview(trainingArgs(a), trainingInput()));
      expect(r.headline, a.headline).not.toBeNull();
      expect(r.lead === null, a.lead ?? '').toBe(a.lead === null);
      expect(TrainingReviewContentSchema.safeParse({ ...trainingInput().facts, headline: r.headline, lead: null, changes: r.changes.map(({ lands, ...c }, i) => ({ ...c, ...(lands === null ? {} : { lands }), id: String(i), actionId: null, status: 'open' })) }).success).toBe(true);
    }
    for (const a of WORKOUT_ANSWERS) {
      const r = checkWorkoutReview(workoutArgs(a), workoutInput());
      expect(r.headlineBy, a.headline).toBe('coach');
      expect(WorkoutReviewContentSchema.safeParse(r.content).success).toBe(true);
    }
  });
});

describe('wrong numbers are not', () => {
  it('every kg and % in those sentences, moved', () => {
    const passed: string[] = [];
    let n = 0;
    for (const [sentences, f] of [[[...said, ...TRAINING_SENTENCES], training], [[...saidAfter, ...WORKOUT_SENTENCES], workout]] as const) {
      for (const s of sentences) {
        for (const m of s.matchAll(/(?<!–)\b\d+(?:\.\d+)?(?= ?(?:kg|%))/g)) {
          for (const d of [1.5, 3, 4, 6.5]) {
            n += 1;
            const wrong = `${s.slice(0, m.index)}${String(Number(m[0]) + d)}${s.slice(m.index + m[0].length)}`;
            if (reviewSentenceProblem(wrong, f) === null) passed.push(wrong);
          }
        }
      }
    }
    expect(n).toBeGreaterThan(200);
    // Each is another figure of that lift (134 then, 140.5 likely, bench up 7.5 kg or est. 9): the known limit.
    expect(passed.map((s) => s.slice(0, 45))).toEqual(["Your squat's best week was 140.5 kg estimated", "Your squat's best week was 134 kg estimated, ", 'Bench has likely another 1 to 7.5 kg in it by', 'Bench has likely another 1 to 9 kg in it by t']);
  });

  it.each([
    'Bench press is up 12%.',
    'Bench press is down 7.5 kg.',
    'Your squat is down 5 kg.',
    'Bench press added 15 kg.',
    'You’re adding 5 kg a week on bench.',
    'You trained seventeen days a week.',
    'Squat hit 125 kg.',
    'Bench press is about 95 kg now.',
    'You did 80% of your workouts.',
    'Deadlift is up twenty-five kilos.',
    'You benched 87.5 kg × 8.',
  ])('%s', (s) => {
    expect(reviewSentenceProblem(s, training)).toBe('number');
  });

  it('an estimate still has to be called one, and easier is still never a drop', () => {
    expect(reviewSentenceProblem('Your deadlift went up 17.5 kg.', training)).toBe('estimate');
    expect(reviewSentenceProblem('Bench dropped today.', { ...workout, light: true })).toBe('light');
    expect(reviewSentenceProblem('It was not your best, and bench dropped.', { ...workout, light: true })).toBe('light');
  });
});

describe('lengths never lose a review', () => {
  const args = (over: Partial<PlainTraining>): PlainTraining => ({ headline: 'Bench is on course.', lead: null, changes: [], ...over });
  const check = (over: Partial<PlainTraining>) => plainTraining(checkTrainingReview(trainingArgs(args(over)), trainingInput()));
  const words = (n: number, start: string): string => `${start}${' and it keeps going'.repeat(60)}`.slice(0, n - 2).trimEnd() + 'g.';

  it('too long: cut at a whole sentence', () => {
    const lead = `${words(300, 'Bench press is moving well')} ${words(250, 'Squat is not')}`;
    const r = check({ lead });
    expect(r.lead).toBe(splitSentences(lead)[0]);
    expect(r.dropped).toEqual([expect.objectContaining({ field: 'more', reason: 'length' })]);
  });

  it('one long first sentence is shown up to the hard limit, past it only that part goes', () => {
    for (const [field, { length, hard }] of [['headline', REVIEW_LENGTHS.headline], ['lead', REVIEW_LENGTHS.more]] as const) {
      const over = words(length + 15, 'Bench press is moving well');
      expect(check({ [field]: over })[field]).toBe(over);
      const far = check({ [field]: words(hard + 40, 'Bench press is moving well') });
      expect(far[field]).toBeNull();
      expect(field === 'lead' ? far.headline : 'x').not.toBeNull();
    }
  });

  it('a change keeps its long reason; the stored review holds the longest of each', () => {
    const why = words(REVIEW_LENGTHS.line.hard, 'Curls are flat');
    const r = check({ changes: [{ change: { type: 'sets', day: 'Upper 2', exerciseId: L.curl.id, sets: 4 }, why }] });
    expect(r.changes[0]?.why).toBe(why);
    const at = '2026-12-21T08:00:00.000Z';
    const id = '00000000-0000-4000-8000-000000000900';
    const long = (n: number) => 'x'.repeat(n);
    const stored = {
      id, ownerId: id, version: 1, createdAtUtc: at, updatedAtUtc: at, createdAt: { utc: at, tz: 'Europe/London' }, inputsHash: 'h', facts: [], status: 'current', supersededById: null, opIds: ['op'],
      subject: { kind: 'training', weekMonday: '2026-12-14', scope: 'recent', planId: null, end: false },
      coach: { status: 'reviewed', verdict: long(REVIEW_LENGTHS.headline.hard), lines: [long(REVIEW_LENGTHS.lead.hard)], actionIds: [], numbersChecked: true },
      training: { ...trainingInput().facts, headline: long(REVIEW_LENGTHS.headline.hard), lead: long(REVIEW_LENGTHS.lead.hard), changes: r.changes.map((c) => ({ ...c, lands: 'Upper 2, every week', id: 'c', actionId: null, status: 'open' })), weekLine: long(REVIEW_LENGTHS.week.hard), points: [{ id: 'p1', statement: long(REVIEW_LENGTHS.statement.hard), line: long(REVIEW_LENGTHS.line.hard), more: long(REVIEW_LENGTHS.more.hard), picture: { kind: 'sessions' }, changeId: 'c' }] },
    };
    // One made before points opens as it was.
    const older = { ...stored.training, points: undefined, weekLine: undefined };
    expect(TrainingReviewSchema.safeParse({ ...stored, training: older }).success).toBe(true);
    expect(TrainingReviewSchema.safeParse(stored).error).toBeUndefined();
  });

  it('both prompts state the lengths wanted', () => {
    for (const t of [TRAINING_REVIEW_INSTRUCTIONS, WORKOUT_REVIEW_INSTRUCTIONS]) for (const k of ['headline', 'statement', 'line', 'more'] as const) expect(t).toContain(`${String(REVIEW_LENGTHS[k].length)} characters`);
    expect(WORKOUT_REVIEW_INSTRUCTIONS).toContain('24 characters');
    expect(WORKOUT_REVIEW_INSTRUCTIONS).toContain('120 characters');
  });
});
