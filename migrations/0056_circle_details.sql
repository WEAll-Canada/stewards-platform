-- 2026-12-21 (client revisions, circle page): "Circle details" and widgets.
--
-- Circle details (can't be removed, shown above the widgets): name, one-line purpose statement,
-- colour mark, How to join, Created date, Subcircle of, Status (Active / Inactive), and a new
-- rich-text "About this circle" with two trust-based approval boxes. Everything else on a circle
-- page is a widget the circle can add, remove and drag into order (src/lib/circle-elements.ts).
-- The old Purpose/Aim & Domain section is retired from the page; circle_aims_domain is left as is.

-- About this circle: every circle starts fresh with the default headings, each with an empty bullet.
ALTER TABLE circles ADD COLUMN about_html TEXT NOT NULL DEFAULT '<h3>Welcome!</h3><ul><li><br></li></ul><h3>Purpose</h3><ul><li><br></li></ul><h3>Key responsibilities</h3><ul><li><br></li></ul><h3>Policies</h3><ul><li><br></li></ul>';
-- "Approved by this circle" / "Approved by parent circle" (1 = ticked). Until both are ticked the
-- About section shows "Draft – pending … approval". Nothing unticks them automatically.
ALTER TABLE circles ADD COLUMN about_approved_circle INTEGER NOT NULL DEFAULT 0;
ALTER TABLE circles ADD COLUMN about_approved_parent INTEGER NOT NULL DEFAULT 0;

-- How to join: empty ones get the sample text.
UPDATE circles
SET how_to_join = 'Join one of our open meetings and let us know if you are interested.'
WHERE TRIM(COALESCE(how_to_join, '')) = '';

-- Subcircle of: Central Circle by default (Central Circle itself has no parent).
UPDATE circles
SET parent_circle_id = (SELECT id FROM circles WHERE slug = 'central')
WHERE parent_circle_id IS NULL
  AND slug <> 'central'
  AND EXISTS (SELECT 1 FROM circles WHERE slug = 'central');

-- Status: circles.status only allows 'active' and 'dormant' (migration 0003), shown on the site as
-- "Active" and "Inactive". There are no "open to joining" / "closed" values stored, so nothing to remap.

-- Named Text / Photo widgets: a circle can add as many as it likes, each with its own name.
ALTER TABLE circle_elements ADD COLUMN title TEXT NOT NULL DEFAULT '';

-- The old standard clusters become separate widgets that keep their place on the page:
-- "Meetings & events · Meeting notes" → Meetings & events, then Meeting notes beside it;
-- "Agenda · Decision log" → Decision log (the agenda summary stays inside it).
INSERT OR IGNORE INTO circle_elements (circle_id, element_key, position, beside_previous, updated_by, updated_at)
SELECT circle_id, 'events', position, 0, updated_by, updated_at
FROM circle_elements WHERE element_key = 'meetings' AND removed_at IS NULL;

INSERT OR IGNORE INTO circle_elements (circle_id, element_key, position, beside_previous, updated_by, updated_at)
SELECT circle_id, 'meeting_notes', position, 1, updated_by, updated_at
FROM circle_elements WHERE element_key = 'meetings' AND removed_at IS NULL;

INSERT OR IGNORE INTO circle_elements (circle_id, element_key, position, beside_previous, updated_by, updated_at)
SELECT circle_id, 'decisions', position, 0, updated_by, updated_at
FROM circle_elements WHERE element_key = 'agenda_decisions' AND removed_at IS NULL;

-- Retired rows are kept, marked removed: the old clusters, Purpose/Aim & Domain, and Polls
-- (Polls now only shows as "coming soon" in the Add widget list).
UPDATE circle_elements
SET removed_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE element_key IN ('aims_domain', 'meetings', 'agenda_decisions', 'polls') AND removed_at IS NULL;
