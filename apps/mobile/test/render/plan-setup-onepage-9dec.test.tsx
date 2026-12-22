import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PlanSetupScreen } from '../../src/screens/plan/PlanSetupScreen';
import type { AppServices } from '../../src/services/app-services';
import { setUpGym, type Harness } from '../harness';
import { flip, seePlan, step, stepperValue, tapStarting, toAnswers } from './plan-setup-actions';
import { expectHealthy, renderScreen, type Launched, type Rendered } from './render-screen';
import { harness } from './seed';

/**
 * (S2, plan-builder-onepage.md; the look: build-22dec `settings-look-21dec.html`) Every answer on one page, then
 * `See plan`: the built week and `Apply plan`. The draft follows the answers. "Let the coach draft this ›" stays at
 * the end of the page, never the top (Ben, 9 Dec).
 */

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.cleanup();
});

async function open(launched: Launched, params?: { editPlanId?: string; start?: 'week' | 'goal' }): Promise<Rendered> {
  const r = await renderScreen(h, launched, PlanSetupScreen, { name: 'PlanSetup', ...(params === undefined ? {} : { params }) }, (t) => t.includes('Check your lifts') || t.includes('New plan') || t.includes('Edit plan'));
  await toAnswers(r);
  return r;
}
const pause = (ms: number) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
/** `Apply plan`, waited for to the plan in use. */
async function applyPlan(r: Rendered, s: AppServices, was: string | null = null) {
  await r.press('Apply plan');
  for (let i = 0; i < 100; i += 1) {
    const plan = await s.plans.active();
    if (plan !== null && plan.planId !== was) return plan;
    await pause(20);
  }
  throw new Error(`not applied: ${r.text().slice(0, 300)}`);
}
const lastDraft = async (s: AppServices) => (await s.planBuilder.open())?.lastDraft ?? null;

async function applied(s: AppServices): Promise<string> {
  const session = await s.planBuilder.open();
  if (session === null) throw new Error('no builder');
  const built = await s.planBuilder.save(session, session.answers, null, h.ids());
  if (!built.ok) throw new Error(built.reason);
  const a = await s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
  if (!a.ok) throw new Error('not applied');
  return built.planId;
}

