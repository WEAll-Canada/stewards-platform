-- Roadmap Phase 8b: polls in meeting notes (8.5) and cross-circle agenda topics (8.6).
-- Decisions: Q8.3 (single / multiple choice / free text; anonymous or named per poll),
-- Q8.4 (sent as an on-site message, a bell notice and an email), Q8.6 (who can poll whom),
-- Q8.7 (shared topics arrive as suggestions), Q8.8 (who sees results).

-- polls: one per poll, added from a circle's meeting notes.
--   kind      : single (pick one), multiple (pick any), text (free text answer)
--   anonymous : 1 = names are never shown with answers (they're still stored, so each person
--               answers once and can change their answer)
--   audience  : members (the circle's members), roles (everyone holding a named role in any
--               circle), people (picked stewards), stewards (all active stewards)
--   status    : open, closed (no more answers)
CREATE TABLE IF NOT EXISTS polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id INTEGER NOT NULL REFERENCES circles (id) ON DELETE CASCADE,
  meeting_note_id INTEGER REFERENCES meeting_notes (id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'single' CHECK (kind IN ('single', 'multiple', 'text')),
  anonymous INTEGER NOT NULL DEFAULT 0 CHECK (anonymous IN (0, 1)),
  audience TEXT NOT NULL DEFAULT 'members' CHECK (audience IN ('members', 'roles', 'people', 'stewards')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  closed_at TEXT,
  closed_by INTEGER REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_polls_meeting_note ON polls (meeting_note_id);
CREATE INDEX IF NOT EXISTS idx_polls_circle ON polls (circle_id);
CREATE INDEX IF NOT EXISTS idx_polls_created_by ON polls (created_by);

-- poll_options: the choices of a single / multiple choice poll, in order.
CREATE TABLE IF NOT EXISTS poll_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_poll_options_poll ON poll_options (poll_id, position);

-- poll_recipients: who was asked (worked out when the poll is sent). Only they can answer.
CREATE TABLE IF NOT EXISTS poll_recipients (
  poll_id INTEGER NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (poll_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_poll_recipients_user ON poll_recipients (user_id);

-- poll_responses: one row per chosen option (several for multiple choice), or one row with
-- text_answer for a free text poll. Changing an answer replaces that person's rows.
CREATE TABLE IF NOT EXISTS poll_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  option_id INTEGER REFERENCES poll_options (id) ON DELETE CASCADE,
  text_answer TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_poll_responses_poll_user ON poll_responses (poll_id, user_id);
CREATE INDEX IF NOT EXISTS idx_poll_responses_user ON poll_responses (user_id);
CREATE INDEX IF NOT EXISTS idx_poll_responses_option ON poll_responses (option_id);

-- On-site messages for a poll go to each person's one-to-one conversation with the poll's
-- creator. dm_key ("<smaller user id>:<larger user id>") marks conversations made in bulk this
-- way, so both people can be added in the same step. Older conversations leave it empty.
ALTER TABLE steward_threads ADD COLUMN dm_key TEXT;
CREATE INDEX IF NOT EXISTS idx_steward_threads_dm_key ON steward_threads (dm_key);

-- Cross-circle topics (8.6, Q8.7): a topic marked in one circle's meeting notes for other
-- circles arrives on their Agendas as a suggestion, shown "From <circle>".
--   from_circle_id : the circle whose meeting suggested it (meeting_note_id points to its notes)
ALTER TABLE agenda_items ADD COLUMN from_circle_id INTEGER REFERENCES circles (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_agenda_items_from_circle ON agenda_items (from_circle_id);
