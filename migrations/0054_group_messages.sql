-- Group messages: a conversation with up to 20 people, with an optional name.
-- Existing one-to-one conversations stay exactly as they are (is_group = 0).
-- Any member of a group can rename it, add or remove people, or leave it.

-- 1 = a group conversation (even if people leave and only two remain). 0 = one-to-one.
ALTER TABLE steward_threads ADD COLUMN is_group INTEGER NOT NULL DEFAULT 0;
-- Optional group name. Empty = show the members' names instead.
ALTER TABLE steward_threads ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE steward_threads ADD COLUMN created_by INTEGER REFERENCES users (id) ON DELETE SET NULL;

-- 'text' = a normal message; 'system' = a small line such as "Ana added Ben".
ALTER TABLE steward_messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text';

-- People who left or were removed from a group. They keep a read-only copy of the conversation
-- up to the moment they left, and see nothing after it. Being added back removes the row.
CREATE TABLE steward_thread_former_members (
  thread_id INTEGER NOT NULL REFERENCES steward_threads (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  left_at TEXT NOT NULL,
  -- The last message they can see (the "left" / "removed" line). Nothing after it is shown.
  last_message_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (thread_id, user_id)
);

CREATE INDEX idx_steward_thread_former_members_user_id ON steward_thread_former_members (user_id);
-- One-to-one lookups skip group conversations.
CREATE INDEX idx_steward_threads_is_group ON steward_threads (is_group);
