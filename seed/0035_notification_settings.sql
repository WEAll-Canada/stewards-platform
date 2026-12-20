-- Preview data for Phase 9b: one unread message from Alex to Admin, and Alex gets emails for @mentions.

INSERT OR IGNORE INTO steward_messages (id, thread_id, from_user_id, body, created_at) VALUES
  (2043, 204, 3, 'Thanks! Could we talk about the forums at the next Central Circle meeting?', '2026-12-19T15:30:00Z');

UPDATE steward_threads SET last_message_at = '2026-12-19T15:30:00Z'
WHERE id = 204 AND last_message_at < '2026-12-19T15:30:00Z';

INSERT OR IGNORE INTO notification_settings (user_id, email_messages, email_forum_replies, email_mentions) VALUES
  (3, 0, 0, 1);
