-- 2026-12-19 (Rebecca): every circle page shows a "Created" date just above "Parent circle".
-- It comes from circles.created_at, unless an admin has set the real start date here (for circles
-- that existed before this site went live). Stored as YYYY-MM-DD; NULL = use created_at.
ALTER TABLE circles ADD COLUMN founded_on TEXT;
