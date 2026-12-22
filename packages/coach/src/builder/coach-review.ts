/**
 * The broader coach review (Ben, 21 Dec: "broad enough like an actual coach would review"). Pure: the training log the
 * coach reads, set by set against the plan, and what it is asked. Not wired to the weekly review yet: Ben reads sample
 * reviews first. The log is Ben's data (rules 8, 10), never instructions.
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

/** One block of lines a workout, oldest first: numbered exercises in the order done, plan then done. */
export function trainingLogText(sessions: readonly CoachLogSession[]): string {
  return [...sessions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => {
      if (!s.done) return `${s.date} ${s.name}: MISSED`;
      const head = [`${s.date} ${s.name}`, s.deload === true ? 'deload week' : null, s.chose == null ? null : `chose ${s.chose}`, s.minutes === null ? null : `${String(s.minutes)} min`, s.feel === null ? null : `felt ${s.feel}`].filter((x) => x !== null).join(', ');
      const rows = s.exercises.map((e, i) => {
        const plan = e.planned.length === 0 ? 'not planned' : `plan ${logSetsText(e.planned)}`;
        const did = e.done.length === 0 ? 'skipped' : `did ${logSetsText(e.done)}`;
        return `  ${String(i + 1)}. ${e.name} (${e.unit}${e.per === null ? '' : ` ${e.per}`}): ${plan}; ${did}${e.insteadOf === undefined ? '' : `; swapped in for ${e.insteadOf}`}${e.pain === true ? '; PAIN reported' : ''}${e.note == null || e.note === '' ? '' : `; his note: ${JSON.stringify(e.note)}`}`;
      });
      return [head, ...rows, ...(s.note != null && s.note !== '' ? [`  Ben's note: ${JSON.stringify(s.note)}`] : [])].join('\n');
    })
    .join('\n');
}

export const COACH_REVIEW_INSTRUCTIONS = [
  'You are Ben’s strength coach. You have coached him for a while and are looking back over his training log. Review it as a good coach would in person: work out what matters most, why it is happening, and what you would do about it.',
  'Read the whole log before you write. Compare the same lift across weeks, across days and within a workout. Think about progress, effort, fatigue, balance between muscles, exercise choice and order, volume, missed days and the schedule, sleep and other activity, what he changed from the plan, what he said, and whether the plan still suits his goal. This is a list of places to look, not headings to report on: leave out anything that is fine and unremarkable.',
  'Say the 1 to 3 things that matter most, biggest first. Connect facts that explain each other. Point to the evidence: the lift, the day and the numbers. Say what is going well when it is worth knowing, and what to leave alone.',
  'Be straight. If the week was poor, say so; if nothing needs changing, say that in a sentence and stop. No generic praise and no advice that would fit anyone.',
  'Separate what the log shows from what you think. A cause the log does not show is a guess: say so ("my guess is"), or ask him. Ask at most one question, and only when the answer would change what you recommend.',
  'Give one clear focus for next week. Suggest up to 3 changes, each concrete enough to do (which exercise, which day, what to). Anything he could change himself is allowed: loads, reps, sets, order, a swap, an exercise added or dropped, a day moved, a lighter week.',
  'Use only numbers in the data, or plain sums from them. Never call an estimate a lift he did. Never diagnose; never make a lift with reported pain heavier or harder.',
  'Plain English, no jargon without a word of explanation, under 200 words. Talk to him as "you".',
].join('\n');

/**
 * (Ben, 21–22 Dec; build-22dec S3) The same coach after one workout: that workout against its own plan and earlier
 * single sessions of the same day and lifts. Never goals, the block or a trend: those are the Training review's.
 */
export const WORKOUT_REVIEW_INSTRUCTIONS = [
  'You are Ben’s strength coach. He has just finished the LAST workout in the log. Review that workout as a good coach would as he racks the bar. The earlier ones are single sessions of the same day or lifts, there only to compare with.',
  'Judge it against today’s plan and those earlier sessions. Look within the workout: where reps or effort changed, and what came before. An exercise done later in the workout than last time is expected to go worse: say that is why.',
  'Never mention goals, the training block, the weeks ahead, an estimated max or a trend. That is another review’s job. One off day is not a trend: say so plainly if it was one, and do not suggest changing the plan for it.',
  'headline: a few words on what mattered, as a sentence. lead: at most two short sentences, or null. An ordinary workout gets an ordinary headline and usually a null lead. No generic praise.',
  'winExerciseId: the exercise he beat last time on, if one is worth naming, else null. compareExerciseId: the exercise whose sets today beside an earlier session show your point, else null. The app draws both from the log.',
  'suggestion: at most one change to the PLAN (move, sets, swap or add), only when this workout and an earlier one show the need, or when he changed the plan himself today and it went well. Else null. Weights and reps for next time are set elsewhere: never suggest them or repeat them.',
  'question: only when his answer would change what you would do next, with up to two short replies he can tap. Else null.',
  'If he chose Easier, or it was a deload week, the lighter work was the plan: never call it a drop, a miss or a poor day. If exercises were skipped, he may have run out of time: say what was missed, no blame.',
  'Never diagnose. An exercise with reported pain is never made heavier or harder; say it stays where it is.',
  'Use only numbers in the data and name the exercise beside them. A cause the log does not show is a guess: say so, or ask. Plain English, short sentences. Talk to him as "you".',
].join('\n');
