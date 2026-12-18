-- Roadmap Phase 4 sample data: optional circle elements.
-- Every circle with a welcome note has the Welcome statement added. Central Circle also has
-- Purpose, Policies and a Review date that has passed; Knowledge Building has Current
-- priorities, Key responsibilities and Forum (shown as "Coming soon").
INSERT OR IGNORE INTO circle_elements (circle_id, element_key)
SELECT id, 'welcome' FROM circles WHERE TRIM(COALESCE(welcome_note, '')) <> '';

INSERT OR IGNORE INTO circle_elements (circle_id, element_key, body_html, value_date, updated_by, updated_at)
VALUES
  (1, 'purpose',
   '<p>WEAll Canada''s circles each hold part of the work. Someone needs to keep them connected, settle questions that cross circles, and hold the alliance''s overall direction.</p>',
   NULL, 1, '2026-11-02T15:00:00Z'),
  (1, 'policies',
   '<ul><li>Alliance-wide decisions are made by consent at Central Circle meetings.</li><li>Every circle sends its Leader and Delegate.</li><li>Notes are shared with all stewards within a week.</li></ul>',
   NULL, 1, '2026-11-02T15:00:00Z'),
  (1, 'review_date', '', '2026-12-01', 1, '2026-11-02T15:00:00Z'),
  (2, 'priorities',
   '<ol><li>Organize the Knowledge Commons into folders.</li><li>Agree on standard documents for every circle.</li></ol>',
   NULL, 1, '2026-12-01T18:00:00Z'),
  (2, 'responsibilities',
   '<p>Reviewing resources shared to the Commons, and keeping its structure easy to use.</p>',
   NULL, 1, '2026-12-01T18:00:00Z'),
  (2, 'forum', '', NULL, 1, '2026-12-01T18:00:00Z');
