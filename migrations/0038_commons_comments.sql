-- Roadmap Phase 6b (6.6): comments on Commons resources, with @mentions of stewards (Q6.7–Q6.10).

CREATE TABLE commons_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource_id INTEGER NOT NULL REFERENCES commons_resources (id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_commons_comments_resource ON commons_comments (resource_id, created_at);
CREATE INDEX idx_commons_comments_user ON commons_comments (user_id);

-- Who each comment mentions (any steward, Q6.8). Used to show the names as mentions and to notify them.
CREATE TABLE commons_comment_mentions (
  comment_id INTEGER NOT NULL REFERENCES commons_comments (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX idx_commons_comment_mentions_user ON commons_comment_mentions (user_id);
