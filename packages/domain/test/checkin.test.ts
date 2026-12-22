import { describe, expect, it } from 'vitest';

import {
  applyCheckInPatch,
  calculateNextTargets,
  checkInSaid,
  clearPainFlag,
  restorePainFlag,
  localDateOf,
  localMidnightUtcMs,
  localWeekBounds,
  newCheckIn,
  newPainFlag,
  painMentionedNotFlagged,
  painStatusFor,
  reasonsText,
  toIso,
  toMs,
  weekdayOf,
} from '../src/index';
import { at, barbell, doubleProgression, id, kg, ms, OWNER, T0_MS } from './fixtures';

describe('check-in records', () => {
  const made = newCheckIn({ id: id(7), ownerId: OWNER, opId: 'op-1', score: 3, reasons: ['poor_sleep', 'tired'], note: '  Baby was up at 3 ', at: at(0), localDate: '2026-10-08' });

  it('stores what Ben said, in chip order, with the scale it was given against', () => {
    expect(made).toMatchObject({ score: 3, reasons: ['tired', 'poor_sleep'], note: 'Baby was up at 3', scale: { version: 1, low: 'rough', high: 'great' }, version: 1, outcome: 'not_started' });
    expect(reasonsText(made.reasons)).toBe('Tired · Poor sleep');
  });

  it('(Ben, 22 Dec) a report has no score, and Summary says a past score or the report in its own words', () => {
    const report = newCheckIn({ id: id(8), ownerId: OWNER, opId: 'op-r', score: null, reasons: ['pain', 'ill'], at: at(0), localDate: '2026-12-22' });
    expect(report.score).toBeNull();
    expect(checkInSaid(report)).toBe('Ill today · Pain');
    expect(checkInSaid({ ...report, reasons: [] })).toBeNull();
    expect(checkInSaid(made)).toBe('How you said you felt: 3 of 5');
  });

  it('versions every change with history; a retried opId is a duplicate', () => {
    const r = applyCheckInPatch(made, { score: 2, reasons: ['tired', 'pain'], note: null }, 'op-2', at(5));
    if (r.kind !== 'updated') throw new Error(r.kind);
    expect(r.checkIn).toMatchObject({ score: 2, reasons: ['tired', 'pain'], version: 2, appliedOps: ['op-2'] });
    expect(r.checkIn.note).toBeUndefined();
    expect(r.checkIn.history.map((h) => [h.field, h.from, h.to])).toEqual([
      ['score', 3, 2],
      ['reasons', ['tired', 'poor_sleep'], ['tired', 'pain']],
      ['note', 'Baby was up at 3', null],
    ]);
    expect(applyCheckInPatch(r.checkIn, { score: 1 }, 'op-2', at(6))).toEqual({ kind: 'duplicate' });
    expect(applyCheckInPatch(made, { score: 1 }, 'op-1', at(6))).toEqual({ kind: 'duplicate' });
    expect(applyCheckInPatch(made, { score: 3 }, 'op-3', at(6))).toEqual({ kind: 'unchanged' });
  });

  it('flags "pain mentioned, nothing flagged" (CI8) until a movement is flagged', () => {
    const r = applyCheckInPatch(made, { reasons: ['pain'] }, 'op-2', at(5));
    if (r.kind !== 'updated') throw new Error(r.kind);
    expect(painMentionedNotFlagged(r.checkIn)).toBe(true);
    const flagged = applyCheckInPatch(r.checkIn, { painFlagIds: [id(40)] }, 'op-3', at(6));
    if (flagged.kind !== 'updated') throw new Error(flagged.kind);
    expect(painMentionedNotFlagged(flagged.checkIn)).toBe(false);
  });
});

describe('pain flags (rule 9)', () => {
  const flag = newPainFlag({ id: id(40), ownerId: OWNER, opId: 'p1', exerciseId: id(200), exerciseName: 'Bench press', area: 'shoulder', source: 'check_in', checkInId: id(7), at: at(0) });

  it('an active flag halts progression for that movement only; clearing it lifts the halt', () => {
    expect(painStatusFor([flag], id(200))).toEqual({ active: true, reportedAtUtc: at(0).utc });
    expect(painStatusFor([flag], id(201))).toEqual({ active: false, reportedAtUtc: null });
    const cleared = clearPainFlag(flag, at(10));
    expect(cleared).toMatchObject({ status: 'cleared', version: 2 });
    expect(painStatusFor([cleared], id(200)).active).toBe(false);
    // Undo of a clear is a new version, active again (review S4).
    const restored = restorePainFlag(cleared, at(20));
    expect(restored).toMatchObject({ status: 'active', clearedAtUtc: null, version: 3, updatedAtUtc: at(20).utc });
    expect(painStatusFor([restored], id(200)).active).toBe(true);
    expect(restorePainFlag(flag, at(30))).toBe(flag);

    const bar = barbell();
    const history = [{ sessionId: id(60), performedAtUtc: at(-86400).utc, equipmentId: bar.id, gymId: null, imported: false, sets: [1, 2, 3].map(() => ({ setType: 'working' as const, side: null, load: kg(100), reps: 8, rpe: null, rir: null })) }];
    const rule = doubleProgression({ repRange: { min: 6, max: 8 }, workingSets: 3 });
    const input = { exerciseName: 'Bench press', measurement: 'reps' as const, history, rule, equipment: bar, unit: 'kg' as const, convention: 'total' as const };
    expect(calculateNextTargets({ ...input, pain: painStatusFor([], id(200)) }).decision).toBe('increase_load');
    expect(calculateNextTargets({ ...input, pain: painStatusFor([flag], id(200)) }).decision).toBe('halted_pain');
  });
});

describe('calendar (weeks run Monday–Sunday)', () => {
  it('local dates, weekdays and week bounds follow the zone, across DST', () => {
    // T0 = 2026-10-08T06:00Z = Thu 8 Oct 19:00 in Auckland (NZDT, +13).
    expect(localDateOf(T0_MS, 'Pacific/Auckland')).toBe('2026-10-08');
    expect(weekdayOf(T0_MS, 'Pacific/Auckland')).toBe('thu');
    expect(localDateOf(ms(6 * 3600), 'Pacific/Auckland')).toBe('2026-10-09');
    const w = localWeekBounds(T0_MS, 'Pacific/Auckland');
    expect(w.mondayLocalDate).toBe('2026-10-05');
    expect(toIso(w.startMs)).toBe('2026-10-04T11:00:00.000Z');
    expect(w.endMs - w.startMs).toBe(7 * 86_400_000);
    // London: BST ends on 25 Oct 2026, so that week is an hour longer.
    const london = localWeekBounds(toMs('2026-10-21T12:00:00.000Z'), 'Europe/London');
    expect(toIso(london.startMs)).toBe('2026-10-18T23:00:00.000Z');
    expect(toIso(london.endMs)).toBe('2026-10-26T00:00:00.000Z');
    expect(toIso(localMidnightUtcMs('2026-03-29', 'Europe/London'))).toBe('2026-03-29T00:00:00.000Z');
  });
});
