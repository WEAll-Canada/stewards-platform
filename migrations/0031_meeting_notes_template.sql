-- Meeting notes template for each circle (Roadmap 4.4).
--
-- Rich text (cleaned before saving with src/lib/rich-text.ts) that will pre-fill every new set of
-- meeting notes for the circle (built in Phase 7). Empty means "use the standard template" from
-- src/lib/meeting-notes.ts. A plain new column: nothing is searched or joined on it, so no index.
ALTER TABLE circles ADD COLUMN meeting_notes_template_html TEXT NOT NULL DEFAULT '';
ALTER TABLE circles ADD COLUMN meeting_notes_template_updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE circles ADD COLUMN meeting_notes_template_updated_at TEXT;
