-- Roadmap Phase 10 (10.1, Q10.1–Q10.3): each steward's dashboard layout.
-- layout_json: the panels in order, e.g. [{"key":"assigned","size":"wide","hidden":false}, ...].
-- No row = the default layout (Assigned items, Alliance updates, Upcoming events; the rest hidden).
CREATE TABLE dashboard_layouts (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  layout_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- The Assigned items and "Agenda items to approve" panels look up waiting items across circles
-- by status (admins see every circle's), so index status on its own.
CREATE INDEX IF NOT EXISTS idx_agenda_items_status ON agenda_items (status);
CREATE INDEX IF NOT EXISTS idx_commons_resources_status ON commons_resources (status);
-- "Polls waiting for me" filters open polls.
CREATE INDEX IF NOT EXISTS idx_polls_status ON polls (status);
-- The Forums panel lists the latest threads across forums.
CREATE INDEX IF NOT EXISTS idx_forum_threads_last_post ON forum_threads (last_post_at);
