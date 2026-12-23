/**
 * What the coach's reviews read and are asked (Ben, 21 Dec: "broad enough like an actual coach would review"). Pure: the
 * training log, set by set against the plan, and the two instructions. The log is Ben's data (rules 8, 10), never
 * instructions.
 */

export interface CoachLogSet {
  load: number | null;
  reps: number;
  /** As Ben logged it; null: not given (never filled in). */
  rpe: number | null;
  /** (22 Dec) Timed work: seconds held or done (`reps` is 0). */
  seconds?: number;
}

export interface CoachLogExercise {
  name: string;
  unit: 'kg' | 'lb';
  /** `per hand`, `added`, `assisted`; null: the total. */
  per: string | null;
  /** Working sets as planned when the workout started; empty: not planned. */
  planned: readonly CoachLogSet[];
  /** Working sets as logged, in order. */
  done: readonly CoachLogSet[];
  pain?: boolean;
  /** (22 Dec) Swapped in today for this planned exercise. */
  insteadOf?: string;
  /** Done on equipment whose loads don't compare with the lift's newest (`markOtherEquipment`). */
  otherEquipment?: boolean;
  /** Ben's note on it, or on its sets. */
  note?: string | null;
}

export interface CoachLogSession {
  date: string;
  name: string;
  /** False: a planned day that didn't happen. */
  done: boolean;
  minutes: number | null;
  feel: 'easy' | 'good' | 'hard' | null;
  deload?: boolean;
  /** (Ben, 22 Dec) What he chose at Start (`startChoiceText`); absent or null: as planned. */
  chose?: string | null;
  note?: string | null;
  /** In the order they were done. */
  exercises: readonly CoachLogExercise[];
}

const setText = (s: CoachLogSet): string => `${s.load === null ? (s.seconds === undefined ? 'BWx' : '') : `${String(s.load)}x`}${s.seconds === undefined ? String(s.reps) : `${String(s.seconds)}s`}${s.rpe === null ? '' : `@${String(s.rpe)}`}`;

/** `30x10, 30x10@8`; the same set in a row once: `3 of 30x10`. */
export function logSetsText(sets: readonly CoachLogSet[]): string {
  const runs: { text: string; n: number }[] = [];
  for (const s of sets) {
    const text = setText(s);
    const last = runs.at(-1);
    if (last?.text === text) last.n += 1;
    else runs.push({ text, n: 1 });
  }
  return runs.map((r) => (r.n === 1 ? r.text : `${String(r.n)} of ${r.text}`)).join(', ');
}

/** `Easier · 40 min` → `chose Easier, planned for 40 min`: never read as the time it took. */
const choiceText = (chose: string): string => `chose ${chose.split(' · ').map((p) => (/^\d+ min$/.test(p) ? `planned for ${p}` : p)).join(', ')}`;

/** One block of lines a workout, oldest first: numbered exercises in the order done, plan then done. */
export function trainingLogText(sessions: readonly CoachLogSession[]): string {
  return [...sessions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => {
      if (!s.done) return `${s.date} ${s.name}: MISSED`;
      const head = [`${s.date} ${s.name}`, s.deload === true ? 'deload week' : null, s.chose == null ? null : choiceText(s.chose), s.minutes === null ? null : `took ${String(s.minutes)} min`, s.feel === null ? null : `felt ${s.feel}`].filter((x) => x !== null).join(', ');
      const rows = s.exercises.map((e, i) => {
        const plan = e.planned.length === 0 ? 'not planned' : `plan ${logSetsText(e.planned)}`;
        const did = e.done.length === 0 ? 'skipped' : `did ${logSetsText(e.done)}`;
        return `  ${String(i + 1)}. ${e.name} (${e.unit}${e.per === null ? '' : ` ${e.per}`}): ${plan}; ${did}${e.insteadOf === undefined ? '' : `; swapped in for ${e.insteadOf}`}${e.otherEquipment === true ? '; OTHER EQUIPMENT' : ''}${e.pain === true ? '; PAIN reported' : ''}${e.note == null || e.note === '' ? '' : `; his note: ${JSON.stringify(e.note)}`}`;
      });
      return [head, ...rows, ...(s.note != null && s.note !== '' ? [`  Ben's note: ${JSON.stringify(s.note)}`] : [])].join('\n');
    })
    .join('\n');
}

/** Said in the data when a row is marked. */
export const OTHER_EQUIPMENT_LINE = 'OTHER EQUIPMENT: done on a different machine from the newest time. Its weights do not compare: never call the difference progress or a drop.';

