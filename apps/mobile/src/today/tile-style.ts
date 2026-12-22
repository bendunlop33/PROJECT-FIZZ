import { PLAN_DAY_HEX, type PlanDayColour, type PlanDayColourKey, type WeekTile, type WeekTileMark } from '@fizz/domain';

import type { ResolvedTheme } from '../theme';

/**
 * Today's week tiles, pure so they are tested without a renderer (Ben, 21 Dec mockup, app-look-21dec.html): seven equal
 * tiles 72 pt tall. A day trained is filled green (`status.done.subtle`) with a `✓` per workout; today is outlined
 * 1.5 pt in the primary text colour, done or not; every other day is plain, a planned one with its date in semibold and a
 * rest day's in regular. Small marks stay for what the fill can't say: a ring per other activity (dashed: planned) and a
 * 12 pt warning triangle for a missed plan day. Colour is never the only signal, and each tile's VoiceOver label says it all.
 */

export const TILE_LAYOUT = { height: 72, gap: 7, radius: 12, letterSize: 16, dateSize: 16, mark: 7, markGap: 3, todayBorder: 1.5, checkIcon: 12, missedIcon: 12 } as const;

/** Plan-day colours: Progress's shared palette (`PLAN_DAY_HEX`, checked for colour-blind separation), so Today and the calendar agree. */
const HUE_OF: Readonly<Record<PlanDayColourKey, PlanDayColour>> = { push: 'orange', pull: 'blue', legs: 'violet', upper: 'aqua', lower: 'crimson', full: 'amber', neutral: 'neutral' };
export const PLAN_DAY_COLOURS: Readonly<Record<PlanDayColourKey, { dark: string; light: string }>> = {
  push: PLAN_DAY_HEX[HUE_OF.push],
  pull: PLAN_DAY_HEX[HUE_OF.pull],
  legs: PLAN_DAY_HEX[HUE_OF.legs],
  upper: PLAN_DAY_HEX[HUE_OF.upper],
  lower: PLAN_DAY_HEX[HUE_OF.lower],
  full: PLAN_DAY_HEX[HUE_OF.full],
  neutral: PLAN_DAY_HEX[HUE_OF.neutral],
};

/** Activities (rings): the run tint Today's strip used. */
export const ACTIVITY_COLOUR = { dark: '#7FB2E5', light: '#1F5F99' } as const;

export interface TileStyle {
  backgroundColor: string;
  borderWidth: number;
  borderColor: string;
  dateColor: 'text.primary' | 'text.secondary';
  dateWeight: '400' | '600';
}

export function tileStyle(tile: Pick<WeekTile, 'state' | 'today' | 'past'>, theme: Pick<ResolvedTheme, 'colors'>): TileStyle {
  const strong = tile.today || tile.state !== 'plain';
  return {
    backgroundColor: tile.state === 'done' ? theme.colors['status.done.subtle'] : theme.colors['bg.surface'],
    borderWidth: tile.today ? TILE_LAYOUT.todayBorder : 0,
    borderColor: tile.today ? theme.colors['text.primary'] : 'transparent',
    dateColor: strong ? 'text.primary' : 'text.secondary',
    dateWeight: strong ? '600' : '400',
  };
}

/** What a tile draws under its date: `✓` a workout done, a ring an activity, a triangle a missed day. A planned day has none (the tile says it). */
export type TileMark = { kind: 'check' } | { kind: 'missed' } | { kind: 'activity'; planned: boolean };

export function tileMarks(marks: readonly WeekTileMark[]): TileMark[] {
  return marks.flatMap((m): TileMark[] => (m.shape === 'missed' ? [{ kind: 'missed' }] : m.shape === 'dot' ? [{ kind: 'check' }] : m.colour === 'activity' ? [{ kind: 'activity', planned: m.planned }] : []));
}

/** An activity's ring: solid once done, dashed while planned. */
export function activityRingStyle(planned: boolean, theme: Pick<ResolvedTheme, 'scheme'>): { backgroundColor: string; borderWidth: number; borderColor: string; borderStyle: 'solid' | 'dashed' } {
  return { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: ACTIVITY_COLOUR[theme.scheme], borderStyle: planned ? 'dashed' : 'solid' };
}

// ---------------------------------------------------------------------------
// A row's marker (Recent, a day's sheet): the session's colour, beside its name and status in words

export function markColour(mark: Pick<WeekTileMark, 'colour'>, theme: Pick<ResolvedTheme, 'scheme'>): string {
  return mark.colour === 'activity' ? ACTIVITY_COLOUR[theme.scheme] : PLAN_DAY_COLOURS[mark.colour][theme.scheme];
}

/** (Ben, 8 Nov) A missed plan day's mark: grey and dashed, so it reads apart from a planned ring without colour. */
export const MISSED_MARK_COLOUR = { dark: '#8E8E93', light: '#8E8E93' } as const;

/** A mark's drawing: a filled dot, a ring (1.5 pt) in its colour, or a grey dashed ring for a missed plan day. */
export function markStyle(mark: WeekTileMark, theme: Pick<ResolvedTheme, 'scheme'>): { backgroundColor: string; borderWidth: number; borderColor: string; borderStyle?: 'dashed' } {
  if (mark.shape === 'missed') return { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: MISSED_MARK_COLOUR[theme.scheme], borderStyle: 'dashed' };
  const c = markColour(mark, theme);
  return mark.shape === 'dot' ? { backgroundColor: c, borderWidth: 0, borderColor: c } : { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: c };
}
