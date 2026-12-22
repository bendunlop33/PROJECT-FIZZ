/**
 * The migration list on its own (no runtime imports beyond the SQL), so the
 * release check (`scripts/check-migrations.ts`) can load it under plain Node.
 * `migrate()` lives in `migrations.ts`.
 */
import type { SqlExecutor } from './driver';
import { MIGRATION_0001 } from './schema/0001-initial';
import { MIGRATION_0002 } from './schema/0002-check-ins';
import { MIGRATION_0003 } from './schema/0003-imports';
import { MIGRATION_0004 } from './schema/0004-active-set';
import { MIGRATION_0005 } from './schema/0005-gym-switch';
import { MIGRATION_0006 } from './schema/0006-coach';
import { MIGRATION_0007 } from './schema/0007-pre-start-drafts';
import { upMigration0008 } from './schema/0008-deleted-workouts';
import { MIGRATION_0009 } from './schema/0009-progress';
import { MIGRATION_0010 } from './schema/0010-workout-gaps';
import { MIGRATION_0011 } from './schema/0011-coach-set-actions';
import { MIGRATION_0012 } from './schema/0012-today-fit';
import { MIGRATION_0013 } from './schema/0013-workout-drafts';
import { MIGRATION_0014 } from './schema/0014-coach-add-exercise';
import { MIGRATION_0015 } from './schema/0015-import-layouts';
import { MIGRATION_0016 } from './schema/0016-training-profiles';
import { MIGRATION_0017 } from './schema/0017-coach-rename-workout';
import { MIGRATION_0018 } from './schema/0018-coach-build-question';
import { MIGRATION_0019 } from './schema/0019-coach-edit-today';
import { MIGRATION_0020 } from './schema/0020-coach-plans';
import { MIGRATION_0021 } from './schema/0021-cardio';
import { MIGRATION_0022 } from './schema/0022-plan-end';
import { MIGRATION_0023 } from './schema/0023-custom-exercises';
import { MIGRATION_0024 } from './schema/0024-superset-rounds';
import { MIGRATION_0025 } from './schema/0025-plan-pause';
import { MIGRATION_0026 } from './schema/0026-coach-update-gym';
import { MIGRATION_0027 } from './schema/0027-coach-lift-targets';
import { MIGRATION_0028 } from './schema/0028-activities-week';
import { MIGRATION_0029 } from './schema/0029-gym-kit-kinds';
import { MIGRATION_0030 } from './schema/0030-plan-day-templates';
import { MIGRATION_0031 } from './schema/0031-rest-resume-on-undo';
import { MIGRATION_0032 } from './schema/0032-session-feel';
import { MIGRATION_0033 } from './schema/0033-builder-draft-from';
import { MIGRATION_0034 } from './schema/0034-session-deload';
import { MIGRATION_0035 } from './schema/0035-session-exercises-index';
import { MIGRATION_0036 } from './schema/0036-history-summaries';
import { MIGRATION_0037 } from './schema/0037-past-log-and-shift';
import { MIGRATION_0038 } from './schema/0038-apple-health';
import { MIGRATION_0039 } from './schema/0039-coach-builder-powers';
import { MIGRATION_0040 } from './schema/0040-coach-plan-swap';
import { MIGRATION_0041 } from './schema/0041-coach-warmup-prefs';
import { MIGRATION_0042 } from './schema/0042-coach-prefs-rebalance';
import { MIGRATION_0043 } from './schema/0043-coach-workout-fix';
import { MIGRATION_0044 } from './schema/0044-coach-plan-change';
import { MIGRATION_0045 } from './schema/0045-session-warmup-row';
import { MIGRATION_0046 } from './schema/0046-session-start-choice';
import { MIGRATION_0047 } from './schema/0047-training-review';

/**
 * A forward-only schema step. `up` runs inside the same exclusive transaction
 * that sets `PRAGMA user_version = version`, so a failed migration leaves the
 * database exactly as it was. Never edit a released migration; add a new one.
 */
export interface Migration {
  version: number;
  name: string;
  /** The SQL an `sqlMigration` runs (kept so the release checks can see an empty one). */
  sql?: string;
  up(tx: SqlExecutor): Promise<void>;
}

export function sqlMigration(version: number, name: string, sql: string): Migration {
  return { version, name, sql, up: (tx) => tx.exec(sql) };
}

