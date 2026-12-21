-- Roadmap Phase 5c: calendar subscription (5.7), editing / pausing / cancelling events (5.5, Q5.9–Q5.11)
-- and on-site reminders and notices (5.10, Q5.6, Q5.12).

-- Pause (Q5.11): a paused event is on hold, takes no RSVPs and sends no reminders, and can be resumed.
ALTER TABLE events ADD COLUMN paused_at TEXT;
-- Cancel (Q5.11): a cancelled event shows as "Cancelled" for a week, then is deleted.
ALTER TABLE events ADD COLUMN cancelled_at TEXT;
ALTER TABLE events ADD COLUMN updated_at TEXT;

CREATE INDEX idx_events_paused_at ON events (paused_at);
CREATE INDEX idx_events_cancelled_at ON events (cancelled_at);

-- 5.7: one secret token per steward for their private calendar feed (webcal://).
CREATE TABLE calendar_feed_tokens (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE UNIQUE INDEX idx_calendar_feed_tokens_token ON calendar_feed_tokens (token);

-- 5.10: on-site notifications (the bell). Reminders 1 day and 1 hour before, follow-ups after a
-- meeting, and notices when an event changes, is paused or is cancelled. One row per person,
-- event and kind (dedupe_key), so reminders are only added once.
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  event_id INTEGER REFERENCES events (id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  href TEXT NOT NULL DEFAULT '',
  dedupe_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  read_at TEXT
);
CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at);
CREATE INDEX idx_notifications_user_read ON notifications (user_id, read_at);
CREATE INDEX idx_notifications_event_id ON notifications (event_id);
CREATE UNIQUE INDEX idx_notifications_dedupe ON notifications (user_id, dedupe_key);
