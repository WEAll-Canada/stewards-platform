-- Roadmap Phase 9a: forums (discussion boards) (9.1), resources connected to a board (9.2) and
-- links to outside group chats (9.6).
-- Decisions: Q9.1 (admins create forums for the whole alliance or any circle; any circle member
-- creates forums for their circle; the circle's named roles and admins moderate by hiding posts),
-- Q9.2 (a forum is for its circle's members only, or for all stewards; no public forums).

-- forums: one discussion board.
--   circle_id  : the circle it belongs to; NULL = the whole alliance (only admins make these, and
--                they are always for all stewards)
--   visibility : circle (that circle's members, plus admins), stewards (every active steward)
--   archived_at: set when a moderator archives it (read-only, kept for reference)
CREATE TABLE IF NOT EXISTS forums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER REFERENCES circles (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'circle' CHECK (visibility IN ('circle', 'stewards')),
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  archived_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_forums_circle ON forums (circle_id);
CREATE INDEX IF NOT EXISTS idx_forums_visibility ON forums (visibility);
CREATE INDEX IF NOT EXISTS idx_forums_created_by ON forums (created_by);

-- forum_threads: a conversation in a board. The first post holds the opening message.
--   last_post_at: newest visible activity, for sorting the board
--   hidden_at   : hidden by a moderator (named role or admin); the author and moderators still see it
CREATE TABLE IF NOT EXISTS forum_threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  forum_id INTEGER NOT NULL REFERENCES forums (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_post_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  hidden_at TEXT,
  hidden_by INTEGER REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_forum_threads_forum ON forum_threads (forum_id, last_post_at);
CREATE INDEX IF NOT EXISTS idx_forum_threads_created_by ON forum_threads (created_by);

-- forum_posts: the opening message and every reply (rich text, cleaned before saving).
--   hidden_at : hidden by a moderator; shows as "Hidden by a moderator" to everyone else
CREATE TABLE IF NOT EXISTS forum_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL REFERENCES forum_threads (id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  body_html TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  edited_at TEXT,
  hidden_at TEXT,
  hidden_by INTEGER REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_forum_posts_thread ON forum_posts (thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_forum_posts_author ON forum_posts (author_id);

-- A Commons resource can be connected to a board (9.2): its card and open view show "Discussion".
ALTER TABLE commons_resources ADD COLUMN forum_id INTEGER REFERENCES forums (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_commons_resources_forum ON commons_resources (forum_id);

-- Links to outside group chats (9.6), for a circle or for a forum (exactly one of the two).
CREATE TABLE IF NOT EXISTS chat_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER REFERENCES circles (id) ON DELETE CASCADE,
  forum_id INTEGER REFERENCES forums (id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CHECK ((circle_id IS NULL) <> (forum_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_chat_links_circle ON chat_links (circle_id);
CREATE INDEX IF NOT EXISTS idx_chat_links_forum ON chat_links (forum_id);
