import { afterEach, describe, expect, it } from 'vitest';

import { LibraryScreen } from '../../src/screens/library/LibraryScreen';
import { createHarness, type Harness } from '../harness';
import { renderScreen } from './render-screen';
import { benWithHistory } from './seed';

/**
 * (Ben, 15 Dec: "once I tap off the Why sheet, it's gone") Library › Plan shows `Why this plan?` on a plan the coach
 * drafted (its headline/reasons persisted on `builder.coachDraft`, docs/design/ai-plan-builder-7dec.md addendum),
 * and reopens the same claim-checked reasons, grouped by section. A hand-built plan (no coachDraft) shows nothing.
 */

let h: Harness;
afterEach(async () => {
  await h.cleanup();
});

describe('Library › Plan: Why this plan? (persistent coach-draft rationale)', () => {
  it('shows the row and reopens the headline + grouped reasons after Apply, surviving relaunch', async () => {
    h = createHarness('2026-10-19T07:00:00.000Z');
    const ben = await benWithHistory(h);
    const session = await ben.s.planBuilder.open();
    if (session === null) throw new Error('no plan builder');
    const answers = { ...session.answers, sessions: 3 as const, split: 'ppl' as const, days: [0, 2, 4] };
    const coachDraft = {
      headline: 'Drafted by coach · built around your squat stall and Tue/Thu availability',
      reasons: [
        { section: 'split' as const, line: 'Push/Pull/Legs fits your three sessions a week and keeps the squat off back-to-back days while it is stalled.' },
        { section: 'mainLifts' as const, line: 'Bench press, back squat and deadlift stay as your main lifts; nothing here is pain-flagged at this gym.' },
      ],
    };
    const built = await ben.s.planBuilder.save(session, answers, null, h.ids(), coachDraft);
    if (!built.ok) throw new Error(built.reason);
    const applied = await ben.s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('plan not applied');

    const r = await renderScreen(h, ben.launched, LibraryScreen, { name: 'LibraryHome', params: { segment: 'plan' } }, (t) => t.includes('Why this plan?'));
    expect(r.text()).toContain('Why this plan?');
    await r.press('Why this plan?');
    const text = r.text();
    expect(text).toContain(coachDraft.headline);
    expect(text).toContain('Split');
    expect(text).toContain(coachDraft.reasons[0]?.line);
    expect(text).toContain('Main lifts');
    expect(text).toContain(coachDraft.reasons[1]?.line);
    await r.unmount();
  });

  it('shows no row on a hand-built plan (no coachDraft)', async () => {
    h = createHarness('2026-10-19T07:00:00.000Z');
    const ben = await benWithHistory(h);
    const session = await ben.s.planBuilder.open();
    if (session === null) throw new Error('no plan builder');
    const answers = { ...session.answers, sessions: 3 as const, split: 'ppl' as const, days: [0, 2, 4] };
    const built = await ben.s.planBuilder.save(session, answers, null, h.ids());
    if (!built.ok) throw new Error(built.reason);
    const applied = await ben.s.planBuilder.apply({ planId: built.planId, versionN: built.versionN, expectedVersion: built.version, opId: h.ids() });
    if (!applied.ok) throw new Error('plan not applied');

    const r = await renderScreen(h, ben.launched, LibraryScreen, { name: 'LibraryHome', params: { segment: 'plan' } }, (t) => t.includes('Edit plan'));
    expect(r.text()).not.toContain('Why this plan?');
    await r.unmount();
  });
});
