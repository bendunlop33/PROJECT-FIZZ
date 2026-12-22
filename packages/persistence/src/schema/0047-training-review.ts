/**
 * Schema version 47 (Ben, 21–22 Dec: one Training review; build-22dec.md S4). Frozen once released.
 *
 * - `reviews.kind` gains `training`: the Training review (weekly, end of block, Review now) that supersedes the weekly
 *   and block presentation. Their stored reviews stay as they are and stay readable. The after-workout review uses the
 *   existing `post_session` kind, so it needs no column. SQLite can't alter a CHECK, so the table is rebuilt with the
 *   same columns, rows and indexes, as migration 44 did for `coach_actions`.
 */
export const MIGRATION_0047 = `
CREATE TABLE reviews_v47 (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pre_session', 'session', 'post_session', 'weekly', 'block', 'training')),
  subject_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('current', 'superseded')),
  version INTEGER NOT NULL CHECK (version >= 1),
  updated_at_utc TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data))
) STRICT;
INSERT INTO reviews_v47 (id, owner_id, kind, subject_key, status, version, updated_at_utc, data)
  SELECT id, owner_id, kind, subject_key, status, version, updated_at_utc, data FROM reviews;
DROP TABLE reviews;
ALTER TABLE reviews_v47 RENAME TO reviews;
CREATE UNIQUE INDEX reviews_current ON reviews (owner_id, kind, subject_key) WHERE status = 'current';
CREATE INDEX reviews_owner_kind ON reviews (owner_id, kind, updated_at_utc);
`;
