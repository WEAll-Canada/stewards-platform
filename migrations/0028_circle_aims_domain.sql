-- Aims & Domain for each circle (Roadmap 3.4; decisions Q3.1, Q3.2, Q3.5–Q3.7).
--
-- Every proposed change is one row. The circle page shows the newest 'approved' row; a newer
-- 'pending' row is a proposed change waiting for the parent circle's named roles (or an admin).
-- Only one change waits at a time: a new proposal marks the older pending one 'superseded'.
-- Text is rich text, cleaned before saving (src/lib/rich-text.ts).
CREATE TABLE IF NOT EXISTS circle_aims_domain (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  aims_html TEXT NOT NULL DEFAULT '',
  domain_html TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined', 'superseded')),
  proposed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  proposed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_circle_aims_domain_circle ON circle_aims_domain (circle_id, status);
CREATE INDEX IF NOT EXISTS idx_circle_aims_domain_status ON circle_aims_domain (status);
CREATE INDEX IF NOT EXISTS idx_circle_aims_domain_proposed_by ON circle_aims_domain (proposed_by);
CREATE INDEX IF NOT EXISTS idx_circle_aims_domain_reviewed_by ON circle_aims_domain (reviewed_by);
