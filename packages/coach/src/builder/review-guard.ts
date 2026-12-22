import { splitSentences } from '../sentences';

/**
 * (Ben, 21–22 Dec; build-22dec S3, S4) The check on the words of a workout or Training review. Pure.
 *
 * Stricter than the chat's (`verifySentence`): a review states facts, so there are no free "advice" numbers. Every
 * number, digit or word, must be one code gave for the exercise the sentence names (or for the workout as a whole);
 * `85 kg × 6` must be a set that was done. A sentence that fails is left out whole, never rewritten. Also left out: a
 * diagnosis, anything heavier for a movement with pain, an estimate not called one, a change claimed as made, a link,
 * and, after one workout, talk of goals, the block or a trend; an Easier or deload workout is never called a drop.
 * Known limit: a right number used for the wrong thing about the same exercise passes.
 */

export interface GuardExercise {
  name: string;
  /** Counts the log or code has for it (reps, sets, seconds, effort, differences). */
  numbers: readonly number[];
  /** Weights, and differences between weights: all a number with `kg` or `lb` may be. */
  loads: readonly number[];
  /** Estimated weights (est. 1RM, a likely range): only in a sentence that says so (rule 6). */
  estimates?: readonly number[];
  /** Places and set numbers: all an ordinal (`3rd`, `third`) may be. */
  places?: readonly number[];
  /** Sets done: load and reps (or seconds). */
  sets?: readonly (readonly [number, number])[];
  pain?: boolean;
}

export interface ReviewGuardFacts {
  exercises: readonly GuardExercise[];
  /** Numbers about the whole workout or period (minutes, set and week counts). */
  general: readonly number[];
  /** Local dates given (`YYYY-MM-DD`). */
  dates: readonly string[];
  /** `workout`: no goals, block, estimates or trends. */
  scope: 'workout' | 'training';
  /** Workout and plan day names (`Upper 1`): a number in one is its name. */
  names?: readonly string[];
  /** Chosen Easier, or a deload week. */
  light?: boolean;
}

const WORD_NUMBERS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100, dozen: 12 };
const ORDINALS: Readonly<Record<string, number>> = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const COUNTED = '(?:more |fewer |less |extra |working |hard |main )?(?:sets?|reps?|kilos?|kgs?|lbs?|pounds?|weeks?|days?|sessions?|workouts?|exercises?|lifts?|muscles?|minutes?|mins?|seconds?|months?|goals?|times?)';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = String.raw`(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*`;

