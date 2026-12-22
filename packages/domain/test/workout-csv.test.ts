import { describe, expect, it } from 'vitest';

import type { SessionAggregate } from '@fizz/schemas';
import { csvNumber, csvText, parseCsv, WORKOUT_CSV_COLUMNS, workoutCsvHeader, workoutCsvRows, type CsvSetSource, type WorkoutCsvContext } from '../src';
import { GYM } from './fixtures';
import { largeHistory } from './large-history';

/** (build-22dec S5) The CSV of logged sets: columns, units, quoting, formula safety, provenance. */

const ctx = (sources: [string, CsvSetSource][] = []): WorkoutCsvContext => ({ gymNames: new Map([[GYM, 'Café "Iron", Main']]), sources: new Map(sources) });
const read = (text: string) => {
  const [header, ...rows] = parseCsv(text, ',');
  expect(rows.every((r) => r.problem === null && r.cells.length === WORKOUT_CSV_COLUMNS.length)).toBe(true);
  return rows.map((r) => Object.fromEntries((header?.cells ?? []).map((h, i) => [h, r.cells[i] ?? ''])));
};
const file = (w: SessionAggregate, c = ctx()) => workoutCsvHeader() + workoutCsvRows(w, c).text;
const one = () => structuredClone(largeHistory({ weeks: 1, perWeek: 1, unilateral: true })[0] as SessionAggregate);

