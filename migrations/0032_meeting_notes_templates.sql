-- Meeting notes templates, several per circle (Roadmap 4.4; decisions Q4.8–Q4.10).
--
-- Every circle has a template for each meeting type: internal, external and loose (the Phase 5
-- event types). A row only exists once a circle changes one; until then the standard text in
-- src/lib/meeting-notes.ts is used. Circles can also add custom templates with their own name
-- (kind = 'custom'). Templates live with the circle's Commons resources and are shown on the
-- circle page. Phase 7 makes notes from them when a scheduled meeting starts.
-- body_html is rich text, cleaned before saving (src/lib/rich-text.ts). Removing a custom
-- template sets removed_at. (circles.meeting_notes_template_html from 0031 is no longer used;
-- anything saved there becomes the circle's internal meeting template below.)
CREATE TABLE IF NOT EXISTS meeting_notes_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('internal', 'external', 'loose', 'custom')),
  name TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  removed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_meeting_templates_circle ON meeting_notes_templates (circle_id, removed_at);
CREATE INDEX IF NOT EXISTS idx_meeting_templates_kind ON meeting_notes_templates (kind);
-- One row per standard type per circle (custom templates can be many).
CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_templates_standard
  ON meeting_notes_templates (circle_id, kind) WHERE kind <> 'custom';

INSERT OR IGNORE INTO meeting_notes_templates (circle_id, kind, body_html, updated_by, updated_at)
SELECT id, 'internal', meeting_notes_template_html, meeting_notes_template_updated_by,
       COALESCE(meeting_notes_template_updated_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
FROM circles WHERE TRIM(COALESCE(meeting_notes_template_html, '')) <> '';
