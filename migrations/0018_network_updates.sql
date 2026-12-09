-- Admin-pushed Alliance / network updates for the steward dashboard feed.

CREATE TABLE network_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users (id),
  created_at TEXT NOT NULL DEFAULT '',
  published_at TEXT,
  expires_at TEXT
);

CREATE INDEX idx_network_updates_published_at ON network_updates (published_at);
CREATE INDEX idx_network_updates_created_by ON network_updates (created_by);
