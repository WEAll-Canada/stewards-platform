-- Forums rework (client revisions, 2026-12-21).
-- Before: each circle could have several forums (boards), each for its members or for all stewards.
-- Now: every circle has ONE forum section, plus one Alliance-wide section. A section holds threads;
-- each thread is public (every steward can read and reply) or private (that circle's members and
-- site admins only). Every section starts with two threads: "General" (public) and "Circle chat"
-- (private); the Alliance-wide section starts with "General".
--
-- Additive only: no column or table is dropped or renamed.
--   forums.is_section         1 = a section (one per circle, plus one with no circle = Alliance-wide)
--   forums.merged_thread_id   an old forum that became a thread: the thread it became (old links redirect)
--   forums.starters_added_at  when the two starter threads were added (NULL = not yet; the site adds them)
--   forum_threads.visibility  public | private
--   forum_threads.merged_into an old thread whose posts were moved into the thread its forum became
--   forum_threads.from_forum_id the old forum a thread was made from
--   forum_threads.starter_key 'general' | 'circle_chat' for the starter threads
--   forum_thread_subscriptions: per-person notification choice for one thread (1 = on, 0 = off);
--     no row = the default (on for the circle's members, the thread's starter and anyone who posted).

ALTER TABLE forums ADD COLUMN is_section INTEGER NOT NULL DEFAULT 0;
ALTER TABLE forums ADD COLUMN merged_thread_id INTEGER REFERENCES forum_threads (id) ON DELETE SET NULL;
ALTER TABLE forums ADD COLUMN starters_added_at TEXT;

ALTER TABLE forum_threads ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private'));
ALTER TABLE forum_threads ADD COLUMN merged_into INTEGER REFERENCES forum_threads (id) ON DELETE SET NULL;
ALTER TABLE forum_threads ADD COLUMN from_forum_id INTEGER REFERENCES forums (id) ON DELETE SET NULL;
ALTER TABLE forum_threads ADD COLUMN starter_key TEXT;

-- One section per circle, and one Alliance-wide section (circle_id NULL counts as 0).
CREATE UNIQUE INDEX IF NOT EXISTS idx_forums_one_section ON forums (COALESCE(circle_id, 0)) WHERE is_section = 1;
CREATE INDEX IF NOT EXISTS idx_forums_is_section ON forums (is_section, circle_id);
CREATE INDEX IF NOT EXISTS idx_forums_merged_thread ON forums (merged_thread_id);
CREATE INDEX IF NOT EXISTS idx_forum_threads_visibility ON forum_threads (forum_id, visibility);
CREATE INDEX IF NOT EXISTS idx_forum_threads_merged_into ON forum_threads (merged_into);
CREATE INDEX IF NOT EXISTS idx_forum_threads_from_forum ON forum_threads (from_forum_id);
CREATE INDEX IF NOT EXISTS idx_forum_posts_created ON forum_posts (created_at);

CREATE TABLE IF NOT EXISTS forum_thread_subscriptions (
  thread_id INTEGER NOT NULL REFERENCES forum_threads (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  subscribed INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_forum_thread_subscriptions_user ON forum_thread_subscriptions (user_id);

-- 1. Sections: the Alliance-wide one (only on a database that already has circles or forums; a
--    brand-new database gets it from the site the first time someone opens Forums) and one per circle.
INSERT OR IGNORE INTO forums (circle_id, title, description, visibility, is_section, created_at, updated_at)
SELECT NULL, 'Alliance-wide', 'Conversations for the whole alliance. Any steward can start a thread here.', 'stewards', 1,
       strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE (EXISTS (SELECT 1 FROM forums) OR EXISTS (SELECT 1 FROM circles))
  AND NOT EXISTS (SELECT 1 FROM forums WHERE is_section = 1 AND circle_id IS NULL);

INSERT OR IGNORE INTO forums (circle_id, title, description, visibility, is_section, created_at, updated_at)
SELECT c.id, c.name, '', 'stewards', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
FROM circles c
WHERE NOT EXISTS (SELECT 1 FROM forums s WHERE s.is_section = 1 AND s.circle_id = c.id);

-- 2. Each existing forum becomes one thread in its circle's section (Alliance-wide if it had no
--    circle). "Circle members only" forums become private threads; the rest are public.
INSERT INTO forum_threads (forum_id, title, created_by, created_at, last_post_at, visibility, from_forum_id)
SELECT s.id, f.title, f.created_by, f.created_at,
       COALESCE((SELECT MAX(t.last_post_at) FROM forum_threads t WHERE t.forum_id = f.id), f.created_at),
       CASE WHEN f.circle_id IS NOT NULL AND f.visibility = 'circle' THEN 'private' ELSE 'public' END,
       f.id
FROM forums f
JOIN forums s ON s.is_section = 1 AND COALESCE(s.circle_id, 0) = COALESCE(f.circle_id, 0)
WHERE f.is_section = 0 AND f.merged_thread_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM forum_threads x WHERE x.from_forum_id = f.id);