/** The app's migrations, in order. The last one's `version` is the current schema version. */
export const MIGRATIONS: readonly Migration[] = [
  sqlMigration(1, 'initial', MIGRATION_0001),
  sqlMigration(2, 'check-ins', MIGRATION_0002),
  sqlMigration(3, 'imports', MIGRATION_0003),
  sqlMigration(4, 'active-set', MIGRATION_0004),
  sqlMigration(5, 'gym-switch', MIGRATION_0005),
  sqlMigration(6, 'coach', MIGRATION_0006),
  sqlMigration(7, 'pre-start-drafts', MIGRATION_0007),
  { version: 8, name: 'deleted-workouts', up: upMigration0008 },
  sqlMigration(9, 'progress', MIGRATION_0009),
  sqlMigration(10, 'workout-gaps', MIGRATION_0010),
  sqlMigration(11, 'coach-set-actions', MIGRATION_0011),
  sqlMigration(12, 'today-fit', MIGRATION_0012),
  sqlMigration(13, 'workout-drafts', MIGRATION_0013),
  sqlMigration(14, 'coach-add-exercise', MIGRATION_0014),
  sqlMigration(15, 'import-layouts', MIGRATION_0015),
  sqlMigration(16, 'training-profiles', MIGRATION_0016),
  sqlMigration(17, 'coach-rename-workout', MIGRATION_0017),
  sqlMigration(18, 'coach-build-question', MIGRATION_0018),
  sqlMigration(19, 'coach-edit-today', MIGRATION_0019),
  sqlMigration(20, 'coach-plans', MIGRATION_0020),
  sqlMigration(21, 'cardio', MIGRATION_0021),
  sqlMigration(22, 'plan-end', MIGRATION_0022),
  sqlMigration(23, 'custom-exercises', MIGRATION_0023),
  sqlMigration(24, 'superset-rounds', MIGRATION_0024),
  sqlMigration(25, 'plan-pause', MIGRATION_0025),
  sqlMigration(26, 'coach-update-gym', MIGRATION_0026),
  sqlMigration(27, 'coach-lift-targets', MIGRATION_0027),
  sqlMigration(28, 'activities-week', MIGRATION_0028),
  sqlMigration(29, 'gym-kit-kinds', MIGRATION_0029),
  sqlMigration(30, 'plan-day-templates', MIGRATION_0030),
  sqlMigration(31, 'rest-resume-on-undo', MIGRATION_0031),
  sqlMigration(32, 'session-feel', MIGRATION_0032),
  sqlMigration(33, 'builder-draft-from', MIGRATION_0033),
  sqlMigration(34, 'session-deload', MIGRATION_0034),
  sqlMigration(35, 'session-exercises-index', MIGRATION_0035),
  // (ADR 0032) Its backfill runs in the same transaction from the store (`MIGRATION_BACKFILLS` in `store.ts`).
  sqlMigration(36, 'history-summaries', MIGRATION_0036),
  sqlMigration(37, 'past-log-and-shift', MIGRATION_0037),
  sqlMigration(38, 'apple-health', MIGRATION_0038),
  // ADR 0039: the builder's powers in every chat (`propose_workout_edit`, `fill_setup` records).
  sqlMigration(39, 'coach-builder-powers', MIGRATION_0039),
  // (Ben, 30 Oct) A plan-wide swap of one exercise, as a proposal (`propose_plan_swap` records).
  sqlMigration(40, 'coach-plan-swap', MIGRATION_0040),
  // (Ben, 1 Nov) Warm-up preferences from the coach (`update_warmup_prefs` records).
  sqlMigration(41, 'coach-warmup-prefs', MIGRATION_0041),
  // (Ben, 2 Nov) Exercise preferences and Rebalance from the coach (`set_exercise_preference`, `propose_rebalance` records).
  sqlMigration(42, 'coach-prefs-rebalance', MIGRATION_0042),
  // (Ben, 2 Nov) Past workouts fixed from the coach (`fix_workout` records).
  sqlMigration(43, 'coach-workout-fix', MIGRATION_0043),
  // (Ben, 2 Nov) Plan-level changes and rest settings from the coach (`propose_plan_change`, `update_rest_settings` records).
  sqlMigration(44, 'coach-plan-change', MIGRATION_0044),
  // (Ben, 2 Nov) A warm-up cardio row Ben asked for keeps its mark in the workout and history (`session_exercises.warmup`).
  sqlMigration(45, 'session-warmup-row', MIGRATION_0045),
  // (Ben, 22 Dec) Effort, time and rests chosen on the Start sheet (`sessions.start_choice`).
  sqlMigration(46, 'session-start-choice', MIGRATION_0046),
  // (Ben, 21–22 Dec) The Training review's own kind (`reviews.kind` = `training`).
  sqlMigration(47, 'training-review', MIGRATION_0047),
];

/** A placeholder migration: reserved for another branch, so it must never reach a device or a backup. */
export const RESERVED_MIGRATION_PREFIX = 'reserved-';

/**
 * Migrations that must not ship (review coach-tools B1): a `reserved-` name or
 * empty SQL. `migrate()` only checks `user_version`, so a build that runs a
 * placeholder would mark the database past the real migration for good.
 * Empty when the list is releasable.
 */
export function releaseBlockers(migrations: readonly Migration[] = MIGRATIONS): { version: number; name: string; why: 'reserved' | 'empty' }[] {
  const out: { version: number; name: string; why: 'reserved' | 'empty' }[] = [];
  for (const m of migrations) {
    if (m.name.startsWith(RESERVED_MIGRATION_PREFIX)) out.push({ version: m.version, name: m.name, why: 'reserved' });
    else if (m.sql !== undefined && m.sql.trim() === '') out.push({ version: m.version, name: m.name, why: 'empty' });
  }
  return out;
}

/**
 * Versions whose SQL is empty: placeholders that must never reach Ben's
 * phone (a database migrated past one never runs the real migration). The
 * iOS build's check job fails while any exists (review gaps S5;
 * `packages/persistence/test/release-migrations.test.ts`). `releaseBlockers`
 * also catches `reserved-` names (review coach-tools B1).
 */
export function emptyMigrations(migrations: readonly Migration[] = MIGRATIONS): number[] {
  return migrations.filter((m) => m.sql !== undefined && m.sql.trim() === '').map((m) => m.version);
}

export function latestVersion(migrations: readonly Migration[] = MIGRATIONS): number {
  return migrations.at(-1)?.version ?? 0;
}

