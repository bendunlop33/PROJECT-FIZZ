import type { LiftCompare } from '@fizz/domain';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/ui', () => ({ AppText: () => null, Icon: () => null }));
vi.mock('../src/theme', () => ({ useTheme: () => ({}) }));
vi.mock('../src/device/haptics', () => ({ haptic: () => undefined }));
vi.mock('../src/reviews/ui/kit', () => ({ ShapesView: () => null }));
vi.mock('../src/progress/components', () => ({ useAx: () => false }));
vi.mock('react-native', () => ({ Pressable: () => null, View: () => null }));

const { liftTone } = await import('../src/progress/compare-ui');

/** (Build 789: a flat red line) The line's colour is the line's own way, not only its best against last time's. */
const lift = (tone: 'up' | 'down' | 'flat', falls: boolean): LiftCompare => ({ exerciseId: 'x', name: 'Pull-up', seriesId: 's', measure: 'weight', unit: 'kg', estimate: false, best: 10, change: { value: tone === 'up' ? 5 : -5, text: '', tone }, previousChange: null, falls, points: null, previous: null });

describe('a lift line’s colour', () => {
  it('red only for a line that falls; never a gain’s beside one', () => {
    expect(liftTone(lift('down', true))).toBe('status.danger');
    expect(liftTone(lift('down', false))).toBe('text.primary');
    expect(liftTone(lift('up', false))).toBe('status.done');
    expect(liftTone(lift('up', true))).toBe('text.primary');
    expect(liftTone(lift('flat', false))).toBe('status.warning');
    expect(liftTone({ ...lift('down', true), change: null })).toBe('text.secondary');
  });
});
