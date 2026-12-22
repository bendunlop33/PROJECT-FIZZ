/**
 * Schema version 46 (Ben, 22 Dec: Easier / As planned / Harder on the Start sheet; effort-today.md ET1–ET11). Frozen
 * once released.
 *
 * - `sessions.start_choice`: `SessionStartChoice` JSON (effort, minutes, his own rests, and with Easier or Harder the
 *   exercises as planned), written once at Start. NULL = as planned (every workout before this migration). Your data:
 *   it travels in backups with the session row. Next targets, stall checks and reviews read it.
 */
export const MIGRATION_0046 = `
ALTER TABLE sessions ADD COLUMN start_choice TEXT CHECK (start_choice IS NULL OR json_valid(start_choice));
`;
