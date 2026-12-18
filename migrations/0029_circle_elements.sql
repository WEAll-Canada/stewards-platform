-- Optional sociocratic elements of each circle (Roadmap Phase 4; decisions Q4.1, Q4.5, Q4.6).
--
-- One row per optional element a circle has added (Purpose, Policies, Review date, Welcome
-- statement…; the list lives in src/lib/circle-elements.ts). Standard elements (Aims, Domain,
-- Members & roles, events, Decision log, Resources…) are on every circle and have no row here.
-- Removing an element sets removed_at, so its text comes back if the circle adds it again.
-- body_html is rich text, cleaned before saving (src/lib/rich-text.ts). value_date is for
-- date elements (Review date). The Welcome statement's text stays in circles.welcome_note.
CREATE TABLE IF NOT EXISTS circle_elements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  element_key TEXT NOT NULL,
  body_html TEXT NOT NULL DEFAULT '',
  value_date TEXT,
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  removed_at TEXT,
  UNIQUE (circle_id, element_key)
);

CREATE INDEX IF NOT EXISTS idx_circle_elements_circle ON circle_elements (circle_id, removed_at);
CREATE INDEX IF NOT EXISTS idx_circle_elements_key ON circle_elements (element_key);
CREATE INDEX IF NOT EXISTS idx_circle_elements_updated_by ON circle_elements (updated_by);

-- Circles that already have a welcome note keep showing it: they start with the Welcome
-- statement element added.
INSERT OR IGNORE INTO circle_elements (circle_id, element_key)
SELECT id, 'welcome' FROM circles WHERE TRIM(COALESCE(welcome_note, '')) <> '';
