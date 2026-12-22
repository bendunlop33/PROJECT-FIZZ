import { deriveId, lighterWeekOffer, LIGHTER_WEEK_OFFER, localDateOf, toIso, toMs } from '@fizz/domain';
import type { Store } from '@fizz/persistence';
import type { ActionRecord, SessionAggregate, UserProfile, ZonedTimestamp } from '@fizz/schemas';

import type { PlanChangeService } from './plan-change-service';

const DAY_MS = 86_400_000;

export interface LighterWeekServiceDeps {
  store: () => Pick<Store, 'repos'>;
  profile: () => Promise<UserProfile | null>;
  now: () => ZonedTimestamp;
  planChange: Pick<PlanChangeService, 'prepare' | 'card'>;
  /** The Monday of the plan's next deload week (null: none ahead). */
  nextDeload: () => Promise<string | null>;
}

const opOf = (sessionId: string): string => `lighter-week:${sessionId}`;
const dateOf = (a: Pick<SessionAggregate, 'session'>): string => a.session.localDate ?? localDateOf(toMs(a.session.startedAt.utc), a.session.startedAt.tz);

/**
 * (Ben, 22 Dec; effort-today.md ET11) Summary's one `Lighter week?` after three Easier workouts in a row: the existing
 * lighter-week proposal (Apply, Undo, stale refused), saved once per workout. Its record is also what remembers that it
 * was shown, so there is nothing more for 28 days. Local only; no plan, or a plan that can't take one: no offer.
 */
export function createLighterWeekService(deps: LighterWeekServiceDeps) {
  const coach = () => deps.store().repos.coach;
  return {
    async offer(sessionId: string): Promise<ActionRecord | null> {
      const p = await deps.profile();
      if (p === null) return null;
      const actionId = deriveId(opOf(sessionId));
      const shown = await coach().getAction(actionId);
      const nowMs = toMs(deps.now().utc);
      const recent = await deps.store().repos.sessions.listFinishedBetween(p.id, toIso(nowMs - (LIGHTER_WEEK_OFFER.quietDays + LIGHTER_WEEK_OFFER.withinDays) * DAY_MS), toIso(nowMs + DAY_MS));
      const newest = recent.at(-1);
      if (shown !== null) {
        // Later, on an old Summary: only what became of it, never a new ask.
        return newest?.session.id === sessionId || (await deps.planChange.card(actionId)).kind !== 'open' ? shown : null;
      }
      const last = newest?.session.id === sessionId ? newest : null;
      if (last === null || last.session.startChoice?.effort !== 'easier') return null;
      let lastOfferedDate: string | null = null;
      for (const w of [...recent].reverse()) {
        if ((await coach().getAction(deriveId(opOf(w.session.id)))) === null) continue;
        lastOfferedDate = dateOf(w);
        break;
      }
      const due = lighterWeekOffer({
        workouts: recent.map((w) => ({ date: dateOf(w), startedAtUtc: w.session.startedAt.utc, effort: w.session.startChoice?.effort ?? 'as_planned', deload: w.session.deload !== undefined })),
        nextDeloadDate: await deps.nextDeload(),
        lastOfferedDate,
      });
      if (!due) return null;
      const r = await deps.planChange.prepare({ kind: 'lighter_week', week: 'next' });
      if (r.kind !== 'ok') return null;
      const action: ActionRecord = { actionId, turnId: null, opId: opOf(sessionId), status: 'proposed', author: 'checks', detail: r.detail, failure: null, reason: '3 Easier workouts in a row', evidenceRefs: [], guardNotes: [], entityVersions: [], undoneBy: null, createdAt: deps.now() };
      const saved = await coach().commit(p.id, { kind: 'record', action });
      return saved.status === 'conflict' ? null : saved.action;
    },
  };
}
