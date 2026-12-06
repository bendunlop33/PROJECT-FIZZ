import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { TILE_LAYOUT } from '../src/today/tile-style';
import { behindRowView, missedDayNames, startPlanLabel, todayCardRows, todayStatusChip, type BehindRowInput } from '../src/today/today-view';

/**
 * (Ben, 7 Dec: Today option A, docs/design/options-7dec.md §3) The Start button names the day, the 16 pt floor, `~` on
 * the estimate, the behind row names the missed day with a triangle, and the header's one-word Offline / AI off chip.
 */

const read = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('Start <day name>', () => {
  it('names each plan day', () => {
    for (const day of ['Upper B', 'Lower A', 'Push', 'Full body']) expect(startPlanLabel(day)).toBe(`Start ${day}`);
  });
  it('is the generic label when no day is named (rest day, a second session, a paused plan)', () => {
    expect(startPlanLabel(null)).toBe('Start Plan Workout');
    expect(startPlanLabel('')).toBe('Start Plan Workout');
  });
  it('the screen names only the card’s own day, and Start Empty Workout stays', () => {
    const screen = read('screens/TodayScreen.tsx');
    expect(screen).toContain('startPlanLabel(restDay === null && doneMain === null && view !== null ? view.title : null)');
    expect(read('screens/today/TodaySession.tsx')).toContain('<SecondaryButton label={TODAY_PICK_COPY.startEmpty}');
  });
});

describe('the 16 pt floor and the estimate', () => {
  it('tile letters and dates, card rows, links and notes are 16 pt or more', () => {
    expect(TILE_LAYOUT.letterSize).toBeGreaterThanOrEqual(16);
    expect(TILE_LAYOUT.dateSize).toBeGreaterThanOrEqual(16);
    const card = read('screens/today/TodaySession.tsx');
    expect(card).toContain('export const CARD_TEXT = { row: { fontSize: 16, lineHeight: 21 }, small: { fontSize: 16, lineHeight: 21 } } as const;');
  });
  it('seven tiles fit 390 pt at either screen margin, so no tile is narrower than the date at 16 pt', () => {
    for (const margin of [16, 20]) {
      const tile = (390 - 2 * margin - 6 * TILE_LAYOUT.gap) / 7;
      expect(tile).toBeGreaterThanOrEqual(43);
      // Two digits at 16 pt semibold are ≈20 pt wide; a missed triangle is 12 pt.
      expect(tile).toBeGreaterThan(2 * 0.62 * TILE_LAYOUT.dateSize + 2 * TILE_LAYOUT.plannedBorder);
    }
    // Content stack: letter 20 + date 20 + marks 13 + 2 gaps of 2 fits the tile height.
    expect(20 + 20 + (TILE_LAYOUT.missedIcon + 1) + 4).toBeLessThanOrEqual(TILE_LAYOUT.height);
  });
  it('Est. time carries a ~ (rule 6)', () => {
    const rows = todayCardRows({ list: [], exerciseCount: 5, minutes: 55, time: null });
    expect(rows.find((r) => r.label === 'Est. time')?.value.replace(/\s/g, ' ')).toBe('~55 min');
  });
});

const b = (over: Partial<BehindRowInput> = {}): BehindRowInput => ({
  k: 1,
  line: '1 day behind',
  gate: { lighterWeek: false, paused: false, trainedOrOpenToday: false, pickedToday: false, ill: false, gapDays: null },
  builtIn: { dayKey: 'x', name: 'Pull A', sets: 12 },
  ...over,
});
const o = { today: '2026-12-03', dismissedOn: null, picked: false, coach: false } as const;
const tile = (...missed: string[]) => ({ items: missed.map((text) => ({ kind: 'missed' as const, text, planned: false as const })) });

describe('the behind row', () => {
  it('names the missed day from the tile, never builtIn', () => {
    const names = missedDayNames([tile(), tile('Lower B'), tile()]);
    expect(names).toEqual(['Lower B']);
    const r = behindRowView(b(), { ...o, missed: names });
    expect(r).toEqual({ text: '1 day behind', missed: 'Lower B missed', adjust: 'Adjust today?', accessibilityLabel: '1 day behind, Lower B missed. Adjust today?' });
    expect(JSON.stringify(r)).not.toContain('Pull A');
  });
  it('lists every missed day, once each', () => {
    expect(missedDayNames([tile('Push A'), tile('Push B', 'Push A')])).toEqual(['Push A', 'Push B']);
  });
  it('Any days plans have no missed tile: the row is the count alone', () => {
    expect(behindRowView(b(), { ...o, missed: missedDayNames([tile(), tile()]) })).toMatchObject({ text: '1 day behind', missed: null });
  });
  it('the Behind rules still apply: dismissed, paused or a lighter week show nothing', () => {
    expect(behindRowView(b(), { ...o, dismissedOn: '2026-12-03', missed: ['Lower B'] })).toBeNull();
    expect(behindRowView(b({ gate: { ...b().gate, paused: true } }), { ...o, missed: ['Lower B'] })).toBeNull();
    expect(behindRowView(null, o)).toBeNull();
  });
  it('the row and the missed tile carry a triangle', () => {
    const card = read('screens/today/TodaySession.tsx');
    expect(card.slice(card.indexOf('export function BehindRow('))).toContain('name="exclamationmark.triangle.fill"');
    expect(card).toContain('name="exclamationmark.triangle.fill" tintColor');
  });
});

describe('the header status chip', () => {
  it('Offline and AI off, one word each', () => {
    expect(todayStatusChip('offline', true)).toEqual({ word: 'Offline', accessibilityLabel: 'Offline' });
    expect(todayStatusChip('not_connected', true)).toEqual({ word: 'AI off', accessibilityLabel: 'AI off' });
  });
  it('hidden when the coach is reachable, and until the first status read (no flash at launch)', () => {
    expect(todayStatusChip('ok', true)).toBeNull();
    expect(todayStatusChip('not_connected', false)).toBeNull();
    expect(todayStatusChip('offline', false)).toBeNull();
  });
  it('is only a label: Start and logging do not read it', () => {
    const screen = read('screens/TodayScreen.tsx');
    expect(screen).toContain('status={todayStatusChip(reach, reachRead)}');
    expect(screen.match(/dockPlan[^\n]*=[^\n]*reach/)).toBeNull();
    expect(screen).not.toMatch(/disabled=\{[^}]*reachRead/);
  });
});
