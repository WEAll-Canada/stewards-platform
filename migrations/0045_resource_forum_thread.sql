-- Roadmap 9.2 follow-up (Rebecca, 2026-12-20): a Commons item can be connected to one thread of a
-- forum, not only the whole board. forum_id stays set to the thread's forum, so the board still
-- lists the item; forum_thread_id narrows it to that thread (NULL = the whole board).
ALTER TABLE commons_resources ADD COLUMN forum_thread_id INTEGER REFERENCES forum_threads (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_commons_resources_forum_thread ON commons_resources (forum_thread_id);
