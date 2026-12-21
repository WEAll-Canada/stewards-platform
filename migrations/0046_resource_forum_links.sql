-- Roadmap 9.2 follow-up (Rebecca, 2026-12-20, Q9.5): a Commons item can be connected to several
-- forums and threads at once. Each connection is a row here; thread_id NULL = the whole forum.
-- The single commons_resources.forum_id / forum_thread_id columns (0044, 0045) are no longer used;
-- their connections are copied in below.
CREATE TABLE IF NOT EXISTS commons_resource_forums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource_id INTEGER NOT NULL REFERENCES commons_resources (id) ON DELETE CASCADE,
  forum_id INTEGER NOT NULL REFERENCES forums (id) ON DELETE CASCADE,
  thread_id INTEGER REFERENCES forum_threads (id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
-- One row per item and place (the whole forum counts as thread 0).
CREATE UNIQUE INDEX IF NOT EXISTS idx_commons_resource_forums_unique
  ON commons_resource_forums (resource_id, forum_id, COALESCE(thread_id, 0));
CREATE INDEX IF NOT EXISTS idx_commons_resource_forums_forum ON commons_resource_forums (forum_id);
CREATE INDEX IF NOT EXISTS idx_commons_resource_forums_thread ON commons_resource_forums (thread_id);

INSERT OR IGNORE INTO commons_resource_forums (resource_id, forum_id, thread_id)
  SELECT id, forum_id, forum_thread_id FROM commons_resources WHERE forum_id IS NOT NULL;