-- The old forum remembers its new thread (so old links redirect) and is archived (it no longer
-- shows anywhere; its row is kept).
UPDATE forums
SET merged_thread_id = (SELECT t.id FROM forum_threads t WHERE t.from_forum_id = forums.id ORDER BY t.id LIMIT 1),
    archived_at = COALESCE(archived_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
WHERE is_section = 0 AND merged_thread_id IS NULL
  AND EXISTS (SELECT 1 FROM forum_threads t WHERE t.from_forum_id = forums.id);

-- The old forum's description becomes the new thread's opening post.
INSERT INTO forum_posts (thread_id, author_id, body_html, created_at)
SELECT t.id, f.created_by,
       '<p>' || replace(replace(replace(f.description, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</p>',
       f.created_at
FROM forum_threads t
JOIN forums f ON f.id = t.from_forum_id
WHERE TRIM(f.description) <> ''
  AND NOT EXISTS (SELECT 1 FROM forum_posts p WHERE p.thread_id = t.id);

-- 3. The old forum's threads are merged into the new thread.
UPDATE forum_threads
SET merged_into = (SELECT f.merged_thread_id FROM forums f WHERE f.id = forum_threads.forum_id)
WHERE merged_into IS NULL AND from_forum_id IS NULL
  AND forum_id IN (SELECT id FROM forums WHERE is_section = 0 AND merged_thread_id IS NOT NULL);

-- The old thread's title goes in bold at the top of its first post, so the context isn't lost.
UPDATE forum_posts
SET body_html = '<p><strong>' ||
    replace(replace(replace((SELECT t.title FROM forum_threads t WHERE t.id = forum_posts.thread_id), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') ||
    '</strong></p>' || body_html
WHERE thread_id IN (SELECT id FROM forum_threads WHERE merged_into IS NOT NULL)
  AND id = (SELECT p.id FROM forum_posts p WHERE p.thread_id = forum_posts.thread_id ORDER BY p.created_at ASC, p.id ASC LIMIT 1);

-- Posts of a thread a moderator had hidden stay hidden.
UPDATE forum_posts
SET hidden_at = (SELECT t.hidden_at FROM forum_threads t WHERE t.id = forum_posts.thread_id),
    hidden_by = (SELECT t.hidden_by FROM forum_threads t WHERE t.id = forum_posts.thread_id)
WHERE hidden_at IS NULL
  AND thread_id IN (SELECT id FROM forum_threads WHERE merged_into IS NOT NULL AND hidden_at IS NOT NULL);

-- Move the posts (they keep their dates, so they read in date order).
UPDATE forum_posts
SET thread_id = (SELECT t.merged_into FROM forum_threads t WHERE t.id = forum_posts.thread_id)
WHERE thread_id IN (SELECT id FROM forum_threads WHERE merged_into IS NOT NULL);

UPDATE forum_threads
SET last_post_at = COALESCE((SELECT MAX(p.created_at) FROM forum_posts p WHERE p.thread_id = forum_threads.id), last_post_at)
WHERE from_forum_id IS NOT NULL;

-- 4. Commons items connected to an old forum or thread are connected to the new thread instead
--    (UPDATE OR IGNORE skips exact duplicates; those leftovers are removed just after).
UPDATE OR IGNORE commons_resource_forums
SET forum_id = (SELECT nt.forum_id FROM forum_threads ot JOIN forum_threads nt ON nt.id = ot.merged_into
                WHERE ot.id = commons_resource_forums.thread_id),
    thread_id = (SELECT ot.merged_into FROM forum_threads ot WHERE ot.id = commons_resource_forums.thread_id)
WHERE thread_id IN (SELECT id FROM forum_threads WHERE merged_into IS NOT NULL);

UPDATE OR IGNORE commons_resource_forums
SET thread_id = (SELECT f.merged_thread_id FROM forums f WHERE f.id = commons_resource_forums.forum_id),
    forum_id = (SELECT nt.forum_id FROM forums f JOIN forum_threads nt ON nt.id = f.merged_thread_id
                WHERE f.id = commons_resource_forums.forum_id)
WHERE thread_id IS NULL
  AND forum_id IN (SELECT id FROM forums WHERE is_section = 0 AND merged_thread_id IS NOT NULL);

DELETE FROM commons_resource_forums
WHERE forum_id IN (SELECT id FROM forums WHERE is_section = 0 AND merged_thread_id IS NOT NULL);

-- 5. Outside chat links of an old forum move to its circle (or to the Alliance-wide section).
UPDATE chat_links
SET circle_id = (SELECT f.circle_id FROM forums f WHERE f.id = chat_links.forum_id), forum_id = NULL
WHERE forum_id IN (SELECT id FROM forums WHERE is_section = 0 AND circle_id IS NOT NULL);

UPDATE chat_links
SET forum_id = (SELECT s.id FROM forums s WHERE s.is_section = 1 AND s.circle_id IS NULL)
WHERE forum_id IN (SELECT id FROM forums WHERE is_section = 0 AND circle_id IS NULL)
  AND EXISTS (SELECT 1 FROM forums s WHERE s.is_section = 1 AND s.circle_id IS NULL);

-- 6. Starter threads for every section that doesn't have them yet.
INSERT INTO forum_threads (forum_id, title, created_by, created_at, last_post_at, visibility, starter_key)
SELECT s.id, 'General', NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'public', 'general'
FROM forums s WHERE s.is_section = 1 AND s.starters_added_at IS NULL;

INSERT INTO forum_threads (forum_id, title, created_by, created_at, last_post_at, visibility, starter_key)
SELECT s.id, 'Circle chat', NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'private', 'circle_chat'
FROM forums s WHERE s.is_section = 1 AND s.starters_added_at IS NULL AND s.circle_id IS NOT NULL;

UPDATE forums SET starters_added_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE is_section = 1 AND starters_added_at IS NULL;
