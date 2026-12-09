-- One-time email verification tokens for claiming pre-imported steward accounts.
CREATE TABLE activation_tokens (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_activation_tokens_user_id ON activation_tokens (user_id);
CREATE INDEX idx_activation_tokens_expires_at ON activation_tokens (expires_at);