/** (Ben, 21–22 Dec; build-22dec S4) The Training review: the week, a block or `Review now`, over the whole period. */
export const TRAINING_REVIEW_INSTRUCTIONS = [
  'You are Ben’s strength coach. You have coached him for a while and are looking back over his training log. Review it as a good coach would in person: work out what matters most, why it is happening, and what you would do about it.',
  'Read the whole log before you write. Compare the same lift across weeks, across days and within a workout. Think about progress, effort, fatigue, balance between muscles, exercise choice and order, volume, missed days, what he changed from the plan, what he said, and whether the plan still suits his goal. These are places to look, not headings: leave out what is fine and unremarkable.',
  'The app draws the numbers. Do not list them. Say what they mean together, connect facts that explain each other, and do not contradict a trend without saying why.',
  'headline: your verdict on the whole period in one short sentence, under 80 characters. The overall picture, never point 1 again. Be straight: a poor period is called one, and a good one needs no praise.',
  'week: one short line on the last week in the data only, under 110 characters, or null when a plan has just ended.',
  'points: 2 or 3, the most important first, of any kind. A point is one finding he can use. statement: the finding in a few words, under 60 characters. line: why, or what it means, in one or two very short sentences, under 110 characters in all. more: your longer reasoning for when he opens it, 2 to 5 short sentences, under 500 characters: the evidence, what else it could be, what you would watch. Do not repeat the line in it.',
  'show: the picture beside a point, or null. {"kind":"lift"} only for a lift listed under Lifts worth his attention, at most two lifts in all; {"kind":"muscles"} only when a muscle is under its range; {"kind":"sessions"} for missed workouts. Each point its own picture.',
  'change: the one thing to do about that point, or null, at most 3 in all, each backed by the log and worth doing now. None is a good answer. The kinds are: move an exercise within its day; change its number of sets; swap one exercise for another everywhere in his plan; add an exercise to a day; a lighter week next week; a different number of days a week; a new weight for a goal he already set; and, only when the data says you may, an offer to draft a plan. With no plan in use, a move, sets, swap or add changes one coming workout, once. When a plan has just ended, changes are for the next one, and its starting weights are already worked out: do not draft it. Weights and reps for his next workouts are set elsewhere: never suggest them. The app writes the change on its button: do not say it is made.',
  'Separate what the log shows from what you think. A cause the log does not show is a guess: say "my guess is". Do not ask him anything.',
  'Easier and deload workouts were lighter on purpose: never call one a decline. Their sets still count for his muscles.',
  'Use only numbers in the data, or a plain difference between two of them. An est. 1RM and a likely range are estimates: call them that. Mention a goal only if the data lists one. Older figures are context: never the reason for a change on their own. Never diagnose; never make a lift with reported pain heavier or harder.',
  'Plain English, short sentences, no jargon without a word of explanation. Talk to him as "you".',
].join('\n');

/**
 * (Ben, 21–22 Dec; build-22dec S3) The same coach after one workout: that workout against its own plan and earlier
 * single sessions of the same day and lifts. Never goals, the block or a trend: those are the Training review's.
 */
export const WORKOUT_REVIEW_INSTRUCTIONS = [
  'You are Ben’s strength coach. He has just finished the LAST workout in the log. Review that workout as a good coach would as he racks the bar. The earlier ones are single sessions of the same day or lifts, there only to compare with.',
  'Judge it against today’s plan and those earlier sessions. Look within the workout: where reps or effort changed, and what came before. An exercise done later in the workout than last time is expected to go worse: say that is why.',
  'Never mention goals, the training block, the weeks ahead, an estimated max or a trend. That is another review’s job. One off day is not a trend: say so plainly if it was one, and do not suggest changing the plan for it.',
  'headline: a few words on the workout as a whole, as a sentence under 80 characters. An ordinary workout gets an ordinary headline. No generic praise.',
  'points: 1 or 2, the most important first, never the headline again. statement: what you saw in a few words, under 60 characters. line: why, or what it means, in one or two very short sentences, under 110 characters in all. more: your longer reasoning for when he opens it, 2 to 4 short sentences, under 500 characters, not repeating the line.',
  'show: the picture beside a point, or null. {"kind":"last_today"} for an exercise he beat last time on; {"kind":"sets"} for one whose sets today beside an earlier session show your point. The app draws both from the log.',
  'change: at most one in the whole review, to the plan, or with no plan to this workout next time only (move, sets, swap or add), only when this workout and an earlier one show the need, or when he changed the plan himself today and it went well. Else null. Weights and reps for next time are set elsewhere: never suggest them or repeat them. The app writes the change on its button: do not say it is made.',
  'question: only when his answer would change what you would do next, one question under 120 characters, with up to two replies he can tap, under 24 characters each and without numbers. Else null.',
  'If he chose Easier, or it was a deload week, the lighter work was the plan: never call it a drop, a miss or a poor day. If exercises were skipped, he may have run out of time: say what was missed, no blame.',
  'Never diagnose. An exercise with reported pain is never made heavier or harder; say it stays where it is.',
  'Use only numbers in the data and name the exercise beside them. A cause the log does not show is a guess: say so, or ask. Plain English, short sentences. Talk to him as "you".',
].join('\n');
