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
const lift = (tone: 'up' | 'down' | 'flat', verdict: LiftCompare['verdict']): LiftCompare => ({ exerciseId: 'x', name: 'Pull-up', seriesId: 's', measure: 'weight', unit: 'kg', estimate: false, best: 10, change: { value: tone === 'up' ? 5 : -5, text: '', tone }, previousChange: null, verdict, stuck: false, points: null, previous: null });

describe('a lift line’s colour', () => {
  it('the one rule’s colour, never against the number beside it', () => {
    expect(liftTone(lift('down', 'down'))).toBe('status.danger');
    expect(liftTone(lift('down', 'up'))).toBe('text.primary');
    expect(liftTone(lift('up', 'up'))).toBe('status.done');
    expect(liftTone(lift('up', 'down'))).toBe('text.primary');
    expect(liftTone(lift('flat', 'flat'))).toBe('status.warning');
    expect(liftTone(lift('up', 'stuck'))).toBe('status.warning');
    expect(liftTone(lift('down', 'too_few'))).toBe('text.primary');
    expect(liftTone({ ...lift('up', 'stuck'), stuck: true, change: null })).toBe('status.warning');
    expect(liftTone({ ...lift('down', 'down'), change: null })).toBe('text.secondary');
  });
});
