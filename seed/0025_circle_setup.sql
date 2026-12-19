-- Roadmap Phase 4b sample data (Q4.8–Q4.10): Knowledge Building has changed its internal
-- meeting template and added a custom "Commons review session" template. Every other template
-- uses the standard text.
INSERT OR IGNORE INTO meeting_notes_templates (circle_id, kind, name, body_html, created_by, updated_by, updated_at)
VALUES
  (2, 'internal', '',
   '<h3>Check-in</h3><p>One word or sentence each.</p><h3>Agenda</h3><p></p><h3>Decisions</h3><p></p><h3>Next steps</h3><ul><li>Who does what by when</li></ul><h3>Check-out</h3><p></p>',
   1, 1, '2026-12-10T17:00:00Z');
INSERT INTO meeting_notes_templates (circle_id, kind, name, body_html, created_by, updated_by, updated_at)
SELECT 2, 'custom', 'Commons review session',
   '<h3>New resources since last time</h3><ul><li></li></ul><h3>Anything to move, merge or archive</h3><p></p><h3>Tags to tidy up</h3><p></p>',
   1, 1, '2026-12-12T17:00:00Z'
WHERE NOT EXISTS (SELECT 1 FROM meeting_notes_templates WHERE circle_id = 2 AND kind = 'custom' AND name = 'Commons review session');