describe('Plan setup: the one page (new plan)', () => {
  it('every question is there; no step counter or top draft row; See plan builds it with AI off; Back returns to the answers', async () => {
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await open(launched);

    for (const q of ['Focus', 'Effort', 'Days a week', 'Set days', 'Usual workout', 'Plan length', 'What to expect', 'Warm-ups', 'Abs a week', 'Split', 'Supersets', 'Gym', 'Priorities', 'Other training', 'Exercise choices']) expect(r.text()).toContain(q);
    expect(r.text()).toMatch(/\d(–\d)? exercises/);
    expect(r.text()).not.toContain('Build plan');
    expect(r.text()).not.toContain('Apply plan');
    expect(r.text()).toContain('Ask coach · AI off');
    expect(r.text().indexOf('Exercise choices')).toBeLessThan(r.text().indexOf('Let the coach draft this'));

    // The defaults can be used as they are.
    await seePlan(r);
    const applyBtn = () => r.all((n) => n.props.accessibilityLabel === 'Apply plan')[0];
    expect(applyBtn()?.props.accessibilityState).toMatchObject({ disabled: false });

    await tapStarting(r, 'Back');
    await r.waitFor((t) => t.includes('Focus'), 'the answers again');
    await step(r, 'Days a week', 'increment');
    expect(r.text()).toContain('See plan, 5 days');
    await seePlan(r);
    expect(r.text()).toContain('5 days');
    expectHealthy(r);
    await r.unmount();
  });

  it('each control writes the answer it shows, and the draft follows without See plan', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const r = await open(launched);
    await pause(500);
    // Looking writes nothing.
    expect(await lastDraft(s)).toBeNull();

    await tapStarting(r, 'Focus, Strength');
    await tapStarting(r, 'Effort, Push');
    await tapStarting(r, 'Warm-ups, Short');
    await step(r, 'Usual workout', 'decrement');
    await step(r, 'Plan length', 'increment');
    await step(r, 'Abs a week', 'increment');
    await flip(r, 'Supersets', true);
    expect(stepperValue(r, 'Plan length')).toBe('8 weeks');
    const minutes = Number(/\d+/.exec(stepperValue(r, 'Usual workout'))?.[0]);
    const abs = Number(/\d+/.exec(stepperValue(r, 'Abs a week'))?.[0]);
    await pause(500);
    await act(async () => { await h.settle(s); });

    expect((await lastDraft(s))?.answers).toMatchObject({ focus: 'strength', effort: 'push', warmups: 'short', weeks: 8, supersets: true, minutes, abs });
    expectHealthy(r);
    await r.unmount();
  });

  it('a change made just before Close is still saved', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const r = await open(launched);
    await tapStarting(r, 'Focus, Fitness');
    await tapStarting(r, 'Close');
    await act(async () => { await h.settle(s); });
    expect((await lastDraft(s))?.answers.focus).toBe('fitness');
    await r.unmount();
  });

  it('Set days: too few days says how many to pick and waits', async () => {
    const launched = await h.launch();
    await setUpGym(h, launched.services);
    const r = await open(launched);
    await flip(r, 'Set days', true);
    await r.layout();
    const on = r.all((n) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].includes(String(n.props.accessibilityLabel)) && (n.props.accessibilityState as { selected?: boolean } | undefined)?.selected === true)[0];
    await tapStarting(r, String(on?.props.accessibilityLabel));
    const pick = r.all((n) => n.props.accessibilityLabel === 'Pick 4 days')[0];
    expect(pick?.props.accessibilityState).toMatchObject({ disabled: true });
    expectHealthy(r);
    await r.unmount();
  });

  it('going back to earlier answers applies those, not the ones in between', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const r = await open(launched);
    await seePlan(r); // 4 days
    for (const to of ['increment', 'decrement'] as const) {
      await tapStarting(r, 'Back');
      await r.waitFor((t) => t.includes('Focus'), 'the answers');
      await step(r, 'Days a week', to);
      await seePlan(r);
    }
    expect(r.text()).toContain('4 days');
    expect((await applyPlan(r, s)).days).toHaveLength(4);
    await r.unmount();
  });

  it('the plan in use opens on its week; Setup has the answers; Change plan opens on the answers', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const planId = await applied(s);
    const before = (await s.plans.overview())?.planVersion;

    const r = await open(launched, { editPlanId: planId });
    expect(r.text()).toContain('Your week');
    expect(r.text()).toContain('Apply to');
    await tapStarting(r, 'Setup');
    await r.waitFor((t) => t.includes('Focus'), 'the answers');
    await step(r, 'Abs a week', 'increment');
    await pause(500);
    // Nothing is written to the plan in use before Apply changes.
    expect((await s.plans.overview())?.planVersion).toBe(before);
    await seePlan(r);
    expect(r.text()).toMatch(/\d+ of \d+ accepted/);
    expect(r.all((n) => n.props.accessibilityLabel === 'Apply changes')[0]?.props.accessibilityState).toMatchObject({ disabled: false });
    await r.unmount();

    const g = await open(launched, { editPlanId: planId, start: 'goal' });
    expect(g.text()).toContain('Focus');
    expect(g.text()).toContain('See plan');
    await g.unmount();
  });

  it('Rest: Profile’s seven rests; a change saves there at once, the days follow, and an open workout keeps its rests', async () => {
    const launched = await h.launch();
    const s = launched.services;
    const gymId = await setUpGym(h, s);
    const started = await s.workout.start({ gymId, opId: 'start-1', checkIn: null });
    if (!started.ok) throw new Error('not started');
    const sessionId = started.aggregate.session.id;
    const pick = (await s.workout.pickerExercises(sessionId, 'Bench press'))[0];
    if (pick === undefined) throw new Error('no exercise');
    await s.workout.addExercise({ sessionId, exerciseId: pick.exercise.id, equipmentId: pick.equipment[0]?.id ?? null, opId: 'add-1' });
    const openRests = async () => (await s.workout.load(sessionId))?.aggregate.sets.map((x) => x.rest.seconds);
    const before = await openRests();
    expect(before?.length).toBeGreaterThan(0);

    const r = await open(launched);
    await seePlan(r);
    const draftDays = async () => {
      const d = await lastDraft(s);
      const plan = d === null ? null : await s.plans.get(d.planId);
      return JSON.stringify(plan?.versions.find((v) => v.n === d?.versionN)?.days);
    };
    const daysBefore = await draftDays();
    const week = r.text();
    await tapStarting(r, 'Back');
    await r.waitFor((t) => t.includes('Focus'), 'the answers');
    expect(r.text()).not.toContain('Back-off');
    await tapStarting(r, 'Rest, By set type');
    const labels = ['Main lift', 'Top set', 'Back-off', 'Compound', 'Isolation', 'Superset round', 'Warm-up'];
    expect(labels.map((l) => stepperValue(r, l))).toEqual(['3:00', '2:30', '3:00', '2:00', '1:30', '1:30', '1:00']);

    const saved = async (key: 'workingCompound' | 'workingMain') => (await s.training.snapshot())?.profile.restDefaultsS?.[key];
    for (let i = 1; i <= 6; i += 1) {
      await step(r, 'Compound', 'increment');
      await r.waitFor(() => stepperValue(r, 'Compound') === ['2:15', '2:30', '2:45', '3:00', '3:15', '3:30'][i - 1], 'the new rest');
    }
    expect(await saved('workingCompound')).toBe(210);
    await pause(700);
    await act(async () => { await h.settle(s); });
    // The saved draft was written again from the new rests, as one draft.
    expect(await draftDays()).not.toBe(daysBefore);
    await seePlan(r);
    expect(r.text()).not.toBe(week);
    expect(r.text()).not.toContain('Continue last draft');
    expect(await openRests()).toEqual(before);
    expect((await applyPlan(r, s)).days).toHaveLength(4);
    expectHealthy(r);
    await r.unmount();
  });

  it('Edit plan: a rest change shows as changes to the days; the plan is written only by Apply changes', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const planId = await applied(s);
    const version = (await s.plans.overview())?.planVersion;
    const r = await open(launched, { editPlanId: planId, start: 'week' });
    await tapStarting(r, 'Rest, By set type');
    for (const text of ['2:15', '2:30', '2:45', '3:00', '3:15', '3:30']) {
      await step(r, 'Compound', 'increment');
      await r.waitFor(() => stepperValue(r, 'Compound') === text, 'the new rest');
    }
    await pause(500);
    await seePlan(r);
    expect(r.text()).toMatch(/\d+ of \d+ accepted/);
    expect((await s.plans.overview())?.planVersion).toBe(version);
    await r.unmount();
  });

  it('a new plan with the same answers as an earlier one is a new plan', async () => {
    const launched = await h.launch();
    const s = launched.services;
    await setUpGym(h, s);
    const one = await open(launched);
    await seePlan(one);
    const plan = await applyPlan(one, s);
    const first = plan.planId;
    await one.unmount();
    const version = (await s.plans.overview())?.planVersion ?? 0;
    expect(await s.plans.end({ planId: first, expectedVersion: version, opId: h.ids() })).toMatchObject({ ok: true });

    const two = await open(launched);
    await seePlan(two);
    expect((await applyPlan(two, s, first)).planId).not.toBe(first);
    await two.unmount();
  });
});
