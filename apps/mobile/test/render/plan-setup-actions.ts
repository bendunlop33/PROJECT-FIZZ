import { act } from 'react';

import type { Rendered } from './render-screen';

/** Shared taps for Plan setup's one page (build-22dec settings look). */
export async function tapStarting(r: Rendered, label: string): Promise<void> {
  const n = r.all((x) => typeof x.props.onPress === 'function' && typeof x.props.accessibilityLabel === 'string' && x.props.accessibilityLabel.startsWith(label))[0];
  if (n === undefined) throw new Error(`nothing to tap labelled ${label}`);
  await act(async () => {
    await (n.props.onPress as (e: unknown) => unknown)({ nativeEvent: {} });
  });
}

const stepper = (r: Rendered, label: string) => {
  const n = r.all((x) => x.props.accessibilityRole === 'adjustable' && x.props.accessibilityLabel === label)[0];
  if (n === undefined) throw new Error(`no stepper ${label}`);
  return n;
};

export const stepperValue = (r: Rendered, label: string): string => (stepper(r, label).props.accessibilityValue as { text: string }).text;

/** One − or + on a stepper row, as VoiceOver does it. */
export async function step(r: Rendered, label: string, to: 'increment' | 'decrement'): Promise<void> {
  await act(async () => {
    await (stepper(r, label).props.onAccessibilityAction as (e: unknown) => unknown)({ nativeEvent: { actionName: to } });
  });
}

export async function flip(r: Rendered, label: string, on: boolean): Promise<void> {
  const n = r.all((x) => x.type === 'Switch' && x.props.accessibilityLabel === label)[0];
  if (n === undefined) throw new Error(`no switch ${label}`);
  await act(async () => {
    await (n.props.onValueChange as (v: boolean) => unknown)(on);
  });
}

/** Past `Check your lifts` when it shows, on to the answers. */
export async function toAnswers(r: Rendered): Promise<void> {
  await r.layout();
  if (r.text().includes('Check your lifts')) {
    await r.press('Continue');
    await r.waitFor((t) => t.includes('New plan'), 'the answers');
    await r.layout();
  }
}

/** `See plan, N days` → the built week. */
export async function seePlan(r: Rendered): Promise<void> {
  await tapStarting(r, 'See plan');
  await r.waitFor((t) => t.includes('Your week'), 'the week');
  await r.layout();
}
