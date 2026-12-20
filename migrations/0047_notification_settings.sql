-- Roadmap Phase 9b (9.3, 9.5): notification settings and unread messages.

-- Email notifications each steward can turn on in Settings (Q9.3: off by default; bell notices always on).
-- No row = every email off.
CREATE TABLE notification_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email_messages INTEGER NOT NULL DEFAULT 0,
  email_forum_replies INTEGER NOT NULL DEFAULT 0,
  email_mentions INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- When each person last opened a conversation; messages from others after this are unread.
-- NULL = never opened.
ALTER TABLE steward_thread_participants ADD COLUMN last_read_at TEXT;

-- Existing conversations start as read, so nobody gets a wall of old "unread" messages.
UPDATE steward_thread_participants
SET last_read_at = (SELECT t.last_message_at FROM steward_threads t WHERE t.id = steward_thread_participants.thread_id);

-- Unread counts look up messages by conversation and time.
CREATE INDEX idx_steward_messages_thread_created ON steward_messages (thread_id, created_at);
