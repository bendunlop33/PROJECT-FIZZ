import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';
import { describe, expect, it } from 'vitest';

import { BlockHighlightLine } from '../../src/screens/today/TodaySession';
import { HighlightChip } from '../../src/ui';
import { ThemeProvider } from '../../src/theme';

/**
 * (Dec, items 2/3) The shared coloured/iconed chip for Library's and Today's highlight rows, and Today's condensed
 * `BlockHighlightLine` built on it: up green, stalled amber, nothing when there's nothing to say (invent-nothing rule).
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
  return { root };
}

describe('HighlightChip', () => {
  it('renders its label with an icon, tinted by tone', async () => {
    const { root } = await mount(<HighlightChip tone="up" label="5 up" />);
    const texts = root.container.queryAll((n) => n.type === 'Text');
    const joined = texts.map((t) => textOf(t)).join('');
    expect(joined).toContain('5 up');
    expect(joined).toContain('↑');
    root.unmount();
  });

  it('a stalled chip uses the amber tone, a low/muscle chip the red tone', async () => {
    const stalled = await mount(<HighlightChip tone="stalled" label="1 stalled" />);
    expect(textOf(stalled.root.container.queryAll((n) => n.type === 'Text')[0] as TestInstance)).toBe('→');
    stalled.root.unmount();
    const low = await mount(<HighlightChip tone="low" label="Biceps low" />);
    expect(textOf(low.root.container.queryAll((n) => n.type === 'Text')[0] as TestInstance)).toBe('↓');
    low.root.unmount();
  });
});

describe("Today's condensed block highlight line", () => {
  it('shows nothing up and nothing stalled: no chips', async () => {
    const { root } = await mount(<BlockHighlightLine parts={null} onPress={noop} />);
    expect(root.container.queryAll((n) => n.props.accessibilityRole === 'button')).toHaveLength(0);
    root.unmount();
  });

  it('one lift up and one stalled: both chips, opening the same place as Library', async () => {
    const { root } = await mount(<BlockHighlightLine parts={{ up: 1, stalled: 1 }} onPress={noop} />);
    const row = root.container.queryAll((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '1 up · 1 stalled');
    expect(row).toHaveLength(1);
    const texts = root.container.queryAll((n) => n.type === 'Text').map((t) => textOf(t)).join(' ');
    expect(texts).toContain('1 up');
    expect(texts).toContain('1 stalled');
    root.unmount();
  });

  it('stalled only: just the stalled chip', async () => {
    const { root } = await mount(<BlockHighlightLine parts={{ up: 0, stalled: 2 }} onPress={noop} />);
    const texts = root.container.queryAll((n) => n.type === 'Text').map((t) => textOf(t)).join(' ');
    expect(texts).toContain('2 stalled');
    expect(texts).not.toContain('up');
    root.unmount();
  });
});
