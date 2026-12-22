import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';
import { describe, expect, it, vi } from 'vitest';

import { DELOAD_CHIP_COPY, DELOAD_LOAD_SHARE, DELOAD_MAX_RPE } from '@fizz/domain';

import { TodayCard } from '../../src/screens/today/TodaySession';
import { DeloadChip } from '../../src/ui';
import { ThemeProvider } from '../../src/theme';
import type { TodayCardView } from '../../src/services/today-session';

/**
 * (Ben, 30 Nov) `Deload` chip on Today's card, the workout's top bar and the builder's header: shown only in the plan's
 * deload week (the flag is read, never recomputed); a tap opens the short Why.
 */

const noop = () => undefined;
const textOf = (n: TestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');

async function mount(node: React.ReactNode) {
  const root = createRoot({ textComponentTypes: ['Text', 'Animated.Text'] });
  await act(async () => {
    root.render(
      <ThemeProvider savedDirection={null} onChangeDirection={noop}>
        {node}
      </ThemeProvider>,
    );
    await Promise.resolve();
  });
  const chips = () => root.container.queryAll((n) => n.props.accessibilityLabel === 'Deload week. Why?' && n.props.accessibilityRole === 'button');
  return { root, chips };
}

describe('the Deload chip', () => {
  it('its Why states the share, one set fewer and the RPE from the domain constants', () => {
    expect(DELOAD_LOAD_SHARE).toBe(0.9);
    expect(DELOAD_CHIP_COPY.chip).toBe('Deload');
    expect(DELOAD_CHIP_COPY.why).toBe(`Loads about 10% lighter, one fewer working set, effort at RPE ${String(DELOAD_MAX_RPE)} or below.`);
    expect(DELOAD_CHIP_COPY.why).not.toMatch(/✓|✔/);
  });

  it('shows the word Deload; a tap opens the Why', async () => {
    const { Alert } = await import('react-native');
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(noop);
    const { root, chips } = await mount(<DeloadChip />);
    expect(chips()).toHaveLength(1);
    expect(textOf(chips()[0] as TestInstance)).toBe('Deload');
    await act(async () => {
      (((chips()[0] as TestInstance).props as { onPress: () => void }).onPress)();
      await Promise.resolve();
    });
    expect(alert).toHaveBeenCalledWith('Deload', DELOAD_CHIP_COPY.why);
    alert.mockRestore();
    root.unmount();
  });

  const card = (deload: boolean) => {
    const view = { title: 'Pull A', deload, coachChanges: 0, list: [], listTarget: 'Target kg', why: [], edited: null, clashLine: null, time: null, leftOut: 0, summary: '', rows: [], minutes: 45, exerciseCount: 5 } as unknown as TodayCardView;
    return <TodayCard view={view} label="Up next" open={false} why={false} moved={null} gymName="Main Gym" onGym={noop} onTitle={noop} onEdit={noop} onToggle={noop} onOffer={noop} onTimeNote={noop} onBackToPlan={noop} onWhy={noop} />;
  };

  it("Today's card shows it in a deload week only", async () => {
    const on = await mount(card(true));
    expect(on.chips()).toHaveLength(1);
    on.root.unmount();
    const off = await mount(card(false));
    expect(off.chips()).toHaveLength(0);
    off.root.unmount();
  });
});
