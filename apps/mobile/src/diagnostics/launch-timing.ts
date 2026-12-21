import { nowMs } from '../clock';

/** This launch's steps, kept in memory for App status. `app`: JS running; `data`: training data open; `today`: first screen drawn. */
export type LaunchMark = 'app' | 'data' | 'today';

const marks = new Map<LaunchMark, number>();
let jsStart: number | null = null;

/** The first thing `index.ts` evaluates. */
export function startLaunchTiming(): void {
  jsStart ??= nowMs();
}

/** Only the first of each counts, so a relaunch inside the app never replaces the real one. */
export function markLaunch(mark: LaunchMark): void {
  if (jsStart !== null && !marks.has(mark)) marks.set(mark, nowMs());
}

/** Native start to our first line of JS, from React Native; null when it doesn't report one. */
function nativeMs(): number | null {
  const t = (globalThis as { performance?: { rnStartupTiming?: { startTime?: number | null; executeJavaScriptBundleEntryPointStart?: number | null } } }).performance?.rnStartupTiming;
  const from = t?.startTime ?? null;
  const to = t?.executeJavaScriptBundleEntryPointStart ?? null;
  return from === null || to === null || to < from ? null : to - from;
}

const secs = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

/** `App 0.42 s · Data 0.31 s · Today 0.28 s`, each step on its own; null before the first screen. */
export function launchTimingLine(): { total: string; steps: string } | null {
  const app = marks.get('app');
  const data = marks.get('data');
  const today = marks.get('today');
  if (jsStart === null || app === undefined || data === undefined || today === undefined) return null;
  const native = nativeMs();
  return {
    total: secs(today - jsStart + (native ?? 0)),
    steps: [...(native === null ? [] : [`iOS ${secs(native)}`]), `App ${secs(app - jsStart)}`, `Data ${secs(data - app)}`, `Today ${secs(today - data)}`].join(' · '),
  };
}
