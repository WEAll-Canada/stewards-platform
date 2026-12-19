-- Commons structure (Roadmap Phase 6; decisions Q6.1–Q6.6).
--
-- parent_id  : the folder an item sits in (NULL = top level of the circle's Commons).
--              Folders can sit inside folders (Q6.1).
-- is_folder  : 1 for folders. (The old kind CHECK only allows 'document' and 'link', so folders
--              get their own column rather than a new kind value.)
-- visibility : who can see it (Q6.3, roadmap 6.2):
--                circle   = circle members only (what everything was before)
--                stewards = every steward; also listed in Central Circle's tab
--                public   = anyone with the link, signed in or not
--              Folders always stay 'circle': they organise the circle's own view.
-- pinned_at  : set when a named role or admin pins the item to the top of its folder.
ALTER TABLE commons_resources ADD COLUMN parent_id INTEGER REFERENCES commons_resources (id) ON DELETE SET NULL;
ALTER TABLE commons_resources ADD COLUMN is_folder INTEGER NOT NULL DEFAULT 0;
ALTER TABLE commons_resources ADD COLUMN visibility TEXT NOT NULL DEFAULT 'circle'
  CHECK (visibility IN ('circle', 'stewards', 'public'));
ALTER TABLE commons_resources ADD COLUMN pinned_at TEXT;
ALTER TABLE commons_resources ADD COLUMN pinned_by INTEGER REFERENCES users (id) ON DELETE SET NULL;

CREATE INDEX idx_commons_resources_parent ON commons_resources (parent_id);
CREATE INDEX idx_commons_resources_visibility ON commons_resources (visibility, status);
CREATE INDEX idx_commons_resources_is_folder ON commons_resources (circle_id, is_folder);

-- Standard documents (Q6.4): "ToR & Decision Log" becomes "ToR" (keeping its text) ...
UPDATE commons_resources
SET title = 'ToR',
    summary = 'Terms of reference for this circle.'
WHERE core_key = 'tor_decisions' AND title = 'ToR & Decision Log';
UPDATE commons_resources
SET summary = 'Terms of reference for this circle.'
WHERE core_key = 'tor_decisions' AND summary = 'Terms of reference for this circle, and a running log of decisions.';

-- ... plus a separate Decision log and an Agenda in every circle (filled in properly in Phase 8).
INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Decision Log', 'document', 'decision_log', 'system', 'Decisions this circle has made, newest first.'
FROM circles;
INSERT OR IGNORE INTO commons_resources (circle_id, title, kind, core_key, source, summary)
SELECT id, 'Agenda', 'document', 'agenda', 'system', 'Topics waiting for the next meetings.'
FROM circles;

-- "Meeting Notes" becomes a folder. Any notes already written in it move into a document inside it.
INSERT INTO commons_resources
  (circle_id, title, kind, summary, body, tags, status, source, parent_id, created_at, updated_at)
SELECT m.circle_id, 'Earlier meeting notes', 'document',
       'Meeting notes written before the Meeting notes folder existed.',
       m.body, m.tags, 'approved', 'system', m.id, m.created_at, m.updated_at
FROM commons_resources m
WHERE m.core_key = 'meeting_notes' AND m.is_folder = 0 AND TRIM(m.body) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM commons_resources x WHERE x.parent_id = m.id AND x.title = 'Earlier meeting notes'
  );
UPDATE commons_resources
SET is_folder = 1, body = '', tags = '',
    summary = 'Notes from each meeting, and the templates they start from.'
WHERE core_key = 'meeting_notes';