const DIAGNOSIS = /\b(?:tend[io]n\w*|impinge\w*|torn|tears?|strain(?:ed|s)?|sprain\w*|rotator cuff|arthrit\w*|bursitis|inflam\w*|injur\w*|herniat\w*|nerves?|sciatica|syndrome)\b/i;
const HARDER = /\b(?:heavier|harder|increase|go up|move up|going up|step up|push (?:it|on|harder)|add(?:ing)? (?:more |some |a |an |another |\d+(?:\.\d+)? ?)?(?:extra )?(?:weight|load|kg|kilos?|sets?|reps?)|more (?:weight|load|sets|reps)|extra (?:weight|sets?|reps?)|ready for more|bump|progress)\b/i;
const NEGATED = /\b(?:not|no|never|without|avoid|instead of|rather than|don['’]?t|do not|won['’]?t|isn['’]?t|hold|held|holds)\b/i;
const DECLINE = /\b(?:declin\w*|worse|weaker|weak|poor\w*|bad|drop\w*|down|regress\w*|lost|losing|fell|falling|slipp\w*|behind|disappoint\w*|off day|missed|short of|below|under(?:performed)?|struggl\w*|setback|fade[ds]?|fading|lighter than (?:last|before))\b/i;
const BEYOND_WORKOUT = /\b(?:goals?|(?:training )?blocks?|on course|on track|plateau\w*|stall\w*|e ?1 ?rm|1 ?rm|one[- ]rep max|est(?:imated|\.)? max|long[- ]term|(?:over|in) the (?:last|past|next) (?:\w+ )?(?:weeks|months)|week (?:after|by|on) week|every week|keeps? (?:rising|falling|climbing|dropping|improving))\b/i;
const TREND = /\btrend\w*\b/i;
const NOT_A_TREND = /\b(?:not|isn['’]?t|no|never|doesn['’]?t make|hardly)\b[^.]*\btrend/i;
const CLAIMED = /\b(?:I['’]ve|I have|I(?: just| already)?|we['’]ve) (?:just |already )?(?:changed|updated|moved|swapped|added|removed|applied|saved|lowered|raised|dropped|adjusted|set|booked|scheduled)\b/i;
const E1RM = /\b(?:e ?1 ?rm|1 ?rm|one[- ]rep max|max)\b/i;
const ESTIMATE = /\b(?:est\.?|estimate[ds]?|likely|about|around|roughly)\b|≈|~/i;
const NEXT_LOAD = /\bnext (?:time|week|workout|session)\b/i;
const LOAD_NUMBER = /\d(?:[\d.,]*)\s?(?:kgs?|kilos?|lbs?|pounds?)\b/i;

/** Words too common in exercise names to say which one is meant. */
const GENERIC = new Set(['press', 'raise', 'raises', 'curl', 'curls', 'extension', 'extensions', 'machine', 'cable', 'barbell', 'dumbbell', 'dumbbells', 'seated', 'standing', 'single', 'assisted', 'supported', 'incline', 'decline', 'overhead', 'front', 'back', 'close', 'wide', 'grip', 'smith', 'with', 'lying', 'reverse', 'weighted', 'bodyweight', 'side', 'leg', 'legs', 'arm', 'chest', 'high', 'low']);
const PREFIX = /^(?:barbell|dumbbell|cable|machine|smith machine|seated|standing|assisted|weighted) /;
const plain = (s: string): string => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** The exercises a sentence names: the most specific names first (`incline bench` never reads as plain `bench` too). */
export function namedExercises<T extends { name: string }>(sentence: string, exercises: readonly T[]): T[] {
  const said = plain(sentence);
  const has = (w: string): boolean => said.includes(` ${w} `) || said.includes(` ${w}s `) || (w.endsWith('s') && said.includes(` ${w.slice(0, -1)} `));
  const full = exercises.filter((e) => {
    const name = plain(e.name).trim();
    return has(name) || has(name.replace(PREFIX, ''));
  });
  if (full.length > 0) return full.filter((e) => !full.some((o) => o !== e && plain(o.name).trim() !== plain(e.name).trim() && plain(o.name).includes(plain(e.name).trim()) && has(plain(o.name).trim())));
  return exercises.filter((e) =>
    plain(e.name)
      .trim()
      .split(' ')
      .some((w) => w.length >= 4 && !GENERIC.has(w) && has(w)),
  );
}

interface Claim {
  value: number;
  /** `load`: said with kg or lb. */
  kind: 'load' | 'percent' | 'ordinal' | 'date' | 'count';
  date?: string;
}

/** Every number a sentence states: digits, number words before something counted, ordinals and dates. */
export function reviewNumbers(sentence: string): Claim[] {
  const out: Claim[] = [];
  const blank = (m: string): string => ' '.repeat(m.length);
  const date = (d: string, mo: string): void => {
    out.push({ value: Number(d), kind: 'date', date: `${String(MONTHS.indexOf(mo.slice(0, 3).toLowerCase()) + 1).padStart(2, '0')}-${d.padStart(2, '0')}` });
  };
  let t = sentence.replace(/\b\d{4}-(\d{2})-(\d{2})\b/g, (m, mo: string, d: string) => {
    out.push({ value: Number(d), kind: 'date', date: `${mo}-${d}` });
    return blank(m);
  });
  t = t.replace(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)? ${MONTH}\b`, 'gi'), (m, d: string, mo: string) => (date(d, mo), blank(m)));
  t = t.replace(new RegExp(String.raw`\b${MONTH} (\d{1,2})(?:st|nd|rd|th)?\b(?! ?(?:kg|lb|reps?|sets?))`, 'gi'), (m, mo: string, d: string) => (date(d, mo), blank(m)));
  t = t.replace(/\b(?:e ?1 ?rm|1 ?rm)\b/gi, blank);
  t = t.replace(/\d{1,3}(?:,\d{3})+(?!\d)/g, (m) => m.replace(/,/g, ''));
  t = t.replace(/\b(\d+)(?:st|nd|rd|th)\b/gi, (m, n: string) => (out.push({ value: Number(n), kind: 'ordinal' }), blank(m)));
  for (const m of t.matchAll(/\d+(?:[.,]\d+)?/g)) {
    // `103 to 107 kg`: the bottom of a range takes the unit after its top.
    const after = t.slice(m.index + m[0].length).replace(/^\s?(?:–|-|to|and)\s?\d+(?:[.,]\d+)?/, '');
    out.push({ value: Number(m[0].replace(',', '.')), kind: /^\s?(?:kgs?|kilos?|lbs?|pounds?)\b/i.test(after) ? 'load' : /^\s?(?:%|per ?cent)/i.test(after) ? 'percent' : 'count' });
  }
  for (const m of t.matchAll(new RegExp(String.raw`\b(${Object.keys(WORD_NUMBERS).join('|')})\b(?= ${COUNTED}\b)`, 'gi'))) out.push({ value: WORD_NUMBERS[(m[1] ?? '').toLowerCase()] ?? NaN, kind: /^ (?:more |extra )?(?:kilos?|kgs?|lbs?|pounds?)/i.test(t.slice(m.index + m[0].length)) ? 'load' : 'count' });
  // `two of your three goals`: a count without its noun straight after.
  for (const m of t.matchAll(new RegExp(String.raw`\b(${Object.keys(WORD_NUMBERS).filter((w) => w !== 'one').join('|')})\b(?! ${COUNTED}\b)`, 'gi'))) out.push({ value: WORD_NUMBERS[(m[1] ?? '').toLowerCase()] ?? NaN, kind: 'count' });
  for (const m of t.matchAll(new RegExp(String.raw`\b(${Object.keys(ORDINALS).join('|')})\b`, 'gi'))) out.push({ value: ORDINALS[(m[1] ?? '').toLowerCase()] ?? NaN, kind: 'ordinal' });
  if (/\btwice\b/i.test(t)) out.push({ value: 2, kind: 'count' });
  return out;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.011;

export type GuardReason = 'number' | 'diagnosis' | 'pain' | 'scope' | 'light' | 'claimed' | 'estimate' | 'link' | 'next_load';

/** Why a sentence can't be shown; null: it can. */
export function reviewSentenceProblem(sentence: string, facts: ReviewGuardFacts): GuardReason | null {
  if (/https?:|www\.|\[[^\]]*\]\(/i.test(sentence)) return 'link';
  if (DIAGNOSIS.test(sentence)) return 'diagnosis';
  if (CLAIMED.test(sentence)) return 'claimed';
  const named = namedExercises(sentence, facts.exercises);
  const pained = facts.exercises.some((e) => e.pain === true);
  if (pained && HARDER.test(sentence) && !NEGATED.test(sentence) && (named.length === 0 || named.some((e) => e.pain === true))) return 'pain';
  if (facts.scope === 'workout') {
    if (BEYOND_WORKOUT.test(sentence) || (TREND.test(sentence) && !NOT_A_TREND.test(sentence))) return 'scope';
    if (NEXT_LOAD.test(sentence) && LOAD_NUMBER.test(sentence)) return 'next_load';
  } else if (E1RM.test(sentence) && /\d/.test(sentence.replace(/1 ?rm/gi, '')) && !ESTIMATE.test(sentence)) return 'estimate';
  if (facts.light === true && DECLINE.test(sentence)) return 'light';
  const from = named.length > 0 ? named : facts.exercises;
  const loads = from.flatMap((e) => e.loads);
  const counts = [...facts.general, ...from.flatMap((e) => e.numbers)];
  // A percentage is always the coach's own sum: none is given. `102` with no unit may be a weight.
  const estimates = from.flatMap((e) => e.estimates ?? []);
  const labelled = ESTIMATE.test(sentence);
  const allowed: Record<Exclude<Claim['kind'], 'date'>, readonly number[]> = { load: loads, percent: [], ordinal: from.flatMap((e) => e.places ?? []), count: [...counts, ...loads] };
  const days = new Set(facts.dates.map((d) => d.slice(5)));
  const said = [...(facts.names ?? [])].sort((a, b) => b.length - a.length).reduce((t, n) => (n === '' ? t : t.split(n).join(' ')), sentence);
  for (const c of reviewNumbers(said)) {
    if (c.kind === 'date') {
      if (!days.has(c.date ?? '')) return 'number';
    } else if (!allowed[c.kind].some((n) => near(n, c.value))) {
      if ((c.kind !== 'load' && c.kind !== 'count') || !estimates.some((n) => near(n, c.value))) return 'number';
      if (!labelled) return 'estimate';
    }
  }
  for (const m of sentence.matchAll(/(\d+(?:[.,]\d+)?)\s?(?:kgs?|kilos?|lbs?|pounds?)?(?:\s?each)?\s?(?:×|x|for)\s?(\d+)(?!\d|[.,]\d|\s?(?:kgs?|kilos?|lbs?|pounds?|sets?|mins?|minutes?|weeks?|sessions?|days?))/gi)) {
    const load = Number((m[1] ?? '').replace(',', '.'));
    const reps = Number(m[2]);
    const sets = from.flatMap((e) => e.sets ?? []);
    // `3 × 8`: sets by reps, both already checked above.
    const setsByReps = load <= 12 && Number.isInteger(load) && !/kg|kilo|lb|pound/i.test(m[0]);
    if (!setsByReps && !sets.some(([l, r]) => near(l, load) && r === reps)) return 'number';
  }
  return null;
}

/** The sentences that can be shown, at most `max`, as one text; null: none. Markup taken off, never reworded. */
export function guardReviewText(text: string | null, facts: ReviewGuardFacts, opts: { max: number; length: number }): string | null {
  if (text === null) return null;
  const clean = text.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  const kept: string[] = [];
  for (const s of splitSentences(clean)) {
    if (kept.length >= opts.max) break;
    if (reviewSentenceProblem(s, facts) !== null) continue;
    if ([...kept, s].join(' ').length > opts.length) break;
    kept.push(s);
  }
  return kept.length === 0 ? null : kept.join(' ');
}

/** `Bench press` → `bench press` inside a sentence; names that are proper nouns keep their capital. */
export function inSentence(name: string): string {
  return /^(?:arnold|romanian|bulgarian|smith|pallof|nordic|zercher|t-bar|ez|jm|pendlay|meadows|copenhagen|russian|turkish|spanish|sissy|cossack|jefferson|kelso|z )/i.test(name) || /^.[A-Z]/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

export const ordinal = (n: number): string => {
  const t = n % 100;
  const u = n % 10;
  return `${String(n)}${t >= 11 && t <= 13 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`;
};
