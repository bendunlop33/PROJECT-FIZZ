import { beforeEach, describe, expect, it, vi } from 'vitest';

let now = 1000;
vi.mock('../src/clock', () => ({ nowMs: () => now }));

describe('launch timing', () => {
  beforeEach(() => {
    vi.resetModules();
    now = 1000;
  });

  it('gives each step on its own, and only the first of each counts', async () => {
    const t = await import('../src/diagnostics/launch-timing');
    t.startLaunchTiming();
    expect(t.launchTimingLine()).toBeNull();
    now = 1400;
    t.markLaunch('app');
    now = 1700;
    t.markLaunch('data');
    now = 1950;
    t.markLaunch('today');
    now = 9000;
    t.markLaunch('today');
    expect(t.launchTimingLine()).toEqual({ total: '0.95 s', steps: 'App 0.40 s \u00b7 Data 0.30 s \u00b7 Today 0.25 s' });
  });
});