describe('CSV cells', () => {
  it('quotes commas, quotes, line breaks and other apps’ separators', () => {
    expect(csvText('a, "b"')).toBe('"a, ""b"""');
    expect(csvText('one\r\ntwo\rthree')).toBe('"one\ntwo\nthree"');
    expect(csvText('a;=1+1')).toBe('"a;=1+1"');
    expect(csvText('\u0000bad\u0007')).toBe('bad');
    expect(csvText(null)).toBe('');
  });
  it('text a spreadsheet would run gets a leading apostrophe', () => {
    for (const t of ['=1+1', '+44', '-felt heavy', '@SUM(A1)', '＝1', ' =1', '\u200b=1']) expect(parseCsv(csvText(t), ',')[0]?.cells[0]).toBe(`'${t}`);
    expect(csvText('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvText('\t=1')).toBe('"\'\t=1"');
    for (const t of ['3x8 = good', 'pull-up', 'Émile’s 💪 gym', '100%']) expect(csvText(t)).toBe(t);
  });
  it('numbers stay numbers, negative ones too; half an emoji can’t break UTF-8', () => {
    expect([22.5, 0, -2.5, 1e-7, 61.234969, null].map(csvNumber)).toEqual(['22.5', '0', '-2.5', '0', '61.234969', '']);
    expect(csvText('ok \ud83d')).toBe('"ok \ufffd"'.replaceAll('"', ''));
    expect(Buffer.from(csvText('a\udca9b💪'), 'utf8').toString('utf8')).toBe('a\ufffdb💪');
  });
});

describe('Workout rows', () => {
  it('one row a logged set: units, load type, local time, zone, side, names', () => {
    const w = one();
    const rows = read(file(w));
    expect(rows).toHaveLength(w.sets.filter((s) => s.status === 'completed').length);
    expect(rows[0]).toMatchObject({ 'Exercise Name': 'Bench press', 'Set Order': '1', 'Weight Unit': 'kg', 'Load Type': 'total', 'Time Zone': 'Pacific/Auckland', Gym: 'Café "Iron", Main', Source: 'GymSmarter', 'Source File': '' });
    expect(rows[0]?.Date).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    expect(rows[0]?.['Start (UTC)']).toBe(w.session.startedAt.utc);
    const arm = rows.filter((r) => r['Exercise Name'] === 'Single-arm dumbbell row');
    expect(arm.slice(0, 4).map((r) => [r.Side, r['Set Order']])).toEqual([['left', '1'], ['right', '1'], ['left', '2'], ['right', '2']]);
    expect(arm[0]?.['Load Type']).toBe('per hand');
    expect(new Set(rows.map((r) => r['Load Type']))).toEqual(new Set(['total', 'stack', 'per hand']));
  });

  it('the first columns are Strong’s, in its order, and warm-ups and drop sets use its marks', () => {
    expect(WORKOUT_CSV_COLUMNS.slice(0, 12).join(',')).toBe('Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE');
    const w = one();
    const first = w.sets.filter((s) => s.sessionExerciseId === w.exercises[0]?.id);
    if (first[0]) first[0].setType = 'warmup';
    if (first[2]) first[2].setType = 'drop';
    expect(read(file(w)).slice(0, 4).map((r) => [r['Set Order'], r['Set Type']])).toEqual([['W', 'warm-up'], ['1', 'working'], ['D', 'drop'], ['3', 'working']]);
  });

  it('lb, assisted, bodyweight, timed and distance sets are written as logged', () => {
    const w = one();
    const [a, b, c, d] = w.sets;
    if (!a?.actual || !b?.actual || !c?.actual || !d?.actual) throw new Error('sets');
    a.actual = { ...a.actual, load: { value: 45, unit: 'lb', convention: 'assistance' }, rpe: null, rir: 2 };
    b.actual = { ...b.actual, load: { value: 0, unit: 'kg', convention: 'bodyweight' } };
    c.actual = { ...c.actual, load: null, reps: null, durationS: 45 };
    d.actual = { ...d.actual, load: null, reps: null, durationS: null, distanceM: 25.5 };
    d.exclusions = ['spotted'];
    d.edited = true;
    const r = read(file(w));
    expect(r[0]).toMatchObject({ Weight: '45', 'Weight Unit': 'lb', 'Load Type': 'assistance', RPE: '', RIR: '2' });
    expect(r[1]).toMatchObject({ Weight: '0', 'Load Type': 'bodyweight' });
    expect(r[2]).toMatchObject({ Weight: '', 'Weight Unit': '', 'Load Type': '', Reps: '', Seconds: '45' });
    expect(r[3]).toMatchObject({ Distance: '25.5', 'Distance Unit': 'm', 'Left Out Of Records': 'spotted', Edited: 'yes' });
  });

  it('awkward names and notes come back exactly, made safe; skipped and removed sets aren’t rows', () => {
    const w = one();
    const [ex] = w.exercises;
    const [s0, s1] = w.sets;
    if (!ex || !s0 || !s1) throw new Error('sets');
    w.session.routineName = '=cmd|"/c calc"!A1';
    ex.exerciseName = 'Presse à banc, "large" 💪';
    ex.note = '-10% next time\nthen test; maybe';
    s0.note = '+1 rep, "easy"';
    s1.status = 'skipped';
    s1.actual = null;
    const rows = read(file(w));
    expect(rows).toHaveLength(w.sets.filter((s) => s.status === 'completed').length);
    expect(rows[0]).toMatchObject({ 'Workout Name': '\'=cmd|"/c calc"!A1', 'Exercise Name': 'Presse à banc, "large" 💪', 'Exercise Notes': "'-10% next time\nthen test; maybe", Notes: '\'+1 rep, "easy"' });
  });

  it('an import keeps its file, row and values as written, and claims no time it didn’t have', () => {
    const w = one();
    const s0 = w.sets[0];
    if (!s0) throw new Error('set');
    w.session.source = 'import';
    w.session.localDate = '2024-11-03';
    w.session.gymId = null;
    for (const e of w.exercises) e.equipmentId = null;
    const src: CsvSetSource = { fileName: '=old.csv', header: 'Date;Exercise;Weight', row: 7, exerciseName: 'Bench "BB"', cells: ['3/11/24', 'Bench "BB"', '=60'], startLocal: null };
    const r = read(file(w, ctx([[s0.id, src]])))[0];
    expect(r).toMatchObject({ Date: '2024-11-03', Duration: '', 'Time Zone': '', 'Start (UTC)': '', 'Logged At': '', Gym: '', Equipment: '', Source: 'import', 'Source File': "'=old.csv", 'Source Row': '7', 'Source Exercise': 'Bench "BB"' });
    expect(JSON.parse(r?.['Source Values'] ?? '')).toEqual({ Date: '3/11/24', Exercise: 'Bench "BB"', Weight: '=60' });
    expect(read(file(w, ctx([[s0.id, { ...src, startLocal: '18:02' }]])))[0]?.Date).toBe('2024-11-03 18:02:00');
  });

  it('a workout entered later shows no made-up set times', () => {
    const w = one();
    w.session.pastLog = { enteredAt: w.session.startedAt };
    expect(read(file(w))[0]).toMatchObject({ 'Logged At': '' });
  });

  it('two years of workouts: every set, one row, all readable', () => {
    const all = largeHistory({ weeks: 104, perWeek: 4 });
    const text = workoutCsvHeader() + all.map((w) => workoutCsvRows(w, ctx()).text).join('');
    const rows = read(text);
    expect(rows).toHaveLength(all.reduce((n, w) => n + w.sets.filter((s) => s.status === 'completed').length, 0));
    expect(new Set(rows.map((r) => r['Set ID'])).size).toBe(rows.length);
  });
});
