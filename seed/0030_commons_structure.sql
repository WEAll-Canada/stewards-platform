-- Commons structure sample data (Roadmap Phase 6). Circles and their built-in resources are seeded
-- after migrations run, so repeat migration 0037's conversion here, then add sample folders,
-- privacy levels and a pinned item. Safe to run on every start.

UPDATE commons_resources
SET title = 'ToR', summary = 'Terms of reference for this circle.'
WHERE core_key = 'tor_decisions' AND title = 'ToR & Decision Log';

INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Decision Log', 'document', 'decision_log', 'system', 'Decisions this circle has made, newest first.'
FROM circles;
INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Agenda', 'document', 'agenda', 'system', 'Topics waiting for the next meetings.'
FROM circles;

INSERT INTO commons_resources
  (circle_id, title, kind, summary, body, tags, status, source, parent_id, created_at, updated_at)
SELECT m.circle_id, 'Earlier meeting notes', 'document',
       'Meeting notes written before the Meeting notes folder existed.',
       m.body, m.tags, 'approved', 'system', m.id, m.created_at, m.updated_at
FROM commons_resources m
WHERE m.core_key = 'meeting_notes' AND TRIM(m.body) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM commons_resources x WHERE x.parent_id = m.id AND x.title = 'Earlier meeting notes'
  );
UPDATE commons_resources
SET is_folder = 1, body = '', tags = '',
    summary = 'Notes from each meeting, and the templates they start from.'
WHERE core_key = 'meeting_notes';

-- Central Circle: a "Reading & references" folder with a "Podcasts" folder inside it.
INSERT OR IGNORE INTO commons_resources
  (id, circle_id, title, kind, url, summary, body, tags, status, source, created_by, is_folder, parent_id, visibility, created_at, updated_at)
VALUES
  (1201, 1, 'Reading & references', 'document', '', 'Books, articles and podcasts stewards recommend.', '', '',
   'approved', 'member', 1, 1, NULL, 'circle', '2026-11-05T15:00:00Z', '2026-11-05T15:00:00Z'),
  (1202, 1, 'Podcasts', 'document', '', 'Episodes worth a listen.', '', '',
   'approved', 'member', 1, 1, 1201, 'circle', '2026-11-06T15:00:00Z', '2026-11-06T15:00:00Z'),
  (1203, 1, 'Wellbeing economy podcast episode', 'link', 'https://open.spotify.com/episode/example-wellbeing-economy',
   'An interview on building economies that serve people and the planet.', '', 'Wellbeing economy|Podcast',
   'approved', 'member', 3, 0, 1202, 'stewards', '2026-11-20T15:00:00Z', '2026-11-20T15:00:00Z'),
  (1204, 1, 'Doughnut Economics (book)', 'link', 'https://openlibrary.org/works/OL19349563W',
   'Kate Raworth''s book on the Doughnut model.', '', 'Wellbeing economy|Books',
   'approved', 'member', 1, 0, 1201, 'circle', '2026-11-21T15:00:00Z', '2026-11-21T15:00:00Z');

-- Move the sample reading list into the folder, share a few items more widely, and pin one.
UPDATE commons_resources SET parent_id = 1201 WHERE id = 1001 AND parent_id IS NULL;
UPDATE commons_resources SET visibility = 'stewards' WHERE id = 1002 AND visibility = 'circle';
UPDATE commons_resources SET visibility = 'public' WHERE id = 1101 AND visibility = 'circle';
UPDATE commons_resources SET pinned_at = '2026-12-01T15:00:00Z', pinned_by = 1 WHERE id = 1003 AND pinned_at IS NULL;
