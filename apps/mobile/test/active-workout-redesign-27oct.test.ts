import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { focusKeypadPrimary, keypadCommitKey, workoutMenu } from '../src/workout/table';

/**
 * (Ben, 27 Oct; redesign-27oct.md §E1) The active workout: the keypad's last key is Done (6 Dec; was `Log ✓`), Finish is always in
 * the top bar (its sheet: the sets done, Finish, Keep going, Discard), and an empty workout uses the same table.
 */

const read = (f: string) => readFileSync(join(import.meta.dirname, '..', 'src', f), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

describe('keypad: the last key is Done (Ben, 6 Dec; reverses the 27 Oct `Log ✓`)', () => {
  const done = { kind: 'close', label: 'Done', accessibilityLabel: 'Done', enabled: true, hint: null };

  it('the open row and a done row’s correction share an always-enabled `Done`; nothing is logged', () => {
    expect(keypadCommitKey()).toEqual(done);
  });

  it('Focus view: the primary reads `Done` while the keyboard is up, the normal primary otherwise; Table is left alone', () => {
    expect(focusKeypadPrimary({ tableMode: false, keypadOpen: true })).toEqual({ label: 'Done' });
    expect(focusKeypadPrimary({ tableMode: false, keypadOpen: false })).toBeNull();
    expect(focusKeypadPrimary({ tableMode: true, keypadOpen: true })).toBeNull();
  });

  it('the screen only closes the keypad from Done, in both views (no log() from the keypad)', () => {
    const bar = read('ui/workout.tsx');
    expect(bar).toContain('commit.onPress();');
    const screen = flat(read('screens/workout/WorkoutScreen.tsx'));
    expect(screen).toContain('commit={{ ...keypadCommit, onPress: () => { Keyboard.dismiss(); closeCellEditors(); }, }}');
    expect(screen).toContain('primary={barPrimaryShown}');
    expect(screen).not.toContain('Log ✓');
  });
});

describe('Finish always in the top bar', () => {
  it('a Finish button after ⋯ opens the Finish sheet; ⋯ has no Finish of its own', () => {
    const screen = read('screens/workout/WorkoutScreen.tsx');
    const top = screen.slice(screen.indexOf('{/* Top bar'), screen.indexOf('{tableMode || emptyTable ? ('));
    const finish = top.slice(top.indexOf('accessibilityLabel="Finish workout"'));
    expect(finish).toContain('setFinishOpen(true);');
    expect(top.indexOf('label="Workout menu"')).toBeLessThan(top.indexOf('accessibilityLabel="Finish workout"'));
    const base = { view: 'table' as const, paused: false, openEnded: false, ax: false, gymName: 'Main Gym', pastLog: true };
    expect(workoutMenu(base).map((m) => m.label)).not.toContain('Finish workout');
  });
});

describe('Empty workout: the same table', () => {
  it('Table view: the round strip’s one chip, the column header, `No exercises yet`, `＋ Add exercise`; Focus view keeps its own', () => {
    const table = read('screens/workout/WorkoutTable.tsx');
    const page = table.slice(table.indexOf('export function EmptyRoundPage'), table.indexOf('// Timer bar (§1.5), Chat'));
    expect(page).toContain('<RoundStrip');
    expect(page).toContain('<ColumnLabels');
    expect(page).toContain('No exercises yet');
    expect(page).toContain('label="＋ Add exercise"');
    expect(page).toContain('onWorkout={null}');
    const screen = read('screens/workout/WorkoutScreen.tsx');
    expect(screen).toContain("const emptyTable = mode === 'table' && view.phase === 'empty';");
    expect(screen).toContain('{emptyTable ? (\n            <EmptyRoundPage');
  });
});
