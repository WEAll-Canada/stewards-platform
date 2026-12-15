-- Commons: per-circle resource repository (hosted documents + links elsewhere),
-- with an approval queue and built-in resources created for every circle.
--
-- status:
--   pending  = waiting for a circle lead/admin to approve
--   approved = visible to the circle
--   declined = declined by a lead/admin (kept for the record)
--   merged   = an approved suggested update that was folded into update_of_id
-- core_key: set on built-in resources (can be renamed, never deleted).

CREATE TABLE commons_resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'document' CHECK (kind IN ('document', 'link')),
  url TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  core_key TEXT,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'declined', 'merged')),
  update_of_id INTEGER REFERENCES commons_resources (id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'member' CHECK (source IN ('member', 'meeting_notes', 'system')),
  created_by INTEGER REFERENCES users (id),
  reviewed_by INTEGER REFERENCES users (id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_commons_resources_circle_status ON commons_resources (circle_id, status);
CREATE INDEX idx_commons_resources_update_of ON commons_resources (update_of_id);
CREATE INDEX idx_commons_resources_created_by ON commons_resources (created_by);
CREATE UNIQUE INDEX idx_commons_resources_core ON commons_resources (circle_id, core_key)
  WHERE core_key IS NOT NULL;

-- Built-in resources for circles that already exist (new circles get them on first visit).
INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'ToR & Decision Log', 'document', 'tor_decisions', 'system',
       'Terms of reference for this circle, and a running log of decisions.'
FROM circles;

INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Glossary & Contacts', 'document', 'glossary_contacts', 'system',
       'Shared terms, and the people and organizations this circle works with.'
FROM circles;

INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Meeting Notes', 'document', 'meeting_notes', 'system',
       'Notes from circle meetings, newest first.'
FROM circles;

INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Outputs Archive', 'document', 'outputs_archive', 'system',
       'Finished work this circle has produced.'
FROM circles;
