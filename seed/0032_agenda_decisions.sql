-- Roadmap Phase 8a sample data: Knowledge Building's (circle 2) Agenda and Decision log.
--   Agenda items 1–4: one in each priority box. 5: a suggestion from Alex (3, a plain member)
--   waiting for approval. 6: an item that was decided (decision 102 points back to it).
--   Decision 101: decided in meeting notes 1, revisit in 6 months.
--   Decision 102: settled agenda item 6, between meetings, revisit in 1 year.
--   Decision 103: an older decision whose revisit date has passed: it goes back on the Agenda
--   (and Noah, Rina and the other named roles get a notice) the first time a page loads.
INSERT OR IGNORE INTO circle_decisions
  (id, circle_id, title, detail, decided_at, created_by, created_at, revisit, revisit_on, meeting_note_id, agenda_item_id) VALUES
  (101, 2, 'Glossary clean-up goes ahead in January',
   'Noah leads it; everyone flags unclear terms in the Glossary document first.',
   date('now', '-8 days') || 'T12:00:00Z', 103, date('now', '-8 days') || 'T12:00:00Z',
   '6m', date('now', '-8 days', '+6 months'), 1, NULL),
  (102, 2, 'Reading list includes at least one Indigenous economics source',
   'Agreed by email after the check-in.',
   date('now', '-5 days') || 'T12:00:00Z', 103, date('now', '-5 days') || 'T12:00:00Z',
   '1y', date('now', '-5 days', '+12 months'), NULL, NULL),
  (103, 2, 'Monthly knowledge share on the first Thursday',
   'A 30-minute open session where anyone presents something they learned.',
   date('now', '-13 months') || 'T12:00:00Z', 103, date('now', '-13 months') || 'T12:00:00Z',
   '1y', date('now', '-1 months'), NULL, NULL);

INSERT OR IGNORE INTO agenda_items
  (id, circle_id, title, details, important, urgent, status, source, meeting_note_id, decision_id,
   submitted_by, reviewed_by, reviewed_at, created_at, updated_at) VALUES
  (1, 2, 'Funding application for the knowledge hub', 'Deadline is at the end of the month.', 1, 1, 'open', 'manual', NULL, NULL,
   103, 103, date('now', '-6 days') || 'T15:00:00Z', date('now', '-6 days') || 'T15:00:00Z', date('now', '-6 days') || 'T15:00:00Z'),
  (2, 2, 'Plan the spring learning series', 'Themes, speakers and dates.', 1, 0, 'open', 'notes', 1, NULL,
   102, 103, date('now', '-8 days') || 'T15:00:00Z', date('now', '-8 days') || 'T15:00:00Z', date('now', '-8 days') || 'T15:00:00Z'),
  (3, 2, 'Reply to the university partnership email', '', 0, 1, 'open', 'manual', NULL, NULL,
   104, 104, date('now', '-3 days') || 'T15:00:00Z', date('now', '-3 days') || 'T15:00:00Z', date('now', '-3 days') || 'T15:00:00Z'),
  (4, 2, 'Rename the shared drive folders', 'Make them match the Commons folders.', 0, 0, 'open', 'manual', NULL, NULL,
   105, 105, date('now', '-2 days') || 'T15:00:00Z', date('now', '-2 days') || 'T15:00:00Z', date('now', '-2 days') || 'T15:00:00Z'),
  (5, 2, 'Start a podcast list in the Commons', 'I can collect the first ten.', 1, 0, 'suggested', 'manual', NULL, NULL,
   3, NULL, NULL, date('now', '-1 days') || 'T15:00:00Z', date('now', '-1 days') || 'T15:00:00Z'),
  (6, 2, 'Reading list for the new year', '', 1, 0, 'decided', 'notes', 1, 102,
   102, 103, date('now', '-8 days') || 'T15:00:00Z', date('now', '-8 days') || 'T15:00:00Z', date('now', '-5 days') || 'T12:00:00Z');

-- Link decision 102 and agenda item 6 both ways (after both exist).
UPDATE circle_decisions SET agenda_item_id = 6 WHERE id = 102 AND agenda_item_id IS NULL;

-- The Dashboard's "What's new" shows the 15 newest items. These recent decisions would push the
-- sample welcome post (March 2026) off it, so date the welcome post to a few weeks before the preview.
UPDATE network_updates
SET published_at = strftime('%Y-%m-%dT12:00:00Z', 'now', '-21 days'),
    created_at = strftime('%Y-%m-%dT12:00:00Z', 'now', '-21 days')
WHERE id = 1 AND title = 'Welcome to the Stewards dashboard feed';
